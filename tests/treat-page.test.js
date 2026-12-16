/* Page behaviour of 2.9 Drug Treatment Planner (tools/drug-treatment) and its hand-off to 5.7 IC50:
   example plan, salts and batch MW, combination, how the drug is added, errors, share link, print, phone widths, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/treat-page.test.js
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
  await page.addInitScript(() => { window.LMT_TREAT_TEST = {}; window.LMT_IC_TEST = {}; });
  const R = () => page.evaluate(() => { const r = window.LMT_TREAT_TEST.result(); return r && r.ok ? { warn: r.warn, wells: r.totalWells, k: r.k, mode: r.mode, auto: r.auto, maxSolvent: r.maxSolvent, stock: r.comps.map((c) => c.stockUl), fw: r.comps.map((c) => c.fw), pre: r.comps.map((c) => c.preCount), tooDilute: r.comps.map((c) => !!c.tooDilute), tr: r.tr.length } : { ok: false, err: r && r.err }; });
  const type = async (sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'input'); };
  const near = (a, b, what) => assert(Math.abs(a - b) <= 1e-6 * Math.abs(b), `${what}: ${a} vs ${b}`);

  await page.goto(BASE + 'drug-treatment/');
  await t('opens on the example: imatinib mesylate 1.696 mL and trametinib 144.2 µL DMSO for 10 mM, 0.1% DMSO in 51 wells', async () => {
    const r = await R();
    near(r.fw[0], 589.706, 'FW'); near(r.stock[0], 10e-3 / 589.706 / 10e-3 * 1e6, 'stock µL');
    near(r.stock[1], 1e-3 / 693.523 / 10e-3 * 1e6, 'trametinib');
    assert.strictEqual(r.wells, 51); assert.strictEqual(r.k, 2);
    assert.deepStrictEqual(r.pre, [0, 1]);
    assert((await page.textContent('#ansBig')).includes('0.1% DMSO'));
    const say = await page.textContent('#ansSay');
    assert(say.includes('1.696 mL DMSO') && say.includes('144.2 µL DMSO'), say);
    assert((await page.textContent('#dilOut')).includes('B-P1'));
    assert((await page.textContent('#dilOut')).includes('use the stock as it is'));
    const veh = await page.textContent('#wellOut tr.is-veh');
    assert(veh.includes('499 µL') && veh.includes('plain DMSO'), veh);
    assert((await page.textContent('.dt-comp[data-c="0"] [data-info]')).includes('FW 589.71 g/mol'));
  });

  await t('salt, hydrate and batch MW: the free base alone makes the stock bigger; a batch MW that disagrees is flagged', async () => {
    await page.selectOption('#salt0', 'none');
    near((await R()).fw[0], 493.6, 'free base');
    await page.selectOption('#salt0', 'mesylate');
    await type('#water0', '1');
    near((await R()).fw[0], 589.706 + 18.015, 'monohydrate');
    await type('#water0', '0');
    await type('#labelMw0', '650');
    assert.strictEqual((await R()).fw[0], 650);
    assert((await page.textContent('[data-term="labelMw0"] [data-m]')).includes('589.71'));
    await type('#labelMw0', '');
  });

  await t('combination: 0.2% DMSO in every well, 81 treatments, over a 96-well plate', async () => {
    await page.selectOption('#design', 'matrix');
    const r = await R();
    near(r.maxSolvent, 0.2, 'solvent'); assert.strictEqual(r.tr, 81);
    assert(r.warn.includes('over96') && r.warn.includes('aboveTarget'));
    assert((await page.textContent('#ansBig')).includes('0.2% DMSO'));
    assert((await page.textContent('#wellOut')).includes('alone'));
    await type('#limit', '0.15');
    assert((await R()).warn.includes('overLimit'));
    assert((await page.textContent('#limitm')).includes('0.2%'));
    assert.strictEqual(await page.getAttribute('#ans', 'class'), 'ans is-error');
    await type('#limit', '0.5');
    await page.selectOption('#design', 'each');
  });

  await t('straight into a 200 µL well is 0.2 µL: switches to a 10× working solution; replace = 1×', async () => {
    await page.selectOption('#mode', 'direct');
    let r = await R();
    assert(r.auto); assert.strictEqual(r.k, 10);
    assert((await page.textContent('#modeHint')).includes('10× working solution'));
    await type('#vFinal', '2000');
    r = await R(); assert(!r.auto); assert.strictEqual(r.mode, 'direct');
    assert((await page.textContent('#wellK')).includes('STRAIGHT INTO'));
    await page.selectOption('#mode', 'replace'); await type('#vFinal', '200');
    assert.strictEqual((await R()).k, 1);
    assert(await page.isDisabled('#vAdd'));
    await page.selectOption('#mode', 'add');
    assert.strictEqual((await R()).k, 2);
  });

  await t('a top dose the stock cannot reach is an error with the stock needed; a dose list works', async () => {
    await type('#top0', '50');
    const r = await R();
    assert(r.tooDilute[0]);
    assert((await page.textContent('[data-term="stock0"] [data-m]')).includes('50 mM'));
    { const d = await page.textContent('#dilOut'); assert(d.includes('raise this compound'), d.slice(0, 400)); }
    await type('#top0', '10');
    await type('#list1', '100, 30, 10, 1');
    assert((await page.textContent('.dt-comp[data-c="1"] [data-info]')).includes('4 doses'));
    await type('#list1', '100, abc');
    assert((await page.textContent('[data-term="list1"] [data-m]')).includes('numbers only'));
    await type('#list1', '');
  });

  await t('add and remove a compound; the empty one asks for its numbers', async () => {
    await page.click('#addComp');
    assert.strictEqual(await page.locator('.dt-comp').count(), 3);
    assert.strictEqual((await R()).ok, false);
    assert((await page.textContent('[data-term="amt2"] [data-m]')).includes('Above zero'));
    await page.click('.dt-comp[data-c="2"] .dt-rm');
    assert.strictEqual(await page.locator('.dt-comp').count(), 2);
    assert((await R()).wells === 51);
  });

  await t('summary and share link round-trip; RESET brings the example back', async () => {
    const sum = await page.evaluate(() => window.LMT_TREAT_TEST.summary());
    assert(sum.includes('add 1696 uL DMSO') && sum.includes('B-P1 (pre-dilution)'), sum);
    await type('#reps', '4');
    await page.click('#share');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert(/#s=/.test(link));
    const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.goto(link);
    assert.strictEqual(await p2.inputValue('#reps'), '4');
    await p2.close();
    await page.click('#clear');
    assert.strictEqual(await page.inputValue('#reps'), '3');
  });

  await t('print shows the plan and hides the inputs and the about section', async () => {
    await page.emulateMedia({ media: 'print' });
    assert(!(await page.isVisible('#comps')));
    assert(!(await page.isVisible('.lm-about')));
    assert(await page.isVisible('#dilOut'));
    await page.emulateMedia({ media: 'screen' });
  });

  await t('SEND DOSES TO IC50 ANALYZER: 5.7 opens with both compounds, top doses, fold and unit', async () => {
    const payload = await page.evaluate(() => window.LMT_TREAT_TEST.ic50());
    assert.strictEqual(payload.unit, 'µM');
    assert.deepStrictEqual(payload.compounds.map((c) => [c.name, c.top, c.fold, c.n]), [['Imatinib mesylate', 10, 3, 8], ['Trametinib', 0.1, 3, 8]]);
    await Promise.all([page.waitForNavigation(), page.click('#toIc50')]);
    await page.waitForTimeout(500);
    assert(page.url().includes('/ic50/'));
    const st = await page.evaluate(() => window.LMT_IC_TEST.api.state());
    assert.strictEqual(st.set.unit, 'µM');
    assert.strictEqual(st.compounds.C1.name, 'Imatinib mesylate'); assert.strictEqual(st.compounds.C1.top, '10'); assert.strictEqual(st.compounds.C1.fold, '3');
    assert.strictEqual(st.compounds.C2.top, '0.1');
    assert.strictEqual(st.example, false);
    assert.strictEqual(await page.inputValue('#unitSel'), 'µM');
    assert((await page.textContent('.lm-handoff-note')).includes('Drug Treatment Planner'));
    await page.evaluate(() => { localStorage.clear(); });
  });

  await t('no horizontal scroll at 1440 / 834 / 390 px', async () => {
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(BASE + 'drug-treatment/');
      await page.selectOption('#design', 'matrix');
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= w, `${w}: ${sw}`);
    }
  });

  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });

  console.log(n + ' tests passed');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
