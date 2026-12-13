/* Page behaviour of the Sanger Sequence Verifier (tools/sanger-verify): example verdicts, detail and trace viewer,
   stepping through differences, thresholds, English only, exports, uploading files, regrouping, removing a read,
   clearing, restore after reload, and page widths.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/sanger-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the example is fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const EX = path.join(ROOT, 'tools/sanger-verify/examples');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.gb': 'text/plain', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/tools/sanger-verify/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US', viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.addInitScript(() => { window.LMT_SG_TEST = {}; });
  const ready = (k) => page.waitForFunction((k) => window.LMT_SG_TEST.api && window.LMT_SG_TEST.api.res() && window.LMT_SG_TEST.api.res().clones.length === k, k);
  await page.goto(URL + '?lang=en');
  await ready(4);
  const V = () => page.evaluate(() => Object.fromEntries(window.LMT_SG_TEST.api.res().clones.map((c) => [c.id, { verdict: c.verdict, cov: c.coverage, reasons: c.reasons.map((r) => r.code), conf: c.events.filter((m) => m.inRoi && m.cls === 'conf').map((m) => (m.aa ? m.aa.text : '') + '@' + (m.pos + 1)) }])));

  await t('example opens on first visit: C1 PASS, C2 FAIL (p.Y66H), C3 and C4 REVIEW', async () => {
    const v = await V();
    assert.strictEqual(v.C1.verdict, 'pass'); assert.strictEqual(v.C1.cov, 100);
    assert.strictEqual(v.C2.verdict, 'fail'); assert.deepStrictEqual(v.C2.conf, ['p.Y66H@256']);
    assert.strictEqual(v.C3.verdict, 'review');
    assert.strictEqual(v.C4.verdict, 'review'); assert(v.C4.cov < 100, v.C4.cov);
    const s = await page.textContent('#summary');
    assert(/1\s*pass/.test(s) && /2\s*review/.test(s) && /1\s*fail/.test(s), s);
    assert(await page.isVisible('#exampleNote'));
    assert.strictEqual(await page.locator('#readRows tr').count(), 8);
    assert((await page.textContent('#readRows')).includes('reverse'));
  });
  await t('GFP CDS is picked as the region automatically', async () => {
    const roi = await page.evaluate(() => window.LMT_SG_TEST.api.state().roi);
    assert.strictEqual(roi.cds, '+'); assert.strictEqual(roi.start, 60); assert.strictEqual(roi.end, 776);
    assert((await page.textContent('#roiNow')).toLowerCase().includes('gfp'));
  });
  await t('C2 detail is open with the confident T>C and the viewer is on it', async () => {
    const d = await page.textContent('#detail');
    assert(d.includes('p.Y66H') && d.includes('CONFIDENT'), d.slice(0, 400));
    const w = await page.evaluate(() => window.LMT_SG_TEST.api.view());
    assert(w.cols > 500 && w.selEv != null && w.selCol != null, JSON.stringify(w));
    assert((await page.textContent('#viewInfo')).includes('256'));
    const px = await page.evaluate(() => { const c = document.getElementById('cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) k++; return k; });
    assert(px > 2000, 'trace canvas looks empty: ' + px);
  });
  await t('tapping a clone switches the detail; next/previous difference steps through C1', async () => {
    await page.click('#resRows tr[data-c="C1"]');
    assert((await page.textContent('#detail')).includes('C1'));
    assert(await page.locator('#resRows tr[data-c="C1"].is-sel').count());
    await page.click('#nextDiff');
    const a = await page.evaluate(() => window.LMT_SG_TEST.api.view().selCol);
    await page.click('#nextDiff');
    const b = await page.evaluate(() => window.LMT_SG_TEST.api.view().selCol);
    assert(a != null && b != null && b >= a, a + ' ' + b);
    await page.click('#prevDiff');
    await page.fill('#gotoIn', '300'); await page.press('#gotoIn', 'Enter'); await page.dispatchEvent('#gotoIn', 'change');
    assert((await page.textContent('#viewInfo')).includes('300'));
  });
  await t('zoom changes the column width', async () => {
    await page.click('#zoomSeg button[data-v="22"]');
    assert.strictEqual(await page.evaluate(() => window.LMT_SG_TEST.api.view().CW), 22);
    await page.click('#zoomSeg button[data-v="14"]');
  });
  await t('thresholds: Q ≥ 60 turns the C2 change into CHECK (REVIEW); reset brings FAIL back', async () => {
    await page.click('#thBox summary').catch(() => {});
    await page.fill('[data-th="qHi"]', '60'); await page.dispatchEvent('[data-th="qHi"]', 'change');
    let v = await V();
    assert.strictEqual(v.C2.verdict, 'review'); assert.deepStrictEqual(v.C2.conf, []);
    assert((await page.textContent('#thSum')).includes('1 changed'));
    assert((await page.textContent('#methods')).includes('60'));
    await page.click('#thReset');
    v = await V();
    assert.strictEqual(v.C2.verdict, 'fail');
  });
  await t('English only: no English only, no Chinese text, ?lang=zh opens English', async () => {
    assert.strictEqual(await page.$('#langSeg'), null);
    assert.strictEqual(await page.getAttribute('html', 'lang'), 'en');
    assert(!/[\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]/.test(await page.textContent('body')), 'no Chinese text on the page');
    const p3 = await ctx.newPage();
    await p3.goto(URL + '?lang=zh');
    assert.strictEqual(await p3.getAttribute('html', 'lang'), 'en');
    assert(!/[\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]/.test(await p3.textContent('body')));
    await p3.close();
  });
  await t('exports: clone CSV, differences CSV, FASTA consensus, SVG and PNG figure, copy', async () => {
    await page.click('#resRows tr[data-c="C2"]');
    const get = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]); return { name: d.suggestedFilename(), body: fs.readFileSync(await d.path()) }; };
    const c = await get('csv');
    assert(/clones\.csv$/.test(c.name)); const ct = c.body.toString('utf8');
    assert(ct.includes('C2') && ct.includes('FAIL') && ct.includes('p.Y66H'), ct.slice(0, 300));
    assert.strictEqual(ct.trim().split(/\r\n/).length, 5);
    const d = await get('csvDiff'); const dt = d.body.toString('utf8');
    assert(dt.includes('256') && dt.includes('p.Y66H'), dt.slice(0, 300));
    const f = await get('fasta'); const ft = f.body.toString('utf8');
    assert.strictEqual((ft.match(/^>/gm) || []).length, 4, ft.slice(0, 200));
    const s = await get('svg'); const st = s.body.toString('utf8');
    assert(st.startsWith('<svg') || st.startsWith('<?xml')); assert(st.includes('C2'));
    const p = await get('png'); assert(p.body.slice(1, 4).toString() === 'PNG' && p.body.length > 5000);
    await page.click('#copy'); await page.waitForTimeout(100);
    assert(((await page.textContent('#methods')) || '').includes('Mott'));
  });
  await t('upload: clear, open the GenBank file, then add C2 traces from disk', async () => {
    await page.click('#clear');
    assert.strictEqual(await page.evaluate(() => window.LMT_SG_TEST.api.res()), null);
    await page.setInputFiles('#refFile', path.join(EX, 'pUC19-GFP.gb'));
    await page.waitForFunction(() => window.LMT_SG_TEST.api.state().ref);
    assert((await page.textContent('#refMsg')).includes('3403'));
    await page.setInputFiles('#readFile', [path.join(EX, 'C2_M13F.ab1'), path.join(EX, 'C2_M13R.ab1'), path.join(EX, 'C1_M13F.ab1')]);
    await ready(2);
    const v = await V();
    assert.strictEqual(v.C2.verdict, 'fail'); assert.deepStrictEqual(v.C2.conf, ['p.Y66H@256']);
    assert(!(await page.isVisible('#exampleNote')));
  });
  await t('regroup a read by editing its clone name, then remove a read', async () => {
    const inp = page.locator('#readRows input.sg-grp[data-file="C1_M13F.ab1"]');
    await inp.fill('C2'); await inp.dispatchEvent('change');
    await ready(1);
    assert.strictEqual(await page.evaluate(() => window.LMT_SG_TEST.api.res().clones[0].reads.length), 3);
    await page.click('#readRows button[data-del="C1_M13F.ab1"]');
    await page.waitForFunction(() => window.LMT_SG_TEST.api.reads().length === 2);
    assert.strictEqual(await page.locator('#readRows tr').count(), 2);
  });
  await t('a non-ABIF file is reported, not thrown', async () => {
    await page.setInputFiles('#readFile', { name: 'notes.ab1', mimeType: 'application/octet-stream', buffer: Buffer.from('hello world, not a trace file at all') });
    await page.waitForFunction(() => window.LMT_SG_TEST.api.reads().length === 3);
    assert((await page.textContent('#readRows')).toLowerCase().includes('notes.ab1'));
  });
  await t('reload keeps the reference and region and asks for the traces again', async () => {
    await page.reload(); await page.waitForFunction(() => window.LMT_SG_TEST.api && window.LMT_SG_TEST.api.state().ref);
    const st = await page.evaluate(() => ({ ref: window.LMT_SG_TEST.api.state().ref.seq.length, roi: window.LMT_SG_TEST.api.state().roi, n: window.LMT_SG_TEST.api.reads().length }));
    assert.strictEqual(st.ref, 3403); assert(st.roi && st.roi.start === 60); assert.strictEqual(st.n, 0);
    assert((await page.textContent('#refMsg')).includes('.ab1'));
  });
  await t('LOAD EXAMPLE puts the four clones back', async () => {
    await page.click('#example'); await ready(4);
    assert.strictEqual((await V()).C2.verdict, 'fail');
  });
  await t('print view builds a header and removes it afterwards', async () => {
    await page.emulateMedia({ media: 'print' });
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    assert((await page.textContent('#printHead')).includes('pUC19-GFP'));
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.strictEqual(await page.locator('#printHead').count(), 0);
    await page.emulateMedia({ media: 'screen' });
  });
  for (const w of [1440, 834, 390]) {
    await t('no horizontal scroll at ' + w + ' px', async () => {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(150);
      const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert(o <= 0, 'overflow ' + o + ' px at ' + w);
    });
  }
  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });

  await browser.close(); server.close();
  console.log(`\n${n} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
