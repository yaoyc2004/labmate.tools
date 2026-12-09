// labmate.tools — 8.3 Scratch Assay Analyzer: segmentation off the main thread.
// in:  {id, gray Uint8Array, w, h, opts, ref Uint8Array|null, first bool}
// out: {id, mask Uint8Array, thr, otsu}
importScripts("scratch-core.js?v=1");
self.onmessage = function (e) {
  var d = e.data;
  try {
    var g = new Float32Array(d.gray.length);
    for (var i = 0; i < g.length; i++) g[i] = d.gray[i];
    var r = LMSA.run(g, d.w, d.h, d.opts, d.ref, d.first);
    self.postMessage({ id: d.id, mask: r.wound, thr: r.thr, otsu: r.otsu }, [r.wound.buffer]);
  } catch (err) {
    self.postMessage({ id: d.id, error: String(err && err.message || err) });
  }
};
