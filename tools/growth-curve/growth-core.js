// labmate.tools — 12.1 Microbial Growth Curve Analyzer: the maths (window.LMGC in the browser, require() in Node).
// Per well: blank → ln(OD) → sliding-window linear regression for µmax → doubling time, lag (tangent method),
// max OD, AUC; optional logistic and modified Gompertz fits; flags. Per group: mean, SD, CV, comparison to a reference.
(function (root) {
  "use strict";
  var C = {};
  var E = root && root.LME ? root.LME : (typeof require === "function" ? require("../elisa/elisa-core.js") : null);
  C.ALGO = "labmate-growth-1";
  var LN2 = Math.LN2;

  // default judgement thresholds (Richard, 2026-12-06); user-adjustable on the page
  C.TH = {
    noGrowth: 0.05,   // ΔOD (max − start) below this: no growth
    contam: 0.05,     // ΔOD in a blank well at or above this: suspected contamination
    r2: 0.95,         // a µ window needs R² ≥ this
    winH: 1,          // µ window length, hours (at least minPts points)
    minPts: 5,
    satOD: 1.0,       // raw OD at or above this: non-linear / saturated
    satFrac: 0.8,     // µ window only uses points up to this fraction of the well's max OD
    diaux: 25,        // second growth-rate peak ≥ this % of the first: diauxie
    decline: 20,      // OD falls more than this % below its max by the end: decline / lysis
    lod: 0.005,       // blanked OD below this is below detection (not used in ln fits)
    evap: 0.03,       // blank wells drifting more than this over the run
    spike: 5,         // a point this many robust SDs off its neighbours: noisy point
    modelDiff: 30     // Gompertz µ and window µ differ more than this %
  };
  C.th = function (set) {
    var s = (set && set.th) || {}, t = {};
    Object.keys(C.TH).forEach(function (k) { var v = +s[k]; t[k] = s[k] !== "" && s[k] != null && isFinite(v) && v >= 0 ? v : C.TH[k]; });
    if (!(t.r2 > 0 && t.r2 < 1)) t.r2 = C.TH.r2;
    if (!(t.winH > 0)) t.winH = C.TH.winH;
    t.minPts = Math.max(3, Math.round(t.minPts));
    if (!(t.satFrac > 0 && t.satFrac <= 1)) t.satFrac = C.TH.satFrac;
    if (!(t.lod > 0)) t.lod = C.TH.lod;
    return t;
  };

  // ------------------------------------------------------------------ small stats
  function fin(x) { return x != null && isFinite(x); }
  function mean(a) { var s = 0, n = 0; a.forEach(function (x) { if (fin(x)) { s += x; n++; } }); return n ? s / n : null; }
  function sd(a) {
    var v = a.filter(fin); if (v.length < 2) return null;
    var m = mean(v), s = 0; v.forEach(function (x) { s += (x - m) * (x - m); });
    return Math.sqrt(s / (v.length - 1));
  }
  function median(a) {
    var v = a.filter(fin).sort(function (x, y) { return x - y; }); if (!v.length) return null;
    var k = v.length >> 1; return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
  }
  function mad(a) { var m = median(a); if (m == null) return null; return median(a.filter(fin).map(function (x) { return Math.abs(x - m); })); }
  C.mean = mean; C.sd = sd; C.median = median; C.mad = mad;

  // ordinary least squares of y on x over index list idx
  function ols(x, y, idx) {
    var n = idx.length; if (n < 2) return null;
    var sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    idx.forEach(function (i) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; syy += y[i] * y[i]; });
    var mx = sx / n, my = sy / n, Sxx = sxx - n * mx * mx, Sxy = sxy - n * mx * my, Syy = syy - n * my * my;
    if (!(Sxx > 0)) return null;
    var b = Sxy / Sxx, a = my - b * mx, rss = Math.max(0, Syy - b * Sxy);
    var r2 = Syy > 0 ? 1 - rss / Syy : 1;
    var se = n > 2 ? Math.sqrt(rss / (n - 2) / Sxx) : null;
    return { slope: b, icpt: a, r2: r2, se: se, n: n, t1: x[idx[0]], t2: x[idx[n - 1]], i1: idx[0], i2: idx[n - 1] };
  }
  C.ols = ols;

  // moving median of 3 over the finite values (ends keep their value)
  C.smooth = function (y) {
    var idx = [], out = y.map(function () { return null; });
    y.forEach(function (v, i) { if (fin(v)) idx.push(i); });
    idx.forEach(function (i, k) {
      if (k === 0 || k === idx.length - 1) { out[i] = y[i]; return; }
      var a = y[idx[k - 1]], b = y[i], c = y[idx[k + 1]];
      out[i] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
    });
    return out;
  };

  // trapezoid area of y over t from t[0] to tEnd (finite points only; a partial last interval is interpolated)
  C.auc = function (t, y, tEnd) {
    var idx = []; y.forEach(function (v, i) { if (fin(v) && fin(t[i])) idx.push(i); });
    var s = 0;
    for (var k = 1; k < idx.length; k++) {
      var i0 = idx[k - 1], i1 = idx[k];
      if (tEnd != null && t[i0] >= tEnd) break;
      var x1 = t[i1], y1 = y[i1];
      if (tEnd != null && x1 > tEnd) { y1 = y[i0] + (y[i1] - y[i0]) * (tEnd - t[i0]) / (t[i1] - t[i0]); x1 = tEnd; }
      s += (x1 - t[i0]) * (y[i0] + y1) / 2;
    }
    return s;
  };

  // window length in points for the median interval
  C.winPts = function (t, th) {
    var st = [];
    for (var i = 1; i < t.length; i++) if (t[i] > t[i - 1]) st.push(t[i] - t[i - 1]);
    var dt = median(st) || 1;
    return Math.max(th.minPts, Math.ceil(th.winH / dt - 1e-9) + 1);
  };

  // runs of consecutive indices where ok[i]
  function runs(ok) {
    var out = [], cur = [];
    ok.forEach(function (v, i) { if (v) cur.push(i); else if (cur.length) { out.push(cur); cur = []; } });
    if (cur.length) out.push(cur);
    return out;
  }

  // ------------------------------------------------------------------ µmax by sliding window on ln(OD)
  // t (h), z = ln(OD) (null where not usable), ok[i] = point may be in a window. Returns best window or {best: null, bestR2}.
  C.slide = function (t, z, ok, w, r2min, extend) {
    var best = null, bestR2 = null;
    runs(ok).forEach(function (run) {
      for (var k = 0; k + w <= run.length; k++) {
        var f = ols(t, z, run.slice(k, k + w));
        if (!f) continue;
        if (bestR2 == null || f.r2 > bestR2) bestR2 = f.r2;
        if (f.slope > 0 && f.r2 >= r2min && (!best || f.slope > best.slope)) { best = f; best.run = run; best.k = k; }
      }
    });
    if (!best) return { best: null, bestR2: bestR2, w: w };
    var mu0 = best.slope, fit = best, lo = best.k, hi = best.k + w - 1, run = best.run;
    if (extend) {
      // grow the window while the slope stays within 10% of the best window's and R² stays ≥ r2min
      for (;;) {
        var cand = [];
        if (lo > 0) cand.push([lo - 1, hi]);
        if (hi < run.length - 1) cand.push([lo, hi + 1]);
        var pick = null;
        cand.forEach(function (c) {
          var f = ols(t, z, run.slice(c[0], c[1] + 1));
          if (f && f.r2 >= r2min && Math.abs(f.slope - mu0) <= 0.1 * mu0 && (!pick || f.r2 > pick.f.r2)) pick = { c: c, f: f };
        });
        if (!pick) break;
        lo = pick.c[0]; hi = pick.c[1]; fit = pick.f;
      }
    }
    var out = { slope: fit.slope, icpt: fit.icpt, r2: fit.r2, se: fit.se, n: fit.n, t1: fit.t1, t2: fit.t2, i1: fit.i1, i2: fit.i2, slopeMax: mu0 };
    return { best: out, bestR2: bestR2, w: w };
  };

  // local growth rate (slope of ln OD over w points centred on each point) — for diauxie
  C.rates = function (t, z, ok, w) {
    var out = t.map(function () { return null; }), h = Math.floor(w / 2);
    runs(ok).forEach(function (run) {
      for (var k = h; k + h < run.length; k++) {
        var f = ols(t, z, run.slice(k - h, k + h + 1));
        if (f) out[run[k]] = f.slope;
      }
    });
    return out;
  };

  // two separated peaks in the local rate → diauxie
  C.diauxie = function (t, r, th) {
    var idx = []; r.forEach(function (v, i) { if (fin(v)) idx.push(i); });
    if (idx.length < 5) return null;
    var p1 = idx[0];
    idx.forEach(function (i) { if (r[i] > r[p1]) p1 = i; });
    if (!(r[p1] > 0)) return null;
    var best = null;
    // local maxima (plateaus allowed) at least 1 h from the main peak
    for (var k = 1; k < idx.length - 1; k++) {
      var i = idx[k];
      if (!(r[i] >= r[idx[k - 1]] && r[i] >= r[idx[k + 1]] && r[i] > 0)) continue;
      if (Math.abs(t[i] - t[p1]) < 1 || r[i] < th.diaux / 100 * r[p1]) continue;
      // the dip between the two peaks
      var a = Math.min(i, p1), b = Math.max(i, p1), dip = Infinity;
      idx.forEach(function (j) { if (j > a && j < b) dip = Math.min(dip, r[j]); });
      if (!(dip < 0.5 * r[i])) continue;
      if (!best || r[i] > r[best]) best = i;
    }
    if (best == null) return null;
    return { t1: t[p1], mu1: r[p1], t2: t[best], mu2: r[best] };
  };

  // single-point spikes: second difference far outside the robust noise
  // residual from the 3-point moving median, beyond k robust SDs and beyond 0.03 OD and 5% of the local OD
  C.spikes = function (y, k) {
    var ys = C.smooth(y), d = [];
    y.forEach(function (v, i) { if (fin(v) && fin(ys[i])) d.push({ i: i, d: v - ys[i], y: ys[i] }); });
    if (d.length < 5) return [];
    var noise = 1.4826 * (mad(d.map(function (q) { return q.d; })) || 0);
    return d.filter(function (q) { return Math.abs(q.d) > Math.max(k * noise, 0.03, 0.05 * Math.abs(q.y)); }).map(function (q) { return q.i; });
  };

  // ------------------------------------------------------------------ models (Levenberg–Marquardt, numeric Jacobian)
  function lmFit(f, th0, pts) {
    var np = th0.length, th = th0.slice(), lambda = 1e-3, converged = false;
    function ssr(t) { var s = 0; for (var i = 0; i < pts.length; i++) { var r = pts[i].y - f(t, pts[i].x); s += r * r; } return s; }
    function jac(t) {
      return pts.map(function (p) {
        return t.map(function (v, k) {
          var h = 1e-6 * Math.max(1, Math.abs(v)), tp = t.slice(), tm = t.slice();
          tp[k] = v + h; tm[k] = v - h;
          return (f(tp, p.x) - f(tm, p.x)) / (2 * h);
        });
      });
    }
    var S = ssr(th);
    if (!isFinite(S)) return null;
    for (var it = 0; it < 300; it++) {
      var J = jac(th), JtJ = [], Jtr = [];
      for (var a = 0; a < np; a++) { JtJ.push(new Array(np).fill(0)); Jtr.push(0); }
      pts.forEach(function (p, i) {
        var r = p.y - f(th, p.x);
        for (var a2 = 0; a2 < np; a2++) { Jtr[a2] += J[i][a2] * r; for (var b = 0; b < np; b++) JtJ[a2][b] += J[i][a2] * J[i][b]; }
      });
      var improved = false;
      for (var tries = 0; tries < 30; tries++) {
        var M = JtJ.map(function (row, k) { var c = row.slice(); c[k] += lambda * (row[k] > 0 ? row[k] : 1e-12); return c; });
        var step = E.solve(M, Jtr);
        if (!step) { lambda *= 10; continue; }
        var tn = th.map(function (v, k) { return v + step[k]; }), Sn = ssr(tn);
        if (isFinite(Sn) && Sn <= S) {
          var rel = Math.max.apply(null, tn.map(function (v, k) { return Math.abs(v - th[k]) / (Math.abs(th[k]) + 1e-8); }));
          var dS = S - Sn;
          th = tn; S = Sn; lambda = Math.max(lambda / 10, 1e-12); improved = true;
          if (dS <= 1e-12 * (S + 1e-30) && rel < 1e-8) converged = true;
          break;
        }
        lambda *= 10;
      }
      if (!improved) { converged = true; break; }
      if (converged) break;
    }
    // covariance of theta
    var J2 = jac(th), JtJ2 = [];
    for (var a3 = 0; a3 < np; a3++) JtJ2.push(new Array(np).fill(0));
    J2.forEach(function (row) { for (var a4 = 0; a4 < np; a4++) for (var b2 = 0; b2 < np; b2++) JtJ2[a4][b2] += row[a4] * row[b2]; });
    var inv = E.invert(JtJ2), dof = pts.length - np, s2 = dof > 0 ? S / dof : null;
    var cov = inv && s2 != null ? inv.map(function (r) { return r.map(function (v) { return v * s2; }); }) : null;
    return { th: th, ssr: S, cov: cov, n: pts.length, converged: converged, aic: pts.length * Math.log(Math.max(S, 1e-300) / pts.length) + 2 * np };
  }
  // logistic (Growthcurver form) on blanked OD: N(t) = K / (1 + ((K − N0)/N0)·e^(−r·t)), t from the first reading
  C.logistic = function (p, t) { return p.K / (1 + (p.K - p.N0) / p.N0 * Math.exp(-p.r * t)); };
  // modified Gompertz (Zwietering 1990) on z = ln(N/N0): z = A·exp(−exp(µ·e·(λ − t)/A + 1))
  C.gompertz = function (p, t) { return p.A * Math.exp(-Math.exp(p.mu * Math.E * (p.lag - t) / p.A + 1)); };
  function seOfLog(fit, k, v) { return fit.cov && fit.cov[k][k] >= 0 ? Math.sqrt(fit.cov[k][k]) * v : null; } // delta method for exp(θ)
  C.fitLogistic = function (t, y, guess) {
    var pts = [];
    y.forEach(function (v, i) { if (fin(v) && v > 0) pts.push({ x: t[i] - t[0], y: v }); });
    if (pts.length < 6) return null;
    var K0 = Math.max.apply(null, pts.map(function (p) { return p.y; })), N00 = Math.max(guess.y0 || pts[0].y, K0 * 1e-3), r0 = guess.mu || 0.5;
    var f = function (th, x) { var K = Math.exp(th[0]), N0 = Math.exp(th[1]), r = Math.exp(th[2]); return K / (1 + (K - N0) / N0 * Math.exp(-r * x)); };
    var best = null;
    [[1, 1, 1], [1, 0.5, 0.7], [1.05, 2, 1.3]].forEach(function (m) {
      var fit = lmFit(f, [Math.log(K0 * m[0]), Math.log(N00 * m[1]), Math.log(r0 * m[2])], pts);
      if (fit && (!best || fit.ssr < best.ssr)) best = fit;
    });
    if (!best) return null;
    var K = Math.exp(best.th[0]), N0 = Math.exp(best.th[1]), r = Math.exp(best.th[2]);
    return { model: "logistic", K: K, N0: N0, r: r, seK: seOfLog(best, 0, K), seN0: seOfLog(best, 1, N0), seR: seOfLog(best, 2, r), tmid: Math.log((K - N0) / N0) / r + t[0], td: LN2 / r, ssr: best.ssr, aic: best.aic, n: best.n, converged: best.converged, t0: t[0] };
  };
  C.fitGompertz = function (t, y, y0, guess) {
    var pts = [];
    if (!(y0 > 0)) return null;
    y.forEach(function (v, i) { if (fin(v) && v > 0) pts.push({ x: t[i], y: Math.log(v / y0) }); });
    if (pts.length < 6) return null;
    var A0 = Math.max(0.1, Math.max.apply(null, pts.map(function (p) { return p.y; }))), mu0 = guess.mu || 0.5, l0 = guess.lag != null ? guess.lag : t[0];
    var f = function (th, x) { var A = Math.exp(th[0]), mu = Math.exp(th[1]); return A * Math.exp(-Math.exp(mu * Math.E * (th[2] - x) / A + 1)); };
    var best = null;
    [[1, 1, 0], [1, 0.7, 0.5], [1.1, 1.3, -0.5]].forEach(function (m) {
      var fit = lmFit(f, [Math.log(A0 * m[0]), Math.log(mu0 * m[1]), l0 + m[2]], pts);
      if (fit && (!best || fit.ssr < best.ssr)) best = fit;
    });
    if (!best) return null;
    var A = Math.exp(best.th[0]), mu = Math.exp(best.th[1]);
    return { model: "gompertz", A: A, mu: mu, lag: best.th[2], seA: seOfLog(best, 0, A), seMu: seOfLog(best, 1, mu), seLag: best.cov ? Math.sqrt(Math.max(0, best.cov[2][2])) : null, td: LN2 / mu, ssr: best.ssr, aic: best.aic, n: best.n, converged: best.converged, y0: y0 };
  };

  // ------------------------------------------------------------------ one well
  // t: hours; yb: blanked OD (path-corrected if asked); raw: raw OD; sat: overflow flags
  // o: {th, over: {t1, t2} | null, models: bool, tAUC: h | null}
  C.fitWell = function (t, yb, raw, sat, o) {
    var th = o.th, flags = [], out = { flags: flags };
    var y = yb.map(function (v, i) { return fin(v) && !(sat && sat[i]) ? v : null; });
    var valid = y.filter(fin).length;
    out.nPts = valid;
    if (valid < 3) { flags.push({ code: "nodata", sev: "bad" }); out.verdict = "fail"; return out; }
    var ys = C.smooth(y);
    var first = []; y.forEach(function (v) { if (fin(v) && first.length < 3) first.push(v); });
    var y0 = median(first);
    out.y0 = y0;
    var iMax = -1; ys.forEach(function (v, i) { if (fin(v) && (iMax < 0 || v > ys[iMax])) iMax = i; });
    out.maxOD = ys[iMax]; out.tMax = t[iMax];
    var last = -1; ys.forEach(function (v, i) { if (fin(v)) last = i; });
    out.finalOD = ys[last];
    out.dOD = out.maxOD - y0;
    out.auc = C.auc(t, y, o.tAUC);
    var rawMax = null; raw.forEach(function (v) { if (fin(v) && (rawMax == null || v > rawMax)) rawMax = v; });
    out.rawMax = rawMax;
    var nSat = sat ? sat.filter(Boolean).length : 0;
    if (nSat || (rawMax != null && rawMax >= th.satOD)) flags.push({ code: "sat", sev: "warn", raw: rawMax, n: nSat });
    var sp = C.spikes(y, th.spike);
    if (sp.length) flags.push({ code: "spike", sev: "warn", n: sp.length, at: sp.map(function (i) { return t[i]; }) });
    out.spikes = sp;
    if (out.dOD < th.noGrowth) { flags.unshift({ code: "nogrowth", sev: "bad", d: out.dOD }); out.verdict = "nogrowth"; out.mu = null; return finishVerdict(out); }
    if (out.maxOD > 0 && (out.maxOD - out.finalOD) / out.maxOD * 100 > th.decline) flags.push({ code: "decline", sev: "info", pct: (out.maxOD - out.finalOD) / out.maxOD * 100 });

    // ln OD and the points a window may use
    var z = y.map(function (v) { return fin(v) && v >= th.lod ? Math.log(v) : null; });
    var upper = th.satFrac * out.maxOD;
    var ok = y.map(function (v, i) { return z[i] != null && v <= upper; });
    var w = C.winPts(t, th);
    out.w = w;
    var win;
    if (o.over && fin(o.over.t1) && fin(o.over.t2) && o.over.t2 > o.over.t1) {
      var idx = []; z.forEach(function (v, i) { if (v != null && t[i] >= o.over.t1 - 1e-9 && t[i] <= o.over.t2 + 1e-9) idx.push(i); });
      var f = ols(t, z, idx);
      win = f ? { slope: f.slope, icpt: f.icpt, r2: f.r2, se: f.se, n: f.n, t1: f.t1, t2: f.t2, i1: f.i1, i2: f.i2, manual: true } : null;
      if (win) flags.push({ code: "manual", sev: "info" });
      else flags.push({ code: "manualbad", sev: "warn" });
      if (win && !(win.slope > 0)) { flags.push({ code: "manualneg", sev: "bad" }); }
    } else {
      var s = C.slide(t, z, ok, w, th.r2, false);
      win = s.best;
      if (!win) {
        var nOk = ok.filter(Boolean).length;
        flags.unshift(nOk < w ? { code: "toofew", sev: "bad", n: nOk, w: w } : { code: "nowin", sev: "bad", r2: s.bestR2 });
      }
    }
    if (valid < 2 * w) flags.push({ code: "fewpts", sev: "warn", n: valid, w: w });
    out.win = win || null;
    if (win && win.slope > 0) {
      out.mu = win.slope; out.seMu = win.se; out.r2 = win.r2;
      out.td = LN2 / win.slope;
      // lag: where the tangent at µmax crosses the starting level
      var yStart = y0, lodStart = false;
      if (!(yStart > 0)) { yStart = th.lod; lodStart = true; }
      var lag = (Math.log(yStart) - win.icpt) / win.slope;
      out.lagRaw = lag;
      if (lodStart) flags.push({ code: "lodstart", sev: "info", y0: y0 });
      var firstOk = -1; y.forEach(function (v, i) { if (fin(v) && firstOk < 0) firstOk = i; });
      if (lag < t[0] || win.i1 === firstOk) { flags.push({ code: "fromstart", sev: "warn" }); lag = Math.max(lag, t[0]); }
      out.lag = lag - t[0];
      out.gens = out.maxOD > 0 && y0 > 0 ? Math.log(out.maxOD / y0) / LN2 : null;
    } else { out.mu = null; }
    // diauxie from the local growth rate (no satFrac cap: the second phase is above the first plateau)
    var floor = Math.max(th.lod, 0.05 * out.maxOD);
    var zs = ys.map(function (v) { return fin(v) && v >= floor ? Math.log(v) : null; });
    var rr = C.rates(t, zs, zs.map(function (v) { return v != null; }), w);
    out.rates = rr;
    var di = C.diauxie(t, rr, th);
    if (di) { flags.push({ code: "diauxie", sev: "info", t1: di.t1, mu1: di.mu1, t2: di.t2, mu2: di.mu2 }); out.diauxie = di; }
    if (o.models) {
      out.logistic = C.fitLogistic(t, y, { y0: y0, mu: out.mu });
      out.gompertz = C.fitGompertz(t, y, y0 > 0 ? y0 : th.lod, { mu: out.mu, lag: out.lag != null ? out.lag + t[0] : null });
      if (out.mu && out.gompertz && out.gompertz.converged && Math.abs(out.gompertz.mu - out.mu) / out.mu * 100 > th.modelDiff) flags.push({ code: "modeldiff", sev: "warn", mu: out.gompertz.mu });
    }
    return finishVerdict(out);
  };
  function finishVerdict(out) {
    if (out.verdict === "nogrowth") return out;
    if (!out.mu) out.verdict = "fail";
    else out.verdict = out.flags.some(function (f) { return f.sev === "warn" || f.sev === "bad"; }) ? "check" : "ok";
    return out;
  }

  // ------------------------------------------------------------------ path length
  // well areas (cm²), approximate; L = V / A
  C.AREAS = { "96": 0.32, "96h": 0.16, "384": 0.056, "48": 0.95, "24": 1.9 };
  C.pathCm = function (volUl, area) { return volUl > 0 && area > 0 ? volUl / 1000 / area : null; };

  // ------------------------------------------------------------------ the whole plate
  // inp: {t, wells:{w:raw[]}, sat:{w:bool[]}, layout:{w:{t:"smp",g}|{t:"blk"}}, groups:{id:{name}}, ex:{w:1}, over:{w:{t1,t2}},
  //       set:{blank:"plate"|"start"|"const"|"none", blankConst, path:{on, vol, area}, models, tAUC, ref, th}}
  C.analyse = function (inp) {
    var set = inp.set || {}, th = C.th(set), t = inp.t, nT = t.length, plateFlags = [];
    var layout = inp.layout || {}, ex = inp.ex || {}, wells = inp.wells || {};
    var have = function (w) { return wells[w] && !ex[w]; };
    // blank wells and their own check
    var blanks = Object.keys(layout).filter(function (w) { return layout[w].t === "blk" && have(w); });
    var blankInfo = {};
    blanks.forEach(function (w) {
      var y = wells[w].map(function (v, i) { return fin(v) && !(inp.sat[w] && inp.sat[w][i]) ? v : null; }), ys = C.smooth(y);
      var first = []; y.forEach(function (v) { if (fin(v) && first.length < 3) first.push(v); });
      var lastv = []; for (var i = y.length - 1; i >= 0 && lastv.length < 3; i--) if (fin(y[i])) lastv.unshift(y[i]);
      var mx = null; ys.forEach(function (v) { if (fin(v) && (mx == null || v > mx)) mx = v; });
      var d = mx != null && first.length ? mx - median(first) : null;
      blankInfo[w] = { d: d, drift: lastv.length && first.length ? median(lastv) - median(first) : null, contam: d != null && d >= th.contam };
    });
    var goodBlanks = blanks.filter(function (w) { return !blankInfo[w].contam; });
    var contamBlanks = blanks.filter(function (w) { return blankInfo[w].contam; });
    if (contamBlanks.length) plateFlags.push({ code: "contam", sev: "bad", wells: contamBlanks });
    var mode = set.blank || "plate", blankVec = null, blankNote = null;
    if (mode === "plate") {
      if (!goodBlanks.length) { mode = "start"; blankNote = blanks.length ? "allcontam" : "noblank"; plateFlags.push({ code: blankNote, sev: "warn" }); }
      else {
        blankVec = [];
        for (var i = 0; i < nT; i++) blankVec.push(mean(goodBlanks.map(function (w) { return inp.sat[w] && inp.sat[w][i] ? null : wells[w][i]; })));
        var drift = mean(goodBlanks.map(function (w) { return blankInfo[w].drift; }));
        if (drift != null && Math.abs(drift) > th.evap) plateFlags.push({ code: "evap", sev: "warn", drift: drift });
      }
    }
    var path = set.path && set.path.on ? C.pathCm(+set.path.vol, +set.path.area) : null;
    var corr = path ? 1 / path : 1;
    var blanked = function (w) {
      var raw = wells[w], out;
      if (mode === "plate") out = raw.map(function (v, i) { return fin(v) && fin(blankVec[i]) ? v - blankVec[i] : null; });
      else if (mode === "const") { var c = +set.blankConst || 0; out = raw.map(function (v) { return fin(v) ? v - c : null; }); }
      else if (mode === "start") {
        var first = []; raw.forEach(function (v) { if (fin(v) && first.length < 3) first.push(v); });
        var b = first.length ? Math.min.apply(null, first) : 0;
        // keep the starting density: subtract the start minus the detection limit, so ln is defined at t0
        out = raw.map(function (v) { return fin(v) ? v - b + th.lod : null; });
      } else out = raw.slice();
      return out.map(function (v) { return v == null ? null : v * corr; });
    };
    var res = { th: th, mode: mode, blankNote: blankNote, blankVec: blankVec, blanks: blankInfo, goodBlanks: goodBlanks, path: path, plateFlags: plateFlags, wells: {}, groups: [] };
    var tAUC = set.tAUC != null && set.tAUC !== "" && isFinite(+set.tAUC) && +set.tAUC > t[0] ? +set.tAUC : null;
    res.tAUC = tAUC;
    Object.keys(layout).forEach(function (w) {
      var L = layout[w];
      if (L.t !== "smp" || !wells[w]) return;
      var yb = blanked(w);
      var r = C.fitWell(t, yb, wells[w], inp.sat[w], { th: th, over: inp.over && inp.over[w], models: !!set.models, tAUC: tAUC });
      r.yb = yb; r.g = L.g; r.ex = !!ex[w];
      res.wells[w] = r;
    });
    // groups
    var gids = Object.keys(inp.groups || {});
    gids.forEach(function (g) {
      var ws = Object.keys(res.wells).filter(function (w) { return res.wells[w].g === g; }).sort(wellSort);
      var used = ws.filter(function (w) { return !res.wells[w].ex; });
      var grow = used.filter(function (w) { return res.wells[w].mu != null; });
      var col = function (k, list) { return (list || grow).map(function (w) { return res.wells[w][k]; }); };
      var st = function (k, list) { var v = col(k, list).filter(fin); var m = mean(v), s = sd(v); return { mean: m, sd: s, cv: m && s != null ? 100 * s / Math.abs(m) : null, n: v.length, values: v }; };
      var o = { id: g, name: (inp.groups[g] && inp.groups[g].name) || g, wells: ws, used: used, grow: grow,
        nogrowth: used.filter(function (w) { return res.wells[w].verdict === "nogrowth"; }),
        failed: used.filter(function (w) { return res.wells[w].verdict === "fail"; }),
        ok: used.filter(function (w) { return res.wells[w].verdict === "ok"; }) };
      o.mu = st("mu"); o.lag = st("lag"); o.maxOD = st("maxOD", used); o.auc = st("auc", used); o.dOD = st("dOD", used);
      o.td = o.mu.mean ? LN2 / o.mu.mean : null;
      o.tdSd = o.mu.mean && o.mu.sd != null ? LN2 * o.mu.sd / (o.mu.mean * o.mu.mean) : null; // delta method
      // replicate that disagrees: |µ − median| > 3.5 × scaled MAD and > 15% of the median (n ≥ 3)
      o.outliers = [];
      if (grow.length >= 3) {
        var mus = col("mu"), md = median(mus), s = 1.4826 * mad(mus);
        if (s > 0) grow.forEach(function (w) { if (Math.abs(res.wells[w].mu - md) > Math.max(3.5 * s, 0.15 * md)) { o.outliers.push(w); res.wells[w].flags.push({ code: "outlier", sev: "warn", med: md }); if (res.wells[w].verdict === "ok") res.wells[w].verdict = "check"; } });
      }
      o.verdict = !used.length ? "empty" : !grow.length ? (o.nogrowth.length === used.length ? "nogrowth" : "fail") : grow.every(function (w) { return res.wells[w].verdict === "ok"; }) && grow.length === used.length ? "ok" : "check";
      res.groups.push(o);
    });
    // reference group comparison (Welch t-test on per-well µmax)
    var ref = res.groups.filter(function (o) { return o.id === set.ref; })[0];
    res.ref = ref ? ref.id : null;
    if (ref && ref.mu.mean) res.groups.forEach(function (o) {
      if (o === ref || !o.mu.mean) return;
      o.rel = o.mu.mean / ref.mu.mean;
      if (o.mu.n >= 2 && ref.mu.n >= 2) {
        var a = o.mu.sd * o.mu.sd / o.mu.n, b = ref.mu.sd * ref.mu.sd / ref.mu.n;
        o.relSd = o.rel * Math.sqrt(Math.pow(o.mu.sd / o.mu.mean, 2) + Math.pow(ref.mu.sd / ref.mu.mean, 2));
        if (a + b > 0) {
          var tt = (o.mu.mean - ref.mu.mean) / Math.sqrt(a + b), df = (a + b) * (a + b) / (a * a / (o.mu.n - 1) + b * b / (ref.mu.n - 1));
          o.t = tt; o.df = df; o.p = E.pF(tt * tt, 1, df);
        }
      }
    });
    return res;
  };
  function wellSort(a, b) {
    var p = /^([A-P])(\d+)$/.exec(a), q = /^([A-P])(\d+)$/.exec(b);
    if (!p || !q) return a < b ? -1 : 1;
    return p[1].charCodeAt(0) - q[1].charCodeAt(0) || +p[2] - +q[2];
  }
  C.wellSort = wellSort;

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  if (root) root.LMGC = C;
})(typeof window !== "undefined" ? window : null);
