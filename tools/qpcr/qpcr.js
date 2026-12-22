// labmate.tools — 2.5 qPCR Relative Quantification (page)
(function () {
  "use strict";
  var LM = window.LM, Q = window.LMQ;
  var KEY = "labmate.qpcr.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  var PAL = ["#2E9E5B", "#17403D", "#B7791F", "#6B4FA0", "#A3341F", "#2C6E9B", "#8A918C", "#C05A8B", "#4F7A28", "#7A5A3A"];
  var BAR = ["#D3E6DD", "#9CC7B6", "#6FA595", "#3F7A6B", "#2B5C53", "#17403D"];
  var REQ = "../../contact/?topic=qpcr&about=instrument";

  // ---------------------------------------------------------------- state
  var CTH = { effLo: "90", effHi: "110", r2: "0.98", resid: "0.5", lod: "95" };
  function fresh(mode) {
    return {
      files: [], nextId: 1, samples: {}, targets: {}, excluded: {}, control: "", calSample: "", err: "sem", scale: "log", sdMax: "0.3", cqMax: "35", pvals: true, onlyFlagged: false, example: false,
      mode: mode === "curve" || mode === "melt" ? mode : "rel", ser: {}, curGene: "", cth: JSON.parse(JSON.stringify(CTH)), tplVol: "2", preDil: "1"
    };
  }
  function withDefaults(st) {
    var d = fresh(st.mode);
    Object.keys(d).forEach(function (k) { if (st[k] == null) st[k] = d[k]; });
    Object.keys(CTH).forEach(function (k) { if (st.cth[k] == null) st.cth[k] = CTH[k]; });
    if (st.example === true) st.example = "rel";
    return st;
  }
  var state = LM.load(KEY);
  if (!state || !Array.isArray(state.files)) state = fresh();
  withDefaults(state);
  if (/^#standard-curve/.test(location.hash) || /[?&]mode=curve/.test(location.search)) state.mode = "curve";
  if (/^#melt-curve/.test(location.hash) || /[?&]mode=melt/.test(location.search)) state.mode = "melt";
  var res = null, selRow = null, lastErr = "", SM = {}, curves = {};

  function save() {
    // grids can be large; keep them only while they fit
    var copy = JSON.parse(JSON.stringify(state));
    LM.save(KEY, copy);
  }

  // ---------------------------------------------------------------- loading
  function rawWells() {
    var out = [];
    state.files.forEach(function (f) {
      (f.wells || []).forEach(function (w) {
        out.push({ uid: f.id + ":" + w.row, file: f.id, fileName: f.name, well: w.well, sample: w.sample, target: w.target, cq: w.cq, und: w.und, cqRaw: w.cqRaw, task: w.task, task0: w.task, qty: w.qty, omit: w.omit, group: w.group });
      });
    });
    return out;
  }
  // ---- dilution series: which wells are standards, and their quantities (file values, names like 1e6, or typed)
  function serKey(w) { return w.task0 === "standard" ? "@" + (w.qty > 0 ? (+w.qty).toPrecision(6) : "?" + (w.sample || "")) : w.sample; }
  function qtyInput(v) { return !(v > 0) ? "" : v >= 1e4 || v < 1e-3 ? v.toExponential().replace("e+", "e").replace(/\.?0+e/, "e") : String(+v.toPrecision(6)); }
  function serCfg(t) { return (state.ser[t] = state.ser[t] || { rows: {}, unit: "", len: "", kind: "ds", hi: "", lo: "" }); }
  function seriesMap(raw) {
    var M = {};
    raw.forEach(function (w) {
      if (!w.target) return;
      if (w.task0 !== "standard" && !(w.task0 === "unknown" && w.sample)) return;
      var g = M[w.target] = M[w.target] || { rows: {}, order: [], hasFileStd: false };
      var k = serKey(w), r = g.rows[k];
      if (!r) {
        r = g.rows[k] = { key: k, wells: [], fileStd: w.task0 === "standard", fileQty: w.task0 === "standard" ? w.qty : NaN, sample: w.sample || "", guess: w.task0 === "unknown" ? Q.qtyFromName(w.sample) : null };
        g.order.push(k);
      }
      r.wells.push(w);
      if (r.fileStd) g.hasFileStd = true;
    });
    Object.keys(M).forEach(function (t) {
      var g = M[t], cfg = (state.ser[t] || {}).rows || {};
      // names count as a dilution series only when they clearly are one: 3 or more, one dilution factor, 100-fold or more
      var qs = [];
      g.order.forEach(function (k) { var r = g.rows[k]; if (r.guess && qs.indexOf(r.guess.qty) < 0) qs.push(r.guess.qty); });
      qs.sort(function (a, b) { return b - a; });
      var ok = !g.hasFileStd && qs.length >= 3 && qs[0] / qs[qs.length - 1] >= 100;
      for (var i = 1; ok && i < qs.length; i++) if (Math.abs(qs[i - 1] / qs[i] / (qs[0] / qs[1]) - 1) > 0.02 || qs[0] / qs[1] < 1.5) ok = false;
      g.guessed = ok;
      var units = {};
      g.order.forEach(function (k) {
        var r = g.rows[k], c = cfg[k];
        var def = r.fileStd || (ok && !!r.guess);
        r.use = c && c.use != null ? c.use : def;
        r.auto = !(c && c.use != null) && def && !r.fileStd;
        r.qtyStr = c && c.qty != null ? c.qty : r.fileStd ? qtyInput(r.fileQty) : r.guess && ok ? qtyInput(r.guess.qty) : "";
        r.qty = Q.parseQty(r.qtyStr);
        if (ok && r.guess && r.guess.unit) units[r.guess.unit] = 1;
        var cqs = r.wells.filter(function (w) { return w.cq != null && !w.omit && !state.excluded[w.uid]; }).map(function (w) { return w.cq; });
        r.meanCq = cqs.length ? Q.mean(cqs) : null;
      });
      var u = Object.keys(units);
      g.unitGuess = u.length === 1 ? u[0] : "";
    });
    return M;
  }
  function allWells() {
    var raw = rawWells();
    SM = seriesMap(raw);
    raw.forEach(function (w) {
      var g = SM[w.target], r = g && g.rows[serKey(w)];
      if (!r) return;
      if (r.use) { w.task = "standard"; w.qty = r.qty > 0 ? r.qty : NaN; }
      else if (r.fileStd) w.task = "other";
    });
    return raw;
  }
  function unitOf(t) { var c = state.ser[t]; return (c && c.unit) || (SM[t] && SM[t].unitGuess) || "copies"; }
  function fileStem(n) { return String(n || "").replace(/\.[^.]+$/, "").replace(/[_\s-]+(results?|export|cq|ct|cp)$/i, ""); }

  function addParsed(name, p) {
    var f = { id: state.nextId++, name: name, instrument: p.instrument, format: p.format || "", sheet: p.sheet || "" };
    if (p.wells) { // RDML
      f.wells = p.wells.map(function (w, i) { w.row = i; return w; });
    } else {
      f.grid = p.grid; f.det = p.det;
      if (f.det.kind === "long" && f.det.map.target == null && f.det.map.fluor == null) f.fileTarget = fileStem(name);
      f.wells = Q.extract(f.grid, f.det, { fileTarget: f.fileTarget });
    }
    if (!f.wells.length) throw new Error("Columns were found, but no rows with a sample and a Cq value.");
    state.files.push(f);
    adopt();
    return f;
  }
  function reextract(f) {
    if (!f.grid) return;
    f.wells = Q.extract(f.grid, f.det, { fileTarget: f.fileTarget });
    adopt();
  }
  // fill sample and gene tables with anything new; guess groups, references and the control
  function adopt() {
    var W = allWells(), seenS = {}, seenT = {}, newS = [];
    W.forEach(function (w) {
      if (w.target) seenT[w.target] = 1;
      if (w.task !== "unknown" || !w.sample) return;
      seenS[w.sample] = 1;
      if (!state.samples[w.sample]) {
        var sp = Q.splitName(w.sample);
        state.samples[w.sample] = { group: w.group || sp.group, rep: w.group ? "" : sp.rep, use: true, auto: !w.group };
        newS.push(w.sample);
      }
    });
    // one group for everything is useless: fall back to one group per sample name
    var autos = Object.keys(state.samples).filter(function (s) { return state.samples[s].auto; });
    var gs = {};
    autos.forEach(function (s) { gs[state.samples[s].group] = 1; });
    if (autos.length > 1 && Object.keys(gs).length === 1 && newS.length) {
      autos.forEach(function (s) { state.samples[s].group = s; state.samples[s].rep = ""; });
    }
    Object.keys(state.samples).forEach(function (s) { if (!seenS[s]) delete state.samples[s]; });
    Object.keys(seenT).forEach(function (t) {
      if (state.targets[t]) return;
      var std = W.filter(function (w) { return w.target === t && w.task === "standard" && w.qty > 0 && w.cq != null; });
      state.targets[t] = { role: Q.REF_NAMES.test(t.replace(/\s+/g, "")) || Q.REF_NAMES.test(t) ? "ref" : "goi", eff: std.length >= 3 ? "curve" : "auto", typed: "" };
    });
    Object.keys(state.targets).forEach(function (t) { if (!seenT[t]) delete state.targets[t]; });
    var groups = groupList();
    if (groups.indexOf(state.control) < 0) {
      state.control = groups.filter(function (g) { return Q.CTRL_NAMES.test(g.trim()); })[0] || groups[0] || "";
    }
    if (state.calSample && !state.samples[state.calSample]) state.calSample = "";
    var genes = Object.keys(SM).sort();
    if (genes.indexOf(state.curGene) < 0) {
      state.curGene = genes.filter(function (t) { return SM[t].order.some(function (k) { return SM[t].rows[k].use; }); })[0] || genes[0] || "";
    }
  }
  function groupList() {
    var out = [];
    Object.keys(state.samples).forEach(function (s) { var o = state.samples[s]; if (o.use !== false && o.group && out.indexOf(o.group) < 0) out.push(o.group); });
    return out;
  }

  function readFiles(list) {
    var arr = Array.prototype.slice.call(list), msgs = [];
    var chain = Promise.resolve();
    arr.forEach(function (file) {
      chain = chain.then(function () {
        return file.arrayBuffer().then(function (buf) { return Q.readAny(file.name, buf); }).then(function (p) {
          if (p.record) { openRecord(p.record, file.name); msgs.push(file.name + ": record opened"); return; }
          if (state.example) { state = fresh(state.mode); }
          var f = addParsed(file.name, p);
          msgs.push(file.name + ": " + f.instrument + ", " + f.wells.length + " wells");
        }).catch(function (e) { msgs.push("✗ " + file.name + ": " + e.message); });
      });
    });
    return chain.then(function () { loadMsg(msgs); render(); });
  }
  function loadMsg(msgs) {
    var bad = msgs.some(function (m) { return m.charAt(0) === "✗"; });
    $("loadMsg").innerHTML = msgs.map(function (m) { return "<span" + (m.charAt(0) === "✗" ? ' class="bad"' : "") + ">" + esc(m) + "</span>"; }).join("") +
      (bad ? ' <span>Your instrument not recognised? <a href="' + REQ + '">Ask for it to be added</a>.</span>' : "");
  }
  function usePaste() {
    var t = $("pasteText").value;
    if (!t.trim()) return;
    try {
      var grid = Q.textGrid(t), det = Q.detect(grid);
      if (!det) throw new Error("No column of Cq / Ct values was found. Include the header row.");
      if (state.example) state = fresh(state.mode);
      var f = addParsed("Pasted table", { grid: grid, det: det, instrument: Q.instrument(grid, det), format: "paste" });
      loadMsg(["Pasted table: " + f.instrument + ", " + f.wells.length + " wells"]);
      $("pasteText").value = "";
    } catch (e) { loadMsg(["✗ Pasted table: " + e.message]); }
    render();
  }
  var EXAMPLES = {
    rel: { file: "example-quantstudio.txt", note: "Showing an example run (QuantStudio export, LPS-stimulated macrophages, IL6 and MYC against GAPDH and ACTB). Open your own file to replace it." },
    curve: { file: "example-cfx-standard-curve.csv", note: "Showing an example run (Bio-Rad CFX export): a plasmid standard for the bacterial 16S rRNA gene, 10⁸ to 10 copies in triplicate, and eight stool DNA samples. Open your own file to replace it." }
  };
  function loadExample(which) {
    which = which === "curve" ? "curve" : "rel";
    var ex = EXAMPLES[which];
    return fetch(ex.file).then(function (r) { if (!r.ok) throw new Error("not found"); return r.text(); }).then(function (t) {
      state = fresh(state.mode);
      var grid = Q.textGrid(t), det = Q.detect(grid);
      addParsed(ex.file, { grid: grid, det: det, instrument: Q.instrument(grid, det), format: "text" });
      state.example = which;
      if (which === "curve") state.preDil = "10";
      $("loadMsg").innerHTML = "";
      render();
    }).catch(function () { loadMsg(["✗ The example file could not be loaded."]); });
  }
  function useSeries() {
    var t = $("seriesText").value, gene = $("seriesGene").value.trim() || "Assay";
    if (!t.trim()) return;
    var p = Q.parseSeries(t, gene);
    if (!p.wells.some(function (w) { return w.task === "standard"; })) { loadMsg(["✗ Pasted series: no row starting with a quantity and followed by Cq values was found."]); return; }
    if (state.example) state = fresh(state.mode);
    var f = addParsed("Pasted series (" + gene + ")", { wells: p.wells, instrument: "Pasted dilution series", format: "paste" });
    state.curGene = gene;
    var nStd = f.wells.filter(function (w) { return w.task === "standard"; }).length;
    loadMsg(["Pasted series: " + nStd + " standard wells, " + (f.wells.length - nStd) + " sample wells for " + gene + (p.bad ? " · " + p.bad + " row" + (p.bad > 1 ? "s" : "") + " skipped (text where a Cq should be)" : "")]);
    $("seriesText").value = "";
    render();
  }

  // ---------------------------------------------------------------- analysis
  function coreInput() {
    var targets = {};
    Object.keys(state.targets).forEach(function (t) {
      var o = state.targets[t];
      targets[t] = { role: o.role, eff: o.eff === "typed" ? (o.typed || "auto") : o.eff };
    });
    var samples = {};
    Object.keys(state.samples).forEach(function (s) { samples[s] = { group: (state.samples[s].group || "").trim(), use: state.samples[s].use !== false }; });
    return {
      wells: allWells(), samples: samples, targets: targets, excluded: state.excluded,
      control: state.control, calSample: state.calSample, sdMax: LM.parse(state.sdMax) || 0.3, cqMax: LM.parse(state.cqMax) || 35, conf: 0.95,
      curves: curveOverrides()
    };
  }
  function thr(k) { var v = LM.parse(state.cth[k]); return isFinite(v) ? v : LM.parse(CTH[k]); }
  function curveOpts(t) {
    var c = serCfg(t), hi = Q.parseQty(c.hi), lo = Q.parseQty(c.lo);
    return { r2Min: thr("r2"), resid: thr("resid"), lodRate: thr("lod") / 100, sdMax: LM.parse(state.sdMax) || 0.3, effLo: thr("effLo"), effHi: thr("effHi"), conf: 0.95, range: hi > 0 && lo > 0 ? { hi: hi, lo: lo } : null };
  }
  function computeCurves(W) {
    curves = {};
    Object.keys(SM).forEach(function (t) {
      var pts = W.filter(function (w) { return w.target === t && w.task === "standard"; }).map(function (w) {
        return { uid: w.uid, qty: w.qty, cq: w.cq, well: w.well, excluded: !!(w.omit || state.excluded[w.uid]), omit: !!w.omit };
      });
      if (pts.length) curves[t] = Q.stdCurve(pts, curveOpts(t));
    });
  }
  function curveOverrides() {
    var o = {};
    Object.keys(curves).forEach(function (t) { var c = Q.curveForEff(curves[t]); if (c) o[t] = c; });
    return o;
  }

  // ---------------------------------------------------------------- formatting
  function f2(x) { return x == null || !isFinite(x) ? "—" : x.toFixed(2); }
  function fc(x) { return x == null || !isFinite(x) ? "—" : LM.fmt(x, 3); }
  function pFmt(p) { if (p == null || !isFinite(p)) return "—"; return p < 0.001 ? "< 0.001" : p < 0.01 ? p.toFixed(3) : p.toFixed(2); }
  function errName() { return { sem: "SEM", sd: "SD", ci: "95% CI" }[state.err]; }
  function flagHtml(fl) { return '<span class="pp-flag" title="' + esc(fl[1]) + '">' + esc(fl[0]) + "</span>"; }
  function tcolor(t) { var ts = Object.keys(state.targets).sort(); return PAL[ts.indexOf(t) % PAL.length]; }

  // ---------------------------------------------------------------- render
  function render() {
    var has = state.files.length > 0;
    document.body.classList.toggle("qp-empty", !has);
    setModeUi();
    renderFiles();
    if (has) {
      try { computeCurves(allWells()); res = Q.analyze(coreInput()); lastErr = ""; }
      catch (e) { res = null; lastErr = e.message; }
    } else { res = null; SM = {}; curves = {}; }
    renderDesign();
    renderQC();
    renderResults();
    renderCurve();
    $("exampleNote").hidden = !state.example;
    if (state.example) $("exampleNote").textContent = EXAMPLES[state.example === "curve" ? "curve" : "rel"].note;
    save();
  }
  function setModeUi() {
    var cur = state.mode === "curve", melt = state.mode === "melt";
    document.body.classList.toggle("qp-mode-curve", cur);
    document.body.classList.toggle("qp-mode-melt", melt);
    $("tabRel").setAttribute("aria-selected", cur || melt ? "false" : "true");
    $("tabCur").setAttribute("aria-selected", cur ? "true" : "false");
    $("tabMelt").setAttribute("aria-selected", melt ? "true" : "false");
    $("seriesPaste").hidden = !cur;
  }
  function setMode(m, gene) {
    state.mode = m === "curve" || m === "melt" ? m : "rel";
    if (gene && SM[gene]) state.curGene = gene;
    try { history.replaceState(null, "", location.pathname + location.search.replace(/([?&])mode=(curve|melt)&?/, "$1").replace(/[?&]$/, "") + (state.mode === "curve" ? "#standard-curve" : state.mode === "melt" ? "#melt-curve" : "")); } catch (e) { /* file:// */ }
    if (window.gtag) gtag("event", "qpcr_mode", { mode: state.mode });
    render();
  }

  function renderFiles() {
    var box = $("files");
    if (!state.files.length) { box.innerHTML = ""; return; }
    box.innerHTML = state.files.map(function (f) {
      var ts = {}, ss = {}, std = 0, ntc = 0;
      f.wells.forEach(function (w) { if (w.target) ts[w.target] = 1; if (w.task === "unknown") ss[w.sample] = 1; if (w.task === "standard") std++; if (w.task === "ntc" || w.task === "nrt") ntc++; });
      var h = '<div class="qp-file" data-f="' + f.id + '"><div class="qp-file-h"><b>' + esc(f.name) + "</b>" +
        '<span class="qp-inst">' + esc(f.instrument) + (f.sheet ? " · sheet “" + esc(f.sheet) + "”" : "") + "</span>" +
        '<button type="button" class="c-x" data-rm="' + f.id + '" aria-label="Remove ' + esc(f.name) + '">×</button></div>' +
        '<div class="qp-file-s">' + f.wells.length + " wells · " + Object.keys(ss).length + " samples · " + Object.keys(ts).length + " genes" +
        (std ? " · " + std + " standards" : "") + (ntc ? " · " + ntc + " NTC/NRT" : "") + "</div>";
      if (f.grid && f.det && f.det.kind === "long") {
        var opts = function (role) {
          var cur = f.det.map[role];
          return '<option value="">—</option>' + f.det.header.map(function (c, i) { return c ? '<option value="' + i + '"' + (cur === i ? " selected" : "") + ">" + esc(c) + "</option>" : ""; }).join("");
        };
        var roles = [["sample", "SAMPLE"], ["target", "GENE"], ["cq", "Cq"], ["well", "WELL"], ["task", "TYPE"], ["qty", "STD QUANTITY"]];
        h += '<details class="qp-map"><summary>COLUMNS USED</summary><div class="qp-map-g">' + roles.map(function (r) {
          return '<label><span>' + r[1] + '</span><select data-map="' + r[0] + '" data-f="' + f.id + '">' + opts(r[0]) + "</select></label>";
        }).join("") + "</div></details>";
        if (f.det.map.target == null) {
          h += '<label class="qp-ft">No gene column in this file — gene name for all its wells: <input type="text" class="pp-in" data-ft="' + f.id + '" value="' + esc(f.fileTarget || "") + '"></label>';
        }
      } else if (f.det && f.det.kind === "wide") {
        h += '<div class="qp-file-s">Read as a table of samples (rows) × genes (columns); repeated sample rows are technical replicates.</div>';
      }
      return h + "</div>";
    }).join("");
  }

  function renderDesign() {
    var sNames = Object.keys(state.samples);
    var groups = groupList();
    $("sampleRows").innerHTML = sNames.map(function (s) {
      var o = state.samples[s];
      return "<tr" + (o.use === false ? ' class="is-off"' : "") + '><td class="nm">' + esc(s) + "</td>" +
        '<td><input type="text" class="pp-in" data-sg="' + esc(s) + '" value="' + esc(o.group || "") + '" aria-label="Group of ' + esc(s) + '"></td>' +
        '<td class="u"><input type="checkbox" data-su="' + esc(s) + '"' + (o.use !== false ? " checked" : "") + ' aria-label="Use ' + esc(s) + '"></td></tr>';
    }).join("");
    $("sampleCount").textContent = sNames.length ? sNames.length + " samples · " + groups.length + " groups" : "";
    var W = allWells();
    $("targetRows").innerHTML = Object.keys(state.targets).sort().map(function (t) {
      var o = state.targets[t], e = res && res.eff[t];
      var hasStd = W.some(function (w) { return w.target === t && w.task === "standard"; });
      var effSay = e ? "E = " + e.E.toFixed(3) + " · " + e.pct.toFixed(1) + "%" : "";
      return '<tr><td class="nm"><i class="qp-dot" style="background:' + tcolor(t) + '"></i>' + esc(t) + "</td>" +
        '<td><select data-tr="' + esc(t) + '" aria-label="Role of ' + esc(t) + '">' +
        [["goi", "Target gene"], ["ref", "Reference gene"], ["skip", "Leave out"]].map(function (x) { return '<option value="' + x[0] + '"' + (o.role === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select></td>" +
        '<td><select data-te="' + esc(t) + '" aria-label="Efficiency of ' + esc(t) + '">' +
        '<option value="auto"' + (o.eff === "auto" ? " selected" : "") + ">100% (E = 2)</option>" +
        '<option value="curve"' + (o.eff === "curve" ? " selected" : "") + (hasStd ? "" : " disabled") + ">From standard curve</option>" +
        '<option value="typed"' + (o.eff === "typed" ? " selected" : "") + ">Enter value</option></select>" +
        (o.eff === "typed" ? ' <input type="text" class="pp-in qp-eff" data-tt="' + esc(t) + '" value="' + esc(o.typed || "") + '" placeholder="95 or 1.95" inputmode="decimal" aria-label="Efficiency value for ' + esc(t) + '">' : "") +
        "</td>" +
        '<td class="n">' + (o.role === "skip" ? "" : esc(effSay)) + (e && e.flags.length && o.role !== "skip" ? " " + e.flags.map(flagHtml).join(" ") : "") + "</td></tr>";
    }).join("");

    var ctl = $("control");
    ctl.innerHTML = groups.map(function (g) { return '<option value="' + esc(g) + '"' + (g === state.control ? " selected" : "") + ">" + esc(g) + "</option>"; }).join("");
    var cs = $("calSample");
    cs.innerHTML = '<option value="">Mean of the control group</option>' + sNames.filter(function (s) { return state.samples[s].use !== false; }).map(function (s) {
      return '<option value="' + esc(s) + '"' + (s === state.calSample ? " selected" : "") + ">One sample: " + esc(s) + "</option>";
    }).join("");
    setSeg("errSeg", state.err); setSeg("scaleSeg", state.scale);
    $("sdMax").value = state.sdMax; $("cqMax").value = state.cqMax; $("pvals").checked = !!state.pvals;
  }
  function setSeg(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); }); }

  // ---------- QC
  function renderQC() {
    if (!res) { ["plates", "repRows", "effBox", "refBox", "ntcBox"].forEach(function (id) { $(id).innerHTML = ""; }); $("qcSum").textContent = ""; return; }
    // plate maps
    var flaggedUid = {};
    res.reps.forEach(function (r) { if (r.suggest) flaggedUid[r.suggest] = 1; });
    var W = allWells();
    $("plates").innerHTML = state.files.map(function (f) {
      var ws = W.filter(function (w) { return w.file === f.id && /^[A-P]\d{1,2}$/.test(w.well); });
      if (!ws.length) return "";
      var big = ws.some(function (w) { return w.well.charCodeAt(0) > 72 || +w.well.slice(1) > 12; });
      var R = big ? 16 : 8, C = big ? 24 : 12, at = {};
      ws.forEach(function (w) { (at[w.well] = at[w.well] || []).push(w); });
      var h = '<div class="qp-plate-k">' + esc(f.name) + (big ? " · 384" : " · 96") + '</div><div class="mm-wrap"><table class="qp-plate' + (big ? " is-384" : "") + '"><thead><tr><th></th>';
      for (var c = 1; c <= C; c++) h += "<th>" + c + "</th>";
      h += "</tr></thead><tbody>";
      for (var r = 0; r < R; r++) {
        var L = String.fromCharCode(65 + r);
        h += "<tr><th>" + L + "</th>";
        for (c = 1; c <= C; c++) {
          var list = at[L + c];
          if (!list) { h += '<td class="e"></td>'; continue; }
          var w0 = list[0], ex = list.every(function (w) { return w.omit || state.excluded[w.uid]; });
          var tip = list.map(function (w) { return L + c + " · " + (w.sample || "—") + " · " + (w.target || "—") + " · " + (w.task === "unknown" ? "" : w.task.toUpperCase() + " · ") + "Cq " + (w.cq == null ? (w.cqRaw || "none") : w.cq.toFixed(2)) + (w.omit ? " · omitted in instrument" : ""); }).join("\n");
          var mark = w0.task === "standard" ? "S" : w0.task === "ntc" ? "N" : w0.task === "nrt" ? "R" : "";
          h += '<td><button type="button" class="qp-w' + (ex ? " is-ex" : "") + (list.some(function (w) { return flaggedUid[w.uid]; }) ? " is-flag" : "") + (w0.cq == null ? " is-und" : "") +
            '" data-well="' + esc(f.id + "|" + L + c) + '" title="' + esc(tip) + '" style="border-top-color:' + tcolor(w0.target) + '">' +
            (mark ? "<i>" + mark + "</i>" : "") + (big ? "" : (w0.cq == null ? "–" : w0.cq.toFixed(1))) + "</button></td>";
        }
        h += "</tr>";
      }
      return h + "</tbody></table></div>";
    }).join("");
    $("plateLegend").innerHTML = Object.keys(state.targets).sort().map(function (t) { return '<span><i class="qp-dot" style="background:' + tcolor(t) + '"></i>' + esc(t) + "</span>"; }).join("") +
      '<span><b>S</b> standard</span><span><b>N</b> NTC</span><span><b>R</b> no-RT</span><span class="qp-lg-ex">excluded</span><span class="qp-lg-fl">suggested outlier</span>';

    // replicate table
    var reps = res.reps.filter(function (r) { return !state.onlyFlagged || r.flags.length || r.nEx; });
    var nFlag = res.reps.filter(function (r) { return r.flags.length; }).length;
    $("repRows").innerHTML = reps.map(function (r) {
      var chips = r.wells.map(function (w) {
        var ex = w.omit || state.excluded[w.uid];
        return '<button type="button" class="qp-chip' + (ex ? " is-ex" : "") + (r.suggest === w.uid ? " is-flag" : "") + (w.cq == null ? " is-und" : "") + '" data-uid="' + esc(w.uid) + '"' +
          (w.omit ? " disabled" : "") + ' title="' + esc((w.well ? w.well + " · " : "") + (ex ? (w.omit ? "omitted in the instrument software" : "excluded — click to use again") : "click to exclude this well")) + '">' +
          (w.cq == null ? "und." : w.cq.toFixed(2)) + "</button>";
      }).join("");
      return '<tr class="' + (r.flags.length ? "is-warn" : "") + '"><td class="nm" data-l="SAMPLE">' + esc(r.sample) + '</td><td class="nm" data-l="GENE"><i class="qp-dot" style="background:' + tcolor(r.target) + '"></i>' + esc(r.target) + "</td>" +
        '<td class="qp-chips" data-l="WELLS">' + chips + (r.suggest ? ' <span class="qp-sug">drop the red one?</span>' : "") + "</td>" +
        '<td class="n" data-l="MEAN">' + f2(r.mean) + '</td><td class="n" data-l="SD">' + (isFinite(r.sd) ? r.sd.toFixed(3) : "—") + "</td>" +
        '<td class="ck" data-l="CHECK">' + (r.flags.length ? r.flags.map(flagHtml).join(" ") : '<span class="dt-ok">✓</span>') + "</td></tr>";
    }).join("") || '<tr><td colspan="6" class="qp-none">' + (state.onlyFlagged ? "No flagged replicates." : "No sample wells.") + "</td></tr>";
    var nEx = Object.keys(state.excluded).length;
    $("qcSum").textContent = res.reps.length + " sample × gene sets · " + nFlag + " flagged · " + nEx + " well" + (nEx === 1 ? "" : "s") + " excluded by you";
    $("onlyFlagged").checked = !!state.onlyFlagged;

    // efficiency curves
    var effT = Object.keys(res.eff).filter(function (t) { return res.eff[t].curve && res.eff[t].curve.points.length >= 3; });
    $("effBox").innerHTML = effT.length ? effT.map(function (t) {
      var c = res.eff[t].curve, fit = c.fit;
      return '<div class="qp-curve"><div class="qp-curve-h"><b>' + esc(t) + "</b> " + (isFinite(c.E) ? "slope " + fit.slope.toFixed(3) + " · E = " + c.E.toFixed(3) + " · <b>" + c.pct.toFixed(1) + "%</b> · R² " + fit.r2.toFixed(4) + " · " + c.levels + " levels" : "no usable slope") +
        (state.targets[t] && state.targets[t].eff !== "curve" ? ' <span class="pp-flag is-info">NOT USED</span>' : "") + ' <button type="button" class="lm-link qp-oc" data-opencurve="' + esc(t) + '">OPEN CURVE</button></div>' + curveSvg(c, t) +
        (res.eff[t].flags.length ? '<div class="qp-curve-f">' + res.eff[t].flags.map(flagHtml).join(" ") + "</div>" : "") + "</div>";
    }).join("") : '<p class="cs-hint">No standard-curve wells in the file. Efficiencies are 100% unless you enter measured values in step 2, or measure them in the <button type="button" class="lm-link" data-mode="curve">STANDARD CURVE</button> tab.</p>';

    // reference stability
    var rb = "";
    if (res.genorm) {
      rb += '<table class="pp-table qp-small"><thead><tr><th>REFERENCE</th><th class="n">geNorm M</th><th>READS AS</th></tr></thead><tbody>' + res.genorm.map(function (g) {
        return '<tr><td class="nm">' + esc(g.target) + '</td><td class="n">' + g.M.toFixed(3) + "</td><td>" + (g.M < 0.5 ? "stable (≤ 0.5, homogeneous samples)" : g.M < 1 ? "acceptable for tissue (< 1)" : "unstable — check this gene") + "</td></tr>";
      }).join("") + '</tbody></table><p class="cs-hint">M from ' + res.genormN + " samples (Vandesompele 2002). With two references both get the same M.</p>";
    } else if (res.refs.length === 1) rb += '<p class="cs-hint">One reference gene: stability can\'t be checked against another reference. MIQE recommends two or more, validated for your samples.</p>';
    if (res.refShift) {
      rb += '<p class="cs-hint">Reference level by group (mean log₂ of the reference quantities): ' + res.refShift.groups.map(function (g) { return esc(g.group) + " " + (g.mean >= 0 ? "+" : "") + g.mean.toFixed(2); }).join(" · ") +
        " — spread " + res.refShift.range.toFixed(2) + (res.refShift.range > 0.5 ? ' <span class="pp-flag">REFERENCE SHIFT</span>' : " ✓") + "</p>";
    }
    $("refBox").innerHTML = rb;

    // NTC
    $("ntcBox").innerHTML = res.ntc.length ? '<table class="pp-table qp-small"><thead><tr><th>WELL</th><th>GENE</th><th>TYPE</th><th class="n">Cq</th><th>CHECK</th></tr></thead><tbody>' + res.ntc.map(function (o) {
      return '<tr><td>' + esc(o.well || o.sample || "") + '</td><td class="nm">' + esc(o.target) + "</td><td>" + o.task.toUpperCase() + '</td><td class="n">' + (o.cq == null ? "none" : o.cq.toFixed(2)) + "</td><td>" +
        (o.verdict === "clean" ? '<span class="dt-ok">✓ no amplification</span>' : o.verdict === "warn" ? '<span class="pp-flag">WITHIN 5 CYCLES</span>' : '<span class="pp-flag is-info">LATE</span> ' + (isFinite(o.gap) ? o.gap.toFixed(1) + " cycles after the latest sample" : "")) + "</td></tr>";
    }).join("") + "</tbody></table>" : '<p class="cs-hint">No NTC or no-RT wells marked in the file.</p>';
  }

  function curveSvg(c, t) {
    var W = 360, H = 170, ml = 40, mr = 10, mt = 10, mb = 30;
    var xs = c.points.map(function (p) { return Math.log10(p.qty); }), ys = c.points.map(function (p) { return p.cq; });
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs)); if (x1 === x0) x1++;
    var y0 = Math.floor(Math.min.apply(null, ys) - 0.5), y1 = Math.ceil(Math.max.apply(null, ys) + 0.5);
    var X = function (v) { return ml + (v - x0) / (x1 - x0) * (W - ml - mr); }, Y = function (v) { return mt + (y1 - v) / (y1 - y0) * (H - mt - mb); };
    var s = '<svg class="qp-cv" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Standard curve for ' + esc(t) + '">';
    for (var k = x0; k <= x1; k++) s += '<line x1="' + X(k) + '" x2="' + X(k) + '" y1="' + mt + '" y2="' + (H - mb) + '" class="g"/><text x="' + X(k) + '" y="' + (H - mb + 14) + '" text-anchor="middle">10' + supNum(k) + "</text>";
    var step = y1 - y0 > 12 ? 4 : 2;
    for (k = Math.ceil(y0 / step) * step; k <= y1; k += step) s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(k) + '" y2="' + Y(k) + '" class="g"/><text x="' + (ml - 5) + '" y="' + (Y(k) + 4) + '" text-anchor="end">' + k + "</text>";
    s += '<text x="' + (W / 2 + ml / 2) + '" y="' + (H - 3) + '" text-anchor="middle" class="ax">quantity (log scale)</text><text x="10" y="' + (mt + 8) + '" class="ax">Cq</text>';
    if (isFinite(c.fit.slope)) s += '<line x1="' + X(x0) + '" y1="' + Y(c.fit.intercept + c.fit.slope * x0) + '" x2="' + X(x1) + '" y2="' + Y(c.fit.intercept + c.fit.slope * x1) + '" class="fit"/>';
    c.points.forEach(function (p) { s += '<circle cx="' + X(Math.log10(p.qty)) + '" cy="' + Y(p.cq) + '" r="3.5" class="pt"/>'; });
    return s + "</svg>";
  }
  function supNum(n) { return String(n).split("").map(function (ch) { return { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" }[ch] || ch; }).join(""); }

  // ---------- results
  function renderResults() {
    var warnBox = $("warnings");
    if (!res) {
      $("chart").innerHTML = state.files.length ? "" : '<p class="qp-wait">Open an export file, paste a table, or try the example — the results appear here.</p>';
      $("resRows").innerHTML = ""; $("perRows").innerHTML = ""; $("work").innerHTML = ""; warnBox.innerHTML = lastErr ? "<li>" + esc(lastErr) + "</li>" : "";
      setExport(false); return;
    }
    var notes = res.warnings.map(function (w) { return "<li><b>" + esc(w[0]) + "</b> " + esc(w[1]) + "</li>"; });
    if (res.assumed.length && res.gois.length && res.refs.length) notes.push('<li class="info"><b>EFFICIENCY 100%</b> Assumed for ' + esc(res.assumed.join(", ")) + " — this is the 2<sup>−ΔΔCq</sup> (Livak) method. Enter measured efficiencies in step 2 if you have them.</li>");
    var oneRep = res.groups.filter(function (g) { return g.n === 1; }).length;
    if (oneRep) notes.push('<li class="info"><b>ONE SAMPLE PER GROUP</b> Error bars show only the technical error of the wells — they say nothing about biological variation, and no p-values are given.</li>');
    if (res.groupNames.length < 2 && res.gois.length) notes.push("<li><b>ONE GROUP</b> Put the samples into at least two groups in step 2 to compare them.</li>");
    warnBox.innerHTML = notes.join("");

    var ok = res.groups.some(function (g) { return g.n > 0; });
    $("chart").innerHTML = ok ? chartSvg() : '<p class="qp-wait">Nothing to plot yet — see the notes above.</p>';
    setExport(ok);

    // genes that can go to the figure maker
    var pg = $("plotGene"), was = pg.value;
    pg.innerHTML = res.gois.filter(function (t) { return res.perSample.some(function (r) { return r.target === t && !r.skip; }); }).map(function (t) { return "<option" + (t === was ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("");
    $("toPlot").disabled = !pg.options.length;

    // group table
    $("resRows").innerHTML = res.groups.map(function (g) {
      var b = Q.bar(g, state.err);
      if (!g.n) return '<tr class="is-err"><td class="nm">' + esc(g.target) + '</td><td class="nm">' + esc(g.group) + '</td><td class="n">0</td><td colspan="5">no usable samples</td></tr>';
      return "<tr" + (g.isControl ? ' class="is-ctl"' : "") + '><td class="nm"><i>' + esc(g.target) + '</i></td><td class="nm">' + esc(g.group) + (g.isControl ? ' <small>control</small>' : "") + '</td><td class="n">' + g.n + "</td>" +
        '<td class="n"><b>' + fc(g.fc) + "</b></td>" +
        '<td class="n">' + (b && isFinite(b.h) ? fc(b.lo) + "–" + fc(b.hi) : "—") + "</td>" +
        '<td class="n">' + (Math.abs(g.mean) < 0.005 ? "" : g.mean > 0 ? "+" : "−") + Math.abs(g.mean).toFixed(2) + (b && isFinite(b.h) ? " ± " + b.h.toFixed(2) : "") + "</td>" +
        '<td class="n">' + (g.isControl ? "" : pFmt(g.pAdj)) + "</td></tr>";
    }).join("");
    $("errHead").textContent = g1(errName());
    function g1(s) { return (res.groups.some(function (g) { return g.n === 1; }) ? s + " / tech. SE" : s); }

    // per sample
    $("perRows").innerHTML = res.perSample.map(function (r, i) {
      if (r.skip) return '<tr class="is-err"><td class="nm">' + esc(r.sample) + '</td><td class="nm">' + esc(r.group) + '</td><td class="nm"><i>' + esc(r.target) + '</i></td><td class="n">' + f2(r.cq) + '</td><td colspan="4">not calculated: ' + esc(r.skip) + "</td></tr>";
      return '<tr data-i="' + i + '"' + (selRow === i ? ' class="is-sel"' : "") + '><td class="nm">' + esc(r.sample) + '</td><td class="nm">' + esc(r.group) + '</td><td class="nm"><i>' + esc(r.target) + '</i></td><td class="n">' + f2(r.cq) + '</td><td class="n">' + r.dq.toFixed(3) + '</td><td class="n">' + r.nf.toFixed(3) + '</td><td class="n">' + r.log2.toFixed(3) + '</td><td class="n"><b>' + fc(r.nrq) + "</b></td></tr>";
    }).join("");
    drawWork();
    $("methods").textContent = methodsText();
  }
  function setExport(on) { ["copy", "csv", "png", "svg", "json", "copyMethods", "print"].forEach(function (id) { $(id).disabled = !on; }); }

  function drawWork() {
    var box = $("work");
    var rows = res.perSample;
    var r = rows[selRow];
    if (!r || r.skip) { selRow = null; r = rows.filter(function (x) { return !x.skip; })[0]; if (r) selRow = rows.indexOf(r); }
    if (!r) { box.innerHTML = ""; return; }
    var e = res.eff[r.target], rep = res.repMap[r.sample][r.target];
    var l = function (t) { return Math.log(res.eff[t].E) / Math.LN2; };
    var refParts = res.refs.map(function (t) {
      var rr = res.repMap[r.sample][t];
      return "<tr><td><i>" + esc(t) + "</i></td><td>" + res.eff[t].E.toFixed(3) + "</td><td>" + res.cal[t].toFixed(3) + "</td><td>" + rr.mean.toFixed(3) + "</td><td>" + l(t).toFixed(4) + " × (" + res.cal[t].toFixed(3) + " − " + rr.mean.toFixed(3) + ") = <b>" + (l(t) * (res.cal[t] - rr.mean)).toFixed(4) + "</b></td></tr>";
    }).join("");
    box.innerHTML = '<div class="dt-work-h"><span>WORKING</span><b>' + esc(r.sample) + " · " + esc(r.target) + '</b><span class="dt-work-note">tap another row in the table above</span></div>' +
      '<div class="mm-wrap"><table class="qp-wt"><thead><tr><th>GENE</th><th>E</th><th>Cq CALIBRATOR</th><th>Cq SAMPLE</th><th>log₂ RQ = log₂E × (Cq cal − Cq sample)</th></tr></thead><tbody>' +
      '<tr class="goi"><td><i>' + esc(r.target) + "</i></td><td>" + e.E.toFixed(3) + "</td><td>" + res.cal[r.target].toFixed(3) + "</td><td>" + rep.mean.toFixed(3) + "</td><td>" + l(r.target).toFixed(4) + " × (" + res.cal[r.target].toFixed(3) + " − " + rep.mean.toFixed(3) + ") = <b>" + r.dq.toFixed(4) + "</b></td></tr>" +
      refParts + "</tbody></table></div>" +
      '<dl class="dt-dl"><dt>normalisation factor</dt><dd>log₂ NF = mean of the reference log₂ RQ = <b>' + r.nf.toFixed(4) + "</b>" + (res.refs.length > 1 ? " (geometric mean of " + res.refs.length + " references)" : "") + "</dd>" +
      "<dt>relative expression</dt><dd>log₂ NRQ = " + r.dq.toFixed(4) + " − " + r.nf.toFixed(4) + " = <b>" + r.log2.toFixed(4) + "</b> → NRQ = 2^" + r.log2.toFixed(4) + " = <b>" + LM.fmt(r.nrq, 4) + "</b></dd>" +
      "<dt>technical SE</dt><dd>" + (isFinite(r.se) ? r.se.toFixed(4) + " log₂ units, from the SD of the replicate wells" : "— (single wells)") + "</dd>" +
      "<dt>calibrator</dt><dd>" + (state.calSample ? "sample " + esc(state.calSample) : "mean Cq of the " + esc(res.control) + " group (" + res.calSamples.length + " samples)") + "</dd></dl>" +
      '<p class="dt-work-say">With every E = 2 this is exactly −ΔΔCq. Group fold change = 2 ^ (mean of the samples\' log₂ NRQ) — a geometric mean.</p>';
  }

  // ---------- chart
  function chartSvg(forExport) {
    var gois = res.gois.filter(function (t) { return res.groups.some(function (g) { return g.target === t && g.n; }); });
    var G = res.groupNames, log = state.scale === "log";
    var box = $("chart"), narrow = !forExport && box && box.clientWidth > 0 && box.clientWidth < 620;
    var cols = Math.min(gois.length, narrow ? 1 : 3), rows = Math.ceil(gois.length / cols);
    var pw = Math.max(280, 92 * G.length + 90), ph = 320, W = Math.max(pw * cols, narrow ? 300 : 560), H = ph * rows + 40;
    // shared y range per panel
    function panel(t, px, py) {
      var gs = G.map(function (g) { return res.groups.filter(function (x) { return x.target === t && x.group === g; })[0]; });
      var lo = Infinity, hi = -Infinity;
      gs.forEach(function (g) {
        if (!g || !g.n) return;
        var b = Q.bar(g, state.err);
        var vals = g.values.map(function (v) { return log ? v : Math.pow(2, v); }).concat(b && isFinite(b.h) ? [log ? g.mean - b.h : b.lo, log ? g.mean + b.h : b.hi] : [log ? g.mean : g.fc]);
        vals.forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); });
      });
      var y0, y1, ticks = [];
      if (log) {
        y0 = Math.floor(Math.min(lo, 0) - 0.15); y1 = Math.ceil(Math.max(hi, 0) + 0.15);
        if (y1 - y0 < 2) { y1 = y0 + 2; }
        var st = y1 - y0 > 10 ? 2 : 1;
        for (var k = y0; k <= y1; k += st) ticks.push(k);
      } else {
        y0 = 0; var top = Math.max(hi, 1) * 1.12, mag = Math.pow(10, Math.floor(Math.log10(top))), step = top / mag > 5 ? mag : top / mag > 2 ? mag / 2 : mag / 5;
        y1 = Math.ceil(top / step) * step;
        for (k = 0; k <= y1 + 1e-9; k += step) ticks.push(+k.toPrecision(6));
      }
      var ml = 56, mr = 12, mt = 34, mb = 50, iw = pw - ml - mr, ih = ph - mt - mb;
      var Y = function (v) { return py + mt + (y1 - v) / (y1 - y0) * ih; };
      var bw = Math.min(46, iw / G.length * 0.62), X = function (i) { return px + ml + (i + 0.5) * iw / G.length; };
      var s = '<text x="' + (px + ml) + '" y="' + (py + 18) + '" class="qt">' + esc(t) + "</text>";
      ticks.forEach(function (k) {
        s += '<line x1="' + (px + ml) + '" x2="' + (px + pw - mr) + '" y1="' + Y(k) + '" y2="' + Y(k) + '" class="' + ((log && k === 0) || (!log && k === 1) ? "one" : "g") + '"/>' +
          '<text x="' + (px + ml - 6) + '" y="' + (Y(k) + 4) + '" text-anchor="end" class="tk">' + (log ? tickLog(k) : LM.fmtPlain(k, 3)) + "</text>";
      });
      s += '<line x1="' + (px + ml) + '" x2="' + (px + ml) + '" y1="' + (py + mt) + '" y2="' + (py + mt + ih) + '" class="ax"/>';
      var base = log ? 0 : 0;
      gs.forEach(function (g, i) {
        var cx = X(i), lab = G[i].length > 11 ? G[i].slice(0, 10) + "…" : G[i];
        s += '<text x="' + cx + '" y="' + (py + mt + ih + 18) + '" text-anchor="middle" class="gl">' + esc(lab) + "</text>";
        if (!g || !g.n) { s += '<text x="' + cx + '" y="' + Y((y0 + y1) / 2) + '" text-anchor="middle" class="tk">n/a</text>'; return; }
        s += '<text x="' + cx + '" y="' + (py + mt + ih + 32) + '" text-anchor="middle" class="tk">n = ' + g.n + "</text>";
        var v = log ? g.mean : g.fc, ya = Y(v), yb = Y(base);
        s += '<rect x="' + (cx - bw / 2) + '" y="' + Math.min(ya, yb) + '" width="' + bw + '" height="' + Math.max(1, Math.abs(yb - ya)) + '" fill="' + BAR[i % BAR.length] + '" class="bar"/>';
        var b = Q.bar(g, state.err), top = Math.min(ya, yb);
        if (b && isFinite(b.h) && b.h > 0) {
          var e1 = Y(log ? g.mean - b.h : b.lo), e2 = Y(log ? g.mean + b.h : b.hi);
          s += '<line x1="' + cx + '" x2="' + cx + '" y1="' + e1 + '" y2="' + e2 + '" class="eb"/><line x1="' + (cx - 7) + '" x2="' + (cx + 7) + '" y1="' + e1 + '" y2="' + e1 + '" class="eb"/><line x1="' + (cx - 7) + '" x2="' + (cx + 7) + '" y1="' + e2 + '" y2="' + e2 + '" class="eb"/>';
          top = Math.min(top, e2);
        }
        g.values.forEach(function (val, j) {
          var dx = (j - (g.values.length - 1) / 2) * Math.min(7, bw / Math.max(1, g.values.length));
          var yy = Y(log ? val : Math.pow(2, val));
          s += '<circle cx="' + (cx + dx) + '" cy="' + yy + '" r="3.3" class="dot"><title>' + esc(g.samples[j]) + ": " + LM.fmtPlain(Math.pow(2, val), 4) + "</title></circle>";
          top = Math.min(top, yy);
        });
        if (state.pvals && !g.isControl && g.pAdj != null && isFinite(g.pAdj)) {
          s += '<text x="' + cx + '" y="' + (top - 7) + '" text-anchor="middle" class="pv">p ' + (g.pAdj < 0.001 ? "&lt; 0.001" : "= " + pFmt(g.pAdj)) + "</text>";
        }
      });
      return s;
    }
    var body = "";
    gois.forEach(function (t, i) { body += panel(t, (i % cols) * pw, Math.floor(i / cols) * ph); });
    var yl = "Fold change vs " + (state.calSample ? state.calSample : res.control) + (log ? " (log scale)" : "");
    var foot = "Bars: geometric mean · error bars: " + errName() + " · dots: biological replicates" + (state.pvals ? " · p: Welch t-test vs " + res.control + ", Holm-adjusted" : "");
    var lines = [yl], cur = "", maxc = narrow ? 52 : 110;
    foot.split(" · ").forEach(function (part) { if (cur && (cur + " · " + part).length > maxc) { lines.push(cur); cur = part; } else cur = cur ? cur + " · " + part : part; });
    lines.push(cur);
    H += (lines.length - 2) * 15;
    var css = "text{font-family:'IBM Plex Sans',Helvetica,Arial,sans-serif;fill:#1B2224}.qt{font-size:15px;font-style:italic;font-weight:600}.tk{font-size:11px;fill:#4A5655}.gl{font-size:12px}.pv{font-size:11px;font-family:'IBM Plex Mono',monospace}.g{stroke:#E2DED2;stroke-width:1}.one{stroke:#1B2224;stroke-width:1.2}.ax{stroke:#1B2224;stroke-width:1.2}.bar{stroke:#1B2224;stroke-width:1.2}.eb{stroke:#1B2224;stroke-width:1.4}.dot{fill:#fff;stroke:#1B2224;stroke-width:1.2}.yl{font-size:11px;fill:#4A5655}.ft{font-size:10.5px;fill:#4A5655}";
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Fold change chart"><style>' + css + "</style>" +
      (forExport ? '<rect width="100%" height="100%" fill="#ffffff"/>' : "") + body +
      lines.map(function (l, i) { return '<text x="4" y="' + (H - 8 - (lines.length - 1 - i) * 15) + '" class="ft">' + esc(l) + "</text>"; }).join("") + "</svg>";
    return s;
  }
  function tickLog(k) { var v = Math.pow(2, k); return k >= 0 ? String(v) : k >= -3 ? String(v) : "1/" + Math.pow(2, -k); }

  // ---------- methods text
  function methodsText() {
    if (!res || !res.gois.length || !res.refs.length) return "";
    var inst = state.files.map(function (f) { return f.instrument; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(", ");
    var effs = res.refs.concat(res.gois).map(function (t) {
      var e = res.eff[t];
      if (e.src === "curve") return t + " " + e.pct.toFixed(1) + "% (standard curve, " + e.curve.levels + " levels, R² = " + e.curve.fit.r2.toFixed(3) + ")";
      if (e.src === "value") return t + " " + e.pct.toFixed(1) + "% (entered)";
      return t + " 100% (assumed)";
    }).join("; ");
    var nEx = Object.keys(state.excluded).length;
    var ks = res.reps.map(function (r) { return r.wells.length; }), kmin = Math.min.apply(null, ks), kmax = Math.max.apply(null, ks);
    var ns = res.groups.filter(function (g) { return g.n; }).map(function (g) { return g.n; }), nmin = Math.min.apply(null, ns), nmax = Math.max.apply(null, ns);
    var t = "Relative expression was calculated from quantification cycle (Cq) values" + (inst ? " exported from " + inst : "") + ". " +
      "Technical replicate wells (" + (kmin === kmax ? kmin : kmin + "–" + kmax) + " per sample and gene) were averaged" +
      (nEx ? "; " + nEx + " well" + (nEx > 1 ? "s were" : " was") + " excluded after inspection (replicate SD > " + state.sdMax + " cycles)" : "") + ". " +
      "Amplification efficiencies: " + effs + ". Relative quantities were corrected for these efficiencies and normalised to the " + (res.refs.length > 1 ? "geometric mean of " + res.refs.length + " reference genes (" + res.refs.join(", ") + ")" : "reference gene " + res.refs[0]) +
      " (Hellemans et al., 2007" + (res.assumed.length === res.refs.length + res.gois.length ? "; with all efficiencies at 100% this equals the 2^−ΔΔCq method, Livak & Schmittgen, 2001" : "") + "). " +
      "The calibrator was " + (state.calSample ? "sample " + state.calSample : "the mean of the " + res.control + " group") + ". " +
      "Fold changes are geometric means of " + (nmin === nmax ? "n = " + nmin : "n = " + nmin + "–" + nmax) + " biological replicates per group; error bars show " + errName() + " calculated on the log₂ scale." +
      (state.pvals ? " Groups were compared with " + res.control + " by Welch's t-test on log₂ relative quantities, with Holm correction across groups for each gene." : "") +
      (res.genorm ? " Reference gene stability (geNorm M): " + res.genorm.map(function (g) { return g.target + " " + g.M.toFixed(2); }).join(", ") + "." : "") +
      (res.ntc.length ? " No-template controls: " + (res.ntc.every(function (o) { return o.verdict === "clean"; }) ? "no amplification." : "amplification in " + res.ntc.filter(function (o) { return o.cq != null; }).map(function (o) { return o.target + " " + o.task.toUpperCase() + " (Cq " + o.cq.toFixed(1) + (isFinite(o.gap) ? ", " + o.gap.toFixed(1) + " cycles after the latest sample" : "") + ")"; }).join(", ") + ".") : "") +
      " Calculated with the labmate.tools qPCR Relative Quantification tool (algorithm " + Q.ALGO + ").";
    return t;
  }

  // ---------------------------------------------------------------- export
  function csvCell(v) { v = String(v == null ? "" : v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function download(name, data, type) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: type }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function stamp() { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 2400); }
  function n6(x) { return x == null || !isFinite(x) ? "" : Math.abs(x) < 1e-12 ? "0" : LM.fmtPlain(x, 6); }
  // ---------------------------------------------------------------- standard curve tab
  var UNITS = { copies: "copies", ng: "ng", pg: "pg", fg: "fg", rel: "rel. units" };
  function lev(q) { return Q.fmtQty(q); }
  function hasMass(t) { var u = unitOf(t); return u === "ng" || u === "pg" || u === "fg"; }
  function copiesPer(t, q) { // quantity per reaction in the series' unit → copies, when that can be known
    var u = unitOf(t), c = serCfg(t);
    if (u === "copies") return q;
    if (hasMass(t)) { var L = LM.parse(c.len); return L > 0 ? Q.copiesFromMass(q * Q.MASS_UNITS[u], L, c.kind) : NaN; }
    return NaN;
  }
  function unknownsOf(t, W) {
    var by = {}, order = [];
    W.forEach(function (w) {
      if (w.target !== t || w.task !== "unknown" || !w.sample) return;
      if (!by[w.sample]) { by[w.sample] = []; order.push(w.sample); }
      by[w.sample].push(w);
    });
    return order.map(function (s) { return { sample: s, wells: by[s] }; });
  }
  function absRows(t, W) {
    var sc = curves[t], tv = LM.parse(state.tplVol), pd = LM.parse(state.preDil);
    if (!(pd > 0)) pd = 1;
    return unknownsOf(t, W).map(function (u) {
      var q = Q.quantify(sc && sc.fit ? sc : null, u.wells.map(function (w) { return { uid: w.uid, cq: w.cq, excluded: !!(w.omit || state.excluded[w.uid]) }; }), LM.parse(state.sdMax) || 0.3);
      q.sample = u.sample; q.wells = u.wells;
      if (q.qty != null && isFinite(q.qty)) {
        q.copies = copiesPer(t, q.qty);
        var base = isFinite(q.copies) ? q.copies : q.qty;
        q.perUl = tv > 0 ? base / tv * pd : NaN;
      }
      return q;
    });
  }
  function seriesRows(t) {
    var g = SM[t];
    if (!g) return [];
    return g.order.map(function (k) { return g.rows[k]; }).sort(function (a, b) {
      if (a.use !== b.use) return a.use ? -1 : 1;
      if (a.use && a.qty > 0 && b.qty > 0 && a.qty !== b.qty) return b.qty - a.qty;
      var x = a.meanCq == null ? 99 : a.meanCq, y = b.meanCq == null ? 99 : b.meanCq;
      return x - y;
    });
  }
  function rowLabel(r) {
    if (r.fileStd) return (r.sample || "Standard") + (r.fileQty > 0 ? " · " + lev(r.fileQty) : "");
    return r.sample;
  }
  function chip(w, suggest) {
    var ex = w.omit || state.excluded[w.uid];
    return '<button type="button" class="qp-chip' + (ex ? " is-ex" : "") + (suggest === w.uid ? " is-flag" : "") + (w.cq == null ? " is-und" : "") + '" data-uid="' + esc(w.uid) + '"' +
      (w.omit ? " disabled" : "") + ' title="' + esc((w.well ? w.well + " · " : "") + (ex ? (w.omit ? "omitted in the instrument software" : "excluded — click to use again") : "click to exclude this well")) + '">' +
      (w.cq == null ? "und." : w.cq.toFixed(2)) + "</button>";
  }

  function renderCurve() {
    var t = state.curGene, g = SM[t], W = state.files.length ? allWells() : [];
    var genes = Object.keys(SM).sort();
    $("curGenes").innerHTML = genes.map(function (x) {
      var n = SM[x].order.filter(function (k) { return SM[x].rows[k].use; }).length;
      return '<button type="button" data-v="' + esc(x) + '" aria-pressed="' + (x === t ? "true" : "false") + '"><i class="qp-dot" style="background:' + tcolor(x) + '"></i>' + esc(x) + (n ? " <small>" + n + " std</small>" : "") + "</button>";
    }).join("");
    if (!g) { ["serRows", "curStats", "curChart", "levRows", "absRows", "absHead", "useEff", "curFlags"].forEach(function (id) { $(id).innerHTML = ""; }); $("curMethods").textContent = ""; setCurExport(false); return; }
    var c = serCfg(t), unit = unitOf(t), sc = curves[t];
    // series table
    var rows = seriesRows(t);
    $("serRows").innerHTML = rows.map(function (r) {
      var det = r.wells.filter(function (w) { return w.cq != null; }).length;
      return "<tr" + (r.use ? ' class="is-std"' : "") + '><td class="u"><input type="checkbox" data-sk="' + esc(r.key) + '"' + (r.use ? " checked" : "") + ' aria-label="Use ' + esc(rowLabel(r)) + ' as a standard"></td>' +
        '<td class="nm">' + esc(rowLabel(r)) + (r.auto ? ' <span class="pp-flag is-info" title="Read from the sample name">FROM NAME</span>' : "") + "</td>" +
        '<td class="n">' + det + (det < r.wells.length ? "/" + r.wells.length : "") + '</td><td class="n">' + f2(r.meanCq) + "</td>" +
        '<td><input type="text" class="pp-in qp-qty' + (r.use && !(r.qty > 0) ? " is-bad" : "") + '" data-sq="' + esc(r.key) + '" value="' + esc(r.qtyStr) + '" inputmode="decimal" placeholder="' + (r.use ? "needed" : "") + '"' + (r.use ? "" : " disabled") + ' aria-label="Quantity of ' + esc(rowLabel(r)) + '"> <small>' + esc(UNITS[unit]) + "</small></td></tr>";
    }).join("");
    var nStd = rows.filter(function (r) { return r.use; }).length;
    $("serCount").textContent = nStd + " of " + rows.length + " ticked";
    $("curUnit").value = unit; $("curLen").value = c.len || ""; $("curKind").value = c.kind || "ds";
    Array.prototype.forEach.call(document.querySelectorAll(".qp-mass"), function (el) { el.hidden = !hasMass(t); });

    // flags
    var flags = [];
    var missing = rows.filter(function (r) { return r.use && !(r.qty > 0); });
    if (missing.length) flags.push(["warn", "QUANTITY MISSING", missing.length + " ticked standard" + (missing.length > 1 ? "s have" : " has") + " no quantity: type it, or use FILL THE SERIES."]);
    if (!nStd) flags.push(["warn", "NO STANDARDS", "No well of " + t + " is marked as a standard. Tick the dilution series in step 2, or paste a series under 1 · LOAD."]);
    if (sc && sc.error) flags.push(["warn", "NO CURVE", sc.error]);
    if (sc && sc.fit) flags = flags.concat(sc.flags);
    $("curFlags").innerHTML = flags.map(function (f) { return '<li class="' + (f[0] === "info" ? "info" : "") + '"><b>' + esc(f[1]) + "</b> " + esc(f[2]) + "</li>"; }).join("");

    var ok = !!(sc && sc.fit);
    $("curSum").textContent = ok ? t + " · " + sc.nLevels + " levels · E = " + sc.pct.toFixed(1) + "%" : "EFFICIENCY = 10 ^ (−1 ÷ SLOPE) − 1";
    // stat tiles
    $("curStats").innerHTML = ok ? [
      ["EFFICIENCY", sc.pct.toFixed(1) + "%", sc.pctCI ? "95% CI " + sc.pctCI[0].toFixed(1) + "–" + (isFinite(sc.pctCI[1]) ? sc.pctCI[1].toFixed(1) : "?") + "% · E = " + sc.E.toFixed(3) : "E = " + sc.E.toFixed(3), sc.pct < sc.opts.effLo || sc.pct > sc.opts.effHi],
      ["SLOPE", mn(sc.fit.slope.toFixed(3)), "−3.32 is 100%", false],
      ["R²", sc.fit.r2.toFixed(4), sc.fit.n + " wells · Sy.x " + (isFinite(sc.fit.syx) ? sc.fit.syx.toFixed(3) : "—"), sc.fit.r2 < sc.opts.r2Min],
      ["Y-INTERCEPT", sc.fit.intercept.toFixed(2), "Cq of 1 " + (unit === "rel" ? "unit" : unit === "copies" ? "copy" : unit), false],
      ["LINEAR RANGE", lev(sc.range.lo) + " – " + lev(sc.range.hi), sc.nLevels + " levels · " + sc.range.logs.toFixed(1) + " log₁₀" + (sc.auto ? " · auto" : " · set by you"), sc.nLevels < 5],
      ["LOD", sc.lod ? (sc.lodAtBottom ? "≤ " : "") + lev(sc.lod) : "—", "lowest level with ≥ " + Math.round(sc.opts.lodRate * 100) + "% of wells amplified", false]
    ].map(function (x) { return '<div class="qp-stat' + (x[3] ? " is-warn" : "") + '"><span>' + x[0] + "</span><b>" + esc(x[1]) + (x[0] === "LINEAR RANGE" || x[0] === "LOD" ? ' <small>' + esc(UNITS[unit]) + "</small>" : "") + "</b><em>" + esc(x[2]) + "</em></div>"; }).join("") : "";
    var ab = absRows(t, W);
    $("curChart").innerHTML = sc && sc.levels.length ? curveChart(t, sc, ab) : "";

    // range selects
    var lv = sc ? sc.levels.filter(function (L) { return L.nDet; }) : [];
    var opt = function (sel, which) {
      var auto = sc && sc.autoRange ? sc.autoRange[which] : null;
      return '<option value="">auto' + (auto ? " (" + esc(lev(auto)) + ")" : "") + "</option>" + lv.map(function (L) { var v = qtyInput(L.qty); return '<option value="' + v + '"' + (sel && Q.parseQty(sel) === Q.parseQty(v) ? " selected" : "") + ">" + esc(lev(L.qty)) + "</option>"; }).join("");
    };
    $("rangeHi").innerHTML = opt(c.hi, "hi"); $("rangeLo").innerHTML = opt(c.lo, "lo");
    $("rangeNote").textContent = sc && !sc.auto ? "set by hand" : (c.hi || c.lo) ? "pick both ends, or the range stays automatic" : "chosen for you: the widest run of levels on a straight line";

    // level table
    var prev = null;
    $("levRows").innerHTML = sc ? sc.levels.map(function (L) {
      var d = prev && prev.mean != null && L.mean != null ? L.mean - prev.mean : null; prev = L;
      var off = L.resid == null ? "—" : (L.resid >= 0 ? "+" : "−") + Math.abs(L.resid).toFixed(2);
      return "<tr class=\"" + (L.inRange ? "" : "is-out") + (L.inRange && L.sd > sc.opts.sdMax ? " is-warn" : "") + '"><td class="nm" data-l="LEVEL"><b>' + esc(lev(L.qty)) + "</b></td>" +
        '<td class="qp-chips" data-l="WELLS">' + L.wells.map(function (w) { return chip({ uid: w.uid, cq: w.cq, omit: w.omit, well: w.well }, L.suggest); }).join("") + (L.suggest ? ' <span class="qp-sug">drop the red one?</span>' : "") + "</td>" +
        '<td class="n" data-l="AMPLIFIED">' + L.nDet + "/" + L.n + '</td><td class="n" data-l="MEAN Cq">' + f2(L.mean) + '</td><td class="n" data-l="SD">' + (isFinite(L.sd) ? L.sd.toFixed(3) : "—") + "</td>" +
        '<td class="n" data-l="ΔCq">' + (d == null ? "" : d.toFixed(2)) + '</td><td class="n" data-l="OFF LINE">' + (sc.fit ? off : "—") + "</td>" +
        '<td data-l="USED">' + (L.inRange ? '<span class="dt-ok">✓</span>' : '<span class="qp-why">' + esc(L.why || "—") + "</span>") + "</td></tr>";
    }).join("") : "";

    // feed to relative quantification
    var tg = state.targets[t], ue = "";
    if (ok && tg) {
      ue = tg.eff === "curve"
        ? '<span class="dt-ok">✓</span> Relative quantification uses this curve for <b>' + esc(t) + "</b>: E = " + sc.E.toFixed(3) + " (" + sc.pct.toFixed(1) + "%), Pfaffl method. <button type=\"button\" class=\"lm-link\" data-mode=\"rel\">OPEN RELATIVE QUANTIFICATION</button>"
        : '<button type="button" class="btn" id="useEffBtn">USE ' + sc.pct.toFixed(1) + "% FOR " + esc(t) + ' IN RELATIVE QUANTIFICATION</button> <span class="cs-hint">' + esc(t) + " is now at " + (tg.eff === "typed" && tg.typed ? esc(tg.typed) + " (entered)" : "100% (E = 2)") + ".</span>";
    }
    $("useEff").innerHTML = ue;
    var th = Object.keys(CTH).filter(function (k) { return String(LM.parse(state.cth[k])) !== String(LM.parse(CTH[k])); });
    $("thNote").textContent = th.length ? th.length + " changed" : "defaults";
    ["effLo", "effHi", "r2", "resid", "lod"].forEach(function (k) { $("th" + k.charAt(0).toUpperCase() + k.slice(1)).value = state.cth[k]; });

    // samples
    var mass = hasMass(t) && LM.parse(c.len) > 0, copiesKnown = unit === "copies" || mass;
    var perName = (copiesKnown ? "copies" : UNITS[unit]) + " / µL SAMPLE";
    $("tplVol").value = state.tplVol; $("preDil").value = state.preDil;
    $("absHead").innerHTML = "<tr><th>SAMPLE</th><th>WELLS (Cq)</th><th class=\"n\">MEAN Cq</th><th class=\"n\">SD</th><th class=\"n\">" + esc(UNITS[unit]).toUpperCase() + " / REACTION</th>" +
      (mass ? '<th class="n">COPIES / REACTION</th>' : "") + '<th class="n">' + esc(perName.toUpperCase()) + '</th><th class="n">CV %</th><th>CHECK</th></tr>';
    $("absRows").innerHTML = ab.length ? ab.map(function (q) {
      return '<tr class="' + (q.flags.some(function (f) { return f[0] === "warn"; }) ? "is-warn" : "") + '"><td class="nm" data-l="SAMPLE">' + esc(q.sample) + '</td><td class="qp-chips" data-l="WELLS">' + q.wells.map(function (w) { return chip(w); }).join("") + "</td>" +
        '<td class="n" data-l="MEAN Cq">' + f2(q.mean) + '</td><td class="n" data-l="SD">' + (isFinite(q.sd) ? q.sd.toFixed(3) : "—") + "</td>" +
        '<td class="n" data-l="PER REACTION"><b>' + Q.fmtQty(q.qty) + "</b></td>" + (mass ? '<td class="n" data-l="COPIES">' + Q.fmtQty(q.copies) + "</td>" : "") +
        '<td class="n" data-l="PER µL">' + Q.fmtQty(q.perUl) + '</td><td class="n" data-l="CV %">' + (isFinite(q.cv) ? q.cv.toFixed(0) : "—") + "</td>" +
        '<td class="ck" data-l="CHECK">' + (q.flags.length ? q.flags.map(function (f) { return flagHtml([f[1], f[2]]); }).join(" ") : ok ? '<span class="dt-ok">✓</span>' : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="9" class="qp-none">No sample wells for ' + esc(t) + " — only the curve is calculated.</td></tr>";
    setCurExport(ok);
    $("curMethods").textContent = ok ? curveMethods(t, sc, ab) : "";
  }
  function mn(x) { return String(x).replace(/^-/, "−"); }
  function setCurExport(on) { ["curCopy", "curCsv", "curPng", "curSvg", "curMethodsCopy", "curJson", "curPrint"].forEach(function (id) { $(id).disabled = !on; }); }

  function curveChart(t, sc, ab, forExport) {
    var Wd = 680, H = 396, ml = 54, mr = 16, mt = 40, mb = 72, unit = unitOf(t);
    var pts = [];
    sc.levels.forEach(function (L) { L.wells.forEach(function (w) { if (w.cq != null) pts.push({ x: L.lg, y: w.cq, L: L, w: w }); }); });
    var un = (ab || []).filter(function (q) { return q.qty > 0 && isFinite(q.qty); }).map(function (q) { return { x: Math.log10(q.qty), y: q.mean, s: q.sample, out: q.flags.length > 0 }; });
    var xs = pts.map(function (p) { return p.x; }).concat(un.map(function (u) { return u.x; })), ys = pts.map(function (p) { return p.y; }).concat(un.map(function (u) { return u.y; }));
    if (!xs.length) return "";
    var x0 = Math.floor(Math.min.apply(null, xs) - 0.3), x1 = Math.ceil(Math.max.apply(null, xs) + 0.3);
    var y0 = Math.floor(Math.min.apply(null, ys) - 1), y1 = Math.ceil(Math.max.apply(null, ys) + 1);
    var X = function (v) { return ml + (v - x0) / (x1 - x0) * (Wd - ml - mr); }, Y = function (v) { return mt + (y1 - v) / (y1 - y0) * (H - mt - mb); };
    var s = "", k;
    var xstep = x1 - x0 > 10 ? 2 : 1;
    for (k = x0; k <= x1; k += xstep) s += '<line x1="' + X(k) + '" x2="' + X(k) + '" y1="' + mt + '" y2="' + (H - mb) + '" class="g"/><text x="' + X(k) + '" y="' + (H - mb + 16) + '" text-anchor="middle" class="tk">10' + supNum(k) + "</text>";
    var ystep = y1 - y0 > 16 ? 4 : 2;
    for (k = Math.ceil(y0 / ystep) * ystep; k <= y1; k += ystep) s += '<line x1="' + ml + '" x2="' + (Wd - mr) + '" y1="' + Y(k) + '" y2="' + Y(k) + '" class="g"/><text x="' + (ml - 6) + '" y="' + (Y(k) + 4) + '" text-anchor="end" class="tk">' + k + "</text>";
    s += '<line x1="' + ml + '" x2="' + ml + '" y1="' + mt + '" y2="' + (H - mb) + '" class="ax"/><line x1="' + ml + '" x2="' + (Wd - mr) + '" y1="' + (H - mb) + '" y2="' + (H - mb) + '" class="ax"/>';
    s += '<text x="' + ((Wd + ml) / 2) + '" y="' + (H - mb + 36) + '" text-anchor="middle" class="al">' + esc(UNITS[unit]) + " per reaction (log scale)</text>" +
      '<text transform="translate(16 ' + ((H - mb + mt) / 2) + ') rotate(-90)" text-anchor="middle" class="al">Cq</text>';
    if (sc.fit) {
      var f = sc.fit, lo = sc.levels[sc.loIdx].lg, hi = sc.levels[sc.hiIdx].lg;
      var clipY = function (x) { return Math.max(y0, Math.min(y1, f.intercept + f.slope * x)); };
      var xa = Math.max(x0, (y1 - f.intercept) / f.slope), xb = Math.min(x1, (y0 - f.intercept) / f.slope);
      if (!(f.slope < 0)) { xa = x0; xb = x1; }
      s += '<line x1="' + X(xa) + '" y1="' + Y(clipY(xa)) + '" x2="' + X(xb) + '" y2="' + Y(clipY(xb)) + '" class="fx"/>';
      s += '<line x1="' + X(hi) + '" y1="' + Y(f.intercept + f.slope * hi) + '" x2="' + X(lo) + '" y2="' + Y(f.intercept + f.slope * lo) + '" class="fit"/>';
      s += '<text x="' + (ml + 8) + '" y="' + (mt - 14) + '" class="eq">' + esc(t) + ": Cq = " + mn(f.slope.toFixed(3)) + " × log₁₀ q + " + f.intercept.toFixed(2) + " · E = " + sc.pct.toFixed(1) + "% · R² = " + f.r2.toFixed(4) + "</text>";
    }
    pts.forEach(function (p) {
      var ex = p.w.excluded, cls = ex ? "px" : p.L.inRange ? "pt" : "po";
      var tip = lev(p.L.qty) + " · Cq " + p.y.toFixed(2) + (p.w.well ? " · " + p.w.well : "") + (ex ? " · excluded" : p.L.inRange ? "" : " · outside the linear range");
      if (ex) s += '<path d="M' + (X(p.x) - 4) + " " + (Y(p.y) - 4) + "l8 8m0 -8l-8 8\" class=\"px\"><title>" + esc(tip) + "</title></path>";
      else s += '<circle cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="4" class="' + cls + '"><title>' + esc(tip) + "</title></circle>";
    });
    un.forEach(function (u) {
      var cx = X(u.x), cy = Y(u.y);
      s += '<path d="M' + cx + " " + (cy - 6) + "l6 6l-6 6l-6 -6z\" class=\"" + (u.out ? "uo" : "un") + '"><title>' + esc(u.s + " · Cq " + u.y.toFixed(2) + " → " + Q.fmtQty(Math.pow(10, u.x))) + "</title></path>";
    });
    var ly = H - 10;
    s += '<circle cx="' + ml + '" cy="' + (ly - 4) + '" r="4" class="pt"/><text x="' + (ml + 8) + '" y="' + ly + '" class="lg">standard, in the linear range</text>' +
      '<circle cx="' + (ml + 200) + '" cy="' + (ly - 4) + '" r="4" class="po"/><text x="' + (ml + 208) + '" y="' + ly + '" class="lg">left out</text>' +
      '<path d="M' + (ml + 280) + " " + (ly - 10) + 'l6 6l-6 6l-6 -6z" class="un"/><text x="' + (ml + 290) + '" y="' + ly + '" class="lg">sample (mean Cq)</text>' +
      '<path d="M' + (ml + 410) + " " + (ly - 10) + 'l6 6l-6 6l-6 -6z" class="uo"/><text x="' + (ml + 420) + '" y="' + ly + '" class="lg">sample with a flag</text>';
    var css = "text{font-family:'IBM Plex Sans',Helvetica,Arial,sans-serif;fill:#1B2224}.tk{font-size:11px;fill:#4A5655}.al{font-size:12px;fill:#4A5655}.eq{font-size:13px;font-family:'IBM Plex Mono',monospace}.lg{font-size:11px;fill:#4A5655}" +
      ".g{stroke:#E2DED2;stroke-width:1}.ax{stroke:#1B2224;stroke-width:1.2}.fit{stroke:#17403D;stroke-width:2}.fx{stroke:#8A918C;stroke-width:1.2;stroke-dasharray:4 4}" +
      ".pt{fill:#2E9E5B;stroke:#1B2224;stroke-width:1}.po{fill:#fff;stroke:#8A918C;stroke-width:1.5}.px{stroke:#A3341F;stroke-width:1.6;fill:none}.un{fill:#B7791F;stroke:#1B2224;stroke-width:1}.uo{fill:#fff;stroke:#B7791F;stroke-width:1.8}";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + Wd + " " + H + '"' + (forExport ? ' width="' + Wd + '" height="' + H + '"' : "") + ' role="img" aria-label="Standard curve for ' + esc(t) + '"><style>' + css + "</style>" + (forExport ? '<rect width="100%" height="100%" fill="#ffffff"/>' : "") + s + "</svg>";
  }

  function curveMethods(t, sc, ab) {
    var unit = unitOf(t), c = serCfg(t), inst = state.files.map(function (f) { return f.instrument; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(", ");
    var inR = sc.levels.filter(function (L) { return L.inRange; });
    var reps = inR.map(function (L) { return L.n; }), rmin = Math.min.apply(null, reps), rmax = Math.max.apply(null, reps);
    var fac = sc.levels.length > 1 ? sc.levels[0].qty / sc.levels[1].qty : NaN;
    var even = sc.levels.every(function (L, i) { return !i || Math.abs(sc.levels[i - 1].qty / L.qty / fac - 1) < 0.02; });
    var nEx = sc.levels.reduce(function (a, L) { return a + L.wells.filter(function (w) { return w.excluded && !w.omit; }).length; }, 0);
    var un = UNITS[unit] === "rel. units" ? "relative units" : UNITS[unit];
    var txt = "A standard curve for " + t + " was built from " + sc.levels.length + " dilution levels (" + (even && isFinite(fac) ? Math.round(fac * 100) / 100 + "-fold, " : "") + lev(sc.levels[0].qty) + " to " + lev(sc.levels[sc.levels.length - 1].qty) + " " + un + " per reaction" +
      (hasMass(t) && LM.parse(c.len) > 0 ? ", " + c.len + " bp " + { ds: "dsDNA", ss: "ssDNA", rna: "RNA" }[c.kind || "ds"] : "") + ") run in " + (rmin === rmax ? rmin : rmin + "–" + rmax) + " replicate wells" + (inst ? " (" + inst + ")" : "") + ". " +
      "Cq was regressed on log₁₀ quantity by least squares over the linear range of " + lev(sc.range.lo) + " to " + lev(sc.range.hi) + " " + un + " (" + sc.nLevels + " levels, " + sc.range.logs.toFixed(1) + " log₁₀ units; " +
      (sc.auto ? "chosen as the widest run of levels amplified in ≥ " + Math.round(sc.opts.lodRate * 100) + "% of wells with R² ≥ " + sc.opts.r2Min + " and every level mean within " + sc.opts.resid + " cycles of the line" : "set by hand") + "). " +
      "Slope " + mn(sc.fit.slope.toFixed(3)) + ", y-intercept " + sc.fit.intercept.toFixed(2) + ", R² = " + sc.fit.r2.toFixed(4) + "; amplification efficiency (10^(−1/slope) − 1) " + sc.pct.toFixed(1) + "%" +
      (sc.pctCI && isFinite(sc.pctCI[1]) ? " (95% CI " + sc.pctCI[0].toFixed(1) + "–" + sc.pctCI[1].toFixed(1) + "%)" : "") + ". " +
      (sc.lod ? "The limit of detection, taken as the lowest level at which ≥ " + Math.round(sc.opts.lodRate * 100) + "% of replicate wells amplified, was " + (sc.lodAtBottom ? "at or below " : "") + lev(sc.lod) + " " + un + " per reaction (" + sc.lodLevel.n + " wells at that level). " : "") +
      (nEx ? nEx + " standard well" + (nEx > 1 ? "s were" : " was") + " excluded after inspection. " : "");
    var q = ab.filter(function (x) { return isFinite(x.qty); });
    if (q.length) {
      txt += "Sample quantities were interpolated from the mean Cq of their replicate wells" +
        (hasMass(t) && LM.parse(c.len) > 0 ? " and converted to copies with a molecular weight of " + ({ ds: "617.96 g/mol per bp + 36.04", ss: "303.7 g/mol per nt + 79", rna: "320.5 g/mol per nt + 159" }[c.kind || "ds"]) + " g/mol" : "") +
        (LM.parse(state.tplVol) > 0 ? "; values per µL of sample assume " + state.tplVol + " µL of template per reaction" + (LM.parse(state.preDil) > 1 ? " and a 1:" + state.preDil + " dilution before qPCR" : "") : "") + ". ";
      var outR = q.filter(function (x) { return x.flags.some(function (f) { return /ABOVE|BELOW/.test(f[1]); }); });
      if (outR.length) txt += outR.length + " sample" + (outR.length > 1 ? "s fell" : " fell") + " outside the linear range (" + outR.map(function (x) { return x.sample; }).join(", ") + "). ";
    }
    return txt + "Calculated with the labmate.tools qPCR tool, standard curve (algorithm " + Q.ALGO_CURVE + ").";
  }

  // exports for the curve tab
  function curTable() {
    var t = state.curGene, ab = absRows(t, allWells()), unit = UNITS[unitOf(t)], mass = hasMass(t) && LM.parse(serCfg(t).len) > 0;
    var head = ["sample", "gene", "n_wells", "n_amplified", "mean_cq", "sd_cq", unit + "_per_reaction"].concat(mass ? ["copies_per_reaction"] : []).concat(["per_ul_sample", "cv_percent", "flags"]);
    return [head].concat(ab.map(function (q) {
      return [q.sample, t, q.n, q.nDet, n6(q.mean), n6(q.sd), n6(q.qty)].concat(mass ? [n6(q.copies)] : []).concat([n6(q.perUl), isFinite(q.cv) ? q.cv.toFixed(1) : "", q.flags.map(function (f) { return f[1]; }).join("; ")]);
    }));
  }
  function curFlash(x) { $("curCopied").textContent = x; setTimeout(function () { $("curCopied").textContent = ""; }, 2400); }
  $("curCopy").addEventListener("click", function () { LM.copy(curTable().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { curFlash(ok ? "COPIED ✓" : "Copy failed"); }); });
  $("curCsv").addEventListener("click", function () {
    var t = state.curGene, sc = curves[t], L = ["# qPCR standard curve — labmate.tools, algorithm " + Q.ALGO_CURVE + ", " + stamp()];
    L.push("# CURVE", "gene,unit,slope,intercept,r2,syx,efficiency_percent,eff_ci95_low,eff_ci95_high,E,range_low,range_high,levels_in_range,lod,range_choice");
    L.push([t, UNITS[unitOf(t)], n6(sc.fit.slope), n6(sc.fit.intercept), n6(sc.fit.r2), n6(sc.fit.syx), n6(sc.pct), sc.pctCI ? n6(sc.pctCI[0]) : "", sc.pctCI ? n6(sc.pctCI[1]) : "", n6(sc.E), n6(sc.range.lo), n6(sc.range.hi), sc.nLevels, sc.lod == null ? "" : n6(sc.lod), sc.auto ? "auto" : "manual"].map(csvCell).join(","));
    L.push("", "# LEVELS", "quantity,log10_quantity,wells,amplified,mean_cq,sd_cq,residual,in_range,reason");
    sc.levels.forEach(function (x) { L.push([n6(x.qty), n6(x.lg), x.n, x.nDet, n6(x.mean), n6(x.sd), n6(x.resid), x.inRange ? "yes" : "no", x.why || ""].map(csvCell).join(",")); });
    L.push("", "# STANDARD WELLS", "well,quantity,cq,used");
    sc.levels.forEach(function (x) { x.wells.forEach(function (w) { L.push([w.well, n6(x.qty), w.cq == null ? "" : w.cq, w.excluded ? "excluded" : x.inRange && w.cq != null ? "yes" : "no"].map(csvCell).join(",")); }); });
    L.push("", "# SAMPLES");
    curTable().forEach(function (r) { L.push(r.map(csvCell).join(",")); });
    download("qpcr-standard-curve-" + t.replace(/[^\w.-]+/g, "_") + "-" + stamp() + ".csv", L.join("\n"), "text/csv");
  });
  function curSvgOut() { var t = state.curGene; return curveChart(t, curves[t], absRows(t, allWells()), true); }
  $("curSvg").addEventListener("click", function () { download("qpcr-standard-curve-" + stamp() + ".svg", curSvgOut(), "image/svg+xml"); });
  $("curPng").addEventListener("click", function () { svgToPng(curSvgOut(), "qpcr-standard-curve-" + stamp() + ".png"); });
  $("curMethodsCopy").addEventListener("click", function () { LM.copy($("curMethods").textContent, function (ok) { curFlash(ok ? "METHODS COPIED ✓" : "Copy failed"); }); });
  $("curPrint").addEventListener("click", function () { window.print(); });
  $("curJson").addEventListener("click", function () { saveRecord(); });

  function groupTable() {
    var head = ["gene", "group", "n", "fold_change", "low_" + state.err, "high_" + state.err, "mean_log2", "sd_log2", "sem_log2", "ci95_half_log2", "p_welch", "p_holm"];
    var rows = res.groups.filter(function (g) { return g.n; }).map(function (g) {
      var b = Q.bar(g, state.err);
      return [g.target, g.group + (g.isControl ? " (control)" : ""), g.n, n6(g.fc), b ? n6(b.lo) : "", b ? n6(b.hi) : "", n6(g.mean), n6(g.sd), n6(g.sem), n6(g.ci), g.p != null ? n6(g.p) : "", g.pAdj != null ? n6(g.pAdj) : ""];
    });
    return [head].concat(rows);
  }
  $("copy").addEventListener("click", function () {
    LM.copy(groupTable().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? "COPIED ✓" : "Copy failed"); });
  });
  $("csv").addEventListener("click", function () {
    var L = ["# qPCR relative quantification — labmate.tools, algorithm " + Q.ALGO + ", " + stamp()];
    L.push("# GROUPS");
    groupTable().forEach(function (r) { L.push(r.map(csvCell).join(",")); });
    L.push("", "# SAMPLES (biological replicates)");
    L.push(["sample", "group", "gene", "mean_cq", "log2_rq", "log2_nf", "log2_nrq", "nrq", "technical_se_log2", "note"].join(","));
    res.perSample.forEach(function (r) { L.push([r.sample, r.group, r.target, n6(r.cq), n6(r.dq), n6(r.nf), n6(r.log2), n6(r.nrq), n6(r.se), r.skip || ""].map(csvCell).join(",")); });
    L.push("", "# EFFICIENCY");
    L.push("gene,role,E,efficiency_percent,source,slope,r2,levels");
    Object.keys(res.eff).forEach(function (t) { var e = res.eff[t]; L.push([t, state.targets[t].role, n6(e.E), n6(e.pct), e.src, e.curve ? n6(e.curve.fit.slope) : "", e.curve ? n6(e.curve.fit.r2) : "", e.curve ? e.curve.levels : ""].map(csvCell).join(",")); });
    L.push("", "# WELLS");
    L.push("file,well,sample,gene,type,cq,used,excluded_reason");
    allWells().forEach(function (w) {
      L.push([w.fileName, w.well, w.sample, w.target, w.task, w.cq == null ? (w.cqRaw || "") : w.cq, w.omit || state.excluded[w.uid] ? "no" : "yes", w.omit ? "omitted in instrument software" : state.excluded[w.uid] || ""].map(csvCell).join(","));
    });
    download("qpcr-" + stamp() + ".csv", L.join("\n"), "text/csv");
  });
  $("svg").addEventListener("click", function () { download("qpcr-fold-change-" + stamp() + ".svg", chartSvg(true), "image/svg+xml"); });
  function svgToPng(svg, name) {
    var m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg), W = +m[1], H = +m[2], sc = 3;
    var img = new Image();
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = W * sc; c.height = H * sc;
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(function (b) { download(name, b); }, "image/png");
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }
  $("png").addEventListener("click", function () { svgToPng(chartSvg(true), "qpcr-fold-change-" + stamp() + ".png"); });
  $("copyMethods").addEventListener("click", function () { LM.copy(methodsText(), function (ok) { flash(ok ? "METHODS COPIED ✓" : "Copy failed"); }); });
  $("print").addEventListener("click", function () { window.print(); });
  function summary() {
    return res.groups.filter(function (g) { return g.n; }).map(function (g) { return { gene: g.target, group: g.group, n: g.n, mean_log2: g.mean, sd_log2: isFinite(g.sd) ? g.sd : null, p_holm: g.pAdj == null ? null : g.pAdj }; });
  }
  $("json").addEventListener("click", function () { saveRecord(); });
  function saveRecord() {
    var rec = {
      tool: "labmate.tools qPCR Relative Quantification", algorithm: Q.ALGO, saved: new Date().toISOString(),
      files: state.files.map(function (f) { return { id: f.id, name: f.name, instrument: f.instrument, wells: f.wells }; }),
      samples: state.samples, targets: state.targets, excluded: state.excluded,
      settings: { control: state.control, calSample: state.calSample, err: state.err, scale: state.scale, sdMax: state.sdMax, cqMax: state.cqMax, pvals: state.pvals,
        mode: state.mode, curGene: state.curGene, ser: state.ser, cth: state.cth, tplVol: state.tplVol, preDil: state.preDil },
      results: res ? summary() : [],
      curves: Object.keys(curves).filter(function (t) { return curves[t].fit; }).map(function (t) { var c = curves[t]; return { gene: t, algorithm: Q.ALGO_CURVE, slope: c.fit.slope, intercept: c.fit.intercept, r2: c.fit.r2, efficiency_percent: c.pct, range: c.range, lod: c.lod }; })
    };
    download("qpcr-" + stamp() + ".qpcr.json", JSON.stringify(rec, null, 1), "application/json");
  }
  function openRecord(rec, name) {
    if (!rec || !Array.isArray(rec.files)) throw new Error("Not a labmate qPCR record.");
    var st = fresh();
    var idMap = {};
    rec.files.forEach(function (f) { var id = st.nextId++; idMap[f.id != null ? f.id : id] = id; st.files.push({ id: id, name: f.name, instrument: f.instrument, wells: f.wells || [] }); });
    st.samples = rec.samples || {}; st.targets = rec.targets || {}; st.excluded = {};
    Object.keys(rec.excluded || {}).forEach(function (k) {
      var p = k.split(":");
      if (idMap[p[0]] != null) st.excluded[idMap[p[0]] + ":" + p.slice(1).join(":")] = rec.excluded[k];
    });
    var s = rec.settings || {};
    ["control", "calSample", "err", "scale", "sdMax", "cqMax", "pvals", "mode", "curGene", "ser", "cth", "tplVol", "preDil"].forEach(function (k) { if (s[k] != null) st[k] = s[k]; });
    state = withDefaults(st);
    adopt();
    computeCurves(allWells());
    res = Q.analyze(coreInput());
    var now = summary(), old = rec.results || [], diff = 0;
    (rec.curves || []).forEach(function (o) { var c = curves[o.gene]; if (!c || !c.fit || Math.abs(c.fit.slope - o.slope) > 1e-9) diff++; });
    old.forEach(function (o) {
      var m = now.filter(function (x) { return x.gene === o.gene && x.group === o.group; })[0];
      if (!m || m.n !== o.n || Math.abs(m.mean_log2 - o.mean_log2) > 1e-9) diff++;
    });
    if (now.length !== old.length) diff++;
    setTimeout(function () {
      $("loadMsg").innerHTML = "<span" + (diff ? ' class="bad"' : "") + ">" + esc(name) + (rec.algorithm && rec.algorithm !== Q.ALGO ? " (saved with " + esc(rec.algorithm) + ")" : "") + ": " +
        (diff ? diff + " result" + (diff > 1 ? "s" : "") + " differ from the saved values — check the settings." : "recalculated; every result matches the saved values ✓") + "</span>";
    }, 0);
  }

  // ---------------------------------------------------------------- events
  var drop = $("drop");
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
  $("fileIn").addEventListener("change", function () { if (this.files.length) readFiles(this.files).then(function () { $("fileIn").value = ""; }); });
  $("pasteUse").addEventListener("click", usePaste);
  $("example").addEventListener("click", function () { loadExample(state.mode); });
  $("seriesUse").addEventListener("click", useSeries);
  $("clear").addEventListener("click", function () { if (state.mode === "melt") return; state = fresh(state.mode); selRow = null; $("loadMsg").innerHTML = ""; render(); });

  $("files").addEventListener("click", function (e) {
    var b = e.target.closest("[data-rm]");
    if (!b) return;
    var id = +b.dataset.rm;
    state.files = state.files.filter(function (f) { return f.id !== id; });
    Object.keys(state.excluded).forEach(function (k) { if (k.split(":")[0] === String(id)) delete state.excluded[k]; });
    if (!state.files.length) state = fresh(state.mode); else adopt();
    render();
  });
  $("files").addEventListener("change", function (e) {
    var t = e.target, f;
    if (t.dataset.map) {
      f = state.files.filter(function (x) { return x.id === +t.dataset.f; })[0];
      if (t.value === "") delete f.det.map[t.dataset.map]; else f.det.map[t.dataset.map] = +t.value;
      if (f.det.map.target == null && !f.fileTarget) f.fileTarget = fileStem(f.name);
      reextract(f); render();
    } else if (t.dataset.ft) {
      f = state.files.filter(function (x) { return x.id === +t.dataset.ft; })[0];
      f.fileTarget = t.value.trim() || fileStem(f.name);
      reextract(f); render();
    }
  });
  $("sampleRows").addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.sg != null) { var o = state.samples[t.dataset.sg]; o.group = t.value.trim(); o.auto = false; }
    if (t.dataset.su != null) state.samples[t.dataset.su].use = t.checked;
    if (groupList().indexOf(state.control) < 0) state.control = groupList()[0] || "";
    render();
  });
  $("targetRows").addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.tr) state.targets[t.dataset.tr].role = t.value;
    if (t.dataset.te) state.targets[t.dataset.te].eff = t.value;
    if (t.dataset.tt) state.targets[t.dataset.tt].typed = t.value.trim();
    render();
    if (t.dataset.te === undefined || t.value !== "typed") return;
    var inp = document.querySelector('[data-tt="' + CSS.escape(t.dataset.te) + '"]'); if (inp) inp.focus();
  });
  $("control").addEventListener("change", function () { state.control = this.value; render(); });
  $("calSample").addEventListener("change", function () { state.calSample = this.value; render(); });
  $("sdMax").addEventListener("change", function () { var v = LM.parse(this.value); state.sdMax = v > 0 ? String(v) : "0.3"; render(); });
  $("cqMax").addEventListener("change", function () { var v = LM.parse(this.value); state.cqMax = v > 0 ? String(v) : "35"; render(); });
  $("pvals").addEventListener("change", function () { state.pvals = this.checked; render(); });
  $("onlyFlagged").addEventListener("change", function () { state.onlyFlagged = this.checked; render(); });
  $("errSeg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { state.err = b.dataset.v; render(); } });
  $("scaleSeg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { state.scale = b.dataset.v; render(); } });
  function toggle(uids) {
    var anyIn = uids.some(function (u) { return !state.excluded[u]; });
    uids.forEach(function (u) { if (anyIn) state.excluded[u] = "excluded by user"; else delete state.excluded[u]; });
    state.example = state.example && true;
    render();
  }
  $("repRows").addEventListener("click", function (e) { var b = e.target.closest("[data-uid]"); if (b && !b.disabled) toggle([b.dataset.uid]); });
  $("plates").addEventListener("click", function (e) {
    var b = e.target.closest("[data-well]");
    if (!b) return;
    var p = b.dataset.well.split("|");
    toggle(allWells().filter(function (w) { return String(w.file) === p[0] && w.well === p[1] && !w.omit; }).map(function (w) { return w.uid; }));
  });
  $("perRows").addEventListener("click", function (e) {
    var tr = e.target.closest("tr[data-i]");
    if (!tr) return;
    selRow = +tr.dataset.i;
    Array.prototype.forEach.call($("perRows").querySelectorAll("tr"), function (x) { x.classList.toggle("is-sel", x === tr); });
    drawWork();
  });
  Array.prototype.forEach.call(document.querySelectorAll("a.qp-req"), function (a) { a.href = REQ; });

  // ---- standard curve tab
  Array.prototype.forEach.call(document.querySelectorAll(".qp-tabs [data-mode]"), function (b) { b.addEventListener("click", function () { setMode(b.dataset.mode); }); });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-mode]:not([role=tab])"); if (b) { setMode(b.dataset.mode); window.scrollTo({ top: $(b.dataset.mode === "curve" ? "curPanel" : b.dataset.mode === "melt" ? "mcPanel" : "relPanel").getBoundingClientRect().top + window.scrollY - 120 }); }
    var oc = e.target.closest("[data-opencurve]"); if (oc) { setMode("curve", oc.dataset.opencurve); }
  });
  $("curGenes").addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (b) { state.curGene = b.dataset.v; render(); } });
  $("serRows").addEventListener("change", function (e) {
    var t = e.target, g = serCfg(state.curGene);
    if (t.dataset.sk != null) { var r = (g.rows[t.dataset.sk] = g.rows[t.dataset.sk] || {}); r.use = t.checked; }
    if (t.dataset.sq != null) { var q = (g.rows[t.dataset.sq] = g.rows[t.dataset.sq] || {}); q.qty = t.value.trim(); }
    adopt(); render();
  });
  $("curUnit").addEventListener("change", function () { serCfg(state.curGene).unit = this.value; render(); });
  $("curLen").addEventListener("change", function () { var v = LM.parse(this.value); serCfg(state.curGene).len = v > 0 ? String(Math.round(v)) : ""; render(); });
  $("curKind").addEventListener("change", function () { serCfg(state.curGene).kind = this.value; render(); });
  $("fillGo").addEventListener("click", function () {
    var top = Q.parseQty($("fillTop").value), fac = LM.parse($("fillFactor").value);
    if (!(top > 0) || !(fac > 1)) { $("fillTop").classList.toggle("is-bad", !(top > 0)); $("fillFactor").classList.toggle("is-bad", !(fac > 1)); return; }
    $("fillTop").classList.remove("is-bad"); $("fillFactor").classList.remove("is-bad");
    var t = state.curGene, g = serCfg(t);
    var rows = seriesRows(t).filter(function (r) { return r.use; }).sort(function (a, b) { var x = a.meanCq == null ? 99 : a.meanCq, y = b.meanCq == null ? 99 : b.meanCq; return x - y; });
    rows.forEach(function (r, i) { (g.rows[r.key] = g.rows[r.key] || {}).qty = qtyInput(top / Math.pow(fac, i)); });
    g.hi = ""; g.lo = "";
    render();
  });
  function c2m() {
    var ng = LM.parse($("c2mConc").value), L = LM.parse($("c2mLen").value), k = $("c2mKind").value;
    var c = Q.copiesFromMass(ng, L, k);
    $("c2mOut").innerHTML = isFinite(c) ? "= <b>" + esc(Q.fmtQty(c)) + "</b> copies/µL · 1 ng = " + esc(Q.fmtQty(Q.copiesFromMass(1, L, k))) + " copies" : "";
  }
  ["c2mConc", "c2mLen", "c2mKind"].forEach(function (id) { $(id).addEventListener("input", c2m); $(id).addEventListener("change", c2m); });
  function setRange() { var g = serCfg(state.curGene); g.hi = $("rangeHi").value; g.lo = $("rangeLo").value; render(); }
  $("rangeHi").addEventListener("change", setRange); $("rangeLo").addEventListener("change", setRange);
  ["effLo", "effHi", "r2", "resid", "lod"].forEach(function (k) {
    $("th" + k.charAt(0).toUpperCase() + k.slice(1)).addEventListener("change", function () { var v = LM.parse(this.value); state.cth[k] = isFinite(v) && v >= 0 ? String(v) : CTH[k]; render(); });
  });
  $("thReset").addEventListener("click", function () { state.cth = JSON.parse(JSON.stringify(CTH)); render(); });
  $("tplVol").addEventListener("change", function () { var v = LM.parse(this.value); state.tplVol = v > 0 ? String(v) : "2"; render(); });
  $("preDil").addEventListener("change", function () { var v = LM.parse(this.value); state.preDil = v >= 1 ? String(v) : "1"; render(); });
  $("useEff").addEventListener("click", function (e) {
    if (!e.target.closest("#useEffBtn")) return;
    var tg = state.targets[state.curGene]; if (tg) { tg.eff = "curve"; render(); }
  });
  ["levRows", "absRows"].forEach(function (id) { $(id).addEventListener("click", function (e) { var b = e.target.closest("[data-uid]"); if (b && !b.disabled) toggle([b.dataset.uid]); }); });

  var rt = null;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (res && res.groups.some(function (g) { return g.n; })) $("chart").innerHTML = chartSvg(); }, 200); });

  $("toPlot").addEventListener("click", function () {
    var gene = $("plotGene").value;
    if (!res || !gene || !window.LMH) return;
    var rows = []; // groups in the order of the table, one value per biological sample
    res.groups.forEach(function (g) { if (g.target === gene) (g.values || []).forEach(function (v) { rows.push([g.group, Math.pow(2, v), ""]); }); });
    window.LMH.send("superplot", { from: "qPCR ΔΔCq", ylab: "Relative " + gene + " expression", value: "biological sample", rep: "biological sample", ctrl: res.control, log: true, rows: rows,
      note: "One value per biological sample, on a log scale. Were the samples matched (same day or donor)? Add an Experiment column to use a paired test." }, "../superplot/");
  });

  // first visit: show the example
  if (!state.files.length && !LM.load(KEY + ".seen")) { LM.save(KEY + ".seen", 1); loadExample(state.mode); }
  else render();
  window.LMQ.debug = { state: function () { return state; }, res: function () { return res; }, curves: function () { return curves; }, series: function () { return SM; }, render: render, readFiles: readFiles, chartSvg: chartSvg, setMode: setMode, loadExample: loadExample, absRows: function (t) { return absRows(t || state.curGene, allWells()); } };
})();
