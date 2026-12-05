/* Core of the Sanger Sequence Verifier (tools/sanger-verify/abif.js + sanger-core.js).
   The .ab1 reader and the alignment scores are checked against Biopython (tests/fixtures/sanger/biopython.json,
   written by tests/sanger_reference.py); the verdicts against the simulated example (scripts/make-sanger-examples.py)
   and against reads built here with known changes.
   Run from the repo root:  node tests/sanger-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const A = require('../tools/sanger-verify/abif.js');
const S = require('../tools/sanger-verify/sanger-core.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const FIX = path.join(__dirname, 'fixtures/sanger');
const EX = path.join(__dirname, '../tools/sanger-verify/examples');
const bio = JSON.parse(fs.readFileSync(path.join(FIX, 'biopython.json'), 'utf8'));

// ---------------------------------------------------------------- .ab1 reader
Object.keys(bio.abif).forEach((f) => {
  t(`reads ${f} exactly as Biopython does`, () => {
    const r = A.parse(fs.readFileSync(path.join(FIX, f)));
    const e = bio.abif[f];
    assert.strictEqual(r.seq, e.seq);
    assert.deepStrictEqual(r.qual, e.qual);
    assert.deepStrictEqual(r.ploc, e.ploc);
    assert.strictEqual(r.name, e.name);
    assert.strictEqual(r.order, e.order);
    Object.keys(e.trace).forEach((b) => {
      const ch = Array.from(r.trace[b]);
      assert.strictEqual(ch.length, e.trace[b].n);
      assert.strictEqual(ch.reduce((a, x) => a + x, 0), e.trace[b].sum);
      assert.deepStrictEqual(ch.slice(0, 20), e.trace[b].first);
    });
  });
});
t('a file that is not ABIF, an SCF file and a cut-off file give error codes, not garbage', () => {
  assert.throws(() => A.parse(Buffer.from('>seq\nACGT\n')), /notabif/);
  assert.throws(() => A.parse(Buffer.concat([Buffer.from('.scf'), Buffer.alloc(100)])), /scf/);
  const good = fs.readFileSync(path.join(FIX, '3100.ab1'));
  assert.throws(() => A.parse(good.subarray(0, 2000)), /baddir|nobases/);
});

// ---------------------------------------------------------------- alignment
t(`alignment scores match Biopython PairwiseAligner on ${bio.align.length} cases`, () => {
  bio.align.forEach((c, i) => assert.strictEqual(S.align(c.read, c.ref).score, c.score, 'case ' + i));
});
t('the columns of every alignment add up to its score and use every read base once', () => {
  bio.align.forEach((c, i) => {
    const a = S.align(c.read, c.ref);
    let s = 0, gap = null, prevRef = null;
    a.cols.forEach(([ti, qi]) => {
      if (ti >= 0 && qi >= 0) { s += S.subScore(c.read[qi], c.ref[ti]); gap = null; }
      else { const kind = ti < 0 ? 'ins' : 'del'; s += gap === kind ? S.SC.extend : S.SC.open; gap = kind; }
      if (ti >= 0) { if (prevRef != null) assert.strictEqual(ti, prevRef + 1); prevRef = ti; }
    });
    assert.strictEqual(s, a.score, 'case ' + i);
    assert.deepStrictEqual(a.cols.filter((x) => x[1] >= 0).map((x) => x[1]), [...Array(c.read.length).keys()]);
  });
});

// ---------------------------------------------------------------- trimming, helpers
t('Mott trimming keeps the stretch with the largest summed score (brute force check)', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 300; k++) {
    const q = Array.from({ length: 5 + Math.floor(rnd() * 60) }, () => Math.floor(rnd() * 45));
    const sc = q.map((x) => 0.05 - Math.pow(10, -x / 10));
    let best = 0;
    for (let i = 0; i < q.length; i++) { let s = 0; for (let j = i; j < q.length; j++) { s += sc[j]; if (s > best + 1e-12) best = s; } }
    const m = S.mott(q, 0.05);
    const got = sc.slice(m.start, m.end).reduce((a, b) => a + b, 0);
    assert(Math.abs(got - best) < 1e-9, `${got} vs ${best}`);
  }
  assert.deepStrictEqual(S.mott([3, 3, 3, 3], 0.05), { start: 0, end: 0 });
});
t('reverse complement with IUPAC codes; translation; codon table', () => {
  assert.strictEqual(S.rc('ACGTRYKMN'), 'NKMRYACGT');
  assert.strictEqual(S.translate('ATGGCCTAA'), 'MA*');
  assert.strictEqual(S.codon('TGG'), 'W');
  assert(S.compatible('R', 'A') && !S.compatible('Y', 'A'));
});
t('clone names from file names', () => {
  assert.strictEqual(S.groupKey('C1_M13F.ab1'), 'C1');
  assert.strictEqual(S.groupKey('226032_C-ME-18_pCAGseqF.ab1'), '226032_C-ME-18');
  assert.strictEqual(S.groupKey('S1_M13F_A01.ab1'), 'S1');
  assert.strictEqual(S.groupKey('clone3-T7.ab1'), 'clone3');
  assert.strictEqual(S.groupKey('single.ab1'), 'single');
});
t('reference: GenBank with topology and features, FASTA, plain text', () => {
  const g = S.parseRef(fs.readFileSync(path.join(EX, 'pUC19-GFP.gb'), 'utf8'));
  assert.strictEqual(g.seq.length, 3403); assert.strictEqual(g.circular, true);
  const gfp = g.features.find((f) => f.label === 'GFP');
  assert.deepStrictEqual([gfp.start, gfp.end, gfp.strand, gfp.type], [60, 776, 1, 'CDS']);
  assert.strictEqual(g.features.find((f) => f.label === 'AmpR').strand, -1);
  const f = S.parseRef('>my_plasmid circular\nACGT acgu\nNNRY\n>second\nAAA');
  assert.strictEqual(f.seq, 'ACGTACGTNNRY'); assert.strictEqual(f.name, 'my_plasmid'); assert.strictEqual(f.circular, true); assert(f.warn.includes('multi'));
  assert.strictEqual(S.parseRef('  1 acgtacgt 9 ttgg\n').seq, 'ACGTACGTTTGG');
  const w = S.parseRef('LOCUS       x  20 bp DNA circular\nFEATURES             Location/Qualifiers\n     CDS             join(15..20,1..6)\n                     /gene="wrap"\nORIGIN\n        1 atgaaacccg ggtttaaaat\n//\n');
  assert.deepStrictEqual([w.features[0].start, w.features[0].end, w.features[0].label], [14, 5, 'wrap']);
});

// ---------------------------------------------------------------- the example
const ref = S.parseRef(fs.readFileSync(path.join(EX, 'pUC19-GFP.gb'), 'utf8'));
const idx = S.index(ref.seq, true);
const gfp = ref.features.find((f) => f.label === 'GFP');
const ROI = { start: gfp.start, end: gfp.end, cds: true, strand: 1 };
function cloneOf(names, roi, th, r0 = ref, i0 = idx) {
  return S.judge(r0, names.map((f) => {
    const r = S.prepRead(A.parse(fs.readFileSync(path.join(EX, f))), f, th);
    const a = S.alignRead(r0, i0, r, th);
    return { r, a, c: a.status === 'ok' ? S.callRead(r0, r, a, th) : null };
  }), roi, th);
}
t('example C1: both reads match; the forward read\'s Q9 miscall is overruled by the reverse read → PASS', () => {
  const c = cloneOf(['C1_M13F.ab1', 'C1_M13R.ab1'], ROI);
  assert.strictEqual(c.verdict, 'pass');
  assert.strictEqual(c.coverage, 100);
  const e = c.events.find((x) => x.pos === 400);
  assert(e && e.cls === 'noise' && e.q === 9, JSON.stringify(e));
  assert.strictEqual(c.reads[0].a.rev, false); assert.strictEqual(c.reads[1].a.rev, true);
});
t('example C1: the M13 rev read runs through base 1 of the circular plasmid and still aligns end to end', () => {
  const c = cloneOf(['C1_M13R.ab1'], null);
  const a = c.reads[0].a;
  assert(a.u0 % 3403 > 3000 && a.u1 - a.u0 > 800, `${a.u0}..${a.u1}`);
  assert(a.identity > 0.99);
  assert.strictEqual(c.verdict, 'pass');
});
t('example C2: T>C at base 256 in both reads = p.Y66H, high quality → FAIL', () => {
  const c = cloneOf(['C2_M13F.ab1', 'C2_M13R.ab1'], ROI);
  assert.strictEqual(c.verdict, 'fail');
  const e = c.events.find((x) => x.cls === 'conf');
  assert.deepStrictEqual([e.type, e.pos + 1, e.ref, e.alt, e.aa.text, e.aa.kind, e.by.length], ['sub', 256, 'T', 'C', 'p.Y66H', 'missense', 2]);
});
t('example C3: a 70% second peak at base 361 in both reads → REVIEW (mixed)', () => {
  const c = cloneOf(['C3_M13F.ab1', 'C3_M13R.ab1'], ROI);
  assert.strictEqual(c.verdict, 'review');
  const e = c.events.find((x) => x.type === 'mix' && x.inRoi);
  assert.strictEqual(e.pos + 1, 361); assert(e.ratio > 0.6);
});
t('example C4: failed forward read, reverse read fades early → REVIEW with the GFP start uncovered', () => {
  const c = cloneOf(['C4_M13F.ab1', 'C4_M13R.ab1'], ROI);
  assert.strictEqual(c.verdict, 'review');
  assert.strictEqual(c.reads[0].a.status, 'failed');
  assert(c.coverage > 60 && c.coverage < 80, c.coverage);
  assert.strictEqual(c.gaps[0].start, 60);
  assert(c.reasons.some((r) => r.code === 'coverage') && c.reasons.some((r) => r.code === 'failedread'));
});
t('without a region set, the verdict covers what the reads span', () => {
  const c = cloneOf(['C2_M13F.ab1', 'C2_M13R.ab1'], null);
  assert.strictEqual(c.verdict, 'fail'); assert(c.region.span);
  const e = c.events.find((x) => x.cls === 'conf'); assert(!e.aa);   // no coding region set: no protein change
});
t('raising the high-quality threshold above every base turns C2 from FAIL into REVIEW', () => {
  const c = cloneOf(['C2_M13F.ab1', 'C2_M13R.ab1'], ROI, { qHi: 61 });
  assert.strictEqual(c.verdict, 'review');
});
t('layout and consensus: one column per reference base plus insertions; consensus carries the mutation', () => {
  const c = cloneOf(['C2_M13F.ab1', 'C2_M13R.ab1'], ROI);
  const lay = S.layout(ref, c);
  assert.strictEqual(lay.rows.length, 2);
  assert.strictEqual(lay.cols.length, lay.refRow.length);
  const cons = S.consensus(ref, c, lay);
  const k = lay.cols.findIndex((x) => ((x.u % 3403) + 3403) % 3403 === 255 && !x.ins);
  assert.strictEqual(cons[k], 'C');
  assert.strictEqual(lay.refRow[k], 'T');
});

// ---------------------------------------------------------------- reads built here
function fakeRead(seq, name, q = 45) {
  return S.prepRead({ name: name, seq: seq, qual: Array.from(seq, () => q), ploc: null, trace: null }, name);
}
function judgeSeqs(seqs, roi, r0 = ref) {
  const i0 = S.index(r0.seq, r0.circular);
  return S.judge(r0, seqs.map((s, k) => { const r = fakeRead(s, 'r' + k); const a = S.alignRead(r0, i0, r); return { r, a, c: a.status === 'ok' ? S.callRead(r0, r, a) : null }; }), roi);
}
const G = ref.seq.slice(gfp.start, gfp.end + 1);
const up = ref.seq.slice(20, gfp.start), down = ref.seq.slice(gfp.end + 1, gfp.end + 60);
t('1-base deletion in the CDS → frameshift with the new stop; FAIL', () => {
  const m = G.slice(0, 150) + G.slice(151);
  const c = judgeSeqs([up + m + down], ROI);
  const e = c.events.find((x) => x.type === 'del');
  assert.strictEqual(c.verdict, 'fail'); assert.strictEqual(e.aa.kind, 'frameshift'); assert(/^p\.[A-Z]51[A-Z]?fs\*\d+$/.test(e.aa.text), e.aa.text);
});
t('in-frame 3-base deletion and a nonsense change are named as such', () => {
  const c = judgeSeqs([up + G.slice(0, 300) + G.slice(303) + down], ROI);
  assert.strictEqual(c.events.find((x) => x.type === 'del').aa.kind, 'inframe-del');
  const codon = 10, cod = G.slice(3 * codon, 3 * codon + 3);
  const stop = up + G.slice(0, 3 * codon) + 'TAA' + G.slice(3 * codon + 3) + down;
  const c2 = judgeSeqs([stop], ROI);
  assert(c2.events.filter((x) => x.cls === 'conf').every((x) => x.aa.kind === 'nonsense'), cod);
  assert.strictEqual(c2.verdict, 'fail');
});
t('a silent change alone → REVIEW, not FAIL', () => {
  // GFP codon 2 is CGT (Arg); CGC is still Arg
  assert.strictEqual(G.slice(3, 6), 'CGT');
  const c = judgeSeqs([up + G.slice(0, 5) + 'C' + G.slice(6) + down], ROI);
  assert.strictEqual(c.verdict, 'review'); assert.strictEqual(c.events[0].aa.text, 'p.R2=');
});
t('a change in a minus-strand CDS (AmpR) is translated on that strand', () => {
  const amp = ref.features.find((f) => f.label === 'AmpR');
  const roi = { start: amp.start, end: amp.end, cds: true, strand: -1 };
  // AmpR codon 1 is ATG at the end of the feature (minus strand): change its 2nd codon base T→C on the coding strand
  const p = amp.end - 1;                    // coding-strand base 2 of codon 1 sits at amp.end - 1 on the plus strand
  assert.strictEqual(S.comp(ref.seq[p]), 'T');
  const seq = ref.seq.slice(p - 400, p) + S.comp('C') + ref.seq.slice(p + 1, p + 300);
  const c = judgeSeqs([seq], roi);
  const e = c.events.find((x) => x.cls === 'conf');
  assert.strictEqual(e.aa.text, 'p.M1?');
});
t('a read from another plasmid does not match; a too-short read is a failed read', () => {
  let s = 11; const rnd = () => 'ACGT'[(s = (s * 48271) % 2147483647) % 4];
  const junk = Array.from({ length: 600 }, rnd).join('');
  const c = judgeSeqs([junk], ROI);
  assert.strictEqual(c.verdict, 'fail'); assert.strictEqual(c.reasons[0].code, 'nomatch');
  const c2 = judgeSeqs([G.slice(0, 30)], ROI);
  assert.strictEqual(c2.verdict, 'review'); assert.strictEqual(c2.reasons[0].code, 'noreads');
});
t('a 4-base deletion in an 8-base homopolymer is downgraded to REVIEW', () => {
  const lin = { seq: 'ACGTTGCATGCAGTCAGTCCATGA' .repeat(3) + 'GAAAAAAAACT' + 'TGCATCGATCGGATCGATCAGCTAGCTAGGCAT'.repeat(3), circular: false, features: [] };
  const i = lin.seq.indexOf('GAAAAAAAACT');
  const read = lin.seq.slice(0, i + 1) + 'AAAA' + lin.seq.slice(i + 9);
  const c = judgeSeqs([read], null, lin);
  const e = c.events.find((x) => x.type === 'del');
  assert.strictEqual(e.cls, 'review'); assert.strictEqual(e.why, 'hp');
});
t('thresholds are sanitised (qLo never above qHi, odd values fall back to defaults)', () => {
  const th = S.th({ qHi: 25, qLo: 40, mix: 'x', minLen: 3 });
  assert.deepStrictEqual([th.qHi, th.qLo, th.mix, th.minLen], [25, 25, 0.25, 10]);
});

console.log(n + ' passed');
