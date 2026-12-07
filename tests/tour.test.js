/* Guided tour (assets/tour.js) on every tool with a tutorial.js: the "new here?" strip and PDF link,
   every step finds its box and runs its action (a tutorial without pdf: shows no PDF link), the user's own saved work is set aside and put back,
   "you left halfway" notice, Esc / arrow keys, phone width, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/tour.test.js
   Needs Playwright with Chromium. */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
// Pages that load libraries from cdnjs (Poster Check's sample needs jsPDF and pdf.js) get them from a local
// npm folder when LMT_CDN_MODULES points at one, e.g.
//   npm i --prefix /tmp/cdn jspdf@2.5.1 pdfjs-dist@3.11.174 pdf-lib@1.17.1 jszip@3.10.1 qrcode-generator@1.4.4
//   LMT_CDN_MODULES=/tmp/cdn/node_modules NODE_PATH=$(npm root -g) node tests/tour.test.js
// Without it, tools whose tour needs such a library (cfg.needsCdn) are skipped with a note.
const CDN_MODULES = process.env.LMT_CDN_MODULES || '';
const CDN_MAP = {
  'jspdf/2.5.1/jspdf.umd.min.js': 'jspdf/dist/jspdf.umd.min.js',
  'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js',
  'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js',
  'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js',
  'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js',
  'qrcode-generator/1.4.4/qrcode.min.js': 'qrcode-generator/qrcode.js'
};
function cdnLocal(url) {
  const m = /^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/(.+)$/.exec(url);
  if (!CDN_MODULES || !m || !CDN_MAP[m[1]]) return null;
  const f = path.join(CDN_MODULES, CDN_MAP[m[1]]);
  return fs.existsSync(f) ? f : null;
}
const ONLY = process.argv.slice(2);   // optional: tool names to test, e.g. node tests/tour.test.js dilution molarity
const TOOLS = fs.readdirSync(path.join(ROOT, 'tools')).filter((t) => fs.existsSync(path.join(ROOT, 'tools', t, 'tutorial.js')) && (!ONLY.length || ONLY.includes(t)));

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/tools/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

  for (const tool of TOOLS) {
    const errors = [];
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
    await page.route((u) => !u.href.startsWith('http://localhost'), (r) => {
      const local = cdnLocal(r.request().url());
      return local ? r.fulfill({ path: local, contentType: 'text/javascript' }) : r.abort();
    });
    await page.goto(base + tool + '/');
    await page.waitForTimeout(600);
    const cfg = await page.evaluate(() => ({ pdf: LMTour._cfg().pdf, n: LMTour._cfg().steps.length, needsCdn: !!LMTour._cfg().needsCdn, fresh: LMTour._cfg().fresh || null }));
    if (cfg.needsCdn && !CDN_MODULES) { console.log('skip ' + tool + ': its tour needs cdnjs libraries — set LMT_CDN_MODULES'); await ctx.close(); continue; }

    await t(tool + ': strip with tour button' + (cfg.pdf ? ' and a PDF that exists' : ', no PDF link'), async () => {
      assert(await page.isVisible('#lmtStart'));
      if (!cfg.pdf) { assert(!(await page.$('#lmtPdf')), 'PDF link without a PDF'); return; }
      const href = await page.getAttribute('#lmtPdf', 'href');
      assert.strictEqual(href, cfg.pdf);
      assert(fs.existsSync(path.join(ROOT, 'tools', tool, cfg.pdf)), cfg.pdf + ' missing — run scripts/build-tutorial-pdfs.js');
      assert(fs.statSync(path.join(ROOT, 'tools', tool, cfg.pdf)).size < 3e6, 'PDF over 3 MB');
    });

    // something of the user's own, to be set aside and put back
    const mine = await page.evaluate(() => { localStorage.setItem('labmate.zzmine', 'x'); const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if ((k.indexOf('labmate.') === 0 || /^lm-.+-v\d+$/.test(k)) && k.indexOf('labmate.tour') !== 0) o[k] = localStorage.getItem(k); } return o; });

    await t(tool + ': every step finds its box; NEXT runs each action', async () => {
      await page.click('#lmtStart');
      await page.waitForSelector('.lmt-pop.is-center');
      assert(await page.isVisible('.lmt [data-a=begin]'));
      await page.click('.lmt [data-a=begin]');
      for (let i = 0; i < cfg.n; i++) {
        await page.waitForFunction((i) => document.querySelector('.lmt-k span').textContent === 'STEP ' + (i + 1) + ' OF ' + LMTour._cfg().steps.length, i);
        assert(await page.evaluate((i) => !!LMTour._target(i), i), 'step ' + (i + 1) + ' has no target');
        await page.waitForTimeout(80);
        const ring = await page.evaluate(() => { const r = document.querySelector('.lmt-ring').getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; });
        assert(ring, 'step ' + (i + 1) + ': highlight not on screen');
        await page.click('.lmt [data-a=next]');
      }
      await page.waitForFunction(() => /DONE/.test(document.querySelector('.lmt-k span').textContent));
    });

    await t(tool + ': own work is put back at the end', async () => {
      assert(await page.isVisible('.lmt [data-a=restore]'));
      await Promise.all([page.waitForEvent('load'), page.click('.lmt [data-a=restore]')]);
      await page.waitForTimeout(400);
      const now = await page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if ((k.indexOf('labmate.') === 0 || /^lm-.+-v\d+$/.test(k)) && k.indexOf('labmate.tour') !== 0) o[k] = localStorage.getItem(k); } return o; });
      assert.strictEqual(now['labmate.zzmine'], 'x');
      assert.strictEqual(await page.evaluate((t) => localStorage.getItem('labmate.tour.snap.' + t), tool), null);
      assert(!(await page.isVisible('.lmt')));
      Object.keys(mine).filter((k) => k !== 'labmate.zzmine').forEach((k) => assert.strictEqual(now[k], mine[k], k + ' not restored'));
    });

    await t(tool + ': leaving halfway keeps the example and offers to put the work back', async () => {
      await page.click('#lmtStart');
      await page.click('.lmt [data-a=begin]');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => /STEP 2 OF/.test(document.querySelector('.lmt-k span').textContent));
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => /STEP 1 OF/.test(document.querySelector('.lmt-k span').textContent));
      await page.keyboard.press('Escape');           // shows the end card, with the choice
      assert(await page.isVisible('.lmt [data-a=restore]'));
      await page.keyboard.press('Escape');           // closes without choosing
      assert(!(await page.isVisible('.lmt')));
      await page.reload(); await page.waitForTimeout(500);
      assert(await page.isVisible('#lmtLeft'));
      await page.click('#lmtKeep');
      assert(!(await page.isVisible('#lmtLeft')));
      assert.strictEqual(await page.evaluate((t) => localStorage.getItem('labmate.tour.snap.' + t), tool), null);
    });

    if (cfg.fresh) await t(tool + ': the page\'s own last values are set aside, the example is shown, and they come back', async () => {
      // mark the page's saved state as the user's own; the tour must reload on the built-in example and put it back at the end
      const marked = await page.evaluate((keys) => { const k = keys.find((k) => localStorage.getItem(k) !== null) || keys[0]; let v = {}; try { v = JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) {} v.zzMine = 1; localStorage.setItem(k, JSON.stringify(v)); return k; }, cfg.fresh);
      await Promise.all([page.waitForEvent('load'), page.click('#lmtStart')]);
      await page.waitForSelector('.lmt-pop.is-center');
      assert(!/[?&]tour=1/.test(page.url()), 'tour=1 left in the address');
      assert(!/zzMine/.test(await page.evaluate((k) => localStorage.getItem(k) || '', marked)), 'own values still in use during the tour');
      const held = await page.evaluate(([t, k]) => { const s = JSON.parse(localStorage.getItem('labmate.tour.snap.' + t) || 'null'); return s && s.data && s.data[k]; }, [tool, marked]);
      assert(/zzMine/.test(held || ''), 'own values not set aside in the snapshot');
      await page.click('.lmt [data-a=begin]');
      await page.keyboard.press('Escape');
      await Promise.all([page.waitForEvent('load'), page.click('.lmt [data-a=restore]')]);
      await page.waitForTimeout(400);
      assert.strictEqual(await page.evaluate((t) => localStorage.getItem('labmate.tour.snap.' + t), tool), null);
      assert(!(await page.isVisible('.lmt')));
    });

    await t(tool + ': phone width — bottom sheet, no horizontal scroll', async () => {
      await page.setViewportSize({ width: 390, height: 800 });
      await page.click('#lmtStart');
      await page.click('.lmt [data-a=begin]');
      for (let i = 0; i < Math.min(cfg.n, 5); i++) {
        await page.waitForTimeout(120);
        assert(await page.evaluate(() => document.querySelector('.lmt-pop').classList.contains('is-sheet') || !LMTour._target(0)));
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'horizontal scroll at step ' + (i + 1));
        await page.click('.lmt [data-a=next]');
      }
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      for (const w of [834, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(50); assert(await page.evaluate((w) => document.documentElement.scrollWidth <= w, w)); }
    });

    await t(tool + ': no JS errors', async () => { assert.deepStrictEqual(errors, []); });
    await ctx.close();
  }

  await browser.close(); server.close();
  console.log(n + ' tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
