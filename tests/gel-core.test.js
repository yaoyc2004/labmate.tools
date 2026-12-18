/* Maths of 2.10 Matrigel & BME Calculator (tools/matrigel/gel-core.js), in Node.
   Run from the repo root:  node tests/gel-core.test.js
   Expected numbers are worked by hand in the comments. */
const assert = require('assert');
const G = require('../tools/matrigel/gel-core.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, what, tol) => assert(Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const base = (o) => Object.assign({ lot: 8.6, target: { mode: 'mgml', value: 7 }, dome: 50, cellMode: 'ul', cellUl: 5, plate: '24', domesPerWell: 1, wells: 24, plates: 1, extra: 15, floor: 7, aliquot: 500 }, o || {});

t('dome at a final mg/mL: gel = C × V ÷ C_lot, medium = the rest after the cells', () => {
  const r = G.dome(base());
  assert(r.ok);
  near(r.gelUl, 7 * 50 / 8.6, 'gel');                 // 40.698 µL
  near(r.mediumUl, 50 - 350 / 8.6 - 5, 'medium');     // 4.302 µL
  near(r.final, 7, 'final');
  assert.strictEqual(r.n, 24);
  near(r.total.gel, 350 / 8.6 * 24 * 1.15, 'gel for the run');   // 1123.26 µL
  near(r.total.mix, 50 * 24 * 1.15, 'mix');                       // 1380 µL
  near(r.mg, r.total.gel * 8.6 / 1000, 'mg');                     // 9.66 mg
  assert.strictEqual(r.thaw, 3); near(r.spare, 1500 - r.total.gel, 'spare');
  assert.deepStrictEqual(r.warn, []);
  assert.strictEqual(r.runAliquot, 1500);
});

t('a % of this lot is a mg/mL that depends on the lot: 50% of 8.6 = 4.3 mg/mL, soft', () => {
  const r = G.dome(base({ target: { mode: 'pct', value: 50 } }));
  near(r.final, 4.3, 'final'); near(r.gelUl, 25, 'gel'); near(r.mediumUl, 20, 'medium');
  assert(r.warn.includes('soft') && r.warn.includes('pctUsed') && !r.warn.includes('noGel'));
  const r2 = G.dome(base({ lot: 11.8, target: { mode: 'pct', value: 50 } }));
  near(r2.final, 5.9, 'same % of another lot');
});

t('same mg/mL as the last lot: 70% of 10.4 = 7.28 mg/mL → 84.65% of an 8.6 lot', () => {
  const r = G.dome(base({ target: { mode: 'prev', prevLot: 10.4, prevPct: 70 } }));
  near(r.final, 7.28, 'final'); near(r.pctOfLot, 7.28 / 8.6 * 100, 'pct'); near(r.gelUl, 7.28 * 50 / 8.6, 'gel');
  assert(!r.warn.includes('pctUsed'));
});

t('cells given as a count and a density: 5000 cells at 1e6/mL = 5 µL', () => {
  const r = G.dome(base({ cellMode: 'count', cells: 5000, density: 1e6 }));
  near(r.cellUl, 5, 'cell µL'); near(r.totalCells, 5000 * 24 * 1.15, 'cells');
  const bad = G.dome(base({ cellMode: 'count', cells: 5000, density: null }));
  assert(!bad.ok && bad.err.some((e) => e.k === 'density'));
});

t('too much liquid with the cells: infeasible, with the highest mg/mL and the most cell volume', () => {
  const r = G.dome(base({ target: { mode: 'mgml', value: 8 }, cellUl: 10 }));
  // gel 8 × 50 / 8.6 = 46.51; with 10 µL cells → −6.5 µL medium
  assert(!r.ok && r.infeasible);
  near(r.maxConc, 8.6 * 40 / 50, 'max');      // 6.88
  near(r.cellMax, 50 - 400 / 8.6, 'cell max'); // 3.49
});

t('target above the lot itself is refused; undiluted gel with no cells is allowed', () => {
  const r = G.dome(base({ target: { mode: 'mgml', value: 9 } }));
  assert(!r.ok && r.tooHigh);
  const r2 = G.dome(base({ target: { mode: 'mgml', value: 8.6 }, cellUl: 0 }));
  assert(r2.ok); near(r2.mediumUl, 0, 'no medium'); near(r2.gelUl, 50, 'all gel');
});

t('gel limits: < 3 mg/mL may not gel, > 13 thick, lot outside the usual ranges', () => {
  assert(G.dome(base({ target: { mode: 'mgml', value: 2.5 } })).warn.includes('noGel'));
  assert(G.dome(base({ target: { mode: 'mgml', value: 3 } })).warn.includes('soft'));
  assert(!G.dome(base({ target: { mode: 'mgml', value: 3 } })).warn.includes('noGel'));
  assert(!G.dome(base({ target: { mode: 'mgml', value: 5 }, floor: 4 })).warn.includes('soft'));
  const hc = G.dome(base({ lot: 20, target: { mode: 'mgml', value: 15 } }));
  assert(hc.warn.includes('thick') && !hc.warn.includes('lotOdd'));
  assert(G.dome(base({ lot: 15 })).warn.includes('lotOdd'));
  assert(G.dome(base({ lot: 6.5, target: { mode: 'mgml', value: 5 } })).warn.includes('lotOdd'));
});

t('input checks: wells over the plate, fractions of a dome, missing lot', () => {
  assert(G.dome(base({ wells: 25 })).err.some((e) => e.k === 'wells'));
  assert(G.dome(base({ domesPerWell: 1.5 })).err.some((e) => e.k === 'domesPerWell'));
  assert(G.dome(base({ lot: null })).err.some((e) => e.k === 'lot'));
  assert(G.dome(base({ target: { mode: 'pct', value: 120 } })).err.some((e) => e.k === 'target'));
});

t('coating by µg/cm²: 8.7 µg/cm² on 2 × 6-well, 1 mL/well, +10%', () => {
  const r = G.coat({ lot: 8.6, mode: 'ugcm2', value: 8.7, plate: '6', volPerWell: 1, wells: 6, plates: 2, extra: 10 });
  assert(r.ok);
  near(r.solution, 13.2, 'mL solution');                 // 12 × 1.1
  near(r.ugml, 8.7 * 9.5, 'µg/mL');                      // 82.65
  near(r.gel, 13.2 * 82.65 / 8.6, 'gel µL');             // 126.86
  near(r.diluent, 13200 - r.gel, 'medium');
  near(r.ugcm2, 8.7, 'back to µg/cm²');
  assert.deepStrictEqual(r.warn, []);
});

t('coating by the CoA dilution factor: 300 µL per 25 mL, 1 mL per 6-well well', () => {
  const r = G.coat({ lot: 9, mode: 'coa', value: 300, plate: '6', volPerWell: 1, wells: 6, plates: 4, extra: 0 });
  near(r.solution, 24, 'mL'); near(r.gel, 24 * 300 / 25, 'gel');        // 288 µL
  near(r.ugml, 300 / 25 * 9, 'µg/mL');                                   // 108
  near(r.ugcm2, 108 / 9.5, 'µg/cm²');                                    // 11.4
  const noLot = G.coat({ lot: null, mode: 'coa', value: 300, plate: '6', volPerWell: 1, wells: 6, plates: 1, extra: 0 });
  assert(noLot.ok && noLot.ugcm2 == null);
  assert(G.coat({ lot: 9, mode: 'coa', value: 30, plate: '6', volPerWell: 1, wells: 6, plates: 1, extra: 0 }).warn.includes('oddCoa'));
});

t('coating by µg/mL, 1:N, and an undiluted gel layer', () => {
  const a = G.coat({ lot: 10, mode: 'ugml', value: 100, plate: '24', volPerWell: 0.5, wells: 24, plates: 1, extra: 0 });
  near(a.gel, 12 * 100 / 10, 'µg/mL gel');            // 120 µL in 12 mL
  const b = G.coat({ lot: 10, mode: 'ratio', value: 100, plate: '24', volPerWell: 0.5, wells: 24, plates: 1, extra: 0 });
  near(b.gel, 120, '1:100'); near(b.ugml, 100, '1:100 of 10 mg/mL');
  const c = G.coat({ lot: 10, mode: 'layer', value: 50, plate: '96', wells: 96, plates: 1, extra: 10 });
  near(c.gelPerWell, 16, 'layer per well'); near(c.gel, 16 * 96 * 1.1, 'layer run'); near(c.ugcm2, 500, 'layer µg/cm²');
  assert(G.coat({ lot: 10, mode: 'ratio', value: 2, plate: '24', volPerWell: 0.5, wells: 24, plates: 1, extra: 0 }).warn.includes('gels'));
  assert(G.coat({ lot: 10, mode: 'ugml', value: 100, plate: '96', volPerWell: 0.01, wells: 96, plates: 1, extra: 0 }).warn.includes('lowVolume'));
});

t('aliquots: fixed rows, the first open row fills the vial, shortfall and leftovers', () => {
  const r = G.aliquots({ vial: 10, lot: 8.6, loss: 100, rows: [{ size: 1500, count: 2 }, { size: 150, count: 6 }, { size: 500, count: null }] });
  assert(r.ok); assert.deepStrictEqual(r.rows.map((x) => x.n), [2, 6, 12]);   // 9900 − 3000 − 900 = 6000 = 12 × 500
  near(r.left, 0, 'left'); assert.strictEqual(r.tubes, 20); near(r.rows[0].mg, 12.9, 'mg per tube');
  const over = G.aliquots({ vial: 5, loss: 100, rows: [{ size: 1000, count: 5 }] });
  assert(over.warn.includes('over')); near(over.left, -100, 'short');
  const two = G.aliquots({ vial: 10, loss: 0, rows: [{ size: 300, count: null }, { size: 200, count: null }] });
  assert.deepStrictEqual(two.rows.map((x) => x.n), [33, 0]); assert(two.warn.includes('twoFill'));
  const room = G.aliquots({ vial: 10, loss: 0, rows: [{ size: 1000, count: 3 }] });
  assert(room.warn.includes('roomLeft'));
  assert(!G.aliquots({ vial: 10, loss: 20000, rows: [{ size: 100, count: null }] }).ok);
});

t('nice sizes and 200 random dome plans: volumes add up, final mg/mL is what was asked', () => {
  assert.strictEqual(G.nice(126.9), 150); assert.strictEqual(G.nice(1123), 1500); assert.strictEqual(G.nice(6200), 7000);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 200; i++) {
    const lot = 6 + rnd() * 16, dome = 5 + rnd() * 60, cellUl = rnd() * dome * 0.3, target = 2 + rnd() * (lot - 2);
    const r = G.dome(base({ lot, dome, cellUl, target: { mode: 'mgml', value: target } }));
    if (!r.ok) { assert(r.infeasible); assert(r.maxConc < target); continue; }
    near(r.gelUl + r.mediumUl + r.cellUl, dome, 'adds up', 1e-9);
    near(r.gelUl * lot / dome, target, 'final', 1e-9);
    assert(r.mediumUl >= 0);
  }
});

console.log(`\n${n} tests passed`);
