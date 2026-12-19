/* Page behaviour of 11.2 CRISPR Edit Analyzer (tools/crispr-edit):
   example pool + clones, clone mode verdicts, opening .ab1 files, wrong guide, exports, settings, phone widths, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/crispr-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port. */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const EX = path.join(ROOT, 'tools/crispr-edit/examples');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.pdf': 'application/pdf', '.ab1': 'application/octet-stream' };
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
  const ctx = await browser.newContext({ locale: 'en-US', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.addInitScript(() => { window.LMT_CR_TEST = {}; });
  const rows = () => page.$$eval('#resRows tr', (trs) => trs.map((tr) => Array.from(tr.cells).map((c) => c.textContent.trim())));
  const ready = (k) => page.waitForFunction((k) => document.querySelectorAll('#resRows tr').length === k, k);
  const dl = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };

  await page.goto(BASE + 'crispr-edit/');
  await ready(6);
  await t('opens on the example: pool 82% indel, −1 34%, six samples, example note shown', async () => {
    const r = await rows();
    assert.strictEqual(r.length, 6);
    const pool = r.find((x) => x[0].startsWith('pool'));
    assert(pool, JSON.stringify(r));
    assert(Math.abs(parseFloat(pool[1]) - 82) < 1.5, pool[1]);
    assert(parseFloat(pool[3]) >= 0.9, pool[3]);
    assert(pool[5].includes('−1 34%'), pool[5]);
    assert(await page.isVisible('#exampleNote'));
    assert((await page.textContent('#guideInfo')).includes('TGG'));
  });

  await t('detail, allele table and figures for the selected sample', async () => {
    await page.click('#resRows tr[data-f^="pool"]');
    const d = await page.textContent('#detail');
    assert(d.includes('−1') && d.includes('+1 T'), d.slice(0, 300));
    assert(await page.$('#figs svg'));
    const api = await page.evaluate(() => { const a = window.LMT_CR_TEST.api; return { svg: a.figureSvg().length, al: a.alleleRows().length, m: a.methods() }; });
    assert(api.svg > 2000 && api.al >= 5);
    assert(api.m.includes('SpCas9') || api.m.includes('NGG'), api.m);
  });

  await t('clone mode: homozygous KO, compound het, het WT/−7, mixed, wild type', async () => {
    await page.click('#modeSeg button[data-v="clone"]');
    assert(await page.isVisible('#ploidyBox'));
    assert.strictEqual((await page.textContent('#callHead')).trim(), 'GENOTYPE');
    const r = Object.fromEntries((await rows()).map((x) => [x[0].replace(/\.ab1$/, ''), x[4]]));
    assert.strictEqual(r['clone-01'], 'HOMOZYGOUS KNOCKOUT');
    assert.strictEqual(r['clone-02'], 'COMPOUND HETEROZYGOUS KNOCKOUT');
    assert(r['clone-03'].startsWith('HETEROZYGOUS'), r['clone-03']);
    assert.strictEqual(r['clone-04'], 'MIXED / NOT CLONAL');
    assert.strictEqual(r['clone-05'], 'WILD TYPE');
  });

  await t('results CSV has a header and one row per sample, alleles CSV for the selected one', async () => {
    const c = await dl('#csv');
    assert(c.name.endsWith('_results.csv'), c.name);
    const lines = c.text.replace(/^\ufeff/, '').trim().split(/\r\n/);
    assert(lines[0].startsWith('sample,indel_pct,ko_score_pct'), lines[0]);
    assert.strictEqual(lines.length, 7);
    assert(lines.some((l) => l.startsWith('clone-01') && l.includes('Homozygous knockout')));
    const a = await dl('#csvAl');
    assert(a.text.includes('share_pct') && a.name.endsWith('_alleles.csv'));
    const s = await dl('#svg');
    assert(s.text.startsWith('<svg') && s.name.endsWith('.svg'));
  });

  await t('a wrong guide gives a clear message instead of numbers', async () => {
    await page.click('#modeSeg button[data-v="pool"]');
    await page.fill('#guides', 'ACGTACGTACGTACGTACGT');
    await page.waitForFunction(() => /not found|not in/i.test(document.getElementById('guideInfo').textContent));
    assert(await page.isHidden('#exampleNote'));
    await page.fill('#guides', 'GACCTTCGTCAGCAAGCTGA');
    await page.waitForFunction(() => document.getElementById('guideInfo').textContent.includes('TGG'));
  });

  await t('opening your own control and edited .ab1 files replaces the example', async () => {
    await page.setInputFiles('#ctrlFile', path.join(EX, 'control.ab1'));
    await page.waitForFunction(() => document.getElementById('ctrlName').textContent.includes('control.ab1'));
    await page.setInputFiles('#edFile', [path.join(EX, 'clone-02.ab1'), path.join(EX, 'clone-05.ab1')]);
    await page.waitForFunction(() => window.LMT_CR_TEST.api.eds().length === 2 && document.querySelectorAll('#resRows tr').length === 2);
    const r = await rows();
    assert(r.some((x) => x[0].startsWith('clone-02') && parseFloat(x[1]) > 95), JSON.stringify(r));
    assert(r.some((x) => x[0].startsWith('clone-05') && parseFloat(x[1]) < 3), JSON.stringify(r));
  });

  await t('settings: a smaller max deletion is applied and RESET restores it', async () => {
    const max = await page.$('#setBox [data-o="maxDel"]');
    assert(max);
    await page.evaluate(() => { document.getElementById('setBox').open = true; });
    await max.fill('10'); await max.dispatchEvent('change');
    assert.strictEqual(await page.evaluate(() => String(window.LMT_CR_TEST.api.state().opts.maxDel)), '10');
    await page.click('#setReset');
    assert.strictEqual(await page.evaluate(() => Number(window.LMT_CR_TEST.api.state().opts.maxDel)), 30);
  });

  await t('guide and settings are kept after a reload, traces are not', async () => {
    await page.reload();
    await page.waitForFunction(() => window.LMT_CR_TEST.api);
    assert.strictEqual(await page.inputValue('#guides'), 'GACCTTCGTCAGCAAGCTGA');
    assert((await page.textContent('#ctrlMsg')).includes('open the control'));
    await page.click('#example'); await ready(6);
  });

  for (const w of [1440, 834, 390]) {
    await t(`no horizontal scroll at ${w} px`, async () => {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(150);
      const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(o <= 1, `overflow ${o}px at ${w}`);
    });
  }

  await t('no JavaScript errors', async () => { assert.deepStrictEqual(errors, []); });
  await browser.close(); server.close();
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
