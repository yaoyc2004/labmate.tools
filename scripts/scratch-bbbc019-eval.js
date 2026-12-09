// Validation of the 8.3 Scratch Assay Analyzer segmentation against BBBC019 (Broad Bioimage Benchmark
// Collection, "Collective cell migration", Zaritsky et al. 2011): 171 images in 8 sets, each with a manual
// mask and the masks of three published tools (TScratch, TopMan, MultiCellSeg).
// Runs in a browser page on https://bbbc.broadinstitute.org (the zips are on data.broadinstitute.org and
// readable from there). Paste into the console after loading tiff-read.js and scratch-core.js, then:
//   await BBBC.load(); await BBBC.run({}, 'TScratch')   // or BBBC.run(opts) for every set
// Results of the default settings are kept in tests/fixtures/scratch/bbbc019-validation.json.
// Masks in BBBC019 are white = cells ("foreground"); the wound is the black part.
(function () {
  "use strict";
  var SETS = ["TScratch", "Melanoma", "Init", "SN15", "Scatter", "Microfluidic", "HEK293", "MDCK"];
  var BASE = "https://data.broadinstitute.org/bbbc/BBBC019/";
  var Z = {}, CACHE = {};

  function zlist(buf) {
    var dv = new DataView(buf), e = buf.byteLength - 22;
    while (dv.getUint32(e, true) !== 0x06054b50) e--;
    var n = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true), out = {};
    for (var i = 0; i < n; i++) {
      var fl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      var name = new TextDecoder().decode(new Uint8Array(buf, p + 46, fl));
      out[name] = { meth: dv.getUint16(p + 10, true), csz: dv.getUint32(p + 20, true), lo: dv.getUint32(p + 42, true) };
      p += 46 + fl + xl + cl;
    }
    return out;
  }
  async function zget(buf, ent) {
    var dv = new DataView(buf), fl = dv.getUint16(ent.lo + 26, true), xl = dv.getUint16(ent.lo + 28, true);
    var data = new Uint8Array(buf, ent.lo + 30 + fl + xl, ent.csz);
    if (ent.meth === 0) return data.slice();
    var s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function load(sets) {
    for (var s of sets || SETS) if (!Z[s]) {
      var b = await (await fetch(BASE + (s === "Microfluidic" ? "Microfluidic" : s) + ".zip")).arrayBuffer();
      Z[s] = { buf: b, list: zlist(b) };
    }
  }
  async function rgbaOf(bytes, name) {
    if (/\.tiff?$/i.test(name)) { var t = await LMTIFF.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "minmax"); return { rgba: t.rgba, w: t.w, h: t.h }; }
    var bm = await createImageBitmap(new Blob([bytes]));
    var c = new OffscreenCanvas(bm.width, bm.height), x = c.getContext("2d"); x.drawImage(bm, 0, 0);
    return { rgba: x.getImageData(0, 0, bm.width, bm.height).data, w: bm.width, h: bm.height };
  }
  // a mask PNG resampled (nearest) to w×h → Uint8 wound mask (1 = black in the file)
  async function maskOf(bytes, w, h) {
    var bm = await createImageBitmap(new Blob([bytes]));
    var c = new OffscreenCanvas(w, h), x = c.getContext("2d"); x.imageSmoothingEnabled = false; x.drawImage(bm, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h);
    for (var i = 0; i < m.length; i++) m[i] = d[i * 4] < 128 ? 1 : 0;
    return m;
  }
  async function item(set, file, maxSide) {
    var key = set + "/" + file + "@" + maxSide;
    if (CACHE[key]) return CACHE[key];
    var L = Z[set].list, base = file.replace(/\.[^.]+$/, "");
    var im = await rgbaOf(await zget(Z[set].buf, L[set + "/images/" + file]), file);
    var g0 = LMSA.toGray(im.rgba, im.w, im.h), ds = LMSA.downsample(g0, im.w, im.h, maxSide);
    var o = { g: ds.g, w: ds.w, h: ds.h, W: im.w, H: im.h, gt: null, tools: {} };
    var gm = L[set + "/manual/" + base + "_manual.png"];
    if (gm) o.gt = await maskOf(await zget(Z[set].buf, gm), ds.w, ds.h);
    for (var t of ["tscratch", "topman", "multiCellSeg"]) {
      var e = L[set + "/" + t + "/" + base + "_" + t + ".png"];
      if (e) o.tools[t] = await maskOf(await zget(Z[set].buf, e), ds.w, ds.h);
    }
    CACHE[key] = o;
    return o;
  }
  function files(set) {
    return Object.keys(Z[set].list).filter(function (n) { return n.indexOf(set + "/images/") === 0 && /\.(tif|tiff|jpg|png)$/i.test(n); })
      .map(function (n) { return n.slice((set + "/images/").length); }).sort();
  }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function median(a) { var v = a.slice().sort(function (x, y) { return x - y; }), k = v.length >> 1; return v.length ? (v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2) : null; }
  function r3(x) { return x == null ? null : Math.round(x * 1000) / 1000; }

  // opts → LMSA.segment options; returns per-set summary (mean/median Dice and |area error| for us and each tool)
  async function run(opts, only, detail) {
    opts = Object.assign({ mode: "all" }, opts || {}); // the hand tracings mark every open area
    var maxSide = (opts.maxSide || 1024), out = {};
    for (var set of (only ? [].concat(only) : SETS)) {
      await load([set]);
      var rows = [];
      for (var f of files(set)) {
        var it = await item(set, f, maxSide);
        if (!it.gt) continue;
        var seg = LMSA.segment(it.g, it.w, it.h, opts);
        var row = { f: f, us: LMSA.compare(seg.wound, it.gt) };
        for (var t in it.tools) row[t] = LMSA.compare(it.tools[t], it.gt);
        rows.push(row);
      }
      var sum = { n: rows.length };
      ["us", "tscratch", "topman", "multiCellSeg"].forEach(function (k) {
        var have = rows.filter(function (r) { return r[k]; });
        if (!have.length) return;
        sum[k] = { dice: r3(mean(have.map(function (r) { return r[k].dice; }))), diceMed: r3(median(have.map(function (r) { return r[k].dice; }))),
          absAreaErr: r3(mean(have.map(function (r) { return Math.abs(r[k].areaErr); }))) };
      });
      if (detail) sum.rows = rows.map(function (r) { return [r.f, r3(r.us.dice), r3(r.us.fracA), r3(r.us.fracB), r.tscratch ? r3(r.tscratch.dice) : null]; });
      out[set] = sum;
    }
    return out;
  }
  window.BBBC = { load: load, run: run, item: item, files: files, Z: Z, SETS: SETS };
})();
