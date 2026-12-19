// labmate.tools — 11.2 CRISPR Edit Analyzer: accuracy check on simulated mixtures with a known answer.
// From a REAL control trace, every allele's trace is rebuilt in sample space (peak segments of the
// control are cut out for deletions and borrowed from a nearby peak of the same base for insertions),
// the allele traces are mixed at known shares, noise is added, and peaks are picked again from the
// mixed signal (as a base caller would) before the analyzer sees it.
//   node scripts/crispr-sim-eval.js <control.ab1>:<guide> [...]  [--n 200] [--seed 1] [--json out.json]
// Without arguments it uses the control traces in tests/fixtures/crispr (if present).
"use strict";
var fs = require("fs"), path = require("path");
var AB = require("../tools/sanger-verify/abif.js");
require("../tools/sanger-verify/sanger-core.js");
var C = require("../tools/crispr-edit/crispr-core.js");

// ---------- seeded random ----------
var seed = 1;
var JITTER = 0.15, PJIT = 0.7;   // per-peak amplitude spread (log scale) and peak-position error (samples)
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function gauss() { var u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }

// ---------- allele traces ----------
var CH = ["A", "C", "G", "T"];
function segments(p) {
  var n = p.ploc.length, seg = [];
  for (var i = 0; i < n; i++) {
    var lo = i ? Math.round((p.ploc[i - 1] + p.ploc[i]) / 2) : Math.max(0, p.ploc[0] - 6);
    var hi = i < n - 1 ? Math.round((p.ploc[i] + p.ploc[i + 1]) / 2) : Math.min(p.trace.A.length, p.ploc[i] + 6);
    seg.push([lo, hi]);
  }
  return seg;
}
// edits: [{at, del, ins}] on control base indices → {trace: {A..T: Float64Array}, peaks: [sample index of each allele base]}
// Base k of every allele is drawn in the time window of base k of the control (wild type): fragments of the
// same length run together, so a shorter allele's peaks stay in step with the wild type's.
function alleleTrace(p, seg, edits) {
  var srcs = [], ei = 0, i = 0, n = p.ploc.length;
  while (i < n) {
    var e = ei < edits.length ? edits[ei] : null;
    if (e && i === e.at) {
      for (var j = 0; j < e.ins.length; j++) {
        var b = e.ins[j], src = -1;
        for (var k = 0; k < 30 && src < 0; k++) { if (i - 1 - k >= 0 && p.seq[i - 1 - k] === b) src = i - 1 - k; else if (i + k < n && p.seq[i + k] === b) src = i + k; }
        if (src < 0) src = Math.max(0, i - 1);
        srcs.push({ src: src, base: p.seq[src] === b ? null : b });
      }
      i += e.del; ei++; continue;
    }
    srcs.push({ src: i, base: null }); i++;
  }
  var len = p.trace.A.length, out = { A: new Float64Array(len), C: new Float64Array(len), G: new Float64Array(len), T: new Float64Array(len) }, peaks = [];
  for (var q = 0; q < Math.min(srcs.length, n); q++) {
    var amp = Math.exp(JITTER * gauss());   // peak heights vary with the neighbouring bases, differently in each allele
    var tg = seg[q], sg = seg[srcs[q].src], from = p.seq[srcs[q].src], base = srcs[q].base;
    var tw = tg[1] - tg[0], sw = sg[1] - sg[0];
    peaks.push(tg[0] + Math.round((p.ploc[srcs[q].src] - sg[0]) * tw / Math.max(1, sw)));
    for (var x = tg[0]; x < tg[1]; x++) {
      var sx = sg[0] + (x - tg[0]) * sw / Math.max(1, tw), x0 = Math.floor(sx), f = sx - x0, x1 = Math.min(sg[1] - 1, x0 + 1);
      for (var c = 0; c < 4; c++) {
        var ch = CH[c], rd = base ? (ch === base ? from : ch === from ? base : ch) : ch;
        out[ch][x] = amp * (p.trace[rd][x0] * (1 - f) + p.trace[rd][x1] * f);
      }
    }
  }
  return { trace: out, peaks: peaks };
}

// mix alleles: shares w (sum 1), noise sd as a fraction of the median peak height
function mix(p, seg, alleles, noise) {
  var traces = alleles.map(function (a) { return alleleTrace(p, seg, a.edits); });
  var len = Math.max.apply(null, traces.map(function (t) { return t.trace.A.length; }));
  var m = { A: new Float64Array(len), C: new Float64Array(len), G: new Float64Array(len), T: new Float64Array(len) };
  traces.forEach(function (t, k) {
    var w = alleles[k].w * (1 + 0.05 * gauss());   // a little PCR / pipetting jitter
    CH.forEach(function (ch) { var a = t.trace[ch]; for (var x = 0; x < a.length; x++) m[ch][x] += w * a[x]; });
  });
  var hs = p.ploc.slice(40, 240).map(function (pl, i) { return Math.max(p.trace.A[pl], p.trace.C[pl], p.trace.G[pl], p.trace.T[pl]); }).sort(function (a, b) { return a - b; });
  var h = hs[Math.floor(hs.length / 2)] || 1000;
  CH.forEach(function (ch) { for (var x = 0; x < len; x++) m[ch][x] = Math.max(0, m[ch][x] + noise * h * gauss()); });
  // peak positions: a base caller keeps a regular spacing, so follow the dominant allele's peak grid and
  // snap each position to the tallest point of the mixed signal within ±2 samples
  var env = new Float64Array(len);
  for (var x = 0; x < len; x++) env[x] = Math.max(m.A[x], m.C[x], m.G[x], m.T[x]);
  var dom = { peaks: p.ploc.slice() };
  var ploc = dom.peaks.filter(function (pk) { return pk < len - 3; }).map(function (pk, i) {
    if (i < alleles.cutPeak) return pk;
    pk += Math.round(PJIT * gauss());       // base-caller placement error
    var bx = pk, bv = env[pk];
    for (var dx = -2; dx <= 2; dx++) { var y = pk + dx; if (y > 0 && y < len && env[y] > bv) { bv = env[y]; bx = y; } }
    return bx;
  });
  var seq = "", qual = [];
  ploc.forEach(function (pl) {
    var v = CH.map(function (ch) { return m[ch][pl]; }), mx = Math.max.apply(null, v), s = v[0] + v[1] + v[2] + v[3];
    seq += CH[v.indexOf(mx)];
    var pur = s > 0 ? mx / s : 0;
    qual.push(Math.max(2, Math.min(60, Math.round(-10 * Math.log10(Math.max(1e-6, 1 - pur)) + 8))));
  });
  var tr = {}; CH.forEach(function (ch) { tr[ch] = Int16Array.from(m[ch], function (v) { return Math.min(32767, Math.round(v)); }); });
  return { name: "sim", seq: seq, qual: qual, ploc: ploc, trace: tr, order: "GATC" };
}
function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; }

// ---------- scenarios ----------
// typical SpCas9 outcomes (rough shares from Allen et al. 2019 / van Overbeek 2016): +1 and −1 most common
var SIZES = [-1, -1, -1, 1, 1, 1, -2, -2, -3, -4, -5, -6, -7, -8, -9, -10, -12, -14, -16, -18, -20, -24, 2, 3, 4];
function indelAt(cut, size, ctrlSeq) {
  if (size > 0) {
    var ins = size === 1 ? (rnd() < 0.7 ? ctrlSeq[cut - 1] : pick(CH)) : (rnd() < 0.5 ? ctrlSeq.slice(cut - size, cut) : Array.from({ length: size }, function () { return pick(CH); }).join(""));
    return { at: cut, del: 0, ins: ins };
  }
  var k = -size, left = Math.floor(rnd() * (k + 1));
  return { at: cut - left, del: k, ins: "" };
}
function key(e) { return e.map(function (x) { return x.at + ":" + x.del + ":" + x.ins; }).join("|"); }
function scenario(kind, cut, seqC) {
  var al = [];
  if (kind === "pool") {
    var wt = rnd() < 0.15 ? 0 : rnd();
    var n = 1 + Math.floor(rnd() * 5), ws = [], tot = 0;
    for (var i = 0; i < n; i++) { var w = Math.pow(rnd(), 1.5) + 0.02; ws.push(w); tot += w; }
    al.push({ edits: [], w: wt });
    var used = {};
    ws.forEach(function (w) {
      var e; do { e = [indelAt(cut, pick(SIZES), seqC)]; } while (used[key(e)]);
      used[key(e)] = 1; al.push({ edits: e, w: (1 - wt) * w / tot });
    });
  } else if (kind === "low") {          // low editing, 2–15%
    var t = 0.02 + rnd() * 0.13; al.push({ edits: [], w: 1 - t }); al.push({ edits: [indelAt(cut, pick(SIZES), seqC)], w: t });
  } else {                             // clone: diploid
    var a = rnd() < 0.15 ? [] : [indelAt(cut, pick(SIZES), seqC)];
    var hom = rnd() < 0.3;
    var b = hom ? a : (rnd() < 0.25 ? [] : [indelAt(cut, pick(SIZES), seqC)]);
    if (key(a) === key(b)) { al.push({ edits: a, w: 1 }); hom = true; }
    else { al.push({ edits: a, w: 0.5 }); al.push({ edits: b, w: 0.5 }); }
  }
  return al.filter(function (x) { return x.w > 0; });
}
function truth(al) {
  var wt = 0, ko = 0;
  al.forEach(function (a) {
    if (!a.edits.length) { wt += a.w; return; }
    var s = a.edits.reduce(function (z, e) { return z + e.ins.length - e.del; }, 0);
    if (s % 3 !== 0 || Math.abs(s) >= 21) ko += a.w;
  });
  return { indel: 1 - wt, ko: ko };
}

// ---------- run ----------
function run(specs, N, noiseLevels) {
  var rows = [];
  specs.forEach(function (sp) {
    var p = AB.parse(fs.readFileSync(sp.file));
    var ctrl = C.prep(p, path.basename(sp.file));
    if (sp.guide === "auto") {
      // first NGG at least 150 bases into the good part of the read with 150 good bases after it
      for (var at = ctrl.trim.start + 150; at < ctrl.trim.end - 150; at++) if (p.seq[at + 1] === "G" && p.seq[at + 2] === "G" && !/[^ACGT]/.test(p.seq.slice(at - 20, at))) { sp.guide = p.seq.slice(at - 20, at); break; }
      if (sp.guide === "auto") { console.error("no guide site in", sp.file); return; }
    }
    var g = C.findGuide(ctrl.seq, sp.guide, "spcas9");
    if (!g.ok) { console.error("guide not found in", sp.file); return; }
    var seg = segments(p);
    for (var r = 0; r < N; r++) {
      var kind = r % 3 === 0 ? "clone" : r % 3 === 1 ? "pool" : (r % 6 === 2 ? "low" : "pool");
      var al = scenario(kind, g.cut, p.seq);
      var noise = pick(noiseLevels);
      al.cutPeak = g.cut - 5;
      var sim = mix(p, seg, al, noise);
      var ed = C.prep(sim, "sim");
      var res = C.analyze(ctrl, ed, [sp.guide], "spcas9", {});
      var tr = truth(al);
      var row = { ctrl: path.basename(sp.file), kind: kind, noise: noise, true: tr, ok: res.ok };
      if (res.ok) {
        row.est = { indel: res.indel, ko: res.ko, r2: res.r2 };
        row.want = al.map(function (a) { return (a.w * 100).toFixed(1) + "% " + (a.edits.length ? a.edits.map(function (e) { return (e.at - g.cut) + "/-" + e.del + "/+" + e.ins; }).join(",") : "WT"); });
        row.got = res.alleles.slice(0, 8).map(function (a) { return (a.frac * 100).toFixed(1) + "% " + a.label + (a.cand.edits[0] ? "@" + (a.cand.edits[0].at - g.cut) : ""); });
        // allele-level: share given to each true allele (match by sequence over the fitted window)
        row.alleleErr = al.map(function (a) {
          var am = C.alleleMap(res.ctrl.seq, a.edits, res.rows[0], res.rows[1] - res.rows[0]).base.join("");
          var got = res.alleles.filter(function (x) { return x.cand.seqKey === am; }).reduce(function (s, x) { return s + x.frac; }, 0);
          return { w: a.w, got: got };
        });
        if (kind === "clone") {
          var expect = al.length === 1 ? (al[0].edits.length ? "hom" : "wt") : "het";
          var ccalls = res.clone.calls;
          // a clone call is right if it is clonal and found the same allele sizes (positions of a same-size
          // indel a base apart are not told apart reliably and are not scored)
          function sz(e) { return e.reduce(function (z, x) { return z + x.ins.length - x.del; }, 0); }
          var want = al.length === 1 ? [sz(al[0].edits), sz(al[0].edits)] : al.map(function (a) { return sz(a.edits); });
          var have = []; ccalls.forEach(function (c) { for (var z = 0; z < c.n; z++) have.push(c.type === "wt" ? 0 : c.size); });
          row.cloneOk = res.clone.clonal && have.slice().sort().join() === want.slice().sort().join();
          row.cloneVerdict = res.clone.verdict + " [" + res.clone.calls.map(function (c) { return c.label + "x" + c.n; }).join(",") + "] r2c " + res.clone.r2.toFixed(3); row.expect = expect;
        }
      } else row.err = res.err + " " + res.msg;
      rows.push(row);
    }
  });
  return rows;
}
function report(rows) {
  var ok = rows.filter(function (r) { return r.ok; });
  function rmse(a) { return Math.sqrt(a.reduce(function (s, v) { return s + v * v; }, 0) / Math.max(1, a.length)); }
  function mae(a) { return a.reduce(function (s, v) { return s + Math.abs(v); }, 0) / Math.max(1, a.length); }
  var e = ok.map(function (r) { return (r.est.indel - r.true.indel) * 100; });
  var k = ok.map(function (r) { return (r.est.ko - r.true.ko) * 100; });
  var al = []; ok.forEach(function (r) { r.alleleErr.forEach(function (a) { al.push((a.got - a.w) * 100); }); });
  var clones = ok.filter(function (r) { return r.kind === "clone"; });
  var out = {
    runs: rows.length, failed: rows.length - ok.length,
    indel: { rmse: rmse(e), mae: mae(e), within5: e.filter(function (v) { return Math.abs(v) <= 5; }).length / Math.max(1, e.length), bias: e.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, e.length) },
    ko: { rmse: rmse(k), mae: mae(k) },
    allele: { rmse: rmse(al), mae: mae(al), n: al.length },
    clone: { n: clones.length, correct: clones.filter(function (r) { return r.cloneOk; }).length },
    r2: { median: median(ok.map(function (r) { return r.est.r2; })) }
  };
  ["pool", "low", "clone"].forEach(function (kd) {
    var s = ok.filter(function (r) { return r.kind === kd; }).map(function (r) { return (r.est.indel - r.true.indel) * 100; });
    out["indel_" + kd] = { n: s.length, rmse: rmse(s), mae: mae(s) };
  });
  return out;
}

if (require.main === module) {
  var args = process.argv.slice(2), N = 60, json = null, specs = [];
  for (var i = 0; i < args.length; i++) {
    if (args[i] === "--n") N = +args[++i];
    else if (args[i] === "--seed") seed = +args[++i];
    else if (args[i] === "--json") json = args[++i];
    else { var s = args[i].split(":"); specs.push({ file: s[0], guide: s[1] }); }
  }
  var rows = run(specs, N, [0.01, 0.03, 0.06]);
  var rep = report(rows);
  console.log(JSON.stringify(rep, null, 1));
  rows.filter(function (r) { return !r.ok; }).slice(0, 5).forEach(function (r) { console.log("FAILED", r.ctrl, r.kind, r.err); });
  rows.filter(function (r) { return r.ok && Math.abs(r.est.indel - r.true.indel) > 0.1; }).slice(0, 8).forEach(function (r) { console.log("OFF", r.ctrl, r.kind, r.noise, "true", (r.true.indel * 100).toFixed(1), "est", (r.est.indel * 100).toFixed(1), "r2", r.est.r2.toFixed(3)); console.log("   want", r.want.join(" | ")); console.log("   got ", r.got.join(" | ")); });
  if (process.env.CLONEFAIL) rows.filter(function (r) { return r.kind === "clone" && !r.cloneOk; }).forEach(function (r) { console.log("CLONE", r.ctrl, r.noise, r.cloneVerdict, "r2", r.est.r2.toFixed(3)); console.log("   want", r.want.join(" | ")); console.log("   got ", r.got.join(" | ")); });
  if (json) fs.writeFileSync(json, JSON.stringify({ report: rep, rows: rows }, null, 1));
}
module.exports = { run: run, report: report, mix: mix, segments: segments, setSeed: function (s) { seed = s; }, setJitter: function (a, b) { JITTER = a; PJIT = b; } };
