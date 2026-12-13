/* labmate.tools — 9.3 Tumor Growth Study Tracker: the core (no DOM, runs in Node for the tests).
 * Volumes from caliper readings, baselines, body weight change, endpoint flags, a log-linear growth fit
 * that predicts the day each tumor reaches the volume endpoint, randomization balanced on volume,
 * group curves, TGI and T/C with Welch t-tests, time to endpoint (Kaplan–Meier, log-rank), merging two
 * copies of a study (newest edit wins per animal and per measurement), compact packing, base45 and QR
 * frames, CSV in and out, and the example study.
 */
(function (root) {
  "use strict";
  var T = {};
  T.ALGO = "labmate-tumor-1";

  // ------------------------------------------------------------------ settings
  T.DEF = {
    volMax: 1500,     // mm³ — volume endpoint
    volWarn: 80,      // % of volMax that turns amber
    diamMax: 20,      // mm — longest diameter endpoint (0 = off)
    wtLoss: 20,       // % body weight loss endpoint
    wtWarn: 15,       // % loss that turns amber
    wtRef: "base",    // weight change against the baseline weight ("base") or the highest weight so far ("peak")
    predN: 4,         // fit growth on the last N tumor measurements
    predDays: 7,      // amber when predicted to reach volMax within this many days
    minFrac: 50       // group curves stop when fewer than this % of the group's animals are measured
  };
  T.FORMULAS = {
    lw2: { label: "L × W² / 2", say: "V = L × W² / 2 (modified ellipsoid)" },
    pi6: { label: "π/6 × L × W²", say: "V = π/6 × L × W² (ellipsoid, H = W)" },
    lwh: { label: "π/6 × L × W × H", say: "V = π/6 × L × W × H (ellipsoid with height)" }
  };
  T.STATUS = { on: "On study", end: "Endpoint (euthanized)", dead: "Found dead", out: "Excluded" };
  T.set = function (s) {
    var o = {}, k;
    for (k in T.DEF) o[k] = T.DEF[k];
    if (s) for (k in s) if (k in T.DEF && s[k] !== "" && s[k] != null) {
      if (typeof T.DEF[k] === "number") { var v = Number(s[k]); if (isFinite(v) && v >= 0) o[k] = v; }
      else o[k] = s[k];
    }
    return o;
  };

  // ------------------------------------------------------------------ small helpers
  function fin(x) { return typeof x === "number" && isFinite(x); }
  function num(x) { if (x === "" || x == null) return null; var v = typeof x === "number" ? x : Number(String(x).replace(",", ".")); return isFinite(v) ? v : null; }
  function mean(a) { if (!a.length) return NaN; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function sd(a) { if (a.length < 2) return NaN; var m = mean(a), s = 0; for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return Math.sqrt(s / (a.length - 1)); }
  function median(a) { if (!a.length) return NaN; var b = a.slice().sort(function (x, y) { return x - y; }), h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; }
  T.mean = mean; T.sd = sd; T.median = median; T.num = num;

  T.dayMs = 86400000;
  T.parseDate = function (s) {
    if (!s) return null;
    s = String(s).trim();
    function ymd(y, mo, d) { var x = new Date(Date.UTC(y, mo - 1, d)); return x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? T.iso(x.getTime()) : null; }
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})$/.exec(s);   // US month/day/year
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return ymd(y, +m[1], +m[2]); }
    return null;
  };
  T.iso = function (ms) { var d = new Date(ms); return d.getUTCFullYear() + "-" + ("0" + (d.getUTCMonth() + 1)).slice(-2) + "-" + ("0" + d.getUTCDate()).slice(-2); };
  T.ms = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
  T.addDays = function (iso, n) { return T.iso(T.ms(iso) + Math.round(n) * T.dayMs); };
  T.diff = function (a, b) { return Math.round((T.ms(a) - T.ms(b)) / T.dayMs); };   // a − b in days

  // seeded RNG (mulberry32)
  T.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // ------------------------------------------------------------------ distributions
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t);
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function betacf(a, b, x) {
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 3e-14) break;
    }
    return h;
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // upper-tail p of F(d1, d2)
  T.pF = function (f, d1, d2) {
    if (!(f >= 0) || !(d1 > 0) || !(d2 > 0)) return NaN;
    return ibeta(d2 / 2, d1 / 2, d2 / (d2 + d1 * f));
  };
  // upper-tail p of chi-square with 1 df: erfc(sqrt(x/2))
  T.pChi1 = function (x) {
    if (!(x >= 0)) return NaN;
    var z = Math.sqrt(x / 2), t = 1 / (1 + 0.5 * z);
    var r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return Math.min(1, r);
  };
  T.welch = function (a, b) {
    a = a.filter(fin); b = b.filter(fin);
    if (a.length < 2 || b.length < 2) return null;
    var ma = mean(a), mb = mean(b), va = Math.pow(sd(a), 2) / a.length, vb = Math.pow(sd(b), 2) / b.length;
    if (!(va + vb > 0)) return { t: null, df: null, p: ma === mb ? 1 : 0 };
    var t = (ma - mb) / Math.sqrt(va + vb), df = (va + vb) * (va + vb) / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    return { t: t, df: df, p: T.pF(t * t, 1, df) };
  };
  T.holm = function (ps) {   // Holm–Bonferroni adjusted p-values, same order as given (null stays null)
    var idx = ps.map(function (p, i) { return [p, i]; }).filter(function (x) { return fin(x[0]); }).sort(function (a, b) { return a[0] - b[0]; });
    var out = ps.map(function () { return null; }), m = idx.length, run = 0;
    idx.forEach(function (x, r) { run = Math.max(run, Math.min(1, (m - r) * x[0])); out[x[1]] = run; });
    return out;
  };
  T.anova = function (groups) {   // one-way ANOVA: groups = [[values]]
    groups = groups.map(function (g) { return g.filter(fin); }).filter(function (g) { return g.length; });
    var all = [].concat.apply([], groups), N = all.length, k = groups.length;
    if (k < 2 || N - k < 1) return null;
    var M = mean(all), ssb = 0, ssw = 0;
    groups.forEach(function (g) { var m = mean(g); ssb += g.length * (m - M) * (m - M); g.forEach(function (x) { ssw += (x - m) * (x - m); }); });
    if (!(ssw > 0)) return { F: ssb > 0 ? Infinity : 0, p: ssb > 0 ? 0 : 1, df1: k - 1, df2: N - k };
    var F = (ssb / (k - 1)) / (ssw / (N - k));
    return { F: F, p: T.pF(F, k - 1, N - k), df1: k - 1, df2: N - k };
  };

  // ------------------------------------------------------------------ volume
  // m: {l, w, h, zero}. Length is the longer of the two diameters, whatever order they were typed in.
  T.volume = function (m, formula) {
    if (!m) return null;
    if (m.zero) return 0;
    var a = num(m.l), b = num(m.w);
    if (a == null || b == null || a < 0 || b < 0) return null;
    var L = Math.max(a, b), W = Math.min(a, b);
    if (formula === "pi6") return Math.PI / 6 * L * W * W;
    if (formula === "lwh") { var h = num(m.h); return h == null || h < 0 ? null : Math.PI / 6 * L * W * h; }
    return L * W * W / 2;
  };
  T.longest = function (m) { if (!m || m.zero) return 0; var a = num(m.l), b = num(m.w); return a == null && b == null ? null : Math.max(a || 0, b || 0, num(m.h) || 0); };

  // ------------------------------------------------------------------ a study
  T.newId = function (rand) { var r = rand || Math.random, s = ""; for (var i = 0; i < 8; i++) s += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".charAt(Math.floor(r() * 32)); return s; };
  T.newStudy = function (name, now, rand) {
    return { id: T.newId(rand), mt: now || 0, name: name || "New study", model: "", implant: "", d0: "", formula: "lw2", set: {}, ctrl: "", groups: [], animals: {}, meas: {} };
  };
  T.key = function (tag, date) { return tag + "|" + date; };
  T.liveAnimals = function (st) { return Object.keys(st.animals).map(function (k) { return st.animals[k]; }).filter(function (a) { return !a.del; }).sort(function (a, b) { return T.tagCmp(a.tag, b.tag); }); };
  T.tagCmp = function (a, b) {   // natural order: M2 before M10
    var ra = String(a).match(/\d+|\D+/g) || [], rb = String(b).match(/\d+|\D+/g) || [];
    for (var i = 0; i < Math.min(ra.length, rb.length); i++) {
      var x = ra[i], y = rb[i];
      if (/^\d/.test(x) && /^\d/.test(y)) { if (+x !== +y) return +x - +y; }
      else if (x !== y) return x < y ? -1 : 1;
    }
    return ra.length - rb.length;
  };
  T.group = function (st, gid) { for (var i = 0; i < st.groups.length; i++) if (st.groups[i].id === gid) return st.groups[i]; return null; };
  T.dates = function (st) {
    var o = {};
    Object.keys(st.meas).forEach(function (k) { var m = st.meas[k]; if (!m.del && st.animals[m.tag] && !st.animals[m.tag].del) o[m.date] = 1; });
    return Object.keys(o).sort();
  };

  // per animal: sorted points with volume, weight and day; baseline; weight change; flags; prediction
  T.animalSeries = function (st, tag) {
    var set = T.set(st.set), pts = [];
    Object.keys(st.meas).forEach(function (k) {
      var m = st.meas[k];
      if (m.del || m.tag !== tag) return;
      pts.push({ date: m.date, l: num(m.l), w: num(m.w), h: num(m.h), bw: num(m.bw), zero: !!m.zero, ulcer: !!m.ulcer, note: m.note || "", v: T.volume(m, st.formula), d: T.longest(m) });
    });
    pts.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var ref = st.d0 || T.dates(st)[0] || "";
    pts.forEach(function (p) { p.day = ref ? T.diff(p.date, ref) : 0; });
    // baseline: the last measurement on or before Day 0 that has the value, else the first one after
    function base(field) {
      var b = null;
      pts.forEach(function (p) { if (fin(p[field]) && (!st.d0 || p.date <= st.d0)) b = p; });
      if (!b) for (var i = 0; i < pts.length; i++) if (fin(pts[i][field])) { b = pts[i]; break; }
      return b;
    }
    var bv = base("v"), bb = base("bw"), peak = null;
    pts.forEach(function (p) {
      p.rtv = bv && bv.v > 0 && fin(p.v) ? p.v / bv.v : null;
      if (fin(p.bw)) {
        peak = peak == null ? p.bw : Math.max(peak, p.bw);
        var r = set.wtRef === "peak" ? peak : bb && bb.bw;
        p.bwPct = r ? (p.bw - (bb ? bb.bw : r)) / (bb ? bb.bw : r) * 100 : null;   // change vs baseline (shown)
        p.bwLoss = r ? (r - p.bw) / r * 100 : null;                                 // loss vs the reference chosen
      } else { p.bwPct = null; p.bwLoss = null; }
    });
    return { tag: tag, pts: pts, v0: bv ? bv.v : null, bw0: bb ? bb.bw : null, ref: ref };
  };

  // log-linear growth on the last predN tumor volumes (> 0): ln V = a + b·day
  T.predict = function (pts, set) {
    set = T.set(set);
    var use = pts.filter(function (p) { return fin(p.v) && p.v > 0; }).slice(-Math.max(2, set.predN));
    if (use.length < 2 || use[use.length - 1].day === use[0].day) return null;
    var n = use.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    use.forEach(function (p) { var y = Math.log(p.v); sx += p.day; sy += y; sxx += p.day * p.day; sxy += p.day * y; });
    var b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    var last = use[n - 1], o = { b: b, n: n, td: b > 0 ? Math.LN2 / b : null, fromDay: last.day, fromDate: last.date };
    if (last.v >= set.volMax) { o.days = 0; o.day = last.day; o.date = last.date; o.reached = true; return o; }
    if (!(b > 0.005)) { o.growing = false; return o; }
    o.growing = true;
    var t = Math.log(set.volMax / last.v) / b;
    if (t > 365) { o.far = true; return o; }
    o.days = t; o.day = last.day + t; o.date = T.addDays(last.date, Math.ceil(t));
    return o;
  };

  // flags on one animal, from its latest measurement (or one given point)
  T.flags = function (st, ser, at) {
    var set = T.set(st.set), out = [], p = at;
    if (!p) for (var i = ser.pts.length - 1; i >= 0; i--) if (fin(ser.pts[i].v) || fin(ser.pts[i].bw)) { p = ser.pts[i]; break; }
    if (!p) return out;
    if (fin(p.v)) {
      if (p.v >= set.volMax) out.push({ code: "VOL", lv: "end", text: "Tumor " + Math.round(p.v) + " mm³ ≥ " + set.volMax });
      else if (p.v >= set.volMax * set.volWarn / 100) out.push({ code: "VOL", lv: "warn", text: "Tumor " + Math.round(p.v) + " mm³, " + Math.round(p.v / set.volMax * 100) + "% of " + set.volMax });
    }
    if (set.diamMax > 0 && fin(p.d)) {
      if (p.d >= set.diamMax) out.push({ code: "DIAM", lv: "end", text: "Diameter " + p.d + " mm ≥ " + set.diamMax });
      else if (p.d >= set.diamMax * 0.9) out.push({ code: "DIAM", lv: "warn", text: "Diameter " + p.d + " mm, close to " + set.diamMax });
    }
    if (fin(p.bwLoss)) {
      if (p.bwLoss >= set.wtLoss) out.push({ code: "WT", lv: "end", text: "Weight loss " + p.bwLoss.toFixed(1) + "% ≥ " + set.wtLoss + "%" });
      else if (p.bwLoss >= set.wtWarn) out.push({ code: "WT", lv: "warn", text: "Weight loss " + p.bwLoss.toFixed(1) + "%" });
    }
    if (p.ulcer) out.push({ code: "ULCER", lv: "warn", text: "Ulcerated — check your protocol" });
    if (!at || at === ser.pts[ser.pts.length - 1]) {
      var pr = T.predict(ser.pts.slice(0, ser.pts.indexOf(p) + 1), set);
      if (pr && pr.growing && !pr.far && pr.days <= set.predDays && !out.some(function (f) { return f.code === "VOL" && f.lv === "end"; }))
        out.push({ code: "PRED", lv: "warn", text: "Predicted to reach " + set.volMax + " mm³ in ~" + Math.max(1, Math.ceil(pr.days)) + " d (" + pr.date + ")" });
    }
    return out;
  };
  T.level = function (flags) { return flags.some(function (f) { return f.lv === "end"; }) ? "end" : flags.length ? "warn" : ""; };

  // ------------------------------------------------------------------ group curves
  // metric: "v" | "rtv" | "bwPct". Returns [{gid, name, n0, pts:[{day, n, mean, sd, sem, thin}] }]
  T.curves = function (st, metric) {
    var set = T.set(st.set), out = [];
    var animals = T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; });
    st.groups.forEach(function (g) {
      var mine = animals.filter(function (a) { return a.group === g.id; });
      var byDay = {};
      mine.forEach(function (a) {
        T.animalSeries(st, a.tag).pts.forEach(function (p) {
          var y = p[metric];
          if (!fin(y)) return;
          (byDay[p.day] = byDay[p.day] || []).push(y);
        });
      });
      var n0 = mine.length;
      var pts = Object.keys(byDay).map(Number).sort(function (a, b) { return a - b; }).map(function (d) {
        var ys = byDay[d], s = sd(ys);
        return { day: d, n: ys.length, mean: mean(ys), sd: s, sem: ys.length > 1 ? s / Math.sqrt(ys.length) : NaN, thin: ys.length < n0 * set.minFrac / 100 };
      });
      out.push({ gid: g.id, name: g.name, n0: n0, pts: pts });
    });
    return out;
  };

  // the default day for TGI: the last study day on which the control group still has ≥ minFrac of its animals
  T.tgiDay = function (st) {
    var cv = T.curves(st, "v"), c = cv.filter(function (x) { return x.gid === st.ctrl; })[0];
    if (!c) return null;
    var ok = c.pts.filter(function (p) { return !p.thin && p.day > 0; });
    return ok.length ? ok[ok.length - 1].day : null;
  };

  // TGI% = (1 − ΔT/ΔC) × 100 with group mean volumes at the day and at baseline; T/C% = T/C × 100 at the day
  T.tgi = function (st, day) {
    var ctrl = st.ctrl, animals = T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; });
    function vals(gid) {
      var at = [], base = [], rtv = [];
      animals.filter(function (a) { return a.group === gid; }).forEach(function (a) {
        var s = T.animalSeries(st, a.tag);
        if (fin(s.v0)) base.push(s.v0);
        s.pts.forEach(function (p) { if (p.day === day && fin(p.v)) { at.push(p.v); if (fin(p.rtv)) rtv.push(p.rtv); } });
      });
      return { at: at, base: base, rtv: rtv };
    }
    var C = vals(ctrl);
    var rows = st.groups.map(function (g) {
      var V = g.id === ctrl ? C : vals(g.id), r = { gid: g.id, name: g.name, ctrl: g.id === ctrl, n: V.at.length, mean: mean(V.at), sem: V.at.length > 1 ? sd(V.at) / Math.sqrt(V.at.length) : NaN, base: mean(V.base), rtv: mean(V.rtv) };
      r.dV = r.mean - r.base;
      if (g.id !== ctrl && C.at.length) {
        var dC = mean(C.at) - mean(C.base);
        r.tgi = dC > 0 && fin(r.dV) ? (1 - r.dV / dC) * 100 : null;
        r.tc = fin(r.mean) && mean(C.at) > 0 ? r.mean / mean(C.at) * 100 : null;
        r.tcRtv = fin(r.rtv) && mean(C.rtv) > 0 ? r.rtv / mean(C.rtv) * 100 : null;
        var w = T.welch(V.at, C.at);
        r.p = w ? w.p : null;
      }
      return r;
    });
    var adj = T.holm(rows.map(function (r) { return r.ctrl ? null : r.p; }));
    rows.forEach(function (r, i) { r.pAdj = adj[i]; });
    return { day: day, rows: rows };
  };

  // ------------------------------------------------------------------ time to endpoint
  // event: a measurement at or over the volume / diameter endpoint, or the animal ended at an endpoint or found dead.
  // censored: still on study (at its last measurement) or excluded.
  T.timeToEnd = function (st) {
    var set = T.set(st.set), out = {};
    T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; }).forEach(function (a) {
      var s = T.animalSeries(st, a.tag), ev = null, last = null;
      s.pts.forEach(function (p) {
        if (p.day < 0) return;
        last = p.day;
        if (ev == null && ((fin(p.v) && p.v >= set.volMax) || (set.diamMax > 0 && fin(p.d) && p.d >= set.diamMax))) ev = p.day;
      });
      if (ev == null && (a.status === "end" || a.status === "dead") && a.endDate && s.ref) ev = T.diff(a.endDate, s.ref);
      var o = ev != null ? { t: ev, e: 1 } : last != null ? { t: last, e: 0 } : null;
      if (o) (out[a.group] = out[a.group] || []).push(o);
    });
    return out;
  };
  T.km = function (obs) {   // obs [{t, e}] → steps [{t, s}], median
    var times = obs.map(function (o) { return o.t; }).filter(function (t, i, a) { return a.indexOf(t) === i; }).sort(function (a, b) { return a - b; });
    var s = 1, steps = [{ t: 0, s: 1 }], med = null;
    times.forEach(function (t) {
      var atRisk = obs.filter(function (o) { return o.t >= t; }).length, d = obs.filter(function (o) { return o.t === t && o.e; }).length;
      if (d && atRisk) { s *= 1 - d / atRisk; steps.push({ t: t, s: s }); if (med == null && s <= 0.5 + 1e-12) med = t; }
    });
    return { steps: steps, median: med, n: obs.length, events: obs.filter(function (o) { return o.e; }).length, end: times.length ? times[times.length - 1] : 0 };
  };
  T.logrank = function (a, b) {
    var times = a.concat(b).filter(function (o) { return o.e; }).map(function (o) { return o.t; }).filter(function (t, i, x) { return x.indexOf(t) === i; });
    var O = 0, E = 0, V = 0;
    times.forEach(function (t) {
      var n1 = a.filter(function (o) { return o.t >= t; }).length, n2 = b.filter(function (o) { return o.t >= t; }).length;
      var d1 = a.filter(function (o) { return o.t === t && o.e; }).length, d2 = b.filter(function (o) { return o.t === t && o.e; }).length;
      var n = n1 + n2, d = d1 + d2;
      if (n < 1) return;
      O += d1; E += d * n1 / n;
      if (n > 1) V += d * (n1 / n) * (n2 / n) * (n - d) / (n - 1);
    });
    if (!(V > 0)) return null;
    var chi = (O - E) * (O - E) / V;
    return { chi: chi, p: T.pChi1(chi), O: O, E: E };
  };

  // ------------------------------------------------------------------ randomization
  // cands [{tag, v, bw}], groups [{id, n}], o {seed, iter, useBw, vmin, vmax}
  T.randomize = function (cands, groups, o) {
    o = o || {};
    var seed = (o.seed >>> 0) || 1, iter = o.iter || 2000, R = T.rng(seed);
    var res = { seed: seed, excluded: [], error: null };
    var elig = [];
    cands.forEach(function (c) {
      if (!fin(c.v)) res.excluded.push({ tag: c.tag, why: "no volume" });
      else if (fin(o.vmin) && c.v < o.vmin) res.excluded.push({ tag: c.tag, why: "below " + o.vmin + " mm³", v: c.v });
      else if (fin(o.vmax) && c.v > o.vmax) res.excluded.push({ tag: c.tag, why: "above " + o.vmax + " mm³", v: c.v });
      else elig.push(c);
    });
    groups = groups.filter(function (g) { return g.n > 0; });
    var N = groups.reduce(function (s, g) { return s + g.n; }, 0);
    if (groups.length < 2) { res.error = "Set at least two groups with animals."; return res; }
    if (elig.length < N) { res.error = "The groups need " + N + " animals; " + elig.length + " are eligible."; return res; }
    if (elig.length > N) {   // keep the N closest to the median; the most extreme are left out
      var med = median(elig.map(function (c) { return c.v; }));
      elig.sort(function (a, b) { return Math.abs(a.v - med) - Math.abs(b.v - med) || T.tagCmp(a.tag, b.tag); });
      elig.slice(N).forEach(function (c) { res.excluded.push({ tag: c.tag, why: "furthest from the median", v: c.v }); });
      elig = elig.slice(0, N);
    }
    elig.sort(function (a, b) { return a.v - b.v || T.tagCmp(a.tag, b.tag); });
    var k = groups.length, equal = groups.every(function (g) { return g.n === groups[0].n; });
    var useBw = o.useBw && elig.every(function (c) { return fin(c.bw); });
    var V = elig.map(function (c) { return c.v; }), B = elig.map(function (c) { return c.bw; });
    var M = mean(V), S = sd(V) || 1, MB = useBw ? mean(B) : 0, SB = useBw ? (sd(B) || 1) : 1;
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function candidate() {
      var lab = new Array(elig.length), i, j;
      if (equal) {   // blocks of k in volume order, groups shuffled within each block
        for (i = 0; i < elig.length; i += k) { var p = shuffle(groups.map(function (g, gi) { return gi; })); for (j = 0; j < k && i + j < elig.length; j++) lab[i + j] = p[j]; }
      } else {
        var pool = []; groups.forEach(function (g, gi) { for (j = 0; j < g.n; j++) pool.push(gi); });
        shuffle(pool); for (i = 0; i < pool.length; i++) lab[i] = pool[i];
      }
      return lab;
    }
    function score(lab) {
      var sc = 0;
      for (var gi = 0; gi < k; gi++) {
        var v = [], b = [];
        for (var i = 0; i < lab.length; i++) if (lab[i] === gi) { v.push(V[i]); if (useBw) b.push(B[i]); }
        var dm = Math.abs(mean(v) - M) / S, ds = v.length > 1 ? Math.abs(sd(v) - S) / S : 0;
        sc = Math.max(sc, dm + 0.5 * ds + (useBw ? 0.5 * Math.abs(mean(b) - MB) / SB : 0));
      }
      return sc;
    }
    var best = null, bestS = Infinity;
    for (var it = 0; it < iter; it++) { var lab = candidate(), s = score(lab); if (s < bestS - 1e-12) { bestS = s; best = lab; } }
    res.score = bestS;
    res.assign = {};
    elig.forEach(function (c, i) { res.assign[c.tag] = groups[best[i]].id; });
    res.stats = groups.map(function (g, gi) {
      var v = [], b = [], tags = [];
      elig.forEach(function (c, i) { if (best[i] === gi) { v.push(c.v); tags.push(c.tag); if (fin(c.bw)) b.push(c.bw); } });
      return { id: g.id, n: v.length, mean: mean(v), sd: sd(v), median: median(v), min: Math.min.apply(null, v), max: Math.max.apply(null, v), bwMean: mean(b), bwSd: sd(b), tags: tags.sort(T.tagCmp), v: v };
    });
    var av = T.anova(res.stats.map(function (s) { return s.v; }));
    res.pVol = av ? av.p : null;
    var ab = T.anova(groups.map(function (g, gi) { return elig.filter(function (c, i) { return best[i] === gi; }).map(function (c) { return c.bw; }); }));
    res.pBw = ab ? ab.p : null;
    return res;
  };

  // ------------------------------------------------------------------ merge two copies of one study
  // per animal and per measurement the record with the later mt wins; ties keep the local one.
  // Study settings (name, model, dates, formula, thresholds, groups, control) travel together with their own mt.
  var SETTINGS = ["name", "model", "implant", "d0", "formula", "set", "ctrl", "groups", "rz"];
  T.merge = function (local, inc) {
    var out = JSON.parse(JSON.stringify(local)), rep = { animals: { added: 0, updated: 0, kept: 0 }, meas: { added: 0, updated: 0, kept: 0 }, settings: "kept" };
    if ((inc.mt || 0) > (local.mt || 0)) { SETTINGS.forEach(function (k) { if (k in inc) out[k] = JSON.parse(JSON.stringify(inc[k])); }); out.mt = inc.mt; rep.settings = "updated"; }
    ["animals", "meas"].forEach(function (coll) {
      var src = inc[coll] || {};
      Object.keys(src).forEach(function (k) {
        var a = out[coll][k], b = src[k];
        if (!a) { out[coll][k] = JSON.parse(JSON.stringify(b)); if (!b.del) rep[coll].added++; }
        else if ((b.mt || 0) > (a.mt || 0)) { out[coll][k] = JSON.parse(JSON.stringify(b)); rep[coll].updated++; }
        else if (!T.same(coll, a, b)) rep[coll].kept++;
      });
    });
    return { study: out, report: rep };
  };

  // same content, whatever the shape (a record read back from a file has empty fields filled in)
  T.same = function (coll, a, b) {
    var F = coll === "meas" ? ["l", "w", "h", "bw", "zero", "ulcer", "note", "del"] : ["cage", "sex", "group", "status", "endDate", "endWhy", "note", "del"];
    return F.every(function (f) { var x = a[f], y = b[f]; x = x == null || x === "" || x === false ? null : x; y = y == null || y === "" || y === false ? null : y; return x === y; });
  };

  // ------------------------------------------------------------------ compact form (QR and files)
  // flags: 1 = no palpable tumor, 2 = ulcerated, 4 = deleted
  T.pack = function (st, since) {
    since = since || 0;
    var o = { v: 1, i: st.id, mt: st.mt || 0, s: {}, a: [], m: [] };
    SETTINGS.forEach(function (k) { o.s[k] = st[k]; });
    Object.keys(st.animals).forEach(function (k) {
      var a = st.animals[k];
      if ((a.mt || 0) < since) return;
      o.a.push([a.tag, a.cage || "", a.sex || "", a.group || "", a.status || "on", a.endDate || "", a.endWhy || "", a.note || "", a.mt || 0, a.del ? 1 : 0]);
    });
    Object.keys(st.meas).forEach(function (k) {
      var m = st.meas[k];
      if ((m.mt || 0) < since) return;
      o.m.push([m.tag, m.date, m.l == null ? "" : m.l, m.w == null ? "" : m.w, m.h == null ? "" : m.h, m.bw == null ? "" : m.bw, (m.zero ? 1 : 0) | (m.ulcer ? 2 : 0) | (m.del ? 4 : 0), m.note || "", m.mt || 0]);
    });
    return o;
  };
  T.unpack = function (o) {
    if (!o || o.v !== 1 || !o.i) throw new Error("Not a tumor study transfer.");
    var st = { id: String(o.i), mt: o.mt || 0, animals: {}, meas: {} };
    SETTINGS.forEach(function (k) { st[k] = o.s ? o.s[k] : undefined; });
    if (!st.groups) st.groups = [];
    if (!st.set) st.set = {};
    (o.a || []).forEach(function (r) {
      var a = { tag: String(r[0]), cage: r[1], sex: r[2], group: r[3], status: r[4] || "on", endDate: r[5], endWhy: r[6], note: r[7], mt: r[8] || 0 };
      if (r[9]) a.del = true;
      st.animals[a.tag] = a;
    });
    (o.m || []).forEach(function (r) {
      var m = { tag: String(r[0]), date: r[1], l: num(r[2]), w: num(r[3]), h: num(r[4]), bw: num(r[5]), note: r[7] || "", mt: r[8] || 0 };
      if (r[6] & 1) m.zero = true;
      if (r[6] & 2) m.ulcer = true;
      if (r[6] & 4) m.del = true;
      st.meas[T.key(m.tag, m.date)] = m;
    });
    return st;
  };

  // ------------------------------------------------------------------ base45 (RFC 9285) and QR frames
  var B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  T.b45enc = function (bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 2) {
      if (i + 1 < bytes.length) {
        var x = bytes[i] * 256 + bytes[i + 1];
        s += B45[x % 45] + B45[Math.floor(x / 45) % 45] + B45[Math.floor(x / 2025)];
      } else { var y = bytes[i]; s += B45[y % 45] + B45[Math.floor(y / 45)]; }
    }
    return s;
  };
  T.b45dec = function (s) {
    var out = [];
    for (var i = 0; i < s.length; i += 3) {
      var c = B45.indexOf(s[i]), d = B45.indexOf(s[i + 1]);
      if (c < 0 || d < 0) throw new Error("Bad base45");
      if (i + 2 < s.length) {
        var e = B45.indexOf(s[i + 2]); if (e < 0) throw new Error("Bad base45");
        var x = c + d * 45 + e * 2025; if (x > 65535) throw new Error("Bad base45");
        out.push(x >> 8, x & 255);
      } else { var y = c + d * 45; if (y > 255) throw new Error("Bad base45"); out.push(y); }
    }
    return new Uint8Array(out);
  };
  T.utf8 = function (s) { if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s); return new Uint8Array(Buffer.from(s, "utf8")); };
  T.unutf8 = function (b) { if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(b); return Buffer.from(b).toString("utf8"); };
  // payload: "Z" + base45(deflate-raw(JSON)) or "J" + base45(JSON); frames "TG1/<id>/<i>/<n>/<chunk>"
  T.FRAME = 700;
  T.frames = function (payload, id, size) {
    size = size || T.FRAME;
    var n = Math.max(1, Math.ceil(payload.length / size)), out = [];
    for (var i = 0; i < n; i++) out.push("TG1/" + id + "/" + (i + 1) + "/" + n + "/" + payload.slice(i * size, (i + 1) * size));
    return out;
  };
  T.readFrame = function (text) {
    var m = /^TG1\/([0-9A-Z]{1,8})\/(\d{1,3})\/(\d{1,3})\//.exec(text || "");
    if (!m) return null;
    var i = +m[2], n = +m[3];
    if (!(i >= 1 && i <= n)) return null;
    return { id: m[1], i: i, n: n, data: text.slice(m[0].length) };
  };
  T.collector = function () {   // feed frames in any order and with repeats; done when all parts of one transfer are in
    var c = { id: null, n: 0, parts: {} };
    c.add = function (text) {
      var f = T.readFrame(text);
      if (!f) return { ok: false };
      if (f.id !== c.id) { c.id = f.id; c.n = f.n; c.parts = {}; }
      var fresh = !(f.i in c.parts);
      c.parts[f.i] = f.data;
      return { ok: true, fresh: fresh, have: Object.keys(c.parts).length, n: c.n, done: Object.keys(c.parts).length === c.n };
    };
    c.payload = function () { var s = ""; for (var i = 1; i <= c.n; i++) s += c.parts[i]; return s; };
    return c;
  };

  // ------------------------------------------------------------------ CSV
  T.csvCell = function (v) { v = v == null ? "" : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  T.parseCSV = function (text) {
    text = String(text).replace(/^﻿/, "");
    var first = text.split(/\r?\n/)[0] || "", sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? "\t" : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); });
  };
  T.CSV_HEAD = ["study", "tag", "cage", "sex", "group", "status", "date", "day", "length_mm", "width_mm", "height_mm", "volume_mm3", "body_weight_g", "weight_change_pct", "no_tumor", "ulcerated", "note", "modified"];
  T.toCSV = function (st) {
    var lines = [T.CSV_HEAD.join(",")];
    T.liveAnimals(st).forEach(function (a) {
      var s = T.animalSeries(st, a.tag), g = T.group(st, a.group);
      var byDate = {}; Object.keys(st.meas).forEach(function (k) { var m = st.meas[k]; if (m.tag === a.tag && !m.del) byDate[m.date] = m; });
      if (!s.pts.length) lines.push([st.name, a.tag, a.cage, a.sex, g ? g.name : "", a.status, "", "", "", "", "", "", "", "", "", "", a.note, new Date(a.mt || 0).toISOString()].map(T.csvCell).join(","));
      s.pts.forEach(function (p) {
        var m = byDate[p.date];
        lines.push([st.name, a.tag, a.cage, a.sex, g ? g.name : "", a.status, p.date, st.d0 ? p.day : "", m.l == null ? "" : m.l, m.w == null ? "" : m.w, m.h == null ? "" : m.h,
          fin(p.v) ? +p.v.toFixed(1) : "", m.bw == null ? "" : m.bw, fin(p.bwPct) ? +p.bwPct.toFixed(1) : "", p.zero ? 1 : "", p.ulcer ? 1 : "", p.note, new Date(m.mt || 0).toISOString()].map(T.csvCell).join(","));
      });
    });
    return lines.join("\r\n") + "\r\n";
  };
  // wide: one row per animal, volume per study day
  T.toWideCSV = function (st, metric) {
    metric = metric || "v";
    var dates = T.dates(st), head = ["tag", "group"].concat(dates.map(function (d) { return st.d0 ? "day " + T.diff(d, st.d0) + " (" + d + ")" : d; }));
    var lines = [head.map(T.csvCell).join(",")];
    T.liveAnimals(st).forEach(function (a) {
      var s = T.animalSeries(st, a.tag), g = T.group(st, a.group), by = {};
      s.pts.forEach(function (p) { by[p.date] = p; });
      lines.push([a.tag, g ? g.name : ""].concat(dates.map(function (d) { var p = by[d]; return p && fin(p[metric]) ? +p[metric].toFixed(metric === "rtv" ? 3 : 1) : ""; })).map(T.csvCell).join(","));
    });
    return lines.join("\r\n") + "\r\n";
  };
  var ALIASES = {
    tag: /^(tag|ear ?tag|id|animal( id)?|mouse( id)?|animal no\.?|subject)$/,
    cage: /^cage( no\.?| id)?$/, sex: /^sex$/, group: /^(group|treatment|arm)$/, status: /^status$/,
    date: /^(date|measured|measurement date)$/,
    l: /^(l|length|length_mm|length \(mm\)|long|long axis|diameter 1|d1)$/,
    w: /^(w|width|width_mm|width \(mm\)|short|short axis|diameter 2|d2)$/,
    h: /^(h|height|height_mm|height \(mm\)|depth)$/,
    bw: /^(bw|weight|body ?weight|body_weight_g|body weight \(g\)|weight \(g\)|bw \(g\))$/,
    zero: /^(no_tumor|no tumor|not palpable)$/, ulcer: /^(ulcer|ulcerated|ulceration)$/, note: /^(note|notes|comment|comments)$/, mt: /^(modified|mt|updated)$/
  };
  // rows from T.parseCSV → {animals:{}, meas:{}, rows, skipped:[{line, why}]}; rows without a modified time count as edited at `now`
  T.fromCSV = function (rows, now, groupsByName) {
    var out = { animals: {}, meas: {}, rows: 0, skipped: [], groups: {} };
    if (!rows.length) return out;
    var head = rows[0].map(function (h) { return String(h).trim().toLowerCase(); }), col = {};
    head.forEach(function (h, i) { for (var k in ALIASES) if (col[k] == null && ALIASES[k].test(h)) col[k] = i; });
    if (col.tag == null || col.date == null) { out.error = "Need at least a tag (or ID) column and a date column."; return out; }
    function get(r, k) { return col[k] == null ? "" : String(r[col[k]] == null ? "" : r[col[k]]).trim(); }
    rows.slice(1).forEach(function (r, i) {
      var tag = get(r, "tag");
      if (!tag) { out.skipped.push({ line: i + 2, why: "no tag" }); return; }
      var mtS = get(r, "mt"), mt = mtS ? Date.parse(mtS) : NaN;
      if (!isFinite(mt)) mt = now;
      var gname = get(r, "group"), a = out.animals[tag];
      if (!a) a = out.animals[tag] = { tag: tag, cage: get(r, "cage"), sex: get(r, "sex"), group: gname, status: /^(on|end|dead|out)$/.test(get(r, "status")) ? get(r, "status") : "on", mt: mt };
      if (gname) out.groups[gname] = 1;
      var dS = get(r, "date");
      if (!dS) return;
      var date = T.parseDate(dS);
      if (!date) { out.skipped.push({ line: i + 2, why: "date not read: " + dS }); return; }
      var m = { tag: tag, date: date, l: num(get(r, "l")), w: num(get(r, "w")), h: num(get(r, "h")), bw: num(get(r, "bw")), note: get(r, "note"), mt: mt };
      if (/^(1|yes|y|true|x)$/i.test(get(r, "zero"))) m.zero = true;
      if (/^(1|yes|y|true|x)$/i.test(get(r, "ulcer"))) m.ulcer = true;
      if (m.l == null && m.w == null && m.bw == null && !m.zero) { out.skipped.push({ line: i + 2, why: "no readings" }); return; }
      out.meas[T.key(tag, date)] = m;
      out.rows++;
    });
    return out;
  };

  // ------------------------------------------------------------------ the example study
  // 40 nude mice implanted s.c.; measured twice a week; randomized on Day 0 into 4 groups of 8 at 80–220 mm³.
  // Volumes from Gompertz growth with per-animal variation; body weights drift with treatment.
  T.example = function (lastDate) {
    var R = T.rng(20261212), d0 = T.addDays(lastDate, -21), implant = T.addDays(d0, -10), now = T.ms(lastDate);
    var st = { id: "EXAMPLE1", mt: now, name: "Example: HCT116 xenograft", model: "HCT116, 5×10⁶ cells s.c., right flank, female nude mice", implant: implant, d0: d0, formula: "lw2", set: {}, ctrl: "veh",
      groups: [{ id: "veh", name: "Vehicle" }, { id: "a10", name: "Drug A 10 mg/kg" }, { id: "a30", name: "Drug A 30 mg/kg" }, { id: "b", name: "Drug B 5 mg/kg" }], animals: {}, meas: {} };
    var pre = [-7, -3, 0], post = [3, 7, 10, 14, 17, 21];
    var eff = { veh: 0, a10: 0.3, a30: 0.75, b: 0.55 }, wt = { veh: 0.004, a10: 0.001, a30: -0.003, b: 0.002 };
    function gauss() { var u = 0, v = 0; while (!u) u = R(); v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
    var mice = [];
    for (var i = 1; i <= 40; i++) {
      var tag = "M" + ("0" + i).slice(-2), v0 = Math.exp(Math.log(140) + 0.38 * gauss()), r = 0.2 * (1 + 0.2 * gauss()), bw0 = 20 + 1.4 * gauss();
      mice.push({ tag: tag, cage: "C" + Math.ceil(i / 5), v0: v0, r: r, bw0: bw0 });
      st.animals[tag] = { tag: tag, cage: "C" + Math.ceil(i / 5), sex: "F", group: "", status: "on", mt: now - 30 * T.dayMs };
    }
    function vol(m, day, e) {   // Gompertz-like: rate slows as V grows; treatment slows the rate after Day 0
      var V = m.v0 * Math.exp(m.r * Math.min(day, 0)), K = 8000;
      for (var t = 0; t < day; t++) V = V * Math.exp(m.r * (1 - e) * Math.log(K / V) / Math.log(K / 140));
      return V;
    }
    function caliper(V) {   // L × W² / 2 = V with L/W ≈ 1.4, read to 0.1 mm
      var ratio = 1.4 + 0.15 * gauss(), W = Math.cbrt(2 * V / ratio), L = W * ratio;
      return { l: Math.round(L * 10) / 10, w: Math.round(W * 10) / 10 };
    }
    pre.forEach(function (d) {
      mice.forEach(function (m) {
        var c = caliper(vol(m, d, 0)), date = T.addDays(d0, d);
        st.meas[T.key(m.tag, date)] = { tag: m.tag, date: date, l: c.l, w: c.w, bw: Math.round((m.bw0 + 0.05 * d) * 10) / 10, mt: T.ms(date) + 10 * 3600e3 };
      });
    });
    // randomize on Day 0 volumes the way the page does
    var cands = mice.map(function (m) { var s = T.animalSeries(st, m.tag), p = s.pts[s.pts.length - 1]; return { tag: m.tag, v: p.v, bw: p.bw }; });
    var rz = T.randomize(cands, st.groups.map(function (g) { return { id: g.id, n: 8 }; }), { seed: 4242, vmin: 80, vmax: 220 });
    mice.forEach(function (m) {
      var a = st.animals[m.tag];
      if (rz.assign[m.tag]) a.group = rz.assign[m.tag];
      else { a.status = "out"; a.endWhy = "not randomized"; a.endDate = d0; }
      a.mt = T.ms(d0) + 11 * 3600e3;
    });
    st.rz = { date: d0, seed: 4242, vmin: 80, vmax: 220, iter: 2000, bw: false, n: 32, k: 4 };
    var thin = Object.keys(rz.assign).filter(function (t) { return rz.assign[t] === "a30"; }).sort(T.tagCmp)[0];
    post.forEach(function (d) {
      var date = T.addDays(d0, d);
      mice.forEach(function (m) {
        var a = st.animals[m.tag];
        if (a.status !== "on") return;
        var g = a.group, V = vol(m, d, eff[g]), c = caliper(V), bw = m.bw0 * (1 + wt[g] * d) + 0.3 * gauss();
        if (m.tag === thin) bw -= 0.05 * m.bw0 * Math.max(0, d - 7) / 7;   // one animal losing weight
        var rec = { tag: m.tag, date: date, l: c.l, w: c.w, bw: Math.round(bw * 10) / 10, mt: T.ms(date) + 10 * 3600e3 };
        st.meas[T.key(m.tag, date)] = rec;
        var vv = T.volume(rec, "lw2");
        if (vv >= 1500) { a.status = "end"; a.endDate = date; a.endWhy = "VOL"; a.mt = rec.mt + 3600e3; }
      });
    });
    // an ulcer on the last day
    var ul = Object.keys(st.meas).filter(function (k) { var a = st.animals[st.meas[k].tag]; return st.meas[k].date === lastDate && a.group === "veh" && a.status === "on"; })[0];
    if (ul) { st.meas[ul].ulcer = true; st.meas[ul].note = "small ulcer, monitor"; }
    return st;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = T;
  else root.LMTG = T;
})(this);
