/* Page behaviour of the Dose-Response & IC50 Analyzer (tools/ic50): example, detail panel, excluding a point,
   constraints, language switch, exports, record round-trip, table paste, print, phone width.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/ic50-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the example is fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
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
  const URL = `http://localhost:${server.address().port}/tools/ic50/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.addInitScript(() => { window.LMT_IC_TEST = {}; });
  await page.goto(URL + '?lang=en');
  await page.waitForFunction(() => window.LMT_IC_TEST.api && window.LMT_IC_TEST.api.res() && window.LMT_IC_TEST.api.res().compounds.length === 3);
  const C = () => page.evaluate(() => Object.fromEntries(window.LMT_IC_TEST.api.res().compounds.map((o) => [o.id, { ic50: o.ic50, verdict: o.verdict, flags: o.flags.map((q) => q.code), vsRef: o.vsRef ? o.vsRef.ratio : null, free: o.fit && o.fit.free }])));

  await t('example opens on first visit: Doxorubicin reliable at ~0.14 µM, Cmpd-17 not reliable, Cmpd-22 inactive', async () => {
    const c = await C();
    assert.strictEqual(c.C1.verdict, 'good'); assert(Math.abs(c.C1.ic50 - 0.137) < 0.005, c.C1.ic50);
    assert.strictEqual(c.C2.verdict, 'poor'); assert(c.C2.flags.includes('nobottom'));
    assert.strictEqual(c.C3.verdict, 'inactive'); assert(c.C3.flags.includes('sd'));
    assert(await page.isVisible('#exampleNote'));
    assert.strictEqual(await page.locator('#qcRows tr').count(), 2);
    assert((await page.textContent('#resRows')).includes('RELIABLE'));
    assert((await page.locator('#chart svg path').count()) > 10);
  });
  await t('Cmpd-17 detail is open with its flags and a next-run range', async () => {
    assert(await page.isVisible('#detail .ic-dchart svg'));
    const d = await page.textContent('#detail');
    assert(d.includes('Cmpd-17') && d.includes('NO BOTTOM PLATEAU'), d.slice(0, 300));
    assert((await page.textContent('#nextBox')).includes('Cmpd-17'));
  });
  await t('tapping a result row switches the detail; tapping again closes it', async () => {
    await page.click('#resRows tr[data-id="C1"]');
    assert((await page.textContent('#detail')).includes('Doxorubicin'));
    assert(await page.locator('#resRows tr[data-id="C1"].is-sel').count());
    await page.click('#resRows tr[data-id="C1"]');
    assert.strictEqual((await page.textContent('#detail')).trim(), '');
  });
  await t('excluding the bubble well H4 clears "replicates disagree" on Cmpd-22, and it can be used again', async () => {
    await page.click('#resRows tr[data-id="C3"]');
    await page.click('#detail .qp-chip[data-pl="0"][data-w="H4"]');
    assert(!(await C()).C3.flags.includes('sd'));
    assert.strictEqual(await page.evaluate(() => window.LMT_IC_TEST.api.state().plates[0].ex.H4), 1);
    assert(!(await page.isVisible('#exampleNote')));
    await page.click('#detail .qp-chip[data-pl="0"][data-w="H4"]');
    assert((await C()).C3.flags.includes('sd'));
  });
  await t('TRY Bottom = 0 on Cmpd-17 makes the fold-difference to Doxorubicin appear', async () => {
    await page.click('#resRows tr[data-id="C2"]');
    await page.click('#detail [data-fit="b0"]');
    const c = await C();
    assert.deepStrictEqual(c.C2.free, [true, false, true, true]);
    assert(c.C2.vsRef > 50, String(c.C2.vsRef));
    assert.strictEqual(await page.getAttribute('#detail [data-fit="b0"]', 'aria-pressed'), 'true');
    await page.click('#detail [data-fit=""]');
    assert((await C()).C2.free[1]);
  });
  await t('constraint buttons in step 3 refit every compound', async () => {
    await page.click('#hillSeg button[data-v="fix"]');
    let c = await C(); assert(!c.C1.free[3]);
    await page.click('#hillSeg button[data-v="free"]');
    await page.click('#topSeg button[data-v="fix"]');
    c = await C(); assert(!c.C1.free[0]);
    await page.click('#topSeg button[data-v="free"]');
    c = await C(); assert(c.C1.free.every(Boolean));
  });
  await t('JUDGEMENT THRESHOLDS: changing one re-judges, survives reload and CLEAR, RESET restores defaults', async () => {
    await page.click('#thBox summary');
    assert.strictEqual(await page.inputValue('#thBox [data-th="ciFold"]'), '10');
    assert((await C()).C2.flags.includes('ciwide'));
    await page.fill('#thBox [data-th="ciFold"]', '1000');
    await page.press('#thBox [data-th="ciFold"]', 'Enter');
    await page.locator('#thBox [data-th="ciFold"]').blur();
    assert(!(await C()).C2.flags.includes('ciwide'));
    assert((await page.textContent('#thSum')).includes('1 changed'));
    assert(await page.locator('#thBox [data-th="ciFold"].is-changed').count());
    assert((await page.textContent('#methods')).includes('wider than 1000-fold'));
    await page.fill('#thBox [data-th="z"]', '0.99');
    await page.locator('#thBox [data-th="z"]').blur();
    assert((await page.textContent('#qcRows')).includes('Z′ < 0.99'));
    await page.reload();
    await page.waitForFunction(() => window.LMT_IC_TEST.api && window.LMT_IC_TEST.api.res());
    assert.strictEqual(await page.inputValue('#thBox [data-th="ciFold"]'), '1000');
    const rec = await page.evaluate(() => window.LMT_IC_TEST.api.record());
    assert.strictEqual(rec.settings.th.ciFold, '1000');
    await page.click('#clear');
    assert.strictEqual(await page.evaluate(() => window.LMT_IC_TEST.api.state().set.th.ciFold), '1000');
    await page.evaluate((r) => window.LMT_IC_TEST.api.openRecord(r), rec);
    await page.click('#thBox summary');
    await page.click('#thReset');
    assert.strictEqual(await page.inputValue('#thBox [data-th="ciFold"]'), '10');
    assert((await C()).C2.flags.includes('ciwide'));
    assert(!(await page.textContent('#thSum')).includes('changed'));
    await page.click('#example');
    await page.waitForFunction(() => window.LMT_IC_TEST.api.state().example);
    await page.evaluate(() => window.LMT_IC_TEST.api.select('C2'));
  });
  await t('中文: the language switch translates the page and the results', async () => {
    await page.click('#langSeg button[data-v="zh"]');
    assert.strictEqual(await page.getAttribute('html', 'lang'), 'zh-CN');
    assert((await page.textContent('h1')).includes('剂量反应'));
    assert((await page.textContent('#resRows')).includes('可信'));
    assert((await page.textContent('#resRows')).includes('无活性'));
    assert(await page.isVisible('.lm-faq.i18n-zh')); assert(!(await page.isVisible('.lm-faq.i18n-en')));
    assert(/[一-鿿]/.test(await page.textContent('#methods')));
    await page.click('#langSeg button[data-v="en"]');
    assert((await page.textContent('h1')).includes('Dose-Response & IC50 Analyzer'));
  });
  await t('CSV downloads: results (one row per compound) and normalised data (every used well)', async () => {
    let [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]);
    let csv = fs.readFileSync(await dl.path(), 'utf8');
    assert(csv.startsWith('﻿Compound,'));
    assert.strictEqual(csv.trim().split(/\r?\n/).length, 1 + 3);
    assert(/Doxorubicin,0\.13/.test(csv), csv.slice(0, 300));
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csvData')]);
    csv = fs.readFileSync(await dl.path(), 'utf8');
    const rows = csv.trim().split(/\r?\n/);
    assert(rows.length > 100, rows.length);
    assert(rows.some((r) => r.includes(',H4,Cmpd-22,')));
  });
  await t('SVG and PNG downloads (overlay of every compound when no row is selected)', async () => {
    await page.evaluate(() => window.LMT_IC_TEST.api.select(null));
    let [dl] = await Promise.all([page.waitForEvent('download'), page.click('#svg')]);
    const svg = fs.readFileSync(await dl.path(), 'utf8');
    assert(/^(<\?xml[^>]*>\s*)?<svg/.test(svg) && svg.trim().endsWith('</svg>'), svg.slice(0, 80));
    for (const nm of ['Doxorubicin', 'Cmpd-17', 'Cmpd-22']) assert(svg.includes(nm), nm);
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#png')]);
    const png = fs.readFileSync(await dl.path());
    assert(png.slice(1, 4).toString() === 'PNG' && png.length > 5000);
  });
  await t('SAVE RECORD → open again: every result matches; a changed record is reported', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#json')]);
    const rec = fs.readFileSync(await dl.path(), 'utf8');
    await page.click('#clear');
    assert.strictEqual(await page.evaluate(() => window.LMT_IC_TEST.api.res()), null);
    await page.setInputFiles('#fileIn', { name: 'run.ic50.json', mimeType: 'application/json', buffer: Buffer.from(rec) });
    await page.waitForFunction(() => /every result matches/.test(document.getElementById('loadMsg').textContent));
    assert.strictEqual((await C()).C1.verdict, 'good');
    const r2 = JSON.parse(rec); r2.results[0].ic50 *= 1.1;
    await page.setInputFiles('#fileIn', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(r2)) });
    await page.waitForFunction(() => /differ from the record/.test(document.getElementById('loadMsg').textContent));
  });
  await t('pasting a normalised table adds its compounds and fits them', async () => {
    await page.click('#example');
    await page.waitForFunction(() => window.LMT_IC_TEST.api.state().example);
    const x = [30, 10, 3.333, 1.111, 0.3704, 0.1235, 0.04115, 0.01372];
    const y = (c) => 2 + 98 / (1 + Math.pow(c / 0.8, 1.2));
    const lines = ['Conc (µM)\tDrug A\tDrug A\tDrug A'].concat(x.map((c, i) => [c, y(c) + 1.5, y(c) - 1, y(c) + (i % 2 ? 2 : -2)].map((v) => v.toFixed(3)).join('\t')));
    await page.click('#tableBox summary');
    await page.fill('#tableText', lines.join('\n'));
    await page.click('#tableUse');
    const msg = await page.textContent('#loadMsg');
    assert(msg.includes('1 compound(s), 24 values'), msg);
    const r = await page.evaluate(() => window.LMT_IC_TEST.api.res().compounds.map((o) => ({ name: o.name, ic50: o.ic50, verdict: o.verdict })));
    const a = r.find((o) => o.name === 'Drug A');
    assert(a && Math.abs(a.ic50 / 0.8 - 1) < 0.15 && a.verdict === 'good', JSON.stringify(a));
  });
  await t('print: report header appears, editing sections hidden', async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await page.emulateMedia({ media: 'print' });
    assert(await page.isVisible('#printHead'));
    assert(!(await page.isVisible('#brushSeg')));
    assert(await page.isVisible('#resRows'));
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  });
  for (const w of [1440, 834, 390]) {
    await t(`no horizontal scroll at ${w} px (en and 中文)`, async () => {
      for (const l of ['en', 'zh']) {
        const p2 = await ctx.newPage();
        await p2.setViewportSize({ width: w, height: 900 });
        await p2.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
        p2.on('pageerror', (e) => errors.push(String(e)));
        await p2.goto(URL + '?lang=' + l);
        await p2.waitForTimeout(600);
        const sw = await p2.evaluate(() => document.documentElement.scrollWidth);
        assert(sw <= w, `${l} scrollWidth ${sw}`);
        await p2.close();
      }
    });
  }
  assert.deepStrictEqual(errors, []);
  console.log(`\n${n} page tests passed, no JS errors`);
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
