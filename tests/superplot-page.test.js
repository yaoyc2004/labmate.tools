/* Page behaviour of the SuperPlot & Dot Plot Maker (tools/superplot): example on first visit, figure types,
   statistics settings, group table, pasted tables, exports, record round-trip, CLEAR, reload, widths, and the
   hand-offs from the luciferase, qPCR and scratch assay tools.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/superplot-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the example is fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'superplot-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.csv': 'text/csv', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const near = (a, b, tol) => assert(Math.abs(a - b) <= tol, `${a} vs ${b}`);

(async () => {
  await new Promise((r) => server.listen(0, r));
  const BASE = `http://localhost:${server.address().port}/tools/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const open = async () => {
    const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(page.url() + ' ' + e));
    await page.route((u) => !u.href.startsWith('http://localhost') && !u.href.startsWith('blob:'), (r) => r.abort());
    await page.addInitScript(() => { window.LMT_SP_TEST = {}; window.LMT_SA_TEST = window.LMT_SA_TEST || {}; });
    return page;
  };
  const page = await open();
  const ready = (p, k) => p.waitForFunction((k) => window.LMT_SP_TEST.api && window.LMT_SP_TEST.api.res() && window.LMT_SP_TEST.api.res().groups.length === k, k);
  const R = (p) => (p || page).evaluate(() => {
    const r = window.LMT_SP_TEST.api.res(), T = r.test;
    return { kind: T.kind, post: T.post, omni: T.omni && T.omni.p, tech: r.tech, log: r.log, hasRep: r.hasRep, ctrl: r.ctrl, all: r.all, groups: r.groups.map((g) => ({ name: g.name, n: g.n, nObs: g.nObs, mean: g.sum.mean })), pairs: T.pairs.map((q) => ({ a: q.a, b: q.b, p: q.pAdj, naive: q.naive })) };
  });
  const paste = async (text, k) => { await page.fill('#table', text); await page.waitForFunction((x) => window.LMT_SP_TEST.api.state().text === x, text); await ready(page, k); };
  await page.goto(BASE + 'superplot/');
  await ready(page, 3);

  await t('example on first visit: 335 cells, n = 4, RM ANOVA; siRNA B is only significant when cells are counted', async () => {
    const r = await R();
    assert(await page.isVisible('#exampleNote'));
    assert.strictEqual(r.groups.reduce((a, g) => a + g.nObs, 0), 335);
    assert(r.groups.every((g) => g.n === 4));
    near(r.omni, 0.0040, 5e-4); near(r.pairs[0].p, 0.0054, 1e-4); near(r.pairs[1].p, 0.19, 0.005);
    assert(r.pairs[1].naive < 0.001);
    assert((await page.textContent('#naiveSay')).includes('looks significant only if every cell is counted'));
    assert((await page.textContent('#testBox')).includes('Repeated-measures one-way ANOVA with Greenhouse–Geisser'));
    assert((await page.textContent('#legendText')).includes('n = 4 independent experiments'));
    assert((await page.textContent('#figure')).includes('**'));
  });
  await t('every figure type draws without NaN; the legend follows the type and the error bars', async () => {
    for (const v of ['dots', 'bar', 'box', 'violin', 'super']) {
      await page.click(`#typeSeg button[data-v="${v}"]`);
      const svg = await page.evaluate(() => window.LMT_SP_TEST.api.svg());
      assert(!/NaN|undefined|Infinity/.test(svg), v);
      assert(svg.length > 2000, v);
    }
    await page.click('#errSeg button[data-v="sd"]');
    assert((await page.textContent('#legendText')).includes('error bars are SD'));
    await page.click('#errSeg button[data-v="sem"]');
  });
  await t('statistics settings: not paired, equal spread, all pairs, rank tests', async () => {
    await page.click('#designSeg button[data-v="unpaired"]');
    const w = await R(); assert(/welch/i.test(w.kind), w.kind);
    await page.click('#spreadSeg button[data-v="equal"]');
    await page.click('#cmpSeg button[data-v="all"]');
    const a = await R(); assert.strictEqual(a.pairs.length, 3); assert(/tukey/i.test(a.post), a.post);
    assert((await page.textContent('#methods')).includes('Tukey'));
    await page.click('#testSeg button[data-v="rank"]');
    assert((await page.textContent('#testBox')).includes('Kruskal'));
    await page.click('#testSeg button[data-v="param"]');
    await page.click('#designSeg button[data-v="auto"]'); await page.click('#spreadSeg button:first-child'); await page.click('#cmpSeg button[data-v="ctrl"]');
    near((await R()).pairs[0].p, 0.0054, 1e-4);
  });
  await t('groups: rename key by key, move, change the control, hide', async () => {
    const name = page.locator('#grpRows tr:nth-child(2) [data-gname]');
    await name.fill(''); await name.pressSequentially('siKIF5B <1>');
    assert((await page.textContent('#figure')).includes('siKIF5B <1>'));
    assert((await page.textContent('#pairRows')).includes('siKIF5B <1>'));
    await page.click('#ylabIn');
    await page.click('#grpRows tr:nth-child(3) [data-mv="-1"]');
    assert.deepStrictEqual((await R()).all, ['Control siRNA', 'siRNA B', 'siRNA A']);
    await page.check('#grpRows tr:nth-child(2) [data-ctrl]');
    assert.strictEqual((await R()).ctrl, 'siRNA B');
    await page.uncheck('#grpRows tr:nth-child(3) [data-show]');
    const r = await R(); assert.strictEqual(r.groups.length, 2); assert.strictEqual(r.pairs.length, 1);
    assert((await page.textContent('#testBox')).includes('aired t-test'));
  });
  await t('a comparison can be left off the figure', async () => {
    await page.click('#example'); await ready(page, 3);
    const lab = () => page.evaluate(() => (window.LMT_SP_TEST.api.svg().match(/>ns</g) || []).length);
    assert.strictEqual(await lab(), 1);
    await page.uncheck('#pairRows [data-pair="1"]');
    assert.strictEqual(await lab(), 0);
  });
  await t('wide table: one column per group, every value counts, with a warning; t-test matches SciPy', async () => {
    await paste('Vehicle\tDrug\n5.1\t7.9\n4.8\t8.4\n5.6\t7.1\n5.0\t8.8\n\t7.7', 2);
    const r = await R();
    assert.deepStrictEqual(r.groups.map((g) => g.n), [4, 5]); assert.strictEqual(r.hasRep, false);
    near(r.pairs[0].p, 0.00012434897926469015, 1e-9); // scipy.stats.ttest_ind(equal_var=False)
    assert((await page.textContent('#nSay')).includes('wrong for cells or wells'));
  });
  await t('a missing experiment is said and left out of the paired test', async () => {
    const L = ['Group,Value,Experiment']; const v = { A: [10, 12, 9, 11], B: [14, 17, 12.5, 16] };
    for (const g of ['A', 'B']) v[g].forEach((x, i) => { if (!(g === 'B' && i === 3)) L.push(`${g},${x},d${i + 1}`); });
    await paste(L.join('\n'), 2);
    assert((await page.textContent('#methods')).includes('d4'));
    assert((await page.textContent('#grpRows')).includes('none'));
  });
  await t('one experiment only: a figure, no test, and the reason', async () => {
    await paste('Group,Value,Experiment\nA,1,1\nA,2,1\nB,3,1\nB,5,1', 2);
    assert.strictEqual((await R()).pairs.length, 0);
    assert((await page.textContent('#testBox')).length > 40);
    assert((await page.locator('#figure svg').count()) === 1);
  });
  await t('log axis: geometric means, and values of zero are reported', async () => {
    await paste('Group,Value,Experiment\nA,1,1\nA,10,2\nA,100,3\nB,10,1\nB,100,2\nB,1000,3\nB,0,3', 2);
    await page.click('#scaleSeg button[data-v="log"]');
    const r = await R(); near(r.groups[0].mean, 10, 1e-9);
    assert((await page.textContent('#methods')).includes('geometric means'));
    assert((await page.textContent('#warnings')).length > 10);
  });
  await t('table text is never run as HTML', async () => {
    await paste('Group,Value\n<img src=x onerror=window.XSS=1>,1\n<img src=x onerror=window.XSS=1>,2\nB,3\nB,4', 2);
    await page.waitForTimeout(100);
    assert.strictEqual(await page.evaluate(() => window.XSS), undefined);
    assert.strictEqual(await page.locator('main img[src="x"]').count(), 0);
  });
  await t('exports: SVG in mm, PNG with its dpi, both CSV files, and a record that reopens the same figure', async () => {
    await page.click('#example'); await ready(page, 3);
    await page.click('#sizeSeg button[data-v="114"]');
    const dl = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]); const p = path.join(TMP, d.suggestedFilename()); await d.saveAs(p); return { path: p, body: fs.readFileSync(p) }; };
    const svg = (await dl('svg')).body.toString('utf8');
    assert(/width="114mm"/.test(svg) && svg.includes('Migration speed'));
    const png = (await dl('png')).body;
    assert.strictEqual(png.slice(1, 4).toString(), 'PNG');
    assert.strictEqual(png.readUInt32BE(16), Math.round(114 / 25.4 * 600));
    const ph = png.indexOf('pHYs'); assert(ph > 0); assert.strictEqual(png.readUInt32BE(ph + 4), 23622);
    assert((await dl('csvStats')).body.toString('utf8').includes('siRNA A vs Control siRNA'));
    const means = (await dl('csvMeans')).body.toString('utf8').replace('\ufeff', '').trim().split(/\r?\n/);
    assert.strictEqual(means.length, 5); near(+means[1].split(',')[1], 22.806, 0.001);
    const rec = await dl('json'), before = await page.evaluate(() => window.LMT_SP_TEST.api.svg());
    await page.click('#clear');
    assert(await page.isVisible('#wait')); assert(!(await page.isVisible('#figure')));
    await page.setInputFiles('#fileIn', rec.path); await ready(page, 3);
    assert.strictEqual(await page.evaluate(() => window.LMT_SP_TEST.api.svg()), before);
  });
  await t('reload keeps the data and the settings', async () => {
    const before = await page.evaluate(() => window.LMT_SP_TEST.api.svg());
    await page.reload(); await ready(page, 3);
    assert.strictEqual(await page.evaluate(() => window.LMT_SP_TEST.api.svg()), before);
  });
  await t('no horizontal scroll at 1440 / 834 / 390 px', async () => {
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= w, `${w}: scrollWidth ${sw}`);
    }
  });
  await t('hand-off from 5.8 Dual-Luciferase: fold changes per experiment on a log axis, same means', async () => {
    const p = await open(); await p.goto(BASE + 'luciferase/');
    await p.click('#toPlot'); await p.waitForURL(/superplot/); await ready(p, 5);
    const r = await R(p); assert(r.groups.every((g) => g.n === 3)); assert(r.log); near(r.groups[2].mean, 3.012, 0.01);
    assert((await p.textContent('.lm-handoff-note')).includes('Luciferase'));
  });
  await t('hand-off from 2.5 qPCR: the chosen gene', async () => {
    const p = await open(); await p.goto(BASE + 'qpcr/');
    if (!(await p.isVisible('#toPlot'))) await p.click('#example');
    await p.waitForSelector('#toPlot', { state: 'visible' });
    const gene = await p.inputValue('#plotGene');
    await p.click('#toPlot'); await p.waitForURL(/superplot/);
    await p.waitForFunction(() => window.LMT_SP_TEST.api && window.LMT_SP_TEST.api.res());
    const r = await R(p); assert(r.groups.length >= 2, JSON.stringify(r)); assert(r.log);
    assert((await p.inputValue('#ylabIn')).includes(gene), await p.inputValue('#ylabIn'));
  });
  await t('hand-off from 8.3 Scratch Assay: closure of every well', async () => {
    const p = await open(); await p.goto(BASE + 'scratch-assay/');
    if (!(await p.isVisible('#toPlot'))) await p.click('#example').catch(() => {});
    await p.waitForSelector('#toPlot', { state: 'visible', timeout: 60000 });
    await p.waitForFunction(() => !window.LMT_SA_TEST.ready || window.LMT_SA_TEST.ready(), null, { timeout: 60000 });
    await p.click('#toPlot'); await p.waitForURL(/superplot/); await ready(p, 2);
    const r = await R(p); assert.deepStrictEqual(r.groups.map((g) => g.n), [3, 3]); assert(!r.log);
    assert(/Wound closure at \d+ h/.test(await p.inputValue('#ylabIn')));
    assert((await p.textContent('.lm-handoff-note')).includes('not independent'));
  });
  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });
  await browser.close(); server.close(); fs.rmSync(TMP, { recursive: true });
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
