// labmate.tools — 11.2 CRISPR Edit Analyzer: the maths, no page code.
// A Sanger trace of an edited sample is a mixture of the alleles in it. The tool finds the guide in the
// control trace, lines the edited trace up with the control upstream of the cut, and models every
// position after that as a weighted sum of the signals the candidate alleles would give (wild type,
// deletions and insertions at the cut, a dropout between two cuts, the HDR product of a donor). The
// weights come from non-negative least squares (Lawson & Hanson 1974), the same idea as TIDE
// (Brinkman et al. 2014) and ICE (Conant et al. 2022), written from those descriptions, not from
// their code. Clone mode then asks which 1–4 equal-share alleles explain the trace best.
// Browser: window.LMCR (needs window.LMSG from sanger-core.js). Node: require().
(function (root) {
  "use strict";
  var SG = root && root.LMSG ? root.LMSG : (typeof require === "function" ? require("../sanger-verify/sanger-core.js") : null);
  var C = {};
  C.ALGO = "labmate-crispr-1";

  // Defaults, user-adjustable on the page
  C.DEF = {
    maxDel: 30,       // largest deletion at one cut site (bp)
    maxIns: 10,       // largest insertion at one cut site (bp)
    minShow: 1,       // alleles below this % are pooled as "other"
    r2Warn: 0.9,      // fit quality below which the result is flagged
    ploidy: 2,        // clone mode: alleles per cell (2 diploid, 3, 4)
    winAfter: 200,    // bases after the cut used for the fit (at most)
    pSig: 0.001       // an allele is kept only if its weight differs from zero at p below this (TIDE uses 0.001)
  };
  C.opts = function (o) {
    var r = {}; o = o || {};
    Object.keys(C.DEF).forEach(function (k) { var v = o[k]; r[k] = v != null && v !== "" && isFinite(v) ? +v : C.DEF[k]; });
    r.maxDel = Math.max(1, Math.min(60, Math.round(r.maxDel)));
    r.maxIns = Math.max(1, Math.min(20, Math.round(r.maxIns)));
    r.ploidy = Math.max(1, Math.min(4, Math.round(r.ploidy)));
    r.winAfter = Math.max(60, Math.min(400, Math.round(r.winAfter)));
    r.minShow = Math.max(0, Math.min(10, r.minShow));
    r.r2Warn = Math.max(0.5, Math.min(0.99, r.r2Warn));
    r.pSig = Math.max(1e-12, Math.min(1, r.pSig));
    return r;
  };

  // Nucleases: PAM, where it sits, and where the blunt cut falls.
  // cut: bases from the PAM-proximal end of the protospacer (SpCas9: 3 bp 5' of the PAM).
  C.NUC = {
    spcas9: { name: "SpCas9 (NGG)", pam: "NGG", side: 3, cut: 3, len: [17, 24] },
    spcas9ng: { name: "SpCas9-NG / SpRY (NG / any)", pam: "", side: 3, cut: 3, len: [17, 24] },
    sacas9: { name: "SaCas9 (NNGRRT)", pam: "NNGRRT", side: 3, cut: 3, len: [20, 24] },
    cas12a: { name: "Cas12a / Cpf1 (TTTV)", pam: "TTTV", side: 5, cut: 18, len: [19, 25] }
  };

  var rc = SG.rc, IUPAC = SG.IUPAC;
  var BI = { A: 0, C: 1, G: 2, T: 3 };
  var BASES = "ACGT";
  function cleanGuide(s) { return String(s || "").toUpperCase().replace(/U/g, "T").replace(/[^ACGTN]/g, ""); }
  C.cleanGuide = cleanGuide;
  function iupacOk(b, p) { var x = IUPAC[p]; return !x || x.indexOf(b) >= 0; }
  function pamOk(seq, at, pam) {
    if (!pam) return true;
    if (at < 0 || at + pam.length > seq.length) return false;
    for (var i = 0; i < pam.length; i++) if (!iupacOk(seq[at + i], pam[i])) return false;
    return true;
  }

  // ===================================================================
  // 1. Traces: per-base signal (four channels at each called peak)
  // ===================================================================
  // parsed: LMAB.parse output. Returns a trace object used everywhere below.
  C.prep = function (parsed, file) {
    if (!parsed.trace || !parsed.ploc) { var e = new Error("notrace"); e.code = "notrace"; throw e; }
    var n = parsed.seq.length, ch = [parsed.trace.A, parsed.trace.C, parsed.trace.G, parsed.trace.T], len = ch[0].length;
    var raw = new Float64Array(n * 4), norm = new Float64Array(n * 4), tot = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var p = parsed.ploc[i], s = 0;
      for (var c = 0; c < 4; c++) {
        var v = 0;
        for (var d = -1; d <= 1; d++) { var x = p + d; if (x >= 0 && x < len && ch[c][x] > v) v = ch[c][x]; }
        if (v < 0) v = 0;
        raw[i * 4 + c] = v; s += v;
      }
      tot[i] = s;
      for (c = 0; c < 4; c++) norm[i * 4 + c] = s > 0 ? raw[i * 4 + c] / s : 0.25;
    }
    var t = { file: file || parsed.name || "trace", name: parsed.name || "", seq: parsed.seq, qual: parsed.qual, ploc: parsed.ploc, trace: parsed.trace, n: n, raw: raw, norm: norm, tot: tot, rev: false };
    t.trim = SG.mott(t.qual, 0.05);
    var q = t.qual.slice(t.trim.start, t.trim.end);
    t.meanQ = q.length ? q.reduce(function (a, b) { return a + b; }, 0) / q.length : 0;
    return t;
  };

  // the same trace read from the other strand (reverse order, complementary channels)
  C.flip = function (t) {
    var n = t.n, raw = new Float64Array(n * 4), norm = new Float64Array(n * 4), tot = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var j = n - 1 - i;
      for (var c = 0; c < 4; c++) { raw[i * 4 + c] = t.raw[j * 4 + 3 - c]; norm[i * 4 + c] = t.norm[j * 4 + 3 - c]; }
      tot[i] = t.tot[j];
    }
    var L = t.trace.A.length, ploc = t.ploc.map(function (p) { return L - 1 - p; }).reverse();
    var tr = { A: rev(t.trace.T), C: rev(t.trace.G), G: rev(t.trace.C), T: rev(t.trace.A) };
    var o = { file: t.file, name: t.name, seq: rc(t.seq), qual: t.qual.slice().reverse(), ploc: ploc, trace: tr, n: n, raw: raw, norm: norm, tot: tot, rev: !t.rev, meanQ: t.meanQ };
    o.trim = { start: n - t.trim.end, end: n - t.trim.start };
    return o;
    function rev(a) { var b = new a.constructor(a.length); for (var k = 0; k < a.length; k++) b[k] = a[a.length - 1 - k]; return b; }
  };

  // ===================================================================
  // 2. Guides: where each one is in the control and where it cuts
  // ===================================================================
  // → {ok, guide, strand (+1/-1), start (0-based, first protospacer base on the control read), cut (cut falls
  //    before this control index), pam (the bases found), pamOk, mism}
  C.findGuide = function (seq, guide, nucKey) {
    var g = cleanGuide(guide), nuc = C.NUC[nucKey] || C.NUC.spcas9, L = g.length;
    if (L < 15) return { ok: false, err: "short", guide: g };
    if (L > 30) return { ok: false, err: "long", guide: g };
    var best = null, grc = rc(g);
    for (var mm = 0; mm <= 2 && !best; mm++) {
      var hits = [];
      [[g, 1], [grc, -1]].forEach(function (pair) {
        var q = pair[0];
        for (var i = 0; i + L <= seq.length; i++) {
          var k = 0;
          for (var j = 0; j < L && k <= mm; j++) { var a = q[j], b = seq[i + j]; if (a !== "N" && a !== b) k++; }
          if (k <= mm) hits.push({ i: i, strand: pair[1], mism: k });
        }
      });
      if (!hits.length) continue;
      hits.forEach(function (h) {
        var pam = "", ok;
        if (nuc.side === 3) {
          if (h.strand > 0) { pam = seq.substr(h.i + L, nuc.pam.length || 3); ok = pamOk(seq, h.i + L, nuc.pam); }
          else { pam = rc(seq.substr(Math.max(0, h.i - (nuc.pam.length || 3)), nuc.pam.length || 3)); ok = nuc.pam ? pamOk(rc(seq), seq.length - h.i, nuc.pam) : true; }
        } else {
          if (h.strand > 0) { pam = seq.substr(Math.max(0, h.i - nuc.pam.length), nuc.pam.length); ok = h.i >= nuc.pam.length && pamOk(seq, h.i - nuc.pam.length, nuc.pam); }
          else { pam = rc(seq.substr(h.i + L, nuc.pam.length)); ok = pamOk(rc(seq), seq.length - h.i - L - nuc.pam.length, nuc.pam); }
        }
        h.pam = pam; h.pamOk = !!ok;
      });
      hits.sort(function (a, b) { return (b.pamOk - a.pamOk) || (a.mism - b.mism); });
      best = hits[0]; best.count = hits.length;
    }
    if (!best) return { ok: false, err: "notfound", guide: g };
    var cut;
    if (nuc.side === 3) cut = best.strand > 0 ? best.i + L - nuc.cut : best.i + nuc.cut;
    else cut = best.strand > 0 ? best.i + nuc.cut : best.i + L - nuc.cut;
    return { ok: true, guide: g, strand: best.strand, start: best.i, len: L, cut: cut, pam: best.pam, pamOk: best.pamOk, mism: best.mism, repeats: best.count };
  };

  // ===================================================================
  // 3. Orientation and offset of the edited trace against the control
  // ===================================================================
  var K = 10;
  function kmerHits(a, b, from, to) {
    var map = new Map(), n = 0, diag = new Map();
    for (var i = 0; i + K <= b.length; i++) { var w = b.substr(i, K); if (/N/.test(w)) continue; var x = map.get(w); if (!x) map.set(w, [i]); else if (x.length < 4) x.push(i); }
    for (i = Math.max(0, from); i + K <= Math.min(a.length, to); i++) {
      var h = map.get(a.substr(i, K)); if (!h) continue;
      for (var j = 0; j < h.length; j++) { var d = h[j] - i; diag.set(d, (diag.get(d) || 0) + 1); n++; }
    }
    var bd = 0, bv = 0; diag.forEach(function (v, d) { if (v > bv) { bv = v; bd = d; } });
    return { n: bv, d: bd };
  }
  // Is the edited read in the same direction as the control read? Uses bases on both sides of the cut.
  C.orientation = function (ctrl, ed, cut) {
    var lo = Math.max(ctrl.trim.start, cut - 200), hi = Math.min(ctrl.trim.end, cut + 200);
    var f = kmerHits(ctrl.seq, ed.seq, lo, hi), r = kmerHits(ctrl.seq, rc(ed.seq), lo, hi);
    return { rev: r.n > f.n, fwd: f.n, rc: r.n };
  };

  // Align the control window [a0, a1) to the edited read: returns the control → edited index offset near the cut.
  C.alignUpstream = function (ctrl, ed, a0, a1) {
    var q = ctrl.seq.slice(a0, a1);
    var kh = kmerHits(ctrl.seq, ed.seq, a0, a1);
    if (kh.n < 2) return { ok: false };
    // search only a band of the edited read around the k-mer diagonal, for speed
    var t0 = Math.max(0, a0 + kh.d - 60), t1 = Math.min(ed.n, a1 + kh.d + 60);
    var al = SG.align(q, ed.seq.slice(t0, t1));
    var match = 0, cols = 0, offs = [];
    al.cols.forEach(function (c) {
      if (c[0] >= 0 && c[1] >= 0) { cols++; if (q[c[1]] === ed.seq[t0 + c[0]]) match++; offs.push({ c: a0 + c[1], e: t0 + c[0] }); }
      else cols++;
    });
    if (!offs.length) return { ok: false };
    // offset from the matched bases nearest the cut (last 30 aligned columns that agree)
    var near = offs.filter(function (o) { return ctrl.seq[o.c] === ed.seq[o.e]; }).slice(-30);
    var ds = near.map(function (o) { return o.e - o.c; }).sort(function (a, b) { return a - b; });
    var d = ds.length ? ds[Math.floor(ds.length / 2)] : offs[offs.length - 1].e - offs[offs.length - 1].c;
    return { ok: true, d: d, identity: cols ? match / q.length : 0, len: q.length, pairs: offs };
  };

  // ===================================================================
  // 4. Candidate alleles
  // ===================================================================
  // An allele is described by edits on the control read: [{at, del, ins}] (delete `del` bases starting at
  // control index `at`, then insert string `ins`; 'N' = unknown base). Sorted by position, non-overlapping.
  // view(allele) gives, for allele positions from `from`, the control index each base copies (or -1) and the base.
  function alleleMap(ctrlSeq, edits, from, count) {
    // walk the allele from control index `from`; returns arrays src[], base[] of length count
    var src = new Int32Array(count), base = new Array(count), k = 0, c = from, ei = 0;
    while (ei < edits.length && edits[ei].at + edits[ei].del <= from && edits[ei].at < from) ei++;
    while (k < count) {
      var e = ei < edits.length ? edits[ei] : null;
      if (e && c === e.at) {
        for (var j = 0; j < e.ins.length && k < count; j++) { src[k] = -1; base[k] = e.ins[j]; k++; }
        c += e.del; ei++; continue;
      }
      src[k] = c < ctrlSeq.length && c >= 0 ? c : -2; base[k] = c < ctrlSeq.length && c >= 0 ? ctrlSeq[c] : "N"; k++; c++;
    }
    return { src: src, base: base };
  }
  C.alleleMap = alleleMap;

  function delLabel(n) { return n > 0 ? "+" + n : n < 0 ? "\u2212" + (-n) : "0"; }
  C.sizeLabel = delLabel;

  // Build candidates for the given cut sites. guides: [{cut, label}], sorted by cut.
  C.candidates = function (ctrl, cuts, o, donor) {
    o = C.opts(o);
    var list = [{ key: "wt", type: "wt", edits: [], size: 0 }];
    cuts.forEach(function (g, gi) {
      var cut = g.cut;
      for (var k = 1; k <= o.maxDel; k++) {
        for (var left = 0; left <= k; left++) {
          var at = cut - left;
          if (at < 1 || at + k >= ctrl.n) continue;
          list.push({ type: "del", edits: [{ at: at, del: k, ins: "" }], size: -k, guide: gi });
        }
      }
      for (var b = 0; b < 4; b++) list.push({ type: "ins", edits: [{ at: cut, del: 0, ins: BASES[b] }], size: 1, guide: gi });
      for (k = 2; k <= o.maxIns; k++) {
        // the bases of a longer insertion are unknown; one candidate also tries a duplication of the bases left of the cut
        list.push({ type: "ins", edits: [{ at: cut, del: 0, ins: new Array(k + 1).join("N") }], size: k, guide: gi });
        if (cut - k >= 0) list.push({ type: "ins", edits: [{ at: cut, del: 0, ins: ctrl.seq.slice(cut - k, cut) }], size: k, guide: gi, dup: true });
      }
    });
    // two cuts: the piece between them drops out (exact, or with a few bases more or less at either end)
    for (var i = 0; i < cuts.length; i++) for (var j = i + 1; j < cuts.length; j++) {
      var c1 = cuts[i].cut, c2 = cuts[j].cut, span = c2 - c1;
      if (span < 10) continue;   // nearby cuts: covered by the indels at each site
      for (var l = 0; l <= 3; l++) for (var r = 0; r <= 3; r++) {
        if (c1 - l < 1 || c2 + r >= ctrl.n) continue;
        list.push({ type: "drop", edits: [{ at: c1 - l, del: span + l + r, ins: "" }], size: -(span + l + r), guide: i, guide2: j });
      }
    }
    if (donor && donor.edits) list.push({ type: "hdr", edits: donor.edits, size: donor.size, key: "hdr" });
    return list;
  };

  // Donor template → the HDR allele as edits on the control read.
  // donorSeq: the repair template (ssODN, or the edited region); either strand.
  C.donorEdits = function (ctrl, donorSeq, cut) {
    var d = String(donorSeq || "").toUpperCase().replace(/U/g, "T").replace(/[^ACGT]/g, "");
    if (d.length < 20) return { ok: false, err: "short" };
    var lo = Math.max(0, cut - d.length - 60), hi = Math.min(ctrl.n, cut + d.length + 60);
    var region = ctrl.seq.slice(lo, hi);
    var tries = [d, rc(d)].map(function (q) { var al = SG.align(q, region); return { q: q, al: al }; });
    tries.sort(function (a, b) { return b.al.score - a.al.score; });
    var q = tries[0].q, cols = tries[0].al.cols;
    // trim unaligned donor ends (arms that ran past the read) and build edits
    var edits = [], cur = null, matched = 0, net = 0;
    for (var k = 0; k < cols.length; k++) {
      var t = cols[k][0], qi = cols[k][1];
      if (t >= 0 && qi >= 0) {
        var cIdx = lo + t;
        if (q[qi] === region[t]) { matched++; if (cur) { edits.push(cur); cur = null; } continue; }
        if (!cur) cur = { at: cIdx, del: 0, ins: "" };
        cur.del++; cur.ins += q[qi];
      } else if (t >= 0) { // control base missing from the donor → deletion
        if (!cur) cur = { at: lo + t, del: 0, ins: "" };
        cur.del++; net--;
      } else if (qi >= 0) { // donor base not in the control → insertion
        var at = cur ? cur.at + cur.del : (function () { for (var m = k - 1; m >= 0; m--) if (cols[m][0] >= 0) return lo + cols[m][0] + 1; for (m = k + 1; m < cols.length; m++) if (cols[m][0] >= 0) return lo + cols[m][0]; return cut; })();
        if (!cur) cur = { at: at, del: 0, ins: "" };
        cur.ins += q[qi]; net++;
      }
    }
    if (cur) edits.push(cur);
    // drop edits that are only at the free ends (alignment overhang)
    edits = edits.filter(function (e) { return e.at > lo && e.at < hi - 1; });
    if (!edits.length) return { ok: false, err: "same" };
    if (matched < Math.min(30, d.length * 0.6)) return { ok: false, err: "nomatch" };
    var changes = edits.reduce(function (s, e) { return s + Math.max(e.del, e.ins.length); }, 0);
    return { ok: true, edits: edits, size: net, changes: changes, strand: q === d ? 1 : -1, first: edits[0].at, last: edits[edits.length - 1].at + edits[edits.length - 1].del };
  };

  // ===================================================================
  // 5. Non-negative least squares (Lawson & Hanson 1974, active set)
  //    cols: array of Float64Array (each length m), b: Float64Array(m) → x (length n)
  // ===================================================================
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function solveLS(cols, P, b) {
    // least squares on the passive set P via normal equations + Cholesky (small P)
    var k = P.length, G = new Float64Array(k * k), y = new Float64Array(k);
    for (var i = 0; i < k; i++) {
      y[i] = dot(cols[P[i]], b);
      for (var j = 0; j <= i; j++) { var v = dot(cols[P[i]], cols[P[j]]); G[i * k + j] = v; G[j * k + i] = v; }
      G[i * k + i] += 1e-9;
    }
    // Cholesky
    var Lm = new Float64Array(k * k);
    for (i = 0; i < k; i++) for (j = 0; j <= i; j++) {
      var s = G[i * k + j];
      for (var l = 0; l < j; l++) s -= Lm[i * k + l] * Lm[j * k + l];
      if (i === j) Lm[i * k + i] = Math.sqrt(Math.max(s, 1e-12)); else Lm[i * k + j] = s / Lm[j * k + j];
    }
    var z = new Float64Array(k), x = new Float64Array(k);
    for (i = 0; i < k; i++) { var t = y[i]; for (l = 0; l < i; l++) t -= Lm[i * k + l] * z[l]; z[i] = t / Lm[i * k + i]; }
    for (i = k - 1; i >= 0; i--) { t = z[i]; for (l = i + 1; l < k; l++) t -= Lm[l * k + i] * x[l]; x[i] = t / Lm[i * k + i]; }
    return x;
  }
  C.nnls = function (cols, b, maxIter) {
    var n = cols.length, m = b.length, x = new Float64Array(n), inP = new Uint8Array(n), P = [];
    var r = Float64Array.from(b), tol = 1e-10 * Math.max(1, dot(b, b));
    maxIter = maxIter || 3 * n + 50;
    for (var it = 0; it < maxIter; it++) {
      var best = -1, bw = tol;
      for (var j = 0; j < n; j++) if (!inP[j]) { var w = dot(cols[j], r); if (w > bw) { bw = w; best = j; } }
      if (best < 0) break;
      inP[best] = 1; P.push(best);
      for (var inner = 0; inner < 3 * n; inner++) {
        var z = solveLS(cols, P, b);
        var allPos = true; for (var k = 0; k < P.length; k++) if (z[k] <= 1e-12) { allPos = false; break; }
        if (allPos) { for (k = 0; k < P.length; k++) x[P[k]] = z[k]; break; }
        var alpha = Infinity;
        for (k = 0; k < P.length; k++) if (z[k] <= 1e-12) { var a = x[P[k]] / (x[P[k]] - z[k]); if (a < alpha) alpha = a; }
        for (k = 0; k < P.length; k++) x[P[k]] += alpha * (z[k] - x[P[k]]);
        var keep = [];
        for (k = 0; k < P.length; k++) { if (x[P[k]] > 1e-12) keep.push(P[k]); else { x[P[k]] = 0; inP[P[k]] = 0; } }
        P = keep;
        if (!P.length) break;
      }
      // residual
      r = Float64Array.from(b);
      for (k = 0; k < P.length; k++) { var col = cols[P[k]], xv = x[P[k]]; for (var i = 0; i < m; i++) r[i] -= xv * col[i]; }
    }
    return x;
  };

  // ===================================================================
  // 6. The decomposition
  // ===================================================================
  // ctrl, ed: C.prep(...) traces. guides: [{seq}] (1–3). o: options. donorSeq: optional.
  // Returns a result object (see fields at the end), or {ok:false, err, msg}.
  C.analyze = function (ctrlIn, edIn, guides, nucKey, o, donorSeq) {
    o = C.opts(o);
    var warn = [];
    var ctrl = ctrlIn;
    if (ctrl.trim.end - ctrl.trim.start < 80) return fail("ctrlq", "The control trace has fewer than 80 good bases.");
    // guides on the control as it was read
    var found = (guides || []).map(function (g) { return C.findGuide(ctrl.seq, typeof g === "string" ? g : g.seq, nucKey); });
    if (!found.length) return fail("noguide", "Enter the guide (protospacer) sequence.");
    var bad = found.filter(function (f) { return !f.ok; });
    if (bad.length) return fail("guide", "Guide " + (bad[0].guide || "") + " is not in the control read" + (bad[0].err === "short" ? " (needs at least 15 bases)" : bad[0].err === "long" ? " (enter 15–30 bases, without the PAM)" : "") + ".", { guides: found });
    // edited read the other way round → read the control the other way too
    var ed = edIn;
    var ori = C.orientation(ctrl, ed, found[0].cut);
    if (ori.fwd < 3 && ori.rc < 3) return fail("nomatch", "The edited trace does not match the control around the cut. Same amplicon, same primer?");
    if (ori.rev) { ctrl = C.flip(ctrl); found = found.map(function (f) { return C.findGuide(ctrl.seq, f.guide, nucKey); }); warn.push("The edited read runs the other way from the control; the control was flipped to match."); }
    found.forEach(function (f, i) { f.label = "g" + (i + 1); if (!f.pamOk) warn.push("No " + (C.NUC[nucKey] || C.NUC.spcas9).pam + " PAM next to guide " + (i + 1) + " in the control; check the guide and the nuclease."); if (f.mism) warn.push("Guide " + (i + 1) + " matches the control with " + f.mism + " mismatch" + (f.mism > 1 ? "es" : "") + "."); });
    var cuts = found.slice().sort(function (a, b) { return a.cut - b.cut; });
    var cut = cuts[0].cut, lastCut = cuts[cuts.length - 1].cut;

    // alignment window: good control bases upstream of every possible change
    var donor = null;
    if (donorSeq && String(donorSeq).replace(/\s/g, "").length) {
      donor = C.donorEdits(ctrl, donorSeq, cut);
      if (!donor.ok) { warn.push(donor.err === "short" ? "The donor is shorter than 20 bases; HDR not modelled." : donor.err === "same" ? "The donor matches the control exactly; HDR not modelled." : "The donor does not line up with the control near the cut; HDR not modelled."); donor = null; }
    }
    var upEnd = cut - o.maxDel - 5;
    if (donor) upEnd = Math.min(upEnd, donor.first - 5);
    var a1 = Math.min(upEnd, ctrl.trim.end), a0 = Math.max(ctrl.trim.start, a1 - 100);
    if (a1 - a0 < 25) {
      a0 = Math.max(0, a1 - 30);
      if (a1 - a0 < 20) return fail("upstream", "The guide is too close to the start of the control read: there are fewer than 20 bases before the region that can change. Sequence from a primer further away (the cut should be at least " + (o.maxDel + 60) + " bases into the read).");
      warn.push("Few good control bases before the cut; the lining-up of the two traces may be off.");
    }
    var aln = C.alignUpstream(ctrl, ed, a0, a1);
    if (!aln.ok || aln.identity < 0.6) return fail("align", "The edited trace does not line up with the control before the cut (" + (aln.ok ? Math.round(aln.identity * 100) + "% identity" : "no match") + "). Check the files are the same amplicon and primer.");
    if (aln.identity < 0.85) warn.push("The edited trace matches the control only " + Math.round(aln.identity * 100) + "% before the cut; low-quality start?");
    var d = aln.d;

    // decomposition rows: control positions rowFrom..rowTo (allele coordinates = control coordinates before any edit)
    var rowFrom = Math.max(a1, cut - Math.min(25, o.maxDel));
    var ctrlEnd = Math.min(ctrl.trim.end, ctrl.n);
    var rowTo = Math.min(lastCut + o.winAfter, ctrlEnd - o.maxIns, ed.n - d - 1);
    // the edited read's own good end: where its total signal drops away
    var sigEnd = signalEnd(ed);
    rowTo = Math.min(rowTo, sigEnd - d);
    if (rowTo - lastCut < 40) {
      if (rowTo - lastCut < 15) return fail("downstream", "Fewer than 15 usable bases after the cut in " + (ctrlEnd - lastCut < ed.n - d - lastCut ? "the control" : "the edited") + " trace. Sequence from a primer further from the cut on this side.");
      warn.push("Only " + (rowTo - lastCut) + " usable bases after the cut; large indels may be missed.");
    }
    var nRows = rowTo - rowFrom;
    var purity = 0, pn = 0;
    for (var c0 = a0; c0 < Math.min(ctrlEnd, rowTo); c0++) { var bi = BI[ctrl.seq[c0]]; if (bi == null) continue; purity += ctrl.norm[c0 * 4 + bi]; pn++; }
    purity = pn ? purity / pn : 0.9;

    var cands = C.candidates(ctrl, cuts, o, donor);
    // expected signal for each candidate; identical allele sequences over the window are fitted once
    var seen = new Map(), cols = [], kept = [];
    function addCand(cd) {
      var am = alleleMap(ctrl.seq, cd.edits, rowFrom, nRows);
      var seqKey = am.base.join("");
      if (seen.has(seqKey)) { var prev = kept[seen.get(seqKey)]; prev.alt = (prev.alt || 0) + 1; return false; }
      var v = new Float64Array(nRows * 4);
      for (var r = 0; r < nRows; r++) {
        var s = am.src[r];
        if (s >= 0 && s < ctrl.n) { for (var ch = 0; ch < 4; ch++) v[r * 4 + ch] = ctrl.norm[s * 4 + ch]; }
        else {
          var bb = am.base[r], bix = BI[bb];
          for (ch = 0; ch < 4; ch++) v[r * 4 + ch] = bix == null ? 0.25 : ch === bix ? purity : (1 - purity) / 3;
        }
      }
      cd.seqKey = seqKey;
      seen.set(seqKey, kept.length); kept.push(cd); cols.push(v);
      return true;
    }
    cands.forEach(addCand);
    // flat background (equal signal in all four channels): a noisier edited trace raises the floor
    // under every peak; without this column NNLS would explain that floor with many small fake indels
    var bgIdx = kept.length, bgv = new Float64Array(nRows * 4).fill(0.25);
    kept.push({ type: "bg", edits: [], size: 0, seqKey: "bg" }); cols.push(bgv);
    // observed vector
    var b = new Float64Array(nRows * 4);
    for (var r = 0; r < nRows; r++) { var e = rowFrom + r + d; for (var ch = 0; ch < 4; ch++) b[r * 4 + ch] = e >= 0 && e < ed.n ? ed.norm[e * 4 + ch] : 0.25; }

    // several cuts: an allele can carry an indel at two sites. Pair the best single-site indels and fit again.
    if (cuts.length > 1) {
      var x1 = C.nnls(cols, b), tops = cuts.map(function () { return []; });
      for (var k1 = 0; k1 < x1.length; k1++) { var cd1 = kept[k1]; if (x1[k1] > 0 && (cd1.type === "del" || cd1.type === "ins")) tops[cd1.guide].push({ cd: cd1, w: x1[k1] }); }
      tops.forEach(function (t) { t.sort(function (p, q) { return q.w - p.w; }); t.length = Math.min(t.length, 8); });
      for (var gi = 0; gi < cuts.length; gi++) for (var gj = gi + 1; gj < cuts.length; gj++) {
        tops[gi].forEach(function (p) { tops[gj].forEach(function (q) {
          var e1 = p.cd.edits[0], e2 = q.cd.edits[0], a = e1.at <= e2.at ? e1 : e2, z = a === e1 ? e2 : e1;
          if (a.at + a.del >= z.at) return;   // overlapping or touching: not two separate events
          addCand({ type: "combo", edits: [a, z], size: a.ins.length - a.del + z.ins.length - z.del, guide: gi, guide2: gj });
        }); });
      }
    }

    // fit on a set of candidate indices → weights, fit, R², alleles with standard errors and p values
    function fitSet(idxs) {
      var sub = idxs.map(function (k) { return cols[k]; });
      var xs = C.nnls(sub, b), fit = new Float64Array(b.length), sum = 0, al = [];
      var bgw = 0;
      for (var k = 0; k < xs.length; k++) if (xs[k] > 0) { if (idxs[k] === bgIdx) bgw = xs[k]; else sum += xs[k]; var col = sub[k]; for (var i = 0; i < b.length; i++) fit[i] += xs[k] * col[i]; }
      var bgPos = -1;
      for (k = 0; k < xs.length; k++) if (xs[k] > 0) { if (idxs[k] === bgIdx) { bgPos = k; continue; } al.push({ cand: kept[idxs[k]], idx: idxs[k], w: xs[k], frac: xs[k] / sum }); }
      al.sort(function (p, q) { return q.frac - p.frac; });
      // standard errors → significance (TIDE-style test of each fitted weight against zero)
      var rss = 0; for (i = 0; i < b.length; i++) rss += (b[i] - fit[i]) * (b[i] - fit[i]);
      var sigma2 = rss / Math.max(1, b.length - al.length);
      if (al.length) {
        var P = al.map(function (a) { return a.idx; }); if (bgw > 0) P.push(bgIdx);
        var inv = invGram(cols, P);
        al.forEach(function (a, ai) { var se = Math.sqrt(Math.max(0, inv[ai * P.length + ai] * sigma2)); a.se = sum ? se / sum : 0; a.p = se > 0 ? pNorm(a.w / se) : 0; });
      }
      return { fit: fit, r2: rsq(b, fit), alleles: al, sum: sum, bg: bgw };
    }
    var all = kept.map(function (_, k) { return k; });
    var f1 = fitSet(all), fin = f1;
    // backward elimination: drop the least significant allele (never WT or HDR) and fit again, until every
    // allele left differs from zero at p < pSig. One at a time, because two near-identical candidates
    // (the same deletion placed one base apart) share their signal and each looks weak while both are in.
    for (var guard = 0; guard < 400; guard++) {
      var worst = null;
      fin.alleles.forEach(function (a) { if (a.cand.type !== "wt" && a.cand.type !== "hdr" && a.p >= o.pSig && (!worst || a.p > worst.p)) worst = a; });
      if (!worst) break;
      var keep = fin.alleles.filter(function (a) { return a !== worst; }).map(function (a) { return a.idx; });
      if (keep.indexOf(0) < 0) keep.unshift(0);
      keep.push(bgIdx);
      fin = fitSet(keep);
    }
    var fit = fin.fit, r2 = fin.r2, alleles = fin.alleles, sum = fin.sum;
    var rowRes = new Float64Array(nRows);
    for (var rr = 0; rr < nRows; rr++) { var q2 = 0; for (var c4 = 0; c4 < 4; c4++) { var df = b[rr * 4 + c4] - fit[rr * 4 + c4]; q2 += df * df; } rowRes[rr] = q2; }
    alleles.forEach(function (a) { describe(a, ctrl, cuts); });

    var res = summarize(alleles, o);
    res.ok = true;
    res.r2 = r2; res.sum = sum; res.bg = fin.bg; res.r2All = f1.r2; res.nNoise = f1.alleles.length - alleles.length;
    res.guides = found; res.cuts = cuts; res.cut = cut; res.nuc = nucKey || "spcas9";
    res.ctrl = ctrl; res.ed = ed; res.d = d; res.flipped = ori.rev;
    res.alignWin = [a0, a1]; res.rows = [rowFrom, rowTo]; res.identity = aln.identity;
    res.rowRes = rowRes;
    res.donor = donor; res.nCand = kept.length; res.purity = purity;
    res.discord = discordance(ctrl, ed, d, a0, Math.min(ctrlEnd, ed.n - d), cut);
    if (r2 < o.r2Warn) warn.push("R\u00b2 is " + r2.toFixed(2) + " (below " + o.r2Warn + "): the candidate alleles do not explain the trace well. Larger indels, a second site, or a poor trace?");
    if (ctrl.meanQ < 30) warn.push("Control trace mean quality is Q" + Math.round(ctrl.meanQ) + " (below 30).");
    res.warn = warn;
    res.clone = C.cloneCall(res, cols, b, kept, o);
    res.opts = o;
    return res;

    function fail(code, msg, extra) { var f = { ok: false, err: code, msg: msg, warn: warn }; if (extra) Object.keys(extra).forEach(function (k) { f[k] = extra[k]; }); return f; }
  };

  function rsq(b, fit) {
    var m = 0; for (var i = 0; i < b.length; i++) m += b[i]; m /= b.length;
    var tot = 0, res = 0;
    for (i = 0; i < b.length; i++) { tot += (b[i] - m) * (b[i] - m); res += (b[i] - fit[i]) * (b[i] - fit[i]); }
    return tot > 0 ? 1 - res / tot : 0;
  }
  C.rsq = rsq;
  function invGram(cols, P) {
    var k = P.length, G = [], i, j, l;
    for (i = 0; i < k; i++) { G.push(new Float64Array(2 * k)); }
    for (i = 0; i < k; i++) { for (j = 0; j < k; j++) G[i][j] = dot(cols[P[i]], cols[P[j]]) + (i === j ? 1e-9 : 0); G[i][k + i] = 1; }
    for (i = 0; i < k; i++) {
      var piv = i; for (j = i + 1; j < k; j++) if (Math.abs(G[j][i]) > Math.abs(G[piv][i])) piv = j;
      var t = G[i]; G[i] = G[piv]; G[piv] = t;
      var dv = G[i][i] || 1e-12; for (l = 0; l < 2 * k; l++) G[i][l] /= dv;
      for (j = 0; j < k; j++) if (j !== i) { var f = G[j][i]; if (f) for (l = 0; l < 2 * k; l++) G[j][l] -= f * G[i][l]; }
    }
    var out = new Float64Array(k * k);
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) out[i * k + j] = G[i][k + j];
    return out;
  }
  // two-sided p for a z score (Abramowitz–Stegun 7.1.26 erfc)
  function pNorm(z) {
    z = Math.abs(z) / Math.SQRT2;
    var t = 1 / (1 + 0.3275911 * z);
    var y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
    return Math.max(0, Math.min(1, y));
  }
  C.pNorm = pNorm;

  // where the edited trace's signal has fallen below a fifth of its early level (end of a usable read)
  function signalEnd(t) {
    var n = t.n, w = 20;
    if (n < 60) return n;
    var early = [], i;
    for (i = Math.min(40, n - 1); i < Math.min(n, 240); i++) early.push(t.tot[i]);
    early.sort(function (a, b) { return a - b; });
    var ref = early[Math.floor(early.length / 2)] || 1, s = 0;
    for (i = 0; i < w; i++) s += t.tot[n - 1 - i];
    for (i = n - 1; i >= w; i--) {
      if (s / w > ref * 0.2) return i + 1;
      s += t.tot[i - w] - t.tot[i];
    }
    return n;
  }
  C.signalEnd = signalEnd;

  // per-position discordance: share of the signal NOT on the control's base (TIDE's "aberrant signal", ICE's "discordance")
  function discordance(ctrl, ed, d, from, to, cut) {
    var pos = [], c = [], e = [];
    for (var i = from; i < to; i++) {
      var bi = BI[ctrl.seq[i]]; if (bi == null) continue;
      var ei = i + d; if (ei < 0 || ei >= ed.n) continue;
      pos.push(i); c.push(1 - ctrl.norm[i * 4 + bi]); e.push(1 - ed.norm[ei * 4 + bi]);
    }
    function mean(a, lo, hi) { var s = 0, k = 0; for (var j = 0; j < a.length; j++) if (pos[j] >= lo && pos[j] < hi) { s += a[j]; k++; } return k ? s / k : null; }
    return { pos: pos, ctrl: c, ed: e, before: { ctrl: mean(c, from, cut), ed: mean(e, from, cut) }, after: { ctrl: mean(c, cut, to), ed: mean(e, cut, to) } };
  }

  // allele text around the cut, ICE-style: dashes for deleted bases, lower case for inserted ones
  function describe(a, ctrl, cuts) {
    var cd = a.cand, ed0 = cd.edits;
    a.size = cd.type === "wt" ? 0 : cd.type === "hdr" ? cd.size : ed0.reduce(function (s, e) { return s + e.ins.length - e.del; }, 0);
    var firstAt = ed0.length ? ed0[0].at : cuts[0].cut, lastAt = ed0.length ? ed0[ed0.length - 1].at + ed0[ed0.length - 1].del : cuts[0].cut;
    var from = Math.max(0, Math.min(firstAt, cuts[0].cut) - 20), to = Math.min(ctrl.n, Math.max(lastAt, cuts[cuts.length - 1].cut) + 20);
    var refRow = "", altRow = "", c = from, ei = 0;
    var bigDel = cd.type === "drop" || (ed0[0] && ed0[0].del > 40);
    var cut0 = cuts[0].cut;
    while (c < to) {
      if (a.cutCol == null && c >= cut0) a.cutCol = refRow.length;
      var e = ei < ed0.length ? ed0[ei] : null;
      if (e && c === e.at) {
        if (e.at + e.del > cut0 && e.at < cut0 && a.cutCol == null) a.cutCol = refRow.length + (cut0 - e.at);
        if (bigDel && e.del > 40) { refRow += ctrl.seq.slice(c, c + 6) + "\u2026" + ctrl.seq.slice(c + e.del - 6, c + e.del); altRow += "------\u2026------"; if (e.ins) { refRow += new Array(e.ins.length + 1).join("-"); altRow += e.ins.toLowerCase(); } }
        else {
          var n = Math.max(e.del, e.ins.length);
          for (var j = 0; j < n; j++) {
            refRow += j < e.del ? ctrl.seq[c + j] : "-";
            altRow += j < e.ins.length ? (e.del > 0 && j < e.del ? e.ins[j] : e.ins[j].toLowerCase()) : "-";
          }
        }
        c += e.del; ei++; continue;
      }
      refRow += ctrl.seq[c]; altRow += ctrl.seq[c]; c++;
    }
    if (a.cutCol == null) a.cutCol = refRow.length;
    a.ref = refRow; a.alt = altRow; a.from = from;
    a.fs = cd.type !== "wt" && cd.type !== "hdr" && ((a.size % 3) + 3) % 3 !== 0;   // net frame change of the allele
    a.label = cd.type === "wt" ? "WT" : cd.type === "hdr" ? "HDR" : cd.type === "combo" ? ed0.map(function (x) { return delLabel(x.ins.length - x.del); }).join(" & ") : cd.type === "drop" ? "\u2212" + (-a.size) + " dropout" : cd.type === "ins" && a.size === 1 ? "+1 " + ed0[0].ins : delLabel(a.size);
    if (cd.type === "ins" && a.size > 1 && cd.dup) a.label += " dup";
  }

  // totals: indel %, KO score, frameshift, in-frame, HDR, WT; indel-size spectrum
  function summarize(alleles, o) {
    var wt = 0, hdr = 0, fs = 0, inf = 0, ko = 0, spec = {};
    alleles.forEach(function (a) {
      var f = a.frac;
      if (a.cand.type === "wt") { wt += f; return; }
      if (a.cand.type === "hdr") { hdr += f; return; }
      if (a.fs) fs += f; else inf += f;
      if (a.fs || Math.abs(a.size) >= 21) ko += f;
      var key = a.cand.type === "drop" ? "drop" : a.size;
      spec[key] = (spec[key] || 0) + f;
    });
    var shown = alleles.filter(function (a) { return a.frac * 100 >= o.minShow; });
    var other = alleles.filter(function (a) { return a.frac * 100 < o.minShow; }).reduce(function (s, a) { return s + a.frac; }, 0);
    return { alleles: alleles, shown: shown, other: other, wt: wt, hdr: hdr, indel: 1 - wt - hdr, fs: fs, inframe: inf, ko: ko, spectrum: spec };
  }

  // ===================================================================
  // 7. Clone mode: which P equal-share alleles explain the trace best?
  // ===================================================================
  C.cloneCall = function (res, cols, b, kept, o) {
    var P = o.ploidy;
    if (!res.alleles.length) return null;
    // Same-size alleles a base apart (the same deletion placed differently) are often split by the free fit.
    // Group by kind + size; each group's signal is its members mixed in their fitted proportions.
    var groups = [], gmap = {};
    res.alleles.forEach(function (a) {
      var t = a.cand.type, key = t === "wt" || t === "hdr" ? t : (t === "drop" ? "drop" : t === "combo" ? "combo" + a.label : "indel") + a.size;
      var g = gmap[key];
      if (!g) { g = gmap[key] = { key: key, members: [], frac: 0 }; groups.push(g); }
      g.members.push(a); g.frac += a.frac;
    });
    groups.sort(function (p, q) { return q.frac - p.frac; });
    var top = groups.slice(0, 8);
    var gcols = top.map(function (g) {
      var v = new Float64Array(b.length), tw = 0;
      g.members.forEach(function (a) { tw += a.w; });
      g.members.forEach(function (a) { var col = cols[a.idx], f = a.w / tw; for (var i = 0; i < b.length; i++) v[i] += f * col[i]; });
      g.a = g.members[0];
      return v;
    });
    // fixed-proportion mixture: fit = s·Σ(n_i/P)·col_i + g·background
    var best = null;
    (function rec(start, chosen) {
      if (chosen.length === P) {
        var v = new Float64Array(b.length);
        chosen.forEach(function (ci) { var col = gcols[ci]; for (var i = 0; i < b.length; i++) v[i] += col[i] / P; });
        // fit = s·v + g·background (two-parameter least squares, both ≥ 0)
        var bg = cols[cols.length - 1], vv = dot(v, v), vg = dot(v, bg), gg = dot(bg, bg), vb = dot(v, b), gb = dot(bg, b);
        var det = vv * gg - vg * vg, s = (vb * gg - gb * vg) / det, g = (vv * gb - vg * vb) / det;
        if (!(g > 0) || !isFinite(s)) { g = 0; s = vb / Math.max(1e-12, vv); }
        var fit = new Float64Array(b.length); for (var i = 0; i < b.length; i++) fit[i] = s * v[i] + g * bg[i];
        var r2 = rsq(b, fit);
        if (!best || r2 > best.r2) best = { r2: r2, chosen: chosen.slice() };
        return;
      }
      for (var c = start; c < top.length; c++) { chosen.push(c); rec(c, chosen); chosen.pop(); }
    })(0, []);
    var counts = {};
    best.chosen.forEach(function (ci) { counts[ci] = (counts[ci] || 0) + 1; });
    var calls = Object.keys(counts).map(function (ci) { var g = top[+ci]; return { a: g.a, g: g, n: counts[ci] }; }).sort(function (p, q) { return q.n - p.n || q.g.frac - p.g.frac; });
    var gap = res.r2 - best.r2;
    var clonal = best.r2 >= o.r2Warn - 0.05 && gap < 0.04;
    // a sizeable allele group in the free fit that the clonal model leaves out → not one clone
    var extra = groups.filter(function (g) { return g.frac >= 0.12 && !calls.some(function (c) { return c.g === g; }); });
    if (extra.length) clonal = false;
    var nWt = 0, nFs = 0, nIf = 0, nHdr = 0, nBig = 0;
    calls.forEach(function (c) {
      var t = c.a.cand.type;
      if (t === "wt") nWt += c.n; else if (t === "hdr") nHdr += c.n;
      else if (c.a.fs || Math.abs(c.a.size) >= 21) { nFs += c.n; if (Math.abs(c.a.size) >= 21) nBig += c.n; }
      else nIf += c.n;
    });
    var verdict, cls;
    if (!clonal) { verdict = "Mixed / not clonal"; cls = "mix"; }
    else if (nWt === P) { verdict = "Wild type"; cls = "wt"; }
    else if (nHdr === P) { verdict = "Homozygous knock-in (HDR)"; cls = "ki"; }
    else if (nFs === P) { verdict = calls.length === 1 ? "Homozygous knockout" : "Compound heterozygous knockout"; cls = "ko"; }
    else if (nHdr > 0 && nWt + nHdr === P) { verdict = "Heterozygous knock-in"; cls = "het"; }
    else if (nWt > 0) { verdict = nFs ? "Heterozygous (one frameshift allele)" : nIf ? "Heterozygous (in-frame indel)" : "Heterozygous"; cls = "het"; }
    else if (nIf > 0) { verdict = nIf === P ? "In-frame indels only" : "Frameshift + in-frame"; cls = "inf"; }
    else { verdict = "Edited"; cls = "het"; }
    return { verdict: verdict, cls: cls, clonal: clonal, r2: best.r2, gap: gap, ploidy: P, calls: calls.map(function (c) { return { label: c.a.label, size: c.a.size, fs: c.a.fs, n: c.n, frac: c.g.frac, alt: c.a.alt, type: c.a.cand.type, seqKey: c.a.cand.seqKey, variants: c.g.members.length }; }), extra: extra.map(function (g) { return { label: g.members[0].label, frac: g.frac }; }) };
  };

  // ===================================================================
  // 8. Batch helpers
  // ===================================================================
  C.csvRow = function (name, res) {
    if (!res.ok) return [name, "", "", "", "", "", "", "", "", res.msg];
    var top = res.shown.filter(function (a) { return a.cand.type !== "wt"; }).slice(0, 4).map(function (a) { return a.label + " " + (a.frac * 100).toFixed(1) + "%"; }).join("; ");
    return [name, (res.indel * 100).toFixed(1), (res.ko * 100).toFixed(1), (res.fs * 100).toFixed(1), (res.inframe * 100).toFixed(1), (res.wt * 100).toFixed(1), res.donor ? (res.hdr * 100).toFixed(1) : "", res.r2.toFixed(3), res.clone ? res.clone.verdict + " (" + res.clone.calls.map(function (c) { return c.label + (c.n > 1 ? "\u00d7" + c.n : ""); }).join(" / ") + ")" : "", top + (res.warn.length ? " | " + res.warn.join(" ") : "")];
  };
  C.CSV_HEAD = ["sample", "indel_pct", "ko_score_pct", "frameshift_pct", "inframe_pct", "wt_pct", "hdr_pct", "r_squared", "clone_call", "top_alleles_and_notes"];

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  if (root) root.LMCR = C;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
