/* Page behaviour of 9.2 Mouse Breeding & Cohort Planner (tools/breeding-planner): first visit, templates, groups,
   overlap and impossible-group messages, strain and set-up, adding a generation, dates, downloads, share link,
   saved record, print sheets, phone width, no JS errors.
   Run from the repo root:  NODE_PATH=$(npm root -g) node tests/breeding-page.test.js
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

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/tools/breeding-planner/`;
  const browser = await chromium.launch();
  let n = 0;
  const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
  const errors = [];
  const ctx = await browser.newContext({ locale: 'en-US', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
  const S = () => page.evaluate(() => { const X = window.LMT_BP_TEST; return { dams: X.res.map((r) => r.dams), conf: X.res.map((r) => [r.byConf[0.8], r.byConf[0.9], r.byConf[0.95]]), codes: X.warn.map((w) => w.code), st: X.st, need: X.res[0].targets.map((t) => t.need) }; });
  const save = async (btn) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(btn)]); const f = path.join(os.tmpdir(), d.suggestedFilename()); await d.saveAs(f); return f; };

  await page.goto(URL);
  await t('first visit: Cre × flox, two generations, groups and offspring table, timeline', async () => {
    const s = await S();
    assert.strictEqual(s.st.gens.length, 2);
    assert.deepStrictEqual(s.conf[1], [13, 14, 16]); // 10 + 10 from fl/fl × Cre+ fl/+, both 1 in 4
    assert.deepStrictEqual(s.need, [14]);              // 14 G2 fathers to breed in G1
    assert.strictEqual(s.dams[0], 17);
    assert.match(await page.textContent('#offs1'), /Cre\+; fl\/fl\s*Knock-out/);
    assert.match(await page.textContent('#auto0'), /14 Cre\+; fl\/\+ ♂/);
    assert.match(await page.textContent('#sumLine'), /G1 17 PAIRS · G2 14 PAIRS · 90% · PAIR G1 BY/);
    assert.match(await page.textContent('#plan'), /Dividing by the averages gives 9 dams, which yields enough mice only 41%/);
    assert.match(await page.textContent('#timeline'), /G2 · pair.*G2 · litters born.*Experiment starts/s);
    assert(s.codes.includes('OVERALL') && s.codes.includes('UNLINKED'));
    assert(!(await page.isHidden('#exampleNote')));
  });

  await t('confidence and trios change the cages; trios halve the fathers bred in G1', async () => {
    await page.click('#confSeg button[data-v="0.95"]');
    assert.deepStrictEqual((await S()).dams, [21, 16]);
    await page.click('#confSeg button[data-v="0.9"]');
    await page.click('#setupSeg button[data-v="trio"]');
    const s = await S();
    assert.deepStrictEqual(s.need, [7]);
    assert.match(await page.textContent('#plan'), /Cages \(trios\)\s*\d+\s*7\s*8/);
    await page.click('#setupSeg button[data-v="pair"]');
  });

  await t('fathers on hand are subtracted from what G1 breeds', async () => {
    await page.fill('[data-have="sire"]', '4');
    assert.match(await page.textContent('#auto0'), /14 Cre\+; fl\/\+ ♂ − 4 you have = 10 to breed/);
    await page.fill('[data-have="sire"]', '0');
  });

  await t('a male-only group needs more dams; overlapping groups are refused', async () => {
    await page.selectOption('.bp-sex[data-tk="0"]', 'm');
    await page.selectOption('.bp-sex[data-tk="1"]', 'm');
    let s = await S();
    assert(s.dams[1] > 14);
    await page.selectOption('.bp-tgt[data-tk="1"][data-i="0"]', 'any'); // Cre any; fl/fl ♂ overlaps Cre+ fl/fl ♂
    s = await S();
    assert(s.codes.includes('OVERLAP'));
    assert.strictEqual(s.dams[1], null);
    assert.match(await page.textContent('#warnings'), /“Knock-out” and “Littermate control” overlap: 12.5% of pups/);
    await page.selectOption('.bp-tgt[data-tk="1"][data-i="0"]', '0');
    await page.selectOption('.bp-sex[data-tk="0"]', 'any');
    await page.selectOption('.bp-sex[data-tk="1"]', 'any');
    assert.deepStrictEqual((await S()).dams, [17, 14]);
  });

  await t('a group no pup can be is named; Cre+ × Cre+ warns about hemizygous vs homozygous', async () => {
    await page.selectOption('.bp-tgt[data-tk="1"][data-i="1"]', '0'); // Cre− +/+ from a fl/fl mother: impossible
    assert((await S()).codes.includes("CAN'T GET"));
    await page.selectOption('.bp-tgt[data-tk="1"][data-i="1"]', '2');
    await page.selectOption('.bp-code[data-g="1"][data-w="dam"][data-i="0"]', '1');
    assert((await S()).codes.includes('TG × TG'));
    await page.selectOption('.bp-code[data-g="1"][data-w="dam"][data-i="0"]', '0');
  });

  await t('strain: picking FVB/NJ fills its numbers; an edited value is marked and RESET puts it back', async () => {
    await page.selectOption('#strain', 'fvb');
    assert.strictEqual(await page.inputValue('#pBorn'), '7.4');
    assert.match(await page.textContent('#strainSrc'), /7\.3 weaned per litter, wean:born 0\.98/);
    await page.fill('#pFert', '60');
    const s = await S();
    assert.strictEqual(s.st.strain, 'fvb');
    assert.strictEqual(s.st.P.fert, 60);
    assert(await page.$eval('#pFert', (e) => e.classList.contains('is-changed')));
    assert(!(await page.$eval('#pBorn', (e) => e.classList.contains('is-changed'))));
    assert.match(await page.textContent('#bChanged'), /1 CHANGED FROM THE DEFAULTS/);
    assert.match(await page.textContent('#strainSrc'), /Edited here: productive matings 85% → 60%/);
    await page.click('#bReset');
    assert.strictEqual(await page.inputValue('#pFert'), '85');
    assert.strictEqual(await page.textContent('#bChanged'), '');
    await page.selectOption('#strain', 'b6j');
    assert.deepStrictEqual((await S()).dams, [17, 14]);
  });

  await t('other confidence, cages per bred male and weaning cage size are adjustable', async () => {
    await page.fill('#confIn', '85');
    let s = await S();
    assert.strictEqual(s.st.conf, 0.85);
    assert.match(await page.textContent('#plan'), /85%/);
    assert(await page.$eval('#confIn', (e) => e.classList.contains('is-changed')));
    await page.click('#confSeg button[data-v="0.9"]');
    assert.strictEqual(await page.inputValue('#confIn'), '');
    await page.fill('#pReuse', '2');
    assert.deepStrictEqual((await S()).need, [7]);
    await page.fill('#pPerCage', '4');
    assert.match(await page.textContent('#plan'), /up to 4 per cage/);
    assert.match(await page.textContent('#bChanged'), /2 CHANGED/);
    await page.click('#bReset');
    s = await S();
    assert.deepStrictEqual([s.st.P.reuse, s.st.P.perCage, s.st.conf, s.need[0]], [1, 5, 0.9, 14]);
  });

  await t('templates: het × het (one generation), triple cross, Cre × reporter', async () => {
    await page.click('#tplSeg button[data-v="hethet"]');
    let s = await S();
    assert.strictEqual(s.st.gens.length, 1);
    assert.deepStrictEqual(s.conf[0], [13, 14, 16]);
    assert.match(await page.textContent('#offs0'), /\+\/−.*50%/s);
    await page.click('#tplSeg button[data-v="triple"]');
    s = await S();
    assert.strictEqual(s.st.loci.length, 3);
    assert.match(await page.textContent('#auto0'), /Cre\+; fl\/\+; Ai14\/\+ ♂/);
    await page.click('#tplSeg button[data-v="crerep"]');
    assert.strictEqual((await S()).st.gens.length, 1);
  });

  await t('+ GENERATION BEFORE adds a G1 that breeds the father; REMOVE takes it out', async () => {
    await page.click('#genAdd');
    let s = await S();
    assert.strictEqual(s.st.gens.length, 2);
    assert.strictEqual(s.st.gens[1].sireSrc, 'bred');
    assert(s.need[0] > 0);
    await page.click('[data-genrm="0"]');
    s = await S();
    assert.strictEqual(s.st.gens.length, 1);
    assert.strictEqual(s.st.gens[0].sireSrc, 'stock');
  });

  await t('loci: add, rename and make X-linked; offspring labels follow', async () => {
    await page.click('#tplSeg button[data-v="hethet"]');
    await page.click('#locusAdd');
    await page.selectOption('.bp-kind[data-i="1"]', 'x');
    await page.fill('[data-f="allele"][data-i="1"]', 'Mecp2');
    await page.selectOption('.bp-code[data-g="0"][data-w="dam"][data-i="1"]', '1');
    assert.match(await page.textContent('#offs0'), /Mecp2\/Y/);
    await page.click('[data-rm="1"]');
    assert.strictEqual((await S()).st.loci.length, 1);
  });

  await t('dates: a past pairing day says how late; a narrow age window warns', async () => {
    await page.click('#tplSeg button[data-v="creflox"]');
    const soon = await page.evaluate(() => { const d = new Date(Date.now() + 60 * 86400000); return d.toISOString().slice(0, 10); });
    await page.fill('#tStart', soon);
    assert((await S()).codes.includes('TOO LATE'));
    assert.match(await page.textContent('#warnings'), /Pairing today, the earliest start is/);
    const later = await page.evaluate(() => new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10));
    await page.fill('#tStart', later);
    await page.fill('#tAgeMax', '8.5');
    assert((await S()).codes.includes('AGE WINDOW'));
    await page.fill('#tAgeMax', '10');
    assert(!(await S()).codes.includes('AGE WINDOW'));
    await page.fill('#tWean', '28');
    assert(await page.$eval('#tWean', (e) => e.classList.contains('is-changed')));
    assert.match(await page.textContent('#tChanged'), /1 CHANGED FROM THE DEFAULTS/);
    await page.click('#tReset');
    assert.strictEqual(await page.inputValue('#tWean'), '21');
    assert.strictEqual(await page.inputValue('#tStart'), later);
  });

  await t('CSV, copy and the saved record (re-opened, same plan)', async () => {
    const csv = fs.readFileSync(await save('#csv'), 'utf8');
    assert.match(csv, /^section,generation,item,value,detail/);
    assert.match(csv, /cages,G2,dams at 90%,14,14 cages, 14 males|cages,G2,dams at 90%,14,"14 cages, 14 males"/);
    assert.match(csv, /date,G2,G2 · pair,\d{4}-\d\d-\d\d/);
    await page.click('#copy');
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(clip, /G2: Cre−; fl\/fl ♀ × Cre\+; fl\/\+ ♂\n  14 dams, 14 cages, 14 males/);
    const rec = await save('#json');
    await page.click('#tplSeg button[data-v="hethet"]');
    await page.setInputFiles('#jsonIn', rec);
    await page.waitForFunction(() => window.LMT_BP_TEST.st.gens.length === 2);
    assert.deepStrictEqual((await S()).dams, [17, 14]);
  });

  await t('share link rebuilds the plan in a fresh browser', async () => {
    await page.fill('#pBorn', '5');
    const link = await page.evaluate(() => window.LMT_BP_SHEETS.link());
    const want = (await S()).dams;
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.route((u) => !u.href.startsWith('http://localhost'), (r) => r.abort());
    await p2.goto(link);
    assert.deepStrictEqual(await p2.evaluate(() => window.LMT_BP_TEST.res.map((r) => r.dams)), want);
    assert.match(await p2.textContent('#exampleNote'), /shared link/);
    await ctx2.close();
    await page.selectOption('#strain', 'b6j');
  });

  await t('print: plan sheet and one cage card per breeding cage', async () => {
    await page.fill('#fProject', 'Gene-cKO');
    await page.fill('#fFirst', '101');
    const cards = await page.evaluate(() => window.LMT_BP_SHEETS.cards());
    assert.strictEqual(cards, 17 + 14);
    assert.match(await page.textContent('#sheet'), /CAGE 101.*G1 · PAIR · 1 OF 17/s);
    assert.match(await page.textContent('#sheet'), /CAGE 131/);
    await page.emulateMedia({ media: 'print' });
    assert(await page.isVisible('#sheet'));
    assert(await page.isHidden('#gens'));
    await page.evaluate(() => window.LMT_BP_SHEETS.plan());
    assert.match(await page.textContent('#sheet'), /BREEDING PLAN.*Gene-cKO.*Experiment starts/s);
    await page.emulateMedia({ media: 'screen' });
  });

  await t('no horizontal scroll at 1440 / 834 / 390 px', async () => {
    for (const w of [1440, 834, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(50);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= w, w + ' px → ' + sw);
    }
  });

  await t('no JS errors', async () => { assert.deepStrictEqual(errors, []); });

  await browser.close(); server.close();
  console.log(n + ' tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
