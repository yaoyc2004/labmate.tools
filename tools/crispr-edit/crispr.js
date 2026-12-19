// labmate.tools — 11.2 CRISPR Edit Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, C = window.LMCR, AB = window.LMAB;
  var KEY = "labmate.crispr.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  var BASE_COL = { A: "#1F9E5B", C: "#257DE0", G: "#1B2224", T: "#E0453A" };
  var EX_GUIDE = "GACCTTCGTCAGCAAGCTGA";
  var EX_FILES = ["pool", "clone-01", "clone-02", "clone-03", "clone-04", "clone-05"];

  // ---------------------------------------------------------------- state
  function optDefaults() { var o = {}; Object.keys(C.DEF).forEach(function (k) { if (k !== "ploidy") o[k] = String(C.DEF[k]); }); return o; }
  function fresh() { return { guides: "", nuc: "spcas9", donor: "", mode: "pool", ploidy: "2", opts: optDefaults(), sel: null, example: false }; }
  var state = LM.load(KEY);
  if (!state || typeof state !== "object") state = null;
  var restored = !!(state && (state.guides || state.donor) && !state.example);
  if (!state) state = fresh();
  (function fill() { var f = fresh(); Object.keys(f).forEach(function (k) { if (state[k] == null) state[k] = f[k]; }); Object.keys(f.opts).forEach(function (k) { if (state.opts[k] == null) state.opts[k] = f.opts[k]; }); })();
  var ctrl = null;          // {file, raw, prep, err}
  var eds = [];             // {file, raw, prep, err}
  var results = new Map(), ctrlMsgs = null, edMsgs = null;
  function save() { try { var s = JSON.parse(JSON.stringify(state)); if (s.example) { s.guides = ""; s.donor = ""; } LM.save(KEY, s); } catch (e) {} }

  function opts() {
    var o = {}; Object.keys(state.opts).forEach(function (k) { var v = LM.parse(state.opts[k]); o[k] = v != null && isFinite(v) ? v : null; });
    o.ploidy = +state.ploidy || 2;
    return C.opts(o);
  }
  function guideList() { return String(state.guides || "").split(/[\s,;]+/).map(C.cleanGuide).filter(function (g) { return g.length; }).slice(0, 3); }
  function sigKey() { var o = opts(); return [guideList().join(","), state.nuc, String(state.donor || "").replace(/\s/g, "").toUpperCase(), JSON.stringify(o), ctrl ? ctrl.file : ""].join("|"); }

  // ---------------------------------------------------------------- analysis
  function analyse() {
    var key = sigKey();
    eds.forEach(function (x) {
      var k = key + "|" + x.file;
      if (results.has(k) || !ctrl || !ctrl.prep || x.err) return;
      var g = guideList();
      if (!g.length) return;
      var r;
      try { r = C.analyze(ctrl.prep, x.prep, g, state.nuc, opts(), state.donor); }
      catch (e) { r = { ok: false, err: "crash", msg: "Could not analyse this trace (" + (e && e.message) + ")." }; }
      results.set(k, r);
    });
    if (results.size > 400) { var keep = new Map(); eds.forEach(function (x) { var k = key + "|" + x.file; if (results.has(k)) keep.set(k, results.get(k)); }); results = keep; }
  }
  function resOf(x) { return x ? results.get(sigKey() + "|" + x.file) || null : null; }
  function sample() { var x = eds.filter(function (y) { return y.file === state.sel; })[0]; return x || null; }
  function natural(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); }
  function shortName(f) { return String(f).replace(/\.(ab1|abi|ab!)$/i, ""); }

  // ---------------------------------------------------------------- loading
  function errText(code) {
    return ({ notabif: "not an ABI trace file (.ab1)", scf: "an SCF trace: not read yet, ask your provider for .ab1", baddir: "the file is damaged or cut off", short: "the file is damaged or cut off", nobases: "no base calls in the file", notrace: "the file has no trace data (peaks), only bases" })[code] || "could not be read";
  }
  function parseFile(name, buf) {
    try { var raw = AB.parse(buf); return { file: name, raw: raw, prep: C.prep(raw, name), err: null }; }
    catch (e) { return { file: name, raw: null, prep: null, err: (e && (e.code || e.message)) || "bad" }; }
  }
  // exFiles: the example traces are still loaded (also after the guide was edited, which ends state.example but keeps the typed guide)
  var exFiles = false;
  function leaveExample() {
    if (exFiles) { exFiles = false; eds = []; ctrl = null; results.clear(); state.sel = null; }
    if (!state.example) return;
    state.example = false; state.guides = ""; state.donor = "";
    $("guides").value = ""; $("donor").value = "";
  }
  function readCtrl(file) {
    var wasEx = state.example || exFiles;
    return file.arrayBuffer().then(function (buf) {
      if (wasEx) leaveExample();
      ctrl = parseFile(file.name, buf); results.clear();
      ctrlMsgs = [ctrl.err ? { ok: false, en: file.name + ": " + errText(ctrl.err) + "." } : { ok: true, en: file.name + ": " + ctrl.prep.n + " bases, " + (ctrl.prep.trim.end - ctrl.prep.trim.start) + " good (mean Q" + Math.round(ctrl.prep.meanQ) + ")" + (ctrl.raw.machine ? ", " + ctrl.raw.machine : "") + "." }];
      if (ctrl.err) ctrl = null;
      render();
    });
  }
  function readEds(files) {
    files = Array.prototype.slice.call(files || []);
    if (state.example || exFiles) leaveExample();
    return Promise.all(files.map(function (f) { return f.arrayBuffer().then(function (b) { return parseFile(f.name, b); }); })).then(function (list) {
      var ok = 0, bad = [];
      list.forEach(function (x) { eds = eds.filter(function (y) { return y.file !== x.file; }); eds.push(x); if (x.err) bad.push(x.file + ": " + errText(x.err)); else ok++; });
      eds.sort(function (a, b) { return natural(a.file, b.file); });
      edMsgs = [];
      if (list.length) edMsgs.push({ ok: !bad.length, en: ok + " edited trace" + (ok === 1 ? "" : "s") + " read" + (bad.length ? "; not read: " + bad.join("; ") : "") + "." });
      if (!ctrl) edMsgs.push({ ok: false, en: "Now open the control trace in step 1." });
      if (!state.sel || !eds.some(function (x) { return x.file === state.sel; })) state.sel = (eds.filter(function (x) { return !x.err; })[0] || {}).file || null;
      render();
    });
  }
  function loadExample() {
    var base = "examples/";
    return Promise.all(["control"].concat(EX_FILES).map(function (n) {
      return fetch(base + n + ".ab1").then(function (r) { if (!r.ok) throw new Error("fetch"); return r.arrayBuffer(); }).then(function (b) { return parseFile(n + ".ab1", b); });
    })).then(function (list) {
      ctrl = list[0]; eds = list.slice(1); results.clear();
      exFiles = true; state.example = true; state.guides = EX_GUIDE; state.nuc = "spcas9"; state.donor = ""; state.sel = "pool.ab1";
      if (state.mode !== "clone") state.mode = "pool";
      $("guides").value = EX_GUIDE; $("donor").value = "";
      ctrlMsgs = null; edMsgs = null;
      render();
    }).catch(function () { ctrlMsgs = [{ ok: false, en: "The example files could not be loaded. Open your own .ab1 files." }]; render(); });
  }

  // ---------------------------------------------------------------- render helpers
  function pc(x, d) { return x == null || !isFinite(x) ? "—" : (x * 100).toFixed(d == null ? 1 : d) + "%"; }
  function pnum(x) { return x == null || !isFinite(x) ? "—" : x.toFixed(1); }
  function setSeg(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === String(v) ? "true" : "false"); }); }
  function msgHtml(list) { return (list || []).map(function (m) { return '<div class="' + (m.ok ? "ok" : "bad") + '">' + esc(m.en) + "</div>"; }).join(""); }
  function callHtml(r, small) {
    if (!r || !r.ok) return '<span class="cr-v cr-v-mix">' + esc(r ? "FAILED" : "…") + "</span>";
    if (state.mode !== "clone") return r.donor ? pnum(r.hdr * 100) : pnum(r.inframe * 100);
    var c = r.clone; if (!c) return "—";
    return '<span class="cr-v cr-v-' + c.cls + '">' + esc(c.verdict.toUpperCase()) + "</span>" + (small ? "" : "");
  }
  function cloneAlleles(c) { return c.calls.map(function (x) { return x.label + (x.n > 1 ? " ×" + x.n : ""); }).join(" / "); }
  function mainAlleles(r) {
    if (!r || !r.ok) return "";
    if (state.mode === "clone" && r.clone && r.clone.clonal) return cloneAlleles(r.clone);
    return r.shown.filter(function (a) { return state.mode === "clone" || a.cand.type !== "wt"; }).slice(0, 4).map(function (a) { return a.label + " " + Math.round(a.frac * 100) + "%"; }).join(", ") || "none";
  }

  // ---------------------------------------------------------------- render
  function render() {
    analyse();
    setSeg("nucSeg", state.nuc); setSeg("modeSeg", state.mode); setSeg("ploidySeg", state.ploidy);
    $("ploidyBox").hidden = state.mode !== "clone";
    if (document.activeElement !== $("guides") && $("guides").value !== state.guides) $("guides").value = state.guides;
    if (document.activeElement !== $("donor") && $("donor").value !== state.donor) $("donor").value = state.donor;
    if (state.donor && !$("donorBox").open) $("donorBox").open = true;
    $("exampleNote").hidden = !state.example;
    $("ctrlName").textContent = ctrl ? "OPEN: " + ctrl.file : "";
    $("ctrlMsg").innerHTML = msgHtml(ctrlMsgs);
    $("edMsg").innerHTML = msgHtml(edMsgs);
    renderGuideInfo();
    renderOpts();
    var any = eds.some(function (x) { return resOf(x); });
    document.body.classList.toggle("el-empty", !any);
    $("wait").textContent = !ctrl ? "Add the control trace, the guide and at least one edited trace, or try the example first." : !guideList().length ? "Type the guide sequence in step 1." : !eds.length ? "Now drop the edited trace(s) in step 2." : "";
    $("resSub").textContent = state.mode === "clone" ? "GENOTYPE OF EVERY CLONE" : "EDITING EFFICIENCY · ALLELES";
    var anyDonor = eds.some(function (x) { var y = resOf(x); return y && y.ok && y.donor; });
    $("callHead").textContent = state.mode === "clone" ? "GENOTYPE" : anyDonor ? "HDR %" : "IN-FRAME %";
    $("callHead").className = state.mode === "clone" ? "" : "n";
    renderTable();
    renderDetail();
    renderFigs();
    var r = resOf(sample());
    $("methods").textContent = any ? methods() : "";
    $("algo").textContent = r && r.ok ? C.ALGO + " · NNLS (Lawson–Hanson) · " + r.nCand + " candidate alleles · rows " + (r.rows[0] + 1) + "–" + r.rows[1] + " of the control read · alignment window " + (r.alignWin[0] + 1) + "–" + r.alignWin[1] + " · p < " + r.opts.pSig : "";
    save();
  }
  function renderGuideInfo() {
    var g = guideList(), box = $("guideInfo");
    if (!g.length) { box.innerHTML = ""; return; }
    if (!ctrl) { box.innerHTML = '<div class="warn">' + esc(g.length + " guide" + (g.length > 1 ? "s" : "") + " entered. Open the control trace to find " + (g.length > 1 ? "them" : "it") + ".") + "</div>"; return; }
    var nuc = C.NUC[state.nuc];
    box.innerHTML = g.map(function (s, i) {
      var f = C.findGuide(ctrl.prep.seq, s, state.nuc), lab = g.length > 1 ? "Guide " + (i + 1) + ": " : "";
      if (!f.ok) return '<div class="bad">' + esc(lab + (f.err === "short" ? "too short (15–30 bases, without the PAM)." : f.err === "long" ? "too long (15–30 bases, without the PAM)." : "not found in the control read on either strand, even with 2 mismatches. Check the sequence and that the control covers the site.")) + "</div>";
      var seq = ctrl.prep.seq, lo = Math.max(0, f.start - 8), hi = Math.min(seq.length, f.start + f.len + 8);
      var pamLen = (nuc.pam || "NG").length, pamFrom, pamTo;
      if (nuc.side === 3) { pamFrom = f.strand > 0 ? f.start + f.len : f.start - pamLen; }
      else { pamFrom = f.strand > 0 ? f.start - pamLen : f.start + f.len; }
      pamTo = pamFrom + pamLen;
      var html = "";
      for (var k = lo; k < hi; k++) {
        if (k === f.cut) html += '<span aria-hidden="true">|</span>';
        var ch = esc(seq[k]);
        html += k >= f.start && k < f.start + f.len ? "<b>" + ch + "</b>" : k >= pamFrom && k < pamTo ? "<i>" + ch + "</i>" : ch;
      }
      var txt = lab + "found on the " + (f.strand > 0 ? "same (+)" : "opposite (−)") + " strand of the control read, cut between bases " + f.cut + " and " + (f.cut + 1) + (f.mism ? ", " + f.mism + " mismatch" + (f.mism > 1 ? "es" : "") : "") + ". ";
      var pamTxt = nuc.pam ? (f.pamOk ? "PAM " + f.pam + " ✓" : "No " + nuc.pam + " PAM (" + (f.pam || "—") + "): check the guide or the nuclease.") : "";
      if (f.repeats > 1) pamTxt += " The guide matches " + f.repeats + " places; the first with a PAM is used.";
      return '<div class="' + (f.pamOk && !f.mism ? "ok" : "warn") + '">' + esc(txt + pamTxt) + "</div><div><code>" + html + "</code></div>";
    }).join("");
  }
  function renderOpts() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-o]"), function (inp) { if (document.activeElement !== inp) inp.value = state.opts[inp.getAttribute("data-o")]; });
    var o = opts(), ch = Object.keys(state.opts).filter(function (k) { return +o[k] !== +C.DEF[k]; });
    $("setSum").textContent = ch.length ? ch.length + " changed from the defaults" : "deletions ≤ " + o.maxDel + " bp · insertions ≤ " + o.maxIns + " bp · p < " + o.pSig;
  }
  function renderTable() {
    var rows = eds.map(function (x) {
      var r = resOf(x), sel = x.file === state.sel ? "is-sel" : "";
      if (x.err) return '<tr data-f="' + esc(x.file) + '" class="' + sel + '"><td class="nm">' + esc(shortName(x.file)) + '</td><td colspan="5" class="err">' + esc(errText(x.err)) + "</td></tr>";
      if (!r) return "";
      if (!r.ok) return '<tr data-f="' + esc(x.file) + '" class="' + sel + '" tabindex="0"><td class="nm">' + esc(shortName(x.file)) + '</td><td colspan="5" class="err">' + esc(r.msg) + "</td></tr>";
      var low = r.r2 < r.opts.r2Warn;
      return '<tr data-f="' + esc(x.file) + '" class="' + sel + '" tabindex="0"><td class="nm">' + esc(shortName(x.file)) + '</td><td class="n">' + pnum(r.indel * 100) + '</td><td class="n">' + pnum(r.ko * 100) + '</td><td class="n' + (low ? " low" : "") + '">' + r.r2.toFixed(2) + "</td><td" + (state.mode === "clone" ? "" : ' class="n"') + ">" + callHtml(r) + '</td><td class="al">' + esc(mainAlleles(r)) + "</td></tr>";
    }).join("");
    $("resRows").innerHTML = rows;
    $("batchHint").hidden = eds.length < 2;
  }
  function renderDetail() {
    var x = sample(), r = resOf(x), box = $("detail");
    if (!x || !r) { box.innerHTML = ""; return; }
    var h = '<div class="cr-dhead"><h3>' + esc(shortName(x.file)) + "</h3>" + (r.ok && state.mode === "clone" ? callHtml(r) : "") + "<span>" + esc(r.ok ? "R² " + r.r2.toFixed(3) + " · " + r.alleles.length + " allele" + (r.alleles.length === 1 ? "" : "s") + " in the fit" + (r.flipped ? " · control flipped to match" : "") : "") + "</span></div>";
    if (!r.ok) { box.innerHTML = h + '<ul class="cr-warn"><li>' + esc(r.msg) + "</li>" + (r.warn || []).map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>"; return; }
    h += '<div class="cr-stats">' +
      stat(pc(r.indel), "INDEL %", true) + stat(pc(r.ko), "KO SCORE") + stat(pc(r.fs), "FRAMESHIFT") + stat(pc(r.inframe), "IN-FRAME") + stat(pc(r.wt), "WILD TYPE") +
      (r.donor ? stat(pc(r.hdr), "HDR / KNOCK-IN") : "") + stat(r.r2.toFixed(2), "R² (FIT)", false, r.r2 < r.opts.r2Warn) + "</div>";
    if (state.mode === "clone" && r.clone) {
      var c = r.clone;
      h += '<div class="cr-call cr-c-' + c.cls + '"><b>' + esc(c.verdict) + "</b> · " + esc(c.clonal ? cloneAlleles(c) : "the trace needs more than " + c.ploidy + " equal-share alleles") +
        "<small>" + esc(c.clonal ? "Best " + c.ploidy + "-allele equal-share fit: R² " + c.r2.toFixed(3) + " (free fit " + r.r2.toFixed(3) + ")." + (c.calls.some(function (k) { return k.variants > 1; }) ? " Same-size deletions a base apart were pooled; the most likely position is shown." : "") : "Best " + c.ploidy + "-allele equal-share fit (" + cloneAlleles(c) + ") reaches R² " + c.r2.toFixed(3) + " against " + r.r2.toFixed(3) + " for the free fit." + (c.extra && c.extra.length ? " Left out: " + c.extra.map(function (e) { return e.label + " " + Math.round(e.frac * 100) + "%"; }).join(", ") + "." : "") + " Two cells in the well, or more copies of the locus: try " + (c.ploidy < 4 ? c.ploidy + 1 : 4) + " alleles per cell, or re-subclone.") + "</small></div>";
    }
    if (r.warn.length) h += '<ul class="cr-warn">' + r.warn.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>";
    h += '<div class="cr-al-wrap"><table class="pp-table cr-al"><thead><tr><th class="n">SHARE</th><th>ALLELE</th><th>SEQUENCE AROUND THE CUT (CONTROL ABOVE)</th><th class="n">P</th></tr></thead><tbody>';
    h += r.shown.map(function (a) {
      var t = a.cand.type;
      return '<tr class="' + (t === "wt" ? "is-wt" : t === "hdr" ? "is-hdr" : "") + '"><td class="n">' + pc(a.frac) + '<span class="bar" style="width:' + Math.max(2, Math.round(a.frac * 100)) + '%"></span></td><td class="lb">' + esc(a.label) + "<br><small>" + esc(kindText(a)) + '</small></td><td class="sq">' + seqHtml(a) + '</td><td class="n"><small>' + (t === "wt" ? "" : pFmt(a.p)) + "</small></td></tr>";
    }).join("");
    if (r.other > 0.0005) h += '<tr><td class="n">' + pc(r.other) + '</td><td colspan="3"><small>' + esc("Other alleles below " + r.opts.minShow + "% each") + "</small></td></tr>";
    h += "</tbody></table></div>";
    box.innerHTML = h;
    function stat(v, k, main, bad) { return '<div class="cr-stat' + (main ? " is-main" : "") + (bad ? " is-bad" : "") + '"><b>' + esc(v) + "</b><span>" + esc(k) + "</span></div>"; }
  }
  function pFmt(p) { if (p == null) return ""; if (p < 1e-10) return "<1e-10"; return p < 0.001 ? p.toExponential(0) : p.toFixed(3); }
  function kindText(a) {
    var t = a.cand.type;
    if (t === "wt") return "unedited";
    if (t === "hdr") return "knock-in";
    if (t === "drop") return "between the cuts";
    var s = a.size;
    return (s % 3 !== 0 ? "frameshift" : Math.abs(s) >= 21 ? "in-frame, ≥ 21 bp" : "in-frame") + (t === "combo" ? " (two sites)" : "");
  }
  function seqHtml(a) {
    var ref = a.ref, alt = a.alt, r = "", s = "";
    for (var i = 0; i < Math.max(ref.length, alt.length); i++) {
      var x = ref[i] || "", y = alt[i] || "";
      if (i === a.cutCol) { r += '<u>|</u>'; s += '<u>|</u>'; }
      var diff = x !== y || y === "-" || (y && y !== y.toUpperCase());
      r += esc(x);
      s += diff ? "<em>" + esc(y) + "</em>" : esc(y);
    }
    return '<span class="r">' + r + "</span><span>" + s + "</span>";
  }

  // ---------------------------------------------------------------- figures
  function svgOpen(W, H, label) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(label) + '" font-family="IBM Plex Mono, monospace">'; }
  function renderFigs() {
    var r = resOf(sample());
    if (!r || !r.ok) { $("spec").innerHTML = ""; $("traces").innerHTML = ""; $("disc").innerHTML = ""; $("figs").hidden = true; return; }
    $("figs").hidden = false;
    $("spec").innerHTML = svgOpen(760, 230, "Indel spectrum") + specSvg(r, 760, 230) + "</svg>";
    $("specSub").textContent = "SHARE OF ALLELES BY INDEL SIZE (BP)";
    var tw = traceWidth(r);
    $("traces").innerHTML = svgOpen(tw, 270, "Control and edited chromatograms around the cut") + traceSvg(r, tw, 270) + "</svg>";
    $("disc").innerHTML = svgOpen(760, 200, "Discordance along the read") + discSvg(r, 760, 200) + "</svg>";
    // centre the trace view on the cut
    var tv = $("traces"); tv.scrollLeft = Math.max(0, (tw - tv.clientWidth) / 2);
  }
  function specSvg(r, W, H) {
    var o = r.opts, sizes = {}, extra = [];
    r.alleles.forEach(function (a) {
      var t = a.cand.type;
      if (t === "hdr") extra.push({ k: "HDR", v: a.frac, cls: "hdr", tip: "HDR / knock-in" });
      else if (t === "drop") extra.push({ k: "\u2212" + (-a.size), v: a.frac, cls: "drop", tip: "Dropout between the cuts, " + (-a.size) + " bp" });
      else if (t === "combo") extra.push({ k: a.label, v: a.frac, cls: "drop", tip: "Indels at two sites: " + a.label });
      else sizes[a.size] = (sizes[a.size] || 0) + a.frac;
    });
    extra.sort(function (p, q) { return q.v - p.v; }); extra = extra.slice(0, 4);
    var lo = -o.maxDel, hi = o.maxIns, nB = hi - lo + 1 + extra.length;
    var L = 40, R = 10, T = 14, B = 34, pw = W - L - R, ph = H - T - B, bw = pw / nB;
    var vmax = 0; Object.keys(sizes).forEach(function (k) { vmax = Math.max(vmax, sizes[k]); }); extra.forEach(function (e) { vmax = Math.max(vmax, e.v); });
    var top = Math.max(0.1, Math.ceil(vmax * 10 + 0.0001) / 10);
    function y(v) { return T + ph - v / top * ph; }
    var s = "";
    for (var g = 0; g <= top + 1e-9; g += top > 0.5 ? 0.2 : 0.1) { s += '<path d="M' + L + " " + y(g).toFixed(1) + "H" + (W - R) + '" stroke="#E4E0D4" stroke-width="1"/><text x="' + (L - 6) + '" y="' + (y(g) + 4).toFixed(1) + '" font-size="10" text-anchor="end" fill="#4A5655">' + Math.round(g * 100) + "%</text>"; }
    for (var k = lo; k <= hi; k++) {
      var i = k - lo, x = L + i * bw, v = sizes[k] || 0;
      if (k % 5 === 0 || k === hi || k === lo) s += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - B + 14) + '" font-size="10" text-anchor="middle" fill="#4A5655">' + (k > 0 ? "+" + k : k < 0 ? "\u2212" + (-k) : "0") + "</text>";
      if (!v) continue;
      var col = k === 0 ? "#8A918C" : "#17403D", hgt = Math.max(1, ph - (y(v) - T));
      s += '<rect class="cr-bar" x="' + (x + 1).toFixed(1) + '" y="' + y(v).toFixed(1) + '" width="' + Math.max(1, bw - 2).toFixed(1) + '" height="' + hgt.toFixed(1) + '" rx="1.5" fill="' + col + '"><title>' + esc((k === 0 ? "Wild type" : (k > 0 ? "+" : "\u2212") + Math.abs(k) + " bp") + ": " + (v * 100).toFixed(1) + "%") + "</title></rect>";
      if (v >= 0.04) s += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y(v) - 4).toFixed(1) + '" font-size="10" text-anchor="middle" fill="#1B2224">' + Math.round(v * 100) + "</text>";
    }
    extra.forEach(function (e, j) {
      var x = L + (hi - lo + 1 + j) * bw, col = e.cls === "hdr" ? "#C98A2B" : "#3F7A6B";
      s += '<rect class="cr-bar" x="' + (x + 1).toFixed(1) + '" y="' + y(e.v).toFixed(1) + '" width="' + Math.max(1, bw - 2).toFixed(1) + '" height="' + Math.max(1, ph - (y(e.v) - T)).toFixed(1) + '" rx="1.5" fill="' + col + '"><title>' + esc(e.tip + ": " + (e.v * 100).toFixed(1) + "%") + "</title></rect>";
      s += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - B + 26) + '" font-size="9" text-anchor="middle" fill="#4A5655">' + esc(e.k) + "</text>";
      if (e.v >= 0.04) s += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y(e.v) - 4).toFixed(1) + '" font-size="10" text-anchor="middle" fill="#1B2224">' + Math.round(e.v * 100) + "</text>";
    });
    s += '<path d="M' + L + " " + (T + ph) + "H" + (W - R) + '" stroke="#1B2224" stroke-width="1"/>';
    s += '<text x="' + (L + pw / 2) + '" y="' + (H - 4) + '" font-size="10" text-anchor="middle" fill="#4A5655">' + esc("deletion ← indel size (bp) → insertion · grey: wild type") + "</text>";
    return s;
  }
  var TW = 14;
  function traceWindow(r) { var c0 = r.cuts[0].cut, c1 = r.cuts[r.cuts.length - 1].cut; var lo = Math.max(r.alignWin[0], c0 - 26), hi = Math.min(r.ctrl.n, c1 + 34); return [lo, hi]; }
  function traceWidth(r) { var w = traceWindow(r); return 30 + (w[1] - w[0]) * TW + 10; }
  function traceSvg(r, W, H) {
    var win = traceWindow(r), lo = win[0], hi = win[1], L = 30, rowH = 105, gap = 30;
    var s = "";
    // guides, PAMs and cuts on the control row
    var nuc = C.NUC[r.nuc] || C.NUC.spcas9;
    r.guides.forEach(function (f) {
      var a = Math.max(lo, f.start), b = Math.min(hi, f.start + f.len);
      if (b > a) s += '<rect x="' + (L + (a - lo) * TW) + '" y="4" width="' + ((b - a) * TW) + '" height="' + (2 * rowH + gap + 14) + '" fill="#E3ECE6"/>';
      var pl = (nuc.pam || "NG").length, pf = nuc.side === 3 ? (f.strand > 0 ? f.start + f.len : f.start - pl) : (f.strand > 0 ? f.start - pl : f.start + f.len);
      var pa = Math.max(lo, pf), pb = Math.min(hi, pf + pl);
      if (pb > pa) s += '<rect x="' + (L + (pa - lo) * TW) + '" y="4" width="' + ((pb - pa) * TW) + '" height="' + (2 * rowH + gap + 14) + '" fill="#F6E7C8"/>';
    });
    r.cuts.forEach(function (f) { var x = L + (f.cut - lo) * TW; s += '<path d="M' + x + " 2V" + (2 * rowH + gap + 20) + '" stroke="#A3341F" stroke-width="1.4" stroke-dasharray="4 3"/>'; });
    s += row(r.ctrl, lo, hi, 0, 8, "control");
    s += row(r.ed, lo + r.d, hi + r.d, -r.d, 8 + rowH + gap, "edited");
    s += '<text x="4" y="' + (8 + rowH / 2) + '" font-size="10" fill="#4A5655" transform="rotate(-90 10 ' + (8 + rowH / 2) + ')" text-anchor="middle">CONTROL</text>';
    s += '<text x="4" y="' + (8 + rowH + gap + rowH / 2) + '" font-size="10" fill="#4A5655" transform="rotate(-90 10 ' + (8 + rowH + gap + rowH / 2) + ')" text-anchor="middle">EDITED</text>';
    var c0 = r.cuts[0].cut;
    s += '<text x="' + (L + (c0 - lo) * TW + 4) + '" y="' + (H - 4) + '" font-size="10" fill="#A3341F">cut</text>';
    return s;
    // one trace: bases k0..k1 of trace t drawn at slots (k + shift − lo)
    function row(t, k0, k1, shift, y0, name) {
      var tr = t.trace, pl = t.ploc, n = t.n, ch = ["A", "C", "G", "T"], vmax = 1, out = "";
      k0 = Math.max(1, k0); k1 = Math.min(n - 1, k1);
      var vals = [];
      for (var k = k0; k < k1; k++) ch.forEach(function (c) { vals.push(tr[c][pl[k]]); });
      vals.sort(function (a, b) { return a - b; });
      vmax = Math.max(1, vals[Math.floor(vals.length * 0.98)] || 1) * 1.08;
      var paths = { A: "", C: "", G: "", T: "" };
      for (k = k0; k < k1; k++) {
        var sLo = Math.round((pl[k - 1] + pl[k]) / 2), sHi = Math.round((pl[k] + pl[k + 1]) / 2), xc = L + (k + shift - lo) * TW;
        for (var sm = sLo; sm < sHi; sm++) {
          var xx = xc + (sm - sLo) / Math.max(1, sHi - sLo) * TW;
          ch.forEach(function (c) { var v = Math.min(vmax, tr[c][sm] || 0), yy = y0 + rowH - 14 - v / vmax * (rowH - 18); paths[c] += (paths[c] ? "L" : "M") + xx.toFixed(1) + " " + yy.toFixed(1); });
        }
        out += '<text x="' + (xc + TW / 2).toFixed(1) + '" y="' + (y0 + rowH) + '" font-size="10" text-anchor="middle" fill="' + (BASE_COL[t.seq[k]] || "#6B7472") + '">' + esc(t.seq[k]) + "</text>";
      }
      ch.forEach(function (c) { out = '<path d="' + paths[c] + '" fill="none" stroke="' + BASE_COL[c] + '" stroke-width="1.2"/>' + out; });
      return out + '<path d="M' + L + " " + (y0 + rowH - 13) + "H" + (L + (hi - lo) * TW) + '" stroke="#C9C4B6" stroke-width="1"><title>' + esc(name) + "</title></path>";
    }
  }
  function discSvg(r, W, H) {
    var d = r.discord, L = 40, R = 70, T = 12, B = 28, pw = W - L - R, ph = H - T - B;
    if (!d.pos.length) return "";
    var x0 = d.pos[0], x1 = d.pos[d.pos.length - 1];
    function x(p) { return L + (p - x0) / Math.max(1, x1 - x0) * pw; }
    function y(v) { return T + ph - Math.min(1, v) * ph; }
    var s = "";
    s += '<rect x="' + x(r.alignWin[0]).toFixed(1) + '" y="' + T + '" width="' + Math.max(0, x(r.alignWin[1]) - x(r.alignWin[0])).toFixed(1) + '" height="' + ph + '" fill="#EEF3F0"><title>Alignment window</title></rect>';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (g) { s += '<path d="M' + L + " " + y(g).toFixed(1) + "H" + (L + pw) + '" stroke="#E4E0D4"/><text x="' + (L - 6) + '" y="' + (y(g) + 4).toFixed(1) + '" font-size="10" text-anchor="end" fill="#4A5655">' + g.toFixed(2) + "</text>"; });
    r.cuts.forEach(function (f) { s += '<path d="M' + x(f.cut).toFixed(1) + " " + T + "V" + (T + ph) + '" stroke="#A3341F" stroke-width="1.2" stroke-dasharray="4 3"/>'; });
    function line(arr, col, w) { var p = ""; for (var i = 0; i < arr.length; i++) p += (i ? "L" : "M") + x(d.pos[i]).toFixed(1) + " " + y(arr[i]).toFixed(1); return '<path d="' + p + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linejoin="round"/>'; }
    function smooth(a) { var o = []; for (var i = 0; i < a.length; i++) { var s2 = 0, n = 0; for (var j = Math.max(0, i - 2); j <= Math.min(a.length - 1, i + 2); j++) { s2 += a[j]; n++; } o.push(s2 / n); } return o; }
    var cs = smooth(d.ctrl), es = smooth(d.ed);
    s += line(cs, "#8A918C", 2) + line(es, "#17403D", 2);
    s += '<text x="' + (L + pw + 6) + '" y="' + (y(cs[cs.length - 1]) + 4).toFixed(1) + '" font-size="10" fill="#4A5655">control</text>';
    s += '<text x="' + (L + pw + 6) + '" y="' + (y(es[es.length - 1]) + 4).toFixed(1) + '" font-size="10" fill="#1B2224">edited</text>';
    [x0, r.cuts[0].cut, x1].forEach(function (p) { s += '<text x="' + x(p).toFixed(1) + '" y="' + (H - 8) + '" font-size="10" text-anchor="middle" fill="#4A5655">' + p + "</text>"; });
    s += '<path d="M' + L + " " + (T + ph) + "H" + (L + pw) + '" stroke="#1B2224"/>';
    var b = d.before, a = d.after;
    s += "<title>" + esc("Mean discordance before the cut: control " + fx(b.ctrl) + ", edited " + fx(b.ed) + "; after: control " + fx(a.ctrl) + ", edited " + fx(a.ed)) + "</title>";
    return s;
    function fx(v) { return v == null ? "—" : v.toFixed(2); }
  }
  function figureSvg() {
    var r = resOf(sample()); if (!r || !r.ok) return null;
    var tw = traceWidth(r), W = Math.max(760, tw), H = 30 + 230 + 20 + 270 + 10;
    var s = svgOpen(W, H, "CRISPR edit analysis") + '<rect width="' + W + '" height="' + H + '" fill="#fff"/>';
    s += '<text x="10" y="20" font-size="13" fill="#1B2224">' + esc(shortName(state.sel) + " · indel " + pc(r.indel) + " · KO " + pc(r.ko) + " · R² " + r.r2.toFixed(2) + (r.donor ? " · HDR " + pc(r.hdr) : "")) + "</text>";
    s += '<g transform="translate(0,30)">' + specSvg(r, 760, 230) + "</g>";
    s += '<g transform="translate(0,280)">' + traceSvg(r, tw, 270) + "</g>";
    return s + "</svg>";
  }

  // ---------------------------------------------------------------- export
  function tableRows() {
    var rows = [C.CSV_HEAD.slice()];
    eds.forEach(function (x) { var r = resOf(x); if (x.err) rows.push([shortName(x.file), "", "", "", "", "", "", "", "", errText(x.err)]); else if (r) rows.push(C.csvRow(shortName(x.file), r)); });
    return rows;
  }
  function alleleRows() {
    var r = resOf(sample()); if (!r || !r.ok) return null;
    var rows = [["sample", "share_pct", "allele", "size_bp", "kind", "p_value", "control_around_cut", "allele_around_cut"]];
    r.alleles.forEach(function (a) { rows.push([shortName(state.sel), (a.frac * 100).toFixed(2), a.label, a.size, kindText(a), a.cand.type === "wt" ? "" : a.p.toExponential(2), a.ref, a.alt]); });
    return rows;
  }
  function csvCell(v) { var s = String(v == null ? "" : v); return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCsv(rows) { return "\ufeff" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"; }
  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function stem() { return "crispr_" + String(ctrl ? shortName(ctrl.file) : "edit").replace(/[^\w\-]+/g, "_").slice(0, 30); }
  function flash(msg) { $("copied").textContent = msg; setTimeout(function () { $("copied").textContent = ""; }, 1800); }
  function methods() {
    var o = opts(), g = guideList(), nuc = C.NUC[state.nuc], r = resOf(sample());
    var n = eds.filter(function (x) { var y = resOf(x); return y && y.ok; }).length;
    var t = "Editing outcomes were inferred from Sanger traces (.ab1) of " + (n === 1 ? "the edited sample" : n + " edited samples") + " against an unedited control trace with the labmate.tools CRISPR Edit Analyzer (11.2, algorithm " + C.ALGO + ", https://labmate.tools/tools/crispr-edit/), which runs in the browser. ";
    t += "The guide" + (g.length > 1 ? "s " : " ") + g.join(", ") + " (" + nuc.name + ") " + (g.length > 1 ? "were" : "was") + " located in the control trace and the cut site placed " + (nuc.side === 3 ? nuc.cut + " bp 5′ of the PAM" : "after protospacer base " + nuc.cut) + ". ";
    t += "Each edited trace was aligned to the control over the bases upstream of the cut, and the four-channel peak signals from 25 bases before the cut to up to " + o.winAfter + " bases after it were decomposed by non-negative least squares into wild type, every deletion of 1–" + o.maxDel + " bp touching the cut and insertions of 1–" + o.maxIns + " bp" + (g.length > 1 ? ", the dropout between cut sites and indels at two sites" : "") + (state.donor ? ", and the HDR product of the donor template" : "") + ", plus a flat background term. ";
    t += "Alleles whose weight did not differ from zero at p < " + o.pSig + " were removed one at a time and the fit repeated; shares are the remaining weights rescaled to 100%. Indel % = 100 − wild type" + (state.donor ? " − HDR" : "") + "; KO score = frameshift indels plus in-frame indels ≥ 21 bp (Conant et al., CRISPR J 2022). ";
    if (state.mode === "clone") t += "Clone genotypes were called as the combination of " + o.ploidy + " equal-share alleles that best explained each trace; clones whose best fit fell short of the free fit (R² gap ≥ 0.04) or left out an allele ≥ 12% were called not clonal. ";
    if (r && r.ok && n === 1) t += "Fit R² = " + r.r2.toFixed(3) + ". ";
    return t;
  }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); }
  function drops(dropId, inputId, fn) {
    var d = $(dropId);
    on(inputId, "change", function () { if (this.files && this.files.length) fn(this.files); this.value = ""; });
    ["dragenter", "dragover"].forEach(function (t) { d.addEventListener(t, function (e) { e.preventDefault(); d.classList.add("is-over"); }); });
    ["dragleave", "drop"].forEach(function (t) { d.addEventListener(t, function () { d.classList.remove("is-over"); }); });
    d.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) fn(e.dataTransfer.files); });
  }
  drops("ctrlDrop", "ctrlFile", function (files) {
    files = Array.prototype.slice.call(files);
    // more than one file dropped on the control: the first is the control, the rest are edited samples
    readCtrl(files[0]).then(function () { if (files.length > 1) readEds(files.slice(1)); });
  });
  drops("edDrop", "edFile", readEds);
  on("example", "click", function () { loadExample(); if (window.gtag) gtag("event", "load_example", { tool: "crispr-edit" }); });
  var gTimer = null;
  on("guides", "input", function () { var v = this.value; clearTimeout(gTimer); gTimer = setTimeout(function () { if (state.example && v !== EX_GUIDE) state.example = false; state.guides = v; render(); }, 250); });
  on("donor", "input", function () { var v = this.value; clearTimeout(gTimer); gTimer = setTimeout(function () { state.donor = v; render(); }, 400); });
  on("donorClear", "click", function () { state.donor = ""; $("donor").value = ""; render(); });
  function segOn(id, key) { on(id, "click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; state[key] = b.getAttribute("data-v"); render(); }); }
  segOn("nucSeg", "nuc"); segOn("modeSeg", "mode"); segOn("ploidySeg", "ploidy");
  on("setBox", "change", function (e) { var k = e.target.getAttribute && e.target.getAttribute("data-o"); if (!k) return; state.opts[k] = e.target.value.trim(); render(); });
  on("setReset", "click", function () { state.opts = optDefaults(); render(); });
  function pick(f) { if (state.sel === f) return; state.sel = f; renderTable(); renderDetail(); renderFigs(); $("methods").textContent = methods(); }
  on("resRows", "click", function (e) { var tr = e.target.closest("tr[data-f]"); if (tr) pick(tr.getAttribute("data-f")); });
  on("resRows", "keydown", function (e) { if (e.key !== "Enter" && e.key !== " ") return; var tr = e.target.closest("tr[data-f]"); if (tr) { e.preventDefault(); pick(tr.getAttribute("data-f")); } });

  on("copy", "click", function () { LM.copy(tableRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? "Copied — paste into Excel" : "Copy failed"); }); });
  on("csv", "click", function () { download(stem() + "_results.csv", new Blob([toCsv(tableRows())], { type: "text/csv;charset=utf-8" })); });
  on("csvAl", "click", function () { var rows = alleleRows(); if (rows) download(stem() + "_" + shortName(state.sel) + "_alleles.csv", new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" })); });
  on("svg", "click", function () { var s = figureSvg(); if (s) download(stem() + "_" + shortName(state.sel) + ".svg", new Blob([s], { type: "image/svg+xml" })); });
  on("png", "click", function () {
    var svg = figureSvg(); if (!svg) return;
    var m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = Math.round(+m[1] * 2); c.height = Math.round(+m[2] * 2);
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { download(stem() + "_" + shortName(state.sel) + ".png", b); });
    };
    img.src = url;
  });
  on("copyMethods", "click", function () { LM.copy(methods(), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); });
  on("print", "click", function () { window.print(); });
  on("clear", "click", function () {
    var o = state.opts, mode = state.mode, pl = state.ploidy;
    state = fresh(); state.opts = o; state.mode = mode; state.ploidy = pl;
    ctrl = null; eds = []; exFiles = false; results.clear(); ctrlMsgs = null; edMsgs = null;
    $("guides").value = ""; $("donor").value = "";
    try { localStorage.removeItem(KEY); } catch (e) {}
    render();
  });
  window.addEventListener("beforeprint", function () {
    var old = $("printHead"); if (old) old.remove();
    var d = document.createElement("div"); d.id = "printHead"; d.className = "el-printhead";
    d.innerHTML = "<h2>" + esc("CRISPR edit analysis") + "</h2><dl><dt>Control</dt><dd>" + esc(ctrl ? ctrl.file : "") + "</dd><dt>Guide</dt><dd>" + esc(guideList().join(", ") + " · " + C.NUC[state.nuc].name) + "</dd><dt>Samples</dt><dd>" + esc(eds.map(function (x) { return x.file; }).join(", ")) + "</dd><dt>Printed</dt><dd>" + esc(new Date().toISOString().slice(0, 10)) + "</dd></dl>";
    document.querySelector(".lm-page").insertBefore(d, document.querySelector(".lm-page").children[1]);
  });
  window.addEventListener("afterprint", function () { var old = $("printHead"); if (old) old.remove(); });

  // test hook
  if (window.LMT_CR_TEST) window.LMT_CR_TEST.api = { state: function () { return state; }, res: function () { return resOf(sample()); }, resOf: function (f) { return resOf(eds.filter(function (x) { return x.file === f; })[0]); }, eds: function () { return eds; }, render: render, loadExample: loadExample, pick: pick, figureSvg: figureSvg, tableRows: tableRows, alleleRows: alleleRows, methods: methods, addEdited: readEds, setControl: readCtrl };
  window.LMT_CR_EXAMPLE = loadExample;

  if (restored) {
    render();
    ctrlMsgs = [{ ok: true, en: "Guide and settings kept from last time. Trace files are not stored: open the control and edited .ab1 files again." }];
    $("ctrlMsg").innerHTML = msgHtml(ctrlMsgs);
  } else loadExample();
})();
