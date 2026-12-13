// labmate.tools — 12.1 Microbial Growth Curve Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, K = window.LMKR, C = window.LMGC, G = window.LMG;
  var KEY = "labmate.growth.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  // categorical colours (validated: dataviz palette, light surface); 9+ groups reuse them with dashes
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  var DASH = ["", "6 3", "2 2", "8 3 2 3"];
  var ROWS = "ABCDEFGHIJKLMNOP".split("");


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
  function newGroup(name) { var g = nextGid(); state.groups[g] = { name: name || "Group " + g.slice(1) }; return g; }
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
        for (var k = 0; k < 4; k++) rs.split("").forEach(function (r) { for (var c = 1; c <= 3; c++) m[r + (k * 3 + c)] = "Group " + (b * 4 + k + 1); });
      });
      for (var c2 = 1; c2 <= 12; c2++) m["G" + c2] = "blank";
    } else if (kind === "cols") {
      for (var c = 1; c <= 12; c++) { "ABCDEFG".split("").forEach(function (r) { m[r + c] = "Column " + c + ""; }); m["H" + c] = "blank"; }
    } else if (kind === "rows") {
      "ABCDEFGH".split("").forEach(function (r) { for (var c3 = 1; c3 <= 11; c3++) m[r + c3] = "Row " + r + ""; m[r + "12"] = "blank"; });
    } else if (kind === "hint") {
      if (!data || !data.hints) return false;
      Object.keys(data.hints).forEach(function (w) { m[w] = data.hints[w]; });
    } else if (kind === "all") {
      allWells().forEach(function (w) { if (TB() && TB().wells[w]) m[w] = "All wells"; });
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
    lastMsgs = [{ ok: true, en: name + ": " + (p.instrument || "time × well table") + " — " + tb.nWells + " wells × " + tb.n + " readings" + (p.tables.length > 1 ? " (" + p.tables.length + " reads in the file)" : "") }];
    // layout: what the user used last time on the same plate size, else the file's sample names, else all wells in one group
    if (wasExample) {
      state.ex = {}; state.over = {};
      var u = prefs && prefs.user;
      if (u && u.layout && Object.keys(u.layout).length && (u.plate || 96) === tb.plate) {
        state.layout = JSON.parse(JSON.stringify(u.layout)); state.groups = JSON.parse(JSON.stringify(u.groups || {}));
        state.meta = Object.assign(fresh().meta, u.meta || {});
        lastMsgs.push({ ok: true, en: "Using the layout from last time — change it in step 2." });
      } else if (data.hints && preset("hint")) {
        lastMsgs.push({ ok: true, en: "Groups taken from the sample names in the file — check them in step 2." });
      } else {
        preset("all");
        state.meta = fresh().meta;
        lastMsgs.push({ ok: false, en: "Now mark the replicate groups and blank wells in step 2 (all wells are one group for now)." });
      }
    } else { state.over = {}; }
    if (state.set.ref && !state.groups[state.set.ref]) state.set.ref = "";
    state.gid = state.groups[state.gid] ? state.gid : gids()[0] || "";
  }
  function errMsg(e, name) {
    var m = String(e && e.message || e);
    var map = {
      notable: ["No time × well table was found. The file needs a time column (or row) and well names such as A1, A2 ….", ""],
      xls: ["Old Excel .xls format — open it in Excel and save as .xlsx or .csv.", ""],
      zipother: ["Zip file not recognised. Open the exported table (.csv, .txt or .xlsx).", ""],
      zip: ["This browser can't open .xlsx files — save the export as CSV or text.", ""],
      badzip: ["Not a readable .xlsx file.", ""],
      nosheet: ["No worksheet found in this .xlsx file.", ""]
    }[m] || [m, m];
    return { ok: false, en: (name ? name + ": " : "") + map[0] };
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
      takeParsed(K.readText(t), "Pasted table");
      $("pasteText").value = ""; $("pasteBox").open = false;
    } catch (e) { lastMsgs = [errMsg(e, "Pasted table")]; }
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
    }).catch(function () { lastMsgs = [{ ok: false, en: "The example file could not be loaded." }]; render(); });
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
    ok: ["OK", "", "ic-v-good"], check: ["CHECK", "", "ic-v-warn"], nogrowth: ["NO GROWTH", "", "ic-v-off"],
    fail: ["NO µMAX", "", "ic-v-bad"], empty: ["NO WELLS", "", "ic-v-off"]
  };
  function verdictHtml(v) { var q = VERDICT[v] || VERDICT.fail; return '<span class="ic-v ' + q[2] + '">' + q[0] + "</span>"; }
  // flag text: [chip, (unused), detail, (unused), what to do, (unused)]
  function flagText(q) {
    var th = res ? res.th : C.TH, h = function (x) { return f2(x) + " h"; };
    switch (q.code) {
      case "nogrowth": return ["NO GROWTH", "", "Max OD only " + f3(q.d) + " above the start (< " + th.noGrowth + ").", "", "Expected for a kill; otherwise check the inoculum and the medium.", ""];
      case "nowin": return ["NO CLEAN EXP. PHASE", "", "No " + res.th.winH + "-h window of ln OD reaches R² " + th.r2 + (q.r2 != null ? " (best " + q.r2.toFixed(3) + ")" : "") + ".", "", "Drag the window by hand below, or lower the R² threshold.", ""];
      case "toofew": return ["TOO FEW POINTS", "", "Only " + q.n + " readings between the detection limit and " + th.satFrac + " × max OD; a window needs " + q.w + ".", "", "Read more often, or shorten the window.", ""];
      case "nodata": return ["NO READINGS", "", "This well has fewer than 3 readings.", "", "", ""];
      case "sat": return ["SATURATED", "", (q.n ? q.n + " overflow reading(s); " : "") + "raw OD reaches " + f3(q.raw) + " (≥ " + th.satOD + "): above the reader's linear range.", "", "Max OD and AUC read low; µmax is safe (window uses OD up to " + th.satFrac + " × max).", ""];
      case "spike": return ["NOISY POINT", "", q.n + " reading(s) jump off the curve (at " + q.at.map(function (x) { return f2(x); }).join(", ") + " h).", "", "Bubbles or condensation. Check that the window avoids them.", ""];
      case "decline": return ["DECLINE", "", "OD ends " + Math.round(q.pct) + "% below its maximum.", "", "Lysis, aggregation or settling: report max OD, not final OD.", ""];
      case "diauxie": return ["DIAUXIE", "", "Two growth phases: " + f2(q.mu1) + " h⁻¹ around " + h(q.t1) + ", then " + f2(q.mu2) + " h⁻¹ around " + h(q.t2) + ".", "", "µmax is the faster phase; drag the window to measure the other.", ""];
      case "fromstart": return ["GROWING FROM START", "", "The steepest window starts at the first reading, so the lag can't be measured (set to 0).", "", "Inoculate from a lower density or start reading sooner.", ""];
      case "fewpts": return ["FEW READINGS", "", "Only " + q.n + " readings for a " + q.w + "-point window.", "", "Read more often.", ""];
      case "lodstart": return ["START BELOW 0", "", "The starting OD after blanking is " + f3(q.y0) + "; the lag uses the detection limit instead.", "", "Check the blank wells.", ""];
      case "manual": return ["WINDOW SET BY HAND", "", "µmax comes from the window you set.", "", "", ""];
      case "manualbad": return ["WINDOW EMPTY", "", "The window you set holds fewer than 2 usable readings.", "", "Reset or widen the window.", ""];
      case "manualneg": return ["WINDOW NOT RISING", "", "ln OD does not rise in the window you set.", "", "Move the window into the exponential phase.", ""];
      case "modeldiff": return ["MODEL DISAGREES", "", "Gompertz µ " + f2(q.mu) + " h⁻¹ differs from the window µ by more than " + th.modelDiff + "%.", "", "Look at the curve shape; the window µ is usually the one to report.", ""];
      case "outlier": return ["REPLICATE DISAGREES", "", "µmax is far from the group median (" + f2(q.med) + " h⁻¹).", "", "Look at the well; exclude it only if something went wrong.", ""];
      default: return [q.code, q.code, "", "", "", ""];
    }
  }
  function flagChip(q) { var t = flagText(q); return '<span class="ic-f ic-f-' + (q.sev === "bad" ? "bad" : q.sev === "warn" ? "warn" : "info") + '">' + t[0] + "</span>"; }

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
    var h = (lastMsgs || []).map(function (m) { return "<span" + (m.ok ? "" : ' class="bad"') + ">" + (m.ok ? "" : "→ ") + esc(m.en) + "</span>"; }).join("");
    if (recordCheck) h += "<span" + (recordCheck.ok ? "" : ' class="bad"') + ">" + esc(recordCheck.en) + "</span>";
    box.innerHTML = h;
  }
  function renderRead() {
    var tb = TB();
    if (!tb) { $("srcInfo").textContent = ""; return; }
    $("tableSel").innerHTML = data.tables.map(function (x, i) { return '<option value="' + i + '">' + esc((i + 1) + ". " + (x.label || "Read " + (i + 1)).slice(0, 60) + " · " + x.nWells + " wells") + "</option>"; }).join("");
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
    $("srcInfo").innerHTML = "<b>" + esc(data.name) + "</b>" + (data.instrument ? " · " + esc(data.instrument) : "") + " · " + esc(tb.nWells + " wells (" + tb.plate + "-well plate) · " + tb.n + " readings, every " + fc(iv * 60, 3) + " min over " + fc(dur, 3) + " h" + (temp != null ? " · " + temp.toFixed(1) + " °C" : ""));
  }
  function segSet(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); }); }
  function renderControls() {
    var s = state.set;
    segSet("brushSeg", state.brush); segSet("blankSeg", s.blank); segSet("pathSeg", s.path); segSet("modelSeg", s.models);
    segSet("scaleSeg", state.chart.scale); segSet("showSeg", state.chart.show);
    var nx = nextGid();
    $("gidSel").innerHTML = gids().map(function (g) { return '<option value="' + g + '">' + esc(g + " · " + groupName(g)) + "</option>"; }).join("") + '<option value="">' + esc("+ new group (" + nx + ")") + "</option>";
    $("gidSel").value = state.groups[state.gid] ? state.gid : "";
    $("gidSel").parentNode.classList.toggle("is-off", state.brush !== "grp");
    $("brushHint").textContent = {
      grp: "Tap a well, drag across several, or tap a row letter / column number: they join the group chosen here. Tap a group's well again to take it out.",
      blk: "Medium only, no cells. Their mean at each time point is subtracted from every well.",
      off: "Wells left out of everything (empty, edge or water wells)."
    }[state.brush];
    $("constWrap").hidden = s.blank !== "const";
    if (document.activeElement !== $("constIn")) $("constIn").value = s.blankConst;
    Array.prototype.forEach.call(document.querySelectorAll(".gc-path"), function (el) { el.hidden = s.path !== "on"; });
    if (document.activeElement !== $("volIn")) $("volIn").value = s.vol;
    $("areaSel").value = s.area;
    var pc = C.pathCm(LM.parse(s.vol), C.AREAS[s.area]);
    $("pathInfo").textContent = pc ? "path ≈ " + pc.toFixed(3) + " cm → OD × " + (1 / pc).toFixed(2) : "type the volume";
    if (document.activeElement !== $("winIn")) $("winIn").value = s.winH;
    if (document.activeElement !== $("aucIn")) $("aucIn").value = s.tAUC;
    $("refSel").innerHTML = '<option value="">' + "none" + "</option>" + gids().map(function (g) { return '<option value="' + g + '">' + esc(groupName(g)) + "</option>"; }).join("");
    $("refSel").value = s.ref && state.groups[s.ref] ? s.ref : "";
    var tEff = C.th({ th: thParsed() });
    Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (inp) {
      var k = inp.getAttribute("data-th");
      if (document.activeElement !== inp) inp.value = s.th[k];
      inp.classList.toggle("is-changed", tEff[k] !== C.TH[k]);
    });
    var nCh = thChanged().length;
    $("thSum").textContent = nCh ? nCh + " changed from the defaults — results below use your thresholds" : "when a well is called no growth, contaminated, saturated, diauxic … — change them to suit your organism and reader";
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
        } else if (o && o.t === "blk") { cls += " t-blk"; lab = "BLK"; title += " · " + "blank"; }
        else cls += " t-none";
        if (state.ex[w]) { cls += " is-ex"; title += " · " + "excluded"; }
        if (kind === "map") {
          if (r) { cls += " v-" + r.verdict; title += " · " + VERDICT[r.verdict][0] + (r.mu ? " · µ " + f2(r.mu) + " h⁻¹" : ""); lab = r.mu ? f2(r.mu) : r.verdict === "nogrowth" ? "—" : "!"; }
          else if (o && o.t === "blk" && res && res.blanks[w]) { if (res.blanks[w].contam) { cls += " v-contam"; lab = "BLK!"; title += " · " + "contaminated"; } }
          if (selW === w) cls += " is-cur";
        }
        if (!hasV) { cls += " is-nodata"; title += " · " + "no readings"; }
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
      '<span class="el-lg t-blk">' + "blank" + '</span><span class="qp-lg-ex">' + "excluded" + "</span>";
    $("mapLegend").innerHTML = ["ok", "check", "nogrowth", "fail"].map(function (v) { return '<span class="gc-lg v-' + v + '"><i></i>' + VERDICT[v][0] + "</span>"; }).join("") + '<span class="gc-lg v-contam"><i></i>' + "contaminated blank" + "</span>" + '<span class="gc-lg"><small>' + "number = µmax (h⁻¹)" + "</small></span>";
  }
  function renderGroups() {
    var ids = gids();
    $("grpCount").textContent = ids.length ? String(ids.length) : "";
    $("grpRows").innerHTML = ids.length ? ids.map(function (g) {
      var ws = wellsOf(g);
      return '<tr><td class="nm"><span class="ic-sw" style="background:' + colorOf(g) + '"></span>' + g + '</td><td><input type="text" class="pp-in pp-name" data-g="' + g + '" value="' + esc(groupName(g)) + '" aria-label="' + g + ' name"></td><td class="gc-wl">' + esc(ws.length ? ws.length + ": " + ws.join(" ") : "no wells yet — choose it above and tap wells") + '</td><td><button type="button" class="ic-x" data-delg="' + g + '" title="' + esc("Remove this group (its wells become unused)") + '" aria-label="remove">×</button></td></tr>';
    }).join("") : '<tr><td colspan="4" class="qp-none">' + "No groups yet — choose GROUP and tap wells, or apply a common layout." + "</td></tr>";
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
    var F = frame({ W: W, H: H, m: { l: 60, r: 16, t: 14, b: 58 + legendRows * 20 }, x0: t[0], x1: t[t.length - 1], y0: log ? lo : Math.min(0, -0.02 * ymax), y1: log ? Math.pow(10, Math.ceil(Math.log10(ymax * 1.05) * 2) / 2) : ymax * 1.06, log: log, forExport: forExport, label: "Growth curves", xlab: "Time (h)", ylab: "OD (blanked)" + (res.path ? ", 1 cm" : "") });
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
    var A = frame({ W: W, H: H, m: m, x0: t[0], x1: t[t.length - 1], y0: ymin - 0.02 * ymax, y1: ymax * 1.06, forExport: forExport, label: w + " OD", xlab: "Time (h)", ylab: "OD (blanked)" });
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
    var B = frame({ W: W, H: H, m: m, x0: t[0], x1: t[t.length - 1], y0: Math.floor(zmin), y1: Math.ceil(zmax + 0.2), forExport: forExport, label: w + " ln OD", xlab: "Time (h)", ylab: "ln OD" });
    var b = B.s;
    b += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + B.Y(Math.log(th.lod)).toFixed(1) + '" y2="' + B.Y(Math.log(th.lod)).toFixed(1) + '" stroke="#8A918C" stroke-dasharray="2 3"/><text x="' + (W - m.r - 4) + '" y="' + (B.Y(Math.log(th.lod)) + 13).toFixed(1) + '" text-anchor="end">' + esc("detection limit") + "</text>";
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
        b += '<g class="gc-handle" data-h="' + q[0] + '" tabindex="0" role="slider" aria-label="' + esc(q[0] === "1" ? "window start" : "window end") + '" aria-valuenow="' + q[1].toFixed(2) + '"><line x1="' + hx + '" x2="' + hx + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#257de0" stroke-width="2"/><rect x="' + (hx - 7) + '" y="' + (m.t + (H - m.t - m.b) / 2 - 14) + '" width="14" height="28" rx="3" fill="#257de0"/><rect x="' + (hx - 14) + '" y="' + m.t + '" width="28" height="' + (H - m.t - m.b) + '" fill="transparent"/></g>';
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
    var F = frame({ W: W, H: H, m: m, x0: 0, x1: gs.length, y0: 0, y1: ymax, forExport: forExport, label: "µmax per well", ylab: "µmax (h⁻¹)" });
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
      } else s += '<text x="' + cx.toFixed(1) + '" y="' + (H - m.b - 8) + '" text-anchor="middle">' + esc(o.verdict === "nogrowth" ? "no growth" : "—") + "</text>";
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
      if (q.code === "contam") ws.push(["Blank well" + (q.wells.length > 1 ? "s " : " ") + q.wells.join(", ") + " grew (ΔOD ≥ " + res.th.contam + "): suspected contamination, left out of the blank.", ""]);
      if (q.code === "noblank") ws.push(["No blank wells are marked, so each well's own first readings are subtracted. Mark medium-only wells as BLANK in step 2 for a better start OD and lag.", ""]);
      if (q.code === "allcontam") ws.push(["Every blank well grew, so each well's own first readings are subtracted instead.", ""]);
      if (q.code === "evap") ws.push(["Blank wells drift by " + f3(q.drift) + " OD over the run: evaporation or condensation.", ""]);
    });
    var tb = TB();
    if (tb.dupTimes) ws.push([tb.dupTimes + " time points repeat or go backwards — check the time column.", ""]);
    if (tb.guessed && !tb.cycles && !data.unit[data.cur]) ws.push(["The time unit was guessed as " + ({ s: "seconds", min: "minutes", h: "hours" }[tb.unit] || tb.unit) + " — check TIME UNIT in step 1.", ""]);
    if (tb.cycles && !(LM.parse(data.iv) > 0)) ws.push(["The file has cycle numbers but no times — type the interval in step 1 (10 min assumed).", ""]);
    var noWells = Object.keys(res.wells).length === 0;
    if (noWells) ws.push(["No wells are in a group yet — mark them in step 2.", ""]);
    $("warnings").innerHTML = ws.map(function (w) { return "<li><b>" + "CHECK" + "</b>" + esc(w[0]) + "</li>"; }).join("");
    var all = Object.keys(res.wells).filter(function (w) { return !res.wells[w].ex; }), n = { ok: 0, check: 0, nogrowth: 0, fail: 0 };
    all.forEach(function (w) { n[res.wells[w].verdict]++; });
    var fast = res.groups.filter(function (o) { return o.mu.mean; }).sort(function (a, b) { return b.mu.mean - a.mu.mean; })[0];
    $("summary").innerHTML = '<span><b>' + n.ok + "</b> " + "OK" + '</span><span class="' + (n.check ? "is-w" : "") + '"><b>' + n.check + "</b> " + "check" + "</span><span><b>" + n.nogrowth + "</b> " + "no growth" + '</span><span class="' + (n.fail ? "is-w" : "") + '"><b>' + n.fail + "</b> " + "no µmax" + '</span><span class="el-sum-r">' + esc(res.groups.length + " groups · " + all.length + " wells" + (fast ? " · fastest: " + fast.name + " " + f2(fast.mu.mean) + " h⁻¹" : "")) + "</span>";
    $("chart").innerHTML = overlaySvg(false);
    $("relHead").hidden = !res.ref;
    $("resRows").innerHTML = res.groups.length ? res.groups.map(function (o) {
      var flags = {};
      o.used.forEach(function (w) { res.wells[w].flags.forEach(function (q) { if (q.sev !== "info" || q.code === "diauxie" || q.code === "decline") flags[q.code] = (flags[q.code] || 0) + 1; }); });
      var chips = Object.keys(flags).map(function (c) { var t = flagText({ code: c, at: [], d: 0, raw: 0 }); return '<span class="ic-f ic-f-' + (/^(nogrowth|nowin|toofew|nodata)$/.test(c) ? "bad" : /^(diauxie|decline|manual)$/.test(c) ? "info" : "warn") + '">' + t[0] + " ×" + flags[c] + "</span>"; }).join(" ");
      var rel = !res.ref ? "" : '<td class="n">' + (o.id === res.ref ? '<span class="ic-dim">REF</span>' : o.rel != null ? "×" + f2(o.rel) + (o.p != null ? "<br><small>" + (o.p < 0.001 ? "p < 0.001" : "p = " + o.p.toFixed(3)) + "</small>" : "") : "—") + "</td>";
      return '<tr data-g="' + o.id + '" class="' + (selG === o.id ? "is-sel" : "") + '"><td class="ic-name"><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + '</td><td class="n">' + o.mu.n + (o.used.length !== o.mu.n ? "<small>/" + o.used.length + "</small>" : "") + '</td><td class="n"><b>' + pm(o.mu.mean, o.mu.sd, f2).replace(/<\/?b>/g, "") + '</b></td><td class="n">' + (o.td ? min1(o.td) + (o.tdSd != null ? " <small>± " + min1(o.tdSd) + "</small>" : "") : "—") + '</td><td class="n">' + pm(o.lag.mean, o.lag.sd, f2) + '</td><td class="n">' + pm(o.maxOD.mean, o.maxOD.sd, f3) + '</td><td class="n">' + pm(o.auc.mean, o.auc.sd, f2) + "</td>" + rel + "<td>" + verdictHtml(o.verdict) + (chips ? '<div class="ic-flags">' + chips + "</div>" : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="9" class="qp-none">' + "No groups yet — mark them in step 2." + "</td></tr>";
    if (selG && !res.groups.some(function (o) { return o.id === selG; })) { selG = null; selW = null; }
    if (selW && !res.wells[selW]) selW = null;
    renderDetail();
    $("dots").innerHTML = dotsSvg(false) ? dotsSvg(false) + '<figcaption>' + esc("µmax of every well (open circle = replicate that disagrees); bar = group mean ± SD.") + "</figcaption>" : "";
    $("methods").textContent = methods();
    $("algo").textContent = "Calculated with labmate.tools 12.1 Microbial Growth Curve Analyzer, algorithm " + C.ALGO + ", " + new Date().toISOString().slice(0, 10) + ".";
  }
  function renderDetail() {
    var o = selG ? res.groups.filter(function (x) { return x.id === selG; })[0] : null;
    if (!o) { $("detail").innerHTML = ""; return; }
    var h = '<div class="dt-work-h"><span>' + "GROUP" + '</span><b><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + "</b> " + verdictHtml(o.verdict) + '<button type="button" class="lm-link ic-close" id="closeDetail">' + "CLOSE" + "</button></div>";
    h += '<div class="mm-wrap"><table class="pp-table el-res gc-wells"><thead><tr><th>' + "WELL" + '</th><th class="n">µmax <small>h⁻¹</small></th><th class="n">R²</th><th class="n">' + "WINDOW" + ' <small>h</small></th><th class="n">' + "DOUBLING" + ' <small>min</small></th><th class="n">' + "LAG" + ' <small>h</small></th><th class="n">' + "MAX OD" + '</th><th class="n">AUC</th><th>' + "VERDICT" + "</th></tr></thead><tbody>";
    o.wells.forEach(function (w) {
      var r = res.wells[w];
      h += '<tr data-w="' + w + '" class="' + (selW === w ? "is-sel" : "") + (r.ex ? " is-dim" : "") + '"><td class="nm">' + w + (r.ex ? ' <small>' + "excluded" + "</small>" : "") + '</td><td class="n"><b>' + f2(r.mu) + "</b>" + (r.win && r.win.manual ? " ✎" : "") + '</td><td class="n">' + (r.r2 != null ? r.r2.toFixed(3) : "—") + '</td><td class="n">' + (r.win ? f2(r.win.t1) + "–" + f2(r.win.t2) : "—") + '</td><td class="n">' + min1(r.td) + '</td><td class="n">' + f2(r.lag) + '</td><td class="n">' + f3(r.maxOD) + '</td><td class="n">' + f2(r.auc) + "</td><td>" + verdictHtml(r.verdict) + " " + r.flags.filter(function (q) { return q.code !== "nogrowth"; }).map(flagChip).join(" ") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    if (selW && res.wells[selW] && res.wells[selW].g === o.id) h += wellDetail(selW);
    else h += '<p class="cs-hint">' + "Tap a well for its curve and window." + "</p>";
    $("detail").innerHTML = h;
  }
  function wellDetail(w) {
    var r = res.wells[w], g = res.groups.filter(function (x) { return x.id === r.g; })[0], i = g.wells.indexOf(w);
    var sv = wellSvgs(w, false);
    var h = '<div class="gc-wd" id="wellDetail"><div class="dt-work-h"><span>' + "WELL" + "</span><b>" + w + "</b> " + verdictHtml(r.verdict) +
      '<span class="gc-nav"><button type="button" class="lm-link" data-nav="-1"' + (i > 0 ? "" : " disabled") + ">← " + "PREV" + '</button><button type="button" class="lm-link" data-nav="1"' + (i < g.wells.length - 1 ? "" : " disabled") + ">" + "NEXT" + " →</button></span></div>";
    h += '<div class="ic-dgrid gc-dgrid"><figure class="el-chart ic-dchart">' + sv.od + "<figcaption>" + esc("Blanked OD; line = 3-point running median; red = noisy point; shaded = µmax window" + (r.logistic ? "; dashed = logistic fit" : "") + ".") + '</figcaption></figure><figure class="el-chart ic-dchart gc-lnchart" id="lnChart">' + sv.ln + "<figcaption>" + esc("ln OD: blue points are in the window; drag its edges to change it" + (r.gompertz ? "; dashed = Gompertz fit" : "") + ".") + "</figcaption></figure></div>";
    var row = function (k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; };
    h += '<div class="gc-wgrid"><dl class="el-dl">' +
      row("µmax", r.mu ? "<b>" + r.mu.toFixed(3) + "</b> h⁻¹" + (r.seMu ? " <small>± " + r.seMu.toFixed(3) + " SE</small>" : "") + (r.win ? " · R² " + r.win.r2.toFixed(4) + " · " + r.win.n + " readings, " + f2(r.win.t1) + "–" + f2(r.win.t2) + " h" + (r.win.manual ? " (set by hand)" : "") : "") : "—") +
      row("Doubling time", r.td ? min1(r.td) + " min" : "—") +
      row("Lag", r.lag != null ? f2(r.lag) + " h" : "—") +
      row("Start / max / final OD", f3(r.y0) + " / " + f3(r.maxOD) + (r.tMax != null ? " <small>@ " + f2(r.tMax) + " h</small>" : "") + " / " + f3(r.finalOD)) +
      row("AUC", f2(r.auc) + " OD·h" + (res.tAUC ? " (to " + res.tAUC + " h" + ")" : "")) +
      (r.gens != null ? row("Generations", f2(r.gens)) : "") +
      (r.logistic ? row("Logistic", "K " + f3(r.logistic.K) + " · r " + f2(r.logistic.r) + " h⁻¹ · t<sub>d</sub> " + min1(r.logistic.td) + " min" + (r.logistic.converged ? "" : " · NOT converged")) : "") +
      (r.gompertz ? row("Gompertz", "A " + f2(r.gompertz.A) + " · µ<sub>m</sub> " + f2(r.gompertz.mu) + " h⁻¹ · λ " + f2(r.gompertz.lag - times()[0]) + " h" + (r.gompertz.converged ? "" : " · NOT converged")) : "") +
      "</dl><div>";
    var fl = r.flags.filter(function (q) { return q.code !== "nogrowth" || true; });
    if (fl.length) h += '<ul class="ic-fl">' + fl.map(function (q) { var t = flagText(q); return "<li>" + flagChip(q) + " " + esc(t[2]) + (t[4] ? ' <span class="ic-do">→ ' + esc(t[4]) + "</span>" : "") + "</li>"; }).join("") + "</ul>";
    else h += '<p class="cs-hint">' + "No flags: a clean exponential phase." + "</p>";
    h += '<div class="gc-wtools"><label><span class="presets-k">' + "WINDOW FROM" + '</span><input type="text" class="pp-in qp-num" id="winFrom" inputmode="decimal" value="' + (r.win ? f2(r.win.t1) : "") + '"></label><label><span class="presets-k">' + "TO (H)" + '</span><input type="text" class="pp-in qp-num" id="winTo" inputmode="decimal" value="' + (r.win ? f2(r.win.t2) : "") + '"></label><button type="button" class="lm-link" id="winSet">' + "SET WINDOW" + "</button>" +
      (state.over[w] ? '<button type="button" class="lm-link" id="winReset">' + "BACK TO AUTOMATIC" + "</button>" : "") +
      '<button type="button" class="lm-link" id="exWell">' + (state.ex[w] ? "USE THIS WELL AGAIN" : "EXCLUDE THIS WELL") + "</button></div>";
    h += "</div></div></div>";
    return h;
  }

  // ---------------------------------------------------------------- methods
  function methods() {
    if (!res || !res.groups.length) return "";
    var s = state.set, m = state.meta, th = res.th, t = times(), tb = TB();
    var st = []; for (var i = 1; i < t.length; i++) st.push(t[i] - t[i - 1]);
    var iv = Math.round((C.median(st) || 0) * 60 * 10) / 10, dur = Math.round((t[t.length - 1] - t[0]) * 10) / 10;
    var wl = tb.wavelength || 600, w = C.winPts(t, th);
    var nB = res.goodBlanks.length, nC = (res.plateFlags.filter(function (q) { return q.code === "contam"; })[0] || { wells: [] }).wells.length;
    var nEx = Object.keys(state.ex).filter(function (x) { return res.wells[x]; }).length, nMan = Object.keys(state.over).filter(function (x) { return res.wells[x] && !res.wells[x].ex; }).length;
    var reps = res.groups.map(function (o) { return o.used.length; }).filter(Boolean), rlo = Math.min.apply(null, reps), rhi = Math.max.apply(null, reps);
    var ref = res.ref ? res.groups.filter(function (o) { return o.id === res.ref; })[0] : null;
    var path = res.path;
    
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
    var out = [["Group", "Wells used", "Wells with µmax", "No growth", "µmax mean (1/h)", "µmax SD", "µmax CV %", "Doubling time (min)", "Doubling time SD (min)", "Lag mean (h)", "Lag SD (h)", "Max OD mean", "Max OD SD", "AUC mean (OD·h)", "AUC SD", "Relative µmax", "Relative µmax SD", "Welch t", "df", "p", "Verdict", "Replicates that disagree"]];
    res.groups.forEach(function (o) {
      out.push([o.name, o.used.length, o.mu.n, o.nogrowth.length, n4(o.mu.mean), n4(o.mu.sd), n4(o.mu.cv), o.td ? n4(o.td * 60) : "", o.tdSd != null ? n4(o.tdSd * 60) : "", n4(o.lag.mean), n4(o.lag.sd), n4(o.maxOD.mean), n4(o.maxOD.sd), n4(o.auc.mean), n4(o.auc.sd), o.id === res.ref ? "REF" : n4(o.rel), n4(o.relSd), n4(o.t), n4(o.df), o.p != null ? (o.p < 1e-4 ? o.p.toExponential(2) : o.p.toFixed(4)) : "", VERDICT[o.verdict][0], o.outliers.join(" ")]);
    });
    return out;
  }
  function wellRows() {
    var out = [["Group", "Well", "Excluded", "Verdict", "µmax (1/h)", "µmax SE", "R²", "Window start (h)", "Window end (h)", "Window readings", "Window set by hand", "Doubling time (min)", "Lag (h)", "Start OD", "Max OD", "Time of max (h)", "Final OD", "ΔOD", "AUC (OD·h)", "Generations", "Raw max OD", "Logistic K", "Logistic r (1/h)", "Logistic N0", "Gompertz A", "Gompertz µm (1/h)", "Gompertz λ (h)", "Flags"]];
    res.groups.forEach(function (o) {
      o.wells.forEach(function (w) {
        var r = res.wells[w], lg = r.logistic, gp = r.gompertz;
        out.push([o.name, w, r.ex ? "yes" : "", VERDICT[r.verdict][0], n4(r.mu), n4(r.seMu), r.r2 != null ? r.r2.toFixed(5) : "", r.win ? n4(r.win.t1) : "", r.win ? n4(r.win.t2) : "", r.win ? r.win.n : "", r.win && r.win.manual ? "yes" : "", r.td ? n4(r.td * 60) : "", n4(r.lag), n4(r.y0), n4(r.maxOD), n4(r.tMax), n4(r.finalOD), n4(r.dOD), n4(r.auc), n4(r.gens), n4(r.rawMax),
          lg ? n4(lg.K) : "", lg ? n4(lg.r) : "", lg ? n4(lg.N0) : "", gp ? n4(gp.A) : "", gp ? n4(gp.mu) : "", gp ? n4(gp.lag - times()[0]) : "", r.flags.map(function (q) { return flagText(q)[0]; }).join("; ")]);
      });
    });
    return out;
  }
  function curveRows() {
    var t = times(), tb = TB(), ws = [];
    res.groups.forEach(function (o) { o.wells.forEach(function (w) { ws.push(w); }); });
    var out = [["Time (h)"].concat(tb.temp ? ["Temperature (°C)"] : [], ws.map(function (w) { return w + " " + groupName(res.wells[w].g); }))];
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
    if (!r || !r.data || !r.data.wells || !r.layout) throw new Error("This .json file is not a record from this tool.");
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
    lastMsgs = [{ ok: true, en: name + ": record opened (" + (r.saved || "").slice(0, 10) + ", " + (r.algorithm || "?") + ")" }];
    if (r.results) {
      var same = function (a, b) { return (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1e-12)); };
      var diff = r.results.filter(function (q) { var o = res.wells[q.well]; return !o || !same(q.mu, o.mu == null ? null : o.mu) || q.verdict !== o.verdict; }).map(function (q) { return q.well; });
      recordCheck = diff.length ? { ok: false, en: "Recalculated: " + diff.length + " well(s) differ from the record (" + diff.slice(0, 8).join(", ") + ")" + (r.algorithm !== C.ALGO ? " — made with " + r.algorithm : "") + "." }
        : { ok: true, en: "Recalculated: every well matches the record." };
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
    if (!preset(state.preset)) { lastMsgs = [{ ok: false, en: "This file has no sample names to group by." }]; }
    state.example = false; selG = null; selW = null; render();
  });
  on("layoutOpen", "click", function () { $("layoutBox").hidden = !$("layoutBox").hidden; });
  on("layoutUse", "click", function () {
    var n = pasteLayout($("layoutText").value);
    lastMsgs = [n ? { ok: true, en: "Layout pasted: " + gids().length + " groups, " + Object.keys(state.layout).filter(function (w) { return state.layout[w].t === "blk"; }).length + " blanks." } : { ok: false, en: "Nothing to read in the pasted layout." }];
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
  on("copy", "click", function () { if (res) LM.copy(groupRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? "Copied — paste into Excel" : "Copy failed"); }); });
  on("csvGroups", "click", function () { if (res) download(stem() + "_groups.csv", csvBlob(groupRows())); });
  on("csvWells", "click", function () { if (res) download(stem() + "_wells.csv", csvBlob(wellRows())); });
  on("csvCurves", "click", function () { if (res) download(stem() + "_blanked_curves.csv", csvBlob(curveRows())); });
  on("svg", "click", function () { if (res) download(stem() + (selW ? "_" + selW : "") + "_curves.svg", new Blob([curSvg(true)], { type: "image/svg+xml" })); });
  on("png", "click", function () { if (res) toPng(curSvg(true), stem() + (selW ? "_" + selW : "") + "_curves.png"); });
  on("svgDots", "click", function () { if (res) download(stem() + "_mumax.svg", new Blob([dotsSvg(true)], { type: "image/svg+xml" })); });
  on("copyMethods", "click", function () { LM.copy(methods(), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); });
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
    d.innerHTML = "<h2>" + esc("Growth curve report") + (m.org ? " — " + esc(m.org) : "") + "</h2><dl>" +
      [["Data", data ? data.name : ""], ["Medium", m.medium], ["Conditions", m.temp], ["Operator", m.op], ["Run date", m.date], ["Notes", m.notes], ["Printed", new Date().toLocaleString()]]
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

  loadExample();
})();
