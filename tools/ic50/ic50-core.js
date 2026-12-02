// labmate.tools — 5.7 Dose-Response & IC50 Analyzer: maths, plate normalisation and layout helpers.
// No page code here: everything takes plain data and returns plain data, so it can be checked on its own
// (in the browser as window.LMI, in Node with require()).
// Reuses the 5.5 ELISA engine (window.LME / elisa-core.js) for the plate-file readers, the linear solver,
// the matrix inverse and the F distribution.
(function (root) {
  "use strict";
  var E = root && root.LME ? root.LME : (typeof require === "function" ? require("../elisa/elisa-core.js") : null);
  var I = {};
  I.ALGO = "labmate-ic50-1";
  I.ROWS = E.ROWS; I.COLS = E.COLS;
  I.E = E;

  // ===================================================================
  // 1. Small statistics
  // ===================================================================
  var mean = E.mean, sd = E.sd;
  I.mean = mean; I.sd = sd;
  function cv(a) { var m = mean(a); return a.length > 1 && m !== 0 ? 100 * sd(a) / Math.abs(m) : NaN; }
  I.cv = cv;
  // two-sided Student t quantile: P(|T| > t) = alpha
  I.tq = function (df, alpha) {
    alpha = alpha || 0.05;
    if (!(df >= 1)) return NaN;
    var lo = 0, hi = 1e4;
    for (var i = 0; i < 200; i++) {
      var mid = (lo + hi) / 2, p = E.pF(mid * mid, 1, df);
      if (p > alpha) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  // two-sided p for a t statistic
  I.pt = function (t, df) { return df >= 1 && isFinite(t) ? E.pF(t * t, 1, df) : NaN; };

  // ===================================================================
  // 2. The model
  //    y = Bottom + (Top − Bottom) / (1 + (x / IC50)^h)        h > 0
  //    Top = response with no drug (x → 0), Bottom = response at saturating drug (x → ∞).
  //    Top > Bottom: the response falls (inhibition, IC50). Top < Bottom: it rises (stimulation, EC50).
  //    Prism's "log(inhibitor) vs. response — variable slope" is the same curve with HillSlope = −h when it falls.
  // ===================================================================
  I.f = function (p, x) {
    if (!(x > 0)) return p.top;
    return p.bot + (p.top - p.bot) / (1 + Math.pow(x / p.ic50, p.h));
  };
  // x where the curve crosses y (null if it never does)
  I.xAt = function (p, y) {
    var q = (p.top - y) / (y - p.bot);
    if (!(q > 0) || !isFinite(q)) return null;
    var x = p.ic50 * Math.pow(q, 1 / p.h);
    return isFinite(x) && x > 0 ? x : null;
  };
  // fraction of the way from Top to Bottom at x (0 at x = 0, 1 at x = ∞)
  I.frac = function (p, x) { return 1 - 1 / (1 + Math.pow(x / p.ic50, p.h)); };

  // theta = [Top, Bottom, ln IC50, ln h]
  var NAMES = ["top", "bot", "ic50", "h"];
  function toP(th) { return { top: th[0], bot: th[1], ic50: Math.exp(th[2]), h: Math.exp(th[3]) }; }
  function fGrad(th, x) {
    var T = th[0], B = th[1], lc = th[2], h = Math.exp(th[3]);
    var lr = Math.log(x) - lc, u = Math.exp(h * lr), s = 1 + u, g = 1 / s;
    var k = (T - B) * u / (s * s); // −dy/du · u
    return { y: B + (T - B) * g, g: [g, 1 - g, k * h, -k * h * lr] };
  }

  // Levenberg–Marquardt on the free parameters only. pts: [{x, y}], x > 0
  function lm(pts, th0, free, bounds) {
    var idx = [0, 1, 2, 3].filter(function (i) { return free[i]; }), k = idx.length;
    var th = th0.slice(), lambda = 1e-3, it = 0, converged = false;
    function clamp(t) { idx.forEach(function (i) { t[i] = Math.min(bounds[i][1], Math.max(bounds[i][0], t[i])); }); return t; }
    function ssr(t) { var s = 0; for (var i = 0; i < pts.length; i++) { var r = pts[i].y - fGrad(t, pts[i].x).y; s += r * r; } return s; }
    th = clamp(th);
    var S = ssr(th);
    if (!isFinite(S)) return null;
    function normal() {
      var JtJ = [], Jtr = [];
      for (var a = 0; a < k; a++) { JtJ.push(new Array(k).fill(0)); Jtr.push(0); }
      for (var i = 0; i < pts.length; i++) {
        var fg = fGrad(th, pts[i].x), r = pts[i].y - fg.y;
        for (a = 0; a < k; a++) {
          var ga = fg.g[idx[a]];
          Jtr[a] += ga * r;
          for (var b = 0; b <= a; b++) JtJ[a][b] += ga * fg.g[idx[b]];
        }
      }
      for (a = 0; a < k; a++) for (b = a + 1; b < k; b++) JtJ[a][b] = JtJ[b][a];
      return { JtJ: JtJ, Jtr: Jtr };
    }
    for (it = 0; it < 800; it++) {
      var N = normal(), improved = false;
      for (var tries = 0; tries < 40; tries++) {
        var M = N.JtJ.map(function (row, q) { var c = row.slice(); c[q] += lambda * (row[q] > 0 ? row[q] : 1e-12); return c; });
        var step = E.solve(M, N.Jtr);
        if (!step) { lambda *= 10; continue; }
        var tn = th.slice();
        idx.forEach(function (i, q) { tn[i] += step[q]; });
        tn = clamp(tn);
        var Sn = ssr(tn);
        if (isFinite(Sn) && Sn <= S) {
          var dS = S - Sn, dth = 0;
          idx.forEach(function (i) { dth = Math.max(dth, Math.abs(tn[i] - th[i]) / (Math.abs(th[i]) + 1e-8)); });
          th = tn; S = Sn; lambda = Math.max(lambda / 10, 1e-12); improved = true;
          if (dS <= 1e-12 * (S + 1e-30) && dth < 1e-7) converged = true;
          break;
        }
        lambda *= 10;
        if (lambda > 1e16) break;
      }
      if (!improved) {
        // no step lowers the sum of squares: a minimum if the gradient is ~0 relative to the curvature
        var N2 = normal(), g = 0, hh = 0;
        for (var a = 0; a < k; a++) { g += Math.abs(N2.Jtr[a]); hh += N2.JtJ[a][a]; }
        converged = g <= 1e-6 * Math.sqrt(hh * (S + 1e-30)) + 1e-14;
        break;
      }
      if (converged) break;
    }
    return { th: th, ssr: S, iter: it + 1, converged: converged };
  }

  function levelsOf(pts) {
    var m = {};
    pts.forEach(function (p) { var key = p.x.toPrecision(10); (m[key] = m[key] || { x: p.x, ys: [] }).ys.push(p.y); });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.x - b.x; })
      .map(function (l) { return { x: l.x, ys: l.ys, n: l.ys.length, mean: mean(l.ys), sd: sd(l.ys) }; });
  }
  I.levels = levelsOf;

  function starts(lv, fix) {
    var ylo = lv[0].mean, yhi = lv[lv.length - 1].mean;
    var T0 = fix.top != null ? fix.top : ylo, B0 = fix.bot != null ? fix.bot : yhi;
    if (Math.abs(T0 - B0) < 1e-9) B0 = T0 - 1;
    var mid = (T0 + B0) / 2, lnC = Math.log(Math.sqrt(lv[0].x * lv[lv.length - 1].x));
    for (var i = 1; i < lv.length; i++) {
      var a = lv[i - 1], b = lv[i];
      if ((a.mean - mid) * (b.mean - mid) <= 0 && a.mean !== b.mean) {
        var t = (mid - a.mean) / (b.mean - a.mean);
        lnC = Math.log(a.x) + t * (Math.log(b.x) - Math.log(a.x));
        break;
      }
    }
    // slope from ln[(Top − y)/(y − Bottom)] against ln x
    var sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0;
    lv.forEach(function (l) {
      var q = (T0 - l.mean) / (l.mean - B0);
      if (q > 0 && isFinite(q)) { var X = Math.log(l.x), Y = Math.log(q); sx += X; sy += Y; sxx += X * X; sxy += X * Y; n++; }
    });
    var h0 = n >= 2 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 1;
    if (!(h0 > 0.1 && h0 < 10)) h0 = 1;
    var span = T0 - B0, out = [];
    var hs = fix.h != null ? [fix.h] : [h0, 1, 0.5, 2.5];
    hs.forEach(function (h) {
      [[T0, B0], [T0 + 0.1 * span, B0 - 0.1 * span], [T0, B0 - 0.6 * span]].forEach(function (tb) {
        [0, 1.2, -1.2, 2.5].forEach(function (dc) {
          out.push([fix.top != null ? fix.top : tb[0], fix.bot != null ? fix.bot : tb[1], lnC + dc, Math.log(h)]);
        });
      });
    });
    return out;
  }

  // Fit one curve. pts: [{x, y}] (x > 0, every replicate), fix: {top, bot, h} (null = free; h is |Hill|)
  I.fit = function (pts, fix) {
    fix = fix || {};
    pts = pts.filter(function (p) { return isFinite(p.x) && p.x > 0 && isFinite(p.y); });
    var free = [fix.top == null, fix.bot == null, true, fix.h == null];
    var k = free.filter(Boolean).length;
    var lv = levelsOf(pts);
    if (lv.length < Math.max(3, k) || pts.length <= k) return { ok: false, why: "few", nLevels: lv.length, n: pts.length, k: k };
    var ys = pts.map(function (p) { return p.y; });
    var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys), span = Math.max(ymax - ymin, 1e-9, Math.abs(ymax) * 1e-6);
    var xmin = lv[0].x, xmax = lv[lv.length - 1].x;
    var bounds = [
      [ymin - 10 * span, ymax + 10 * span],
      [ymin - 10 * span, ymax + 10 * span],
      [Math.log(xmin) - Math.log(1e3), Math.log(xmax) + Math.log(1e3)],
      [Math.log(0.05), Math.log(20)]
    ];
    var list = starts(lv, fix);
    var best = null, sols = [], nConv = 0;
    list.forEach(function (s) {
      var r = lm(pts, s, free, bounds);
      if (!r) return;
      if (r.converged) { nConv++; sols.push(r); }
      if (!best || (r.converged && !best.converged) || (r.converged === best.converged && r.ssr < best.ssr - 1e-15)) best = r;
    });
    if (!best) return { ok: false, why: "nofit" };
    var th = best.th, p = toP(th);
    var same = sols.filter(function (r) { return Math.abs(r.ssr - best.ssr) <= 1e-3 * best.ssr + 1e-12; }).length;
    var idx = [0, 1, 2, 3].filter(function (i) { return free[i]; });
    var n = pts.length, df = n - k, JtJ = [];
    for (var a = 0; a < k; a++) JtJ.push(new Array(k).fill(0));
    pts.forEach(function (q) {
      var g = fGrad(th, q.x).g;
      for (var a = 0; a < k; a++) for (var b = 0; b < k; b++) JtJ[a][b] += g[idx[a]] * g[idx[b]];
    });
    var s2 = df > 0 ? best.ssr / df : NaN;
    var inv = E.invert(JtJ), cov = null; // covariance of theta (4×4, zeros for fixed parameters)
    if (inv && df > 0) {
      cov = [0, 1, 2, 3].map(function () { return [0, 0, 0, 0]; });
      idx.forEach(function (i, a) { idx.forEach(function (j, b) { cov[i][j] = inv[a][b] * s2; }); });
      if (idx.some(function (i) { return !(cov[i][i] >= 0); })) cov = null;
    }
    var seTh = cov ? cov.map(function (r, i) { return Math.sqrt(Math.max(0, r[i])); }) : null;
    var tc = I.tq(df);
    var ybar = mean(ys), sst = 0; ys.forEach(function (y) { sst += (y - ybar) * (y - ybar); });
    var atBound = [];
    idx.forEach(function (i) { if (Math.abs(th[i] - bounds[i][0]) < 1e-9 || Math.abs(th[i] - bounds[i][1]) < 1e-9) atBound.push(NAMES[i]); });
    var out = {
      ok: true, p: p, th: th, free: free, fix: fix, k: k, n: n, df: df, ssr: best.ssr, s2: s2, syx: Math.sqrt(s2),
      r2: sst > 0 ? 1 - best.ssr / sst : NaN, converged: best.converged, iter: best.iter, starts: list.length,
      nConverged: nConv, sameMin: same, atBound: atBound, cov: cov, t: tc, xmin: xmin, xmax: xmax, nLevels: lv.length
    };
    // standard errors and 95% CIs in the reported units (IC50 and h on the log scale, as Prism does)
    out.se = seTh ? { top: seTh[0], bot: seTh[1], lnIc50: seTh[2], ic50: seTh[2] * p.ic50, h: seTh[3] * p.h } : null;
    out.ci = {};
    if (seTh && isFinite(tc)) {
      if (free[0]) out.ci.top = [p.top - tc * seTh[0], p.top + tc * seTh[0]];
      if (free[1]) out.ci.bot = [p.bot - tc * seTh[1], p.bot + tc * seTh[1]];
      out.ci.ic50 = [Math.exp(th[2] - tc * seTh[2]), Math.exp(th[2] + tc * seTh[2])];
      if (free[3]) out.ci.h = [Math.exp(th[3] - tc * seTh[3]), Math.exp(th[3] + tc * seTh[3])];
    }
    return out;
  };

  // x where the fitted curve crosses `level` (absolute IC50 when level = 50% of control), with a 95% CI
  // from the delta method on ln x:  ln x = ln IC50 + (1/h) ln[(Top − level)/(level − Bottom)]
  I.crossing = function (f, level) {
    var p = f.p, q = (p.top - level) / (level - p.bot);
    if (!(q > 0) || !isFinite(q)) return { x: null, why: level >= Math.max(p.top, p.bot) || level <= Math.min(p.top, p.bot) ? "never" : "never" };
    var lnx = f.th[2] + Math.log(q) / p.h, x = Math.exp(lnx), ci = null;
    if (f.cov && isFinite(f.t)) {
      var g = [1 / (p.h * (p.top - level)), 1 / (p.h * (level - p.bot)), 1, -Math.log(q) / p.h];
      var v = 0;
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) v += g[i] * f.cov[i][j] * g[j];
      if (v >= 0) ci = [Math.exp(lnx - f.t * Math.sqrt(v)), Math.exp(lnx + f.t * Math.sqrt(v))];
      return { x: x, ci: ci, seLn: Math.sqrt(Math.max(v, 0)) };
    }
    return { x: x, ci: null, seLn: NaN };
  };

  // ===================================================================
  // 3. Concentrations and units
  // ===================================================================
  I.UNITS = { pM: 1e-12, nM: 1e-9, "µM": 1e-6, mM: 1e-3, M: 1, "ng/mL": null, "µg/mL": null, "mg/mL": null, "%": null, "µg/kg": null };
  I.toMolar = function (x, unit) { var f = I.UNITS[unit]; return f ? x * f : null; };
  I.pIC50 = function (x, unit) { var m = I.toMolar(x, unit); return m > 0 ? -Math.log10(m) : null; };
  // the concentration of dose index i of a compound: a typed list, or top ÷ fold^i
  I.concOf = function (cp, i) {
    if (!cp) return null;
    if (cp.list && cp.list.length) { var v = cp.list[i]; return v > 0 ? v : null; }
    var top = +cp.top, fold = +cp.fold;
    if (!(top > 0) || !(fold > 1)) return null;
    return top / Math.pow(fold, i);
  };
  I.parseList = function (s) {
    var out = [];
    String(s || "").split(/[\s;,，、]+/).forEach(function (t) {
      if (!t) return;
      t = t.replace(/^\+/, "");
      var v = parseFloat(t.replace(/[×x]10\^?/i, "e"));
      if (isFinite(v)) out.push(v);
    });
    return out;
  };
  I.series = function (top, fold, n) { var o = []; for (var i = 0; i < n; i++) o.push(top / Math.pow(fold, i)); return o; };
  // "nice" round tops for a next run: 1, 2, 3, 5 × 10^k
  I.niceUp = function (v) {
    if (!(v > 0)) return v;
    var e = Math.floor(Math.log10(v)), b = [1, 2, 3, 5, 10];
    for (var i = 0; i < b.length; i++) { var c = b[i] * Math.pow(10, e); if (c >= v * (1 - 1e-9)) return +c.toPrecision(6); }
    return +Math.pow(10, e + 1).toPrecision(6);
  };

  // ===================================================================
  // 4. Plates: normalise each plate to its own controls
  //   plate: {od: 8×12 (reference already subtracted) | null, sat: 8×12, wells: {A1: {t, c, i}}, ex: {A1: 1}}
  //   t: "cmp" (compound c at dose index i) | "veh" (vehicle / untreated = 100%) | "blk" (medium, no cells) | "kill" (positive control = 0%)
  //   set.norm: "vehicle" (% of control) | "raw" (signal − zero reference)
  //   set.zero: "auto" | "blk" | "kill" | "none"
  // ===================================================================
  I.wellName = E.wellName; I.parseWell = E.parseWell; I.wellOrder = E.wellOrder; I.idOrder = E.idOrder;
  I.normPlate = function (plate, set) {
    set = set || {};
    var ex = plate.ex || {}, wells = plate.wells || {};
    var out = { ok: true, raw: {}, sat: {}, v: {}, nSat: 0 };
    E.ROWS.forEach(function (R, r) {
      E.COLS.forEach(function (C, c) {
        var w = R + C, v = plate.od && plate.od[r] ? plate.od[r][c] : null;
        out.raw[w] = v == null || !isFinite(v) ? null : v;
        out.sat[w] = !!(plate.sat && plate.sat[r] && plate.sat[r][c]);
      });
    });
    function live(w) { return wells[w] && !ex[w] && out.raw[w] != null && !out.sat[w]; }
    function of(t) { return Object.keys(wells).filter(function (w) { return wells[w].t === t && live(w); }).sort(E.wellOrder); }
    var veh = of("veh"), blk = of("blk"), kill = of("kill");
    var zs = set.zero || "auto", zW = [];
    if (zs === "kill" || (zs === "auto" && kill.length)) { zW = kill; zs = "kill"; }
    else if (zs === "blk" || (zs === "auto" && blk.length)) { zW = blk; zs = "blk"; }
    else zs = "none";
    if ((set.zero === "kill" || set.zero === "blk") && !zW.length) out.noZero = set.zero;
    var z = zW.length ? mean(zW.map(function (w) { return out.raw[w]; })) : 0;
    out.zero = { what: zW.length ? zs : "none", wells: zW, value: z, sd: zW.length > 1 ? sd(zW.map(function (w) { return out.raw[w]; })) : NaN };
    var vv = veh.map(function (w) { return out.raw[w]; });
    out.veh = { wells: veh, mean: veh.length ? mean(vv) : NaN, sd: sd(vv), cv: cv(vv) };
    out.blk = { wells: blk, mean: blk.length ? mean(blk.map(function (w) { return out.raw[w]; })) : NaN };
    out.kill = { wells: kill, mean: kill.length ? mean(kill.map(function (w) { return out.raw[w]; })) : NaN };
    out.norm = set.norm === "raw" ? "raw" : "vehicle";
    // assay window: Z′ (Zhang et al. 1999) between vehicle and the 0% reference, and signal / background
    if (veh.length >= 2 && zW.length >= 2) {
      var zsd = out.zero.sd, vsd = out.veh.sd;
      out.zprime = 1 - 3 * (vsd + zsd) / Math.abs(out.veh.mean - z);
    }
    if (zW.length && z > 0 && veh.length) out.sb = out.veh.mean / z;
    if (out.norm === "vehicle") {
      if (!veh.length) { out.ok = false; out.why = "noveh"; }
      else if (!(Math.abs(out.veh.mean - z) > 0)) { out.ok = false; out.why = "window"; }
    }
    Object.keys(out.raw).forEach(function (w) {
      var r = out.raw[w];
      if (r == null || !out.ok) { out.v[w] = null; return; }
      out.v[w] = out.norm === "raw" ? r - z : 100 * (r - z) / (out.veh.mean - z);
      if (out.sat[w] && wells[w]) out.nSat++;
    });
    return out;
  };

  // ===================================================================
  // 5. The whole analysis
  //   input: {plates: [plate…], compounds: {id: {name, top, fold, list, fit}}, tables: [{name, cpds: [{name, pts:[{x,y}]}]}], set}
  //   set: {norm, zero, top: "free"|"fix", topVal, bot: "free"|"fix", botVal, hill: "free"|"fix", hillVal, sdMax, unit, ref}
  //   compound fit: "" (as set) | "free" | "b0" | "t100" | "t100b0" | "h1"
  // ===================================================================
  I.fixFor = function (fitMode, set) {
    set = set || {};
    var fx = {
      top: set.top === "fix" && isFinite(+set.topVal) ? +set.topVal : null,
      bot: set.bot === "fix" && isFinite(+set.botVal) ? +set.botVal : null,
      h: set.hill === "fix" && +set.hillVal > 0 ? Math.abs(+set.hillVal) : null
    };
    if (fitMode === "free") fx = { top: null, bot: null, h: null };
    else if (fitMode === "b0") fx.bot = 0;
    else if (fitMode === "t100") fx.top = 100;
    else if (fitMode === "t100b0") { fx.top = 100; fx.bot = 0; }
    else if (fitMode === "h1") fx.h = 1;
    return fx;
  };

  // judgement thresholds (all adjustable on the page); a missing or invalid value falls back to the default
  I.TH = { inact: 30, ciFold: 10, plat: 80, hLo: 0.5, hHi: 3, r2: 0.9, z: 0.5, vehCv: 15, sb: 3, spread: 3 };
  I.th = function (set) {
    var t = {}, s = (set && set.th) || {};
    Object.keys(I.TH).forEach(function (k) { var v = +s[k]; t[k] = s[k] !== "" && s[k] != null && isFinite(v) && v >= 0 ? v : I.TH[k]; });
    t.inact = Math.min(t.inact, 100); t.plat = Math.min(Math.max(t.plat, 50), 100); t.r2 = Math.min(t.r2, 1);
    if (!(t.ciFold > 1)) t.ciFold = I.TH.ciFold;
    if (!(t.spread > 1)) t.spread = I.TH.spread;
    if (!(t.hHi > t.hLo)) { t.hLo = I.TH.hLo; t.hHi = I.TH.hHi; }
    return t;
  };

  I.analyse = function (input) {
    var set = input.set || {}, plates = input.plates || [], comps = input.compounds || {};
    var sdMax = +set.sdMax > 0 ? +set.sdMax : 15;
    var th = I.th(set);
    var out = { plates: [], compounds: [], warnings: [], norm: set.norm === "raw" ? "raw" : "vehicle", sdMax: sdMax, th: th };
    var pts = {}; // compound id → points
    plates.forEach(function (pl, k) {
      var np = I.normPlate(pl, set);
      np.index = k; np.name = pl.name || ("Plate " + (k + 1));
      np.has = !!pl.od;
      np.flags = [];
      if (np.has && np.ok) {
        if (np.zprime != null && np.zprime < 0) np.flags.push({ code: "zbad", bad: true });
        else if (np.zprime != null && np.zprime < th.z) np.flags.push({ code: "zlow" });
        if (np.veh.wells.length > 1 && np.veh.cv > th.vehCv) np.flags.push({ code: "vehcv" });
        if (np.sb != null && np.sb < th.sb) np.flags.push({ code: "sb" });
        if (np.noZero) np.flags.push({ code: "nozero" });
      }
      var noConc = 0;
      Object.keys(pl.wells || {}).forEach(function (w) {
        var o = pl.wells[w];
        if (o.t !== "cmp" || !comps[o.c]) return;
        var x = I.concOf(comps[o.c], o.i);
        var arr = pts[o.c] = pts[o.c] || [];
        if (x == null) { noConc++; return; }
        var exd = !!(pl.ex && pl.ex[w]);
        arr.push({ x: x, y: np.v[w], raw: np.raw[w], plate: k, well: w, ex: exd, sat: np.sat[w], i: o.i });
      });
      if (noConc) np.flags.push({ code: "noconc", n: noConc });
      out.plates.push(np);
    });
    // pasted tables: values used as given
    (input.tables || []).forEach(function (tb, k) {
      (tb.cpds || []).forEach(function (c) {
        var id = "T" + (k + 1) + ":" + c.name;
        if (!comps[id]) return;
        pts[id] = (pts[id] || []).concat(c.pts.map(function (p) { return { x: p.x, y: p.y, raw: p.y, plate: -1 - k, well: "", ex: !!p.ex, sat: false }; }));
      });
    });
    Object.keys(comps).sort(I.idOrder).forEach(function (id) {
      if (!pts[id] || !pts[id].length) return;
      out.compounds.push(I.compound(id, comps[id], pts[id], set, out));
    });
    // fold difference from a reference compound
    var ref = out.compounds.filter(function (c) { return c.id === set.ref; })[0];
    if (ref && ref.fit && ref.fit.ok && ref.fit.se) {
      out.ref = ref.id;
      out.compounds.forEach(function (c) {
        if (c === ref || !c.fit || !c.fit.ok || !c.fit.se || (c.verdict !== "good" && c.verdict !== "caution")) return;
        var d = Math.log(c.fit.p.ic50) - Math.log(ref.fit.p.ic50), se = Math.sqrt(c.fit.se.lnIc50 * c.fit.se.lnIc50 + ref.fit.se.lnIc50 * ref.fit.se.lnIc50);
        var df = Math.min(c.fit.df, ref.fit.df), t = I.tq(df);
        c.vsRef = { ratio: Math.exp(d), ci: [Math.exp(d - t * se), Math.exp(d + t * se)], p: I.pt(d / se, df) };
      });
    }
    return out;
  };

  // one compound: levels, fit, absolute IC50, checks, verdict, per-plate IC50s, next range
  I.compound = function (id, cp, allPts, set, ctx) {
    var sdMax = ctx.sdMax, normd = ctx.norm === "vehicle", th = ctx.th || I.th(set);
    var use = allPts.filter(function (p) { return !p.ex && !p.sat && p.y != null && isFinite(p.y); });
    var o = { id: id, name: cp.name || id, pts: allPts, n: use.length, flags: [], plates: [] };
    var seen = {}; allPts.forEach(function (p) { seen[p.plate] = 1; }); o.plates = Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
    o.levels = levelsOf(use);
    // replicate scatter per level (raw-signal CV is in the table too)
    o.levels.forEach(function (l) {
      var raws = use.filter(function (p) { return Math.abs(p.x - l.x) <= 1e-9 * l.x; }).map(function (p) { return p.raw; });
      l.rawCv = cv(raws);
    });
    o.nSat = allPts.filter(function (p) { return p.sat && !p.ex; }).length;
    var fix = I.fixFor(cp.fit || "", set);
    o.fix = fix;
    var f = I.fit(use, fix);
    o.fit = f;
    var lv = o.levels;
    o.xmin = lv.length ? lv[0].x : null; o.xmax = lv.length ? lv[lv.length - 1].x : null;
    o.minMean = lv.length ? Math.min.apply(null, lv.map(function (l) { return l.mean; })) : NaN;
    o.maxMean = lv.length ? Math.max.apply(null, lv.map(function (l) { return l.mean; })) : NaN;
    var F = function (code, sev, extra) { var q = { code: code, sev: sev }; if (extra) Object.keys(extra).forEach(function (k) { q[k] = extra[k]; }); o.flags.push(q); };

    if (lv.length && lv.length < 5) F("few", "warn", { n: lv.length });
    var hiSd = lv.filter(function (l) { return l.n > 1 && l.sd > (normd ? sdMax : sdMax / 100 * Math.max(Math.abs(o.maxMean), 1e-12)); });
    if (hiSd.length) F("sd", "warn", { xs: hiSd.map(function (l) { return l.x; }), max: Math.max.apply(null, hiSd.map(function (l) { return l.sd; })) });
    if (o.nSat) F("sat", "warn", { n: o.nSat });
    var single = lv.length && lv.every(function (l) { return l.n === 1; });
    if (single) F("single", "info");

    // inactive: the response never falls below (100 − inact)% of control (normalised data, falling curves)
    var inactive = normd && lv.length >= 3 && o.minMean > 100 - th.inact && !(f.ok && f.p.top < f.p.bot);
    if (!f.ok) {
      o.verdict = inactive ? "inactive" : "nofit";
      if (!inactive) F(f.why === "few" ? "toofew" : "nofit", "bad");
      o.next = I.nextRange(o, cp);
      return o;
    }
    var p = f.p;
    o.dir = p.top >= p.bot ? "down" : "up";
    o.hill = o.dir === "down" ? -p.h : p.h; // Prism sign convention
    o.ic50 = p.ic50;
    o.ci = f.ci.ic50 || null;
    o.pIC50 = I.pIC50(p.ic50, set.unit);
    o.pCi = o.ci && o.pIC50 != null ? [I.pIC50(o.ci[1], set.unit), I.pIC50(o.ci[0], set.unit)] : null;
    o.emax = normd ? (o.dir === "down" ? 100 - p.bot : p.bot - 100) : p.top - p.bot;
    if (normd) {
      o.abs = I.crossing(f, 50);
      o.absSide = null;
      if (o.abs.x == null) o.absSide = (o.dir === "down" ? p.bot > 50 : p.bot < 50) ? "notreached" : "above";
    }
    // fit validity
    if (!f.converged) F("noconv", "bad");
    if (f.atBound.length) F("bound", "bad", { what: f.atBound.join(", ") });
    if (!f.cov) F("singular", "bad");
    var inRange = p.ic50 >= o.xmin * (1 - 1e-9) && p.ic50 <= o.xmax * (1 + 1e-9);
    if (inactive) {
      o.flags = o.flags.filter(function (q) { return q.code === "sd" || q.code === "sat" || q.code === "few"; });
      o.verdict = "inactive";
      o.next = I.nextRange(o, cp);
      return o;
    }
    if (!inRange) F("extrap", "bad", { side: p.ic50 > o.xmax ? "high" : "low" });
    if (o.ci) {
      var ratio = o.ci[1] / o.ci[0];
      o.ciFold = ratio;
      if (!(ratio < th.ciFold)) F("ciwide", "bad", { fold: ratio });
    }
    if (f.sameMin < 2 && f.nConverged >= 2) F("starts", "warn");
    // plateaus: how much of the fitted curve the doses cover
    var fHi = I.frac(p, o.xmax), fLo = I.frac(p, o.xmin);
    o.cover = { lo: fLo, hi: fHi };
    if (f.free[1] && fHi < th.plat / 100) F("nobottom", "warn", { pct: 100 * fHi });
    if (f.free[0] && fLo > 1 - th.plat / 100) F("notop", "warn", { pct: 100 * fLo });
    var trans = lv.filter(function (l) { var q = I.frac(p, l.x); return q >= 0.2 && q <= 0.8; }).length;
    o.trans = trans;
    if (inRange && trans < 2) F("trans", "warn", { n: trans });
    if (f.free[3]) {
      if (p.h < th.hLo) F("shallow", "warn", { h: o.hill });
      else if (p.h > th.hHi) F("steep", "warn", { h: o.hill });
    }
    if (isFinite(f.r2) && f.r2 < th.r2) F("r2", "warn", { r2: f.r2 });
    if (normd) {
      if (f.free[0] && (p.top > 120 || p.top < 80)) F("top", "warn", { v: p.top });
      if (f.free[1] && p.bot < -15) F("botneg", "warn", { v: p.bot });
      if (o.dir === "down" && p.bot > 20 && o.abs) F("partial", "info", { emax: o.emax });
      if (o.abs && o.abs.x != null && o.abs.x > o.xmax * (1 + 1e-9)) F("absextrap", "warn");
    }
    if (o.dir === "up" && normd) F("up", "info");
    var sev = o.flags.map(function (q) { return q.sev; });
    o.verdict = sev.indexOf("bad") >= 0 ? "poor" : sev.indexOf("warn") >= 0 ? "caution" : "good";

    // independent plates: fit each plate on its own and summarise the IC50s (geometric mean)
    if (o.plates.length >= 2) {
      o.perPlate = o.plates.map(function (k) {
        var pp = use.filter(function (q) { return q.plate === k; });
        var g = I.fit(pp, fix);
        var okk = g.ok && g.converged && !g.atBound.length && g.p.ic50 >= o.xmin && g.p.ic50 <= o.xmax;
        return { plate: k, n: pp.length, ok: okk, ic50: g.ok ? g.p.ic50 : null };
      });
      var good = o.perPlate.filter(function (q) { return q.ok; }).map(function (q) { return Math.log10(q.ic50); });
      if (good.length >= 2) {
        var m = mean(good), s = sd(good), tt = I.tq(good.length - 1);
        o.geo = { n: good.length, mean: Math.pow(10, m), sdLog: s, ci: [Math.pow(10, m - tt * s / Math.sqrt(good.length)), Math.pow(10, m + tt * s / Math.sqrt(good.length))], min: Math.pow(10, Math.min.apply(null, good)), max: Math.pow(10, Math.max.apply(null, good)) };
        if (o.geo.max / o.geo.min > th.spread) F("platespread", "warn", { fold: o.geo.max / o.geo.min });
        o.verdict = o.flags.some(function (q) { return q.sev === "bad"; }) ? "poor" : o.flags.some(function (q) { return q.sev === "warn"; }) ? "caution" : "good";
      }
    }
    o.next = I.nextRange(o, cp);
    return o;
  };

  // Next run: keep the fold and the number of doses, put the IC50 in the middle (rounded to 1, 2, 3, 5 × 10^k);
  // go 10× higher when the curve never got low enough; suggest a finer fold when too few doses sit on the slope.
  I.nextRange = function (o, cp) {
    var lv = o.levels, n = lv.length;
    if (n < 2) return null;
    var fold = cp.list && cp.list.length ? Math.pow(lv[n - 1].x / lv[0].x, 1 / (n - 1)) : +cp.fold;
    if (!(fold > 1)) fold = Math.pow(lv[n - 1].x / lv[0].x, 1 / (n - 1));
    var top = o.xmax, why;
    var has = function (c) { return o.flags.some(function (q) { return q.code === c; }); };
    var center = null;
    if (o.verdict === "inactive" || o.verdict === "nofit" || (o.fit && o.fit.ok && o.ic50 > o.xmax * 3)) {
      if (o.verdict === "nofit" && !(o.minMean > 50)) return { kind: "check" };
      return { kind: "higher", top: I.niceUp(o.xmax * 10), fold: fold, n: n };
    }
    center = o.ic50;
    var newFold = fold;
    var edges = has("nobottom") || has("notop") || has("extrap");
    if (!edges && (has("trans") || has("ciwide")) && fold >= 2.9) { newFold = 2; why = "finer"; }
    // never more than 10× above or below what was tested in one step (solubility, DMSO)
    var t = Math.min(I.niceUp(center * Math.pow(newFold, (n - 1) / 2)), I.niceUp(o.xmax * 10));
    t = Math.max(t, I.niceUp(o.xmax / 10));
    // already well placed: IC50 within the middle half of the tested range (log scale) and nothing to fix
    var pos = Math.log(center / o.xmin) / Math.log(o.xmax / o.xmin);
    if (!why && pos >= 0.25 && pos <= 0.75 && !edges) return { kind: "ok", pos: pos };
    void top;
    return { kind: why || (t > o.xmax ? "shiftup" : "shiftdown"), top: t, fold: newFold, n: n, low: t / Math.pow(newFold, n - 1) };
  };

  // ===================================================================
  // 6. Layouts
  //   wells: {A1: {t: "cmp", c: "C1", i: 0} | {t: "veh"} | {t: "blk"} | {t: "kill"}}
  // ===================================================================
  // paint a dilution series: npts doses from the start well in dir, reps copies side by side
  I.paintSeries = function (wells, start, dir, npts, reps, cid) {
    var q = typeof start === "string" ? E.parseWell(start) : start, done = [];
    var dr = dir === "down" ? 1 : dir === "up" ? -1 : 0, dc = dir === "right" ? 1 : dir === "left" ? -1 : 0;
    var rr = dr === 0 ? 1 : 0, rc = dc === 0 ? 1 : 0; // replicates: down for horizontal series, right for vertical
    for (var k = 0; k < reps; k++) {
      for (var i = 0; i < npts; i++) {
        var r = q.r + dr * i + rr * k, c = q.c + dc * i + rc * k;
        if (r < 0 || r > 7 || c < 0 || c > 11) continue;
        var w = E.wellName(r, c);
        wells[w] = { t: "cmp", c: cid, i: i };
        done.push(w);
      }
    }
    return done;
  };
  I.PRESETS = {
    // 3 compounds: A–C, D–F (triplicate), G–H (duplicate); 10 doses in columns 1–10; vehicle 11; blank 12
    rows3: { cpds: 3, n: 10, build: function (w) {
      [["A", 3, "C1"], ["D", 3, "C2"], ["G", 2, "C3"]].forEach(function (b) { I.paintSeries(w, b[0] + "1", "right", 10, b[1], b[2]); });
      E.ROWS.forEach(function (R) { w[R + "11"] = { t: "veh" }; w[R + "12"] = { t: "blk" }; });
    } },
    // 2 compounds in triplicate on the inner 60 wells (B–D, E–G); 9 doses in columns 2–10; vehicle 11; blank in column 12
    inner: { cpds: 2, n: 9, build: function (w) {
      I.paintSeries(w, "B2", "right", 9, 3, "C1"); I.paintSeries(w, "E2", "right", 9, 3, "C2");
      "BCDEFG".split("").forEach(function (R) { w[R + "11"] = { t: "veh" }; w[R + "12"] = { t: "blk" }; });
    } },
    // 4 compounds in duplicate rows; 10 doses; vehicle 11; blank 12
    rows2: { cpds: 4, n: 10, build: function (w) {
      ["A", "C", "E", "G"].forEach(function (R, k) { I.paintSeries(w, R + "1", "right", 10, 2, "C" + (k + 1)); });
      E.ROWS.forEach(function (R) { w[R + "11"] = { t: "veh" }; w[R + "12"] = { t: "blk" }; });
    } },
    // 8 compounds, one row each (screening, no replicates); 10 doses; vehicle 11; blank 12
    rows1: { cpds: 8, n: 10, build: function (w) {
      E.ROWS.forEach(function (R, k) { I.paintSeries(w, R + "1", "right", 10, 1, "C" + (k + 1)); w[R + "11"] = { t: "veh" }; w[R + "12"] = { t: "blk" }; });
    } },
    // 3 compounds in triplicate columns (1–3, 4–6, 7–9), 8 doses down rows A–H; vehicle column 10; blank column 11
    cols3: { cpds: 3, n: 8, build: function (w) {
      ["1", "4", "7"].forEach(function (c, k) { I.paintSeries(w, "A" + c, "down", 8, 3, "C" + (k + 1)); });
      E.ROWS.forEach(function (R) { w[R + "10"] = { t: "veh" }; w[R + "11"] = { t: "blk" }; });
    } }
  };
  I.preset = function (kind) {
    var P = I.PRESETS[kind] || I.PRESETS.rows3, w = {};
    P.build(w);
    return { wells: w, cpds: P.cpds, n: P.n };
  };
  // number of doses painted for a compound on a set of plates
  I.dosesOf = function (plates, cid) {
    var m = -1;
    (plates || []).forEach(function (pl) { Object.keys(pl.wells || {}).forEach(function (w) { var o = pl.wells[w]; if (o.t === "cmp" && o.c === cid) m = Math.max(m, o.i); }); });
    return m + 1;
  };

  // ===================================================================
  // 7. Reading data
  // ===================================================================
  // Split the 8×12 blocks of one file into plates: blocks at different wavelengths are reads of the same plate
  // (e.g. MTT 570 + 630 nm); blocks at the same wavelength (or none) are separate plates.
  I.groupBlocks = function (blocks, mode) {
    var mats = blocks.filter(function (b) { return b.kind !== "list"; });
    if (!mats.length) mats = blocks.slice(0, 1);
    if (mode === "reads") return [mats];
    if (mode === "plates") return mats.map(function (b) { return [b]; });
    var groups = [], cur = [], seen = {};
    mats.forEach(function (b) {
      var wl = E.wavelength(b.label);
      var key = wl == null ? "none" : String(wl);
      if (cur.length && (seen[key] || key === "none")) { groups.push(cur); cur = []; seen = {}; }
      cur.push(b); seen[key] = 1;
    });
    if (cur.length) groups.push(cur);
    return groups;
  };
  // signal and reference within one plate's reads
  I.pickReads = function (reads) {
    var g = E.guessBlocks(reads);
    // MTT: 570 nm signal with a 630/650/690 reference
    var wl = reads.map(function (b) { return E.wavelength(b.label); });
    var i570 = wl.indexOf(570), i490 = wl.indexOf(490);
    var sig = g.sig, ref = g.ref;
    if (wl.indexOf(450) < 0 && (i570 >= 0 || i490 >= 0)) {
      sig = i570 >= 0 ? i570 : i490; ref = -1;
      for (var j = 0; j < wl.length; j++) if (j !== sig && wl[j] >= 600 && wl[j] <= 700) { ref = j; break; }
    }
    return { sig: sig < 0 ? 0 : sig, ref: ref };
  };
  // Pasted table: first column concentration, then one column per replicate; repeated headers = replicates of one compound.
  // Returns {cpds: [{name, pts:[{x, y}]}]} or {error}
  I.parseTable = function (text) {
    var grid = E.textGrid(text).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
    if (grid.length < 3) return { error: "short" };
    var head = grid[0].map(function (s) { return String(s).trim(); });
    var hasHead = !isFinite(parseFloat(String(head[0]).replace(",", "."))) || head.slice(1).some(function (s) { return s && !isFinite(parseFloat(s)); });
    var rows = hasHead ? grid.slice(1) : grid;
    var ncol = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    var names = [];
    for (var c = 1; c < ncol; c++) names.push(hasHead && head[c] ? head[c].replace(/\s*[\(\[]?(rep\.?|r|#)?\s*\d+[\)\]]?$/i, "").replace(/[_\-\s]+$/, "") || head[c] : "Compound");
    var cpds = {}, order = [];
    rows.forEach(function (r) {
      var x = E.cellVal(r[0]);
      if (typeof x !== "number" || !(x > 0)) return;
      for (var c = 1; c < ncol; c++) {
        var y = E.cellVal(r[c]);
        if (typeof y !== "number") continue;
        var nm = names[c - 1];
        if (!cpds[nm]) { cpds[nm] = []; order.push(nm); }
        cpds[nm].push({ x: x, y: y });
      }
    });
    if (!order.length) return { error: "nodata" };
    return { cpds: order.map(function (nm) { return { name: nm, pts: cpds[nm] }; }), headers: hasHead };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = I;
  if (root) root.LMI = I;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
