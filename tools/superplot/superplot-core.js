// labmate.tools — 13.1 SuperPlot & Dot Plot Maker: reading the table and the statistics. No page code here.
// Plain data in, plain data out (window.LMSP in the browser, require() in Node).
// t, F, rank tests and Holm come from the luciferase core (tools/luciferase/dlr-core.js, window.LMDL).
(function (root) {
  "use strict";
  var node = typeof require === "function" && typeof module !== "undefined";
  var D = root && root.LMDL ? root.LMDL : node ? require("../luciferase/dlr-core.js") : null;
  var E = root && root.LME ? root.LME : node ? require("../elisa/elisa-core.js") : null;
  var S = {};
  S.ALGO = "labmate-superplot-1";
  S.MAX_ROWS = 20000;

  // ===================================================================
  // 1. The pasted table → rows {g: group, v: value, r: experiment label or null}
  // ===================================================================
  function str(c) { return String(c == null ? "" : c).trim(); }
  // "1.5", "1,5" (decimal comma), "1,234.5", "1e-3"; anything else → null
  S.num = function (c) {
    var t = str(c).replace(/[\s\u00a0\u202f]/g, "").replace(/\u2212/g, "-");
    if (!t) return null;
    if (/^[-+]?\d+,\d+$/.test(t)) t = t.replace(",", ".");
    else if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? parseFloat(t) : null;
  };
  var RE_REP = /^(biol(ogical)?[\s._-]*)?(exp(eriment|t)?s?|rep(licate|eat)?s?|day|date|batch|donor|patient|animal|mouse|mice|rat|litter|passage|culture|dish|run|block|subject|n)([\s._-]*(no\.?|nr|number|id|#|label))?$/i;
  var RE_GRP = /^(group|condition|treatment|genotype|sample|construct|drug|dose|compound|cell[\s_-]*line|category|arm|label)s?([\s._-]*(name|id))?$/i;
  var RE_VAL = /^(value|measurement|measure|intensity|signal|speed|result|reading|y|data|area|count|ratio|fold[\s_-]*change|expression)s?\b/i;

  S.trimGrid = function (grid) {
    var g = (grid || []).map(function (r) { return Array.prototype.map.call(r || [], str); }).filter(function (r) { return r.some(function (c) { return c !== ""; }); });
    var w = g.reduce(function (m, r) { return Math.max(m, r.length); }, 0), keep = [];
    for (var j = 0; j < w; j++) if (g.some(function (r) { return r[j]; })) keep.push(j);
    return g.map(function (r) { return keep.map(function (j) { return r[j] || ""; }); });
  };
  function colInfo(body, j) {
    var num = 0, txt = 0, seen = {}, ints = true;
    body.forEach(function (r) {
      var c = r[j]; if (!c) return;
      var v = S.num(c);
      if (v == null) txt++; else { num++; if (v !== Math.round(v) || v < 0) ints = false; }
      seen[c] = 1;
    });
    var d = Object.keys(seen).length;
    return { num: num, txt: txt, n: num + txt, distinct: d, ints: ints, isNum: num > txt, isTxt: txt > 0 && txt > num };
  }
  // a column of labels: few different whole numbers, each used more than once
  function labelLike(c) { return c.ints && c.num > 2 && c.distinct <= 24 && c.distinct * 2 <= c.num; }

  // → {layout:"long"|"wide", header:bool, second:bool, names[], cols:{g,v,r}, rep}
  S.detect = function (grid) {
    var g = grid, w = g.length ? g[0].length : 0;
    var first = g[0] || [], nNum = first.filter(function (c) { return S.num(c) != null; }).length, nTxt = first.filter(function (c) { return c && S.num(c) == null; }).length;
    var info0 = [], j;
    for (j = 0; j < w; j++) info0.push(colInfo(g.slice(1), j));
    // a header has text above numbers
    var header = g.length > 1 && nTxt > 0 && first.some(function (c, k) { return c && S.num(c) == null && info0[k].isNum; }) && nNum <= nTxt;
    var body = header ? g.slice(1) : g, names = [];
    for (j = 0; j < w; j++) names.push(header && first[j] ? first[j] : "Column " + (j + 1));
    // two header rows: group names (repeated or merged cells), then the experiment of each column
    var filled = first.slice(), run = "";
    for (j = 0; j < w; j++) { if (filled[j]) run = filled[j]; else filled[j] = run; }
    var dup = header && filled.some(function (c, k) { return c && filled.indexOf(c) !== k; }), second = false;
    if (dup && g.length > 2) {
      var s = g[1], ok = s.every(function (c, k) { return c || !first[k]; });
      var small = s.filter(Boolean).every(function (c) { var v = S.num(c); return v == null || (v === Math.round(v) && v >= 1 && v <= 50); });
      var uniq = s.every(function (c, k) { for (var q = 0; q < k; q++) if (filled[q] === filled[k] && s[q] === c) return false; return true; });
      second = ok && small && uniq && s.filter(Boolean).length > 1;
      if (second) body = g.slice(2);
    }
    var info = []; for (j = 0; j < w; j++) info.push(colInfo(body, j));
    var find = function (re, test) { for (var k = 0; k < w; k++) if (header && re.test(names[k]) && (!test || test(info[k], k))) return k; return -1; };
    var gi = find(RE_GRP), ri = find(RE_REP), vi = find(RE_VAL, function (c) { return c.isNum; });
    // "Drug" can also be the name of a wide column: a column of numbers holds groups only beside a named value column
    if (gi >= 0 && !info[gi].isTxt && (vi < 0 || vi === gi)) gi = -1;
    var txtCols = [], numCols = [];
    info.forEach(function (c, k) { if (c.isTxt) txtCols.push(k); else if (c.isNum) numCols.push(k); });
    var res = { header: header, second: second, dup: dup, names: names, filled: filled, info: info, layout: "wide", cols: { g: -1, v: -1, r: -1 }, rep: -1 };
    if (!dup) {
      var tg = txtCols.filter(function (k) { return k !== ri; });
      if (gi < 0 && tg.length && numCols.filter(function (k) { return k !== ri; }).length && info[tg[0]].distinct * 1.5 <= info[tg[0]].n) {
        var others = numCols.filter(function (k) { return k !== ri && !labelLike(info[k]); });
        if (others.length <= 1 || vi >= 0) gi = tg[0];
      }
      if (gi >= 0) {
        var cand = numCols.filter(function (k) { return k !== gi && k !== ri; });
        if (vi < 0 || vi === gi || vi === ri) vi = cand.filter(function (k) { return !labelLike(info[k]); })[0];
        if (vi == null || vi < 0) vi = cand.length ? cand[cand.length - 1] : -1;
        if (ri < 0) { var rc = cand.filter(function (k) { return k !== vi && labelLike(info[k]); }).concat(txtCols.filter(function (k) { return k !== gi; })); ri = rc.length ? rc[0] : -1; }
        if (vi >= 0) { res.layout = "long"; res.cols = { g: gi, v: vi, r: ri }; return res; }
      }
    }
    // wide: one column per group; an experiment column is recognised by its name or by being the only text column
    if (!dup) {
      if (ri >= 0) res.rep = ri;
      else if (txtCols.length === 1 && numCols.length) res.rep = txtCols[0];
    }
    return res;
  };

  // map = {layout, header, cols:{g,v,r}, rep: column index | -1 none | -2 every row is one experiment}
  S.toRows = function (grid, det, map) {
    var out = [], bad = 0, noRep = 0, noGrp = 0, i, j, badEx = [];
    var start = map.layout === "wide" && det.second ? 2 : (map.header ? 1 : 0);
    var push = function (g, c, r) {
      if (!str(c)) return;
      var v = S.num(c);
      if (v == null) { bad++; if (badEx.length < 3) badEx.push(str(c)); return; }
      if (!g) { noGrp++; return; }
      out.push({ g: g, v: v, r: r == null || r === "" ? null : String(r) });
    };
    if (map.layout === "long") {
      for (i = start; i < grid.length; i++) push(grid[i][map.cols.g] || "", map.cols.v >= 0 ? grid[i][map.cols.v] : "", map.cols.r >= 0 ? grid[i][map.cols.r] : null);
    } else {
      var w = grid.length ? grid[0].length : 0, occ = {}, label = [], gname = [];
      for (j = 0; j < w; j++) {
        if (j === map.rep) continue;
        var nm = map.header ? det.filled[j] || "" : "Group " + (j + 1);
        gname[j] = nm; occ[nm] = (occ[nm] || 0) + 1;
        label[j] = det.dup ? (det.second && grid[1][j] ? grid[1][j] : String(occ[nm])) : null;
      }
      for (i = start; i < grid.length; i++) for (j = 0; j < w; j++) {
        if (j === map.rep) continue;
        push(gname[j], grid[i][j], det.dup ? label[j] : map.rep >= 0 ? grid[i][map.rep] : map.rep === -2 ? String(i - start + 1) : null);
      }
    }
    if (out.some(function (r) { return r.r != null; })) { var keep = out.filter(function (r) { return r.r != null; }); noRep = out.length - keep.length; out = keep; }
    var cut = Math.max(0, out.length - S.MAX_ROWS);
    return { rows: out.slice(0, S.MAX_ROWS), bad: bad, badEx: badEx, noRep: noRep, noGrp: noGrp, cut: cut };
  };

  // ===================================================================
  // 2. Studentized range (Tukey) and Dunnett distributions by Gauss–Legendre quadrature
  // ===================================================================
  function gauss(n) {
    var x = [], w = [];
    for (var i = 0; i < n; i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 1;
      for (var it = 0; it < 100; it++) {
        var p1 = 1, p2 = 0;
        for (var j = 0; j < n; j++) { var p3 = p2; p2 = p1; p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1); }
        pp = n * (z * p1 - p2) / (z * z - 1);
        var dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-15) break;
      }
      x.push(z); w.push(2 / ((1 - z * z) * pp * pp));
    }
    return { x: x, w: w };
  }
  var GL = null, PHI = null, H = 0.005, LIM = 9;
  function nodes(a, b, panels) {
    GL = GL || gauss(24);
    var xs = [], ws = [], h = (b - a) / panels;
    for (var p = 0; p < panels; p++) for (var i = 0; i < 24; i++) { xs.push(a + h * (p + (GL.x[i] + 1) / 2)); ws.push(GL.w[i] * h / 2); }
    return { x: xs, w: ws };
  }
  function pdf(z) { return Math.exp(-z * z / 2) / 2.5066282746310002; }
  // normal CDF from a table with cubic Hermite interpolation (error below 1e-11)
  function phi(z) {
    if (!PHI) { PHI = []; for (var i = 0; i <= 2 * LIM / H + 1; i++) { var t = -LIM + i * H, q = D.pChi2(t * t, 1) / 2; PHI.push(t < 0 ? q : 1 - q); } }
    if (z <= -LIM) return 0;
    if (z >= LIM) return 1;
    var u = (z + LIM) / H, k = Math.floor(u), f = u - k, x0 = -LIM + k * H, a = PHI[k], b = PHI[k + 1], m0 = pdf(x0) * H, m1 = pdf(x0 + H) * H, f2 = f * f, f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * a + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * b + (f3 - f2) * m1;
  }
  S.phi = phi;
  function lgam(x) { // Stirling with shift
    var s = 0; while (x < 10) { s -= Math.log(x); x++; }
    var i = 1 / (x * x);
    return s + (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + (1 / 12 - i * (1 / 360 - i * (1 / 1260 - i / 1680))) / x;
  }
  // E over s = sqrt(chi²_df / df) of tail(s)
  function overS(df, tail) {
    var sd = 1 / Math.sqrt(2 * df), n = nodes(Math.max(0, 1 - 9 * sd), 1 + 11 * sd, 6);
    var c = Math.log(2) + df / 2 * Math.log(df / 2) - lgam(df / 2), sum = 0;
    for (var i = 0; i < n.x.length; i++) {
      var s = n.x[i]; if (s <= 0) continue;
      var f = Math.exp(c + (df - 1) * Math.log(s) - df * s * s / 2);
      if (f > 1e-18) sum += n.w[i] * f * tail(s);
    }
    return Math.max(0, Math.min(1, sum));
  }
  var ZN = null;
  function zn() { return (ZN = ZN || nodes(-8, 8, 6)); }
  // upper tail of the studentized range: k means, df
  S.pTukey = function (q, k, df) {
    if (!(q > 0)) return 1; if (!isFinite(q)) return 0;
    var z = zn(), ph = z.x.map(phi), d = z.x.map(pdf);
    return overS(df, function (s) {
      var sum = 0;
      for (var i = 0; i < z.x.length; i++) sum += z.w[i] * d[i] * Math.pow(Math.max(0, ph[i] - phi(z.x[i] - q * s)), k - 1);
      return Math.max(0, 1 - k * sum);
    });
  };
  // two-sided Dunnett: P(max |T_i| ≥ t), n0 = control size, ns = treated sizes
  S.pDunnett = function (t, n0, ns, df) {
    t = Math.abs(t); if (!(t > 0)) return 1; if (!isFinite(t)) return 0;
    var z = zn(), d = z.x.map(pdf), cnt = {};
    ns.forEach(function (n) { cnt[n] = (cnt[n] || 0) + 1; });
    var L = Object.keys(cnt).map(function (n) { var l2 = +n / (+n + n0); return { a: Math.sqrt(l2), b: Math.sqrt(1 - l2), m: cnt[n] }; });
    return overS(df, function (s) {
      var sum = 0;
      for (var i = 0; i < z.x.length; i++) {
        var pr = 1;
        for (var j = 0; j < L.length; j++) { var o = L[j]; pr *= Math.pow(Math.max(0, phi((o.a * z.x[i] + t * s) / o.b) - phi((o.a * z.x[i] - t * s) / o.b)), o.m); }
        sum += z.w[i] * d[i] * pr;
      }
      return Math.max(0, 1 - sum);
    });
  };

  // ===================================================================
  // 3. Tests on replicate values
  // ===================================================================
  var mean = D.mean, sd = D.sd, median = D.median;
  function v2(a) { var s = sd(a); return s * s; }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  // Student's t with pooled variance
  S.student = function (a, b) {
    var df = a.length + b.length - 2, sp = ((a.length - 1) * v2(a) + (b.length - 1) * v2(b)) / df;
    if (a.length < 2 || b.length < 2) return null;
    var se = Math.sqrt(sp * (1 / a.length + 1 / b.length)), diff = mean(a) - mean(b);
    if (!(se > 0)) return null;
    return { t: diff / se, df: df, p: D.pT(diff / se, df), diff: diff, se: se };
  };
  S.anova = function (gs) {
    var N = sum(gs.map(function (g) { return g.length; })), k = gs.length, all = [].concat.apply([], gs), G = mean(all);
    var ssb = sum(gs.map(function (g) { return g.length * Math.pow(mean(g) - G, 2); })), ssw = sum(gs.map(function (g) { return g.length > 1 ? v2(g) * (g.length - 1) : 0; }));
    var df1 = k - 1, df2 = N - k, mse = ssw / df2;
    if (!(df2 > 0) || !(mse > 0)) return null;
    var F = ssb / df1 / mse;
    return { F: F, df1: df1, df2: df2, mse: mse, p: E.pF(F, df1, df2) };
  };
  // repeated-measures ANOVA on complete blocks m[block][group]; with the Greenhouse–Geisser epsilon
  S.rm = function (m) {
    var r = D.rmAnova(m), n = m.length, k = m[0].length, i, j;
    if (!r || !isFinite(r.F)) return null;
    var cm = [], c = [];
    for (j = 0; j < k; j++) cm.push(mean(m.map(function (b) { return b[j]; })));
    for (i = 0; i < k; i++) { c.push([]); for (j = 0; j < k; j++) c[i].push(sum(m.map(function (b) { return (b[i] - cm[i]) * (b[j] - cm[j]); })) / (n - 1)); }
    var rowM = c.map(mean), G = mean(rowM), tr = 0, sq = 0;
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) { var x = c[i][j] - rowM[i] - rowM[j] + G; if (i === j) tr += x; sq += x * x; }
    var eps = Math.min(1, Math.max(1 / (k - 1), sq > 0 ? tr * tr / ((k - 1) * sq) : 1));
    return { F: r.F, df1: r.df1, df2: r.df2, p: r.p, eps: eps, pGG: E.pF(r.F, r.df1 * eps, r.df2 * eps), mse: tr / (k - 1) };
  };

  // ===================================================================
  // 4. The analysis
  //  rows [{g,v,r}], set {center:"mean"|"median", log, design:"auto"|"paired"|"unpaired", spread:"welch"|"equal", rank, cmp:"ctrl"|"all", ctrl, order:[names], hidden:{name:1}}
  // ===================================================================
  function natCmp(a, b) { var x = parseFloat(a), y = parseFloat(b); return isFinite(x) && isFinite(y) && x !== y ? x - y : String(a).localeCompare(String(b), "en", { numeric: true }); }
  S.summary = function (vals, log) { // vals already on the analysis scale
    var n = vals.length, m = n ? mean(vals) : NaN, s = n > 1 ? sd(vals) : NaN, se = s / Math.sqrt(n), h = n > 1 ? D.qT(0.05, n - 1) * se : NaN;
    var b = function (x) { return log ? Math.pow(10, x) : x; };
    var iv = function (d) { return isFinite(d) ? [b(m - d), b(m + d)] : null; };
    return { n: n, mean: b(m), sdRaw: s, sd: iv(s), sem: iv(se), ci: iv(h), m: m };
  };
  S.analyse = function (rows, set) {
    set = set || {};
    var log = !!set.log, center = set.center === "median" ? median : mean, out = { algo: S.ALGO, log: log, flags: [], dropped: 0, groups: [], reps: [] };
    if (log) { var pos = rows.filter(function (r) { return r.v > 0; }); out.dropped = rows.length - pos.length; if (out.dropped) out.flags.push("nonpos"); rows = pos; }
    out.hasRep = rows.some(function (r) { return r.r != null; });
    var names = [];
    var seen = {}; rows.forEach(function (r) { if (!seen["$" + r.g]) { seen["$" + r.g] = 1; names.push(r.g); } });
    var order = (set.order || []).filter(function (g) { return names.indexOf(g) >= 0; });
    names.forEach(function (g) { if (order.indexOf(g) < 0) order.push(g); });
    out.all = order;
    order = order.filter(function (g) { return !(set.hidden && set.hidden[g]); });
    var by = {}; order.forEach(function (g) { by["$" + g] = []; });
    var reps = {};
    rows.forEach(function (r) { if (by["$" + r.g]) { by["$" + r.g].push(r); if (r.r != null) reps["$" + r.r] = 1; } });
    out.reps = Object.keys(reps).map(function (k) { return k.slice(1); }).sort(natCmp);
    var L = function (x) { return log ? Math.log(x) / Math.LN10 : x; };
    out.groups = order.map(function (g) {
      var rs = by["$" + g], G = { name: g, rows: rs, nObs: rs.length, units: [] };
      if (out.hasRep) out.reps.forEach(function (e) {
        var vs = rs.filter(function (r) { return r.r === e; }).map(function (r) { return r.v; });
        if (vs.length) G.units.push({ rep: e, v: center(vs), n: vs.length });
      });
      else rs.forEach(function (r) { G.units.push({ rep: null, v: r.v, n: 1 }); });
      G.x = G.units.map(function (u) { return L(u.v); });
      G.sum = S.summary(G.x, log); G.n = G.units.length;
      return G;
    });
    out.ctrl = order.indexOf(set.ctrl) >= 0 ? set.ctrl : order[0];
    out.tech = out.hasRep && out.groups.some(function (G) { return G.nObs > G.n; });
    if (!out.hasRep && out.groups.some(function (G) { return G.nObs > 12; })) out.flags.push("norep");
    if (out.groups.some(function (G) { return G.n < 3; })) out.flags.push("fewn");
    out.test = S.tests(out, set);
    // what a t-test on every single value would have said (never used for the figure; shown to make the point)
    if (out.tech) out.test.pairs.forEach(function (q) {
      var raw = [q.ia, q.ib].map(function (i) { return out.groups[i].rows.map(function (r) { return L(r.v); }); }), nv = D.welch(raw[0], raw[1]);
      q.naive = nv && isFinite(nv.t) ? nv.p : NaN;
    });
    return out;
  };

  S.tests = function (res, set) {
    var gs = res.groups, k = gs.length, T = { k: k, kind: null, design: null, why: [], pairs: [], omni: null, post: null };
    if (k < 2) { T.why.push("need2"); return T; }
    // pairing: the same experiment label in every group
    var full = res.reps.filter(function (e) { return gs.every(function (G) { return G.units.some(function (u) { return u.rep === e; }); }); });
    T.shared = full.length; T.canPair = res.hasRep && full.length >= 2;
    var auto = T.canPair && (full.length === res.reps.length || full.length >= 3);
    var paired = set.design === "paired" ? T.canPair : set.design === "unpaired" ? false : auto;
    T.auto = set.design !== "paired" && set.design !== "unpaired";
    if (set.design === "paired" && !T.canPair) T.why.push("cantpair");
    T.design = paired ? "paired" : "unpaired";
    T.left = paired ? res.reps.filter(function (e) { return full.indexOf(e) < 0; }) : [];
    var X = paired ? gs.map(function (G) { return full.map(function (e) { return G.x[G.units.findIndex(function (u) { return u.rep === e; })]; }); }) : gs.map(function (G) { return G.x; });
    var minN = T.minN = Math.min.apply(null, X.map(function (x) { return x.length; }));
    T.ns = X.map(function (x) { return x.length; });
    if (minN < 2) { T.why.push("n1"); return T; }
    var blocks = paired ? full.map(function (e, i) { return X.map(function (x) { return x[i]; }); }) : null;
    var rank = !!set.rank, eq = set.spread === "equal", vsC = set.cmp !== "all";
    var ci = Math.max(0, gs.findIndex(function (G) { return G.name === res.ctrl; })), pairs = [], i, j;
    if (vsC) { for (i = 0; i < k; i++) if (i !== ci) pairs.push([i, ci]); }
    else for (i = 0; i < k; i++) for (j = i + 1; j < k; j++) pairs.push([j, i]);
    T.rank = rank;
    if (k === 2) {
      T.kind = rank ? (paired ? "wilcoxon" : "mannWhitney") : paired ? "paired" : eq ? "student" : "welch";
    } else if (rank) {
      T.kind = paired ? "friedman" : "kruskal"; T.omni = paired ? D.friedman(blocks) : D.kruskal(X); T.post = "holm";
    } else if (paired) {
      T.omni = S.rm(blocks); T.kind = eq ? "rm" : "rmGG"; T.post = eq ? (vsC ? "dunnett" : "tukey") : "holm";
      if (T.omni && !eq) T.omni = { F: T.omni.F, df1: T.omni.df1 * T.omni.eps, df2: T.omni.df2 * T.omni.eps, p: T.omni.pGG, eps: T.omni.eps };
    } else {
      T.omni = eq ? S.anova(X) : D.welchAnova(X); T.kind = eq ? "anova" : "welchAnova"; T.post = eq ? (vsC ? "dunnett" : "tukey") : (vsC ? "holm" : "gamesHowell");
    }
    T.pairs = pairs.map(function (pq) {
      var a = X[pq[0]], b = X[pq[1]], r = null, diff = mean(a) - mean(b), n1 = a.length, n2 = b.length;
      var d = paired ? a.map(function (v, q) { return v - b[q]; }) : null;
      if (rank) r = paired ? D.wilcoxon(d) : D.mannWhitney(a, b);
      else if (T.post === "dunnett" || T.post === "tukey") {
        if (T.omni) {
          var se = Math.sqrt(T.omni.mse * (1 / n1 + 1 / n2)), t = diff / se, df = T.omni.df2;
          r = { t: t, df: df, p: D.pT(t, df) };
          r.pAdj = T.post === "tukey" ? S.pTukey(Math.abs(t) * Math.SQRT2, k, df) : S.pDunnett(t, X[ci].length, X.filter(function (x, q) { return q !== ci; }).map(function (x) { return x.length; }), df);
        }
      } else if (paired) r = D.tOne(d);
      else r = eq ? S.student(a, b) : D.welch(a, b);
      // no spread at all: a t-test has no answer
      if (r && r.t != null && !isFinite(r.t)) r = null;
      if (r && T.post === "gamesHowell") r.pAdj = S.pTukey(Math.abs(r.t) * Math.SQRT2, k, r.df);
      return { a: gs[pq[0]].name, b: gs[pq[1]].name, ia: pq[0], ib: pq[1], diff: res.log ? null : diff, ratio: res.log ? Math.pow(10, diff) : (mean(b) !== 0 && mean(a) / mean(b) > 0 ? mean(a) / mean(b) : null), stat: r, p: r ? r.p : NaN, pAdj: r ? (r.pAdj != null ? r.pAdj : r.p) : NaN };
    });
    if (T.post === "holm") { var h = D.holm(T.pairs.map(function (q) { return q.p; })); T.pairs.forEach(function (q, z) { q.pAdj = h[z]; }); if (T.pairs.length < 2) T.post = null; }
    if (rank) {
      if (paired) T.minP = Math.pow(2, 1 - minN);
      else { var na = Math.min.apply(null, T.ns), comb = 1; for (var q = 1; q <= na; q++) comb = comb * (2 * na - q + 1) / q; T.minP = 2 / comb; }
      T.minP = Math.min(1, T.minP * (T.post === "holm" ? T.pairs.length : 1));
    }
    return T;
  };

  S.fmtP = D.fmtP; S.stars = D.stars; S.median = median; S.mean = mean; S.sd = sd;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
  if (root) root.LMSP = S;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
