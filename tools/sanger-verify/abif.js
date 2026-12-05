// labmate.tools — 11.1 Sanger Sequence Verifier: reader for Applied Biosystems ABIF (.ab1) trace files.
// The file is a big-endian directory of tagged entries (Applied Biosystems, "ABIF File Format", 2009).
// We read only what the verifier needs: called bases, Phred qualities, peak positions, the four
// analysed trace channels and the sample name. Every offset is checked, so a bad file throws a
// short error code instead of reading garbage. Browser: window.LMAB. Node: require().
(function (root) {
  "use strict";
  var A = {};

  function fail(code) { var e = new Error(code); e.code = code; throw e; }

  // buf: ArrayBuffer (or Node Buffer / Uint8Array)
  A.parse = function (buf) {
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var size = u8.byteLength;
    var magic = size >= 4 ? String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) : "";
    if (magic !== "ABIF") fail(magic === ".scf" ? "scf" : "notabif");
    if (size < 34) fail("short");

    // the header holds one directory entry that points to the real directory
    var nDir = dv.getInt32(18), dirOff = dv.getInt32(26);
    if (nDir <= 0 || nDir > 100000 || dirOff < 0 || dirOff + nDir * 28 > size) fail("baddir");

    var tags = {};
    for (var i = 0; i < nDir; i++) {
      var o = dirOff + i * 28;
      var name = String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
      var e = {
        num: dv.getInt32(o + 4), type: dv.getInt16(o + 8), esize: dv.getInt16(o + 10),
        n: dv.getInt32(o + 12), dsize: dv.getInt32(o + 16)
      };
      e.off = e.dsize <= 4 ? o + 20 : dv.getInt32(o + 20);
      if (e.dsize < 0 || e.off < 0 || e.off + e.dsize > size) continue;   // skip an entry that points outside the file
      tags[name + e.num] = e;
    }

    function chars(e) { var s = ""; for (var k = 0; k < e.dsize; k++) s += String.fromCharCode(u8[e.off + k]); return s; }
    function bytes(e) { return Array.prototype.slice.call(u8, e.off, e.off + e.dsize); }
    function shorts(e) {
      var n = Math.floor(e.dsize / 2), a = new Int16Array(n);
      for (var k = 0; k < n; k++) a[k] = dv.getInt16(e.off + 2 * k);
      return a;
    }
    function text(e) {
      if (!e) return "";
      if (e.type === 18) { var len = u8[e.off]; var s = ""; for (var k = 1; k <= len && k < e.dsize; k++) s += String.fromCharCode(u8[e.off + k]); return s; }
      return chars(e).replace(/\0+$/, "");
    }

    var pb = tags.PBAS2 || tags.PBAS1;
    if (!pb) fail("nobases");
    var seq = chars(pb).toUpperCase().replace(/[^ACGTRYKMSWBDHVN]/g, "N");
    var pc = tags.PCON2 || tags.PCON1;
    var qual = pc ? bytes(pc).map(function (q) { return q > 127 ? 0 : q; }) : null;
    var pl = tags.PLOC2 || tags.PLOC1;
    var ploc = pl ? Array.prototype.slice.call(shorts(pl)) : null;
    var order = tags.FWO_1 ? chars(tags.FWO_1).toUpperCase().slice(0, 4) : "GATC";
    if (!/^[ACGT]{4}$/.test(order)) order = "GATC";
    var trace = {}, ok = true;
    for (var c = 0; c < 4; c++) {
      var d = tags["DATA" + (9 + c)] || tags["DATA" + (1 + c)];
      if (!d) { ok = false; break; }
      trace[order[c]] = shorts(d);
    }
    if (!ok) trace = null;

    var n = seq.length;
    if (!n) fail("nobases");
    if (qual && qual.length !== n) qual = qual.length > n ? qual.slice(0, n) : null;
    if (ploc && ploc.length !== n) ploc = ploc.length > n ? ploc.slice(0, n) : null;
    if (!qual) { qual = []; for (var q = 0; q < n; q++) qual.push(seq[q] === "N" ? 0 : 20); }
    var len = trace ? trace.A.length : 0;
    if (ploc && trace) ploc = ploc.map(function (p) { return Math.max(0, Math.min(len - 1, p)); });
    if (!ploc || !trace) { trace = null; ploc = null; }

    return {
      name: text(tags.SMPL1) || "",
      seq: seq, qual: qual, ploc: ploc, trace: trace, order: order,
      machine: text(tags.MODL1) || text(tags.MCHN1) || ""
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = A;
  if (root) root.LMAB = A;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
