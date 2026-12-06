// labmate.tools — 12.1 Microbial Growth Curve Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, K = window.LMKR, C = window.LMGC, G = window.LMG;
  var KEY = "labmate.growth.v1", LKEY = "labmate.lang";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  // categorical colours (validated: dataviz palette, light surface); 9+ groups reuse them with dashes
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  var DASH = ["", "6 3", "2 2", "8 3 2 3"];
  var ROWS = "ABCDEFGHIJKLMNOP".split("");

  // ---------------------------------------------------------------- language
  var lang = document.documentElement.getAttribute("data-lang") === "zh" ? "zh" : "en";
  function L(en, zh) { return lang === "zh" ? zh : en; }
  function applyLang() {
    document.documentElement.setAttribute("data-lang", lang);
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    Array.prototype.forEach.call(document.querySelectorAll("[data-zh]"), function (el) {
      if (el.getAttribute("data-en") == null) el.setAttribute("data-en", el.innerHTML);
      el.innerHTML = lang === "zh" ? el.getAttribute("data-zh") : el.getAttribute("data-en");
    });
    Array.prototype.forEach.call(document.querySelectorAll("#langSeg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === lang)); });
    document.title = lang === "zh" ? "微生物生长曲线分析：比生长速率、倍增时间、迟滞期（酶标仪 OD600）| labmate.tools" : "Bacterial Growth Curve Analyzer — Growth Rate, Doubling Time & Lag from Plate Reader OD600 | labmate.tools";
  }

  // ---------------------------------------------------------------- state
  // data (the readings) is never stored in the browser; state (layout, settings) is, unless it is the example
  function thDefaults() { var t = {}; Object.keys(C.TH).forEach(function (k) { t[k] = String(C.TH[k]); }); return t; }
  function fresh() {
    return {
      layout: {}, groups: {}, ex: {}, over: {},
      brush: "grp", gid: "", preset: "trip",
      set: { blank: "plate", blankConst: "", path: "off", vol: "200", area: "96", winH: "1", models: "off", tAUC: "", ref: "", th: thDefaults() },
      meta: { org: "", medium: "", temp: "", reader: "", op: "", date: "", notes: "" },
      chart: { scale: "lin", show: "mean" },
      example: false
    };
  }
  var state = fresh(), data = null, res = null, selG = null, selW = null, lastMsgs = null, recordCheck = null;
  var prefs = LM.load(KEY) || null;
  if (prefs && prefs.set) {
    Object.keys(prefs.set).forEach(function (k) { if (k !== "ref" && k !== "th") state.set[k] = prefs.set[k]; });
    if (prefs.set.th) Object.keys(prefs.set.th).forEach(function (k) { if (state.set.th[k] != null) state.set.th[k] = prefs.set.th[k]; });
    if (prefs.chart) state.chart = Object.assign(state.chart, prefs.chart);
  }
  function save() {
    var keep = { set: state.set, chart: state.chart, user: prefs && prefs.user || null };
    if (!state.example && data) keep.user = { layout: state.layout, groups: state.groups, meta: state.meta, plate: TB() ? TB().plate : 96 };
    prefs = keep;
    LM.save(KEY, keep);
  }

  // ---------------------------------------------------------------- the readings
  var MULT = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24 };
  function TB() { return data ? data.tables[data.cur] : null; }
  // times in hours after the user's unit / interval choice
  function times() {
    var tb = TB(); if (!tb) return [];
    if (tb.cycles) { var iv = LM.parse(data.iv); if (!(iv > 0)) iv = 10; return tb.t.map(function (c) { return c * iv / 60; }); }
    var u = data.unit[data.cur] || tb.unit, m0 = MULT[tb.unit] || 1, m1 = MULT[u] || 1;
    return tb.t.map(function (h) { return h / m0 * m1; });
  }
  function dims() { var p = data && TB() ? TB().plate : 96; return p === 384 ? { r: 16, c: 24 } : { r: 8, c: 12 }; }
  function allWells() { var d = dims(), out = []; for (var i = 0; i < d.r; i++) for (var j = 1; j <= d.c; j++) out.push(ROWS[i] + j); return out; }
  function hasData() { return !!(data && TB()); }

  // ---------------------------------------------------------------- groups
  function gids() { return Object.keys(state.groups).sort(function (a, b) { return (+a.slice(1) || 0) - (+b.slice(1) || 0); }); }
  function colorOf(g) { var i = gids().indexOf(g); return COL[(i < 0 ? 0 : i) % 8]; }
  function dashOf(g) { var i = gids().indexOf(g); return DASH[Math.floor((i < 0 ? 0 : i) / 8) % 4]; }
  function nextGid() { var n = 0; gids().forEach(function (g) { n = Math.max(n, +g.slice(1) || 0); }); return "G" + (n + 1); }
  function newGroup(name) { var g = nextGid(); state.groups[g] = { name: name || L("Group ", "组 ") + g.slice(1) }; return g; }
  function wellsOf(g) { return Object.keys(state.layout).filter(function (w) { return state.layout[w].t === "smp" && state.layout[w].g === g; }).sort(C.wellSort); }
  function groupName(g) { return state.groups[g] ? state.groups[g].name : g; }

  // ---------------------------------------------------------------- layouts
  function setLayout(map) { // map: well → name | "blank" | ""
    state.layout = {}; state.groups = {}; state.ex = {}; state.over = {};
    var byName = {};
    Object.keys(map).forEach(function (w) {
      var nm = String(map[w] || "").trim();
      if (!nm || /^(-|—|x|empty|n\/?a)$/i.test(nm)) return;
      if (/^(blank|blk|bl|medium|media|mock|空白|培养基)\b/i.test(nm) || /^blank\s*[a-z0-9]*$/i.test(nm)) { state.layout[w] = { t: "blk" }; return; }
      if (!byName[nm]) byName[nm] = newGroup(nm);
      state.layout[w] = { t: "smp", g: byName[nm] };
    });
    state.gid = gids()[0] || "";
  }
  function preset(kind) {
    var m = {}, d = dims();
    if (kind === "trip") {
      ["ABC", "DEF"].forEach(function (rs, b) {
        for (var k = 0; k < 4; k++) rs.split("").forEach(function (r) { for (var c = 1; c <= 3; c++) m[r + (k * 3 + c)] = L("Group ", "组 ") + (b * 4 + k + 1); });
      });
      for (var c2 = 1; c2 <= 12; c2++) m["G" + c2] = "blank";
    } else if (kind === "cols") {
      for (var c = 1; c <= 12; c++) { "ABCDEFG".split("").forEach(function (r) { m[r + c] = L("Column ", "第 ") + c + L("", " 列"); }); m["H" + c] = "blank"; }
    } else if (kind === "rows") {
      "ABCDEFGH".split("").forEach(function (r) { for (var c3 = 1; c3 <= 11; c3++) m[r + c3] = L("Row ", "第 ") + r + L("", " 行"); m[r + "12"] = "blank"; });
    } else if (kind === "hint") {
      if (!data || !data.hints) return false;
      Object.keys(data.hints).forEach(function (w) { m[w] = data.hints[w]; });
    } else if (kind === "all") {
      allWells().forEach(function (w) { if (TB() && TB().wells[w]) m[w] = L("All wells", "全部孔"); });
    }
    void d;
    setLayout(m);
    return true;
  }
  function pasteLayout(text) {
    var grid = G.textGrid(text).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
    if (!grid.length) return 0;
    // header row of column numbers? first column of row letters?
    var hasHead = grid[0].filter(function (c) { return /^\d{1,2}$/.test(String(c).trim()); }).length >= 3;
    var rows = hasHead ? grid.slice(1) : grid;
    var hasLetters = rows.length && rows.every(function (r) { return /^[A-Pa-p]$/.test(String(r[0] || "").trim()); });
    var m = {}, n = 0;
    rows.forEach(function (r, i) {
      var R = hasLetters ? String(r[0]).trim().toUpperCase() : ROWS[i];
      if (!R) return;
      var cells = hasLetters ? r.slice(1) : r;
      cells.forEach(function (v, j) { if (j < 24 && String(v).trim()) { m[R + (j + 1)] = v; n++; } });
    });
    setLayout(m);
    return n;
  }

  // ---------------------------------------------------------------- loading
  function takeParsed(p, name) {
    if (p.record) { openRecord(p.record, name); return; }
    if (!p.tables || !p.tables.length) throw new Error("notable");
    var wasExample = state.example || !data;
    data = { name: name, instrument: p.instrument || "", format: p.format, tables: p.tables, cur: K.pickDefault(p.tables), unit: {}, iv: "", hints: p.hints || null };
    state.example = false; selG = null; selW = null; recordCheck = null;
    var tb = TB();
    lastMsgs = [{ ok: true, en: name + ": " + (p.instrument || L("time × well table", "时间 × 孔表格")) + " — " + tb.nWells + " wells × " + tb.n + " readings" + (p.tables.length > 1 ? " (" + p.tables.length + " reads in the file)" : ""),
      zh: name + "：" + (p.instrument || "时间 × 孔表格") + " — " + tb.nWells + " 个孔 × " + tb.n + " 个读数" + (p.tables.length > 1 ? "（文件里有 " + p.tables.length + " 组读数）" : "") }];
    // layout: what the user used last time on the same plate size, else the file's sample names, else all wells in one group
    if (wasExample) {
      state.ex = {}; state.over = {};
      var u = prefs && prefs.user;
      if (u && u.layout && Object.keys(u.layout).length && (u.plate || 96) === tb.plate) {
        state.layout = JSON.parse(JSON.stringify(u.layout)); state.groups = JSON.parse(JSON.stringify(u.groups || {}));
        state.meta = Object.assign(fresh().meta, u.meta || {});
        lastMsgs.push({ ok: true, en: "Using the layout from last time — change it in step 2.", zh: "沿用上次的板布局——可在第 2 步修改。" });
      } else if (data.hints && preset("hint")) {
        lastMsgs.push({ ok: true, en: "Groups taken from the sample names in the file — check them in step 2.", zh: "已按文件里的样品名分组——请在第 2 步核对。" });
      } else {
        preset("all");
        state.meta = fresh().meta;
        lastMsgs.push({ ok: false, en: "Now mark the replicate groups and blank wells in step 2 (all wells are one group for now).", zh: "接下来在第 2 步标出各组复孔和空白孔（目前所有孔算作一组）。" });
      }
    } else { state.over = {}; }
    if (state.set.ref && !state.groups[state.set.ref]) state.set.ref = "";
    state.gid = state.groups[state.gid] ? state.gid : gids()[0] || "";
  }
  function errMsg(e, name) {
    var m = String(e && e.message || e);
    var map = {
      notable: ["No time × well table was found. The file needs a time column (or row) and well names such as A1, A2 ….", "没有找到时间 × 孔的表格。文件需要有一列（或一行）时间，以及 A1、A2 … 这样的孔号。"],
      xls: ["Old Excel .xls format — open it in Excel and save as .xlsx or .csv.", "旧版 Excel .xls 格式——请在 Excel 里另存为 .xlsx 或 .csv。"],
      zipother: ["Zip file not recognised. Open the exported table (.csv, .txt or .xlsx).", "无法识别这个压缩文件。请打开导出的表格（.csv、.txt 或 .xlsx）。"],
      zip: ["This browser can't open .xlsx files — save the export as CSV or text.", "这个浏览器无法打开 .xlsx，请把导出另存为 CSV 或文本。"],
      badzip: ["Not a readable .xlsx file.", "无法读取这个 .xlsx 文件。"],
      nosheet: ["No worksheet found in this .xlsx file.", "这个 .xlsx 文件里没有工作表。"]
    }[m] || [m, m];
    return { ok: false, en: (name ? name + ": " : "") + map[0], zh: (name ? name + "：" : "") + map[1] };
  }
  function readFile(file) {
    return file.arrayBuffer().then(function (buf) { return K.readAny(file.name, buf); }).then(function (p) {
      takeParsed(p, file.name);
    }).catch(function (e) { lastMsgs = [errMsg(e, file.name)]; }).then(function () { render(); });
  }
  function usePaste() {
    var t = $("pasteText").value;
    if (!t.trim()) return;
    try {
      takeParsed(K.readText(t), L("Pasted table", "粘贴的表格"));
      $("pasteText").value = ""; $("pasteBox").open = false;
    } catch (e) { lastMsgs = [errMsg(e, L("Pasted table", "粘贴的表格"))]; }
    render();
  }
  var EX_GROUPS = [["WT LB", "ABC", 1], ["ΔsdhA LB", "ABC", 4], ["ΔptsG LB", "ABC", 7], ["WT + Amp", "ABC", 10], ["WT M9 glc+lac", "DEF", 1], ["WT TB", "DEF", 4], ["Isolate 7", "DEF", 7], ["WT + cipro", "DEF", 10]];
  function loadExample() {
    return fetch("example-gen5.txt").then(function (r) { if (!r.ok) throw new Error("x"); return r.text(); }).then(function (t) {
      var keepSet = state.set, keepChart = state.chart;
      state = fresh(); state.set = keepSet; state.chart = keepChart;
      var p = K.readText(t);
      data = { name: "example-gen5.txt", instrument: p.instrument, format: "text", tables: p.tables, cur: K.pickDefault(p.tables), unit: {}, iv: "", hints: null };
      var m = {};
      EX_GROUPS.forEach(function (q) { q[1].split("").forEach(function (r) { for (var c = q[2]; c < q[2] + 3; c++) m[r + c] = q[0]; }); });
      for (var c2 = 1; c2 <= 12; c2++) m["G" + c2] = "blank";
      setLayout(m);
      state.set.ref = "G1";
      state.meta = { org: "E. coli K-12 (simulated)", medium: "LB, M9, TB", temp: "37 °C, double orbital shaking", reader: "Synergy H1", op: "", date: "", notes: "" };
      state.example = true; lastMsgs = null; recordCheck = null; selG = "G7"; selW = "F9";
      render();
    }).catch(function () { lastMsgs = [{ ok: false, en: "The example file could not be loaded.", zh: "示例文件加载失败。" }]; render(); });
  }

  // ---------------------------------------------------------------- analysis
  function thParsed() { var t = {}; Object.keys(C.TH).forEach(function (k) { var v = LM.parse(state.set.th[k]); t[k] = isFinite(v) ? v : null; }); return t; }
  function thChanged() { var t = C.th({ th: thParsed() }); return Object.keys(C.TH).filter(function (k) { return t[k] !== C.TH[k]; }); }
  function coreSet() {
    var s = state.set, th = thParsed();
    var wh = LM.parse(s.winH); if (wh > 0) th.winH = wh;
    return { blank: s.blank, blankConst: LM.parse(s.blankConst), path: { on: s.path === "on", vol: LM.parse(s.vol), area: C.AREAS[s.area] }, models: s.models === "on", tAUC: LM.parse(s.tAUC), ref: s.ref, th: th };
  }
  function analyse() {
    var tb = TB();
    return C.analyse({ t: times(), wells: tb.wells, sat: tb.sat, layout: state.layout, groups: state.groups, ex: state.ex, over: state.over, set: coreSet() });
  }

  // ---------------------------------------------------------------- formatting
  function fc(x, sig) { return x == null || !isFinite(x) ? "—" : LM.fmt(x, sig || 3); }
  function f2(x) { return x == null || !isFinite(x) ? "—" : x.toFixed(2); }
  function f3(x) { return x == null || !isFinite(x) ? "—" : x.toFixed(3); }
  function min1(h) { return h == null || !isFinite(h) ? "—" : (h * 60 >= 100 ? Math.round(h * 60) : (h * 60).toFixed(1)); }
  function pm(m, s, fmt) { return m == null || !isFinite(m) ? "—" : fmt(m) + (s != null && isFinite(s) ? ' <small>± ' + fmt(s) + "</small>" : ""); }
  var VERDICT = {
    ok: ["OK", "正常", "ic-v-good"], check: ["CHECK", "需检查", "ic-v-warn"], nogrowth: ["NO GROWTH", "未生长", "ic-v-off"],
    fail: ["NO µMAX", "无 µmax", "ic-v-bad"], empty: ["NO WELLS", "无孔", "ic-v-off"]
  };
  function verdictHtml(v) { var q = VERDICT[v] || VERDICT.fail; return '<span class="ic-v ' + q[2] + '">' + L(q[0], q[1]) + "</span>"; }
  // flag text: [chip en, chip zh, detail en, detail zh, what to do en, zh]
  function flagText(q) {
    var th = res ? res.th : C.TH, h = function (x) { return f2(x) + " h"; };
    switch (q.code) {
      case "nogrowth": return ["NO GROWTH", "未生长", "Max OD only " + f3(q.d) + " above the start (< " + th.noGrowth + ").", "最大 OD 只比起始高 " + f3(q.d) + "（< " + th.noGrowth + "）。", "Expected for a kill; otherwise check the inoculum and the medium.", "杀菌处理属正常；否则检查接种量和培养基。"];
      case "nowin": return ["NO CLEAN EXP. PHASE", "无干净对数期", "No " + res.th.winH + "-h window of ln OD reaches R² " + th.r2 + (q.r2 != null ? " (best " + q.r2.toFixed(3) + ")" : "") + ".", "没有任何 " + res.th.winH + " 小时窗口的 ln OD 达到 R² " + th.r2 + (q.r2 != null ? "（最好 " + q.r2.toFixed(3) + "）" : "") + "。", "Drag the window by hand below, or lower the R² threshold.", "在下面手动拖动窗口，或降低 R² 阈值。"];
      case "toofew": return ["TOO FEW POINTS", "读数太少", "Only " + q.n + " readings between the detection limit and " + th.satFrac + " × max OD; a window needs " + q.w + ".", "在检测下限和 " + th.satFrac + " × 最大 OD 之间只有 " + q.n + " 个读数；一个窗口需要 " + q.w + " 个。", "Read more often, or shorten the window.", "加密读数，或缩短窗口。"];
      case "nodata": return ["NO READINGS", "无读数", "This well has fewer than 3 readings.", "这个孔的读数少于 3 个。", "", ""];
      case "sat": return ["SATURATED", "饱和", (q.n ? q.n + " overflow reading(s); " : "") + "raw OD reaches " + f3(q.raw) + " (≥ " + th.satOD + "): above the reader's linear range.", (q.n ? q.n + " 个溢出读数；" : "") + "原始 OD 达到 " + f3(q.raw) + "（≥ " + th.satOD + "）：超出读板仪线性范围。", "Max OD and AUC read low; µmax is safe (window uses OD up to " + th.satFrac + " × max).", "最大 OD 和 AUC 偏低；µmax 不受影响（窗口只用到 " + th.satFrac + " × 最大 OD）。"];
      case "spike": return ["NOISY POINT", "噪点", q.n + " reading(s) jump off the curve (at " + q.at.map(function (x) { return f2(x); }).join(", ") + " h).", q.n + " 个读数偏离曲线（" + q.at.map(function (x) { return f2(x); }).join("、") + " 小时）。", "Bubbles or condensation. Check that the window avoids them.", "可能是气泡或冷凝。确认窗口避开了这些点。"];
      case "decline": return ["DECLINE", "下降", "OD ends " + Math.round(q.pct) + "% below its maximum.", "结束时 OD 比最大值低 " + Math.round(q.pct) + "%。", "Lysis, aggregation or settling: report max OD, not final OD.", "裂解、聚集或沉降：报告最大 OD 而不是最终 OD。"];
      case "diauxie": return ["DIAUXIE", "二次生长", "Two growth phases: " + f2(q.mu1) + " h⁻¹ around " + h(q.t1) + ", then " + f2(q.mu2) + " h⁻¹ around " + h(q.t2) + ".", "两个生长相：约 " + h(q.t1) + " 时 " + f2(q.mu1) + " h⁻¹，约 " + h(q.t2) + " 时 " + f2(q.mu2) + " h⁻¹。", "µmax is the faster phase; drag the window to measure the other.", "µmax 取较快的一相；拖动窗口可以测另一相。"];
      case "fromstart": return ["GROWING FROM START", "一开始就在生长", "The steepest window starts at the first reading, so the lag can't be measured (set to 0).", "最陡的窗口从第一个读数开始，迟滞期测不出来（记为 0）。", "Inoculate from a lower density or start reading sooner.", "降低接种密度或更早开始读数。"];
      case "fewpts": return ["FEW READINGS", "读数偏少", "Only " + q.n + " readings for a " + q.w + "-point window.", "只有 " + q.n + " 个读数，窗口需要 " + q.w + " 个。", "Read more often.", "加密读数。"];
      case "lodstart": return ["START BELOW 0", "起始 ≤ 0", "The starting OD after blanking is " + f3(q.y0) + "; the lag uses the detection limit instead.", "扣空白后起始 OD 为 " + f3(q.y0) + "；迟滞期改用检测下限计算。", "Check the blank wells.", "检查空白孔。"];
      case "manual": return ["WINDOW SET BY HAND", "手动窗口", "µmax comes from the window you set.", "µmax 来自你设定的窗口。", "", ""];
      case "manualbad": return ["WINDOW EMPTY", "窗口为空", "The window you set holds fewer than 2 usable readings.", "你设定的窗口内可用读数少于 2 个。", "Reset or widen the window.", "重置或加宽窗口。"];
      case "manualneg": return ["WINDOW NOT RISING", "窗口不上升", "ln OD does not rise in the window you set.", "你设定的窗口里 ln OD 没有上升。", "Move the window into the exponential phase.", "把窗口移到对数期。"];
      case "modeldiff": return ["MODEL DISAGREES", "模型不一致", "Gompertz µ " + f2(q.mu) + " h⁻¹ differs from the window µ by more than " + th.modelDiff + "%.", "Gompertz µ " + f2(q.mu) + " h⁻¹ 与窗口 µ 相差超过 " + th.modelDiff + "%。", "Look at the curve shape; the window µ is usually the one to report.", "看一下曲线形状；通常报告窗口 µ。"];
      case "outlier": return ["REPLICATE DISAGREES", "复孔不一致", "µmax is far from the group median (" + f2(q.med) + " h⁻¹).", "µmax 与组中位数（" + f2(q.med) + " h⁻¹）相差很大。", "Look at the well; exclude it only if something went wrong.", "看一下这个孔；确有问题时再排除。"];
      default: return [q.code, q.code, "", "", "", ""];
    }
  }
  function flagChip(q) { var t = flagText(q); return '<span class="ic-f ic-f-' + (q.sev === "bad" ? "bad" : q.sev === "warn" ? "warn" : "info") + '">' + L(t[0], t[1]) + "</span>"; }

  // ---------------------------------------------------------------- render
  function render() {
    var has = hasData();
    document.body.classList.toggle("el-empty", !has);
    $("exampleNote").hidden = !state.example;
    renderMsgs();
    renderRead();
    renderControls();
    if (!has) { res = null; $("wait").hidden = false; renderPlate(); renderGroups(); renderResults(); save(); return; }
    $("wait").hidden = true;
    res = analyse();
    renderPlate();
    renderGroups();
    renderResults();
    renderMeta();
    save();
  }
  function renderMsgs() {
    var box = $("loadMsg");
    if (!lastMsgs && !recordCheck) { box.innerHTML = ""; return; }
    var h = (lastMsgs || []).map(function (m) { return "<span" + (m.ok ? "" : ' class="bad"') + ">" + (m.ok ? "" : "→ ") + esc(L(m.en, m.zh)) + "</span>"; }).join("");
    if (recordCheck) h += "<span" + (recordCheck.ok ? "" : ' class="bad"') + ">" + esc(L(recordCheck.en, recordCheck.zh)) + "</span>";
    box.innerHTML = h;
  }
  function renderRead() {
    var tb = TB();
    if (!tb) { $("srcInfo").textContent = ""; return; }
    $("tableSel").innerHTML = data.tables.map(function (x, i) { return '<option value="' + i + '">' + esc((i + 1) + ". " + (x.label || L("Read ", "读数 ") + (i + 1)).slice(0, 60) + " · " + x.nWells + L(" wells", " 孔")) + "</option>"; }).join("");
    $("tableSel").value = String(data.cur);
    $("tableWrap").hidden = data.tables.length < 2;
    $("unitWrap").hidden = !(tb.guessed && !tb.cycles) && !data.unit[data.cur];
    $("unitSel").value = data.unit[data.cur] || tb.unit;
    $("ivWrap").hidden = !tb.cycles;
    if (document.activeElement !== $("ivIn")) $("ivIn").value = data.iv || "";
    var t = times(), dur = t.length ? t[t.length - 1] - t[0] : 0;
    var st = []; for (var i = 1; i < t.length; i++) st.push(t[i] - t[i - 1]);
    var iv = C.median(st);
    var temp = tb.temp ? C.mean(tb.temp) : null;
    $("srcInfo").innerHTML = "<b>" + esc(data.name) + "</b>" + (data.instrument ? " · " + esc(data.instrument) : "") + " · " + esc(L(tb.nWells + " wells (" + tb.plate + "-well plate) · " + tb.n + " readings, every " + fc(iv * 60, 3) + " min over " + fc(dur, 3) + " h" + (temp != null ? " · " + temp.toFixed(1) + " °C" : ""),
      tb.nWells + " 个孔（" + tb.plate + " 孔板）· " + tb.n + " 个读数，每 " + fc(iv * 60, 3) + " 分钟一次，共 " + fc(dur, 3) + " 小时" + (temp != null ? " · " + temp.toFixed(1) + " °C" : "")));
  }
  function segSet(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); }); }
  function renderControls() {
    var s = state.set;
    segSet("brushSeg", state.brush); segSet("blankSeg", s.blank); segSet("pathSeg", s.path); segSet("modelSeg", s.models);
    segSet("scaleSeg", state.chart.scale); segSet("showSeg", state.chart.show);
    var nx = nextGid();
    $("gidSel").innerHTML = gids().map(function (g) { return '<option value="' + g + '">' + esc(g + " · " + groupName(g)) + "</option>"; }).join("") + '<option value="">' + esc(L("+ new group (" + nx + ")", "+ 新组（" + nx + "）")) + "</option>";
    $("gidSel").value = state.groups[state.gid] ? state.gid : "";
    $("gidSel").parentNode.classList.toggle("is-off", state.brush !== "grp");
    $("brushHint").textContent = {
      grp: L("Tap a well, drag across several, or tap a row letter / column number: they join the group chosen here. Tap a group's well again to take it out.", "点一个孔、拖过几个孔，或点行字母 / 列号：它们会加入这里选的组。再点一次组里的孔可以移出。"),
      blk: L("Medium only, no cells. Their mean at each time point is subtracted from every well.", "只有培养基、没有菌的孔。每个时间点都会从所有孔里减去它们的均值。"),
      off: L("Wells left out of everything (empty, edge or water wells).", "不参与任何计算的孔（空孔、边缘孔或加水的孔）。")
    }[state.brush];
    $("constWrap").hidden = s.blank !== "const";
    if (document.activeElement !== $("constIn")) $("constIn").value = s.blankConst;
    Array.prototype.forEach.call(document.querySelectorAll(".gc-path"), function (el) { el.hidden = s.path !== "on"; });
    if (document.activeElement !== $("volIn")) $("volIn").value = s.vol;
    $("areaSel").value = s.area;
    var pc = C.pathCm(LM.parse(s.vol), C.AREAS[s.area]);
    $("pathInfo").textContent = pc ? L("path ≈ " + pc.toFixed(3) + " cm → OD × " + (1 / pc).toFixed(2), "光程约 " + pc.toFixed(3) + " cm → OD × " + (1 / pc).toFixed(2)) : L("type the volume", "请填体积");
    if (document.activeElement !== $("winIn")) $("winIn").value = s.winH;
    if (document.activeElement !== $("aucIn")) $("aucIn").value = s.tAUC;
    $("refSel").innerHTML = '<option value="">' + L("none", "无") + "</option>" + gids().map(function (g) { return '<option value="' + g + '">' + esc(groupName(g)) + "</option>"; }).join("");
    $("refSel").value = s.ref && state.groups[s.ref] ? s.ref : "";
    var tEff = C.th({ th: thParsed() });
    Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (inp) {
      var k = inp.getAttribute("data-th");
      if (document.activeElement !== inp) inp.value = s.th[k];
      inp.classList.toggle("is-changed", tEff[k] !== C.TH[k]);
    });
    var nCh = thChanged().length;
    $("thSum").textContent = nCh ? L(nCh + " changed from the defaults — results below use your thresholds", "有 " + nCh + " 项与默认值不同——下面的结果按你的阈值判定") : L("when a well is called no growth, contaminated, saturated, diauxic … — change them to suit your organism and reader", "什么情况下判为未生长、污染、饱和、二次生长……——可按你的菌种和读板仪调整");
    $("presetSel").value = state.preset;
    var hintOpt = $("presetSel").querySelector('option[value="hint"]');
    if (hintOpt) hintOpt.disabled = !(data && data.hints);
  }

  // ---- sparklines on the plates
  var sparkMax = 1;
  function spark(w, wide) {
    var tb = TB(); if (!tb || !tb.wells[w]) return "";
    var y = tb.wells[w], t = tb.t, n = y.length, t0 = t[0], t1 = t[n - 1] || 1, d = "", k = 0;
    var lo = sparkMin;
    for (var i = 0; i < n; i += Math.max(1, Math.floor(n / 40))) {
      if (y[i] == null) continue;
      var X = (t[i] - t0) / (t1 - t0 || 1) * 40, Y = 18 - Math.max(0, Math.min(1, (y[i] - lo) / (sparkMax - lo || 1))) * 16;
      d += (k++ ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1);
    }
    void wide;
    return '<svg class="gc-sp" viewBox="0 0 40 20" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/></svg>';
  }
  var sparkMin = 0;
  function sparkScale() {
    var tb = TB(); sparkMax = 0.1; sparkMin = Infinity;
    if (!tb) { sparkMin = 0; return; }
    Object.keys(tb.wells).forEach(function (w) { tb.wells[w].forEach(function (v) { if (v != null) { if (v > sparkMax) sparkMax = v; if (v < sparkMin) sparkMin = v; } }); });
    if (!isFinite(sparkMin)) sparkMin = 0;
  }
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }
  function plateHtml(kind) {
    var d = dims(), h = '<span class="el-corner"></span>', tb = TB();
    for (var j = 1; j <= d.c; j++) h += '<button type="button" class="el-ch ic-hd" data-col="' + j + '"' + (kind === "map" ? " disabled" : "") + ">" + j + "</button>";
    for (var i = 0; i < d.r; i++) {
      h += '<button type="button" class="el-rh ic-hd" data-row="' + i + '"' + (kind === "map" ? " disabled" : "") + ">" + ROWS[i] + "</button>";
      for (var c = 1; c <= d.c; c++) {
        var w = ROWS[i] + c, o = state.layout[w], cls = "el-w", style = "", lab = "", title = w, r = res && res.wells[w];
        var hasV = tb && tb.wells[w];
        if (o && o.t === "smp") {
          var col = colorOf(o.g);
          style = ' style="background:' + hexA(col, kind === "map" ? 0.06 : 0.16) + ";border-color:" + col + '"';
          lab = o.g; title += " · " + groupName(o.g);
          cls += " t-smp";
        } else if (o && o.t === "blk") { cls += " t-blk"; lab = "BLK"; title += " · " + L("blank", "空白"); }
        else cls += " t-none";
        if (state.ex[w]) { cls += " is-ex"; title += " · " + L("excluded", "已排除"); }
        if (kind === "map") {
          if (r) { cls += " v-" + r.verdict; title += " · " + L(VERDICT[r.verdict][0], VERDICT[r.verdict][1]) + (r.mu ? " · µ " + f2(r.mu) + " h⁻¹" : ""); lab = r.mu ? f2(r.mu) : r.verdict === "nogrowth" ? "—" : "!"; }
          else if (o && o.t === "blk" && res && res.blanks[w]) { if (res.blanks[w].contam) { cls += " v-contam"; lab = "BLK!"; title += " · " + L("contaminated", "污染"); } }
          if (selW === w) cls += " is-cur";
        }
        if (!hasV) { cls += " is-nodata"; title += " · " + L("no readings", "无读数"); }
        h += '<button type="button" class="' + cls + '"' + style + ' data-w="' + w + '" title="' + esc(title) + '" aria-label="' + esc(title) + '">' + spark(w) + "<i>" + esc(lab) + "</i></button>";
      }
    }
    return h;
  }
  function renderPlate() {
    var d = dims();
    sparkScale();
    ["plate", "map"].forEach(function (id) {
      var el = $(id);
      el.classList.toggle("gc-384", d.c === 24);
      el.style.gridTemplateColumns = "18px repeat(" + d.c + ", minmax(0, 1fr))";
    });
    $("plate").innerHTML = hasData() ? plateHtml("layout") : "";
    $("map").innerHTML = res ? plateHtml("map") : "";
    $("legend").innerHTML = gids().map(function (g) { return '<span class="ic-lg"><i style="background:' + colorOf(g) + '"></i>' + esc(g + " " + groupName(g)) + "</span>"; }).join("") +
      '<span class="el-lg t-blk">' + L("blank", "空白") + '</span><span class="qp-lg-ex">' + L("excluded", "已排除") + "</span>";
    $("mapLegend").innerHTML = ["ok", "check", "nogrowth", "fail"].map(function (v) { return '<span class="gc-lg v-' + v + '"><i></i>' + L(VERDICT[v][0], VERDICT[v][1]) + "</span>"; }).join("") + '<span class="gc-lg v-contam"><i></i>' + L("contaminated blank", "污染的空白") + "</span>" + '<span class="gc-lg"><small>' + L("number = µmax (h⁻¹)", "数字 = µmax (h⁻¹)") + "</small></span>";
  }
  function renderGroups() {
    var ids = gids();
    $("grpCount").textContent = ids.length ? String(ids.length) : "";
    $("grpRows").innerHTML = ids.length ? ids.map(function (g) {
      var ws = wellsOf(g);
      return '<tr><td class="nm"><span class="ic-sw" style="background:' + colorOf(g) + '"></span>' + g + '</td><td><input type="text" class="pp-in pp-name" data-g="' + g + '" value="' + esc(groupName(g)) + '" aria-label="' + g + ' name"></td><td class="gc-wl">' + esc(ws.length ? ws.length + ": " + ws.join(" ") : L("no wells yet — choose it above and tap wells", "还没有孔——在上面选中它再点孔")) + '</td><td><button type="button" class="ic-x" data-delg="' + g + '" title="' + esc(L("Remove this group (its wells become unused)", "删除这个组（它的孔变为不用）")) + '" aria-label="remove">×</button></td></tr>';
    }).join("") : '<tr><td colspan="4" class="qp-none">' + L("No groups yet — choose GROUP and tap wells, or apply a common layout.", "还没有组——选“组”再点孔，或套用常用布局。") + "</td></tr>";
  }

  // ---------------------------------------------------------------- charts
  function niceTicks(a, b, n) {
    if (!(b > a)) return [a];
    var step = Math.pow(10, Math.floor(Math.log10((b - a) / n))), err = (b - a) / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var out = [];
    for (var t = Math.ceil(a / step - 1e-9) * step; t <= b + 1e-9; t += step) out.push(Math.round(t / step) * step);
    return out;
  }
  var CSS_EXPORT = '<style>text{font-family:"IBM Plex Sans",Helvetica,Arial,sans-serif;font-size:12px;fill:#4A5655}.g{stroke:#E8E4D8}.ax{stroke:#1B2224;stroke-width:1.2}.lg{fill:#1B2224}</style>';
  // frame: {W, H, m, x0, x1, y0, y1, log} → {X, Y, svg-start}
  function frame(o) {
    var m = o.m, W = o.W, H = o.H;
    var ly = function (v) { return Math.log10(Math.max(v, o.y0)); };
    var X = function (x) { return m.l + (x - o.x0) / (o.x1 - o.x0 || 1) * (W - m.l - m.r); };
    var Y = o.log ? function (y) { return m.t + (1 - (ly(y) - Math.log10(o.y0)) / (Math.log10(o.y1) - Math.log10(o.y0))) * (H - m.t - m.b); }
      : function (y) { return m.t + (1 - (Math.max(o.y0, Math.min(o.y1, y)) - o.y0) / (o.y1 - o.y0 || 1)) * (H - m.t - m.b); };
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(o.label || "") + '">' + (o.forExport ? CSS_EXPORT + '<rect width="' + W + '" height="' + H + '" fill="#fff"/>' : "");
    niceTicks(o.x0, o.x1, 8).forEach(function (t) { var gx = X(t).toFixed(1); s += '<line class="g" x1="' + gx + '" x2="' + gx + '" y1="' + m.t + '" y2="' + (H - m.b) + '"/><text x="' + gx + '" y="' + (H - m.b + 16) + '" text-anchor="middle">' + LM.fmtPlain(t, 4) + "</text>"; });
    var yt;
    if (o.log) { yt = []; for (var e = Math.floor(Math.log10(o.y0)); e <= Math.ceil(Math.log10(o.y1)); e++) [1, 2, 5].forEach(function (k) { var v = k * Math.pow(10, e); if (v >= o.y0 * 0.999 && v <= o.y1 * 1.001) yt.push(v); }); }
    else yt = niceTicks(o.y0, o.y1, 6);
    yt.forEach(function (t) { var gy = Y(t).toFixed(1); s += '<line class="g" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (m.l - 6) + '" y="' + (+gy + 4) + '" text-anchor="end">' + LM.fmtPlain(+t.toPrecision(3), 3) + "</text>"; });
    s += '<line class="ax" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (H - m.b) + '" y2="' + (H - m.b) + '"/><line class="ax" x1="' + m.l + '" x2="' + m.l + '" y1="' + m.t + '" y2="' + (H - m.b) + '"/>';
    if (o.xlab) s += '<text x="' + ((m.l + W - m.r) / 2) + '" y="' + (H - m.b + 34) + '" text-anchor="middle">' + esc(o.xlab) + "</text>";
    if (o.ylab) s += '<text transform="translate(14 ' + ((m.t + H - m.b) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(o.ylab) + "</text>";
    return { X: X, Y: Y, s: s };
  }
  function pathOf(t, y, X, Y, ok) {
    var d = "", pen = false;
    for (var i = 0; i < t.length; i++) {
      if (y[i] == null || !isFinite(y[i]) || (ok && !ok(y[i]))) { pen = false; continue; }
      d += (pen ? "L" : "M") + X(t[i]).toFixed(1) + " " + Y(y[i]).toFixed(1); pen = true;
    }
    return d;
  }
  // group mean ± SD of the blanked curves
  function groupCurve(o) {
    var t = times(), m = [], s = [];
    for (var i = 0; i < t.length; i++) {
      var v = o.used.map(function (w) { return res.wells[w].yb[i]; }).filter(function (x) { return x != null && isFinite(x); });
      m.push(C.mean(v)); s.push(C.sd(v));
    }
    return { m: m, s: s };
  }
  function overlaySvg(forExport) {
    var t = times(), log = state.chart.scale === "log", groups = res.groups.filter(function (o) { return o.used.length; });
    if (!groups.length) return "";
    var legendRows = Math.ceil(groups.length / 4), W = 900, H = 420 + legendRows * 20;
    var ymax = 0.05;
    groups.forEach(function (o) { o.used.forEach(function (w) { res.wells[w].yb.forEach(function (v) { if (v != null && v > ymax) ymax = v; }); }); });
    var lo = Math.max(res.th.lod, 1e-3);
    var F = frame({ W: W, H: H, m: { l: 60, r: 16, t: 14, b: 58 + legendRows * 20 }, x0: t[0], x1: t[t.length - 1], y0: log ? lo : Math.min(0, -0.02 * ymax), y1: log ? Math.pow(10, Math.ceil(Math.log10(ymax * 1.05) * 2) / 2) : ymax * 1.06, log: log, forExport: forExport, label: L("Growth curves", "生长曲线"), xlab: L("Time (h)", "时间（小时）"), ylab: L("OD (blanked)", "OD（扣空白）") + (res.path ? L(", 1 cm", "，1 cm") : "") });
    var s = F.s, ok = log ? function (v) { return v >= lo; } : null;
    groups.forEach(function (o) {
      var col = colorOf(o.id), dash = dashOf(o.id);
      if (state.chart.show === "wells") {
        o.used.forEach(function (w) { s += '<path d="' + pathOf(t, res.wells[w].yb, F.X, F.Y, ok) + '" fill="none" stroke="' + col + '" stroke-width="1.2" stroke-opacity=".8"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "><title>" + esc(w + " · " + o.name) + "</title></path>"; });
      } else {
        var gc = groupCurve(o), up = [], dn = [];
        for (var i = 0; i < t.length; i++) {
          if (gc.m[i] == null) continue;
          var sd = gc.s[i] || 0;
          if (log && gc.m[i] - sd < lo) { up.push([t[i], Math.max(lo, gc.m[i] + sd)]); dn.push([t[i], lo]); }
          else if (!log || gc.m[i] >= lo) { up.push([t[i], gc.m[i] + sd]); dn.push([t[i], gc.m[i] - sd]); }
        }
        if (up.length > 1) s += '<path d="M' + up.map(function (p) { return F.X(p[0]).toFixed(1) + " " + F.Y(p[1]).toFixed(1); }).join("L") + "L" + dn.reverse().map(function (p) { return F.X(p[0]).toFixed(1) + " " + F.Y(p[1]).toFixed(1); }).join("L") + 'z" fill="' + col + '" fill-opacity=".14" stroke="none"/>';
        s += '<path d="' + pathOf(t, gc.m, F.X, F.Y, ok) + '" fill="none" stroke="' + col + '" stroke-width="2"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "><title>" + esc(o.name) + "</title></path>";
      }
    });
    // legend
    var ly0 = H - legendRows * 20 - 8;
    groups.forEach(function (o, k) {
      var lx = 60 + (k % 4) * 210, ly = ly0 + Math.floor(k / 4) * 20, dash = dashOf(o.id);
      s += '<line x1="' + lx + '" x2="' + (lx + 22) + '" y1="' + (ly - 4) + '" y2="' + (ly - 4) + '" stroke="' + colorOf(o.id) + '" stroke-width="2.5"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + '/><text class="lg" x="' + (lx + 28) + '" y="' + ly + '">' + esc(o.name.slice(0, 26)) + "</text>";
    });
    return s + "</svg>";
  }
  // per-well charts: OD (linear) and ln OD with the window
  function wellSvgs(w, forExport) {
    var r = res.wells[w], t = times(), y = r.yb, th = res.th, col = colorOf(r.g);
    var tb = TB(), sat = tb.sat[w] || [];
    var vals = y.filter(function (v) { return v != null && isFinite(v); });
    var ymax = Math.max(0.05, Math.max.apply(null, vals)), ymin = Math.min(0, Math.min.apply(null, vals));
    var W = 560, H = 300, m = { l: 56, r: 12, t: 12, b: 44 };
    var A = frame({ W: W, H: H, m: m, x0: t[0], x1: t[t.length - 1], y0: ymin - 0.02 * ymax, y1: ymax * 1.06, forExport: forExport, label: w + " OD", xlab: L("Time (h)", "时间（小时）"), ylab: L("OD (blanked)", "OD（扣空白）") });
    var a = A.s;
    if (r.win) a += '<rect x="' + A.X(r.win.t1).toFixed(1) + '" y="' + m.t + '" width="' + Math.max(1, A.X(r.win.t2) - A.X(r.win.t1)).toFixed(1) + '" height="' + (H - m.t - m.b) + '" fill="#257de0" fill-opacity=".1"/>';
    if (r.logistic) { var dl = ""; for (var i = 0; i <= 120; i++) { var tt = t[0] + i / 120 * (t[t.length - 1] - t[0]); dl += (i ? "L" : "M") + A.X(tt).toFixed(1) + " " + A.Y(C.logistic(r.logistic, tt - r.logistic.t0)).toFixed(1); } a += '<path d="' + dl + '" fill="none" stroke="#6a4ce2" stroke-width="1.5" stroke-dasharray="5 3"><title>logistic</title></path>'; }
    a += '<path d="' + pathOf(t, C.smooth(y.map(function (v, i) { return sat[i] ? null : v; })), A.X, A.Y) + '" fill="none" stroke="' + col + '" stroke-width="1.6"/>';
    y.forEach(function (v, i) {
      if (v == null || !isFinite(v)) return;
      var spike = r.spikes && r.spikes.indexOf(i) >= 0;
      a += '<circle cx="' + A.X(t[i]).toFixed(1) + '" cy="' + A.Y(v).toFixed(1) + '" r="' + (spike ? 3.6 : 2.2) + '" fill="' + (spike ? "#ec4647" : "#fff") + '" stroke="' + (spike ? "#ec4647" : "#1B2224") + '" stroke-width="1"/>';
    });
    if (r.maxOD != null) a += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + A.Y(r.maxOD).toFixed(1) + '" y2="' + A.Y(r.maxOD).toFixed(1) + '" stroke="#8A918C" stroke-dasharray="3 3"/><text x="' + (W - m.r - 4) + '" y="' + (A.Y(r.maxOD) - 5).toFixed(1) + '" text-anchor="end">max ' + f3(r.maxOD) + "</text>";
    a += "</svg>";
    // ln OD
    var lt = [], lz = [];
    y.forEach(function (v, i) { if (v != null && v > 0) { lt.push(t[i]); lz.push(Math.log(v)); } });
    var zmin = Math.min.apply(null, lz.length ? lz : [-6]), zmax = Math.max.apply(null, lz.length ? lz : [0]);
    zmin = Math.max(zmin, Math.log(th.lod) - 1.5);
    var B = frame({ W: W, H: H, m: m, x0: t[0], x1: t[t.length - 1], y0: Math.floor(zmin), y1: Math.ceil(zmax + 0.2), forExport: forExport, label: w + " ln OD", xlab: L("Time (h)", "时间（小时）"), ylab: "ln OD" });
    var b = B.s;
    b += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + B.Y(Math.log(th.lod)).toFixed(1) + '" y2="' + B.Y(Math.log(th.lod)).toFixed(1) + '" stroke="#8A918C" stroke-dasharray="2 3"/><text x="' + (W - m.r - 4) + '" y="' + (B.Y(Math.log(th.lod)) + 13).toFixed(1) + '" text-anchor="end">' + esc(L("detection limit", "检测下限")) + "</text>";
    if (r.maxOD > 0) b += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + B.Y(Math.log(th.satFrac * r.maxOD)).toFixed(1) + '" y2="' + B.Y(Math.log(th.satFrac * r.maxOD)).toFixed(1) + '" stroke="#8A918C" stroke-dasharray="2 3"/><text x="' + (m.l + 4) + '" y="' + (B.Y(Math.log(th.satFrac * r.maxOD)) - 4).toFixed(1) + '">' + th.satFrac + " × max OD</text>";
    if (r.gompertz && r.y0 > 0) { var dg = ""; for (var k = 0; k <= 120; k++) { var tg = t[0] + k / 120 * (t[t.length - 1] - t[0]); dg += (k ? "L" : "M") + B.X(tg).toFixed(1) + " " + B.Y(Math.log(r.gompertz.y0) + C.gompertz(r.gompertz, tg)).toFixed(1); } b += '<path d="' + dg + '" fill="none" stroke="#f47230" stroke-width="1.5" stroke-dasharray="5 3"><title>Gompertz</title></path>'; }
    if (r.win) {
      var x1 = B.X(r.win.t1), x2 = B.X(r.win.t2);
      b += '<rect class="gc-win" x="' + x1.toFixed(1) + '" y="' + m.t + '" width="' + Math.max(1, x2 - x1).toFixed(1) + '" height="' + (H - m.t - m.b) + '" fill="#257de0" fill-opacity=".1"/>';
      // the tangent from the lag to the top of the window
      var ta = r.lag != null ? r.lag + t[0] : r.win.t1, tz = Math.min(t[t.length - 1], r.win.t2 + 0.5);
      b += '<line x1="' + B.X(ta).toFixed(1) + '" y1="' + B.Y(r.win.icpt + r.win.slope * ta).toFixed(1) + '" x2="' + B.X(tz).toFixed(1) + '" y2="' + B.Y(r.win.icpt + r.win.slope * tz).toFixed(1) + '" stroke="#257de0" stroke-width="2"/>';
      if (r.lag != null && r.y0 > 0) b += '<line x1="' + B.X(t[0]).toFixed(1) + '" x2="' + B.X(ta).toFixed(1) + '" y1="' + B.Y(Math.log(r.y0)).toFixed(1) + '" y2="' + B.Y(Math.log(r.y0)).toFixed(1) + '" stroke="#257de0" stroke-dasharray="3 3"/><text x="' + (B.X(ta) + 4).toFixed(1) + '" y="' + (B.Y(Math.log(r.y0)) + 14).toFixed(1) + '" fill="#257de0">λ ' + f2(r.lag) + " h</text>";
    }
    y.forEach(function (v, i) {
      if (v == null || !(v > 0) || Math.log(v) < zmin - 0.5) return;
      var inW = r.win && t[i] >= r.win.t1 - 1e-9 && t[i] <= r.win.t2 + 1e-9;
      b += '<circle cx="' + B.X(t[i]).toFixed(1) + '" cy="' + B.Y(Math.log(v)).toFixed(1) + '" r="2.4" fill="' + (inW ? "#257de0" : "#fff") + '" stroke="' + (inW ? "#fff" : "#1B2224") + '" stroke-width="1"/>';
    });
    if (r.win && !forExport) {
      [["1", r.win.t1], ["2", r.win.t2]].forEach(function (q) {
        var hx = B.X(q[1]).toFixed(1);
        b += '<g class="gc-handle" data-h="' + q[0] + '" tabindex="0" role="slider" aria-label="' + esc(q[0] === "1" ? L("window start", "窗口起点") : L("window end", "窗口终点")) + '" aria-valuenow="' + q[1].toFixed(2) + '"><line x1="' + hx + '" x2="' + hx + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#257de0" stroke-width="2"/><rect x="' + (hx - 7) + '" y="' + (m.t + (H - m.t - m.b) / 2 - 14) + '" width="14" height="28" rx="3" fill="#257de0"/><rect x="' + (hx - 14) + '" y="' + m.t + '" width="28" height="' + (H - m.t - m.b) + '" fill="transparent"/></g>';
      });
    }
    b += "</svg>";
    return { od: a, ln: b, frame: B, W: W };
  }
  function dotsSvg(forExport) {
    var gs = res.groups.filter(function (o) { return o.used.length; });
    if (!gs.length) return "";
    var W = 900, H = 300, m = { l: 60, r: 16, t: 14, b: 70 };
    var mus = []; gs.forEach(function (o) { o.mu.values.forEach(function (v) { mus.push(v); }); });
    var ymax = Math.max(0.1, Math.max.apply(null, mus.length ? mus : [1])) * 1.12;
    var F = frame({ W: W, H: H, m: m, x0: 0, x1: gs.length, y0: 0, y1: ymax, forExport: forExport, label: L("µmax per well", "各孔 µmax"), ylab: "µmax (h⁻¹)" });
    // remove the numeric x labels of the frame (categories here)
    var s = F.s.replace(/<text x="[\d.]+" y="[\d.]+" text-anchor="middle">[\d.]+<\/text>/g, "").replace(/<line class="g" x1="([\d.]+)" x2="\1"[^>]*\/>/g, "");
    var bw = (W - m.l - m.r) / gs.length;
    gs.forEach(function (o, k) {
      var cx = m.l + bw * (k + 0.5), col = colorOf(o.id);
      o.grow.forEach(function (w, j) {
        var v = res.wells[w].mu, jx = cx + (j - (o.grow.length - 1) / 2) * Math.min(7, bw / (o.grow.length + 2));
        var out = o.outliers.indexOf(w) >= 0;
        s += '<circle cx="' + jx.toFixed(1) + '" cy="' + F.Y(v).toFixed(1) + '" r="4" fill="' + (out ? "#fff" : col) + '" stroke="' + col + '" stroke-width="1.5"><title>' + esc(w + " · " + f2(v) + " h⁻¹") + "</title></circle>";
      });
      if (o.mu.mean != null) {
        s += '<line x1="' + (cx - bw * 0.28).toFixed(1) + '" x2="' + (cx + bw * 0.28).toFixed(1) + '" y1="' + F.Y(o.mu.mean).toFixed(1) + '" y2="' + F.Y(o.mu.mean).toFixed(1) + '" stroke="#1B2224" stroke-width="2"/>';
        if (o.mu.sd != null) s += '<line x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + F.Y(o.mu.mean - o.mu.sd).toFixed(1) + '" y2="' + F.Y(o.mu.mean + o.mu.sd).toFixed(1) + '" stroke="#1B2224" stroke-width="1.2"/>';
      } else s += '<text x="' + cx.toFixed(1) + '" y="' + (H - m.b - 8) + '" text-anchor="middle">' + esc(o.verdict === "nogrowth" ? L("no growth", "未生长") : "—") + "</text>";
      var nm = o.name.length > 16 ? o.name.slice(0, 15) + "…" : o.name;
      s += '<text class="lg" x="' + cx.toFixed(1) + '" y="' + (H - m.b + 18) + '" text-anchor="middle">' + esc(nm) + "</text>";
    });
    return s + "</svg>";
  }

  // ---------------------------------------------------------------- results
  function renderResults() {
    if (!res) { ["warnings", "summary", "chart", "resRows", "detail", "methods", "algo", "dots"].forEach(function (id) { $(id).innerHTML = ""; }); return; }
    var ws = [];
    res.plateFlags.forEach(function (q) {
      if (q.code === "contam") ws.push(["Blank well" + (q.wells.length > 1 ? "s " : " ") + q.wells.join(", ") + " grew (ΔOD ≥ " + res.th.contam + "): suspected contamination, left out of the blank.", "空白孔 " + q.wells.join("、") + " 长了菌（ΔOD ≥ " + res.th.contam + "）：疑似污染，已不参与扣空白。"]);
      if (q.code === "noblank") ws.push(["No blank wells are marked, so each well's own first readings are subtracted. Mark medium-only wells as BLANK in step 2 for a better start OD and lag.", "没有标出空白孔，所以改为减去每个孔自己最初的读数。在第 2 步把只有培养基的孔标为“空白”，起始 OD 和迟滞期会更准。"]);
      if (q.code === "allcontam") ws.push(["Every blank well grew, so each well's own first readings are subtracted instead.", "所有空白孔都长了菌，所以改为减去每个孔自己最初的读数。"]);
      if (q.code === "evap") ws.push(["Blank wells drift by " + f3(q.drift) + " OD over the run: evaporation or condensation.", "空白孔在整个过程中漂移了 " + f3(q.drift) + " OD：可能是蒸发或冷凝。"]);
    });
    var tb = TB();
    if (tb.dupTimes) ws.push([tb.dupTimes + " time points repeat or go backwards — check the time column.", "有 " + tb.dupTimes + " 个时间点重复或倒退——请检查时间列。"]);
    if (tb.guessed && !tb.cycles && !data.unit[data.cur]) ws.push(["The time unit was guessed as " + ({ s: "seconds", min: "minutes", h: "hours" }[tb.unit] || tb.unit) + " — check TIME UNIT in step 1.", "时间单位是推测的（" + ({ s: "秒", min: "分钟", h: "小时" }[tb.unit] || tb.unit) + "）——请在第 1 步核对“时间单位”。"]);
    if (tb.cycles && !(LM.parse(data.iv) > 0)) ws.push(["The file has cycle numbers but no times — type the interval in step 1 (10 min assumed).", "文件里只有循环序号没有时间——请在第 1 步填读数间隔（暂按 10 分钟）。"]);
    var noWells = Object.keys(res.wells).length === 0;
    if (noWells) ws.push(["No wells are in a group yet — mark them in step 2.", "还没有孔被分组——请在第 2 步标出。"]);
    $("warnings").innerHTML = ws.map(function (w) { return "<li><b>" + L("CHECK", "检查") + "</b>" + esc(L(w[0], w[1])) + "</li>"; }).join("");
    var all = Object.keys(res.wells).filter(function (w) { return !res.wells[w].ex; }), n = { ok: 0, check: 0, nogrowth: 0, fail: 0 };
    all.forEach(function (w) { n[res.wells[w].verdict]++; });
    var fast = res.groups.filter(function (o) { return o.mu.mean; }).sort(function (a, b) { return b.mu.mean - a.mu.mean; })[0];
    $("summary").innerHTML = '<span><b>' + n.ok + "</b> " + L("OK", "正常") + '</span><span class="' + (n.check ? "is-w" : "") + '"><b>' + n.check + "</b> " + L("check", "需检查") + "</span><span><b>" + n.nogrowth + "</b> " + L("no growth", "未生长") + '</span><span class="' + (n.fail ? "is-w" : "") + '"><b>' + n.fail + "</b> " + L("no µmax", "无 µmax") + '</span><span class="el-sum-r">' + esc(L(res.groups.length + " groups · " + all.length + " wells", res.groups.length + " 组 · " + all.length + " 个孔") + (fast ? L(" · fastest: " + fast.name + " " + f2(fast.mu.mean) + " h⁻¹", " · 最快：" + fast.name + " " + f2(fast.mu.mean) + " h⁻¹") : "")) + "</span>";
    $("chart").innerHTML = overlaySvg(false);
    $("relHead").hidden = !res.ref;
    $("resRows").innerHTML = res.groups.length ? res.groups.map(function (o) {
      var flags = {};
      o.used.forEach(function (w) { res.wells[w].flags.forEach(function (q) { if (q.sev !== "info" || q.code === "diauxie" || q.code === "decline") flags[q.code] = (flags[q.code] || 0) + 1; }); });
      var chips = Object.keys(flags).map(function (c) { var t = flagText({ code: c, at: [], d: 0, raw: 0 }); return '<span class="ic-f ic-f-' + (/^(nogrowth|nowin|toofew|nodata)$/.test(c) ? "bad" : /^(diauxie|decline|manual)$/.test(c) ? "info" : "warn") + '">' + L(t[0], t[1]) + " ×" + flags[c] + "</span>"; }).join(" ");
      var rel = !res.ref ? "" : '<td class="n">' + (o.id === res.ref ? '<span class="ic-dim">REF</span>' : o.rel != null ? "×" + f2(o.rel) + (o.p != null ? "<br><small>" + (o.p < 0.001 ? "p < 0.001" : "p = " + o.p.toFixed(3)) + "</small>" : "") : "—") + "</td>";
      return '<tr data-g="' + o.id + '" class="' + (selG === o.id ? "is-sel" : "") + '"><td class="ic-name"><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + '</td><td class="n">' + o.mu.n + (o.used.length !== o.mu.n ? "<small>/" + o.used.length + "</small>" : "") + '</td><td class="n"><b>' + pm(o.mu.mean, o.mu.sd, f2).replace(/<\/?b>/g, "") + '</b></td><td class="n">' + (o.td ? min1(o.td) + (o.tdSd != null ? " <small>± " + min1(o.tdSd) + "</small>" : "") : "—") + '</td><td class="n">' + pm(o.lag.mean, o.lag.sd, f2) + '</td><td class="n">' + pm(o.maxOD.mean, o.maxOD.sd, f3) + '</td><td class="n">' + pm(o.auc.mean, o.auc.sd, f2) + "</td>" + rel + "<td>" + verdictHtml(o.verdict) + (chips ? '<div class="ic-flags">' + chips + "</div>" : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="9" class="qp-none">' + L("No groups yet — mark them in step 2.", "还没有组——请在第 2 步标出。") + "</td></tr>";
    if (selG && !res.groups.some(function (o) { return o.id === selG; })) { selG = null; selW = null; }
    if (selW && !res.wells[selW]) selW = null;
    renderDetail();
    $("dots").innerHTML = dotsSvg(false) ? dotsSvg(false) + '<figcaption>' + esc(L("µmax of every well (open circle = replicate that disagrees); bar = group mean ± SD.", "每个孔的 µmax（空心圆 = 不一致的复孔）；横线 = 组均值 ± SD。")) + "</figcaption>" : "";
    $("methods").textContent = methods();
    $("algo").textContent = L("Calculated with labmate.tools 12.1 Microbial Growth Curve Analyzer, algorithm " + C.ALGO + ", " + new Date().toISOString().slice(0, 10) + ".", "由 labmate.tools 12.1 微生物生长曲线分析计算，算法 " + C.ALGO + "，" + new Date().toISOString().slice(0, 10) + "。");
  }
  function renderDetail() {
    var o = selG ? res.groups.filter(function (x) { return x.id === selG; })[0] : null;
    if (!o) { $("detail").innerHTML = ""; return; }
    var h = '<div class="dt-work-h"><span>' + L("GROUP", "组") + '</span><b><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + "</b> " + verdictHtml(o.verdict) + '<button type="button" class="lm-link ic-close" id="closeDetail">' + L("CLOSE", "关闭") + "</button></div>";
    h += '<div class="mm-wrap"><table class="pp-table el-res gc-wells"><thead><tr><th>' + L("WELL", "孔") + '</th><th class="n">µmax <small>h⁻¹</small></th><th class="n">R²</th><th class="n">' + L("WINDOW", "窗口") + ' <small>h</small></th><th class="n">' + L("DOUBLING", "倍增") + ' <small>min</small></th><th class="n">' + L("LAG", "迟滞") + ' <small>h</small></th><th class="n">' + L("MAX OD", "最大 OD") + '</th><th class="n">AUC</th><th>' + L("VERDICT", "判定") + "</th></tr></thead><tbody>";
    o.wells.forEach(function (w) {
      var r = res.wells[w];
      h += '<tr data-w="' + w + '" class="' + (selW === w ? "is-sel" : "") + (r.ex ? " is-dim" : "") + '"><td class="nm">' + w + (r.ex ? ' <small>' + L("excluded", "已排除") + "</small>" : "") + '</td><td class="n"><b>' + f2(r.mu) + "</b>" + (r.win && r.win.manual ? " ✎" : "") + '</td><td class="n">' + (r.r2 != null ? r.r2.toFixed(3) : "—") + '</td><td class="n">' + (r.win ? f2(r.win.t1) + "–" + f2(r.win.t2) : "—") + '</td><td class="n">' + min1(r.td) + '</td><td class="n">' + f2(r.lag) + '</td><td class="n">' + f3(r.maxOD) + '</td><td class="n">' + f2(r.auc) + "</td><td>" + verdictHtml(r.verdict) + " " + r.flags.filter(function (q) { return q.code !== "nogrowth"; }).map(flagChip).join(" ") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    if (selW && res.wells[selW] && res.wells[selW].g === o.id) h += wellDetail(selW);
    else h += '<p class="cs-hint">' + L("Tap a well for its curve and window.", "点一个孔查看它的曲线和窗口。") + "</p>";
    $("detail").innerHTML = h;
  }
  function wellDetail(w) {
    var r = res.wells[w], g = res.groups.filter(function (x) { return x.id === r.g; })[0], i = g.wells.indexOf(w);
    var sv = wellSvgs(w, false);
    var h = '<div class="gc-wd" id="wellDetail"><div class="dt-work-h"><span>' + L("WELL", "孔") + "</span><b>" + w + "</b> " + verdictHtml(r.verdict) +
      '<span class="gc-nav"><button type="button" class="lm-link" data-nav="-1"' + (i > 0 ? "" : " disabled") + ">← " + L("PREV", "上一个") + '</button><button type="button" class="lm-link" data-nav="1"' + (i < g.wells.length - 1 ? "" : " disabled") + ">" + L("NEXT", "下一个") + " →</button></span></div>";
    h += '<div class="ic-dgrid gc-dgrid"><figure class="el-chart ic-dchart">' + sv.od + "<figcaption>" + esc(L("Blanked OD; line = 3-point running median; red = noisy point; shaded = µmax window" + (r.logistic ? "; dashed = logistic fit" : "") + ".", "扣空白后的 OD；线 = 3 点滑动中位数；红点 = 噪点；阴影 = µmax 窗口" + (r.logistic ? "；虚线 = logistic 拟合" : "") + "。")) + '</figcaption></figure><figure class="el-chart ic-dchart gc-lnchart" id="lnChart">' + sv.ln + "<figcaption>" + esc(L("ln OD: blue points are in the window; drag its edges to change it" + (r.gompertz ? "; dashed = Gompertz fit" : "") + ".", "ln OD：蓝点在窗口内；拖动窗口两边可以修改" + (r.gompertz ? "；虚线 = Gompertz 拟合" : "") + "。")) + "</figcaption></figure></div>";
    var row = function (k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; };
    h += '<div class="gc-wgrid"><dl class="el-dl">' +
      row("µmax", r.mu ? "<b>" + r.mu.toFixed(3) + "</b> h⁻¹" + (r.seMu ? " <small>± " + r.seMu.toFixed(3) + " SE</small>" : "") + (r.win ? " · R² " + r.win.r2.toFixed(4) + " · " + r.win.n + L(" readings, ", " 个读数，") + f2(r.win.t1) + "–" + f2(r.win.t2) + " h" + (r.win.manual ? L(" (set by hand)", "（手动）") : "") : "") : "—") +
      row(L("Doubling time", "倍增时间"), r.td ? min1(r.td) + " min" : "—") +
      row(L("Lag", "迟滞期"), r.lag != null ? f2(r.lag) + " h" : "—") +
      row(L("Start / max / final OD", "起始 / 最大 / 最终 OD"), f3(r.y0) + " / " + f3(r.maxOD) + (r.tMax != null ? " <small>@ " + f2(r.tMax) + " h</small>" : "") + " / " + f3(r.finalOD)) +
      row("AUC", f2(r.auc) + " OD·h" + (res.tAUC ? L(" (to ", "（到 ") + res.tAUC + " h" + L(")", "）") : "")) +
      (r.gens != null ? row(L("Generations", "代数"), f2(r.gens)) : "") +
      (r.logistic ? row("Logistic", "K " + f3(r.logistic.K) + " · r " + f2(r.logistic.r) + " h⁻¹ · t<sub>d</sub> " + min1(r.logistic.td) + " min" + (r.logistic.converged ? "" : L(" · NOT converged", " · 未收敛"))) : "") +
      (r.gompertz ? row("Gompertz", "A " + f2(r.gompertz.A) + " · µ<sub>m</sub> " + f2(r.gompertz.mu) + " h⁻¹ · λ " + f2(r.gompertz.lag - times()[0]) + " h" + (r.gompertz.converged ? "" : L(" · NOT converged", " · 未收敛"))) : "") +
      "</dl><div>";
    var fl = r.flags.filter(function (q) { return q.code !== "nogrowth" || true; });
    if (fl.length) h += '<ul class="ic-fl">' + fl.map(function (q) { var t = flagText(q); return "<li>" + flagChip(q) + " " + esc(L(t[2], t[3])) + (t[4] ? ' <span class="ic-do">→ ' + esc(L(t[4], t[5])) + "</span>" : "") + "</li>"; }).join("") + "</ul>";
    else h += '<p class="cs-hint">' + L("No flags: a clean exponential phase.", "没有提示：对数期很干净。") + "</p>";
    h += '<div class="gc-wtools"><label><span class="presets-k">' + L("WINDOW FROM", "窗口从") + '</span><input type="text" class="pp-in qp-num" id="winFrom" inputmode="decimal" value="' + (r.win ? f2(r.win.t1) : "") + '"></label><label><span class="presets-k">' + L("TO (H)", "到（小时）") + '</span><input type="text" class="pp-in qp-num" id="winTo" inputmode="decimal" value="' + (r.win ? f2(r.win.t2) : "") + '"></label><button type="button" class="lm-link" id="winSet">' + L("SET WINDOW", "设定窗口") + "</button>" +
      (state.over[w] ? '<button type="button" class="lm-link" id="winReset">' + L("BACK TO AUTOMATIC", "恢复自动") + "</button>" : "") +
      '<button type="button" class="lm-link" id="exWell">' + (state.ex[w] ? L("USE THIS WELL AGAIN", "恢复这个孔") : L("EXCLUDE THIS WELL", "排除这个孔")) + "</button></div>";
    h += "</div></div></div>";
    return h;
  }

  // ---------------------------------------------------------------- methods
  function methods() {
    if (!res || !res.groups.length) return "";
    var s = state.set, m = state.meta, zh = lang === "zh", th = res.th, t = times(), tb = TB();
    var st = []; for (var i = 1; i < t.length; i++) st.push(t[i] - t[i - 1]);
    var iv = Math.round((C.median(st) || 0) * 60 * 10) / 10, dur = Math.round((t[t.length - 1] - t[0]) * 10) / 10;
    var wl = tb.wavelength || 600, w = C.winPts(t, th);
    var nB = res.goodBlanks.length, nC = (res.plateFlags.filter(function (q) { return q.code === "contam"; })[0] || { wells: [] }).wells.length;
    var nEx = Object.keys(state.ex).filter(function (x) { return res.wells[x]; }).length, nMan = Object.keys(state.over).filter(function (x) { return res.wells[x] && !res.wells[x].ex; }).length;
    var reps = res.groups.map(function (o) { return o.used.length; }).filter(Boolean), rlo = Math.min.apply(null, reps), rhi = Math.max.apply(null, reps);
    var ref = res.ref ? res.groups.filter(function (o) { return o.id === res.ref; })[0] : null;
    var path = res.path;
    if (zh) {
      return (m.org ? m.org + "在" : "微生物在") + (m.medium ? m.medium + "中" : "") + "于 " + tb.plate + " 孔板中培养" + (m.temp ? "（" + m.temp + "）" : "") + "，用" + (m.reader || data.instrument || "酶标仪") + "每 " + iv + " 分钟测一次 " + wl + " nm 吸光度，共 " + dur + " 小时；每组 " + (rlo === rhi ? rlo : rlo + "–" + rhi) + " 个复孔。" +
        (res.mode === "plate" ? "每个时间点减去 " + nB + " 个培养基空白孔的均值" + (nC ? "（" + nC + " 个 ΔOD ≥ " + th.contam + " 的空白孔判为污染并排除）" : "") + "。" : res.mode === "const" ? "所有读数减去固定空白值 " + s.blankConst + "。" : res.mode === "start" ? "每个孔减去自身前 3 个读数的最小值（再加上检测下限 " + th.lod + "）。" : "读数未扣空白。") +
        (path ? "按 " + s.vol + " µL 液体光程（约 " + path.toFixed(3) + " cm）换算到 1 cm。" : "") +
        "最大比生长速率 µmax 取 ln(OD) 对时间的线性回归在任意 " + th.winH + " 小时（" + w + " 个连续读数）窗口中的最大斜率，要求 R² ≥ " + th.r2 + "，只使用 OD 介于 " + th.lod + " 和该孔最大 OD 的 " + th.satFrac * 100 + "% 之间的读数；倍增时间 = ln 2/µmax。迟滞期按切线法（Zwietering 等，1990）取 µmax 切线与起始 ln(OD) 的交点。曲线下面积按梯形法" + (res.tAUC ? "积分至 " + res.tAUC + " 小时" : "积分") + "。" +
        (s.models === "on" ? "另外对每个孔拟合了 logistic 模型（OD）和修正 Gompertz 模型（ln(N/N0)），用于对照。" : "") +
        "最大 OD 比起始高不到 " + th.noGrowth + " 的孔判为未生长。" + (nEx ? "共排除 " + nEx + " 个孔。" : "") + (nMan ? nMan + " 个孔的窗口为手动设定。" : "") +
        "结果为各组复孔的均值 ± SD" + (ref ? "；各组 µmax 与 " + ref.name + " 用 Welch t 检验比较（未做多重比较校正）" : "") + "。计算使用 labmate.tools 微生物生长曲线分析（算法 " + C.ALGO + "）。";
    }
    return (m.org ? m.org : "Cultures") + " were grown in " + tb.plate + "-well plates" + (m.medium ? " in " + m.medium : "") + (m.temp ? " (" + m.temp + ")" : "") + ", and absorbance at " + wl + " nm was read every " + iv + " min for " + dur + " h" + (m.reader || data.instrument ? " in a " + (m.reader || data.instrument) : "") + "; each group had " + (rlo === rhi ? rlo : rlo + "–" + rhi) + " replicate wells. " +
      (res.mode === "plate" ? "The mean of " + nB + " medium-only wells at each time point was subtracted" + (nC ? " (" + nC + " blank well" + (nC > 1 ? "s" : "") + " with ΔOD ≥ " + th.contam + " were considered contaminated and excluded)" : "") + ". " : res.mode === "const" ? "A constant blank of " + s.blankConst + " was subtracted. " : res.mode === "start" ? "The minimum of each well's first three readings was subtracted (plus a detection limit of " + th.lod + "). " : "Readings were not blank-corrected. ") +
      (path ? "ODs were scaled to a 1 cm path from the liquid height of " + s.vol + " µL (≈" + path.toFixed(3) + " cm). " : "") +
      "The maximum specific growth rate (µmax) was the steepest slope of ln(OD) against time over any " + th.winH + "-h window (" + w + " consecutive readings) with R² ≥ " + th.r2 + ", using readings between " + th.lod + " and " + th.satFrac * 100 + "% of each well's maximum OD; doubling time = ln 2/µmax. Lag time was taken where the tangent at µmax crosses the starting ln(OD) (Zwietering et al., 1990). The area under the curve was integrated by the trapezoid rule" + (res.tAUC ? " up to " + res.tAUC + " h" : "") + ". " +
      (s.models === "on" ? "Logistic (OD) and modified Gompertz (ln N/N0) models were also fitted to each well for comparison. " : "") +
      "Wells whose maximum OD rose less than " + th.noGrowth + " above the start were scored as no growth. " + (nEx ? nEx + " well" + (nEx > 1 ? "s were" : " was") + " excluded. " : "") + (nMan ? "The window was set by hand for " + nMan + " well" + (nMan > 1 ? "s" : "") + ". " : "") +
      "Values are mean ± SD of replicate wells" + (ref ? "; µmax of each group was compared with " + ref.name + " by Welch's t-test (no correction for multiple comparisons)" : "") + ". Calculated with the labmate.tools Microbial Growth Curve Analyzer (algorithm " + C.ALGO + ").";
  }
  var META = [["mOrg", "org"], ["mMed", "medium"], ["mTemp", "temp"], ["mReader", "reader"], ["mOp", "op"], ["mDate", "date"], ["mNotes", "notes"]];
  function renderMeta() { META.forEach(function (q) { if (document.activeElement !== $(q[0])) $(q[0]).value = state.meta[q[1]] || ""; }); }

  // ---------------------------------------------------------------- exports
  function csvCell(v) { v = v == null ? "" : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function n4(x) { return x == null || !isFinite(x) ? "" : LM.fmtPlain(x, 5); }
  function groupRows() {
    var out = [[L("Group", "组"), L("Wells used", "使用孔数"), L("Wells with µmax", "有 µmax 的孔"), L("No growth", "未生长"), "µmax mean (1/h)", "µmax SD", "µmax CV %", L("Doubling time (min)", "倍增时间 (min)"), L("Doubling time SD (min)", "倍增时间 SD (min)"), L("Lag mean (h)", "迟滞期均值 (h)"), L("Lag SD (h)", "迟滞期 SD (h)"), L("Max OD mean", "最大 OD 均值"), L("Max OD SD", "最大 OD SD"), "AUC mean (OD·h)", "AUC SD", L("Relative µmax", "相对 µmax"), L("Relative µmax SD", "相对 µmax SD"), "Welch t", "df", "p", L("Verdict", "判定"), L("Replicates that disagree", "不一致的复孔")]];
    res.groups.forEach(function (o) {
      out.push([o.name, o.used.length, o.mu.n, o.nogrowth.length, n4(o.mu.mean), n4(o.mu.sd), n4(o.mu.cv), o.td ? n4(o.td * 60) : "", o.tdSd != null ? n4(o.tdSd * 60) : "", n4(o.lag.mean), n4(o.lag.sd), n4(o.maxOD.mean), n4(o.maxOD.sd), n4(o.auc.mean), n4(o.auc.sd), o.id === res.ref ? "REF" : n4(o.rel), n4(o.relSd), n4(o.t), n4(o.df), o.p != null ? (o.p < 1e-4 ? o.p.toExponential(2) : o.p.toFixed(4)) : "", L(VERDICT[o.verdict][0], VERDICT[o.verdict][1]), o.outliers.join(" ")]);
    });
    return out;
  }
  function wellRows() {
    var out = [[L("Group", "组"), L("Well", "孔"), L("Excluded", "已排除"), L("Verdict", "判定"), "µmax (1/h)", "µmax SE", "R²", L("Window start (h)", "窗口起点 (h)"), L("Window end (h)", "窗口终点 (h)"), L("Window readings", "窗口读数"), L("Window set by hand", "手动窗口"), L("Doubling time (min)", "倍增时间 (min)"), L("Lag (h)", "迟滞期 (h)"), L("Start OD", "起始 OD"), L("Max OD", "最大 OD"), L("Time of max (h)", "最大 OD 时间 (h)"), L("Final OD", "最终 OD"), "ΔOD", "AUC (OD·h)", L("Generations", "代数"), L("Raw max OD", "原始最大 OD"), "Logistic K", "Logistic r (1/h)", "Logistic N0", "Gompertz A", "Gompertz µm (1/h)", "Gompertz λ (h)", L("Flags", "提示")]];
    res.groups.forEach(function (o) {
      o.wells.forEach(function (w) {
        var r = res.wells[w], lg = r.logistic, gp = r.gompertz;
        out.push([o.name, w, r.ex ? "yes" : "", L(VERDICT[r.verdict][0], VERDICT[r.verdict][1]), n4(r.mu), n4(r.seMu), r.r2 != null ? r.r2.toFixed(5) : "", r.win ? n4(r.win.t1) : "", r.win ? n4(r.win.t2) : "", r.win ? r.win.n : "", r.win && r.win.manual ? "yes" : "", r.td ? n4(r.td * 60) : "", n4(r.lag), n4(r.y0), n4(r.maxOD), n4(r.tMax), n4(r.finalOD), n4(r.dOD), n4(r.auc), n4(r.gens), n4(r.rawMax),
          lg ? n4(lg.K) : "", lg ? n4(lg.r) : "", lg ? n4(lg.N0) : "", gp ? n4(gp.A) : "", gp ? n4(gp.mu) : "", gp ? n4(gp.lag - times()[0]) : "", r.flags.map(function (q) { return flagText(q)[0]; }).join("; ")]);
      });
    });
    return out;
  }
  function curveRows() {
    var t = times(), tb = TB(), ws = [];
    res.groups.forEach(function (o) { o.wells.forEach(function (w) { ws.push(w); }); });
    var out = [[L("Time (h)", "时间 (h)")].concat(tb.temp ? [L("Temperature (°C)", "温度 (°C)")] : [], ws.map(function (w) { return w + " " + groupName(res.wells[w].g); }))];
    t.forEach(function (h, i) { out.push([n4(h)].concat(tb.temp ? [tb.temp[i] == null ? "" : tb.temp[i]] : [], ws.map(function (w) { var v = res.wells[w].yb[i]; return v == null ? "" : LM.fmtPlain(v, 4); }))); });
    return out;
  }
  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function csvBlob(rows) { return new Blob(["﻿" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }); }
  function stem() { var s = (data && data.name) || "growth"; return s.replace(/\.[^.]+$/, "").replace(/[^\w\-]+/g, "_").slice(0, 40) || "growth"; }
  function flash(msg) { $("copied").textContent = msg; setTimeout(function () { $("copied").textContent = ""; }, 1800); }
  function curSvg(forExport) { return selW && res.wells[selW] ? wellSvgs(selW, forExport).ln : overlaySvg(forExport); }
  function toPng(svg, name) {
    var m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    var img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = +m[1] * 3; c.height = +m[2] * 3;
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { download(name, b); });
    };
    img.src = url;
  }
  function record() {
    var tb = TB();
    return {
      tool: "labmate.tools 12.1 Microbial Growth Curve Analyzer", url: "https://labmate.tools/tools/growth-curve/", algorithm: C.ALGO, saved: new Date().toISOString(),
      data: { name: data.name, instrument: data.instrument, label: tb.label, plate: tb.plate, t: times(), temp: tb.temp, wells: tb.wells, sat: tb.sat },
      layout: state.layout, groups: state.groups, ex: state.ex, over: state.over, settings: state.set, meta: state.meta,
      results: res ? Object.keys(res.wells).map(function (w) { var r = res.wells[w]; return { well: w, group: r.g, mu: r.mu == null ? null : r.mu, lag: r.lag == null ? null : r.lag, verdict: r.verdict }; }) : null
    };
  }
  function openRecord(r, name) {
    if (!r || !r.data || !r.data.wells || !r.layout) throw new Error(L("This .json file is not a record from this tool.", "这个 .json 不是本工具保存的记录。"));
    var d = r.data, n = d.t.length;
    var tb = { format: "record", label: d.label || "", t: d.t, temp: d.temp || null, wells: d.wells, sat: d.sat || {}, unit: "h", guessed: false, plate: d.plate || 96, n: n, nWells: Object.keys(d.wells).length };
    Object.keys(tb.wells).forEach(function (w) { if (!tb.sat[w]) tb.sat[w] = tb.wells[w].map(function () { return false; }); });
    tb.wavelength = K.wavelength(tb.label);
    data = { name: d.name || name, instrument: d.instrument || "", format: "record", tables: [tb], cur: 0, unit: {}, iv: "", hints: null };
    var s = fresh();
    s.layout = r.layout; s.groups = r.groups || {}; s.ex = r.ex || {}; s.over = r.over || {};
    Object.keys(r.settings || {}).forEach(function (k) { if (k === "th") Object.keys(r.settings.th).forEach(function (q) { s.set.th[q] = r.settings.th[q]; }); else s.set[k] = r.settings[k]; });
    Object.keys(r.meta || {}).forEach(function (k) { s.meta[k] = r.meta[k]; });
    s.chart = state.chart; s.gid = Object.keys(s.groups)[0] || "";
    state = s; selG = null; selW = null;
    res = analyse();
    lastMsgs = [{ ok: true, en: name + ": record opened (" + (r.saved || "").slice(0, 10) + ", " + (r.algorithm || "?") + ")", zh: name + "：已打开记录（" + (r.saved || "").slice(0, 10) + "，" + (r.algorithm || "?") + "）" }];
    if (r.results) {
      var same = function (a, b) { return (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1e-12)); };
      var diff = r.results.filter(function (q) { var o = res.wells[q.well]; return !o || !same(q.mu, o.mu == null ? null : o.mu) || q.verdict !== o.verdict; }).map(function (q) { return q.well; });
      recordCheck = diff.length ? { ok: false, en: "Recalculated: " + diff.length + " well(s) differ from the record (" + diff.slice(0, 8).join(", ") + ")" + (r.algorithm !== C.ALGO ? " — made with " + r.algorithm : "") + ".", zh: "重新计算：" + diff.length + " 个孔与记录不同（" + diff.slice(0, 8).join("、") + "）" + (r.algorithm !== C.ALGO ? "——该记录由 " + r.algorithm + " 生成" : "") + "。" }
        : { ok: true, en: "Recalculated: every well matches the record.", zh: "重新计算：所有孔与记录一致。" };
    }
  }

  // ---------------------------------------------------------------- painting
  function paint(ws, toggle) {
    var b = state.brush;
    if (b === "grp" && !state.groups[state.gid]) state.gid = newGroup();
    var same = toggle && ws.length === 1 && state.layout[ws[0]] && (b === "blk" ? state.layout[ws[0]].t === "blk" : b === "grp" && state.layout[ws[0]].t === "smp" && state.layout[ws[0]].g === state.gid);
    ws.forEach(function (w) {
      delete state.over[w];
      if (b === "off" || same) { delete state.layout[w]; delete state.ex[w]; }
      else if (b === "blk") state.layout[w] = { t: "blk" };
      else state.layout[w] = { t: "smp", g: state.gid };
    });
    state.example = false;
  }
  function rect(a, b) {
    var p = K.parseWell(a), q = K.parseWell(b), out = [];
    for (var r = Math.min(p.r, q.r); r <= Math.max(p.r, q.r); r++) for (var c = Math.min(p.c, q.c); c <= Math.max(p.c, q.c); c++) out.push(ROWS[r] + (c + 1));
    return out;
  }
  var drag = null;
  function markDrag() {
    Array.prototype.forEach.call($("plate").querySelectorAll(".el-w.is-drag"), function (el) { el.classList.remove("is-drag"); });
    if (!drag || !drag.end) return;
    rect(drag.start, drag.end).forEach(function (w) { var el = $("plate").querySelector('[data-w="' + w + '"]'); if (el) el.classList.add("is-drag"); });
  }

  // ---------------------------------------------------------------- window dragging on the ln chart
  var wdrag = null;
  function snapTime(x) { var t = times(), best = 0; t.forEach(function (h, i) { if (Math.abs(h - x) < Math.abs(t[best] - x)) best = i; }); return t[best]; }
  function svgX(svg, clientX) { var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return (clientX - r.left) / r.width * vb.width; }
  function setOver(w, t1, t2) {
    if (!(t2 > t1)) return;
    state.over[w] = { t1: t1, t2: t2 };
    state.example = false;
    render();
  }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function segHandler(id, fn) { on(id, "click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; fn(b.getAttribute("data-v")); render(); }); }
  segHandler("langSeg", function (v) { lang = v; try { localStorage.setItem(LKEY, v); } catch (e) {} applyLang(); });
  segHandler("brushSeg", function (v) { state.brush = v; });
  segHandler("blankSeg", function (v) { state.set.blank = v; });
  segHandler("pathSeg", function (v) { state.set.path = v; });
  segHandler("modelSeg", function (v) { state.set.models = v; });
  segHandler("scaleSeg", function (v) { state.chart.scale = v; });
  segHandler("showSeg", function (v) { state.chart.show = v; });
  on("fileIn", "change", function () { if (this.files && this.files[0]) readFile(this.files[0]); this.value = ""; });
  ["dragover", "dragenter"].forEach(function (ev) { on("drop", ev, function (e) { e.preventDefault(); $("drop").classList.add("is-over"); }); });
  on("drop", "dragleave", function () { $("drop").classList.remove("is-over"); });
  on("drop", "drop", function (e) { e.preventDefault(); $("drop").classList.remove("is-over"); var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) readFile(f); });
  on("example", "click", loadExample);
  on("pasteUse", "click", usePaste);
  on("tableSel", "change", function () { data.cur = +this.value; state.over = {}; render(); });
  on("unitSel", "change", function () { data.unit[data.cur] = this.value; state.over = {}; render(); });
  on("ivIn", "change", function () { data.iv = this.value; state.over = {}; render(); });
  on("gidSel", "change", function () { state.gid = this.value || newGroup(); state.brush = "grp"; render(); });
  on("addGrp", "click", function () { state.gid = newGroup(); state.brush = "grp"; render(); });
  on("presetSel", "change", function () { state.preset = this.value; });
  on("presetUse", "click", function () {
    if (!preset(state.preset)) { lastMsgs = [{ ok: false, en: "This file has no sample names to group by.", zh: "这个文件里没有可用于分组的样品名。" }]; }
    state.example = false; selG = null; selW = null; render();
  });
  on("layoutOpen", "click", function () { $("layoutBox").hidden = !$("layoutBox").hidden; });
  on("layoutUse", "click", function () {
    var n = pasteLayout($("layoutText").value);
    lastMsgs = [n ? { ok: true, en: "Layout pasted: " + gids().length + " groups, " + Object.keys(state.layout).filter(function (w) { return state.layout[w].t === "blk"; }).length + " blanks.", zh: "已粘贴布局：" + gids().length + " 组，" + Object.keys(state.layout).filter(function (w) { return state.layout[w].t === "blk"; }).length + " 个空白。" } : { ok: false, en: "Nothing to read in the pasted layout.", zh: "粘贴的布局里没有可读的内容。" }];
    if (n) { $("layoutBox").hidden = true; $("layoutText").value = ""; }
    state.example = false; selG = null; selW = null; render();
  });
  on("layoutClear", "click", function () { state.layout = {}; state.groups = {}; state.ex = {}; state.over = {}; state.gid = ""; state.example = false; selG = null; selW = null; render(); });
  on("grpRows", "change", function (e) { var g = e.target.getAttribute("data-g"); if (g && state.groups[g]) { state.groups[g].name = e.target.value.trim() || g; state.example = false; render(); } });
  on("grpRows", "click", function (e) {
    var b = e.target.closest("[data-delg]"); if (!b) return;
    var g = b.getAttribute("data-delg");
    wellsOf(g).forEach(function (w) { delete state.layout[w]; });
    delete state.groups[g];
    if (state.set.ref === g) state.set.ref = "";
    if (selG === g) { selG = null; selW = null; }
    state.example = false; render();
  });
  // plate: tap, drag (mouse / pen), row and column headers
  on("plate", "pointerdown", function (e) {
    var el = e.target.closest("[data-w]"); if (!el || e.pointerType === "touch") return;
    drag = { start: el.getAttribute("data-w"), end: el.getAttribute("data-w"), moved: false };
    e.preventDefault();
  });
  on("plate", "pointermove", function (e) {
    if (!drag) return;
    var el = document.elementFromPoint(e.clientX, e.clientY);
    el = el && el.closest ? el.closest("#plate [data-w]") : null;
    if (el && el.getAttribute("data-w") !== drag.end) { drag.end = el.getAttribute("data-w"); drag.moved = true; markDrag(); }
  });
  document.addEventListener("pointerup", function () {
    if (!drag) return;
    var d = drag; drag = null;
    paint(rect(d.start, d.end), !d.moved);
    render();
  });
  var lastPointer = "mouse";
  document.addEventListener("pointerdown", function (e) { lastPointer = e.pointerType || "mouse"; }, true);
  on("plate", "click", function (e) {
    var hd = e.target.closest("[data-row],[data-col]");
    if (hd) {
      var d = dims(), ws = [];
      if (hd.hasAttribute("data-row")) { var r = +hd.getAttribute("data-row"); for (var c = 1; c <= d.c; c++) ws.push(ROWS[r] + c); }
      else { var cc = +hd.getAttribute("data-col"); for (var r2 = 0; r2 < d.r; r2++) ws.push(ROWS[r2] + cc); }
      paint(ws, false); render(); return;
    }
    // touch taps; mouse and pen are handled by pointerdown / pointerup, keyboard by keydown
    var el = e.target.closest("[data-w]");
    if (el && e.detail > 0 && lastPointer === "touch") { paint([el.getAttribute("data-w")], true); render(); }
  });
  // keyboard on wells: Enter / Space
  on("plate", "keydown", function (e) {
    var el = e.target.closest("[data-w]");
    if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); paint([el.getAttribute("data-w")], true); render(); var again = $("plate").querySelector('[data-w="' + el.getAttribute("data-w") + '"]'); if (again) again.focus(); }
  });
  on("map", "click", function (e) {
    var el = e.target.closest("[data-w]"); if (!el) return;
    var w = el.getAttribute("data-w");
    if (!res.wells[w]) return;
    selG = res.wells[w].g; selW = w;
    renderResults(); renderPlate();
    var d = $("wellDetail"); if (d && d.scrollIntoView) d.scrollIntoView({ block: "nearest" });
  });
  // settings
  on("constIn", "change", function () { state.set.blankConst = this.value; render(); });
  on("volIn", "change", function () { state.set.vol = this.value; render(); });
  on("areaSel", "change", function () { state.set.area = this.value; render(); });
  on("winIn", "change", function () { state.set.winH = this.value; render(); });
  on("aucIn", "change", function () { state.set.tAUC = this.value; render(); });
  on("refSel", "change", function () { state.set.ref = this.value; render(); });
  on("thBox", "change", function (e) { var k = e.target.getAttribute("data-th"); if (!k) return; state.set.th[k] = e.target.value; render(); });
  on("thReset", "click", function () { state.set.th = thDefaults(); render(); });
  // results
  on("resRows", "click", function (e) {
    var tr = e.target.closest("tr[data-g]"); if (!tr) return;
    var g = tr.getAttribute("data-g");
    if (selG === g) { selG = null; selW = null; } else { selG = g; selW = null; }
    renderResults(); renderPlate();
  });
  on("detail", "click", function (e) {
    if (e.target.closest("#closeDetail")) { selG = null; selW = null; renderResults(); renderPlate(); return; }
    var tr = e.target.closest("tr[data-w]");
    if (tr) { var w = tr.getAttribute("data-w"); selW = selW === w ? null : w; renderResults(); renderPlate(); return; }
    var nav = e.target.closest("[data-nav]");
    if (nav && selW) { var g = res.groups.filter(function (o) { return o.id === selG; })[0], i = g.wells.indexOf(selW) + +nav.getAttribute("data-nav"); if (g.wells[i]) { selW = g.wells[i]; renderResults(); renderPlate(); } return; }
    if (e.target.closest("#exWell") && selW) { if (state.ex[selW]) delete state.ex[selW]; else state.ex[selW] = 1; state.example = false; render(); return; }
    if (e.target.closest("#winReset") && selW) { delete state.over[selW]; render(); return; }
    if (e.target.closest("#winSet") && selW) { var a = LM.parse($("winFrom").value), b = LM.parse($("winTo").value); if (a >= 0 && b > a) setOver(selW, a, b); return; }
  });
  on("detail", "pointerdown", function (e) {
    var hd = e.target.closest(".gc-handle"); if (!hd || !selW || !res.wells[selW].win) return;
    var svg = hd.ownerSVGElement, r = res.wells[selW];
    wdrag = { h: hd.getAttribute("data-h"), svg: svg, t1: r.win.t1, t2: r.win.t2 };
    if (hd.setPointerCapture) try { hd.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault();
  });
  on("detail", "pointermove", function (e) {
    if (!wdrag) return;
    var sv = wellSvgs(selW, false), F = sv.frame, x = svgX(wdrag.svg, e.clientX);
    // invert X: time from svg x
    var t = times(), lo = F.X(t[0]), hi = F.X(t[t.length - 1]);
    var tt = t[0] + (Math.max(lo, Math.min(hi, x)) - lo) / (hi - lo) * (t[t.length - 1] - t[0]);
    tt = snapTime(tt);
    if (wdrag.h === "1") wdrag.t1 = Math.min(tt, wdrag.t2 - 1e-6); else wdrag.t2 = Math.max(tt, wdrag.t1 + 1e-6);
    var rc = wdrag.svg.querySelector(".gc-win"), x1 = F.X(wdrag.t1), x2 = F.X(wdrag.t2);
    if (rc) { rc.setAttribute("x", x1.toFixed(1)); rc.setAttribute("width", Math.max(1, x2 - x1).toFixed(1)); }
    var hd = wdrag.svg.querySelector('.gc-handle[data-h="' + wdrag.h + '"]');
    if (hd) hd.setAttribute("transform", "translate(" + ((wdrag.h === "1" ? x1 : x2) - (wdrag.h === "1" ? F.X(res.wells[selW].win.t1) : F.X(res.wells[selW].win.t2))).toFixed(1) + " 0)");
    $("winFrom").value = f2(wdrag.t1); $("winTo").value = f2(wdrag.t2);
  });
  document.addEventListener("pointerup", function () { if (!wdrag) return; var d = wdrag; wdrag = null; setOver(selW, d.t1, d.t2); });
  on("detail", "keydown", function (e) {
    var hd = e.target.closest(".gc-handle"); if (!hd || !selW) return;
    var r = res.wells[selW]; if (!r.win) return;
    var t = times(), k = hd.getAttribute("data-h"), cur = k === "1" ? r.win.t1 : r.win.t2, i = t.indexOf(cur);
    var step = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : 0;
    if (!step || i < 0 || !t[i + step]) return;
    e.preventDefault();
    if (k === "1") setOver(selW, t[i + step], r.win.t2); else setOver(selW, r.win.t1, t[i + step]);
    var again = document.querySelector('.gc-handle[data-h="' + k + '"]'); if (again) again.focus();
  });
  // exports
  on("copy", "click", function () { if (res) LM.copy(groupRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? L("Copied — paste into Excel", "已复制，可粘贴到 Excel") : L("Copy failed", "复制失败")); }); });
  on("csvGroups", "click", function () { if (res) download(stem() + "_groups.csv", csvBlob(groupRows())); });
  on("csvWells", "click", function () { if (res) download(stem() + "_wells.csv", csvBlob(wellRows())); });
  on("csvCurves", "click", function () { if (res) download(stem() + "_blanked_curves.csv", csvBlob(curveRows())); });
  on("svg", "click", function () { if (res) download(stem() + (selW ? "_" + selW : "") + "_curves.svg", new Blob([curSvg(true)], { type: "image/svg+xml" })); });
  on("png", "click", function () { if (res) toPng(curSvg(true), stem() + (selW ? "_" + selW : "") + "_curves.png"); });
  on("svgDots", "click", function () { if (res) download(stem() + "_mumax.svg", new Blob([dotsSvg(true)], { type: "image/svg+xml" })); });
  on("copyMethods", "click", function () { LM.copy(methods(), function (ok) { flash(ok ? L("Copied", "已复制") : L("Copy failed", "复制失败")); }); });
  on("json", "click", function () { if (res) download(stem() + ".growth.json", new Blob([JSON.stringify(record())], { type: "application/json" })); });
  on("print", "click", function () { window.print(); });
  META.forEach(function (q) { on(q[0], "input", function () { state.meta[q[1]] = $(q[0]).value; if (res) $("methods").textContent = methods(); save(); }); });
  on("clear", "click", function () {
    var th = state.set.th;
    state = fresh(); state.set.th = th; data = null; res = null; selG = null; selW = null; lastMsgs = null; recordCheck = null; prefs = null;
    try { localStorage.removeItem(KEY); } catch (e) {}
    render();
  });
  window.addEventListener("beforeprint", function () {
    var old = $("printHead"); if (old) old.remove();
    var m = state.meta;
    var d = document.createElement("div"); d.id = "printHead"; d.className = "el-printhead";
    d.innerHTML = "<h2>" + esc(L("Growth curve report", "生长曲线分析报告")) + (m.org ? " — " + esc(m.org) : "") + "</h2><dl>" +
      [[L("Data", "数据"), data ? data.name : ""], [L("Medium", "培养基"), m.medium], [L("Conditions", "条件"), m.temp], [L("Operator", "操作人"), m.op], [L("Run date", "实验日期"), m.date], [L("Notes", "备注"), m.notes], [L("Printed", "打印时间"), new Date().toLocaleString()]]
        .filter(function (q) { return q[1]; }).map(function (q) { return "<dt>" + esc(q[0]) + "</dt><dd>" + esc(q[1]) + "</dd>"; }).join("") + "</dl>";
    document.querySelector(".lm-page").insertBefore(d, document.querySelector(".lm-page").children[1]);
  });
  window.addEventListener("afterprint", function () { var old = $("printHead"); if (old) old.remove(); });

  // test hook
  if (window.LMT_GC_TEST) window.LMT_GC_TEST.api = {
    state: function () { return state; }, data: function () { return data; }, res: function () { return res; }, render: render, loadExample: loadExample,
    loadText: function (text, name) { takeParsed(K.readText(text), name || "test.txt"); render(); },
    select: function (g, w) { selG = g; selW = w || null; renderResults(); renderPlate(); },
    setWindow: function (w, a, b) { setOver(w, a, b); }, methods: methods, groupRows: groupRows, wellRows: wellRows, curveRows: curveRows, record: record,
    openRecord: function (r) { openRecord(r, "test.json"); render(); }, times: times
  };

  applyLang();
  loadExample();
})();
