// labmate.tools — 11.1 Sanger Sequence Verifier: sequence maths, no page code.
// Reference parsing (FASTA / GenBank / plain), Mott quality trimming, k-mer strand and position finding
// (circular references included), semi-global affine-gap alignment of each read to the reference, the
// call on every difference (Phred quality + secondary-peak ratio), per-clone verdict, amino-acid changes
// and the column layout the page draws. Browser: window.LMSG. Node: require().
(function (root) {
  "use strict";
  var S = {};
  S.ALGO = "labmate-sanger-1";

  // Judgement thresholds (Richard confirmed the defaults on 2026-12-05; users can change them on the page)
  S.TH = { qHi: 30, qLo: 20, mix: 0.25, hp: 6, mixFrac: 10, minLen: 50, mott: 0.05 };
  S.th = function (t) {
    var o = {}; t = t || {};
    Object.keys(S.TH).forEach(function (k) { var v = t[k]; o[k] = v != null && isFinite(v) ? +v : S.TH[k]; });
    if (o.qLo > o.qHi) o.qLo = o.qHi;
    o.mix = Math.max(0.01, Math.min(1, o.mix));
    o.mott = Math.max(1e-6, Math.min(0.5, o.mott));
    o.minLen = Math.max(10, Math.round(o.minLen));
    o.hp = Math.max(2, Math.round(o.hp));
    return o;
  };
  // alignment scores: match, mismatch, gap open (first gap base), gap extend (each further base)
  S.SC = { match: 2, mismatch: -3, open: -5, extend: -2 };

  // ===================================================================
  // 1. Bases, IUPAC, translation
  // ===================================================================
  var IUPAC = { A: "A", C: "C", G: "G", T: "T", R: "AG", Y: "CT", S: "CG", W: "AT", K: "GT", M: "AC", B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT" };
  var COMP = { A: "T", C: "G", G: "C", T: "A", R: "Y", Y: "R", S: "S", W: "W", K: "M", M: "K", B: "V", V: "B", D: "H", H: "D", N: "N", "-": "-" };
  S.IUPAC = IUPAC;
  S.rc = function (s) { var o = ""; for (var i = s.length - 1; i >= 0; i--) o += COMP[s[i]] || "N"; return o; };
  S.comp = function (b) { return COMP[b] || "N"; };
  function compatible(a, b) {
    var x = IUPAC[a], y = IUPAC[b]; if (!x || !y) return false;
    for (var i = 0; i < x.length; i++) if (y.indexOf(x[i]) >= 0) return true;
    return false;
  }
  S.compatible = compatible;
  function plain(b) { return b === "A" || b === "C" || b === "G" || b === "T"; }
  // score of read base a against reference base b
  function subScore(a, b) {
    if (a === b && plain(a)) return S.SC.match;
    if (plain(a) && plain(b)) return S.SC.mismatch;
    return compatible(a, b) ? 0 : S.SC.mismatch;
  }
  S.subScore = subScore;

  var CODE = {};
  (function () {
    var b = "TCAG", aa = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", k = 0;
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) for (var l = 0; l < 4; l++) CODE[b[i] + b[j] + b[l]] = aa[k++];
  })();
  S.codon = function (c) { return CODE[c] || "X"; };
  S.translate = function (s) { var o = ""; for (var i = 0; i + 2 < s.length; i += 3) o += CODE[s.substr(i, 3)] || "X"; return o; };
  var AA3 = { A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", E: "Glu", Q: "Gln", G: "Gly", H: "His", I: "Ile", L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val", "*": "Ter", X: "Xaa" };
  S.AA3 = AA3;

  // ===================================================================
  // 2. Reference: FASTA, GenBank or plain sequence
  // ===================================================================
  function cleanSeq(s) { return s.toUpperCase().replace(/U/g, "T").replace(/[^ACGTRYSWKMBDHVN]/g, ""); }
  function parseLocation(loc) {
    var strand = /complement\(/.test(loc) ? -1 : 1;
    var parts = [], re = /<?(\d+)(?:\.\.>?(\d+))?/g, m;
    while ((m = re.exec(loc))) parts.push([+m[1] - 1, (m[2] ? +m[2] : +m[1]) - 1]);
    return parts.length ? { parts: parts, strand: strand } : null;
  }
  S.parseLocation = parseLocation;

  // → {name, seq, circular: true|false|null, features:[{type,label,start,end,strand}] (0-based, end inclusive; start > end wraps), warn:[]}
  S.parseRef = function (text, fileName) {
    text = String(text || "").replace(/^﻿/, "");
    var out = { name: (fileName || "").replace(/\.[^.]+$/, ""), seq: "", circular: null, features: [], warn: [], format: "plain" };
    if (/^\s*LOCUS\s/.test(text) || /\nORIGIN\s*\n/.test(text)) {
      out.format = "genbank";
      var locus = /^\s*LOCUS\s+(\S+)[^\n]*/.exec(text);
      if (locus) { out.name = locus[1]; out.circular = /\bcircular\b/i.test(locus[0]) ? true : /\blinear\b/i.test(locus[0]) ? false : null; }
      var def = /\nDEFINITION\s+([^\n]+)/.exec(text); if (def) out.def = def[1].trim().replace(/\.$/, "");
      var origin = text.split(/\nORIGIN[^\n]*\n/)[1] || "";
      out.seq = cleanSeq(origin.split(/\n\/\//)[0].replace(/[\d\s]/g, ""));
      var feat = (text.split(/\nFEATURES[^\n]*\n/)[1] || "").split(/\nORIGIN/)[0];
      var cur = null;
      feat.split(/\r?\n/).forEach(function (line) {
        var m = /^ {5}(\S+)\s+(\S.*)$/.exec(line);
        if (m) { cur = { type: m[1], loc: m[2].trim(), q: {}, lastQ: null }; out.features.push(cur); return; }
        if (!cur) return;
        var q = /^\s{21}\/([^=\s]+)(?:=(.*))?$/.exec(line);
        if (q) { cur.lastQ = q[1]; cur.q[q[1]] = (q[2] || "").replace(/^"/, ""); return; }
        var cont = /^\s{21}(\S.*)$/.exec(line);
        if (cont) { if (cur.lastQ) cur.q[cur.lastQ] += (cur.lastQ === "translation" ? "" : " ") + cont[1]; else cur.loc += cont[1].trim(); }
      });
      var L = out.seq.length;
      out.features = out.features.filter(function (f) { return f.type !== "source"; }).map(function (f) {
        var p = parseLocation(f.loc); if (!p) return null;
        var q = f.q; Object.keys(q).forEach(function (k) { q[k] = q[k].replace(/"$/, "").trim(); });
        var label = q.label || q.gene || q.product || q.note || q.standard_name || f.type;
        var parts = p.parts, start = parts[0][0], end = parts[parts.length - 1][1];
        // a join across the origin (…, L) + (1, …) wraps
        if (parts.length > 1 && end < start && L) { /* wraps */ } else { start = Math.min.apply(null, parts.map(function (x) { return x[0]; })); end = Math.max.apply(null, parts.map(function (x) { return x[1]; })); }
        if (start < 0 || start >= L || end >= L) return null;
        return { type: f.type, label: String(label).slice(0, 60), start: start, end: end, strand: p.strand };
      }).filter(Boolean);
    } else if (/^\s*>/.test(text)) {
      out.format = "fasta";
      var recs = text.split(/\n(?=>)/);
      var head = /^\s*>([^\n]*)/.exec(recs[0]);
      out.name = (head && head[1].trim().split(/\s+/)[0]) || out.name;
      out.seq = cleanSeq(recs[0].replace(/^\s*>[^\n]*/, ""));
      if (recs.length > 1) out.warn.push("multi");
      if (/circular/i.test(head && head[1] || "")) out.circular = true;
    } else {
      if (/[^\sACGTUNRYSWKMBDHV0-9\-.*]/i.test(text)) out.warn.push("junk");
      out.seq = cleanSeq(text);
    }
    return out;
  };

  // ===================================================================
  // 3. Quality trimming (modified Mott algorithm, as in Phred and Biopython)
  //    score_i = cutoff − 10^(−Q/10); keep the stretch with the largest sum.
  // ===================================================================
  S.mott = function (qual, cutoff) {
    cutoff = cutoff == null ? S.TH.mott : cutoff;
    var best = 0, bs = 0, be = -1, run = 0, rs = 0;
    for (var i = 0; i < qual.length; i++) {
      run += cutoff - Math.pow(10, -qual[i] / 10);
      if (run <= 0) { run = 0; rs = i + 1; }
      else if (run > best) { best = run; bs = rs; be = i; }
    }
    return be < 0 ? { start: 0, end: 0 } : { start: bs, end: be + 1 };
  };

  // ===================================================================
  // 4. Reads
  // ===================================================================
  // parsed: output of LMAB.parse. Adds the trimmed range and the secondary-peak ratio of every base.
  S.prepRead = function (parsed, file, th) {
    th = S.th(th);
    var r = { file: file || parsed.name || "read", sample: parsed.name || "", seq: parsed.seq, qual: parsed.qual, ploc: parsed.ploc, trace: parsed.trace, n: parsed.seq.length };
    r.trim = S.mott(r.qual, th.mott);
    r.ratio = peakRatios(r);
    var q = r.qual.slice(r.trim.start, r.trim.end);
    r.meanQ = q.length ? q.reduce(function (a, b) { return a + b; }, 0) / q.length : 0;
    r.q20 = r.qual.filter(function (x) { return x >= 20; }).length;
    return r;
  };
  function peakRatios(r) {
    var out = new Array(r.n);
    if (!r.trace || !r.ploc) { for (var k = 0; k < r.n; k++) out[k] = 0; return out; }
    var ch = [r.trace.A, r.trace.C, r.trace.G, r.trace.T], len = ch[0].length;
    for (var i = 0; i < r.n; i++) {
      var p = r.ploc[i], v = [0, 0, 0, 0];
      for (var c = 0; c < 4; c++) for (var d = -1; d <= 1; d++) { var x = p + d; if (x >= 0 && x < len && ch[c][x] > v[c]) v[c] = ch[c][x]; }
      v.sort(function (a, b) { return b - a; });
      out[i] = v[0] > 0 ? v[1] / v[0] : 0;
    }
    return out;
  }
  S.peakRatios = peakRatios;
  // the read as it lies on the reference strand
  S.oriented = function (r, rev) {
    if (!rev) return { seq: r.seq, qual: r.qual, ratio: r.ratio, trim: r.trim };
    var n = r.n;
    return { seq: S.rc(r.seq), qual: r.qual.slice().reverse(), ratio: r.ratio.slice().reverse(), trim: { start: n - r.trim.end, end: n - r.trim.start } };
  };

  // Clone name from a file name: drop the extension, a trailing plate-well token (A01) and the primer token.
  S.groupKey = function (file) {
    var s = String(file || "").replace(/\.(ab1|abi|ab!|scf)$/i, "").trim();
    var sep = s.indexOf("_") >= 0 ? "_" : s.indexOf("-") >= 0 ? "-" : s.indexOf(" ") >= 0 ? " " : null;
    if (!sep) return s;
    var t = s.split(sep).filter(function (x) { return x !== ""; });
    if (t.length > 2 && /^[A-H]\d{1,2}$/i.test(t[t.length - 1])) t.pop();
    if (t.length > 1) t.pop();
    return t.join(sep);
  };

  // ===================================================================
  // 5. Finding where a read lies: k-mer votes on both strands
  // ===================================================================
  var K = 12;
  S.index = function (seq, circular) {
    var L = seq.length, ext = circular ? seq + seq.slice(0, K - 1) : seq, map = new Map();
    var last = circular ? L : L - K + 1;
    for (var p = 0; p < last; p++) {
      var w = ext.substr(p, K);
      if (w.length < K || /[^ACGT]/.test(w)) continue;
      var a = map.get(w);
      if (!a) map.set(w, [p]); else if (a.length < 16) a.push(p);
    }
    return { map: map, L: L, circular: !!circular, seq: seq };
  };
  function votes(idx, q) {
    var L = idx.L, byDiag = new Map(), hits = [];
    for (var i = 0; i + K <= q.length; i++) {
      var a = idx.map.get(q.substr(i, K)); if (!a) continue;
      for (var j = 0; j < a.length; j++) {
        var d = a[j] - i; if (idx.circular) d = ((d % L) + L) % L;
        hits.push([d, i]);
        var b = Math.floor(d / 24);
        byDiag.set(b, (byDiag.get(b) || 0) + 1);
      }
    }
    var best = null, bv = 0;
    byDiag.forEach(function (v, b) { var s = v + (byDiag.get(b - 1) || 0) + (byDiag.get(b + 1) || 0); if (s > bv) { bv = s; best = b; } });
    if (best == null) return { n: 0 };
    var near = hits.filter(function (h) { return circDist(h[0], best * 24 + 12, L, idx.circular) <= 36; });
    var diag = near.map(function (h) { return h[0]; }).sort(function (a, b) { return a - b; });
    var d0 = diag[Math.floor(diag.length / 2)];
    // a second, separate placement almost as good → repeated sequence in the reference
    var second = 0;
    byDiag.forEach(function (v, b) { if (circDist(b * 24, best * 24, L, idx.circular) > Math.max(q.length, 200)) second = Math.max(second, v + (byDiag.get(b - 1) || 0) + (byDiag.get(b + 1) || 0)); });
    return { n: bv, d: d0, hits: hits, second: second };
  }
  function circDist(a, b, L, circ) { var d = Math.abs(a - b); return circ ? Math.min(d, L - d) : d; }

  // ===================================================================
  // 6. Semi-global alignment, affine gaps (Gotoh): every read base is aligned;
  //    reference bases before and after the read are free.
  //    Returns {score, cols: [[ti, qi], …]} with -1 for a gap.
  // ===================================================================
  S.align = function (q, t, sc) {
    sc = sc || S.SC;
    var m = q.length, n = t.length, NEG = -1e9;
    var open = sc.open, ext = sc.extend;
    var Hp = new Float64Array(n + 1), Hc = new Float64Array(n + 1), Fp = new Float64Array(n + 1), Fc = new Float64Array(n + 1);
    var tb = new Uint8Array((m + 1) * (n + 1));   // bits 0-1: H source (0 diag, 1 E, 2 F); bit 2: E extends; bit 3: F extends
    for (var j = 0; j <= n; j++) { Hp[j] = 0; Fp[j] = NEG; }
    for (var i = 1; i <= m; i++) {
      var qi = q[i - 1], E = NEG, row = i * (n + 1);
      Hc[0] = open + (i - 1) * ext; Fc[0] = Hc[0]; tb[row] = 2 | (i > 1 ? 8 : 0);
      for (j = 1; j <= n; j++) {
        var bits = 0;
        // E: gap in the read (reference base j unmatched), from the left
        var e1 = Hc[j - 1] + open, e2 = E + ext;
        if (e2 > e1) { E = e2; bits |= 4; } else E = e1;
        // F: read base i unmatched (insertion in the read), from above
        var f1 = Hp[j] + open, f2 = Fp[j] + ext, F;
        if (f2 > f1) { F = f2; bits |= 8; } else F = f1;
        Fc[j] = F;
        var d = Hp[j - 1] + subScore(qi, t[j - 1]), h = d;
        if (E > h) { h = E; bits = (bits & 12) | 1; }
        if (F > h) { h = F; bits = (bits & 12) | 2; }
        Hc[j] = h; tb[row + j] = bits;
      }
      var sw = Hp; Hp = Hc; Hc = sw; sw = Fp; Fp = Fc; Fc = sw;
    }
    var bj = 0, best = NEG;
    for (j = 0; j <= n; j++) if (Hp[j] > best) { best = Hp[j]; bj = j; }
    // traceback
    var cols = [], ii = m, jj = bj, st = 0;
    while (ii > 0) {
      var b = tb[ii * (n + 1) + jj];
      if (st === 0) st = b & 3;
      if (st === 0) { cols.push([jj - 1, ii - 1]); ii--; jj--; }
      else if (st === 1) { cols.push([jj - 1, -1]); var ce = b & 4; jj--; st = ce ? 1 : 0; }
      else { cols.push([-1, ii - 1]); var cf = b & 8; ii--; st = cf ? 2 : 0; }
      if (jj < 0) break;
    }
    cols.reverse();
    return { score: best, cols: cols };
  };

  // ===================================================================
  // 7. One read against the reference
  // ===================================================================
  // ref: {seq, circular}; idx: S.index(...); r: S.prepRead(...)
  // → {status: 'ok'|'failed'|'nomatch', rev, u0, u1 (unwrapped reference span, end exclusive), cols:[[u, q]], identity}
  S.alignRead = function (ref, idx, r, th) {
    th = S.th(th);
    var tlen = r.trim.end - r.trim.start;
    if (tlen < th.minLen) return { status: "failed", tlen: tlen };
    var best = null;
    [false, true].forEach(function (rev) {
      var o = S.oriented(r, rev), q = o.seq.slice(o.trim.start, o.trim.end), v = votes(idx, q);
      if (v.n && (!best || v.n > best.v.n)) best = { rev: rev, o: o, q: q, v: v };
    });
    if (!best || best.v.n < 3) return { status: "nomatch", tlen: tlen };
    var L = ref.seq.length, m = best.q.length, v = best.v;
    // window: the main diagonal ± padding, widened to take in nearby k-mer hits (large deletions)
    var lo = v.d, hi = v.d;
    v.hits.forEach(function (h) {
      var dd = h[0] - v.d; if (ref.circular) { if (dd > L / 2) dd -= L; if (dd < -L / 2) dd += L; }
      if (Math.abs(dd) <= 3000) { lo = Math.min(lo, v.d + dd); hi = Math.max(hi, v.d + dd); }
    });
    var pad = 40 + Math.round(m * 0.08);
    var ws = lo - pad, we = hi + m + pad;
    if (!ref.circular) { ws = Math.max(0, ws); we = Math.min(L, we); }
    else if (we - ws > L + m) { we = ws + L + m; }
    var t = "";
    for (var u = ws; u < we; u++) t += ref.seq[((u % L) + L) % L];
    var a = S.align(best.q, t);
    var cols = [], match = 0, both = 0, first = null, last = null;
    a.cols.forEach(function (c) {
      var uu = c[0] >= 0 ? ws + c[0] : null, qq = c[1] >= 0 ? best.o.trim.start + c[1] : null;
      cols.push([uu, qq]);
      if (uu != null && qq != null) { both++; if (compatible(best.o.seq[qq], ref.seq[((uu % L) + L) % L])) match++; if (first == null) first = uu; last = uu; }
    });
    // drop reference-only columns before the first and after the last read base (free end gaps)
    while (cols.length && cols[0][1] == null) cols.shift();
    while (cols.length && cols[cols.length - 1][1] == null) cols.pop();
    var ident = both ? match / both : 0;
    var res = { status: ident >= 0.7 && both >= th.minLen * 0.6 ? "ok" : "nomatch", rev: best.rev, cols: cols, identity: ident, score: a.score, tlen: tlen, votes: v.n, ambiguous: v.second >= 0.8 * v.n };
    if (first != null) { res.u0 = first; res.u1 = last + 1; }
    return res;
  };

  // ===================================================================
  // 8. Differences of one read
  // ===================================================================
  function refAt(ref, u) { var L = ref.seq.length; return ref.seq[((u % L) + L) % L]; }
  function hpRun(ref, u, len) {
    // longest run of one base touching the indel site [u, u+len)
    var best = 1;
    [u - 1, u, u + Math.max(0, len - 1), u + len].forEach(function (x) {
      var b = refAt(ref, x), n = 1, y = x - 1;
      while (refAt(ref, y) === b && n < 60) { n++; y--; }
      y = x + 1; while (refAt(ref, y) === b && n < 60) { n++; y++; }
      if (n > best) best = n;
    });
    return best;
  }
  function classify(q, ratio, th) { return q < th.qLo ? "low" : q >= th.qHi && ratio < th.mix ? "conf" : "review"; }

  S.callRead = function (ref, r, a, th) {
    th = S.th(th);
    var o = S.oriented(r, a.rev), L = ref.seq.length, ev = [], cols = a.cols;
    var cov = {}, agree = {}, cu0 = null, cu1 = null, good = [];
    function qAt(i) { return i == null || i < 0 || i >= r.n ? 0 : o.qual[i]; }
    function rAt(i) { return i == null || i < 0 || i >= r.n ? 0 : o.ratio[i]; }
    var lastQ = null;
    for (var k = 0; k < cols.length; k++) {
      var u = cols[k][0], qi = cols[k][1];
      if (u != null && qi != null) {
        var rb = refAt(ref, u), b = o.seq[qi], Q = o.qual[qi], R = o.ratio[qi], p = ((u % L) + L) % L;
        if (Q >= th.qLo) cov[p] = 1;
        good.push([u, Q >= th.qLo]);
        if (b === rb || (compatible(b, rb) && plain(b))) { agree[p] = Math.max(agree[p] || 0, Q); if (Q >= th.qLo && R >= th.mix) ev.push({ type: "mix", u: u, len: 1, ref: rb, alt: b, q: Q, ratio: R, cls: "review", qi: qi }); }
        else if (compatible(b, rb)) { if (Q >= th.qLo) ev.push({ type: "mix", u: u, len: 1, ref: rb, alt: b, q: Q, ratio: Math.max(R, th.mix), cls: "review", qi: qi }); }
        else ev.push({ type: "sub", u: u, len: 1, ref: rb, alt: b, q: Q, ratio: R, cls: classify(Q, R, th), qi: qi });
        lastQ = qi;
      } else if (u != null) {
        // deletion: run of reference columns without a read base
        var s = k; while (k + 1 < cols.length && cols[k + 1][1] == null && cols[k + 1][0] != null) k++;
        var nxt = k + 1 < cols.length ? cols[k + 1][1] : null, fq = Math.min(qAt(lastQ), qAt(nxt)), fr = Math.max(rAt(lastQ), rAt(nxt));
        var len = k - s + 1, refs = ""; for (var z = s; z <= k; z++) refs += refAt(ref, cols[z][0]);
        var e = { type: "del", u: cols[s][0], len: len, ref: refs, alt: "", q: fq, ratio: fr, cls: classify(fq, fr, th), qi: lastQ };
        e.hp = hpRun(ref, e.u, len); if (e.hp >= th.hp && e.cls === "conf") { e.cls = "review"; e.why = "hp"; }
        ev.push(e);
        if (fq >= th.qLo) for (z = s; z <= k; z++) cov[((cols[z][0] % L) + L) % L] = 1;
      } else if (qi != null) {
        // insertion: run of read bases between two reference columns
        var s2 = k, alt = "", qs = [], rs = [];
        while (k < cols.length && cols[k][0] == null && cols[k][1] != null) { alt += o.seq[cols[k][1]]; qs.push(o.qual[cols[k][1]]); rs.push(o.ratio[cols[k][1]]); lastQ = cols[k][1]; k++; }
        k--;
        var prevU = null; for (var y = s2 - 1; y >= 0; y--) if (cols[y][0] != null) { prevU = cols[y][0]; break; }
        if (prevU == null) continue;   // read bases hanging off the reference start: not a difference
        var after = false; for (y = k + 1; y < cols.length; y++) if (cols[y][0] != null) { after = true; break; }
        if (!after) continue;
        var iq = Math.min.apply(null, qs), ir = Math.max.apply(null, rs);
        var e2 = { type: "ins", u: prevU, len: alt.length, ref: "", alt: alt, q: iq, ratio: ir, cls: classify(iq, ir, th), qi: cols[s2][1] };
        e2.hp = hpRun(ref, prevU + 1, 0); if (e2.hp >= th.hp && e2.cls === "conf") { e2.cls = "review"; e2.why = "hp"; }
        ev.push(e2);
      }
    }
    ev.forEach(function (e) { e.pos = ((e.u % L) + L) % L; });
    // the read's dependable stretch: from the first to the last run of 10 bases at Q ≥ qLo
    for (var g = 0; g + 10 <= good.length && cu0 == null; g++) { var all = true; for (var h = g; h < g + 10; h++) if (!good[h][1]) { all = false; break; } if (all) cu0 = good[g][0]; }
    for (g = good.length - 10; g >= 0 && cu1 == null; g--) { var all2 = true; for (h = g; h < g + 10; h++) if (!good[h][1]) { all2 = false; break; } if (all2) cu1 = good[g + 9][0] + 1; }
    // share of trimmed bases with a strong second peak: a mixed template (two clones, a heterozygote)
    var nm = 0, nt = 0;
    for (var i = o.trim.start; i < o.trim.end; i++) { nt++; if (o.ratio[i] >= th.mix) nm++; }
    return { events: ev, cov: cov, agree: agree, mixedPct: nt ? 100 * nm / nt : 0, cu0: cu0 == null ? a.u0 : cu0, cu1: cu1 == null ? a.u0 : cu1 };
  };

  // ===================================================================
  // 9. Region of interest and coding effect
  // ===================================================================
  // roi: {start, end (0-based, inclusive; start > end wraps on a circular reference), cds: bool, strand: 1|-1} or null
  function inRange(p, a, b) { return a <= b ? p >= a && p <= b : p >= a || p <= b; }
  S.inRange = inRange;
  function rangeLen(a, b, L) { return a <= b ? b - a + 1 : L - a + b + 1; }
  S.rangeLen = rangeLen;
  function cdsPositions(roi, L, extra) {
    var n = rangeLen(roi.start, roi.end, L), out = [];
    if (roi.strand === -1) for (var i = 0; i < n + (extra || 0); i++) out.push((((roi.end - i) % L) + L) % L);
    else for (i = 0; i < n + (extra || 0); i++) out.push((roi.start + i) % L);
    return out;
  }
  // effect of the clone's differences on the protein; events: merged clone events (not noise)
  S.effects = function (ref, roi, events) {
    if (!roi || !roi.cds) return;
    var L = ref.seq.length, P = cdsPositions(roi, L, 600), n = rangeLen(roi.start, roi.end, L);
    var at = {}; P.forEach(function (p, i) { if (i < n && at[p] == null) at[p] = i; });
    var minus = roi.strand === -1;
    var refC = P.map(function (p) { var b = ref.seq[p]; return minus ? S.comp(b) : b; }).join("");
    var refP = S.translate(refC.slice(0, n));
    var stopAt = refP.indexOf("*"); var protLen = stopAt >= 0 ? stopAt + 1 : refP.length;
    // substitutions: grouped by codon
    var byCodon = {};
    events.forEach(function (e) {
      if (e.type !== "sub") return;
      var i = at[e.pos]; if (i == null) return;
      (byCodon[Math.floor(i / 3)] = byCodon[Math.floor(i / 3)] || []).push({ e: e, i: i });
    });
    Object.keys(byCodon).forEach(function (c) {
      c = +c;
      var cod = refC.substr(3 * c, 3).split("");
      byCodon[c].forEach(function (x) { var b = x.e.alt; cod[x.i % 3] = minus ? S.comp(b) : b; });
      var a0 = refP[c] || "X", a1 = S.codon(cod.join("")), txt, kind;
      if (a0 === a1) { kind = "syn"; txt = "p." + a0 + (c + 1) + "="; }
      else if (a1 === "*") { kind = "nonsense"; txt = "p." + a0 + (c + 1) + "*"; }
      else if (a0 === "*") { kind = "stoplost"; txt = "p.*" + (c + 1) + a1 + "ext"; }
      else if (c === 0 && a0 === "M") { kind = "start"; txt = "p.M1?"; }
      else { kind = "missense"; txt = "p." + a0 + (c + 1) + a1; }
      byCodon[c].forEach(function (x) { x.e.aa = { kind: kind, text: txt, codon: c + 1, from: a0, to: a1, refCodon: refC.substr(3 * c, 3), altCodon: cod.join("") }; });
    });
    events.forEach(function (e) {
      if (e.type !== "ins" && e.type !== "del") return;
      var i;
      if (e.type === "del") { i = at[e.pos]; if (i == null && minus) i = at[((e.pos + e.len - 1) % L + L) % L]; }
      else { i = minus ? at[e.pos] : at[((e.pos + 1) % L)]; if (i == null) return; }
      if (i == null) return;
      if (minus && e.type === "del") i = Math.min(i, at[((e.pos + e.len - 1) % L + L) % L] != null ? at[((e.pos + e.len - 1) % L + L) % L] : i);
      var c = Math.floor(i / 3), a0 = refP[c] || "X";
      if (e.len % 3 !== 0) {
        // translate the changed sequence until the first stop
        var alt = e.type === "del" ? refC.slice(0, i) + refC.slice(i + e.len) : refC.slice(0, i) + (minus ? S.rc(e.alt) : e.alt) + refC.slice(i);
        var tp = S.translate(alt.slice(3 * c)), k = tp.indexOf("*");
        e.aa = { kind: "frameshift", codon: c + 1, from: a0, to: tp[0] || "X", text: "p." + a0 + (c + 1) + (tp[0] && tp[0] !== "*" ? tp[0] : "") + "fs" + (k >= 0 ? "*" + (k + 1) : ""), stop: k >= 0 ? c + k + 1 : null };
      } else {
        var nAA = e.len / 3;
        e.aa = { kind: e.type === "del" ? "inframe-del" : "inframe-ins", codon: c + 1, from: a0, text: "p." + a0 + (c + 1) + (e.type === "del" ? (nAA > 1 ? "_" + (refP[c + nAA - 1] || "X") + (c + nAA) : "") + "del" : "ins" + nAA + "aa") };
      }
    });
    return { protein: refP.slice(0, protLen), refCds: refC.slice(0, n) };
  };

  // ===================================================================
  // 10. Clone: merge the reads, judge
  // ===================================================================
  // reads: [{r: prepRead, a: alignRead, c: callRead}] of one clone
  S.judge = function (ref, reads, roi, th) {
    th = S.th(th);
    var L = ref.seq.length, ok = reads.filter(function (x) { return x.a && x.a.status === "ok"; });
    var out = { reads: reads, events: [], reasons: [], coverage: null, verdict: "review" };
    // put every read on the same unwrapped frame (a circular reference has many)
    if (ref.circular && ok.length) {
      var mid0 = (ok[0].a.u0 + ok[0].a.u1) / 2;
      ok.forEach(function (x, i) {
        if (!i) { x.shift = 0; return; }
        var mid = (x.a.u0 + x.a.u1) / 2, s = Math.round((mid0 - mid) / L) * L; x.shift = s;
      });
    } else ok.forEach(function (x) { x.shift = 0; });
    // merge differences
    var map = {};
    ok.forEach(function (x, ri) {
      x.c.events.forEach(function (e) {
        var key = e.type + "|" + e.pos + "|" + e.len + "|" + (e.type === "mix" ? "" : e.alt);
        var m = map[key];
        if (!m) { m = map[key] = { type: e.type, pos: e.pos, u: e.u + x.shift, len: e.len, ref: e.ref, alt: e.alt, q: e.q, ratio: e.ratio, cls: e.cls, why: e.why, hp: e.hp, by: [] }; out.events.push(m); }
        m.by.push({ read: ri, q: e.q, ratio: e.ratio, cls: e.cls, qi: e.qi });
        var rank = { conf: 3, review: 2, low: 1 };
        if (rank[e.cls] > rank[m.cls]) { m.cls = e.cls; m.why = e.why; }
        m.q = Math.max(m.q, e.q);
      });
    });
    // a read that covers the site well and agrees with the reference contradicts the difference
    out.events.forEach(function (m) {
      var against = 0;
      ok.forEach(function (x, ri) {
        if (m.by.some(function (b) { return b.read === ri; })) return;
        var p = m.type === "ins" ? [m.pos, (m.pos + 1) % L] : [m.pos];
        if (p.every(function (pp) { return (x.c.agree[pp] || 0) >= th.qHi; })) against++;
      });
      m.against = against;
      if (against) {
        if (m.cls === "conf") { m.cls = "review"; m.why = "disagree"; }
        else m.cls = "noise";
      }
      if (m.type === "mix" && m.cls !== "noise") m.cls = "review";
    });
    out.events.sort(function (a, b) { return a.u - b.u || a.pos - b.pos; });
    // region judged
    var region = null;
    if (roi && roi.start != null && roi.end != null) region = { start: roi.start, end: roi.end };
    else if (ok.length) {
      // the stretch the reads cover at Q ≥ qLo, first to last such base
      var a0 = Math.min.apply(null, ok.map(function (x) { return x.c.cu0 + x.shift; })), a1 = Math.max.apply(null, ok.map(function (x) { return x.c.cu1 + x.shift; }));
      if (a1 - a0 >= L) region = { start: 0, end: L - 1 }; else region = { start: ((a0 % L) + L) % L, end: (((a1 - 1) % L) + L) % L };
      region.span = true;
    }
    out.region = region;
    out.events.forEach(function (m) { m.inRoi = !!region && (inRange(m.pos, region.start, region.end) || (m.len > 1 && inRange(((m.pos + m.len - 1) % L + L) % L, region.start, region.end))); });
    var eff = S.effects(ref, roi && roi.cds ? roi : null, out.events.filter(function (m) { return m.cls !== "noise" && m.inRoi; }));
    out.protein = eff ? eff.protein : null;
    // coverage of the region at Q ≥ qLo (in at least one read)
    if (region) {
      var n = rangeLen(region.start, region.end, L), c = 0, gaps = [], g = null;
      for (var i = 0; i < n; i++) {
        var p = (region.start + i) % L, hit = ok.some(function (x) { return x.c.cov[p]; });
        if (hit) { c++; if (g) { gaps.push(g); g = null; } } else { if (!g) g = { start: p, end: p, n: 0 }; g.end = p; g.n++; }
      }
      if (g) gaps.push(g);
      out.coverage = n ? 100 * c / n : 0; out.gaps = gaps; out.regionLen = n;
    }
    // verdict
    var R = out.reasons, inR = out.events.filter(function (m) { return m.inRoi && m.cls !== "noise"; });
    var failed = reads.filter(function (x) { return !x.a || x.a.status === "failed"; }).length, nomatch = reads.filter(function (x) { return x.a && x.a.status === "nomatch"; }).length;
    if (!ok.length) {
      if (nomatch) { out.verdict = "fail"; R.push({ code: "nomatch", n: nomatch }); }
      else { out.verdict = "review"; R.push({ code: "noreads" }); }
      return out;
    }
    var conf = inR.filter(function (m) { return m.cls === "conf"; });
    var bad = conf.filter(function (m) { return !(m.aa && m.aa.kind === "syn"); });
    var syn = conf.filter(function (m) { return m.aa && m.aa.kind === "syn"; });
    var rev = inR.filter(function (m) { return m.cls === "review"; });
    if (bad.length) { out.verdict = "fail"; R.push({ code: "diff", n: bad.length, events: bad }); }
    else if (syn.length || rev.length || out.coverage < 100) out.verdict = "review";
    else out.verdict = "pass";
    if (syn.length) R.push({ code: "silent", n: syn.length, events: syn });
    if (rev.length) R.push({ code: "check", n: rev.length, events: rev });
    if (out.coverage < 100) R.push({ code: "coverage", pct: out.coverage, gaps: out.gaps });
    var mixed = ok.filter(function (x) { return x.c.mixedPct > th.mixFrac; });
    if (mixed.length) { if (out.verdict === "pass") out.verdict = "review"; R.push({ code: "mixed", n: mixed.length, pct: Math.max.apply(null, mixed.map(function (x) { return x.c.mixedPct; })) }); }
    var amb = ok.filter(function (x) { return x.a.ambiguous; });
    if (amb.length) { if (out.verdict === "pass") out.verdict = "review"; R.push({ code: "repeat", n: amb.length }); }
    if (failed) R.push({ code: "failedread", n: failed });
    if (nomatch) { if (out.verdict === "pass") out.verdict = "review"; R.push({ code: "nomatchread", n: nomatch }); }
    if (out.verdict === "pass") R.unshift({ code: "pass" });
    return out;
  };

  // ===================================================================
  // 11. Columns to draw: reference positions plus insertion columns, one row per read
  //     col: {u, ins} (ins = 0 for the reference base, k ≥ 1 for the k-th inserted base after u)
  //     row[c]: read index (oriented), -1 gap inside the read, -2 outside the read
  // ===================================================================
  S.layout = function (ref, clone) {
    var ok = clone.reads.filter(function (x) { return x.a && x.a.status === "ok"; });
    if (!ok.length) return null;
    var u0 = Infinity, u1 = -Infinity, insMax = {};
    ok.forEach(function (x) {
      u0 = Math.min(u0, x.a.u0 + x.shift); u1 = Math.max(u1, x.a.u1 + x.shift);
      var lastU = null, run = 0;
      x.a.cols.forEach(function (c) {
        if (c[0] != null) { if (run && lastU != null) insMax[lastU] = Math.max(insMax[lastU] || 0, run); lastU = c[0] + x.shift; run = 0; }
        else run++;
      });
    });
    var cols = [], at = {};
    for (var u = u0; u < u1; u++) {
      at[u] = cols.length; cols.push({ u: u, ins: 0 });
      for (var k = 1; k <= (insMax[u] || 0); k++) cols.push({ u: u, ins: k });
    }
    var rows = ok.map(function (x) {
      var row = new Int32Array(cols.length).fill(-2), lastU = null, run = 0;
      var s = at[x.a.u0 + x.shift], e = at[x.a.u1 - 1 + x.shift] + (insMax[x.a.u1 - 1 + x.shift] || 0);
      for (var c = s; c <= e; c++) row[c] = -1;
      x.a.cols.forEach(function (c) {
        if (c[0] != null) { lastU = c[0] + x.shift; run = 0; if (c[1] != null) row[at[lastU]] = c[1]; }
        else if (lastU != null) { run++; row[at[lastU] + run] = c[1]; }
      });
      return row;
    });
    var L = ref.seq.length;
    var refRow = cols.map(function (c) { return c.ins ? "-" : refAt(ref, c.u); });
    return { cols: cols, at: at, rows: rows, refRow: refRow, reads: ok, pos: function (c) { return ((cols[c].u % L) + L) % L; } };
  };

  // consensus of a clone over its covered span: at every column the read with the best quality there wins
  // (a gap counts with the lower quality of its two neighbours); columns no read covers become N.
  S.consensus = function (ref, clone, lay) {
    if (!lay) return "";
    var os = lay.reads.map(function (x) { return S.oriented(x.r, x.a.rev); }), s = "";
    function gapQ(row, o, c) {
      var a = c - 1, b = c + 1;
      while (a >= 0 && row[a] === -1) a--;
      while (b < row.length && row[b] === -1) b++;
      var qa = a >= 0 && row[a] >= 0 ? o.qual[row[a]] : 0, qb = b < row.length && row[b] >= 0 ? o.qual[row[b]] : 0;
      return Math.min(qa, qb);
    }
    for (var c = 0; c < lay.cols.length; c++) {
      var best = null, bq = -1;
      lay.rows.forEach(function (row, i) {
        var qi = row[c]; if (qi === -2) return;
        var q = qi >= 0 ? os[i].qual[qi] : gapQ(row, os[i], c);
        if (q > bq) { bq = q; best = qi >= 0 ? os[i].seq[qi] : ""; }
      });
      if (best == null) { if (!lay.cols[c].ins) s += "N"; continue; }
      s += best;
    }
    return s;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = S;
  if (root) root.LMSG = S;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
