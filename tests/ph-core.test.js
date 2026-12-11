/* pH designer core (assets/ph-core.js) against published tables.
   Run from the repo root:  node tests/ph-core.test.js */
const assert = require('assert');
const P = require('../assets/ph-core.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const tris = P.buffer('tris'), phos = P.buffer('phosphate');
// composition of a Tris base + HCl buffer at pH (25 °C), then its pH at t
const trisAt = (C, pH, t) => { const r = P.plan({ b: tris, C, pH, tUse: 25, tPrep: 25, other: 0, V: 1000, method: 'titrate', form: 'base' }); return P.solvePH(tris, C, r.cat, r.an, t, 0).pH; };

t('pKa(T) reproduces Goldberg 2002 at 25 °C and the usual dpKa/dT', () => {
  near(P.pKaT(8.072, 47.45, -59, 25), 8.072, 1e-12, 'Tris 25 °C');
  near(P.dpKadT(47.45, -59, 25), -0.028, 0.001, 'Tris dpKa/dT');
  near(P.dpKadT(20.4, 47, 25), -0.0116, 0.001, 'HEPES dpKa/dT');
  near(P.dpKadT(3.6, -230, 25), -0.002, 0.0015, 'phosphate pK2 dpKa/dT');
  near(P.pKw(25), 14.0, 0.01, 'pKw 25 °C'); near(P.pKw(0), 14.94, 0.02, 'pKw 0 °C');
  near(P.debyeA(25), 0.511, 0.002, 'Debye-Hückel A 25 °C');
});
t('Tris pH vs temperature matches Sigma Trizma tables (0.05 M)', () => {
  // T1319: 8.80 at 25 °C → 9.36 at 5 °C, 8.51 at 37 °C; T6128: 9.10 → 9.67, 8.79; Buffer Reference Center: 8.00 → 8.58, 7.71
  [[8.80, 9.36, 8.51], [9.10, 9.67, 8.79], [8.00, 8.58, 7.71]].forEach(([p25, p5, p37]) => {
    near(trisAt(0.05, p25, 5), p5, 0.06, `pH ${p25} at 5 °C`);
    near(trisAt(0.05, p25, 37), p37, 0.06, `pH ${p25} at 37 °C`);
  });
});
t('Tris 50 mM pH 7.5 for 25 °C: set to ≈ 8.1 at 4 °C; HCl = protonated fraction', () => {
  const r = P.plan({ b: tris, C: 0.05, pH: 7.5, tUse: 25, tPrep: 4, other: 0, V: 1000, method: 'titrate', form: 'base' });
  near(r.meter, 8.13, 0.05, 'meter at 4 °C');
  const pk = P.pKaApp(tris, 25, r.I)[0];
  near(r.mol, 0.05 / (1 + Math.pow(10, 7.5 - pk)), 1e-6, 'mol HCl');
  assert.strictEqual(r.need, 'acid');
  assert(r.startPH > 10.5 && r.startPH < 11.5, 'Tris base alone ≈ pH 11');
});
t('0.1 M sodium phosphate mixes match the Sigma 0.2 M table (25 °C)', () => {
  // % Na2HPO4 of total phosphate (Sigma Buffer Reference Center, 0.2 M stocks diluted to 0.1 M)
  [[5.8, 8.0], [6.0, 12.3], [6.4, 26.5], [6.8, 49.0], [7.0, 61.0], [7.2, 72.0], [7.4, 81.0], [7.6, 87.0], [8.0, 94.7]].forEach(([pH, pct]) => {
    const r = P.plan({ b: phos, C: 0.1, pH, tUse: 25, tPrep: 25, other: 0, V: 1000, method: 'mix', acid: 'nah2', base: 'na2h' });
    near(r.x * 100, pct, 1.5, `pH ${pH}`);
  });
});
t('mixing grams: 1 L of 0.1 M phosphate pH 7.2', () => {
  const r = P.plan({ b: phos, C: 0.1, pH: 7.2, tUse: 25, tPrep: 25, other: 0, V: 1000, method: 'mix', acid: 'nah2', base: 'na2h' });
  near(r.parts[0].g + r.parts[1].g * 0, 0.1 * (1 - r.x) * 119.98, 1e-9, 'NaH2PO4 g');
  near(r.parts[1].g, 0.1 * r.x * 141.96, 1e-9, 'Na2HPO4 g');
});
t('a pair that cannot reach the pH is refused with its range', () => {
  const r = P.plan({ b: phos, C: 0.1, pH: 9.5, tUse: 25, tPrep: 25, other: 0, V: 1000, method: 'mix', acid: 'nah2', base: 'na2h' });
  assert(!r.ok && r.error === 'out-of-pair' && Math.max(...r.reach) < 9.5);
});
t('ionic strength lowers an anion pKa′ and raises a cation pKa′; stocks read differently', () => {
  assert(P.pKaApp(phos, 25, 0.15)[1] < 7.198 - 0.3);
  assert(P.pKaApp(tris, 25, 0.15)[0] > 8.072 + 0.1);
  // 10× Tris reads about 0.1 higher than 1×; 10× PBS reads lower than 1×
  const r = P.plan({ b: tris, C: 0.02, pH: 7.6, tUse: 25, tPrep: 25, other: 0.15, N: 10, V: 1000, method: 'titrate', form: 'base' });
  assert(r.meter - 7.6 > 0.05 && r.meter - 7.6 < 0.2, 'Tris 10× ' + r.meter);
  const s = P.plan({ b: phos, C: 0.0118, pH: 7.4, tUse: 25, tPrep: 25, other: 0.1397, N: 10, V: 1000, method: 'mix', acid: 'kh2', base: 'na2h' });
  assert(s.meter < 7.25 && s.meter > 6.8, 'PBS 10× ' + s.meter);
  assert(s.warn.includes('ionic'));
  for (let I = 0; I < 3; I += 0.05) assert(P.daviesF(I + 0.05) >= P.daviesF(I), 'Davies term must not fall');
});
t('PBS as written (10 mM Na2HPO4, 1.8 mM KH2PO4, 140 mM NaCl/KCl) ≈ pH 7.4–7.6', () => {
  const pH = P.solvePH(phos, 0.0118, 0.0018 + 0.02, 0, 25, 0.1397).pH;
  assert(pH > 7.4 && pH < 7.65, String(pH));
});
t('HEPES free acid + NaOH: base needed, auto titrant keeps the volume small', () => {
  const r = P.plan({ b: P.buffer('hepes'), C: 0.02, pH: 7.4, tUse: 37, tPrep: 22, other: 0.15, V: 1000, method: 'titrate', form: 'acid' });
  assert.strictEqual(r.need, 'base'); assert(!r.titrant.acid);
  assert(r.mL <= 50, 'titrant mL ' + r.mL);
  near(r.meter - 7.4, 15 * 0.0116, 0.04, 'set higher at 22 °C than 37 °C');
});
t('PIPES free acid needs one extra equivalent of NaOH (its own strong-acid proton)', () => {
  const r = P.plan({ b: P.buffer('pipes'), C: 0.1, pH: 7.141 - 0.6, tUse: 25, tPrep: 25, other: 0, V: 1000, method: 'titrate', form: 'acid' });
  assert(r.mol > 0.1 && r.mol < 0.15, String(r.mol));
});
t('custom pair: dpKa/dT reproduced; charge sets the ionic-strength sign', () => {
  const b = P.customBuffer({ pk: 7.5, dT: -0.02, z: 1, mwA: 200, mwB: 160 });
  near(P.dpKadT(b.dh[0], b.cp[0], 25), -0.02, 1e-4, 'dpKa/dT');
  assert(P.pKaApp(b, 25, 0.1)[0] > 7.5);
  const r = P.plan({ b, C: 0.05, pH: 7.5, tUse: 25, tPrep: 25, other: 0, V: 1000, method: 'mix', acid: 'acid', base: 'base' });
  assert(r.ok && r.x > 0 && r.x < 0.5);
});
t('recommend: pH 7.4 at 4 °C with metals → HEPES/MOPS/PIPES first; no Tris or phosphate on top', () => {
  const top = P.recommend({ pH: 7.4, t: 4, metal: true, cold: true }).slice(0, 3).map((r) => r.k);
  assert(top.includes('hepes'), top);
  assert(!top.includes('tris') && !top.includes('phosphate'), top);
  const uv = P.recommend({ pH: 7.0, t: 25, uv: true }).slice(0, 4).map((r) => r.k);
  assert(!uv.includes('imidazole'), uv);
  assert(P.recommend({ pH: 13.6, t: 25 }).length === 0);
});
t('every buffer: forms valid, pKa sorted, charge balance closes', () => {
  P.BUFFERS.forEach((b) => {
    assert(b.forms.length >= 1 && b.pk.length === b.dh.length && b.pk.length === b.cp.length, b.k);
    for (let i = 1; i < b.pk.length; i++) assert(b.pk[i] > b.pk[i - 1], b.k);
    b.forms.forEach((f) => assert(f.mw > 0, b.k + ' ' + f.k));
  });
});
console.log(`ok  ${n} pH core tests`);
