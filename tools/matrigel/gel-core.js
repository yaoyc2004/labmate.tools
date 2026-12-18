/* labmate.tools — 2.10 Matrigel & BME Calculator: the maths (no DOM). window.LMGel, or require() in Node.
   Units: lot and target concentrations in mg/mL; volumes in µL unless named _mL; areas in cm².
   ALGO labmate-gel-1 */
(function (root) {
  "use strict";
  var G = {};
  G.ALGO = "labmate-gel-1";

  // Gel limits, each with its source (shown on the page).
  G.GEL_MIN = 3;      // Corning Matrigel FAQ (CLS-DL-CC-026): "diluted to a concentration of 3 mg/mL will form a gel"
  G.DOME_FLOOR = 7;   // default softest dome accepted; Corning CLS-AN-873 domes at 7 mg/mL, Bio-Techne: < 8 mg/mL organoids sink
  G.THICK = 13;       // Corning FAQ: "Concentrations over 13.0 mg/mL can be very thick"
  G.CORNING_COA = 25; // hESC-qualified dilution factor: µL of Matrigel per 25 mL of medium (Corning protocol DL-032)

  // id, label, wells per vessel, growth area per well (cm², as 5.1 Cell Seeding), coating volume per well (mL),
  // coating-volume source key, default domes per well, default dome µL, dome-default source key ("" = labmate estimate)
  G.PLATES = [
    { id: "96", label: "96-well plate", wells: 96, area: 0.32, coat: 0.06, coatSrc: "bwh", domes: 1, dome: 10, domeSrc: "" },
    { id: "48", label: "48-well plate", wells: 48, area: 0.95, coat: 0.15, coatSrc: "", domes: 1, dome: 25, domeSrc: "" },
    { id: "24", label: "24-well plate", wells: 24, area: 1.9, coat: 0.5, coatSrc: "csmc", domes: 1, dome: 50, domeSrc: "corning" },
    { id: "12", label: "12-well plate", wells: 12, area: 3.8, coat: 0.5, coatSrc: "csmc", domes: 2, dome: 50, domeSrc: "" },
    { id: "6", label: "6-well plate", wells: 6, area: 9.5, coat: 1, coatSrc: "corning", domes: 4, dome: 50, domeSrc: "" },
    { id: "d35", label: "35 mm dish", wells: 1, area: 9, coat: 1, coatSrc: "", domes: 4, dome: 50, domeSrc: "" },
    { id: "d60", label: "60 mm dish", wells: 1, area: 21, coat: 2, coatSrc: "csmc", domes: 8, dome: 50, domeSrc: "" },
    { id: "d100", label: "100 mm dish", wells: 1, area: 55, coat: 6, coatSrc: "csmc", domes: 0, dome: 0, domeSrc: "" },
    { id: "t25", label: "T25 flask", wells: 1, area: 25, coat: 3, coatSrc: "", domes: 0, dome: 0, domeSrc: "" },
    { id: "t75", label: "T75 flask", wells: 1, area: 75, coat: 6, coatSrc: "csmc", domes: 0, dome: 0, domeSrc: "" },
    { id: "t175", label: "T175 flask", wells: 1, area: 175, coat: 15, coatSrc: "", domes: 0, dome: 0, domeSrc: "" }
  ];
  G.plate = function (id) { for (var i = 0; i < G.PLATES.length; i++) if (G.PLATES[i].id === id) return G.PLATES[i]; return null; };

  var ok = function (x) { return typeof x === "number" && isFinite(x); };
  var pos = function (x) { return ok(x) && x > 0; };

  // Nice aliquot sizes (µL): one run rounded up to one of these.
  G.SIZES = [25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 5000];
  G.nice = function (v) {
    if (!pos(v)) return null;
    for (var i = 0; i < G.SIZES.length; i++) if (v <= G.SIZES[i] + 1e-9) return G.SIZES[i];
    return Math.ceil(v / 1000) * 1000;
  };

  // ---------- 1 · dome recipe ----------
  // o: { lot, target: {mode: "mgml"|"pct"|"prev", value, prevLot, prevPct}, dome, cellMode: "ul"|"count", cellUl, cells, density (cells/mL),
  //      plate, domesPerWell, wells, plates, extra (%), floor, aliquot (µL, optional) }
  G.targetConc = function (lot, t) {
    if (!t) return null;
    if (t.mode === "pct") return pos(lot) && ok(t.value) ? lot * t.value / 100 : null;
    if (t.mode === "prev") return pos(t.prevLot) && ok(t.prevPct) ? t.prevLot * t.prevPct / 100 : null;
    return ok(t.value) ? t.value : null;
  };
  G.dome = function (o) {
    var err = [], warn = [];
    var lot = o.lot, dome = o.dome, extra = ok(o.extra) ? o.extra : 0, floor = pos(o.floor) ? o.floor : G.DOME_FLOOR;
    if (!pos(lot)) err.push({ k: "lot", msg: "Type the lot's mg/mL from the certificate of analysis" });
    if (!pos(dome)) err.push({ k: "dome", msg: "Above zero" });
    var t = o.target || { mode: "mgml" };
    if (t.mode === "prev") {
      if (!pos(t.prevLot)) err.push({ k: "prevLot", msg: "The last lot's mg/mL" });
      if (!(ok(t.prevPct) && t.prevPct > 0 && t.prevPct <= 100)) err.push({ k: "prevPct", msg: "1 to 100%" });
    } else if (t.mode === "pct") {
      if (!(ok(t.value) && t.value > 0 && t.value <= 100)) err.push({ k: "target", msg: "1 to 100%" });
    } else if (!pos(t.value)) err.push({ k: "target", msg: "Above zero" });
    var cellUl;
    if (o.cellMode === "count") {
      if (!(ok(o.cells) && o.cells >= 0)) err.push({ k: "cells", msg: "0 or more" });
      if (!pos(o.density)) err.push({ k: "density", msg: "Cells per mL of your suspension" });
      cellUl = ok(o.cells) && pos(o.density) ? o.cells / o.density * 1000 : null;
    } else {
      cellUl = ok(o.cellUl) && o.cellUl >= 0 ? o.cellUl : null;
      if (cellUl == null) err.push({ k: "cellUl", msg: "0 or more" });
    }
    if (!(ok(extra) && extra >= 0)) err.push({ k: "extra", msg: "Can't be negative" });
    var n = 0;
    if (!(ok(o.domesPerWell) && o.domesPerWell >= 1 && Math.round(o.domesPerWell) === o.domesPerWell)) err.push({ k: "domesPerWell", msg: "1 or more" });
    if (!(ok(o.wells) && o.wells >= 1 && Math.round(o.wells) === o.wells)) err.push({ k: "wells", msg: "1 or more" });
    if (!(ok(o.plates) && o.plates >= 1 && Math.round(o.plates) === o.plates)) err.push({ k: "plates", msg: "1 or more" });
    var p = G.plate(o.plate);
    if (p && ok(o.wells) && o.wells > p.wells) err.push({ k: "wells", msg: p.label + " has " + p.wells });
    if (err.length) return { ok: false, err: err };
    n = o.domesPerWell * o.wells * o.plates;

    var target = G.targetConc(lot, t);
    var gelUl, final;
    if (t.mode === "pct") { gelUl = dome * t.value / 100; final = lot * t.value / 100; }
    else { gelUl = target * dome / lot; final = target; }
    var mediumUl = dome - gelUl - cellUl;
    var maxConc = lot * Math.max(0, dome - cellUl) / dome;     // undiluted gel + the cells
    var r = { ok: true, lot: lot, target: target, final: final, dome: dome, cellUl: cellUl, gelUl: gelUl, mediumUl: mediumUl,
      maxConc: maxConc, n: n, extra: extra, floor: floor, factor: 1 + extra / 100, pctOfLot: final / lot * 100, warn: warn };
    if (target > lot * (1 + 1e-9)) { r.ok = false; r.err = [{ k: t.mode === "prev" ? "prevLot" : "target", msg: "Above the lot itself (" + round(lot, 3) + " mg/mL)" }]; r.tooHigh = true; return r; }
    if (mediumUl < -1e-9) {
      // Not possible: the cell volume dilutes the gel below target even with no medium.
      r.ok = false; r.infeasible = true;
      r.err = [{ k: o.cellMode === "count" ? "cells" : "cellUl", msg: "Too much liquid with the cells for this target" }];
      r.cellMax = Math.max(0, dome - gelUl);   // most cell volume that still reaches the target
      return r;
    }
    if (mediumUl < 0) mediumUl = r.mediumUl = 0;
    var f = r.factor;
    r.total = { gel: gelUl * n * f, medium: mediumUl * n * f, cells: cellUl * n * f, mix: dome * n * f };
    r.mg = r.total.gel * lot / 1000;
    if (o.cellMode === "count") { r.cellsPerDome = o.cells; r.totalCells = o.cells * n * f; }
    if (final < G.GEL_MIN - 1e-9) warn.push("noGel");
    else if (final < floor - 1e-9) warn.push("soft");
    if (final > G.THICK + 1e-9) warn.push("thick");
    if (lot < 7 || (lot > 12 && lot < 18)) warn.push("lotOdd");    // Corning standard 7–12, HC 18–22 mg/mL
    if (t.mode === "pct") warn.push("pctUsed");
    if (cellUl / dome > 0.2) warn.push("wetCells");
    if (dome < 5) warn.push("tinyDome");
    if (pos(o.aliquot)) {
      r.aliquot = o.aliquot;
      r.thaw = Math.ceil(r.total.gel / o.aliquot - 1e-9);
      r.spare = r.thaw * o.aliquot - r.total.gel;
    }
    r.runAliquot = G.nice(r.total.gel);
    return r;
  };

  // ---------- 2 · 2D coating ----------
  // o: { lot, mode: "ugcm2"|"coa"|"ugml"|"ratio"|"layer", value, plate, volPerWell (mL), wells, plates, extra }
  // A gel layer is undiluted Matrigel at value µL/cm².
  G.coat = function (o) {
    var err = [], warn = [];
    var p = G.plate(o.plate), extra = ok(o.extra) ? o.extra : 0, lot = o.lot;
    if (!p) err.push({ k: "cplate", msg: "Pick a plate" });
    if (!pos(o.value)) err.push({ k: "cvalue", msg: "Above zero" });
    if (o.mode === "ratio" && ok(o.value) && o.value < 1) err.push({ k: "cvalue", msg: "1 or more (1:N)" });
    var needLot = o.mode === "ugcm2" || o.mode === "ugml";
    if (needLot && !pos(lot)) err.push({ k: "lot", msg: "Type the lot's mg/mL from the certificate of analysis" });
    if (o.mode !== "layer" && !pos(o.volPerWell)) err.push({ k: "cvol", msg: "Above zero" });
    if (!(ok(o.wells) && o.wells >= 1 && Math.round(o.wells) === o.wells)) err.push({ k: "cwells", msg: "1 or more" });
    else if (p && o.wells > p.wells) err.push({ k: "cwells", msg: p.label + " has " + p.wells });
    if (!(ok(o.plates) && o.plates >= 1 && Math.round(o.plates) === o.plates)) err.push({ k: "cplates", msg: "1 or more" });
    if (!(ok(extra) && extra >= 0)) err.push({ k: "cextra", msg: "Can't be negative" });
    if (err.length) return { ok: false, err: err };
    var units = o.wells * o.plates, f = 1 + extra / 100, r = { ok: true, mode: o.mode, plate: p, units: units, area: p.area, extra: extra, warn: warn };
    if (o.mode === "layer") {
      r.gelPerWell = o.value * p.area;                 // µL undiluted
      r.gel = r.gelPerWell * units * f;
      r.ugcm2 = pos(lot) ? o.value * lot : null;       // µL/cm² × mg/mL = µg/cm²
      r.mg = pos(lot) ? r.gel * lot / 1000 : null;
      if (pos(lot) && lot < G.GEL_MIN) warn.push("noGel");
      return r;
    }
    var vol = o.volPerWell;                            // mL per well
    var frac;                                          // µL of Matrigel per µL of coating solution
    if (o.mode === "ugcm2") frac = o.value * p.area / vol / (lot * 1000);
    else if (o.mode === "ugml") frac = o.value / (lot * 1000);
    else if (o.mode === "coa") frac = o.value / (G.CORNING_COA * 1000);
    else frac = 1 / o.value;
    r.frac = frac;
    r.solution = vol * units * f;                      // mL of coating solution to make
    r.gel = r.solution * 1000 * frac;                  // µL of Matrigel
    r.diluent = r.solution * 1000 - r.gel;             // µL of cold medium
    r.ugml = pos(lot) ? frac * lot * 1000 : null;
    r.ugcm2 = pos(lot) ? r.ugml * vol / p.area : null;
    r.mg = pos(lot) ? r.gel * lot / 1000 : null;
    r.volPerCm2 = vol * 1000 / p.area;                 // µL per cm²
    if (frac > 0.5) warn.push("notThin");
    if (pos(lot) && r.ugml / 1000 >= G.GEL_MIN) warn.push("gels");
    if (r.volPerCm2 < 50) warn.push("lowVolume");
    if (r.ugcm2 != null && (r.ugcm2 < 2 || r.ugcm2 > 50)) warn.push("oddDensity");
    if (o.mode === "coa" && (o.value < 150 || o.value > 600)) warn.push("oddCoa");
    return r;
  };

  // ---------- 4 · aliquot list ----------
  // o: { vial (mL), lot (mg/mL, optional), loss (µL left in the bottle), rows: [{label, size (µL), count (null = fill the rest)}] }
  G.aliquots = function (o) {
    var err = [], warn = [];
    if (!pos(o.vial)) err.push({ k: "vial", msg: "Above zero" });
    var loss = ok(o.loss) && o.loss >= 0 ? o.loss : null;
    if (loss == null) err.push({ k: "loss", msg: "0 or more" });
    var rows = (o.rows || []).map(function (r, i) { return { i: i, label: r.label, size: r.size, count: r.count }; });
    rows.forEach(function (r) {
      if (!pos(r.size)) err.push({ row: r.i, k: "size", msg: "Above zero" });
      if (r.count != null && !(ok(r.count) && r.count >= 0 && Math.round(r.count) === r.count)) err.push({ row: r.i, k: "count", msg: "Whole number" });
    });
    if (!rows.length) err.push({ k: "rows", msg: "Add a tube size" });
    if (err.length) return { ok: false, err: err };
    var usable = o.vial * 1000 - loss, left = usable;
    if (usable <= 0) return { ok: false, err: [{ k: "loss", msg: "More than the vial" }] };
    rows.forEach(function (r) { if (r.count != null) { r.n = r.count; left -= r.n * r.size; } });
    var fillRow = null;
    rows.forEach(function (r) {
      if (r.count == null) {
        if (fillRow) { r.n = 0; r.skipped = true; return; }
        fillRow = r;
        r.n = left > 0 ? Math.floor(left / r.size + 1e-9) : 0;
        r.auto = true;
        left -= r.n * r.size;
      }
    });
    if (left < -1e-9) warn.push("over");
    if (rows.some(function (r) { return r.skipped; })) warn.push("twoFill");
    var tubes = rows.reduce(function (a, r) { return a + r.n; }, 0);
    var used = rows.reduce(function (a, r) { return a + r.n * r.size; }, 0);
    rows.forEach(function (r) { r.mg = pos(o.lot) ? r.size * o.lot / 1000 : null; });
    var res = { ok: true, usable: usable, used: used, left: left, tubes: tubes, rows: rows, warn: warn, vial: o.vial * 1000, loss: loss };
    if (!fillRow && left > 0 && rows.length) {
      var small = Math.min.apply(null, rows.map(function (r) { return r.size; }));
      if (left >= small - 1e-9) warn.push("roomLeft");
    }
    if (tubes > 200) warn.push("manyTubes");
    return res;
  };

  function round(x, sig) { if (!ok(x) || x === 0) return x; var d = Math.pow(10, sig - Math.ceil(Math.log10(Math.abs(x)))); return Math.round(x * d) / d; }
  G.round = round;

  if (typeof module !== "undefined" && module.exports) module.exports = G;
  else root.LMGel = G;
})(this);
