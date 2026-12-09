/* Maths of 8.3 Scratch Assay Analyzer (tools/scratch-assay/scratch-core.js) and the shared TIFF reader, in Node.
   Run from the repo root:  node tests/scratch-core.test.js
   Segmentation accuracy on real images is checked separately against BBBC019 (scripts/scratch-bbbc019-eval.js,
   results in tests/fixtures/scratch/bbbc019-validation.json); here the images are synthetic with a known gap. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../tools/scratch-assay/scratch-core.js');
const E = require('../tools/elisa/elisa-core.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, what, tol) => assert(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);

t('Otsu splits a two-level histogram between the levels', () => {
  const v = new Float32Array(2000);
  for (let i = 0; i < v.length; i++) v[i] = i < 1200 ? 10 + (i % 7) * 0.3 : 50 + (i % 5) * 0.4;
  const th = C.otsu(v);
  assert(th > 11.8 && th < 50, th);
});

t('distance transform equals brute force on a random mask', () => {
  const w = 37, h = 23, m = new Uint8Array(w * h);
  let s = 3; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < m.length; i++) m[i] = r() < 0.03 ? 1 : 0;
  const D = C.edt(m, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = Infinity;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (m[yy * w + xx]) best = Math.min(best, (x - xx) ** 2 + (y - yy) ** 2);
    assert.strictEqual(D[y * w + x], best);
  }
});

t('dilate / erode / close / open with a disc', () => {
  const w = 41, h = 41, m = new Uint8Array(w * h); m[20 * w + 20] = 1;
  const d = C.dilate(m, w, h, 5); let a = 0; d.forEach((v) => { a += v; });
  assert.strictEqual(a, 81); // lattice points in a radius-5 disc
  assert.strictEqual(C.erode(d, w, h, 5).reduce((p, q) => p + q, 0), 1);
  const two = new Uint8Array(w * h); for (let y = 10; y < 30; y++) { two[y * w + 10] = two[y * w + 13] = 1; for (let x = 10; x <= 13; x++) if (x === 10 || x === 13) two[y * w + x] = 1; }
  const cl = C.close(two, w, h, 2); assert.strictEqual(cl[20 * w + 11], 1, 'closing fills the 2-px slit');
  const op = C.open(two, w, h, 1); assert.strictEqual(op.reduce((p, q) => p + q, 0), 0, 'opening removes 1-px lines');
});

t('labels, dropSmall and local SD', () => {
  const w = 20, h = 10, m = new Uint8Array(w * h);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) m[y * w + x] = 1;
  for (let y = 5; y < 10; y++) for (let x = 10; x < 20; x++) m[y * w + x] = 1;
  const L = C.label(m, w, h);
  assert.deepStrictEqual(L.comps.map((c) => c.area).sort((a, b) => a - b), [9, 50]);
  assert(L.comps.find((c) => c.area === 50).border);
  assert.strictEqual(C.dropSmall(m, w, h, 10).reduce((p, q) => p + q, 0), 50);
  const g = new Float32Array(w * h).fill(7); const sd = C.localSD(g, w, h, 2); assert(sd.every((v) => v === 0));
  g[5 * w + 5] = 7 + 25; const sd2 = C.localSD(g, w, h, 1); near(sd2[5 * w + 5], Math.sqrt(25 * 25 / 9 - (25 / 9) ** 2), 'SD of 1 spike in 3×3', 1e-4);
});

t('downsample keeps the mean and the factor', () => {
  const w = 300, h = 200, g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (i % w) < 150 ? 40 : 200;
  const d = C.downsample(g, w, h, 100);
  assert.strictEqual(d.w, 100); assert.strictEqual(d.h, 67); near(d.f, 3, 'factor', 0.02);
  near(d.g.reduce((p, q) => p + q, 0) / d.g.length, 120, 'mean', 1.5);
});

t('width across a straight band, vertical and tilted, is its true width', () => {
  for (const [ang, width] of [[0, 100], [30, 80], [-12, 140]]) {
    const w = 600, h = 450, m = new Uint8Array(w * h), a = ang * Math.PI / 180, ux = -Math.sin(a), uy = Math.cos(a);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = (x - 300) * uy - (y - 225) * ux; m[y * w + x] = Math.abs(d) < width / 2 ? 1 : 0; }
    const me = C.measure(m, w, h);
    near(me.width, width, 'width at ' + ang + '°', width * 0.03);
    assert(me.widthSd < 2, 'SD ' + me.widthSd);
    near(Math.abs(Math.abs(me.axis.angle) - 90), Math.abs(ang), 'axis angle', 1.5);
  }
});

t('segmentation of synthetic phase contrast: Dice ≥ 0.9 and width within 10%', () => {
  for (const o of [{ gap: 220, seed: 1 }, { gap: 140, seed: 3, angle: 20 }, { gap: 300, seed: 11, angle: -8, shift: 40 }]) {
    const s = C.synth(o), r = C.segment(s.g, s.w, s.h, {});
    const cmp = C.compare(r.wound, s.truth);
    assert(cmp.dice >= 0.9, JSON.stringify(o) + ' dice ' + cmp.dice);
    const a = C.measure(r.wound, s.w, s.h), b = C.measure(s.truth, s.w, s.h);
    near(a.width, b.width, 'width ' + JSON.stringify(o), b.width * 0.1);
  }
});

t('a closed monolayer has no gap; mode "main" keeps one scratch', () => {
  const s = C.synth({ gap: 0, seed: 9 }), r = C.segment(s.g, s.w, s.h, {});
  assert(r.wound.reduce((p, q) => p + q, 0) / r.wound.length < 0.005);
  const s2 = C.synth({ gap: 200, seed: 4 }), r2 = C.segment(s2.g, s2.w, s2.h, { mode: 'main' });
  assert.strictEqual(C.label(r2.wound, s2.w, s2.h).comps.length, 1);
});

t('run(): later images only count gap inside the first image\'s scratch', () => {
  const s0 = C.synth({ gap: 220, seed: 5 }), r0 = C.run(s0.g, s0.w, s0.h, {}, null, true);
  const s1 = C.synth({ gap: 120, seed: 6 });
  // punch a smooth hole far from the scratch into the later image
  for (let y = 40; y < 120; y++) for (let x = 20; x < 110; x++) s1.g[y * s1.w + x] = 128;
  const all = C.segment(s1.g, s1.w, s1.h, { mode: 'all' }).wound, main = C.run(s1.g, s1.w, s1.h, {}, r0.wound, false).wound;
  assert(all[80 * s1.w + 60] === 1 && main[80 * s1.w + 60] === 0, 'hole outside the scratch dropped');
  assert(main[240 * s1.w + 320] === 1, 'scratch kept');
});

t('file names → well and time', () => {
  const cases = {
    'B3_24h.tif': ['B3', 24], 'ctrl-1 t=12 hr.png': ['ctrl-1', 12], 'EXP1_2_27HRS_001.tif': ['EXP1_2_001', 27], 'well A1 T03.tif': ['well A1', 3],
    'siRNA_2_48.jpg': ['siRNA_2', 48], 'DMSO-1_0h.tif': ['DMSO-1', 0], 'KD#2 well3 30min.png': ['KD#2 well3', 0.5], 'x_2d.tiff': ['x', 48], 'PC2ar24.jpg': ['PC2ar24', null]
  };
  for (const f in cases) { const p = C.parseName(f); assert.deepStrictEqual([p.well, p.t], cases[f], f); }
});

t('series: closure, rates from the width line, t½ by interpolation', () => {
  const s = C.series([{ t: 24, area: 50, width: 250 }, { t: 0, area: 100, width: 500 }, { t: 12, area: 70, width: 370 }, { t: 48, area: 10, width: 20 }]);
  assert.deepStrictEqual(s.pts.map((p) => p.t), [0, 12, 24, 48]);
  assert.deepStrictEqual(s.pts.map((p) => p.closure), [0, 30, 50, 90]);
  near(s.pts[1].migr, (500 - 370) / 24, 'migration rate from start', 1e-12);
  // least squares of width on time over all 4 points
  const x = [0, 12, 24, 48], y = [500, 370, 250, 20], mx = 21, my = 285;
  const b = x.reduce((a, xi, i) => a + (xi - mx) * (y[i] - my), 0) / x.reduce((a, xi) => a + (xi - mx) ** 2, 0);
  near(s.rate, -b, 'rate', 1e-9); near(s.speed, -b / 2, 'speed', 1e-9);
  near(s.t50, 24, 't½ exactly at 24 h', 1e-12); assert.strictEqual(s.t50How, 'interp');
  const s2 = C.series([{ t: 0, area: 100, width: 400 }, { t: 10, area: 60, width: 240 }, { t: 20, area: 40, width: 160 }]);
  near(s2.t50, 10 + (50 - 40) / (60 - 40) * 10, 't½ between 10 and 20 h', 1e-12);
});

t('series: closed points stop the fit, extrapolated t½, flags', () => {
  const s = C.series([{ t: 0, area: 100, width: 300 }, { t: 12, area: 40, width: 120 }, { t: 24, area: 2, width: 6 }, { t: 48, area: 0, width: 0 }]);
  assert.strictEqual(s.nFit, 3, 'fit ends at the first closed point');
  assert(s.flags.some((f) => f.code === 'closed' && f.t === 24));
  const s2 = C.series([{ t: 0, area: 100, width: 300 }, { t: 24, area: 80, width: 240 }]);
  assert.strictEqual(s2.t50How, 'extrap'); near(s2.t50, 60, 'extrapolated t½ from the width line', 1e-9);
  assert(s2.flags.some((f) => f.code === 't50extrap'));
  const s3 = C.series([{ t: 0, area: 100, width: 300, widthSd: 140, frac: 0.01 }, { t: 24, area: 120, width: 360 }]);
  const codes = s3.flags.map((f) => f.code);
  assert(codes.includes('widen') && codes.includes('uneven') && codes.includes('noscratch'), codes.join());
});

t('groups: mean ± SD per time point, outlier, Welch t-test (p from the F distribution)', () => {
  const mk = (w0, ws) => C.series([{ t: 0, area: w0, width: w0 }].concat(ws.map((w, i) => ({ t: (i + 1) * 12, area: w, width: w }))));
  const ctrl = [mk(400, [300, 200]), mk(420, [310, 215]), mk(380, [290, 190])];
  const drug = [mk(400, [360, 330]), mk(410, [370, 340]), mk(390, [355, 320]), mk(400, [250, 100])];
  const r = C.groups({ Control: ctrl, Drug: drug }, 'Control', 24, null, E.pF);
  const c24 = r.Control.tp.find((q) => q.t === 24);
  const vals = [50, (1 - 215 / 420) * 100, 50];
  near(c24.closure, vals.reduce((a, b) => a + b) / 3, 'mean closure', 1e-9);
  assert.deepStrictEqual(r.Drug.outliers, [3], 'the fast drug well is off the median');
  const a = r.Drug.tp.find((q) => q.t === 24).vals, b = c24.vals;
  const ma = a.reduce((p, q) => p + q) / a.length, mb = b.reduce((p, q) => p + q) / b.length;
  const va = a.reduce((p, q) => p + (q - ma) ** 2, 0) / (a.length - 1) / a.length, vb = b.reduce((p, q) => p + (q - mb) ** 2, 0) / (b.length - 1) / b.length;
  const tt = (ma - mb) / Math.sqrt(va + vb), df = (va + vb) ** 2 / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
  near(r.Drug.cmpClosure.t, tt, 't', 1e-9); near(r.Drug.cmpClosure.df, df, 'df', 1e-9);
  // two-sided p of t = 2, df = 10 is 0.0734 (tables): checks the F-distribution route used for p
  near(E.pF(4, 1, 10), 0.07339, 'p(t=2, df=10)', 2e-4);
  assert(r.Drug.cmpRate && r.Drug.cmpRate.p > 0 && r.Drug.cmpRate.p < 1);
  assert.strictEqual(r.Control.cmpClosure, undefined);
});

t('TIFF reader: 16-bit grey, LZW-free strip, ImageJ scale', () => {
  const T = require('../tools/scratch-assay/tiff-read.js');
  // build a tiny 4×3 16-bit little-endian TIFF with ImageJ unit=micron and XResolution 2 px/µm
  const w = 4, h = 3, desc = 'ImageJ=1.54f\nunit=micron\n\0', ents = [];
  const dataOff = 8, data = new Uint16Array(w * h).map((_, i) => i * 1000);
  const descOff = dataOff + data.byteLength, resOff = descOff + desc.length + (desc.length % 2), ifdOff = resOff + 8;
  const tags = [[256, 3, 1, w], [257, 3, 1, h], [258, 3, 1, 16], [259, 3, 1, 1], [262, 3, 1, 1], [270, 2, desc.length, descOff], [273, 4, 1, dataOff], [277, 3, 1, 1], [278, 3, 1, h], [279, 4, 1, data.byteLength], [282, 5, 1, resOff], [283, 5, 1, resOff], [296, 3, 1, 1]];
  const buf = new ArrayBuffer(ifdOff + 2 + tags.length * 12 + 4), dv = new DataView(buf);
  dv.setUint16(0, 0x4949); dv.setUint16(0, 0x4949, true); dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true);
  new Uint16Array(buf, dataOff, w * h).set(data);
  for (let i = 0; i < desc.length; i++) dv.setUint8(descOff + i, desc.charCodeAt(i));
  dv.setUint32(resOff, 2, true); dv.setUint32(resOff + 4, 1, true);
  dv.setUint16(ifdOff, tags.length, true);
  tags.forEach((tg, i) => { const o = ifdOff + 2 + i * 12; dv.setUint16(o, tg[0], true); dv.setUint16(o + 2, tg[1], true); dv.setUint32(o + 4, tg[2], true); if (tg[1] === 3 && tg[2] === 1) dv.setUint16(o + 8, tg[3], true); else dv.setUint32(o + 8, tg[3], true); });
  void ents;
  return T.decode(buf, 'minmax').then((r) => {
    assert.strictEqual(r.w, 4); assert.strictEqual(r.h, 3); assert.strictEqual(r.bits, 16);
    assert.strictEqual(r.rgba[0], 0); assert.strictEqual(r.rgba[(w * h - 1) * 4], 255);
    near(r.cal.umpp, 0.5, 'µm per pixel from ImageJ', 1e-12);
    console.log('ok  TIFF reader (async part)');
  });
});

const val = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'scratch', 'bbbc019-validation.json'), 'utf8'));
t('BBBC019 validation record is present and beats the published tools on average', () => {
  assert.strictEqual(val.algorithm, C.ALGO);
  assert(val.all.us > val.all.tscratch && val.all.us > val.all.topman && val.all.us > val.all.multiCellSeg);
  assert.strictEqual(Object.values(val.sets).reduce((a, s) => a + s.n, 0), 165);
});

setTimeout(() => console.log(`\n${n} tests passed`), 50);
