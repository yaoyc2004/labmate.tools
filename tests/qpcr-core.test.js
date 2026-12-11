/* Standard-curve maths of the qPCR tool (tools/qpcr/qpcr-core.js, window.LMQ).
   Reference values for the example series come from SciPy (stats.linregress, stats.t.ppf) on the in-range wells.
   Run from the repo root:  node tests/qpcr-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
global.window = {};
require('../tools/qpcr/qpcr-core.js');
const Q = window.LMQ;

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

const grid = Q.textGrid(fs.readFileSync(path.join(__dirname, '../tools/qpcr/example-cfx-standard-curve.csv'), 'utf8'));
const det = Q.detect(grid);
const wells = Q.extract(grid, det, {});
const std = wells.filter((w) => w.task === 'standard').map((w, i) => ({ uid: 's' + i, qty: w.qty, cq: w.cq, well: w.well }));

t('CFX example is read: 24 standards over 8 levels, 24 sample wells, 3 NTC', () => {
  assert.strictEqual(Q.instrument(grid, det), 'Bio-Rad CFX');
  assert.strictEqual(std.length, 24);
  assert.strictEqual(wells.filter((w) => w.task === 'unknown').length, 24);
  assert.strictEqual(wells.filter((w) => w.task === 'ntc').length, 3);
  assert.strictEqual(std.filter((w) => w.cq == null).length, 1);
});

const sc = Q.stdCurve(std, {});
t('automatic range drops the inhibited top level and the 2/3-detected bottom level', () => {
  assert.deepStrictEqual(sc.range, { hi: 1e7, lo: 100, logs: 5 });
  assert(sc.auto && sc.autoFound);
  assert.strictEqual(sc.nLevels, 6);
  const top = sc.levels[0], bottom = sc.levels[7];
  assert(!top.inRange && /late/.test(top.why) && /inhibition/.test(top.why), top.why);
  assert(!bottom.inRange && /2 of 3/.test(bottom.why), bottom.why);
});
t('slope, intercept, R² and efficiency CI match SciPy', () => {
  near(sc.fit.slope, -3.374857142857143, 1e-10, 'slope');
  near(sc.fit.intercept, 39.031301587301584, 1e-9, 'intercept');
  near(sc.fit.r2, 0.9987215184190568, 1e-12, 'R²');
  near(sc.fit.seSlope, 0.03018703350257414, 1e-12, 'SE slope');
  near(sc.pct, 97.83760163124755, 1e-8, 'efficiency');
  near(sc.pctCI[0], 95.34163597390142, 1e-6, 'CI low');
  near(sc.pctCI[1], 100.46382395436923, 1e-6, 'CI high');
});
t('LOD is the lowest level with every well amplified; 10⁵ outlier is suggested, not removed', () => {
  assert.strictEqual(sc.lod, 100);
  assert(!sc.lodAtBottom);
  const L5 = sc.levels[3];
  assert.strictEqual(L5.qty, 1e5);
  assert(L5.suggest, 'outlier suggestion');
  assert.strictEqual(std.find((w) => w.uid === L5.suggest).cq, 22.98);
  assert(sc.flags.some((f) => f[1] === 'HIGH SD'));
});
t('excluding the outlier well refits without it', () => {
  const pts = std.map((w) => Object.assign({}, w, { excluded: w.cq === 22.98 }));
  const s2 = Q.stdCurve(pts, {});
  assert.strictEqual(s2.fit.n, 17);
  assert(!s2.flags.some((f) => f[1] === 'HIGH SD'));
});
t('samples: interpolation matches SciPy; flags above range, below LOD', () => {
  const by = {};
  wells.filter((w) => w.task === 'unknown').forEach((w, i) => (by[w.sample] = by[w.sample] || []).push({ uid: 'u' + i, cq: w.cq }));
  const q8 = Q.quantify(sc, by.Stool_08);
  near(q8.qty, 387945.1844483436, 1e-4, 'Stool_08 copies');
  assert.deepStrictEqual(q8.flags, []);
  assert(Q.quantify(sc, by.Stool_04).flags.some((f) => f[1] === 'ABOVE RANGE'));
  const q6 = Q.quantify(sc, by.Stool_06);
  assert(q6.flags.some((f) => f[1] === 'BELOW LOD') && q6.flags.some((f) => f[1] === '2/3 DETECTED'));
  assert(Q.quantify(sc, [{ uid: 'x', cq: null }]).flags.some((f) => f[1] === 'NOT DETECTED'));
});
t('manual range is honoured', () => {
  const s3 = Q.stdCurve(std, { range: { hi: 1e8, lo: 100 } });
  assert(!s3.auto);
  assert.strictEqual(s3.nLevels, 7);
  assert(s3.pct > 100, 'inhibited top level flattens the slope: ' + s3.pct);
  assert(s3.flags.some((f) => /^EFFICIENCY/.test(f[1])) || s3.pct <= 110);
});
t('efficiency flags outside 90–110% and few levels', () => {
  const pts = [1e5, 1e4, 1e3, 1e2].flatMap((q, i) => [0, 1].map((r) => ({ uid: i + '-' + r, qty: q, cq: 15 + 3.9 * i + r * 0.05 })));
  const s = Q.stdCurve(pts, {});
  assert(s.pct < 90, s.pct);
  assert(s.flags.some((f) => /^EFFICIENCY/.test(f[1])));
  assert(s.flags.some((f) => f[1] === 'FEW LEVELS'));
});
t('a perfect 100% series: slope −3.3219, LOD below series', () => {
  const pts = [1e6, 1e5, 1e4, 1e3, 1e2, 10].map((q, i) => ({ uid: String(i), qty: q, cq: 40 - 3.321928 * Math.log10(q) }));
  const s = Q.stdCurve(pts, {});
  near(s.pct, 100, 1e-3, 'efficiency');
  assert(s.lodAtBottom && s.flags.some((f) => f[1] === 'LOD BELOW SERIES'));
});
t('quantities from sample names', () => {
  const g = (x) => { const r = Q.qtyFromName(x); return r && r.qty; };
  assert.strictEqual(g('1e6'), 1e6); assert.strictEqual(g('1E+06'), 1e6); assert.strictEqual(g('1x10^6'), 1e6);
  assert.strictEqual(g('2×10^3'), 2000); assert.strictEqual(g('10^5'), 1e5); assert.strictEqual(g('250 copies'), 250);
  assert.strictEqual(Q.qtyFromName('10 ng').unit, 'ng'); near(g('1:100'), 0.01, 1e-15, '1:100');
  assert.strictEqual(g('Std1'), null); assert.strictEqual(g('S3'), null); assert.strictEqual(g('Ctrl_1'), null);
  assert.strictEqual(Q.parseQty('1 000 000'), 1e6); assert.strictEqual(Q.parseQty('2,5'), 2.5); assert(isNaN(Q.parseQty('abc'))); assert.strictEqual(Q.parseQty(''), null);
});
t('mass → copies with NEB molecular weights', () => {
  near(Q.copiesFromMass(1, 3200, 'ds'), 1e-9 * 6.02214076e23 / (3200 * 617.96 + 36.04), 1, 'ds');
  near(Q.copiesFromMass(1, 3200, 'ds') / 1e8, 3.0453, 1e-4, '1 ng of 3.2 kb plasmid');
  near(Q.molWeight(100, 'ss'), 100 * 303.7 + 79, 1e-9, 'ssDNA');
  near(Q.molWeight(100, 'rna'), 100 * 320.5 + 159, 1e-9, 'RNA');
});
t('pasted series: quantity rows are standards, name rows are samples, header skipped', () => {
  const p = Q.parseSeries('Quantity\tCq\tCq\n1e6\t16.2\t16.3\n1e5\t19.6\tUndetermined\n1e4\t23.0\t23.1\nSample A\t21.4\t21.5\nNTC\tUndetermined\n', 'GAPDH');
  assert.strictEqual(p.wells.filter((w) => w.task === 'standard').length, 6);
  assert.strictEqual(p.wells.filter((w) => w.task === 'unknown').length, 2);
  assert.strictEqual(p.wells.filter((w) => w.task === 'ntc').length, 1);
  assert(p.wells.every((w) => w.target === 'GAPDH'));
  assert.strictEqual(p.wells.filter((w) => w.cq == null).length, 2);
});
t('curve override feeds Q.analyze efficiency', () => {
  const W = wells.map((w, i) => Object.assign({ uid: 'w' + i }, w));
  const r = Q.analyze({ wells: W, samples: { Stool_01: { group: 'A' } }, targets: { '16S': { role: 'goi', eff: 'curve' } }, excluded: {}, curves: { '16S': Q.curveForEff(sc) } });
  near(r.eff['16S'].E, sc.E, 1e-12, 'E from the curve');
  assert.strictEqual(r.eff['16S'].src, 'curve');
  const r0 = Q.analyze({ wells: W, samples: { Stool_01: { group: 'A' } }, targets: { '16S': { role: 'goi', eff: 'curve' } }, excluded: {} });
  assert(Math.abs(r0.eff['16S'].E - sc.E) > 1e-3, 'without the override all levels are used');
});
t('fmtQty', () => {
  assert.strictEqual(Q.fmtQty(1234567), '1.23 × 10⁶'); assert.strictEqual(Q.fmtQty(25), '25'); assert.strictEqual(Q.fmtQty(1e8), '1 × 10⁸'); assert.strictEqual(Q.fmtQty(0.0123), '0.0123'); assert.strictEqual(Q.fmtQty(NaN), '—');
});
console.log(n + ' tests passed');
