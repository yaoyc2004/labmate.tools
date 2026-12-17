/* Page behaviour of 2.10 Matrigel & BME Calculator (tools/matrigel):
   example plan, % and last-lot targets, cells as a count, too-dilute domes, coating modes, aliquot rows, share link, print, phone widths, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/gel-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port. */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const BASE = `http://localhost:${server.address().port}/tools/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.addInitScript(() => { window.LMT_GEL_TEST = {}; });
  const R = () => page.evaluate(() => window.LMT_GEL_TEST.result());
  const type = async (sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'input'); };
  const near = (a, b, what) => assert(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

  await page.goto(BASE + 'matrigel/');
  await t('opens on the example: 40.7 µL gel + 4.3 µL medium + 5 µL cells, 1.123 mL for 24 domes, thaw 3 × 500 µL', async () => {
    const r = (await R()).dome;
    near(r.gelUl, 350 / 8.6, 'gel'); assert.strictEqual(r.n, 24); assert.strictEqual(r.thaw, 3);
    assert.strictEqual((await page.textContent('#ansBig')).trim(), '40.7 µL gel + 4.3 µL medium + 5 µL cells');
    const say = await page.textContent('#ansSay');
    assert(say.includes('7 mg/mL') && say.includes('1.123 mL of gel') && say.includes('3 × 500 µL'), say);
    const mix = await page.textContent('#domeOut');
    assert(mix.includes('118.7 µL') && mix.includes('1.123 mL') && mix.includes('1.38 mL'), mix);
    assert(await page.isHidden('[data-term="prevLot"]'));
  });

  await t('50% of this lot: 4.3 mg/mL and a soft-dome warning', async () => {
    await page.selectOption('#tmode', 'pct'); await type('#target', '50');
    const r = (await R()).dome;
    near(r.final, 4.3, 'final');
    assert((await page.textContent('#domeNotes')).includes('soft dome'));
    assert.strictEqual(await page.textContent('#targetUnit'), '% v/v');
  });

  await t('same as the last lot: 70% of 10.4 → 84.7% of this lot', async () => {
    await page.selectOption('#tmode', 'prev');
    assert(await page.isVisible('#prevLot'));
    near((await R()).dome.final, 7.28, 'final');
    assert((await page.textContent('#domeNotes')).includes('84.7%'));
    await page.selectOption('#tmode', 'mgml'); await type('#target', '7');
  });

  await t('cells as a count, and too much liquid makes the dome impossible', async () => {
    await page.selectOption('#cellMode', 'count');
    await type('#cells', '20000'); await type('#density', '2e6');
    near((await R()).dome.cellUl, 10, 'cell µL');
    await type('#target', '8');
    const r = (await R()).dome;
    assert(!r.ok && r.infeasible);
    assert((await page.textContent('#ansBig')).includes('at most 6.88 mg/mL'));
    assert(await page.locator('[data-term="cells"]').evaluate((e) => e.classList.contains('is-bad')));
    await page.selectOption('#cellMode', 'ul'); await type('#target', '7');
    assert((await R()).dome.ok);
  });

  await t('plate change fills sourced defaults; wells over the plate are refused', async () => {
    await page.selectOption('#plate', '96');
    assert.strictEqual(await page.inputValue('#wells'), '96'); assert.strictEqual(await page.inputValue('#dome'), '10');
    await type('#wells', '97');
    assert(!(await R()).dome.ok);
    assert((await page.textContent('#wellsm')).includes('96'));
    await page.selectOption('#plate', '24');
    assert((await R()).dome.ok);
  });

  await t('coating: 8.7 µg/cm² → 126.9 µL gel; CoA factor; a 1:2 dilution is flagged as a gel', async () => {
    let c = (await R()).coat;
    near(c.gel, 13.2 * 82.65 / 8.6, 'gel');
    assert((await page.textContent('#coatOut')).includes('126.9 µL'));
    await page.selectOption('#cmode', 'coa');
    assert.strictEqual(await page.inputValue('#cvalue'), '300');
    near((await R()).coat.gel, 13200 * 300 / 25000, 'coa gel');
    await page.selectOption('#cmode', 'ratio'); await type('#cvalue', '2');
    assert((await page.textContent('#coatNotes')).includes('set as a gel'));
    await page.selectOption('#cmode', 'layer');
    assert(await page.isHidden('[data-term="cvol"]'));
    await page.selectOption('#cplate', 't75');
    assert.strictEqual(await page.inputValue('#cvol'), '6');
    await page.selectOption('#cmode', 'ugcm2'); await page.selectOption('#cplate', '6'); await type('#cwells', '6'); await type('#cplates', '2');
  });

  await t('aliquots: example fills the vial with 12 × 500 µL; + ONE DOME RUN adds a 1.5 mL tube; remove a row', async () => {
    let a = (await R()).ali;
    assert.deepStrictEqual(a.rows.map((x) => x.n), [2, 6, 12]);
    assert.strictEqual(await page.locator('.mg-label').count(), 20);
    await page.click('#addDome');
    a = (await R()).ali;
    assert.strictEqual(a.rows.length, 4); assert.strictEqual(a.rows[3].size, 1500); assert.deepStrictEqual(a.rows.map((x) => x.n), [2, 6, 9, 1]);
    await page.click('#rows tr[data-r="3"] button[data-act=rm]');
    assert.strictEqual((await R()).ali.rows.length, 3);
    await type('#rc0', '8');
    assert((await page.textContent('#aliNotes')).includes('more than the'));
    await type('#rc0', '2');
  });

  await t('summary and share link round-trip; RESET brings the example back', async () => {
    const sum = await page.evaluate(() => window.LMT_GEL_TEST.summary());
    assert(sum.includes('40.7 uL gel') && sum.includes('Coating:') && sum.includes('12 x 500 uL'), sum);
    await type('#lotNo', 'A1B2C3');
    await page.click('#share');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert(/#s=/.test(link));
    const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.goto(link);
    assert.strictEqual(await p2.inputValue('#lotNo'), 'A1B2C3');
    assert((await p2.textContent('.mg-label')).includes('lot A1B2C3'));
    await p2.close();
    await page.click('#clear');
    assert.strictEqual(await page.inputValue('#lotNo'), '');
  });

  await t('print: bench sheet hides inputs and labels; aliquot print shows only the list and labels', async () => {
    await page.emulateMedia({ media: 'print' });
    assert(!(await page.isVisible('#lot'))); assert(!(await page.isVisible('.lm-about')));
    assert(await page.isVisible('#domeOut')); assert(await page.isVisible('#coatOut'));
    assert(!(await page.isVisible('#labels')));
    await page.evaluate(() => document.body.classList.add('mg-print-ali'));
    assert(await page.isVisible('#labels')); assert(!(await page.isVisible('#domeOut')));
    await page.evaluate(() => document.body.classList.remove('mg-print-ali'));
    await page.emulateMedia({ media: 'screen' });
  });

  await t('no horizontal scroll at 1440 / 834 / 390 px', async () => {
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(BASE + 'matrigel/');
      await page.selectOption('#cellMode', 'count');
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= w, `${w}: ${sw}`);
    }
  });

  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });

  console.log(n + ' tests passed');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
