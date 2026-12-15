/* Page behaviour of the Microbial Growth Curve Analyzer (tools/growth-curve): example, reader files (text, CSV, xlsx,
   384-well), layout painting, the µmax window (drag, keyboard, typed), excluding a well, English only, exports,
   record round-trip, phone widths.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/growth-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the example is fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures', 'growth');
const TRUTH = JSON.parse(fs.readFileSync(path.join(FIX, 'truth.json'), 'utf8'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const readDl = async (dl) => fs.readFileSync(await dl.path(), 'utf8');

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/tools/growth-curve/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.addInitScript(() => { window.LMT_GC_TEST = {}; });
  await page.goto(URL + '?lang=en');
  await page.waitForFunction(() => window.LMT_GC_TEST.api && window.LMT_GC_TEST.api.res());
  const G = () => page.evaluate(() => Object.fromEntries(window.LMT_GC_TEST.api.res().groups.map((o) => [o.name, { mu: o.mu.mean, n: o.mu.n, verdict: o.verdict, out: o.outliers, flags: [...new Set(o.wells.flatMap((w) => window.LMT_GC_TEST.api.res().wells[w].flags.map((q) => q.code)))] }])));
  const W = (w) => page.evaluate((w) => { const r = window.LMT_GC_TEST.api.res().wells[w]; return { mu: r.mu, verdict: r.verdict, win: r.win, flags: r.flags.map((q) => q.code), ex: !!r.ex }; }, w);
  const tableOf = () => page.evaluate(() => { const d = window.LMT_GC_TEST.api.data(), tb = d.tables[d.cur]; return { instrument: d.instrument, n: tb.n, plate: tb.plate, nWells: tb.nWells, t: tb.t, wells: tb.wells, label: tb.label, tables: d.tables.length, temp: tb.temp }; });

  await t('example opens: 8 groups, Amp no growth, isolate 7 with odd replicate F9, contaminated blank G12', async () => {
    const g = await G();
    assert.strictEqual(Object.keys(g).length, 8);
    assert.strictEqual(g['WT + Amp'].verdict, 'nogrowth');
    assert.deepStrictEqual(g['Isolate 7'].out, ['F9']);
    assert(Math.abs(g['WT LB'].mu - 1.45) < 0.05, g['WT LB'].mu);
    assert(g['WT M9 glc+lac'].flags.includes('diauxie'));
    assert(g['WT TB'].flags.includes('sat'));
    assert(g['WT + cipro'].flags.includes('decline'));
    assert((await W('B2')).flags.includes('spike'));
    const blanks = await page.evaluate(() => window.LMT_GC_TEST.api.res().blanks.G12);
    assert(blanks.contam);
    assert(await page.isVisible('#exampleNote'));
    assert((await page.textContent('#warnings')).includes('G12'));
    assert((await page.locator('#chart svg path').count()) >= 8);
    assert((await page.textContent('#detail')).includes('F9'));
    assert.strictEqual(await page.locator('#map .el-w.is-cur[data-w="F9"]').count(), 1);
  });

  await t('excluding F9 clears "replicates disagree" on Isolate 7, and it can be used again', async () => {
    await page.click('#exWell');
    let g = await G();
    assert.deepStrictEqual(g['Isolate 7'].out, []);
    assert.strictEqual(g['Isolate 7'].n, 8);
    assert(!(await page.isVisible('#exampleNote')));
    await page.click('#exWell');
    g = await G();
    assert.strictEqual(g['Isolate 7'].n, 9);
  });

  await t('typed window on F9 changes µmax, marks the well as set by hand, and BACK TO AUTOMATIC undoes it', async () => {
    const before = await W('F9');
    await page.fill('#winFrom', '3'); await page.fill('#winTo', '4');
    await page.click('#winSet');
    const after = await W('F9');
    assert(after.win.manual && Math.abs(after.win.t1 - 3) < 1e-9 && Math.abs(after.win.t2 - 4) < 1e-9, JSON.stringify(after.win));
    assert(Math.abs(after.mu - before.mu) > 0.05);
    assert((await page.textContent('#detail')).includes('✎'));
    await page.click('#winReset');
    assert(Math.abs((await W('F9')).mu - before.mu) < 1e-12);
  });

  await t('dragging the window end handle on the ln OD chart moves the window', async () => {
    const before = await W('F9');
    const h = page.locator('#lnChart .gc-handle[data-h="2"] rect').first();
    const b = await h.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    const after = await W('F9');
    assert(after.win.manual && after.win.t2 > before.win.t2 + 0.3, JSON.stringify([before.win, after.win]));
    assert(Math.abs(after.win.t1 - before.win.t1) < 1e-9);
    await page.click('#winReset');
  });

  await t('arrow keys on a window handle move it one reading', async () => {
    const before = await W('F9');
    await page.focus('#lnChart .gc-handle[data-h="1"]');
    await page.keyboard.press('ArrowLeft');
    const after = await W('F9');
    assert(Math.abs(after.win.t1 - (before.win.t1 - 1 / 6)) < 1e-6, JSON.stringify(after.win));
    await page.click('#winReset');
  });

  await t('result rows and plate overview select groups and wells; PREV / NEXT walk the group', async () => {
    await page.click('#resRows tr[data-g="G2"]');
    assert((await page.textContent('#detail')).includes('ΔsdhA'));
    await page.click('#map [data-w="B5"]');
    assert((await page.textContent('#wellDetail')).includes('B5'));
    await page.click('#wellDetail [data-nav="1"]');
    assert((await page.textContent('#wellDetail .dt-work-h b')) === 'B6');
    await page.click('#closeDetail');
    assert.strictEqual((await page.textContent('#detail')).trim(), '');
  });

  await t('layout: drag paints a block into a new group, tap toggles, row header paints blanks', async () => {
    await page.click('#addGrp');
    const gid = await page.evaluate(() => window.LMT_GC_TEST.api.state().gid);
    const a = await page.locator('#plate [data-w="H1"]').boundingBox(), b = await page.locator('#plate [data-w="H3"]').boundingBox();
    await page.mouse.move(a.x + 5, a.y + 5); await page.mouse.down();
    await page.mouse.move(b.x + 5, b.y + 5, { steps: 4 }); await page.mouse.up();
    let L = await page.evaluate(() => window.LMT_GC_TEST.api.state().layout);
    for (const w of ['H1', 'H2', 'H3']) assert.deepStrictEqual(L[w], { t: 'smp', g: gid }, w);
    assert(!L.H4);
    await page.click('#plate [data-w="H2"]');
    L = await page.evaluate(() => window.LMT_GC_TEST.api.state().layout);
    assert(!L.H2);
    await page.click('#brushSeg button[data-v="blk"]');
    await page.click('#plate [data-row="7"]');
    L = await page.evaluate(() => window.LMT_GC_TEST.api.state().layout);
    for (let c = 1; c <= 12; c++) assert.deepStrictEqual(L['H' + c], { t: 'blk' });
    await page.click('#brushSeg button[data-v="off"]');
    await page.click('#plate [data-row="7"]');
    L = await page.evaluate(() => window.LMT_GC_TEST.api.state().layout);
    assert(!L.H1 && !L.H12);
    await page.click(`#grpRows [data-delg="${gid}"]`);
    await page.click('#brushSeg button[data-v="grp"]');
  });

  await t('settings: blank modes, 1 cm path length and model fits recalculate', async () => {
    const mu0 = (await G())['WT LB'].mu;
    await page.click('#blankSeg button[data-v="const"]');
    await page.fill('#constIn', '0.088'); await page.press('#constIn', 'Tab');
    assert(Math.abs((await G())['WT LB'].mu - mu0) < 0.15);
    await page.click('#blankSeg button[data-v="plate"]');
    await page.click('#pathSeg button[data-v="on"]');
    assert(await page.isVisible('#volIn'));
    await page.click('#pathSeg button[data-v="off"]');
    await page.click('#modelSeg button[data-v="on"]');
    await page.waitForFunction(() => window.LMT_GC_TEST.api.res().wells.A1.logistic);
    const r = await page.evaluate(() => { const w = window.LMT_GC_TEST.api.res().wells.A1; return [w.logistic.r, w.gompertz.mu]; });
    assert(r[0] > 0.5 && r[1] > 0.5, String(r));
    await page.click('#modelSeg button[data-v="off"]');
    assert(Math.abs((await G())['WT LB'].mu - mu0) < 1e-12);
  });

  await t('judgement thresholds: a stricter R² changes verdicts and RESET restores', async () => {
    const v0 = await page.evaluate(() => Object.values(window.LMT_GC_TEST.api.res().wells).filter((r) => r.verdict === 'ok').length);
    await page.click('#thBox summary');
    await page.fill('#thBox [data-th="noGrowth"]', '1');
    await page.press('#thBox [data-th="noGrowth"]', 'Tab');
    const v1 = await page.evaluate(() => Object.values(window.LMT_GC_TEST.api.res().wells).filter((r) => r.verdict === 'nogrowth').length);
    assert(v1 > 40, String(v1));
    await page.click('#thReset');
    const v2 = await page.evaluate(() => Object.values(window.LMT_GC_TEST.api.res().wells).filter((r) => r.verdict === 'ok').length);
    assert.strictEqual(v2, v0);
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

  await t('CSV downloads: groups, wells (one row per well) and blanked curves (one row per reading)', async () => {
    let [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csvGroups')]);
    let s = await readDl(dl);
    assert(s.includes('Isolate 7') && s.split('\r\n').filter(Boolean).length >= 9);
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csvWells')]);
    s = await readDl(dl);
    assert.strictEqual(s.split('\r\n').filter(Boolean).length, 73);
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csvCurves')]);
    s = await readDl(dl);
    assert.strictEqual(s.split('\r\n').filter(Boolean).length, 1 + TRUTH.t.length);
  });

  await t('SVG / PNG downloads and the µmax plot', async () => {
    let [dl] = await Promise.all([page.waitForEvent('download'), page.click('#svg')]);
    assert((await readDl(dl)).startsWith('<svg'));
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#png')]);
    assert(fs.readFileSync(await dl.path()).slice(1, 4).toString() === 'PNG');
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#svgDots')]);
    assert((await readDl(dl)).includes('<svg'));
    const m = await page.evaluate(() => window.LMT_GC_TEST.api.methods());
    assert(m.includes('labmate-growth-1') && m.includes('Welch'));
  });

  await t('record round-trip: save .json, reopen it, every well matches; an edited value is caught', async () => {
    await page.click('#map [data-w="F9"]');
    await page.fill('#winFrom', '3'); await page.fill('#winTo', '4'); await page.click('#winSet');
    const mu = (await W('F9')).mu;
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#json')]);
    const rec = await readDl(dl);
    await page.click('#example');
    await page.waitForFunction(() => window.LMT_GC_TEST.api.state().example);
    await page.setInputFiles('#fileIn', { name: 'run.growth.json', mimeType: 'application/json', buffer: Buffer.from(rec) });
    await page.waitForFunction(() => window.LMT_GC_TEST.api.data().format === 'record');
    assert((await page.textContent('#loadMsg')).includes('every well matches'));
    assert(Math.abs((await W('F9')).mu - mu) < 1e-12);
    const r2 = JSON.parse(rec); r2.results[0].mu += 0.1;
    await page.setInputFiles('#fileIn', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(r2)) });
    await page.waitForFunction(() => /differ/.test(document.getElementById('loadMsg').textContent));
  });

  const sameAsTruth = (tb, label) => {
    assert.strictEqual(tb.t.length, TRUTH.t.length, label + ' n');
    // Tecan files carry a 0.2 s per cycle drift, as real runs do
    for (let i = 0; i < tb.t.length; i += 17) assert(Math.abs(tb.t[i] - TRUTH.t[i]) < 1 / 60, `${label} t[${i}] ${tb.t[i]} vs ${TRUTH.t[i]}`);
    for (const w of ['A1', 'D7', 'F12', 'G12', 'H12']) {
      if (!TRUTH.wells[w]) continue;
      for (let i = 0; i < tb.t.length; i += 13) assert(Math.abs(tb.wells[w][i] - TRUTH.wells[w][i]) < 1e-9, `${label} ${w}[${i}] ${tb.wells[w][i]} vs ${TRUTH.wells[w][i]}`);
    }
  };
  const files = [['gen5.txt', 'BioTek'], ['gen5.xlsx', 'BioTek'], ['tecan-icontrol.xlsx', 'Tecan'], ['tecan-eu.csv', 'Tecan'], ['tecan-rotated.csv', ''], ['bmg-mars.csv', 'BMG'],
    ['softmax-plate.txt', 'SoftMax'], ['softmax-time.txt', 'SoftMax'], ['long.csv', ''], ['paste-wide.txt', '']];
  for (const [f, inst] of files) {
    await t(`reads ${f}${inst ? ' (' + inst + ')' : ''} to the same numbers as the simulation`, async () => {
      await page.setInputFiles('#fileIn', path.join(FIX, f));
      await page.waitForFunction((f) => window.LMT_GC_TEST.api.data() && window.LMT_GC_TEST.api.data().name === f, f);
      const tb = await tableOf();
      if (inst) assert((tb.instrument || '').includes(inst), f + ': ' + tb.instrument);
      sameAsTruth(tb, f);
      assert(await page.evaluate(() => !!window.LMT_GC_TEST.api.res()));
    });
  }
  await t('the layout from last time is reused for a new file of the same plate size', async () => {
    await page.click('#example');
    await page.waitForFunction(() => window.LMT_GC_TEST.api.state().example);
    await page.click('#addGrp');
    await page.click('#plate [data-w="H5"]');
    await page.setInputFiles('#fileIn', path.join(FIX, 'gen5.txt'));
    await page.waitForFunction(() => window.LMT_GC_TEST.api.data().name === 'gen5.txt');
    const L = await page.evaluate(() => window.LMT_GC_TEST.api.state().layout);
    assert(L.H5 && L.H5.t === 'smp' && L.A1 && L.G1.t === 'blk');
  });
  await t('384-well file: 16 × 24 plate, layout grid and plate overview', async () => {
    await page.setInputFiles('#fileIn', path.join(FIX, 'plate384-gen5.txt'));
    await page.waitForFunction(() => window.LMT_GC_TEST.api.data().name === 'plate384-gen5.txt');
    const tb = await tableOf();
    assert.strictEqual(tb.plate, 384);
    assert.strictEqual(await page.locator('#plate [data-w]').count(), 384);
    assert(await page.locator('#plate.gc-384').count());
    await page.click('#presetSel');
    await page.selectOption('#presetSel', 'cols'); await page.click('#presetUse');
    assert.strictEqual(await page.locator('#map [data-w]').count(), 384);
  });
  await t('an .xls file and a table without wells give a clear message', async () => {
    await page.setInputFiles('#fileIn', { name: 'old.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]) });
    await page.waitForFunction(() => /\.xlsx or \.csv/.test(document.getElementById('loadMsg').textContent));
    await page.setInputFiles('#fileIn', { name: 'junk.txt', mimeType: 'text/plain', buffer: Buffer.from('hello\nworld\n1,2,3\n') });
    await page.waitForFunction(() => /No time × well table/.test(document.getElementById('loadMsg').textContent));
  });
  await t('pasted table from Excel', async () => {
    await page.click('#pasteBox summary');
    await page.fill('#pasteText', fs.readFileSync(path.join(FIX, 'paste-wide.txt'), 'utf8'));
    await page.click('#pasteUse');
    sameAsTruth(await tableOf(), 'paste');
  });

  await t('no horizontal scroll at 1440, 834 and 390 px (also ?lang=zh); clean console', async () => {
    for (const w of [1440, 834, 390]) {
      for (const l of ['en', 'zh']) {
        const p2 = await ctx.newPage();
        p2.on('pageerror', (e) => errors.push(w + ' ' + String(e)));
        await p2.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
        await p2.setViewportSize({ width: w, height: 900 });
        await p2.goto(URL + '?lang=' + l);
        await p2.waitForSelector('#map [data-w]');
        await p2.click('#map [data-w="E8"]');
        const sw = await p2.evaluate(() => document.documentElement.scrollWidth);
        assert(sw <= w, `${w} ${l} scrollWidth ${sw}`);
        await p2.close();
      }
    }
    assert.deepStrictEqual(errors, []);
  });

  console.log(`\n${n} page tests passed`);
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
