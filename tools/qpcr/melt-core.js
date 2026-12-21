/* labmate.tools — 2.5 qPCR, MELT CURVE tab: reading melt exports, −dF/dT, peaks, Tm and checks.
   Pure functions on window.LMMelt. Uses window.LMQ (qpcr-core.js) for text decoding, CSV/TSV grids and .xlsx/.rdml unzipping.
   Nothing is uploaded: every file is read in the browser. */
(function () {
  "use strict";
  var root = typeof window !== "undefined" ? window : globalThis;
  var Q = root.LMQ;
  var M = {};
  M.ALGO = "labmate-qpcr-melt-1";
  // judgement thresholds (strings, as typed on the page)
  M.DEFAULTS = { minPeak: "10", second: "15", dimerGap: "5", shift: "1", rep: "0.5" };
  M.PRODUCT_WIN = 2.0;   // a peak within ± 2 °C of the gene's Tm is the same product
  M.EDGE = 1.0;          // peaks closer than 1 °C to either end of the melt are not called
  M.PRED_TOL = 3.0;      // predicted vs observed Tm: say so only beyond ± 3 °C

  // ===================================================================
  // 1. Small numeric helpers
  // ===================================================================
  function median(a) {
    var b = a.filter(function (x) { return isFinite(x); }).sort(function (x, y) { return x - y; });
    if (!b.length) return NaN;
    var m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function sd(a) {
    var b = a.filter(function (x) { return isFinite(x); });
    if (b.length < 2) return NaN;
    var m = b.reduce(function (s, x) { return s + x; }, 0) / b.length;
    return Math.sqrt(b.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (b.length - 1));
  }
  M.median = median; M.sd = sd;
  function num(s) {
    if (typeof s === "number") return isFinite(s) ? s : NaN;
    s = String(s == null ? "" : s).trim().replace(/\u2212/g, "-");
    if (!s) return NaN;
    if (/^-?\d{1,3}(\.\d{3})*,\d+$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); // decimal comma
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return NaN;
    return parseFloat(s);
  }
  M.num = num;

  // Savitzky–Golay, quadratic: smoothing and first derivative over a window of 2·half + 1 points.
  // At the ends the window shrinks; with half 0 the value itself (or a one-sided difference) is used.
  function sgSmooth(y, half) {
    var n = y.length, out = new Array(n);
    for (var i = 0; i < n; i++) {
      var m = Math.min(half, i, n - 1 - i);
      if (m < 1) { out[i] = y[i]; continue; }
      var den = (2 * m - 1) * (2 * m + 1) * (2 * m + 3), s = 0;
      for (var k = -m; k <= m; k++) s += (3 * (3 * m * m + 3 * m - 1) - 15 * k * k) * y[i + k];
      out[i] = s / den;
    }
    return out;
  }
  function sgDeriv(y, half, h) {
    var n = y.length, out = new Array(n);
    for (var i = 0; i < n; i++) {
      var m = Math.min(half, i, n - 1 - i);
      if (m < 1) { out[i] = i === 0 ? (y[1] - y[0]) / h : (y[n - 1] - y[n - 2]) / h; continue; }
      var den = m * (m + 1) * (2 * m + 1), s = 0;
      for (var k = -m; k <= m; k++) s += 3 * k * y[i + k];
      out[i] = s / den / h;
    }
    return out;
  }
  M.sgSmooth = sgSmooth; M.sgDeriv = sgDeriv;

  // ===================================================================
  // 2. One well: put the curve on an even temperature grid, −dF/dT, peaks
  // ===================================================================
  // curve: {t:[], f:[] or null (raw fluorescence), d:[] or null (derivative as exported)}
  M.prepare = function (curve) {
    var src = curve.d && curve.d.length ? "d" : "f";
    var ys = curve[src] || [], pts = [];
    for (var i = 0; i < curve.t.length; i++) {
      var T = +curve.t[i], v = +ys[i];
      if (isFinite(T) && isFinite(v)) pts.push([T, v, curve.f && isFinite(+curve.f[i]) ? +curve.f[i] : NaN]);
    }
    pts.sort(function (a, b) { return a[0] - b[0]; });
    var P = []; // average repeated temperatures
    pts.forEach(function (p) {
      var last = P[P.length - 1];
      if (last && Math.abs(last[0] - p[0]) < 1e-6) { last[3]++; last[1] += (p[1] - last[1]) / last[3]; last[2] += (p[2] - last[2]) / last[3]; }
      else P.push([p[0], p[1], p[2], 1]);
    });
    if (P.length < 8) return null;
    var span = P[P.length - 1][0] - P[0][0];
    if (!(span >= 5)) return null;
    var steps = [];
    for (i = 1; i < P.length; i++) steps.push(P[i][0] - P[i - 1][0]);
    var h = median(steps), irregular = steps.some(function (s) { return Math.abs(s - h) > 0.25 * h; });
    var maxN = 1500;
    if (span / h + 1 > maxN) { h = span / (maxN - 1); irregular = true; }
    var t = [], y = [], f = [];
    if (!irregular) { P.forEach(function (p) { t.push(p[0]); y.push(p[1]); f.push(p[2]); }); h = span / (P.length - 1); }
    else {
      var n = Math.floor(span / h + 1e-9) + 1, j = 0;
      for (i = 0; i < n; i++) {
        var x = P[0][0] + i * h;
        while (j < P.length - 2 && P[j + 1][0] < x) j++;
        var a = P[j], b = P[j + 1], w = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
        w = Math.max(0, Math.min(1, w));
        t.push(x); y.push(a[1] + w * (b[1] - a[1])); f.push(a[2] + w * (b[2] - a[2]));
      }
    }
    var d;
    if (src === "f") {
      var half = Math.max(1, Math.round(0.5 / h));
      d = sgSmooth(sgDeriv(y, half, h).map(function (v) { return -v; }), half);
    } else {
      // exported derivative: make peaks point up (some software writes dF/dT, not −dF/dT)
      var hi = Math.max.apply(null, y), lo = Math.min.apply(null, y);
      var flip = Math.abs(lo) > Math.abs(hi) * 1.5 && lo < 0;
      d = sgSmooth(flip ? y.map(function (v) { return -v; }) : y, Math.max(0, Math.round(0.3 / h)));
    }
    var raw = src === "f" ? y : (f.some(function (v) { return isFinite(v); }) ? f : null);
    return { t: t, d: d, raw: raw, h: h, src: src === "f" ? "computed" : "exported" };
  };

  // robust noise of a (smooth) trace: spread of the second difference
  M.noise = function (y) {
    var r = [];
    for (var i = 1; i < y.length - 1; i++) r.push(Math.abs(y[i] - (y[i - 1] + y[i + 1]) / 2));
    return 1.4826 * median(r) / Math.sqrt(1.5);
  };

  // local maxima with prominence and width at half prominence (as scipy.signal.find_peaks / peak_prominences / peak_widths)
  M.peaks = function (t, y, edge) {
    edge = edge == null ? M.EDGE : edge;
    var n = y.length, out = [];
    for (var i = 1; i < n - 1; i++) {
      if (!(y[i] > y[i - 1])) continue;
      var j = i;
      while (j < n - 1 && y[j + 1] === y[i]) j++;   // flat top: take its middle
      if (j >= n - 1 || !(y[j + 1] < y[i])) { i = j; continue; }
      var c = (i + j) >> 1;
      i = j;
      if (t[c] - t[0] < edge || t[n - 1] - t[c] < edge) continue;
      var L = c, lmin = y[c];
      while (L > 0 && y[L - 1] <= y[c]) { L--; if (y[L] < lmin) lmin = y[L]; }
      var R = c, rmin = y[c];
      while (R < n - 1 && y[R + 1] <= y[c]) { R++; if (y[R] < rmin) rmin = y[R]; }
      var base = Math.max(lmin, rmin), prom = y[c] - base;
      // Tm: vertex of the parabola through the top three points
      var tm = t[c];
      if (c > 0 && c < n - 1) {
        var den = y[c - 1] - 2 * y[c] + y[c + 1];
        if (den < 0) { var off = 0.5 * (y[c - 1] - y[c + 1]) / den; if (Math.abs(off) <= 1) tm = t[c] + off * (t[c + 1] - t[c]); }
      }
      var half = y[c] - prom / 2, a = c, b = c;
      while (a > L && y[a] > half) a--;
      while (b < R && y[b] > half) b++;
      var tl = y[a] === y[a + 1] ? t[a] : t[a] + (half - y[a]) / (y[a + 1] - y[a]) * (t[a + 1] - t[a]);
      var tr = y[b] === y[b - 1] ? t[b] : t[b - 1] + (y[b - 1] - half) / (y[b - 1] - y[b]) * (t[b] - t[b - 1]);
      // size: height above the lower of the two minima within ± 5 °C. Prominence alone shrinks a peak that sits on the
      // shoulder of a bigger one; size keeps it, and prominence still has to clear the noise for the peak to count.
      var lo2 = y[c], hi2 = y[c];
      for (var s = c; s >= 0 && t[c] - t[s] <= 5; s--) lo2 = Math.min(lo2, y[s]);
      for (s = c; s < n && t[s] - t[c] <= 5; s++) hi2 = Math.min(hi2, y[s]);
      out.push({ i: c, tm: tm, height: y[c], prom: prom, size: y[c] - Math.min(lo2, hi2), width: Math.max(0, tr - tl) });
    }
    return out;
  };

  // ===================================================================
  // 3. The plate: peaks called per gene, Tm, flags, gene verdicts
  // ===================================================================
  function thr(th, k) { var v = num(th && th[k]); return isFinite(v) && v >= 0 ? v : num(M.DEFAULTS[k]); }
  M.thr = thr;
  // inp: {wells:[{uid, well, sample, target, task ("unknown"|"ntc"|"standard"), cq, excluded, curve:{t,f,d}}], th, amplicons:{gene: seq}, chem}
  M.analyze = function (inp) {
    var th = inp.th || {};
    var minPeak = thr(th, "minPeak") / 100, second = thr(th, "second") / 100, gap = thr(th, "dimerGap"), shift = thr(th, "shift"), repMax = thr(th, "rep");
    var wells = inp.wells.map(function (w) {
      var p = M.prepare(w.curve);
      var o = { uid: w.uid, well: w.well, label: w.label || w.well, sample: w.sample || "", target: w.target || "", task: w.task || "unknown", cq: w.cq, excluded: !!w.excluded, prep: p, all: [], peaks: [], flags: [] };
      if (p) { o.noise = M.noise(p.d); o.all = M.peaks(p.t, p.d); }
      else o.flags.push(["NO CURVE", "Fewer than 8 readings or less than 5 °C of melt — nothing to analyse.", "bad"]);
      o.maxSize = o.all.reduce(function (m, k) { return Math.max(m, k.size); }, 0);
      return o;
    });
    // a gene with no sample wells (only NTCs open) is judged against the plate's typical peak
    var Hplate = median(wells.filter(function (w) { return !w.excluded && w.prep && w.task !== "ntc"; }).map(function (w) { return w.maxSize; }).filter(function (x) { return x > 0; }));
    var byGene = {};
    wells.forEach(function (w) { (byGene[w.target] = byGene[w.target] || []).push(w); });
    var genes = Object.keys(byGene).sort(function (a, b) { return a === "" ? 1 : b === "" ? -1 : a.localeCompare(b); }).map(function (g) {
      var ws = byGene[g], used = ws.filter(function (w) { return !w.excluded && w.prep; });
      var samp = used.filter(function (w) { return w.task !== "ntc"; });
      var H = median(samp.map(function (w) { return w.maxSize; }).filter(function (x) { return x > 0; }));
      if (!isFinite(H)) H = isFinite(Hplate) ? Hplate : median(used.map(function (w) { return w.maxSize; }).filter(function (x) { return x > 0; }));
      if (!isFinite(H)) H = 0;
      // peaks that count: tall enough against the gene's typical peak, the noise, and the well's own main peak
      ws.forEach(function (w) {
        if (!w.prep) return;
        var pfloor = Math.max(4 * (w.noise || 0), 0.25 * minPeak * H), sfloor = Math.max(minPeak * H, pfloor);
        var cand = w.all.filter(function (k) { return k.prom >= pfloor && k.size >= sfloor && k.size > 0; }).sort(function (a, b) { return b.size - a.size; });
        var top = cand.length ? cand[0].size : 0;
        w.peaks = cand.filter(function (k) { return k.size >= second * top; }).map(function (k) { return { tm: k.tm, size: k.size, prom: k.prom, height: k.height, width: k.width, rel: top ? k.size / top : 0, ofGene: H ? k.size / H : 0 }; });
        w.main = w.peaks[0] || null;
      });
      // the gene's Tm: median of the main peaks of the sample wells (the strongest half, so weak dimer-only wells don't pull it)
      var mains = samp.filter(function (w) { return w.main && w.main.ofGene >= 0.5; }).map(function (w) { return w.main.tm; });
      if (!mains.length) mains = samp.filter(function (w) { return w.main; }).map(function (w) { return w.main.tm; });
      var tmG = median(mains);
      var widthG = median(samp.filter(function (w) { return w.main; }).map(function (w) { return w.main.width; }));
      // classify every peak
      ws.forEach(function (w) {
        w.peaks.forEach(function (k) {
          var dT = k.tm - tmG;
          k.kind = !isFinite(tmG) ? "product" : Math.abs(dT) <= M.PRODUCT_WIN ? "product" : dT <= -gap ? "dimer" : "other";
          k.dT = dT;
        });
      });
      // flags
      ws.forEach(function (w) {
        if (!w.prep) return;
        var pct = function (k) { return Math.round(k.rel * 100) + "% of the main peak"; };
        var C = function (x) { return x.toFixed(1) + " °C"; };
        if (w.task === "ntc") {
          if (!w.peaks.length) { w.flags.push(["CLEAN", "No melt peak in the no-template control.", "ok"]); return; }
          var prod = w.peaks.filter(function (k) { return k.kind === "product"; })[0];
          var dim = w.peaks.filter(function (k) { return k.kind === "dimer"; })[0];
          var oth = w.peaks.filter(function (k) { return k.kind === "other"; })[0];
          if (prod) w.flags.push(["PRODUCT IN NTC", "Peak at " + C(prod.tm) + ", the gene's own product (" + Math.round(prod.ofGene * 100) + "% of a typical sample peak): contamination or genomic DNA.", "bad"]);
          if (dim) w.flags.push(["PRIMER DIMER IN NTC", "Peak at " + C(dim.tm) + ", " + C(-dim.dT).replace(/^/, "") + " below the product. Common in NTCs; it matters if the samples show it too or the NTC Cq is close to theirs.", "info"]);
          if (oth) w.flags.push(["NTC PEAK", "Peak at " + C(oth.tm) + " that is neither the product nor a primer dimer.", "warn"]);
          return;
        }
        if (!w.main) {
          w.flags.push(["NO PEAK", (w.cq != null ? "Cq " + w.cq.toFixed(2) + " but no" : "No") + " melt peak above " + Math.round(minPeak * 100) + "% of this gene's typical peak.", "warn"]);
          return;
        }
        var m = w.main;
        if (m.kind === "dimer") w.flags.push(["ONLY PRIMER DIMER", "The main peak is at " + C(m.tm) + ", " + C(-m.dT) + " below the gene's product: the well made primer dimer, not product.", "bad"]);
        else if (m.kind === "other") w.flags.push(["WRONG PRODUCT", "The main peak is at " + C(m.tm) + ", " + (m.dT > 0 ? "+" : "") + m.dT.toFixed(1) + " °C from the gene's Tm (" + C(tmG) + ").", "bad"]);
        else if (Math.abs(m.dT) > shift) w.flags.push(["Tm SHIFT", "Tm " + C(m.tm) + " is " + (m.dT > 0 ? "+" : "") + m.dT.toFixed(1) + " °C from the gene's " + C(tmG) + " (limit " + shift + " °C).", "warn"]);
        w.peaks.slice(1).forEach(function (k) {
          if (k.kind === "dimer") w.flags.push(["PRIMER DIMER", "Second peak at " + C(k.tm) + " (" + pct(k) + "), " + C(-k.dT) + " below the product.", "warn"]);
          else w.flags.push(["DOUBLE PEAK", "Second peak at " + C(k.tm) + " (" + pct(k) + "): a second product, or a product that melts in two steps.", "bad"]);
        });
        if (isFinite(widthG) && m.kind === "product" && m.width > Math.max(1.4 * widthG, widthG + 0.8)) w.flags.push(["BROAD PEAK", "Peak width " + m.width.toFixed(1) + " °C against " + widthG.toFixed(1) + " °C for this gene: possibly two products melting close together.", "info"]);
      });
      // replicate wells (same sample and gene) should give the same Tm
      var reps = {};
      samp.forEach(function (w) { if (w.main && w.main.kind === "product" && w.sample) (reps[w.sample] = reps[w.sample] || []).push(w); });
      Object.keys(reps).forEach(function (s) {
        var r = reps[s]; if (r.length < 2) return;
        var tms = r.map(function (w) { return w.main.tm; }), rng = Math.max.apply(null, tms) - Math.min.apply(null, tms);
        if (rng > repMax) {
          var md = median(tms), far = r.slice().sort(function (a, b) { return Math.abs(b.main.tm - md) - Math.abs(a.main.tm - md); })[0];
          r.forEach(function (w) { w.flags.push(["REPLICATES DIFFER", "Tm differs by " + rng.toFixed(2) + " °C across the " + r.length + " wells of " + s + (w === far ? " — this well is furthest from the others." : "."), w === far ? "warn" : "info"]); });
        }
      });
      // status per well
      ws.forEach(function (w) {
        var sev = { ok: 0, info: 1, warn: 2, bad: 3 }, worst = 0;
        w.flags.forEach(function (f) { worst = Math.max(worst, sev[f[2]] || 0); });
        w.status = w.excluded ? "excluded" : !w.prep ? "bad" : ["ok", "info", "warn", "bad"][worst];
      });
      // the gene's verdict
      var counted = function (code) { return used.filter(function (w) { return w.flags.some(function (f) { return f[0] === code; }); }).length; };
      var withMain = samp.filter(function (w) { return w.main; });
      var prodTms = withMain.filter(function (w) { return w.main.kind === "product"; }).map(function (w) { return w.main.tm; });
      var ntc = used.filter(function (w) { return w.task === "ntc"; });
      var issues = [];
      ["DOUBLE PEAK", "WRONG PRODUCT", "ONLY PRIMER DIMER", "PRIMER DIMER", "Tm SHIFT", "NO PEAK", "REPLICATES DIFFER"].forEach(function (c) { var k = counted(c); if (k) issues.push([c, k]); });
      var ntcBad = counted("PRODUCT IN NTC"), ntcOther = counted("NTC PEAK"), ntcDimer = counted("PRIMER DIMER IN NTC");
      var gBad = withMain.length && (ntcBad || issues.some(function (x) { return /DOUBLE|WRONG|ONLY/.test(x[0]); }));
      var verdict, vstat;
      if (!samp.length) { verdict = ntc.length ? "Only no-template controls" : "No wells"; vstat = "info"; }
      else if (!withMain.length) { verdict = "No melt peak in any sample well"; vstat = "warn"; }
      else if (!issues.length && !ntcBad && !ntcOther) { verdict = "Single specific product"; vstat = "ok"; }
      else { verdict = "Check: " + issues.concat(ntcBad ? [["PRODUCT IN NTC", ntcBad]] : []).concat(ntcOther ? [["NTC PEAK", ntcOther]] : []).map(function (x) { return x[0].toLowerCase().replace("tm ", "Tm ").replace("ntc", "NTC") + " ×" + x[1]; }).join(", "); vstat = gBad ? "bad" : "warn"; }
      var pred = null;
      var seq = inp.amplicons && inp.amplicons[g];
      if (seq) {
        pred = M.predictTm(seq, inp.chem);
        if (pred && isFinite(tmG)) { pred.diff = tmG - pred.tm; pred.off = Math.abs(pred.diff) > M.PRED_TOL; }
      }
      return {
        target: g, wells: ws.length, nSamp: samp.length, nNtc: ntc.length, tm: tmG, tmSd: sd(prodTms), tmMin: prodTms.length ? Math.min.apply(null, prodTms) : NaN, tmMax: prodTms.length ? Math.max.apply(null, prodTms) : NaN,
        width: widthG, H: H, nSingle: withMain.filter(function (w) { return w.peaks.length === 1 && w.main.kind === "product"; }).length, nWithPeak: withMain.length,
        ntcClean: ntc.filter(function (w) { return !w.peaks.length; }).length, ntcBad: ntcBad, ntcDimer: ntcDimer, ntcOther: ntcOther, issues: issues, verdict: verdict, status: vstat, pred: pred
      };
    });
    return { algo: M.ALGO, wells: wells, genes: genes, th: { minPeak: minPeak * 100, second: second * 100, dimerGap: gap, shift: shift, rep: repMax } };
  };

  // ===================================================================
  // 4. Predicted Tm of an amplicon (rough)
  // ===================================================================
  // %GC formula for long duplexes, Tm = 81.5 + 16.6 log10[Na+eq] + 0.41 %GC − 675 / N (Wetmur 1991),
  // with Mg²⁺ turned into a sodium equivalent: Na+eq = [Na+ + K+] + 120 √([Mg²⁺] − [dNTP]) (von Ahsen 2001). Concentrations in mM.
  // SYBR mixes differ (dye, DMSO, salts): expect the instrument's Tm within about ± 2–3 °C of this.
  M.CHEM = { mono: 50, mg: 3, dntp: 0.8 };
  M.cleanSeq = function (s) {
    s = String(s || "");
    if (/^\s*>/.test(s)) s = s.replace(/^\s*>[^\n]*\n/, "");
    return s.toUpperCase().replace(/U/g, "T").replace(/[^ACGTNRYSWKMBDHV]/g, "");
  };
  M.predictTm = function (seq, chem) {
    var s = M.cleanSeq(seq);
    if (s.length < 40) return null;
    chem = chem || M.CHEM;
    var gc = 0, known = 0;
    for (var i = 0; i < s.length; i++) { var c = s[i]; if (c === "G" || c === "C" || c === "S") { gc++; known++; } else if (c === "A" || c === "T" || c === "W") known++; }
    if (!known) return null;
    var pgc = 100 * gc / known;
    var free = Math.max(0, (chem.mg || 0) - (chem.dntp || 0));
    var na = ((chem.mono || 0) + 120 * Math.sqrt(free)) / 1000;
    var tm = 81.5 + 16.6 * Math.log10(na) + 0.41 * pgc - 675 / s.length;
    return { tm: tm, gc: pgc, n: s.length, na: na * 1000 };
  };

  // ===================================================================
  // 5. Reading melt exports
  // ===================================================================
  var WELL1 = /^([A-Pa-p])\s*0*([1-9]\d?)$/;
  M.wellOf = function (s) {
    var m = WELL1.exec(String(s == null ? "" : s).trim());
    return m && +m[2] <= 24 ? m[1].toUpperCase() + (+m[2]) : "";
  };
  // "A1", "A01: Ctrl_1", "A1 - Ctrl_1, SYBR - Fluorescence (R)", "Ctrl_1 GAPDH" → {well, rest}
  M.splitLabel = function (s) {
    s = String(s == null ? "" : s).trim();
    s = s.replace(/[,;]?\s*[^,;]*?\b(temperature|temp|fluorescence|fluor\.?|deriv\w*|rfu|-?d\(?rfu\)?\/dt|-?df\/dt|rn)\b.*$/i, "").replace(/[\s,;:\-–|]+$/, "");
    var m = /^([A-Pa-p])0*([1-9]\d?)(?![\dA-Za-z_])\s*[:\-–,|.]?\s*(.*)$/.exec(s);
    if (m && +m[2] <= 24) return { well: m[1].toUpperCase() + (+m[2]), rest: m[3].trim() };
    return { well: "", rest: s };
  };
  function low(s) { return String(s == null ? "" : s).trim().toLowerCase(); }
  var RX = {
    temp: /^(temp|temperature|temp\.?\s*\(?°?c\)?|temperature\s*\(?°?\s*c\)?|t\s*\(°?c\)|°c|degrees?|x)$|temperature/i,
    deriv: /deriv|^-?\s*d\s*\(?\s*(rfu|f|fluor\w*|rn)\s*\)?\s*\/\s*d\s*t|^-?d[fF]\/d[tT]|^-?d\(rfu\)/i,
    raw: /^(fluorescence|fluorescence \(r\)|rfu|rn|delta ?rn|raw|raw data|signal|value|norm|normali[sz]ed( data| reporter| fluorescence)?|fluor\.? value|intensity)$|^\d{3}-\d{3}$|fluorescence/i,
    well: /^(well ?position|well|pos|position|samplepos|well id|well name|no\.?|tube)$/i,
    sample: /^(sample ?name|sample|name|sample id|samplename)$/i,
    target: /^(target ?name|target|detector( ?name)?|gene( ?name)?|assay( ?name)?|primer( ?set)?)$/i,
    task: /^(task|content|type|sample ?type|well ?type|role)$/i,
    cq: /^(c[tq]|cp|crt|c[tq] ?value|cp ?value)$/i,
    prog: /^(prog|program|seg\.?|segment|stage|step)$/i,
    skip: /^(reading|cycle|cycle ?#|time|time ?\(s\)|index|no\.?|#|well|well ?position|sample ?name|target ?name|fluor|reporter|dye|channel|content|task|omit|prog|seg\.?)$/i
  };
  M.taskOf = function (s) {
    s = low(s);
    if (!s) return "";
    if (/ntc|no.?template|negative|neg\.? ?c|^neg$|blank|water|h2o|^nrt|no.?rt|^-rt|minus ?rt|^nac$|^ntp$/.test(s)) return "ntc";
    if (/^std|standard/.test(s)) return "standard";
    return "unknown";
  };
  function numericCol(grid, r0, c, maxRows) {
    var n = 0, k = 0;
    for (var r = r0; r < grid.length && k < (maxRows || 12); r++) {
      var row = grid[r]; if (!row || !row.some(function (x) { return String(x).trim(); })) break;
      k++; if (isFinite(num(row[c]))) n++;
    }
    return k ? n / k : 0;
  }
  function isTempSeries(v) {
    var x = v.filter(function (a) { return isFinite(a); });
    if (x.length < 8) return false;
    var up = 0;
    for (var i = 1; i < x.length; i++) if (x[i] >= x[i - 1]) up++;
    return up >= 0.9 * (x.length - 1) && x[0] >= 15 && x[x.length - 1] <= 105 && x[x.length - 1] - x[0] >= 5;
  }
  // raw fluorescence falls with temperature; a derivative rises and falls back
  M.guessKind = function (cols) {
    var votes = 0, n = 0;
    cols.slice(0, 12).forEach(function (y) {
      y = y.filter(function (v) { return isFinite(v); });
      if (y.length < 8) return;
      var s = sgSmooth(y, 2), down = 0, hi = Math.max.apply(null, s), lo = Math.min.apply(null, s);
      for (var i = 1; i < s.length; i++) if (s[i] < s[i - 1]) down++;
      var fall = (s[0] - s[s.length - 1]) / ((hi - lo) || 1);
      n++; if (down / (s.length - 1) > 0.75 && fall > 0.5) votes++;
    });
    return n && votes / n > 0.5 ? "raw" : "deriv";
  };
  function kindFromHeader(h) { return RX.deriv.test(h) ? "deriv" : RX.raw.test(h) ? "raw" : ""; }

  // --- annotations: well → sample, gene, type, Cq (from a results table, sample setup or peak table)
  M.readAnnot = function (grid) {
    var map = {}, found = 0;
    for (var r = 0; r < Math.min(grid.length, 4000); r++) {
      var row = grid[r] || [], cols = {};
      row.forEach(function (h, c) {
        var x = String(h || "").trim();
        if (!x || x.length > 40) return;
        ["well", "sample", "target", "task", "cq"].forEach(function (k) { if (cols[k] == null && RX[k].test(x)) cols[k] = c; });
        if (/^well ?position$/i.test(x)) cols.well = c;
      });
      if (cols.well == null || (cols.sample == null && cols.target == null && cols.task == null)) continue;
      // the well column must hold wells (QuantStudio's "Well" is a number; "Well Position" is A1)
      var ok = 0, k = 0;
      for (var q = r + 1; q < grid.length && k < 8; q++) { var g = grid[q]; if (!g || !g.length || !String(g[0] || "").trim() && !String(g[cols.well] || "").trim()) break; k++; if (M.wellOf(g[cols.well])) ok++; }
      if (!k || ok < k / 2) continue;
      found++;
      for (q = r + 1; q < grid.length; q++) {
        var w = grid[q] || [];
        if (!w.some(function (x) { return String(x).trim(); }) || /^\[.*\]$/.test(String(w[0] || "").trim())) break;
        var well = M.wellOf(w[cols.well]); if (!well) continue;
        var o = map[well] = map[well] || {};
        if (cols.sample != null && w[cols.sample] && o.sample == null) o.sample = String(w[cols.sample]).trim();
        if (cols.target != null && w[cols.target] && o.target == null) o.target = String(w[cols.target]).trim();
        if (cols.task != null && w[cols.task] && o.task == null) o.task = M.taskOf(w[cols.task]);
        if (cols.cq != null && o.cq == null) { var v = num(w[cols.cq]); o.cq = isFinite(v) && v > 0 ? v : null; }
      }
      r = q;
    }
    return found ? map : null;
  };

  // --- curves. Each reader returns [{label, well, sample, target, t, f|d}] or null.
  function finish(list, kind) {
    list = list.filter(function (c) { return c.t.length >= 8 && c.y.length === c.t.length; });
    if (!list.length) return null;
    if (!kind) kind = M.guessKind(list.map(function (c) { return c.y; }));
    return { kind: kind, curves: list.map(function (c) {
      var o = { label: c.label, well: c.well || "", sample: c.sample || "", target: c.target || "", task: c.task || "", t: c.t };
      o[kind === "raw" ? "f" : "d"] = c.y;
      if (c.f2) o.f = c.f2;
      return o;
    }) };
  }
  function labelInfo(label) {
    var sp = M.splitLabel(label);
    return { label: String(label || "").trim(), well: sp.well, sample: sp.rest };
  }

  // A. long: one row per reading (QuantStudio "Melt Curve Raw Data", LightCycler 480 text, AriaMx raw data, generic)
  function readLong(grid) {
    for (var r = 0; r < Math.min(grid.length, 400); r++) {
      var row = grid[r] || [], cols = { vals: [] };
      row.forEach(function (h, c) {
        var x = String(h || "").trim(); if (!x) return;
        if (cols.temp == null && RX.temp.test(x) && !/time/i.test(x)) cols.temp = c;
        else if (cols.well == null && /^(well ?position|samplepos|pos|well)$/i.test(x)) cols.well = c;
        else if (/^well ?position$/i.test(x)) cols.well = c;
        else if (cols.sample == null && RX.sample.test(x)) cols.sample = c;
        else if (cols.target == null && RX.target.test(x)) cols.target = c;
        else if (cols.prog == null && /^(prog|program)$/i.test(x)) cols.prog = c;
        else if (kindFromHeader(x) && !/^fluor$/i.test(x)) cols.vals.push([c, kindFromHeader(x)]);
      });
      if (cols.temp == null || !cols.vals.length || (cols.well == null && cols.sample == null)) continue;
      cols.vals = cols.vals.filter(function (v) { return numericCol(grid, r + 1, v[0], 20) > 0.8; });
      if (!cols.vals.length || numericCol(grid, r + 1, cols.temp, 20) < 0.8) continue;
      var dcol = cols.vals.filter(function (v) { return v[1] === "deriv"; })[0], fcol = cols.vals.filter(function (v) { return v[1] === "raw"; })[0];
      var G = {}, order = [];
      for (var q = r + 1; q < grid.length; q++) {
        var w = grid[q] || [];
        if (!w.some(function (x) { return String(x).trim(); }) || /^\[.*\]$/.test(String(w[0] || "").trim())) break;
        var T = num(w[cols.temp]); if (!isFinite(T)) continue;
        var id = cols.well != null ? String(w[cols.well] || "").trim() : String(w[cols.sample] || "").trim();
        var tg = cols.target != null ? String(w[cols.target] || "").trim() : "";
        var key = id + "\u0001" + tg + "\u0001" + (cols.prog != null ? String(w[cols.prog] || "") : "");
        var g = G[key];
        if (!g) { g = G[key] = { id: id, target: tg, prog: cols.prog != null ? String(w[cols.prog] || "") : "", sample: cols.sample != null ? String(w[cols.sample] || "").trim() : "", t: [], d: [], f: [] }; order.push(key); }
        g.t.push(T); g.d.push(dcol ? num(w[dcol[0]]) : NaN); g.f.push(fcol ? num(w[fcol[0]]) : NaN);
      }
      // LightCycler 480 text holds the amplification readings too: per well keep the program with the most distinct temperatures
      var best = {};
      order.forEach(function (k) {
        var g = G[k], u = {}; g.t.forEach(function (x) { u[x.toFixed(1)] = 1; }); g.nT = Object.keys(u).length;
        var wk = g.id + "\u0001" + g.target;
        if (!best[wk] || g.nT > best[wk].nT) best[wk] = g;
      });
      var list = Object.keys(best).map(function (k) {
        var g = best[k], li = labelInfo(g.id), wl = M.wellOf(g.id) || li.well;
        var smp = g.sample && g.sample !== g.id ? g.sample : (wl ? li.sample : g.id);
        var c = { label: g.id + (g.target ? " " + g.target : ""), well: wl, sample: smp, target: g.target, t: g.t };
        if (dcol) { c.y = g.d; if (fcol) c.f2 = g.f; } else c.y = g.f;
        return c;
      }).filter(function (c) { return c.t.length >= 8; });
      if (!list.length) continue;
      return finish(list, dcol ? "deriv" : "raw");
    }
    return null;
  }

  // B. wide: one temperature column and one column per well (CFX, Rotor-Gene, LightCycler 96, generic),
  //    or (temperature, value) column pairs per well (AriaMx / Mx3005P chart data)
  function readWide(grid) {
    for (var r = 0; r < Math.min(grid.length, 60); r++) {
      var row = grid[r] || [];
      var temps = [];
      row.forEach(function (h, c) { var x = String(h || "").trim(); if (x && RX.temp.test(x) && !/time/i.test(x) && numericCol(grid, r + 1, c) > 0.8) temps.push(c); });
      var hdrKind = "";
      if (!temps.length) {
        // no header for the temperature: the first column that looks like a rising 20–100 °C series, under a header row
        if (r + 1 >= grid.length) continue;
        var hasText = row.filter(function (x) { return String(x).trim() && !isFinite(num(x)); }).length >= 2;
        if (!hasText) continue;
        for (var c0 = 0; c0 < Math.min(row.length, 4); c0++) {
          var v = []; for (var q = r + 1; q < Math.min(grid.length, r + 400); q++) { if (!grid[q] || !String(grid[q][c0] || "").trim()) break; v.push(num(grid[q][c0])); }
          var h0 = String(row[c0] || "").trim();
          if (isTempSeries(v) && h0 && !isFinite(num(h0)) && !RX.skip.test(h0)) { temps = [c0]; break; }
        }
        if (!temps.length) continue;
      }
      var list = [];
      var readCol = function (tc, vc) {
        var t = [], y = [];
        for (var q = r + 1; q < grid.length; q++) {
          var w = grid[q]; if (!w || !w.some(function (x) { return String(x).trim(); })) break;
          var T = num(w[tc]), Y = num(w[vc]);
          if (isFinite(T) && isFinite(Y)) { t.push(T); y.push(Y); }
        }
        return { t: t, y: y };
      };
      if (temps.length === 1) {
        var tc = temps[0];
        var tv = readCol(tc, tc).t;
        if (!isTempSeries(tv)) continue;
        hdrKind = kindFromHeader(String(row[tc] || ""));
        for (var c = 0; c < row.length; c++) {
          if (c === tc) continue;
          var h = String(row[c] || "").trim();
          if (RX.skip.test(h) && !M.wellOf(h)) continue;
          if (!h) { // CFX writes an unnamed row-number column first
            if (c < tc) continue;
            h = "Column " + (c + 1);
          }
          if (numericCol(grid, r + 1, c) < 0.8) continue;
          var col = readCol(tc, c);
          if (col.t.length < 8) continue;
          var info = labelInfo(h);
          list.push({ label: h, well: info.well, sample: info.sample, t: col.t, y: col.y });
        }
      } else {
        for (var i = 0; i < temps.length; i++) {
          var a = temps[i], b = i + 1 < temps.length ? temps[i + 1] : row.length;
          for (var vc = a + 1; vc < b; vc++) {
            var hv = String(row[vc] || "").trim();
            if (numericCol(grid, r + 1, vc) < 0.8) continue;
            var cc = readCol(a, vc);
            if (cc.t.length < 8 || !isTempSeries(cc.t)) continue;
            var lab = hv && M.splitLabel(hv).well ? hv : String(row[a] || "").trim() || hv;
            if (!hdrKind) hdrKind = kindFromHeader(hv);
            var inf = labelInfo(lab);
            list.push({ label: inf.well ? (inf.well + (inf.sample ? " " + inf.sample : "")) : (lab || "Column " + (vc + 1)), well: inf.well, sample: inf.sample, t: cc.t, y: cc.y });
          }
        }
      }
      if (!list.length) continue;
      // a header that names the kind wins; else the title rows above it; else the shape
      if (!hdrKind) list.forEach(function (x) { if (!hdrKind) hdrKind = kindFromHeader(x.label.replace(/^[A-P]\d+\s*/, "")); });
      if (!hdrKind) for (var up = 0; up < r && !hdrKind; up++) (grid[up] || []).forEach(function (x) { if (!hdrKind && /deriv|-d\(?rfu|df\/dt/i.test(String(x))) hdrKind = "deriv"; });
      return finish(list, hdrKind || "");
    }
    return null;
  }

  // C. rows = wells, columns = readings (Applied Biosystems 7500 / StepOne [Melt Region …] sections, transposed tables)
  function readRows(grid, r0, r1) {
    var head = grid[r0] || [], first = -1;
    for (var c = 0; c < head.length; c++) if (/^reading\s*\d+$|^\d+$/i.test(String(head[c] || "").trim()) || isFinite(num(head[c]))) { first = c; break; }
    var cols = {};
    head.forEach(function (h, c) { var x = String(h || "").trim(); if (/^well ?position$/i.test(x) || (cols.well == null && /^well$/i.test(x))) cols.well = c; if (cols.sample == null && RX.sample.test(x)) cols.sample = c; if (cols.target == null && RX.target.test(x)) cols.target = c; });
    var out = [];
    for (var r = r0 + 1; r < r1; r++) {
      var w = grid[r] || [];
      if (!w.some(function (x) { return String(x).trim(); })) break;
      var vals = [], well = "", lab = "";
      for (c = 0; c < w.length; c++) {
        if (first >= 0 ? c >= first : isFinite(num(w[c])) && c > 0) { vals.push(num(w[c])); continue; }
        if (!well && M.wellOf(w[c])) well = M.wellOf(w[c]);
        if (!lab && String(w[c] || "").trim() && !/^\d+$/.test(String(w[c]).trim())) lab = String(w[c]).trim();
      }
      if (cols.well != null && M.wellOf(w[cols.well])) well = M.wellOf(w[cols.well]);
      out.push({ well: well, label: lab || well, sample: cols.sample != null ? String(w[cols.sample] || "").trim() : "", target: cols.target != null ? String(w[cols.target] || "").trim() : "", v: vals.filter(function (x) { return isFinite(x); }) });
    }
    return out;
  }
  function readSections(grid) {
    var secs = [];
    grid.forEach(function (row, r) { var m = /^\[(.+)\]$/.exec(String((row || [])[0] || "").trim()); if (m) secs.push({ name: m[1], r: r }); });
    if (!secs.length) return null;
    secs.forEach(function (s, i) { s.end = i + 1 < secs.length ? secs[i + 1].r : grid.length; });
    var melt = secs.filter(function (s) { return /melt/i.test(s.name); });
    if (!melt.length) return null;
    // long section ([Melt Curve Raw Data])
    for (var i = 0; i < melt.length; i++) {
      var sub = grid.slice(melt[i].r + 1, melt[i].end);
      var L = readLong(sub);
      if (L) return L;
    }
    // [Melt Region Temperature Data] + [Melt Region Derivative / Normalized Data]
    var tS = melt.filter(function (s) { return /temperature/i.test(s.name); })[0];
    var dS = melt.filter(function (s) { return /deriv/i.test(s.name); })[0];
    var fS = melt.filter(function (s) { return /normali|raw|fluor|reporter/i.test(s.name) && s !== tS; })[0];
    if (!tS || !(dS || fS)) return null;
    var TT = readRows(grid, tS.r + 1, tS.end), byWell = {};
    TT.forEach(function (x) { byWell[x.well || x.label] = x; });
    var vS = dS || fS, VV = readRows(grid, vS.r + 1, vS.end);
    var FF = dS && fS ? readRows(grid, fS.r + 1, fS.end) : null, fBy = {};
    if (FF) FF.forEach(function (x) { fBy[x.well || x.label] = x; });
    var list = [];
    VV.forEach(function (x) {
      var tt = byWell[x.well || x.label]; if (!tt || tt.v.length !== x.v.length) return;
      var c = { label: x.well || x.label, well: x.well, sample: x.sample || tt.sample, target: x.target || tt.target, t: tt.v, y: x.v };
      var ff = fBy[x.well || x.label]; if (ff && ff.v.length === x.v.length) c.f2 = ff.v;
      list.push(c);
    });
    return finish(list, dS ? "deriv" : "raw");
  }
  // D. transposed table without sections: one row of rising temperatures, one row per well
  function readTransposed(grid) {
    for (var r = 0; r < Math.min(grid.length, 60); r++) {
      var row = grid[r] || [], first = -1, v = [];
      for (var c = 0; c < row.length; c++) { var x = num(row[c]); if (isFinite(x)) { if (first < 0) first = c; v.push(x); } else if (first >= 0 && String(row[c] || "").trim()) break; }
      if (!isTempSeries(v) || v.length < 10) continue;
      var lab0 = row.slice(0, Math.max(first, 0)).join(" ");
      if (lab0.trim() && !RX.temp.test(lab0.trim())) continue;
      var list = [];
      for (var q = r + 1; q < grid.length; q++) {
        var w = grid[q] || []; if (!w.some(function (s) { return String(s).trim(); })) break;
        var ys = [], lab = [];
        for (c = 0; c < w.length; c++) { if (c >= first && c < first + v.length) ys.push(num(w[c])); else if (c < first && String(w[c] || "").trim()) lab.push(String(w[c]).trim()); }
        if (ys.filter(function (y) { return isFinite(y); }).length < 8) continue;
        var t = [], y = [];
        ys.forEach(function (yy, i) { if (isFinite(yy)) { t.push(v[i]); y.push(yy); } });
        var well = "", rest = [];
        lab.forEach(function (s) { if (!well && M.wellOf(s)) well = M.wellOf(s); else if (!/^\d+$/.test(s)) rest.push(s); });
        var label = lab.join(" ") || "Row " + (q + 1);
        var info = labelInfo(label);
        list.push({ label: label, well: well || info.well, sample: rest.join(" ") || info.sample, t: t, y: y });
      }
      if (list.length) return finish(list, kindFromHeader(lab0));
    }
    return null;
  }

  M.instrumentOf = function (grid, sheetName, fileName) {
    var txt = [String(sheetName || ""), String(fileName || "")];
    for (var r = 0; r < Math.min(grid.length, 40); r++) txt.push((grid[r] || []).slice(0, 40).join(" "));
    var s = txt.join("\n");
    if (grid[0] && String(grid[0][0] || "").trim() === "" && /^temperature$/i.test(String(grid[0][1] || "").trim()) && M.wellOf(grid[0][2])) return "Bio-Rad CFX";
    if (/\[Melt Region|sds7500|StepOne|\b7500 ?(fast|real|system)|Instrument Type = [^\n]*7500/i.test(s)) return "Applied Biosystems 7500 / StepOne";
    if (/QuantStudio|ViiA|Melt Curve Raw Data|Well Position.*Reading|\bReading\b.*Derivative/i.test(s)) return "Thermo QuantStudio / ViiA 7";
    if (/Melt Curve (Derivative|RFU|Peak) Results|-d\(RFU\)\/dT|CFX|Maestro/i.test(s)) return "Bio-Rad CFX";
    if (/LightCycler ?96|LC ?96/i.test(s)) return "Roche LightCycler 96";
    if (/SamplePos|465-510|LightCycler|SYBR Green I \/ HRM/i.test(s)) return "Roche LightCycler 480";
    if (/Rotor-?Gene|Melt analysis of|Melt A\.|\.Green\b/i.test(s)) return "Qiagen Rotor-Gene";
    if (/AriaMx|Mx3005|Mx3000|MxPro|Fluorescence \(R\)/i.test(s)) return "Agilent AriaMx / Mx3005P";
    if (grid[0] && String(grid[0][0] || "").trim() === "" && /^temperature$/i.test(String(grid[0][1] || "").trim())) return "Bio-Rad CFX";
    return "";
  };

  // grid → {layout, kind, curves} or null
  M.readGrid = function (grid) {
    var x;
    if ((x = readSections(grid))) { x.layout = "sections"; return x; }
    if ((x = readLong(grid))) { x.layout = "long"; return x; }
    if ((x = readWide(grid))) { x.layout = "wide"; return x; }
    if ((x = readTransposed(grid))) { x.layout = "rows"; return x; }
    return null;
  };

  // RDML 1.1+: melting points in <data><mdp><tmp/><fluor/></mdp>
  M.parseRdmlMelt = function (doc) {
    var kids = function (el, name) { var out = []; if (!el) return out; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) out.push(c); return out; };
    var kid = function (el, name) { return kids(el, name)[0] || null; };
    var txt = function (el) { return el ? el.textContent.trim() : ""; };
    var rootEl = doc.documentElement, samples = {}, list = [];
    kids(rootEl, "sample").forEach(function (s) { samples[s.getAttribute("id")] = txt(kid(s, "type")); });
    kids(rootEl, "experiment").forEach(function (ex) {
      kids(ex, "run").forEach(function (run) {
        var fmt = kid(run, "pcrFormat"), cols = fmt ? +txt(kid(fmt, "columns")) || 12 : 12, rowLab = fmt ? txt(kid(fmt, "rowLabel")) : "ABC";
        kids(run, "react").forEach(function (re) {
          var id = +re.getAttribute("id"), sref = kid(re, "sample"), sid = sref ? sref.getAttribute("id") : "";
          var well = id > 0 && rowLab !== "123" ? String.fromCharCode(65 + Math.floor((id - 1) / cols)) + (((id - 1) % cols) + 1) : String(id);
          kids(re, "data").forEach(function (d) {
            var mdp = kids(d, "mdp"); if (mdp.length < 8) return;
            var pts = mdp.map(function (p) { return [num(txt(kid(p, "tmp"))), num(txt(kid(p, "fluor")))]; }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
            pts.sort(function (a, b) { return a[0] - b[0]; });
            var tar = kid(d, "tar"), ty = (kid(d, "sampleType") ? txt(kid(d, "sampleType")) : samples[sid]) || "";
            list.push({ label: well + " " + sid, well: well, sample: sid, target: tar ? tar.getAttribute("id") : "", task: ty === "std" ? "standard" : /^(ntc|nac|ntp|nrt)$/.test(ty) ? "ntc" : "unknown", t: pts.map(function (p) { return p[0]; }), y: pts.map(function (p) { return p[1]; }) });
          });
        });
      });
    });
    return finish(list, "raw");
  };

  var RUNFILES = [
    [/\.(pcrd|zpcr)$/i, "This is a Bio-Rad run file (.pcrd), which can't be read in a browser. In CFX Maestro or CFX Manager open the run, go to Export → Export All Data Sheets (or right-click the melt chart → Export to Excel) and open the “Melt Curve Derivative Results” or “Melt Curve RFU Results” file here."],
    [/\.eds$/i, "This is a QuantStudio / StepOne run file (.eds). In the instrument software use Export, tick “Melt Curve Raw Data” (and “Sample Setup” or “Results” for the sample names), and open the .xlsx or .txt here."],
    [/\.ixo$/i, "This is a LightCycler 480 experiment file (.ixo). Open the Tm Calling or Melt Curve analysis, right-click the melting peaks chart → Export Chart → Data, or export the raw data as text, and open that here."],
    [/\.(rex|rex\.zip)$/i, "This is a Rotor-Gene run file (.rex). In the Melt analysis window right-click the chart → Export to Excel / .csv and open that here."],
    [/\.(amxd|adxd|mxp)$/i, "This is an AriaMx / MxPro experiment file. Export the melt (dissociation) curve chart data as Excel or text — Raw data or Derivative — and open that here."]
  ];
  // name + ArrayBuffer → Promise<{sets:[{sheet, instrument, layout, kind, curves}], annots:[map], record, messages}>
  M.readAny = function (name, buf) {
    for (var i = 0; i < RUNFILES.length; i++) if (RUNFILES[i][0].test(name)) return Promise.reject(new Error(RUNFILES[i][1]));
    var u = new Uint8Array(buf);
    var isZip = u[0] === 0x50 && u[1] === 0x4B;
    if (u[0] === 0xD0 && u[1] === 0xCF) return Promise.reject(new Error("Old Excel .xls format — open it in Excel and save as .xlsx or .csv, then open that here."));
    if (!isZip && (/\.json$/i.test(name) || /^\s*\{/.test(Q.decode(u.subarray(0, 200))))) {
      var rec = JSON.parse(Q.decode(u));
      if (!rec || !Array.isArray(rec.curves)) return Promise.reject(new Error("This .json is not a melt-curve record saved by this page."));
      return Promise.resolve({ record: rec, sets: [], annots: [] });
    }
    var fromSheets = function (sheets, label) {
      var out = { sets: [], annots: [] };
      sheets.forEach(function (sh) {
        var g = sh.grid, m = null;
        try { m = M.readGrid(g); } catch (e) { m = null; }
        var a = M.readAnnot(g);
        if (a) out.annots.push(a);
        if (m) { m.sheet = sh.name || ""; m.instrument = M.instrumentOf(g, sh.name, name) || (label === "RDML" ? "RDML" : "Generic table"); out.sets.push(m); }
      });
      return out;
    };
    if (isZip) {
      return Q.unzip(buf).then(function (files) {
        var names = Object.keys(files);
        if (names.some(function (n) { return /^xl\/workbook\.xml$/.test(n); })) return Q.readXlsx(files).then(function (sheets) { return fromSheets(sheets, "Excel"); });
        var rd = names.filter(function (n) { return /\.xml$/i.test(n) && !/^__MACOSX/.test(n); })[0];
        if (rd && (/\.(rdml|lc96p)$/i.test(name) || names.some(function (n) { return /rdml_data\.xml$/i.test(n); }))) {
          return files[rd]().then(function (b) {
            var doc = new DOMParser().parseFromString(new TextDecoder().decode(b), "application/xml");
            var m = M.parseRdmlMelt(doc);
            if (!m) throw new Error("This RDML file has no melting-curve data (no <mdp> points). Export it with the melt curves included, or export the melt data as a table.");
            m.layout = "rdml"; m.sheet = ""; m.instrument = /\.lc96p$/i.test(name) ? "Roche LightCycler 96 (RDML)" : "RDML";
            return { sets: [m], annots: [] };
          });
        }
        throw new Error("Zip file not recognised. Open the exported melt data (.csv, .txt, .xlsx or .rdml).");
      });
    }
    var text = Q.decode(u);
    if (/<rdml[\s>]/i.test(text.slice(0, 2000))) {
      var m = M.parseRdmlMelt(new DOMParser().parseFromString(text, "application/xml"));
      if (!m) return Promise.reject(new Error("This RDML file has no melting-curve data (no <mdp> points)."));
      m.layout = "rdml"; m.sheet = ""; m.instrument = "RDML";
      return Promise.resolve({ sets: [m], annots: [] });
    }
    return Promise.resolve(fromSheets([{ name: "", grid: Q.textGrid(text) }], ""));
  };

  // pasted table from Excel: temperature + one column per well (or the same as any file)
  M.readPaste = function (text) {
    var grid = Q.textGrid(text);
    if (grid.length && grid[0].some(function (x) { return String(x).trim(); }) && grid[0].every(function (x) { return !String(x).trim() || isFinite(num(x)); })) {
      // no header row: first column temperatures, then wells in order
      grid.unshift(grid[0].map(function (x, i) { return i === 0 ? "Temperature" : "Column " + (i + 1); }));
    }
    var m = M.readGrid(grid);
    if (m) { m.instrument = M.instrumentOf(grid, "", "") || "Pasted table"; m.sheet = ""; }
    return { sets: m ? [m] : [], annots: [] };
  };

  root.LMMelt = M;
})();
