// labmate.tools — 12.1 Microbial Growth Curve Analyzer: reading kinetic plate-reader exports (time × well).
// window.LMKR in the browser, require() in Node (text only there: .xlsx needs DOMParser + DecompressionStream).
// Layouts read:
//   wide   time down the rows, one column per well        (BioTek Gen5, SoftMax Pro "time format", Tecan rotated, plain CSV)
//   tall   one row per well, one column per time point    (Tecan i-control / Spark, BMG MARS tables)
//   blocks one 8×12 (16×24) block per time point          (SoftMax Pro "plate format")
//   long   one row per reading: well, time, value          (tidy CSV, gcplyr/QurvE output, SkanIt lists)
(function (root) {
  "use strict";
  var K = {};
  var G = root && root.LMG ? root.LMG : (typeof require === "function" ? require("../../assets/grid-core.js") : null);
  var E = root && root.LME ? root.LME : null; // elisa-core (xlsx + instrument names), browser only

  K.ROWS = "ABCDEFGHIJKLMNOP".split("");

  // "A1", "A01", "a 1", "A-1" → {r, c, name}; rows A–P, columns 1–24
  K.parseWell = function (s) {
    var m = /^\s*([A-Pa-p])\s*[-_ ]?0?([1-9]|1\d|2[0-4])\s*$/.exec(String(s == null ? "" : s));
    if (!m) return null;
    var r = m[1].toUpperCase().charCodeAt(0) - 65, c = +m[2] - 1;
    return { r: r, c: c, name: K.ROWS[r] + (c + 1) };
  };
  K.wellOrder = function (a, b) { var p = K.parseWell(a), q = K.parseWell(b); return p.r - q.r || p.c - q.c; };

  // a cell → number, {sat:true} for overflow marks, or null
  var SAT = /^(ovrflw|overflow|over|ovfl|sat|saturated|range\?|\*+|>\s*[\d.,]+|\+?inf(inity)?|high|out of range|oor\s*>)$/i;
  K.val = function (s) {
    s = String(s == null ? "" : s).trim();
    if (!s) return null;
    if (SAT.test(s) || /^#+$/.test(s) || /^\?{3,}$/.test(s)) return { sat: true };
    return G.num(s);
  };
  function isNum(s) { return typeof K.val(s) === "number"; }
  function isVal(s) { var v = K.val(s); return typeof v === "number" || !!(v && v.sat); }

  // ------------------------------------------------------------------ time
  // unit hinted by a header: "Time [s]", "time (min)", "Zeit [h]", "时间(分钟)"
  K.headerUnit = function (h) {
    h = String(h || "");
    if (/\[\s*s\s*\]|\(\s*s\s*\)|\bsec(onds?)?\b|\(sec\)|秒/i.test(h)) return "s";
    if (/\[\s*min\s*\]|\(\s*min\s*\)|\bmin(utes?)?\b|分钟/i.test(h)) return "min";
    if (/\[\s*h\s*\]|\(\s*h\s*\)|\bhours?\b|\bhrs?\b|小时/i.test(h)) return "h";
    if (/\bdays?\b|\[\s*d\s*\]/i.test(h)) return "d";
    return "";
  };
  var UNIT_H = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24 };
  // one cell → {h: hours, kind: "clock"|"words"|"num"} or null. Plain numbers keep kind "num" (unit decided per column).
  K.parseTime = function (cell) {
    var s = String(cell == null ? "" : cell).trim();
    if (!s) return null;
    // 0 h 10 min / 1 h / 10 min / 600 s / 1.5 h / 10 分钟 (also inside a longer header: "Raw Data (600) 3: 0 h 20 min")
    var re = /(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hours?|小时|min|mins|minutes?|分钟|分|s|sec|secs|seconds?|秒)(?![a-z])/gi, m, tot = 0, hit = false;
    while ((m = re.exec(s))) {
      var v = parseFloat(m[1].replace(",", ".")), u = m[2].toLowerCase();
      tot += /^(h|hr|hrs|hour|hours|小时)$/.test(u) ? v : /^(min|mins|minute|minutes|分钟|分)$/.test(u) ? v / 60 : v / 3600;
      hit = true;
    }
    if (hit) return { h: tot, kind: "words" };
    // [d.]hh:mm[:ss[.fff]] — Gen5 writes 25:10:00 past a day, some exports 1.01:10:00
    m = /(?:^|[^\d:.])(?:(\d+)\.)?(\d{1,3}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?(?![\d:])/.exec(" " + s);
    if (m) return { h: (m[1] ? +m[1] * 24 : 0) + +m[2] + +m[3] / 60 + (m[4] ? parseFloat(m[4].replace(",", ".")) / 3600 : 0), kind: "clock" };
    var n = G.num(s);
    if (n != null) return { h: n, kind: "num" };
    return null;
  };
  // plain numbers of one time column → hours. xlsx: Excel stores clock times as fractions of a day.
  // Returns {mult, unit, guessed}
  K.numUnit = function (vals, header, fromXlsx) {
    var u = K.headerUnit(header);
    if (u) return { mult: UNIT_H[u], unit: u, guessed: false };
    var v = vals.filter(function (x) { return x != null && isFinite(x); });
    if (!v.length) return { mult: 1, unit: "h", guessed: true };
    var mx = Math.max.apply(null, v), steps = [];
    for (var i = 1; i < v.length; i++) steps.push(v[i] - v[i - 1]);
    steps.sort(function (a, b) { return a - b; });
    var st = steps.length ? steps[steps.length >> 1] : 0;
    if (fromXlsx && mx < 5 && st > 0 && st < 0.05) return { mult: 24, unit: "d", guessed: false };
    if (mx > 500) return { mult: 1 / 3600, unit: "s", guessed: true };
    if (mx > 72) return { mult: 1 / 60, unit: "min", guessed: true };
    return { mult: 1, unit: "h", guessed: true };
  };
  // a list of cells → hours[] (null where a cell isn't a time), with the unit used
  K.timeList = function (cells, header, fromXlsx) {
    var p = cells.map(K.parseTime);
    var nums = p.filter(function (q) { return q && q.kind === "num"; }).length;
    var other = p.filter(function (q) { return q && q.kind !== "num"; }).length;
    if (other >= nums) return { t: p.map(function (q) { return q && q.kind !== "num" ? q.h : null; }), unit: "h", guessed: false, kind: "text" };
    var nu = K.numUnit(p.map(function (q) { return q && q.kind === "num" ? q.h : null; }), header, fromXlsx);
    return { t: p.map(function (q) { return q && q.kind === "num" ? q.h * nu.mult : null; }), unit: nu.unit, guessed: nu.guessed, kind: "num" };
  };
  function increasing(ts, minN) {
    var v = ts.filter(function (x) { return x != null; });
    if (v.length < (minN || 3)) return false;
    var up = 0;
    for (var i = 1; i < v.length; i++) if (v[i] > v[i - 1]) up++;
    return up >= 0.9 * (v.length - 1);
  }

  // ------------------------------------------------------------------ helpers
  function cell(grid, r, c) { var row = grid[r]; return row && row[c] != null ? String(row[c]).trim() : ""; }
  function rowText(grid, r) { return (grid[r] || []).join(" ").replace(/\s+/g, " ").trim(); }
  // the read's name in the rows above a table; skips cycle / time / temperature rows; tidies SoftMax "Plate:" lines
  function labelAbove(grid, r, maxUp) {
    for (var u = r - 1; u >= Math.max(0, r - (maxUp || 3)); u--) {
      var t = rowText(grid, u);
      if (!t || /^(cycle|time|temp)/i.test(t)) continue;
      var m = /^Plate:\s*(\S+)(?:.*?\b(Absorbance|Fluorescence|Luminescence)\b)?/.exec(t);
      if (m) { var wl = wavelength(t.replace(/^Plate:\s*\S+\s+[\d.]+/, "")); return m[1] + (m[2] ? " · " + m[2] : "") + (wl ? " " + wl + " nm" : ""); }
      return t.slice(0, 80);
    }
    return "";
  }
  function newTable(fmt, label) { return { format: fmt, label: label || "", t: [], temp: null, wells: {}, sat: {}, unit: "h", guessed: false }; }
  function finish(tb) {
    // drop time points where no well has a value; sort by time
    var keys = Object.keys(tb.wells);
    var idx = [];
    for (var i = 0; i < tb.t.length; i++) {
      if (tb.t[i] == null || !isFinite(tb.t[i])) continue;
      if (keys.some(function (w) { return tb.wells[w][i] != null || tb.sat[w][i]; })) idx.push(i);
    }
    idx.sort(function (a, b) { return tb.t[a] - tb.t[b]; });
    var pick = function (arr) { return idx.map(function (i) { return arr[i]; }); };
    tb.t = pick(tb.t);
    if (tb.temp) tb.temp = pick(tb.temp);
    keys.forEach(function (w) { tb.wells[w] = pick(tb.wells[w]); tb.sat[w] = pick(tb.sat[w]).map(Boolean); });
    // wells with no values at all are dropped
    keys.forEach(function (w) { if (!tb.wells[w].some(function (v) { return v != null; }) && !tb.sat[w].some(Boolean)) { delete tb.wells[w]; delete tb.sat[w]; } });
    var ws = Object.keys(tb.wells);
    tb.plate = ws.some(function (w) { var p = K.parseWell(w); return p.r > 7 || p.c > 11; }) ? 384 : 96;
    tb.n = tb.t.length;
    var st = [];
    for (var k = 1; k < tb.t.length; k++) st.push(tb.t[k] - tb.t[k - 1]);
    st.sort(function (a, b) { return a - b; });
    tb.intervalMin = st.length ? st[st.length >> 1] * 60 : null;
    tb.dupTimes = st.filter(function (d) { return d <= 0; }).length;
    tb.wavelength = wavelength(tb.label);
    return tb;
  }
  function wavelength(label) {
    var m = /(?:^|[^\d])([3-9]\d{2})(?:\s*nm)?(?:[^\d]|$)/.exec(String(label || ""));
    return m ? +m[1] : null;
  }
  K.wavelength = wavelength;
  function put(tb, w, i, s) {
    if (!tb.wells[w]) { tb.wells[w] = []; tb.sat[w] = []; }
    var v = K.val(s);
    tb.wells[w][i] = typeof v === "number" ? v : null;
    tb.sat[w][i] = !!(v && v.sat);
  }
  function pad(tb) {
    Object.keys(tb.wells).forEach(function (w) {
      for (var i = 0; i < tb.t.length; i++) { if (tb.wells[w][i] === undefined) tb.wells[w][i] = null; if (tb.sat[w][i] === undefined) tb.sat[w][i] = false; }
    });
  }

  // ------------------------------------------------------------------ 1. wide: time down, wells across
  function findWide(grid, fromXlsx) {
    var out = [];
    for (var r = 0; r < grid.length; r++) {
      var row = grid[r] || [], wcols = [];
      for (var c = 0; c < row.length; c++) if (K.parseWell(row[c])) wcols.push(c);
      if (wcols.length < 4) continue;
      var first = wcols[0];
      // time column: a "time" header left of the first well, else the left-most column whose cells below are times
      var tc = -1, tempc = -1;
      for (c = 0; c < first; c++) {
        var h = cell(grid, r, c);
        if (/^(time|zeit|temps|tiempo|时间|cycle time|kinetic time)/i.test(h) || /^time\s*[\[(]/i.test(h)) tc = c;
        if (/^(t°|temp|temperature|温度)/i.test(h) || /T°/.test(h)) tempc = c;
      }
      if (tc < 0) {
        for (c = 0; c < first; c++) {
          var probe = [];
          for (var k = r + 1; k < Math.min(grid.length, r + 8); k++) probe.push(cell(grid, k, c));
          var tl = K.timeList(probe, "", fromXlsx);
          if (tl.t.filter(function (x) { return x != null; }).length >= 3 && increasing(tl.t)) { tc = c; break; }
        }
      }
      if (tc < 0) continue;
      // read rows until the time cell is empty or not a time
      var cells = [], rows = [];
      for (k = r + 1; k < grid.length; k++) {
        var tcell = cell(grid, k, tc);
        if (!tcell || !K.parseTime(tcell)) break;
        if (!wcols.some(function (wc) { return isVal(cell(grid, k, wc)); })) break;
        cells.push(tcell); rows.push(k);
      }
      if (rows.length < 3) continue;
      var tl2 = K.timeList(cells, cell(grid, r, tc), fromXlsx);
      if (!increasing(tl2.t)) continue;
      var lab = labelAbove(grid, r, 3);
      if (!lab && tempc >= 0) lab = cell(grid, r, tempc).replace(/^T°\s*/, "");
      var tb = newTable("wide", lab);
      tb.t = tl2.t; tb.unit = tl2.unit; tb.guessed = tl2.guessed;
      if (tempc >= 0) tb.temp = rows.map(function (k2) { return G.num(cell(grid, k2, tempc)); });
      wcols.forEach(function (wc) {
        var w = K.parseWell(row[wc]).name;
        if (tb.wells[w]) return; // a repeated well header: keep the first
        rows.forEach(function (k2, i) { put(tb, w, i, cell(grid, k2, wc)); });
      });
      pad(tb);
      out.push({ tb: tb, r0: r, r1: rows[rows.length - 1] });
      r = rows[rows.length - 1];
    }
    return out.map(function (o) { return o.tb; });
  }

  // ------------------------------------------------------------------ 2. tall: one row per well, time across
  function findTall(grid, fromXlsx) {
    var out = [];
    // well column(s): a column with ≥ 4 well names, or "Well Row" letters + "Well Col" numbers side by side
    var width = 0;
    for (var r = 0; r < grid.length; r++) width = Math.max(width, (grid[r] || []).length);
    var r0 = 0;
    while (r0 < grid.length) {
      var best = null;
      for (var c = 0; c < Math.min(width, 6); c++) {
        // a run of rows with well names in column c (split: letter in c, number in c+1)
        for (var split = 0; split < 2; split++) {
          var start = -1, n = 0;
          for (r = r0; r < grid.length; r++) {
            var nm = split ? (/^[A-Pa-p]$/.test(cell(grid, r, c)) && /^0?\d{1,2}$/.test(cell(grid, r, c + 1)) ? cell(grid, r, c) + cell(grid, r, c + 1) : "") : cell(grid, r, c);
            if (K.parseWell(nm) && (grid[r] || []).slice(c + 1 + split).some(isVal)) { if (start < 0) start = r; n++; }
            else if (start >= 0) break;
          }
          if (n >= 4 && (!best || start < best.start || (start === best.start && n > best.n))) best = { c: c, start: start, n: n, split: split };
        }
      }
      if (!best) break;
      var rows = [];
      for (r = best.start; r < best.start + best.n; r++) rows.push(r);
      var vc0 = best.c + 1 + best.split;
      // the time row: above the first well row, a row whose cells over the value columns are increasing times
      var tRow = -1, tempRow = -1, cycRow = -1, tl = null;
      for (var u = best.start - 1; u >= Math.max(0, best.start - 8); u--) {
        var lab = (grid[u] || []).slice(0, vc0 + 1).join(" ");
        if (/temp/i.test(lab) && tempRow < 0) { tempRow = u; continue; }
        if (/cycle/i.test(lab) && !/time/i.test(lab) && cycRow < 0) { cycRow = u; continue; }
        var cs = [], cols = [];
        for (c = vc0; c < width; c++) { var s = cell(grid, u, c); if (s) { cs.push(s); cols.push(c); } }
        if (cs.length < 3) continue;
        var hdr = (grid[u] || []).slice(0, vc0).join(" ");
        var t = K.timeList(cs, hdr, fromXlsx);
        // plain integers 1, 2, 3 … without a time word are cycle numbers
        if (t.kind === "num" && !K.headerUnit(hdr) && !/time|zeit|时间/i.test(hdr) && cs.every(function (x) { return /^\d+$/.test(x); })) { if (cycRow < 0) cycRow = u; continue; }
        if (t.t.filter(function (x) { return x != null; }).length >= 3 && increasing(t.t)) { tRow = u; tl = { t: t, cols: cols }; break; }
      }
      if (tRow < 0) { r0 = best.start + best.n; if (cycRow < 0) continue; }
      var tb;
      if (tRow >= 0) {
        var lab2 = labelAbove(grid, Math.min(tRow, cycRow >= 0 ? cycRow : tRow), 3);
        tb = newTable("tall", lab2);
        var keep = [];
        tl.t.t.forEach(function (h, i) { if (h != null) keep.push({ h: h, c: tl.cols[i] }); });
        tb.t = keep.map(function (q) { return q.h; }); tb.unit = tl.t.unit; tb.guessed = tl.t.guessed;
        if (tempRow >= 0) tb.temp = keep.map(function (q) { return G.num(cell(grid, tempRow, q.c)); });
        rows.forEach(function (rr) {
          var w = K.parseWell(best.split ? cell(grid, rr, best.c) + cell(grid, rr, best.c + 1) : cell(grid, rr, best.c)).name;
          if (tb.wells[w]) return;
          keep.forEach(function (q, i) { put(tb, w, i, cell(grid, rr, q.c)); });
        });
      } else {
        // only cycle numbers: times come from the interval the user gives
        tb = newTable("tall", labelAbove(grid, cycRow, 3));
        var cc = [];
        for (c = vc0; c < width; c++) if (/^\d+$/.test(cell(grid, cycRow, c))) cc.push(c);
        tb.t = cc.map(function (c2) { return +cell(grid, cycRow, c2) - 1; }); tb.unit = "cycle"; tb.guessed = true; tb.cycles = true;
        rows.forEach(function (rr) {
          var w = K.parseWell(best.split ? cell(grid, rr, best.c) + cell(grid, rr, best.c + 1) : cell(grid, rr, best.c)).name;
          if (tb.wells[w]) return;
          cc.forEach(function (c2, i) { put(tb, w, i, cell(grid, rr, c2)); });
        });
      }
      pad(tb);
      out.push(tb);
      r0 = best.start + best.n;
    }
    return out;
  }

  // ------------------------------------------------------------------ 3. blocks: one plate block per time point (SoftMax Pro plate format)
  function findBlocks(grid) {
    var out = [];
    for (var r = 0; r < grid.length; r++) {
      var row = grid[r] || [], c0 = -1, nc = 0;
      // header "1 2 3 … 12" (or … 24)
      for (var c = 0; c < row.length; c++) {
        if (cell(grid, r, c) === "1") {
          var k = 1;
          while (cell(grid, r, c + k) === String(k + 1)) k++;
          if (k === 12 || k === 24) { c0 = c; nc = k; break; }
        }
      }
      if (c0 < 0) continue;
      var nr = nc === 24 ? 16 : 8, blocks = [], k2 = r + 1, label = labelAbove(grid, r, 2);
      var tempCol = -1;
      for (c = 0; c < c0; c++) if (/temp/i.test(cell(grid, r, c))) tempCol = c;
      while (k2 + nr - 1 < grid.length + 1) {
        // a block: first row has a time in a column left of c0, then nr rows of values
        var tcell = null;
        for (c = 0; c < c0; c++) { var p = K.parseTime(cell(grid, k2, c)); if (p && c !== tempCol) { tcell = cell(grid, k2, c); break; } }
        var okRows = 0;
        for (var i = 0; i < nr; i++) if ((grid[k2 + i] || []).slice(c0, c0 + nc).filter(isVal).length >= nc / 2) okRows++;
        if (!tcell || okRows < nr) break;
        blocks.push({ r: k2, t: tcell, temp: tempCol >= 0 ? G.num(cell(grid, k2, tempCol)) : null });
        k2 += nr;
        while (k2 < grid.length && !rowText(grid, k2)) k2++;
      }
      if (blocks.length < 3) continue;
      var tl = K.timeList(blocks.map(function (b) { return b.t; }), "", false);
      if (!increasing(tl.t)) continue;
      var tb = newTable("blocks", label);
      tb.t = tl.t; tb.unit = tl.unit; tb.guessed = tl.guessed;
      if (tempCol >= 0) tb.temp = blocks.map(function (b) { return b.temp; });
      blocks.forEach(function (b, bi) {
        for (var i = 0; i < nr; i++) for (var j = 0; j < nc; j++) put(tb, K.ROWS[i] + (j + 1), bi, cell(grid, b.r + i, c0 + j));
      });
      pad(tb);
      out.push(tb);
      r = k2 - 1;
    }
    return out;
  }

  // ------------------------------------------------------------------ 4. long: well, time, value per row
  function findLong(grid, fromXlsx) {
    var width = 0;
    for (var r = 0; r < Math.min(grid.length, 400); r++) width = Math.max(width, (grid[r] || []).length);
    // header row: has a well-ish header and a time-ish header
    for (r = 0; r < Math.min(grid.length, 60); r++) {
      var wc = -1, tc = -1, vc = -1;
      for (var c = 0; c < width; c++) {
        var h = cell(grid, r, c);
        if (wc < 0 && /^(well|well id|well name|孔|孔号|position)$/i.test(h)) wc = c;
        else if (tc < 0 && /^(time|zeit|时间|t)\b|^time\s*[\[(]/i.test(h)) tc = c;
        else if (vc < 0 && /^(od|od\d{3}|od ?\d{3}|abs|absorbance|value|signal|measurement|reading|raw|吸光度|读数)/i.test(h)) vc = c;
      }
      if (wc < 0 || tc < 0) continue;
      if (vc < 0) for (c = 0; c < width; c++) if (c !== wc && c !== tc && isNum(cell(grid, r + 1, c))) { vc = c; break; }
      if (vc < 0) continue;
      var recs = [], times = [];
      for (var k = r + 1; k < grid.length; k++) {
        var p = K.parseWell(cell(grid, k, wc));
        if (!p) { if (rowText(grid, k)) continue; else if (recs.length) break; else continue; }
        recs.push({ w: p.name, t: cell(grid, k, tc), v: cell(grid, k, vc) });
        times.push(cell(grid, k, tc));
      }
      if (recs.length < 8) continue;
      var tl = K.timeList(times, cell(grid, r, tc), fromXlsx);
      var uniq = {};
      tl.t.forEach(function (h) { if (h != null) uniq[h.toFixed(6)] = h; });
      var ts = Object.keys(uniq).map(function (q) { return uniq[q]; }).sort(function (a, b) { return a - b; });
      if (ts.length < 3) continue;
      var pos = {};
      ts.forEach(function (h, i) { pos[h.toFixed(6)] = i; });
      var tb = newTable("long", cell(grid, r, vc));
      tb.t = ts; tb.unit = tl.unit; tb.guessed = tl.guessed;
      recs.forEach(function (q, i) { var h = tl.t[i]; if (h == null) return; put(tb, q.w, pos[h.toFixed(6)], q.v); });
      pad(tb);
      return [tb];
    }
    return [];
  }

  // ------------------------------------------------------------------ all tables in a grid
  K.findTables = function (grid, fromXlsx) {
    var all = [].concat(findWide(grid, fromXlsx), findBlocks(grid), findTall(grid, fromXlsx), findLong(grid, fromXlsx)).map(finish)
      .filter(function (tb) { return tb.n >= 3 && Object.keys(tb.wells).length >= 1; });
    // Gen5 splits a 384-well read into several tables with the same name and times: join them
    var merged = [];
    all.forEach(function (tb) {
      var m = merged.filter(function (o) { return o.format === tb.format && o.label === tb.label && o.n === tb.n && o.t.every(function (h, i) { return Math.abs(h - tb.t[i]) < 1e-6; }) && !Object.keys(tb.wells).some(function (w) { return o.wells[w]; }); })[0];
      if (m) { Object.keys(tb.wells).forEach(function (w) { m.wells[w] = tb.wells[w]; m.sat[w] = tb.sat[w]; }); if (Object.keys(m.wells).some(function (w) { var p = K.parseWell(w); return p.r > 7 || p.c > 11; })) m.plate = 384; }
      else merged.push(tb);
    });
    merged.forEach(function (tb, i) { tb.nWells = Object.keys(tb.wells).length; if (!tb.label) tb.label = "Table " + (i + 1); });
    return merged;
  };

  // the table to use first: an OD read (600/595/620/630 nm, "OD"), most wells, most points; never a "Blank …" or derived read
  K.pickDefault = function (tables) {
    var score = function (tb) {
      var s = tb.nWells * 1000 + tb.n;
      if (/^(blank|corrected|delta|calc|ratio|mean|fit)/i.test(tb.label.replace(/^read \d+:\s*/i, ""))) s -= 1e7;
      var wl = tb.wavelength;
      if ((wl && wl >= 540 && wl <= 700) || /\bod\b|od ?6|abs/i.test(tb.label)) s += 1e6;
      if (/gfp|rfp|fluor|lum|ex\b|em\b|\bex ?\d|\bem ?\d/i.test(tb.label)) s -= 5e5;
      return s;
    };
    var best = 0;
    tables.forEach(function (tb, i) { if (score(tb) > score(tables[best])) best = i; });
    return best;
  };

  // which reader wrote it (adds kinetic hints to the ELISA list)
  K.instrument = function (grid, sheetNames) {
    var head = grid.slice(0, 120).map(function (r) { return (r || []).join(" "); }).join("\n") + "\n" + (sheetNames || []).join(" ");
    if (/Cycle Nr\.|Tecan|i-?control|Spark ?Control|Magellan|Infinite/i.test(head)) return "Tecan (i-control / SparkControl)";
    if (/Gen5|Gen6|Synergy|Epoch|Cytation|BioTek|LogPhase/i.test(head)) return "BioTek Gen5";
    if (/##BLOCKS|SoftMax|SpectraMax|PlateFormat|TimeFormat/i.test(head)) return "Molecular Devices SoftMax Pro";
    if (/MARS|BMG|CLARIOstar|FLUOstar|POLARstar|SPECTROstar|PHERAstar|Raw Data \(/i.test(head)) return "BMG LABTECH (MARS)";
    if (E && E.instrument) return E.instrument(grid, sheetNames);
    return "";
  };

  // MARS "Content" column, Gen5 sample names etc. → a layout hint {A1: "Sample X1" …} (only when found)
  K.contentHints = function (grid) {
    for (var r = 0; r < Math.min(grid.length, 200); r++) {
      for (var c = 0; c < 8; c++) {
        if (!/^content$/i.test(cell(grid, r, c))) continue;
        var out = {}, n = 0;
        // well column(s) to the left
        for (var k = r + 1; k < grid.length; k++) {
          var w = null;
          for (var c2 = 0; c2 < c; c2++) {
            w = K.parseWell(cell(grid, k, c2)) || (c2 + 1 < c ? K.parseWell(cell(grid, k, c2) + cell(grid, k, c2 + 1)) : null);
            if (w) break;
          }
          if (!w) { if (n) break; continue; }
          var v = cell(grid, k, c);
          if (v) { out[w.name] = v; n++; }
        }
        if (n >= 4) return out;
      }
    }
    return null;
  };

  // ------------------------------------------------------------------ files
  K.readText = function (text) {
    var grid = G.textGrid(text);
    return { tables: K.findTables(grid, false), instrument: K.instrument(grid), format: "text", hints: K.contentHints(grid), sheets: [{ name: "", grid: grid.slice(0, 80) }] };
  };
  K.readAny = function (name, buf) {
    var u = new Uint8Array(buf);
    var isZip = u[0] === 0x50 && u[1] === 0x4B;
    if (/\.json$/i.test(name) || (!isZip && /^\s*\{/.test(G.decode(u.subarray(0, 200))))) {
      return Promise.resolve({ record: JSON.parse(G.decode(u)) });
    }
    if (isZip) {
      if (!E) return Promise.reject(new Error("zip"));
      return E.unzip(buf).then(function (files) {
        if (!files["xl/workbook.xml"]) throw new Error("zipother");
        return E.readXlsx(files).then(function (sheets) {
          var tables = [], inst = "", hints = null;
          sheets.forEach(function (s) {
            K.findTables(s.grid, true).forEach(function (tb) { if (sheets.length > 1) tb.label = s.name + " · " + tb.label; tables.push(tb); });
            inst = inst || K.instrument(s.grid, [s.name]);
            hints = hints || K.contentHints(s.grid);
          });
          return { tables: tables, instrument: inst, format: "xlsx", hints: hints, sheets: sheets.map(function (s) { return { name: s.name, grid: s.grid.slice(0, 80) }; }) };
        });
      });
    }
    if (u[0] === 0xD0 && u[1] === 0xCF) return Promise.reject(new Error("xls"));
    return Promise.resolve(K.readText(G.decode(u)));
  };

  if (typeof module !== "undefined" && module.exports) module.exports = K;
  if (root) root.LMKR = K;
})(typeof window !== "undefined" ? window : null);
