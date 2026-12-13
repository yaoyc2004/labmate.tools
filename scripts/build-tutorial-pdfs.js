#!/usr/bin/env node
/* Builds the downloadable step-by-step PDF guide for every tool that has a tutorial.js.
   The text comes from the same LMTour.define({...}) the in-page guided tour uses, and
   each step's picture is a screenshot of the real page after the step was done.

     NODE_PATH=$(npm root -g) node scripts/build-tutorial-pdfs.js            # all tools
     NODE_PATH=$(npm root -g) node scripts/build-tutorial-pdfs.js ic50       # one tool

   Writes tools/<tool>/<cfg.pdf>. Re-run after changing a tutorial.js or the page it
   describes, and commit the PDFs. Needs Playwright's Chromium and the IBM Plex fonts
   installed locally (~/.fonts) so the PDF matches the site. */
"use strict";
const fs = require("fs");
const path = require("path");
const http = require("http");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json" };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

async function shoot(page, tool, port) {
  await page.goto(`http://127.0.0.1:${port}/tools/${tool}/`, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.addStyleTag({ content: ".lm-top,[data-shot-static]{position:static!important} .lmt-strip{display:none!important} [data-lmt-shot]{outline:3px solid #F47230!important;outline-offset:5px!important} *{caret-color:transparent!important}" });
  const cfg = await page.evaluate(() => {
    const c = LMTour._cfg();
    return {
      tool: c.tool, num: c.num, title: c.title, url: c.url, minutes: c.minutes, pdf: c.pdf, intro: c.intro,
      need: c.need || [], get: c.get || [], terms: c.terms || [], own: c.own || [], trouble: c.trouble || [],
      steps: c.steps.map((s) => ({ title: s.title, body: s.body, why: s.why || "", tip: s.tip || "", hasDo: !!s.do, before: !!s.pdfBefore }))
    };
  });
  await page.evaluate(() => Promise.resolve(LMTour._cfg().prepare && LMTour._cfg().prepare(LMTour._api)));
  await page.waitForTimeout(900);

  const shots = [];
  for (let i = 0; i < cfg.steps.length; i++) {
    const run = (i) => page.evaluate((i) => { const s = LMTour._cfg().steps[i]; return s.do ? Promise.resolve(s.do(LMTour._api)) : null; }, i);
    if (!cfg.steps[i].before) { await run(i); await page.waitForTimeout(cfg.steps[i].hasDo ? 900 : 200); }
    const box = await page.evaluate((i) => {
      document.querySelectorAll("[data-lmt-shot]").forEach((e) => e.removeAttribute("data-lmt-shot"));
      const el = LMTour._target(i);
      if (!el) return null;
      el.setAttribute("data-lmt-shot", "");
      el.scrollIntoView({ block: "start" });
      const r = el.getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, dw: document.documentElement.scrollWidth };
    }, i);
    if (!box) { console.warn(`  step ${i + 1}: target not found, no picture`); shots.push(null); if (cfg.steps[i].before) await run(i); continue; }
    await page.waitForTimeout(150);
    const pad = 22;
    const x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad);
    const w = Math.min(box.dw - x, box.w + 2 * pad), h = Math.min(box.h + 2 * pad, 1250);
    const buf = await page.screenshot({ type: "jpeg", quality: 80, fullPage: true, clip: { x, y, width: w, height: h } });
    shots.push({ src: "data:image/jpeg;base64," + buf.toString("base64"), w, h, cut: box.h + 2 * pad > 1250 });
    if (cfg.steps[i].before) { await run(i); await page.waitForTimeout(900); }   // picture shows the page before this step's action
  }
  await page.evaluate(() => document.querySelectorAll("[data-lmt-shot]").forEach((e) => e.removeAttribute("data-lmt-shot")));
  return { cfg, shots };
}

function html({ cfg, shots }, made) {
  const li = (a) => a.map((x) => `<li>${x}</li>`).join("");
  const steps = cfg.steps.map((s, i) => {
    const sh = shots[i];
    return `<section class="step">
      <div class="step-h"><span class="n">${i + 1}</span><h2>${s.title}</h2></div>
      <div class="body">${s.body}</div>
      ${s.why ? `<p class="why"><b class="lab">WHY</b> ${s.why}</p>` : ""}
      ${s.tip ? `<p class="tip"><b class="lab">TIP</b> ${s.tip}</p>` : ""}
      ${sh ? `<figure><img src="${sh.src}" style="max-width:${Math.min(100, (sh.w / 1000) * 100).toFixed(1)}%" alt="">${sh.cut ? `<figcaption>Top of the box shown; scroll the page for the rest.</figcaption>` : ""}</figure>` : ""}
    </section>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(cfg.title.replace(/&amp;/g, "&"))} — step-by-step guide</title>
<style>
  @page { size: Letter; margin: 16mm 15mm 18mm; }
  :root { --paper:#F2EDDF; --card:#FAF7EE; --ink:#1B2224; --muted:#4A5655; --teal:#17403D; --pass:#2E9E5B; --hi:#F47230; --warn:#F6E7C8; }
  * { box-sizing: border-box; }
  body { margin: 0; color: var(--ink); font: 10.5pt/1.5 "IBM Plex Sans", sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1, h2, h3 { font-family: "IBM Plex Serif", serif; font-weight: 600; margin: 0; }
  .k { font: 500 8pt "IBM Plex Mono", monospace; letter-spacing: .12em; color: var(--muted); text-transform: uppercase; }
  b { font-weight: 600; }
  kbd { font: 600 8.5pt "IBM Plex Mono", monospace; padding: 0 4px; border: 1px solid var(--ink); background: #fff; white-space: nowrap; }
  .cover { height: 244mm; display: flex; flex-direction: column; background: var(--paper); border: 2px solid var(--ink); padding: 16mm 14mm 12mm; break-after: page; }
  .brand { font: 600 15pt "IBM Plex Serif", serif; color: var(--teal); }
  .brand i { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: var(--pass); margin: 0 2px 3px; }
  .cover h1 { font-size: 30pt; line-height: 1.12; margin: 14mm 0 4mm; }
  .cover .sub { font: italic 15pt/1.35 "IBM Plex Serif", serif; color: var(--ink); margin: 0 0 8mm; }
  .cover .intro { font-size: 11.5pt; max-width: 150mm; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; margin-top: 8mm; }
  .box { border: 1.5px solid var(--ink); background: var(--card); padding: 4mm 5mm; }
  .box ul, .box ol { margin: 2mm 0 0; padding-left: 5mm; }
  .box li { margin-bottom: 1.5mm; }
  .cover .foot { margin-top: auto; display: flex; justify-content: space-between; font: 8.5pt "IBM Plex Mono", monospace; color: var(--muted); border-top: 1px solid var(--ink); padding-top: 3mm; }
  .page2 { break-after: page; }
  .page2 h2, .end h2 { font-size: 17pt; margin: 0 0 3mm; }
  .terms { width: 100%; border-collapse: collapse; margin-bottom: 8mm; }
  .terms td { padding: 2.2mm 2mm; border-bottom: 1px dotted var(--muted); vertical-align: top; }
  .terms td:first-child { font-weight: 600; width: 46mm; }
  .how { background: var(--card); border: 1.5px dashed var(--ink); padding: 4mm 5mm; }
  .how p { margin: 0 0 2mm; }
  .step { break-inside: avoid; margin: 0 0 9mm; }
  .step-h { display: flex; align-items: center; gap: 4mm; border-top: 2px solid var(--ink); padding-top: 3mm; margin-bottom: 2mm; }
  .step-h .n { flex: none; width: 10mm; height: 10mm; border-radius: 50%; background: var(--ink); color: var(--paper); display: flex; align-items: center; justify-content: center; font: 600 13pt "IBM Plex Mono", monospace; }
  .step-h h2 { font-size: 15pt; }
  .body p { margin: 0 0 1.6mm; }
  .body ul { margin: 1mm 0 2mm; padding-left: 5mm; }
  .why, .tip { margin: 2mm 0 0; padding: 1.6mm 3mm; font-size: 9.8pt; }
  .why { background: #E7EFEA; } .tip { background: var(--warn); }
  .why .lab, .tip .lab { font: 600 7.5pt "IBM Plex Mono", monospace; letter-spacing: .1em; margin-right: 2mm; }
  figure { margin: 3mm 0 0; }
  figure img { display: block; border: 1px solid #b9b4a6; max-height: 150mm; object-fit: contain; object-position: left top; }
  figcaption { font: 7.5pt "IBM Plex Mono", monospace; color: var(--muted); margin-top: 1mm; }
  .end { break-before: page; }
  .check { list-style: none; padding: 0; margin: 0 0 9mm; counter-reset: c; }
  .check li { position: relative; padding: 2.4mm 0 2.4mm 11mm; border-bottom: 1px dotted var(--muted); counter-increment: c; }
  .check li::before { content: ""; position: absolute; left: 0; top: 2.4mm; width: 4.5mm; height: 4.5mm; border: 1.5px solid var(--ink); background: #fff; }
  .check li::after { content: counter(c); position: absolute; left: 6.2mm; top: 2.6mm; font: 600 8pt "IBM Plex Mono", monospace; color: var(--muted); }
  .tr { width: 100%; border-collapse: collapse; }
  .tr td { padding: 2.4mm 2mm; border-bottom: 1px dotted var(--muted); vertical-align: top; }
  .tr td:first-child { font-weight: 600; width: 60mm; }
  .last { margin-top: 10mm; font-size: 9.5pt; color: var(--muted); }
</style></head><body>
<section class="cover">
  <div class="brand">labmate<i></i>tools</div>
  <div class="k" style="margin-top:3mm">${esc(cfg.num)} · STEP-BY-STEP GUIDE · ABOUT ${cfg.minutes} MINUTES</div>
  <h1>${cfg.title}</h1>
  <p class="sub">Your first run, one box at a time.</p>
  <div class="intro">${cfg.intro}</div>
  <div class="cols">
    <div class="box"><div class="k">You'll need</div><ul>${li(cfg.need)}</ul></div>
    <div class="box"><div class="k">You'll end up with</div><ul>${li(cfg.get)}</ul></div>
  </div>
  <div class="foot"><span>${esc(cfg.url)}</span><span>Free · runs in your browser · nothing uploaded</span></div>
</section>
<section class="page2">
  <h2>Words you'll meet</h2>
  <table class="terms">${cfg.terms.map((t) => `<tr><td>${t[0]}</td><td>${t[1]}</td></tr>`).join("")}</table>
  <div class="how">
    <div class="k">How to use this guide</div>
    <p>Open <b>${esc(cfg.url)}</b> next to this guide. The example data are already on the page the first time you open it, so you can follow every step below and see the same numbers.</p>
    <p>Prefer to be shown on screen? Press <kbd>▶ SHOW ME HOW</kbd> under the title of the page: the same steps, with each box highlighted, and the tool can do each step for you.</p>
    <p>Each step says what to do, then <b>WHY</b> it matters. The orange frame in each picture marks the box the step is about.</p>
  </div>
</section>
${steps}
<section class="end">
  <h2>Now with your own data</h2>
  <ol class="check">${li(cfg.own)}</ol>
  <h2>If something looks wrong</h2>
  <table class="tr">${cfg.trouble.map((t) => `<tr><td>${t[0]}</td><td>${t[1]}</td></tr>`).join("")}</table>
  <p class="last">Still stuck, or found a mistake in this guide? Write to us at labmate.tools/contact. Guide made ${made} from the live page; pictures show the example data.</p>
</section>
</body></html>`;
}

(async () => {
  const want = process.argv.slice(2);
  const tools = fs.readdirSync(path.join(ROOT, "tools")).filter((t) => fs.existsSync(path.join(ROOT, "tools", t, "tutorial.js")) && (!want.length || want.includes(t)))
    .filter((t) => /^\s*pdf:/m.test(fs.readFileSync(path.join(ROOT, "tools", t, "tutorial.js"), "utf8")));   // tours without a PDF guide are skipped
  if (!tools.length) { console.error("No tool with a tutorial.js matched."); process.exit(1); }
  const srv = await serve();
  const port = srv.address().port;
  const browser = await chromium.launch();
  const made = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  try {
    for (const tool of tools) {
      console.log(tool);
      const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5 });
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());     // no analytics or web fonts; local Plex fonts are used
      await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("lmt-pdf")) { localStorage.clear(); localStorage.setItem("labmate.lang", "en"); sessionStorage.setItem("lmt-pdf", "1"); } } catch (e) {} });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const data = await shoot(page, tool, port);
      if (errors.length) console.warn("  page errors:", errors);
      const doc = await ctx.newPage();
      await doc.setContent(html(data, made), { waitUntil: "load" });
      await doc.evaluate(() => document.fonts.ready);
      const out = path.join(ROOT, "tools", tool, data.cfg.pdf);
      const foot = `<div style="width:100%;font:7.5pt 'IBM Plex Mono',monospace;color:#4A5655;padding:0 15mm;display:flex;justify-content:space-between"><span>labmate.tools · ${esc(data.cfg.num)} ${esc(data.cfg.title.replace(/&amp;/g, "&"))}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
      await doc.pdf({ path: out, format: "Letter", printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: foot, margin: { top: "16mm", bottom: "18mm", left: "15mm", right: "15mm" } });
      console.log(`  ${path.relative(ROOT, out)} · ${data.cfg.steps.length} steps · ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
