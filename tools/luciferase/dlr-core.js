// labmate.tools — 5.8 Dual-Luciferase Reporter Analyzer: maths only.
// Plain data in, plain data out (window.LMDL in the browser, require() in Node). Plate-file reading is shared
// with 5.5 ELISA (tools/elisa/elisa-core.js, window.LME).
(function (root) {
  "use strict";
  var E = root && root.LME ? root.LME : (typeof require === "function" ? require("../elisa/elisa-core.js") : null);
  var D = {};
  D.ALGO = "labmate-dlr-1";
  D.ROWS = "ABCDEFGH".split("");
  D.COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  // Default judgement thresholds (all adjustable on the page)
  D.TH = {
    renSB: 10,     // Renilla below 10 × the blank (mock) Renilla → "Renilla near background"
    renRel: 10,    // Renilla below 10% of the plate's median Renilla → "low Renilla" (failed transfection / toxicity)
    flucSB: 3,     // Firefly below 3 × the blank Firefly → "Firefly near background"
    satPct: 80,    // at or above 80% of the detector limit (when one is given) → "near saturation"
    outFold: 1.5,  // a well's ratio more than 1.5-fold from the median of its other replicate wells → outlier
    techCv: 20,    // CV of the ratio across technical replicate wells above 20% → "replicates disagree"
    renShift: 2,   // group's Renilla more than 2-fold away from the control group's → "Renilla changes with treatment"
    minBio: 3      // fewer than 3 independent experiments → caution
  };
  D.th = function (t) {
    var o = {};
    Object.keys(D.TH).forEach(function (k) { var v = t && t[k]; o[k] = typeof v === "number" && isFinite(v) && v > 0 ? v : D.TH[k]; });
    return o;
  };

  // ===================================================================
  // 1. Small statistics
  // ===================================================================
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : NaN; }
  function sd(a) {
    if (a.length < 2) return NaN;
    var m = mean(a), s = 0;
    for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return Math.sqrt(s / (a.length - 1));
  }
  function median(a) {
    if (!a.length) return NaN;
    var b = a.slice().sort(function (x, y) { return x - y; }), h = b.length >> 1;
    return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2;
  }
  function cv(a) { var m = mean(a); return a.length > 1 && m !== 0 ? 100 * sd(a) / Math.abs(m) : NaN; }
  function log2(x) { return Math.log(x) / Math.LN2; }
  D.mean = mean; D.sd = sd; D.median = median; D.cv = cv;

  // two-sided p of Student t
  D.pT = function (t, df) { return df > 0 && isFinite(t) ? E.pF(t * t, 1, df) : NaN; };
  // quantile of Student t (two-sided 1 − alpha), by bisection on pT
  D.qT = function (alpha, df) {
    if (!(df > 0)) return NaN;
    var lo = 0, hi = 1000;
    for (var i = 0; i < 200; i++) { var m = (lo + hi) / 2; if (D.pT(m, df) > alpha) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  // upper tail of chi-square (regularized upper incomplete gamma Q(k/2, x/2))
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t);
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function gammq(a, x) {
    if (x <= 0) return 1;
    var gln = lgamma(a);
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (var n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (var i = 1; i < 500; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var dl = d * c; h *= dl;
      if (Math.abs(dl - 1) < 1e-15) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  D.pChi2 = function (x, k) { return k > 0 && x >= 0 ? gammq(k / 2, x / 2) : NaN; };
  function pNorm2(z) { // two-sided normal p
    return D.pChi2(z * z, 1);
  }

  // ---------------------------------------------------------------- tests
  // Welch two-sample t
  D.welch = function (a, b) {
    if (a.length < 2 || b.length < 2) return null;
    var va = sd(a) * sd(a) / a.length, vb = sd(b) * sd(b) / b.length, se = Math.sqrt(va + vb);
    var diff = mean(a) - mean(b);
    if (!(se > 0)) return { test: "welch", t: diff === 0 ? 0 : Infinity, df: a.length + b.length - 2, p: diff === 0 ? 1 : 0, diff: diff };
    var df = (va + vb) * (va + vb) / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    var t = diff / se;
    return { test: "welch", t: t, df: df, p: D.pT(t, df), diff: diff, se: se };
  };
  // one-sample / paired t on differences d
  D.tOne = function (d) {
    if (d.length < 2) return null;
    var m = mean(d), s = sd(d), se = s / Math.sqrt(d.length), df = d.length - 1;
    if (!(se > 0)) return { test: "paired", t: m === 0 ? 0 : Infinity, df: df, p: m === 0 ? 1 : 0, diff: m };
    var t = m / se;
    return { test: "paired", t: t, df: df, p: D.pT(t, df), diff: m, se: se };
  };
  // Welch one-way ANOVA
  D.welchAnova = function (groups) {
    var g = groups.filter(function (x) { return x.length >= 2; });
    var k = g.length;
    if (k < 2 || k !== groups.length) return null;
    var w = g.map(function (x) { var v = sd(x) * sd(x); return v > 0 ? x.length / v : NaN; });
    if (w.some(function (x) { return !isFinite(x); })) return null;
    var W = w.reduce(function (a, b) { return a + b; }, 0);
    var m = g.reduce(function (a, x, i) { return a + w[i] * mean(x); }, 0) / W;
    var A = g.reduce(function (a, x, i) { return a + w[i] * Math.pow(mean(x) - m, 2); }, 0) / (k - 1);
    var tmp = g.reduce(function (a, x, i) { return a + Math.pow(1 - w[i] / W, 2) / (x.length - 1); }, 0);
    var B = 1 + 2 * (k - 2) / (k * k - 1) * tmp;
    var F = A / B, df1 = k - 1, df2 = (k * k - 1) / (3 * tmp);
    return { test: "welchAnova", F: F, df1: df1, df2: df2, p: E.pF(F, df1, df2) };
  };
  // repeated-measures (randomised block) one-way ANOVA: m[block][group], complete
  D.rmAnova = function (m) {
    var n = m.length, k = n ? m[0].length : 0;
    if (n < 2 || k < 2) return null;
    var all = [], i, j;
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) all.push(m[i][j]);
    var G = mean(all), ssT = 0, ssG = 0, ssB = 0;
    all.forEach(function (x) { ssT += (x - G) * (x - G); });
    for (j = 0; j < k; j++) { var cm = 0; for (i = 0; i < n; i++) cm += m[i][j]; cm /= n; ssG += n * (cm - G) * (cm - G); }
    for (i = 0; i < n; i++) ssB += k * Math.pow(mean(m[i]) - G, 2);
    var ssE = Math.max(0, ssT - ssG - ssB), df1 = k - 1, df2 = (k - 1) * (n - 1);
    var F = ssE > 0 ? (ssG / df1) / (ssE / df2) : (ssG > 0 ? Infinity : 0);
    return { test: "rmAnova", F: F, df1: df1, df2: df2, p: isFinite(F) ? E.pF(F, df1, df2) : 0 };
  };
  function ranks(a) { // average ranks, 1-based; returns {r, ties:[t...]}
    var idx = a.map(function (v, i) { return i; }).sort(function (x, y) { return a[x] - a[y]; });
    var r = new Array(a.length), ties = [], i = 0;
    while (i < idx.length) {
      var j = i; while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++;
      var rk = (i + j + 2) / 2;
      for (var q = i; q <= j; q++) r[idx[q]] = rk;
      if (j > i) ties.push(j - i + 1);
      i = j + 1;
    }
    return { r: r, ties: ties };
  }
  // Mann–Whitney U, two-sided; exact without ties (n1, n2 ≤ 30), otherwise normal approx with tie and continuity correction
  D.mannWhitney = function (a, b) {
    var n1 = a.length, n2 = b.length;
    if (n1 < 1 || n2 < 1) return null;
    var rk = ranks(a.concat(b)), R1 = 0;
    for (var i = 0; i < n1; i++) R1 += rk.r[i];
    var U1 = R1 - n1 * (n1 + 1) / 2, U = Math.min(U1, n1 * n2 - U1), p;
    if (!rk.ties.length && n1 <= 30 && n2 <= 30) {
      // counts of rank-sum arrangements: f[n1][n2][u]
      var memo = {};
      var cnt = function (m, n, u) {
        if (u < 0) return 0;
        if (m === 0 || n === 0) return u === 0 ? 1 : 0;
        var key = m + "," + n + "," + u;
        if (memo[key] != null) return memo[key];
        var v = cnt(m - 1, n, u - n) + cnt(m, n - 1, u);
        memo[key] = v; return v;
      };
      var tot = 0, le = 0, maxU = n1 * n2;
      for (var u = 0; u <= maxU; u++) { var c = cnt(n1, n2, u); tot += c; if (u <= U) le += c; }
      p = Math.min(1, 2 * le / tot);
    } else {
      var N = n1 + n2, tc = rk.ties.reduce(function (s, t) { return s + t * t * t - t; }, 0);
      var sigma = Math.sqrt(n1 * n2 / 12 * ((N + 1) - tc / (N * (N - 1))));
      var z = sigma > 0 ? (Math.abs(U1 - n1 * n2 / 2) - 0.5) / sigma : 0;
      p = Math.min(1, pNorm2(Math.max(0, z)));
    }
    return { test: "mannWhitney", U: U1, p: p };
  };
  // Wilcoxon signed-rank on differences, two-sided; exact without ties/zeros (n ≤ 30), else normal approx with tie correction
  D.wilcoxon = function (d) {
    var x = d.filter(function (v) { return v !== 0; }), n = x.length;
    if (n < 1) return null;
    var rk = ranks(x.map(Math.abs)), Wp = 0;
    for (var i = 0; i < n; i++) if (x[i] > 0) Wp += rk.r[i];
    var T = Math.min(Wp, n * (n + 1) / 2 - Wp), p;
    if (!rk.ties.length && n === d.length && n <= 30) {
      var maxS = n * (n + 1) / 2, f = new Array(maxS + 1).fill(0); f[0] = 1;
      for (var k = 1; k <= n; k++) for (var s = maxS; s >= k; s--) f[s] += f[s - k];
      var tot = Math.pow(2, n), le = 0;
      for (s = 0; s <= T; s++) le += f[s];
      p = Math.min(1, 2 * le / tot);
    } else {
      var mu = n * (n + 1) / 4, tc = rk.ties.reduce(function (a, t) { return a + t * t * t - t; }, 0);
      var sig = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - tc / 48);
      p = sig > 0 ? Math.min(1, pNorm2((Wp - mu) / sig)) : 1;
    }
    return { test: "wilcoxon", W: Wp, p: p };
  };
  // Kruskal–Wallis with tie correction
  D.kruskal = function (groups) {
    var all = [], k = groups.length;
    groups.forEach(function (g) { all = all.concat(g); });
    var N = all.length;
    if (k < 2 || N < 3) return null;
    var rk = ranks(all), H = 0, off = 0;
    groups.forEach(function (g) { var s = 0; for (var i = 0; i < g.length; i++) s += rk.r[off + i]; off += g.length; H += g.length ? s * s / g.length : 0; });
    H = 12 / (N * (N + 1)) * H - 3 * (N + 1);
    var tc = 1 - rk.ties.reduce(function (a, t) { return a + t * t * t - t; }, 0) / (N * N * N - N);
    if (tc > 0) H /= tc;
    return { test: "kruskal", H: H, df: k - 1, p: D.pChi2(H, k - 1) };
  };
  // Friedman on complete blocks m[block][group], with tie correction
  D.friedman = function (m) {
    var n = m.length, k = n ? m[0].length : 0;
    if (n < 2 || k < 2) return null;
    var R = new Array(k).fill(0), tsum = 0;
    m.forEach(function (row) { var rk = ranks(row); rk.r.forEach(function (v, j) { R[j] += v; }); tsum += rk.ties.reduce(function (a, t) { return a + t * t * t - t; }, 0); });
    var Q = 12 / (n * k * (k + 1)) * R.reduce(function (a, v) { return a + v * v; }, 0) - 3 * n * (k + 1);
    var c = 1 - tsum / (n * k * (k * k - 1));
    if (c > 0) Q /= c;
    return { test: "friedman", Q: Q, df: k - 1, p: D.pChi2(Q, k - 1) };
  };
  // Holm step-down adjustment (keeps order)
  D.holm = function (ps) {
    var idx = ps.map(function (p, i) { return i; }).filter(function (i) { return isFinite(ps[i]); }).sort(function (a, b) { return ps[a] - ps[b]; });
    var m = idx.length, out = ps.map(function () { return NaN; }), run = 0;
    idx.forEach(function (i, r) { run = Math.max(run, Math.min(1, (m - r) * ps[i])); out[i] = run; });
    return out;
  };

  // ===================================================================
  // 2. Robust errors-in-variables slope through the origin (Repele & Manu 2019, after Zamar 1989)
  //    Firefly = A · Renilla. Both channels are first scaled by their median so the orthogonal distance
  //    weighs them alike; the angle θ of the line minimises Σ ρ(d_i / s) with Tukey's biweight ρ (c = 4.685),
  //    d_i = y_i cos θ − x_i sin θ, s = 1.4826 · median |d_i| re-estimated until θ settles.
  // ===================================================================
  D.TUKEY_C = 4.685;
  D.REG_MIN = 6; // fewer wells than this: the robust slope is no better than the mean ratio, so the mean ratio is used
  function rho(u, c) { if (Math.abs(u) >= c) return c * c / 6; var q = 1 - (u / c) * (u / c); return c * c / 6 * (1 - q * q * q); }
  D.reiv = function (F, R) {
    var n = F.length;
    if (n < 3) return null;
    var sF = median(F.map(Math.abs)), sR = median(R.map(Math.abs));
    if (!(sF > 0) || !(sR > 0)) return null;
    var y = F.map(function (v) { return v / sF; }), x = R.map(function (v) { return v / sR; });
    var c = D.TUKEY_C;
    var th = Math.atan(median(y.map(function (v, i) { return x[i] !== 0 ? v / x[i] : 0; })));
    var resid = function (t) { var ct = Math.cos(t), st = Math.sin(t); return y.map(function (v, i) { return v * ct - x[i] * st; }); };
    var s = 0;
    for (var it = 0; it < 60; it++) {
      s = 1.4826 * median(resid(th).map(Math.abs));
      if (!(s > 1e-12)) break;
      var obj = function (t) { return resid(t).reduce(function (a, d) { return a + rho(d / s, c); }, 0); };
      // grid over θ ± 0.5 rad (inside (0, π/2)), then golden section around the best grid point
      var lo = Math.max(1e-6, th - 0.5), hi = Math.min(Math.PI / 2 - 1e-6, th + 0.5), best = th, bv = obj(th), NG = 200;
      for (var g = 0; g <= NG; g++) { var t = lo + (hi - lo) * g / NG, v = obj(t); if (v < bv - 1e-15) { bv = v; best = t; } }
      var a = Math.max(lo, best - (hi - lo) / NG), b = Math.min(hi, best + (hi - lo) / NG), gr = (Math.sqrt(5) - 1) / 2;
      var x1 = b - gr * (b - a), x2 = a + gr * (b - a), f1 = obj(x1), f2 = obj(x2);
      for (var q = 0; q < 80; q++) {
        if (f1 < f2) { b = x2; x2 = x1; f2 = f1; x1 = b - gr * (b - a); f1 = obj(x1); }
        else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (b - a); f2 = obj(x2); }
      }
      var nt = (a + b) / 2;
      if (Math.abs(nt - th) < 1e-10) { th = nt; break; }
      th = nt;
    }
    var d = resid(th);
    var A = Math.tan(th) * sF / sR;
    var w = d.map(function (v) { var u = s > 0 ? v / s : 0; return Math.abs(u) >= c ? 0 : Math.pow(1 - (u / c) * (u / c), 2); });
    return { slope: A, theta: th, scale: s, weights: w, down: w.map(function (v) { return v === 0; }) };
  };

  // ===================================================================
  // 3. Plate blocks → Firefly / Renilla
  // ===================================================================
  var RE_REN = /renilla|rluc|r-?luc\b|stop\s*(&|and|\+)?\s*glo|luciferase\s*2\b|luc\s+2\b|lum(inescence)?\s*2\b|read\s*2\b|\bsecond\b|\bRL\b/i;
  var RE_FF = /firefly|fluc|f-?luc\b|lar\s*ii|lar2|luciferase\s*1\b|luc\s+1\b|lum(inescence)?\s*1\b|read\s*1\b|\bfirst\b|\bFL\b/i;
  D.guessPair = function (labels) {
    var f = -1, r = -1;
    labels.forEach(function (l, i) { if (r < 0 && RE_REN.test(l || "")) r = i; });
    labels.forEach(function (l, i) { if (f < 0 && i !== r && RE_FF.test(l || "") && !RE_REN.test(l || "")) f = i; });
    if (f < 0) for (var i = 0; i < labels.length; i++) if (i !== r) { f = i; break; }
    if (r < 0) for (var j = 0; j < labels.length; j++) if (j !== f) { r = j; break; }
    return { f: f, r: labels.length > 1 ? r : -1 };
  };

  // ===================================================================
  // 4. Layout presets: wells → {t:"grp", g, b} | {t:"blk"}
  // ===================================================================
  D.preset = function (kind) {
    var w = {}, put = function (well, o) { w[well] = o; }, r, c;
    if (kind === "rows3") { // groups 1–7 in rows A–G, triplicate in columns 1–3; blank H1–H3
      for (r = 0; r < 7; r++) for (c = 1; c <= 3; c++) put(D.ROWS[r] + c, { t: "grp", g: "G" + (r + 1) });
      for (c = 1; c <= 3; c++) put("H" + c, { t: "blk" });
    } else if (kind === "rows3x3") { // groups in rows A–G; experiments 1–3 in columns 1–3, 4–6, 7–9; blank row H
      for (r = 0; r < 7; r++) for (c = 1; c <= 9; c++) put(D.ROWS[r] + c, { t: "grp", g: "G" + (r + 1), b: String(Math.ceil(c / 3)) });
      for (c = 1; c <= 9; c++) put("H" + c, { t: "blk" });
    } else if (kind === "cols6") { // groups in columns 2–11, six wells B–G; blank column 12 B–G
      for (c = 2; c <= 11; c++) for (r = 1; r <= 6; r++) put(D.ROWS[r] + c, { t: "grp", g: "G" + (c - 1) });
      for (r = 1; r <= 6; r++) put(D.ROWS[r] + 12, { t: "blk" });
    } else if (kind === "rows4") { // 12 groups: each in quadruplicate down a column (A–D, E–H) in columns 1–6; blank column 12
      for (c = 1; c <= 6; c++) { for (r = 0; r < 4; r++) put(D.ROWS[r] + c, { t: "grp", g: "G" + (2 * c - 1) }); for (r = 4; r < 8; r++) put(D.ROWS[r] + c, { t: "grp", g: "G" + (2 * c) }); }
      for (r = 0; r < 8; r++) put(D.ROWS[r] + 12, { t: "blk" });
    }
    return w;
  };

  // ===================================================================
  // 5. The analysis
  //  input = {
  //    plates: [{ name, F:[[8×12]], R:[[8×12]], Fsat, Rsat, wells:{A1:{t:"grp",g,b}|{t:"blk"}}, ex:{A1:1}, exp:"1" }],
  //    groups: { G1:{name} }, order: [ids],
  //    set: { ctrl, method:"ratio"|"reg", bg:"blank"|"none", limit:RLU|null, test:"auto"|"param"|"np", cmp:"ctrl"|"all",
  //           wells:false (treat wells as independent), th:{…} }
  //  }
  // ===================================================================
  function cellOf(grid, w) { if (!grid) return null; var q = E.parseWell(w); return grid[q.r] ? grid[q.r][q.c] : null; }
  function satOf(grid, w) { if (!grid) return false; var q = E.parseWell(w); return !!(grid[q.r] && grid[q.r][q.c]); }

  D.analyse = function (inp) {
    var set = inp.set || {}, th = D.th(set.th), method = set.method === "reg" ? "reg" : "ratio";
    var out = { algo: D.ALGO, method: method, th: th, plates: [], wells: [], units: [], groups: [], tests: null, flags: [] };
    var groupIds = (inp.order || Object.keys(inp.groups || {})).filter(function (g) { return inp.groups[g]; });

    // ---- per plate: background, saturation, wells
    inp.plates.forEach(function (pl, k) {
      var P = { name: pl.name || ("Plate " + (k + 1)), k: k, bgF: null, bgR: null, nBlk: 0, sdF: null, sdR: null, medR: null, clipF: null, clipR: null, flags: [] };
      out.plates.push(P);
      if (!pl.F || !pl.R) { P.flags.push("noread"); return; }
      var blkF = [], blkR = [];
      Object.keys(pl.wells || {}).forEach(function (w) {
        var o = pl.wells[w]; if (!o || o.t !== "blk" || (pl.ex && pl.ex[w])) return;
        var f = cellOf(pl.F, w), r = cellOf(pl.R, w);
        if (typeof f === "number") blkF.push(f);
        if (typeof r === "number") blkR.push(r);
      });
      P.nBlk = Math.min(blkF.length, blkR.length);
      if (set.bg !== "none" && blkF.length && blkR.length) { P.bgF = mean(blkF); P.bgR = mean(blkR); P.sdF = sd(blkF); P.sdR = sd(blkR); }
      else if (set.bg !== "none") P.flags.push("noblank");
      // clipping: two or more wells sharing exactly the plate's maximum reading
      [["F", "clipF"], ["R", "clipR"]].forEach(function (z) {
        var vals = []; (pl[z[0]] || []).forEach(function (row) { (row || []).forEach(function (v) { if (typeof v === "number") vals.push(v); }); });
        if (vals.length < 4) return;
        var mx = Math.max.apply(null, vals), nm = vals.filter(function (v) { return v === mx; }).length;
        if (nm >= 2 && mx > 1000) P[z[1]] = mx;
      });
      var rs = [];
      Object.keys(pl.wells || {}).forEach(function (w) {
        var o = pl.wells[w]; if (!o || o.t !== "grp" || (pl.ex && pl.ex[w])) return;
        var r = cellOf(pl.R, w); if (typeof r === "number") rs.push(r - (P.bgR || 0));
      });
      P.medR = rs.length ? median(rs) : null;
    });

    // ---- per well
    inp.plates.forEach(function (pl, k) {
      var P = out.plates[k];
      if (!pl.F || !pl.R) return;
      Object.keys(pl.wells || {}).forEach(function (w) {
        var o = pl.wells[w]; if (!o || o.t !== "grp" || !inp.groups[o.g]) return;
        var f = cellOf(pl.F, w), r = cellOf(pl.R, w);
        var W = { plate: k, well: w, g: o.g, exp: String(o.b || pl.exp || (k + 1)), F: typeof f === "number" ? f : null, R: typeof r === "number" ? r : null,
          ex: !!(pl.ex && pl.ex[w]), flags: [], ratio: null, Fn: null, Rn: null };
        W.satF = satOf(pl.Fsat, w) || (P.clipF != null && W.F === P.clipF) || (set.limit > 0 && W.F != null && W.F >= th.satPct / 100 * set.limit);
        W.satR = satOf(pl.Rsat, w) || (P.clipR != null && W.R === P.clipR) || (set.limit > 0 && W.R != null && W.R >= th.satPct / 100 * set.limit);
        if (W.F != null) W.Fn = W.F - (P.bgF || 0);
        if (W.R != null) W.Rn = W.R - (P.bgR || 0);
        if (W.satF || W.satR) W.flags.push("sat");
        if (W.F == null && !W.satF || W.R == null && !W.satR) W.flags.push("missing");
        if (W.Rn != null) {
          if (P.bgR != null && W.R < th.renSB * P.bgR) W.flags.push("renbg");
          else if (P.medR > 0 && W.Rn < th.renRel / 100 * P.medR) W.flags.push("renlow");
        }
        if (W.Fn != null && P.bgF != null && W.F < th.flucSB * P.bgF) W.flags.push("flucbg");
        if (W.Fn != null && W.Rn != null && W.Rn > 0 && !W.satF && !W.satR) W.ratio = W.Fn / W.Rn;
        else if (W.Rn != null && W.Rn <= 0) W.flags.push("noratio");
        out.wells.push(W);
      });
    });

    // ---- units: (experiment, group) → technical replicate wells
    var unitMap = {};
    out.wells.forEach(function (W) {
      var key = W.exp + "\u0001" + W.g;
      (unitMap[key] = unitMap[key] || { exp: W.exp, g: W.g, wells: [] }).wells.push(W);
    });
    var exps = [];
    Object.keys(unitMap).forEach(function (key) {
      var U = unitMap[key];
      if (exps.indexOf(U.exp) < 0) exps.push(U.exp);
      var use = U.wells.filter(function (W) { return !W.ex && W.ratio != null && W.ratio > 0; });
      U.n = use.length; U.flags = [];
      U.ratios = use.map(function (W) { return W.ratio; });
      U.cv = cv(U.ratios);
      U.meanR = use.length ? mean(use.map(function (W) { return W.Rn; })) : null;
      // outliers among technical replicates
      // (against the median of all its replicate wells, so one bad well does not drag the good ones with it)
      if (use.length >= 3) {
        var med = median(U.ratios);
        use.forEach(function (W) { if (med > 0 && Math.abs(Math.log(W.ratio / med)) > Math.log(th.outFold)) W.flags.push("outlier"); });
      }
      if (U.n >= 2 && U.cv > th.techCv) U.flags.push("techcv");
      U.value = null;
      if (method === "reg" && use.length >= D.REG_MIN) {
        var fit = D.reiv(use.map(function (W) { return W.Fn; }), use.map(function (W) { return W.Rn; }));
        if (fit && fit.slope > 0) { U.value = fit.slope; U.fit = fit; use.forEach(function (W, i) { if (fit.down[i]) W.flags.push("down"); }); }
      }
      if (U.value == null && use.length) { U.value = mean(U.ratios); if (method === "reg") U.flags.push("regfew"); }
      out.units.push(U);
    });
    exps.sort(function (a, b) { var x = parseFloat(a), y = parseFloat(b); return isFinite(x) && isFinite(y) && x !== y ? x - y : String(a).localeCompare(String(b)); });
    out.exps = exps;
    out.units.sort(function (a, b) { return exps.indexOf(a.exp) - exps.indexOf(b.exp) || groupIds.indexOf(a.g) - groupIds.indexOf(b.g); });
    var unit = function (e, g) { var key = e + "\u0001" + g; return unitMap[key] && unitMap[key].value > 0 ? unitMap[key] : null; };

    // ---- fold change vs control
    var ctrl = inp.groups[set.ctrl] ? set.ctrl : groupIds[0];
    out.ctrl = ctrl;
    var ctrlVals = exps.map(function (e) { var u = unit(e, ctrl); return u ? u.value : null; }).filter(function (v) { return v != null; });
    var ctrlGeo = ctrlVals.length ? Math.exp(mean(ctrlVals.map(Math.log))) : null;
    var ctrlR = {};
    exps.forEach(function (e) { var u = unit(e, ctrl); if (u && u.meanR > 0) ctrlR[e] = u.meanR; });
    var ctrlRall = Object.keys(ctrlR).length ? Math.exp(mean(Object.keys(ctrlR).map(function (e) { return Math.log(ctrlR[e]); }))) : null;
    out.units.forEach(function (U) {
      var c = unit(U.exp, ctrl);
      U.paired = !!c;
      U.fc = U.value > 0 ? (c ? U.value / c.value : ctrlGeo ? U.value / ctrlGeo : null) : null;
      U.wellFc = U.wells.map(function (W) { var base = c ? c.value : ctrlGeo; return W.ratio > 0 && base ? W.ratio / base : null; });
      var rb = ctrlR[U.exp] || ctrlRall;
      U.renRel = U.meanR > 0 && rb ? U.meanR / rb : null;
    });

    // ---- groups
    var wellsMode = !!set.wells;
    groupIds.forEach(function (g) {
      var us = out.units.filter(function (U) { return U.g === g && U.fc > 0; });
      var G = { id: g, name: inp.groups[g].name || g, isCtrl: g === ctrl, units: us, flags: [] };
      var vals;
      if (wellsMode) {
        vals = [];
        us.forEach(function (U) { U.wells.forEach(function (W, i) { if (!W.ex && U.wellFc[i] > 0) vals.push(U.wellFc[i]); }); });
      } else vals = us.map(function (U) { return U.fc; });
      G.fcs = vals; G.n = vals.length;
      G.nExp = us.length;
      G.nWells = us.reduce(function (a, U) { return a + U.n; }, 0);
      var lg = vals.map(log2);
      G.log2 = lg;
      G.mean = vals.length ? mean(vals) : null;
      G.sd = vals.length > 1 ? sd(vals) : null;
      G.sem = G.sd != null ? G.sd / Math.sqrt(vals.length) : null;
      G.geo = vals.length ? Math.pow(2, mean(lg)) : null;
      if (vals.length > 1) {
        var se = sd(lg) / Math.sqrt(lg.length), tq = D.qT(0.05, lg.length - 1);
        G.ci = [Math.pow(2, mean(lg) - tq * se), Math.pow(2, mean(lg) + tq * se)];
        G.gsd = Math.pow(2, sd(lg));
      } else { G.ci = null; G.gsd = null; }
      G.rawMean = us.length ? Math.exp(mean(us.map(function (U) { return Math.log(U.value); }))) : null;
      var rr = us.map(function (U) { return U.renRel; }).filter(function (v) { return v > 0; });
      G.renRel = rr.length ? Math.exp(mean(rr.map(Math.log))) : null;
      if (!G.isCtrl && G.renRel != null && (G.renRel > th.renShift || G.renRel < 1 / th.renShift)) G.flags.push("renshift");
      var ws = [];
      us.forEach(function (U) { ws = ws.concat(U.wells); });
      var wAll = out.wells.filter(function (W) { return W.g === g && !W.ex; });
      G.nFlag = {};
      wAll.forEach(function (W) { W.flags.forEach(function (f) { G.nFlag[f] = (G.nFlag[f] || 0) + 1; }); });
      if (G.nFlag.renbg || G.nFlag.renlow) G.flags.push("renlow");
      if (G.nFlag.sat) G.flags.push("sat");
      if (G.nFlag.outlier) G.flags.push("outlier");
      if (G.nFlag.flucbg && G.nFlag.flucbg * 2 >= wAll.length) G.flags.push("flucbg");
      if (us.some(function (U) { return U.flags.indexOf("techcv") >= 0; })) G.flags.push("techcv");
      if (!wellsMode && G.nExp < th.minBio) G.flags.push("fewbio");
      out.groups.push(G);
    });
    if (out.groups.length && !out.groups.some(function (G) { return G.isCtrl && G.nExp; })) out.flags.push("noctrl");
    if (out.plates.some(function (P) { return P.flags.indexOf("noblank") >= 0; })) out.flags.push("noblank");
    if (wellsMode) out.flags.push("wellsmode");
    else if (exps.length < 2) out.flags.push("oneexp");

    out.tests = D.tests(out, set);
    return out;
  };

  // ===================================================================
  // 6. Choosing and running the test (on log2 values)
  // ===================================================================
  D.tests = function (res, set) {
    var groups = res.groups.filter(function (G) { return G.n > 0; });
    var C = groups.filter(function (G) { return G.isCtrl; })[0];
    var T = { design: null, family: null, omnibus: null, pairs: [], why: [], kind: null, k: groups.length };
    if (groups.length < 2 || !C) { T.why.push("need2"); return T; }
    var wellsMode = !!set.wells;
    // paired when every experiment of every group also has the control (fold changes are taken within each experiment)
    var paired = !wellsMode && groups.every(function (G) { return G.units.every(function (U) { return U.paired; }); });
    var expsAll = res.exps;
    var complete = paired && groups.every(function (G) { return G.units.length === expsAll.length; }) && expsAll.length >= 2;
    T.design = paired ? "paired" : "unpaired";
    // values on the log scale: paired → log2 of the within-experiment ratio to control; unpaired → log2 fold
    var minN = Math.min.apply(null, groups.map(function (G) { return G.n; }));
    // automatic choice: parametric on log2 unless ≥ 6 per group and a clear outlier on the log scale
    var np = set.test === "np";
    if (set.test !== "param" && set.test !== "np") {
      var outl = minN >= 6 && groups.some(function (G) {
        var m = median(G.log2), mad = 1.4826 * median(G.log2.map(function (v) { return Math.abs(v - m); }));
        return mad > 0 && G.log2.some(function (v) { return Math.abs(v - m) / mad > 3.5; });
      });
      np = outl;
      T.why.push(np ? "autoNp" : "autoLog");
    }
    T.family = np ? "np" : "param";
    T.minN = minN;
    if (minN < 2) { T.why.push("n1"); }
    var k = groups.length;
    // omnibus for ≥ 3 groups
    if (k >= 3 && minN >= 2) {
      if (complete) {
        var m = expsAll.map(function (e) { return groups.map(function (G) { var u = G.units.filter(function (U) { return U.exp === e; })[0]; return log2(u.fc); }); });
        T.omnibus = np ? D.friedman(m) : D.rmAnova(m);
      } else {
        T.omnibus = np ? D.kruskal(groups.map(function (G) { return G.log2; })) : D.welchAnova(groups.map(function (G) { return G.log2; }));
      }
    }
    // pairwise
    var pairs = [];
    if (set.cmp === "all") { for (var i = 0; i < k; i++) for (var j = i + 1; j < k; j++) pairs.push([groups[j], groups[i]]); }
    else groups.forEach(function (G) { if (!G.isCtrl) pairs.push([G, C]); });
    T.pairs = pairs.map(function (pq) {
      var A = pq[0], B = pq[1], r = null, sameExp = paired;
      var common = sameExp ? A.units.map(function (U) { var v = B.units.filter(function (V) { return V.exp === U.exp; })[0]; return v ? log2(U.fc) - log2(v.fc) : null; }).filter(function (v) { return v != null; }) : null;
      if (sameExp && common.length >= 2) r = np ? D.wilcoxon(common) : D.tOne(common);
      else if (!sameExp || common.length < 2) {
        sameExp = false;
        r = np ? D.mannWhitney(A.log2, B.log2) : D.welch(A.log2, B.log2);
        if (A.n < 2 || B.n < 2) r = null;
      }
      var ratio = A.geo && B.geo ? A.geo / B.geo : null;
      return { a: A.id, b: B.id, test: r ? r.test : null, p: r ? r.p : NaN, stat: r, ratio: ratio, paired: sameExp, n: sameExp ? common.length : Math.min(A.n, B.n) };
    });
    var adj = D.holm(T.pairs.map(function (q) { return q.p; }));
    T.pairs.forEach(function (q, i) { q.pAdj = T.pairs.length > 1 ? adj[i] : q.p; });
    T.holm = T.pairs.length > 1;
    // the smallest p a rank test can give with these n
    if (np) {
      if (paired) T.minP = Math.pow(2, 1 - minN);
      else { var n1 = minN, comb = 1; for (var q = 1; q <= n1; q++) comb = comb * (2 * n1 - q + 1) / q; T.minP = 2 / comb; }
      if (T.minP > 0.05) T.why.push("npWeak");
    }
    T.kind = (np ? (k >= 3 ? (complete ? "friedman" : "kruskal") : (paired ? "wilcoxon" : "mannWhitney")) : (k >= 3 ? (complete ? "rmAnova" : "welchAnova") : (paired ? "paired" : "welch")));
    return T;
  };

  // ===================================================================
  // 7. Small helpers for pages and tests
  // ===================================================================
  D.fmtP = function (p) {
    if (!isFinite(p)) return "—";
    if (p < 0.0001) return "< 0.0001";
    if (p < 0.001) return p.toFixed(4);
    if (p < 0.01) return p.toFixed(3);
    return p.toFixed(p < 0.1 ? 3 : 2);
  };
  D.stars = function (p) { return !isFinite(p) ? "" : p < 0.0001 ? "****" : p < 0.001 ? "***" : p < 0.01 ? "**" : p < 0.05 ? "*" : "ns"; };

  if (typeof module !== "undefined" && module.exports) module.exports = D;
  if (root) root.LMDL = D;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
