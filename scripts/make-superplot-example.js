/* Writes tools/superplot/example-migration.csv: a SIMULATED migration experiment (no real cells).
   Three groups × four independent experiments, 22–34 cells each. Every experiment has its own level (day effect);
   siRNA A slows cells in every experiment, siRNA B only looks different when each cell is counted as n.
   Run from the repo root:  node scripts/make-superplot-example.js [seed] */
const fs = require('fs');
const path = require('path');
const S = require('../tools/superplot/superplot-core.js');
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const groups = ['Control siRNA', 'siRNA A', 'siRNA B'];
// level of each group in each experiment (µm/h)
const level = [[24.5, 20.8, 27.6, 22.6], [15.9, 13.4, 17.3, 15.2], [23.4, 16.2, 23.6, 21.9]];
function make(seed) {
  const u = rng(seed), z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const rows = [];
  for (let e = 0; e < 4; e++) groups.forEach((g, i) => { const n = 22 + Math.floor(u() * 13); for (let c = 0; c < n; c++) rows.push({ g, r: String(e + 1), v: Math.max(1.5, +(level[i][e] + 5.2 * z()).toFixed(1)) }); });
  return rows;
}
const rows = make(+process.argv[2] || 3), a = S.analyse(rows, {});
fs.writeFileSync(path.join(__dirname, '../tools/superplot/example-migration.csv'), 'Group,Experiment,Migration speed (µm/h)\n' + rows.map((r) => [r.g, r.r, r.v].join(',')).join('\n') + '\n');
console.log(rows.length, 'cells;', a.test.kind, a.test.omni.p.toFixed(4));
a.test.pairs.forEach((q) => console.log(q.a, 'p =', q.pAdj.toFixed(4), '(experiments as n);', q.naive.toExponential(1), '(cells as n)'));
