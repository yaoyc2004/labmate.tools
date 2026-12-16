/* Maths of 2.9 Drug Treatment Planner (tools/drug-treatment/treat-core.js), in Node.
   Run from the repo root:  node tests/treat-core.test.js
   Expected numbers are worked by hand in the comments. */
const assert = require('assert');
const T = require('../tools/drug-treatment/treat-core.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, what, tol) => assert(Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const ima = () => ({ name: 'Imatinib', solvent: 'dmso', mass: 10e-3, fw: T.fw({ mw: 493.60, salt: 'mesylate' }).fw, purity: 100, stock: 10e-3, share: 0.1, doses: T.doses({ top: 10, unit: 'µM', fold: 3, n: 8 }) });
const tra = () => ({ name: 'Trametinib', solvent: 'dmso', mass: 1e-3, fw: T.fw({ mw: 615.39, salt: 'dmso' }).fw, purity: 100, stock: 10e-3, share: 0.1, doses: T.doses({ top: 100, unit: 'nM', fold: 3, n: 8 }) });
const base = (comps) => ({ comps: comps || [ima(), tra()], design: 'each', mode: 'add', vFinal: 200, vAdd: 100, reps: 3, plates: 1, extra: 20, minPip: 1, limit: 0.5 });

t('formula weight: free base + salt × n + water × n, or the batch MW', () => {
  near(T.fw({ mw: 493.60, salt: 'mesylate' }).fw, 589.706, 'imatinib mesylate');            // 493.60 + 96.106
  near(T.fw({ mw: 543.52, salt: 'hcl' }).fw, 579.981, 'doxorubicin HCl');                  // 543.52 + 36.461
  near(T.fw({ mw: 615.39, salt: 'dmso' }).fw, 693.523, 'trametinib DMSO solvate');         // + 78.133
  near(T.fw({ mw: 400, salt: 'hcl', saltN: 2, water: 1 }).fw, 400 + 72.922 + 18.015, '2HCl·H2O');
  near(T.fw({ mw: 400, salt: 'sulfate', saltN: 0.5 }).fw, 449.0395, 'hemisulfate');        // 400 + 98.079/2
  near(T.fw({ mw: 300, salt: 'na' }).fw, 321.982, 'sodium salt replaces H');
  const lab = T.fw({ mw: 493.60, salt: 'mesylate', labelMw: 607.7 });                       // a hydrated batch
  assert.strictEqual(lab.fw, 607.7); assert.strictEqual(lab.from, 'label'); assert(lab.mismatch);
  assert(!T.fw({ mw: 493.60, salt: 'mesylate', labelMw: 589.71 }).mismatch);
  near(T.fw({ mw: 493.60, salt: 'mesylate' }).saltShare, 96.106 / 589.706, 'salt share');  // 16.3%
  assert.strictEqual(T.fw({}).fw, null);
});

t('dose series: top × fold^−i, or a list sorted high to low', () => {
  const d = T.doses({ top: 10, unit: 'µM', fold: 3, n: 4 });
  [10e-6, 10e-6 / 3, 10e-6 / 9, 10e-6 / 27].forEach((v, i) => near(d[i], v, 'dose ' + i));
  assert.deepStrictEqual(T.doses({ list: '1, 10 ; 5', unit: 'nM' }).map((x) => +x.toPrecision(6)), [10e-9, 5e-9, 1e-9]);
  assert.strictEqual(T.doses({ list: '1, x', unit: 'nM' }), null);
  assert.strictEqual(T.doses({ top: 10, unit: 'µM', fold: 1, n: 3 }), null);
  assert.strictEqual(T.doses({ top: 10, unit: 'µM', n: 1 }).length, 1);
});

t('stock: 10 mg imatinib mesylate at 10 mM = 1.6958 mL DMSO; purity lowers it; mg per mL to weigh', () => {
  const r = T.plan(base());
  assert(r.ok);
  near(r.comps[0].stockUl, 10e-3 / 589.706 / 10e-3 * 1e6, 'imatinib µL');   // 1695.76 µL
  near(r.comps[1].stockUl, 1e-3 / 693.523 / 10e-3 * 1e6, 'trametinib µL');  // 144.19 µL
  near(r.comps[0].weigh1mL, 5.89706, 'mg for 1 mL of 10 mM');
  const c = ima(); c.purity = 98;
  near(T.plan(base([c])).comps[0].stockUl, 10e-3 * 0.98 / 589.706 / 10e-3 * 1e6, '98% pure');
});

t('every dose is made at 1000× in DMSO for 0.1%; working solutions 1 µL into 499 µL (2×, scaled up from 360 µL)', () => {
  const r = T.plan(base());
  const A = r.comps[0];
  near(A.mult, 1000, 'mult'); near(A.dil[0], 10e-3, 'top in DMSO = the 10 mM stock');
  assert.strictEqual(r.k, 2);
  const w = r.tr[0];                                    // imatinib 10 µM
  near(w.vNeed, 3 * 100 * 1.2, 'needed');                // 360 µL
  near(w.vw, 500, 'made');                               // 1 µL ÷ (2 × 0.1%) = 500 µL
  near(w.parts[0].vol, 1, 'DMSO dilution'); near(w.mediumUl, 499, 'medium');
  assert(w.scaled);
  const v = r.tr.filter((x) => x.vehicle);
  assert.strictEqual(v.length, 1);                       // both compounds at 0.1% DMSO share one vehicle
  near(v[0].solventPct, 0.1, 'vehicle %'); assert.strictEqual(v[0].parts[0].lv, -1);
  assert.strictEqual(r.totalWells, 17 * 3);
  r.tr.forEach((x) => near(x.solventPct, 0.1, 'every well 0.1%'));
});

t('dilutions in DMSO: top dose straight from the stock, then 3.4 µL + 6.8 µL steps; volumes balance', () => {
  const A = T.plan(base()).comps[0];
  assert.strictEqual(A.doseTube[0], 'stock');
  assert.strictEqual(A.tubes.length, 7);
  A.tubes.forEach((tb) => {
    near(tb.fold, 3, 'fold'); near(tb.transfer, 3.4, 'take'); near(tb.solvent, 6.8, 'DMSO'); near(tb.total, 10.2, 'total');
    near(tb.conc * tb.total, (tb.from === 'stock' ? 10e-3 : A.tubes.find((x) => x.label === tb.from).conc) * tb.transfer, 'mass balance ' + tb.label);
    assert(tb.left >= T.DEAD - 1e-9, 'left ' + tb.left);
  });
  near(A.stockUse, 1 + 3.4 + 2, 'stock use');            // dose 1 (1 µL) + tube 2 (3.4) + dead volume
  assert.deepStrictEqual(A.aliquot, { size: 10, n: 169 });
});

t('a 100-fold step from the stock gets a 1 mM pre-dilution so no volume is below 1 µL', () => {
  const B = T.plan(base()).comps[1];
  near(B.dil[0], 100e-6, 'top 100 nM × 1000 = 100 µM');
  const p = B.tubes[0];
  assert(p.pre); near(p.conc, 1e-3, 'P1'); near(p.transfer, 1, 'take'); near(p.total, 10, 'total');
  assert.strictEqual(B.tubes[1].from, 'P1'); near(B.tubes[1].fold, 10, 'P1 → top');
  B.tubes.forEach((tb) => assert(tb.transfer >= 1 - 1e-9));
  // a 100× step in one go needs ≥ 100 µL of the top dilution; with that much needed it goes direct
  const big = base([tra()]); big.reps = 96; big.plates = 4;   // 96 × 4 × 100 µL × 1.2 = 46 mL → 92 µL from each tube: the top tube is over 100 µL
  const D = T.plan(big).comps[0];
  assert(!D.tubes[0].pre, 'direct when the volume allows'); assert(D.tubes[0].transfer >= 1);
});

t('chain: pre-dilutions in 10-fold steps for a 10 000-fold drop', () => {
  const ch = T.chain(10e-3, 1e-6, 20, 1);                // 10 mM → 1 µM, 20 µL wanted
  const concs = ch.tubes.map((x) => x.conc);
  assert.strictEqual(concs[concs.length - 1], 1e-6);
  ch.tubes.forEach((x) => assert(x.transfer >= 1 - 1e-9));
  assert(ch.tubes.filter((x) => x.pre).length >= 1);
  assert(ch.take >= 1);
});

t('combination: each drug brings 0.1%, every well 0.2%; plain DMSO stands in for the missing drug', () => {
  const o = base(); o.design = 'matrix';
  const r = T.plan(o);
  assert.strictEqual(r.tr.length, 9 * 9);                // (8 + none) × (8 + none), the none × none is the vehicle
  r.tr.forEach((x) => { near(x.solventPct, 0.2, 'well'); assert.strictEqual(x.parts.length, 2); });
  const alone = r.tr.find((x) => x.lv[0] === 0 && x.lv[1] === -1);
  near(alone.parts[1].vol, alone.parts[0].vol, 'plain DMSO = drug DMSO');
  assert(r.warn.includes('aboveTarget')); assert(r.warn.includes('over96'));
  o.limit = 0.15; assert(T.plan(o).warn.includes('overLimit'));
  const one = base([ima()]); one.design = 'matrix'; assert(!T.plan(one).ok);
});

t('stock too weak for the top dose, not enough stock, solubility', () => {
  const c = ima(); c.doses = T.doses({ top: 50, unit: 'µM', fold: 3, n: 4 });    // 50 µM × 1000 = 50 mM > 10 mM
  const r = T.plan(base([c]));
  assert(r.comps[0].tooDilute); assert(r.warn.includes('tooDilute')); assert(!r.ready);
  const s = tra(); s.mass = 0.01e-3; s.stock = 1e-3;     // 10 µg → 14.4 µL of 1 mM
  const r2 = T.plan(Object.assign(base([s]), { reps: 40, plates: 3 }));
  assert(r2.warn.includes('tinyStock'));
  const q = ima(); q.solubility = 5e-3;
  assert(T.plan(base([q])).warn.includes('solubility'));
  const big = Object.assign(base([ima()]), { reps: 96, plates: 100 });   // the top dose is the stock itself: 96 × 100 × 100 µL × 1.2 × 0.2% = 2.3 mL > 1.7 mL
  assert(T.plan(big).comps[0].notEnough);
});

t('straight into the well: 0.1% of 2 mL is 2 µL; of 200 µL is 0.2 µL, so a 10× working solution instead', () => {
  const o = base([ima()]); o.mode = 'direct'; o.vFinal = 2000;
  let r = T.plan(o);
  assert.strictEqual(r.mode, 'direct'); assert(!r.auto);
  near(r.comps[0].need[1], 3 * 2 * 1.2, 'per dose tube');   // 3 wells × 2 µL × 1.2
  o.vFinal = 200; r = T.plan(o);
  assert(r.auto); assert.strictEqual(r.mode, 'add'); near(r.k, 10, '10×'); near(r.vAdd, 20, '20 µL');
  assert(r.warn.includes('autoWorking'));
});

t('replace mode is 1×; different shares get their own vehicle; inputs are checked', () => {
  const o = base(); o.mode = 'replace';
  let r = T.plan(o); assert.strictEqual(r.k, 1);
  near(r.tr[0].vw, 1000, '1 µL at 0.1% → 1 mL');
  const c = tra(); c.share = 0.2;
  r = T.plan(base([ima(), c]));
  assert.strictEqual(r.tr.filter((x) => x.vehicle).length, 2); assert(r.warn.includes('severalVehicles'));
  const bad = base(); bad.vFinal = 0; bad.comps[0].fw = null;
  const e = T.plan(bad); assert(!e.ok);
  assert(e.err.some((x) => x.k === 'vFinal')); assert(e.err.some((x) => x.k === 'mw' && x.c === 0));
});

t('rounding: volumes go up to a step a pipette can be set to', () => {
  assert.strictEqual(T.niceUp(1.01), 1.05); assert.strictEqual(T.niceUp(3.333), 3.4); assert.strictEqual(T.niceUp(12.2), 12.5);
  assert.strictEqual(T.niceUp(361), 365); assert.strictEqual(T.niceUp(1201), 1210); assert.strictEqual(T.niceUp(2), 2);
  const c = T.conc(4.5724737e-9); assert.strictEqual(c.u, 'nM'); near(c.v, 4.5724737, 'nM');
});

t('random plans: every volume ≥ the smallest pipetted, every tube has its dead volume left, every well gets its dose and the same solvent', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let k = 0; k < 300; k++) {
    const mk = () => ({ name: 'x', solvent: pick(['dmso', 'dmso', 'etoh']), mass: pick([0.5, 1, 5, 10, 25]) * 1e-3, fw: 200 + rnd() * 600, purity: 100,
      stock: pick([1, 5, 10, 20, 50]) * 1e-3, share: pick([0.05, 0.1, 0.2, 0.25]),
      doses: T.doses({ top: pick([0.01, 0.1, 1, 10]), unit: 'µM', fold: pick([2, 3, 10]), n: 1 + Math.floor(rnd() * 10) }) });
    const o = { comps: [mk(), mk()], design: pick(['each', 'matrix']), mode: pick(['add', 'replace', 'direct']), vFinal: pick([100, 200, 1000, 2000]),
      vAdd: 0, reps: 1 + Math.floor(rnd() * 4), plates: 1 + Math.floor(rnd() * 3), extra: pick([0, 10, 20]), minPip: pick([0.5, 1, 2]), limit: 0.5 };
    o.vAdd = o.vFinal / pick([1, 2, 5, 10]);
    const r = T.plan(o); assert(r.ok);
    r.comps.forEach((c) => {
      if (c.tooDilute) { assert(c.dil[0] > c.stock); return; }
      c.tubes.forEach((tb) => {
        assert(tb.transfer >= o.minPip - 1e-9, 'transfer ' + tb.transfer);
        assert(tb.left >= T.DEAD - 1e-6, 'left ' + tb.left);
        assert(Math.abs(tb.transfer + tb.solvent - tb.total) < 1e-6);
      });
      c.doses.forEach((d, di) => {                     // the tube a dose is drawn from holds dose × 100 / share
        const tb = c.doseTube[di], cc = tb === 'stock' ? c.stock : c.tubes.find((x) => x.label === tb).conc;
        near(cc, d * c.mult, 'tube conc', 1e-9);
      });
    });
    if (r.comps.some((c) => c.tooDilute)) continue;
    const sol = r.tr.filter((x) => !x.medium).map((x) => x.solventPct);
    if (r.design === 'matrix') sol.forEach((v) => near(v, sol[0], 'same solvent in every well'));
    r.tr.forEach((x) => x.parts.forEach((p) => {
      const c = r.comps[p.c];
      if (r.mode !== 'direct') {
        assert(p.vol >= o.minPip - 1e-9, 'working draw ' + p.vol);
        assert(x.vw >= x.vNeed - 1e-6);
        if (p.lv >= 0) near(c.dil[p.lv] * p.vol / x.vw / r.k, c.doses[p.lv], 'dose in the well', 1e-9);
        near(p.vol / x.vw / r.k * 100, c.share, 'solvent share', 1e-9);
      } else assert(o.vFinal * c.share / 100 >= o.minPip - 1e-9);
    }));
  }
});

console.log(n + ' tests passed');
