/* Page behaviour of 7.4 Cell Sorting Planner (tools/sort-planner) and its hand-offs with
   7.1 Panel Designer and 7.3 Staining Cocktail: example plan, sorter and nozzle defaults, populations,
   stained-cell check, request sheet, share link, phone widths, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/sort-page.test.js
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
  await page.addInitScript(() => { window.LMT_SORT_TEST = {}; window.LMT_FLOW_TEST = {}; });
  const R = () => page.evaluate(() => { const r = window.LMT_SORT_TEST.result(); return r && r.ok ? { start: r.start, sortMin: r.sortMin, bookMin: r.bookMin, tests: r.tests, lim: r.limiting, warn: r.warn, stainedOk: r.stainedOk, tubes: r.rows.map((x) => x.pick && x.pick.tube.id), rate: r.rate, conc: r.conc, resuspendMl: r.resuspendMl } : { ok: false, err: r && r.err }; });
  const type = async (sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'input'); };
  const near = (a, b, what) => assert(Math.abs(a - b) <= 1e-6 * Math.abs(b), `${what}: ${a} vs ${b}`);

  await page.goto(BASE + 'sort-planner/');
  await t('opens on the example: Tregs set 3.47 × 10⁷ cells, 70 µm Aria, 32 min sort, book 2 h 30 min, 35 tests', async () => {
    const r = await R();
    near(r.start, 2e5 / (0.018 * 0.8 * 0.5) * 1.25, 'start');
    assert.strictEqual(r.lim, 1); assert.strictEqual(r.rate, 18000); assert.strictEqual(r.conc, 2e7);
    assert.strictEqual(Math.round(r.sortMin), 32); assert.strictEqual(r.bookMin, 150); assert.strictEqual(r.tests, 35);
    assert.deepStrictEqual(r.tubes, ['5', '1.5']);
    const say = await page.textContent('#ansSay');
    assert(say.includes('Tregs') && say.includes('2 h 30 min'), say);
    assert((await page.textContent('#cards')).includes('1.74 mL'));
    assert((await page.textContent('#pops')).includes('= 1.8%'));
    assert((await page.textContent('#nzInfo')).includes('Whitehead'));
  });

  await t('changing the nozzle fills that nozzle\'s defaults; the comparison marks it; a big cell flags small nozzles', async () => {
    await page.selectOption('#nozzle', '100');
    let r = await R();
    assert.strictEqual(r.rate, 6000); assert.strictEqual(r.conc, 1e7);
    near(r.sortMin, r.start / 6000 / 60, 'sort at 6000/s');
    assert((await page.textContent('#cmpOut tr.is-cur')).includes('100 µm'));
    await page.selectOption('#nozzle', '70');
    await type('#cell', '18');
    assert((await page.textContent('#nozzlem')).includes('100 µm'));
    assert.strictEqual(await page.locator('#cmpOut tr.is-off').count(), 2);
    await type('#cell', '');
  });

  await t('another sorter: Sony MA900 has 70/100/130 µm chips; yield mode sets recovery to 70%', async () => {
    await page.selectOption('#sorter', 'ma900');
    assert.deepStrictEqual(await page.$$eval('#nozzle option', (o) => o.map((x) => x.value)), ['70', '100', '130']);
    assert.strictEqual((await R()).rate, 12000);
    assert((await page.textContent('#nzInfo')).includes('est.'));
    await page.selectOption('#mode', 'yield');
    assert.strictEqual(await page.inputValue('#recovery'), '70');
    await page.selectOption('#mode', 'purity');
    await page.selectOption('#sorter', 'aria');
    assert.strictEqual((await R()).rate, 18000);
  });

  await t('own core numbers typed over the defaults are used; the defaults button puts them back', async () => {
    await type('#rate', '10000');
    near((await R()).sortMin, (await R()).start / 10000 / 60, 'typed rate');
    await page.click('#nzReset');
    assert.strictEqual((await R()).rate, 18000);
  });

  await t('populations: a third one, a bad frequency is marked, five populations warn about ways', async () => {
    await page.click('#addPop');
    await type('#pf2', 'abc'); await type('#pc2', '1e5');
    assert(await page.locator('#pops tr[data-i="2"] td.is-bad').count() >= 1);
    assert.strictEqual((await R()).ok, false);
    await type('#pf2', '5');
    const r = await R();
    assert(r.start > 0);
    for (let i = 3; i < 5; i++) { await page.click('#addPop'); await type('#pf' + i, '5'); await type('#pc' + i, '1e4'); }
    assert((await R()).warn.includes('tooManyPops'));
    assert((await page.textContent('#notes')).includes('sorts 4 at a time'));
    for (let i = 0; i < 3; i++) await page.click('#pops tr:last-child button[data-act=rm]');
    assert.strictEqual(await page.locator('#pops tr').count(), 2);
  });

  await t('cells already stained are checked against the plan', async () => {
    await type('#stained', '20M');
    let r = await R();
    assert.strictEqual(r.stainedOk, false);
    assert((await page.getAttribute('#ans', 'class')).includes('is-error'));
    assert((await page.textContent('#notes')).includes('Expect about'));
    await type('#stained', '5e7');
    assert.strictEqual((await R()).stainedOk, true);
    await type('#stained', '');
  });

  await t('purity checks add 5 min per collected tube', async () => {
    const before = await page.evaluate(() => window.LMT_SORT_TEST.result().totalMin);
    await page.check('#purityChk');
    const after = await page.evaluate(() => window.LMT_SORT_TEST.result().totalMin);
    near(after - before, 10, '2 tubes × 5 min');
    await page.uncheck('#purityChk');
  });

  await t('request sheet carries the lab, sorter, populations, panel; summary text copies', async () => {
    await type('#rq-lab', 'Smith lab'); await type('#rq-sample', 'Mouse spleen');
    const sh = await page.textContent('#sheet');
    ['Smith lab', 'BD FACSAria', '70 µm', 'Tregs', 'Zombie NIR', '4 COLORS', 'booking 2 h 30 min'].forEach((w) => assert(sh.includes(w), w));
    const sum = await page.evaluate(() => window.LMT_SORT_TEST.summary());
    assert(/Stain 3\.47e7 cells per sample/.test(sum), sum);
  });

  await t('share link reopens the same plan in a fresh browser', async () => {
    await page.click('#share');
    const url = await page.evaluate(() => navigator.clipboard.readText());
    assert(/#s=/.test(url));
    const c2 = await browser.newContext(); const p2 = await c2.newPage();
    await p2.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
    await p2.addInitScript(() => { window.LMT_SORT_TEST = {}; });
    await p2.goto(url);
    const s = await p2.evaluate(() => window.LMT_SORT_TEST.state());
    assert.strictEqual(s.rq.lab, 'Smith lab'); assert.strictEqual(s.pops[1].name, 'Tregs');
    await c2.close();
  });

  await t('7.4 → 7.3: SEND TO STAINING COCKTAIL sets 35 tests at 100 µL and the panel, with a note on how to stain', async () => {
    await page.click('#toCocktail');
    await page.waitForURL(/staining-cocktail/);
    const st = await page.evaluate(() => window.LMT_FLOW_TEST.cocktail.state());
    assert.strictEqual(st.tubes, '35'); assert.strictEqual(st.finalVol, '100');
    assert.deepStrictEqual(st.rows.map((r) => r.target), ['CD3', 'CD4', 'Foxp3', 'Live/Dead']);
    assert(st.rows[3].viability, 'Live/Dead row ticked as viability');
    const notes = await page.textContent('#notes');
    assert(notes.includes('35 tests') && notes.includes('1750 µL'), notes);
  });

  await t('7.3 → 7.4: PLAN A SORT brings the markers and checks the stained cells (35 tests = 3.5 × 10⁷)', async () => {
    await page.click('#toSort');
    await page.waitForURL(/sort-planner/);
    const s = await page.evaluate(() => window.LMT_SORT_TEST.state());
    assert.deepStrictEqual(s.panel.map((r) => r.marker), ['CD3', 'CD4', 'Foxp3', 'Live/Dead']);
    assert.strictEqual(s.stained, '3.5e7');
    assert.strictEqual((await R()).stainedOk, true);
    assert((await page.textContent('.lm-handoff-note')).includes('Staining Cocktail'));
  });

  await t('7.1 → 7.4: PLAN A SORT on Panel Designer brings markers, dyes and lasers', async () => {
    await page.goto(BASE + 'panel-designer/');
    await page.evaluate(() => window.LMT_PD_EXAMPLE && window.LMT_PD_EXAMPLE());
    await page.waitForTimeout(200);
    await page.click('#sortBtn');
    await page.waitForURL(/sort-planner/);
    const s = await page.evaluate(() => window.LMT_SORT_TEST.state());
    assert(s.panel.length >= 3, JSON.stringify(s.panel));
    assert(s.panel.some((r) => / nm/.test(r.det)), 'laser carried over');
    assert((await page.textContent('.lm-handoff-note')).includes('Panel Designer'));
  });

  await t('RESET goes back to the example; no horizontal scroll at 1440 / 834 / 390 px', async () => {
    await page.click('#clear');
    assert.strictEqual(Math.round((await R()).sortMin), 32);
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= w, `${w}px: scrollWidth ${sw}`);
    }
  });

  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });

  await browser.close(); server.close();
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
