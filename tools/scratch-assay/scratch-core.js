// labmate.tools — 8.3 Scratch Assay Analyzer: the image maths (window.LMSA in the browser, require() in Node).
// Per image: grey → downsample → local standard deviation (texture) → Otsu threshold → morphology → wound mask.
// Per mask: area, mean / SD / min width along the scratch. Per well: closure %, gap closure rate, front speed,
// time to half closure. Per group: mean ± SD and a Welch t-test against a reference group.
// No libraries; works on plain typed arrays so it runs the same in a Web Worker and in Node tests.
(function (root) {
  "use strict";
  var C = {};
  C.ALGO = "labmate-scratch-1";

  // default segmentation settings; user-adjustable on the page
  C.SEG = {
    maxSide: 1024,   // images are analysed at this long side (px); masks are scaled back for display
    rFrac: 0.003,    // texture window radius as a fraction of the analysed long side (3 px at 1024; BBBC019 best)
    thrK: 1.0,       // multiplier on the Otsu threshold of log(local SD); <1 finds more wound, >1 less
    closeFrac: 0.012,// closing radius (cells) as a fraction of the long side
    openFrac: 0.008, // opening radius (wound) as a fraction of the long side
    minFrac: 0.004,  // wound pieces smaller than this fraction of the image are cells; cell islands too
    mode: "main",    // "main": the scratch (first image: largest gap + pieces along it; later: inside it); "all": every open area
    grow: 1,         // widen the gap by this many texture radii afterwards (the SD window spills r px past each cell edge)
    band: 0.05       // later time points: only gaps inside the first image's scratch widened by this fraction of the long side (0 = off)
  };
  C.seg = function (o) {
    var s = {}, k;
    o = o || {};
    for (k in C.SEG) s[k] = o[k] != null && o[k] !== "" && (typeof C.SEG[k] !== "number" || isFinite(+o[k])) ? (typeof C.SEG[k] === "number" ? +o[k] : o[k]) : C.SEG[k];
    s.maxSide = Math.max(128, Math.min(4096, Math.round(s.maxSide)));
    if (!(s.thrK > 0)) s.thrK = C.SEG.thrK;
    if (s.mode !== "all") s.mode = "main";
    if (!(s.band >= 0)) s.band = C.SEG.band;
    return s;
  };

  // ------------------------------------------------------------------ grey + resample
  // RGBA (Uint8ClampedArray) → Float32 luminance 0–255
  C.toGray = function (rgba, w, h) {
    var n = w * h, g = new Float32Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
    return g;
  };
  // area-average downsample so the long side ≤ maxSide; returns {g, w, h, f} with f = original px per analysed px
  C.downsample = function (g, w, h, maxSide) {
    var f = Math.max(w, h) / maxSide;
    if (f <= 1) return { g: g, w: w, h: h, f: 1 };
    var W = Math.max(1, Math.round(w / f)), H = Math.max(1, Math.round(h / f));
    var fx = w / W, fy = h / H, out = new Float32Array(W * H);
    for (var Y = 0; Y < H; Y++) {
      var y0 = Math.floor(Y * fy), y1 = Math.max(y0 + 1, Math.floor((Y + 1) * fy));
      for (var X = 0; X < W; X++) {
        var x0 = Math.floor(X * fx), x1 = Math.max(x0 + 1, Math.floor((X + 1) * fx)), s = 0;
        for (var y = y0; y < y1 && y < h; y++) for (var x = x0, o = y * w; x < x1 && x < w; x++) s += g[o + x];
        out[Y * W + X] = s / ((Math.min(y1, h) - y0) * (Math.min(x1, w) - x0));
      }
    }
    return { g: out, w: W, h: H, f: (w / W + h / H) / 2 };
  };

  // ------------------------------------------------------------------ texture
  // local standard deviation in a (2r+1)² box, via integral images (edges use the part of the box inside)
  C.localSD = function (g, w, h, r) {
    var W = w + 1, S = new Float64Array(W * (h + 1)), Q = new Float64Array(W * (h + 1)), out = new Float32Array(w * h);
    for (var y = 0; y < h; y++) {
      var rs = 0, rq = 0;
      for (var x = 0; x < w; x++) {
        var v = g[y * w + x]; rs += v; rq += v * v;
        S[(y + 1) * W + x + 1] = S[y * W + x + 1] + rs;
        Q[(y + 1) * W + x + 1] = Q[y * W + x + 1] + rq;
      }
    }
    for (y = 0; y < h; y++) {
      var a = Math.max(0, y - r), b = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        var c = Math.max(0, x - r), d = Math.min(w, x + r + 1), n = (b - a) * (d - c);
        var s = S[b * W + d] - S[a * W + d] - S[b * W + c] + S[a * W + c];
        var q = Q[b * W + d] - Q[a * W + d] - Q[b * W + c] + Q[a * W + c];
        var m = s / n, va = q / n - m * m;
        out[y * w + x] = va > 0 ? Math.sqrt(va) : 0;
      }
    }
    return out;
  };

  // Otsu threshold of an array (ignores non-finite); returns the value, not the bin
  C.otsu = function (v, bins) {
    bins = bins || 256;
    var lo = Infinity, hi = -Infinity, i, n = v.length;
    for (i = 0; i < n; i++) { var x = v[i]; if (x === x && isFinite(x)) { if (x < lo) lo = x; if (x > hi) hi = x; } }
    if (!(hi > lo)) return lo;
    var hist = new Float64Array(bins), sc = (bins - 1) / (hi - lo), tot = 0;
    for (i = 0; i < n; i++) { x = v[i]; if (x === x && isFinite(x)) { hist[Math.round((x - lo) * sc)]++; tot++; } }
    var sum = 0; for (i = 0; i < bins; i++) sum += i * hist[i];
    var wB = 0, sB = 0, best = -1, bi = 0;
    for (i = 0; i < bins; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = tot - wB; if (!wF) break;
      sB += i * hist[i];
      var mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; bi = i; }
    }
    return lo + (bi + 0.5) / sc;
  };

  // ------------------------------------------------------------------ morphology (exact Euclidean, via distance transform)
  function edt1(f, n, d, v, z) {
    var k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (var q = 1; q < n; q++) {
      var s;
      while (true) {
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break;
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  // squared distance from each pixel to the nearest pixel where mask is 1
  C.edt = function (mask, w, h) {
    var INF = 1e20, D = new Float64Array(w * h), n = Math.max(w, h);
    var f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), x, y;
    for (x = 0; x < w; x++) {
      for (y = 0; y < h; y++) f[y] = mask[y * w + x] ? 0 : INF;
      edt1(f, h, d, v, z);
      for (y = 0; y < h; y++) D[y * w + x] = d[y];
    }
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) f[x] = D[y * w + x];
      edt1(f, w, d, v, z);
      for (x = 0; x < w; x++) D[y * w + x] = d[x];
    }
    return D;
  };
  C.dilate = function (m, w, h, r) {
    if (r <= 0) return m.slice();
    var D = C.edt(m, w, h), o = new Uint8Array(w * h), r2 = r * r;
    for (var i = 0; i < o.length; i++) o[i] = D[i] <= r2 ? 1 : 0;
    return o;
  };
  function not(m) { var o = new Uint8Array(m.length); for (var i = 0; i < m.length; i++) o[i] = m[i] ? 0 : 1; return o; }
  C.not = not;
  C.erode = function (m, w, h, r) { return r <= 0 ? m.slice() : not(C.dilate(not(m), w, h, r)); };
  C.close = function (m, w, h, r) { return C.erode(C.dilate(m, w, h, r), w, h, r); };
  C.open = function (m, w, h, r) { return C.dilate(C.erode(m, w, h, r), w, h, r); };

  // 4-connected components of mask==1 → {lab Int32Array (0 = none), comps:[{id, area, x0,y0,x1,y1, border, sx, sy}]}
  C.label = function (m, w, h) {
    var lab = new Int32Array(w * h), comps = [], stack = new Int32Array(w * h), id = 0;
    for (var s = 0; s < w * h; s++) {
      if (!m[s] || lab[s]) continue;
      id++;
      var c = { id: id, area: 0, x0: w, y0: h, x1: 0, y1: 0, border: false, sx: 0, sy: 0 }, sp = 0;
      stack[sp++] = s; lab[s] = id;
      while (sp) {
        var p = stack[--sp], y = (p / w) | 0, x = p - y * w;
        c.area++; c.sx += x; c.sy += y;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c.border = true;
        if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[sp++] = p - 1; }
        if (x < w - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[sp++] = p + 1; }
        if (y > 0 && m[p - w] && !lab[p - w]) { lab[p - w] = id; stack[sp++] = p - w; }
        if (y < h - 1 && m[p + w] && !lab[p + w]) { lab[p + w] = id; stack[sp++] = p + w; }
      }
      comps.push(c);
    }
    return { lab: lab, comps: comps };
  };
  // drop components of mask smaller than minArea (they flip to the other class)
  C.dropSmall = function (m, w, h, minArea) {
    var L = C.label(m, w, h), keep = new Uint8Array(L.comps.length + 1), o = new Uint8Array(w * h);
    L.comps.forEach(function (c) { keep[c.id] = c.area >= minArea ? 1 : 0; });
    for (var i = 0; i < o.length; i++) o[i] = L.lab[i] ? keep[L.lab[i]] : 0;
    return o;
  };

  // ------------------------------------------------------------------ segmentation
  // g: Float32 grey at analysis size. Returns {wound Uint8Array, sd, thr, r, ...}
  C.segment = function (g, w, h, opts) {
    var s = C.seg(opts), L = Math.max(w, h), N = w * h, i;
    var r = Math.max(2, Math.round(s.rFrac * L));
    var sd = C.localSD(g, w, h, r);
    var lg = new Float32Array(N);
    for (i = 0; i < N; i++) lg[i] = Math.log(sd[i] + 0.5);
    var t0 = C.otsu(lg), thr = t0 + Math.log(s.thrK);
    var cells = new Uint8Array(N);
    for (i = 0; i < N; i++) cells[i] = lg[i] > thr ? 1 : 0;
    var rc = Math.round(s.closeFrac * L), ro = Math.round(s.openFrac * L), minA = s.minFrac * N;
    cells = C.close(cells, w, h, rc);
    var wound = not(cells);
    wound = C.open(wound, w, h, ro);
    wound = C.dropSmall(wound, w, h, minA);          // specks of empty space inside the monolayer
    wound = not(C.dropSmall(not(wound), w, h, minA)); // debris / single cells inside the gap
    // the texture window reaches r px past the cell edge: give that rim back to the gap
    var rg = Math.round(s.grow * r);
    if (rg > 0) wound = C.dilate(wound, w, h, rg);
    if (s.mode === "main") wound = C.mainGap(wound, w, h);
    return { wound: wound, sd: sd, thr: Math.exp(thr) - 0.5, otsu: Math.exp(t0) - 0.5, r: r, rc: rc, ro: ro, set: s };
  };

  // one image as the page runs it: the first time point of a well keeps the scratch only (mode "main"),
  // later ones keep only gaps inside the first one's mask widened by band × long side; mode "all" keeps everything
  C.run = function (g, w, h, opts, ref, first) {
    var s = C.seg(opts), o = {}, k;
    for (k in s) o[k] = s[k];
    if (s.mode === "main" && !first && ref) o.mode = "all";
    var r = C.segment(g, w, h, o);
    if (s.mode === "main" && !first && ref && s.band > 0) r.wound = C.restrict(r.wound, ref, w, h, s.band * Math.max(w, h));
    return r;
  };

  // keep the scratch: the largest wound piece plus any other piece that lies along the same line
  C.mainGap = function (m, w, h) {
    var L = C.label(m, w, h);
    if (L.comps.length <= 1) return m;
    var big = L.comps.reduce(function (a, b) { return b.area > a.area ? b : a; });
    var ax = C.axis(m, w, h, big.id, L.lab);
    var keep = new Uint8Array(L.comps.length + 1); keep[big.id] = 1;
    // half-width of the main piece across the axis
    var half = Math.max(4, big.area / Math.max(1, ax.len) * 0.75);
    L.comps.forEach(function (c) {
      if (c === big || c.area < big.area * 0.02) return;
      var cx = c.sx / c.area, cy = c.sy / c.area;
      var dperp = Math.abs((cx - ax.cx) * -ax.uy + (cy - ax.cy) * ax.ux);
      if (dperp <= half * 1.5) keep[c.id] = 1;
    });
    var o = new Uint8Array(w * h);
    for (var i = 0; i < o.length; i++) o[i] = L.lab[i] ? keep[L.lab[i]] : 0;
    return o;
  };

  // principal axis of mask pixels (optionally only label id): centre, unit vector along, extent along
  C.axis = function (m, w, h, id, lab) {
    var n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x, y, p;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      p = y * w + x;
      if (id ? lab[p] !== id : !m[p]) continue;
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    }
    if (!n) return { cx: w / 2, cy: h / 2, ux: 0, uy: 1, len: 0, n: 0, angle: 90 };
    var cx = sx / n, cy = sy / n, a = sxx / n - cx * cx, b = sxy / n - cx * cy, c = syy / n - cy * cy;
    var th = 0.5 * Math.atan2(2 * b, a - c), ux = Math.cos(th), uy = Math.sin(th);
    var lo = Infinity, hi = -Infinity;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      p = y * w + x;
      if (id ? lab[p] !== id : !m[p]) continue;
      var t = (x - cx) * ux + (y - cy) * uy; if (t < lo) lo = t; if (t > hi) hi = t;
    }
    return { cx: cx, cy: cy, ux: ux, uy: uy, len: hi - lo + 1, lo: lo, hi: hi, n: n, angle: th * 180 / Math.PI };
  };

  // ------------------------------------------------------------------ measurement
  // widths measured on lines across the scratch, every `step` px along its axis.
  // dir: optional fixed axis {ux, uy} (e.g. from the 0 h image) so all time points are measured the same way.
  C.measure = function (m, w, h, dir, step) {
    var area = 0, i;
    for (i = 0; i < m.length; i++) area += m[i];
    var ax = C.axis(m, w, h);
    var ux = dir ? dir.ux : ax.ux, uy = dir ? dir.uy : ax.uy, vx = -uy, vy = ux;
    // scan lines across: for each position t along the axis, count wound pixels on the perpendicular line through the image
    var cx = w / 2, cy = h / 2, R = Math.sqrt(w * w + h * h) / 2;
    step = step || Math.max(1, Math.round(Math.max(w, h) / 200));
    var widths = [];
    for (var t = -R; t <= R; t += step) {
      var px = cx + ux * t, py = cy + uy * t, cnt = 0, inside = 0;
      for (var u = -R; u <= R; u += 1) {
        var x = Math.round(px + vx * u), y = Math.round(py + vy * u);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        inside++; if (m[y * w + x]) cnt++;
      }
      // only lines that cross the whole image side to side are used (not corner snippets)
      if (inside >= Math.min(w, h) * 0.9) widths.push(cnt);
    }
    var wm = widths.length ? widths.reduce(function (a, b) { return a + b; }, 0) / widths.length : 0;
    var wsd = 0; widths.forEach(function (v) { wsd += (v - wm) * (v - wm); });
    wsd = widths.length > 1 ? Math.sqrt(wsd / (widths.length - 1)) : 0;
    var wmin = widths.length ? Math.min.apply(null, widths) : 0;
    return { area: area, frac: area / (w * h), width: wm, widthSd: wsd, widthMin: wmin, nLines: widths.length,
      axis: { ux: ux, uy: uy, angle: Math.atan2(uy, ux) * 180 / Math.PI }, own: ax };
  };

  // keep only wound pixels inside ref dilated by r px (a later time point inside the first image's scratch)
  C.restrict = function (m, ref, w, h, r) {
    var band = C.dilate(ref, w, h, Math.max(1, Math.round(r))), o = new Uint8Array(w * h);
    for (var i = 0; i < o.length; i++) o[i] = m[i] && band[i] ? 1 : 0;
    return o;
  };

  // ------------------------------------------------------------------ file names → well + time
  // "B3_24h.tif", "ctrl-1 t=12 hr.png", "EXP1_2_27HRS_001.tif", "well A1 T03.tif", "siRNA_2_48.jpg"
  var TIME_RE = [
    /(?:^|[^a-z0-9])(?:t\s*=?\s*)?(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours|小时)(?![a-z])/i,
    /(?:^|[^a-z0-9])(?:t\s*=?\s*)?(\d+(?:[.,]\d+)?)\s*(min|mins|minute|minutes|m)(?![a-z])/i,
    /(?:^|[^a-z0-9])(?:t\s*=?\s*)?(\d+(?:[.,]\d+)?)\s*(d|day|days|天)(?![a-z])/i
  ];
  var UNIT_H = { h: 1, hr: 1, hrs: 1, hour: 1, hours: 1, "小时": 1, min: 1 / 60, mins: 1 / 60, minute: 1 / 60, minutes: 1 / 60, m: 1 / 60, d: 24, day: 24, days: 24, "天": 24 };
  C.parseName = function (name) {
    var base = String(name).replace(/^.*[\\/]/, "").replace(/\.(tiff?|png|jpe?g|bmp|gif|webp)$/i, "");
    var t = null, key = base, how = "";
    for (var i = 0; i < TIME_RE.length && t == null; i++) {
      var m = TIME_RE[i].exec(base);
      if (m) { t = parseFloat(m[1].replace(",", ".")) * UNIT_H[m[2].toLowerCase()]; key = base.slice(0, m.index) + base.slice(m.index + m[0].length); how = "unit"; }
    }
    if (t == null) { // "T03" / "t3" frame index, or a trailing number after a separator
      var f = /(?:^|[^a-z0-9])t(\d{1,4})(?![0-9])/i.exec(base);
      if (f) { t = +f[1]; key = base.slice(0, f.index) + base.slice(f.index + f[0].length); how = "index"; }
      else {
        var n = /^(.*?)[\s_\-]+(\d{1,3})$/.exec(base);
        if (n && /[a-z]/i.test(n[1])) { t = +n[2]; key = n[1]; how = "trailing"; }
      }
    }
    key = key.replace(/[\s_\-.]+$/g, "").replace(/^[\s_\-.]+/g, "").replace(/[\s_\-.]{2,}/g, "_");
    return { base: base, well: key || base, t: t, how: how };
  };

  // ------------------------------------------------------------------ time course per well
  C.TH = {
    closed: 95,     // closure % at or above this: closed (later points don't add information)
    widen: -5,      // closure % below this: the gap got wider — check the image or the mask
    cvW: 35,        // width CV % above this: uneven scratch
    minFrac: 2,     // wound area below this % of the field at the first time point: no scratch found
    sdRep: 15       // replicate closure more than this many points from the group median: check
  };
  C.th = function (o) {
    var t = {}, s = o || {};
    Object.keys(C.TH).forEach(function (k) { var v = +s[k]; t[k] = s[k] !== "" && s[k] != null && isFinite(v) ? v : C.TH[k]; });
    return t;
  };
  function fin(x) { return x != null && isFinite(x); }
  function mean(a) { var v = a.filter(fin); return v.length ? v.reduce(function (p, q) { return p + q; }, 0) / v.length : null; }
  function sd(a) { var v = a.filter(fin); if (v.length < 2) return null; var m = mean(v), s = 0; v.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / (v.length - 1)); }
  function median(a) { var v = a.filter(fin).sort(function (x, y) { return x - y; }); if (!v.length) return null; var k = v.length >> 1; return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2; }
  C.mean = mean; C.sd = sd; C.median = median;
  function ols(x, y) {
    var n = x.length; if (n < 2) return null;
    var mx = mean(x), my = mean(y), sxx = 0, sxy = 0, syy = 0;
    for (var i = 0; i < n; i++) { sxx += (x[i] - mx) * (x[i] - mx); sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) * (y[i] - my); }
    if (!(sxx > 0)) return null;
    var b = sxy / sxx; return { slope: b, icept: my - b * mx, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 1, n: n };
  }
  C.ols = ols;

  // pts: [{t (h), area (µm² or px²), width (µm or px), widthSd}] for one well, any order.
  // Returns per point closure %, relative area %, migration rate (µm/h, from the start), and per well
  // gap closure rate (regression of width on time), front speed (= half of it), t½ and flags.
  C.series = function (pts, th) {
    th = C.th(th);
    var p = pts.filter(function (q) { return fin(q.t) && fin(q.area); }).slice().sort(function (a, b) { return a.t - b.t; });
    var out = { pts: [], flags: [], rate: null, speed: null, r2: null, t50: null, t50How: null, a0: null, w0: null };
    if (!p.length) { out.flags.push({ code: "nodata" }); return out; }
    var a0 = p[0].area, w0 = p[0].width, t0 = p[0].t;
    out.a0 = a0; out.w0 = w0; out.t0 = t0;
    p.forEach(function (q) {
      var c = a0 > 0 ? (a0 - q.area) / a0 * 100 : null;
      var mr = q.t > t0 && fin(w0) && fin(q.width) ? (w0 - q.width) / (2 * (q.t - t0)) : null;
      out.pts.push({ t: q.t, area: q.area, width: q.width, widthSd: q.widthSd, closure: c, rel: a0 > 0 ? q.area / a0 * 100 : null, migr: mr, id: q.id });
    });
    // regression of width on time, up to and including the first point that is closed
    var xs = [], ys = [];
    for (var i = 0; i < out.pts.length; i++) {
      var q = out.pts[i]; if (!fin(q.width)) continue;
      xs.push(q.t); ys.push(q.width);
      if (q.closure != null && q.closure >= th.closed) break;
    }
    var f = xs.length >= 2 ? ols(xs, ys) : null;
    if (f) { out.rate = -f.slope; out.speed = -f.slope / 2; out.r2 = xs.length > 2 ? f.r2 : null; out.nFit = xs.length; }
    // time to 50% closure: interpolate between the points around it, else extrapolate the width line
    for (i = 1; i < out.pts.length; i++) {
      var A = out.pts[i - 1], B = out.pts[i];
      if (A.closure != null && B.closure != null && A.closure < 50 && B.closure >= 50) {
        out.t50 = A.t + (50 - A.closure) / (B.closure - A.closure) * (B.t - A.t); out.t50How = "interp"; break;
      }
    }
    if (out.t50 == null && out.pts[0].closure != null && out.pts[out.pts.length - 1].closure < 50 && f && f.slope < 0 && fin(w0) && w0 > 0) {
      out.t50 = t0 + (w0 / 2 - (f.icept + f.slope * t0)) / f.slope; out.t50How = "extrap";
      if (out.t50 > t0 + 3 * (out.pts[out.pts.length - 1].t - t0)) { out.t50 = null; out.t50How = "never"; }
    }
    // flags
    var first = out.pts[0];
    if (p[0].frac != null && p[0].frac * 100 < th.minFrac) out.flags.push({ code: "noscratch", t: first.t });
    out.pts.forEach(function (q) {
      if (q.closure != null && q.closure < th.widen && q.t > t0) out.flags.push({ code: "widen", t: q.t, v: q.closure });
      if (fin(q.width) && q.width > 0 && fin(q.widthSd) && (q.closure == null || q.closure < 50) && q.widthSd / q.width * 100 > th.cvW) out.flags.push({ code: "uneven", t: q.t, v: q.widthSd / q.width * 100 });
    });
    var closedAt = out.pts.filter(function (q) { return q.closure != null && q.closure >= th.closed; })[0];
    if (closedAt) out.flags.push({ code: "closed", t: closedAt.t });
    if (out.t50How === "extrap") out.flags.push({ code: "t50extrap" });
    return out;
  };

  // groups: {gid: [series...]} → per group: per time point mean ± SD closure, rate, speed, t½; Welch vs ref
  C.groups = function (bySeries, ref, tCmp, th, pF) {
    th = C.th(th);
    var res = {}, gids = Object.keys(bySeries);
    gids.forEach(function (g) {
      var S = bySeries[g], times = {};
      S.forEach(function (s) { s.pts.forEach(function (q) { var k = String(+q.t.toFixed(4)); (times[k] = times[k] || []).push(q); }); });
      var tp = Object.keys(times).map(Number).sort(function (a, b) { return a - b; }).map(function (t) {
        var q = times[String(t)], c = q.map(function (x) { return x.closure; });
        return { t: t, n: c.filter(fin).length, closure: mean(c), closureSd: sd(c), rel: mean(q.map(function (x) { return x.rel; })),
          width: mean(q.map(function (x) { return x.width; })), widthSd: sd(q.map(function (x) { return x.width; })), vals: c };
      });
      var o = { n: S.length, tp: tp,
        rate: { mean: mean(S.map(function (s) { return s.rate; })), sd: sd(S.map(function (s) { return s.rate; })), n: S.filter(function (s) { return fin(s.rate); }).length, vals: S.map(function (s) { return s.rate; }) },
        speed: { mean: mean(S.map(function (s) { return s.speed; })), sd: sd(S.map(function (s) { return s.speed; })) },
        t50: { mean: mean(S.map(function (s) { return s.t50; })), sd: sd(S.map(function (s) { return s.t50; })), n: S.filter(function (s) { return fin(s.t50); }).length },
        outliers: [] };
      // replicate that disagrees with the group at the comparison time
      var at = tp.filter(function (x) { return Math.abs(x.t - tCmp) < 1e-6; })[0];
      if (at && at.n >= 3) {
        var md = median(at.vals);
        S.forEach(function (s, i) { var q = s.pts.filter(function (x) { return Math.abs(x.t - tCmp) < 1e-6; })[0]; if (q && fin(q.closure) && Math.abs(q.closure - md) > th.sdRep) o.outliers.push(i); });
      }
      res[g] = o;
    });
    // Welch t-test against the reference group: closure % at tCmp, and gap closure rate
    var R = res[ref];
    if (R && pF) gids.forEach(function (g) {
      if (g === ref) return;
      var o = res[g];
      var a = (o.tp.filter(function (x) { return Math.abs(x.t - tCmp) < 1e-6; })[0] || {}).vals || [];
      var b = (R.tp.filter(function (x) { return Math.abs(x.t - tCmp) < 1e-6; })[0] || {}).vals || [];
      o.cmpClosure = C.welch(a, b, pF);
      o.cmpRate = C.welch(o.rate.vals, R.rate.vals, pF);
    });
    return res;
  };
  C.welch = function (a, b, pF) {
    a = a.filter(fin); b = b.filter(fin);
    if (a.length < 2 || b.length < 2) return null;
    var ma = mean(a), mb = mean(b), va = Math.pow(sd(a), 2) / a.length, vb = Math.pow(sd(b), 2) / b.length;
    if (!(va + vb > 0)) return { diff: ma - mb, t: null, df: null, p: null };
    var t = (ma - mb) / Math.sqrt(va + vb), df = (va + vb) * (va + vb) / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    return { diff: ma - mb, t: t, df: df, p: pF(t * t, 1, df), na: a.length, nb: b.length };
  };

  // ------------------------------------------------------------------ synthetic phase-contrast scratch images
  // for the page example and the tests. Returns {g Float32 0–255, w, h, truth Uint8 (1 = gap)}
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  C.synth = function (o) {
    o = o || {};
    var w = o.w || 640, h = o.h || 480, R = rng(o.seed || 7), gap = o.gap != null ? o.gap : 200, ang = (o.angle || 0) * Math.PI / 180;
    var cell = o.cell || 9, g = new Float32Array(w * h), truth = new Uint8Array(w * h), x, y, i;
    // ragged front: a smooth random offset along the scratch for each edge
    var K = 8, ph = [], am = [];
    for (i = 0; i < 2 * K; i++) { ph.push(R() * 6.283); am.push((R() - 0.5) * (o.rough != null ? o.rough : 0.06) * gap / (1 + (i % K) * 0.6)); }
    var ux = -Math.sin(ang), uy = Math.cos(ang); // along the scratch (vertical when angle 0)
    var cx = w / 2 + (o.shift || 0), cy = h / 2, L = Math.max(w, h);
    function edge(t, side) { var s = 0; for (var k = 0; k < K; k++) s += am[side * K + k] * Math.sin(2 * Math.PI * (k + 1) * t / L + ph[side * K + k]); return s; }
    function inGap(px, py) {
      var dx = px - cx, dy = py - cy, t = dx * ux + dy * uy, d = dx * uy - dy * ux;
      return d > -gap / 2 + edge(t, 0) && d < gap / 2 + edge(t, 1);
    }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      truth[y * w + x] = inGap(x, y) ? 1 : 0;
      g[y * w + x] = 128 + 10 * (x / w - 0.5) + 6 * (y / h - 0.5) + (R() - 0.5) * 3;   // smooth background + shot noise
    }
    // cells: dark body with a bright halo, placed on a jittered grid outside the gap; a few stray cells inside
    var step = cell * 1.45, stray = o.stray != null ? o.stray : 0.02;
    for (var gy = -step; gy < h + step; gy += step) for (var gx = -step; gx < w + step; gx += step) {
      var px = gx + (R() - 0.5) * step * 0.7, py = gy + (R() - 0.5) * step * 0.7;
      var ig = inGap(Math.max(0, Math.min(w - 1, px)), Math.max(0, Math.min(h - 1, py)));
      if (ig && R() > stray) continue;
      var edgeCell = !ig;
      var r = cell * (0.75 + R() * 0.5), e = 0.7 + R() * 0.6, rot = R() * 3.14, cr = Math.cos(rot), sr = Math.sin(rot);
      var x0 = Math.max(0, Math.floor(px - 2 * r)), x1 = Math.min(w - 1, Math.ceil(px + 2 * r));
      var y0 = Math.max(0, Math.floor(py - 2 * r)), y1 = Math.min(h - 1, Math.ceil(py + 2 * r));
      var dark = 35 + R() * 30;
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        var dx = x - px, dy = y - py, a = (dx * cr + dy * sr) / e, b = (-dx * sr + dy * cr) * e, q = Math.sqrt(a * a + b * b) / r;
        if (q < 1) g[y * w + x] -= dark * (1 - q * q) * (0.6 + 0.4 * Math.sin(5 * q + rot));
        else if (q < 1.35) g[y * w + x] += 45 * (1 - Math.abs(q - 1.15) / 0.2);
        if (q < 1.35 && edgeCell) truth[y * w + x] = 0;   // the gap ends where the edge cells (with their phase halo) end
      }
    }
    for (i = 0; i < g.length; i++) g[i] = g[i] < 0 ? 0 : g[i] > 255 ? 255 : g[i];
    return { g: g, w: w, h: h, truth: truth };
  };

  // ------------------------------------------------------------------ comparison metrics (for validation)
  C.compare = function (a, b) { // a = test mask, b = reference mask
    var tp = 0, fp = 0, fn = 0, tn = 0;
    for (var i = 0; i < a.length; i++) { if (a[i]) { if (b[i]) tp++; else fp++; } else { if (b[i]) fn++; else tn++; } }
    var dice = 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : 1, iou = tp + fp + fn ? tp / (tp + fp + fn) : 1;
    var n = a.length;
    return { dice: dice, iou: iou, acc: (tp + tn) / n, fracA: (tp + fp) / n, fracB: (tp + fn) / n, areaErr: (fp - fn) / n };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  if (root) root.LMSA = C;
})(typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : null));
