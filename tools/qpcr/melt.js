// labmate.tools — 2.5 qPCR, MELT CURVE tab (page). Maths and file reading in melt-core.js (window.LMMelt).
(function () {
  "use strict";
  var LM = window.LM, M = window.LMMelt;
  var KEY = "labmate.qpcr.melt.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  var REQ = "../../contact/?topic=qpcr&about=melt";
  var COL = { ok: "#2E9E5B", info: "#2C6E9B", warn: "#B7791F", bad: "#A3341F", ntc: "#8A918C", excluded: "#C9C5B8" };
  var EXAMPLE = {
    files: ["example-cfx-melt-derivative.csv", "example-cfx-melt-rfu.csv", "example-cfx-melt-cq.csv"],
    note: "Showing an example run (Bio-Rad CFX, SYBR Green, 65–95 °C in 0.5 °C steps): GAPDH, ACTB, IL6 and MYC in macrophages, with two NTCs per gene. The −dF/dT and RFU exports carry the curves; the Cq results file names the wells. Open your own files to replace it."
  };

  // ---------------------------------------------------------------- state
  function fresh() {
    return { files: [], curves: [], annots: [], edit: {}, excluded: {}, th: JSON.parse(JSON.stringify(M.DEFAULTS)), amp: {}, gene: "", view: "d", sel: "", onlyFlagged: false, allGenes: false, example: false, nextId: 1 };
  }
  var state = LM.load(KEY);
  if (!state || !Array.isArray(state.curves)) state = fresh();
  (function () { var d = fresh(); Object.keys(d).forEach(function (k) { if (state[k] == null) state[k] = d[k]; }); Object.keys(M.DEFAULTS).forEach(function (k) { if (state.th[k] == null) state.th[k] = M.DEFAULTS[k]; }); })();
  var res = null, rows = [];

  function save() {
    LM.save(KEY, state); // very large runs may not fit in local storage; the page still works
  }
  function isMelt() { return document.body.classList.contains("qp-mode-melt"); }

  // ---------------------------------------------------------------- loading
  // merge: a raw file and a derivative file of the same run (CFX writes both) become one curve per well
  function addSet(fileName, set) {
    var fid = state.nextId++;
    var f = { id: fid, name: fileName + (set.sheet ? " · " + set.sheet : ""), instrument: set.instrument, layout: set.layout, kind: set.kind, n: 0, merged: 0 };
    set.curves.forEach(function (c) {
      var key = (c.well || c.label) + "\u0001" + (c.target || "");
      var other = state.curves.filter(function (x) { return (x.well || x.label) + "\u0001" + (x.target || "") === key && x.t.length === c.t.length && Math.abs(x.t[0] - c.t[0]) < 0.05 && ((c.d && !x.d) || (c.f && !x.f)); })[0];
      if (other) {
        if (c.d && !other.d) other.d = c.d;
        if (c.f && !other.f) other.f = c.f;
        if (!other.sample && c.sample) other.sample = c.sample;
        f.merged++;
        return;
      }
      state.curves.push({ uid: fid + ":" + (c.well || c.label), file: fid, label: c.label, well: c.well || "", sample: c.sample || "", target: c.target || "", task: c.task || "", t: c.t, f: c.f || null, d: c.d || null });
      f.n++;
    });
    state.files.push(f);
    return f;
  }
  function readFiles(list) {
    var arr = Array.prototype.slice.call(list), msgs = [], chain = Promise.resolve();
    arr.forEach(function (file) {
      chain = chain.then(function () {
        return file.arrayBuffer().then(function (buf) { return M.readAny(file.name, buf); }).then(function (r) {
          if (state.example) { state = fresh(); }
          if (r.record) { openRecord(r.record); msgs.push(file.name + ": record opened, " + state.curves.length + " wells"); return; }
          r.annots.forEach(function (a) { state.annots.push({ name: file.name, map: a }); });
          r.sets.forEach(function (s) {
            var f = addSet(file.name, s);
            msgs.push(file.name + (s.sheet ? " · " + s.sheet : "") + ": " + (s.instrument || "table") + ", " + (s.kind === "raw" ? "raw fluorescence" : "−dF/dT") + ", " + (f.n ? f.n + " wells" : "") + (f.merged ? (f.n ? ", " : "") + "added to " + f.merged + " wells already open" : ""));
          });
          if (!r.sets.length && r.annots.length) msgs.push(file.name + ": sample names, genes and types for " + Object.keys(r.annots[0]).length + " wells (no melt data in this file)");
          if (!r.sets.length && !r.annots.length) msgs.push("✗ " + file.name + ": no melt data found — it needs a temperature column and one column of fluorescence or −dF/dT per well. Check the export, or tell us the instrument.");
        }).catch(function (e) { msgs.push("✗ " + file.name + ": " + e.message); });
      });
    });
    return chain.then(function () { loadMsg(msgs); pickGene(); render(); });
  }
  function loadMsg(msgs) {
    var bad = msgs.some(function (m) { return m.charAt(0) === "✗"; });
    $("mcLoadMsg").innerHTML = msgs.map(function (m) { return "<span" + (m.charAt(0) === "✗" ? ' class="bad"' : "") + ">" + esc(m) + "</span>"; }).join("") +
      (bad ? '<span class="qp-req-line">Your instrument\'s file isn\'t read? <a href="' + REQ + '">Tell us</a> — we\'ll add it.</span>' : "");
  }
  function usePaste() {
    var txt = $("mcPasteText").value;
    if (!txt.trim()) return;
    var r = M.readPaste(txt);
    if (!r.sets.length) { loadMsg(["✗ Pasted table: no temperature column with curves next to it was found. Put the temperatures in the first column and include the header row."]); return; }
    if (state.example) state = fresh();
    var f = addSet("Pasted table", r.sets[0]);
    loadMsg(["Pasted table: " + f.n + " wells, " + (r.sets[0].kind === "raw" ? "raw fluorescence" : "−dF/dT")]);
    pickGene(); render();
  }
  function loadExample() {
    return Promise.all(EXAMPLE.files.map(function (n) { return fetch(n).then(function (r) { if (!r.ok) throw new Error("not found"); return r.arrayBuffer(); }); })).then(function (bufs) {
      state = fresh();
      return Promise.all(bufs.map(function (b, i) { return M.readAny(EXAMPLE.files[i], b); })).then(function (rs) {
        rs.forEach(function (r, i) {
          r.annots.forEach(function (a) { state.annots.push({ name: EXAMPLE.files[i], map: a }); });
          r.sets.forEach(function (s) { addSet(EXAMPLE.files[i], s); });
        });
        state.example = true;
        state.gene = "IL6";
        $("mcLoadMsg").innerHTML = "";
        render();
      });
    }).catch(function () { loadMsg(["✗ The example files could not be loaded."]); });
  }
  function openRecord(rec) {
    var st = fresh();
    ["curves", "annots", "edit", "excluded", "amp", "gene", "view"].forEach(function (k) { if (rec[k] != null) st[k] = rec[k]; });
    if (rec.th) Object.keys(M.DEFAULTS).forEach(function (k) { if (rec.th[k] != null) st.th[k] = String(rec.th[k]); });
    st.files = rec.files || [{ id: 1, name: "record", instrument: rec.instrument || "", n: st.curves.length }];
    st.nextId = 1 + st.files.reduce(function (m, f) { return Math.max(m, f.id || 0); }, 0);
    state = st;
  }

  // ---------------------------------------------------------------- wells with names, genes and types
  function annotFor(c) {
    var o = {};
    if (!c.well) return o;
    state.annots.forEach(function (a) { var x = a.map[c.well]; if (x) Object.keys(x).forEach(function (k) { if (o[k] == null && x[k] != null && x[k] !== "") o[k] = x[k]; }); });
    return o;
  }
  function wellsIn() {
    return state.curves.map(function (c) {
      var a = annotFor(c), e = state.edit[c.uid] || {};
      var sample = c.sample || a.sample || "";
      var task = e.task || c.task || a.task || (/^(ntc|nrt|no ?template|blank|water|h2o|neg(ative)?)\b/i.test(sample) ? "ntc" : "unknown");
      if (!sample && task === "ntc") sample = "NTC";
      return { uid: c.uid, well: c.well, label: c.well || c.label, sample: sample, target: e.target != null ? e.target : (c.target || a.target || ""), task: task, cq: a.cq != null ? a.cq : null, excluded: !!state.excluded[c.uid], curve: c, file: c.file };
    });
  }
  function geneList() {
    var g = {};
    wellsIn().forEach(function (w) { g[w.target] = 1; });
    return Object.keys(g).sort(function (a, b) { return a === "" ? 1 : b === "" ? -1 : a.localeCompare(b); });
  }
  function pickGene() {
    var gs = geneList();
    if (gs.indexOf(state.gene) < 0) state.gene = gs[0] != null ? gs[0] : "";
  }
  function gName(g) { return g === "" ? "No gene" : g; }

  // ---------------------------------------------------------------- render
  function render() {
    var has = state.curves.length > 0;
    document.body.classList.toggle("mc-empty", !has);
    $("mcExampleNote").hidden = !state.example;
    if (state.example) $("mcExampleNote").textContent = EXAMPLE.note;
    renderFiles();
    if (has) {
      pickGene();
      var ws = wellsIn();
      res = M.analyze({ wells: ws, th: state.th, amplicons: state.amp });
      res.wells.forEach(function (w, i) { w.file = ws[i].file; w.curve = ws[i].curve; });
    } else res = null;
    renderGenes();
    renderChart();
    renderWells();
    renderTh();
    renderMethods();
    save();
  }
  function renderFiles() {
    $("mcFiles").innerHTML = state.files.map(function (f) {
      return '<div class="qp-file"><div class="qp-file-h"><b>' + esc(f.name) + '</b><span>' + esc(f.instrument || "") + (f.kind ? " · " + (f.kind === "raw" ? "raw fluorescence" : "−dF/dT") : "") + " · " + (f.n ? f.n + " wells" : "") + (f.merged ? (f.n ? ", " : "") + "same " + f.merged + " wells as above" : "") +
        '</span><button type="button" class="c-x" data-rm="' + f.id + '" aria-label="Remove ' + esc(f.name) + '">×</button></div></div>';
    }).join("") + (state.annots.length ? '<p class="cs-hint mc-annot">Names, genes and types from: ' + state.annots.map(function (a) { return esc(a.name); }).filter(function (v, i, A) { return A.indexOf(v) === i; }).join(", ") + ' <button type="button" class="lm-link" id="mcDropAnnot">FORGET THEM</button></p>' :
      state.curves.length && !state.curves.some(function (c) { return c.target; }) ? '<p class="cs-hint mc-annot"><b>No gene names in the melt file.</b> Open the results export of the same run (the Cq table, Sample Setup or melt peak table) together with it, or type the genes in step 3.</p>' : "");
  }

  function renderGenes() {
    var gs = res ? res.genes : [];
    $("mcGenes").innerHTML = gs.map(function (g) {
      return '<button type="button" data-v="' + esc(g.target) + '" aria-pressed="' + (g.target === state.gene ? "true" : "false") + '"><i class="qp-dot" style="background:' + COL[g.status] + '"></i>' + esc(gName(g.target)) + "</button>";
    }).join("");
    var hasRaw = res && res.wells.some(function (w) { return w.prep && w.prep.raw; });
    $("mcViewBox").hidden = !hasRaw;
    if (!hasRaw && state.view === "f") state.view = "d";
    Array.prototype.forEach.call($("mcViewSeg").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.dataset.v === state.view ? "true" : "false"); });
    $("mcGeneRows").innerHTML = gs.map(function (g) {
      var ntc = !g.nNtc ? "—" : g.ntcBad ? '<span class="mc-s bad">' + g.ntcBad + " of " + g.nNtc + " with product</span>" : g.ntcOther ? '<span class="mc-s warn">' + g.ntcOther + " of " + g.nNtc + " with a peak</span>" : g.ntcDimer ? '<span class="mc-s info">primer dimer only</span>' : '<span class="mc-s ok">clean</span>';
      var pred = g.pred ? '<span class="mc-pred' + (g.pred.off ? " is-off" : "") + '">≈ ' + g.pred.tm.toFixed(1) + " °C (" + g.pred.n + " bp, " + g.pred.gc.toFixed(0) + "% GC)" + (isFinite(g.pred.diff) ? (g.pred.off ? " — measured " + (g.pred.diff > 0 ? "+" : "") + g.pred.diff.toFixed(1) + " °C off: check the amplicon" : " ✓") : "") + "</span>" : "";
      var bad = state.amp[g.target] && !g.pred ? '<span class="mc-pred is-off">at least 40 bases of A/C/G/T</span>' : "";
      return '<tr class="' + (g.target === state.gene ? "is-sel" : "") + '" data-g="' + esc(g.target) + '"><td class="nm">' + esc(gName(g.target)) + '</td><td class="n">' + g.nSamp + (g.nNtc ? " + " + g.nNtc + " NTC" : "") + '</td><td class="n"><b>' + (isFinite(g.tm) ? g.tm.toFixed(1) : "—") + "</b>" + (isFinite(g.tmSd) ? " ± " + g.tmSd.toFixed(2) : "") +
        '</td><td class="n">' + (isFinite(g.tmMin) ? g.tmMin.toFixed(1) + "–" + g.tmMax.toFixed(1) : "—") + "</td><td>" + ntc + '</td><td><span class="mc-s ' + g.status + '">' + esc(g.verdict) + "</span></td>" +
        '<td class="mc-amp"><input type="text" class="pp-in" data-amp="' + esc(g.target) + '" value="' + esc(state.amp[g.target] || "") + '" placeholder="paste amplicon" spellcheck="false" aria-label="Amplicon sequence for ' + esc(gName(g.target)) + '"> ' + pred + bad + "</td></tr>";
    }).join("");
    var g0 = gs.filter(function (g) { return g.target === state.gene; })[0];
    $("mcSum").textContent = g0 ? gName(g0.target).toUpperCase() + " · Tm " + (isFinite(g0.tm) ? g0.tm.toFixed(1) + " °C" : "—") : "−dF/dT · ONE PEAK PER PRODUCT";
    var fl = [];
    if (g0) {
      if (g0.status === "ok") fl.push('<li class="info"><b>✓</b> ' + esc(gName(g0.target)) + ": one peak at " + g0.tm.toFixed(1) + " °C in all " + g0.nSingle + " sample wells" + (g0.nNtc ? (g0.ntcDimer ? "; the NTCs show only primer dimer." : "; NTCs clean.") : ".") + "</li>");
      else fl.push("<li><b>" + esc(gName(g0.target).toUpperCase()) + "</b> " + esc(g0.verdict) + ". Tap a well below to see its curve.</li>");
      if (g0.target === "" && geneList().length === 1) fl.push('<li><b>NO GENES</b> All wells are treated as one assay. If the plate has several primer pairs, give each well its gene (step 3) or open the results file with the gene names.</li>');
    }
    $("mcFlags").innerHTML = fl.join("");
  }

  // ---------------------------------------------------------------- chart
  function nice(lo, hi, n) {
    var span = hi - lo || 1, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = span / n / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var out = []; for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function fmtY(v) { var a = Math.abs(v); return a >= 1e4 || (a < 0.01 && a > 0) ? v.toExponential(1).replace("e+", "e") : a >= 100 ? v.toFixed(0) : a >= 1 ? +v.toFixed(1) + "" : +v.toFixed(3) + ""; }
  function chartWells() {
    if (!res) return [];
    return res.wells.filter(function (w) { return w.target === state.gene && w.prep; });
  }
  function chartSvg(forExport) {
    var ws = chartWells(), g = res.genes.filter(function (x) { return x.target === state.gene; })[0];
    var raw = state.view === "f";
    var box = $("mcChart"), W = forExport ? 900 : Math.max(300, Math.min(980, (box.clientWidth || 800))), H = forExport ? 460 : (W < 500 ? 280 : 360);
    var ml = 58, mr = 14, mt = 18, mb = 40;
    var shown = ws.filter(function (w) { return !w.excluded && (!raw || w.prep.raw); });
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    shown.forEach(function (w) {
      var ys = raw ? w.prep.raw : w.prep.d;
      w.prep.t.forEach(function (t, i) { x0 = Math.min(x0, t); x1 = Math.max(x1, t); var v = ys[i]; if (isFinite(v)) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } });
    });
    if (!isFinite(x0)) return '<p class="qp-wait">No curves to show for this gene.</p>';
    if (!raw) y0 = Math.min(0, y0);
    var pad = (y1 - y0) * 0.06; y1 += pad; if (y0 < 0) y0 -= pad * 0.3;
    var X = function (v) { return ml + (v - x0) / (x1 - x0) * (W - ml - mr); }, Y = function (v) { return mt + (y1 - v) / (y1 - y0) * (H - mt - mb); };
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" class="mc-svg" role="img" aria-label="Melt curves of ' + esc(gName(state.gene)) + '" font-family="IBM Plex Mono, monospace">';
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#fff"/>';
    // primer-dimer zone and the gene's Tm
    if (g && isFinite(g.tm) && !raw) {
      var zx = X(Math.max(x0, Math.min(x1, g.tm - res.th.dimerGap)));
      if (zx > ml) s += '<rect x="' + ml + '" y="' + mt + '" width="' + (zx - ml) + '" height="' + (H - mt - mb) + '" fill="#F6E7C8" opacity="0.45"/><text x="' + (ml + 6) + '" y="' + (H - mb - 8) + '" font-size="11" fill="#8A4B0F">primer-dimer zone</text>';
    }
    nice(x0, x1, W < 500 ? 5 : 8).forEach(function (v) { s += '<line x1="' + X(v) + '" x2="' + X(v) + '" y1="' + mt + '" y2="' + (H - mb) + '" stroke="#EEEAE0"/><text x="' + X(v) + '" y="' + (H - mb + 15) + '" font-size="11" text-anchor="middle" fill="#4A5655">' + v + "</text>"; });
    nice(y0, y1, 5).forEach(function (v) { s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#EEEAE0"/><text x="' + (ml - 6) + '" y="' + (Y(v) + 4) + '" font-size="11" text-anchor="end" fill="#4A5655">' + fmtY(v) + "</text>"; });
    s += '<path d="M' + ml + " " + mt + " V" + (H - mb) + " H" + (W - mr) + '" stroke="#1B2224" stroke-width="1.2" fill="none"/>';
    s += '<text x="' + ((ml + W - mr) / 2) + '" y="' + (H - 6) + '" font-size="12" text-anchor="middle" fill="#1B2224">Temperature (°C)</text>';
    s += '<text transform="translate(14 ' + ((mt + H - mb) / 2) + ') rotate(-90)" font-size="12" text-anchor="middle" fill="#1B2224">' + (raw ? "Fluorescence" : "−dF/dT") + "</text>";
    if (g && isFinite(g.tm) && !raw) s += '<line x1="' + X(g.tm) + '" x2="' + X(g.tm) + '" y1="' + mt + '" y2="' + (H - mb) + '" stroke="#17403D" stroke-dasharray="4 3"/><text x="' + (X(g.tm) + 4) + '" y="' + (mt + 12) + '" font-size="11" fill="#17403D">Tm ' + g.tm.toFixed(1) + "</text>";
    var order = shown.slice().sort(function (a, b) { var r = function (w) { return w.uid === state.sel ? 3 : w.status === "ok" ? 0 : w.task === "ntc" && w.status !== "bad" ? 0.5 : 1; }; return r(a) - r(b); });
    order.forEach(function (w) {
      var ys = raw ? w.prep.raw : w.prep.d, d = "";
      w.prep.t.forEach(function (t, i) { if (isFinite(ys[i])) d += (d ? "L" : "M") + X(t).toFixed(1) + " " + Y(ys[i]).toFixed(1); });
      var sel = w.uid === state.sel, ntc = w.task === "ntc";
      var c = sel ? "#1B2224" : ntc ? (w.status === "bad" ? COL.bad : COL.ntc) : COL[w.status] || COL.ok;
      s += '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (sel ? 2.6 : 1.3) + '"' + (ntc ? ' stroke-dasharray="5 3"' : "") + ' opacity="' + (sel || w.status !== "ok" ? 1 : 0.75) + '" data-uid="' + esc(w.uid) + '"><title>' + esc(w.label + " · " + (w.sample || "") + (w.main ? " · Tm " + w.main.tm.toFixed(2) : "")) + "</title></path>";
      if (sel && !raw) w.peaks.forEach(function (k) { s += '<circle cx="' + X(k.tm) + '" cy="' + Y(k.height) + '" r="4" fill="#fff" stroke="#1B2224" stroke-width="1.5"/><text x="' + (X(k.tm) + 6) + '" y="' + (Y(k.height) - 6) + '" font-size="11" fill="#1B2224">' + k.tm.toFixed(1) + "</text>"; });
    });
    if (forExport) s += '<text x="' + (W - mr) + '" y="' + (mt - 4) + '" font-size="11" text-anchor="end" fill="#4A5655">' + esc(gName(state.gene)) + " · labmate.tools qPCR melt curve</text>";
    return s + "</svg>";
  }
  function renderChart() {
    if (!res) { $("mcChart").innerHTML = '<p class="qp-wait">Open a melt export, paste a table, or try the example — the curves appear here.</p>'; $("mcLegend").innerHTML = ""; return; }
    $("mcChart").innerHTML = chartSvg();
    $("mcLegend").innerHTML = [["ok", "one peak"], ["info", "note"], ["warn", "check"], ["bad", "problem"]].map(function (x) { return '<span><i class="qp-dot" style="background:' + COL[x[0]] + '"></i>' + x[1] + "</span>"; }).join("") +
      '<span><i class="mc-dash"></i>NTC</span>' + (state.sel ? '<span><i class="qp-dot" style="background:#1B2224"></i>selected well</span>' : "");
  }

  // ---------------------------------------------------------------- wells
  function flagChip(f) { return '<span class="pp-flag mc-f ' + f[2] + '" title="' + esc(f[1]) + '">' + esc(f[0]) + "</span>"; }
  function renderWells() {
    if (!res) { $("mcWellRows").innerHTML = ""; $("mcPlates").innerHTML = ""; $("mcWellSum").textContent = ""; setExport(false); return; }
    setExport(true);
    $("mcOnlyFlagged").checked = !!state.onlyFlagged; $("mcAllGenes").checked = !!state.allGenes;
    rows = res.wells.filter(function (w) { return (state.allGenes || w.target === state.gene) && (!state.onlyFlagged || w.status === "warn" || w.status === "bad"); });
    var genes = geneList();
    $("mcWellRows").innerHTML = rows.map(function (w) {
      var others = w.peaks.slice(1).map(function (k) { return k.tm.toFixed(1) + " (" + Math.round(k.rel * 100) + "%)"; }).join(", ");
      var fl = w.flags.filter(function (f) { return f[2] !== "ok"; });
      var ok = !w.excluded && w.prep && !fl.length;
      return '<tr class="mc-r ' + (w.uid === state.sel ? "is-sel " : "") + (w.excluded ? "is-ex" : "") + '" data-uid="' + esc(w.uid) + '">' +
        '<td class="u"><input type="checkbox" data-use="' + esc(w.uid) + '"' + (w.excluded ? "" : " checked") + ' aria-label="Use well ' + esc(w.label) + '"></td>' +
        '<td class="nm"><i class="qp-dot" style="background:' + (COL[w.status] || COL.ok) + '"></i>' + esc(w.label) + "</td><td>" + esc(w.sample) + "</td>" +
        '<td><input type="text" class="pp-in mc-gin" list="mcGeneList" data-gene="' + esc(w.uid) + '" value="' + esc(w.target) + '" aria-label="Gene of well ' + esc(w.label) + '"></td>' +
        '<td><select data-task="' + esc(w.uid) + '" aria-label="Type of well ' + esc(w.label) + '">' + [["unknown", "Sample"], ["ntc", "NTC"], ["standard", "Standard"]].map(function (o) { return '<option value="' + o[0] + '"' + (w.task === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></td>" +
        '<td class="n">' + (w.cq != null ? w.cq.toFixed(2) : "—") + '</td><td class="n"><b>' + (w.main ? w.main.tm.toFixed(2) : "—") + "</b></td><td>" + esc(others) + "</td>" +
        '<td class="ck">' + (w.excluded ? '<span class="cs-hint">not used</span>' : ok ? '<span class="dt-ok">✓</span>' + (w.task === "ntc" ? " clean" : "") : fl.map(flagChip).join(" ")) + "</td></tr>";
    }).join("") + '<datalist id="mcGeneList">' + genes.filter(Boolean).map(function (g) { return '<option value="' + esc(g) + '">'; }).join("") + "</datalist>";
    var nF = res.wells.filter(function (w) { return !w.excluded && (w.status === "warn" || w.status === "bad"); }).length;
    $("mcWellSum").textContent = res.wells.length + " WELLS · " + (nF ? nF + " TO CHECK" : "ALL CLEAR");
    // plate maps
    $("mcPlates").innerHTML = state.files.map(function (f) {
      var ws = res.wells.filter(function (w) { return w.file === f.id && /^[A-P]\d{1,2}$/.test(w.well); });
      if (ws.length < 4) return "";
      var at = {}; ws.forEach(function (w) { at[w.well] = w; });
      var big = ws.some(function (w) { return w.well.charCodeAt(0) > 72 || +w.well.slice(1) > 12; });
      var R = big ? 16 : 8, C = big ? 24 : 12;
      var h = '<div class="qp-plate-k">' + esc(f.name) + '</div><div class="mm-wrap"><table class="qp-plate mc-plate' + (big ? " is-384" : "") + '"><thead><tr><th></th>';
      for (var c = 1; c <= C; c++) h += "<th>" + c + "</th>";
      h += "</tr></thead><tbody>";
      for (var r = 0; r < R; r++) {
        var L = String.fromCharCode(65 + r); h += "<tr><th>" + L + "</th>";
        for (c = 1; c <= C; c++) {
          var w = at[L + c];
          if (!w) { h += '<td class="e"></td>'; continue; }
          h += '<td><button type="button" class="qp-w mc-w' + (w.excluded ? " is-ex" : "") + (w.uid === state.sel ? " is-sel" : "") + '" data-uid="' + esc(w.uid) + '" style="border-top-color:' + (w.excluded ? COL.excluded : COL[w.status] || COL.ok) + '" title="' + esc(w.well + " · " + (w.sample || "—") + " · " + (w.target || "—") + (w.main ? " · Tm " + w.main.tm.toFixed(2) : " · no peak") + (w.flags.length ? " · " + w.flags.map(function (x) { return x[0]; }).join(", ") : "")) + '">' +
            (w.task === "ntc" ? "<i>N</i>" : "") + (w.main ? w.main.tm.toFixed(1) : "—") + "</button></td>";
        }
        h += "</tr>";
      }
      return h + "</tbody></table></div>";
    }).join("");
  }
  function setExport(on) { ["mcCopy", "mcCsv", "mcPng", "mcSvg", "mcJson", "mcMethodsCopy", "mcPrint"].forEach(function (id) { $(id).disabled = !on; }); }
  function renderTh() {
    ["minPeak", "second", "dimerGap", "shift", "rep"].forEach(function (k) { $("mcTh" + k.charAt(0).toUpperCase() + k.slice(1)).value = state.th[k]; });
    var changed = Object.keys(M.DEFAULTS).filter(function (k) { return String(+state.th[k]) !== String(+M.DEFAULTS[k]); });
    $("mcThNote").textContent = changed.length ? "changed: " + changed.length : "defaults";
  }

  // ---------------------------------------------------------------- methods and exports
  function methodsText() {
    if (!res) return "";
    var inst = state.files.map(function (f) { return f.instrument; }).filter(function (v, i, A) { return v && A.indexOf(v) === i; }).join(", ");
    var src = res.wells.some(function (w) { return w.prep && w.prep.src === "exported"; }) ? "the −dF/dT exported by the instrument software" : "−dF/dT computed from the raw fluorescence (Savitzky–Golay, quadratic, about 1 °C window)";
    var t = "Melt curves" + (inst ? " (" + inst + ")" : "") + " were analysed with the labmate.tools qPCR melt-curve tab (" + M.ALGO + ") on " + new Date().toISOString().slice(0, 10) + ", using " + src + ". " +
      "Peaks closer than " + M.EDGE + " °C to the ends of the melt were ignored; a peak was called when it reached " + res.th.minPeak + "% of the gene's median peak and, for a second peak in a well, " + res.th.second + "% of the well's main peak. Tm is the vertex of a parabola through the top three points. " +
      "Peaks more than " + res.th.dimerGap + " °C below the gene's median Tm were classed as primer dimers, other peaks more than " + M.PRODUCT_WIN + " °C away as a second product; Tm shifts above " + res.th.shift + " °C and replicate Tm ranges above " + res.th.rep + " °C were flagged. ";
    t += res.genes.filter(function (g) { return g.nSamp; }).map(function (g) {
      return gName(g.target) + ": Tm " + (isFinite(g.tm) ? g.tm.toFixed(1) + " °C" + (isFinite(g.tmSd) ? " ± " + g.tmSd.toFixed(2) : "") : "not determined") + " (" + g.nSingle + " of " + g.nSamp + " sample wells with a single peak" + (g.nNtc ? "; NTC " + (g.ntcBad ? "with product in " + g.ntcBad + " of " + g.nNtc : g.ntcDimer ? "primer dimer only" : g.ntcOther ? "with an unexplained peak" : "clean") : "") + ")";
    }).join("; ") + ".";
    var ex = res.wells.filter(function (w) { return w.excluded; }).map(function (w) { return w.label; });
    if (ex.length) t += " Wells left out: " + ex.join(", ") + ".";
    return t;
  }
  function renderMethods() { $("mcMethods").textContent = methodsText(); }
  function tableRows() {
    var out = [["File", "Well", "Sample", "Gene", "Type", "Cq", "Tm main (°C)", "Main peak size", "Other peaks (Tm °C, % of main)", "Peaks", "Status", "Flags", "Used"]];
    res.wells.forEach(function (w) {
      var f = state.files.filter(function (x) { return x.id === w.file; })[0];
      out.push([f ? f.name : "", w.label, w.sample, w.target, w.task, w.cq != null ? w.cq.toFixed(2) : "", w.main ? w.main.tm.toFixed(2) : "", w.main ? w.main.size.toPrecision(4) : "",
        w.peaks.slice(1).map(function (k) { return k.tm.toFixed(2) + " (" + Math.round(k.rel * 100) + "%, " + k.kind + ")"; }).join("; "), w.peaks.length, w.status,
        w.flags.filter(function (x) { return x[2] !== "ok"; }).map(function (x) { return x[0] + ": " + x[1]; }).join(" | "), w.excluded ? "no" : "yes"]);
    });
    return out;
  }
  function csvCell(v) { v = String(v == null ? "" : v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function stamp() { return new Date().toISOString().slice(0, 10); }
  function download(name, text, type) {
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: type }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function flash(t) { $("mcCopied").textContent = t; setTimeout(function () { $("mcCopied").textContent = ""; }, 1800); }
  function svgToPng(svg, name) {
    var img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"), k = 2; c.width = img.width * k; c.height = img.height * k;
      var x = c.getContext("2d"); x.scale(k, k); x.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000); });
    };
    img.src = url;
  }
  function record() {
    return { tool: "labmate.tools 2.5 qPCR — melt curve", algo: M.ALGO, saved: new Date().toISOString(), files: state.files, curves: state.curves, annots: state.annots, edit: state.edit, excluded: state.excluded, th: state.th, amp: state.amp, gene: state.gene, view: state.view,
      results: res ? { genes: res.genes.map(function (g) { return { gene: g.target, tm: g.tm, tmSd: g.tmSd, verdict: g.verdict, predicted: g.pred ? g.pred.tm : null }; }), wells: res.wells.map(function (w) { return { well: w.label, sample: w.sample, gene: w.target, type: w.task, peaks: w.peaks.map(function (k) { return { tm: +k.tm.toFixed(3), rel: +k.rel.toFixed(3), kind: k.kind }; }), flags: w.flags.map(function (f) { return f[0]; }), used: !w.excluded }; }) } : null };
  }

  // ---------------------------------------------------------------- events
  var drop = $("mcDrop");
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
  $("mcFileIn").addEventListener("change", function () { if (this.files.length) readFiles(this.files).then(function () { $("mcFileIn").value = ""; }); });
  $("mcExample").addEventListener("click", loadExample);
  $("mcPasteUse").addEventListener("click", usePaste);
  $("clear").addEventListener("click", function () { if (!isMelt()) return; state = fresh(); $("mcLoadMsg").innerHTML = ""; render(); });
  $("mcFiles").addEventListener("click", function (e) {
    var b = e.target.closest("[data-rm]");
    if (b) { var id = +b.dataset.rm; state.files = state.files.filter(function (f) { return f.id !== id; }); state.curves = state.curves.filter(function (c) { return c.file !== id; }); if (!state.files.length) state.example = false; render(); return; }
    if (e.target.closest("#mcDropAnnot")) { state.annots = []; render(); }
  });
  $("mcGenes").addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (b) { state.gene = b.dataset.v; state.sel = ""; render(); } });
  $("mcViewSeg").addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (b) { state.view = b.dataset.v; render(); } });
  $("mcGeneRows").addEventListener("click", function (e) { if (e.target.closest("input")) return; var tr = e.target.closest("tr[data-g]"); if (tr) { state.gene = tr.dataset.g; state.sel = ""; render(); } });
  $("mcGeneRows").addEventListener("change", function (e) { var i = e.target.closest("[data-amp]"); if (i) { var v = i.value.trim(); if (v) state.amp[i.dataset.amp] = v; else delete state.amp[i.dataset.amp]; render(); } });
  function selectWell(uid) {
    var w = res && res.wells.filter(function (x) { return x.uid === uid; })[0];
    if (!w) return;
    state.sel = state.sel === uid ? "" : uid;
    if (w.target !== state.gene) state.gene = w.target;
    render();
  }
  $("mcWellRows").addEventListener("click", function (e) { if (e.target.closest("input, select, option")) return; var tr = e.target.closest("tr[data-uid]"); if (tr) selectWell(tr.dataset.uid); });
  $("mcWellRows").addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.use) { if (t.checked) delete state.excluded[t.dataset.use]; else state.excluded[t.dataset.use] = 1; }
    else if (t.dataset.gene) { (state.edit[t.dataset.gene] = state.edit[t.dataset.gene] || {}).target = t.value.trim(); }
    else if (t.dataset.task) { (state.edit[t.dataset.task] = state.edit[t.dataset.task] || {}).task = t.value; }
    else return;
    render();
  });
  $("mcPlates").addEventListener("click", function (e) { var b = e.target.closest("[data-uid]"); if (b) selectWell(b.dataset.uid); });
  $("mcChart").addEventListener("click", function (e) { var p = e.target.closest("[data-uid]"); if (p) selectWell(p.dataset.uid); });
  $("mcOnlyFlagged").addEventListener("change", function () { state.onlyFlagged = this.checked; render(); });
  $("mcAllGenes").addEventListener("change", function () { state.allGenes = this.checked; render(); });
  ["minPeak", "second", "dimerGap", "shift", "rep"].forEach(function (k) {
    $("mcTh" + k.charAt(0).toUpperCase() + k.slice(1)).addEventListener("change", function () { var v = LM.parse(this.value); state.th[k] = isFinite(v) && v >= 0 ? String(v) : M.DEFAULTS[k]; render(); });
  });
  $("mcThReset").addEventListener("click", function () { state.th = JSON.parse(JSON.stringify(M.DEFAULTS)); render(); });
  $("mcCopy").addEventListener("click", function () { LM.copy(tableRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? "COPIED ✓" : "Copy failed"); }); });
  $("mcCsv").addEventListener("click", function () {
    var lines = tableRows().map(function (r) { return r.map(csvCell).join(","); });
    lines.push("");
    lines.push(["Gene", "Tm (°C)", "Tm SD", "Sample wells", "Single peak", "NTC", "Verdict", "Predicted Tm (°C)"].map(csvCell).join(","));
    res.genes.forEach(function (g) { lines.push([gName(g.target), isFinite(g.tm) ? g.tm.toFixed(2) : "", isFinite(g.tmSd) ? g.tmSd.toFixed(3) : "", g.nSamp, g.nSingle, g.nNtc ? (g.ntcBad ? "product in " + g.ntcBad : g.ntcOther ? "peak in " + g.ntcOther : g.ntcDimer ? "primer dimer only" : "clean") : "", g.verdict, g.pred ? g.pred.tm.toFixed(1) : ""].map(csvCell).join(",")); });
    lines.push(""); lines.push(csvCell("# " + methodsText()));
    download("qpcr-melt-curve-" + stamp() + ".csv", "\ufeff" + lines.join("\n"), "text/csv");
  });
  $("mcSvg").addEventListener("click", function () { download("qpcr-melt-" + (state.gene || "all") + "-" + stamp() + ".svg", chartSvg(true), "image/svg+xml"); });
  $("mcPng").addEventListener("click", function () { svgToPng(chartSvg(true), "qpcr-melt-" + (state.gene || "all") + "-" + stamp() + ".png"); });
  $("mcMethodsCopy").addEventListener("click", function () { LM.copy(methodsText(), function (ok) { flash(ok ? "METHODS COPIED ✓" : "Copy failed"); }); });
  $("mcJson").addEventListener("click", function () { download("qpcr-melt-record-" + stamp() + ".json", JSON.stringify(record()), "application/json"); });
  $("mcPrint").addEventListener("click", function () { window.print(); });
  Array.prototype.forEach.call(document.querySelectorAll("a.mc-req"), function (a) { a.href = REQ; });
  var rt = null;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (res && isMelt()) renderChart(); }, 200); });
  // the chart is sized to its box: redraw when the tab is opened
  document.addEventListener("click", function (e) { if (e.target.closest("[data-mode=melt]")) setTimeout(function () { if (res) renderChart(); }, 0); });

  // first visit: the example
  if (!state.curves.length && !LM.load(KEY + ".seen")) { LM.save(KEY + ".seen", 1); loadExample(); }
  else render();
  M.debug = { state: function () { return state; }, res: function () { return res; }, render: render, readFiles: readFiles, loadExample: loadExample, chartSvg: chartSvg, methods: methodsText, rows: tableRows };
})();
