/* Page behaviour of 9.3 Tumor Growth Study Tracker (tools/tumor-growth): first visit on the example, recording on a
   phone (volume, flags, Enter flow, NEXT, endpoint button), animals and groups, endpoints, randomize + apply,
   results (curves, TGI, watch list, KM, exports, methods), JSON file and QR transfer between two devices with the
   newest edit winning, a real QR code decoded back, the offline copy, no horizontal scroll, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/tumor-page.test.js
   Needs Playwright with Chromium. */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const today = () => { const d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/tools/tumor-growth/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const device = async (w, h) => {
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: w, height: h }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
    return { ctx, page };
  };
  const save = async (page, btn) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(btn)]); const f = path.join(os.tmpdir(), d.suggestedFilename()); await d.saveAs(f); return f; };
  const mergeSays = (page, re) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById('mergeBox').textContent), re.source, { timeout: 5000 }).then(() => page.textContent('#mergeBox'));
  const S = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('labmate.tumor.v1')));

  const { ctx: phoneCtx, page: phone } = await device(390, 844);
  await phone.goto(URL);

  await t('first visit on a phone: the example study, RECORD tab, today unmeasured', async () => {
    const s = await S(phone);
    assert.strictEqual(s.cur, 'EXAMPLE1');
    assert(!(await phone.isHidden('#paneRecord')) && await phone.isHidden('#paneResults'));
    assert(!(await phone.isHidden('#exampleNote')));
    assert.match(await phone.textContent('#recSum'), /^DAY 22 · 0 OF 2\d MEASURED$/);
    assert.strictEqual(await phone.inputValue('#recDate'), today());
    assert.strictEqual(await phone.getAttribute('#inL', 'inputmode'), 'decimal');
  });

  await t('record: L, W, weight → 513 mm³, saved as you type, ✓ in the list, Enter walks the boxes', async () => {
    const tag = await phone.inputValue('#recTag');
    await phone.click('#inL'); await phone.keyboard.type('12.4'); await phone.keyboard.press('Enter');
    assert.strictEqual(await phone.evaluate(() => document.activeElement.id), 'inW');
    await phone.keyboard.type('9.1'); await phone.keyboard.press('Enter');
    assert.strictEqual(await phone.evaluate(() => document.activeElement.id), 'inBW');
    await phone.keyboard.type('21.6');
    assert.match(await phone.textContent('#recOut'), /513 mm³/);
    assert.match(await phone.textContent('#recOut'), /21\.6 g · [+−]\d+\.\d% vs baseline/);
    const m = (await S(phone)).studies.EXAMPLE1.meas[tag + '|' + today()];
    assert.deepStrictEqual([m.l, m.w, m.bw], [12.4, 9.1, 21.6]);
    assert.match(await phone.$eval('#recTag', (s) => s.options[s.selectedIndex].textContent), /^✓ /);
    await phone.keyboard.press('Enter');                                   // last box → next animal not yet measured
    const next = await phone.inputValue('#recTag');
    assert.notStrictEqual(next, tag);
    assert.strictEqual(await phone.evaluate(() => document.activeElement.id), 'inL');
    assert.strictEqual(await phone.inputValue('#inL'), '');
    assert.match(await phone.textContent('#recSum'), / 1 OF /);
    assert.match(await phone.textContent('#dayTable'), new RegExp(tag + '.*12\\.4 × 9\\.1\\s*513'));
  });

  await t('endpoint: a big tumor turns red, MARK ENDPOINT ends the mouse; PUT BACK undoes it', async () => {
    const tag = await phone.inputValue('#recTag');
    await phone.fill('#inL', '17'); await phone.fill('#inW', '14');           // 1666 mm³
    assert.match(await phone.textContent('#recOut'), /ENDPOINT Tumor 1666 mm³ ≥ 1500/);
    await phone.click('#endBtn');
    let a = (await S(phone)).studies.EXAMPLE1.animals[tag];
    assert.deepStrictEqual([a.status, a.endDate, a.endWhy], ['end', today(), 'VOL']);
    assert.match(await phone.textContent('#endRow'), /Endpoint \(euthanized\) on/);
    await phone.click('#unendBtn');
    a = (await S(phone)).studies.EXAMPLE1.animals[tag];
    assert.strictEqual(a.status, 'on');
    // clearing every box removes the record
    await phone.fill('#inL', ''); await phone.fill('#inW', '');
    assert((await S(phone)).studies.EXAMPLE1.meas[tag + '|' + today()].del);
  });

  await t('no palpable tumor records 0 and locks the calipers; amber for a mouse losing weight', async () => {
    await phone.check('#inZero');
    assert(await phone.isDisabled('#inL'));
    assert.match(await phone.textContent('#recOut'), /0 mm³ no palpable tumor/);
    await phone.uncheck('#inZero');
    await phone.selectOption('#recTag', 'M10');
    await phone.fill('#recDate', '2026-12-12'); await phone.dispatchEvent('#recDate', 'change');
    const d = await phone.evaluate(() => window.LMT_TG_TEST.cur().meas['M10|' + window.LMT_TG_TEST.T.addDays(window.LMT_TG_TEST.cur().d0, 21)]);
    if (d) {   // the example's last day is yesterday; go there
      await phone.fill('#recDate', d.date); await phone.dispatchEvent('#recDate', 'change');
      assert.match(await phone.textContent('#recOut'), /WATCH Weight loss 1\d\.\d%/);
    }
    await phone.fill('#recDate', today()); await phone.dispatchEvent('#recDate', 'change');
  });

  await t('no horizontal scroll at 390 px on every tab', async () => {
    for (const tab of ['record', 'animals', 'randomize', 'results', 'sync']) {
      await phone.click(`#tabs [data-tab=${tab}]`);
      await phone.waitForTimeout(150);
      assert.strictEqual(await phone.evaluate(() => document.documentElement.scrollWidth), 390, tab);
    }
    await phone.click('#tabs [data-tab=record]');
  });

  const { ctx: deskCtx, page: desk } = await device(1440, 900);
  await desk.goto(URL);

  await t('desktop opens on RESULTS: curves, TGI (Drug A 30 mg/kg ≈ 87%), watch list, KM, methods', async () => {
    assert(!(await desk.isHidden('#paneResults')));
    assert.strictEqual(await desk.$$eval('#chart svg path[stroke-width="2"]', (p) => p.length), 4);
    assert.match(await desk.textContent('#tgiSum'), /DAY 21 VS VEHICLE/);
    const rows = await desk.$$eval('#tgiTable tbody tr', (r) => r.map((x) => x.textContent));
    assert.match(rows[2], /Drug A 30 mg\/kg\s*8\s*348 ± 33\.5\s*\+201\s*87\.0\s*20\.5\s*16\.4\s*0\.0008/);
    assert.match(await desk.textContent('#tgiNote'), /Only 4 of 8 control animals/);
    assert.match(await desk.textContent('#watchTable'), /M24.*Vehicle/);
    assert.match(await desk.textContent('#kmTable'), /Vehicle\s*8\s*7\s*day 17\s*control/);
    assert.match(await desk.textContent('#methods'), /seed 4242\).*20% body weight loss from baseline.*TGI = \(1 − ΔT\/ΔC\)/);
    await desk.click('#tgiDay'); await desk.selectOption('#tgiDay', '14');
    assert.match(await desk.textContent('#tgiSum'), /DAY 14/);
  });

  await t('results views: relative volume, body weight, each animal, log scale; hover shows a tooltip', async () => {
    await desk.click('#metricSeg button[data-v=rtv]');
    assert.match(await desk.textContent('#chart'), /Relative tumor volume/);
    await desk.click('#metricSeg button[data-v=bwPct]');
    assert.match(await desk.textContent('#chart'), /−20%/);
    assert(await desk.isDisabled('#logY'));
    await desk.click('#metricSeg button[data-v=v]');
    await desk.click('#viewSeg button[data-v=each]');
    assert(await desk.$$eval('#chart svg path[stroke-width="1.3"]', (p) => p.length) >= 32);
    assert(await desk.isHidden('#errSeg'));
    await desk.click('#viewSeg button[data-v=mean]');
    await desk.check('#logY');
    assert.match(await desk.textContent('#chart'), /1,000/);
    await desk.uncheck('#logY');
    const box = await desk.$('#chart svg');
    const bb = await box.boundingBox();
    await desk.mouse.move(bb.x + bb.width - 30, bb.y + bb.height / 2);
    assert.match(await desk.textContent('#chart .tg-tip'), /Day 21.*Vehicle: 1,695 mm³ ± 96\.0 \(n = 4\)/);
  });

  await t('exports: long and wide CSV, SVG chart with legend, methods copy', async () => {
    const long = fs.readFileSync(await save(desk, '#csvLong'), 'utf8').split('\r\n');
    assert.strictEqual(long[0], 'study,tag,cage,sex,group,status,date,day,length_mm,width_mm,height_mm,volume_mm3,body_weight_g,weight_change_pct,no_tumor,ulcerated,note,modified');
    assert(long.length > 250);
    const wide = fs.readFileSync(await save(desk, '#csvWide'), 'utf8');
    assert.match(wide, /^tag,group,day -7/);
    const svg = fs.readFileSync(await save(desk, '#svgOut'), 'utf8');
    assert.match(svg, /^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /Drug B 5 mg\/kg<\/text><\/svg>$/);
    await desk.click('#copyMethods');
    assert.match(await desk.evaluate(() => navigator.clipboard.readText()), /Kaplan–Meier/);
  });

  await t('new study: name, animals as a range, groups, control; endpoints highlighted when changed', async () => {
    await desk.click('#newStudy');
    assert(!(await desk.isHidden('#paneAnimals')));
    await desk.fill('#stName', 'CT26 study');
    await desk.fill('#rgFrom', '1'); await desk.fill('#rgTo', '12'); await desk.fill('#rgCage', '4');
    await desk.click('#rgAdd');
    assert.match(await desk.textContent('#animalSum'), /12 ANIMALS · 12 ON STUDY/);
    const tags = await desk.$$eval('#animalTable tbody tr', (r) => r.map((x) => x.getAttribute('data-a')));
    assert.deepStrictEqual(tags.slice(0, 3), ['M01', 'M02', 'M03']);
    assert.strictEqual(await desk.inputValue('#animalTable tr[data-a=M05] [data-f=cage]'), 'C2');
    await desk.click('#groupAdd'); await desk.click('#groupAdd');
    assert.match(await desk.textContent('#groupSum'), /2 GROUPS · CONTROL: VEHICLE/);
    await desk.fill('#th_volMax', '2000'); await desk.dispatchEvent('#th_volMax', 'change');
    assert(await desk.$eval('#th_volMax', (e) => e.classList.contains('tg-changed')));
    assert.match(await desk.textContent('#thChanged'), /1 changed/);
    await desk.click('#thReset');
    assert.strictEqual(await desk.inputValue('#th_volMax'), '1500');
    await desk.click('#paneAnimals .tg-paste summary');
    await desk.fill('#pasteList', 'X9\tC9\tm\tAnti-PD-1'); await desk.click('#pasteAdd');
    assert.match(await desk.textContent('#groupSum'), /3 GROUPS/);
    assert.strictEqual(await desk.inputValue('#animalTable tr[data-a=X9] [data-f=sex]'), 'M');
  });

  await t('CSV import into the new study, then RANDOMIZE (seed, range, balance) and APPLY', async () => {
    const lines = ['tag,date,length,width,weight'];
    for (let i = 1; i <= 12; i++) lines.push(`M${('0' + i).slice(-2)},2026-12-01,${(6 + (i % 5) * 0.7).toFixed(1)},${(5 + (i % 4) * 0.5).toFixed(1)},${(19 + (i % 3)).toFixed(1)}`);
    await desk.evaluate((txt) => window.LMT_TG_TEST.importText(txt, 'day1.csv'), lines.join('\n'));
    assert.match(await desk.textContent('#mergeBox'), /Merged from day1\.csv\. Measurements: 12 added/);
    await desk.click('#tabs [data-tab=randomize]');
    assert.match(await desk.textContent('#rzStrip'), /12 tumors measured on this day · 12 eligible/);
    await desk.fill('#rzSeed', '7');
    const gi = desk.locator('#rzGroups input');
    await gi.nth(2).fill('0'); await gi.nth(2).dispatchEvent('change');   // the third group (Anti-PD-1) gets none
    await gi.nth(0).fill('5'); await gi.nth(0).dispatchEvent('change');
    await gi.nth(1).fill('5'); await gi.nth(1).dispatchEvent('change');
    await desk.click('#rzGo');
    assert.match(await desk.textContent('#rzOut'), /One-way ANOVA across groups: volume p = 0\.9\d\d/);
    assert.match(await desk.textContent('#rzOut'), /Mark the 2 animals left out as excluded/);
    const first = await desk.evaluate(() => JSON.stringify(window.LMT_TG_TEST.mem.rz.assign));
    await desk.click('#rzGo');
    assert.strictEqual(await desk.evaluate(() => JSON.stringify(window.LMT_TG_TEST.mem.rz.assign)), first);   // same seed, same groups
    await desk.click('#rzApply');
    const st = await desk.evaluate(() => window.LMT_TG_TEST.cur());
    assert.strictEqual(st.d0, '2026-12-01');
    assert.strictEqual(Object.values(st.animals).filter((a) => a.group && a.status === 'on' && a.tag[0] === 'M').length, 10);
    assert.strictEqual(Object.values(st.animals).filter((a) => a.status === 'out').length, 2);
    assert.deepStrictEqual([st.rz.seed, st.rz.n, st.rz.k], [7, 10, 2]);
  });

  await t('phone → desk by file: the example merges into the desk copy, newest edit wins per measurement', async () => {
    // the phone records today's M05; the desk edits yesterday's M05 later; both survive the merge
    await phone.selectOption('#recTag', 'M05');
    await phone.fill('#inL', '10'); await phone.fill('#inW', '8'); await phone.fill('#inBW', '20');
    await desk.selectOption('#study', 'EXAMPLE1');
    const y = await desk.evaluate(() => { const T = window.LMT_TG_TEST.T, st = window.LMT_TG_TEST.cur(); return T.dates(st).slice(-1)[0]; });
    await desk.evaluate((d) => { const st = window.LMT_TG_TEST.cur(); const m = st.meas['M05|' + d]; m.note = 'edited on desk'; m.mt = Date.now() + 1000; localStorage.setItem('labmate.tumor.v1', JSON.stringify(window.LMT_TG_TEST.state)); }, y);
    await phone.click('#tabs [data-tab=sync]');
    const f = await save(phone, '#saveJson');
    assert.match(path.basename(f), /^tumor-study-example-hct116-xenograft-\d{4}-\d{2}-\d{2}\.json$/);
    await desk.click('#tabs [data-tab=sync]');
    await desk.setInputFiles('#fileIn', f);
    assert.match(await mergeSays(desk, /Merged from tumor-study/), /Measurements: 2 added, 0 updated, 1 kept as they were here/);
    const st = await desk.evaluate(() => window.LMT_TG_TEST.cur());
    assert.strictEqual(st.meas['M05|' + today()].l, 10);
    assert.strictEqual(st.meas['M05|' + y].note, 'edited on desk');
  });

  await t('QR: today\'s changes fit one code that decodes back; a whole study cycles through several and merges', async () => {
    await phone.click('#tabs [data-tab=record]');
    await phone.fill('#inNote', 'scanned');   // change today's M05 again on the phone
    await phone.click('#tabs [data-tab=sync]');
    await phone.click('#scopeSeg button[data-v=day]');
    await phone.click('#qrShow');
    await phone.waitForSelector('#qrImg svg');
    assert.match(await phone.textContent('#qrPart'), /^ONE CODE/);
    // render the QR on a canvas and decode it with the page's own jsQR
    const decoded = await phone.evaluate(async () => {
      const svg = document.querySelector('#qrImg svg').outerHTML.replace('<svg ', '<svg width="600" height="600" ');
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await img.decode();
      const c = document.createElement('canvas'); c.width = 600; c.height = 600;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 600); g.drawImage(img, 0, 0, 600, 600);
      const d = g.getImageData(0, 0, 600, 600), r = window.jsQR(d.data, 600, 600);
      return r && r.data;
    });
    assert.match(decoded, /^TG1\/[0-9A-Z]{4}\/1\/1\/Z/);
    assert(await desk.evaluate((txt) => window.LMT_TG_TEST.onScanText(txt), decoded));
    await desk.waitForSelector('#mergeBox .tg-ok');
    assert.match(await desk.textContent('#mergeBox'), /Merged from QR code\. Measurements: 0 added, 1 updated/);
    assert.strictEqual(await desk.evaluate((d) => window.LMT_TG_TEST.cur().meas['M05|' + d].note, today()), 'scanned');
    // whole study: several frames, fed out of order
    await phone.click('#scopeSeg button[data-v=all]');
    await phone.waitForTimeout(400);
    assert.match(await phone.textContent('#qrPart'), /^CODE \d OF \d/);
    const frames = await phone.evaluate(() => window.LMT_TG_TEST.mem.qr.frames);
    assert(frames.length >= 4 && frames.length <= 10);
    const res = [];
    for (const fr of frames.slice().reverse()) res.push(await desk.evaluate((x) => window.LMT_TG_TEST.onScanText(x), fr));
    assert.deepStrictEqual(res.slice(0, -1).every((x) => !x), true); assert.strictEqual(res[res.length - 1], true);
    await desk.waitForFunction(() => /Merged from QR code\. Measurements: 0 added, 0 updated/.test(document.getElementById('mergeBox').textContent));
    await phone.click('#qrStop');
    assert(await phone.isHidden('#qrBox'));
  });

  await t('a study the other device does not have: ADD AS A STUDY, and later transfers merge straight in', async () => {
    const { ctx: c3, page: p3 } = await device(1280, 900);
    await p3.goto(URL);
    await p3.click('#newStudy'); await p3.fill('#stName', 'Other lab study'); await p3.fill('#rgTo', '3'); await p3.click('#rgAdd');
    await p3.evaluate(() => { const T = window.LMT_TG_TEST.T, st = window.LMT_TG_TEST.cur(); st.meas[T.key('M1', '2026-12-10')] = { tag: 'M1', date: '2026-12-10', l: 5, w: 4, bw: 20, mt: Date.now() }; localStorage.setItem('labmate.tumor.v1', JSON.stringify(window.LMT_TG_TEST.state)); });
    await p3.click('#tabs [data-tab=sync]');
    const f = await save(p3, '#saveJson');
    await desk.setInputFiles('#fileIn', f);
    assert.match(await mergeSays(desk, /is not on this device/), /“Other lab study” from tumor-study-other-lab-study-.*is not on this device yet \(3 animals, 1 measurements\)/);
    await desk.click('#mAdd');
    assert.strictEqual(await desk.$eval('#study', (s) => s.options[s.selectedIndex].textContent), 'Other lab study');
    await desk.setInputFiles('#fileIn', f);                    // the second time it merges straight in
    assert.match(await mergeSays(desk, /Merged from tumor-study-other/), /Measurements: 0 added, 0 updated/);
    await c3.close();
  });

  await t('the page keeps an offline copy: reload with the network off still opens and saves', async () => {
    const { ctx: c4, page: p4 } = await device(390, 844);
    await p4.goto(URL);
    await p4.waitForFunction(() => /WORKS OFFLINE/.test(document.getElementById('offline').textContent), null, { timeout: 8000 });
    await p4.waitForTimeout(1500);   // let the worker finish caching what the page loaded
    await c4.setOffline(true);
    await p4.reload();
    assert(await p4.isVisible('#recTag'));
    assert.match(await p4.textContent('#offline'), /OFFLINE · SAVING ON THIS DEVICE/);
    await p4.fill('#inL', '7'); await p4.fill('#inW', '6');
    assert.match(await p4.textContent('#recOut'), /126 mm³/);
    assert.strictEqual(await p4.evaluate(() => typeof window.jsQR), 'function');
    await c4.setOffline(false);
    await c4.close();
  });

  await t('no horizontal scroll at 834 and 1440 px; delete study asks twice', async () => {
    for (const w of [834, 1440]) {
      await desk.setViewportSize({ width: w, height: 900 });
      for (const tab of ['record', 'animals', 'randomize', 'results', 'sync']) {
        await desk.click(`#tabs [data-tab=${tab}]`);
        await desk.waitForTimeout(120);
        assert.strictEqual(await desk.evaluate(() => document.documentElement.scrollWidth), w, w + ' ' + tab);
      }
    }
    const before = Object.keys((await S(desk)).studies).length;
    await desk.click('#delStudy');
    assert.match(await desk.textContent('#delStudy'), /TAP AGAIN/);
    assert.strictEqual(Object.keys((await S(desk)).studies).length, before);
    await desk.click('#delStudy');
    assert.strictEqual(Object.keys((await S(desk)).studies).length, before - 1);
  });

  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });
  await phoneCtx.close(); await deskCtx.close();
  await browser.close(); server.close();
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
