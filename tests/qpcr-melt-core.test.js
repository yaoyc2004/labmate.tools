/* Melt-curve maths and readers of the qPCR tool (tools/qpcr/melt-core.js, window.LMMelt).
   Fixtures in tests/fixtures/melt are written by scripts/make-melt-examples.py from a two-state melt model, in the layouts of the
   instruments' documented exports; truth.json has the simulated Tm of every species in every well.
   Run from the repo root:  node tests/qpcr-melt-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
global.window = {};
require('../tools/qpcr/qpcr-core.js');
require('../tools/qpcr/melt-core.js');
const M = window.LMMelt;

let n = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const FX = path.join(__dirname, 'fixtures', 'melt');
const truth = JSON.parse(fs.readFileSync(path.join(FX, 'truth.json'), 'utf8'));
const read = (f) => M.readAny(f, fs.readFileSync(path.join(f.includes('/') ? '' : FX, f)));

// model curve: −dF/dT of F = Σ a·θ(T)·(1 − 0.01(T − 65)), θ = 1/(1 + e^((T − Tm)/w))
const theta = (T, tm, w) => 1 / (1 + Math.exp((T - tm) / w));
const model = (species, step = 0.25, lo = 60, hi = 95) => {
  const t = [], f = [];
  for (let T = lo; T <= hi + 1e-9; T += step) { t.push(+T.toFixed(3)); f.push(species.reduce((s, [a, tm, w]) => s + a * theta(T, tm, w) * (1 - 0.01 * (T - 65)), 0) + 400 * Math.exp(-(T - 65) / 18)); }
  return { t, f };
};

t('Savitzky–Golay: exact on a quadratic (smoothing and derivative)', () => {
  const y = Array.from({ length: 30 }, (_, i) => 3 + 2 * i - 0.1 * i * i);
  const s = M.sgSmooth(y, 3), d = M.sgDeriv(y, 3, 1);
  for (let i = 3; i < 27; i++) { near(s[i], y[i], 1e-9, 'smooth ' + i); near(d[i], 2 - 0.2 * i, 1e-9, 'deriv ' + i); }
});

t('one product: Tm from raw fluorescence within 0.1 °C, one peak, at 0.5 and 0.1 °C steps', () => {
  for (const step of [0.5, 0.1]) {
    const c = model([[3000, 84.3, 0.55]], step);
    const p = M.prepare(c);
    const pk = M.peaks(p.t, p.d).filter((k) => k.size > 50);
    assert.strictEqual(pk.length, 1, 'peaks at step ' + step);
    near(pk[0].tm, 84.3, 0.1, 'Tm step ' + step);
    near(pk[0].width, 3.525 * 0.55, 0.35, 'width');
  }
});

t('a second product on the shoulder keeps its size; primer dimer is called as dimer', () => {
  const c = model([[1800, 86.0, 0.5], [900, 89.0, 0.5], [500, 75.0, 0.95]], 0.2);
  const res = M.analyze({ wells: [{ uid: 'a', well: 'A1', target: 'X', task: 'unknown', curve: c }] });
  const w = res.wells[0];
  assert.deepStrictEqual(w.peaks.map((k) => k.kind), ['product', 'other', 'dimer']);
  near(w.peaks[1].tm, 89.0, 0.2, 'second Tm');
  assert(w.peaks[1].rel > 0.35, 'second peak size ' + w.peaks[1].rel);
  const codes = w.flags.map((f) => f[0]);
  assert(codes.includes('DOUBLE PEAK') && codes.includes('PRIMER DIMER'), codes.join());
});

t('exported dF/dT with negative peaks is flipped', () => {
  const c = model([[3000, 82, 0.55]], 0.5);
  const p = M.prepare(c);
  const neg = M.prepare({ t: p.t, d: p.d.map((v) => -v) });
  near(M.peaks(neg.t, neg.d).sort((a, b) => b.size - a.size)[0].tm, 82, 0.1, 'Tm');
});

t('noise alone in an NTC is not a peak; no product means NO PEAK', () => {
  let s = 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const wells = [];
  for (let i = 0; i < 6; i++) { const c = model([[3000, 83, 0.55]], 0.5); c.f = c.f.map((v) => v + rnd() * 8); wells.push({ uid: 's' + i, well: 'A' + (i + 1), sample: 'S' + (i >> 1), target: 'G', task: 'unknown', curve: c }); }
  const ntc = model([], 0.5); ntc.f = ntc.f.map((v) => v + rnd() * 8);
  wells.push({ uid: 'n', well: 'G1', target: 'G', task: 'ntc', curve: ntc });
  const empty = model([], 0.5); empty.f = empty.f.map((v) => v + rnd() * 8);
  wells.push({ uid: 'e', well: 'A9', sample: 'S9', target: 'G', task: 'unknown', curve: empty });
  const res = M.analyze({ wells });
  assert.deepStrictEqual(res.wells.find((w) => w.uid === 'n').flags.map((f) => f[0]), ['CLEAN']);
  assert.deepStrictEqual(res.wells.find((w) => w.uid === 'e').flags.map((f) => f[0]), ['NO PEAK']);
  assert.strictEqual(res.genes[0].verdict, 'Check: no peak ×1');
  near(res.genes[0].tm, 83, 0.1, 'gene Tm');
});

t('Tm shift and replicate disagreement follow the thresholds', () => {
  const ws = [83.0, 83.05, 83.1, 84.4].map((tm, i) => ({ uid: 'w' + i, well: 'A' + (i + 1), sample: i < 3 ? 'S1' : 'S2', target: 'G', task: 'unknown', curve: model([[3000, tm, 0.55]], 0.1) }));
  ws.push({ uid: 'w9', well: 'B1', sample: 'S2', target: 'G', task: 'unknown', curve: model([[3000, 83.0, 0.55]], 0.1) });
  let res = M.analyze({ wells: ws });
  const f = (u) => res.wells.find((w) => w.uid === u).flags.map((x) => x[0]);
  assert(f('w3').includes('Tm SHIFT') && f('w3').includes('REPLICATES DIFFER'), f('w3').join());
  assert.deepStrictEqual(f('w0'), []);
  res = M.analyze({ wells: ws, th: { shift: '2', rep: '2' } });
  assert.deepStrictEqual(f('w3'), []);
});

t('predicted Tm: %GC formula with Mg²⁺ as a sodium equivalent', () => {
  const seq = 'GC'.repeat(30) + 'AT'.repeat(45); // 150 bp, 40% GC
  const p = M.predictTm(seq);
  const na = (50 + 120 * Math.sqrt(3 - 0.8)) / 1000;
  near(p.tm, 81.5 + 16.6 * Math.log10(na) + 0.41 * 40 - 675 / 150, 1e-9, 'Tm');
  assert.strictEqual(p.n, 150);
  assert.strictEqual(M.predictTm('ACGT'), null);
  assert.strictEqual(M.predictTm('>amp\nacgu acgt'.repeat(1)), null);
  near(M.predictTm('>amplicon 1\n' + 'acgt'.repeat(25)).gc, 50, 1e-9, 'FASTA, lower case');
});

t('labels and wells', () => {
  assert.deepStrictEqual(M.splitLabel('A01: Ctrl_1'), { well: 'A1', rest: 'Ctrl_1' });
  assert.deepStrictEqual(M.splitLabel('B12 - LPS 3, SYBR - Fluorescence (R)'), { well: 'B12', rest: 'LPS 3' });
  assert.deepStrictEqual(M.splitLabel('Ctrl_1 GAPDH'), { well: '', rest: 'Ctrl_1 GAPDH' });
  assert.strictEqual(M.wellOf('h09'), 'H9');
  assert.strictEqual(M.wellOf('Q1'), '');
  assert.strictEqual(M.taskOf('NTC'), 'ntc'); assert.strictEqual(M.taskOf('Neg Ctrl'), 'ntc'); assert.strictEqual(M.taskOf('Std-03'), 'standard'); assert.strictEqual(M.taskOf('Unkn'), 'unknown');
});

// ---- every instrument layout: read, merge the annotations, same Tm and the same verdicts as the simulation
const LAYOUTS = [
  ['quantstudio-melt.txt', 'Thermo QuantStudio / ViiA 7', 'sections', 'deriv', 'task'],
  ['abi7500-melt.txt', 'Applied Biosystems 7500 / StepOne', 'sections', 'deriv', true],
  ['lightcycler480-melt.txt', 'Roche LightCycler 480', 'long', 'raw', false],
  ['rotorgene-melt.csv', 'Qiagen Rotor-Gene', 'wide', 'raw', false],
  ['ariamx-melt.csv', 'Agilent AriaMx / Mx3005P', 'wide', 'raw', false],
  ['generic-derivative.tsv', 'Generic table', 'wide', 'deriv', false]
];
const ORDER = Object.keys(truth);
async function analyseFixture(file) {
  const r = await read(file);
  assert.strictEqual(r.sets.length, 1, file + ': sets');
  const s = r.sets[0];
  const wells = s.curves.map((c, i) => {
    const key = c.well || ORDER[i];
    const tr = truth[key];
    return { uid: key, well: key, sample: tr.sample, target: tr.gene, task: tr.ntc ? 'ntc' : 'unknown', curve: c };
  });
  return { r, s, res: M.analyze({ wells }) };
}
for (const [file, inst, layout, kind, annot] of LAYOUTS) {
  t(`${file}: ${inst}, ${layout}, ${kind}; 9 wells, Tm within 0.15 °C, flags as simulated`, async () => {
    const { r, s, res } = await analyseFixture(file);
    assert.strictEqual(s.instrument, inst);
    assert.strictEqual(s.layout, layout);
    assert.strictEqual(s.kind, kind);
    assert.strictEqual(s.curves.length, 9);
    if (annot) { assert(r.annots.length >= 1, 'annotations'); if (annot === 'task') assert.strictEqual(r.annots[0].G5.task, 'ntc'); assert.strictEqual(r.annots[0].A7.target, 'IL6'); }
    for (const w of res.wells) {
      const tr = truth[w.uid], f = w.flags.map((x) => x[0]);
      for (const k of w.peaks) { const d = Math.min(...tr.tms.map((x) => Math.abs(x - k.tm))); assert(d <= (k.kind === 'dimer' ? 0.5 : 0.15), `${file} ${w.uid}: peak ${k.tm.toFixed(2)} vs ${tr.tms}`); }
      assert.strictEqual(w.peaks.length, tr.tms.length, `${file} ${w.uid}: peaks ${w.peaks.map((k) => k.tm.toFixed(1))} vs ${tr.tms}`);
      if (w.uid === 'E11') { assert(f.includes('DOUBLE PEAK'), file + ' E11 ' + f); near(w.peaks[1].tm, 90.6, 0.2, 'E11 second'); }
      if (w.uid === 'A7' || w.uid === 'A8') assert(f.includes('PRIMER DIMER'), file + ' ' + w.uid + ' ' + f);
      if (w.uid === 'G5') assert(f.includes('PRODUCT IN NTC'), file + ' G5 ' + f);
      if (w.uid === 'G4') assert.deepStrictEqual(f, ['CLEAN'], file + ' G4');
      if (w.uid === 'G7') assert.deepStrictEqual(f, ['PRIMER DIMER IN NTC'], file + ' G7');
      if (['A1', 'A2', 'E10'].includes(w.uid)) assert.deepStrictEqual(f, [], file + ' ' + w.uid + ' ' + f);
    }
  });
}

t('QuantStudio text: raw fluorescence and exported derivative give the same Tm', async () => {
  const r = await read('quantstudio-melt.txt');
  for (const c of r.sets[0].curves) {
    assert(c.f && c.d, 'both columns');
    if (!truth[c.well].tms.length) continue;
    const a = M.prepare({ t: c.t, d: c.d }), b = M.prepare({ t: c.t, f: c.f });
    const top = (p) => M.peaks(p.t, p.d).sort((x, y) => y.size - x.size)[0].tm;
    near(top(a), top(b), 0.25, c.label);
  }
});

t('CFX example: three files merge into 80 wells; verdicts per gene', async () => {
  const dir = path.join(__dirname, '../tools/qpcr');
  const rs = await Promise.all(['example-cfx-melt-derivative.csv', 'example-cfx-melt-rfu.csv', 'example-cfx-melt-cq.csv'].map((f) => M.readAny(f, fs.readFileSync(path.join(dir, f)))));
  assert.deepStrictEqual(rs.map((r) => r.sets.map((s) => s.instrument + '/' + s.kind)), [['Bio-Rad CFX/deriv'], ['Bio-Rad CFX/raw'], []]);
  assert.strictEqual(rs[2].annots.length, 1);
  const A = rs[2].annots[0];
  assert.strictEqual(Object.keys(A).length, 80);
  assert.strictEqual(A.G5.task, 'ntc'); assert.strictEqual(A.G5.target, 'ACTB'); assert.strictEqual(A.A1.sample, 'Ctrl_1');
  const der = rs[0].sets[0].curves, raw = rs[1].sets[0].curves;
  assert.strictEqual(der.length, 80);
  const wells = der.map((c, i) => ({ uid: c.well, well: c.well, sample: A[c.well].sample || 'NTC', target: A[c.well].target, task: A[c.well].task, cq: A[c.well].cq, curve: { t: c.t, d: c.d, f: raw[i].f } }));
  const res = M.analyze({ wells });
  const v = Object.fromEntries(res.genes.map((g) => [g.target, [g.verdict, +g.tm.toFixed(1)]]));
  assert.deepStrictEqual(v, {
    ACTB: ['Check: product in NTC ×1', 85.9],
    GAPDH: ['Single specific product', 83.6],
    IL6: ['Check: primer dimer ×9', 81.2],
    MYC: ['Check: double peak ×1, Tm shift ×1, replicates differ ×3', 87.4]
  });
  const fl = (u) => res.wells.find((w) => w.uid === u).flags.map((f) => f[0]);
  assert.deepStrictEqual(fl('E11'), ['DOUBLE PEAK']);
  assert.deepStrictEqual(fl('G7'), ['PRIMER DIMER IN NTC']);
  assert.deepStrictEqual(fl('G1'), ['CLEAN']);
  assert(fl('C12').includes('Tm SHIFT'));
  assert.strictEqual(res.wells.filter((w) => w.target === 'IL6' && w.sample.startsWith('LPS') && w.flags.length).length, 0, 'LPS IL6 wells clean');
});

t('the results file alone gives names, not curves; run files and old .xls get a clear message', async () => {
  const r = await M.readAny('cq.csv', fs.readFileSync(path.join(__dirname, '../tools/qpcr/example-cfx-melt-cq.csv')));
  assert.strictEqual(r.sets.length, 0);
  for (const [name, re] of [['run.pcrd', /CFX Maestro/], ['run.eds', /Melt Curve Raw Data/], ['exp.ixo', /LightCycler 480/], ['x.rex', /Rotor-Gene/]]) {
    await assert.rejects(M.readAny(name, new Uint8Array([1, 2, 3]).buffer), re);
  }
  await assert.rejects(M.readAny('old.xls', new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]).buffer), /\.xls/);
  await assert.rejects(M.readAny('x.json', Buffer.from('{"a":1}')), /not a melt-curve record/);
});

t('pasted table without a header: first column temperature', () => {
  const c = model([[3000, 84, 0.55]], 0.5), c2 = model([[3000, 81, 0.55]], 0.5);
  const text = c.t.map((T, i) => [T, c.f[i].toFixed(2), c2.f[i].toFixed(2)].join('\t')).join('\n');
  const r = M.readPaste(text);
  assert.strictEqual(r.sets[0].curves.length, 2);
  assert.strictEqual(r.sets[0].kind, 'raw');
  const res = M.analyze({ wells: r.sets[0].curves.map((x, i) => ({ uid: 'p' + i, target: 'G' + i, curve: x })) });
  near(res.wells[0].main.tm, 84, 0.1, 'Tm 1'); near(res.wells[1].main.tm, 81, 0.1, 'Tm 2');
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log('ok  ' + name); }
  console.log(n + ' tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
