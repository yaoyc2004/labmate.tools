/* Page behaviour of the Scratch Assay Analyzer (tools/scratch-assay): example, opening PNG and 16-bit TIFF files
   (pairing from names, ImageJ scale), editing pairs, the brush editor and undo, per-image sensitivity, language,
   exports (CSV, SVG, ZIP), clear, and no horizontal scroll at phone / tablet / desktop widths.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/scratch-page.test.js
   Needs Playwright with Chromium. Serves the repo on a local port. */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const C = require('../tools/scratch-assay/scratch-core.js');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

// a 16-bit little-endian TIFF of a synthetic image, with an ImageJ scale of umpp µm per pixel
function tiff16(g, w, h, umpp) {
  const desc = 'ImageJ=1.54f\nunit=micron\n\0', data = new Uint16Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(g[i] * 200);
  const dataOff = 8, descOff = dataOff + data.byteLength, resOff = descOff + desc.length + (desc.length % 2), ifdOff = resOff + 8;
  const den = 1000000, num = Math.round(den / umpp);
  const tags = [[256, 3, 1, w], [257, 3, 1, h], [258, 3, 1, 16], [259, 3, 1, 1], [262, 3, 1, 1], [270, 2, desc.length, descOff], [273, 4, 1, dataOff], [277, 3, 1, 1], [278, 3, 1, h], [279, 4, 1, data.byteLength], [282, 5, 1, resOff], [283, 5, 1, resOff], [296, 3, 1, 1]];
  const buf = Buffer.alloc(ifdOff + 2 + tags.length * 12 + 4);
  buf.write('II', 0, 'latin1'); buf.writeUInt16LE(42, 2); buf.writeUInt32LE(ifdOff, 4);
  Buffer.from(data.buffer).copy(buf, dataOff); buf.write(desc, descOff, 'latin1');
  buf.writeUInt32LE(num, resOff); buf.writeUInt32LE(den, resOff + 4);
  buf.writeUInt16LE(tags.length, ifdOff);
  tags.forEach((tg, i) => { const o = ifdOff + 2 + i * 12; buf.writeUInt16LE(tg[0], o); buf.writeUInt16LE(tg[1], o + 2); buf.writeUInt32LE(tg[2], o + 4); if (tg[1] === 3 && tg[2] === 1) buf.writeUInt16LE(tg[3], o + 8); else buf.writeUInt32LE(tg[3], o + 8); });
  return buf;
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/tools/scratch-assay/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  await page.goto(URL + '?lang=en');
  const ready = () => page.waitForFunction(() => window.LMT_SA_TEST.ready(), null, { timeout: 90000 });
  const R = () => page.evaluate(() => { const r = window.LMT_SA_TEST.res(); return { groups: Object.fromEntries(Object.entries(r.groups).map(([g, o]) => [g, { n: o.n, rate: o.rate.mean, speed: o.speed.mean, t50: o.t50.mean, tp: o.tp.map((q) => [q.t, q.closure]), p: o.cmpClosure && o.cmpClosure.p }])), wells: Object.fromEntries(Object.entries(r.wells).map(([w, s]) => [w, { pts: s.pts.map((q) => [q.t, q.width, q.closure]), rate: s.rate, flags: s.flags.map((f) => f.code), edited: s.edited }])), unit: r.unit }; });

  await t('example: 24 images, 6 wells, Control closes about twice as fast as Drug X', async () => {
    await page.click('#example'); await ready();
    const r = await R();
    assert.strictEqual(await page.locator('.sa-cell').count(), 24);
    assert.deepStrictEqual(Object.keys(r.wells).sort(), ['Control-1', 'Control-2', 'Control-3', 'DrugX-1', 'DrugX-2', 'DrugX-3']);
    assert.strictEqual(r.groups.Control.n, 3); assert.strictEqual(r.unit, 'µm');
    // designed front speeds 2.1 and 1.0 µm/h (± 12% between wells); the fit is checked to within 15%
    assert(Math.abs(r.groups.Control.speed - 2.1) / 2.1 < 0.15, r.groups.Control.speed);
    assert(Math.abs(r.groups['Drug X'].speed - 1.0) / 1.0 < 0.15, r.groups['Drug X'].speed);
    assert(r.groups['Drug X'].p < 0.05, 'closure at 24 h differs');
    assert(r.groups.Control.t50 < r.groups['Drug X'].t50);
    assert(await page.isVisible('#exampleNote'));
    assert((await page.locator('#chart svg circle').count()) >= 8);
    assert((await page.textContent('#methods')).includes('Welch'));
    assert(!(await page.evaluate(() => localStorage.getItem('labmate.scratch.v1'))), 'the example is not saved');
  });

  await t('every-well chart and width axis', async () => {
    await page.click('#showSeg button[data-v="wells"]'); await page.click('#ySeg button[data-v="width"]');
    assert((await page.locator('#chart svg path').count()) >= 6);
    assert((await page.textContent('#chart')).includes('Mean gap width (µm)'));
    await page.click('#showSeg button[data-v="mean"]'); await page.click('#ySeg button[data-v="closure"]');
  });

  await t('brush: erasing a band across the 0 h gap lowers its area; undo restores it', async () => {
    await page.click('.sa-cell >> nth=0');
    await page.waitForSelector('#editor:not([hidden])');
    const before = (await R()).wells['Control-1'].pts[0][1];
    await page.click('#brushSeg button[data-v="erase"]');
    await page.evaluate(() => { const b = document.getElementById('brushIn'); b.value = '80'; b.dispatchEvent(new Event('input')); });
    await page.waitForTimeout(600); await page.locator('#edCanvas').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
    const box = await page.locator('#edCanvas').boundingBox();
    await page.mouse.move(box.x + 5, box.y + box.height * 0.5); await page.mouse.down();
    for (let x = 5; x < box.width; x += 10) await page.mouse.move(box.x + x, box.y + box.height * 0.5);
    for (let x = box.width - 5; x > 0; x -= 10) await page.mouse.move(box.x + x, box.y + box.height * 0.45);
    await page.mouse.up(); await page.waitForTimeout(100); await ready();
    assert(await page.evaluate(() => !!window.LMT_SA_TEST.imgs().find((m) => m.edit)), 'painted');
    const after = await R();
    assert(after.wells['Control-1'].pts[0][1] < before, `${after.wells['Control-1'].pts[0][1]} < ${before}`);
    assert(after.wells['Control-1'].edited);
    assert.strictEqual(await page.locator('.sa-cell.is-edit').count(), 1);
    await page.click('#edUndo'); await ready();
    assert(Math.abs((await R()).wells['Control-1'].pts[0][1] - before) < 1e-6);
  });

  await t('per-image sensitivity changes only that image', async () => {
    await page.click('#edNext');
    const w0 = (await R()).wells['Control-1'].pts[1][1];
    const other = (await R()).wells['Control-2'].pts[1][1];
    await page.evaluate(() => { const b = document.getElementById('edSens'); b.value = '-10'; b.dispatchEvent(new Event('input')); });
    await page.waitForTimeout(500); await ready();
    const r = await R();
    assert.notStrictEqual(r.wells['Control-1'].pts[1][1], w0);
    assert.strictEqual(r.wells['Control-2'].pts[1][1], other);
    await page.click('#edReset'); await page.waitForTimeout(400); await ready();
    assert(Math.abs((await R()).wells['Control-1'].pts[1][1] - w0) < 1e-6);
    await page.click('#edClose');
  });

  await t('exports: images / wells / groups CSV, SVG and the overlay ZIP', async () => {
    const dl = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]); return fs.readFileSync(await d.path()); };
    const img = (await dl('csvImages')).toString('utf8').trim().split(/\r\n/);
    assert.strictEqual(img.length, 25); assert(img[0].includes('closure_pct'));
    const wl = (await dl('csvWells')).toString('utf8').trim().split(/\r\n/); assert.strictEqual(wl.length, 7);
    const gr = (await dl('csvGroups')).toString('utf8'); assert(gr.includes('Drug X') && gr.includes('rate_p_welch'));
    const svg = (await dl('svg')).toString('utf8'); assert(svg.startsWith('<svg') && svg.includes('Wound closure'));
    const zip = await dl('zip');
    assert.strictEqual(zip.readUInt32LE(0), 0x04034b50);
    const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.strictEqual(zip.readUInt16LE(eocd + 10), 25, '24 overlays + measurements.csv');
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

  // files: PNG (made in the page from synthetic images) and 16-bit TIFF with an ImageJ scale
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-'));
  await t('opening files: names pair into wells and times, TIFF scale is read, the example is replaced', async () => {
    const files = [];
    for (const [well, g0, i] of [['siCtrl-1', 260, 0], ['siCtrl-2', 250, 1], ['siKD-1', 255, 2], ['siKD-2', 262, 3]]) {
      for (const [tt, k] of [[0, 0], [24, 1]]) {
        const s = C.synth({ w: 400, h: 300, gap: Math.max(0, g0 - (well.includes('KD') ? 40 : 120) * k), seed: 50 + i * 3 + k, cell: 8 });
        const name = `${well}_${tt}h` + (i === 0 ? '.tif' : '.png');
        if (i === 0) fs.writeFileSync(path.join(dir, name), tiff16(s.g, s.w, s.h, 1.3));
        else {
          const b64 = await page.evaluate(([g, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), id = x.createImageData(w, h); for (let i = 0; i < g.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = g[i]; id.data[i * 4 + 3] = 255; } x.putImageData(id, 0, 0); return c.toDataURL('image/png').split(',')[1]; }, [Array.from(s.g, (v) => Math.round(v)), s.w, s.h]);
          fs.writeFileSync(path.join(dir, name), Buffer.from(b64, 'base64'));
        }
        files.push(path.join(dir, name));
      }
    }
    await page.evaluate(() => localStorage.removeItem('labmate.scratch.v1'));
    await page.setInputFiles('#fileIn', files);
    await page.waitForFunction(() => window.LMT_SA_TEST.imgs().length === 8, null, { timeout: 15000 }).catch(async (e) => { console.log('loadMsg:', await page.textContent('#loadMsg'), await page.evaluate(() => window.LMT_SA_TEST.imgs().map((m) => m.name))); throw e; });
    await ready();
    assert(await page.isHidden('#exampleNote'));
    const st = await page.evaluate(() => window.LMT_SA_TEST.state());
    assert.strictEqual(+st.umpp, 1.3); assert(/ImageJ/.test(st.umppSrc));
    assert((await page.textContent('#calInfo')).includes('ImageJ'));
    const r = await R();
    assert.deepStrictEqual(Object.keys(r.groups).sort(), ['siCtrl', 'siKD']);
    assert(r.groups.siCtrl.tp[1][1] > r.groups.siKD.tp[1][1], 'control closes more');
    assert.strictEqual(await page.locator('#wellRows tr').count(), 4);
  });

  await t('editing a pair: a wrong time moves the image, a group name merges wells', async () => {
    await page.click('#imgBox summary');
    const row = page.locator('#imgRows tr').filter({ hasText: 'siKD-2_24h.png' });
    await row.locator('input[data-f="t"]').fill('30'); await row.locator('input[data-f="t"]').dispatchEvent('change');
    await ready();
    let r = await R();
    assert.deepStrictEqual(r.wells['siKD-2'].pts.map((p) => p[0]), [0, 30]);
    const g = page.locator('#wellRows input[data-well="siKD-2"]');
    await g.fill('other'); await g.dispatchEvent('change');
    r = await R();
    assert.deepStrictEqual(Object.keys(r.groups).sort(), ['other', 'siCtrl', 'siKD']);
    assert.strictEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('labmate.scratch.v1')).groups))['siKD-2'], 'other');
  });

  await t('µm per pixel typed by hand converts widths', async () => {
    const w1 = (await R()).wells['siCtrl-1'].pts[0][1];
    await page.fill('#umppIn', '2.6'); await page.dispatchEvent('#umppIn', 'input');
    const w2 = (await R()).wells['siCtrl-1'].pts[0][1];
    assert(Math.abs(w2 / w1 - 2) < 1e-6, w2 / w1);
  });

  await t('no horizontal scroll at 390, 834 and 1440 px', async () => {
    for (const w of [390, 834, 1440]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(over <= 0, `${w}px: ${over}px too wide`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await t('CLEAR empties the page and the saved settings', async () => {
    await page.click('#clear');
    assert.strictEqual(await page.evaluate(() => window.LMT_SA_TEST.imgs().length), 0);
    assert(await page.evaluate(() => document.body.classList.contains('el-empty')));
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('labmate.scratch.v1')), null);
  });

  assert.deepStrictEqual(errors, [], 'page errors');
  console.log(`\n${n} tests passed`);
  await browser.close(); server.close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
