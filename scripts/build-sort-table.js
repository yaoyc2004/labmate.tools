// Writes the sorter defaults table into tools/sort-planner/index.html (between lib:start / lib:end)
// from the library in tools/sort-planner/sort-core.js.  Run: node scripts/build-sort-table.js
const fs = require('fs');
const path = require('path');
const S = require('../tools/sort-planner/sort-core.js');
const file = path.join(__dirname, '../tools/sort-planner/index.html');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n) => n >= 1e6 ? (n / 1e6) + ' × 10⁶' : n.toLocaleString('en-US');
const est = (nz, k) => nz.est.includes(k) ? ' <span class="sp-est">est.</span>' : '';
let rows = '';
S.SORTERS.filter((s) => s.id !== 'custom').forEach((s) => {
  s.nozzles.forEach((nz, i) => {
    const src = nz.src.map((k) => `<a href="${S.SRC[k].u}" rel="noopener">${esc(S.SRC[k].t.split(' — ')[0].replace(/ \(.*\)$/, ''))}</a>`).join('; ');
    rows += `    <tr>${i === 0 ? `<th scope="row" rowspan="${s.nozzles.length}">${esc(s.name)}<br><small>${s.ways}-way${s.est && s.est.includes('ways') ? ' <span class="sp-est">est.</span>' : ''}</small></th>` : ''}<td>${nz.um} µm</td><td>${esc(nz.psi || '—')}</td><td>${esc(nz.khz || '—')}${est(nz, 'khz')}</td><td>${fmt(nz.rate)}${est(nz, 'rate')}</td><td>${fmt(nz.conc)}${est(nz, 'conc')}</td><td>~${nz.cell}${est(nz, 'cell')}</td><td>${nz.mlPerM}${est(nz, 'mlPerM')}</td><td>${src}</td></tr>\n`;
  });
});
const table = `<div class="lm-tab-wrap"><table class="lm-tab"><thead><tr><th scope="col">Sorter</th><th scope="col">Nozzle</th><th scope="col">psi</th><th scope="col">Drop drive kHz</th><th scope="col">Events/s</th><th scope="col">Cells/mL</th><th scope="col">Cells up to µm</th><th scope="col">mL per 10⁶ sorted</th><th scope="col">Sources</th></tr></thead><tbody>\n${rows}  </tbody></table></div>`;
let html = fs.readFileSync(file, 'utf8');
html = html.replace(/<!-- lib:start -->[\s\S]*?<!-- lib:end -->/, `<!-- lib:start -->\n${table}\n<!-- lib:end -->`);
fs.writeFileSync(file, html);
console.log('sorter table written: ' + rows.split('\n').length + ' rows');
