/* Core maths of the Dual-Luciferase Reporter Analyzer (tools/luciferase/dlr-core.js).
   Statistics, the robust slope and the worked example are checked against NumPy / SciPy / statsmodels
   (tests/fixtures/luciferase/reference.json, written by tests/luciferase_reference.py).
   Run from the repo root:  node tests/luciferase-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const E = require('../tools/elisa/elisa-core.js');
global.LME = E;
const D = require('../tools/luciferase/dlr-core.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, rel, what) => assert(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-12), `${what}: ${a} vs ${b}`);
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/luciferase/reference.json'), 'utf8'));

ref.tests.forEach((c, i) => {
  t(`tests match SciPy/statsmodels, case ${i + 1} (k = ${c.groups.length}, n = ${c.groups[0].length})`, () => {
    const [a, b] = c.groups;
    near(D.welch(a, b).p, c.welch, 1e-6, 'Welch');
    near(D.tOne(a.map((v, j) => v - b[j])).p, c.paired, 1e-6, 'paired');
    near(D.mannWhitney(a, b).p, c.mw, 1e-9, 'Mann–Whitney');
    near(D.wilcoxon(a.map((v, j) => v - b[j])).p, c.wilcoxon, 1e-9, 'Wilcoxon');
    const w = D.welchAnova(c.groups);
    near(w.F, c.welchAnova[0], 1e-6, 'Welch ANOVA F'); near(w.df2, c.welchAnova[2], 1e-6, 'Welch ANOVA df2'); near(w.p, c.welchAnova[3], 1e-5, 'Welch ANOVA p');
    near(D.kruskal(c.groups).p, c.kruskal, 1e-6, 'Kruskal–Wallis');
    if (c.friedman != null) near(D.friedman(c.groups[0].map((_, j) => c.groups.map((g) => g[j]))).p, c.friedman, 1e-6, 'Friedman');
    const rm = D.rmAnova(c.groups[0].map((_, j) => c.groups.map((g) => g[j])));
    near(rm.F, c.rmAnova[0], 1e-6, 'RM ANOVA F'); near(rm.p, c.rmAnova[3], 1e-5, 'RM ANOVA p');
    D.holm(c.holmIn).forEach((p, j) => near(p, c.holm[j], 1e-9, 'Holm'));
  });
});
t('Mann–Whitney with ties: normal approximation with continuity, as SciPy', () => {
  near(D.mannWhitney(ref.mwTies.a, ref.mwTies.b).p, ref.mwTies.p, 1e-6, 'MW ties');
});
t('chi-square tail and t quantiles', () => {
  ref.chi2.forEach(([x, k, p]) => near(D.pChi2(x, k), p, 1e-7, `chi2(${x}, ${k})`));
  ref.tq.forEach(([df, q]) => near(D.qT(0.05, df), q, 1e-6, `t(${df})`));
});
t('robust slope matches the reference implementation and resists one bad well', () => {
  ref.reiv.forEach((c, i) => {
    const f = D.reiv(c.F, c.R);
    near(f.slope, c.slope, 2e-4, `REIV case ${i + 1}`);
    if (i >= 2) assert(Math.abs(f.slope / c.true - 1) < Math.abs(c.meanRatio / c.true - 1), `case ${i + 1}: slope ${f.slope} should beat mean ratio ${c.meanRatio} (true ${c.true})`);
  });
  assert.strictEqual(D.reiv([1, 2], [1, 2]), null);
});

// ---- the example plate end to end
const txt = fs.readFileSync(path.join(__dirname, '../tools/luciferase/example-dual-luciferase.txt'), 'utf8');
const parsed = E.readText(txt);
const exWells = () => { const w = {}; for (let g = 0; g < 5; g++) for (let c = 1; c <= 9; c++) w['ABCDE'[g] + c] = { t: 'grp', g: 'G' + (g + 1), b: String(Math.ceil(c / 3)) }; for (let c = 1; c <= 9; c++) w['F' + c] = { t: 'blk' }; return w; };
const groups = { G1: { name: 'WT veh' }, G2: { name: 'ARE veh' }, G3: { name: 'WT ag' }, G4: { name: 'ARE ag' }, G5: { name: 'Empty' } };
const run = (set, ex, plateOver) => D.analyse({ plates: [Object.assign({ F: parsed.plates[0].od, R: parsed.plates[1].od, Fsat: parsed.plates[0].sat, Rsat: parsed.plates[1].sat, wells: exWells(), ex: ex || {} }, plateOver || {})], groups, order: Object.keys(groups), set: Object.assign({ ctrl: 'G1', method: 'ratio', bg: 'blank', test: 'auto', cmp: 'ctrl' }, set || {}) });

t('example file: two reads, Firefly first, Renilla second', () => {
  assert.strictEqual(parsed.plates.length, 2);
  assert.deepStrictEqual(D.guessPair(parsed.plates.map((p) => p.label)), { f: 0, r: 1 });
  assert.deepStrictEqual(D.guessPair(['Renilla', 'Firefly']), { f: 1, r: 0 });
  assert.deepStrictEqual(D.guessPair(['Luminescence 1', 'Luminescence 2']), { f: 0, r: 1 });
  assert.deepStrictEqual(D.guessPair(['RLU']), { f: 0, r: -1 });
});
t('example: background, per-experiment ratios, fold changes, CI and paired tests match NumPy/SciPy', () => {
  const res = run(); const X = ref.example;
  near(res.plates[0].bgF, X.bgF, 1e-12, 'bgF'); near(res.plates[0].bgR, X.bgR, 1e-12, 'bgR');
  res.units.forEach((U) => { const g = +U.g.slice(1) - 1, e = +U.exp - 1; near(U.value, X.unit[g][e], 1e-10, 'unit ' + U.g + '/' + U.exp); near(U.fc, X.fc[g][e], 1e-10, 'fc'); });
  res.groups.forEach((G, g) => { near(G.geo, X.geo[g], 1e-10, 'geo ' + G.id); if (g) { near(G.ci[0], X.ci[g][0], 1e-6, 'ci lo'); near(G.ci[1], X.ci[g][1], 1e-6, 'ci hi'); } near(G.renRel, X.renRel[g], 1e-10, 'renRel'); });
  assert.strictEqual(res.tests.kind, 'rmAnova'); assert.strictEqual(res.tests.design, 'paired');
  near(res.tests.omnibus.p, X.rmAnovaP, 1e-5, 'RM ANOVA');
  res.tests.pairs.forEach((q, i) => { near(q.p, X.p[i], 1e-6, 'p ' + q.a); near(q.pAdj, X.pHolm[i], 1e-6, 'Holm ' + q.a); });
});
t('example flags: B5 Renilla near background + outlier, C8 outlier, agonist groups Renilla shift, nothing else', () => {
  const res = run();
  const fl = Object.fromEntries(res.wells.filter((W) => W.flags.length).map((W) => [W.well, W.flags.slice().sort().join('+')]));
  assert.deepStrictEqual(fl, { B5: 'outlier+renbg', C8: 'outlier' });
  const gf = Object.fromEntries(res.groups.map((G) => [G.id, G.flags.slice().sort().join(',')]));
  assert.deepStrictEqual(gf, { G1: '', G2: 'outlier,renlow,techcv', G3: 'outlier,renshift,techcv', G4: 'renshift', G5: '' });
  assert.deepStrictEqual(res.flags, []);
});
t('excluding B5 tightens the mutant fold change and makes it significant', () => {
  const a = run(), b = run({}, { B5: 1 });
  const ga = a.groups[1], gb = b.groups[1];
  console.log("   CI width", (ga.ci[1] / ga.ci[0]).toFixed(2), "→", (gb.ci[1] / gb.ci[0]).toFixed(2), " p", a.tests.pairs[0].pAdj.toFixed(4), "→", b.tests.pairs[0].pAdj.toFixed(4));
  assert(gb.ci[1] / gb.ci[0] < ga.ci[1] / ga.ci[0]);
  assert(b.tests.pairs[0].pAdj < 0.05 && a.tests.pairs[0].pAdj > 0.05, `${a.tests.pairs[0].pAdj} → ${b.tests.pairs[0].pAdj}`);
  assert(!gb.flags.includes('renlow') && !gb.flags.includes('outlier'));
});
t('no background subtraction changes the ratios; missing mock wells are reported', () => {
  const a = run({ bg: 'none' });
  assert.strictEqual(a.plates[0].bgF, null);
  const w = exWells(); for (let c = 1; c <= 9; c++) delete w['F' + c];
  const b = run({}, {}, { wells: w });
  assert(b.flags.includes('noblank'));
});
t('one experiment: no independent n → flagged; WELLS mode tests wells unpaired (AUTO → rank-based with an outlier)', () => {
  const w = exWells(); Object.keys(w).forEach((k) => { if (w[k].b) w[k].b = '1'; });
  const a = run({}, {}, { wells: w });
  assert(a.flags.includes('oneexp'));
  assert(a.groups[1].flags.includes('fewbio'));
  assert.strictEqual(a.tests.why.includes('n1'), true);
  const b = run({ wells: true }, {}, { wells: w });
  assert(b.flags.includes('wellsmode'));
  assert.strictEqual(b.groups[1].n, 9);
  assert.strictEqual(b.tests.kind, 'kruskal'); // 9 wells per group and B5 far out on the log scale → AUTO goes rank-based
  assert(b.tests.why.includes('autoNp'));
  assert.strictEqual(run({ wells: true, test: 'param' }, {}, { wells: w }).tests.kind, 'welchAnova');
});
t('two groups paired → paired t; not paired → Welch; rank-based → Wilcoxon with the minimum-p warning', () => {
  const g2 = { G1: groups.G1, G2: groups.G2 };
  const one = (set, wellsFix) => D.analyse({ plates: [{ F: parsed.plates[0].od, R: parsed.plates[1].od, wells: wellsFix || exWells(), ex: {} }], groups: g2, order: ['G1', 'G2'], set: Object.assign({ ctrl: 'G1', method: 'ratio', bg: 'blank' }, set) });
  assert.strictEqual(one({}).tests.kind, 'paired');
  const np = one({ test: 'np' }).tests;
  assert.strictEqual(np.kind, 'wilcoxon'); assert(np.why.includes('npWeak')); near(np.minP, 0.25, 1e-12, 'min p');
  // control only in experiment 1 → unpaired
  const w = exWells(); delete w.A4; delete w.A5; delete w.A6; delete w.A7; delete w.A8; delete w.A9;
  const up = one({}, w).tests;
  assert.strictEqual(up.design, 'unpaired');
});
t('saturation: overflow marks, clipping and the detector limit', () => {
  const F = parsed.plates[0].od.map((r) => r.slice()), sat = parsed.plates[0].sat.map((r) => r.slice());
  F[2][0] = null; sat[2][0] = true;                       // C1 overflow
  F[2][1] = 600000; F[2][2] = 600000;                     // C2, C3 clipped at the plate maximum
  const res = run({}, {}, { F, Fsat: sat });
  const s = res.wells.filter((W) => W.flags.includes('sat')).map((W) => W.well).sort();
  assert.deepStrictEqual(s, ['C1', 'C2', 'C3']);
  assert.strictEqual(res.units.find((U) => U.g === 'G3' && U.exp === '1').n, 0);
  const lim = run({ limit: 500000 });
  const want = lim.wells.filter((W) => W.F >= 400000 || W.R >= 400000).map((W) => W.well).sort();
  assert(want.length >= 5);
  assert.deepStrictEqual(lim.wells.filter((W) => W.flags.includes('sat')).map((W) => W.well).sort(), want);
});
t('robust slope mode needs 6 wells: falls back to the mean ratio with a note; used with 6+', () => {
  const a = run({ method: 'reg' });
  assert(a.units.every((U) => U.flags.includes('regfew') && !U.fit));
  const w = exWells(); Object.keys(w).forEach((k) => { if (w[k].b) w[k].b = w[k].b === '3' ? '2' : '1'; });
  const b = run({ method: 'reg' }, {}, { wells: w });
  assert(b.units.filter((U) => U.exp === '1').every((U) => U.fit && U.n === 6));
});
t('thresholds are adjustable', () => {
  const a = run({ th: { outFold: 1.1 } });
  assert(a.wells.filter((W) => W.flags.includes('outlier')).length > 2);
  const b = run({ th: { renShift: 4 } });
  assert(!b.groups.some((G) => G.flags.includes('renshift')));
  assert.strictEqual(D.th({ renSB: -1, techCv: 'x' }).renSB, 10);
});
t('ALL PAIRS: 10 comparisons with Holm', () => {
  const a = run({ cmp: 'all' });
  assert.strictEqual(a.tests.pairs.length, 10);
  assert(a.tests.pairs.every((q) => q.pAdj >= q.p - 1e-15));
});
t('layout presets', () => {
  const c = (k) => Object.values(D.preset(k)).reduce((o, w) => { o[w.t] = (o[w.t] || 0) + 1; return o; }, {});
  assert.deepStrictEqual(c('rows3x3'), { grp: 63, blk: 9 });
  assert.deepStrictEqual(c('rows3'), { grp: 21, blk: 3 });
  assert.deepStrictEqual(c('cols6'), { grp: 60, blk: 6 });
  assert.deepStrictEqual(c('rows4'), { grp: 48, blk: 8 });
});

console.log(`\n${n} tests passed`);
