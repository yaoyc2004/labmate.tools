/* Page behaviour of the Dual-Luciferase Reporter Analyzer (tools/luciferase): example on first visit, flags,
   excluding a well, plate painting, pasting two blocks, opening Firefly and Renilla as two files, settings,
   exports, record round-trip, CLEAR, widths.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/luciferase-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the example is fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const EX = fs.readFileSync(path.join(ROOT, 'tools/luciferase/example-dual-luciferase.txt'), 'utf8');
const block = (title) => { const L = EX.split('\n'); const i = L.findIndex((l) => l.startsWith(title)); return L.slice(i + 1, i + 10).join('\n'); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/tools/luciferase/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.addInitScript(() => { window.LMT_DL_TEST = {}; });
  await page.goto(URL);
  await page.waitForFunction(() => window.LMT_DL_TEST.api && window.LMT_DL_TEST.api.res() && window.LMT_DL_TEST.api.res().groups.length === 5);
  const R = () => page.evaluate(() => { const r = window.LMT_DL_TEST.api.res(); return { kind: r.tests.kind, groups: r.groups.map((G) => ({ id: G.id, geo: G.geo, n: G.n, flags: G.flags })), pairs: r.tests.pairs.map((q) => ({ a: q.a, p: q.pAdj, test: q.test })), flags: r.flags, wells: r.wells.length }; });

  await t('example opens on first visit: 5 groups, 3 experiments, RM ANOVA, Renilla-shift warning, B5 flagged', async () => {
    const r = await R();
    assert.strictEqual(r.kind, 'rmAnova');
    assert(Math.abs(r.groups[2].geo - 3.012) < 0.01, r.groups[2].geo);
    assert(await page.isVisible('#exampleNote'));
    const w = await page.textContent('#warnings');
    assert(w.includes('Renilla moves with treatment') && w.includes('B5'), w);
    assert.strictEqual(await page.locator('#resRows tr').count(), 5);
    assert.strictEqual(await page.locator('#unitRows tr').count(), 15);
    assert((await page.textContent('#testBox')).includes('repeated-measures ANOVA'));
    assert(await page.locator('#plate .el-w.is-lowr').count() >= 1);
    assert(await page.locator('#chart svg path').count() > 20);
    assert((await page.textContent('#methods')).includes('n = 3 independent experiments'));
  });
  await t('tapping B5 in the well table excludes it: mutant p drops below 0.05; tapping again restores', async () => {
    const before = (await R()).pairs[0].p;
    await page.click('#unitRows .qp-chip[data-w="B5"]');
    const after = (await R()).pairs[0].p;
    assert(before > 0.05 && after < 0.05, `${before} → ${after}`);
    assert(await page.locator('#plate .el-w.is-ex[data-w="B5"]').count());
    assert(!(await page.isVisible('#exampleNote')));
    assert((await page.textContent('#methods')).includes('1 well was excluded'));
    await page.click('#unitRows .qp-chip[data-w="B5"]');
    assert(Math.abs((await R()).pairs[0].p - before) < 1e-12);
  });
  await t('settings: rank-based warns about the minimum p; ALL PAIRS gives 10 rows; linear axis; wells mode', async () => {
    await page.click('#testSeg button[data-v="np"]');
    assert.strictEqual((await R()).kind, 'friedman');
    assert((await page.textContent('#testBox')).includes('smallest p-value a rank test can give is 0.25'));
    await page.click('#testSeg button[data-v="auto"]');
    await page.click('#cmpSeg button[data-v="all"]');
    assert.strictEqual(await page.locator('#pairRows tr').count(), 10);
    await page.click('#cmpSeg button[data-v="ctrl"]');
    await page.click('#scaleSeg button[data-v="lin"]');
    assert(!(await page.textContent('#chart')).includes('log₂ axis'));
    await page.click('#scaleSeg button[data-v="log"]');
    assert((await page.textContent('#chart')).includes('1/4'));
    await page.click('#nSeg button[data-v="wells"]');
    assert((await page.textContent('#warnings')).includes('n is the number of wells'));
    assert.strictEqual((await R()).groups[1].n, 9);
    await page.click('#nSeg button[data-v="exp"]');
  });
  await t('thresholds: changing the Renilla-shift limit to 4 clears the warning; reset restores', async () => {
    await page.click('#thBox summary');
    await page.fill('[data-th="renShift"]', '4');
    assert(!(await page.textContent('#warnings')).includes('Renilla moves'));
    assert((await page.textContent('#thSum')).includes('1 changed'));
    await page.click('#thReset');
    assert((await page.textContent('#warnings')).includes('Renilla moves'));
  });
  await t('control can be changed: fold changes are then against the empty vector', async () => {
    await page.check('#grpRows input[data-ctrl="G5"]');
    const r = await R();
    assert(Math.abs(r.groups[4].geo - 1) < 1e-12 && r.groups[0].geo > 50);
    await page.check('#grpRows input[data-ctrl="G1"]');
  });
  await t('exports: results CSV, every-well CSV, SVG, PNG, record JSON; methods and table copy', async () => {
    const dl = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]); const p = path.join(os.tmpdir(), d.suggestedFilename()); await d.saveAs(p); return { name: d.suggestedFilename(), body: fs.readFileSync(p) }; };
    const csv = await dl('csv');
    assert(/_results\.csv$/.test(csv.name)); const c = csv.body.toString('utf8');
    assert(c.includes('fold_change_geomean') && c.includes('Empty vector') && c.includes('overall test'));
    const wcsv = (await dl('csvWells')).body.toString('utf8');
    assert.strictEqual(wcsv.trim().split('\n').length, 46);
    const svg = (await dl('svg')).body.toString('utf8');
    assert(svg.startsWith('<svg') && svg.includes('geometric mean'));
    const png = (await dl('png')).body;
    assert.strictEqual(png.slice(1, 4).toString(), 'PNG');
    const rec = await dl('json');
    const j = JSON.parse(rec.body.toString('utf8'));
    assert.strictEqual(j.tool, 'labmate.tools/luciferase'); assert.strictEqual(j.results.length, 5);
    fs.writeFileSync(path.join(os.tmpdir(), 'lu-record.json'), rec.body);
  });
  await t('CLEAR empties the page; the record file reopens the same analysis', async () => {
    await page.click('#clear');
    assert(await page.isVisible('#wait'));
    assert(!(await page.isVisible('#resRows')));
    await page.setInputFiles('#fileIn', path.join(os.tmpdir(), 'lu-record.json'));
    await page.waitForFunction(() => window.LMT_DL_TEST.api.res() && window.LMT_DL_TEST.api.res().groups.length === 5);
    assert((await page.textContent('#loadMsg')).includes('match the saved ones'));
    assert(Math.abs((await R()).groups[2].geo - 3.012) < 0.01);
  });
  await t('paste the two blocks, paint a map by row headers, mark mock wells, name groups', async () => {
    await page.click('#clear');
    await page.click('#pasteBox summary');
    await page.fill('#pasteF', block('Read 1'));
    await page.fill('#pasteR', block('Read 2'));
    await page.click('#pasteUse');
    const st = await page.evaluate(() => { const s = window.LMT_DL_TEST.api.state(); return { reads: s.plates[0].reads.length, f: s.plates[0].f, r: s.plates[0].r, groups: s.order.length }; });
    assert.deepStrictEqual(st, { reads: 2, f: 0, r: 1, groups: 7 });  // default 3-experiment layout
    // repaint: erase all, then row A = new group, row B = another, F = mock, all one experiment (plate 1)
    for (let i = 0; i < 8; i++) { await page.click('#brushSeg button[data-v="clr"]'); await page.click(`#plate [data-row="${i}"]`); }
    await page.evaluate(() => { const s = window.LMT_DL_TEST.api.state(); s.groups = {}; s.order = []; s.gid = ''; window.LMT_DL_TEST.api.render(); });
    await page.click('#brushSeg button[data-v="grp"]');
    await page.selectOption('#gidSel', '');
    await page.click('#plate [data-row="0"]');
    await page.selectOption('#gidSel', '');
    await page.click('#plate [data-row="1"]');
    await page.click('#brushSeg button[data-v="blk"]');
    await page.click('#plate [data-row="5"]');
    await page.fill('#grpRows input[data-gname="G2"]', '');
    await page.type('#grpRows input[data-gname="G2"]', 'Mutant');   // key by key: the input must keep focus
    const r = await R();
    assert.strictEqual(r.groups.length, 2); assert(r.flags.includes('oneexp'));
    assert((await page.textContent('#warnings')).includes('All wells come from one experiment'));
    assert.strictEqual(await page.textContent('#resRows tr:nth-child(2) td.ic-name'), 'Mutant');
  });
  await t('two separate files: Firefly first, then Renilla → read as the second channel', async () => {
    await page.click('#clear');
    const fa = path.join(os.tmpdir(), 'fluc.txt'), fb = path.join(os.tmpdir(), 'rluc.txt');
    fs.writeFileSync(fa, 'Firefly\n' + block('Read 1').split('\n').slice(1).join('\n').replace(/^/, '\t1\t2\t3\t4\t5\t6\t7\t8\t9\t10\t11\t12\n'));
    fs.writeFileSync(fb, 'Renilla\n\t1\t2\t3\t4\t5\t6\t7\t8\t9\t10\t11\t12\n' + block('Read 2').split('\n').slice(2).join('\n'));
    await page.setInputFiles('#fileIn', fa);
    await page.waitForFunction(() => window.LMT_DL_TEST.api.state().plates[0].reads.length === 1);
    assert((await page.textContent('#srcInfo')).includes('add the other channel'));
    await page.setInputFiles('#fileIn', fb);
    await page.waitForFunction(() => window.LMT_DL_TEST.api.state().plates[0].reads.length === 2);
    const st = await page.evaluate(() => { const s = window.LMT_DL_TEST.api.state().plates[0]; return [s.f, s.r]; });
    assert.deepStrictEqual(st, [0, 1]);
    assert((await page.textContent('#loadMsg')).includes('second channel'));
  });
  await t('no horizontal scroll at 1440 / 834 / 390 px with the example', async () => {
    await page.click('#example');
    await page.waitForFunction(() => window.LMT_DL_TEST.api.res() && window.LMT_DL_TEST.api.res().groups.length === 5);
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(150);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= w, `${w}: scrollWidth ${sw}`);
    }
  });
  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });
  await browser.close(); server.close();
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
