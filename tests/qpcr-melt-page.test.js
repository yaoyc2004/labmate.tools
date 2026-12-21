/* Page behaviour of the MELT CURVE tab of the qPCR tool (tools/qpcr): deep link and first-visit example, verdicts on the page,
   selecting a well, fixing a well's type, leaving a well out, thresholds, amplicon prediction, opening a QuantStudio .xlsx, pasting a
   table, an unreadable file, exports, record round-trip, CLEAR leaves the other tabs alone, reload, widths, JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/qpcr-melt-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port (the examples are fetched). */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const FX = path.join(__dirname, 'fixtures', 'melt');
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
  const BASE = `http://localhost:${server.address().port}/tools/qpcr/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US', viewport: { width: 1440, height: 1000 } });
  await ctx.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  const D = (fn, arg) => page.evaluate(fn, arg);
  const genes = () => D(() => Object.fromEntries(window.LMMelt.debug.res().genes.map((g) => [g.target, g.verdict])));
  const flags = (w) => D((w) => { const x = window.LMMelt.debug.res().wells.find((v) => v.label === w); return x ? x.flags.map((f) => f[0]) : null; }, w);
  const download = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  const ready = () => page.waitForFunction(() => window.LMMelt.debug && window.LMMelt.debug.res());

  await page.goto(BASE + '#melt-curve');
  await ready();

  await t('deep link #melt-curve opens the tab with its CFX example; other tabs hidden', async () => {
    assert.strictEqual(await page.getAttribute('#tabMelt', 'aria-selected'), 'true');
    assert(await page.isVisible('#mcChart svg'));
    assert(!(await page.isVisible('#chart')));
    assert(!(await page.isVisible('#drop')), 'the Cq load box is hidden');
    assert(await page.isVisible('#mcExampleNote'));
    assert.deepStrictEqual(await genes(), {
      ACTB: 'Check: product in NTC ×1', GAPDH: 'Single specific product', IL6: 'Check: primer dimer ×9', MYC: 'Check: double peak ×1, Tm shift ×1, replicates differ ×3'
    });
    assert.strictEqual(await D(() => window.LMMelt.debug.state().curves.length), 80);
    assert((await page.textContent('#mcFiles')).includes('example-cfx-melt-cq.csv'));
  });

  await t('gene table, picker and chart: IL6 open, Tm line and dimer zone drawn', async () => {
    const row = await page.textContent('#mcGeneRows tr[data-g="IL6"]');
    assert(row.includes('81.2') && /primer dimer only/.test(row), row);
    assert((await page.textContent('#mcSum')).includes('IL6 · Tm 81.2'));
    const svg = await page.innerHTML('#mcChart');
    assert(svg.includes('primer-dimer zone') && svg.includes('Tm 81.2'));
    assert.strictEqual(await page.locator('#mcChart path[data-uid]').count(), 20);
    await page.click('#mcGenes button[data-v="MYC"]');
    assert((await page.textContent('#mcSum')).includes('MYC'));
    assert.strictEqual(await page.locator('#mcWellRows tr').count(), 20);
  });

  await t('tap a well: it is drawn in black with its peaks; plate map follows', async () => {
    await page.click('#mcWellRows tr[data-uid$=":E11"] td.nm');
    assert.strictEqual(await D(() => window.LMMelt.debug.state().sel.endsWith(':E11')), true);
    const svg = await page.innerHTML('#mcChart');
    assert(/stroke="#1B2224" stroke-width="2.6"/.test(svg));
    assert(svg.includes('>90.6<') || svg.includes('>90.5<') || svg.includes('>90.7<'), 'second peak labelled');
    assert.strictEqual(await page.locator('#mcPlates .mc-w.is-sel').count(), 1);
    const row = await page.textContent('#mcWellRows tr.is-sel');
    assert(row.includes('DOUBLE PEAK'));
  });

  await t('fixing a well type: G5 as a sample is no longer an NTC with product', async () => {
    await page.click('#mcGenes button[data-v="ACTB"]');
    await page.selectOption('#mcWellRows select[data-task$=":G5"]', 'unknown');
    const v = await genes();
    assert(!/product in NTC/.test(v.ACTB), v.ACTB);
    await page.selectOption('#mcWellRows select[data-task$=":G5"]', 'ntc');
    assert.strictEqual((await genes()).ACTB, 'Check: product in NTC ×1');
  });

  await t('leaving a well out: untick C12, MYC loses the Tm shift; methods name the well', async () => {
    await page.click('#mcGenes button[data-v="MYC"]');
    await page.uncheck('#mcWellRows input[data-use$=":C12"]');
    assert.strictEqual((await genes()).MYC, 'Check: double peak ×1');
    assert((await page.textContent('#mcMethods')).includes('Wells left out: C12'));
    await page.check('#mcWellRows input[data-use$=":C12"]');
    assert(/Tm shift/.test((await genes()).MYC));
  });

  await t('thresholds: a second peak must be 70% of the main → E11 single; DEFAULTS restores', async () => {
    await page.click('.qp-th.qp-noprint summary >> nth=-1');
    await page.fill('#mcThSecond', '70'); await page.press('#mcThSecond', 'Enter');
    assert.deepStrictEqual(await flags('E11'), []);
    assert((await page.textContent('#mcThNote')).includes('changed: 1'));
    await page.fill('#mcThRep', '2'); await page.press('#mcThRep', 'Enter');
    assert(!(await flags('C10')).includes('REPLICATES DIFFER'));
    await page.click('#mcThReset');
    assert.deepStrictEqual(await flags('E11'), ['DOUBLE PEAK']);
    assert.strictEqual(await page.textContent('#mcThNote'), 'defaults');
  });

  await t('amplicon: predicted Tm shown, a far-off one is pointed out', async () => {
    const amp = 'GC'.repeat(20) + 'AT'.repeat(40); // 120 bp, 33% GC: predicted far below 87 °C
    await page.fill('#mcGeneRows input[data-amp="MYC"]', amp);
    await page.press('#mcGeneRows input[data-amp="MYC"]', 'Enter');
    await page.locator('#mcGeneRows input[data-amp="MYC"]').evaluate((e) => e.dispatchEvent(new Event('change', { bubbles: true })));
    const txt = await page.textContent('#mcGeneRows tr[data-g="MYC"]');
    assert(/≈ \d\d\.\d °C \(120 bp, 33% GC\)/.test(txt) && txt.includes('check the amplicon'), txt);
  });

  await t('exports: CSV with every well and the gene verdicts, SVG, record round-trip', async () => {
    const csv = await download('#mcCsv');
    assert(/^qpcr-melt-curve-\d{4}-\d\d-\d\d\.csv$/.test(csv.name));
    const lines = csv.text.replace(/^\ufeff/, '').split('\n');
    assert(lines[0].startsWith('File,Well,Sample,Gene,Type,Cq,Tm main'));
    assert.strictEqual(lines.filter((l) => /^example-cfx-melt-derivative\.csv,/.test(l)).length, 80);
    assert(csv.text.includes('Single specific product') && csv.text.includes('labmate-qpcr-melt-1'));
    const svg = await download('#mcSvg');
    assert(svg.text.startsWith('<svg') && svg.text.includes('labmate.tools qPCR melt curve'));
    const rec = await download('#mcJson');
    const p = path.join(require('os').tmpdir(), 'melt-record.json');
    fs.writeFileSync(p, rec.text);
    await page.click('#clear');
    assert.strictEqual(await D(() => window.LMMelt.debug.state().curves.length), 0);
    assert(!(await page.isVisible('#mcChart')), 'peaks section hidden while empty');
    await page.setInputFiles('#mcFileIn', p);
    await page.waitForFunction(() => window.LMMelt.debug.state().curves.length === 80);
    assert(/MYC/.test(Object.keys(await genes()).join()));
    assert.strictEqual(await D(() => window.LMMelt.debug.state().amp.MYC.length), 120);
  });

  await t('CLEAR in the melt tab leaves relative quantification alone', async () => {
    await page.click('#clear');
    await page.click('#tabRel');
    const g = await D(() => window.LMQ.debug.res().groups.filter((x) => !x.isControl).map((x) => [x.target, +x.fc.toFixed(3)]));
    assert.deepStrictEqual(g, [['IL6', 4.869], ['MYC', 0.574]]);
    await page.click('#tabMelt');
    assert(page.url().endsWith('#melt-curve'));
    assert.strictEqual(await D(() => window.LMMelt.debug.state().curves.length), 0);
    assert(await page.isVisible('#mcDrop'));
  });

  await t('QuantStudio .xlsx: Sample Setup + Melt Curve Raw Data sheets → 9 wells with names, genes and NTCs', async () => {
    await page.setInputFiles('#mcFileIn', path.join(FX, 'quantstudio-melt.xlsx'));
    await page.waitForFunction(() => window.LMMelt.debug.state().curves.length === 9);
    const msg = await page.textContent('#mcLoadMsg');
    assert(msg.includes('Thermo QuantStudio') && msg.includes('Melt Curve Raw Data'), msg);
    assert.deepStrictEqual(await flags('E11'), ['DOUBLE PEAK']);
    assert.deepStrictEqual(await flags('G5'), ['PRODUCT IN NTC']);
    assert.deepStrictEqual(await flags('G7'), ['PRIMER DIMER IN NTC']);
    assert.strictEqual(await D(() => window.LMMelt.debug.res().wells.find((w) => w.label === 'A7').sample), 'Ctrl_1');
  });

  await t('a file with no gene names asks for them; typing a gene in the table regroups the wells', async () => {
    await page.click('#clear');
    await page.setInputFiles('#mcFileIn', path.join(FX, 'generic-derivative.tsv'));
    await page.waitForFunction(() => window.LMMelt.debug.state().curves.length === 9);
    assert((await page.textContent('#mcFiles')).includes('No gene names in the melt file'));
    assert((await page.textContent('#mcFlags')).includes('NO GENES'));
    await page.fill('#mcWellRows input[data-gene$=":A1"]', 'GAPDH');
    await page.press('#mcWellRows input[data-gene$=":A1"]', 'Tab');
    assert.deepStrictEqual(Object.keys(await genes()).sort(), ['', 'GAPDH']);
  });

  await t('pasted table and an unreadable file: clear message with the contact link', async () => {
    await page.click('#clear');
    await page.click('#mcPanel details.qp-paste summary');
    const rows = ['Temperature\tA1\tA2'];
    for (let T = 65; T <= 95; T += 0.5) { const d = (tm) => (3000 / 0.55) * Math.exp((T - tm) / 0.55) / (1 + Math.exp((T - tm) / 0.55)) ** 2; rows.push([T, d(84).toFixed(2), d(80).toFixed(2)].join('\t')); }
    await page.fill('#mcPasteText', rows.join('\n'));
    await page.click('#mcPasteUse');
    const tms = await D(() => window.LMMelt.debug.res().wells.map((w) => +w.main.tm.toFixed(1)));
    assert.deepStrictEqual(tms, [84, 80]);
    await page.setInputFiles('#mcFileIn', { name: 'run.pcrd', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3]) });
    await page.waitForFunction(() => /pcrd/.test(document.getElementById('mcLoadMsg').textContent));
    const msg = await page.textContent('#mcLoadMsg');
    assert(msg.includes('Melt Curve Derivative Results') && msg.includes('Tell us'), msg);
    assert.strictEqual(await page.getAttribute('#mcLoadMsg a', 'href'), '../../contact/?topic=qpcr&about=melt');
  });

  await t('state is kept on reload; TRY THE EXAMPLE brings the example back', async () => {
    await page.reload();
    await ready();
    assert.strictEqual(await page.getAttribute('#tabMelt', 'aria-selected'), 'true');
    assert.strictEqual(await D(() => window.LMMelt.debug.state().curves.length), 2);
    await page.click('#mcExample');
    await page.waitForFunction(() => window.LMMelt.debug.state().curves.length === 80);
  });

  await t('contact page: ?about=melt prefills the melt request', async () => {
    const p2 = await ctx.newPage();
    await p2.goto(`http://localhost:${server.address().port}/contact/?topic=qpcr&about=melt`);
    assert((await p2.inputValue('#ct-msg').catch(() => p2.inputValue('textarea'))).includes('melt-curve export'));
    assert.strictEqual(await p2.inputValue('#ct-topic'), 'qpcr');
    await p2.close();
  });

  await t('no horizontal scroll at 1440 / 834 / 390 px', async () => {
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(300);
      const sw = await D(() => document.documentElement.scrollWidth);
      assert(sw <= w, `scrollWidth ${sw} at ${w}`);
      assert(await page.isVisible('#mcChart svg'));
    }
  });

  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });

  console.log(n + ' tests passed');
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
