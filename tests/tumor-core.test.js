/* Core of 9.3 Tumor Growth Study Tracker (tools/tumor-growth/tumor-core.js): volume formulas, baselines and flags,
   growth prediction, randomization, curves, TGI / T/C / Welch / Holm, Kaplan–Meier and log-rank, merging two copies,
   packing, base45 and QR frames, CSV in and out.
   Example-study numbers are checked against tests/fixtures/tumor/reference.json (NumPy/SciPy: python3 tests/tumor_reference.py).
   If you change the example, regenerate the fixture first:
     node -e 'const T=require("./tools/tumor-growth/tumor-core.js");require("fs").writeFileSync("tests/fixtures/tumor/example-study.json",JSON.stringify(T.pack(T.example("2026-12-12"),0)))'
     python3 tests/tumor_reference.py
   Run from the repo root:  node tests/tumor-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const T = require('../tools/tumor-growth/tumor-core.js');

const FIX = path.join(__dirname, 'fixtures', 'tumor');
const REF = JSON.parse(fs.readFileSync(path.join(FIX, 'reference.json'), 'utf8'));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

t('volume: L × W² / 2 with the longer diameter as L; π/6 forms; zero; missing', () => {
  near(T.volume({ l: 12.4, w: 9.1 }, 'lw2'), 12.4 * 9.1 * 9.1 / 2, 1e-9);
  near(T.volume({ l: 9.1, w: 12.4 }, 'lw2'), 513.422, 1e-3);           // typed the other way round
  near(T.volume({ l: 12.4, w: 9.1 }, 'pi6'), Math.PI / 6 * 12.4 * 9.1 * 9.1, 1e-9);
  near(T.volume({ l: 12.4, w: 9.1, h: 7 }, 'lwh'), Math.PI / 6 * 12.4 * 9.1 * 7, 1e-9);
  assert.strictEqual(T.volume({ l: 12.4, w: 9.1 }, 'lwh'), null);
  assert.strictEqual(T.volume({ zero: true }, 'lw2'), 0);
  assert.strictEqual(T.volume({ l: 5 }, 'lw2'), null);
  assert.strictEqual(T.volume({ l: '5,2', w: '4' }, 'lw2'), 5.2 * 16 / 2);  // decimal comma
});

const ex = JSON.parse(fs.readFileSync(path.join(FIX, 'example-study.json'), 'utf8'));
const st = T.unpack(ex);

t('the example is what the fixture holds (regenerate both if the example changes)', () => {
  assert.deepStrictEqual(T.pack(T.example('2026-12-12'), 0), ex);
});

t('group curves: mean and SEM per day match NumPy', () => {
  const cv = T.curves(st, 'v');
  cv.forEach((c) => {
    const r = REF.curves[c.gid];
    assert.strictEqual(c.pts.length, r.length, c.gid);
    c.pts.forEach((p, i) => {
      assert.strictEqual(p.day, r[i].day); assert.strictEqual(p.n, r[i].n);
      near(p.mean, r[i].mean, 1e-6, c.gid + ' mean'); if (r[i].sem != null) near(p.sem, r[i].sem, 1e-6, c.gid + ' sem');
    });
  });
  const veh = cv.find((c) => c.gid === 'veh');
  assert.deepStrictEqual(veh.pts.filter((p) => p.thin).map((p) => p.day), []);   // 4 of 8 on day 21 = 50%, still shown
});

t('TGI, T/C, T/C on RTV, Welch p and Holm match SciPy on days 14, 17, 21; default day 21', () => {
  assert.strictEqual(T.tgiDay(st), 21);
  ['14', '17', '21'].forEach((d) => {
    const r = T.tgi(st, +d);
    r.rows.filter((x) => !x.ctrl).forEach((x) => {
      const e = REF.tgi[d][x.gid];
      near(x.tgi, e.tgi, 1e-6, d + ' tgi'); near(x.tc, e.tc, 1e-6, d + ' tc'); near(x.tcRtv, e.tcRtv, 1e-6, d + ' tcRtv');
      near(x.p, e.p, 1e-6 + e.p * 1e-4, d + ' p'); near(x.pAdj, e.pAdj, 1e-6 + e.pAdj * 1e-4, d + ' pAdj');
    });
  });
});

t('Day 0 groups are balanced: one-way ANOVA p matches SciPy and is high', () => {
  const vols = st.groups.map((g) => T.liveAnimals(st).filter((a) => a.group === g.id && a.status !== 'out').map((a) => T.animalSeries(st, a.tag).v0));
  const a = T.anova(vols);
  near(a.p, REF.anova0, 1e-6);
  assert(a.p > 0.9);
});

t('predicted endpoint days match a NumPy log-linear fit for every mouse on study', () => {
  Object.keys(REF.pred).forEach((tag) => {
    const pr = T.predict(T.animalSeries(st, tag).pts, st.set), e = REF.pred[tag];
    near(pr.b, e.slope, 1e-9, tag + ' slope');
    if (e.days == null) assert(!pr.growing || pr.reached, tag); else near(pr.days, e.days, 1e-6, tag + ' days');
  });
});

t('time to endpoint: Kaplan–Meier medians, events and log-rank p match SciPy', () => {
  const te = T.timeToEnd(st);
  Object.keys(REF.km).forEach((g) => {
    const k = T.km(te[g]), e = REF.km[g];
    assert.strictEqual(k.n, e.n); assert.strictEqual(k.events, e.events); assert.strictEqual(k.median, e.median);
    if (e.p != null) near(T.logrank(te[g], te.veh).p, e.p, 2e-6, g + ' log-rank');
  });
});

t('flags: red at the volume, diameter and weight endpoints; amber close to them, ulcer, predicted soon', () => {
  const s = T.newStudy('f', 1); s.d0 = '2026-01-10';
  s.animals.A = { tag: 'A', status: 'on', mt: 1 };
  const put = (date, l, w, bw, x) => { s.meas[T.key('A', date)] = Object.assign({ tag: 'A', date, l, w, bw, mt: 1 }, x || {}); };
  put('2026-01-10', 8, 6, 20);
  let f = T.flags(s, T.animalSeries(s, 'A')); assert.deepStrictEqual(f, []);
  put('2026-01-14', 13, 10, 19);                    // 650 mm³
  put('2026-01-17', 15.5, 12, 16.9);                // 1116 mm³ (74%), weight −15.5%
  f = T.flags(s, T.animalSeries(s, 'A'));
  assert.deepStrictEqual(f.map((x) => x.code + ':' + x.lv), ['WT:warn', 'PRED:warn']);
  put('2026-01-20', 16.5, 13.6, 15.8, { ulcer: true });   // 1526 mm³, −21%
  f = T.flags(s, T.animalSeries(s, 'A'));
  assert.deepStrictEqual(f.map((x) => x.code + ':' + x.lv), ['VOL:end', 'WT:end', 'ULCER:warn']);
  assert.strictEqual(T.level(f), 'end');
  put('2026-01-22', 21, 10, 18);                    // diameter 21 mm, 1050 mm³ (70%)
  f = T.flags(s, T.animalSeries(s, 'A'));
  assert(f.some((x) => x.code === 'DIAM' && x.lv === 'end'));
  s.set = { diamMax: 0, wtLoss: 25, volMax: 2000 };
  assert(!T.flags(s, T.animalSeries(s, 'A')).some((x) => x.lv === 'end'));
});

t('weight loss from the highest weight when chosen; baseline is the last weight on or before Day 0', () => {
  const s = T.newStudy('w', 1); s.d0 = '2026-01-10'; s.animals.A = { tag: 'A', status: 'on', mt: 1 };
  [['2026-01-07', 19], ['2026-01-10', 20], ['2026-01-14', 24], ['2026-01-18', 20]].forEach(([d, bw]) => { s.meas[T.key('A', d)] = { tag: 'A', date: d, bw, mt: 1 }; });
  let p = T.animalSeries(s, 'A').pts.slice(-1)[0];
  assert.strictEqual(p.bwPct, 0); assert.strictEqual(p.bwLoss, 0);
  s.set = { wtRef: 'peak' };
  p = T.animalSeries(s, 'A').pts.slice(-1)[0];
  near(p.bwLoss, 100 / 6, 1e-9);
  assert(T.flags(s, T.animalSeries(s, 'A')).some((x) => x.code === 'WT' && x.lv === 'warn'));
});

t('prediction: exact for clean exponential growth; flat tumors are not growing', () => {
  const pts = [0, 3, 7, 10].map((d) => ({ day: d, date: T.addDays('2026-01-01', d), v: 100 * Math.exp(0.1 * d) }));
  const pr = T.predict(pts, {});
  near(pr.b, 0.1, 1e-12); near(pr.td, Math.LN2 / 0.1, 1e-9);
  near(pr.day, Math.log(15) / 0.1, 1e-9);
  assert.strictEqual(pr.date, T.addDays('2026-01-01', Math.ceil(Math.log(15) / 0.1)));
  assert.strictEqual(T.predict(pts.map((p) => ({ day: p.day, v: 200 })), {}).growing, false);
  assert.strictEqual(T.predict(pts.slice(0, 1), {}), null);
});

t('randomization: reproducible by seed, balanced, the extremes left out, errors explained', () => {
  const R = T.rng(7), cands = [];
  for (let i = 1; i <= 46; i++) cands.push({ tag: 'M' + i, v: Math.exp(Math.log(150) + 0.4 * (R() + R() + R() - 1.5)), bw: 19 + 3 * R() });
  cands.push({ tag: 'X1', v: null });
  const groups = [{ id: 'a', n: 10 }, { id: 'b', n: 10 }, { id: 'c', n: 10 }, { id: 'd', n: 10 }];
  const r1 = T.randomize(cands, groups, { seed: 99, useBw: true }), r2 = T.randomize(cands, groups, { seed: 99, useBw: true });
  assert.deepStrictEqual(r1.assign, r2.assign);
  assert.notDeepStrictEqual(T.randomize(cands, groups, { seed: 100 }).assign, r1.assign);
  assert.strictEqual(Object.keys(r1.assign).length, 40);
  r1.stats.forEach((s) => assert.strictEqual(s.n, 10));
  const means = r1.stats.map((s) => s.mean), M = T.mean(means);
  means.forEach((m) => assert(Math.abs(m - M) / M < 0.03, 'group mean within 3%: ' + m));
  assert(r1.pVol > 0.95 && r1.pBw > 0.5);
  // the 6 left out are the furthest from the median, plus the one with no volume
  const med = T.median(cands.filter((c) => c.v != null).map((c) => c.v));
  const out = r1.excluded.filter((x) => x.why === 'furthest from the median').map((x) => x.tag).sort();
  const far = cands.filter((c) => c.v != null).sort((a, b) => Math.abs(b.v - med) - Math.abs(a.v - med)).slice(0, 6).map((c) => c.tag).sort();
  assert.deepStrictEqual(out, far);
  assert(r1.excluded.some((x) => x.tag === 'X1' && x.why === 'no volume'));
  // range, unequal groups, not enough animals
  const r3 = T.randomize(cands, [{ id: 'a', n: 12 }, { id: 'b', n: 8 }], { seed: 1, vmin: 120, vmax: 200 });
  assert(!r3.error); assert.deepStrictEqual(r3.stats.map((s) => s.n), [12, 8]);
  assert(Object.keys(r3.assign).every((tag) => { const c = cands.find((x) => x.tag === tag); return c.v >= 120 && c.v <= 200; }));
  assert.match(T.randomize(cands, groups.concat([{ id: 'e', n: 10 }]), { seed: 1 }).error, /need 50 animals; 46 are eligible/);
  assert.match(T.randomize(cands, [{ id: 'a', n: 5 }], { seed: 1 }).error, /two groups/);
});

t('the example randomization (seed 4242, 80–220 mm³) is what the study holds', () => {
  const s2 = T.example('2026-12-12');
  const day0 = T.liveAnimals(s2).map((a) => { const p = T.animalSeries(s2, a.tag).pts.find((q) => q.date === s2.d0); return { tag: a.tag, v: p.v, bw: p.bw }; });
  const r = T.randomize(day0, s2.groups.map((g) => ({ id: g.id, n: 8 })), { seed: 4242, vmin: 80, vmax: 220 });
  Object.keys(r.assign).forEach((tag) => assert.strictEqual(s2.animals[tag].group, r.assign[tag]));
  assert.strictEqual(T.liveAnimals(s2).filter((a) => a.status === 'out').length, 8);
});

t('merge: the newer edit wins per animal and per measurement; ties keep this device; deletions travel', () => {
  const a = T.newStudy('m', 100); a.id = 'S';
  a.animals.A = { tag: 'A', group: 'g1', status: 'on', mt: 100 };
  a.meas[T.key('A', '2026-01-01')] = { tag: 'A', date: '2026-01-01', l: 5, w: 4, mt: 200 };
  a.meas[T.key('A', '2026-01-04')] = { tag: 'A', date: '2026-01-04', l: 6, w: 5, mt: 300 };
  const b = JSON.parse(JSON.stringify(a));
  b.name = 'renamed'; b.mt = 150;
  b.meas[T.key('A', '2026-01-01')] = { tag: 'A', date: '2026-01-01', l: 5.5, w: 4, mt: 250 };          // newer there
  b.meas[T.key('A', '2026-01-04')] = { tag: 'A', date: '2026-01-04', l: 9, w: 9, mt: 300 };            // tie: keep ours
  b.meas[T.key('A', '2026-01-07')] = { tag: 'A', date: '2026-01-07', l: 7, w: 6, mt: 400 };            // new
  b.animals.B = { tag: 'B', status: 'on', mt: 120 };
  a.meas[T.key('A', '2026-01-04')].l = 6;
  const r = T.merge(a, b);
  assert.strictEqual(r.study.name, 'renamed');
  assert.strictEqual(r.study.meas[T.key('A', '2026-01-01')].l, 5.5);
  assert.strictEqual(r.study.meas[T.key('A', '2026-01-04')].l, 6);
  assert.strictEqual(r.study.meas[T.key('A', '2026-01-07')].l, 7);
  assert.deepStrictEqual(r.report, { animals: { added: 1, updated: 0, kept: 0 }, meas: { added: 1, updated: 1, kept: 1 }, settings: 'updated' });
  // a deletion made later wins over an older value, and merging is symmetric for the result
  const c = JSON.parse(JSON.stringify(r.study));
  c.meas[T.key('A', '2026-01-07')] = { tag: 'A', date: '2026-01-07', del: true, mt: 500 };
  const r2 = T.merge(r.study, c), r3 = T.merge(c, r.study);
  assert(r2.study.meas[T.key('A', '2026-01-07')].del);
  assert.deepStrictEqual(r2.study.meas, r3.study.meas);
  assert.strictEqual(T.dates(r2.study).length, 2);
});

t('pack / unpack round trip; "since" sends only recent records but always the settings', () => {
  const s = T.example('2026-12-12');
  const back = T.unpack(JSON.parse(JSON.stringify(T.pack(s, 0))));
  assert.deepStrictEqual(T.pack(back, 0), T.pack(s, 0));
  assert.deepStrictEqual(T.curves(back, 'v'), T.curves(s, 'v'));
  const since = T.ms('2026-12-12');
  const p = T.pack(s, since);
  assert(p.m.length > 0 && p.m.every((r) => r[8] >= since) && p.m.length < 40);
  assert.strictEqual(p.s.name, s.name);
  assert.throws(() => T.unpack({ v: 2 }), /Not a tumor study/);
});

t('base45: RFC 9285 test vectors and a binary round trip', () => {
  const enc = (s) => T.b45enc(Buffer.from(s));
  assert.strictEqual(enc('AB'), 'BB8');
  assert.strictEqual(enc('Hello!!'), '%69 VD92EX0');
  assert.strictEqual(enc('base-45'), 'UJCLQE7W581');
  assert.strictEqual(Buffer.from(T.b45dec('QED8WEX0')).toString(), 'ietf!');
  const bytes = new Uint8Array(1001).map((_, i) => (i * 37 + 11) & 255);
  assert.deepStrictEqual(Array.from(T.b45dec(T.b45enc(bytes))), Array.from(bytes));
  assert.throws(() => T.b45dec('GGW'), /Bad base45/);
});

t('QR frames: the whole example study, deflated, in alphanumeric frames, collected out of order with repeats', () => {
  const s = T.example('2026-12-12');
  const raw = Buffer.from(JSON.stringify(T.pack(s, 0)));
  const payload = 'Z' + T.b45enc(zlib.deflateRawSync(raw));
  const frames = T.frames(payload, 'AB12');
  assert(frames.length >= 5 && frames.length <= 10, frames.length + ' frames');
  frames.forEach((f) => assert(/^[0-9A-Z $%*+\-./:]+$/.test(f), 'alphanumeric QR mode only'));
  const c = T.collector();
  const orderIdx = frames.map((_, i) => i).reverse().concat([2, 0]);
  let last;
  orderIdx.forEach((i) => { last = c.add(frames[i]); });
  assert(last.done);
  assert.strictEqual(c.payload(), payload);
  const back = T.unpack(JSON.parse(zlib.inflateRawSync(Buffer.from(T.b45dec(c.payload().slice(1)))).toString()));
  assert.deepStrictEqual(T.pack(back, 0), T.pack(s, 0));
  // a frame from a new transfer starts over; junk is refused
  assert.strictEqual(c.add('TG1/ZZ99/1/2/ABC').have, 1);
  assert.strictEqual(c.add('hello').ok, false);
  assert.strictEqual(T.readFrame('TG1/AB/3/2/x'), null);
});

t('CSV: export reads back; other headers, US dates, tabs and missing modified times are understood', () => {
  const s = T.example('2026-12-12');
  const csv = T.toCSV(s);
  assert.strictEqual(csv.split('\r\n')[0], T.CSV_HEAD.join(','));
  const r = T.fromCSV(T.parseCSV(csv), 5);
  assert.strictEqual(r.rows, Object.keys(s.meas).length);
  const k = Object.keys(s.meas)[17];
  assert.strictEqual(r.meas[k].l, s.meas[k].l); assert.strictEqual(r.meas[k].bw, s.meas[k].bw);
  assert.strictEqual(r.meas[k].mt, s.meas[k].mt);
  const ul = Object.keys(s.meas).find((x) => s.meas[x].ulcer);
  assert(r.meas[ul].ulcer);
  const other = 'Mouse ID\tTreatment\tDate\tLength (mm)\tWidth (mm)\tBody weight (g)\tComments\nA-1\tVehicle\t12/3/2026\t8.2\t6.1\t21.3\tok\nA-2\tVehicle\t12/03/2026\t\t\t20.1\t\n\tVehicle\t12/3/2026\t1\t1\t1\t\nA-3\tVehicle\t31/12/2026\t5\t5\t\t\n';
  const o = T.fromCSV(T.parseCSV(other), 777);
  assert.strictEqual(o.rows, 2);
  assert.deepStrictEqual(o.meas['A-1|2026-12-03'], { tag: 'A-1', date: '2026-12-03', l: 8.2, w: 6.1, h: null, bw: 21.3, note: 'ok', mt: 777 });
  assert.strictEqual(o.meas['A-2|2026-12-03'].bw, 20.1);
  assert.strictEqual(o.animals['A-1'].group, 'Vehicle');
  assert.deepStrictEqual(o.skipped.map((x) => x.line), [4, 5]);
  assert.match(T.fromCSV(T.parseCSV('a,b\n1,2'), 1).error, /tag/);
  const wide = T.toWideCSV(s).split('\r\n');
  assert.match(wide[0], /^tag,group,day -7 \(2026-11-14\)/);
  assert.strictEqual(wide.length, T.liveAnimals(s).length + 2);
});

t('statistics helpers: F, chi-square and Welch against known values; Holm', () => {
  near(T.pF(4.0, 2, 20), 0.0345716130, 1e-8);                   // scipy.stats.f.sf
  near(T.pChi1(3.841459), 0.05, 1e-6);
  near(T.pChi1(10.827566), 0.001, 1e-7);
  const w = T.welch([1, 2, 3, 4, 5], [3, 4, 5, 6, 7, 8]);
  near(w.t, -2.4019223071, 1e-9); near(w.p, 0.0398030820, 1e-8);  // scipy ttest_ind(equal_var=False)
  assert.deepStrictEqual(T.holm([0.01, null, 0.04, 0.03]).map((x) => x == null ? null : +x.toFixed(4)), [0.03, null, 0.06, 0.06]);
});

console.log(`\n${n} tests passed`);
