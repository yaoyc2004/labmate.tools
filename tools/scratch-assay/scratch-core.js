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
    rFrac: 0.006,    // texture window radius as a fraction of the analysed long side (≈6 px at 1024)
    thrK: 1.0,       // multiplier on the Otsu threshold of log(local SD); <1 finds more wound, >1 less
    closeFrac: 0.012,// closing radius (cells) as a fraction of the long side
    openFrac: 0.008, // opening radius (wound) as a fraction of the long side
    minFrac: 0.004,  // wound pieces smaller than this fraction of the image are cells; cell islands too
    mode: "main"     // "main": the scratch only (largest gap + pieces along it); "all": every open area
  };
  C.seg = function (o) {
    var s = {}, k;
    o = o || {};
    for (k in C.SEG) s[k] = o[k] != null && o[k] !== "" && (typeof C.SEG[k] !== "number" || isFinite(+o[k])) ? (typeof C.SEG[k] === "number" ? +o[k] : o[k]) : C.SEG[k];
    s.maxSide = Math.max(128, Math.min(4096, Math.round(s.maxSide)));
    if (!(s.thrK > 0)) s.thrK = C.SEG.thrK;
    if (s.mode !== "all") s.mode = "main";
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
    if (s.mode === "main") wound = C.mainGap(wound, w, h);
    return { wound: wound, sd: sd, thr: Math.exp(thr) - 0.5, otsu: Math.exp(t0) - 0.5, r: r, rc: rc, ro: ro, set: s };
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
