// labmate.tools — 5.7 Dose-Response & IC50 Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, E = window.LME, I = window.LMI;
  var KEY = "labmate.ic50.v1", LKEY = "labmate.lang";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  // categorical colours (validated: dataviz palette, light surface) + a marker shape per slot
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  var SHAPE = ["circle", "square", "triUp", "diamond", "triDown", "hex", "triLeft", "pent"];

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
    document.title = lang === "zh" ? "IC50 计算与剂量反应曲线分析（MTT、CCK-8、CellTiter-Glo）| labmate.tools" : "IC50 Calculator — Dose-Response Curves from Plate Reader Data (MTT, CCK-8, CellTiter-Glo) | labmate.tools";
  }

  // ---------------------------------------------------------------- state
  function newPlate() { return { src: null, reads: [], sig: 0, ref: -1, wells: {}, ex: {} }; }
  function thDefaults() { var t = {}; Object.keys(I.TH).forEach(function (k) { t[k] = String(I.TH[k]); }); return t; }
  function fresh() {
    return {
      plates: [newPlate()], cur: 0, compounds: {}, tables: [],
      brush: "cmp", cid: "", npts: 10, rep: 3, dir: "right",
      set: { norm: "vehicle", zero: "auto", top: "free", topVal: "100", bot: "free", botVal: "0", hill: "free", hillVal: "1", sdMax: "15", unit: "µM", ref: "", assay: "cck8", th: thDefaults() },
      meta: { cells: "", seed: "", time: "", veh: "", op: "", date: "", notes: "" },
      preset: "rows3", example: false, split: "auto", load: null
    };
  }
  var state = LM.load(KEY);
  if (!state || !Array.isArray(state.plates) || !state.plates.length || !state.set) state = fresh();
  (function fill() { var f = fresh(); Object.keys(f).forEach(function (k) { if (state[k] == null) state[k] = f[k]; }); Object.keys(f.set).forEach(function (k) { if (state.set[k] == null) state.set[k] = f.set[k]; }); Object.keys(f.set.th).forEach(function (k) { if (state.set.th[k] == null) state.set.th[k] = f.set.th[k]; }); Object.keys(f.meta).forEach(function (k) { if (state.meta[k] == null) state.meta[k] = f.meta[k]; }); })();
  if (state.cur >= state.plates.length) state.cur = 0;
  var res = null, sel = null, lastMsgs = null, recordCheck = null;
  function save() { LM.save(KEY, state); }
  function P() { return state.plates[state.cur]; }
  function hasData() { return state.plates.some(function (p) { return p.reads && p.reads.length; }) || state.tables.length > 0; }

  // ---------------------------------------------------------------- plate values
  function plateOd(pl) {
    var s = pl.reads[pl.sig]; if (!s) return null;
    var r = pl.ref >= 0 && pl.ref !== pl.sig ? pl.reads[pl.ref] : null;
    if (!r) return { od: s.od, sat: s.sat };
    return { od: s.od.map(function (row, i) { return row.map(function (v, j) { var q = r.od[i] && r.od[i][j]; return v == null ? null : q == null ? v : v - q; }); }), sat: s.sat };
  }
  function wellRaw(pl, w) { var o = plateOd(pl); if (!o) return null; var q = E.parseWell(w); return o.od[q.r][q.c]; }
  function wellSat(pl, w) { var o = plateOd(pl); if (!o || !o.sat) return false; var q = E.parseWell(w); return !!(o.sat[q.r] && o.sat[q.r][q.c]); }

  // ---------------------------------------------------------------- compounds
  function cpdIds() { return Object.keys(state.compounds).sort(E.idOrder); }
  function colorOf(id) { var i = cpdIds().indexOf(id); return COL[(i < 0 ? 0 : i) % 8]; }
  function shapeOf(id) { var i = cpdIds().indexOf(id); return SHAPE[(i < 0 ? 0 : i) % 8]; }
  function nextCid() {
    var n = 0;
    Object.keys(state.compounds).forEach(function (k) { var m = /^C(\d+)$/.exec(k); if (m) n = Math.max(n, +m[1]); });
    return "C" + (n + 1);
  }
  function newCpd(id, name) {
    id = id || nextCid();
    state.compounds[id] = { name: name || L("Compound ", "化合物 ") + id.replace(/^C/, ""), top: "", fold: "3", list: "", fit: "" };
    return id;
  }
  function syncCompounds() {
    state.plates.forEach(function (pl) { Object.keys(pl.wells).forEach(function (w) { var o = pl.wells[w]; if (o.t === "cmp" && !state.compounds[o.c]) newCpd(o.c); }); });
  }
  function wellsOfCpd(id) {
    var n = 0, pls = {};
    state.plates.forEach(function (pl, k) { Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "cmp" && pl.wells[w].c === id) { n++; pls[k] = 1; } }); });
    return { n: n, plates: Object.keys(pls).length };
  }
  function coreCompounds() {
    var out = {};
    Object.keys(state.compounds).forEach(function (id) {
      var c = state.compounds[id], list = c.list && String(c.list).trim() ? I.parseList(c.list) : null;
      out[id] = { name: c.name || id, top: LM.parse(c.top), fold: LM.parse(c.fold), list: list && list.length ? list : null, fit: c.fit || "" };
    });
    return out;
  }

  // ---------------------------------------------------------------- loading
  function blocksToPlates(blocks, at, name, inst) {
    var groups = I.groupBlocks(blocks, state.split === "auto" ? undefined : state.split);
    var layout = JSON.parse(JSON.stringify(state.plates[at].wells));
    groups.forEach(function (g, k) {
      var idx = at + k;
      if (k > 0) { state.plates.splice(idx, 0, newPlate()); state.plates[idx].wells = JSON.parse(JSON.stringify(layout)); }
      var pl = state.plates[idx];
      pl.reads = g.map(function (b) { return { label: b.label || "", od: b.od, sat: b.sat, kind: b.kind }; });
      var pk = I.pickReads(pl.reads); pl.sig = pk.sig; pl.ref = pk.ref;
      pl.src = { name: name, instrument: inst || "", label: g.map(function (b) { return b.label; }).filter(Boolean).join(" + ") };
      pl.ex = {};
    });
    state.load = { at: at, n: groups.length, blocks: blocks.map(function (b) { return { label: b.label || "", od: b.od, sat: b.sat, kind: b.kind }; }), name: name, instrument: inst || "", multi: blocks.filter(function (b) { return b.kind !== "list"; }).length > 1 };
    return groups.length;
  }
  function takeParsed(p, name) {
    if (p.record) { openRecord(p.record, name); return; }
    if (!p.plates || !p.plates.length) throw new Error("noplate");
    if (state.example) {
      var u = state.set.unit; state = fresh(); state.set.unit = u;
      defaultLayout(state.plates[0]);
    } else if (!Object.keys(P().wells).length) defaultLayout(P());
    var at = state.cur;
    var n = blocksToPlates(p.plates, at, name, p.instrument);
    state.example = false; recordCheck = null; sel = null;
    var vals = state.plates.slice(at, at + n).reduce(function (a, pl) { var o = plateOd(pl); return a + (o ? o.od.reduce(function (s, r) { return s + r.filter(function (v) { return v != null; }).length; }, 0) : 0); }, 0);
    lastMsgs = [{ ok: true, en: name + ": " + (p.instrument || "plate data") + " — " + n + (n === 1 ? " plate, " : " plates, ") + vals + " wells with values",
      zh: name + "：" + (p.instrument || "板数据") + " — " + n + " 块板，" + vals + " 个孔有数值" }];
    if (!cpdIds().some(function (id) { return LM.parse(state.compounds[id].top) > 0 || state.compounds[id].list; }))
      lastMsgs.push({ ok: false, en: "Now type each compound's top concentration in step 2.", zh: "接下来在第 2 步填入每个化合物的最高浓度。" });
  }
  function defaultLayout(pl) {
    var L0 = I.preset(state.preset || "rows3");
    pl.wells = L0.wells; pl.ex = {};
    syncCompounds();
    state.npts = L0.n;
  }
  function errMsg(e, name) {
    var m = String(e && e.message || e);
    var map = {
      noplate: ["No 8×12 plate or well list was found.", "没有找到 8×12 板数据或孔号列表。"],
      xls: ["Old Excel .xls format — open it in Excel and save as .xlsx or .csv.", "旧版 Excel .xls 格式——请在 Excel 里另存为 .xlsx 或 .csv。"],
      zipother: ["Zip file not recognised. Open the exported plate (.csv, .txt or .xlsx).", "无法识别这个压缩文件。请打开导出的板数据（.csv、.txt 或 .xlsx）。"],
      zip: ["This browser can't open .xlsx files — save the export as CSV or text.", "这个浏览器无法打开 .xlsx，请把导出另存为 CSV 或文本。"],
      badzip: ["Not a readable .xlsx file.", "无法读取这个 .xlsx 文件。"],
      nosheet: ["No worksheet found in this .xlsx file.", "这个 .xlsx 文件里没有工作表。"],
      short: ["The table needs a header row and at least two rows of numbers.", "表格至少需要一行表头和两行数字。"],
      nodata: ["No concentration + value pairs were found in the table.", "表格里没有找到“浓度 + 数值”。"]
    }[m] || [m, m];
    return { ok: false, en: (name ? name + ": " : "") + map[0], zh: (name ? name + "：" : "") + map[1] };
  }
  function readFile(file) {
    return file.arrayBuffer().then(function (buf) { return E.readAny(file.name, buf); }).then(function (p) {
      takeParsed(p, file.name);
    }).catch(function (e) { lastMsgs = [errMsg(e, file.name)]; }).then(function () { render(); });
  }
  function usePaste() {
    var t = $("pasteText").value;
    if (!t.trim()) return;
    try {
      takeParsed(E.readText(t), L("Pasted readings", "粘贴的读数"));
      $("pasteText").value = ""; $("pasteBox").open = false;
    } catch (e) { lastMsgs = [errMsg(e, L("Pasted readings", "粘贴的读数"))]; }
    render();
  }
  function useTable() {
    var t = $("tableText").value;
    if (!t.trim()) return;
    var r = I.parseTable(t);
    if (r.error) { lastMsgs = [errMsg(new Error(r.error), L("Pasted table", "粘贴的表格"))]; render(); return; }
    if (state.example) { var u = state.set.unit; state = fresh(); state.set.unit = u; }
    var k = state.tables.length + 1;
    state.tables.push({ name: L("Table ", "表格 ") + k, cpds: r.cpds });
    r.cpds.forEach(function (c) { state.compounds["T" + k + ":" + c.name] = { name: c.name, table: k, top: "", fold: "", list: "", fit: "" }; });
    state.example = false; sel = null;
    lastMsgs = [{ ok: true, en: "Table " + k + ": " + r.cpds.length + " compound(s), " + r.cpds.reduce(function (a, c) { return a + c.pts.length; }, 0) + " values", zh: "表格 " + k + "：" + r.cpds.length + " 个化合物，" + r.cpds.reduce(function (a, c) { return a + c.pts.length; }, 0) + " 个数值" }];
    $("tableText").value = ""; $("tableBox").open = false;
    render();
  }
  var EX_NAMES = { C1: "Doxorubicin", C2: "Cmpd-17", C3: "Cmpd-22" };
  function loadExample() {
    return fetch("example-cck8.txt").then(function (r) { if (!r.ok) throw new Error("x"); return r.text(); }).then(function (t) {
      state = fresh();
      defaultLayout(state.plates[0]);
      var p = E.readText(t);
      blocksToPlates(p.plates, 0, "example-cck8.txt", "");
      Object.keys(EX_NAMES).forEach(function (id) { state.compounds[id].name = EX_NAMES[id]; state.compounds[id].top = "30"; state.compounds[id].fold = "3"; });
      state.set.ref = "C1"; state.cid = "C1";
      state.meta = { cells: "A549 (simulated)", seed: "5000", time: "72 h", veh: "0.1% DMSO", op: "", date: "", notes: "" };
      state.example = true; lastMsgs = null; recordCheck = null; sel = "C2";
      render();
    }).catch(function () { lastMsgs = [{ ok: false, en: "The example file could not be loaded.", zh: "示例文件加载失败。" }]; render(); });
  }

  // ---------------------------------------------------------------- painting
  function paint(w) {
    var pl = P(), b = state.brush;
    if (b === "off") { if (pl.ex[w]) delete pl.ex[w]; else pl.ex[w] = 1; return; }
    if (b === "clr") { delete pl.wells[w]; delete pl.ex[w]; return; }
    if (b === "cmp") {
      var cid = state.cid;
      if (!cid || !state.compounds[cid] || state.compounds[cid].table) cid = newCpd();
      var n = Math.max(1, Math.min(12, parseInt(state.npts, 10) || 1));
      I.paintSeries(pl.wells, w, state.dir, n, state.rep, cid);
      // next tap starts a new compound, unless the user picks one
      state.cid = "";
      state.lastCid = cid;
      return;
    }
    pl.wells[w] = { t: b };
  }
  function paintLine(kind, idx) {
    var pl = P(), b = state.brush;
    if (b === "cmp") return;
    var ws = kind === "row" ? E.COLS.map(function (c) { return E.ROWS[idx] + c; }) : E.ROWS.map(function (r) { return r + (idx + 1); });
    var allEx = b === "off" && ws.every(function (w) { return pl.ex[w]; });
    ws.forEach(function (w) {
      if (b === "off") { if (allEx) delete pl.ex[w]; else pl.ex[w] = 1; }
      else if (b === "clr") { delete pl.wells[w]; delete pl.ex[w]; }
      else pl.wells[w] = { t: b };
    });
  }
  function pruneCompounds() {
    // compounds with no wells and no table and no typed values are dropped
    Object.keys(state.compounds).forEach(function (id) {
      var c = state.compounds[id];
      if (c.table) return;
      if (!wellsOfCpd(id).n && !c.top && !c.list && /^(Compound|化合物) /.test(c.name)) delete state.compounds[id];
    });
  }

  // ---------------------------------------------------------------- analysis
  function analyse() {
    var plates = state.plates.map(function (pl, k) {
      var o = plateOd(pl);
      return { name: plateName(k), od: o ? o.od : null, sat: o ? o.sat : null, wells: pl.wells, ex: pl.ex };
    });
    var s = state.set;
    return I.analyse({
      plates: plates, compounds: coreCompounds(), tables: state.tables,
      set: { norm: s.norm, zero: s.zero, top: s.top, topVal: LM.parse(s.topVal), bot: s.bot, botVal: LM.parse(s.botVal), hill: s.hill, hillVal: LM.parse(s.hillVal), sdMax: LM.parse(s.sdMax), unit: s.unit, ref: s.ref, th: thParsed() }
    });
  }
  function thParsed() { var t = {}; Object.keys(I.TH).forEach(function (k) { var v = LM.parse(state.set.th[k]); t[k] = isFinite(v) ? v : null; }); return t; }
  function thChanged() { var t = I.th({ th: thParsed() }); return Object.keys(I.TH).filter(function (k) { return t[k] !== I.TH[k]; }).concat(LM.parse(state.set.sdMax) !== 15 ? ["sdMax"] : []); }
  function plateName(k) { return L("Plate ", "板 ") + (k + 1); }

  // ---------------------------------------------------------------- formatting
  function fc(x, sig) { return x == null || !isFinite(x) ? "—" : LM.fmt(x, sig || 3); }
  function f1(x) { return x == null || !isFinite(x) ? "—" : (Math.round(x * 10) / 10).toFixed(1); }
  function rawFmt(v) { if (v == null || !isFinite(v)) return ""; var a = Math.abs(v); return a >= 1000 ? String(Math.round(v)) : a >= 10 ? v.toFixed(1) : v.toFixed(3); }
  function unit() { return state.set.unit || ""; }
  function normd() { return state.set.norm !== "raw"; }
  function ciTxt(ci) { return ci ? fc(ci[0]) + "–" + fc(ci[1]) : "—"; }
  var VERDICT = {
    good: ["RELIABLE", "可信", "ic-v-good"], caution: ["USE WITH CAUTION", "谨慎使用", "ic-v-warn"], poor: ["NOT RELIABLE", "不可信", "ic-v-bad"],
    inactive: ["INACTIVE", "无活性", "ic-v-off"], nofit: ["NO FIT", "无法拟合", "ic-v-bad"]
  };
  function verdictHtml(v) { var q = VERDICT[v] || VERDICT.nofit; return '<span class="ic-v ' + q[2] + '">' + L(q[0], q[1]) + "</span>"; }
  // reportable relative IC50 text
  function relTxt(o) {
    var u = unit();
    if (o.verdict === "nofit") return "—";
    if (o.verdict === "inactive") return "> " + fc(o.xmax) + " " + u;
    var ex = flagOf(o, "extrap");
    if (ex) return (ex.side === "high" ? "> " + fc(o.xmax) : "< " + fc(o.xmin)) + " " + u;
    return fc(o.ic50) + " " + u;
  }
  function absTxt(o) {
    if (!o.abs || o.verdict === "nofit") return "—";
    if (o.verdict === "inactive") return "> " + fc(o.xmax);
    if (o.abs.x == null) return o.absSide === "notreached" ? L("not reached", "未达到") : "—";
    if (o.abs.x > o.xmax * (1 + 1e-9)) return "> " + fc(o.xmax);
    if (o.abs.x < o.xmin * (1 - 1e-9)) return "< " + fc(o.xmin);
    return fc(o.abs.x);
  }
  function flagOf(o, code) { return o.flags.filter(function (q) { return q.code === code; })[0]; }
  // flag texts: [short en, short zh, long en, long zh, what to do en, zh]
  function flagText(q, o) {
    var u = unit(), xs = function (a) { return a.map(function (x) { return fc(x); }).join(", ") + " " + u; };
    switch (q.code) {
      case "extrap": return q.side === "high"
        ? ["IC50 EXTRAPOLATED", "IC50 外推", "The fitted IC50 (" + fc(o.ic50) + " " + u + ") is above the highest dose tested (" + fc(o.xmax) + " " + u + ").", "拟合出的 IC50（" + fc(o.ic50) + " " + u + "）高于测试的最高浓度（" + fc(o.xmax) + " " + u + "）。", "Report IC50 > " + fc(o.xmax) + " " + u + " and extend the doses upward.", "报告 IC50 > " + fc(o.xmax) + " " + u + "，并提高浓度范围。"]
        : ["IC50 EXTRAPOLATED", "IC50 外推", "The fitted IC50 (" + fc(o.ic50) + " " + u + ") is below the lowest dose tested (" + fc(o.xmin) + " " + u + ").", "拟合出的 IC50（" + fc(o.ic50) + " " + u + "）低于测试的最低浓度（" + fc(o.xmin) + " " + u + "）。", "Report IC50 < " + fc(o.xmin) + " " + u + " and add lower doses.", "报告 IC50 < " + fc(o.xmin) + " " + u + "，并增加更低的浓度。"];
      case "ciwide": return ["CI TOO WIDE", "置信区间太宽", q.fold ? "The 95% CI spans " + fc(q.fold, 2) + "-fold (" + ciTxt(o.ci) + " " + u + ")." : "The 95% CI can't be computed.", q.fold ? "95% 置信区间跨度 " + fc(q.fold, 2) + " 倍（" + ciTxt(o.ci) + " " + u + "）。" : "无法计算 95% 置信区间。", "Put more doses on the slope (finer fold), add replicates, or constrain Top/Bottom if justified.", "在斜坡上多放浓度（更小倍比）、增加复孔，或在有依据时约束顶部/底部。"];
      case "noconv": return ["DID NOT CONVERGE", "未收敛", "The fit did not converge.", "拟合没有收敛。", "Check the layout and concentrations; try constraining Bottom or Top.", "检查布局和浓度；试着约束底部或顶部。"];
      case "bound": return ["PARAMETER AT LIMIT", "参数卡在边界", "A parameter sits on its limit (" + q.what + ").", "有参数卡在边界上（" + q.what + "）。", "The data don't define the curve; constrain it or extend the doses.", "数据不足以确定曲线；加约束或扩展浓度范围。"];
      case "singular": return ["UNDETERMINED", "参数无法确定", "The parameters can't all be estimated from these data.", "这些数据无法估计全部参数。", "Constrain Top and/or Bottom, or add doses.", "约束顶部和/或底部，或增加浓度。"];
      case "toofew": return ["TOO FEW DOSES", "浓度太少", "Too few doses with values to fit this model.", "有读数的浓度太少，无法拟合。", "Check the concentrations in step 2 — every dose needs one.", "检查第 2 步的浓度——每个浓度都需要数值。"];
      case "nofit": return ["NO FIT", "无法拟合", "The curve could not be fitted.", "曲线无法拟合。", "Check the layout and concentrations.", "检查布局和浓度。"];
      case "nobottom": return ["NO BOTTOM PLATEAU", "没到底", "At the top dose the curve has covered only " + Math.round(q.pct) + "% of the way from Top to Bottom, so Bottom" + (o.fit && o.fit.free[1] ? " (" + f1(o.fit.p.bot) + ")" : "") + " is extrapolated and the relative IC50 depends on it.", "最高浓度处曲线只走完了从顶部到底部的 " + Math.round(q.pct) + "%，底部" + (o.fit && o.fit.free[1] ? "（" + f1(o.fit.p.bot) + "）" : "") + "是外推出来的，相对 IC50 依赖于它。", "Extend the top dose; if the drug kills every cell at high doses, constrain Bottom = 0." + absNote(o, true), "提高最高浓度；如果高浓度药物能杀死全部细胞，可约束底部 = 0。" + absNote(o, false)];
      case "notop": return ["NO TOP PLATEAU", "没到顶", "By the lowest dose " + Math.round(q.pct) + "% of the drop has already happened.", "在最低浓度时已经下降了 " + Math.round(q.pct) + "%。", "Add lower doses, or constrain Top = 100.", "增加更低的浓度，或约束顶部 = 100。"];
      case "trans": return ["FEW DOSES ON SLOPE", "斜坡上浓度少", "Only " + q.n + " dose" + (q.n === 1 ? "" : "s") + " between 20% and 80% of the drop.", "落在下降 20%–80% 之间的浓度只有 " + q.n + " 个。", "Use a 2-fold series centred on the IC50.", "以 IC50 为中心改用 2 倍梯度。"];
      case "shallow": return ["SHALLOW HILL", "Hill 斜率过缓", "Hill slope " + fc(q.h, 2) + " (|h| < " + res.th.hLo + ").", "Hill 斜率 " + fc(q.h, 2) + "（|h| < " + res.th.hLo + "）。", "Possible mixed populations, drug instability or a poor fit — look at the points.", "可能是细胞群体不均一、药物不稳定或拟合不好——看一下数据点。"];
      case "steep": return ["STEEP HILL", "Hill 斜率过陡", "Hill slope " + fc(q.h, 2) + " (|h| > " + res.th.hHi + ").", "Hill 斜率 " + fc(q.h, 2) + "（|h| > " + res.th.hHi + "）。", "Few doses on the slope, precipitation or non-specific toxicity; use a finer series.", "斜坡上浓度太少、药物析出或非特异性毒性；改用更细的梯度。"];
      case "r2": return ["POOR FIT", "拟合度低", "R² = " + q.r2.toFixed(3) + ".", "R² = " + q.r2.toFixed(3) + "。", "Look for outlier wells or a layout mistake.", "检查异常孔或布局错误。"];
      case "sd": return ["REPLICATES DISAGREE", "复孔不一致", "Replicate SD above " + res.sdMax + (normd() ? "% of vehicle" : "% of the top signal") + " at " + xs(q.xs) + " (up to " + f1(q.max) + ").", "在 " + xs(q.xs) + " 处复孔 SD 超过" + (normd() ? "溶剂对照的 " : "最高信号的 ") + res.sdMax + "%（最大 " + f1(q.max) + "）。", "Look at those wells below; exclude a clear pipetting error, otherwise repeat.", "看下面这些孔；明显的加样错误可以排除，否则重做。"];
      case "sat": return ["SATURATED WELLS", "饱和孔", q.n + " saturated well(s) left out.", "有 " + q.n + " 个饱和孔未参与拟合。", "Lower the gain or read time.", "降低增益或读数时间。"];
      case "few": return ["FEW DOSES", "浓度偏少", "Only " + q.n + " doses.", "只有 " + q.n + " 个浓度。", "8–10 doses give a much better-defined curve.", "8–10 个浓度能得到更可靠的曲线。"];
      case "starts": return ["UNSTABLE FIT", "拟合不稳定", "Different starting values end in different fits.", "不同初值得到不同结果。", "Constrain Top/Bottom or add doses.", "约束顶部/底部或增加浓度。"];
      case "top": return ["TOP OFF 100%", "顶部偏离 100%", "Fitted Top = " + f1(q.v) + "% of vehicle.", "拟合出的顶部 = 溶剂对照的 " + f1(q.v) + "%。", "Check the vehicle wells (edge effects, DMSO); or constrain Top = 100.", "检查溶剂对照孔（边缘效应、DMSO）；或约束顶部 = 100。"];
      case "botneg": return ["BOTTOM BELOW 0", "底部低于 0", "Fitted Bottom = " + f1(q.v) + "%.", "拟合出的底部 = " + f1(q.v) + "%。", "The blank may be too high; check it, or constrain Bottom = 0.", "空白可能偏高；检查空白，或约束底部 = 0。"];
      case "partial": return ["PARTIAL EFFECT", "部分抑制", "Maximum inhibition " + f1(q.emax) + "%: relative and absolute IC50 differ.", "最大抑制 " + f1(q.emax) + "%：相对和绝对 IC50 不同。", "Report which IC50 you use; for viability the absolute IC50 is usually what readers expect.", "注明报告的是哪一种 IC50；细胞活力实验通常报告绝对 IC50。"];
      case "absextrap": return ["ABS. IC50 EXTRAPOLATED", "绝对 IC50 外推", "The curve crosses 50% only above the highest dose.", "曲线要在最高浓度之上才降到 50%。", "Report absolute IC50 > the top dose.", "报告绝对 IC50 > 最高浓度。"];
      case "platespread": return ["PLATES DISAGREE", "各板不一致", "Per-plate IC50s differ " + fc(q.fold, 2) + "-fold.", "各板单独拟合的 IC50 相差 " + fc(q.fold, 2) + " 倍。", "Check cell density, passage and drug stock between runs.", "检查各次实验的细胞密度、代次和药物储液。"];
      case "single": return ["1 WELL PER DOSE", "单孔", "No replicates: the CI rests on the scatter around the curve only.", "没有复孔：置信区间只来自数据点围绕曲线的离散。", "Use duplicates or triplicates.", "用双复孔或三复孔。"];
      case "up": return ["RISING CURVE", "上升曲线", "The response rises with dose (EC50, not IC50).", "响应随剂量上升（应为 EC50 而非 IC50）。", "", ""];
      default: return [q.code, q.code, "", "", "", ""];
    }
  }
  // when the relative IC50 is shaky but the 50% crossing is inside the doses and tight, say so
  function absNote(o, en) {
    var a = o.abs;
    if (!a || a.x == null || !a.ci || a.x > o.xmax || a.x < o.xmin || a.ci[1] / a.ci[0] > 3) return "";
    return en ? " The absolute IC50 (" + fc(a.x) + " " + unit() + ", 95% CI " + ciTxt(a.ci) + ") is inside the doses and well determined — if 50% viability is what you report, use it."
      : " 绝对 IC50（" + fc(a.x) + " " + unit() + "，95% CI " + ciTxt(a.ci) + "）在测试浓度之内且估计稳定——如果你报告的是存活率 50% 的浓度，可以用它。";
  }
  function flagChip(q, o) { var t = flagText(q, o); return '<span class="ic-f ic-f-' + q.sev + '">' + L(t[0], t[1]) + "</span>"; }
  function nextText(o) {
    var n = o.next, u = unit();
    if (!n) return "";
    var list = function () { return I.series(n.top, n.fold, n.n).map(function (x) { return LM.fmtPlain(x, 3); }).join(", "); };
    if (n.kind === "ok") return L("Range is fine: the IC50 sits in the middle of the doses.", "浓度范围合适：IC50 位于测试浓度的中段。");
    if (n.kind === "check") return L("Fix the fit first (layout, concentrations).", "先解决拟合问题（布局、浓度）。");
    if (n.kind === "higher") return L("Go higher if solubility and the DMSO limit allow: top " + fc(n.top) + " " + u + ", " + fc(n.fold, 3) + "-fold, " + n.n + " doses (" + list() + " " + u + "). Otherwise report IC50 > " + fc(o.xmax) + " " + u + ".",
      "溶解度和 DMSO 上限允许的话提高浓度：最高 " + fc(n.top) + " " + u + "，" + fc(n.fold, 3) + " 倍，" + n.n + " 个浓度（" + list() + " " + u + "）。否则报告 IC50 > " + fc(o.xmax) + " " + u + "。");
    var why = n.kind === "finer" ? L("a 2-fold series puts more doses on the slope", "2 倍梯度能让斜坡上有更多浓度点") : n.kind === "shiftup" ? L("moves the range up so the curve reaches its bottom", "把范围上移，让曲线到底") : L("moves the range down so the top plateau is covered", "把范围下移，覆盖顶部平台");
    var sol = n.top > o.xmax * 3 ? L(" (check solubility and the DMSO limit)", "（注意溶解度和 DMSO 上限）") : "";
    return L("Top " + fc(n.top) + " " + u + ", " + fc(n.fold, 3) + "-fold, " + n.n + " doses (" + list() + " " + u + ")" + sol + " — " + why + ".",
      "最高 " + fc(n.top) + " " + u + "，" + fc(n.fold, 3) + " 倍，" + n.n + " 个浓度（" + list() + " " + u + "）" + sol + "——" + why + "。");
  }

  // ---------------------------------------------------------------- render
  function render() {
    var has = hasData();
    document.body.classList.toggle("el-empty", !has);
    $("exampleNote").hidden = !state.example;
    syncCompounds();
    renderMsgs();
    renderTabs();
    renderBlocks();
    renderControls();
    renderPlate();
    renderCompounds();
    if (!has) { $("wait").hidden = false; res = null; renderResults(); save(); return; }
    $("wait").hidden = true;
    res = analyse();
    renderPlate();
    renderQC();
    renderResults();
    renderMeta();
    save();
  }
  function renderMsgs() {
    var box = $("loadMsg");
    if (!lastMsgs && !recordCheck) { box.innerHTML = ""; return; }
    var h = (lastMsgs || []).map(function (m) { return "<span" + (m.ok ? "" : ' class="bad"') + ">" + (m.ok ? "" : "✗ ") + esc(L(m.en, m.zh)) + "</span>"; }).join("");
    if (recordCheck) h += "<span" + (recordCheck.ok ? "" : ' class="bad"') + ">" + esc(L(recordCheck.en, recordCheck.zh)) + "</span>";
    box.innerHTML = h;
  }
  function renderTabs() {
    var h = state.plates.map(function (pl, k) {
      var on = k === state.cur, dot = pl.reads && pl.reads.length;
      return '<button type="button" role="tab" class="ic-tab" data-tab="' + k + '" aria-selected="' + on + '">' + esc(plateName(k).toUpperCase()) + (dot ? "" : ' <small>' + L("empty", "空") + "</small>") + "</button>";
    }).join("");
    h += '<button type="button" class="ic-tab ic-tab-add" id="addPlate">' + L("+ ADD PLATE", "+ 添加板") + "</button>";
    if (state.plates.length > 1) h += '<button type="button" class="lm-link ic-tab-del" id="delPlate">' + L("REMOVE THIS PLATE", "删除这块板") + "</button>";
    if (state.tables.length) h += state.tables.map(function (t, i) { return '<span class="ic-tab ic-tab-t">' + esc(t.name) + ' <button type="button" class="ic-x" data-deltable="' + i + '" aria-label="remove">×</button></span>'; }).join("");
    $("plateTabs").innerHTML = h;
  }
  function renderBlocks() {
    var pl = P(), reads = pl.reads || [];
    var opts = reads.map(function (b, i) {
      var wl = E.wavelength(b.label);
      return '<option value="' + i + '">' + esc((i + 1) + ". " + (b.label || (wl ? wl + " nm" : L("Read", "读数") + " " + (i + 1))).slice(0, 70)) + "</option>";
    }).join("");
    $("sigSel").innerHTML = opts; $("sigSel").value = String(pl.sig);
    $("refSel").innerHTML = '<option value="-1">' + L("none", "不减") + "</option>" + opts; $("refSel").value = String(pl.ref);
    $("sigSel").parentNode.hidden = reads.length < 2;
    $("refSel").parentNode.hidden = reads.length < 2;
    var ld = state.load;
    $("splitWrap").hidden = !(ld && ld.multi && state.cur >= ld.at && state.cur < ld.at + ld.n);
    var cur = state.split === "auto" ? (ld && ld.n > 1 ? "plates" : "reads") : state.split;
    segSet("splitSeg", cur);
    var s = pl.src || {};
    $("srcInfo").innerHTML = s.name ? "<b>" + esc(s.name) + "</b>" + (s.instrument ? " · " + esc(s.instrument) : "") + (s.label ? " · " + esc(s.label.slice(0, 80)) : "") : (reads.length ? "" : esc(L(plateName(state.cur) + " has no readings yet — open or paste them above.", plateName(state.cur) + " 还没有读数——在上面打开或粘贴。")));
  }
  function segSet(id, v) {
    Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); });
  }
  function renderControls() {
    segSet("brushSeg", state.brush); segSet("repSeg", state.rep); segSet("dirSeg", state.dir);
    segSet("normSeg", state.set.norm); segSet("topSeg", state.set.top); segSet("botSeg", state.set.bot); segSet("hillSeg", state.set.hill);
    var ids = cpdIds().filter(function (id) { return !state.compounds[id].table; });
    var nxt = nextCid();
    $("cidSel").innerHTML = ids.map(function (id) { return '<option value="' + esc(id) + '">' + esc(id + " · " + state.compounds[id].name) + "</option>"; }).join("") + '<option value="">' + esc(L("+ new compound (" + nxt + ")", "+ 新化合物（" + nxt + "）")) + "</option>";
    $("cidSel").value = state.cid && state.compounds[state.cid] ? state.cid : "";
    if (document.activeElement !== $("nptsIn")) $("nptsIn").value = state.npts;
    $("seriesTools").classList.toggle("is-off", state.brush !== "cmp");
    var hint = {
      cmp: L("Tap the well with the HIGHEST dose; the series runs in the arrow's direction, replicates beside it.", "点最高浓度所在的孔；梯度沿箭头方向排列，复孔排在旁边。"),
      veh: L("Tap a well, or a row letter / column number for the whole line. Vehicle = cells + the same solvent as the drug wells.", "点一个孔，或点行字母 / 列号设置整行整列。溶剂对照 = 细胞 + 与药物孔相同的溶剂。"),
      blk: L("Tap a well, or a row letter / column number. Blank = medium and reagent, no cells.", "点一个孔，或点行字母 / 列号。空白 = 培养基和显色试剂，无细胞。"),
      kill: L("Tap a well, or a row letter / column number. Kill control = cells killed completely (e.g. 10% DMSO, staurosporine, Triton).", "点一个孔，或点行字母 / 列号。全杀对照 = 细胞被完全杀死（如 10% DMSO、星孢菌素、Triton）。"),
      off: L("Tap a well to leave it out of every calculation; tap again to use it.", "点一个孔把它排除在计算之外；再点一次恢复。"),
      clr: L("Tap a well, or a row letter / column number, to clear it.", "点一个孔，或点行字母 / 列号来清除。")
    }[state.brush];
    $("brushHint").textContent = hint;
    $("normSeg").parentNode.classList.toggle("ic-off", false);
    $("zeroSel").value = state.set.zero;
    ["topVal", "botVal", "hillVal", "sdMax"].forEach(function (id) { if (document.activeElement !== $(id)) $(id).value = state.set[id]; });
    var tEff = I.th({ th: thParsed() });
    Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (inp) {
      var k = inp.getAttribute("data-th");
      if (document.activeElement !== inp) inp.value = state.set.th[k];
      inp.classList.toggle("is-changed", tEff[k] !== I.TH[k]);
    });
    $("sdMax").classList.toggle("is-changed", LM.parse(state.set.sdMax) !== 15);
    var nCh = thChanged().length;
    $("thSum").textContent = nCh ? L(nCh + " changed from the defaults — results below use your thresholds", "有 " + nCh + " 项与默认值不同——下面的结果按你的阈值判定") : L("when a compound is called inactive, not reliable or use with caution — change them to suit your assay", "什么情况下标为无活性、不可信或需谨慎——可按你的实验调整");
    $("topVal").disabled = state.set.top !== "fix"; $("botVal").disabled = state.set.bot !== "fix"; $("hillVal").disabled = state.set.hill !== "fix";
    $("unitSel").value = state.set.unit;
    $("assaySel").value = state.set.assay;
    $("presetSel").value = state.preset || "rows3";
    $("copyLayout").hidden = state.plates.length < 2;
    Array.prototype.forEach.call(document.querySelectorAll(".ic-unit"), function (el) { el.textContent = unit(); });
    Array.prototype.forEach.call(document.querySelectorAll(".ic-sdunit"), function (el) { el.textContent = normd() ? L("% of vehicle", "% 溶剂对照") : L("% of top signal", "% 最高信号"); });
    $("refCpd").innerHTML = '<option value="">' + L("none", "无") + "</option>" + cpdIds().map(function (id) { return '<option value="' + esc(id) + '">' + esc(state.compounds[id].name) + "</option>"; }).join("");
    $("refCpd").value = state.set.ref && state.compounds[state.set.ref] ? state.set.ref : "";
    $("layoutFor").textContent = L("TAP WELLS ON " + plateName(state.cur).toUpperCase() + " · SERIES · VEHICLE · BLANK", "在" + plateName(state.cur) + "上点选 · 梯度 · 溶剂对照 · 空白");
  }

  var TYPE_NAME = { veh: ["Vehicle", "溶剂对照"], blk: ["Blank", "空白"], kill: ["Kill control", "全杀对照"] };
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }
  function renderPlate() {
    var pl = P(), cp = coreCompounds();
    var np = res && res.plates[state.cur], sdBad = {};
    if (res) res.compounds.forEach(function (o) {
      var f = flagOf(o, "sd"); if (!f) return;
      o.pts.forEach(function (q) { if (q.plate === state.cur && f.xs.some(function (x) { return Math.abs(x - q.x) <= 1e-9 * x; })) sdBad[q.well] = 1; });
    });
    var h = '<span class="el-corner"></span>';
    E.COLS.forEach(function (c, j) { h += '<button type="button" class="el-ch ic-hd" data-col="' + j + '" title="' + esc(L("Column ", "第 ") + c + L("", " 列")) + '">' + c + "</button>"; });
    E.ROWS.forEach(function (R, i) {
      h += '<button type="button" class="el-rh ic-hd" data-row="' + i + '" title="' + esc(L("Row ", "第 ") + R + L("", " 行")) + '">' + R + "</button>";
      E.COLS.forEach(function (C) {
        var w = R + C, o = pl.wells[w], v = wellRaw(pl, w), sat = wellSat(pl, w), style = "", lab = "", title = w;
        var cls = "el-w" + (o ? " t-" + o.t : "") + (pl.ex[w] ? " is-ex" : "") + (sat ? " is-sat" : "") + (sdBad[w] && !pl.ex[w] ? " is-cv" : "");
        if (o && o.t === "cmp") {
          var col = colorOf(o.c), nmax = Math.max(1, I.dosesOf([pl], o.c) - 1);
          style = ' style="background:' + hexA(col, 0.12 + 0.5 * (1 - o.i / nmax)) + ";border-color:" + col + '"';
          lab = o.c;
          var x = I.concOf(cp[o.c], o.i);
          title += " · " + (state.compounds[o.c] ? state.compounds[o.c].name : o.c) + " · " + (x != null ? fc(x) + " " + unit() : L("dose ", "第 ") + (o.i + 1) + L("", " 个浓度"));
        } else if (o) { lab = o.t === "veh" ? "VEH" : o.t === "blk" ? "BLK" : "0%"; title += " · " + L(TYPE_NAME[o.t][0], TYPE_NAME[o.t][1]); }
        if (v != null || sat) title += " · " + (sat ? L("saturated", "饱和") : rawFmt(v)) + (np && np.v[w] != null && normd() ? " · " + f1(np.v[w]) + "%" : "");
        if (pl.ex[w]) title += " · " + L("excluded", "已排除");
        h += '<button type="button" class="' + cls + '"' + style + ' data-w="' + w + '" title="' + esc(title) + '" aria-label="' + esc(title) + '"><i>' + esc(lab) + "</i><b>" + (sat ? "OVR" : rawFmt(v)) + "</b></button>";
      });
    });
    $("plate").innerHTML = h;
    var used = {};
    Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "cmp") used[pl.wells[w].c] = 1; });
    $("legend").innerHTML = Object.keys(used).sort(E.idOrder).map(function (id) { return '<span class="ic-lg"><i style="background:' + colorOf(id) + '"></i>' + esc(id + " " + (state.compounds[id] ? state.compounds[id].name : "")) + "</span>"; }).join("") +
      '<span class="el-lg t-veh">' + L("vehicle 100%", "溶剂对照 100%") + '</span><span class="el-lg t-blk">' + L("blank", "空白") + '</span><span class="el-lg t-kill">' + L("kill 0%", "全杀 0%") + "</span>" +
      '<span class="qp-lg-ex">' + L("excluded", "已排除") + '</span><span class="el-lg-cv">' + L("replicates disagree", "复孔不一致") + '</span><span class="el-lg-sat">' + L("saturated (OVR)", "饱和 (OVR)") + "</span>";
  }

  function renderCompounds() {
    var ids = cpdIds();
    $("cpdCount").textContent = ids.length ? String(ids.length) : "";
    var opts = [["", L("as set in step 3", "按第 3 步设置")], ["free", L("all 4 free", "4 个参数都拟合")], ["b0", "Bottom = 0"], ["t100", "Top = 100"], ["t100b0", "Top = 100, Bottom = 0"], ["h1", "Hill = −1"]];
    $("cpdRows").innerHTML = ids.length ? ids.map(function (id) {
      var c = state.compounds[id], w = wellsOfCpd(id), col = colorOf(id);
      var fit = '<select class="ic-fitsel" data-g="' + esc(id) + '" data-k="fit" aria-label="' + esc(id) + ' fit">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (c.fit === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>";
      var idCell = '<td class="nm"><span class="ic-sw" style="background:' + col + '"></span>' + esc(c.table ? "T" + c.table : id) + "</td>";
      if (c.table) return "<tr>" + idCell + '<td><input type="text" class="pp-in pp-name" data-g="' + esc(id) + '" data-k="name" value="' + esc(c.name) + '"></td><td colspan="3" class="ic-dim">' + esc(L("from pasted table " + c.table, "来自粘贴的表格 " + c.table)) + "</td><td>" + fit + '</td><td><button type="button" class="ic-x" data-delcpd="' + esc(id) + '" aria-label="remove">×</button></td></tr>';
      var n = I.dosesOf(state.plates, id), cp = coreCompounds()[id];
      var ser = [];
      for (var i = 0; i < n; i++) ser.push(I.concOf(cp, i));
      var preview = ser.length && ser.every(function (x) { return x != null; }) ? ser.map(function (x) { return LM.fmtPlain(x, 3); }).join(", ") : "";
      var bad = !cp.list && !(cp.top > 0);
      return '<tr' + (bad && w.n ? ' class="is-bad"' : "") + ">" + idCell +
        '<td><input type="text" class="pp-in pp-name" data-g="' + esc(id) + '" data-k="name" value="' + esc(c.name) + '" aria-label="' + esc(id) + ' name"></td>' +
        '<td class="n"><input type="text" class="pp-in" data-g="' + esc(id) + '" data-k="top" inputmode="decimal" value="' + esc(c.top) + '" placeholder="' + (c.list ? "—" : "") + '" aria-label="' + esc(id) + ' top"' + (c.list ? " disabled" : "") + "></td>" +
        '<td class="n"><input type="text" class="pp-in ic-fold" data-g="' + esc(id) + '" data-k="fold" inputmode="decimal" value="' + esc(c.fold) + '" aria-label="' + esc(id) + ' fold"' + (c.list ? " disabled" : "") + "></td>" +
        '<td class="ic-doses"><input type="text" class="pp-in" data-g="' + esc(id) + '" data-k="list" value="' + esc(c.list) + '" placeholder="' + esc(preview || L(n + " doses — type the top concentration", n + " 个浓度——请填最高浓度")) + '" aria-label="' + esc(id) + ' doses"><small>' + esc(L(w.n + " wells · " + w.plates + (w.plates === 1 ? " plate" : " plates"), w.n + " 孔 · " + w.plates + " 块板")) + "</small></td>" +
        "<td>" + fit + '</td><td><button type="button" class="ic-x" data-delcpd="' + esc(id) + '" title="' + esc(L("Remove this compound and its wells", "删除这个化合物及其孔")) + '" aria-label="remove">×</button></td></tr>';
    }).join("") : '<tr><td colspan="7" class="qp-none">' + L("No compounds yet — choose COMPOUND SERIES and tap a well, or apply a common layout.", "还没有化合物——选“化合物梯度”再点孔位，或套用常用布局。") + "</td></tr>";
  }

  function renderQC() {
    var rows = res.plates.map(function (np, k) {
      if (!np.has) return '<tr class="is-dim"><td class="nm">' + esc(plateName(k)) + '</td><td colspan="6" class="ic-dim">' + L("no readings", "无读数") + "</td></tr>";
      var fl = [];
      if (!np.ok) fl.push('<span class="ic-f ic-f-bad">' + (np.why === "noveh" ? L("NO VEHICLE WELLS — can't normalise", "没有溶剂对照孔——无法归一化") : L("VEHICLE = 0% REF.", "溶剂对照 = 0% 参照")) + "</span>");
      np.flags.forEach(function (q) {
        var t = { zbad: ["Z′ < 0: CONTROLS OVERLAP", "Z′ < 0：对照重叠", "bad"], zlow: ["Z′ < " + res.th.z, "Z′ < " + res.th.z, "warn"], vehcv: ["VEHICLE CV > " + res.th.vehCv + "%", "溶剂 CV > " + res.th.vehCv + "%", "warn"], sb: ["S/B < " + res.th.sb, "S/B < " + res.th.sb, "warn"], nozero: ["NO 0% WELLS", "没有 0% 参照孔", "warn"], noconc: [q.n + " WELLS WITHOUT CONC.", q.n + " 个孔缺浓度", "warn"] }[q.code];
        if (t) fl.push('<span class="ic-f ic-f-' + t[2] + '">' + L(t[0], t[1]) + "</span>");
      });
      if (!fl.length) fl.push('<span class="el-ok">OK</span>');
      var zl = np.zero.what === "kill" ? L("kill", "全杀") : np.zero.what === "blk" ? L("blank", "空白") : L("none", "无");
      return '<tr><td class="nm">' + esc(plateName(k)) + '</td><td class="n">' + rawFmt(np.veh.mean) + ' <small>n=' + np.veh.wells.length + '</small></td><td class="n">' + f1(np.veh.cv) + '</td><td class="n">' + (np.zero.what === "none" ? "—" : rawFmt(np.zero.value)) + " <small>" + esc(zl) + '</small></td><td class="n">' + (np.sb != null ? fc(np.sb, 3) : "—") + '</td><td class="n">' + (np.zprime != null ? np.zprime.toFixed(2) : "—") + "</td><td>" + fl.join(" ") + "</td></tr>";
    });
    if (state.tables.length) rows.push('<tr class="is-dim"><td class="nm">' + L("Tables", "表格") + '</td><td colspan="6" class="ic-dim">' + L("pasted values are used as given (no plate controls)", "粘贴的数值按原样使用（没有板对照）") + "</td></tr>");
    $("qcRows").innerHTML = rows.join("");
  }

  // ---- charts
  function markerPath(shape, x, y, r) {
    if (shape === "circle") return "M" + (x - r) + " " + y + "a" + r + " " + r + " 0 1 0 " + (2 * r) + " 0a" + r + " " + r + " 0 1 0 " + (-2 * r) + " 0z";
    var poly = { square: [4, 45], triUp: [3, -90], diamond: [4, 0], triDown: [3, 90], hex: [6, 0], triLeft: [3, 180], pent: [5, -90] }[shape] || [4, 45];
    var k = poly[0], rot = poly[1] * Math.PI / 180, rr = shape === "square" ? r * 1.25 : shape.indexOf("tri") === 0 ? r * 1.3 : r * 1.15, d = "";
    for (var i = 0; i < k; i++) { var a = rot + 2 * Math.PI * i / k; d += (i ? "L" : "M") + (x + rr * Math.cos(a)).toFixed(1) + " " + (y + rr * Math.sin(a)).toFixed(1); }
    return d + "z";
  }
  function niceTicks(a, b, n) {
    var step = Math.pow(10, Math.floor(Math.log10((b - a) / n))), err = (b - a) / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var out = [];
    for (var t = Math.ceil(a / step) * step; t <= b + 1e-12; t += step) out.push(Math.round(t / step) * step);
    return out;
  }
  var CSS_EXPORT = '<style>text{font-family:"IBM Plex Sans",Helvetica,Arial,sans-serif;font-size:12px;fill:#4A5655}.g{stroke:#E8E4D8}.ax{stroke:#1B2224;stroke-width:1.2}.h50{stroke:#8A918C;stroke-dasharray:4 3}.lg{fill:#1B2224}</style>';
  // list: compounds to draw; opts: {detail: bool, forExport: bool}
  function chartSvg(list, opts) {
    opts = opts || {};
    list = list.filter(function (o) { return o.levels.length; });
    if (!list.length) return "";
    var detail = !!opts.detail, W = detail ? 600 : 900, legendRows = detail ? 0 : Math.ceil(list.length / 3);
    var m = { l: 58, r: 16, t: 14, b: 46 + legendRows * 20 }, H = (detail ? 340 : 430) + legendRows * 20;
    var xs = [], ys = [];
    list.forEach(function (o) { o.levels.forEach(function (l) { xs.push(l.x); ys.push(l.mean + (l.sd || 0), l.mean - (l.sd || 0)); }); if (detail) o.pts.forEach(function (p) { if (p.y != null) ys.push(p.y); }); });
    var lx0 = Math.floor(Math.log10(Math.min.apply(null, xs) / 1.6) * 2) / 2, lx1 = Math.ceil(Math.log10(Math.max.apply(null, xs) * 1.6) * 2) / 2;
    if (lx1 - lx0 < 1) { lx0 -= 0.5; lx1 += 0.5; }
    var y0, y1, nm = normd() && !list.some(function (o) { return /^T/.test(o.id) && false; });
    if (nm) { y0 = Math.min(-10, Math.floor((Math.min.apply(null, ys) - 5) / 10) * 10); y1 = Math.max(120, Math.ceil((Math.max.apply(null, ys) + 5) / 10) * 10); }
    else { var a = Math.min.apply(null, ys), b = Math.max.apply(null, ys), pd = (b - a) * 0.08 || 1; y0 = Math.min(0, a - pd); y1 = b + pd; }
    var X = function (x) { return m.l + (Math.log10(x) - lx0) / (lx1 - lx0) * (W - m.l - m.r); };
    var Y = function (y) { return m.t + (1 - (Math.max(y0, Math.min(y1, y)) - y0) / (y1 - y0)) * (H - m.t - m.b); };
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(L("Dose-response curves", "剂量反应曲线")) + '">' + (opts.forExport ? CSS_EXPORT + '<rect width="' + W + '" height="' + H + '" fill="#fff"/>' : "");
    for (var e = Math.ceil(lx0); e <= Math.floor(lx1); e++) {
      for (var k = 1; k <= 9; k++) {
        var lv = e + Math.log10(k); if (lv < lx0 || lv > lx1) continue;
        var gx = X(Math.pow(10, lv)).toFixed(1);
        s += '<line class="g" x1="' + gx + '" x2="' + gx + '" y1="' + m.t + '" y2="' + (H - m.b) + '"' + (k === 1 ? "" : ' stroke-opacity=".45"') + "/>";
        if (k === 1) s += '<text x="' + gx + '" y="' + (H - m.b + 16) + '" text-anchor="middle">' + LM.fmt(Math.pow(10, e)) + "</text>";
      }
    }
    niceTicks(y0, y1, 6).forEach(function (t) { var gy = Y(t).toFixed(1); s += '<line class="g" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (m.l - 6) + '" y="' + (+gy + 4) + '" text-anchor="end">' + LM.fmtPlain(t, 4) + "</text>"; });
    if (nm) s += '<line class="h50" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(50).toFixed(1) + '" y2="' + Y(50).toFixed(1) + '"/>';
    s += '<line class="ax" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (H - m.b) + '" y2="' + (H - m.b) + '"/><line class="ax" x1="' + m.l + '" x2="' + m.l + '" y1="' + m.t + '" y2="' + (H - m.b) + '"/>';
    list.forEach(function (o) {
      var col = colorOf(o.id), shp = shapeOf(o.id);
      // curve over the tested range ± half a decade
      if (o.fit && o.fit.ok && o.verdict !== "nofit" && o.verdict !== "inactive") {
        var a0 = Math.max(lx0, Math.log10(o.xmin) - 0.5), a1 = Math.min(lx1, Math.log10(o.xmax) + 0.5), d = "";
        for (var i = 0; i <= 160; i++) { var lx = a0 + i / 160 * (a1 - a0); d += (i ? "L" : "M") + X(Math.pow(10, lx)).toFixed(1) + " " + Y(I.f(o.fit.p, Math.pow(10, lx))).toFixed(1); }
        s += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2"' + (o.verdict === "poor" || o.verdict === "inactive" ? ' stroke-dasharray="6 4"' : "") + "/>";
        if (detail && o.ic50 && o.ic50 >= Math.pow(10, lx0) && o.ic50 <= Math.pow(10, lx1)) {
          var ix = X(o.ic50).toFixed(1);
          if (o.ci) { var c0 = X(Math.max(o.ci[0], Math.pow(10, lx0))), c1 = X(Math.min(o.ci[1], Math.pow(10, lx1))); s += '<rect x="' + c0.toFixed(1) + '" y="' + m.t + '" width="' + Math.max(0, c1 - c0).toFixed(1) + '" height="' + (H - m.t - m.b) + '" fill="' + col + '" fill-opacity=".08"/>'; }
          s += '<line x1="' + ix + '" x2="' + ix + '" y1="' + Y(I.f(o.fit.p, o.ic50)).toFixed(1) + '" y2="' + (H - m.b) + '" stroke="' + col + '" stroke-dasharray="3 3"/>';
          s += '<text x="' + (+ix + 4) + '" y="' + (H - m.b - 6) + '">IC50 ' + esc(fc(o.ic50)) + "</text>";
        }
      }
      if (detail) {
        o.pts.forEach(function (p) {
          if (p.y == null || !isFinite(p.y)) return;
          var pshape = SHAPE[Math.max(0, p.plate) % 8], x = X(p.x), y = Y(p.y);
          var tip = (p.plate >= 0 ? plateName(p.plate) + " " + p.well : L("table", "表格")) + " · " + fc(p.x) + " " + unit() + " · " + (nm ? f1(p.y) + "%" : rawFmt(p.y)) + (p.ex ? " · " + L("excluded — tap to use", "已排除——点击恢复") : " · " + L("tap to exclude", "点击排除"));
          s += '<path class="ic-pt' + (p.ex ? " is-ex" : "") + '" d="' + markerPath(pshape, x, y, 4.5) + '" fill="' + (p.ex ? "#fff" : col) + '" stroke="' + (p.ex ? "#A9ADA3" : "#fff") + '" stroke-width="' + (p.ex ? 1.4 : 1.5) + '"' + (p.ex ? ' stroke-dasharray="2 1.5"' : "") + (p.plate >= 0 ? ' data-pl="' + p.plate + '" data-w="' + p.well + '"' : "") + "><title>" + esc(tip) + "</title></path>";
          if (p.plate >= 0) s += '<rect class="ic-hit" x="' + (x - 9).toFixed(1) + '" y="' + (y - 9).toFixed(1) + '" width="18" height="18" fill="transparent" data-pl="' + p.plate + '" data-w="' + p.well + '"><title>' + esc(tip) + "</title></rect>";
        });
      } else {
        o.levels.forEach(function (l) {
          var x = X(l.x), y = Y(l.mean);
          if (l.n > 1 && isFinite(l.sd) && l.sd > 0) {
            var ya = Y(l.mean + l.sd), yb = Y(l.mean - l.sd);
            s += '<path d="M' + x.toFixed(1) + " " + ya.toFixed(1) + "V" + yb.toFixed(1) + "M" + (x - 3).toFixed(1) + " " + ya.toFixed(1) + "h6M" + (x - 3).toFixed(1) + " " + yb.toFixed(1) + 'h6" stroke="' + col + '" stroke-width="1.2" fill="none"/>';
          }
          s += '<path d="' + markerPath(shp, x, y, 4.5) + '" fill="' + col + '" stroke="#fff" stroke-width="1.5"><title>' + esc(o.name + " · " + fc(l.x) + " " + unit() + " · " + (nm ? f1(l.mean) + "% ± " + f1(l.sd) : rawFmt(l.mean) + " ± " + rawFmt(l.sd)) + " (n = " + l.n + ")") + "</title></path>";
        });
      }
    });
    s += '<text x="' + ((W + m.l) / 2) + '" y="' + (H - m.b + 34) + '" text-anchor="middle">' + esc(L("concentration", "浓度") + " (" + unit() + ", log)") + "</text>";
    s += '<text transform="translate(14 ' + ((H - m.b + m.t) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(nm ? L("% of vehicle", "存活率（% 溶剂对照）") : L("signal", "信号")) + "</text>";
    if (!detail) {
      list.forEach(function (o, i) {
        var lx = m.l + (i % 3) * ((W - m.l) / 3), ly = H - legendRows * 20 + Math.floor(i / 3) * 20 + 4;
        s += '<path d="M' + lx + " " + ly + "h22" + '" stroke="' + colorOf(o.id) + '" stroke-width="2"/><path d="' + markerPath(shapeOf(o.id), lx + 11, ly, 4.5) + '" fill="' + colorOf(o.id) + '" stroke="#fff" stroke-width="1.5"/>';
        s += '<text class="lg" x="' + (lx + 28) + '" y="' + (ly + 4) + '">' + esc((o.name.length > 26 ? o.name.slice(0, 25) + "…" : o.name) + (o.verdict === "good" || o.verdict === "caution" ? " · " + fc(o.ic50) + " " + unit() : "")) + "</text>";
      });
    }
    return s + "</svg>";
  }

  // ---- results
  function renderResults() {
    if (!res) { ["warnings", "summary", "chart", "resRows", "detail", "nextBox", "methods", "algo"].forEach(function (id) { $(id).innerHTML = ""; }); return; }
    var ws = [];
    res.plates.forEach(function (np, k) {
      if (np.has && !np.ok) ws.push(np.why === "noveh" ? [plateName(k) + ": no vehicle wells, so it can't be normalised — mark the VEHICLE wells, or switch RESPONSE to RAW SIGNAL.", plateName(k) + "：没有溶剂对照孔，无法归一化——请标出“溶剂对照”孔，或把响应值改成“原始信号”。"] : [plateName(k) + ": vehicle and 0% reference read the same.", plateName(k) + "：溶剂对照与 0% 参照读数相同。"]);
      if (np.flags.some(function (q) { return q.code === "zbad"; })) ws.push([plateName(k) + ": Z′ is below 0 — vehicle and 0% wells overlap; results from this plate can't be trusted.", plateName(k) + "：Z′ 低于 0——溶剂对照和 0% 参照重叠，这块板的结果不可信。"]);
    });
    var noTop = cpdIds().filter(function (id) { var c = state.compounds[id]; return !c.table && wellsOfCpd(id).n && !c.list && !(LM.parse(c.top) > 0); });
    if (noTop.length) ws.push(["Type the top concentration for " + noTop.join(", ") + " in step 2.", "请在第 2 步填入 " + noTop.join("、") + " 的最高浓度。"]);
    if (state.set.norm === "raw" && (state.set.top === "fix" || state.set.bot === "fix")) ws.push(["Top/Bottom are fixed, but the response is raw signal — the fixed values are in signal units.", "顶部/底部被固定了，但响应值是原始信号——固定值按信号单位计算。"]);
    $("warnings").innerHTML = ws.map(function (w) { return "<li><b>" + L("CHECK", "检查") + "</b>" + esc(L(w[0], w[1])) + "</li>"; }).join("");
    var cs = res.compounds, n = { good: 0, caution: 0, poor: 0, inactive: 0 };
    cs.forEach(function (o) { if (o.verdict === "nofit") n.poor++; else n[o.verdict]++; });
    $("summary").innerHTML = '<span><b>' + n.good + "</b> " + L("reliable", "可信") + '</span><span class="' + (n.caution ? "is-w" : "") + '"><b>' + n.caution + "</b> " + L("use with caution", "谨慎使用") + '</span><span class="' + (n.poor ? "is-w" : "") + '"><b>' + n.poor + "</b> " + L("not reliable", "不可信") + "</span><span><b>" + n.inactive + "</b> " + L("inactive", "无活性") + '</span><span class="el-sum-r">' + esc(L(cs.length + " compounds · " + res.plates.filter(function (p) { return p.has; }).length + " plates", cs.length + " 个化合物 · " + res.plates.filter(function (p) { return p.has; }).length + " 块板")) + "</span>";
    var shown = cs.filter(function (o) { return o.levels.length; }).slice(0, 8);
    $("chart").innerHTML = shown.length ? chartSvg(shown, {}) + (cs.length > 8 ? '<figcaption>' + esc(L("Showing the first 8 compounds — tap a row for the others.", "只显示前 8 个化合物——点表格中的行查看其他。")) + "</figcaption>" : "") : "";
    $("vsRefHead").hidden = !res.ref;
    $("resRows").innerHTML = cs.length ? cs.map(function (o) {
      var good = o.verdict === "good" || o.verdict === "caution", u = unit();
      var rel = good ? "<b>" + esc(relTxt(o).replace(" " + u, "")) + "</b>" : '<span class="el-dim">' + esc(relTxt(o).replace(" " + u, "")) + "</span>";
      var flags = o.flags.filter(function (q) { return q.sev !== "info" || q.code === "partial"; }).map(function (q) { return flagChip(q, o); }).join(" ");
      var hill = o.fit && o.fit.ok && o.verdict !== "inactive" ? fc(o.hill, 3) + (o.fit.free[3] ? "" : "<small>*</small>") : "—";
      var tb = o.fit && o.fit.ok && o.verdict !== "inactive" ? f1(o.fit.p.top) + (o.fit.free[0] ? "" : "<small>*</small>") + " / " + f1(o.fit.p.bot) + (o.fit.free[1] ? "" : "<small>*</small>") : "—";
      var vs = !res.ref ? "" : '<td class="n">' + (o.id === res.ref ? '<span class="ic-dim">REF</span>' : o.vsRef ? "×" + fc(o.vsRef.ratio, 3) + "<br><small>" + fc(o.vsRef.ci[0], 2) + "–" + fc(o.vsRef.ci[1], 2) + (o.vsRef.p < 0.001 ? ", p < 0.001" : ", p = " + o.vsRef.p.toFixed(3)) + "</small>" : "—") + "</td>";
      return '<tr data-id="' + esc(o.id) + '" class="' + (sel === o.id ? "is-sel" : "") + '"><td class="ic-name"><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + (o.geo ? '<br><small class="ic-dim">' + esc(L(o.geo.n + " plates: geo. mean " + fc(o.geo.mean), o.geo.n + " 块板：几何均值 " + fc(o.geo.mean))) + "</small>" : "") + '</td><td class="n">' + rel + '</td><td class="n">' + (good && o.ci ? esc(ciTxt(o.ci)) : "—") + '</td><td class="n">' + esc(absTxt(o)) + (o.abs && o.abs.ci && o.verdict !== "inactive" && o.abs.x != null && o.abs.x <= o.xmax && o.abs.x >= o.xmin ? "<br><small>" + esc(ciTxt(o.abs.ci)) + "</small>" : "") + '</td><td class="n">' + (good && o.pIC50 != null ? o.pIC50.toFixed(2) : "—") + '</td><td class="n">' + hill + '</td><td class="n">' + tb + '</td><td class="n">' + (o.fit && o.fit.ok && isFinite(o.fit.r2) ? o.fit.r2.toFixed(3) : "—") + "</td>" + vs + "<td>" + verdictHtml(o.verdict) + (flags ? '<div class="ic-flags">' + flags + "</div>" : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="10" class="qp-none">' + L("No compound has readings yet.", "还没有化合物有读数。") + "</td></tr>";
    if (sel && !cs.some(function (o) { return o.id === sel; })) sel = null;
    renderDetail();
    var nx = cs.filter(function (o) { return o.next && o.next.kind !== "ok"; });
    $("nextBox").innerHTML = nx.length ? '<div class="presets-k">' + L("NEXT RUN", "下一轮实验") + ' <span class="dt-count">' + nx.length + '</span> <button type="button" class="lm-link" id="copyNext">' + L("COPY", "复制") + "</button></div><ol>" + nx.map(function (o) { return "<li><b>" + esc(o.name) + "</b> — " + esc(nextText(o)) + "</li>"; }).join("") + "</ol>" : "";
    $("methods").textContent = methods();
    $("algo").textContent = L("Calculated with labmate.tools 5.7 Dose-Response & IC50 Analyzer, algorithm " + I.ALGO + ", " + new Date().toISOString().slice(0, 10) + ". * = fixed, not fitted.", "由 labmate.tools 5.7 剂量反应与 IC50 分析器计算，算法 " + I.ALGO + "，" + new Date().toISOString().slice(0, 10) + "。* = 固定值，未拟合。");
  }
  function renderDetail() {
    var o = sel && res ? res.compounds.filter(function (x) { return x.id === sel; })[0] : null;
    if (!o) { $("detail").innerHTML = ""; return; }
    var u = unit(), f = o.fit, nm = normd();
    var h = '<div class="dt-work-h"><span>' + L("COMPOUND", "化合物") + '</span><b><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + "</b> " + verdictHtml(o.verdict) + '<button type="button" class="lm-link ic-close" id="closeDetail">' + L("CLOSE", "关闭") + "</button></div>";
    h += '<div class="ic-dgrid"><figure class="el-chart ic-dchart" id="dchart">' + chartSvg([o], { detail: true }) + '<figcaption>' + esc(L("Each well; marker shape = plate. Tap a point to exclude or restore that well.", "每个点是一个孔，形状代表板。点一个点可以排除或恢复那个孔。")) + "</figcaption></figure><div>";
    // parameters
    if (f && f.ok && o.verdict !== "inactive") {
      var ci = f.ci || {}, row = function (k, v, c) { return "<tr><td>" + k + '</td><td class="n">' + v + '</td><td class="n el-se">' + (c || "") + "</td></tr>"; };
      h += '<table class="el-ptab"><thead><tr><th></th><th class="n">' + L("VALUE", "数值") + '</th><th class="n">95% CI</th></tr></thead><tbody>' +
        row("IC50 <small>" + L("relative", "相对") + " · " + esc(u) + "</small>", fc(o.ic50, 4), ci.ic50 ? ciTxt(ci.ic50) : "") +
        (o.abs ? row("IC50 <small>" + L("absolute", "绝对") + " · " + esc(u) + "</small>", esc(absTxt(o)), o.abs.ci && o.abs.x <= o.xmax ? ciTxt(o.abs.ci) : "") : "") +
        (o.pIC50 != null ? row("pIC50", o.pIC50.toFixed(2), o.pCi ? o.pCi[0].toFixed(2) + "–" + o.pCi[1].toFixed(2) : "") : "") +
        row(L("Hill slope", "Hill 斜率"), fc(o.hill, 3) + (f.free[3] ? "" : " *"), ci.h ? (o.dir === "down" ? fc(-ci.h[1], 3) + " – " + fc(-ci.h[0], 3) : fc(ci.h[0], 3) + " – " + fc(ci.h[1], 3)) : "") +
        row("Top", (nm ? f1(f.p.top) : rawFmt(f.p.top)) + (f.free[0] ? "" : " *"), ci.top ? (nm ? f1(ci.top[0]) + "–" + f1(ci.top[1]) : rawFmt(ci.top[0]) + "–" + rawFmt(ci.top[1])) : "") +
        row("Bottom", (nm ? f1(f.p.bot) : rawFmt(f.p.bot)) + (f.free[1] ? "" : " *"), ci.bot ? (nm ? f1(ci.bot[0]) + "–" + f1(ci.bot[1]) : rawFmt(ci.bot[0]) + "–" + rawFmt(ci.bot[1])) : "") +
        "</tbody></table>";
      h += '<dl class="el-dl"><dt>R² / S<sub>y.x</sub></dt><dd>' + (isFinite(f.r2) ? f.r2.toFixed(4) : "—") + " / " + fc(f.syx, 3) + "</dd><dt>" + L("Fit", "拟合") + "</dt><dd>" + esc(L(f.n + " wells, " + f.nLevels + " doses, " + f.k + " parameters fitted · " + (f.converged ? "converged" : "NOT converged") + " · " + f.sameMin + "/" + f.starts + " starts agree", f.n + " 个孔，" + f.nLevels + " 个浓度，拟合 " + f.k + " 个参数 · " + (f.converged ? "已收敛" : "未收敛") + " · " + f.starts + " 组初值中 " + f.sameMin + " 组一致")) + "</dd>" +
        (o.geo ? "<dt>" + L("Per plate", "各板") + "</dt><dd>" + o.perPlate.map(function (q) { return esc(plateName(q.plate)) + " " + (q.ok ? fc(q.ic50) : "<span class=\"ic-dim\">" + (q.ic50 ? "(" + fc(q.ic50) + ")" : "—") + "</span>"); }).join(" · ") + "<br><b>" + L("geo. mean ", "几何均值 ") + fc(o.geo.mean) + "</b> " + esc(u) + " <small>" + esc(L("95% CI " + ciTxt(o.geo.ci) + ", n = " + o.geo.n + " plates", "95% CI " + ciTxt(o.geo.ci) + "，n = " + o.geo.n + " 块板")) + "</small></dd>" : (o.perPlate ? "<dt>" + L("Per plate", "各板") + "</dt><dd>" + o.perPlate.map(function (q) { return esc(plateName(q.plate)) + " " + (q.ok ? fc(q.ic50) : "—"); }).join(" · ") + "</dd>" : "")) +
        "</dl>";
    } else if (o.verdict === "inactive") {
      h += '<p class="ic-big">' + esc(L("Never below " + f1(o.minMean) + "% of vehicle: report IC50 > " + fc(o.xmax) + " " + u + ".", "存活率始终高于溶剂对照的 " + f1(o.minMean) + "%：报告 IC50 > " + fc(o.xmax) + " " + u + "。")) + "</p>";
    }
    // flags with what to do
    var fl = o.flags.filter(function (q) { return q.code !== "up" || true; });
    if (fl.length) h += '<ul class="ic-fl">' + fl.map(function (q) { var t = flagText(q, o); return "<li>" + flagChip(q, o) + " " + esc(L(t[2], t[3])) + (t[4] ? ' <span class="ic-do">→ ' + esc(L(t[4], t[5])) + "</span>" : "") + "</li>"; }).join("") + "</ul>";
    // quick constraint buttons
    var cur = state.compounds[o.id] ? state.compounds[o.id].fit || "" : "";
    if (nm && (flagOf(o, "nobottom") || flagOf(o, "notop") || flagOf(o, "bound") || flagOf(o, "singular") || cur)) {
      h += '<div class="ic-try"><span class="presets-k">' + L("TRY", "试试") + "</span>" + [["", L("as step 3", "按第 3 步")], ["b0", "Bottom = 0"], ["t100b0", "Top = 100, Bottom = 0"], ["free", L("all free", "全部拟合")]].map(function (q) { return '<button type="button" class="lm-link" data-fit="' + q[0] + '" aria-pressed="' + (cur === q[0]) + '">' + esc(q[1]) + "</button>"; }).join("") + "</div>";
    }
    if (o.next) h += '<p class="ic-nexttxt"><b>' + L("Next run", "下一轮") + "</b> " + esc(nextText(o)) + "</p>";
    h += "</div></div>";
    // doses
    h += '<div class="mm-wrap"><table class="pp-table el-res ic-dose"><thead><tr><th class="n">' + L("DOSE", "浓度") + " (" + esc(u) + ")</th><th>" + L("WELLS", "孔") + " (" + (nm ? "%" : L("signal", "信号")) + ')</th><th class="n">' + L("MEAN", "均值") + '</th><th class="n">SD</th><th class="n">' + L("RAW CV %", "原始 CV %") + '</th><th class="n">' + L("FIT", "拟合值") + "</th></tr></thead><tbody>";
    var byX = {};
    o.pts.forEach(function (p) { var k = p.x.toPrecision(10); (byX[k] = byX[k] || { x: p.x, ps: [] }).ps.push(p); });
    Object.keys(byX).map(function (k) { return byX[k]; }).sort(function (a, b) { return b.x - a.x; }).forEach(function (g) {
      var l = o.levels.filter(function (q) { return Math.abs(q.x - g.x) <= 1e-9 * g.x; })[0];
      var sdF = flagOf(o, "sd") && l && flagOf(o, "sd").xs.some(function (x) { return Math.abs(x - g.x) <= 1e-9 * x; });
      h += '<tr><td class="n">' + fc(g.x, 4) + '</td><td class="qp-chips">' + g.ps.map(function (p) {
        var lab = (p.plate >= 0 && state.plates.length > 1 ? "P" + (p.plate + 1) + " " : "") + (p.well || "") + " " + (p.sat ? "OVR" : p.y == null ? "—" : nm ? f1(p.y) : rawFmt(p.y));
        return p.plate >= 0 ? '<button type="button" class="qp-chip' + (p.ex ? " is-ex" : "") + (p.sat ? " is-flag" : "") + '" data-pl="' + p.plate + '" data-w="' + p.well + '" title="' + esc(L("tap to exclude / use again", "点击排除或恢复")) + '">' + esc(lab) + "</button>" : '<span class="qp-chip">' + esc(lab) + "</span>";
      }).join("") + '</td><td class="n">' + (l ? (nm ? f1(l.mean) : rawFmt(l.mean)) : "—") + '</td><td class="n' + (sdF ? " el-bad" : "") + '">' + (l && l.n > 1 ? (nm ? f1(l.sd) : rawFmt(l.sd)) : "—") + '</td><td class="n">' + (l ? f1(l.rawCv) : "—") + '</td><td class="n">' + (f && f.ok ? (nm ? f1(I.f(f.p, g.x)) : rawFmt(I.f(f.p, g.x))) : "—") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    $("detail").innerHTML = h;
  }

  function methods() {
    if (!res || !res.compounds.length) return "";
    var s = state.set, m = state.meta, zh = lang === "zh", u = unit(), t = res.th;
    var assay = { cck8: ["CCK-8 (WST-8) assay, absorbance at 450 nm", "CCK-8（WST-8）法，450 nm 吸光度"], mtt: ["MTT assay, absorbance at 570 nm", "MTT 法，570 nm 吸光度"], mts: ["MTS/XTT assay, absorbance at 490 nm", "MTS/XTT 法，490 nm 吸光度"], ctg: ["CellTiter-Glo luminescent assay", "CellTiter-Glo 发光法"], resazurin: ["resazurin (alamarBlue) fluorescence", "刃天青（alamarBlue）荧光法"], srb: ["sulforhodamine B (SRB) assay", "磺酰罗丹明 B（SRB）法"], other: ["a cell viability assay", "细胞活力检测"] }[s.assay] || ["a cell viability assay", "细胞活力检测"];
    var refs = []; state.plates.forEach(function (pl) { if (pl.ref >= 0 && pl.reads[pl.ref]) refs.push(E.wavelength(pl.reads[pl.ref].label)); });
    var refWl = refs.filter(Boolean)[0];
    var nPl = res.plates.filter(function (p) { return p.has; }).length;
    var zeroWhat = res.plates.filter(function (p) { return p.has; }).map(function (p) { return p.zero.what; })[0] || "none";
    var fixTxt = function (en) {
      var bits = [];
      if (s.top === "fix") bits.push((en ? "Top fixed at " : "顶部固定为 ") + s.topVal + (normd() ? "%" : ""));
      if (s.bot === "fix") bits.push((en ? "Bottom fixed at " : "底部固定为 ") + s.botVal + (normd() ? "%" : ""));
      if (s.hill === "fix") bits.push((en ? "Hill slope fixed at −" : "Hill 斜率固定为 −") + Math.abs(LM.parse(s.hillVal)));
      return bits.join(en ? ", " : "，");
    };
    var cons = res.compounds.filter(function (o) { return state.compounds[o.id] && state.compounds[o.id].fit; }).map(function (o) { return o.name + " (" + ({ free: zh ? "4 参数" : "all free", b0: "Bottom = 0", t100: "Top = 100", t100b0: "Top = 100, Bottom = 0", h1: "Hill = −1" }[state.compounds[o.id].fit]) + ")"; });
    var nEx = state.plates.reduce(function (a, pl) { return a + Object.keys(pl.ex).filter(function (w) { return pl.wells[w]; }).length; }, 0);
    var doses = res.compounds.map(function (o) { return o.levels.length; });
    var rl = res.compounds.filter(function (o) { return o.levels.length; }).map(function (o) { return Math.round(o.pts.length / o.levels.length / Math.max(1, o.plates.length)); });
    var reps = rl.length ? Math.min.apply(null, rl) : 0, repsHi = rl.length ? Math.max.apply(null, rl) : 0;
    var repWord = function (k) { return k === 2 ? "duplicate" : k === 3 ? "triplicate" : k === 4 ? "quadruplicate" : k + " replicates"; };
    var lo = Math.min.apply(null, res.compounds.map(function (o) { return o.xmin; }).filter(isFinite)), hi = Math.max.apply(null, res.compounds.map(function (o) { return o.xmax; }).filter(isFinite));
    if (zh) {
      return (m.cells ? m.cells + " 细胞" + (m.seed ? "按每孔 " + m.seed + " 个" : "") + "接种于 96 孔板，" : "") + (m.time ? "用药物处理 " + m.time + (m.veh ? "（溶剂对照为 " + m.veh + "）" : "") + "后，" : "") + "用" + assay[1] + (refWl ? "（减去 " + refWl + " nm 参比）" : "") + "检测细胞活力。" +
        (nPl && normd() ? "每块板的读数先减去" + (zeroWhat === "kill" ? "全杀对照孔" : zeroWhat === "blk" ? "空白孔（仅培养基）" : "0") + "的均值，再以溶剂对照孔均值为 100% 归一化为存活率。" : "") +
        "每个化合物 " + Math.min.apply(null, doses) + (Math.min.apply(null, doses) !== Math.max.apply(null, doses) ? "–" + Math.max.apply(null, doses) : "") + " 个浓度（" + fc(lo) + "–" + fc(hi) + " " + u + "）" + (repsHi > 1 ? "，每个浓度 " + (reps === repsHi ? reps : reps + "–" + repsHi) + " 复孔" : "") + (nPl > 1 ? "，共 " + nPl + " 块板" : "") + "。" +
        "用最小二乘法（Levenberg–Marquardt）将四参数 logistic 模型 y = Bottom + (Top − Bottom)/(1 + (x/IC50)^h) 拟合到全部复孔" + (fixTxt(false) ? "（" + fixTxt(false) + "）" : "") + (cons.length ? "；单独约束的化合物：" + cons.join("，") : "") + "。相对 IC50 为曲线拐点，绝对 IC50 为存活率等于 50% 时的浓度；95% 置信区间由渐近标准误和 t 分布在对数尺度上计算。" +
        (nPl > 1 ? "各板单独拟合的 IC50 以几何均值汇总。" : "") + (nEx ? "共排除 " + nEx + " 个孔。" : "") + (normd() ? "最大抑制低于 " + t.inact + "% 的化合物判为无活性；" : "") + "IC50 超出测试浓度范围或 95% 置信区间宽于 " + t.ciFold + " 倍时判为不可信。计算使用 labmate.tools 剂量反应与 IC50 分析器（算法 " + I.ALGO + "）。";
    }
    return (m.cells ? m.cells + " cells were seeded in 96-well plates" + (m.seed ? " at " + m.seed + " cells per well" : "") + (m.time ? " and treated for " + m.time : "") + (m.veh ? " (vehicle: " + m.veh + ")" : "") + ". " : "") + "Viability was measured by " + assay[0] + (refWl ? " with the " + refWl + " nm reference subtracted" : "") + ". " +
      (nPl && normd() ? "On each plate, the mean of the " + (zeroWhat === "kill" ? "kill-control wells" : zeroWhat === "blk" ? "medium-only blank wells" : "zero reference") + " was subtracted and values were expressed as a percentage of the mean vehicle control. " : "") +
      "Each compound was tested at " + Math.min.apply(null, doses) + (Math.min.apply(null, doses) !== Math.max.apply(null, doses) ? "–" + Math.max.apply(null, doses) : "") + " concentrations (" + fc(lo) + "–" + fc(hi) + " " + u + ")" + (repsHi > 1 ? " in " + (reps === repsHi ? repWord(reps) : repWord(reps) + " to " + repWord(repsHi)) : "") + (nPl > 1 ? " on " + nPl + " plates" : "") + ". " +
      "A four-parameter logistic model, y = Bottom + (Top − Bottom)/(1 + (x/IC50)^h), was fitted to all replicate wells by least squares (Levenberg–Marquardt)" + (fixTxt(true) ? " with " + fixTxt(true) : "") + (cons.length ? "; compounds constrained individually: " + cons.join(", ") : "") + ". The relative IC50 is the inflection point and the absolute IC50 the concentration giving 50% viability; 95% confidence intervals were computed on the log scale from asymptotic standard errors and the t distribution. " +
      (nPl > 1 ? "Per-plate IC50s were summarised as geometric means. " : "") + (nEx ? nEx + " wells were excluded. " : "") + (normd() ? "Compounds with less than " + t.inact + "% maximal inhibition were considered inactive; " : "") + "IC50s outside the tested range or with a 95% CI wider than " + t.ciFold + "-fold were considered not reliable. Calculated with the labmate.tools Dose-Response & IC50 Analyzer (algorithm " + I.ALGO + ").";
  }
  function renderMeta() {
    var m = state.meta;
    [["mCells", "cells"], ["mSeed", "seed"], ["mTime", "time"], ["mVeh", "veh"], ["mOp", "op"], ["mDate", "date"], ["mNotes", "notes"]].forEach(function (q) { if (document.activeElement !== $(q[0])) $(q[0]).value = m[q[1]] || ""; });
  }

  // ---------------------------------------------------------------- exports
  function csvCell(v) { v = v == null ? "" : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function pl4(x) { return x == null || !isFinite(x) ? "" : LM.fmtPlain(x, 4); }
  function tableRows() {
    var u = unit();
    var out = [[L("Compound", "化合物"), L("IC50 relative (" + u + ")", "相对 IC50 (" + u + ")"), "95% CI low", "95% CI high", L("Reportable IC50", "可报告 IC50"), L("IC50 absolute (" + u + ")", "绝对 IC50 (" + u + ")"), "abs 95% CI low", "abs 95% CI high", "pIC50", L("Hill slope", "Hill 斜率"), "Top", "Bottom", L("Fixed", "固定参数"), "R²", L("Wells", "孔数"), L("Doses", "浓度数"), L("Plates", "板数"), L("Per-plate IC50", "各板 IC50"), L("Geometric mean IC50", "IC50 几何均值"), L("Fold vs reference", "与参照之比"), "ratio CI low", "ratio CI high", "p", L("Verdict", "可信度"), L("Flags", "提示"), L("Next run", "下一轮")]];
    res.compounds.forEach(function (o) {
      var f = o.fit, ok = f && f.ok && o.verdict !== "inactive";
      var fixed = ok ? ["Top", "Bottom", "", "Hill"].filter(function (n, i) { return n && !f.free[i]; }).join("; ") : "";
      out.push([o.name, ok ? pl4(o.ic50) : "", ok && o.ci ? pl4(o.ci[0]) : "", ok && o.ci ? pl4(o.ci[1]) : "", relTxt(o).replace(" " + u, ""), o.abs && o.abs.x != null ? pl4(o.abs.x) : absTxt(o), o.abs && o.abs.ci ? pl4(o.abs.ci[0]) : "", o.abs && o.abs.ci ? pl4(o.abs.ci[1]) : "", ok && o.pIC50 != null ? o.pIC50.toFixed(2) : "", ok ? pl4(o.hill) : "", ok ? pl4(f.p.top) : "", ok ? pl4(f.p.bot) : "", fixed, ok ? f.r2.toFixed(4) : "", o.n, o.levels.length, o.plates.length,
        o.perPlate ? o.perPlate.map(function (q) { return plateName(q.plate) + ": " + (q.ic50 ? pl4(q.ic50) : "—") + (q.ok ? "" : "?"); }).join("; ") : "", o.geo ? pl4(o.geo.mean) : "",
        o.vsRef ? pl4(o.vsRef.ratio) : o.id === res.ref ? "REF" : "", o.vsRef ? pl4(o.vsRef.ci[0]) : "", o.vsRef ? pl4(o.vsRef.ci[1]) : "", o.vsRef ? (o.vsRef.p < 1e-4 ? o.vsRef.p.toExponential(1) : o.vsRef.p.toFixed(4)) : "",
        L(VERDICT[o.verdict][0], VERDICT[o.verdict][1]), o.flags.map(function (q) { var t = flagText(q, o); return L(t[0], t[1]); }).join("; "), nextText(o)]);
    });
    return out;
  }
  function dataRows() {
    var out = [[L("Plate", "板"), L("Well", "孔"), L("Compound", "化合物"), L("Concentration (" + unit() + ")", "浓度 (" + unit() + ")"), L("Raw signal", "原始信号"), normd() ? L("% of vehicle", "% 溶剂对照") : L("Signal − 0% ref.", "信号 − 0% 参照"), L("Excluded", "排除")]];
    res.plates.forEach(function (np, k) {
      if (!np.has) return;
      var pl = state.plates[k];
      Object.keys(pl.wells).sort(E.wellOrder).forEach(function (w) {
        var o = pl.wells[w], x = o.t === "cmp" ? I.concOf(coreCompounds()[o.c], o.i) : null;
        var nmc = o.t === "cmp" ? (state.compounds[o.c] || {}).name : L(TYPE_NAME[o.t][0], TYPE_NAME[o.t][1]);
        out.push([plateName(k), w, nmc, x != null ? LM.fmtPlain(x, 6) : "", np.raw[w] != null ? LM.fmtPlain(np.raw[w], 6) : (np.sat[w] ? "OVR" : ""), np.v[w] != null ? LM.fmtPlain(np.v[w], 5) : "", pl.ex[w] ? "x" : ""]);
      });
    });
    res.compounds.forEach(function (o) { o.pts.forEach(function (p) { if (p.plate < 0) out.push([L("table", "表格"), "", o.name, LM.fmtPlain(p.x, 6), "", LM.fmtPlain(p.y, 5), ""]); }); });
    return out;
  }
  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function stem() { var s = state.meta.cells || (P().src && P().src.name) || "ic50"; return s.replace(/\.[^.]+$/, "").replace(/[^\w\-]+/g, "_").slice(0, 40) || "ic50"; }
  function flash(msg) { $("copied").textContent = msg; setTimeout(function () { $("copied").textContent = ""; }, 1800); }
  function exportList() { return sel ? res.compounds.filter(function (o) { return o.id === sel; }) : res.compounds.filter(function (o) { return o.levels.length; }).slice(0, 8); }
  function record() {
    return {
      tool: "labmate.tools 5.7 Dose-Response & IC50 Analyzer", url: "https://labmate.tools/tools/ic50/", algorithm: I.ALGO, saved: new Date().toISOString(),
      plates: state.plates, compounds: state.compounds, tables: state.tables, settings: state.set, meta: state.meta,
      results: res ? res.compounds.map(function (o) { return { id: o.id, name: o.name, ic50: o.ic50 == null ? null : o.ic50, ci: o.ci || null, absolute: o.abs ? o.abs.x : null, hill: o.hill == null ? null : o.hill, verdict: o.verdict, flags: o.flags.map(function (q) { return q.code; }) }; }) : null
    };
  }
  function openRecord(r, name) {
    if (!r || !Array.isArray(r.plates) || !r.compounds) throw new Error(L("This .json file is not a record from this tool.", "这个 .json 不是本工具保存的记录。"));
    var s = fresh();
    s.plates = r.plates; s.compounds = r.compounds; s.tables = r.tables || [];
    Object.keys(r.settings || {}).forEach(function (k) { s.set[k] = r.settings[k]; });
    Object.keys(r.meta || {}).forEach(function (k) { s.meta[k] = r.meta[k]; });
    state = s; sel = null;
    res = analyse();
    lastMsgs = [{ ok: true, en: name + ": record opened (" + (r.saved || "").slice(0, 10) + ", " + (r.algorithm || "?") + ")", zh: name + "：已打开记录（" + (r.saved || "").slice(0, 10) + "，" + (r.algorithm || "?") + "）" }];
    if (r.results) {
      var diff = [];
      r.results.forEach(function (q) {
        var o = res.compounds.filter(function (x) { return x.id === q.id; })[0];
        var same = function (a, b) { return (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1e-12)); };
        if (!o || !same(q.ic50, o.ic50 == null ? null : o.ic50) || q.verdict !== o.verdict) diff.push(q.name || q.id);
      });
      recordCheck = diff.length ? { ok: false, en: "Recalculated: " + diff.length + " result(s) differ from the record (" + diff.slice(0, 6).join(", ") + ")" + (r.algorithm !== I.ALGO ? " — made with " + r.algorithm : "") + ".", zh: "重新计算：" + diff.length + " 个结果与记录不同（" + diff.slice(0, 6).join("、") + "）" + (r.algorithm !== I.ALGO ? "——该记录由 " + r.algorithm + " 生成" : "") + "。" }
        : { ok: true, en: "Recalculated: every result matches the record.", zh: "重新计算：所有结果与记录一致。" };
    }
  }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function segHandler(id, fn) { on(id, "click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; fn(b.getAttribute("data-v")); render(); }); }
  segHandler("langSeg", function (v) { lang = v; try { localStorage.setItem(LKEY, v); } catch (e) {} applyLang(); });
  segHandler("brushSeg", function (v) { state.brush = v; });
  segHandler("repSeg", function (v) { state.rep = +v; });
  segHandler("dirSeg", function (v) { state.dir = v; });
  segHandler("normSeg", function (v) { state.set.norm = v; });
  segHandler("topSeg", function (v) { state.set.top = v; });
  segHandler("botSeg", function (v) { state.set.bot = v; });
  segHandler("hillSeg", function (v) { state.set.hill = v; });
  segHandler("splitSeg", function (v) {
    var ld = state.load; if (!ld) return;
    state.split = v;
    var keep = JSON.parse(JSON.stringify(state.plates[ld.at].wells));
    state.plates.splice(ld.at + 1, ld.n - 1);
    state.plates[ld.at].wells = keep;
    blocksToPlates(ld.blocks, ld.at, ld.name, ld.instrument);
    state.cur = ld.at;
  });
  on("plateTabs", "click", function (e) {
    var t = e.target.closest("[data-tab]");
    if (t) { state.cur = +t.getAttribute("data-tab"); render(); return; }
    if (e.target.closest("#addPlate")) {
      var np = newPlate(); np.wells = JSON.parse(JSON.stringify(P().wells));
      state.plates.push(np); state.cur = state.plates.length - 1; state.example = false; render(); return;
    }
    if (e.target.closest("#delPlate")) {
      state.plates.splice(state.cur, 1); state.cur = Math.max(0, state.cur - 1); state.load = null; state.example = false; render(); return;
    }
    var d = e.target.closest("[data-deltable]");
    if (d) {
      var i = +d.getAttribute("data-deltable");
      Object.keys(state.compounds).forEach(function (id) { if (state.compounds[id].table === i + 1) delete state.compounds[id]; });
      state.tables.splice(i, 1);
      // renumber the later tables' compounds
      var nc = {};
      Object.keys(state.compounds).forEach(function (id) { var c = state.compounds[id]; if (c.table > i + 1) { c.table--; nc["T" + c.table + ":" + c.name] = c; } else nc[id] = c; });
      state.compounds = nc; render();
    }
  });
  on("plate", "click", function (e) {
    var b = e.target.closest("button[data-w]");
    if (b) {
      paint(b.getAttribute("data-w")); state.example = false; pruneCompounds(); render();
      var nb = $("plate").querySelector('[data-w="' + b.getAttribute("data-w") + '"]'); if (nb) nb.focus();
      return;
    }
    var hd = e.target.closest(".ic-hd");
    if (hd) { if (hd.hasAttribute("data-row")) paintLine("row", +hd.getAttribute("data-row")); else paintLine("col", +hd.getAttribute("data-col")); state.example = false; pruneCompounds(); render(); }
  });
  on("cidSel", "change", function () { state.cid = this.value; save(); });
  on("nptsIn", "change", function () { var v = parseInt(this.value, 10); if (v > 0 && v <= 12) state.npts = v; render(); });
  on("presetSel", "change", function () { state.preset = this.value; save(); });
  on("presetUse", "click", function () {
    state.preset = $("presetSel").value;
    var L0 = I.preset(state.preset);
    P().wells = L0.wells; P().ex = {}; state.npts = L0.n; state.example = false;
    syncCompounds(); pruneCompounds(); render();
  });
  on("copyLayout", "click", function () {
    var w = JSON.stringify(P().wells);
    state.plates.forEach(function (pl, k) { if (k !== state.cur) { pl.wells = JSON.parse(w); pl.ex = {}; } });
    state.example = false; flash(L("Layout copied to every plate", "布局已复制到所有板")); render();
  });
  on("fileIn", "change", function () { if (this.files && this.files[0]) readFile(this.files[0]); this.value = ""; });
  var drop = $("drop");
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { e.preventDefault(); var f = e.dataTransfer && e.dataTransfer.files; if (f && f[0]) readFile(f[0]); });
  on("example", "click", loadExample);
  on("pasteUse", "click", usePaste);
  on("tableUse", "click", useTable);
  on("sigSel", "change", function () { P().sig = +this.value; if (P().ref === P().sig) P().ref = -1; render(); });
  on("refSel", "change", function () { P().ref = +this.value; render(); });
  on("zeroSel", "change", function () { state.set.zero = this.value; render(); });
  ["topVal", "botVal", "hillVal", "sdMax"].forEach(function (id) { on(id, "change", function () { state.set[id] = this.value; render(); }); });
  on("thBox", "change", function (e) {
    var k = e.target.getAttribute && e.target.getAttribute("data-th"); if (!k) return;
    state.set.th[k] = e.target.value.trim(); render();
  });
  on("thReset", "click", function () { state.set.th = thDefaults(); state.set.sdMax = "15"; render(); });
  on("unitSel", "change", function () { state.set.unit = this.value; render(); });
  on("assaySel", "change", function () { state.set.assay = this.value; render(); });
  on("refCpd", "change", function () { state.set.ref = this.value; render(); });
  on("addCpd", "click", function () { state.cid = newCpd(); state.brush = "cmp"; render(); });
  function cpdInput(e) {
    var t = e.target; if (!t.getAttribute || !t.getAttribute("data-g")) return;
    var c = state.compounds[t.getAttribute("data-g")]; if (!c) return;
    c[t.getAttribute("data-k")] = t.value; state.example = false;
    render();
  }
  on("cpdRows", "change", cpdInput);
  on("cpdRows", "click", function (e) {
    var d = e.target.closest("[data-delcpd]"); if (!d) return;
    var id = d.getAttribute("data-delcpd");
    state.plates.forEach(function (pl) { Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "cmp" && pl.wells[w].c === id) delete pl.wells[w]; }); });
    state.tables.forEach(function (t, i) { if (state.compounds[id] && state.compounds[id].table === i + 1) t.cpds = t.cpds.filter(function (c) { return c.name !== state.compounds[id].name; }); });
    delete state.compounds[id]; if (state.set.ref === id) state.set.ref = ""; if (sel === id) sel = null;
    render();
  });
  on("namesOpen", "click", function () { $("namesBox").hidden = !$("namesBox").hidden; });
  on("namesUse", "click", function () {
    var ids = cpdIds().filter(function (id) { return !state.compounds[id].table; });
    $("namesText").value.split(/\r?\n/).filter(function (l) { return l.trim(); }).forEach(function (l, i) {
      if (!ids[i]) return;
      var parts = l.split(/\t|;|,/), c = state.compounds[ids[i]];
      c.name = parts[0].trim();
      if (parts[1] != null && LM.parse(parts[1]) > 0) { c.top = parts[1].trim(); c.list = ""; }
      if (parts[2] != null && LM.parse(parts[2]) > 1) c.fold = parts[2].trim();
    });
    $("namesBox").hidden = true; state.example = false; render();
  });
  on("resRows", "click", function (e) {
    var tr = e.target.closest("tr[data-id]"); if (!tr) return;
    sel = sel === tr.getAttribute("data-id") ? null : tr.getAttribute("data-id");
    renderResults();
    if (sel) $("detail").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  function toggleEx(k, w) { var pl = state.plates[k]; if (!pl) return; if (pl.ex[w]) delete pl.ex[w]; else pl.ex[w] = 1; state.example = false; render(); }
  on("detail", "click", function (e) {
    if (e.target.closest("#closeDetail")) { sel = null; renderResults(); return; }
    var p = e.target.closest("[data-pl][data-w]");
    if (p) { toggleEx(+p.getAttribute("data-pl"), p.getAttribute("data-w")); return; }
    var fb = e.target.closest("[data-fit]");
    if (fb && state.compounds[sel]) { state.compounds[sel].fit = fb.getAttribute("data-fit"); render(); }
  });
  on("nextBox", "click", function (e) {
    if (!e.target.closest("#copyNext")) return;
    LM.copy(res.compounds.filter(function (o) { return o.next && o.next.kind !== "ok"; }).map(function (o) { return o.name + "\t" + nextText(o); }).join("\n"), function (ok) { flash(ok ? L("Copied", "已复制") : L("Copy failed", "复制失败")); });
  });
  on("copy", "click", function () { if (res) LM.copy(tableRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? L("Copied — paste into Excel", "已复制，可粘贴到 Excel") : L("Copy failed", "复制失败")); }); });
  on("csv", "click", function () { if (res) download(stem() + "_ic50.csv", new Blob(["﻿" + tableRows().map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" })); });
  on("csvData", "click", function () { if (res) download(stem() + "_normalised.csv", new Blob(["﻿" + dataRows().map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" })); });
  on("svg", "click", function () { if (res) download(stem() + (sel ? "_" + sel : "") + "_curves.svg", new Blob([chartSvg(exportList(), { detail: !!sel, forExport: true })], { type: "image/svg+xml" })); });
  on("png", "click", function () {
    if (!res) return;
    var svg = chartSvg(exportList(), { detail: !!sel, forExport: true }), m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    var img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = +m[1] * 2; c.height = +m[2] * 2;
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { download(stem() + (sel ? "_" + sel : "") + "_curves.png", b); });
    };
    img.src = url;
  });
  on("copyMethods", "click", function () { LM.copy(methods(), function (ok) { flash(ok ? L("Copied", "已复制") : L("Copy failed", "复制失败")); }); });
  on("json", "click", function () { if (res) download(stem() + ".ic50.json", new Blob([JSON.stringify(record(), null, 1)], { type: "application/json" })); });
  on("print", "click", function () { window.print(); });
  [["mCells", "cells"], ["mSeed", "seed"], ["mTime", "time"], ["mVeh", "veh"], ["mOp", "op"], ["mDate", "date"], ["mNotes", "notes"]].forEach(function (q) {
    on(q[0], "input", function () { state.meta[q[1]] = $(q[0]).value; if (res) $("methods").textContent = methods(); save(); });
  });
  on("clear", "click", function () {
    var u = state.set.unit, th = state.set.th, sdm = state.set.sdMax;
    state = fresh(); state.set.unit = u; state.set.th = th; state.set.sdMax = sdm; res = null; sel = null; lastMsgs = null; recordCheck = null;
    try { localStorage.removeItem(KEY); } catch (e) {}
    render();
  });
  window.addEventListener("beforeprint", function () {
    var old = $("printHead"); if (old) old.remove();
    var m = state.meta;
    var d = document.createElement("div"); d.id = "printHead"; d.className = "el-printhead";
    d.innerHTML = "<h2>" + esc(L("Dose-response report", "剂量反应分析报告")) + (m.cells ? " — " + esc(m.cells) : "") + "</h2><dl>" +
      [[L("Data", "数据"), state.plates.map(function (pl, k) { return pl.src ? plateName(k) + ": " + pl.src.name : ""; }).filter(Boolean).join("; ")], [L("Treatment", "处理"), [m.time, m.veh].filter(Boolean).join(", ")], [L("Operator", "操作人"), m.op], [L("Run date", "实验日期"), m.date], [L("Notes", "备注"), m.notes], [L("Printed", "打印时间"), new Date().toLocaleString()]]
        .filter(function (q) { return q[1]; }).map(function (q) { return "<dt>" + esc(q[0]) + "</dt><dd>" + esc(q[1]) + "</dd>"; }).join("") + "</dl>";
    document.querySelector(".lm-page").insertBefore(d, document.querySelector(".lm-page").children[1]);
  });
  window.addEventListener("afterprint", function () { var old = $("printHead"); if (old) old.remove(); });

  // test hook
  if (window.LMT_IC_TEST) window.LMT_IC_TEST.api = { state: function () { return state; }, res: function () { return res; }, render: render, setState: function (s) { state = s; render(); }, loadExample: loadExample, methods: methods, tableRows: tableRows, dataRows: dataRows, record: record, openRecord: function (r) { openRecord(r, "test.json"); render(); }, select: function (id) { sel = id; renderResults(); } };

  applyLang();
  if (!hasData() && !LM.load(KEY)) loadExample(); else render();
})();
