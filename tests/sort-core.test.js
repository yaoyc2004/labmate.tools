/* Maths of 7.4 Cell Sorting Planner (tools/sort-planner/sort-core.js), in Node.
   Run from the repo root:  node tests/sort-core.test.js
   Expected numbers are worked by hand in the comments. */
const assert = require('assert');
const S = require('../tools/sort-planner/sort-core.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, what, tol) => assert(Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const base = () => ({
  pops: [{ name: 'CD4', freq: 0.3 * 0.6 * 0.9, need: 1e6 }, { name: 'Treg', freq: 0.3 * 0.6 * 0.1, need: 2e5 }],
  live: 80, recovery: 50, margin: 25, samples: 1, sorter: 'aria', mode: 'purity', rate: 18000, conc: 20e6, mlPerM: 1, serum: 20, colors: 4
});

t('frequencies: every number is a percentage, multiplied along the gates', () => {
  near(S.parseFreq('30 × 60 × 10'), 0.018, '30×60×10');
  near(S.parseFreq('30% > 60% > 10%'), 0.018, 'with % and >');
  near(S.parseFreq('30*60'), 0.18, 'asterisk');
  near(S.parseFreq('80, 60'), 0.48, 'comma list');
  near(S.parseFreq('0.5'), 0.005, '0.5 means 0.5 %');
  near(S.parseFreq('2,5'), 0.025, 'decimal comma');
  assert.strictEqual(S.parseFreq(''), null);
  assert(isNaN(S.parseFreq('abc'))); assert(isNaN(S.parseFreq('120'))); assert(isNaN(S.parseFreq('0')));
});

t('cell counts: 2e6, 2×10^6, 2M, 500k, 1.5 million, 2,000,000', () => {
  [['2e6', 2e6], ['2×10^6', 2e6], ['2 x 10^6', 2e6], ['2M', 2e6], ['500k', 5e5], ['1.5 million', 1.5e6], ['2,000,000', 2e6], ['1,5M', 1.5e6], ['3e7 cells', 3e7]]
    .forEach(([s, v]) => near(S.parseCount(s), v, s));
  assert.strictEqual(S.parseCount(''), null); assert(isNaN(S.parseCount('lots')));
});

t('worked example: the rarest population sets the number (Tregs: 2e5 ÷ (1.8% × 80% × 50%) × 1.25 = 3.4722e7)', () => {
  const r = S.plan(base());
  assert(r.ok);
  assert.strictEqual(r.limiting, 1);
  near(r.startNoMargin, 2e5 / (0.018 * 0.8 * 0.5), 'no margin');            // 2.7778e7
  near(r.start, 2e5 / (0.018 * 0.8 * 0.5) * 1.25, 'start');                 // 3.4722e7
  near(r.rows[0].startNoMargin, 1e6 / (0.162 * 0.8 * 0.5), 'CD4 alone');   // 1.5432e7
  near(r.sampleMl, r.start / 20e6, 'sample mL');                            // 1.736 mL
  near(r.sortMin, r.start / 18000 / 60, 'sort min');                        // 32.15 min
  near(r.rows[1].sorted, 2e5 * 1.25, 'Treg sorted = need × (1 + extra)');
  near(r.rows[0].sorted, r.start * 0.162 * 0.8 * 0.5, 'CD4 sorted');        // 2.25e6
  assert.strictEqual(r.tests, 35);                                          // ceil(34.72)
  near(r.stainUl, 3500, 'stain µL');
});

t('booking: 30 + 30 + 5 + sort + 2 + 30 → rounded up to 30 min', () => {
  const r = S.plan(base());
  near(r.totalMin, 30 + 30 + 5 + r.sortMin + 2 + 30, 'total');              // 129.15
  assert.strictEqual(r.bookMin, 150);
  const r2 = S.plan(Object.assign(base(), { colors: 9, samples: 3, times: { purity: 5 } }));
  // panel 60 min, sorting ×3, changes 2×3, purity 5 × (2 tubes × 3 samples)
  near(r2.totalMin, 30 + 60 + 5 + 3 * r.sortMin + 6 + 30 + 30, 'with 3 samples, 9 colors, purity');
  assert.strictEqual(r2.bookMin, Math.ceil(r2.totalMin / 30) * 30);
  near(r2.totalStart, 3 * r.start, 'total cells');
  assert.strictEqual(S.plan(Object.assign(base(), { sorter: 'srt' })).parts[0].min, 20, 'SRT start-up 20 min');
});

t('collection tube: smallest that holds preload + sheath at 80%, 15 mL only for ≤ 2 ways on an Aria', () => {
  const r = S.plan(base());
  // CD4: 2.25e6 sorted × 1 mL/1e6 = 2.25 mL → 5 mL tube (0.5 + 2.25 ≤ 4); Treg 0.25 mL → 1.5 mL tube (0.2 + 0.25 ≤ 1.2)
  assert.strictEqual(r.rows[0].pick.tube.id, '5'); assert.strictEqual(r.rows[1].pick.tube.id, '1.5');
  near(r.rows[0].finalMl, 2.75, 'CD4 ends at'); near(r.rows[0].serumEnd, 20 * 0.5 / 2.75, 'serum diluted');
  const aria = S.sorter('aria');
  assert.strictEqual(S.pickTube(6, aria, 2).tube.id, '15');
  const four = S.pickTube(6, aria, 4);                                      // 15 mL not allowed 4-way → 2 × 5 mL
  assert.strictEqual(four.tube.id, '5'); assert.strictEqual(four.count, 2); assert(four.swap);
  near(S.pickTube(0.5, aria, 2).preload + 0.5, 0.7, '1.5 mL tube');
});

t('yield mode sorts 1.5 drops: 1.5× the sheath in the tube', () => {
  const p = S.plan(base()), y = S.plan(Object.assign(base(), { mode: 'yield' }));
  near(y.rows[0].depositMl, 1.5 * p.rows[0].depositMl, 'deposit');
});

t('warnings: too many populations, overlapping frequencies, too few stained, rare, long sort', () => {
  const pops = [1, 2, 3, 4, 5].map((i) => ({ name: 'p' + i, freq: 0.3, need: 1e5 }));
  const r = S.plan(Object.assign(base(), { pops }));
  assert(r.warn.includes('tooManyPops')); assert(r.warn.includes('freqOver100'));
  const s1 = S.plan(Object.assign(base(), { stained: 3e7 }));                // between 2.78e7 and 3.47e7
  assert.strictEqual(s1.stainedOk, false); assert(s1.warn.includes('stainedNoMargin'));
  const s2 = S.plan(Object.assign(base(), { stained: 1e7 }));
  assert(s2.warn.includes('stainedShort'));
  assert.strictEqual(S.plan(Object.assign(base(), { stained: 4e7 })).stainedOk, true);
  const rare = S.plan(Object.assign(base(), { pops: [{ freq: 0.0005, need: 1e4 }] }));
  assert(rare.warn.includes('rare'));                                        // 0.05% × 80% = 0.04%
  assert(S.plan(Object.assign(base(), { rate: 1000 })).warn.includes('longSort'));
});

t('errors name the fields that are missing or out of range', () => {
  const r = S.plan(Object.assign(base(), { live: 0, recovery: 120, rate: null, pops: [{ freq: NaN, need: 1e5 }] }));
  assert(!r.ok);
  ['live', 'recovery', 'rate', 'freq0'].forEach((k) => assert(r.err.includes(k), k));
  assert(!S.plan(Object.assign(base(), { pops: [] })).ok);
  assert(!S.plan(Object.assign(base(), { samples: 1.5 })).ok);
});

t('minimum sample volume 250 µL', () => {
  const r = S.plan(Object.assign(base(), { pops: [{ freq: 0.5, need: 1e5 }], margin: 0 }));   // 1e5/(0.5×0.8×0.5) = 5e5 cells → 25 µL
  near(r.sampleMl, 0.025, 'raw'); near(r.resuspendMl, 0.25, 'floor');
});

t('nozzle comparison uses each nozzle\'s defaults; suggestion is the smallest nozzle that fits the cell', () => {
  const c = S.compare(base(), 18);
  assert.deepStrictEqual(c.map((x) => x.um), [70, 85, 100, 130]);
  near(c[2].plan.sortMin, c[2].plan.start / 6000 / 60, '100 µm sort');
  assert.deepStrictEqual(c.map((x) => x.fits), [false, false, true, true]);
  assert.strictEqual(S.suggestNozzle('aria', 12), 70);
  assert.strictEqual(S.suggestNozzle('aria', 16), 85);
  assert.strictEqual(S.suggestNozzle('aria', 40), null);
});

t('library: every nozzle has a rate, a concentration, a sheath volume and sources (or is the custom entry)', () => {
  S.SORTERS.forEach((s) => {
    assert(s.ways >= 2 && s.tubes['5'], s.id);
    s.nozzles.forEach((nz) => {
      assert(nz.rate > 0 && nz.conc > 0 && nz.mlPerM > 0 && nz.cell > 0, s.id + nz.um);
      if (s.id !== 'custom') assert(nz.src.length && nz.src.every((k) => S.SRC[k] && /^https:\/\//.test(S.SRC[k].u)), s.id + nz.um + ' sources');
    });
  });
  assert.strictEqual(S.hm(150), '2 h 30 min'); assert.strictEqual(S.hm(45), '45 min'); assert.strictEqual(S.hm(120), '2 h');
});

console.log(`\n${n} tests passed`);
