// labmate.tools — 5.8 Dual-Luciferase Reporter Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, E = window.LME, D = window.LMDL;
  var KEY = "labmate.luciferase.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  // categorical colours in fixed order (same validated set as 5.7) + a marker shape per experiment
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  var SHAPE = ["circle", "square", "triUp", "diamond", "triDown", "hex"];

  // ---------------------------------------------------------------- state
  function newPlate() { return { src: null, reads: [], f: 0, r: 1, wells: {}, ex: {}, exp: "" }; }
  function thDefaults() { var t = {}; Object.keys(D.TH).forEach(function (k) { t[k] = String(D.TH[k]); }); return t; }
  function fresh() {
    return {
      plates: [newPlate()], cur: 0, groups: {}, order: [],
      brush: "grp", gid: "", bexp: "", view: "ratio",
      set: { ctrl: "", bg: "blank", method: "ratio", n: "exp", test: "auto", cmp: "ctrl", limit: "", th: thDefaults() },
      chart: { scale: "log", dots: "1" },
      meta: { cells: "", fluc: "", rluc: "", tx: "", time: "", kit: "", op: "", notes: "" },
      preset: "rows3x3", example: false
    };
  }
  var state = LM.load(KEY), firstVisit = !state;
  if (!state || !Array.isArray(state.plates) || !state.plates.length || !state.set) state = fresh();
  (function fill() {
    var f = fresh();
    ["set", "chart", "meta"].forEach(function (g) { Object.keys(f[g]).forEach(function (k) { if (state[g][k] == null) state[g][k] = f[g][k]; }); });
    Object.keys(f).forEach(function (k) { if (state[k] == null) state[k] = f[k]; });
    Object.keys(f.set.th).forEach(function (k) { if (state.set.th[k] == null) state.set.th[k] = f.set.th[k]; });
  })();
  if (state.cur >= state.plates.length) state.cur = 0;
  var res = null, lastMsgs = null;
  function save() { LM.save(KEY, state); }
  function P() { return state.plates[state.cur]; }
  function hasData() { return state.plates.some(function (p) { return p.reads && p.reads.length; }); }
  function plateExp(pl, k) { return String(pl.exp || "").trim() || String(k + 1); }
  function plateName(k) { return "Plate " + (k + 1); }

  // ---------------------------------------------------------------- groups
  function gIds() { return state.order.filter(function (g) { return state.groups[g]; }); }
  function colorOf(id) { var i = gIds().indexOf(id); return COL[(i < 0 ? 0 : i) % 8]; }
  function nextGid() { var n = 0; Object.keys(state.groups).forEach(function (k) { var m = /^G(\d+)$/.exec(k); if (m) n = Math.max(n, +m[1]); }); return "G" + (n + 1); }
  function newGroup(id, name) {
    id = id || nextGid();
    if (!state.groups[id]) { state.groups[id] = { name: name || ("Group " + id.slice(1)) }; state.order.push(id); }
    if (!state.set.ctrl || !state.groups[state.set.ctrl]) state.set.ctrl = id;
    return id;
  }
  function syncGroups() {
    state.plates.forEach(function (pl) { Object.keys(pl.wells).forEach(function (w) { var o = pl.wells[w]; if (o.t === "grp" && !state.groups[o.g]) newGroup(o.g); }); });
    state.order = state.order.filter(function (g, i, a) { return state.groups[g] && a.indexOf(g) === i; });
    Object.keys(state.groups).forEach(function (g) { if (state.order.indexOf(g) < 0) state.order.push(g); });
    if (!state.groups[state.set.ctrl]) state.set.ctrl = gIds()[0] || "";
  }
  function wellsOf(id) {
    var n = 0, ex = {};
    state.plates.forEach(function (pl, k) { Object.keys(pl.wells).forEach(function (w) { var o = pl.wells[w]; if (o.t === "grp" && o.g === id) { n++; ex[String(o.b || plateExp(pl, k))] = 1; } }); });
    return { n: n, exps: Object.keys(ex).length };
  }

  // ---------------------------------------------------------------- loading
  function blockOf(b) { return { label: b.label || "", od: b.od, sat: b.sat, kind: b.kind }; }
  function setReads(pl, blocks, src) {
    pl.reads = blocks.map(blockOf);
    var g = D.guessPair(pl.reads.map(function (b) { return b.label; }));
    pl.f = g.f; pl.r = g.r;
    pl.src = src;
  }
  function takeParsed(p, name) {
    if (p.record) return openRecord(p.record, name);
    var blocks = (p.plates || []).filter(function (b) { return b.n >= 8; });
    if (!blocks.length) { lastMsgs = [{ ok: false, t: name + ": no 8 × 12 block or well list with readings found. Paste the two blocks instead, or tell us which reader made the file." }]; return; }
    var pl = P(), src = { name: name, instrument: p.instrument || "" };
    var m = blocks.filter(function (b) { return b.kind !== "list"; });
    if (blocks.length === 1 && pl.reads.length === 1) {
      // second file: the other channel
      pl.reads.push(blockOf(blocks[0]));
      var g = D.guessPair(pl.reads.map(function (b) { return b.label; }));
      pl.f = g.f; pl.r = g.r;
      pl.src = { name: (pl.src ? pl.src.name + " + " : "") + name, instrument: pl.src && pl.src.instrument || src.instrument };
      lastMsgs = [{ ok: true, t: name + ": read as the second channel of " + plateName(state.cur) + "." }];
    } else if (m.length >= 4 && m.length % 2 === 0) {
      var at = pl.reads.length ? state.plates.length : state.cur;
      for (var i = 0; i < m.length; i += 2) {
        var np = at + i / 2 < state.plates.length ? state.plates[at + i / 2] : (state.plates.push(newPlate()), state.plates[state.plates.length - 1]);
        setReads(np, [m[i], m[i + 1]], src);
        if (!Object.keys(np.wells).length && at > 0) { np.wells = JSON.parse(JSON.stringify(state.plates[0].wells)); }
      }
      state.cur = at;
      lastMsgs = [{ ok: true, t: name + ": " + m.length + " blocks read as " + (m.length / 2) + " plates (Firefly, Renilla in turn). Check each plate's reads and experiment number." }];
    } else {
      setReads(pl, blocks, src);
      lastMsgs = [{ ok: true, t: name + ": " + blocks.length + " read" + (blocks.length > 1 ? "s" : "") + " found" + (p.instrument ? " (" + p.instrument + ")" : "") + "." + (blocks.length < 2 ? " Open or paste the other channel too." : "") }];
    }
    state.example = false;
    if (!Object.keys(P().wells).length && state.cur === 0 && !gIds().length) defaultLayout(P());
  }
  function defaultLayout(pl) {
    pl.wells = D.preset("rows3x3");
    for (var i = 1; i <= 7; i++) newGroup("G" + i);
  }
  function errMsg(e, name) {
    var m = String(e && e.message || e);
    if (m === "xls") return { ok: false, t: name + ": old .xls files can't be read in the browser. Save as .xlsx or .csv and open that." };
    if (m === "zip" || m === "badzip" || m === "zipother") return { ok: false, t: name + ": this file could not be unpacked. Save it as .xlsx or .csv." };
    return { ok: false, t: name + ": could not be read (" + m + ")." };
  }
  function readFile(file) {
    return file.arrayBuffer().then(function (buf) { return E.readAny(file.name, buf); }).then(function (p) { takeParsed(p, file.name); })
      .catch(function (e) { lastMsgs = [errMsg(e, file.name)]; }).then(function () { render(); });
  }
  function usePaste() {
    var tf = $("pasteF").value, tr = $("pasteR").value;
    var pf = tf.trim() ? E.readText(tf) : { plates: [] }, pr = tr.trim() ? E.readText(tr) : { plates: [] };
    var bf = pf.plates.filter(function (b) { return b.n >= 8; }), br = pr.plates.filter(function (b) { return b.n >= 8; });
    var blocks = [];
    if (bf.length && br.length) {
      blocks = [Object.assign({}, bf[0], { label: bf[0].label || "Firefly (pasted)" }), Object.assign({}, br[0], { label: br[0].label || "Renilla (pasted)" })];
    } else if (bf.length >= 2) blocks = bf.slice(0, 2);
    else if (bf.length || br.length) blocks = bf.length ? [Object.assign({}, bf[0], { label: bf[0].label || "Firefly (pasted)" })] : [Object.assign({}, br[0], { label: br[0].label || "Renilla (pasted)" })];
    if (!blocks.length) { lastMsgs = [{ ok: false, t: "No 8 × 12 block or well list found in the pasted text." }]; render(); return; }
    var pl = P();
    if (blocks.length === 1 && pl.reads.length === 1) pl.reads.push(blockOf(blocks[0]));
    else pl.reads = blocks.map(blockOf);
    var g = D.guessPair(pl.reads.map(function (b) { return b.label; }));
    pl.f = g.f; pl.r = g.r;
    if (bf.length && br.length) { pl.f = 0; pl.r = 1; }
    pl.src = { name: "pasted", instrument: "" };
    state.example = false;
    if (!Object.keys(pl.wells).length && !gIds().length) defaultLayout(pl);
    lastMsgs = [{ ok: true, t: "Pasted: " + pl.reads.length + " read" + (pl.reads.length > 1 ? "s" : "") + " in " + plateName(state.cur) + "." + (pl.reads.length < 2 ? " Paste the other channel too." : "") }];
    $("pasteBox").open = false;
    render();
  }
  var EX_NAMES = ["WT promoter, vehicle", "ARE-mutant promoter, vehicle", "WT promoter, agonist", "ARE-mutant promoter, agonist", "Empty vector"];
  function loadExample() {
    return fetch("example-dual-luciferase.txt").then(function (r) { if (!r.ok) throw new Error("x"); return r.text(); }).then(function (t) {
      var keepChart = state.chart;
      state = fresh(); state.chart = keepChart;
      var p = E.readText(t), pl = P();
      setReads(pl, p.plates, { name: "example-dual-luciferase.txt", instrument: "" });
      for (var g = 0; g < 5; g++) {
        newGroup("G" + (g + 1), EX_NAMES[g]);
        for (var c = 1; c <= 9; c++) pl.wells["ABCDE"[g] + c] = { t: "grp", g: "G" + (g + 1), b: String(Math.ceil(c / 3)) };
      }
      for (c = 1; c <= 9; c++) pl.wells["F" + c] = { t: "blk" };
      state.set.ctrl = "G1"; state.gid = "G1";
      state.meta = { cells: "HEK293T", fluc: "pGL4.10-promoter, WT or ARE-mutant", rluc: "pRL-TK, 1:20", tx: "100 ng/well, 96-well plate", time: "24 h agonist, harvest at 48 h", kit: "Dual-Luciferase kit, plate luminometer", op: "", notes: "simulated example" };
      state.example = true; lastMsgs = null;
      render();
    }).catch(function () { lastMsgs = [{ ok: false, t: "The example file could not be loaded." }]; render(); });
  }

  // ---------------------------------------------------------------- painting
  function paint(w) {
    var pl = P(), b = state.brush;
    if (b === "off") { if (pl.ex[w]) delete pl.ex[w]; else pl.ex[w] = 1; return; }
    if (b === "clr") { delete pl.wells[w]; delete pl.ex[w]; return; }
    if (b === "blk") { pl.wells[w] = { t: "blk" }; return; }
    var gid = state.gid && state.groups[state.gid] ? state.gid : newGroup();
    state.gid = gid;
    pl.wells[w] = state.bexp ? { t: "grp", g: gid, b: state.bexp } : { t: "grp", g: gid };
  }
  function paintLine(kind, idx) {
    var pl = P(), b = state.brush;
    var ws = kind === "row" ? D.COLS.map(function (c) { return D.ROWS[idx] + c; }) : D.ROWS.map(function (r) { return r + (idx + 1); });
    var allEx = b === "off" && ws.every(function (w) { return pl.ex[w]; });
    ws.forEach(function (w) {
      if (b === "off") { if (allEx) delete pl.ex[w]; else pl.ex[w] = 1; }
      else paint(w);
    });
  }

  // ---------------------------------------------------------------- analysis
  function thParsed() { var t = {}; Object.keys(D.TH).forEach(function (k) { var v = LM.parse(state.set.th[k]); t[k] = isFinite(v) && v > 0 ? v : null; }); return t; }
  function thChanged() { var t = D.th(thParsed()); return Object.keys(D.TH).filter(function (k) { return t[k] !== D.TH[k]; }); }
  function limitVal() { var v = LM.parse(state.set.limit); return isFinite(v) && v > 0 ? v : null; }
  function analyse() {
    var plates = state.plates.map(function (pl, k) {
      var f = pl.reads[pl.f], r = pl.reads[pl.r], ok = f && r && pl.f !== pl.r;
      return { name: plateName(k), F: ok ? f.od : null, R: ok ? r.od : null, Fsat: ok ? f.sat : null, Rsat: ok ? r.sat : null, wells: pl.wells, ex: pl.ex, exp: plateExp(pl, k) };
    });
    var g = {}; gIds().forEach(function (id) { g[id] = { name: state.groups[id].name }; });
    var s = state.set;
    return D.analyse({ plates: plates, groups: g, order: gIds(), set: { ctrl: s.ctrl, method: s.method, bg: s.bg, limit: limitVal(), test: s.test, cmp: s.cmp, wells: s.n === "wells", th: thParsed() } });
  }

  // ---------------------------------------------------------------- formatting
  function fx(x, sig) { return x == null || !isFinite(x) ? "—" : LM.fmt(x, sig || 3); }
  function rlu(v) { if (v == null || !isFinite(v)) return ""; var a = Math.abs(v); return a >= 1e6 ? (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M" : a >= 1e4 ? Math.round(v / 1000) + "k" : a >= 1000 ? (v / 1000).toFixed(1) + "k" : String(Math.round(v)); }
  function ratioFmt(v) { return v == null || !isFinite(v) ? "—" : LM.fmtPlain(v, 3); }
  function gName(id) { return state.groups[id] ? state.groups[id].name : id; }
  var FLAG = {
    renbg: ["bad", "Renilla near background"], renlow: ["warn", "low Renilla"], flucbg: ["warn", "Firefly near background"],
    sat: ["bad", "saturated"], outlier: ["warn", "outlier well"], down: ["info", "down-weighted by the robust fit"],
    noratio: ["bad", "Renilla ≤ background: no ratio"], missing: ["bad", "no reading"],
    techcv: ["warn", "replicate wells disagree"], regfew: ["info", "fewer than 6 wells: mean ratio used"],
    renshift: ["warn", "Renilla changes with treatment"], fewbio: ["warn", "fewer than 3 experiments"]
  };
  function chip(code, txt) { var q = FLAG[code] || ["info", code]; return '<span class="ic-f ic-f-' + q[0] + '">' + esc(txt || q[1]) + "</span>"; }
  function groupFlagText(G, code) {
    if (code === "renshift") return "Renilla ×" + fx(G.renRel, 2) + " vs control";
    if (code === "renlow") { var n = (G.nFlag.renbg || 0) + (G.nFlag.renlow || 0); return n + " well" + (n > 1 ? "s" : "") + " low Renilla"; }
    if (code === "sat") return G.nFlag.sat + " saturated";
    if (code === "outlier") return G.nFlag.outlier + " outlier well" + (G.nFlag.outlier > 1 ? "s" : "");
    if (code === "fewbio") return "n = " + G.nExp + " experiment" + (G.nExp === 1 ? "" : "s");
    if (code === "flucbg") return "Firefly near background";
    return null;
  }
  var TEST_NAME = {
    paired: "paired t-test on log₂ ratios", welch: "Welch's t-test on log₂ values", rmAnova: "repeated-measures ANOVA on log₂ ratios",
    welchAnova: "Welch's ANOVA on log₂ values", wilcoxon: "Wilcoxon signed-rank test", mannWhitney: "Mann–Whitney U test",
    friedman: "Friedman test", kruskal: "Kruskal–Wallis test"
  };
  var PAIR_NAME = { paired: "paired t (log₂)", welch: "Welch t (log₂)", wilcoxon: "Wilcoxon signed-rank", mannWhitney: "Mann–Whitney U" };
  function pTxt(p) { return isFinite(p) ? (p < 0.0001 ? "p < 0.0001" : "p = " + D.fmtP(p)) : "—"; }

  // ---------------------------------------------------------------- render
  function render() {
    var has = hasData();
    document.body.classList.toggle("el-empty", !has);
    $("exampleNote").hidden = !state.example;
    syncGroups();
    renderMsgs();
    renderTabs();
    renderBlocks();
    renderControls();
    res = has ? analyse() : null;
    $("wait").hidden = has;
    renderPlate();
    renderGroups();
    if (res) { renderQC(); renderResults(); renderMeta(); }
    else { $("warnings").innerHTML = ""; }
    save();
  }
  function renderMsgs() {
    $("loadMsg").innerHTML = (lastMsgs || []).map(function (m) { return "<span" + (m.ok ? "" : ' class="bad"') + ">" + (m.ok ? "" : "✗ ") + esc(m.t) + "</span>"; }).join("");
  }
  function renderTabs() {
    var h = state.plates.map(function (pl, k) {
      var on = k === state.cur, dot = pl.reads && pl.reads.length;
      return '<button type="button" role="tab" class="ic-tab" data-tab="' + k + '" aria-selected="' + on + '">' + esc(plateName(k).toUpperCase()) + ' <small>' + (dot ? "exp. " + esc(plateExp(pl, k)) : "empty") + "</small></button>";
    }).join("");
    h += '<button type="button" class="ic-tab ic-tab-add" id="addPlate">+ ADD PLATE</button>';
    if (state.plates.length > 1) h += '<button type="button" class="lm-link ic-tab-del" id="delPlate">REMOVE THIS PLATE</button>';
    $("plateTabs").innerHTML = h;
  }
  function renderBlocks() {
    var pl = P(), reads = pl.reads || [];
    var opts = function (sel) { return reads.map(function (b, i) { return '<option value="' + i + '"' + (i === sel ? " selected" : "") + ">" + esc("Read " + (i + 1) + (b.label ? " · " + b.label : "")) + "</option>"; }).join("") + '<option value="-1"' + (sel < 0 || sel >= reads.length ? " selected" : "") + ">— not read yet —</option>"; };
    $("fSel").innerHTML = opts(pl.f);
    $("rSel").innerHTML = opts(pl.r);
    if (document.activeElement !== $("expIn")) $("expIn").value = plateExp(pl, state.cur);
    var s = [];
    if (pl.src) s.push(pl.src.name + (pl.src.instrument ? " · " + pl.src.instrument : ""));
    if (reads.length && pl.f === pl.r) s.push("Firefly and Renilla point at the same read");
    else if (reads.length < 2) s.push("one read so far: add the other channel");
    $("srcInfo").textContent = s.join(" · ");
    $("srcInfo").classList.toggle("bad", reads.length > 0 && (reads.length < 2 || pl.f === pl.r));
  }
  function segSet(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); }); }
  function renderControls() {
    segSet("brushSeg", state.brush);
    segSet("viewSeg", state.view);
    segSet("bgSeg", state.set.bg);
    segSet("methodSeg", state.set.method);
    segSet("nSeg", state.set.n);
    segSet("testSeg", state.set.test);
    segSet("cmpSeg", state.set.cmp);
    segSet("scaleSeg", state.chart.scale);
    segSet("dotsSeg", state.chart.dots);
    var ids = gIds(), nxt = nextGid();
    $("gidSel").innerHTML = ids.map(function (id) { return '<option value="' + esc(id) + '"' + (id === state.gid ? " selected" : "") + ">" + esc(id + " · " + gName(id)) + "</option>"; }).join("") + '<option value=""' + (!state.gid || !state.groups[state.gid] ? " selected" : "") + ">" + esc("+ new group (" + nxt + ")") + "</option>";
    var exps = {}; state.plates.forEach(function (pl, k) { exps[plateExp(pl, k)] = 1; Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].b) exps[pl.wells[w].b] = 1; }); });
    for (var i = 1; i <= 6; i++) exps[String(i)] = 1;
    var el = Object.keys(exps).sort(function (a, b) { return (parseFloat(a) - parseFloat(b)) || a.localeCompare(b); });
    $("bSel").innerHTML = '<option value=""' + (!state.bexp ? " selected" : "") + ">this plate's (" + esc(plateExp(P(), state.cur)) + ")</option>" + el.map(function (e) { return '<option value="' + esc(e) + '"' + (state.bexp === e ? " selected" : "") + ">experiment " + esc(e) + "</option>"; }).join("");
    $("grpTools").classList.toggle("is-off", state.brush !== "grp");
    $("brushHint").textContent = state.brush === "grp" ? "Tap a well, or a row letter / column number for the whole line." :
      state.brush === "blk" ? "Mock wells: cells without the reporters (or untransfected), read with both reagents." :
      state.brush === "off" ? "Tap a well to leave it out; tap again to bring it back." : "Tap a well to clear it.";
    $("presetSel").value = state.preset;
    if (document.activeElement !== $("limitIn")) $("limitIn").value = state.set.limit;
    Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (inp) {
      var k = inp.getAttribute("data-th");
      if (document.activeElement !== inp) inp.value = state.set.th[k];
      inp.classList.toggle("is-changed", LM.parse(state.set.th[k]) !== D.TH[k]);
    });
    var ch = thChanged();
    $("thSum").textContent = ch.length ? ch.length + " changed from the defaults" : "defaults";
    var m = state.meta;
    [["mCells", "cells"], ["mFluc", "fluc"], ["mRluc", "rluc"], ["mTx", "tx"], ["mTime", "time"], ["mKit", "kit"], ["mOp", "op"], ["mNotes", "notes"]].forEach(function (q) { if (document.activeElement !== $(q[0])) $(q[0]).value = m[q[1]] || ""; });
  }
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }
  function renderPlate() {
    var pl = P(), f = pl.reads[pl.f], r = pl.reads[pl.r];
    var wmap = {};
    if (res) res.wells.forEach(function (W) { if (W.plate === state.cur) wmap[W.well] = W; });
    var pr = res && res.plates[state.cur];
    var h = '<span class="el-corner"></span>';
    D.COLS.forEach(function (c, j) { h += '<button type="button" class="el-ch ic-hd" data-col="' + j + '" title="Column ' + c + '">' + c + "</button>"; });
    D.ROWS.forEach(function (R, i) {
      h += '<button type="button" class="el-rh ic-hd" data-row="' + i + '" title="Row ' + R + '">' + R + "</button>";
      D.COLS.forEach(function (C, j) {
        var w = R + C, o = pl.wells[w], W = wmap[w], style = "", lab = "", title = w;
        var fv = f && f.od[i] ? f.od[i][j] : null, rv = r && r.od[i] ? r.od[i][j] : null;
        var fs = f && f.sat && f.sat[i] && f.sat[i][j], rs = r && r.sat && r.sat[i] && r.sat[i][j];
        var sat = W ? W.satF || W.satR : (state.view === "F" ? fs : state.view === "R" ? rs : fs || rs);
        var fl = W ? W.flags : [];
        var cls = "el-w" + (o ? " t-" + o.t : "") + (pl.ex[w] ? " is-ex" : "") + (sat ? " is-sat" : "") +
          (fl.indexOf("outlier") >= 0 ? " is-out" : "") + (fl.indexOf("renbg") >= 0 || fl.indexOf("renlow") >= 0 ? " is-lowr" : "");
        if (o && o.t === "grp") {
          var col = colorOf(o.g);
          style = ' style="background:' + hexA(col, 0.22) + ";border-color:" + col + '"';
          lab = o.g + (o.b ? "·" + o.b : "");
          title += " · " + gName(o.g) + " · experiment " + (o.b || plateExp(pl, state.cur));
        } else if (o && o.t === "blk") { lab = "MOCK"; title += " · mock / background"; }
        var shown = state.view === "F" ? (fs ? "OVR" : rlu(fv)) : state.view === "R" ? (rs ? "OVR" : rlu(rv)) : (W && W.ratio != null ? ratioFmt(W.ratio) : o && o.t === "grp" ? "—" : "");
        if (fv != null || fs) title += " · Firefly " + (fs ? "saturated" : Math.round(fv));
        if (rv != null || rs) title += " · Renilla " + (rs ? "saturated" : Math.round(rv));
        if (W && W.ratio != null) title += " · ratio " + ratioFmt(W.ratio);
        if (fl.length) title += " · " + fl.map(function (c) { return FLAG[c] ? FLAG[c][1] : c; }).join(", ");
        if (pl.ex[w]) title += " · excluded";
        h += '<button type="button" class="' + cls + '"' + style + ' data-w="' + w + '" title="' + esc(title) + '" aria-label="' + esc(title) + '"><i>' + esc(lab) + "</i><b>" + esc(shown) + "</b></button>";
      });
    });
    $("plate").innerHTML = h;
    var used = {};
    Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "grp") used[pl.wells[w].g] = 1; });
    $("legend").innerHTML = gIds().filter(function (id) { return used[id]; }).map(function (id) { return '<span class="ic-lg"><i style="background:' + colorOf(id) + '"></i>' + esc(id + " " + gName(id)) + (id === state.set.ctrl ? " (control)" : "") + "</span>"; }).join("") +
      '<span class="el-lg t-blk">mock</span><span class="qp-lg-ex">excluded</span><span class="el-lg-lowr">low Renilla</span><span class="el-lg-out">outlier</span><span class="el-lg-sat">saturated (OVR)</span>' +
      (pr && pr.bgF != null ? '<span class="lu-bg">background: Firefly ' + Math.round(pr.bgF) + ", Renilla " + Math.round(pr.bgR) + " RLU</span>" : "");
  }
  function renderGroups() {
    var ids = gIds();
    var a = document.activeElement;
    if (a && a.hasAttribute && a.hasAttribute("data-gname") && $("grpRows").contains(a) && $("grpRows").querySelectorAll("tr[data-g]").length === ids.length) {
      // typing a name: keep the input (and the caret) where it is
      Array.prototype.forEach.call($("grpRows").querySelectorAll("tr[data-g]"), function (tr) { var id = tr.getAttribute("data-g"), u = wellsOf(id); tr.children[3].textContent = u.n; tr.children[4].textContent = u.exps; });
      return;
    }
    $("grpCount").textContent = ids.length ? String(ids.length) : "";
    $("grpRows").innerHTML = ids.length ? ids.map(function (id) {
      var u = wellsOf(id);
      return '<tr data-g="' + esc(id) + '"><td class="nm"><span class="ic-sw" style="background:' + colorOf(id) + '"></span>' + esc(id) + "</td>" +
        '<td><input type="text" class="pp-in pp-name" data-gname="' + esc(id) + '" value="' + esc(gName(id)) + '" aria-label="' + esc(id) + ' name"></td>' +
        '<td><label class="lu-ctl"><input type="radio" name="ctrl" data-ctrl="' + esc(id) + '"' + (id === state.set.ctrl ? " checked" : "") + '> <span>' + (id === state.set.ctrl ? "control" : "") + "</span></label></td>" +
        '<td class="n">' + u.n + '</td><td class="n">' + u.exps + "</td>" +
        '<td><button type="button" class="ic-x" data-delg="' + esc(id) + '" aria-label="remove ' + esc(id) + '">×</button></td></tr>';
    }).join("") : '<tr><td colspan="6" class="ic-dim">No groups yet: choose GROUP and tap wells, or apply a common layout.</td></tr>';
  }
  function renderQC() {
    $("qcRows").innerHTML = res.plates.map(function (p, k) {
      var chk = [];
      if (p.flags.indexOf("noread") >= 0) chk.push(chip("missing", "Firefly or Renilla read missing"));
      if (p.flags.indexOf("noblank") >= 0) chk.push(chip("techcv", "no mock wells: nothing subtracted"));
      var sb = p.bgR > 0 && p.medR != null ? (p.medR + p.bgR) / p.bgR : null;
      if (sb != null && sb < res.th.renSB) chk.push(chip("renbg", "Renilla barely above background"));
      if (p.clipF != null || p.clipR != null) chk.push(chip("sat", "reads clipped at " + Math.round(p.clipF || p.clipR) + " RLU"));
      if (!chk.length) chk.push('<span class="ic-v ic-v-good">OK</span>');
      return '<tr><td class="nm">' + esc(p.name) + " <small>exp. " + esc(plateExp(state.plates[k], k)) + '</small></td><td class="n">' + (p.bgF != null ? Math.round(p.bgF) + (p.sdF ? " <small>± " + Math.round(p.sdF) + "</small>" : "") : "—") + '</td><td class="n">' + (p.bgR != null ? Math.round(p.bgR) + (p.sdR ? " <small>± " + Math.round(p.sdR) + "</small>" : "") : "—") +
        '</td><td class="n">' + (p.medR != null ? LM.fmt(Math.round(p.medR)) : "—") + '</td><td class="n">' + (sb != null ? LM.fmt(sb, 3) : "—") + "</td><td>" + chk.join(" ") + "</td></tr>";
    }).join("");
  }

  function summaryText() {
    var T = res.tests, nW = res.wells.filter(function (W) { return !W.ex; }).length;
    return res.groups.length + " groups · " + res.exps.length + " experiment" + (res.exps.length === 1 ? "" : "s") + " · " + nW + " wells · fold change vs " + gName(res.ctrl) +
      (T.design ? " (" + (T.design === "paired" ? "within each experiment" : "control mean, not paired") + ")" : "");
  }
  function renderResults() {
    var w = [];
    if (res.flags.indexOf("noctrl") >= 0) w.push(["bad", "The control group has no usable wells, so there is no fold change. Tick a control that has wells, or check its reads."]);
    if (res.flags.indexOf("noblank") >= 0) w.push(["warn", "No mock wells marked: nothing was subtracted. Without background subtraction, ratios of weak wells are pulled towards the background ratio. Mark the mock wells, or choose BACKGROUND: NONE to silence this."]);
    if (res.flags.indexOf("oneexp") >= 0) w.push(["warn", "All wells come from one experiment. The wells are technical replicates, so there is no test: repeat the transfection on other days (n ≥ 3), give each its experiment number, or set n IS THE NUMBER OF: WELLS to test the wells anyway (not independent; say so if you report it)."]);
    if (res.flags.indexOf("wellsmode") >= 0) w.push(["warn", "n is the number of wells. Wells from one transfection are not independent, so these p-values are too small; use them only for a first look."]);
    var rs = res.groups.filter(function (G) { return G.flags.indexOf("renshift") >= 0; });
    if (rs.length) w.push(["warn", "Renilla moves with treatment in " + rs.map(function (G) { return G.name + " (×" + fx(G.renRel, 2) + ")"; }).join(", ") + ". The ratio then carries that change too: a 2× drop in Renilla doubles the fold change. Look at the raw Firefly, or change the control plasmid."]);
    if (state.set.method === "reg" && res.units.some(function (U) { return U.flags.indexOf("regfew") >= 0; })) w.push(["info", "The robust slope needs at least 6 wells per group per experiment; where there were fewer, the mean ratio was used."]);
    var nb = res.wells.filter(function (W) { return !W.ex && W.flags.some(function (f) { return f === "renbg" || f === "sat" || f === "noratio"; }); });
    if (nb.length) w.push(["bad", nb.length + " well" + (nb.length > 1 ? "s are" : " is") + " saturated or has Renilla near background (" + nb.slice(0, 8).map(function (W) { return W.well + (state.plates.length > 1 ? " P" + (W.plate + 1) : ""); }).join(", ") + (nb.length > 8 ? ", …" : "") + "). Saturated wells are left out of the ratio; a well near background is kept but its ratio is unreliable — tap it below to exclude."]);
    $("warnings").innerHTML = w.map(function (q) { return '<li class="lu-w-' + q[0] + '">' + esc(q[1]) + "</li>"; }).join("");
    $("summary").textContent = summaryText();
    $("chart").innerHTML = chartSvg({}) + chartCaption();
    var T = res.tests, vsC = {};
    if (state.set.cmp !== "all") T.pairs.forEach(function (q) { vsC[q.a] = q; });
    $("pHead").textContent = state.set.cmp === "all" ? "P (SEE BELOW)" : T.holm ? "P VS CONTROL (HOLM)" : "P VS CONTROL";
    $("resRows").innerHTML = res.groups.map(function (G) {
      var q = vsC[G.id], fl = G.flags.map(function (c) { return chip(c, groupFlagText(G, c)); }).join("");
      var p = q ? q.pAdj : NaN;
      return "<tr><td class=\"ic-name\"><span class=\"ic-sw\" style=\"background:" + colorOf(G.id) + '"></span>' + esc(G.name) + (G.isCtrl ? " <small>control</small>" : "") + "</td>" +
        '<td class="n">' + G.n + (state.set.n === "wells" ? " <small>wells</small>" : "") + "</td>" +
        '<td class="n"><b>' + fx(G.geo) + "</b></td>" +
        '<td class="n">' + (G.isCtrl && state.set.n !== "wells" && T.design === "paired" ? "<small>reference</small>" : G.ci ? fx(G.ci[0]) + "–" + fx(G.ci[1]) : "—") + "</td>" +
        '<td class="n">' + (G.mean != null ? fx(G.mean) + (G.sd != null ? " ± " + fx(G.sd, 2) : "") : "—") + "</td>" +
        '<td class="n">' + (G.isCtrl ? "1" : G.renRel != null ? "×" + fx(G.renRel, 2) : "—") + "</td>" +
        '<td class="n">' + (q ? D.fmtP(p) + ' <small>' + D.stars(p) + "</small>" : "—") + "</td>" +
        '<td class="ic-flags">' + (fl || '<span class="ic-dim">—</span>') + "</td></tr>";
    }).join("");
    renderTest();
    renderUnits();
  }
  function testWhy() {
    var T = res.tests, k = T.k, out = [];
    if (T.why.indexOf("need2") >= 0) return ["Mark at least two groups with wells, one of them the control, to compare."];
    var design = T.design === "paired" ? "Every experiment has the control, so each fold change is taken within its own experiment and the comparison is paired (this removes the day-to-day shift that all groups share)." :
      "Not every experiment has the control, so groups are compared as independent samples.";
    if (state.set.n === "wells") design = "n is the number of wells, so wells are compared as independent samples (they are not, strictly).";
    out.push(design);
    if (T.family === "param") out.push("Ratios are multiplicative, so the tests run on log₂ values; the fold changes are geometric means." + (state.set.test === "auto" ? " AUTO chose this because rank-based tests need about 6 per group to show anything." : ""));
    else out.push((state.set.test === "auto" ? "AUTO chose a rank-based test: there are at least 6 values per group and a clear outlier on the log scale. " : "Rank-based tests, as chosen. ") + (T.minP > 0.05 ? "With n = " + T.minN + " the smallest p-value a rank test can give is " + D.fmtP(T.minP) + ", so nothing can reach p < 0.05: switch to t / ANOVA ON LOG or add experiments." : ""));
    if (k >= 3) out.push("With " + k + " groups the overall test comes first, then each comparison" + (T.holm ? " with Holm's correction for multiple comparisons." : "."));
    if (T.why.indexOf("n1") >= 0) out.push("At least one group has fewer than 2 values, so it can't be tested.");
    return out;
  }
  function renderTest() {
    var T = res.tests, h = "";
    if (T.kind) {
      h += '<div class="presets-k">TEST</div><p class="ic-big"><b>' + esc(TEST_NAME[T.kind]) + "</b>";
      if (T.omnibus) {
        var o = T.omnibus;
        h += " — " + (o.F != null ? "F(" + fx(o.df1, 3) + ", " + fx(o.df2, 3) + ") = " + fx(o.F, 3) : o.H != null ? "H(" + o.df + ") = " + fx(o.H, 3) : "χ²(" + o.df + ") = " + fx(o.Q, 3)) + ", " + pTxt(o.p);
      }
      h += "</p>";
    }
    h += "<ul class=\"lu-why\">" + testWhy().map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";
    $("testBox").innerHTML = h;
    var any = T.pairs.length > 0;
    $("pairWrap").hidden = !any;
    $("padjHead").textContent = T.holm ? "P (HOLM)" : "P";
    $("pairRows").innerHTML = T.pairs.map(function (q) {
      return "<tr><td>" + esc(gName(q.a)) + " <small>vs</small> " + esc(gName(q.b)) + '</td><td class="n">' + (q.ratio ? fx(q.ratio) + "×" : "—") + "</td><td>" + (q.test ? esc(PAIR_NAME[q.test]) : '<span class="ic-dim">n &lt; 2</span>') +
        '</td><td class="n">' + q.n + '</td><td class="n">' + D.fmtP(q.p) + '</td><td class="n"><b>' + D.fmtP(q.pAdj) + "</b> <small>" + D.stars(q.pAdj) + "</small></td></tr>";
    }).join("");
  }
  function renderUnits() {
    $("valHead").textContent = state.set.method === "reg" ? "VALUE (SLOPE / RATIO)" : "MEAN RATIO";
    var multi = state.plates.length > 1;
    $("unitRows").innerHTML = res.units.map(function (U) {
      var chips = U.wells.slice().sort(function (a, b) { return a.plate - b.plate || E.wellOrder(a.well, b.well); }).map(function (W) {
        var bad = W.flags.filter(function (f) { return f !== "down"; });
        var t = W.well + (multi ? " (plate " + (W.plate + 1) + ")" : "") + ": Firefly " + (W.F != null ? Math.round(W.F) : "—") + ", Renilla " + (W.R != null ? Math.round(W.R) : "—") + (bad.length ? " · " + bad.map(function (c) { return FLAG[c][1]; }).join(", ") : "") + (W.ex ? " · excluded (tap to use)" : " · tap to exclude");
        return '<button type="button" class="qp-chip' + (W.ex ? " is-ex" : "") + (bad.length && !W.ex ? " is-flag" : "") + '" data-pl="' + W.plate + '" data-w="' + W.well + '" title="' + esc(t) + '">' + esc(W.well) + " <small>" + esc(ratioFmt(W.ratio)) + "</small></button>";
      }).join("");
      var fl = U.flags.map(function (c) { return chip(c, c === "techcv" ? "CV " + Math.round(U.cv) + "%" : null); }).join("");
      return "<tr><td>" + esc(U.exp) + '</td><td class="ic-name"><span class="ic-sw" style="background:' + colorOf(U.g) + '"></span>' + esc(gName(U.g)) + '</td><td class="qp-chips">' + chips + '</td><td class="n">' + (U.value != null ? fx(U.value) + (U.fit ? " <small>slope</small>" : "") : "—") +
        '</td><td class="n">' + (isFinite(U.cv) ? Math.round(U.cv) : "—") + '</td><td class="n">' + fx(U.fc) + "</td><td class=\"ic-flags\">" + fl + "</td></tr>";
    }).join("");
  }

  // ---------------------------------------------------------------- dot plot
  function markerPath(shape, x, y, r) {
    var f = function (v) { return v.toFixed(1); };
    if (shape === "square") return "M" + f(x - r * .85) + " " + f(y - r * .85) + "h" + f(r * 1.7) + "v" + f(r * 1.7) + "h" + f(-r * 1.7) + "Z";
    if (shape === "triUp") return "M" + f(x) + " " + f(y - r * 1.1) + "L" + f(x + r) + " " + f(y + r * .8) + "L" + f(x - r) + " " + f(y + r * .8) + "Z";
    if (shape === "triDown") return "M" + f(x) + " " + f(y + r * 1.1) + "L" + f(x + r) + " " + f(y - r * .8) + "L" + f(x - r) + " " + f(y - r * .8) + "Z";
    if (shape === "diamond") return "M" + f(x) + " " + f(y - r * 1.2) + "L" + f(x + r) + " " + f(y) + "L" + f(x) + " " + f(y + r * 1.2) + "L" + f(x - r) + " " + f(y) + "Z";
    if (shape === "hex") { var p = ""; for (var i = 0; i < 6; i++) { var a = Math.PI / 3 * i; p += (i ? "L" : "M") + f(x + r * Math.cos(a)) + " " + f(y + r * Math.sin(a)); } return p + "Z"; }
    return "M" + f(x - r) + " " + f(y) + "a" + r + " " + r + " 0 1 0 " + f(2 * r) + " 0a" + r + " " + r + " 0 1 0 " + f(-2 * r) + " 0";
  }
  function niceLin(max) {
    var raw = max / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).filter(function (s) { return s >= raw; })[0];
    var t = []; for (var v = 0; v <= max + st * 1e-9; v += st) t.push(v);
    if (t[t.length - 1] < max) t.push(t[t.length - 1] + st);
    return t;
  }
  function tickLab(v) {
    if (v >= 1 || v === 0) return LM.fmtPlain(v, 4);
    var inv = 1 / v; return Math.abs(inv - Math.round(inv)) < 1e-6 ? "1/" + Math.round(inv) : LM.fmtPlain(v, 2);
  }
  function wrapName(s, max) {
    var words = String(s).split(/\s+/), lines = [""];
    words.forEach(function (w) { var l = lines[lines.length - 1]; if ((l + " " + w).trim().length > max && l) lines.push(w); else lines[lines.length - 1] = (l + " " + w).trim(); });
    if (lines.length > 3) { lines = lines.slice(0, 3); lines[2] = lines[2].slice(0, max - 1) + "…"; }
    return lines;
  }
  function chartSvg(opts) {
    var G = res.groups.filter(function (g) { return g.n > 0 || g.units.length; });
    var W = 760, H = 380, k = Math.max(1, G.length);
    var maxL = Math.max(10, Math.min(18, Math.floor(640 / k / 7)));
    var nLines = Math.max(1, Math.max.apply(null, G.map(function (g) { return wrapName(g.name, maxL).length; }).concat([1])));
    var m = { l: 80, r: 14, t: 30, b: 26 + 14 * nLines };
    var log = state.chart.scale !== "lin", dots = state.chart.dots === "1", wellsN = state.set.n === "wells";
    var vals = [1];
    G.forEach(function (g) {
      g.units.forEach(function (U) { if (U.fc > 0) vals.push(U.fc); if (dots) U.wellFc.forEach(function (v, i) { if (v > 0 && !U.wells[i].ex) vals.push(v); }); });
      if (g.ci) vals.push(g.ci[0], g.ci[1]);
    });
    vals = vals.filter(function (v) { return v > 0 && isFinite(v); });
    var y0, y1, ticks = [];
    if (log) {
      var lo = Math.floor(Math.log2(Math.min.apply(null, vals)) - 0.15), hi = Math.ceil(Math.log2(Math.max.apply(null, vals)) + 0.15);
      if (hi - lo < 2) { lo -= 1; hi += 1; }
      y0 = lo; y1 = hi;
      var step = Math.max(1, Math.ceil((hi - lo) / 8));
      for (var e = lo; e <= hi; e += step) ticks.push(Math.pow(2, e));
    } else {
      ticks = niceLin(Math.max.apply(null, vals) * 1.05); y0 = 0; y1 = ticks[ticks.length - 1];
    }
    var pw = W - m.l - m.r, ph = H - m.t - m.b, band = pw / k;
    var Y = function (v) { var t = log ? (Math.log2(v) - y0) / (y1 - y0) : (v - y0) / (y1 - y0); return m.t + (1 - Math.max(0, Math.min(1, t))) * ph; };
    var Xc = function (i) { return m.l + band * (i + 0.5); };
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Fold change by group">';
    if (opts.forExport) s += '<rect width="' + W + '" height="' + H + '" fill="#fff"/><style>text{font-family:Helvetica,Arial,sans-serif;font-size:12px;fill:#4A5655}.lg{fill:#1B2224}</style>';
    ticks.forEach(function (t) { var y = Y(t); s += '<path class="g" d="M' + m.l + " " + y.toFixed(1) + "H" + (W - m.r) + '" stroke="#E8E4D8"/><text x="' + (m.l - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + esc(tickLab(t)) + "</text>"; });
    s += '<path class="h50" d="M' + m.l + " " + Y(1).toFixed(1) + "H" + (W - m.r) + '" stroke="#8A918C" stroke-dasharray="4 3"/>';
    s += '<path class="ax" d="M' + m.l + " " + m.t + "V" + (m.t + ph) + "H" + (W - m.r) + '" stroke="#1B2224" stroke-width="1.2" fill="none"/>';
    s += '<text x="16" y="' + (m.t + ph / 2) + '" transform="rotate(-90 16 ' + (m.t + ph / 2) + ')" text-anchor="middle" class="lg">Fold change vs control' + (log ? " (log₂ axis)" : "") + "</text>";
    var exps = res.exps, vsC = {};
    if (state.set.cmp !== "all") res.tests.pairs.forEach(function (q) { vsC[q.a] = q; });
    G.forEach(function (g, i) {
      var cx = Xc(i), col = colorOf(g.id), hw = Math.min(band * 0.3, 34);
      // technical wells (behind)
      if (dots) g.units.forEach(function (U) {
        U.wellFc.forEach(function (v, j) {
          var Wl = U.wells[j]; if (!(v > 0) || Wl.ex) return;
          var jit = ((j * 37 + exps.indexOf(U.exp) * 17) % 11 - 5) / 5 * hw * 0.9;
          s += '<circle cx="' + (cx + jit).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="2.6" fill="#fff" stroke="#A9ADA3" stroke-width="1"><title>' + esc(g.name + " · exp. " + U.exp + " · " + Wl.well + ": " + fx(v)) + "</title></circle>";
        });
      });
      // CI and geometric mean
      if (g.ci) s += '<path d="M' + cx.toFixed(1) + " " + Y(g.ci[0]).toFixed(1) + "V" + Y(g.ci[1]).toFixed(1) + "M" + (cx - 6).toFixed(1) + " " + Y(g.ci[0]).toFixed(1) + "h12M" + (cx - 6).toFixed(1) + " " + Y(g.ci[1]).toFixed(1) + 'h12" stroke="#1B2224" stroke-width="1.4" fill="none"/>';
      if (g.geo > 0) s += '<path d="M' + (cx - hw).toFixed(1) + " " + Y(g.geo).toFixed(1) + "h" + (2 * hw).toFixed(1) + '" stroke="#1B2224" stroke-width="2.4" stroke-linecap="round"><title>' + esc(g.name + ": geometric mean " + fx(g.geo) + (g.ci ? " (95% CI " + fx(g.ci[0]) + "–" + fx(g.ci[1]) + ")" : "")) + "</title></path>";
      // experiments
      if (!wellsN) g.units.forEach(function (U) {
        if (!(U.fc > 0)) return;
        var ei = exps.indexOf(U.exp), off = exps.length > 1 ? (ei / (exps.length - 1) - 0.5) * hw * 0.9 : 0;
        s += '<path d="' + markerPath(SHAPE[ei % SHAPE.length], cx + off, Y(U.fc), 5.5) + '" fill="' + col + '" stroke="#fff" stroke-width="1.6"><title>' + esc(g.name + " · experiment " + U.exp + ": " + fx(U.fc) + "-fold") + "</title></path>";
      });
      var q = vsC[g.id];
      if (q && isFinite(q.pAdj)) {
        var top = Math.min.apply(null, [Y(g.geo || 1)].concat(g.units.map(function (U) { return U.fc > 0 ? Y(U.fc) : 1e9; })).concat(g.ci ? [Y(g.ci[1])] : []));
        s += '<text x="' + cx.toFixed(1) + '" y="' + Math.max(12, top - 9).toFixed(1) + '" text-anchor="middle" class="lg">' + esc(D.stars(q.pAdj)) + "</text>";
      }
      wrapName(g.name, maxL).forEach(function (ln, li) { s += '<text x="' + cx.toFixed(1) + '" y="' + (m.t + ph + 18 + li * 14) + '" text-anchor="middle" class="lg">' + esc(ln) + "</text>"; });
    });
    // legend
    var lx = m.l + 4;
    if (!wellsN) exps.slice(0, 6).forEach(function (e, i) { s += '<path d="' + markerPath(SHAPE[i], lx + 5, 14, 4.5) + '" fill="#4A5655"/><text x="' + (lx + 13) + '" y="18">exp. ' + esc(e) + "</text>"; lx += 26 + 7 * ("exp. " + e).length; });
    if (dots) { s += '<circle cx="' + (lx + 5) + '" cy="14" r="2.6" fill="#fff" stroke="#A9ADA3"/><text x="' + (lx + 13) + '" y="18">wells</text>'; lx += 56; }
    s += '<path d="M' + lx + " 14h14" + '" stroke="#1B2224" stroke-width="2.4"/><text x="' + (lx + 20) + '" y="18">geometric mean ± 95% CI</text>';
    return s + "</svg>";
  }
  function chartCaption() {
    var T = res.tests;
    var t = state.set.n === "wells" ? "Each open dot is a well (n = wells, not independent)." : "Each filled marker is one experiment (its shape says which); open dots are the wells behind it.";
    if (T.kind && state.set.cmp !== "all") t += " Stars: " + TEST_NAME[T.kind].replace(/ on log.*$/, "") + (T.holm ? ", Holm-corrected" : "") + " vs control: * p < 0.05, ** < 0.01, *** < 0.001, ns not significant.";
    return "<figcaption><span class=\"lu-cap\">" + esc(t) + "</span></figcaption>";
  }

  // ---------------------------------------------------------------- methods, meta, exports
  function methodsText() {
    var m = state.meta, s = state.set, T = res.tests, th = res.th, parts = [];
    var cells = m.cells ? m.cells + " cells" : "Cells";
    parts.push(cells + " were co-transfected with " + (m.fluc ? "a Firefly luciferase reporter (" + m.fluc + ")" : "a Firefly luciferase reporter") + " and " + (m.rluc ? "a Renilla luciferase control plasmid (" + m.rluc + ")" : "a Renilla luciferase control plasmid") + (m.tx ? " (" + m.tx + ")" : "") + (m.time ? "; " + m.time : "") + ".");
    parts.push("Firefly and Renilla luminescence were measured sequentially in the same wells" + (m.kit ? " (" + m.kit + ")" : "") + ".");
    if (s.bg === "blank") parts.push("For each plate, the mean signal of mock-transfected wells was subtracted from each channel.");
    parts.push("For each well the background-corrected Firefly signal was divided by the Renilla signal. " + (s.method === "reg" ? "Within each experiment, the normalized activity of each condition was the slope of a robust errors-in-variables regression of Firefly on Renilla through the origin (Tukey biweight, c = 4.685, both channels scaled by their median; Repele & Manu, 2019) when at least 6 wells were available, otherwise the mean ratio." : "Within each experiment, the ratios of the technical replicate wells of each condition were averaged."));
    parts.push("Fold change was calculated relative to " + gName(res.ctrl) + (T.design === "paired" ? " within the same experiment" : "") + " and is reported as the geometric mean with 95% confidence interval of " + (s.n === "wells" ? "the individual wells (technical replicates; not independent)" : "n = " + res.exps.length + " independent experiment" + (res.exps.length === 1 ? "" : "s")) + ".");
    var ex = []; state.plates.forEach(function (pl) { Object.keys(pl.ex).forEach(function (w) { ex.push(w); }); });
    var nf = res.wells.filter(function (W) { return W.flags.indexOf("sat") >= 0; }).length;
    parts.push("Wells with Renilla below " + th.renSB + "× the mock signal or below " + th.renRel + "% of the plate median, saturated wells" + (limitVal() ? " (≥ " + th.satPct + "% of the " + LM.fmt(limitVal()) + " RLU detector limit)" : "") + " and replicate wells whose ratio differed more than " + th.outFold + "-fold from the median of their replicates were flagged" + (ex.length ? "; " + ex.length + " well" + (ex.length > 1 ? "s were" : " was") + " excluded" : "; no wells were excluded") + (nf ? " and saturated wells were not used" : "") + ".");
    if (T.kind) {
      var tn = TEST_NAME[T.kind];
      var tail = T.pairs.length ? (T.k >= 3 ? ", followed by " + (state.set.cmp === "all" ? "pairwise" : "comparisons of each group with the control") + " by " + (PAIR_NAME[T.pairs[0].test] || "the corresponding two-group test") + (T.holm ? " with Holm correction" : "") : "") : "";
      parts.push("Groups were compared by " + tn + tail + "; p < 0.05 was considered significant.");
    }
    parts.push("Analysis: labmate.tools Dual-Luciferase Reporter Analyzer (" + D.ALGO + ").");
    return parts.join(" ");
  }
  function renderMeta() {
    $("methods").textContent = methodsText();
    $("algo").textContent = "Algorithm " + D.ALGO + " · thresholds: " + Object.keys(D.TH).map(function (k) { return k + " " + res.th[k]; }).join(", ") + " · all computation in this browser.";
  }
  function csvCell(v) { var s = v == null ? "" : typeof v === "number" ? (isFinite(v) ? String(+v.toPrecision(8)) : "") : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function tableRows() {
    var vsC = {}; res.tests.pairs.forEach(function (q) { if (state.set.cmp !== "all") vsC[q.a] = q; });
    var rows = [["group", "control", "n", "n_unit", "fold_change_geomean", "ci95_low", "ci95_high", "fold_change_mean", "fold_change_sd", "renilla_vs_control", "test", "p", "p_holm", "flags"]];
    res.groups.forEach(function (G) {
      var q = vsC[G.id];
      rows.push([G.name, G.isCtrl ? "yes" : "", G.n, state.set.n === "wells" ? "wells" : "experiments", G.geo, G.ci ? G.ci[0] : null, G.ci ? G.ci[1] : null, G.mean, G.sd, G.isCtrl ? 1 : G.renRel, q ? q.test : "", q ? q.p : null, q ? q.pAdj : null,
        G.flags.map(function (c) { return groupFlagText(G, c) || FLAG[c][1]; }).join("; ")]);
    });
    if (state.set.cmp === "all") {
      rows.push([]); rows.push(["comparison", "", "n", "", "ratio", "", "", "", "", "", "test", "p", "p_holm", ""]);
      res.tests.pairs.forEach(function (q) { rows.push([gName(q.a) + " vs " + gName(q.b), "", q.n, "", q.ratio, "", "", "", "", "", q.test || "", q.p, q.pAdj, ""]); });
    }
    if (res.tests.omnibus) { rows.push([]); rows.push(["overall test", TEST_NAME[res.tests.kind], "", "", "", "", "", "", "", "", "", res.tests.omnibus.p, "", ""]); }
    return rows;
  }
  function wellRows() {
    var rows = [["plate", "well", "experiment", "group", "fluc_rlu", "rluc_rlu", "fluc_minus_mock", "rluc_minus_mock", "ratio", "experiment_value", "fold_change_well", "fold_change_experiment", "excluded", "flags"]];
    res.units.forEach(function (U) {
      U.wells.forEach(function (W, i) {
        rows.push([W.plate + 1, W.well, U.exp, gName(U.g), W.F, W.R, W.Fn, W.Rn, W.ratio, U.value, U.wellFc[i], U.fc, W.ex ? "yes" : "", W.flags.map(function (c) { return FLAG[c] ? FLAG[c][1] : c; }).join("; ")]);
      });
    });
    return rows;
  }
  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function stem() { var d = new Date(); return "dual-luciferase_" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
  function csvBlob(rows) { return new Blob(["﻿" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }); }
  function record() {
    return { tool: "labmate.tools/luciferase", algo: D.ALGO, saved: new Date().toISOString(),
      state: { plates: state.plates, groups: state.groups, order: state.order, set: state.set, meta: state.meta, chart: state.chart },
      results: res ? res.groups.map(function (G) { return { group: G.name, n: G.n, foldChange: G.geo, ci95: G.ci }; }) : null };
  }
  function openRecord(r, name) {
    if (!r || r.tool !== "labmate.tools/luciferase" || !r.state || !Array.isArray(r.state.plates)) { lastMsgs = [{ ok: false, t: name + ": not a record from this tool." }]; return; }
    var f = fresh();
    state = Object.assign(f, { plates: r.state.plates, groups: r.state.groups || {}, order: r.state.order || [], set: Object.assign(f.set, r.state.set || {}), meta: Object.assign(f.meta, r.state.meta || {}), chart: Object.assign(f.chart, r.state.chart || {}) });
    state.plates.forEach(function (pl) { pl.wells = pl.wells || {}; pl.ex = pl.ex || {}; pl.reads = pl.reads || []; });
    var check = "";
    if (r.results) {
      var now = analyse(), diff = r.results.filter(function (g) { var G = now.groups.filter(function (x) { return x.name === g.group; })[0]; return G && g.foldChange && Math.abs(G.geo / g.foldChange - 1) > 1e-6; });
      check = diff.length ? " The saved fold changes differ from today's calculation for " + diff.length + " group(s)." : " Fold changes match the saved ones.";
    }
    lastMsgs = [{ ok: true, t: name + ": record from " + String(r.saved || "").slice(0, 10) + " opened." + check }];
  }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function segOn(id, fn) { $(id).addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (b) { fn(b.getAttribute("data-v")); render(); } }); }
  function touched() { if (state.example) state.example = false; }
  on("fileIn", "change", function (e) { var fs = Array.prototype.slice.call(e.target.files || []); e.target.value = ""; fs.reduce(function (p, f) { return p.then(function () { return readFile(f); }); }, Promise.resolve()); });
  var drop = $("drop");
  ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { var fs = Array.prototype.slice.call(e.dataTransfer.files || []); fs.reduce(function (p, f) { return p.then(function () { return readFile(f); }); }, Promise.resolve()); });
  on("example", "click", loadExample);
  on("pasteUse", "click", usePaste);
  on("clear", "click", function () { var c = state.chart; state = fresh(); state.chart = c; lastMsgs = null; render(); });
  on("plateTabs", "click", function (e) {
    var t = e.target.closest("[data-tab]");
    if (t) { state.cur = +t.getAttribute("data-tab"); render(); return; }
    if (e.target.closest("#addPlate")) {
      var np = newPlate(); np.wells = JSON.parse(JSON.stringify(P().wells)); np.exp = String(state.plates.length + 1);
      Object.keys(np.wells).forEach(function (w) { delete np.wells[w].b; });
      state.plates.push(np); state.cur = state.plates.length - 1; touched(); render(); return;
    }
    if (e.target.closest("#delPlate") && state.plates.length > 1) { state.plates.splice(state.cur, 1); state.cur = Math.max(0, state.cur - 1); touched(); render(); }
  });
  on("fSel", "change", function () { P().f = +$("fSel").value; touched(); render(); });
  on("rSel", "change", function () { P().r = +$("rSel").value; touched(); render(); });
  on("expIn", "input", function () { P().exp = $("expIn").value.trim(); touched(); render(); });
  segOn("brushSeg", function (v) { state.brush = v; });
  segOn("viewSeg", function (v) { state.view = v; });
  segOn("bgSeg", function (v) { state.set.bg = v; touched(); });
  segOn("methodSeg", function (v) { state.set.method = v; touched(); });
  segOn("nSeg", function (v) { state.set.n = v; touched(); });
  segOn("testSeg", function (v) { state.set.test = v; touched(); });
  segOn("cmpSeg", function (v) { state.set.cmp = v; touched(); });
  segOn("scaleSeg", function (v) { state.chart.scale = v; });
  segOn("dotsSeg", function (v) { state.chart.dots = v; });
  on("gidSel", "change", function () { state.gid = $("gidSel").value; if (!state.gid) state.gid = newGroup(); state.brush = "grp"; render(); });
  on("bSel", "change", function () { state.bexp = $("bSel").value; render(); });
  on("plate", "click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-w")) paint(b.getAttribute("data-w"));
    else if (b.hasAttribute("data-row")) paintLine("row", +b.getAttribute("data-row"));
    else if (b.hasAttribute("data-col")) paintLine("col", +b.getAttribute("data-col"));
    else return;
    touched(); render();
  });
  on("presetSel", "change", function () { state.preset = $("presetSel").value; save(); });
  on("presetUse", "click", function () {
    var pl = P(); pl.wells = D.preset(state.preset); pl.ex = {};
    var need = {}; Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "grp") need[pl.wells[w].g] = 1; });
    Object.keys(need).sort(function (a, b) { return +a.slice(1) - +b.slice(1); }).forEach(function (g) { newGroup(g); });
    touched(); render();
  });
  on("copyLayout", "click", function () {
    var src = P();
    state.plates.forEach(function (pl, k) { if (k !== state.cur) { pl.wells = JSON.parse(JSON.stringify(src.wells)); } });
    lastMsgs = [{ ok: true, t: "Plate map copied to all " + state.plates.length + " plates." }]; touched(); render();
  });
  on("addGrp", "click", function () { state.gid = newGroup(); state.brush = "grp"; render(); });
  on("namesOpen", "click", function () { $("namesBox").hidden = !$("namesBox").hidden; });
  on("namesUse", "click", function () {
    var lines = $("namesText").value.split(/\r?\n/).map(function (s) { return s.split(/\t/)[0].trim(); }).filter(Boolean);
    lines.forEach(function (nm, i) { var id = "G" + (i + 1); if (!state.groups[id]) newGroup(id); state.groups[id].name = nm; });
    $("namesBox").hidden = true; touched(); render();
  });
  on("grpRows", "input", function (e) { var t = e.target; if (t.hasAttribute("data-gname")) { state.groups[t.getAttribute("data-gname")].name = t.value; touched(); render(); } });
  on("grpRows", "change", function (e) { var t = e.target; if (t.hasAttribute("data-ctrl")) { state.set.ctrl = t.getAttribute("data-ctrl"); touched(); render(); } });
  on("grpRows", "click", function (e) {
    var b = e.target.closest("[data-delg]"); if (!b) return;
    var id = b.getAttribute("data-delg");
    state.plates.forEach(function (pl) { Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "grp" && pl.wells[w].g === id) delete pl.wells[w]; }); });
    delete state.groups[id]; if (state.gid === id) state.gid = ""; touched(); render();
  });
  on("limitIn", "input", function () { state.set.limit = $("limitIn").value; touched(); render(); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (inp) { inp.addEventListener("input", function () { state.set.th[inp.getAttribute("data-th")] = inp.value; touched(); render(); }); });
  on("thReset", "click", function () { state.set.th = thDefaults(); render(); });
  on("unitRows", "click", function (e) {
    var b = e.target.closest("[data-w]"); if (!b) return;
    var pl = state.plates[+b.getAttribute("data-pl")], w = b.getAttribute("data-w");
    if (pl.ex[w]) delete pl.ex[w]; else pl.ex[w] = 1;
    touched(); render();
  });
  [["mCells", "cells"], ["mFluc", "fluc"], ["mRluc", "rluc"], ["mTx", "tx"], ["mTime", "time"], ["mKit", "kit"], ["mOp", "op"], ["mNotes", "notes"]].forEach(function (q) { on(q[0], "input", function () { state.meta[q[1]] = $(q[0]).value; if (res) renderMeta(); save(); }); });
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 1600); }
  on("copy", "click", function () { if (res) LM.copy(tableRows().map(function (r) { return r.map(function (v) { return typeof v === "number" ? (isFinite(v) ? String(+v.toPrecision(6)) : "") : v == null ? "" : String(v); }).join("\t"); }).join("\n"), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); });
  on("copyMethods", "click", function () { if (res) LM.copy(methodsText(), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); });
  on("csv", "click", function () { if (res) download(stem() + "_results.csv", csvBlob(tableRows())); });
  on("csvWells", "click", function () { if (res) download(stem() + "_wells.csv", csvBlob(wellRows())); });
  on("svg", "click", function () { if (res) download(stem() + "_dotplot.svg", new Blob([chartSvg({ forExport: true })], { type: "image/svg+xml" })); });
  on("png", "click", function () {
    if (!res) return;
    var svg = chartSvg({ forExport: true }), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = 760 * 3; c.height = 380 * 3;
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { download(stem() + "_dotplot.png", b); });
    };
    img.src = url;
  });
  on("toPlot", "click", function () {
    if (!res || !window.LMH) return;
    var seen = {}, dup = {}, rows = [];
    res.groups.forEach(function (G) { if (seen[G.name]) dup[G.name] = 1; seen[G.name] = 1; });
    var nm = function (id) { var n = gName(id); return dup[n] ? n + " (" + id + ")" : n; };
    res.units.forEach(function (U) {
      if (state.set.method === "reg") { if (U.fc > 0) rows.push([nm(U.g), U.fc, U.exp]); return; } // the slope has no value per well
      U.wells.forEach(function (W, i) { if (!W.ex && U.wellFc[i] > 0) rows.push([nm(U.g), U.wellFc[i], U.exp]); });
    });
    if (!rows.length) return;
    window.LMH.send("superplot", { from: "Dual-Luciferase Analyzer", ylab: "Fold change vs " + gName(res.ctrl), value: "well", rep: "independent experiment", ctrl: nm(res.ctrl), log: true, rows: rows,
      note: "Fold change against the control of the same experiment, on a log scale as in 5.8." }, "../superplot/");
  });
  on("print", "click", function () { window.print(); });
  on("json", "click", function () { if (res) download(stem() + ".luciferase.json", new Blob([JSON.stringify(record(), null, 1)], { type: "application/json" })); });

  // test hook
  if (window.LMT_DL_TEST) window.LMT_DL_TEST.api = { res: function () { return res; }, state: function () { return state; }, render: render, methods: methodsText, tableRows: tableRows, wellRows: wellRows, chartSvg: function () { return chartSvg({ forExport: true }); }, record: record };

  // first visit: the example
  if (firstVisit) loadExample();
  else render();
})();
