// Writes the simulated example for 11.2 CRISPR Edit Analyzer (tools/crispr-edit/examples/).
// Not real sequencing runs. A made-up 760 bp amplicon (seeded random sequence, ~50% GC, no runs over 4)
// with an SpCas9 site; a control read with Gaussian peaks and a typical 3730 quality profile; then edited
// samples mixed from allele traces with scripts/crispr-sim-eval.js (the same simulator the accuracy check uses):
//   pool.ab1      edited cell pool: WT 20%, −1 34%, +1 T 18%, −7 12%, −2 8%, +2 dup 8%
//   clone-01.ab1  homozygous −1
//   clone-02.ab1  −1 / +1 T (compound heterozygous)
//   clone-03.ab1  WT / −7 (heterozygous)
//   clone-04.ab1  WT / −3 / −10 / +1 (not clonal: two cells picked)
//   clone-05.ab1  wild type
// Run from the repo root:  node scripts/make-crispr-examples.js     → also checks every file reads back.
"use strict";
var fs = require("fs"), path = require("path");
var AB = require("../tools/sanger-verify/abif.js");
require("../tools/sanger-verify/sanger-core.js");
var C = require("../tools/crispr-edit/crispr-core.js");
var SIM = require("./crispr-sim-eval.js");
var EX = path.join(__dirname, "..", "tools", "crispr-edit", "examples");
fs.mkdirSync(EX, { recursive: true });

var seed = 2026;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rint(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function gauss() { var u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ---------- amplicon ----------
var GUIDE = "GACCTTCGTCAGCAAGCTGA", PAM = "TGG";
var seq = "";
while (seq.length < 760) {
  var b = "ACGT"[Math.floor(rnd() * 4)];
  if (seq.length >= 4 && seq.slice(-4) === b + b + b + b) continue;
  seq += b;
}
var SITE = 290;                           // guide starts here (0-based) in the amplicon; the read starts at 40
seq = seq.slice(0, SITE) + GUIDE + PAM + seq.slice(SITE + 23);
// no second copy of the guide or its reverse complement
if (seq.indexOf(GUIDE, SITE + 1) >= 0 || seq.indexOf(C.cleanGuide(require("../tools/sanger-verify/sanger-core.js").rc(GUIDE))) >= 0) throw new Error("guide repeat");

// ---------- control read: peaks + qualities ----------
function controlRead(name, start, n, goodEnd) {
  var calls = seq.slice(start, start + n).split(""), q = [];
  for (var i = 0; i < n; i++) {
    var v = i < 10 ? rint(4, 12) : i < 28 ? 12 + (i - 10) * 2 + rint(-2, 3) : i < goodEnd ? (rnd() > 0.04 ? rint(42, 59) : rint(28, 40)) : Math.max(3, Math.round(45 - (i - goodEnd) * 0.4) + rint(-5, 3));
    q.push(Math.max(2, Math.min(60, v)));
  }
  var spacing = 11.5, total = Math.round(30 + n * spacing + 40), ch = { A: new Float64Array(total), C: new Float64Array(total), G: new Float64Array(total), T: new Float64Array(total) };
  var ploc = [], x = 24;
  for (i = 0; i < n; i++) {
    x += spacing + (rnd() * 2.4 - 1.2);
    var p = Math.round(x); ploc.push(p);
    var fade = i < goodEnd ? 1 : Math.max(0.08, 1 - (i - goodEnd) / 160);
    var h = (550 + rnd() * 850) * fade * (i < 15 ? 0.6 : 1), sig = 2.5 + 1.6 * i / n;
    var peaks = {}; peaks[calls[i]] = h;
    "ACGT".split("").forEach(function (c) { if (c !== calls[i]) peaks[c] = h * (q[i] < 20 ? 0.15 + rnd() * 0.35 : rnd() * 0.06); });
    Object.keys(peaks).forEach(function (c) { for (var t = Math.max(0, p - 12); t < Math.min(total, p + 13); t++) ch[c][t] += peaks[c] * Math.exp(-0.5 * Math.pow((t - p) / sig, 2)); });
  }
  var tr = {}; "ACGT".split("").forEach(function (c) { tr[c] = Int16Array.from(ch[c], function (v) { return Math.max(0, Math.min(32000, Math.round(v + rnd() * 12))); }); });
  return { name: name, seq: calls.join(""), qual: q, ploc: ploc, trace: tr };
}

// ---------- ABIF writer (same layout as scripts/make-sanger-examples.py) ----------
function abif(read) {
  var order = "GATC", entries = [];
  function add(tag, num, type, esize, data) { entries.push({ tag: tag, num: num, type: type, esize: esize, n: Math.floor(data.length / esize), data: data }); }
  function be16(arr) { var b = Buffer.alloc(arr.length * 2); for (var i = 0; i < arr.length; i++) b.writeInt16BE(Math.max(-32768, Math.min(32767, arr[i])), i * 2); return b; }
  var sb = Buffer.from(read.seq, "latin1"), qb = Buffer.from(read.qual), pl = be16(read.ploc);
  add("PBAS", 1, 2, 1, sb); add("PBAS", 2, 2, 1, sb); add("PCON", 1, 2, 1, qb); add("PCON", 2, 2, 1, qb);
  add("PLOC", 1, 4, 2, pl); add("PLOC", 2, 4, 2, pl);
  for (var k = 0; k < 4; k++) add("DATA", 9 + k, 4, 2, be16(read.trace[order[k]]));
  add("FWO_", 1, 2, 1, Buffer.from(order));
  var nm = Buffer.from(read.name); add("SMPL", 1, 18, 1, Buffer.concat([Buffer.from([nm.length]), nm]));
  add("MODL", 1, 2, 1, Buffer.from("3730"));
  var sv = Buffer.from("labmate.tools simulated read"); add("SVER", 1, 18, 1, Buffer.concat([Buffer.from([sv.length]), sv]));
  var body = [Buffer.alloc(128)], len = 128, dir = [];
  entries.forEach(function (e) {
    var off;
    if (e.data.length <= 4) { var t = Buffer.alloc(4); e.data.copy(t); off = t.readInt32BE(0); }
    else { off = len; body.push(e.data); len += e.data.length; }
    var d = Buffer.alloc(28); d.write(e.tag, 0, "latin1"); d.writeInt32BE(e.num, 4); d.writeInt16BE(e.type, 8); d.writeInt16BE(e.esize, 10); d.writeInt32BE(e.n, 12); d.writeInt32BE(e.data.length, 16); d.writeInt32BE(off, 20);
    dir.push(d);
  });
  var dirOff = len; body = Buffer.concat(body.concat(dir));
  var h = Buffer.alloc(34); h.write("ABIF", 0); h.writeInt16BE(101, 4); h.write("tdir", 6); h.writeInt32BE(1, 10); h.writeInt16BE(1023, 14); h.writeInt16BE(28, 16); h.writeInt32BE(dir.length, 18); h.writeInt32BE(dir.length * 28, 22); h.writeInt32BE(dirOff, 26);
  h.copy(body, 0);
  return body;
}

// ---------- samples ----------
var START = 40;                                       // first amplicon base read by the forward primer
var ctrlRead = controlRead("control", START, 680, 600);
fs.writeFileSync(path.join(EX, "control.ab1"), abif(ctrlRead));
var parsed = AB.parse(fs.readFileSync(path.join(EX, "control.ab1")));
var ctrl = C.prep(parsed, "control.ab1");
var g = C.findGuide(ctrl.seq, GUIDE, "spcas9");
if (!g.ok || !g.pamOk) throw new Error("guide not found in the control read");
var cut = g.cut;
function del(left, k) { return [{ at: cut - left, del: k, ins: "" }]; }
function ins(s) { return [{ at: cut, del: 0, ins: s }]; }
var WT = [];
var SAMPLES = [
  ["pool", [[0.20, WT], [0.34, del(0, 1)], [0.18, ins("T")], [0.12, del(3, 7)], [0.08, del(1, 2)], [0.08, ins(seq.slice(START + cut - 2, START + cut))]]],
  ["clone-01", [[1, del(0, 1)]]],
  ["clone-02", [[0.5, del(0, 1)], [0.5, ins("T")]]],
  ["clone-03", [[0.5, WT], [0.5, del(3, 7)]]],
  ["clone-04", [[0.25, WT], [0.25, del(1, 3)], [0.35, del(4, 10)], [0.15, ins("A")]]],
  ["clone-05", [[1, WT]]]
];
SIM.setSeed(77);
var segs = SIM.segments(parsed);
SAMPLES.forEach(function (s) {
  var al = s[1].map(function (x) { return { w: x[0], edits: x[1] }; }); al.cutPeak = cut - 5;
  var m = SIM.mix(parsed, segs, al, 0.012);
  m.name = s[0];
  var file = path.join(EX, s[0] + ".ab1");
  fs.writeFileSync(file, abif({ name: s[0], seq: m.seq, qual: m.qual, ploc: m.ploc, trace: m.trace }));
  var back = AB.parse(fs.readFileSync(file));
  if (back.seq !== m.seq) throw new Error("read-back " + s[0]);
  var res = C.analyze(ctrl, C.prep(back, s[0]), [GUIDE], "spcas9", {});
  console.log(s[0].padEnd(9), res.ok ? "indel " + (res.indel * 100).toFixed(1) + "%  KO " + (res.ko * 100).toFixed(1) + "%  R² " + res.r2.toFixed(3) + "  " + res.clone.verdict + "  [" + res.alleles.slice(0, 5).map(function (a) { return a.label + " " + (a.frac * 100).toFixed(0); }).join(", ") + "]" : res.msg);
});
console.log("guide", GUIDE, "PAM", PAM, "cut after control base", cut, "· wrote", SAMPLES.length + 1, "files to", path.relative(process.cwd(), EX));
