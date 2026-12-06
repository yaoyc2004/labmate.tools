/* Maths of 12.1 Microbial Growth Curve Analyzer (tools/growth-curve/growth-core.js) and the text readers
   (kinetic-read.js), in Node.
   Run from the repo root:  node tests/growth-core.test.js
   Numbers are compared with tests/fixtures/growth/reference.json (NumPy/SciPy: python3 tests/growth_reference.py).
   Fixtures come from scripts/make-growth-examples.py (simulated, not lab data). */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../tools/growth-curve/growth-core.js');
const K = require('../tools/growth-curve/kinetic-read.js');
const G = require('../assets/grid-core.js');
const FIX = path.join(__dirname, 'fixtures', 'growth');
const truth = JSON.parse(fs.readFileSync(path.join(FIX, 'truth.json'), 'utf8'));
const ref = JSON.parse(fs.readFileSync(path.join(FIX, 'reference.json'), 'utf8'));

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, what, tol = 1e-9) => {
  const d = Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);
  assert(d < tol, `${what}: ${a} vs ${b} (rel ${d.toExponential(2)})`);
};

// the example plate, as the page sets it up
const layout = {}, groups = {}, gid = {};
let gi = 0;
for (const w in truth.groups) {
  const g = truth.groups[w];
  if (g === 'Blank') { layout[w] = { t: 'blk' }; continue; }
  if (!gid[g]) { gid[g] = 'G' + (++gi); groups[gid[g]] = { name: g }; }
  layout[w] = { t: 'smp', g: gid[g] };
}
const sat = {};
for (const w in truth.wells) sat[w] = truth.wells[w].map(() => false);
const base = { t: truth.t, wells: truth.wells, sat, layout, groups };
const res = C.analyse(Object.assign({}, base, { set: { blank: 'plate', ref: gid['WT LB'] } }));

t('contaminated blank G12 is found and left out of the blank', () => {
  assert.deepStrictEqual(res.plateFlags.filter((f) => f.code === 'contam')[0].wells, ['G12']);
  assert.deepStrictEqual(res.goodBlanks.slice().sort(), ref.blanks_used.slice().sort());
  res.blankVec.forEach((v, i) => near(v, ref.blank[i], 'blank ' + i, 1e-12));
});

t('every well: µmax, window, R², lag, max OD, AUC match NumPy', () => {
  let k = 0;
  for (const w in ref.wells) {
    const a = res.wells[w], b = ref.wells[w];
    near(a.y0, b.y0, w + ' y0', 1e-12);
    near(a.maxOD, b.maxOD, w + ' maxOD', 1e-12);
    near(a.auc, b.auc, w + ' AUC', 1e-10);
    if (b.nogrowth) { assert.strictEqual(a.verdict, 'nogrowth', w); continue; }
    assert.strictEqual(a.w, b.w, w + ' window points');
    if (b.mu == null) { assert.strictEqual(a.mu, null, w); continue; }
    near(a.mu, b.mu, w + ' µ', 1e-9);
    near(a.r2, b.r2, w + ' R²', 1e-9);
    near(a.win.t1, b.t1, w + ' t1', 1e-12);
    near(a.win.t2, b.t2, w + ' t2', 1e-12);
    near(a.lag, b.lag, w + ' lag', 1e-8);
    near(a.td, b.td, w + ' Td', 1e-9);
    k++;
  }
  assert(k >= 60, 'compared ' + k);
});

t('group means, SDs and Welch p-values match SciPy', () => {
  res.groups.forEach((o) => {
    const b = ref.groups[o.name];
    assert.strictEqual(o.mu.n, b.n, o.name + ' n');
    if (!b.n) return;
    near(o.mu.mean, b.mean, o.name + ' mean', 1e-10);
    if (b.sd != null) near(o.mu.sd, b.sd, o.name + ' sd', 1e-9);
    if (b.p != null) { near(o.t, b.t, o.name + ' t', 1e-8); near(o.p, b.p, o.name + ' p', 1e-6); }
  });
});

t('irregular time stamps and missing readings', () => {
  const ir = ref.irregular, th = C.th({});
  const a = C.fitWell(ir.t, ir.y, ir.y, null, { th });
  near(a.mu, ir.res.mu, 'µ', 1e-9);
  near(a.lag, ir.res.lag, 'lag', 1e-8);
  near(a.auc, ir.res.auc, 'AUC', 1e-10);
  assert.strictEqual(a.w, ir.res.w);
});

t('logistic and Gompertz fits match SciPy least_squares', () => {
  const r2 = C.analyse(Object.assign({}, base, { set: { blank: 'plate', models: true } }));
  for (const w in ref.models) {
    const a = r2.wells[w], b = ref.models[w];
    near(a.logistic.K, b.logistic.K, w + ' K', 1e-4);
    near(a.logistic.r, b.logistic.r, w + ' r', 1e-4);
    near(a.logistic.ssr, b.logistic.ssr, w + ' logistic SSR', 1e-6);
    near(a.gompertz.mu, b.gompertz.mu, w + ' Gompertz µ', 1e-4);
    near(a.gompertz.A, b.gompertz.A, w + ' Gompertz A', 1e-4);
    near(a.gompertz.lag, b.gompertz.lag, w + ' Gompertz λ', 1e-4);
    assert(a.logistic.converged && a.gompertz.converged, w + ' converged');
  }
});

t('flags on the example: no growth, diauxie, saturation, decline, spike, outlier', () => {
  const codes = (w) => res.wells[w].flags.map((f) => f.code);
  ['A10', 'B11', 'C12'].forEach((w) => assert.strictEqual(res.wells[w].verdict, 'nogrowth', w));
  assert(['D1', 'E1', 'F3'].every((w) => codes(w).includes('diauxie')), 'diauxie');
  assert(['D4', 'E5', 'F6'].every((w) => codes(w).includes('sat')), 'saturation');
  assert(['D10', 'E11', 'F12'].every((w) => codes(w).includes('decline')), 'decline');
  assert(codes('B2').includes('spike'), 'spike');
  assert(codes('F9').includes('outlier'), 'outlier');
  // clean wells carry no warnings
  ['A1', 'A4', 'A7', 'D7'].forEach((w) => assert.strictEqual(res.wells[w].verdict, 'ok', w + ' ' + codes(w)));
  const grp = (name) => res.groups.filter((o) => o.name === name)[0];
  assert.strictEqual(grp('WT + Amp').verdict, 'nogrowth');
  assert.deepStrictEqual(grp('Isolate 7').outliers, ['F9']);
});

t('µ is close to the simulated rate for clean wells', () => {
  // Baranyi curves never quite reach µ; the steepest hour gets ~90%
  const grp = (name) => res.groups.filter((o) => o.name === name)[0];
  [['WT LB', 1.6], ['ΔsdhA LB', 0.9], ['ΔptsG LB', 1.3], ['WT TB', 1.75]].forEach(([g, mu]) => {
    const r = grp(g).mu.mean / mu;
    assert(r > 0.85 && r < 1.05, g + ' ' + r);
  });
});

t('thresholds: defaults, user values, bad values fall back', () => {
  assert.strictEqual(C.th({}).noGrowth, 0.05);
  assert.strictEqual(C.th({}).r2, 0.95);
  assert.strictEqual(C.th({ th: { noGrowth: '0.1', r2: '2', winH: '-1', satOD: '' } }).noGrowth, 0.1);
  assert.strictEqual(C.th({ th: { r2: '2' } }).r2, 0.95);
  assert.strictEqual(C.th({ th: { winH: '-1' } }).winH, 1);
  // a stricter no-growth threshold turns a slow group into no growth
  const r3 = C.analyse(Object.assign({}, base, { set: { blank: 'plate', th: { noGrowth: 0.7 } } }));
  assert.strictEqual(r3.wells.D10.verdict, 'nogrowth');
  // a longer window uses more points
  const r4 = C.analyse(Object.assign({}, base, { set: { blank: 'plate', th: { winH: 2 } } }));
  assert.strictEqual(r4.wells.A1.w, 13);
});

t('manual window, excluded wells, blank modes, path length', () => {
  const r = C.analyse(Object.assign({}, base, { over: { A1: { t1: 2.5, t2: 3.5 } }, ex: { A2: 1 }, set: { blank: 'plate' } }));
  const a = r.wells.A1;
  assert(a.win.manual && a.flags.some((f) => f.code === 'manual'));
  assert(Math.abs(a.win.t1 - 2.5) < 1e-9 && Math.abs(a.win.t2 - 3.5) < 1e-9);
  const z = [], idx = [];
  a.yb.forEach((v, i) => { if (truth.t[i] >= 2.5 - 1e-9 && truth.t[i] <= 3.5 + 1e-9) { z[i] = Math.log(v); idx.push(i); } });
  near(a.mu, C.ols(truth.t, z, idx).slope, 'manual µ', 1e-12);
  const g = r.groups.filter((o) => o.name === 'WT LB')[0];
  assert(!g.used.includes('A2') && g.wells.includes('A2'));
  // no blank wells: falls back to each well's start, with a plate warning
  const lay2 = {}; Object.keys(layout).forEach((w) => { if (layout[w].t !== 'blk') lay2[w] = layout[w]; });
  const r5 = C.analyse(Object.assign({}, base, { layout: lay2, set: { blank: 'plate' } }));
  assert.strictEqual(r5.mode, 'start');
  assert(r5.plateFlags.some((f) => f.code === 'noblank'));
  assert(Math.abs(r5.wells.A1.mu - res.wells.A1.mu) / res.wells.A1.mu < 0.15);
  // constant blank
  const r6 = C.analyse(Object.assign({}, base, { set: { blank: 'const', blankConst: '0.088' } }));
  near(r6.wells.A1.yb[50], truth.wells.A1[50] - 0.088, 'const blank', 1e-12);
  // path length: 200 µL in a 0.32 cm² well = 0.625 cm → ×1.6
  near(C.pathCm(200, 0.32), 0.625, 'path', 1e-12);
  const r7 = C.analyse(Object.assign({}, base, { set: { blank: 'plate', path: { on: true, vol: 200, area: 0.32 } } }));
  near(r7.wells.A1.maxOD, res.wells.A1.maxOD * 1.6, 'path-corrected max OD', 1e-9);
  near(r7.wells.A1.mu, res.wells.A1.mu, 'µ barely changed by path length (only the OD limits move)', 0.02);
});

t('AUC with an end time interpolates the last interval', () => {
  near(C.auc([0, 1, 2], [0, 2, 4], 1.5), 0.5 * 1 * 2 + 0.5 * 0.5 * (2 + 3), 'auc', 1e-12);
  near(C.auc([0, 1, 2], [1, 1, 1], null), 2, 'auc', 1e-12);
});

t('time cells: clock, words, units, Excel fractions', () => {
  const h = (s) => K.parseTime(s).h;
  near(h('0:10:00'), 1 / 6, 'h:mm:ss'); near(h('25:30:00'), 25.5, '>24 h'); near(h('1.01:30:00'), 25.5, 'd.hh:mm:ss');
  near(h('0 h 10 min'), 1 / 6, 'words'); near(h('Raw Data (600) 3: 1 h 20 min'), 4 / 3, 'MARS header'); near(h('90 s'), 0.025, 's');
  near(h('10 分钟'), 1 / 6, 'zh');
  assert.strictEqual(K.headerUnit('Time [s]'), 's'); assert.strictEqual(K.headerUnit('Time (min)'), 'min'); assert.strictEqual(K.headerUnit('时间 (小时)'), 'h');
  const x = K.timeList(['0', '0.006944', '0.013889', '0.020833'], 'Time', true);
  near(x.t[1], 1 / 6, 'xlsx fraction', 1e-4); assert.strictEqual(x.unit, 'd');
  const y = K.timeList(['0', '600', '1200', '1800'], '', false);
  assert.strictEqual(y.unit, 's'); assert(y.guessed);
  assert.deepStrictEqual(K.parseWell('p24'), { r: 15, c: 23, name: 'P24' });
  assert.strictEqual(K.parseWell('Q1'), null);
});

t('text formats: Gen5, Tecan (EU + rotated), MARS, SoftMax (plate + time), long CSV, paste', () => {
  const cases = [
    ['gen5.txt', 'BioTek', 2], ['tecan-eu.csv', 'Tecan', 1], ['tecan-rotated.csv', 'Tecan', 1], ['bmg-mars.csv', 'BMG', 1],
    ['softmax-plate.txt', 'SoftMax', 1], ['softmax-time.txt', 'SoftMax', 1], ['long.csv', '', 1], ['paste-wide.txt', '', 1]
  ];
  cases.forEach(([f, inst, nt]) => {
    const r = K.readText(G.decode(fs.readFileSync(path.join(FIX, f))));
    assert(r.instrument.includes(inst), f + ' instrument ' + r.instrument);
    assert.strictEqual(r.tables.length, nt, f + ' tables');
    const tb = r.tables[K.pickDefault(r.tables)];
    assert.strictEqual(tb.nWells, 96, f + ' wells');
    assert.strictEqual(tb.n, truth.t.length, f + ' points');
    assert.strictEqual(tb.plate, 96);
    for (const w in truth.wells) truth.wells[w].forEach((v, i) => assert(Math.abs(tb.wells[w][i] - v) < 1e-9, f + ' ' + w + ' ' + i));
    // Tecan time stamps drift a fraction of a second per cycle; pasted hours are rounded to 4 decimals
    tb.t.forEach((h, i) => assert(Math.abs(h - truth.t[i]) < 0.01, f + ' t' + i));
    assert(Math.abs(tb.intervalMin - 10) < 0.01, f + ' interval');
  });
  const mars = K.readText(G.decode(fs.readFileSync(path.join(FIX, 'bmg-mars.csv'))));
  assert.strictEqual(mars.hints.A1, 'Sample X1'); assert.strictEqual(mars.hints.G5, 'Blank B');
  const g5 = K.readText(G.decode(fs.readFileSync(path.join(FIX, 'gen5.txt'))));
  assert.strictEqual(g5.tables[K.pickDefault(g5.tables)].label, '600');
  assert.strictEqual(g5.tables[0].temp[0], truth.temp[0]);
});

t('384-well Gen5 export', () => {
  const r = K.readText(G.decode(fs.readFileSync(path.join(FIX, 'plate384-gen5.txt'))));
  const tb = r.tables[0];
  assert.strictEqual(tb.plate, 384); assert.strictEqual(tb.nWells, 384);
  assert.strictEqual(tb.wells.P24[40], truth.wells.H12[40]);
});

t('overflow marks become saturated readings, not numbers', () => {
  const txt = 'Time\tA1\tA2\tA3\tA4\n0:00:00\t0.1\t0.1\t0.1\t0.1\n0:10:00\t0.2\tOVRFLW\t0.1\t0.1\n0:20:00\t0.4\t0.5\t0.1\t0.1\n';
  const tb = K.readText(txt).tables[0];
  assert.strictEqual(tb.wells.A2[1], null); assert.strictEqual(tb.sat.A2[1], true);
});

console.log(`\n${n} core tests passed`);
