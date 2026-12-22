// labmate.tools — 13.1 SuperPlot & Dot Plot Maker: the figure as an SVG string. No page code here.
// All lengths are points (1 pt = 1/72 inch), so a figure 85 mm wide with 7 pt text prints at exactly that size.
(function (root) {
  "use strict";
  var V = {};
  V.MM = 72 / 25.4;
  V.PALETTES = {
    // Okabe & Ito (2008), readable with colour-vision deficiency; experiments also get their own marker shape
    okabe: ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#D55E00", "#56B4E9"],
    // Paul Tol, "bright"
    tol: ["#4477AA", "#EE6677", "#228833", "#CCBB44", "#66CCEE", "#AA3377"],
    grey: ["#262626", "#8C8C8C", "#595959", "#BFBFBF", "#404040", "#A6A6A6"]
  };
  V.SHAPES = ["circle", "square", "triUp", "diamond", "triDown", "hex"];
  // experiment i → colour + shape; the pair stays unique up to 36 experiments
  V.repStyle = function (i, pal) { return { color: pal[i % pal.length], shape: V.SHAPES[(i + Math.floor(i / 6)) % 6] }; };
  V.DEFAULTS = { type: "super", w: 85, h: 75, font: 7, dot: 2.6, pal: "okabe", err: "sem", color: "rep", vals: true, means: true, lines: true, legend: true, nlab: true, ann: "stars", grid: false, title: "", ylab: "", ymin: null, ymax: null, bg: true };
  // what each plot type starts with
  V.PRESET = {
    "super": { color: "rep", vals: true, means: true },
    dots: { color: "group", vals: false, means: true },
    bar: { color: "group", vals: false, means: true },
    box: { color: "group", vals: true, means: false },
    violin: { color: "rep", vals: false, means: true }
  };

  function f(x) { return String(Math.round(x * 100) / 100); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // width of a text in Arial, near enough for layout (em per character)
  V.textW = function (s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) { var c = s[i]; w += /[iljI.,:;|!'’ ()\[\]ftr]/.test(c) ? 0.3 : /[mwMW%@]/.test(c) ? 0.87 : /[A-Z0-9±µ=+−–<>]/.test(c) ? 0.64 : 0.54; }
    return w * size;
  };
  V.path = function (shape, x, y, r) {
    if (shape === "square") return "M" + f(x - r * 0.88) + " " + f(y - r * 0.88) + "h" + f(r * 1.76) + "v" + f(r * 1.76) + "h" + f(-r * 1.76) + "Z";
    if (shape === "triUp") return "M" + f(x) + " " + f(y - r * 1.2) + "L" + f(x + r * 1.1) + " " + f(y + r * 0.8) + "H" + f(x - r * 1.1) + "Z";
    if (shape === "triDown") return "M" + f(x) + " " + f(y + r * 1.2) + "L" + f(x + r * 1.1) + " " + f(y - r * 0.8) + "H" + f(x - r * 1.1) + "Z";
    if (shape === "diamond") return "M" + f(x) + " " + f(y - r * 1.25) + "L" + f(x + r * 1.1) + " " + f(y) + "L" + f(x) + " " + f(y + r * 1.25) + "L" + f(x - r * 1.1) + " " + f(y) + "Z";
    if (shape === "hex") { var p = ""; for (var i = 0; i < 6; i++) { var a = Math.PI / 3 * i; p += (i ? "L" : "M") + f(x + r * 1.05 * Math.cos(a)) + " " + f(y + r * 1.05 * Math.sin(a)); } return p + "Z"; }
    return "M" + f(x - r) + " " + f(y) + "a" + f(r) + " " + f(r) + " 0 1 0 " + f(2 * r) + " 0a" + f(r) + " " + f(r) + " 0 1 0 " + f(-2 * r) + " 0Z";
  };

  // axis ticks
  V.ticks = function (lo, hi, want) {
    if (!(hi > lo)) hi = lo + 1;
    var raw = (hi - lo) / (want || 5), mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).filter(function (s) { return s >= raw * 0.999; })[0];
    var a = Math.floor(lo / st + 1e-9), b = Math.ceil(hi / st - 1e-9), t = [];
    for (var i = a; i <= b; i++) t.push(+(i * st).toPrecision(12));
    return t;
  };
  V.logTicks = function (lo, hi) {
    var e0 = Math.floor(Math.log10(lo) + 1e-9), e1 = Math.ceil(Math.log10(hi) - 1e-9), dec = [], fine = [], e;
    for (e = e0; e <= e1; e++) dec.push(Math.pow(10, e));
    for (e = e0; e <= e1; e++) [1, 2, 5].forEach(function (k) { fine.push(k * Math.pow(10, e)); });
    var inside = dec.filter(function (v) { return v >= lo && v <= hi; });
    if (inside.length >= 3) { var step = Math.ceil(dec.length / 7); return dec.filter(function (v, i) { return i % step === 0; }); }
    // short range: 1-2-5 steps, starting at the last one below the data
    var a = 0, b = fine.length - 1;
    while (a + 1 < fine.length && fine[a + 1] <= lo * (1 + 1e-9)) a++;
    while (b - 1 > a && fine[b - 1] >= hi * (1 - 1e-9)) b--;
    return fine.slice(a, b + 1);
  };
  function sup(n) { return String(n).split("").map(function (c) { return { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" }[c]; }).join(""); }
  V.tickLab = function (v, step) {
    var a = Math.abs(v);
    if (v === 0) return "0";
    if (a >= 1e5 || a < 1e-3) {
      var e = Math.floor(Math.log10(a) + 1e-9), m = +(v / Math.pow(10, e)).toPrecision(3);
      return (m === 1 ? "" : String(m).replace("-", "−") + "×") + "10" + sup(e);
    }
    var d = step ? Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9))) : 0;
    if (step && Math.abs(step * Math.pow(10, d) - Math.round(step * Math.pow(10, d))) > 1e-6) d++;
    return (step ? v.toFixed(d) : String(+v.toPrecision(3))).replace("-", "−");
  };

  // points side by side without overlap; when a group is too dense, squeezed to the width it has
  V.swarm = function (ys, d, hw) {
    var n = ys.length, x = new Array(n).fill(0), i;
    if (n > 600) { // quasi-random, as wide as the local density
      var s = ys.slice().sort(function (a, b) { return a - b; }), bw = Math.max(d, (s[n - 1] - s[0]) / 25), dens = ys.map(function (y) { return bis(s, y + bw) - bis(s, y - bw); }), mx = Math.max.apply(null, dens);
      return ys.map(function (y, k) { var q = 0, b = 0.5, m = k + 1; while (m) { if (m & 1) q += b; m >>= 1; b /= 2; } return (q * 2 - 1) * hw * dens[k] / mx; });
    }
    var idx = ys.map(function (y, k) { return k; }).sort(function (a, b) { return ys[a] - ys[b] || a - b; }), done = [];
    idx.forEach(function (k, rank) {
      var near = [];
      for (i = done.length - 1; i >= 0; i--) { var j = done[i], dy = ys[k] - ys[j]; if (dy >= d) break; near.push([x[j], Math.sqrt(d * d - dy * dy)]); }
      if (near.length) {
        var c = [0]; near.forEach(function (o) { c.push(o[0] - o[1] - 1e-6, o[0] + o[1] + 1e-6); });
        c.sort(function (a, b) { return Math.abs(a) - Math.abs(b) || (rank % 2 ? a - b : b - a); });
        for (i = 0; i < c.length; i++) if (near.every(function (o) { return Math.abs(c[i] - o[0]) >= o[1]; })) { x[k] = c[i]; break; }
      }
      done.push(k);
    });
    var w = Math.max.apply(null, x.map(Math.abs).concat([0]));
    return w > hw ? x.map(function (v) { return v * hw / w; }) : x;
  };
  function bis(s, v) { var a = 0, b = s.length; while (a < b) { var m = (a + b) >> 1; if (s[m] <= v) a = m + 1; else b = m; } return a; }
  V.quant = function (a, p) { var s = a.slice().sort(function (x, y) { return x - y; }), h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (h - i) * ((s[i + 1] == null ? s[i] : s[i + 1]) - s[i]); };
  // Tukey box: quartiles, whiskers to the last value within 1.5 × IQR
  V.box = function (a) {
    var q1 = V.quant(a, 0.25), q3 = V.quant(a, 0.75), i = q3 - q1, inn = a.filter(function (v) { return v >= q1 - 1.5 * i && v <= q3 + 1.5 * i; });
    return { q1: q1, med: V.quant(a, 0.5), q3: q3, lo: Math.min.apply(null, inn), hi: Math.max.apply(null, inn) };
  };
  // Gaussian kernel density (Silverman bandwidth), cut at the lowest and highest value
  V.kde = function (a, m) {
    var n = a.length, mu = a.reduce(function (x, y) { return x + y; }, 0) / n, sd = Math.sqrt(a.reduce(function (x, y) { return x + (y - mu) * (y - mu); }, 0) / Math.max(1, n - 1));
    var iqr = V.quant(a, 0.75) - V.quant(a, 0.25), h = 0.9 * Math.min(sd, iqr > 0 ? iqr / 1.34 : sd) * Math.pow(n, -0.2), lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), out = [];
    if (!(h > 0)) return null;
    for (var i = 0; i <= m; i++) { var y = lo + (hi - lo) * i / m, s = 0; for (var j = 0; j < n; j++) { var u = (y - a[j]) / h; if (Math.abs(u) < 6) s += Math.exp(-u * u / 2); } out.push([y, s / n / h]); }
    return out;
  };

  function wrap(s, max, size) {
    var lines = [""];
    String(s).split(/\s+/).forEach(function (w) { var l = lines[lines.length - 1]; if (l && V.textW(l + " " + w, size) > max) lines.push(w); else lines[lines.length - 1] = (l + " " + w).trim(); });
    return lines;
  }
  function mix(hex, t) { var n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return Math.round(v + (255 - v) * t); }); return "#" + c.map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join(""); }
  V.mix = mix;

  // res: LMSP.analyse(); o: options (V.DEFAULTS) + labels{group: shown name}, gcol{group: hex}, rcol{experiment: hex}, pairs: [{a, b, text, star}], hover: bool
  V.draw = function (res, o) {
    o = Object.assign({}, V.DEFAULTS, o);
    var G = res.groups.filter(function (g) { return g.nObs; }), k = G.length, log = res.log, W = o.w * V.MM, H = o.h * V.MM, fs = o.font, lw = Math.max(0.5, fs / 9.5);
    var pal = V.PALETTES[o.pal] || V.PALETTES.okabe, INK = "#1a1a1a", info = { type: o.type, hw: 0 };
    var type = o.type, name = function (g) { return (o.labels && o.labels[g.name]) || g.name; };
    // without separate cells per experiment there is one layer of points
    var tech = res.tech, showVals = tech ? o.vals : true, showMeans = tech ? o.means : false;
    if (tech && !showVals && !showMeans && type !== "box" && type !== "violin") showMeans = true;
    var byRep = o.color === "rep" && res.hasRep;
    var rs = {}; res.reps.forEach(function (r, i) { var q = V.repStyle(i, pal); rs["$" + r] = { color: (o.rcol && o.rcol[r]) || q.color, shape: q.shape }; });
    var gc = {}; G.forEach(function (g) { var i = res.all.indexOf(g.name); gc["$" + g.name] = (o.gcol && o.gcol[g.name]) || pal[i % pal.length]; });
    var hover = function (t) { return o.hover ? "<title>" + esc(t) + "</title>" : ""; };
    var num = function (v) { return String(+v.toPrecision(4)); };

    // ---- y range
    var all = [], T = function (v) { return log ? Math.log10(v) : v; }, bar = type === "bar" && !log;
    G.forEach(function (g) {
      if (showVals || type === "box" || type === "violin") g.rows.forEach(function (r) { all.push(r.v); });
      if (showMeans) g.units.forEach(function (u) { all.push(u.v); });
      all.push(g.sum.mean);
      var e = type === "box" ? null : g.sum[o.err]; if (e) all.push(e[0], e[1]);
    });
    all = all.filter(function (v) { return isFinite(v) && (!log || v > 0); });
    if (!all.length) all = [log ? 1 : 0, 10];
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), ticks;
    if (lo === hi) { if (log) { lo /= 2; hi *= 2; } else { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; } }
    var uMin = o.ymin != null && isFinite(o.ymin) && (!log || o.ymin > 0) ? o.ymin : null, uMax = o.ymax != null && isFinite(o.ymax) && (!log || o.ymax > 0) ? o.ymax : null;
    if (bar) { lo = Math.min(0, lo); hi = Math.max(0, hi); if (uMin != null && uMin > 0) { uMin = 0; info.barzero = true; } }
    else if (!log && lo > 0 && lo < (hi - lo) * 0.6) lo = 0; // close to zero: show zero
    if (uMin != null) lo = uMin; if (uMax != null) hi = uMax;
    if (hi <= lo) { hi = log ? lo * 10 : lo + 1; info.badrange = true; uMin = uMax = null; }
    ticks = log ? V.logTicks(lo, hi) : V.ticks(lo, hi, Math.max(3, Math.min(6, Math.round(H / fs / 5))));
    var y0 = uMin != null ? uMin : ticks[0], y1 = uMax != null ? uMax : ticks[ticks.length - 1];
    var inR = function (v) { return T(v) >= T(y0) - 1e-9 * (T(y1) - T(y0)) && T(v) <= T(y1) + 1e-9 * (T(y1) - T(y0)); };
    ticks = ticks.filter(inR);
    var step = ticks.length > 1 ? ticks[1] - ticks[0] : 0, labs = ticks.map(function (t) { return V.tickLab(t, log ? 0 : step); });
    info.clipped = 0; G.forEach(function (g) { if (showVals) g.rows.forEach(function (r) { if (!inR(r.v)) info.clipped++; }); if (showMeans) g.units.forEach(function (u) { if (!inR(u.v)) info.clipped++; }); });

    // ---- margins
    var pad = fs * 0.6, tl = fs * 0.5;
    var mL = pad + (o.ylab ? fs * 1.5 : 0) + Math.max.apply(null, labs.map(function (s) { return V.textW(s, fs); }).concat([fs])) + tl + 2, mR = pad;
    var pw = W - mL - mR, band = pw / Math.max(1, k);
    var labels = G.map(function (g) { return wrap(name(g), band * 0.96, fs); });
    var rot = labels.some(function (L) { return L.length > 3 || L.some(function (s) { return V.textW(s, fs) > band * 1.02; }); });
    var longest = Math.max.apply(null, G.map(function (g) { return V.textW(name(g), fs); }).concat([0])), maxRot = H * 0.35;
    var nText = G.map(function (g) { return "n = " + g.n; }), nl = o.nlab ? fs * 1.25 : 0;
    var labH = rot ? Math.min(maxRot, longest * 0.71) + fs * 0.9 : Math.max.apply(null, labels.map(function (L) { return L.length; }).concat([1])) * fs * 1.18;
    if (rot) { var over = V.textW(name(G[0] || { name: "" }), fs) * 0.71 - band / 2; if (over > mL - pad) { mL = Math.min(W * 0.4, over + pad); pw = W - mL - mR; band = pw / Math.max(1, k); } }
    var mB = pad + labH + nl + tl + 1, mT = pad;
    var titleH = o.title ? fs * 1.7 : 0; mT += titleH;
    // legend rows (experiments)
    var leg = [];
    if (o.legend && byRep && res.reps.length > 1) {
      var lx = 0, row = 0, avail = W - mL - mR;
      res.reps.forEach(function (r) { var t = /^\d+(\.\d+)?$/.test(r) ? (o.repWord || "Exp.") + " " + r : r, w = fs * 1.25 + V.textW(t, fs * 0.92) + fs * 0.7; if (lx && lx + w > avail) { lx = 0; row++; } leg.push({ r: r, t: t, x: lx, row: row }); lx += w; });
      mT += (row + 1) * fs * 1.4 + fs * 0.3;
    }
    var legH = leg.length ? (leg[leg.length - 1].row + 1) * fs * 1.4 + fs * 0.3 : 0;
    // brackets: short ones first, each above what it spans
    var br = (o.ann === "none" ? [] : (o.pairs || [])).map(function (q) { var a = G.findIndex(function (g) { return g.name === q.a; }), b = G.findIndex(function (g) { return g.name === q.b; }); return a < 0 || b < 0 ? null : { a: Math.min(a, b), b: Math.max(a, b), text: q.text, star: q.star, lev: 0 }; }).filter(Boolean);
    // many comparisons with one control: the result goes above each group instead of a stack of brackets
    var over1 = br.length > 3 && o.ctrl != null && (o.pairs || []).every(function (q) { return q.b === o.ctrl; }), above = {};
    if (over1) { br.forEach(function (q) { var c = G.findIndex(function (g) { return g.name === o.ctrl; }); above[q.a === c ? q.b : q.a] = q; }); br = []; }
    info.above = over1;
    br.sort(function (x, y) { return (x.b - x.a) - (y.b - y.a) || x.a - y.a; });
    br.forEach(function (q, i) { for (var z = 0; ; z++) if (!br.slice(0, i).some(function (p) { return p.lev === z && p.a <= q.b && q.a <= p.b; })) { q.lev = z; break; } });
    // brackets that only touch at a shared group need separate levels too (handled by <= above)
    var levs = br.length ? Math.max.apply(null, br.map(function (q) { return q.lev; })) + 1 : 0, bh = fs * 1.75;
    mT += levs * bh + (levs ? fs * 0.3 : over1 ? fs * 1.6 : fs * 0.5);
    var ph = H - mT - mB;
    if (ph < fs * 5) { info.tight = true; ph = Math.max(ph, fs * 3); }
    var Y = function (v) { return mT + ph * (1 - (T(v) - T(y0)) / (T(y1) - T(y0))); };
    var X = function (i) { return mL + band * (i + 0.5); }, hw = Math.min(band * 0.4, fs * 6), vis = function (v) { return isFinite(v) && inR(v); };
    var cl = function (v) { return Math.max(mT, Math.min(mT + ph, Y(v))); };
    info.band = band;

    // ---- drawing
    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + f(o.w) + 'mm" height="' + f(o.h) + 'mm" viewBox="0 0 ' + f(W) + " " + f(H) + '" font-family="Arial, Helvetica, sans-serif" font-size="' + f(fs) + '" fill="' + INK + '" role="img" aria-label="' + esc((o.title ? o.title + ": " : "") + (o.ylab || "values") + " in " + G.map(name).join(", ")) + '">';
    if (o.bg) s += '<rect width="' + f(W) + '" height="' + f(H) + '" fill="#ffffff"/>';
    if (o.title) s += '<text x="' + f(mL + pw / 2) + '" y="' + f(pad + fs * 1.05) + '" text-anchor="middle" font-size="' + f(fs * 1.15) + '" font-weight="bold">' + esc(o.title) + "</text>";
    if (leg.length) {
      s += '<g font-size="' + f(fs * 0.92) + '">';
      leg.forEach(function (q) { var yy = pad + titleH + q.row * fs * 1.4 + fs * 0.7, st = rs["$" + q.r]; s += '<path d="' + V.path(st.shape, mL + q.x + fs * 0.45, yy, fs * 0.36) + '" fill="' + st.color + '" stroke="' + INK + '" stroke-width="' + f(lw * 0.55) + '"/><text x="' + f(mL + q.x + fs * 1.1) + '" y="' + f(yy + fs * 0.32) + '">' + esc(q.t) + "</text>"; });
      s += "</g>";
    }
    if (o.grid) ticks.forEach(function (t) { s += '<path d="M' + f(mL) + " " + f(Y(t)) + "H" + f(mL + pw) + '" stroke="#E3E3E3" stroke-width="' + f(lw * 0.7) + '"/>'; });
    // y axis
    s += '<path d="M' + f(mL) + " " + f(mT) + "V" + f(mT + ph) + ticks.map(function (t) { return "M" + f(mL - tl) + " " + f(Y(t)) + "h" + f(tl); }).join("") + '" stroke="' + INK + '" stroke-width="' + f(lw) + '" fill="none"/>';
    ticks.forEach(function (t, i) { s += '<text x="' + f(mL - tl - 2) + '" y="' + f(Y(t) + fs * 0.35) + '" text-anchor="end">' + esc(labs[i]) + "</text>"; });
    if (o.ylab) { var yx = pad + fs * 0.8, ym = mT + ph / 2, yl = V.textW(o.ylab, fs), ys = Math.min(fs, fs * (H - 2 * pad) / yl); s += '<text x="' + f(yx) + '" y="' + f(ym) + '" text-anchor="middle" font-size="' + f(ys) + '" transform="rotate(-90 ' + f(yx) + " " + f(ym) + ')">' + esc(o.ylab) + "</text>"; }
    // marks
    var small = o.dot, dotR = tech ? small / 2 : Math.max(small * 0.75, fs * 0.28), bigR = Math.max(small * 1.15, fs * 0.42);
    G.forEach(function (g, i) {
      var cx = X(i), col = gc["$" + g.name], vals = g.rows.map(function (r) { return r.v; }), many = vals.length > 1;
      if (type === "violin" && many) {
        var kd = V.kde(vals.map(T), 60), back = function (t) { return log ? Math.pow(10, t) : t; };
        if (kd) { kd = kd.filter(function (p) { return vis(back(p[0])); }); var mx = Math.max.apply(null, kd.map(function (p) { return p[1]; }));
          if (kd.length > 1) s += '<path d="M' + kd.map(function (p) { return f(cx - p[1] / mx * hw) + " " + f(Y(back(p[0]))); }).join("L") + "L" + kd.slice().reverse().map(function (p) { return f(cx + p[1] / mx * hw) + " " + f(Y(back(p[0]))); }).join("L") + 'Z" fill="' + (byRep ? "#E8E8E8" : mix(col, 0.7)) + '" stroke="' + (byRep ? "#8C8C8C" : col) + '" stroke-width="' + f(lw * 0.8) + '"/>'; }
      }
      if (bar && vis(g.sum.mean)) { var yz = cl(0), ym2 = Y(g.sum.mean), bw = Math.min(band * 0.62, fs * 7); s += '<rect x="' + f(cx - bw / 2) + '" y="' + f(Math.min(yz, ym2)) + '" width="' + f(bw) + '" height="' + f(Math.abs(yz - ym2)) + '" fill="' + (byRep ? "#E3E3E3" : mix(col, 0.6)) + '" stroke="' + (byRep ? "#595959" : col) + '" stroke-width="' + f(lw) + '">' + hover(name(g) + ": mean " + num(g.sum.mean)) + "</rect>"; }
      if (type === "box" && many) {
        var b = V.box(vals), bx = Math.min(band * 0.3, fs * 3.2);
        s += '<path d="M' + f(cx) + " " + f(cl(b.hi)) + "V" + f(cl(b.q3)) + "M" + f(cx) + " " + f(cl(b.q1)) + "V" + f(cl(b.lo)) + "M" + f(cx - bx / 2) + " " + f(cl(b.hi)) + "h" + f(bx) + "M" + f(cx - bx / 2) + " " + f(cl(b.lo)) + "h" + f(bx) + '" stroke="' + INK + '" stroke-width="' + f(lw) + '" fill="none"/>' +
          '<rect x="' + f(cx - bx) + '" y="' + f(cl(b.q3)) + '" width="' + f(2 * bx) + '" height="' + f(Math.abs(cl(b.q1) - cl(b.q3))) + '" fill="' + (byRep ? "#F0F0F0" : mix(col, 0.72)) + '" stroke="' + INK + '" stroke-width="' + f(lw) + '">' + hover(name(g) + ": median " + num(b.med) + ", quartiles " + num(b.q1) + "–" + num(b.q3)) + "</rect>";
        if (vis(b.med)) s += '<path d="M' + f(cx - bx) + " " + f(Y(b.med)) + "h" + f(2 * bx) + '" stroke="' + INK + '" stroke-width="' + f(lw * 2) + '"/>';
      }
      if (showVals) {
        var rows = g.rows.filter(function (r) { return inR(r.v); }), xs = V.swarm(rows.map(function (r) { return Y(r.v); }), dotR * 2 * 1.06, type === "bar" ? Math.min(hw, band * 0.29) : hw);
        s += "<g" + (tech ? ' fill-opacity="' + (rows.length > 250 ? 0.45 : 0.6) + '"' : ' stroke="' + INK + '" stroke-width="' + f(lw * 0.55) + '"') + ">";
        rows.forEach(function (r, j) {
          var st = byRep && r.r != null ? rs["$" + r.r] : { color: col, shape: "circle" };
          s += '<path d="' + V.path(tech ? "circle" : st.shape, cx + xs[j], Y(r.v), dotR) + '" fill="' + st.color + '">' + hover(name(g) + (r.r != null ? " · " + (o.repWord || "Exp.") + " " + r.r : "") + ": " + num(r.v)) + "</path>";
        });
        s += "</g>";
      }
    });
    // x of an experiment's mean: the same place in every group
    var off = function (rep) { var n = res.reps.length, i = res.reps.indexOf(rep); return n > 1 ? (i / (n - 1) - 0.5) * Math.min(band * 0.5, hw * 1.25, n * bigR * 2.4) : 0; };
    if (o.lines && showMeans && res.test.design === "paired") {
      res.reps.forEach(function (r) {
        var pts = []; G.forEach(function (g, i) { var u = g.units.filter(function (q) { return q.rep === r; })[0]; if (u && inR(u.v)) pts.push([X(i) + off(r), Y(u.v)]); });
        if (pts.length > 1) s += '<path d="M' + pts.map(function (p) { return f(p[0]) + " " + f(p[1]); }).join("L") + '" fill="none" stroke="' + (byRep ? rs["$" + r].color : "#8C8C8C") + '" stroke-width="' + f(lw * 0.9) + '" stroke-opacity="0.75"/>';
      });
    }
    G.forEach(function (g, i) {
      var cx = X(i), col = gc["$" + g.name];
      if (type !== "box" && isFinite(g.sum.mean)) {
        var e = g.sum[o.err], cap = Math.min(hw * 0.35, fs * 0.8), mw = Math.min(band * 0.3, fs * 2.6);
        var d = ""; if (e) d += "M" + f(cx) + " " + f(cl(e[0])) + "V" + f(cl(e[1])) + (inR(e[0]) ? "M" + f(cx - cap) + " " + f(Y(e[0])) + "h" + f(2 * cap) : "") + (inR(e[1]) ? "M" + f(cx - cap) + " " + f(Y(e[1])) + "h" + f(2 * cap) : "");
        if (d) s += '<path d="' + d + '" stroke="' + INK + '" stroke-width="' + f(lw * 1.15) + '" fill="none"/>';
        if (!bar && vis(g.sum.mean)) s += '<path d="M' + f(cx - mw) + " " + f(Y(g.sum.mean)) + "h" + f(2 * mw) + '" stroke="' + INK + '" stroke-width="' + f(lw * 2) + '">' + hover(name(g) + ": mean " + num(g.sum.mean)) + "</path>";
      }
      if (showMeans) g.units.forEach(function (u) {
        if (!inR(u.v)) return; var st = byRep ? rs["$" + u.rep] : { color: col, shape: "circle" };
        s += '<path d="' + V.path(st.shape, cx + off(u.rep), Y(u.v), bigR) + '" fill="' + st.color + '" stroke="' + (byRep || type !== "dots" ? INK : "#ffffff") + '" stroke-width="' + f(lw * 0.8) + '">' + hover(name(g) + " · " + (o.repWord || "Exp.") + " " + u.rep + ": " + num(u.v) + " (" + u.n + " values)") + "</path>";
      });
      // labels
      if (rot) { var t = name(g), mxw = maxRot / 0.71; while (V.textW(t, fs) > mxw && t.length > 4) t = t.slice(0, -2).replace(/…$/, "") + "…"; s += '<text x="' + f(cx + fs * 0.3) + '" y="' + f(mT + ph + tl + nl + fs * 0.9) + '" text-anchor="end" transform="rotate(-45 ' + f(cx + fs * 0.3) + " " + f(mT + ph + tl + nl + fs * 0.9) + ')">' + esc(t) + "</text>"; }
      else labels[i].forEach(function (L, li) { s += '<text x="' + f(cx) + '" y="' + f(mT + ph + tl + fs * (1 + li * 1.18)) + '" text-anchor="middle">' + esc(L) + "</text>"; });
      if (o.nlab) { var small2 = V.textW(nText[i], fs * 0.88) > band * 0.98 ? fs * 0.7 : fs * 0.88; s += '<text x="' + f(cx) + '" y="' + f(rot ? mT + ph + tl + fs * 0.95 : mT + ph + tl + labH + fs * 0.95) + '" text-anchor="middle" font-size="' + f(small2) + '" fill="#4d4d4d">' + nText[i] + "</text>"; }
    });
    // x axis last, over the bar bases
    var zero = bar && y0 < 0 && y1 > 0;
    s += '<path d="M' + f(mL) + " " + f(mT + ph) + "H" + f(mL + pw) + G.map(function (g, i) { return "M" + f(X(i)) + " " + f(mT + ph) + "v" + f(tl); }).join("") + (zero ? "M" + f(mL) + " " + f(Y(0)) + "H" + f(mL + pw) : "") + '" stroke="' + INK + '" stroke-width="' + f(lw) + '" fill="none" stroke-linecap="square"/>';
    Object.keys(above).forEach(function (i) {
      var q = above[i], g = G[i], tops = [mT + ph], star = q.star && q.text !== "ns", size = star ? fs * 1.3 : fs * 0.92;
      if (type === "box" || type === "violin" || showVals) g.rows.forEach(function (r) { tops.push(cl(r.v)); });
      if (showMeans) g.units.forEach(function (u) { tops.push(cl(u.v)); });
      if (type !== "box") { tops.push(cl(g.sum.mean)); if (g.sum[o.err]) tops.push(cl(g.sum[o.err][1])); }
      size = Math.min(size, size * band * 0.98 / V.textW(q.text, size));
      s += '<text x="' + f(X(+i)) + '" y="' + f(Math.min.apply(null, tops) - bigR - fs * (star ? 0.1 : 0.4)) + '" text-anchor="middle" font-size="' + f(size) + '">' + esc(q.text) + "</text>";
    });
    br.forEach(function (q) {
      var y = mT - fs * 0.3 - q.lev * bh, a = X(q.a) + band * 0.04, b = X(q.b) - band * 0.04, star = q.star && q.text !== "ns";
      s += '<path d="M' + f(a) + " " + f(y) + "v" + f(-fs * 0.35) + "H" + f(b) + "v" + f(fs * 0.35) + '" fill="none" stroke="' + INK + '" stroke-width="' + f(lw) + '"/><text x="' + f((a + b) / 2) + '" y="' + f(y - fs * (star ? 0.2 : 0.62)) + '" text-anchor="middle" font-size="' + f(star ? fs * 1.3 : fs * 0.92) + '">' + esc(q.text) + "</text>";
    });
    return { svg: s + "</svg>", info: info, W: W, H: H };
  };

  // ---- PNG: write the print resolution into the file (pHYs), so 85 mm stays 85 mm in Word or Illustrator
  V.pngDpi = function (bytes, dpi) {
    var c, table = []; for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
    var chunk = new Uint8Array(21), dv = new DataView(chunk.buffer), ppm = Math.round(dpi / 0.0254);
    dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    c = 0xFFFFFFFF; for (var i = 4; i < 17; i++) c = table[(c ^ chunk[i]) & 255] ^ (c >>> 8);
    dv.setUint32(17, (c ^ 0xFFFFFFFF) >>> 0);
    var out = new Uint8Array(bytes.length + 21); out.set(bytes.subarray(0, 33), 0); out.set(chunk, 33); out.set(bytes.subarray(33), 54);
    return out;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = V;
  if (root) root.LMSPD = V;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
