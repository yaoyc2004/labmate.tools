/* labmate.tools · TIFF reader shared by the imaging tools (window.LMTIFF).
   Same baseline reader as the Scale Bar Maker (8.1): strips, 1/8/16/32-bit, grey / RGB / palette,
   uncompressed, LZW, PackBits, Deflate; first page. decode(arrayBuffer, 'minmax'|'full') →
   Promise<{w, h, rgba, bits, kind, pages, cal:{umpp,label}|null, ...}>. */
(function (root) {
  'use strict';
  function ok(v) { return typeof v === 'number' && isFinite(v) && v > 0; }
  function userError(msg) { var e = new Error(msg); e.user = true; return e; }
  function trim0(s) { return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s; }
  function sig(v, n) {
    if (!isFinite(v)) return '—';
    if (v === 0) return '0';
    var d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(v))));
    return trim0(v.toFixed(Math.min(d, 10)));
  }
  var TSIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };

  function tiffInfo(buf) {
    if (buf.byteLength < 8) throw userError('This file is too short to be a TIFF.');
    var dv = new DataView(buf);
    var bo = dv.getUint16(0, false);
    var le = bo === 0x4949;
    if (!le && bo !== 0x4D4D) throw userError('This file is not a TIFF.');
    var magic = dv.getUint16(2, le);
    if (magic === 43) throw userError('BigTIFF files are not supported. In Fiji, save as a normal TIFF or export PNG.');
    if (magic !== 42) throw userError('This file is not a TIFF.');
    var len = buf.byteLength;
    function u16(o) { return dv.getUint16(o, le); }
    function u32(o) { return dv.getUint32(o, le); }
    function val(type, o) {
      switch (type) {
        case 1: case 7: return dv.getUint8(o);
        case 6: return dv.getInt8(o);
        case 3: return dv.getUint16(o, le);
        case 8: return dv.getInt16(o, le);
        case 4: case 13: return dv.getUint32(o, le);
        case 9: return dv.getInt32(o, le);
        case 5: { var d = dv.getUint32(o + 4, le); return d ? dv.getUint32(o, le) / d : 0; }
        case 10: { var d2 = dv.getInt32(o + 4, le); return d2 ? dv.getInt32(o, le) / d2 : 0; }
        case 11: return dv.getFloat32(o, le);
        case 12: return dv.getFloat64(o, le);
      }
      return 0;
    }
    function readIFD(off) {
      if (off + 2 > len) throw userError('This TIFF file is damaged.');
      var n = u16(off), tags = {};
      for (var i = 0; i < n; i++) {
        var e = off + 2 + i * 12;
        if (e + 12 > len) break;
        var tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), sz = TSIZE[type] || 1, total = sz * cnt;
        var vo = total <= 4 ? e + 8 : u32(e + 8);
        if (vo + total > len || cnt > 5e7) continue;
        if (type === 2) {
          var b = new Uint8Array(buf, vo, cnt), s;
          try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); }
          catch (x) { s = ''; for (var k = 0; k < b.length; k++) s += String.fromCharCode(b[k]); }
          tags[tag] = s.replace(/\0+$/, '');
        } else {
          var arr = new Array(cnt);
          for (var j = 0; j < cnt; j++) arr[j] = val(type, vo + j * sz);
          tags[tag] = arr;
        }
      }
      var nx = off + 2 + n * 12;
      return { tags: tags, next: nx + 4 <= len ? u32(nx) : 0 };
    }
    var first = readIFD(u32(4));
    var pages = 1, off = first.next, seen = {};
    while (off && off + 2 <= len && pages < 100000 && !seen[off]) {
      seen[off] = 1;
      var n = u16(off);
      if (off + 6 + n * 12 > len) break;
      off = u32(off + 2 + n * 12);
      pages++;
    }
    return { dv: dv, le: le, tags: first.tags, pages: pages };
  }

  function packbits(src, outLen) {
    var out = new Uint8Array(outLen), i = 0, o = 0;
    while (i < src.length && o < outLen) {
      var n = src[i++];
      if (n > 127) n -= 256;
      if (n >= 0) { for (var k = 0; k <= n && o < outLen && i < src.length; k++) out[o++] = src[i++]; }
      else if (n !== -128) { var v = src[i++]; for (var r = 0; r < 1 - n && o < outLen; r++) out[o++] = v; }
    }
    return out;
  }

  function lzw(src, outLen) {
    var out = new Uint8Array(outLen), o = 0;
    var dict = new Array(4096), dlen = 258, width = 9, bit = 0, bits = src.length * 8, old = null;
    for (var i = 0; i < 256; i++) dict[i] = new Uint8Array([i]);
    function read() {
      if (bit + width > bits) return 257;
      var b = bit >> 3, s = bit & 7;
      var v = ((src[b] << 16) | ((src[b + 1] || 0) << 8) | (src[b + 2] || 0)) >>> 0;
      bit += width;
      return (v >>> (24 - s - width)) & ((1 << width) - 1);
    }
    function put(e) { var n = Math.min(e.length, outLen - o); if (n > 0) { out.set(n === e.length ? e : e.subarray(0, n), o); o += n; } }
    function join(a, c) { var r = new Uint8Array(a.length + 1); r.set(a); r[a.length] = c; return r; }
    while (o < outLen) {
      var code = read();
      if (code === 257) break;
      if (code === 256) {
        dlen = 258; width = 9;
        code = read();
        if (code === 257) break;
        if (code > 255) break;
        put(dict[code]); old = dict[code];
        continue;
      }
      var entry;
      if (code < dlen) {
        entry = dict[code];
        if (old && dlen < 4096) dict[dlen++] = join(old, entry[0]);
      } else if (old) {
        entry = join(old, old[0]);
        if (dlen < 4096) dict[dlen++] = entry;
      } else break;
      put(entry);
      old = entry;
      if (dlen + 1 >= (1 << width) && width < 12) width++;
    }
    return out;
  }

  function inflate(src) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(userError('This browser can’t read Deflate-compressed TIFFs. Try a current Chrome, Edge, Firefox or Safari, or save the TIFF uncompressed.'));
    }
    var stream = new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  function decompress(comp, src, expect) {
    if (comp === 1) return Promise.resolve(src.slice(0, expect));
    if (comp === 32773) return Promise.resolve(packbits(src, expect));
    if (comp === 5) return Promise.resolve(lzw(src, expect));
    if (comp === 8 || comp === 32946) return inflate(src);
    if (comp === 7 || comp === 6) return Promise.reject(userError('JPEG-compressed TIFFs are not supported. Save the image uncompressed or as PNG.'));
    return Promise.reject(userError('This TIFF uses compression type ' + comp + ', which isn’t supported. Save it uncompressed or as PNG.'));
  }

  function unpredict(row, w, spp, bits, le) {
    if (bits === 8) {
      for (var i = spp; i < w * spp; i++) row[i] = (row[i] + row[i - spp]) & 255;
    } else if (bits === 16) {
      var dv = new DataView(row.buffer, row.byteOffset, row.byteLength);
      for (var j = spp; j < w * spp; j++) dv.setUint16(j * 2, (dv.getUint16(j * 2, le) + dv.getUint16((j - spp) * 2, le)) & 0xFFFF, le);
    } else if (bits === 32) {
      var dv3 = new DataView(row.buffer, row.byteOffset, row.byteLength);
      for (var k = spp; k < w * spp; k++) dv3.setUint32(k * 4, (dv3.getUint32(k * 4, le) + dv3.getUint32((k - spp) * 4, le)) >>> 0, le);
    }
  }

  function unitToUm(u) {
    if (!u) return null;
    var s = String(u).trim().replace(/\\u00[bB]5/g, 'µ').toLowerCase();
    if (/^(micron|microns|micrometer|micrometre|micrometers|micrometres|um|µm|μm|µm)$/.test(s)) return 1;
    if (/^(nm|nanometer|nanometre|nanometers|nanometres)$/.test(s)) return 0.001;
    if (/^(mm|millimeter|millimetre|millimeters|millimetres)$/.test(s)) return 1000;
    if (/^(cm|centimeter|centimetre)$/.test(s)) return 10000;
    if (/^(m|meter|metre)$/.test(s)) return 1e6;
    if (/^(inch|inches|in)$/.test(s)) return 25400;
    return null;
  }

  // scale saved in the TIFF: ImageJ/Fiji, OME-TIFF, or a centimetre resolution tag
  function tiffCal(t) {
    var desc = typeof t[270] === 'string' ? t[270] : '';
    var xres = t[282] ? t[282][0] : null, yres = t[283] ? t[283][0] : null;
    var runit = t[296] ? t[296][0] : 2;
    var c = null;
    if (/^ImageJ=/.test(desc)) {
      var m = /(?:^|\n)unit=([^\n\r]+)/.exec(desc);
      var f = m ? unitToUm(m[1]) : null;
      if (f && ok(xres)) c = { umpp: f / xres, label: 'ImageJ / Fiji TIFF', unit: m[1].trim() };
    }
    if (!c && /PhysicalSizeX\s*=\s*"/.test(desc)) {
      var mx = /PhysicalSizeX\s*=\s*"([\d.eE+\-]+)"/.exec(desc);
      var mu = /PhysicalSizeXUnit\s*=\s*"([^"]+)"/.exec(desc);
      var fu = mu ? unitToUm(mu[1]) : 1;
      var v = mx ? parseFloat(mx[1]) : NaN;
      if (fu && ok(v)) c = { umpp: v * fu, label: 'OME-TIFF PhysicalSizeX' };
    }
    if (!c && ok(xres) && runit === 3) {
      var u = 10000 / xres;
      if (u <= 20) c = { umpp: u, label: 'TIFF resolution tag (per cm)' };
    }
    if (!c && ok(xres) && runit === 2) {
      var ui = 25400 / xres;
      if (ui <= 5) c = { umpp: ui, label: 'TIFF resolution tag (per inch)' };
    }
    if (c && ok(xres) && ok(yres) && Math.abs(xres - yres) / xres > 0.001) c.aniso = true;
    return c;
  }

  function decodeTiff(buf, hb) {
    var info = tiffInfo(buf), t = info.tags, le = info.le;
    if (!t[256] || !t[257]) return Promise.reject(userError('This TIFF has no image size.'));
    var w = t[256][0], h = t[257][0];
    if (t[322] || t[324]) return Promise.reject(userError('Tiled TIFFs are not supported. In Fiji use File › Save As › Tiff, or export PNG.'));
    var bits = (t[258] || [1])[0], spp = (t[277] || [1])[0], comp = (t[259] || [1])[0];
    var photo = t[262] ? t[262][0] : 1, planar = (t[284] || [1])[0], pred = (t[317] || [1])[0], sfmt = (t[339] || [1])[0];
    if ([1, 8, 16, 32].indexOf(bits) < 0) return Promise.reject(userError(bits + '-bit TIFFs are not supported.'));
    if (photo > 3) return Promise.reject(userError('This TIFF’s colour type (' + photo + ') isn’t supported. Save it as RGB or greyscale.'));
    if (pred === 3) return Promise.reject(userError('Floating-point predictor TIFFs are not supported. Save without compression.'));
    if (w * h > 268435456) return Promise.reject(userError('This image is too large to open in a browser.'));
    var offs = t[273], cnts = t[279];
    if (!offs) return Promise.reject(userError('This TIFF has no image data.'));
    var rps = Math.min(h, (t[278] || [h])[0] || h);
    var planes = planar === 2 ? spp : 1, pspp = planar === 2 ? 1 : spp;
    var rowBytes = bits === 1 ? Math.ceil(w * pspp / 8) : w * pspp * bits / 8;
    var planeBytes = rowBytes * h;
    var rawB = new Uint8Array(planeBytes * planes);
    var spPlane = Math.ceil(h / rps);
    var chain = Promise.resolve();
    offs.forEach(function (o, i) {
      chain = chain.then(function () {
        var plane = Math.floor(i / spPlane), s = i % spPlane;
        if (plane >= planes) return;
        var rows = Math.min(rps, h - s * rps);
        if (rows <= 0) return;
        var expect = rows * rowBytes;
        var avail = buf.byteLength - o;
        if (avail <= 0) return;
        var src = new Uint8Array(buf, o, Math.min(cnts && cnts[i] ? cnts[i] : expect, avail));
        return decompress(comp, src, expect).then(function (d) {
          if (pred === 2 && bits >= 8) for (var r = 0; r < rows; r++) unpredict(d.subarray(r * rowBytes, (r + 1) * rowBytes), w, pspp, bits, le);
          rawB.set(d.length > expect ? d.subarray(0, expect) : d, plane * planeBytes + s * rps * rowBytes);
        });
      });
    });
    return chain.then(function () {
      var n = w * h * pspp * planes;
      var vals, dv = new DataView(rawB.buffer);
      if (bits === 8) vals = rawB;
      else if (bits === 16) { vals = new Uint16Array(n); for (var i = 0; i < n; i++) vals[i] = dv.getUint16(i * 2, le); }
      else if (bits === 32) {
        vals = sfmt === 3 ? new Float32Array(n) : new Float64Array(n);
        for (var j = 0; j < n; j++) vals[j] = sfmt === 3 ? dv.getFloat32(j * 4, le) : (sfmt === 2 ? dv.getInt32(j * 4, le) : dv.getUint32(j * 4, le));
      } else { // 1-bit: unpack rows
        vals = new Uint8Array(w * h * pspp * planes);
        for (var p = 0; p < planes; p++) for (var y = 0; y < h; y++) for (var x = 0; x < w * pspp; x++) {
          var byte = rawB[p * planeBytes + y * rowBytes + (x >> 3)];
          vals[p * w * h * pspp + y * w * pspp + x] = (byte >> (7 - (x & 7))) & 1;
        }
      }
      var rgb = photo === 2 && spp >= 3;
      var chans = rgb ? 3 : 1;
      function at(px, c) { return planar === 2 ? vals[c * w * h + px] : vals[px * spp + c]; }
      // display range
      var lo = 0, hi = 255, note = '';
      if (bits === 1) { lo = 0; hi = 1; }
      else if (bits > 8 && photo !== 3) {
        if (hb === 'full' && sfmt !== 3) { lo = sfmt === 2 ? -2147483648 : 0; hi = bits === 16 ? 65535 : 4294967295; if (sfmt === 2) hi = 2147483647; note = 'FULL RANGE'; }
        else {
          lo = Infinity; hi = -Infinity;
          for (var q = 0, np = w * h; q < np; q++) for (var cc = 0; cc < chans; cc++) {
            var v = at(q, cc);
            if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; }
          }
          if (!isFinite(lo)) { lo = 0; hi = 1; }
          note = 'MIN–MAX ' + sig(lo, 5) + '–' + sig(hi, 5);
        }
      }
      var span = hi > lo ? hi - lo : 1;
      var rgba = new Uint8ClampedArray(w * h * 4);
      var cmap = t[320], ncol = 1 << bits;
      for (var k = 0, N = w * h; k < N; k++) {
        var o4 = k * 4, r, g, b;
        if (photo === 3 && cmap) {
          var ix = at(k, 0);
          r = cmap[ix] >> 8; g = cmap[ncol + ix] >> 8; b = cmap[2 * ncol + ix] >> 8;
        } else if (rgb) {
          r = (at(k, 0) - lo) / span * 255; g = (at(k, 1) - lo) / span * 255; b = (at(k, 2) - lo) / span * 255;
        } else {
          var gv = (at(k, 0) - lo) / span * 255;
          if (photo === 0) gv = 255 - gv;
          r = g = b = gv;
        }
        rgba[o4] = r; rgba[o4 + 1] = g; rgba[o4 + 2] = b; rgba[o4 + 3] = 255;
      }
      var kind = (photo === 3 ? 'palette' : rgb ? 'RGB' : 'grey') + ' ' + bits + '-bit';
      return { w: w, h: h, rgba: rgba, bits: bits, kind: kind, pages: info.pages, cal: tiffCal(t), rangeNote: bits > 8 && photo !== 3 ? note : '',
        float: sfmt === 3, comp: comp };
    });
  }
  function isTiff(u8) { return u8.length > 3 && ((u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 42) || (u8[0] === 0x4D && u8[1] === 0x4D && u8[3] === 42)); }
  var T = { decode: decodeTiff, info: tiffInfo, cal: tiffCal, isTiff: isTiff };
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
  if (root) root.LMTIFF = T;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : null));
