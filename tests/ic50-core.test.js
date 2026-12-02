/* Core maths of the Dose-Response & IC50 Analyzer (tools/ic50/ic50-core.js).
   Fits are checked against SciPy (tests/fixtures/ic50/scipy-fits.json, written by tests/ic50_reference.py).
   Run from the repo root:  node tests/ic50-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const I = require('../tools/ic50/ic50-core.js');
const E = I.E;

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, rel, what) => assert(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-12), `${what}: ${a} vs ${b}`);

const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/ic50/scipy-fits.json'), 'utf8'));
cases.forEach((c) => {
  t(`matches SciPy: ${c.name} ${JSON.stringify(c.fix)}`, () => {
    const pts = c.x.map((x, i) => ({ x, y: c.y[i] }));
    const f = I.fit(pts, { top: c.fix.top == null ? null : c.fix.top, bot: c.fix.bot == null ? null : c.fix.bot, h: c.fix.h == null ? null : c.fix.h });
    assert(f.ok && f.converged, 'fit failed');
    const s = c.scipy;
    near(f.ssr, s.ssr, 1e-6, 'SSR');
    near(f.p.ic50, s.ic50, 1e-4, 'IC50');
    near(f.p.h, s.h, 1e-4, 'h');
    near(f.p.top, s.top, 1e-4, 'top');
    if (Math.abs(s.bot) > 1e-6) near(f.p.bot, s.bot, 1e-4, 'bottom'); else assert(Math.abs(f.p.bot) < 1e-6);
    near(f.ci.ic50[0], s.ci_ic50[0], 2e-3, 'CI low'); near(f.ci.ic50[1], s.ci_ic50[1], 2e-3, 'CI high');
    if (s.abs != null && c.name !== 'raw-lum') {
      const a = I.crossing(f, 50);
      near(a.x, s.abs, 1e-4, 'absolute IC50');
      near(a.ci[0], s.ci_abs[0], 2e-3, 'abs CI low'); near(a.ci[1], s.ci_abs[1], 2e-3, 'abs CI high');
    }
  });
});

t('t quantile matches tables', () => {
  near(I.tq(1), 12.7062, 1e-4, 't1'); near(I.tq(10), 2.2281, 1e-4, 't10'); near(I.tq(28), 2.0484, 1e-4, 't28'); near(I.tq(1000), 1.9623, 1e-3, 't1000');
});

t('noise-free curve is recovered exactly, Prism-style negative Hill slope', () => {
  const p = { top: 100, bot: 0, ic50: 0.5, h: 1.3 };
  const pts = I.series(30, 3, 10).flatMap((x) => [0, 1].map(() => ({ x, y: I.f(p, x) })));
  pts[0].y += 1e-6; // avoid a zero residual sum
  const f = I.fit(pts, {});
  near(f.p.ic50, 0.5, 1e-5, 'ic50'); near(f.p.h, 1.3, 1e-5, 'h');
});

// --- plate normalisation
function plateOf(fn) { return E.ROWS.map((R, r) => E.COLS.map((C, c) => fn(r, c))); }
t('normalisation: % of vehicle after subtracting the blank; Z′ and S/B', () => {
  const od = plateOf((r, c) => (c === 10 ? (r % 2 ? 1.1 : 0.9) : c === 11 ? (r % 2 ? 0.11 : 0.09) : 0.5));
  const L = I.preset('rows3');
  const np = I.normPlate({ od, sat: null, wells: L.wells, ex: {} }, { norm: 'vehicle', zero: 'auto' });
  assert(np.ok); near(np.zero.value, 0.1, 1e-12, 'blank'); near(np.veh.mean, 1.0, 1e-12, 'veh');
  near(np.v.A1, 100 * 0.4 / 0.9, 1e-12, 'A1 %');
  const sdV = E.sd([0.9, 1.1, 0.9, 1.1, 0.9, 1.1, 0.9, 1.1]), sdZ = E.sd([0.09, 0.11, 0.09, 0.11, 0.09, 0.11, 0.09, 0.11]);
  near(np.zprime, 1 - 3 * (sdV + sdZ) / 0.9, 1e-12, 'Z′'); near(np.sb, 10, 1e-12, 'S/B');
  // a kill control takes over as the 0% reference
  L.wells.H12 = { t: 'kill' }; od[7][11] = 0.2; L.wells.G12 = { t: 'kill' }; od[6][11] = 0.2;
  const np2 = I.normPlate({ od, wells: L.wells }, { zero: 'auto' });
  assert.strictEqual(np2.zero.what, 'kill'); near(np2.zero.value, 0.2, 1e-12, 'kill');
  // no vehicle → not normalised
  const np3 = I.normPlate({ od, wells: { A1: { t: 'cmp', c: 'C1', i: 0 } } }, {});
  assert(!np3.ok && np3.why === 'noveh');
});

t('series painting, presets, concentrations from top and fold or a list', () => {
  const w = {};
  const d = I.paintSeries(w, 'B2', 'right', 9, 3, 'X');
  assert.strictEqual(d.length, 27); assert.deepStrictEqual(w.D10, { t: 'cmp', c: 'X', i: 8 });
  const w2 = {}; I.paintSeries(w2, 'H12', 'left', 4, 2, 'Y'); // replicate row would be off the plate
  assert.strictEqual(Object.keys(w2).length, 4); assert.deepStrictEqual(w2.H9, { t: 'cmp', c: 'Y', i: 3 });
  const w3 = {}; I.paintSeries(w3, 'A1', 'down', 8, 3, 'Z'); assert.deepStrictEqual(w3.H3, { t: 'cmp', c: 'Z', i: 7 });
  for (const k of Object.keys(I.PRESETS)) { const L = I.preset(k); assert(Object.keys(L.wells).length >= 60, k); }
  near(I.concOf({ top: 30, fold: 3 }, 2), 30 / 9, 1e-12, 'conc');
  assert.strictEqual(I.concOf({ list: [10, 5, 1] }, 2), 1);
  assert.deepStrictEqual(I.parseList('10, 3；1 0.3e0'.replace('；', ';')), [10, 3, 1, 0.3]);
  assert.strictEqual(I.niceUp(17.7), 20); assert.strictEqual(I.niceUp(0.31), 0.5); assert.strictEqual(I.niceUp(2), 2);
});

t('pIC50 from molar units only', () => {
  near(I.pIC50(1, 'µM'), 6, 1e-12, 'pIC50'); near(I.pIC50(250, 'nM'), 6.60206, 1e-5, 'pIC50 nM');
  assert.strictEqual(I.pIC50(1, 'µg/mL'), null);
});

// --- the whole analysis on the example plates
const text = fs.readFileSync(path.join(__dirname, '../tools/ic50/example-cck8.txt'), 'utf8');
const rd = E.readText(text);
t('example file: two 450 nm blocks are two plates', () => {
  const groups = I.groupBlocks(rd.plates);
  assert.strictEqual(groups.length, 2);
  assert.strictEqual(I.groupBlocks(rd.plates, 'reads').length, 1);
  // 570 + 630 blocks → one plate with a reference
  const g2 = I.groupBlocks([{ label: '570', od: [], kind: 'matrix' }, { label: '630', od: [], kind: 'matrix' }, { label: '570', od: [], kind: 'matrix' }, { label: '630', od: [], kind: 'matrix' }]);
  assert.strictEqual(g2.length, 2); assert.strictEqual(g2[0].length, 2);
  assert.deepStrictEqual(I.pickReads([{ label: 'Read 1:570' }, { label: 'Read 2:630' }]), { sig: 0, ref: 1 });
});

function exampleAnalysis(extra) {
  const L = I.preset('rows3');
  const plates = I.groupBlocks(rd.plates).map((g, k) => ({ name: 'Plate ' + (k + 1), od: g[0].od, sat: g[0].sat, wells: JSON.parse(JSON.stringify(L.wells)), ex: {} }));
  const comps = { C1: { name: 'Doxorubicin', top: 30, fold: 3 }, C2: { name: 'Cmpd-17', top: 30, fold: 3 }, C3: { name: 'Cmpd-22', top: 30, fold: 3 } };
  return I.analyse(Object.assign({ plates, compounds: comps, set: { norm: 'vehicle', zero: 'auto', top: 'free', bot: 'free', hill: 'free', sdMax: 15, unit: 'µM', ref: 'C1' } }, extra || {}));
}
t('example: doxorubicin reliable, Cmpd-17 bottom not reached, Cmpd-22 inactive; per-plate IC50s; fold vs reference', () => {
  const a = exampleAnalysis();
  assert.strictEqual(a.plates.length, 2);
  a.plates.forEach((p) => { assert(p.ok && p.zprime > 0.5, 'Z′ ' + p.zprime); });
  const [d, c17, c22] = a.compounds;
  assert(d.ic50 > 0.09 && d.ic50 < 0.2, 'dox ' + d.ic50); assert.strictEqual(d.verdict, 'good', JSON.stringify(d.flags));
  assert(d.geo && d.geo.n === 2); assert(d.hill < 0);
  assert(c17.flags.some((f) => f.code === 'nobottom'), JSON.stringify(c17.flags));
  assert(['caution', 'poor'].includes(c17.verdict));
  assert(c17.next && (c17.next.kind === 'shiftup' || c17.next.kind === 'higher') && c17.next.top >= 100, JSON.stringify(c17.next));
  assert.strictEqual(c22.verdict, 'inactive'); assert.strictEqual(c22.next.kind, 'higher');
  assert(!c17.vsRef, 'no fold for an unreliable IC50');
  // the bubble well on plate 1 (H4) makes the replicate SD flag for Cmpd-22; excluding it clears that flag
  assert(c22.flags.some((f) => f.code === 'sd'));
  const L = I.preset('rows3');
  const plates = I.groupBlocks(rd.plates).map((g) => ({ od: g[0].od, sat: g[0].sat, wells: L.wells, ex: {} }));
  plates[0].ex = { H4: 1 };
  const a2 = I.analyse({ plates, compounds: { C3: { name: 'Cmpd-22', top: 30, fold: 3 } }, set: {} });
  assert(!a2.compounds[0].flags.some((f) => f.code === 'sd'));
});
t('judgement thresholds: defaults, validation, and each one changes the verdicts', () => {
  assert.deepStrictEqual(I.th({}), I.TH);
  const v = I.th({ th: { inact: '', ciFold: 0.5, plat: 200, hLo: 4, hHi: 2, r2: 'x', z: 0.3 } });
  assert.strictEqual(v.inact, 30); assert.strictEqual(v.ciFold, 10); assert.strictEqual(v.plat, 100);
  assert.strictEqual(v.hLo, 0.5); assert.strictEqual(v.hHi, 3); assert.strictEqual(v.r2, 0.9); assert.strictEqual(v.z, 0.3);
  const base = exampleAnalysis();
  const c17 = base.compounds[1];
  assert(c17.flags.some((f) => f.code === 'ciwide') && c17.ciFold > 10, JSON.stringify(c17.flags));
  // a looser CI limit drops CI TOO WIDE
  const wide = exampleAnalysis({ set: { norm: 'vehicle', zero: 'auto', top: 'free', bot: 'free', hill: 'free', sdMax: 15, unit: 'µM', ref: 'C1', th: { ciFold: 1000 } } });
  assert(!wide.compounds[1].flags.some((f) => f.code === 'ciwide'));
  // calling only 10% inhibition inactive makes Cmpd-22 active (fitted, not INACTIVE)
  const set = (th) => ({ set: { norm: 'vehicle', zero: 'auto', top: 'free', bot: 'free', hill: 'free', sdMax: 15, unit: 'µM', ref: 'C1', th } });
  const c22 = base.compounds[2];
  assert(c22.minMean < 90 && c22.minMean > 70, String(c22.minMean));
  assert.notStrictEqual(exampleAnalysis(set({ inact: 10 })).compounds[2].verdict, 'inactive');
  // a stricter plateau rule flags Doxorubicin; a laxer one clears Cmpd-17's NO BOTTOM PLATEAU
  assert.strictEqual(base.compounds[0].verdict, 'good');
  assert(exampleAnalysis(set({ plat: 100 })).compounds[0].flags.some((f) => f.code === 'nobottom' || f.code === 'notop'));
  assert(!exampleAnalysis(set({ plat: 50 })).compounds[1].flags.some((f) => f.code === 'nobottom'));
  // Hill range and plate QC
  const h = Math.abs(base.compounds[0].hill);
  assert(exampleAnalysis(set({ hLo: h + 0.1, hHi: h + 5 })).compounds[0].flags.some((f) => f.code === 'shallow'));
  assert(exampleAnalysis(set({ z: 0.99 })).plates.every((p) => p.flags.some((f) => f.code === 'zlow')));
  assert(base.plates.every((p) => !p.flags.some((f) => f.code === 'zlow')));
});
t('constraining Cmpd-17 to bottom = 0 gives an IC50 with a narrower CI', () => {
  const a = exampleAnalysis({ compounds: { C2: { name: 'Cmpd-17', top: 30, fold: 3, fit: 'b0' } } });
  const c = a.compounds[0];
  assert.strictEqual(c.fit.free[1], false); assert(c.ci && c.ci[1] / c.ci[0] < 4, JSON.stringify(c.ci));
  assert(!c.flags.some((f) => f.code === 'nobottom'));
  const b = exampleAnalysis({ compounds: { C1: { name: 'Doxorubicin', top: 30, fold: 3 }, C2: { name: 'Cmpd-17', top: 30, fold: 3, fit: 'b0' } } });
  const v = b.compounds[1].vsRef;
  assert(v && v.ratio > 50 && v.ci[0] > 20 && v.p < 0.001, JSON.stringify(v));
});
t('raw mode fits the signal; no absolute IC50', () => {
  const a = exampleAnalysis({ set: { norm: 'raw', zero: 'blk', unit: 'µM' } });
  const d = a.compounds[0];
  assert(d.fit.ok && d.fit.p.top > 1 && d.fit.p.top < 2 && d.abs == null);
});
t('pasted table: repeated headers are replicates', () => {
  const r = I.parseTable('Conc\tDrugA\tDrugA\tDrugB\n10\t5\t7\t60\n1\t30\t34\t80\n0.1\t80\t84\t95\n0.01\t98\t99\t99\n');
  assert.deepStrictEqual(r.cpds.map((c) => [c.name, c.pts.length]), [['DrugA', 8], ['DrugB', 4]]);
  const r2 = I.parseTable('conc,A rep1,A rep2\n1,2,3\n2,3,4\n3,5,6');
  assert.deepStrictEqual(r2.cpds.map((c) => c.name), ['A']);
});
t('too few doses → no fit, flagged', () => {
  const a = I.analyse({ tables: [{ cpds: [{ name: 'X', pts: [{ x: 1, y: 90 }, { x: 10, y: 20 }] }] }], compounds: { 'T1:X': { name: 'X' } }, set: {} });
  assert.strictEqual(a.compounds[0].verdict, 'nofit');
});

console.log(`\n${n} tests passed`);
