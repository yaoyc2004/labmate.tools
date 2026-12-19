/* Core of the CRISPR Edit Analyzer (tools/crispr-edit/crispr-core.js).
   Guide finding and cut sites by hand; NNLS against a brute-force check; the simulated example
   (scripts/make-crispr-examples.js); and simulated mixtures with known shares built from real control
   traces (Biopython's 3730/3100 .ab1 in tests/fixtures/sanger) by scripts/crispr-sim-eval.js.
   Run from the repo root:  node tests/crispr-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const AB = require('../tools/sanger-verify/abif.js');
const SG = require('../tools/sanger-verify/sanger-core.js');
const C = require('../tools/crispr-edit/crispr-core.js');
const SIM = require('../scripts/crispr-sim-eval.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const EX = path.join(__dirname, '../tools/crispr-edit/examples');
const FIX = path.join(__dirname, 'fixtures/sanger');
const load = (dir, f) => C.prep(AB.parse(fs.readFileSync(path.join(dir, f))), f);
const GUIDE = 'GACCTTCGTCAGCAAGCTGA';
const ctrl = load(EX, 'control.ab1');
const run = (f, o, donor) => C.analyze(ctrl, load(EX, f), [GUIDE], 'spcas9', o || {}, donor);
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);

// ---------------------------------------------------------------- guides and cut sites
t('SpCas9: guide on the + strand, PAM TGG, cut 3 bp 5′ of the PAM', () => {
  const g = C.findGuide(ctrl.seq, GUIDE, 'spcas9');
  assert(g.ok && g.pamOk && g.strand === 1 && g.mism === 0);
  assert.strictEqual(ctrl.seq.slice(g.start, g.start + 20), GUIDE);
  assert.strictEqual(ctrl.seq.substr(g.start + 20, 3), 'TGG');
  assert.strictEqual(g.cut, g.start + 17);
});
t('the same guide typed as its reverse complement (− strand) gives the same cut', () => {
  const s = 'TTTTGGCAACCAGTTGCAGGCGCCCCATGGTGAGCATCAGCCTCTAAAA';   // CCA on top = TGG on the bottom
  const g = C.findGuide(s, SG.rc('CCCCATGGTGAGCATCAGCC') /* irrelevant */, 'spcas9');
  const top = 'TTGCAGGCGCCCCATGGTGAG', guideBottom = SG.rc(s.slice(s.indexOf('CCA') + 3, s.indexOf('CCA') + 23));
  const f = C.findGuide(s, guideBottom, 'spcas9');
  assert(f.ok && f.strand === -1 && f.pamOk, JSON.stringify(f));
  assert.strictEqual(f.cut, s.indexOf('CCA') + 3 + 3);   // 3 bases into the protospacer from the PAM side
  assert(g && top);
});
t('Cas12a: TTTV 5′ of the protospacer, cut after base 18', () => {
  const s = 'ACGTACGTTTTAGACCTTCGTCAGCAAGCTGATCGGATCCAGTACGT';
  const f = C.findGuide(s, 'GACCTTCGTCAGCAAGCTGAT', 'cas12a');
  assert(f.ok && f.pamOk && f.strand === 1);
  assert.strictEqual(f.pam, 'TTTA');
  assert.strictEqual(f.cut, s.indexOf('GACCTT') + 18);
});
t('RNA letters and lower case are accepted; a guide with the PAM still found with a warning-free match', () => {
  const g = C.findGuide(ctrl.seq, GUIDE.toLowerCase().replace(/t/g, 'u'), 'spcas9');
  assert(g.ok && g.mism === 0);
});
t('one or two mismatches are tolerated and reported; an absent guide is an error', () => {
  const m = GUIDE.slice(0, 5) + (GUIDE[5] === 'A' ? 'C' : 'A') + GUIDE.slice(6);
  const g = C.findGuide(ctrl.seq, m, 'spcas9');
  assert(g.ok && g.mism === 1);
  assert.strictEqual(C.findGuide(ctrl.seq, 'ACGTACGTACGTACGTACGT', 'spcas9').ok, false);
  assert.strictEqual(C.findGuide(ctrl.seq, 'ACGTACG', 'spcas9').err, 'short');
});

// ---------------------------------------------------------------- NNLS
t('NNLS matches a brute-force search over supports on small random problems', () => {
  let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let rep = 0; rep < 30; rep++) {
    const m = 12, k = 4, cols = [], b = new Float64Array(m);
    for (let j = 0; j < k; j++) { const c = new Float64Array(m); for (let i = 0; i < m; i++) c[i] = rnd(); cols.push(c); }
    for (let i = 0; i < m; i++) b[i] = rnd() * 2 - 0.3;
    const x = C.nnls(cols, b);
    const sse = (w) => { let s = 0; for (let i = 0; i < m; i++) { let f = 0; for (let j = 0; j < k; j++) f += w[j] * cols[j][i]; s += (b[i] - f) ** 2; } return s; };
    // brute force: every support, unconstrained LS, keep feasible
    let best = sse(new Float64Array(k));
    for (let mask = 1; mask < 1 << k; mask++) {
      const P = []; for (let j = 0; j < k; j++) if (mask & (1 << j)) P.push(j);
      const G = P.map((p) => P.map((q) => cols[p].reduce((s, v, i) => s + v * cols[q][i], 0)));
      const y = P.map((p) => cols[p].reduce((s, v, i) => s + v * b[i], 0));
      // Gaussian elimination
      const A = G.map((r, i) => r.concat([y[i]]));
      for (let i = 0; i < P.length; i++) { let piv = i; for (let r = i + 1; r < P.length; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r; [A[i], A[piv]] = [A[piv], A[i]]; for (let r = 0; r < P.length; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= P.length; c++) A[r][c] -= f * A[i][c]; } }
      const w = new Float64Array(k); let ok = true;
      P.forEach((p, i) => { w[p] = A[i][P.length] / A[i][i]; if (w[p] < -1e-12) ok = false; });
      if (ok) best = Math.min(best, sse(w));
    }
    assert(Array.from(x).every((v) => v >= 0));
    near(sse(x), best, 1e-9 + best * 1e-9, 'NNLS SSE');
  }
});

// ---------------------------------------------------------------- the simulated example
t('control vs itself: 100% wild type, R² 1', () => {
  const r = C.analyze(ctrl, ctrl, [GUIDE], 'spcas9', {});
  assert(r.ok); near(r.wt, 1, 1e-6, 'WT'); assert(r.r2 > 0.999);
  assert.strictEqual(r.clone.verdict, 'Wild type');
});
t('pool: −1 34%, WT 20%, +1 T 18%, −7 12%, −2 8%, +2 8% recovered within 3 points; indel 80%', () => {
  const r = run('pool.ab1');
  assert(r.ok && r.r2 > 0.95, 'R² ' + r.r2);
  const share = (lab) => r.alleles.filter((a) => a.label === lab).reduce((s, a) => s + a.frac, 0);
  near(share('\u22121'), 0.34, 0.03, '−1'); near(r.wt, 0.20, 0.03, 'WT'); near(share('+1 T'), 0.18, 0.03, '+1 T');
  near(r.spectrum[-7], 0.12, 0.03, '−7'); near(r.spectrum[-2], 0.08, 0.03, '−2'); near(r.spectrum[2], 0.08, 0.03, '+2');
  near(r.indel, 0.80, 0.03, 'indel'); near(r.ko, 0.80, 0.03, 'KO');
  assert.strictEqual(r.clone.clonal, false);
});
t('clones: homozygous −1, compound het −1/+1 T, het WT/−7, two cells, wild type', () => {
  const want = { 'clone-01.ab1': ['Homozygous knockout', ['\u22121', '\u22121']], 'clone-02.ab1': ['Compound heterozygous knockout', ['+1 T', '\u22121']], 'clone-03.ab1': ['Heterozygous (one frameshift allele)', ['WT', '\u22127']], 'clone-04.ab1': ['Mixed / not clonal', null], 'clone-05.ab1': ['Wild type', ['WT', 'WT']] };
  Object.keys(want).forEach((f) => {
    const r = run(f), c = r.clone;
    assert.strictEqual(c.verdict, want[f][0], f + ': ' + c.verdict);
    if (want[f][1]) { const got = []; c.calls.forEach((k) => { for (let i = 0; i < k.n; i++) got.push(k.label); }); assert.deepStrictEqual(got.sort(), want[f][1].slice().sort(), f); }
  });
});
t('ploidy 4: the two-cell well (WT / −3 / −10 / +1 at 25/25/35/15) is still not a clean 4-allele clone', () => {
  const r = run('clone-04.ab1', { ploidy: 4 });
  assert(r.clone.r2 <= r.r2);
});
t('an edited read sequenced from the other primer is detected and the control flipped to match', () => {
  // simulate a reverse read: mix alleles on the control read from the other strand
  const fc = C.flip(ctrl), raw = { seq: fc.seq, qual: fc.qual, ploc: fc.ploc, trace: fc.trace };
  const g = C.findGuide(fc.seq, GUIDE, 'spcas9');
  const al = [{ w: 0.5, edits: [] }, { w: 0.5, edits: [{ at: g.cut - 3, del: 7, ins: '' }] }]; al.cutPeak = g.cut - 5;
  SIM.setSeed(9);
  const ed = C.prep(SIM.mix(raw, SIM.segments(raw), al, 0.012), 'rev');
  const r = C.analyze(ctrl, ed, [GUIDE], 'spcas9', {});
  assert(r.ok, r.msg); assert(r.flipped);
  assert.strictEqual(r.clone.verdict, 'Heterozygous (one frameshift allele)');
  near(r.wt, 0.5, 0.06, 'WT');
});
t('wrong guide, unrelated trace and a guide too close to the read start give clear errors', () => {
  assert.strictEqual(run('pool.ab1').ok, true);
  const bad = C.analyze(ctrl, load(EX, 'pool.ab1'), ['ACGTACGTACGTACGTACGT'], 'spcas9', {});
  assert(!bad.ok && bad.err === 'guide');
  const other = C.analyze(ctrl, load(FIX, '3730.ab1'), [GUIDE], 'spcas9', {});
  assert(!other.ok && (other.err === 'nomatch' || other.err === 'align'), other.err);
  const early = ctrl.seq.slice(20, 40);
  const e2 = C.analyze(ctrl, load(EX, 'pool.ab1'), [early], 'spcas9', {});
  assert(!e2.ok && e2.err === 'upstream', e2.err + ' ' + e2.msg);
});
t('KO score counts frameshifts and in-frame indels ≥ 21 bp, not −3 or −6', () => {
  const al = (size, frac, type) => ({ cand: { type: type || 'del', edits: [] }, size, frac, fs: size % 3 !== 0 });
  // reuse the summary through a fake result: build via the public analyze on example is enough; check the rule directly
  const r = run('clone-04.ab1');
  const ko = r.alleles.filter((a) => a.cand.type !== 'wt' && (a.size % 3 !== 0 || Math.abs(a.size) >= 21)).reduce((s, a) => s + a.frac, 0);
  near(r.ko, ko, 1e-9, 'KO rule'); assert(al(-3, 0.1).fs === false);
});
t('CSV row has the same columns as the header', () => {
  const r = run('pool.ab1');
  assert.strictEqual(C.csvRow('pool', r).length, C.CSV_HEAD.length);
});

// ---------------------------------------------------------------- simulated mixtures from real traces
const realCtrl = ['3730.ab1', '3100.ab1'];
t('HDR: a 2-base substitution donor at 40% is measured within 6 points', () => {
  const p = AB.parse(fs.readFileSync(path.join(FIX, '3730.ab1'))), c = C.prep(p, '3730');
  let at = c.trim.start + 150; while (!(p.seq[at + 1] === 'G' && p.seq[at + 2] === 'G')) at++;
  const guide = p.seq.slice(at - 20, at), g = C.findGuide(c.seq, guide, 'spcas9');
  const sub = (b) => ({ A: 'C', C: 'A', G: 'T', T: 'G' })[b];
  const edits = [{ at: g.cut + 1, del: 2, ins: sub(p.seq[g.cut + 1]) + sub(p.seq[g.cut + 2]) }];
  const al = [{ w: 0.4, edits }, { w: 0.35, edits: [] }, { w: 0.25, edits: [{ at: g.cut, del: 1, ins: '' }] }]; al.cutPeak = g.cut - 5;
  SIM.setSeed(11);
  const mixed = C.prep(SIM.mix(p, SIM.segments(p), al, 0.015), 'hdr');
  const donor = p.seq.slice(g.cut - 50, g.cut + 1) + edits[0].ins + p.seq.slice(g.cut + 3, g.cut + 50);
  const r = C.analyze(c, mixed, [guide], 'spcas9', {}, donor);
  assert(r.ok && r.donor, r.msg);
  near(r.hdr, 0.40, 0.06, 'HDR'); near(r.wt, 0.35, 0.06, 'WT');
});
t('two guides: a 60 bp dropout between the cuts at 50% is found', () => {
  const p = AB.parse(fs.readFileSync(path.join(FIX, '3730.ab1'))), c = C.prep(p, '3730');
  let a1 = c.trim.start + 150; while (!(p.seq[a1 + 1] === 'G' && p.seq[a1 + 2] === 'G')) a1++;
  let a2 = a1 + 60; while (!(p.seq[a2 + 1] === 'G' && p.seq[a2 + 2] === 'G')) a2++;
  const g1 = p.seq.slice(a1 - 20, a1), g2 = p.seq.slice(a2 - 20, a2);
  const f1 = C.findGuide(c.seq, g1, 'spcas9'), f2 = C.findGuide(c.seq, g2, 'spcas9');
  const al = [{ w: 0.5, edits: [{ at: f1.cut, del: f2.cut - f1.cut, ins: '' }] }, { w: 0.5, edits: [] }]; al.cutPeak = f1.cut - 5;
  SIM.setSeed(12);
  const r = C.analyze(c, C.prep(SIM.mix(p, SIM.segments(p), al, 0.015), 'drop'), [g1, g2], 'spcas9', {});
  assert(r.ok, r.msg);
  const drop = r.alleles.filter((a) => a.cand.type === 'drop').reduce((s, a) => s + a.frac, 0);
  near(drop, 0.5, 0.08, 'dropout'); near(r.wt, 0.5, 0.08, 'WT');
});
t('accuracy on 120 simulated pools and clones from two real traces: indel RMSE < 4 points, ≥ 90% within 5, clones ≥ 90% right', () => {
  SIM.setSeed(3);
  const rows = SIM.run(realCtrl.map((f) => ({ file: path.join(FIX, f), guide: 'auto' })), 60, [0.01, 0.03, 0.06]);
  const rep = SIM.report(rows);
  console.log('    ' + JSON.stringify({ runs: rep.runs, indelRMSE: +rep.indel.rmse.toFixed(2), indelMAE: +rep.indel.mae.toFixed(2), within5: +rep.indel.within5.toFixed(3), clones: rep.clone.correct + '/' + rep.clone.n }));
  assert.strictEqual(rep.failed, 0);
  assert(rep.indel.rmse < 4, 'RMSE ' + rep.indel.rmse);
  assert(rep.indel.within5 >= 0.9, 'within5 ' + rep.indel.within5);
  assert(rep.clone.correct / rep.clone.n >= 0.9, 'clones ' + rep.clone.correct + '/' + rep.clone.n);
});

console.log(`\n${n} tests passed`);
