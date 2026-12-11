/* Page behaviour of the qPCR tool (tools/qpcr), with the focus on the STANDARD CURVE tab: tabs and deep link,
   the CFX example, excluding a well, manual range, thresholds, units and copies, standards from sample names,
   FILL, pasted series, sending the efficiency to relative quantification, exports, record round-trip, widths.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/qpcr-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the examples are fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.csv': 'text/csv', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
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
  const URL = `http://localhost:${server.address().port}/tools/qpcr/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US', viewport: { width: 1440, height: 1000 } });
  await ctx.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  const D = (fn, arg) => page.evaluate(fn, arg);
  const curve = (g) => D((g) => { const c = window.LMQ.debug.curves()[g || window.LMQ.debug.state().curGene]; return c && c.fit ? { pct: c.pct, slope: c.fit.slope, n: c.fit.n, range: c.range, lod: c.lod, auto: c.auto, flags: c.flags.map((f) => f[1]) } : null; }, g);
  const download = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return fs.readFileSync(await d.path(), 'utf8'); };

  await page.goto(URL);
  await page.waitForFunction(() => window.LMQ.debug && window.LMQ.debug.res() && window.LMQ.debug.res().groups.length);

  await t('relative example opens first, results unchanged (IL6 4.87×, MYC 0.574×), curve tab hidden', async () => {
    const g = await D(() => window.LMQ.debug.res().groups.filter((x) => !x.isControl).map((x) => [x.target, +x.fc.toFixed(3)]));
    assert.deepStrictEqual(g, [['IL6', 4.869], ['MYC', 0.574]]);
    assert(await page.isVisible('#chart svg'));
    assert(!(await page.isVisible('#curStats')));
    assert.strictEqual(await page.getAttribute('#tabRel', 'aria-selected'), 'true');
  });
  await t('STANDARD CURVE tab: IL6 standards from the same file, 96.3%, link in the hash', async () => {
    await page.click('#tabCur');
    assert(page.url().endsWith('#standard-curve'));
    assert(!(await page.isVisible('#chart')));
    const c = await curve('IL6');
    assert.strictEqual(c.pct.toFixed(1), '96.3');
    assert.deepStrictEqual(c.range, { hi: 1e5, lo: 10, logs: 4 });
    assert((await page.textContent('#curStats')).includes('96.3%'));
    assert((await page.textContent('#useEff')).includes('Relative quantification uses this curve'));
    assert(await page.isVisible('#curChart svg'));
    assert.strictEqual(await page.locator('#absRows tr').count(), 6);
  });
  await t('TRY THE EXAMPLE in this tab loads the CFX 16S series: 97.8%, range 100–10⁷, LOD 100', async () => {
    await page.click('#example');
    await page.waitForFunction(() => window.LMQ.debug.state().example === 'curve');
    const c = await curve();
    assert.strictEqual(c.pct.toFixed(2), '97.84');
    assert.deepStrictEqual(c.range, { hi: 1e7, lo: 100, logs: 5 });
    assert.strictEqual(c.lod, 100);
    assert((await page.textContent('#exampleNote')).includes('16S'));
    const lev = await page.textContent('#levRows');
    assert(lev.includes('inhibition or saturation') && lev.includes('2 of 3 wells amplified'));
    const abs = await page.textContent('#absRows');
    assert(abs.includes('ABOVE RANGE') && abs.includes('BELOW LOD'));
    assert((await page.textContent('#curMethods')).includes('97.8%'));
  });
  await t('tapping the suggested outlier excludes it and refits; tapping again brings it back', async () => {
    const before = await curve();
    await page.click('#levRows .qp-chip.is-flag');
    const after = await curve();
    assert.strictEqual(after.n, before.n - 1);
    assert(!after.flags.includes('HIGH SD'));
    await page.click('#levRows .qp-chip.is-ex');
    assert.strictEqual((await curve()).n, before.n);
  });
  await t('linear range can be set by hand and back to auto', async () => {
    await page.selectOption('#rangeHi', '1e8');
    await page.selectOption('#rangeLo', '100');
    let c = await curve();
    assert(!c.auto && c.range.hi === 1e8 && c.pct > 100, JSON.stringify(c));
    assert((await page.textContent('#curStats')).includes('set by you'));
    await page.selectOption('#rangeHi', '');
    c = await curve();
    assert(c.auto && c.range.hi === 1e7);
  });
  await t('thresholds: efficiency from 98% flags the curve; DEFAULTS resets', async () => {
    await page.click('.qp-th summary');
    await page.fill('#thEffLo', '98'); await page.press('#thEffLo', 'Tab');
    assert((await curve()).flags.some((f) => /^EFFICIENCY/.test(f)));
    assert((await page.textContent('#thNote')).includes('1 changed'));
    await page.click('#thReset');
    assert(!(await curve()).flags.some((f) => /^EFFICIENCY/.test(f)));
  });
  await t('per µL of sample follows template volume and dilution', async () => {
    const r = () => D(() => window.LMQ.debug.absRows().find((q) => q.sample === 'Stool_08'));
    const a = await r();
    assert(Math.abs(a.perUl - a.qty / 2 * 10) < 1e-6 * a.perUl);
    await page.fill('#tplVol', '5'); await page.press('#tplVol', 'Tab');
    const b = await r();
    assert(Math.abs(b.perUl - b.qty / 5 * 10) < 1e-6 * b.perUl);
  });
  await t('ng standards with a length give a copies column', async () => {
    await page.selectOption('#curUnit', 'ng');
    assert(await page.isVisible('#curLen'));
    assert(!(await page.textContent('#absHead')).includes('COPIES / REACTION'));
    await page.fill('#curLen', '3200'); await page.press('#curLen', 'Tab');
    assert((await page.textContent('#absHead')).includes('COPIES / REACTION'));
    const q = await D(() => window.LMQ.debug.absRows().find((x) => x.sample === 'Stool_08'));
    assert(Math.abs(q.copies - q.qty * 3.0453e8) / q.copies < 1e-3);
    await page.selectOption('#curUnit', 'copies');
  });
  await t('COPIES FROM ng calculator', async () => {
    await page.click('.qp-c2m summary');
    await page.fill('#c2mConc', '1'); await page.fill('#c2mLen', '3200');
    assert((await page.textContent('#c2mOut')).includes('3.05 × 10⁸'));
  });
  await t('exports: CSV, SVG, PNG, methods', async () => {
    const csv = await download('#curCsv');
    assert(csv.includes('# CURVE') && csv.includes('# LEVELS') && csv.includes('Stool_08') && csv.includes('labmate-qpcr-curve-1'));
    const svg = await download('#curSvg');
    assert(svg.startsWith('<svg') && svg.includes('E = 97.8%'));
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#curPng')]);
    assert(fs.statSync(await d.path()).size > 10000);
  });
  await t('record round-trip keeps the curve settings', async () => {
    await page.selectOption('#rangeHi', '1e6'); await page.selectOption('#rangeLo', '1000');
    const rec = await download('#curJson');
    const j = JSON.parse(rec);
    assert.strictEqual(j.settings.mode, 'curve');
    assert(j.curves.length === 1 && j.curves[0].gene === '16S');
    await page.click('#clear');
    const f = path.join(require('os').tmpdir(), 'qpcr-rec.qpcr.json'); fs.writeFileSync(f, rec);
    await page.setInputFiles('#fileIn', f);
    await page.waitForFunction(() => /matches/.test(document.getElementById('loadMsg').textContent));
    const c = await curve('16S');
    assert(!c.auto && c.range.hi === 1e6 && c.range.lo === 1000);
  });
  await t('standards from sample names (1e6 … 1e2) in a pasted table leave the relative samples', async () => {
    await page.click('#clear');
    const rows = ['Sample\tTarget\tCq'];
    [[1e6, 17.1], [1e5, 20.5], [1e4, 23.9], [1e3, 27.3], [1e2, 30.7]].forEach(([q, c]) => [0, 1].forEach((r) => rows.push(`${q.toExponential().replace('e+', 'e')}\tACTB\t${(c + r * 0.04).toFixed(2)}`)));
    ['Ctrl_1', 'Ctrl_2', 'KO_1', 'KO_2'].forEach((s, i) => { rows.push(`${s}\tACTB\t${20 + i * 0.3}`); rows.push(`${s}\tGAPDH\t${18 + i * 0.1}`); });
    await page.click('#tabRel');
    await page.click('.qp-paste:not(#seriesPaste) summary');
    await page.fill('#pasteText', rows.join('\n'));
    await page.click('#pasteUse');
    const samples = await D(() => Object.keys(window.LMQ.debug.state().samples));
    assert.deepStrictEqual(samples.sort(), ['Ctrl_1', 'Ctrl_2', 'KO_1', 'KO_2']);
    await page.click('#tabCur');
    const c = await curve('ACTB');
    assert(c && Math.abs(c.slope + 3.4) < 0.01, JSON.stringify(c));
    assert((await page.textContent('#serRows')).includes('FROM NAME'));
  });
  await t('USE … IN RELATIVE QUANTIFICATION switches the gene to the curve efficiency', async () => {
    await D(() => window.LMQ.debug.state().targets.ACTB.eff = 'auto');
    await D(() => window.LMQ.debug.render());
    await page.click('#useEffBtn');
    const e = await D(() => window.LMQ.debug.res().eff.ACTB);
    assert.strictEqual(e.src, 'curve');
    assert(Math.abs(e.pct - (Math.pow(10, 1 / 3.4) - 1) * 100) < 0.5, e.pct);
  });
  await t('Std1…Std5: tick, FILL from the top amount, curve appears', async () => {
    await page.click('#clear');
    await page.click('#seriesPaste summary');
    await page.fill('#seriesGene', 'B2M');
    await page.fill('#seriesText', '1e5\t20.0\t20.1\n1e4\t23.4\t23.4');
    await page.click('#seriesUse');
    assert((await page.textContent('#loadMsg')).includes('4 standard wells'));
    // a second file with numbered standards
    const rows = ['Sample\tTarget\tCq'];
    [17.0, 20.3, 23.6, 26.9, 30.2].forEach((c, i) => rows.push(`Std${i + 1}\tHPRT1\t${c}`, `Std${i + 1}\tHPRT1\t${c + 0.05}`));
    await D((txt) => window.LMQ.debug.readFiles([new File([txt], 'std.txt')]), rows.join('\n'));
    await page.click('#curGenes button[data-v="HPRT1"]');
    for (let i = 1; i <= 5; i++) await page.check(`#serRows input[data-sk="Std${i}"]`);
    assert((await page.textContent('#curFlags')).includes('QUANTITY MISSING'));
    await page.fill('#fillTop', '1e6'); await page.fill('#fillFactor', '10'); await page.click('#fillGo');
    const c = await curve('HPRT1');
    assert(c && c.range.hi === 1e6 && c.range.lo === 100, JSON.stringify(c));
    assert(Math.abs(c.slope + 3.3) < 0.01);
  });
  await t('deep link #standard-curve opens the tab and its example on a first visit', async () => {
    const p2 = await (await browser.newContext({ locale: 'en-US' })).newPage();
    await p2.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
    p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.goto(URL + '#standard-curve');
    await p2.waitForFunction(() => window.LMQ.debug && window.LMQ.debug.state().example === 'curve');
    assert.strictEqual(await p2.getAttribute('#tabCur', 'aria-selected'), 'true');
    assert(await p2.isVisible('#curStats'));
    await p2.close();
  });
  await t('no horizontal scroll at 1440 / 834 / 390 px in either tab', async () => {
    await page.click('#example');
    for (const mode of ['#tabCur', '#tabRel']) {
      await page.click(mode);
      for (const w of [1440, 834, 390]) {
        await page.setViewportSize({ width: w, height: 900 });
        const sw = await D(() => document.documentElement.scrollWidth);
        assert(sw <= w, `${mode} ${w}: ${sw}`);
      }
    }
  });
  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });
  console.log(n + ' tests passed');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
