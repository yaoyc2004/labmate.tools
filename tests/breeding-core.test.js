/* Maths of 9.2 Mouse Breeding & Cohort Planner (tools/breeding-planner/breeding-core.js).
   Mendelian ratios are checked against a brute-force gamete enumeration, the closed-form probability against an
   independent pup-by-pup dynamic programme and a seeded simulation, and the published worked examples (NC3Rs, JAX).
   Run from the repo root:  node tests/breeding-core.test.js */
const assert = require('assert');
const B = require('../tools/breeding-planner/breeding-core.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const close = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, (msg || '') + ' ' + a + ' vs ' + b);

const CRE = { name: 'Cre', allele: 'Cre', kind: 'tg' }, FL = { name: 'flox', allele: 'fl', kind: 'allele' };
const KO = { name: 'Gene', allele: '−', kind: 'allele' }, REP = { name: 'Reporter', allele: 'Ai14', kind: 'allele' };
const XL = { name: 'Xgene', allele: 'x', kind: 'x' };
const B6 = { born: 6.1, wean: 92, fert: 85, pf: 50, litters: 1, setup: 'pair' };

// ---------- independent references ----------
// brute force: list each parent's gametes per locus, cross every pair, count offspring by sex
function bruteClasses(loci, cross) {
  const out = {};
  const gam = (l, code, sex) => {
    if (l.kind === 'x' && sex === 'm') return code === 2 ? ['X1', 'Y'] : ['X0', 'Y'];
    return code === 0 ? [0, 0] : code === 1 ? [1, 0] : [1, 1];
  };
  (function rec(i, acc, p, sexFixed) {
    if (i === loci.length) {
      const sexes = sexFixed ? [sexFixed] : ['f', 'm'];
      sexes.forEach((s) => { const k = s + ':' + acc.join(''); out[k] = (out[k] || 0) + p * (sexFixed ? 1 : 0.5); });
      return;
    }
    const l = loci[i], dg = gam(l, cross.dam[i], 'f'), sg = gam(l, cross.sire[i], 'm');
    dg.forEach((a) => sg.forEach((b) => {
      const q = p / (dg.length * sg.length);
      if (l.kind === 'x') {
        const sex = b === 'Y' ? 'm' : 'f';
        if (sexFixed && sexFixed !== sex) return;
        const code = sex === 'm' ? (a ? 2 : 0) : a + (b === 'X1' ? 1 : 0);
        // sex comes from this locus: probability of the sex is already inside q, so pass it as fixed (no extra ½)
        rec(i + 1, acc.concat([code]), q * (sexFixed ? 1 : 2) , sex);
      } else rec(i + 1, acc.concat([a + b]), q, sexFixed);
    }));
  })(0, [], 1, null);
  // with an X locus the factor-2 trick above makes the sex split come from the X; renormalise to 1
  const tot = Object.values(out).reduce((s, x) => s + x, 0);
  Object.keys(out).forEach((k) => { out[k] /= tot; });
  return out;
}
function coreClasses(loci, cross) {
  const out = {};
  B.classes(loci, cross, 0.5).forEach((c) => { const k = c.sex + ':' + c.codes.join(''); out[k] = (out[k] || 0) + c.p; });
  return out;
}
// pup-by-pup DP over capped counts: no Poisson-thinning shortcut, litters of 0…60 born pups, each weaned with s
function dpProb(D, targets, P) {
  const K = targets.length, caps = targets.map((x) => x.n), dims = caps.map((c) => c + 1);
  const size = dims.reduce((a, b) => a * b, 1);
  const idx = (v) => v.reduce((s, x, i) => s * dims[i] + x, 0);
  const unidx = (j) => { const v = []; for (let i = K - 1; i >= 0; i--) { v[i] = j % dims[i]; j = Math.floor(j / dims[i]); } return v; };
  const stepPup = (dist) => { // one born pup
    const nd = new Float64Array(size);
    for (let j = 0; j < size; j++) {
      if (!dist[j]) continue;
      const v = unidx(j); let rest = 1;
      for (let k = 0; k < K; k++) {
        const q = P.wean * targets[k].p; rest -= q;
        const w = v.slice(); w[k] = Math.min(caps[k], w[k] + 1); nd[idx(w)] += dist[j] * q;
      }
      nd[j] += dist[j] * rest;
    }
    return nd;
  };
  const litter = (dist) => {
    const out = new Float64Array(size); let cur = dist, pk = Math.exp(-P.born);
    for (let b = 0; b <= 60; b++) {
      for (let j = 0; j < size; j++) out[j] += pk * cur[j];
      cur = stepPup(cur); pk = pk * P.born / (b + 1);
    }
    return out;
  };
  let dist = new Float64Array(size); dist[0] = 1;
  for (let d = 0; d < D; d++) {
    let prod = dist; for (let r = 0; r < (P.litters || 1); r++) prod = litter(prod);
    const nd = new Float64Array(size);
    for (let j = 0; j < size; j++) nd[j] = (1 - P.fert) * dist[j] + P.fert * prod[j];
    dist = nd;
  }
  return dist[size - 1];
}
// seeded simulation (mulberry32)
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
function poisson(r, lam) { let L = Math.exp(-lam), k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; }
function simProb(D, loci, cross, targets, P, runs, seed) {
  const r = rng(seed), cls = B.classes(loci, cross, P.pf);
  let ok = 0;
  for (let s = 0; s < runs; s++) {
    const cnt = targets.map(() => 0);
    for (let d = 0; d < D; d++) {
      if (r() >= P.fert) continue;
      for (let l = 0; l < (P.litters || 1); l++) {
        const born = poisson(r, P.born);
        for (let b = 0; b < born; b++) {
          if (r() >= P.wean) continue;
          let u = r(), c = cls[cls.length - 1];
          for (const x of cls) { if (u < x.p) { c = x; break; } u -= x.p; }
          targets.forEach((tg, k) => { if (B.matches(loci, tg, c)) cnt[k]++; });
        }
      }
    }
    if (targets.every((tg, k) => cnt[k] >= tg.n)) ok++;
  }
  return ok / runs;
}

// ---------- Mendel ----------
t('locus ratios: het × het 1:2:1, Cre+ × Cre− 1:1, X-linked by sex', () => {
  assert.deepStrictEqual(B.locusDist(KO, 1, 1).f, [0.25, 0.5, 0.25]);
  assert.deepStrictEqual(B.locusDist(CRE, 0, 1).m, [0.5, 0.5, 0]);
  assert.deepStrictEqual(B.locusDist(FL, 2, 1).f, [0, 0.5, 0.5]);
  const x = B.locusDist(XL, 1, 0); // x/+ mother × +/Y father
  assert.deepStrictEqual(x.f, [0.5, 0.5, 0]);
  assert.deepStrictEqual(x.m, [0.5, 0, 0.5]);
  const y = B.locusDist(XL, 0, 2); // +/+ mother × x/Y father: all daughters carriers, no affected sons
  assert.deepStrictEqual(y.f, [0, 1, 0]);
  assert.deepStrictEqual(y.m, [1, 0, 0]);
});

t('every offspring class matches a brute-force gamete enumeration (1–3 loci, X-linked)', () => {
  const cases = [
    [[KO], { dam: [1], sire: [1] }],
    [[CRE, FL], { dam: [0, 2], sire: [1, 1] }],
    [[CRE, FL, REP], { dam: [0, 2, 2], sire: [1, 1, 1] }],
    [[CRE, FL, REP], { dam: [1, 1, 1], sire: [1, 1, 1] }],
    [[XL, FL], { dam: [1, 1], sire: [2, 1] }],
    [[CRE, XL], { dam: [0, 2], sire: [1, 0] }]
  ];
  for (const [loci, cross] of cases) {
    const a = coreClasses(loci, cross), b = bruteClasses(loci, cross);
    const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => (a[k] || 0) > 1e-12 || (b[k] || 0) > 1e-12));
    for (const k of keys) close(a[k] || 0, b[k] || 0, 1e-12, k);
    close(Object.values(a).reduce((s, x) => s + x, 0), 1, 1e-12, 'sum');
  }
});

t('target fractions for the usual crosses (reference table on the page)', () => {
  const L2 = [CRE, FL];
  const g = (gt, sex) => ({ gt, sex: sex || 'any' });
  close(B.targetP(L2, { dam: [0, 2], sire: [1, 1] }, g(['c', '2'])), 0.25, 1e-12);          // fl/fl × Cre+ fl/+
  close(B.targetP(L2, { dam: [0, 2], sire: [1, 1] }, g(['0', '2'])), 0.25, 1e-12);
  close(B.targetP(L2, { dam: [0, 2], sire: [1, 1] }, g(['c', '2'], 'm')), 0.125, 1e-12);
  close(B.targetP(L2, { dam: [0, 1], sire: [1, 1] }, g(['c', '2'])), 0.125, 1e-12);          // fl/+ × Cre+ fl/+
  close(B.targetP(L2, { dam: [0, 2], sire: [1, 2] }, g(['c', '2'])), 0.5, 1e-12);            // fl/fl × Cre+ fl/fl
  close(B.targetP(L2, { dam: [0, 2], sire: [1, 0] }, g(['1', '1'], 'm')), 0.25, 1e-12);      // F1 Cre+ fl/+ males
  close(B.targetP([CRE, FL, REP], { dam: [0, 2, 2], sire: [1, 1, 1] }, g(['c', '2', 'c'])), 0.25, 1e-12);
  close(B.targetP([XL], { dam: [1], sire: [0] }, g(['2'])), 0.25, 1e-12);                     // affected sons
  close(B.targetP([XL], { dam: [1], sire: [0] }, g(['1'], 'm')), 0, 1e-12);                   // no het males
  assert.strictEqual(B.gtLabel(KO, 1, 'f'), '+/−');
  assert.strictEqual(B.gtLabel(CRE, 0, 'f'), 'Cre−');
  assert.strictEqual(B.gtLabel(XL, 2, 'm'), 'x/Y');
});

t('overlapping groups are found; split by sex they are not', () => {
  const L2 = [CRE, FL], cross = { dam: [0, 2], sire: [1, 1] };
  const o = B.overlaps(L2, cross, [{ gt: ['c', '2'], sex: 'any' }, { gt: ['c', 'any'], sex: 'm' }], 0.5);
  assert.strictEqual(o.length, 1); close(o[0][2], 0.125, 1e-12);
  assert.strictEqual(B.overlaps(L2, cross, [{ gt: ['c', '2'], sex: 'f' }, { gt: ['c', '2'], sex: 'm' }], 0.5).length, 0);
  const r = B.solveGen(L2, { dam: [0, 2], sire: [1, 1], targets: [{ gt: ['c', '2'], n: 5 }, { gt: ['c', 'any'], sex: 'm', n: 5 }] }, B6, 0.9);
  assert.strictEqual(r.dams, null);
});

// ---------- probability ----------
t('Poisson tail and binomial pmf against direct sums', () => {
  let s = 0; for (let k = 0; k < 7; k++) s += Math.exp(-4.2) * Math.pow(4.2, k) / [1, 1, 2, 6, 24, 120, 720][k];
  close(B.poisTail(7, 4.2), 1 - s, 1e-14);
  assert.strictEqual(B.poisTail(0, 0), 1); assert.strictEqual(B.poisTail(3, 0), 0);
  let tot = 0; for (let j = 0; j <= 30; j++) tot += B.binomPmf(j, 30, 0.85);
  close(tot, 1, 1e-12);
  close(B.binomPmf(3, 5, 0.4), 10 * 0.064 * 0.36, 1e-14);
});

t('closed form = pup-by-pup dynamic programme (no Poisson-thinning shortcut)', () => {
  const cases = [
    { D: 14, tg: [{ p: 0.25, n: 10 }, { p: 0.25, n: 10 }], P: { born: 6.1, wean: 0.92, fert: 0.85, litters: 1 } },
    { D: 9, tg: [{ p: 0.125, n: 4 }, { p: 0.125, n: 4 }, { p: 0.25, n: 6 }], P: { born: 7.2, wean: 0.82, fert: 0.9, litters: 1 } },
    { D: 6, tg: [{ p: 0.25, n: 8 }], P: { born: 5.5, wean: 0.9, fert: 0.8, litters: 2 } }
  ];
  for (const c of cases) close(B.probMet(c.D, c.tg, c.P), dpProb(c.D, c.tg, c.P), 1e-9, JSON.stringify(c.tg));
});

t('closed form agrees with a seeded simulation of whole litters (40 000 runs, within 4 SE)', () => {
  const L2 = [CRE, FL], cross = { dam: [0, 2], sire: [1, 1] };
  const targets = [{ gt: ['c', '2'], sex: 'm', n: 5 }, { gt: ['0', '2'], sex: 'm', n: 5 }];
  const P = { born: 6.1, wean: 0.92, fert: 0.85, pf: 0.5, litters: 1 };
  const tg = targets.map((x) => ({ p: B.targetP(L2, cross, x), n: x.n }));
  for (const D of [10, 16]) {
    const exact = B.probMet(D, tg, P), sim = simProb(D, L2, cross, targets, P, 40000, 7 + D);
    close(sim, exact, 4 * Math.sqrt(exact * (1 - exact) / 40000) + 1e-3, 'D=' + D);
  }
});

t('het × het, 10 −/− + 10 +/+, C57BL/6J: 13 / 14 / 16 dams; averages say 9 (41%)', () => {
  const r = B.solveGen([KO], { dam: [1], sire: [1], targets: [{ gt: ['2'], n: 10 }, { gt: ['0'], n: 10 }] }, B6, 0.9);
  assert.deepStrictEqual([r.byConf[0.8], r.byConf[0.9], r.byConf[0.95]], [13, 14, 16]);
  assert.strictEqual(r.naive, 9);
  close(r.pMetNaive, 0.41, 0.005);
  // minimal: one dam fewer misses the confidence
  const tg = r.targets.map((x) => ({ p: x.p, n: x.n }));
  assert(B.probMet(13, tg, r.params) < 0.9 && B.probMet(14, tg, r.params) >= 0.9);
  const m = B.solveGen([KO], { dam: [1], sire: [1], targets: [{ gt: ['2'], sex: 'm', n: 10 }] }, B6, 0.9);
  assert.strictEqual(m.dams, 25);
  const tr = B.solveGen([KO], { dam: [1], sire: [1], targets: [{ gt: ['2'], n: 10 }, { gt: ['0'], n: 10 }] }, Object.assign({}, B6, { setup: 'trio' }), 0.9);
  assert.deepStrictEqual([tr.dams, tr.cages, tr.males, tr.females], [14, 7, 7, 14]);
});

t('average-based estimate reproduces the NC3Rs worked example (20 at 1 in 4 → 15.1 → 16 matings)', () => {
  assert.strictEqual(B.naiveDams([{ p: 0.25, n: 20 }], { born: 7.2, wean: 0.82, fert: 0.9, litters: 1 }), 16);
  close(20 / (0.25 * 7.2 * 0.82 * 0.9), 15.06, 0.01);
});

t('strain table: born = JAX weaned ÷ wean:born, rounded to 0.1', () => {
  const b6 = B.strain('b6j'); assert.deepStrictEqual([b6.born, b6.wean, b6.fert], [6.1, 92, 85]);
  assert.strictEqual(B.strain('fvb').born, 7.4);
  assert.strictEqual(B.strain('129s1').born, 5.5);
  B.STRAINS.filter((s) => s.src === 'jax').forEach((s) => close(s.born, s.weanedJax / s.wb, 0.051, s.k));
});

t('route: breeders a cross needs become targets of the cross before; animals on hand are subtracted', () => {
  const route = { loci: [CRE, FL], gens: [
    { dam: [0, 2], sire: [1, 0], damSrc: 'stock', sireSrc: 'stock' },
    { dam: [0, 2], sire: [1, 1], damSrc: 'stock', sireSrc: 'bred', sireHave: 3, targets: [{ gt: ['c', '2'], n: 8 }, { gt: ['0', '2'], n: 8 }] }
  ] };
  const r = B.solveRoute(route, B6, 0.9);
  assert.strictEqual(r[1].dams, 12);
  assert.strictEqual(r[0].targets.length, 1);
  assert.deepStrictEqual([r[0].targets[0].need, r[0].targets[0].have, r[0].targets[0].n, r[0].targets[0].p], [12, 3, 9, 0.25]);
  assert.strictEqual(r[0].dams, B.solveGen(route.loci, { dam: [0, 2], sire: [1, 0], targets: [{ gt: ['1', '1'], sex: 'm', n: 9 }] }, B6, 0.9).dams);
  // trios halve the G2 fathers to breed
  const rt = B.solveRoute(route, Object.assign({}, B6, { setup: 'trio' }), 0.9);
  assert.strictEqual(rt[0].targets[0].need, 6);
  // one bred male serving 2 cages in turn: half the fathers
  const rr = B.solveRoute(route, Object.assign({}, B6, { reuse: 2 }), 0.9);
  assert.deepStrictEqual([rr[0].targets[0].need, rr[0].targets[0].n], [6, 3]);
  // any confidence between the three presets is solved too
  const r85 = B.solveRoute(route, B6, 0.85);
  assert(r85[1].byConf[0.85] >= r[1].byConf[0.8] && r85[1].byConf[0.85] <= r[1].byConf[0.9]);
  // enough on hand: nothing to breed in G1
  route.gens[1].sireHave = 20;
  assert.strictEqual(B.solveRoute(route, B6, 0.9)[0].dams, 0);
});

t('schedule: pairing windows worked back from the experiment date', () => {
  const T = { start: B.day('2027-06-01'), ageMin: 56, ageMax: 70, gestMin: 19, gestMax: 21, latency: 4, wean: 21, genoFrom: 10, genoTo: 14, breedAge: 42, breedMax: 84, interval: 28, litters: 1, today: B.day('2026-12-02') };
  const s = B.schedule(2, T);
  const g2 = s.gens[1], g1 = s.gens[0];
  // pups born 2027-03-23 … 04-06 (70–56 days before 1 June); pair from 03-23 − 19 d to 04-06 − 25 d
  assert.deepStrictEqual([g2.birthLo, g2.birthHi].map(B.iso), ['2027-03-23', '2027-04-06']);
  assert.deepStrictEqual(g2.pair.map(B.iso), ['2027-03-04', '2027-03-12']);
  assert.deepStrictEqual(g2.births.map(B.iso), ['2027-03-23', '2027-04-06']);
  assert.deepStrictEqual(g2.weanDays.map(B.iso), ['2027-04-13', '2027-04-27']);
  // G1 pups must be ≥ 6 weeks by 12 Mar and ≤ 12 weeks on 4 Mar
  assert.deepStrictEqual([g1.birthLo, g1.birthHi].map(B.iso), ['2026-12-10', '2027-01-29']);
  assert.deepStrictEqual(g1.pair.map(B.iso), ['2026-11-21', '2027-01-04']);
  assert.deepStrictEqual(s.ages, [56, 70]);
  assert.strictEqual(s.lateBy, -33);
  // too narrow an age window: one week can't hold a 6-day birth spread + 2 litters
  const n2 = B.schedule(1, Object.assign({}, T, { ageMin: 56, ageMax: 60, litters: 2 }));
  assert(n2.gens[0].tight);
  assert.strictEqual(n2.gens[0].short, (B.day('2027-06-01') - 60 - 19) - (B.day('2027-06-01') - 56 - 25 - 28));
  // late: today after the last G1 pairing day shifts the earliest start
  const late = B.schedule(2, Object.assign({}, T, { today: B.day('2027-01-14') }));
  assert.strictEqual(late.lateBy, 10);
  assert.strictEqual(B.iso(late.earliestStart), '2027-06-11');
});

t('dates, share-link encoding and CSV quoting', () => {
  assert.strictEqual(B.day('2027-02-30'), null);
  assert.strictEqual(B.iso(B.day('2028-02-29')), '2028-02-29');
  assert.strictEqual(B.fmtDay(B.day('2027-06-01')), 'Tue 1 Jun 2027');
  const s = JSON.stringify({ a: 'Cre+; fl/fl ♀ − µ', n: 3 });
  assert.strictEqual(B.unb64u(B.b64u(s)), s);
  assert(/^[A-Za-z0-9_-]+$/.test(B.b64u(s)));
  assert.strictEqual(B.csv([['a,b', 'x"y', 1]]), '"a,b","x""y",1\n');
});

console.log(n + ' tests passed');
