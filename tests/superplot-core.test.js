/* Maths and table reading of the SuperPlot & Dot Plot Maker (tools/superplot/superplot-core.js, superplot-draw.js).
   Run from the repo root:  node tests/superplot-core.test.js
   Reference p-values: tests/fixtures/superplot/reference.json (SciPy / statsmodels, tests/superplot_reference.py). */
const assert = require('assert');
const S = require('../tools/superplot/superplot-core.js');
const E = require('../tools/elisa/elisa-core.js');
const R = require('./fixtures/superplot/reference.json');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);
const rowsOf = (g, rep = true) => [].concat(...g.map((x, i) => x.map((v, j) => ({ g: 'G' + i, v, r: rep ? String(j + 1) : null }))));
const read = (text, map) => { const g = S.trimGrid(E.textGrid(text)); const d = S.detect(g); const m = Object.assign({ layout: d.layout, header: d.header, cols: d.cols, rep: d.rep }, map); return { d, ...S.toRows(g, d, m) }; };

t('studentized range matches SciPy (100 points)', () => R.tukey.forEach(([q, k, df, p]) => near(S.pTukey(q, k, df), p, 2e-7, `q${q} k${k} df${df}`)));
t('Dunnett matches nested adaptive quadrature, equal and unequal n', () => R.dunnett.forEach((c) => near(S.pDunnett(c.t, c.n0, c.ns, c.df), c.p, 1e-6)));
t('Dunnett with one treatment is the two-sided t-test', () => { const D = require('../tools/luciferase/dlr-core.js'); near(S.pDunnett(2, 6, [6], 10), D.pT(2, 10), 1e-8); });
t('two groups: Welch, Student, paired t, Mann–Whitney', () => R.cases.filter((c) => c.student).forEach((c) => {
  const p = (set) => S.analyse(rowsOf(c.g), set).test.pairs[0].pAdj;
  near(p({ design: 'unpaired' }), c.welch, 1e-9); near(p({ design: 'unpaired', spread: 'equal' }), c.student, 1e-9);
  near(p({}), c.paired, 1e-9); near(p({ design: 'unpaired', rank: true }), c.mw, 1e-9);
}));
t('three and more groups: ANOVA, Welch ANOVA, Tukey, Games–Howell, Dunnett', () => R.cases.filter((c) => c.anova).forEach((c) => {
  const run = (set) => S.analyse(rowsOf(c.g), Object.assign({ design: 'unpaired' }, set)).test;
  near(run({ spread: 'equal' }).omni.p, c.anova, 1e-9); near(run({}).omni.p, c.welchAnova, 1e-9);
  const tk = run({ spread: 'equal', cmp: 'all' }), gh = run({ cmp: 'all' }), du = run({ spread: 'equal', cmp: 'ctrl' });
  assert.deepStrictEqual([tk.post, gh.post, du.post], ['tukey', 'gamesHowell', 'dunnett']);
  c.tukey.forEach(([i, j, p], q) => near(tk.pairs[q].pAdj, p, 1e-6)); c.gh.forEach(([i, j, p], q) => near(gh.pairs[q].pAdj, p, 1e-6));
  c.dunnettMC.forEach((p, q) => near(du.pairs[q].pAdj, p, 2e-3));   // SciPy's Dunnett is itself a Monte Carlo estimate
}));
t('repeated measures: F, Greenhouse–Geisser, Tukey on the block error', () => R.cases.filter((c) => c.rm).forEach((c) => {
  const a = S.analyse(rowsOf(c.g), { spread: 'equal', cmp: 'all' }).test, b = S.analyse(rowsOf(c.g), {}).test;
  assert.strictEqual(a.kind, 'rm'); assert.strictEqual(b.kind, 'rmGG');
  near(a.omni.F, c.rm.F, 1e-7); near(a.omni.p, c.rm.p, 1e-9); near(b.omni.eps, c.rm.eps, 1e-9); near(b.omni.p, c.rm.pGG, 1e-9);
  c.rmTukey.forEach(([i, j, p], q) => near(a.pairs[q].pAdj, p, 1e-6));
}));
t('cells are averaged within each experiment: n is experiments, not cells', () => {
  const rows = []; [['A', 10], ['B', 12]].forEach(([g, m]) => [0, 1, 2].forEach((e) => { for (let i = 0; i < 20; i++) rows.push({ g, v: m + e + (i % 5) - 2 + (g === 'B' ? e * 0.3 : 0), r: 'exp ' + (e + 1) }); }));
  const r = S.analyse(rows, {});
  assert.deepStrictEqual(r.groups.map((G) => [G.n, G.nObs]), [[3, 60], [3, 60]]);
  near(r.groups[0].sum.mean, 11, 1e-12); near(r.groups[0].sum.sdRaw, 1, 1e-12);
  assert.strictEqual(r.test.kind, 'paired'); assert.strictEqual(r.test.pairs[0].stat.df, 2);
  assert(r.test.pairs[0].naive < r.test.pairs[0].pAdj / 100);
});
t('median per experiment', () => { const r = S.analyse([1, 2, 30].map((v) => ({ g: 'A', v, r: '1' })), { center: 'median' }); assert.strictEqual(r.groups[0].units[0].v, 2); });
t('design: labels not shared → unpaired; incomplete experiments left out of a paired test and named', () => {
  const u = S.analyse([1, 2, 3].map((v) => ({ g: 'A', v, r: 'm' + v })).concat([4, 5, 7].map((v) => ({ g: 'B', v, r: 'k' + v }))), {});
  assert.strictEqual(u.test.design, 'unpaired'); assert(!u.test.canPair);
  assert(S.analyse([1, 2, 3].map((v) => ({ g: 'A', v, r: 'm' + v })).concat([4, 5, 7].map((v) => ({ g: 'B', v, r: 'k' + v }))), { design: 'paired' }).test.why.includes('cantpair'));
  const rows = rowsOf([[1, 2, 3.5, 4], [2, 3.2, 5, 5.5]]).filter((r) => !(r.g === 'G1' && r.r === '4'));
  const p = S.analyse(rows, {}); assert.strictEqual(p.test.design, 'paired'); assert.deepStrictEqual(p.test.left, ['4']); assert.deepStrictEqual(p.test.ns, [3, 3]);
});
t('log scale: geometric mean, ratio, zero and negative values left out and counted', () => {
  const r = S.analyse(rowsOf([[1, 10, 100], [10, 100, 1000]], false).concat([{ g: 'G0', v: 0, r: null }]), { log: true });
  near(r.groups[0].sum.mean, 10, 1e-9); near(r.test.pairs[0].ratio, 10, 1e-9); assert.strictEqual(r.dropped, 1);
});
t('no spread, one value, one group: no p-value instead of a wrong one', () => {
  assert(isNaN(S.analyse(rowsOf([[1, 1, 1], [2, 2, 2]]), {}).test.pairs[0].pAdj));
  assert(S.analyse(rowsOf([[1], [2]]), {}).test.why.includes('n1'));
  assert(S.analyse(rowsOf([[1, 2]]), {}).test.why.includes('need2'));
  assert(isNaN(S.analyse(rowsOf([[1, 1, 1], [2, 2, 2], [3, 3, 3]]), { spread: 'equal', cmp: 'all' }).test.pairs[0].pAdj));
});
t('hiding and ordering groups; control follows', () => {
  const r = S.analyse(rowsOf([[1, 2, 3], [2, 3, 5], [4, 5, 5]]), { order: ['G2', 'G0'], hidden: { G1: 1 }, ctrl: 'G0' });
  assert.deepStrictEqual(r.groups.map((G) => G.name), ['G2', 'G0']); assert.strictEqual(r.test.pairs[0].b, 'G0');
});
t('table: long with headers in any order, tab / comma, text or number experiments', () => {
  let r = read('Experiment\tCondition\tSpeed\n1\tCtrl\t5.1\n1\tDrug\t6.2\n2\tCtrl\t5.5\n2\tDrug\t7');
  assert.deepStrictEqual(r.rows[1], { g: 'Drug', v: 6.2, r: '1' }); assert.strictEqual(r.d.layout, 'long');
  r = read('Replicate,Treatment,Speed\nday A,Ctrl,5.1\nday A,Drug,6.2\nday B,Ctrl,5.5'); assert.deepStrictEqual(r.rows[2], { g: 'Ctrl', v: 5.5, r: 'day B' });
});
t('table: long without a header', () => {
  const L = []; ['A', 'B'].forEach((g) => [1, 2, 3].forEach((e) => [0, 1, 2].forEach((i) => L.push([g, (e * 1.1 + i * 0.13).toFixed(2), e].join('\t')))));
  const r = read(L.join('\n')); assert.strictEqual(r.d.layout, 'long'); assert.strictEqual(r.rows.length, 18); assert.deepStrictEqual(r.rows[17], { g: 'B', v: 3.56, r: '3' });
});
t('table: numeric dose groups under a Dose header', () => { const r = read('Dose\tValue\tExp\n0\t1.5\t1\n10\t2.5\t1\n0\t1.7\t2\n10\t2.9\t2'); assert.deepStrictEqual(r.rows[1], { g: '10', v: 2.5, r: '1' }); });
t('table: wide, plain; each row as one experiment; with an experiment column; ragged columns', () => {
  let r = read('Ctrl\tDrug\n1.1\t2.2\n1.3\t2.6\n1.2'); assert.strictEqual(r.d.layout, 'wide'); assert.strictEqual(r.rows.length, 5); assert.strictEqual(r.rows[0].r, null);
  r = read('Ctrl\tDrug\n1.1\t2.2\n1.3\t2.6', { rep: -2 }); assert.deepStrictEqual(r.rows[3], { g: 'Drug', v: 2.6, r: '2' });
  r = read('Exp\tCtrl\tDrug\n1\t1.1\t2.2\n1\t1.4\t2.1\n2\t1.3\t2.6'); assert.strictEqual(r.d.rep, 0); assert.strictEqual(r.rows.length, 6); assert.strictEqual(r.rows[5].r, '2');
  r = read('\tCtrl\tDrug\nExp 1\t1.1\t2.2\nExp 2\t1.3\t2.6'); assert.strictEqual(r.d.layout, 'wide'); assert.deepStrictEqual(r.rows[3], { g: 'Drug', v: 2.6, r: 'Exp 2' });
});
t('table: two header rows — group over experiments, repeated or merged names', () => {
  for (const h of ['Ctrl\tCtrl\tDrug\tDrug', 'Ctrl\t\tDrug\t']) {
    const r = read(h + '\n1\t2\t1\t2\n5.1\t5.2\t6.1\t6.2\n5.3\t5.4\t6.3\t6.4'); assert(r.d.second); assert.strictEqual(r.rows.length, 8); assert.deepStrictEqual(r.rows[3], { g: 'Drug', v: 6.2, r: '2' });
  }
  const q = read('Ctrl\tCtrl\tDrug\tDrug\n5.1\t5.2\t6.1\t6.2\n5.3\t5.4\t6.3\t6.4'); assert(!q.d.second); assert.deepStrictEqual(q.rows[1], { g: 'Ctrl', v: 5.2, r: '2' });
});
t('table: decimal commas, text in cells counted, rows without an experiment left out and counted', () => {
  assert.strictEqual(S.num('1,25'), 1.25); assert.strictEqual(S.num('1,234.5'), 1234.5); assert.strictEqual(S.num('−3'), -3); assert.strictEqual(S.num('n.d.'), null);
  const r = read('Group\tValue\tExp\nA\t1.5\t1\nA\tn.d.\t1\nA\t1.7\t\nB\t2\t1'); assert.strictEqual(r.bad, 1); assert.strictEqual(r.noRep, 1); assert.strictEqual(r.rows.length, 2);
});
console.log(`\n${n} tests passed`);
