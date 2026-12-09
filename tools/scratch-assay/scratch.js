// labmate.tools — 8.3 Scratch Assay Analyzer (page)
(function () {
  "use strict";
  var LM = window.LM, C = window.LMSA, T = window.LMTIFF, E = window.LME;
  var KEY = "labmate.scratch.v1", LKEY = "labmate.lang", SBKEY = "labmate.scaleBar.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  var DASH = ["", "6 3", "2 2", "8 3 2 3"];
  var GAP_RGB = [37, 125, 224];

  // ---------------------------------------------------------------- language
  var lang = document.documentElement.getAttribute("data-lang") === "zh" ? "zh" : "en";
  function L(en, zh) { return lang === "zh" ? zh : en; }
  function applyLang() {
    document.documentElement.setAttribute("data-lang", lang);
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    Array.prototype.forEach.call(document.querySelectorAll("[data-zh]"), function (el) {
      if (el.getAttribute("data-en") == null) el.setAttribute("data-en", el.innerHTML);
      el.innerHTML = lang === "zh" ? el.getAttribute("data-zh") : el.getAttribute("data-en");
    });
    Array.prototype.forEach.call(document.querySelectorAll("#langSeg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === lang)); });
    document.title = lang === "zh" ? "划痕实验（伤口愈合）分析：闭合率、迁移速度、划痕宽度 | labmate.tools" : "Scratch Assay Analyzer — Wound Healing Closure %, Migration Rate & Gap Width from Images | labmate.tools";
  }

  // ---------------------------------------------------------------- state
  // images and masks live only in memory; settings, group names and report fields are kept in the browser
  function segDefaults() { var s = {}; Object.keys(C.SEG).forEach(function (k) { s[k] = String(C.SEG[k]); }); return s; }
  function thDefaults() { var t = {}; Object.keys(C.TH).forEach(function (k) { t[k] = String(C.TH[k]); }); return t; }
  function fresh() {
    return { umpp: "", umppSrc: "", sens: 0, seg: segDefaults(), th: thDefaults(), ref: "", tCmp: "", groups: {}, y: "closure", show: "mean",
      meta: { cells: "", tool: "", med: "", scope: "", op: "", date: "" } };
  }
  function loadState() {
    var st = fresh(), prefs = LM.load(KEY);
    if (prefs && typeof prefs === "object") {
      ["umpp", "umppSrc", "sens", "y", "show"].forEach(function (k) { if (prefs[k] != null) st[k] = prefs[k]; });
      if (prefs.seg) Object.keys(st.seg).forEach(function (k) { if (prefs.seg[k] != null) st.seg[k] = String(prefs.seg[k]); });
      if (prefs.th) Object.keys(st.th).forEach(function (k) { if (prefs.th[k] != null) st.th[k] = String(prefs.th[k]); });
      if (prefs.groups && typeof prefs.groups === "object") st.groups = prefs.groups;
      if (prefs.meta) Object.keys(st.meta).forEach(function (k) { if (prefs.meta[k] != null) st.meta[k] = prefs.meta[k]; });
    }
    return st;
  }
  var state = loadState();
  var example = false;
  function save() {
    if (example) return; // the example never overwrites the user's settings
    LM.save(KEY, { umpp: state.umpp, umppSrc: state.umppSrc, sens: state.sens, seg: state.seg, th: state.th, groups: state.groups, y: state.y, show: state.show, meta: state.meta });
  }

  var busy = 0;      // re-segmentations after an edit still running
  var imgs = [];     // {id, name, W, H, w, h, f, gray Uint8, base canvas, well, t, auto, edit, sens, status, err, cal, meas}
  var res = null;    // computed results
  var nextId = 1, edIdx = -1;

  // ---------------------------------------------------------------- helpers
  function num(s) { var v = LM.parse(s); return v != null && isFinite(v) ? v : null; }
  function umpp() { var v = num(state.umpp); return v > 0 ? v : null; }
  function sensK(s) { return Math.pow(1.06, -(+s || 0)); } // + = find more gap (lower threshold)
  function segOpts(img) {
    var o = {}; Object.keys(C.SEG).forEach(function (k) { o[k] = typeof C.SEG[k] === "number" ? num(state.seg[k]) : state.seg[k]; if (o[k] == null) o[k] = C.SEG[k]; });
    o.thrK = sensK(img && img.sens != null ? img.sens : state.sens);
    return C.seg(o);
  }
  function fmt(v, d) { return v == null || !isFinite(v) ? "—" : v.toFixed(d); }
  function sig(v, n) { return v == null || !isFinite(v) ? "—" : LM.fmtPlain(v, n || 3); }
  function wellsOf() {
    var by = {};
    imgs.forEach(function (m) { if (m.status !== "err") (by[m.well] = by[m.well] || []).push(m); });
    Object.keys(by).forEach(function (w) { by[w].sort(function (a, b) { return (a.t == null ? 1e9 : a.t) - (b.t == null ? 1e9 : b.t); }); });
    return by;
  }
  function wellNames() { return Object.keys(wellsOf()).sort(natCmp); }
  function natCmp(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); }
  // replicate wells "DMSO-1", "DMSO 2", "DMSO_b" → group "DMSO"
  function guessGroup(well) {
    var g = String(well).replace(/[\s_\-.#]*(?:well|rep|r|n|field|f|pos|p)?[\s_\-.#]*(\d{1,2}|[a-c])$/i, "");
    return g && g !== well ? g : well;
  }
  function groupOf(well) { return state.groups[well] != null && state.groups[well] !== "" ? state.groups[well] : guessGroup(well); }
  function groupNames() { var s = {}; wellNames().forEach(function (w) { s[groupOf(w)] = 1; }); return Object.keys(s).sort(natCmp); }
  function colorOf(g) { var i = groupNames().indexOf(g); return COL[(i < 0 ? 0 : i) % 8]; }
  function dashOf(g) { var i = groupNames().indexOf(g); return DASH[Math.floor((i < 0 ? 0 : i) / 8) % 4]; }
  function allTimes() { var s = {}; imgs.forEach(function (m) { if (m.t != null && m.status !== "err") s[m.t] = 1; }); return Object.keys(s).map(Number).sort(function (a, b) { return a - b; }); }

  // ---------------------------------------------------------------- loading
  function isTiffName(n) { return /\.tiff?$/i.test(n); }
  function decodeFile(file) {
    if (isTiffName(file.name)) {
      return file.arrayBuffer().then(function (buf) { return T.decode(buf, "minmax"); }).then(function (t) { return { rgba: t.rgba, w: t.w, h: t.h, cal: t.cal, kind: t.kind }; });
    }
    return createImageBitmap(file).then(function (bm) {
      var w = bm.width, h = bm.height, c = document.createElement("canvas"); c.width = w; c.height = h;
      var x = c.getContext("2d"); x.drawImage(bm, 0, 0);
      var d = x.getImageData(0, 0, w, h).data; if (bm.close) bm.close(); c.width = c.height = 0;
      return { rgba: d, w: w, h: h, cal: null };
    });
  }
  // grey, downsampled, contrast-stretched to 0–255 (1st–99.8th percentile) for display and analysis
  function prepGray(rgba, W, H, maxSide) {
    var g0 = C.toGray(rgba, W, H), ds = C.downsample(g0, W, H, maxSide), g = ds.g, n = g.length;
    var hist = new Uint32Array(256); for (var i = 0; i < n; i++) hist[Math.max(0, Math.min(255, g[i] | 0))]++;
    var lo = 0, hi = 255, acc = 0; for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.001) { lo = i; break; } }
    acc = 0; for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.002) { hi = i; break; } }
    var sc = hi > lo ? 255 / (hi - lo) : 1, u = new Uint8Array(n);
    for (i = 0; i < n; i++) u[i] = Math.max(0, Math.min(255, Math.round((g[i] - lo) * sc)));
    return { u: u, w: ds.w, h: ds.h, f: ds.f };
  }
  function makeBase(m) {
    var c = document.createElement("canvas"); c.width = m.w; c.height = m.h;
    var x = c.getContext("2d"), id = x.createImageData(m.w, m.h);
    for (var i = 0, j = 0; i < m.gray.length; i++, j += 4) { id.data[j] = id.data[j + 1] = id.data[j + 2] = m.gray[i]; id.data[j + 3] = 255; }
    x.putImageData(id, 0, 0); m.base = c;
  }
  function addImage(o) {
    var p = C.parseName(o.name), m = { id: nextId++, name: o.name, W: o.W, H: o.H, w: o.w, h: o.h, f: o.f, gray: o.gray, cal: o.cal || null,
      well: p.well, t: p.t, how: p.how, auto: null, edit: null, sens: null, status: "seg", undo: [] };
    makeBase(m); imgs.push(m); return m;
  }
  function msg(id, html, cls) { var el = $(id); el.innerHTML = html || ""; el.className = "qp-msg" + (cls ? " " + cls : ""); }

  function loadFiles(list) {
    var files = Array.prototype.filter.call(list, function (f) { return /\.(tiff?|png|jpe?g|bmp|gif|webp)$/i.test(f.name) || /^image\//.test(f.type); });
    if (!files.length) { msg("loadMsg", L("No images in what you dropped. Use .tif, .png, .jpg or .bmp.", "拖入的文件里没有图像。请用 .tif、.png、.jpg 或 .bmp。"), "is-err"); return; }
    if (example) { imgs = []; example = false; $("exampleNote").hidden = true; state = loadState(); renderSettings(); }
    var maxSide = segOpts().maxSide, done = 0, bad = [];
    msg("loadMsg", L("Reading ", "正在读取 ") + files.length + L(" images…", " 张图像…"));
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () { return decodeFile(f); }).then(function (d) {
        var g = prepGray(d.rgba, d.w, d.h, maxSide);
        addImage({ name: f.name, W: d.w, H: d.h, w: g.w, h: g.h, f: g.f, gray: g.u, cal: d.cal });
        done++; msg("loadMsg", L("Reading ", "正在读取 ") + done + " / " + files.length + "…");
      }).catch(function (e) { bad.push(f.name + ": " + (e && e.user ? e.message : L("couldn't be read", "无法读取"))); });
    });
    chain.then(function () {
      var calN = imgs.filter(function (m) { return m.cal && m.cal.umpp; });
      if (!umpp() && calN.length) { state.umpp = String(+calN[0].cal.umpp.toPrecision(5)); state.umppSrc = calN[0].cal.label; }
      msg("loadMsg", L("Read ", "已读取 ") + imgs.length + L(" images", " 张图像") + (bad.length ? "; " + L("not read: ", "未读取：") + esc(bad.join("; ")) : "") + ".", bad.length ? "is-warn" : "");
      gtagEvent("scratch_load", imgs.length);
      afterLoad();
    });
  }
  function afterLoad() {
    document.body.classList.toggle("el-empty", !imgs.length);
    renderCal(); renderPairs(); renderSettings(); segmentAll();
  }

  // ---------------------------------------------------------------- example (synthetic phase contrast, made here)
  function loadExample() {
    imgs = []; example = true; $("exampleNote").hidden = false; segRun++;
    var times = [0, 12, 24, 48], groups = [["Control", 2.1], ["Drug X", 1.0]], W = 640, H = 480, umppEx = 0.65, jobs = [];
    groups.forEach(function (gr, gi) {
      for (var r = 1; r <= 3; r++) {
        var well = gr[0].replace(" ", "") + "-" + r;
        state.groups[well] = gr[0];
        var g0 = 300 + ((gi * 3 + r) * 37 % 60) - 30, v = gr[1] * (1 + ((r * 7 + gi) % 5 - 2) * 0.06), ang = ((r * 13 + gi * 5) % 9) - 4, shift = ((r * 29) % 50) - 25;
        times.forEach(function (t) { jobs.push({ name: well + "_" + t + "h.png", gap: Math.max(0, g0 - 2 * v * t / umppEx), ang: ang, shift: shift, t: t }); });
      }
    });
    state.umpp = String(umppEx); state.umppSrc = "example"; state.ref = "Control"; state.tCmp = "24";
    var k = 0, run = segRun;
    function next() {
      if (run !== segRun || !example) return;
      if (k >= jobs.length) {
        msg("loadMsg", L("Example: 24 simulated images, 6 wells × 4 time points.", "示例：24 张模拟图像，6 个孔 × 4 个时间点。"));
        gtagEvent("scratch_example", 1);
        afterLoad(); return;
      }
      var j = jobs[k], s = C.synth({ w: W, h: H, gap: j.gap, angle: j.ang, shift: j.shift, seed: 1000 + k * 17, rough: 0.05 + j.t * 0.002, cell: 9 });
      var u = new Uint8Array(s.g.length); for (var i = 0; i < u.length; i++) u[i] = s.g[i];
      addImage({ name: j.name, W: W, H: H, w: W, h: H, f: 1, gray: u });
      k++; msg("loadMsg", L("Making the example images… ", "正在生成示例图像… ") + k + " / " + jobs.length);
      setTimeout(next, 0);
    }
    msg("loadMsg", L("Making the example images…", "正在生成示例图像…"));
    setTimeout(next, 20);
  }

  // ---------------------------------------------------------------- segmentation (worker, with an in-page fallback)
  var worker = null, pending = {}, jobSeq = 0;
  try {
    worker = new Worker("scratch-worker.js?v=1");
    worker.onmessage = function (e) { var p = pending[e.data.jobId || e.data.id]; if (p) { delete pending[e.data.jobId || e.data.id]; p(e.data); } };
    worker.onerror = function () { worker = null; };
  } catch (e) { worker = null; }
  function segOne(m, ref, first) {
    var opts = segOpts(m);
    if (worker) {
      return new Promise(function (resolve) {
        var id = ++jobSeq, timer = setTimeout(function () { delete pending[id]; resolve(segLocal(m, opts, ref, first)); }, 30000);
        pending[id] = function (d) { clearTimeout(timer); resolve(d.error ? segLocal(m, opts, ref, first) : d); };
        worker.postMessage({ id: id, gray: m.gray, w: m.w, h: m.h, opts: opts, ref: ref, first: first });
      });
    }
    return new Promise(function (resolve) { setTimeout(function () { resolve(segLocal(m, opts, ref, first)); }, 0); });
  }
  function segLocal(m, opts, ref, first) {
    var g = new Float32Array(m.gray.length); for (var i = 0; i < g.length; i++) g[i] = m.gray[i];
    var r = C.run(g, m.w, m.h, opts, ref, first); return { mask: r.wound, thr: r.thr, otsu: r.otsu };
  }
  function finalMask(m) {
    if (!m.auto) return null;
    if (!m.edit) return m.auto;
    var o = new Uint8Array(m.auto.length);
    for (var i = 0; i < o.length; i++) o[i] = m.edit[i] === 1 ? 1 : m.edit[i] === 2 ? 0 : m.auto[i];
    return o;
  }
  var segRun = 0;
  // first images of every well, then the later ones restricted to their well's first mask
  function segmentAll(onlyWell) {
    var run = ++segRun, by = wellsOf(), list = [];
    Object.keys(by).forEach(function (w) { if (!onlyWell || w === onlyWell) by[w].forEach(function (m, i) { list.push({ m: m, first: i === 0, w: w }); }); });
    list.sort(function (a, b) { return (b.first ? 1 : 0) - (a.first ? 1 : 0); });
    list.forEach(function (j) { j.m.status = "seg"; });
    renderGrid(); computeAndRender();
    var n = 0, total = list.length, chain = Promise.resolve(), t0 = Date.now();
    if (total) msg("segMsg", L("Finding the gap… 0 / ", "正在找划痕… 0 / ") + total);
    list.forEach(function (j) {
      chain = chain.then(function () {
        if (run !== segRun) return;
        var ref = j.first ? null : finalMask(by[j.w][0]);
        return segOne(j.m, ref ? ref.slice() : null, j.first).then(function (d) {
          if (run !== segRun) return;
          j.m.auto = d.mask; j.m.thr = d.thr; j.m.status = "ok"; j.m.meas = null;
          if (j.m.edit && j.m.edit.length !== d.mask.length) j.m.edit = null;
          n++; msg("segMsg", L("Finding the gap… ", "正在找划痕… ") + n + " / " + total);
          drawThumb(j.m);
          if (edIdx >= 0 && imgs[edIdx] === j.m) drawEditor();
        });
      });
    });
    return chain.then(function () {
      if (run !== segRun) return;
      msg("segMsg", total ? L("Done: ", "完成：") + total + L(" images in ", " 张图像，用时 ") + ((Date.now() - t0) / 1000).toFixed(1) + L(" s. Check each one below.", " 秒。请逐张核对。") : "");
      computeAndRender();
    });
  }

  // ---------------------------------------------------------------- overlay drawing
  function edgeOf(mask, w, h) {
    var e = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x; if (!mask[i]) continue;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w]) e[i] = 1;
    }
    return e;
  }
  // canvas with grey image, translucent blue gap and a solid outline, at analysis size
  function overlayCanvas(m, showGap, editTint) {
    var c = document.createElement("canvas"); c.width = m.w; c.height = m.h;
    var x = c.getContext("2d"); x.drawImage(m.base, 0, 0);
    var fm = finalMask(m);
    if (fm && showGap !== false) {
      var id = x.getImageData(0, 0, m.w, m.h), d = id.data, edge = edgeOf(fm, m.w, m.h);
      var lw = Math.max(1, Math.round(Math.max(m.w, m.h) / 500));
      var thick = lw > 1 ? C.dilate(edge, m.w, m.h, lw - 1) : edge;
      for (var i = 0, j = 0; i < fm.length; i++, j += 4) {
        if (thick[i]) { d[j] = 255; d[j + 1] = 212; d[j + 2] = 0; }
        else if (fm[i]) { d[j] = d[j] * 0.62 + GAP_RGB[0] * 0.38; d[j + 1] = d[j + 1] * 0.62 + GAP_RGB[1] * 0.38; d[j + 2] = d[j + 2] * 0.62 + GAP_RGB[2] * 0.38; }
        if (editTint && m.edit && m.edit[i]) { if (m.edit[i] === 1) d[j + 1] = Math.min(255, d[j + 1] + 30); else d[j] = Math.min(255, d[j] + 40); }
      }
      x.putImageData(id, 0, 0);
    }
    return c;
  }
  function drawThumb(m) {
    var cell = document.querySelector('.sa-cell[data-id="' + m.id + '"]');
    if (!cell) return;
    var cv = cell.querySelector("canvas"), tw = 220, th = Math.round(tw * m.h / m.w);
    cv.width = tw; cv.height = th;
    var x = cv.getContext("2d");
    x.drawImage(m.status === "ok" ? overlayCanvas(m) : m.base, 0, 0, tw, th);
    cell.classList.toggle("is-seg", m.status !== "ok");
    cell.classList.toggle("is-edit", !!(m.edit || m.sens != null));
    var lab = cell.querySelector(".sa-c");
    if (lab) lab.textContent = m.status !== "ok" ? "…" : cellLabel(m);
  }
  function cellLabel(m) {
    var r = res && res.byImg[m.id];
    if (!r) return "";
    return (r.closure != null && !r.first ? fmt(r.closure, 0) + "%" : (r.widthUm != null ? fmt(r.widthUm, 0) + " µm" : fmt(r.widthPx, 0) + " px"));
  }

  // ---------------------------------------------------------------- measurements and results
  function computeAndRender() { compute(); renderResults(); refreshThumbLabels(); }
  function measureImg(m, dir) {
    var fm = finalMask(m); if (!fm) return null;
    var me = C.measure(fm, m.w, m.h, dir);
    var k = m.f, u = umpp();
    return { areaPx: me.area * k * k, frac: me.frac, widthPx: me.width * k, widthSdPx: me.widthSd * k, widthMinPx: me.widthMin * k,
      areaUm: u ? me.area * k * k * u * u : null, widthUm: u ? me.width * k * u : null, widthSdUm: u ? me.widthSd * k * u : null, widthMinUm: u ? me.widthMin * k * u : null,
      axis: me.axis, own: me.own };
  }
  function compute() {
    var by = wellsOf(), u = umpp(), th = C.th(numObj(state.th));
    res = { wells: {}, byImg: {}, groups: null, unit: u ? "µm" : "px", ok: false, pending: 0 };
    var ready = imgs.filter(function (m) { return m.status === "ok"; }).length;
    res.pending = imgs.filter(function (m) { return m.status === "seg"; }).length;
    if (!ready) return;
    Object.keys(by).forEach(function (w) {
      var list = by[w].filter(function (m) { return m.status === "ok"; });
      if (!list.length) return;
      var first = list[0], m0 = first.meas = first.meas || measureImg(first, null);
      var dir = m0 ? { ux: m0.own.n ? m0.own.ux : m0.axis.ux, uy: m0.own.n ? m0.own.uy : m0.axis.uy } : null;
      var pts = list.map(function (m, i) {
        var me = i === 0 ? m0 : measureImg(m, dir);
        m.meas = me;
        res.byImg[m.id] = { first: i === 0, widthUm: me.widthUm, widthPx: me.widthPx };
        return { id: m.id, t: m.t, area: u ? me.areaUm : me.areaPx, width: u ? me.widthUm : me.widthPx, widthSd: u ? me.widthSdUm : me.widthSdPx, frac: me.frac };
      });
      var s = C.series(pts.filter(function (p) { return p.t != null; }), th);
      s.well = w; s.group = groupOf(w); s.nImg = list.length; s.noTime = pts.some(function (p) { return p.t == null; });
      s.edited = list.some(function (m) { return m.edit || m.sens != null; });
      res.wells[w] = s;
      s.pts.forEach(function (q) { if (res.byImg[q.id]) { res.byImg[q.id].closure = q.closure; } });
    });
    var bySeries = {};
    Object.keys(res.wells).forEach(function (w) { var s = res.wells[w]; (bySeries[s.group] = bySeries[s.group] || []).push(s); });
    var gn = Object.keys(bySeries).sort(natCmp);
    if (!state.ref || gn.indexOf(state.ref) < 0) state.ref = gn[0] || "";
    var times = allTimes(), tc = num(state.tCmp);
    if (tc == null || times.indexOf(tc) < 0) { tc = times.length ? times[times.length - 1] : 0; state.tCmp = String(tc); }
    res.groups = C.groups(bySeries, state.ref, tc, th, E && E.pF ? E.pF : null);
    res.gOrder = gn; res.tCmp = tc; res.th = th; res.ok = true;
  }
  function numObj(o) { var r = {}; Object.keys(o).forEach(function (k) { r[k] = num(o[k]); }); return r; }
  function refreshThumbLabels() { imgs.forEach(function (m) { var cell = document.querySelector('.sa-cell[data-id="' + m.id + '"] .sa-c'); if (cell && m.status === "ok") cell.textContent = cellLabel(m); }); }

  var FLAG = {
    noscratch: function () { return L("No scratch found in the first image", "第一张图里没找到划痕"); },
    widen: function (f) { return L("Gap wider at " + sig(f.t) + " h (" + fmt(f.v, 0) + "%)", sig(f.t) + " 小时划痕变宽（" + fmt(f.v, 0) + "%）"); },
    uneven: function (f) { return L("Uneven scratch at " + sig(f.t) + " h (width CV " + fmt(f.v, 0) + "%)", sig(f.t) + " 小时宽度不均（CV " + fmt(f.v, 0) + "%）"); },
    closed: function (f) { return L("Closed by " + sig(f.t) + " h", sig(f.t) + " 小时已闭合"); },
    t50extrap: function () { return L("t½ extrapolated", "t½ 为外推"); },
    nodata: function () { return L("No time points", "没有时间点"); }
  };
  function flagText(f) { return FLAG[f.code] ? FLAG[f.code](f) : f.code; }

  function renderResults() {
    var ok = res && res.ok;
    $("wait").hidden = !!ok;
    if (!ok) { ["summary", "chart", "resHead", "resRows", "wellHead", "wellRes", "methods", "algo", "warnings"].forEach(function (id) { $(id).innerHTML = ""; }); return; }
    var u = res.unit, times = allTimes(), gs = res.gOrder;
    // warnings
    var warn = [];
    if (!umpp()) warn.push("<li class='info'><b>" + L("NO µm/px", "无标定") + "</b>" + L("Widths and rates are in pixels of the original images. Enter µm per pixel under 1 · IMAGES for µm and µm/h.", "宽度和速率以原图像素为单位。在“1 · 图像”里填 µm/像素即可得到 µm 和 µm/h。") + "</li>");
    var noT = imgs.filter(function (m) { return m.t == null && m.status !== "err"; });
    if (noT.length) warn.push("<li><b>" + L("NO TIME", "缺时间") + "</b>" + esc(noT.slice(0, 6).map(function (m) { return m.name; }).join(", ")) + (noT.length > 6 ? " …" : "") + L(": no time in the file name; set it under 2 · WELLS & TIMES.", "：文件名里没有时间，请在“2 · 孔位和时间”里填上。") + "</li>");
    var single = Object.keys(res.wells).filter(function (w) { return res.wells[w].pts.length < 2; });
    if (single.length) warn.push("<li><b>" + L("ONE IMAGE", "只有一张") + "</b>" + esc(single.slice(0, 6).join(", ")) + L(": only one time point, so no closure can be calculated.", "：只有一个时间点，算不了闭合率。") + "</li>");
    if (res.pending) warn.push("<li class='info'><b>" + L("WORKING", "处理中") + "</b>" + res.pending + L(" images still being segmented.", " 张图像还在分割。") + "</li>");
    $("warnings").innerHTML = warn.join("");
    // summary line
    var ref = res.groups[state.ref], last = res.tCmp;
    var sum = "<span><b>" + Object.keys(res.wells).length + "</b> " + L("wells", "个孔") + " · <b>" + imgs.length + "</b> " + L("images", "张图") + " · <b>" + gs.length + "</b> " + L("groups", "组") + "</span>";
    gs.forEach(function (g) {
      var o = res.groups[g], at = tpAt(o, last);
      sum += "<span><i class='ic-sw' style='background:" + colorOf(g) + "'></i>" + esc(g) + ": <b>" + (at ? fmt(at.closure, 1) + "%" : "—") + "</b> " + L("at ", "于 ") + sig(last) + " h</span>";
    });
    sum += "<span class='el-sum-r'>" + L("edited images: ", "手动修正：") + imgs.filter(function (m) { return m.edit || m.sens != null; }).length + "</span>";
    $("summary").innerHTML = sum;
    $("chart").innerHTML = chartSvg(false);
    // group table
    var head = "<tr><th data-k>" + L("GROUP", "组") + "</th><th class='n'>n</th>";
    times.forEach(function (t) { head += "<th class='n'>" + sig(t) + " h <small>" + L("closure %", "闭合率 %") + "</small></th>"; });
    head += "<th class='n'>" + L("GAP CLOSURE RATE", "闭合速率") + " <small>" + u + "/h</small></th><th class='n'>" + L("FRONT SPEED", "前沿速度") + " <small>" + u + "/h</small></th><th class='n'>t½ <small>h</small></th><th>" + L("vs ", "对比 ") + esc(state.ref) + "</th></tr>";
    $("resHead").innerHTML = head;
    var rows = "";
    gs.forEach(function (g) {
      var o = res.groups[g];
      rows += "<tr><td class='el-name'><i class='ic-sw' style='background:" + colorOf(g) + "'></i>" + esc(g) + "</td><td class='n'>" + o.n + "</td>";
      times.forEach(function (t) { var p = tpAt(o, t); rows += "<td class='n'>" + (p && p.n ? fmt(p.closure, 1) + (p.closureSd != null ? " <small>± " + fmt(p.closureSd, 1) + "</small>" : "") : "—") + "</td>"; });
      rows += "<td class='n'>" + sig(o.rate.mean) + (o.rate.sd != null ? " <small>± " + sig(o.rate.sd, 2) + "</small>" : "") + "</td>";
      rows += "<td class='n'>" + sig(o.speed.mean) + (o.speed.sd != null ? " <small>± " + sig(o.speed.sd, 2) + "</small>" : "") + "</td>";
      rows += "<td class='n'>" + (o.t50.n ? sig(o.t50.mean) + (o.t50.sd != null ? " <small>± " + sig(o.t50.sd, 2) + "</small>" : "") + (o.t50.n < o.n ? " <small>(" + o.t50.n + "/" + o.n + ")</small>" : "") : "—") + "</td>";
      rows += "<td class='el-adv'>" + cmpText(g, o) + "</td></tr>";
    });
    $("resRows").innerHTML = rows;
    // well table
    var wh = "<tr><th>" + L("WELL", "孔") + "</th><th>" + L("GROUP", "组") + "</th>";
    times.forEach(function (t) { wh += "<th class='n'>" + sig(t) + " h <small>" + L("width ", "宽度 ") + u + " · %</small></th>"; });
    wh += "<th class='n'>" + L("RATE", "速率") + " <small>" + u + "/h</small></th><th class='n'>t½ <small>h</small></th><th>" + L("CHECK", "检查") + "</th></tr>";
    $("wellHead").innerHTML = wh;
    var wr = "";
    Object.keys(res.wells).sort(natCmp).forEach(function (w) {
      var s = res.wells[w], gi = res.groups[s.group], out = gi && gi.outliers.indexOf(gi ? (Object.keys(res.wells).filter(function (x) { return res.wells[x].group === s.group; }).indexOf(w)) : -1) >= 0;
      wr += "<tr><td class='el-name'>" + esc(w) + "</td><td>" + esc(s.group) + "</td>";
      times.forEach(function (t) {
        var q = s.pts.filter(function (p) { return Math.abs(p.t - t) < 1e-6; })[0];
        wr += "<td class='n'>" + (q ? sig(q.width) + " <small>· " + (q.closure != null && q.t !== s.t0 ? fmt(q.closure, 1) + "%" : "0 h") + "</small>" : "—") + "</td>";
      });
      var fl = s.flags.filter(function (f) { return f.code !== "closed"; }).map(flagText);
      if (out) fl.push(L("Replicate off at ", "复孔不一致，") + sig(res.tCmp) + " h");
      if (s.edited) fl.push(L("edited", "手动修正"));
      wr += "<td class='n'>" + sig(s.rate) + "</td><td class='n'>" + (s.t50 != null ? (s.t50How === "extrap" ? "<i>" + sig(s.t50) + "</i>" : sig(s.t50)) : "—") + "</td>";
      wr += "<td>" + (fl.length ? "<span class='ic-v ic-v-warn'>" + L("CHECK", "检查") + "</span> <small>" + esc(fl.join(" · ")) + "</small>" : "<span class='ic-v ic-v-good'>OK</span>") + "</td></tr>";
    });
    $("wellRes").innerHTML = wr;
    $("methods").textContent = methodsText();
    $("algo").textContent = C.ALGO + " · " + L("analysis size ≤ ", "分析尺寸 ≤ ") + segOpts().maxSide + " px · " + L("sensitivity ", "灵敏度 ") + state.sens + " · " + L("images never leave this browser", "图像从未离开这个浏览器");
  }
  function tpAt(o, t) { return o.tp.filter(function (x) { return Math.abs(x.t - t) < 1e-6; })[0] || null; }
  function pFmt(p) { return p == null ? "—" : p < 0.001 ? "p < 0.001" : "p = " + p.toFixed(3); }
  function cmpText(g, o) {
    if (g === state.ref) return "<small>" + L("reference", "参照") + "</small>";
    var a = o.cmpClosure, b = o.cmpRate, out = [];
    if (a) out.push((a.diff >= 0 ? "+" : "") + fmt(a.diff, 1) + L(" points at ", " 个百分点，") + sig(res.tCmp) + " h, " + pFmt(a.p));
    if (b) out.push(L("rate ", "速率 ") + (b.diff >= 0 ? "+" : "") + sig(b.diff) + " " + res.unit + "/h, " + pFmt(b.p));
    return out.length ? esc(out.join("; ")) : "<small>" + L("n ≥ 2 per group needed", "每组至少 2 个孔") + "</small>";
  }

  // ---------------------------------------------------------------- chart
  function niceTicks(a, b, n) {
    if (!(b > a)) return [a];
    var step = Math.pow(10, Math.floor(Math.log10((b - a) / n))), err = (b - a) / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var out = []; for (var t = Math.ceil(a / step - 1e-9) * step; t <= b + 1e-9; t += step) out.push(Math.round(t / step) * step);
    return out;
  }
  var CSS_EXPORT = '<style>text{font-family:"IBM Plex Sans",Helvetica,Arial,sans-serif;font-size:12px;fill:#4A5655}.g{stroke:#E8E4D8}.ax{stroke:#1B2224;stroke-width:1.2}.lg{fill:#1B2224}</style>';
  function yOf(q) { return state.y === "width" ? q.width : state.y === "rel" ? q.rel : q.closure; }
  function chartSvg(forExport) {
    if (!res || !res.ok) return "";
    var gs = res.gOrder, times = allTimes(); if (!times.length) return "";
    var legendRows = Math.ceil(gs.length / 4), W = 900, H = 400 + legendRows * 20, m = { l: 64, r: 18, t: 14, b: 58 + legendRows * 20 };
    var vals = [];
    Object.keys(res.wells).forEach(function (w) { res.wells[w].pts.forEach(function (q) { var v = yOf(q); if (v != null && isFinite(v)) vals.push(v); }); });
    var y0, y1;
    if (state.y === "closure") { y0 = Math.min(0, Math.min.apply(null, vals.concat([0]))); y1 = Math.max(100, Math.max.apply(null, vals.concat([0]))); }
    else if (state.y === "rel") { y0 = 0; y1 = Math.max(100, Math.max.apply(null, vals.concat([0]))) * 1.04; }
    else { y0 = 0; y1 = Math.max.apply(null, vals.concat([1])) * 1.08; }
    var x0 = times[0], x1 = times[times.length - 1] > x0 ? times[times.length - 1] : x0 + 1;
    var X = function (x) { return m.l + (x - x0) / (x1 - x0) * (W - m.l - m.r); };
    var Y = function (y) { return m.t + (1 - (y - y0) / (y1 - y0 || 1)) * (H - m.t - m.b); };
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(L("Wound closure over time", "划痕闭合曲线")) + '">' + (forExport ? CSS_EXPORT + '<rect width="' + W + '" height="' + H + '" fill="#fff"/>' : "");
    niceTicks(x0, x1, 8).forEach(function (t) { var gx = X(t).toFixed(1); s += '<line class="g" x1="' + gx + '" x2="' + gx + '" y1="' + m.t + '" y2="' + (H - m.b) + '"/><text x="' + gx + '" y="' + (H - m.b + 16) + '" text-anchor="middle">' + LM.fmtPlain(t, 4) + "</text>"; });
    niceTicks(y0, y1, 6).forEach(function (t) { var gy = Y(t).toFixed(1); s += '<line class="g" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (m.l - 6) + '" y="' + (+gy + 4) + '" text-anchor="end">' + LM.fmtPlain(+t.toPrecision(3), 3) + "</text>"; });
    s += '<line class="ax" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (H - m.b) + '" y2="' + (H - m.b) + '"/><line class="ax" x1="' + m.l + '" x2="' + m.l + '" y1="' + m.t + '" y2="' + (H - m.b) + '"/>';
    var ylab = state.y === "width" ? L("Mean gap width (", "平均划痕宽度（") + res.unit + L(")", "）") : state.y === "rel" ? L("Gap area (% of first image)", "划痕面积（第一张的 %）") : L("Wound closure (%)", "闭合率（%）");
    s += '<text x="' + ((m.l + W - m.r) / 2) + '" y="' + (H - m.b + 34) + '" text-anchor="middle">' + esc(L("Time (h)", "时间（小时）")) + "</text>";
    s += '<text transform="translate(16 ' + ((m.t + H - m.b) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(ylab) + "</text>";
    gs.forEach(function (g) {
      var col = colorOf(g), dash = dashOf(g), o = res.groups[g];
      if (state.show === "wells") {
        Object.keys(res.wells).filter(function (w) { return res.wells[w].group === g; }).forEach(function (w) {
          var pts = res.wells[w].pts.filter(function (q) { return yOf(q) != null; });
          if (pts.length > 1) s += '<path d="' + pts.map(function (q, i) { return (i ? "L" : "M") + X(q.t).toFixed(1) + " " + Y(yOf(q)).toFixed(1); }).join("") + '" fill="none" stroke="' + col + '" stroke-width="1.4"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "><title>" + esc(w) + "</title></path>";
          pts.forEach(function (q) { s += '<circle cx="' + X(q.t).toFixed(1) + '" cy="' + Y(yOf(q)).toFixed(1) + '" r="3" fill="' + col + '"/>'; });
        });
      } else {
        var key = state.y === "width" ? ["width", "widthSd"] : state.y === "rel" ? ["rel", null] : ["closure", "closureSd"];
        var pts2 = o.tp.filter(function (q) { return q[key[0]] != null && isFinite(q[key[0]]); });
        if (pts2.length > 1) s += '<path d="' + pts2.map(function (q, i) { return (i ? "L" : "M") + X(q.t).toFixed(1) + " " + Y(q[key[0]]).toFixed(1); }).join("") + '" fill="none" stroke="' + col + '" stroke-width="2"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>";
        pts2.forEach(function (q) {
          var sd = key[1] ? q[key[1]] : null, cx = X(q.t).toFixed(1);
          if (sd != null) s += '<path d="M' + cx + " " + Y(q[key[0]] - sd).toFixed(1) + "V" + Y(q[key[0]] + sd).toFixed(1) + "M" + (cx - 5) + " " + Y(q[key[0]] - sd).toFixed(1) + "h10M" + (cx - 5) + " " + Y(q[key[0]] + sd).toFixed(1) + 'h10" stroke="' + col + '" stroke-width="1.3" fill="none"/>';
          s += '<circle cx="' + cx + '" cy="' + Y(q[key[0]]).toFixed(1) + '" r="4.5" fill="#fff" stroke="' + col + '" stroke-width="2"><title>' + esc(g + " · " + sig(q.t) + " h · " + sig(q[key[0]]) + (sd != null ? " ± " + sig(sd, 2) : "") + " · n = " + q.n) + "</title></circle>";
        });
      }
    });
    gs.forEach(function (g, i) {
      var lx = m.l + (i % 4) * 200, ly = H - legendRows * 20 + Math.floor(i / 4) * 20 - 4;
      s += '<line x1="' + lx + '" x2="' + (lx + 22) + '" y1="' + ly + '" y2="' + ly + '" stroke="' + colorOf(g) + '" stroke-width="2.5"' + (dashOf(g) ? ' stroke-dasharray="' + dashOf(g) + '"' : "") + '/><text class="lg" x="' + (lx + 28) + '" y="' + (ly + 4) + '">' + esc(g + " (n = " + res.groups[g].n + ")") + "</text>";
    });
    return s + "</svg>";
  }

  // ---------------------------------------------------------------- rendering: calibration, pairing, settings, grid
  function renderCal() {
    $("umppIn").value = state.umpp || "";
    var info = state.umppSrc === "example" ? L("example value", "示例值") : state.umppSrc ? L("read from ", "读取自 ") + state.umppSrc : (umpp() ? "" : L("optional: without it, widths are in pixels", "可选：不填则宽度以像素为单位"));
    var calN = imgs.filter(function (m) { return m.cal && m.cal.umpp; });
    var diff = calN.filter(function (m) { return Math.abs(m.cal.umpp - (umpp() || 0)) / m.cal.umpp > 0.01; });
    if (diff.length) info += (info ? " · " : "") + L(diff.length + " file(s) carry a different scale (" + sig(diff[0].cal.umpp, 4) + " µm/px)", diff.length + " 个文件里的标定不同（" + sig(diff[0].cal.umpp, 4) + " µm/像素）");
    var sizes = {}; imgs.forEach(function (m) { sizes[m.W + "×" + m.H] = 1; });
    if (Object.keys(sizes).length > 1) info += (info ? " · " : "") + L("images differ in size: check they were taken with the same objective", "图像尺寸不一致：请确认是同一个物镜拍的");
    $("calInfo").textContent = info;
    var pre = [];
    try { var sb = JSON.parse(localStorage.getItem(SBKEY) || "null"); if (sb && Array.isArray(sb.presets)) pre = sb.presets.filter(function (p) { return p && p.umpp > 0 && p.name; }); } catch (e) { pre = []; }
    $("presetWrap").hidden = !pre.length;
    $("presetSel").innerHTML = "<option value=''>" + L("— choose —", "— 选择 —") + "</option>" + pre.map(function (p) { return "<option value='" + esc(String(p.umpp)) + "' data-name='" + esc(p.name) + "'>" + esc(p.name) + " · " + esc(sig(+p.umpp, 4)) + " µm/px</option>"; }).join("");
  }
  function renderPairs() {
    var by = wellsOf(), ws = Object.keys(by).sort(natCmp);
    var paired = imgs.filter(function (m) { return m.t != null; }).length;
    $("pairHint").textContent = imgs.length ? L(imgs.length + " images → " + ws.length + " wells; " + paired + " with a time read from the name. Replicate wells share a group name.", imgs.length + " 张图 → " + ws.length + " 个孔；" + paired + " 张从文件名读到了时间。复孔填同一个组名。") : "";
    $("wellRows").innerHTML = ws.map(function (w) {
      return "<tr><td class='el-name'>" + esc(w) + "</td><td><input type='text' class='pp-in pp-name' data-well='" + esc(w) + "' value='" + esc(groupOf(w)) + "'></td><td class='sa-tlist'>" +
        by[w].map(function (m) { return m.t == null ? "<span class='sa-not'>?</span>" : sig(m.t); }).join(" · ") + "</td></tr>";
    }).join("");
    $("imgRows").innerHTML = imgs.map(function (m) {
      return "<tr data-id='" + m.id + "'><td class='sa-fname'>" + esc(m.name) + "</td><td><input type='text' class='pp-in' data-f='well' value='" + esc(m.well) + "'></td><td><input type='text' class='pp-in qp-num' data-f='t' inputmode='decimal' value='" + (m.t == null ? "" : esc(String(+m.t.toFixed(4)))) + "'></td><td class='sa-dim'>" + m.W + " × " + m.H + "</td><td><button type='button' class='ic-x' data-del='" + m.id + "' aria-label='Remove'>×</button></td></tr>";
    }).join("");
  }
  function renderSettings() {
    Array.prototype.forEach.call(document.querySelectorAll("#modeSeg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === state.seg.mode)); });
    $("modeHint").textContent = state.seg.mode === "all"
      ? L("Every open area in every image counts, including gaps away from the scratch (sparse cultures, scatter assays).", "每张图里所有空白区域都计入，包括划痕以外的空隙（适合稀疏培养或 scatter 实验）。")
      : L("First image of each well: the scratch itself. Later images: only open space inside that scratch, so holes elsewhere in the monolayer are ignored.", "每个孔的第一张图：只取划痕本身。后续图像：只统计这条划痕范围内的空隙，单层里别处的小洞不计入。");
    $("sensIn").value = state.sens; $("sensOut").textContent = (state.sens > 0 ? "+" : "") + state.sens;
    Array.prototype.forEach.call(document.querySelectorAll("[data-seg]"), function (el) { el.value = state.seg[el.getAttribute("data-seg")]; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (el) { el.value = state.th[el.getAttribute("data-th")]; });
    var changed = Object.keys(C.SEG).filter(function (k) { return k !== "mode" && String(C.SEG[k]) !== String(state.seg[k]); }).length + Object.keys(C.TH).filter(function (k) { return String(C.TH[k]) !== String(state.th[k]); }).length;
    $("advSum").textContent = changed ? L(changed + " changed", changed + " 项已修改") : L("defaults", "默认值");
    var gs = groupNames();
    $("refSel").innerHTML = gs.map(function (g) { return "<option" + (g === state.ref ? " selected" : "") + ">" + esc(g) + "</option>"; }).join("");
    var ts = allTimes();
    $("tCmpSel").innerHTML = ts.map(function (t) { return "<option value='" + t + "'" + (String(t) === String(state.tCmp) ? " selected" : "") + ">" + sig(t) + " h</option>"; }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("#ySeg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === state.y)); });
    Array.prototype.forEach.call(document.querySelectorAll("#showSeg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === state.show)); });
    ["Cells", "Tool", "Med", "Scope", "Op", "Date"].forEach(function (k) { $("m" + k).value = state.meta[k.toLowerCase()] || ""; });
  }
  function renderGrid() {
    var by = wellsOf(), ws = Object.keys(by).sort(natCmp), times = allTimes(), html = "";
    var cols = Math.max(1, Math.max.apply(null, ws.map(function (w) { return by[w].length; }).concat([1])));
    html += "<div class='sa-row sa-hdr' style='--n:" + cols + "'><span></span>";
    if (ws.every(function (w) { return by[w].every(function (m) { return m.t != null; }); }) && ws.every(function (w) { return by[w].length === times.length; }))
      times.forEach(function (t) { html += "<span>" + sig(t) + " h</span>"; });
    else for (var i = 0; i < cols; i++) html += "<span></span>";
    html += "</div>";
    ws.forEach(function (w) {
      html += "<div class='sa-row' style='--n:" + cols + "'><span class='sa-w'><b>" + esc(w) + "</b><small>" + esc(groupOf(w)) + "</small></span>";
      by[w].forEach(function (m) {
        html += "<button type='button' class='sa-cell' data-id='" + m.id + "' title='" + esc(m.name) + "'><canvas></canvas><span class='sa-t'>" + (m.t == null ? "?" : sig(m.t) + " h") + "</span><span class='sa-c'></span></button>";
      });
      html += "</div>";
    });
    $("grid").innerHTML = html;
    imgs.forEach(drawThumb);
  }

  // ---------------------------------------------------------------- editor
  var edUndo = [], painting = false, edScale = 1, brush = "add";
  function openEditor(idx) {
    edIdx = idx; $("editor").hidden = false; edUndo = [];
    var m = imgs[idx];
    $("edTitle").textContent = m.well + " · " + (m.t == null ? "?" : sig(m.t) + " h") + " · " + m.name;
    $("edSens").value = m.sens != null ? m.sens : state.sens; $("edSensOut").textContent = $("edSens").value;
    drawEditor();
    Array.prototype.forEach.call(document.querySelectorAll(".sa-cell"), function (c) { c.classList.toggle("is-cur", +c.getAttribute("data-id") === m.id); });
    $("editor").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function drawEditor() {
    if (edIdx < 0 || !imgs[edIdx]) return;
    var m = imgs[edIdx], cv = $("edCanvas");
    var maxW = Math.min(1100, $("editor").clientWidth - 4 || 800);
    edScale = Math.min(1.6, maxW / m.w);
    cv.width = m.w; cv.height = m.h; cv.style.width = Math.round(m.w * edScale) + "px"; cv.style.height = Math.round(m.h * edScale) + "px";
    cv.getContext("2d").drawImage(m.status === "ok" ? overlayCanvas(m, $("edOverlay").checked, true) : m.base, 0, 0);
    var me = m.meas, u = umpp();
    $("edInfo").textContent = m.status !== "ok" ? L("Segmenting…", "正在分割…") :
      L("Gap: ", "划痕：") + (me ? (me.frac * 100).toFixed(1) + L("% of the field · mean width ", "% 视野 · 平均宽度 ") + (u ? sig(me.widthUm) + " µm" : sig(me.widthPx) + " px") + " ± " + (u ? sig(me.widthSdUm, 2) : sig(me.widthSdPx, 2)) : "—") +
      (m.edit ? L(" · edited by hand", " · 已手动修正") : "") + (m.sens != null ? L(" · own sensitivity", " · 单独灵敏度") : "");
  }
  function paintAt(ev) {
    var m = imgs[edIdx]; if (!m || m.status !== "ok" || brush === "look") return;
    var r = $("edCanvas").getBoundingClientRect();
    var x = (ev.clientX - r.left) / r.width * m.w, y = (ev.clientY - r.top) / r.height * m.h;
    var rad = (+$("brushIn").value) / Math.max(edScale, 0.2) / 2, v = brush === "add" ? 1 : 2;
    if (!m.edit) m.edit = new Uint8Array(m.w * m.h);
    var x0 = Math.max(0, Math.floor(x - rad)), x1 = Math.min(m.w - 1, Math.ceil(x + rad)), y0 = Math.max(0, Math.floor(y - rad)), y1 = Math.min(m.h - 1, Math.ceil(y + rad));
    for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) if ((xx - x) * (xx - x) + (yy - y) * (yy - y) <= rad * rad) m.edit[yy * m.w + xx] = v;
    var cv = $("edCanvas"), cx = cv.getContext("2d");
    cx.fillStyle = v === 1 ? "rgba(37,125,224,.55)" : "rgba(236,70,71,.45)";
    cx.beginPath(); cx.arc(x, y, rad, 0, 6.2832); cx.fill();
  }
  function endPaint() {
    if (!painting) return;
    painting = false;
    var m = imgs[edIdx]; if (!m) return;
    m.meas = null;
    afterEdit(m);
  }
  function afterEdit(m) {
    var by = wellsOf(), first = by[m.well] && by[m.well][0] === m;
    drawEditor(); drawThumb(m);
    if (first && state.seg.mode === "main" && by[m.well].length > 1) { segLater(m.well); }
    else { computeAndRender(); drawEditor(); }
  }
  // the first image changed: later images of the well are re-cut to the new scratch
  function segLater(w) {
    var by = wellsOf(), list = by[w].slice(1), ref = finalMask(by[w][0]), chain = Promise.resolve();
    busy++;
    list.forEach(function (m) { chain = chain.then(function () { return segOne(m, ref.slice(), false).then(function (d) { m.auto = d.mask; m.meas = null; drawThumb(m); }); }); });
    return chain.then(function () { busy--; computeAndRender(); drawEditor(); });
  }

  // ---------------------------------------------------------------- exports
  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function csvCell(v) { var s = v == null ? "" : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function csvBlob(rows) { return new Blob(["﻿" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }); }
  function n4(v) { return v == null || !isFinite(v) ? "" : +v.toPrecision(5); }
  function stem() { return "scratch-assay-" + new Date().toISOString().slice(0, 10); }
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 1800); }
  function imageRows() {
    var u = res.unit;
    var out = [["file", "well", "group", "time_h", "area_px2_original", "area_" + u + "2", "gap_fraction_of_field", "mean_width_" + u, "width_sd_" + u, "min_width_" + u, "closure_pct", "relative_area_pct", "migration_rate_from_start_" + u + "_per_h", "edited_by_hand", "own_sensitivity"]];
    Object.keys(res.wells).sort(natCmp).forEach(function (w) {
      var s = res.wells[w];
      wellsOf()[w].forEach(function (m) {
        var me = m.meas || {}, q = s.pts.filter(function (p) { return p.id === m.id; })[0] || {};
        out.push([m.name, w, s.group, m.t == null ? "" : n4(m.t), n4(me.areaPx), u === "µm" ? n4(me.areaUm) : n4(me.areaPx), n4(me.frac), n4(u === "µm" ? me.widthUm : me.widthPx), n4(u === "µm" ? me.widthSdUm : me.widthSdPx), n4(u === "µm" ? me.widthMinUm : me.widthMinPx), n4(q.closure), n4(q.rel), n4(q.migr), m.edit ? "yes" : "", m.sens != null ? m.sens : ""]);
      });
    });
    return out;
  }
  function wellRows() {
    var u = res.unit, times = allTimes();
    var out = [["well", "group", "images"].concat(times.map(function (t) { return "closure_pct_" + t + "h"; }), times.map(function (t) { return "width_" + u + "_" + t + "h"; }), ["gap_closure_rate_" + u + "_per_h", "front_speed_" + u + "_per_h", "rate_r2", "t_half_h", "t_half_how", "flags"])];
    Object.keys(res.wells).sort(natCmp).forEach(function (w) {
      var s = res.wells[w], at = function (t) { return s.pts.filter(function (p) { return Math.abs(p.t - t) < 1e-6; })[0] || {}; };
      out.push([w, s.group, s.nImg].concat(times.map(function (t) { return n4(at(t).closure); }), times.map(function (t) { return n4(at(t).width); }), [n4(s.rate), n4(s.speed), n4(s.r2), n4(s.t50), s.t50How || "", s.flags.map(function (f) { return f.code; }).join(" ")]));
    });
    return out;
  }
  function groupRows() {
    var u = res.unit, times = allTimes();
    var out = [["group", "n_wells"].concat(times.reduce(function (a, t) { return a.concat(["closure_pct_" + t + "h_mean", "closure_pct_" + t + "h_sd"]); }, []), ["rate_" + u + "_per_h_mean", "rate_sd", "front_speed_mean", "front_speed_sd", "t_half_h_mean", "t_half_h_sd", "vs_reference", "closure_diff_at_" + res.tCmp + "h", "closure_p_welch", "rate_diff", "rate_p_welch"])];
    res.gOrder.forEach(function (g) {
      var o = res.groups[g], a = o.cmpClosure || {}, b = o.cmpRate || {};
      out.push([g, o.n].concat(times.reduce(function (acc, t) { var p = tpAt(o, t) || {}; return acc.concat([n4(p.closure), n4(p.closureSd)]); }, []), [n4(o.rate.mean), n4(o.rate.sd), n4(o.speed.mean), n4(o.speed.sd), n4(o.t50.mean), n4(o.t50.sd), g === state.ref ? "reference" : state.ref, n4(a.diff), n4(a.p), n4(b.diff), n4(b.p)]));
    });
    return out;
  }
  function toPng(svg, name) {
    var mm = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = +mm[1] * 3; c.height = +mm[2] * 3;
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); c.toBlob(function (b) { download(name, b); });
    };
    img.src = url;
  }
  // ZIP (stored, no compression) of PNG overlays
  var CRC_T = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function makeZip(entries) {
    var enc = new TextEncoder(), parts = [], cen = [], off = 0, cenSize = 0, d = new Date();
    var time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    entries.forEach(function (e) {
      var nm = enc.encode(e.name), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
      h.setUint32(14, e.crc, true); h.setUint32(18, e.size, true); h.setUint32(22, e.size, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(h.buffer, nm, e.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
      c.setUint32(16, e.crc, true); c.setUint32(20, e.size, true); c.setUint32(24, e.size, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(c.buffer, nm); cenSize += 46 + nm.length; off += 30 + nm.length + e.size;
    });
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cenSize, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(cen, [end.buffer]), { type: "application/zip" });
  }
  function overlaysZip() {
    var list = imgs.filter(function (m) { return m.status === "ok"; }), entries = [], chain = Promise.resolve();
    flash(L("Making the ZIP…", "正在打包…"));
    list.forEach(function (m) {
      chain = chain.then(function () {
        return new Promise(function (resolve) { overlayCanvas(m).toBlob(resolve, "image/png"); }).then(function (b) { return b.arrayBuffer(); }).then(function (ab) {
          var u8 = new Uint8Array(ab); entries.push({ name: m.name.replace(/\.[^.]+$/, "") + "_gap.png", data: u8, crc: crc32(u8), size: u8.length });
        });
      });
    });
    return chain.then(function () {
      var csv = imageRows().map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n", u8 = new TextEncoder().encode("﻿" + csv);
      entries.push({ name: "measurements.csv", data: u8, crc: crc32(u8), size: u8.length });
      download(stem() + "_overlays.zip", makeZip(entries)); flash(L("Saved", "已保存"));
      gtagEvent("scratch_zip", list.length);
    });
  }
  function methodsText() {
    if (!res || !res.ok) return "";
    var o = segOpts(), u = umpp(), M = state.meta, edited = imgs.filter(function (m) { return m.edit || m.sens != null; }).length, n = imgs.length;
    var times = allTimes().map(function (t) { return sig(t); }).join(", ");
    var r = Math.max(2, Math.round(o.rFrac * o.maxSide));
    var s = (M.cells ? M.cells + " cells were grown to confluence and " : "Confluent monolayers were ") + "scratched" + (M.tool ? " with a " + M.tool : "") + (M.med ? " and kept in " + M.med : "") + ". " +
      "Phase-contrast images of the same fields were taken at " + times + " h" + (M.scope ? " (" + M.scope + ")" : "") + ". " +
      "The cell-free area was measured with the labmate.tools Scratch Assay Analyzer (" + C.ALGO + "): images were converted to greyscale and resampled to at most " + o.maxSide + " px on the long side, the local standard deviation was computed in a " + (2 * r + 1) + " × " + (2 * r + 1) + " px window, and pixels below Otsu's threshold of its logarithm" + (state.sens ? " (sensitivity " + (state.sens > 0 ? "+" : "") + state.sens + ")" : "") + " were taken as gap, followed by morphological closing and opening and removal of objects smaller than " + (o.minFrac * 100).toFixed(1) + "% of the field. " +
      (o.mode === "main" ? "In later images only open area within the initial scratch was counted. " : "") +
      (edited ? edited + " of " + n + " masks were corrected by hand. " : "All " + n + " masks were inspected. ") +
      "Wound closure was calculated as (A0 − At)/A0 × 100, where A is the gap area; the gap closure rate as the negative slope of the mean gap width against time (least squares)" + (u ? ", in µm/h (" + sig(u, 4) + " µm per pixel)" : ", in pixels/h") + ", and the front migration speed as half of it. " +
      "Values are mean ± SD of n wells per group; groups were compared with " + esc(state.ref || "the reference") + " by Welch's t-test.";
    return s;
  }
  function tableText() {
    var rows = groupRows();
    return rows.map(function (r) { return r.join("\t"); }).join("\n");
  }
  function gtagEvent(name, v) { try { if (window.gtag) window.gtag("event", name, { value: v }); } catch (e) { /* ignore */ } }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); }
  on("fileIn", "change", function (e) { if (e.target.files && e.target.files.length) loadFiles(e.target.files); e.target.value = ""; });
  var drop = $("drop");
  ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) loadFiles(e.dataTransfer.files); });
  on("example", "click", loadExample);
  on("umppIn", "input", function () { state.umpp = $("umppIn").value.trim(); state.umppSrc = ""; save(); imgs.forEach(function (m) { m.meas = null; }); computeAndRender(); renderCalInfoOnly(); });
  function renderCalInfoOnly() { var keep = $("umppIn").value; renderCal(); $("umppIn").value = keep; }
  on("presetSel", "change", function () { var v = $("presetSel").value; if (!v) return; var opt = $("presetSel").selectedOptions[0]; state.umpp = String(+(+v).toPrecision(6)); state.umppSrc = L("Scale Bar Maker preset ", "比例尺预设 ") + (opt ? opt.getAttribute("data-name") : ""); save(); renderCal(); imgs.forEach(function (m) { m.meas = null; }); computeAndRender(); });
  on("wellRows", "change", function (e) {
    var w = e.target.getAttribute("data-well"); if (w == null) return;
    state.groups[w] = e.target.value.trim(); save(); renderSettings(); renderGrid(); computeAndRender();
  });
  on("imgRows", "change", function (e) {
    var tr = e.target.closest("tr"); if (!tr) return;
    var m = imgs.filter(function (x) { return x.id === +tr.getAttribute("data-id"); })[0]; if (!m) return;
    var f = e.target.getAttribute("data-f");
    if (f === "well") m.well = e.target.value.trim() || m.well;
    if (f === "t") { var v = num(e.target.value); m.t = v; }
    renderPairs(); renderSettings(); renderGrid(); segmentAll(m.well);
  });
  on("imgRows", "click", function (e) {
    var id = e.target.getAttribute("data-del"); if (!id) return;
    imgs = imgs.filter(function (m) { return m.id !== +id; }); edIdx = -1; $("editor").hidden = true;
    document.body.classList.toggle("el-empty", !imgs.length); renderPairs(); renderSettings(); renderGrid(); computeAndRender();
  });
  on("modeSeg", "click", function (e) { var v = e.target.closest("button") && e.target.closest("button").getAttribute("data-v"); if (!v) return; state.seg.mode = v; save(); renderSettings(); segmentAll(); });
  var sensTimer = null;
  on("sensIn", "input", function () { state.sens = +$("sensIn").value; $("sensOut").textContent = (state.sens > 0 ? "+" : "") + state.sens; save(); clearTimeout(sensTimer); sensTimer = setTimeout(function () { segmentAll(); }, 350); });
  on("refSel", "change", function () { state.ref = $("refSel").value; computeAndRender(); });
  on("tCmpSel", "change", function () { state.tCmp = $("tCmpSel").value; computeAndRender(); });
  on("advBox", "change", function (e) {
    var k = e.target.getAttribute("data-seg"), t = e.target.getAttribute("data-th");
    if (k) { state.seg[k] = e.target.value.trim(); save(); renderSettings(); if (k === "maxSide") { flash(L("Takes effect for images you open next", "对之后打开的图像生效")); } else segmentAll(); }
    if (t) { state.th[t] = e.target.value.trim(); save(); renderSettings(); computeAndRender(); }
  });
  on("advReset", "click", function () { var mode = state.seg.mode; state.seg = segDefaults(); state.seg.mode = mode; state.th = thDefaults(); save(); renderSettings(); segmentAll(); });
  on("grid", "click", function (e) {
    var b = e.target.closest(".sa-cell"); if (!b) return;
    var id = +b.getAttribute("data-id"); for (var i = 0; i < imgs.length; i++) if (imgs[i].id === id) { openEditor(i); break; }
  });
  function edOrder() { var by = wellsOf(), out = []; Object.keys(by).sort(natCmp).forEach(function (w) { by[w].forEach(function (m) { out.push(imgs.indexOf(m)); }); }); return out; }
  on("edPrev", "click", function () { var o = edOrder(), k = o.indexOf(edIdx); if (k > 0) openEditor(o[k - 1]); });
  on("edNext", "click", function () { var o = edOrder(), k = o.indexOf(edIdx); if (k >= 0 && k < o.length - 1) openEditor(o[k + 1]); });
  on("edClose", "click", function () { $("editor").hidden = true; edIdx = -1; Array.prototype.forEach.call(document.querySelectorAll(".sa-cell.is-cur"), function (c) { c.classList.remove("is-cur"); }); });
  on("brushSeg", "click", function (e) { var b = e.target.closest("button"); if (!b) return; brush = b.getAttribute("data-v"); Array.prototype.forEach.call(document.querySelectorAll("#brushSeg button"), function (x) { x.setAttribute("aria-pressed", String(x === b)); }); $("edCanvas").style.cursor = brush === "look" ? "default" : "crosshair"; });
  on("brushIn", "input", function () { $("brushOut").textContent = $("brushIn").value; });
  on("edOverlay", "change", drawEditor);
  var cv = $("edCanvas");
  cv.addEventListener("pointerdown", function (e) {
    var m = imgs[edIdx]; if (!m || m.status !== "ok" || brush === "look") return;
    e.preventDefault(); cv.setPointerCapture(e.pointerId); painting = true;
    edUndo.push(m.edit ? m.edit.slice() : null); if (edUndo.length > 30) edUndo.shift();
    paintAt(e);
  });
  cv.addEventListener("pointermove", function (e) { if (painting) paintAt(e); });
  cv.addEventListener("pointerup", endPaint); cv.addEventListener("pointercancel", endPaint);
  on("edUndo", "click", function () { var m = imgs[edIdx]; if (!m || !edUndo.length) return; m.edit = edUndo.pop(); m.meas = null; afterEdit(m); });
  on("edReset", "click", function () {
    var m = imgs[edIdx]; if (!m) return;
    edUndo.push(m.edit ? m.edit.slice() : null); m.edit = null; m.meas = null;
    if (m.sens != null) { m.sens = null; $("edSens").value = state.sens; $("edSensOut").textContent = state.sens; resegOne(m); } else afterEdit(m);
  });
  var edSensTimer = null;
  on("edSens", "input", function () { var m = imgs[edIdx]; if (!m) return; m.sens = +$("edSens").value === state.sens ? null : +$("edSens").value; $("edSensOut").textContent = $("edSens").value; clearTimeout(edSensTimer); edSensTimer = setTimeout(function () { resegOne(m); }, 300); });
  function resegOne(m) {
    var by = wellsOf(), first = by[m.well][0] === m, ref = first ? null : finalMask(by[m.well][0]);
    m.status = "seg"; drawThumb(m); drawEditor();
    segOne(m, ref ? ref.slice() : null, first).then(function (d) { m.auto = d.mask; m.status = "ok"; m.meas = null; afterEdit(m); });
  }
  on("ySeg", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.y = b.getAttribute("data-v"); save(); renderSettings(); $("chart").innerHTML = chartSvg(false); });
  on("showSeg", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.show = b.getAttribute("data-v"); save(); renderSettings(); $("chart").innerHTML = chartSvg(false); });
  on("copy", "click", function () { if (res && res.ok) LM.copy(tableText(), function () { flash(L("Copied", "已复制")); }); });
  on("copyMethods", "click", function () { if (res && res.ok) LM.copy(methodsText(), function () { flash(L("Copied", "已复制")); }); });
  on("csvImages", "click", function () { if (res && res.ok) download(stem() + "_images.csv", csvBlob(imageRows())); });
  on("csvWells", "click", function () { if (res && res.ok) download(stem() + "_wells.csv", csvBlob(wellRows())); });
  on("csvGroups", "click", function () { if (res && res.ok) download(stem() + "_groups.csv", csvBlob(groupRows())); });
  on("svg", "click", function () { if (res && res.ok) download(stem() + "_closure.svg", new Blob([chartSvg(true)], { type: "image/svg+xml" })); });
  on("png", "click", function () { if (res && res.ok) toPng(chartSvg(true), stem() + "_closure.png"); });
  on("zip", "click", function () { if (res && res.ok) overlaysZip(); });
  on("print", "click", function () { window.print(); });
  on("metaBox", "input", function () { ["Cells", "Tool", "Med", "Scope", "Op", "Date"].forEach(function (k) { state.meta[k.toLowerCase()] = $("m" + k).value; }); save(); $("methods").textContent = methodsText(); });
  on("clear", "click", function () {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    state = fresh(); imgs = []; res = null; example = false; edIdx = -1; segRun++;
    $("editor").hidden = true; $("exampleNote").hidden = true; msg("loadMsg", ""); msg("segMsg", "");
    document.body.classList.add("el-empty"); renderCal(); renderPairs(); renderSettings(); renderGrid(); renderResults();
  });
  on("langSeg", "click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    lang = b.getAttribute("data-v"); try { localStorage.setItem(LKEY, lang); } catch (x) { /* ignore */ }
    applyLang(); renderCal(); renderPairs(); renderSettings(); renderGrid(); renderResults(); drawEditor();
  });
  window.addEventListener("resize", function () { if (edIdx >= 0) drawEditor(); });

  // test hook (Playwright)
  window.LMT_SA_TEST = { state: function () { return state; }, imgs: function () { return imgs; }, res: function () { return res; }, ready: function () { return !busy && imgs.length > 0 && imgs.every(function (m) { return m.status !== "seg"; }) && res && res.ok; }, add: function (name, gray, w, h) { addImage({ name: name, W: w, H: h, w: w, h: h, f: 1, gray: gray }); afterLoad(); } };

  applyLang(); renderCal(); renderSettings(); renderResults();
  if (/[?&]example=1/.test(location.search) || /[?&]tour=1/.test(location.search)) loadExample();
})();
