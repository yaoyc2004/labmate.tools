// labmate.tools — 5.7 Dose-Response & IC50 Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, E = window.LME, I = window.LMI;
  var KEY = "labmate.ic50.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  // categorical colours (validated: dataviz palette, light surface) + a marker shape per slot
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  var SHAPE = ["circle", "square", "triUp", "diamond", "triDown", "hex", "triLeft", "pent"];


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
    state.compounds[id] = { name: name || "Compound " + id.replace(/^C/, ""), top: "", fold: "3", list: "", fit: "" };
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
    lastMsgs = [{ ok: true, en: name + ": " + (p.instrument || "plate data") + " — " + n + (n === 1 ? " plate, " : " plates, ") + vals + " wells with values" }];
    if (!cpdIds().some(function (id) { return LM.parse(state.compounds[id].top) > 0 || state.compounds[id].list; }))
      lastMsgs.push({ ok: false, en: "Now type each compound's top concentration in step 2." });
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
      noplate: ["No 8×12 plate or well list was found.", ""],
      xls: ["Old Excel .xls format — open it in Excel and save as .xlsx or .csv.", ""],
      zipother: ["Zip file not recognised. Open the exported plate (.csv, .txt or .xlsx).", ""],
      zip: ["This browser can't open .xlsx files — save the export as CSV or text.", ""],
      badzip: ["Not a readable .xlsx file.", ""],
      nosheet: ["No worksheet found in this .xlsx file.", ""],
      short: ["The table needs a header row and at least two rows of numbers.", ""],
      nodata: ["No concentration + value pairs were found in the table.", ""]
    }[m] || [m, m];
    return { ok: false, en: (name ? name + ": " : "") + map[0] };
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
      takeParsed(E.readText(t), "Pasted readings");
      $("pasteText").value = ""; $("pasteBox").open = false;
    } catch (e) { lastMsgs = [errMsg(e, "Pasted readings")]; }
    render();
  }
  function useTable() {
    var t = $("tableText").value;
    if (!t.trim()) return;
    var r = I.parseTable(t);
    if (r.error) { lastMsgs = [errMsg(new Error(r.error), "Pasted table")]; render(); return; }
    if (state.example) { var u = state.set.unit; state = fresh(); state.set.unit = u; }
    var k = state.tables.length + 1;
    state.tables.push({ name: "Table " + k, cpds: r.cpds });
    r.cpds.forEach(function (c) { state.compounds["T" + k + ":" + c.name] = { name: c.name, table: k, top: "", fold: "", list: "", fit: "" }; });
    state.example = false; sel = null;
    lastMsgs = [{ ok: true, en: "Table " + k + ": " + r.cpds.length + " compound(s), " + r.cpds.reduce(function (a, c) { return a + c.pts.length; }, 0) + " values" }];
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
    }).catch(function () { lastMsgs = [{ ok: false, en: "The example file could not be loaded." }]; render(); });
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
      if (!wellsOfCpd(id).n && !c.top && !c.list && /^Compound /.test(c.name)) delete state.compounds[id];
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
  function plateName(k) { return "Plate " + (k + 1); }

  // ---------------------------------------------------------------- formatting
  function fc(x, sig) { return x == null || !isFinite(x) ? "—" : LM.fmt(x, sig || 3); }
  function f1(x) { return x == null || !isFinite(x) ? "—" : (Math.round(x * 10) / 10).toFixed(1); }
  function rawFmt(v) { if (v == null || !isFinite(v)) return ""; var a = Math.abs(v); return a >= 1000 ? String(Math.round(v)) : a >= 10 ? v.toFixed(1) : v.toFixed(3); }
  function unit() { return state.set.unit || ""; }
  function normd() { return state.set.norm !== "raw"; }
  function ciTxt(ci) { return ci ? fc(ci[0]) + "–" + fc(ci[1]) : "—"; }
  var VERDICT = {
    good: ["RELIABLE", "", "ic-v-good"], caution: ["USE WITH CAUTION", "", "ic-v-warn"], poor: ["NOT RELIABLE", "", "ic-v-bad"],
    inactive: ["INACTIVE", "", "ic-v-off"], nofit: ["NO FIT", "", "ic-v-bad"]
  };
  function verdictHtml(v) { var q = VERDICT[v] || VERDICT.nofit; return '<span class="ic-v ' + q[2] + '">' + q[0] + "</span>"; }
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
    if (o.abs.x == null) return o.absSide === "notreached" ? "not reached" : "—";
    if (o.abs.x > o.xmax * (1 + 1e-9)) return "> " + fc(o.xmax);
    if (o.abs.x < o.xmin * (1 - 1e-9)) return "< " + fc(o.xmin);
    return fc(o.abs.x);
  }
  function flagOf(o, code) { return o.flags.filter(function (q) { return q.code === code; })[0]; }
  // flag texts: [short, (unused), long, (unused), what to do, (unused)]
  function flagText(q, o) {
    var u = unit(), xs = function (a) { return a.map(function (x) { return fc(x); }).join(", ") + " " + u; };
    switch (q.code) {
      case "extrap": return q.side === "high"
        ? ["IC50 EXTRAPOLATED", "", "The fitted IC50 (" + fc(o.ic50) + " " + u + ") is above the highest dose tested (" + fc(o.xmax) + " " + u + ").", "", "Report IC50 > " + fc(o.xmax) + " " + u + " and extend the doses upward.", ""]
        : ["IC50 EXTRAPOLATED", "", "The fitted IC50 (" + fc(o.ic50) + " " + u + ") is below the lowest dose tested (" + fc(o.xmin) + " " + u + ").", "", "Report IC50 < " + fc(o.xmin) + " " + u + " and add lower doses.", ""];
      case "ciwide": return ["CI TOO WIDE", "", q.fold ? "The 95% CI spans " + fc(q.fold, 2) + "-fold (" + ciTxt(o.ci) + " " + u + ")." : "The 95% CI can't be computed.", "", "Put more doses on the slope (finer fold), add replicates, or constrain Top/Bottom if justified.", ""];
      case "noconv": return ["DID NOT CONVERGE", "", "The fit did not converge.", "", "Check the layout and concentrations; try constraining Bottom or Top.", ""];
      case "bound": return ["PARAMETER AT LIMIT", "", "A parameter sits on its limit (" + q.what + ").", "", "The data don't define the curve; constrain it or extend the doses.", ""];
      case "singular": return ["UNDETERMINED", "", "The parameters can't all be estimated from these data.", "", "Constrain Top and/or Bottom, or add doses.", ""];
      case "toofew": return ["TOO FEW DOSES", "", "Too few doses with values to fit this model.", "", "Check the concentrations in step 2 — every dose needs one.", ""];
      case "nofit": return ["NO FIT", "", "The curve could not be fitted.", "", "Check the layout and concentrations.", ""];
      case "nobottom": return ["NO BOTTOM PLATEAU", "", "At the top dose the curve has covered only " + Math.round(q.pct) + "% of the way from Top to Bottom, so Bottom" + (o.fit && o.fit.free[1] ? " (" + f1(o.fit.p.bot) + ")" : "") + " is extrapolated and the relative IC50 depends on it.", "", "Extend the top dose; if the drug kills every cell at high doses, constrain Bottom = 0." + absNote(o), ""];
      case "notop": return ["NO TOP PLATEAU", "", "By the lowest dose " + Math.round(q.pct) + "% of the drop has already happened.", "", "Add lower doses, or constrain Top = 100.", ""];
      case "trans": return ["FEW DOSES ON SLOPE", "", "Only " + q.n + " dose" + (q.n === 1 ? "" : "s") + " between 20% and 80% of the drop.", "", "Use a 2-fold series centred on the IC50.", ""];
      case "shallow": return ["SHALLOW HILL", "", "Hill slope " + fc(q.h, 2) + " (|h| < " + res.th.hLo + ").", "", "Possible mixed populations, drug instability or a poor fit — look at the points.", ""];
      case "steep": return ["STEEP HILL", "", "Hill slope " + fc(q.h, 2) + " (|h| > " + res.th.hHi + ").", "", "Few doses on the slope, precipitation or non-specific toxicity; use a finer series.", ""];
      case "r2": return ["POOR FIT", "", "R² = " + q.r2.toFixed(3) + ".", "", "Look for outlier wells or a layout mistake.", ""];
      case "sd": return ["REPLICATES DISAGREE", "", "Replicate SD above " + res.sdMax + (normd() ? "% of vehicle" : "% of the top signal") + " at " + xs(q.xs) + " (up to " + f1(q.max) + ").", "", "Look at those wells below; exclude a clear pipetting error, otherwise repeat.", ""];
      case "sat": return ["SATURATED WELLS", "", q.n + " saturated well(s) left out.", "", "Lower the gain or read time.", ""];
      case "few": return ["FEW DOSES", "", "Only " + q.n + " doses.", "", "8–10 doses give a much better-defined curve.", ""];
      case "starts": return ["UNSTABLE FIT", "", "Different starting values end in different fits.", "", "Constrain Top/Bottom or add doses.", ""];
      case "top": return ["TOP OFF 100%", "", "Fitted Top = " + f1(q.v) + "% of vehicle.", "", "Check the vehicle wells (edge effects, DMSO); or constrain Top = 100.", ""];
      case "botneg": return ["BOTTOM BELOW 0", "", "Fitted Bottom = " + f1(q.v) + "%.", "", "The blank may be too high; check it, or constrain Bottom = 0.", ""];
      case "partial": return ["PARTIAL EFFECT", "", "Maximum inhibition " + f1(q.emax) + "%: relative and absolute IC50 differ.", "", "Report which IC50 you use; for viability the absolute IC50 is usually what readers expect.", ""];
      case "absextrap": return ["ABS. IC50 EXTRAPOLATED", "", "The curve crosses 50% only above the highest dose.", "", "Report absolute IC50 > the top dose.", ""];
      case "platespread": return ["PLATES DISAGREE", "", "Per-plate IC50s differ " + fc(q.fold, 2) + "-fold.", "", "Check cell density, passage and drug stock between runs.", ""];
      case "single": return ["1 WELL PER DOSE", "", "No replicates: the CI rests on the scatter around the curve only.", "", "Use duplicates or triplicates.", ""];
      case "up": return ["RISING CURVE", "", "The response rises with dose (EC50, not IC50).", "", "", ""];
      default: return [q.code, q.code, "", "", "", ""];
    }
  }
  // when the relative IC50 is shaky but the 50% crossing is inside the doses and tight, say so
  function absNote(o) {
    var a = o.abs;
    if (!a || a.x == null || !a.ci || a.x > o.xmax || a.x < o.xmin || a.ci[1] / a.ci[0] > 3) return "";
    return " The absolute IC50 (" + fc(a.x) + " " + unit() + ", 95% CI " + ciTxt(a.ci) + ") is inside the doses and well determined — if 50% viability is what you report, use it.";
  }
  function flagChip(q, o) { var t = flagText(q, o); return '<span class="ic-f ic-f-' + q.sev + '">' + t[0] + "</span>"; }
  function nextText(o) {
    var n = o.next, u = unit();
    if (!n) return "";
    var list = function () { return I.series(n.top, n.fold, n.n).map(function (x) { return LM.fmtPlain(x, 3); }).join(", "); };
    if (n.kind === "ok") return "Range is fine: the IC50 sits in the middle of the doses.";
    if (n.kind === "check") return "Fix the fit first (layout, concentrations).";
    if (n.kind === "higher") return "Go higher if solubility and the DMSO limit allow: top " + fc(n.top) + " " + u + ", " + fc(n.fold, 3) + "-fold, " + n.n + " doses (" + list() + " " + u + "). Otherwise report IC50 > " + fc(o.xmax) + " " + u + ".";
    var why = n.kind === "finer" ? "a 2-fold series puts more doses on the slope" : n.kind === "shiftup" ? "moves the range up so the curve reaches its bottom" : "moves the range down so the top plateau is covered";
    var sol = n.top > o.xmax * 3 ? " (check solubility and the DMSO limit)" : "";
    return "Top " + fc(n.top) + " " + u + ", " + fc(n.fold, 3) + "-fold, " + n.n + " doses (" + list() + " " + u + ")" + sol + " — " + why + ".";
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
    var h = (lastMsgs || []).map(function (m) { return "<span" + (m.ok ? "" : ' class="bad"') + ">" + (m.ok ? "" : "✗ ") + esc(m.en) + "</span>"; }).join("");
    if (recordCheck) h += "<span" + (recordCheck.ok ? "" : ' class="bad"') + ">" + esc(recordCheck.en) + "</span>";
    box.innerHTML = h;
  }
  function renderTabs() {
    var h = state.plates.map(function (pl, k) {
      var on = k === state.cur, dot = pl.reads && pl.reads.length;
      return '<button type="button" role="tab" class="ic-tab" data-tab="' + k + '" aria-selected="' + on + '">' + esc(plateName(k).toUpperCase()) + (dot ? "" : ' <small>' + "empty" + "</small>") + "</button>";
    }).join("");
    h += '<button type="button" class="ic-tab ic-tab-add" id="addPlate">' + "+ ADD PLATE" + "</button>";
    if (state.plates.length > 1) h += '<button type="button" class="lm-link ic-tab-del" id="delPlate">' + "REMOVE THIS PLATE" + "</button>";
    if (state.tables.length) h += state.tables.map(function (t, i) { return '<span class="ic-tab ic-tab-t">' + esc(t.name) + ' <button type="button" class="ic-x" data-deltable="' + i + '" aria-label="remove">×</button></span>'; }).join("");
    $("plateTabs").innerHTML = h;
  }
  function renderBlocks() {
    var pl = P(), reads = pl.reads || [];
    var opts = reads.map(function (b, i) {
      var wl = E.wavelength(b.label);
      return '<option value="' + i + '">' + esc((i + 1) + ". " + (b.label || (wl ? wl + " nm" : "Read" + " " + (i + 1))).slice(0, 70)) + "</option>";
    }).join("");
    $("sigSel").innerHTML = opts; $("sigSel").value = String(pl.sig);
    $("refSel").innerHTML = '<option value="-1">' + "none" + "</option>" + opts; $("refSel").value = String(pl.ref);
    $("sigSel").parentNode.hidden = reads.length < 2;
    $("refSel").parentNode.hidden = reads.length < 2;
    var ld = state.load;
    $("splitWrap").hidden = !(ld && ld.multi && state.cur >= ld.at && state.cur < ld.at + ld.n);
    var cur = state.split === "auto" ? (ld && ld.n > 1 ? "plates" : "reads") : state.split;
    segSet("splitSeg", cur);
    var s = pl.src || {};
    $("srcInfo").innerHTML = s.name ? "<b>" + esc(s.name) + "</b>" + (s.instrument ? " · " + esc(s.instrument) : "") + (s.label ? " · " + esc(s.label.slice(0, 80)) : "") : (reads.length ? "" : esc(plateName(state.cur) + " has no readings yet — open or paste them above."));
  }
  function segSet(id, v) {
    Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); });
  }
  function renderControls() {
    segSet("brushSeg", state.brush); segSet("repSeg", state.rep); segSet("dirSeg", state.dir);
    segSet("normSeg", state.set.norm); segSet("topSeg", state.set.top); segSet("botSeg", state.set.bot); segSet("hillSeg", state.set.hill);
    var ids = cpdIds().filter(function (id) { return !state.compounds[id].table; });
    var nxt = nextCid();
    $("cidSel").innerHTML = ids.map(function (id) { return '<option value="' + esc(id) + '">' + esc(id + " · " + state.compounds[id].name) + "</option>"; }).join("") + '<option value="">' + esc("+ new compound (" + nxt + ")") + "</option>";
    $("cidSel").value = state.cid && state.compounds[state.cid] ? state.cid : "";
    if (document.activeElement !== $("nptsIn")) $("nptsIn").value = state.npts;
    $("seriesTools").classList.toggle("is-off", state.brush !== "cmp");
    var hint = {
      cmp: "Tap the well with the HIGHEST dose; the series runs in the arrow's direction, replicates beside it.",
      veh: "Tap a well, or a row letter / column number for the whole line. Vehicle = cells + the same solvent as the drug wells.",
      blk: "Tap a well, or a row letter / column number. Blank = medium and reagent, no cells.",
      kill: "Tap a well, or a row letter / column number. Kill control = cells killed completely (e.g. 10% DMSO, staurosporine, Triton).",
      off: "Tap a well to leave it out of every calculation; tap again to use it.",
      clr: "Tap a well, or a row letter / column number, to clear it."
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
    $("thSum").textContent = nCh ? nCh + " changed from the defaults — results below use your thresholds" : "when a compound is called inactive, not reliable or use with caution — change them to suit your assay";
    $("topVal").disabled = state.set.top !== "fix"; $("botVal").disabled = state.set.bot !== "fix"; $("hillVal").disabled = state.set.hill !== "fix";
    $("unitSel").value = state.set.unit;
    $("assaySel").value = state.set.assay;
    $("presetSel").value = state.preset || "rows3";
    $("copyLayout").hidden = state.plates.length < 2;
    Array.prototype.forEach.call(document.querySelectorAll(".ic-unit"), function (el) { el.textContent = unit(); });
    Array.prototype.forEach.call(document.querySelectorAll(".ic-sdunit"), function (el) { el.textContent = normd() ? "% of vehicle" : "% of top signal"; });
    $("refCpd").innerHTML = '<option value="">' + "none" + "</option>" + cpdIds().map(function (id) { return '<option value="' + esc(id) + '">' + esc(state.compounds[id].name) + "</option>"; }).join("");
    $("refCpd").value = state.set.ref && state.compounds[state.set.ref] ? state.set.ref : "";
    $("layoutFor").textContent = "TAP WELLS ON " + plateName(state.cur).toUpperCase() + " · SERIES · VEHICLE · BLANK";
  }

  var TYPE_NAME = { veh: ["Vehicle", ""], blk: ["Blank", ""], kill: ["Kill control", ""] };
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }
  function renderPlate() {
    var pl = P(), cp = coreCompounds();
    var np = res && res.plates[state.cur], sdBad = {};
    if (res) res.compounds.forEach(function (o) {
      var f = flagOf(o, "sd"); if (!f) return;
      o.pts.forEach(function (q) { if (q.plate === state.cur && f.xs.some(function (x) { return Math.abs(x - q.x) <= 1e-9 * x; })) sdBad[q.well] = 1; });
    });
    var h = '<span class="el-corner"></span>';
    E.COLS.forEach(function (c, j) { h += '<button type="button" class="el-ch ic-hd" data-col="' + j + '" title="' + esc("Column " + c + "") + '">' + c + "</button>"; });
    E.ROWS.forEach(function (R, i) {
      h += '<button type="button" class="el-rh ic-hd" data-row="' + i + '" title="' + esc("Row " + R + "") + '">' + R + "</button>";
      E.COLS.forEach(function (C) {
        var w = R + C, o = pl.wells[w], v = wellRaw(pl, w), sat = wellSat(pl, w), style = "", lab = "", title = w;
        var cls = "el-w" + (o ? " t-" + o.t : "") + (pl.ex[w] ? " is-ex" : "") + (sat ? " is-sat" : "") + (sdBad[w] && !pl.ex[w] ? " is-cv" : "");
        if (o && o.t === "cmp") {
          var col = colorOf(o.c), nmax = Math.max(1, I.dosesOf([pl], o.c) - 1);
          style = ' style="background:' + hexA(col, 0.12 + 0.5 * (1 - o.i / nmax)) + ";border-color:" + col + '"';
          lab = o.c;
          var x = I.concOf(cp[o.c], o.i);
          title += " · " + (state.compounds[o.c] ? state.compounds[o.c].name : o.c) + " · " + (x != null ? fc(x) + " " + unit() : "dose " + (o.i + 1) + "");
        } else if (o) { lab = o.t === "veh" ? "VEH" : o.t === "blk" ? "BLK" : "0%"; title += " · " + TYPE_NAME[o.t][0]; }
        if (v != null || sat) title += " · " + (sat ? "saturated" : rawFmt(v)) + (np && np.v[w] != null && normd() ? " · " + f1(np.v[w]) + "%" : "");
        if (pl.ex[w]) title += " · " + "excluded";
        h += '<button type="button" class="' + cls + '"' + style + ' data-w="' + w + '" title="' + esc(title) + '" aria-label="' + esc(title) + '"><i>' + esc(lab) + "</i><b>" + (sat ? "OVR" : rawFmt(v)) + "</b></button>";
      });
    });
    $("plate").innerHTML = h;
    var used = {};
    Object.keys(pl.wells).forEach(function (w) { if (pl.wells[w].t === "cmp") used[pl.wells[w].c] = 1; });
    $("legend").innerHTML = Object.keys(used).sort(E.idOrder).map(function (id) { return '<span class="ic-lg"><i style="background:' + colorOf(id) + '"></i>' + esc(id + " " + (state.compounds[id] ? state.compounds[id].name : "")) + "</span>"; }).join("") +
      '<span class="el-lg t-veh">' + "vehicle 100%" + '</span><span class="el-lg t-blk">' + "blank" + '</span><span class="el-lg t-kill">' + "kill 0%" + "</span>" +
      '<span class="qp-lg-ex">' + "excluded" + '</span><span class="el-lg-cv">' + "replicates disagree" + '</span><span class="el-lg-sat">' + "saturated (OVR)" + "</span>";
  }

  function renderCompounds() {
    var ids = cpdIds();
    $("cpdCount").textContent = ids.length ? String(ids.length) : "";
    var opts = [["", "as set in step 3"], ["free", "all 4 free"], ["b0", "Bottom = 0"], ["t100", "Top = 100"], ["t100b0", "Top = 100, Bottom = 0"], ["h1", "Hill = −1"]];
    $("cpdRows").innerHTML = ids.length ? ids.map(function (id) {
      var c = state.compounds[id], w = wellsOfCpd(id), col = colorOf(id);
      var fit = '<select class="ic-fitsel" data-g="' + esc(id) + '" data-k="fit" aria-label="' + esc(id) + ' fit">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (c.fit === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>";
      var idCell = '<td class="nm"><span class="ic-sw" style="background:' + col + '"></span>' + esc(c.table ? "T" + c.table : id) + "</td>";
      if (c.table) return "<tr>" + idCell + '<td><input type="text" class="pp-in pp-name" data-g="' + esc(id) + '" data-k="name" value="' + esc(c.name) + '"></td><td colspan="3" class="ic-dim">' + esc("from pasted table " + c.table) + "</td><td>" + fit + '</td><td><button type="button" class="ic-x" data-delcpd="' + esc(id) + '" aria-label="remove">×</button></td></tr>';
      var n = I.dosesOf(state.plates, id), cp = coreCompounds()[id];
      var ser = [];
      for (var i = 0; i < n; i++) ser.push(I.concOf(cp, i));
      var preview = ser.length && ser.every(function (x) { return x != null; }) ? ser.map(function (x) { return LM.fmtPlain(x, 3); }).join(", ") : "";
      var bad = !cp.list && !(cp.top > 0);
      return '<tr' + (bad && w.n ? ' class="is-bad"' : "") + ">" + idCell +
        '<td><input type="text" class="pp-in pp-name" data-g="' + esc(id) + '" data-k="name" value="' + esc(c.name) + '" aria-label="' + esc(id) + ' name"></td>' +
        '<td class="n"><input type="text" class="pp-in" data-g="' + esc(id) + '" data-k="top" inputmode="decimal" value="' + esc(c.top) + '" placeholder="' + (c.list ? "—" : "") + '" aria-label="' + esc(id) + ' top"' + (c.list ? " disabled" : "") + "></td>" +
        '<td class="n"><input type="text" class="pp-in ic-fold" data-g="' + esc(id) + '" data-k="fold" inputmode="decimal" value="' + esc(c.fold) + '" aria-label="' + esc(id) + ' fold"' + (c.list ? " disabled" : "") + "></td>" +
        '<td class="ic-doses"><input type="text" class="pp-in" data-g="' + esc(id) + '" data-k="list" value="' + esc(c.list) + '" placeholder="' + esc(preview || n + " doses — type the top concentration") + '" aria-label="' + esc(id) + ' doses"><small>' + esc(w.n + " wells · " + w.plates + (w.plates === 1 ? " plate" : " plates")) + "</small></td>" +
        "<td>" + fit + '</td><td><button type="button" class="ic-x" data-delcpd="' + esc(id) + '" title="' + esc("Remove this compound and its wells") + '" aria-label="remove">×</button></td></tr>';
    }).join("") : '<tr><td colspan="7" class="qp-none">' + "No compounds yet — choose COMPOUND SERIES and tap a well, or apply a common layout." + "</td></tr>";
  }

  function renderQC() {
    var rows = res.plates.map(function (np, k) {
      if (!np.has) return '<tr class="is-dim"><td class="nm">' + esc(plateName(k)) + '</td><td colspan="6" class="ic-dim">' + "no readings" + "</td></tr>";
      var fl = [];
      if (!np.ok) fl.push('<span class="ic-f ic-f-bad">' + (np.why === "noveh" ? "NO VEHICLE WELLS — can't normalise" : "VEHICLE = 0% REF.") + "</span>");
      np.flags.forEach(function (q) {
        var t = { zbad: ["Z′ < 0: CONTROLS OVERLAP", "", "bad"], zlow: ["Z′ < " + res.th.z, "Z′ < " + res.th.z, "warn"], vehcv: ["VEHICLE CV > " + res.th.vehCv + "%", "", "warn"], sb: ["S/B < " + res.th.sb, "S/B < " + res.th.sb, "warn"], nozero: ["NO 0% WELLS", "", "warn"], noconc: [q.n + " WELLS WITHOUT CONC.", "", "warn"] }[q.code];
        if (t) fl.push('<span class="ic-f ic-f-' + t[2] + '">' + t[0] + "</span>");
      });
      if (!fl.length) fl.push('<span class="el-ok">OK</span>');
      var zl = np.zero.what === "kill" ? "kill" : np.zero.what === "blk" ? "blank" : "none";
      return '<tr><td class="nm">' + esc(plateName(k)) + '</td><td class="n">' + rawFmt(np.veh.mean) + ' <small>n=' + np.veh.wells.length + '</small></td><td class="n">' + f1(np.veh.cv) + '</td><td class="n">' + (np.zero.what === "none" ? "—" : rawFmt(np.zero.value)) + " <small>" + esc(zl) + '</small></td><td class="n">' + (np.sb != null ? fc(np.sb, 3) : "—") + '</td><td class="n">' + (np.zprime != null ? np.zprime.toFixed(2) : "—") + "</td><td>" + fl.join(" ") + "</td></tr>";
    });
    if (state.tables.length) rows.push('<tr class="is-dim"><td class="nm">' + "Tables" + '</td><td colspan="6" class="ic-dim">' + "pasted values are used as given (no plate controls)" + "</td></tr>");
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
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc("Dose-response curves") + '">' + (opts.forExport ? CSS_EXPORT + '<rect width="' + W + '" height="' + H + '" fill="#fff"/>' : "");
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
          var tip = (p.plate >= 0 ? plateName(p.plate) + " " + p.well : "table") + " · " + fc(p.x) + " " + unit() + " · " + (nm ? f1(p.y) + "%" : rawFmt(p.y)) + (p.ex ? " · " + "excluded — tap to use" : " · " + "tap to exclude");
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
    s += '<text x="' + ((W + m.l) / 2) + '" y="' + (H - m.b + 34) + '" text-anchor="middle">' + esc("concentration" + " (" + unit() + ", log)") + "</text>";
    s += '<text transform="translate(14 ' + ((H - m.b + m.t) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(nm ? "% of vehicle" : "signal") + "</text>";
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
      if (np.has && !np.ok) ws.push(np.why === "noveh" ? [plateName(k) + ": no vehicle wells, so it can't be normalised — mark the VEHICLE wells, or switch RESPONSE to RAW SIGNAL.", ""] : [plateName(k) + ": vehicle and 0% reference read the same.", ""]);
      if (np.flags.some(function (q) { return q.code === "zbad"; })) ws.push([plateName(k) + ": Z′ is below 0 — vehicle and 0% wells overlap; results from this plate can't be trusted.", ""]);
    });
    var noTop = cpdIds().filter(function (id) { var c = state.compounds[id]; return !c.table && wellsOfCpd(id).n && !c.list && !(LM.parse(c.top) > 0); });
    if (noTop.length) ws.push(["Type the top concentration for " + noTop.join(", ") + " in step 2.", ""]);
    if (state.set.norm === "raw" && (state.set.top === "fix" || state.set.bot === "fix")) ws.push(["Top/Bottom are fixed, but the response is raw signal — the fixed values are in signal units.", ""]);
    $("warnings").innerHTML = ws.map(function (w) { return "<li><b>" + "CHECK" + "</b>" + esc(w[0]) + "</li>"; }).join("");
    var cs = res.compounds, n = { good: 0, caution: 0, poor: 0, inactive: 0 };
    cs.forEach(function (o) { if (o.verdict === "nofit") n.poor++; else n[o.verdict]++; });
    $("summary").innerHTML = '<span><b>' + n.good + "</b> " + "reliable" + '</span><span class="' + (n.caution ? "is-w" : "") + '"><b>' + n.caution + "</b> " + "use with caution" + '</span><span class="' + (n.poor ? "is-w" : "") + '"><b>' + n.poor + "</b> " + "not reliable" + "</span><span><b>" + n.inactive + "</b> " + "inactive" + '</span><span class="el-sum-r">' + esc(cs.length + " compounds · " + res.plates.filter(function (p) { return p.has; }).length + " plates") + "</span>";
    var shown = cs.filter(function (o) { return o.levels.length; }).slice(0, 8);
    $("chart").innerHTML = shown.length ? chartSvg(shown, {}) + (cs.length > 8 ? '<figcaption>' + esc("Showing the first 8 compounds — tap a row for the others.") + "</figcaption>" : "") : "";
    $("vsRefHead").hidden = !res.ref;
    $("resRows").innerHTML = cs.length ? cs.map(function (o) {
      var good = o.verdict === "good" || o.verdict === "caution", u = unit();
      var rel = good ? "<b>" + esc(relTxt(o).replace(" " + u, "")) + "</b>" : '<span class="el-dim">' + esc(relTxt(o).replace(" " + u, "")) + "</span>";
      var flags = o.flags.filter(function (q) { return q.sev !== "info" || q.code === "partial"; }).map(function (q) { return flagChip(q, o); }).join(" ");
      var hill = o.fit && o.fit.ok && o.verdict !== "inactive" ? fc(o.hill, 3) + (o.fit.free[3] ? "" : "<small>*</small>") : "—";
      var tb = o.fit && o.fit.ok && o.verdict !== "inactive" ? f1(o.fit.p.top) + (o.fit.free[0] ? "" : "<small>*</small>") + " / " + f1(o.fit.p.bot) + (o.fit.free[1] ? "" : "<small>*</small>") : "—";
      var vs = !res.ref ? "" : '<td class="n">' + (o.id === res.ref ? '<span class="ic-dim">REF</span>' : o.vsRef ? "×" + fc(o.vsRef.ratio, 3) + "<br><small>" + fc(o.vsRef.ci[0], 2) + "–" + fc(o.vsRef.ci[1], 2) + (o.vsRef.p < 0.001 ? ", p < 0.001" : ", p = " + o.vsRef.p.toFixed(3)) + "</small>" : "—") + "</td>";
      return '<tr data-id="' + esc(o.id) + '" class="' + (sel === o.id ? "is-sel" : "") + '"><td class="ic-name"><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + (o.geo ? '<br><small class="ic-dim">' + esc(o.geo.n + " plates: geo. mean " + fc(o.geo.mean)) + "</small>" : "") + '</td><td class="n">' + rel + '</td><td class="n">' + (good && o.ci ? esc(ciTxt(o.ci)) : "—") + '</td><td class="n">' + esc(absTxt(o)) + (o.abs && o.abs.ci && o.verdict !== "inactive" && o.abs.x != null && o.abs.x <= o.xmax && o.abs.x >= o.xmin ? "<br><small>" + esc(ciTxt(o.abs.ci)) + "</small>" : "") + '</td><td class="n">' + (good && o.pIC50 != null ? o.pIC50.toFixed(2) : "—") + '</td><td class="n">' + hill + '</td><td class="n">' + tb + '</td><td class="n">' + (o.fit && o.fit.ok && isFinite(o.fit.r2) ? o.fit.r2.toFixed(3) : "—") + "</td>" + vs + "<td>" + verdictHtml(o.verdict) + (flags ? '<div class="ic-flags">' + flags + "</div>" : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="10" class="qp-none">' + "No compound has readings yet." + "</td></tr>";
    if (sel && !cs.some(function (o) { return o.id === sel; })) sel = null;
    renderDetail();
    var nx = cs.filter(function (o) { return o.next && o.next.kind !== "ok"; });
    $("nextBox").innerHTML = nx.length ? '<div class="presets-k">' + "NEXT RUN" + ' <span class="dt-count">' + nx.length + '</span> <button type="button" class="lm-link" id="copyNext">' + "COPY" + "</button></div><ol>" + nx.map(function (o) { return "<li><b>" + esc(o.name) + "</b> — " + esc(nextText(o)) + "</li>"; }).join("") + "</ol>" : "";
    $("methods").textContent = methods();
    $("algo").textContent = "Calculated with labmate.tools 5.7 Dose-Response & IC50 Analyzer, algorithm " + I.ALGO + ", " + new Date().toISOString().slice(0, 10) + ". * = fixed, not fitted.";
  }
  function renderDetail() {
    var o = sel && res ? res.compounds.filter(function (x) { return x.id === sel; })[0] : null;
    if (!o) { $("detail").innerHTML = ""; return; }
    var u = unit(), f = o.fit, nm = normd();
    var h = '<div class="dt-work-h"><span>' + "COMPOUND" + '</span><b><span class="ic-sw" style="background:' + colorOf(o.id) + '"></span>' + esc(o.name) + "</b> " + verdictHtml(o.verdict) + '<button type="button" class="lm-link ic-close" id="closeDetail">' + "CLOSE" + "</button></div>";
    h += '<div class="ic-dgrid"><figure class="el-chart ic-dchart" id="dchart">' + chartSvg([o], { detail: true }) + '<figcaption>' + esc("Each well; marker shape = plate. Tap a point to exclude or restore that well.") + "</figcaption></figure><div>";
    // parameters
    if (f && f.ok && o.verdict !== "inactive") {
      var ci = f.ci || {}, row = function (k, v, c) { return "<tr><td>" + k + '</td><td class="n">' + v + '</td><td class="n el-se">' + (c || "") + "</td></tr>"; };
      h += '<table class="el-ptab"><thead><tr><th></th><th class="n">' + "VALUE" + '</th><th class="n">95% CI</th></tr></thead><tbody>' +
        row("IC50 <small>" + "relative" + " · " + esc(u) + "</small>", fc(o.ic50, 4), ci.ic50 ? ciTxt(ci.ic50) : "") +
        (o.abs ? row("IC50 <small>" + "absolute" + " · " + esc(u) + "</small>", esc(absTxt(o)), o.abs.ci && o.abs.x <= o.xmax ? ciTxt(o.abs.ci) : "") : "") +
        (o.pIC50 != null ? row("pIC50", o.pIC50.toFixed(2), o.pCi ? o.pCi[0].toFixed(2) + "–" + o.pCi[1].toFixed(2) : "") : "") +
        row("Hill slope", fc(o.hill, 3) + (f.free[3] ? "" : " *"), ci.h ? (o.dir === "down" ? fc(-ci.h[1], 3) + " – " + fc(-ci.h[0], 3) : fc(ci.h[0], 3) + " – " + fc(ci.h[1], 3)) : "") +
        row("Top", (nm ? f1(f.p.top) : rawFmt(f.p.top)) + (f.free[0] ? "" : " *"), ci.top ? (nm ? f1(ci.top[0]) + "–" + f1(ci.top[1]) : rawFmt(ci.top[0]) + "–" + rawFmt(ci.top[1])) : "") +
        row("Bottom", (nm ? f1(f.p.bot) : rawFmt(f.p.bot)) + (f.free[1] ? "" : " *"), ci.bot ? (nm ? f1(ci.bot[0]) + "–" + f1(ci.bot[1]) : rawFmt(ci.bot[0]) + "–" + rawFmt(ci.bot[1])) : "") +
        "</tbody></table>";
      h += '<dl class="el-dl"><dt>R² / S<sub>y.x</sub></dt><dd>' + (isFinite(f.r2) ? f.r2.toFixed(4) : "—") + " / " + fc(f.syx, 3) + "</dd><dt>" + "Fit" + "</dt><dd>" + esc(f.n + " wells, " + f.nLevels + " doses, " + f.k + " parameters fitted · " + (f.converged ? "converged" : "NOT converged") + " · " + f.sameMin + "/" + f.starts + " starts agree") + "</dd>" +
        (o.geo ? "<dt>" + "Per plate" + "</dt><dd>" + o.perPlate.map(function (q) { return esc(plateName(q.plate)) + " " + (q.ok ? fc(q.ic50) : "<span class=\"ic-dim\">" + (q.ic50 ? "(" + fc(q.ic50) + ")" : "—") + "</span>"); }).join(" · ") + "<br><b>" + "geo. mean " + fc(o.geo.mean) + "</b> " + esc(u) + " <small>" + esc("95% CI " + ciTxt(o.geo.ci) + ", n = " + o.geo.n + " plates") + "</small></dd>" : (o.perPlate ? "<dt>" + "Per plate" + "</dt><dd>" + o.perPlate.map(function (q) { return esc(plateName(q.plate)) + " " + (q.ok ? fc(q.ic50) : "—"); }).join(" · ") + "</dd>" : "")) +
        "</dl>";
    } else if (o.verdict === "inactive") {
      h += '<p class="ic-big">' + esc("Never below " + f1(o.minMean) + "% of vehicle: report IC50 > " + fc(o.xmax) + " " + u + ".") + "</p>";
    }
    // flags with what to do
    var fl = o.flags.filter(function (q) { return q.code !== "up" || true; });
    if (fl.length) h += '<ul class="ic-fl">' + fl.map(function (q) { var t = flagText(q, o); return "<li>" + flagChip(q, o) + " " + esc(t[2]) + (t[4] ? ' <span class="ic-do">→ ' + esc(t[4]) + "</span>" : "") + "</li>"; }).join("") + "</ul>";
    // quick constraint buttons
    var cur = state.compounds[o.id] ? state.compounds[o.id].fit || "" : "";
    if (nm && (flagOf(o, "nobottom") || flagOf(o, "notop") || flagOf(o, "bound") || flagOf(o, "singular") || cur)) {
      h += '<div class="ic-try"><span class="presets-k">' + "TRY" + "</span>" + [["", "as step 3"], ["b0", "Bottom = 0"], ["t100b0", "Top = 100, Bottom = 0"], ["free", "all free"]].map(function (q) { return '<button type="button" class="lm-link" data-fit="' + q[0] + '" aria-pressed="' + (cur === q[0]) + '">' + esc(q[1]) + "</button>"; }).join("") + "</div>";
    }
    if (o.next) h += '<p class="ic-nexttxt"><b>' + "Next run" + "</b> " + esc(nextText(o)) + "</p>";
    h += "</div></div>";
    // doses
    h += '<div class="mm-wrap"><table class="pp-table el-res ic-dose"><thead><tr><th class="n">' + "DOSE" + " (" + esc(u) + ")</th><th>" + "WELLS" + " (" + (nm ? "%" : "signal") + ')</th><th class="n">' + "MEAN" + '</th><th class="n">SD</th><th class="n">' + "RAW CV %" + '</th><th class="n">' + "FIT" + "</th></tr></thead><tbody>";
    var byX = {};
    o.pts.forEach(function (p) { var k = p.x.toPrecision(10); (byX[k] = byX[k] || { x: p.x, ps: [] }).ps.push(p); });
    Object.keys(byX).map(function (k) { return byX[k]; }).sort(function (a, b) { return b.x - a.x; }).forEach(function (g) {
      var l = o.levels.filter(function (q) { return Math.abs(q.x - g.x) <= 1e-9 * g.x; })[0];
      var sdF = flagOf(o, "sd") && l && flagOf(o, "sd").xs.some(function (x) { return Math.abs(x - g.x) <= 1e-9 * x; });
      h += '<tr><td class="n">' + fc(g.x, 4) + '</td><td class="qp-chips">' + g.ps.map(function (p) {
        var lab = (p.plate >= 0 && state.plates.length > 1 ? "P" + (p.plate + 1) + " " : "") + (p.well || "") + " " + (p.sat ? "OVR" : p.y == null ? "—" : nm ? f1(p.y) : rawFmt(p.y));
        return p.plate >= 0 ? '<button type="button" class="qp-chip' + (p.ex ? " is-ex" : "") + (p.sat ? " is-flag" : "") + '" data-pl="' + p.plate + '" data-w="' + p.well + '" title="' + esc("tap to exclude / use again") + '">' + esc(lab) + "</button>" : '<span class="qp-chip">' + esc(lab) + "</span>";
      }).join("") + '</td><td class="n">' + (l ? (nm ? f1(l.mean) : rawFmt(l.mean)) : "—") + '</td><td class="n' + (sdF ? " el-bad" : "") + '">' + (l && l.n > 1 ? (nm ? f1(l.sd) : rawFmt(l.sd)) : "—") + '</td><td class="n">' + (l ? f1(l.rawCv) : "—") + '</td><td class="n">' + (f && f.ok ? (nm ? f1(I.f(f.p, g.x)) : rawFmt(I.f(f.p, g.x))) : "—") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    $("detail").innerHTML = h;
  }

  function methods() {
    if (!res || !res.compounds.length) return "";
    var s = state.set, m = state.meta, u = unit(), t = res.th;
    var assay = { cck8: ["CCK-8 (WST-8) assay, absorbance at 450 nm", ""], mtt: ["MTT assay, absorbance at 570 nm", ""], mts: ["MTS/XTT assay, absorbance at 490 nm", ""], ctg: ["CellTiter-Glo luminescent assay", ""], resazurin: ["resazurin (alamarBlue) fluorescence", ""], srb: ["sulforhodamine B (SRB) assay", ""], other: ["a cell viability assay", ""] }[s.assay] || ["a cell viability assay", ""];
    var refs = []; state.plates.forEach(function (pl) { if (pl.ref >= 0 && pl.reads[pl.ref]) refs.push(E.wavelength(pl.reads[pl.ref].label)); });
    var refWl = refs.filter(Boolean)[0];
    var nPl = res.plates.filter(function (p) { return p.has; }).length;
    var zeroWhat = res.plates.filter(function (p) { return p.has; }).map(function (p) { return p.zero.what; })[0] || "none";
    var fixTxt = function () {
      var bits = [];
      if (s.top === "fix") bits.push("Top fixed at " + s.topVal + (normd() ? "%" : ""));
      if (s.bot === "fix") bits.push("Bottom fixed at " + s.botVal + (normd() ? "%" : ""));
      if (s.hill === "fix") bits.push("Hill slope fixed at −" + Math.abs(LM.parse(s.hillVal)));
      return bits.join(", ");
    };
    var cons = res.compounds.filter(function (o) { return state.compounds[o.id] && state.compounds[o.id].fit; }).map(function (o) { return o.name + " (" + ({ free: ("all free"), b0: "Bottom = 0", t100: "Top = 100", t100b0: "Top = 100, Bottom = 0", h1: "Hill = −1" }[state.compounds[o.id].fit]) + ")"; });
    var nEx = state.plates.reduce(function (a, pl) { return a + Object.keys(pl.ex).filter(function (w) { return pl.wells[w]; }).length; }, 0);
    var doses = res.compounds.map(function (o) { return o.levels.length; });
    var rl = res.compounds.filter(function (o) { return o.levels.length; }).map(function (o) { return Math.round(o.pts.length / o.levels.length / Math.max(1, o.plates.length)); });
    var reps = rl.length ? Math.min.apply(null, rl) : 0, repsHi = rl.length ? Math.max.apply(null, rl) : 0;
    var repWord = function (k) { return k === 2 ? "duplicate" : k === 3 ? "triplicate" : k === 4 ? "quadruplicate" : k + " replicates"; };
    var lo = Math.min.apply(null, res.compounds.map(function (o) { return o.xmin; }).filter(isFinite)), hi = Math.max.apply(null, res.compounds.map(function (o) { return o.xmax; }).filter(isFinite));
    
    return (m.cells ? m.cells + " cells were seeded in 96-well plates" + (m.seed ? " at " + m.seed + " cells per well" : "") + (m.time ? " and treated for " + m.time : "") + (m.veh ? " (vehicle: " + m.veh + ")" : "") + ". " : "") + "Viability was measured by " + assay[0] + (refWl ? " with the " + refWl + " nm reference subtracted" : "") + ". " +
      (nPl && normd() ? "On each plate, the mean of the " + (zeroWhat === "kill" ? "kill-control wells" : zeroWhat === "blk" ? "medium-only blank wells" : "zero reference") + " was subtracted and values were expressed as a percentage of the mean vehicle control. " : "") +
      "Each compound was tested at " + Math.min.apply(null, doses) + (Math.min.apply(null, doses) !== Math.max.apply(null, doses) ? "–" + Math.max.apply(null, doses) : "") + " concentrations (" + fc(lo) + "–" + fc(hi) + " " + u + ")" + (repsHi > 1 ? " in " + (reps === repsHi ? repWord(reps) : repWord(reps) + " to " + repWord(repsHi)) : "") + (nPl > 1 ? " on " + nPl + " plates" : "") + ". " +
      "A four-parameter logistic model, y = Bottom + (Top − Bottom)/(1 + (x/IC50)^h), was fitted to all replicate wells by least squares (Levenberg–Marquardt)" + (fixTxt() ? " with " + fixTxt() : "") + (cons.length ? "; compounds constrained individually: " + cons.join(", ") : "") + ". The relative IC50 is the inflection point and the absolute IC50 the concentration giving 50% viability; 95% confidence intervals were computed on the log scale from asymptotic standard errors and the t distribution. " +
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
    var out = [["Compound", "IC50 relative (" + u + ")", "95% CI low", "95% CI high", "Reportable IC50", "IC50 absolute (" + u + ")", "abs 95% CI low", "abs 95% CI high", "pIC50", "Hill slope", "Top", "Bottom", "Fixed", "R²", "Wells", "Doses", "Plates", "Per-plate IC50", "Geometric mean IC50", "Fold vs reference", "ratio CI low", "ratio CI high", "p", "Verdict", "Flags", "Next run"]];
    res.compounds.forEach(function (o) {
      var f = o.fit, ok = f && f.ok && o.verdict !== "inactive";
      var fixed = ok ? ["Top", "Bottom", "", "Hill"].filter(function (n, i) { return n && !f.free[i]; }).join("; ") : "";
      out.push([o.name, ok ? pl4(o.ic50) : "", ok && o.ci ? pl4(o.ci[0]) : "", ok && o.ci ? pl4(o.ci[1]) : "", relTxt(o).replace(" " + u, ""), o.abs && o.abs.x != null ? pl4(o.abs.x) : absTxt(o), o.abs && o.abs.ci ? pl4(o.abs.ci[0]) : "", o.abs && o.abs.ci ? pl4(o.abs.ci[1]) : "", ok && o.pIC50 != null ? o.pIC50.toFixed(2) : "", ok ? pl4(o.hill) : "", ok ? pl4(f.p.top) : "", ok ? pl4(f.p.bot) : "", fixed, ok ? f.r2.toFixed(4) : "", o.n, o.levels.length, o.plates.length,
        o.perPlate ? o.perPlate.map(function (q) { return plateName(q.plate) + ": " + (q.ic50 ? pl4(q.ic50) : "—") + (q.ok ? "" : "?"); }).join("; ") : "", o.geo ? pl4(o.geo.mean) : "",
        o.vsRef ? pl4(o.vsRef.ratio) : o.id === res.ref ? "REF" : "", o.vsRef ? pl4(o.vsRef.ci[0]) : "", o.vsRef ? pl4(o.vsRef.ci[1]) : "", o.vsRef ? (o.vsRef.p < 1e-4 ? o.vsRef.p.toExponential(1) : o.vsRef.p.toFixed(4)) : "",
        VERDICT[o.verdict][0], o.flags.map(function (q) { var t = flagText(q, o); return t[0]; }).join("; "), nextText(o)]);
    });
    return out;
  }
  function dataRows() {
    var out = [["Plate", "Well", "Compound", "Concentration (" + unit() + ")", "Raw signal", normd() ? "% of vehicle" : "Signal − 0% ref.", "Excluded"]];
    res.plates.forEach(function (np, k) {
      if (!np.has) return;
      var pl = state.plates[k];
      Object.keys(pl.wells).sort(E.wellOrder).forEach(function (w) {
        var o = pl.wells[w], x = o.t === "cmp" ? I.concOf(coreCompounds()[o.c], o.i) : null;
        var nmc = o.t === "cmp" ? (state.compounds[o.c] || {}).name : TYPE_NAME[o.t][0];
        out.push([plateName(k), w, nmc, x != null ? LM.fmtPlain(x, 6) : "", np.raw[w] != null ? LM.fmtPlain(np.raw[w], 6) : (np.sat[w] ? "OVR" : ""), np.v[w] != null ? LM.fmtPlain(np.v[w], 5) : "", pl.ex[w] ? "x" : ""]);
      });
    });
    res.compounds.forEach(function (o) { o.pts.forEach(function (p) { if (p.plate < 0) out.push(["table", "", o.name, LM.fmtPlain(p.x, 6), "", LM.fmtPlain(p.y, 5), ""]); }); });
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
    if (!r || !Array.isArray(r.plates) || !r.compounds) throw new Error("This .json file is not a record from this tool.");
    var s = fresh();
    s.plates = r.plates; s.compounds = r.compounds; s.tables = r.tables || [];
    Object.keys(r.settings || {}).forEach(function (k) { s.set[k] = r.settings[k]; });
    Object.keys(r.meta || {}).forEach(function (k) { s.meta[k] = r.meta[k]; });
    state = s; sel = null;
    res = analyse();
    lastMsgs = [{ ok: true, en: name + ": record opened (" + (r.saved || "").slice(0, 10) + ", " + (r.algorithm || "?") + ")" }];
    if (r.results) {
      var diff = [];
      r.results.forEach(function (q) {
        var o = res.compounds.filter(function (x) { return x.id === q.id; })[0];
        var same = function (a, b) { return (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1e-12)); };
        if (!o || !same(q.ic50, o.ic50 == null ? null : o.ic50) || q.verdict !== o.verdict) diff.push(q.name || q.id);
      });
      recordCheck = diff.length ? { ok: false, en: "Recalculated: " + diff.length + " result(s) differ from the record (" + diff.slice(0, 6).join(", ") + ")" + (r.algorithm !== I.ALGO ? " — made with " + r.algorithm : "") + "." }
        : { ok: true, en: "Recalculated: every result matches the record." };
    }
  }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function segHandler(id, fn) { on(id, "click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; fn(b.getAttribute("data-v")); render(); }); }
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
    state.example = false; flash("Layout copied to every plate"); render();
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
    LM.copy(res.compounds.filter(function (o) { return o.next && o.next.kind !== "ok"; }).map(function (o) { return o.name + "\t" + nextText(o); }).join("\n"), function (ok) { flash(ok ? "Copied" : "Copy failed"); });
  });
  on("copy", "click", function () { if (res) LM.copy(tableRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? "Copied — paste into Excel" : "Copy failed"); }); });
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
  on("copyMethods", "click", function () { LM.copy(methods(), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); });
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
    d.innerHTML = "<h2>" + esc("Dose-response report") + (m.cells ? " — " + esc(m.cells) : "") + "</h2><dl>" +
      [["Data", state.plates.map(function (pl, k) { return pl.src ? plateName(k) + ": " + pl.src.name : ""; }).filter(Boolean).join("; ")], ["Treatment", [m.time, m.veh].filter(Boolean).join(", ")], ["Operator", m.op], ["Run date", m.date], ["Notes", m.notes], ["Printed", new Date().toLocaleString()]]
        .filter(function (q) { return q[1]; }).map(function (q) { return "<dt>" + esc(q[0]) + "</dt><dd>" + esc(q[1]) + "</dd>"; }).join("") + "</dl>";
    document.querySelector(".lm-page").insertBefore(d, document.querySelector(".lm-page").children[1]);
  });
  window.addEventListener("afterprint", function () { var old = $("printHead"); if (old) old.remove(); });

  // test hook
  if (window.LMT_IC_TEST) window.LMT_IC_TEST.api = { state: function () { return state; }, res: function () { return res; }, render: render, setState: function (s) { state = s; render(); }, loadExample: loadExample, methods: methods, tableRows: tableRows, dataRows: dataRows, record: record, openRecord: function (r) { openRecord(r, "test.json"); render(); }, select: function (id) { sel = id; renderResults(); } };

  // 2.9 Drug Treatment Planner → here: the compounds and their doses
  var inbound = window.LMH && window.LMH.take("ic50");
  if (inbound && inbound.from === "drug-treatment" && Array.isArray(inbound.compounds) && inbound.compounds.length) {
    if (state.example || !hasData()) { var keep = state.set.th; state = fresh(); state.set.th = keep; }
    if (inbound.unit) state.set.unit = inbound.unit;
    inbound.compounds.forEach(function (c, i) {
      var id = "C" + (i + 1);
      state.compounds[id] = { name: String(c.name || "Compound " + (i + 1)), top: c.list ? "" : String(c.top), fold: c.list ? "" : String(c.fold || ""), list: c.list ? c.list.join(", ") : "", fit: "" };
    });
    state.cid = "C1"; state.npts = Math.min(12, inbound.compounds[0].n || state.npts);
    if (inbound.vehicle) state.meta.veh = String(inbound.vehicle);
    save(); render();
    setTimeout(function () { window.LMH.note("Imported " + inbound.compounds.length + " compound" + (inbound.compounds.length > 1 ? "s" : "") + " and their doses from the Drug Treatment Planner. Open the plate reader export, then mark each compound's wells.", document.querySelector(".lm-page")); }, 0);
  } else if (!hasData() && !LM.load(KEY)) loadExample(); else render();
})();
