/* labmate.tools — 7.4 Cell Sorting Planner: pure calculations and the sorter library (no DOM).
 * window.LMSort in the browser, require() in Node. Algorithm id: labmate-sort-1.
 * Units inside: cells as plain numbers, volumes in mL, times in minutes, rates in events/s,
 * concentrations in cells/mL, percentages as numbers 0–100.
 */
(function (root) {
  "use strict";
  var S = {};
  S.ALGO = "labmate-sort-1";

  // ------------------------------------------------------------------
  // Sources for the defaults. Every number in the library points at one of these.
  S.SRC = {
    mit: { t: "Whitehead Institute (MIT) — Cell Sorting Considerations, BD FACSAria (2021)", u: "https://wi.mit.edu/sites/default/files/2021-05/Cell%20Sorting%20Considerations_BD%20FACSAria%202021.pdf" },
    msu: { t: "Michigan State University Flow Cytometry Core — Sorting Best Practices", u: "https://facs.iq.msu.edu/wp-content/uploads/2020/09/Sorting-Best-Practices.pdf" },
    cin: { t: "Cincinnati Children's Research Flow Cytometry Core — Sort time estimate", u: "https://cincinnatichildrens.org/-/media/Cincinnati-Childrens/Home/research/shared-facilities/flow-cytometry/cell-sorting/sort-time-estimate.pdf" },
    umass: { t: "UMass Chan Flow Cytometry Core — General sorting information", u: "https://umassmed.edu/research/cores/facslab-new/services/general-sorting-information" },
    chop: { t: "CHOP Flow Cytometry Core — Cell sorting experiments", u: "https://www.research.chop.edu/sites/default/files/2023-03/flow_cell_sorting_exp.pdf" },
    cornell: { t: "Cornell BRC Flow Cytometry Facility — Sorting rules", u: "https://www.biotech.cornell.edu/sites/default/files/2020-05/Sorting%20Rules%20BRC%20Flow%20Facility%2020200421.pdf" },
    uva: { t: "University of Virginia Flow Cytometry Core — FAQs for cell sorting", u: "https://med.virginia.edu/flow-cytometry-facility/resources/faqs/faqs-for-cell-sorting/" },
    psu: { t: "Penn State Huck Flow Cytometry Facility — Information for submitting cells for sorting (Astrios)", u: "https://www.huck.psu.edu/assets/uploads/documents/Information-for-Submitting-Cells-for-Sorting.pdf" },
    sony: { t: "Sony SH800 / MA900 sorting chip guide (as posted by the Ottawa Hospital Research Institute core)", u: "https://ohri.ca/FlowCytometry/files/Sony_SH800_MA900_Sorting_Chip_Guide.pdf" },
    ma900: { t: "Sony MA900 technical specifications (as posted by the University of Bonn core)", u: "https://btc.uni-bonn.de/fccf/wp-content/uploads/sites/11/2023/11/Sony_MA900_Tech-Specs.pdf" },
    nyu: { t: "NYU Langone Cytometry & Cell Sorting Lab — CytoFLEX SRT", u: "https://med.nyu.edu/research/scientific-cores-shared-resources/cytometry-cell-sorting-laboratory/instruments-services/cytoflex-srt-sorter" },
    caltech: { t: "Caltech Flow Cytometry & Cell Sorting Facility — CytoFLEX SRT user guide", u: "https://cellsort.caltech.edu/documents/34967/SRT_User_Guide.pdf" },
    astrios: { t: "Beckman Coulter MoFlo Astrios EQ specifications (FLOW-530)", u: "https://www.mu-varna.bg/BG/AboutUs/Documents/MoFlo.pdf" },
    harvard: { t: "Bauer Core, Harvard FAS — instrument details (Astrios, Aria ways and tubes)", u: "https://bauercore.fas.harvard.edu/instrument-details.md" },
    salk: { t: "Salk Flow Cytometry Core — Aria Fusion details (15 mL tubes are 2-way)", u: "https://www.salk.edu/wp-content/uploads/2021/02/Aria-Fusion-Detailed-Info-PDF.pdf" },
    unc: { t: "UNC Flow Cytometry Core — Sorting theory (yield modes ≈ 1.5 drops per sort)", u: "https://www.med.unc.edu/flowcytometry/wp-content/uploads/sites/744/2018/06/sorting-theory.pdf" },
    biolegend: { t: "BioLegend datasheet example: \"≤0.25 µg per million cells in 100 µl volume\" (BV605 anti-mouse CD11c)", u: "https://punchout.biolegend.com/en-gb/products/brilliant-violet-605-anti-mouse-cd11c-antibody-7865" }
  };

  // Sorter library. Per nozzle: sheath pressure (psi), drop drive (kHz, text), default event rate (events/s),
  // default sample concentration (cells/mL), largest cell diameter (µm), mL of sheath per 10⁶ sorted cells (purity mode),
  // and which numbers are estimates ("est") rather than read off a source.
  S.SORTERS = [
    { id: "aria", name: "BD FACSAria (II / III / Fusion)", ways: 4, tubes: { "1.5": 4, "5": 4, "15": 2 }, src: ["mit", "msu", "salk", "harvard"],
      nozzles: [
        { um: 70, psi: "70", khz: "~87–90", rate: 18000, conc: 20e6, cell: 14, mlPerM: 1.0, src: ["mit", "cin", "msu", "cornell", "chop"], est: [] },
        { um: 85, psi: "45", khz: "~47–55", rate: 8000, conc: 15e6, cell: 17, mlPerM: 2.0, src: ["mit", "cin", "msu"], est: ["mlPerM"] },
        { um: 100, psi: "20", khz: "~30–32", rate: 6000, conc: 10e6, cell: 20, mlPerM: 3.0, src: ["mit", "cin", "msu", "cornell", "chop"], est: [] },
        { um: 130, psi: "10–12", khz: "~10–12", rate: 2500, conc: 5e6, cell: 26, mlPerM: 6.0, src: ["umass"], est: ["khz", "rate", "conc", "cell", "mlPerM"] }
      ] },
    { id: "ma900", name: "Sony MA900", ways: 4, tubes: { "1.5": 4, "5": 4, "15": 2 }, src: ["sony", "ma900"],
      nozzles: [
        { um: 70, psi: "~40", khz: "40–52", rate: 12000, conc: 15e6, cell: 10, mlPerM: 1.0, src: ["sony", "ma900"], est: ["conc", "mlPerM"] },
        { um: 100, psi: "~20", khz: "27–31", rate: 6000, conc: 10e6, cell: 18, mlPerM: 3.0, src: ["sony", "ma900"], est: ["conc", "mlPerM"] },
        { um: 130, psi: "~9", khz: "10–12", rate: 2500, conc: 5e6, cell: 25, mlPerM: 6.0, src: ["sony", "ma900"], est: ["conc", "mlPerM"] }
      ] },
    { id: "sh800", name: "Sony SH800", ways: 2, tubes: { "1.5": 2, "5": 2, "15": 2 }, src: ["sony"], est: ["ways"],
      nozzles: [
        { um: 70, psi: "~40", khz: "40–52", rate: 12000, conc: 15e6, cell: 10, mlPerM: 1.0, src: ["sony"], est: ["conc", "mlPerM"] },
        { um: 100, psi: "~20", khz: "27–31", rate: 6000, conc: 10e6, cell: 18, mlPerM: 3.0, src: ["sony"], est: ["conc", "mlPerM"] },
        { um: 130, psi: "~9", khz: "10–12", rate: 2500, conc: 5e6, cell: 25, mlPerM: 6.0, src: ["sony"], est: ["conc", "mlPerM"] }
      ] },
    { id: "astrios", name: "Beckman Coulter MoFlo Astrios EQ", ways: 6, tubes: { "1.5": 6, "5": 6, "15": 2, "50": 2 }, src: ["astrios", "harvard", "psu"],
      nozzles: [
        { um: 70, psi: "60", khz: "—", rate: 15000, conc: 20e6, cell: 14, mlPerM: 1.5, src: ["astrios", "psu"], est: ["rate", "conc", "cell"] },
        { um: 100, psi: "20–25", khz: "—", rate: 10000, conc: 10e6, cell: 20, mlPerM: 3.0, src: ["psu"], est: ["cell", "mlPerM"] }
      ] },
    { id: "srt", name: "Beckman Coulter CytoFLEX SRT", ways: 4, tubes: { "1.5": 4, "5": 4, "15": 2 }, src: ["nyu", "caltech"], startup: 20,
      nozzles: [
        { um: 100, psi: "15", khz: "—", rate: 8000, conc: 15e6, cell: 20, mlPerM: 3.0, src: ["nyu", "caltech"], est: ["cell", "mlPerM"] }
      ] },
    { id: "custom", name: "Other sorter (type your core's numbers)", ways: 4, tubes: { "1.5": 4, "5": 4, "15": 2, "50": 2 }, src: [],
      nozzles: [
        { um: 70, psi: "", khz: "", rate: 15000, conc: 20e6, cell: 14, mlPerM: 1.0, src: [], est: ["rate", "conc", "cell", "mlPerM"] },
        { um: 85, psi: "", khz: "", rate: 8000, conc: 15e6, cell: 17, mlPerM: 2.0, src: [], est: ["rate", "conc", "cell", "mlPerM"] },
        { um: 100, psi: "", khz: "", rate: 6000, conc: 10e6, cell: 20, mlPerM: 3.0, src: [], est: ["rate", "conc", "cell", "mlPerM"] },
        { um: 130, psi: "", khz: "", rate: 2500, conc: 5e6, cell: 26, mlPerM: 6.0, src: [], est: ["rate", "conc", "cell", "mlPerM"] }
      ] }
  ];
  S.sorter = function (id) { for (var i = 0; i < S.SORTERS.length; i++) if (S.SORTERS[i].id === id) return S.SORTERS[i]; return null; };
  S.nozzle = function (id, um) {
    var s = S.sorter(id); if (!s) return null;
    for (var i = 0; i < s.nozzles.length; i++) if (s.nozzles[i].um === +um) return s.nozzles[i];
    return null;
  };

  // Collection tubes: nominal mL, collection medium to preload (mL), and how full a tube may get.
  // Preload volumes from MSU (2 mL tube 200 µL, 5 mL tube 500 µL, 15 mL tube 1–2 mL); 50 mL and the fill limit are labmate choices.
  S.TUBES = [
    { id: "1.5", label: "1.5 mL tube", ml: 1.5, preload: 0.2 },
    { id: "5", label: "5 mL (12 × 75 mm) tube", ml: 5, preload: 0.5 },
    { id: "15", label: "15 mL conical", ml: 15, preload: 1.5 },
    { id: "50", label: "50 mL conical", ml: 50, preload: 5 }
  ];
  S.FILL = 0.8;              // fill a collection tube to at most 80% of its nominal volume (labmate rule)

  // Fixed times (minutes), Cincinnati Children's sort time estimate.
  S.TIMES = { startup: 30, panelSmall: 30, panelLarge: 60, panelCut: 8, tubeSetup: 5, change: 2, purity: 5, clean: 30, round: 30 };
  S.MODES = { purity: { recovery: 50, drops: 1 }, yield: { recovery: 70, drops: 1.5 } };
  S.CELLS_PER_TEST = 1e6;    // one antibody "test" = 10⁶ cells in 100 µL (datasheet convention)
  S.TEST_UL = 100;
  S.MIN_SAMPLE_ML = 0.25;    // Cincinnati: resuspend in at least 250 µL

  // ------------------------------------------------------------------
  // "80 × 60 × 30" or "80% > 60% > 30%" or "2.5" → product of percentages, as a fraction 0–1.
  // Every number is read as a percentage (0.5 means 0.5 %, not half).
  S.parseFreq = function (s) {
    s = String(s == null ? "" : s).trim();
    if (!s) return null;
    var parts = s.replace(/,\s+/g, " ").replace(/(\d),(\d)/g, "$1.$2").split(/\s*(?:[×x*·>→\/;]|\bof\b)\s*|\s+/i).filter(function (p) { return p !== "" && p !== "%"; });
    if (!parts.length) return NaN;
    var f = 1;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].replace(/%$/, "");
      if (!/^(\d+\.?\d*|\.\d+)$/.test(p)) return NaN;
      var v = parseFloat(p);
      if (!(v > 0) || v > 100) return NaN;
      f *= v / 100;
    }
    return f;
  };

  // "2e6", "2×10^6", "2 M", "500k", "2,000,000", "1.5 million" → number
  S.parseCount = function (s) {
    s = String(s == null ? "" : s).trim().toLowerCase().replace(/[\s  ']/g, "").replace(/cells?$/, "");
    if (!s) return null;
    var mult = 1, m;
    if ((m = s.match(/^(.*?)(million|mio|mill|m)$/))) { mult = 1e6; s = m[1]; }
    else if ((m = s.match(/^(.*?)(billion|bn|b)$/))) { mult = 1e9; s = m[1]; }
    else if ((m = s.match(/^(.*?)(thousand|k)$/))) { mult = 1e3; s = m[1]; }
    s = s.replace(/[×x]10\^?/, "e").replace(/\*10\^/, "e");
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
    else s = s.replace(",", ".");
    if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(s)) return NaN;
    return parseFloat(s) * mult;
  };

  function ceilTo(x, step) { return Math.ceil(x / step - 1e-9) * step; }

  // Pick a collection tube for `depositMl` of sheath plus preload, among the tubes this sorter takes at `ways`.
  S.pickTube = function (depositMl, sorter, ways, preloadOverride) {
    var allowed = S.TUBES.filter(function (t) { var w = sorter.tubes[t.id]; return w && w >= ways; });
    if (!allowed.length) return null;
    for (var i = 0; i < allowed.length; i++) {
      var t = allowed[i], pre = preloadOverride && preloadOverride[t.id] != null ? preloadOverride[t.id] : t.preload;
      if (pre + depositMl <= t.ml * S.FILL + 1e-9) return { tube: t, preload: pre, count: 1, perTube: depositMl };
    }
    var big = allowed[allowed.length - 1], pre2 = preloadOverride && preloadOverride[big.id] != null ? preloadOverride[big.id] : big.preload;
    var room = big.ml * S.FILL - pre2, count = Math.max(1, Math.ceil(depositMl / room - 1e-9));
    return { tube: big, preload: pre2, count: count, perTube: depositMl / count, swap: true };
  };

  // ------------------------------------------------------------------
  // The plan. o:
  //  pops: [{ name, freq (fraction of live single cells), need (cells) }]
  //  live: % of all events that are live single cells
  //  recovery: % of target cells that end up in the tube; margin: % extra cells to stain
  //  samples: number of samples sorted with this plan (each is planned alike)
  //  sorter (id), ways (populations sorted at once; defaults to pops.length), mode: "purity" | "yield"
  //  rate (events/s), conc (cells/mL), mlPerM (mL sheath per 10⁶ sorted cells, purity mode)
  //  colors: fluorochromes in the panel (sets the panel set-up time)
  //  times: { startup, panel, tubeSetup, change, purity (min per collected tube or 0), clean, round }
  //  serum: % serum (or BSA) in the collection medium
  //  stained: cells stained per sample, if known (to check against the need)
  //  cellsPerTest, testUl: antibody test definition
  S.plan = function (o) {
    var err = [], warn = [];
    var pops = (o.pops || []).filter(function (p) { return p && (p.freq != null || p.need != null); });
    if (!pops.length) err.push("pops");
    pops.forEach(function (p, i) {
      if (!(p.freq > 0 && p.freq <= 1)) err.push("freq" + i);
      if (!(p.need > 0)) err.push("need" + i);
    });
    var live = o.live, rec = o.recovery, margin = o.margin == null ? 0 : o.margin, samples = o.samples == null ? 1 : o.samples;
    if (!(live > 0 && live <= 100)) err.push("live");
    if (!(rec > 0 && rec <= 100)) err.push("recovery");
    if (!(margin >= 0)) err.push("margin");
    if (!(samples >= 1) || Math.floor(samples) !== samples) err.push("samples");
    if (!(o.rate > 0)) err.push("rate");
    if (!(o.conc > 0)) err.push("conc");
    if (!(o.mlPerM > 0)) err.push("mlPerM");
    var sorter = S.sorter(o.sorter) || S.sorter("custom");
    if (err.length) return { ok: false, err: err };

    var mode = S.MODES[o.mode] ? o.mode : "purity";
    var ways = o.ways > 0 ? o.ways : pops.length;
    if (pops.length > sorter.ways) warn.push("tooManyPops");
    if (ways < pops.length) ways = pops.length;

    // 1. cells to stain: the population that needs the most cells sets it
    var rows = pops.map(function (p) {
      var fTotal = p.freq * live / 100;
      var start = p.need / (fTotal * rec / 100);
      return { name: p.name || "", freq: p.freq, fTotal: fTotal, need: p.need, startNoMargin: start };
    });
    var lim = 0;
    rows.forEach(function (r, i) { if (r.startNoMargin > rows[lim].startNoMargin) lim = i; });
    var startNoMargin = rows[lim].startNoMargin;
    var start = startNoMargin * (1 + margin / 100);
    var fSum = rows.reduce(function (a, r) { return a + r.fTotal; }, 0);
    if (fSum > 1 + 1e-9) warn.push("freqOver100");

    // 2. sample volume, sort time
    var sampleMl = start / o.conc, minMl = o.minMl > 0 ? o.minMl : S.MIN_SAMPLE_ML;
    var resuspendMl = Math.max(sampleMl, minMl);
    var sortMin = start / o.rate / 60;
    if (sampleMl > 4) warn.push("bigSample");

    // 3. collection, per population
    var dropMul = S.MODES[mode].drops;
    rows.forEach(function (r) {
      r.sorted = start * r.fTotal * rec / 100;            // expected in the tube, per sample
      r.depositMl = r.sorted / 1e6 * o.mlPerM * dropMul;
      r.pick = S.pickTube(r.depositMl, sorter, ways, o.preload);
      if (r.pick) {
        var total = r.pick.preload + r.pick.perTube;
        r.finalMl = total;
        r.serumEnd = o.serum > 0 ? o.serum * r.pick.preload / total : null;
        r.cellsPerMl = r.sorted / r.pick.count / total;
      }
      r.limiting = false;
    });
    rows[lim].limiting = true;
    if (rows.some(function (r) { return r.pick && r.pick.swap; })) warn.push("swapTubes");
    if (rows.some(function (r) { return r.serumEnd != null && r.serumEnd < 2; })) warn.push("lowSerum");

    // 4. booking
    var T = Object.assign({}, S.TIMES, o.times || {});
    var colors = o.colors > 0 ? o.colors : 0;
    var panelMin = o.times && o.times.panel != null ? o.times.panel : (colors > S.TIMES.panelCut ? S.TIMES.panelLarge : S.TIMES.panelSmall);
    var startup = o.times && o.times.startup != null ? o.times.startup : (sorter.startup || S.TIMES.startup);
    var tubesCollected = rows.reduce(function (a, r) { return a + (r.pick ? r.pick.count : 1); }, 0) * samples;
    var parts = [
      { k: "startup", min: startup },
      { k: "panel", min: panelMin },
      { k: "tubeSetup", min: T.tubeSetup },
      { k: "sorting", min: sortMin * samples },
      { k: "change", min: T.change * samples },
      { k: "purity", min: (o.times && o.times.purity > 0 ? o.times.purity : 0) * tubesCollected },   // purity checks only when asked for
      { k: "clean", min: T.clean }
    ];
    var totalMin = parts.reduce(function (a, p) { return a + p.min; }, 0);
    var round = T.round > 0 ? T.round : 30;
    var bookMin = ceilTo(totalMin, round);
    if (sortMin > 120) warn.push("longSort");

    // 5. staining
    var cpt = o.cellsPerTest > 0 ? o.cellsPerTest : S.CELLS_PER_TEST, tul = o.testUl > 0 ? o.testUl : S.TEST_UL;
    var tests = Math.ceil(start / cpt - 1e-9);
    var stainUl = tests * tul;
    var stainedOk = null;
    if (o.stained > 0) {
      stainedOk = o.stained >= start * (1 - 1e-9);
      if (!stainedOk) warn.push(o.stained >= startNoMargin ? "stainedNoMargin" : "stainedShort");
    }
    if (rows[lim].fTotal < 0.001) warn.push("rare");

    return {
      ok: true, warn: warn, mode: mode, ways: ways, sorter: sorter, rows: rows, limiting: lim,
      start: start, startNoMargin: startNoMargin, totalStart: start * samples, samples: samples,
      sampleMl: sampleMl, resuspendMl: resuspendMl, sortMin: sortMin, sortMinAll: sortMin * samples,
      parts: parts, totalMin: totalMin, bookMin: bookMin, tubesCollected: tubesCollected,
      tests: tests, stainUl: stainUl, testsAll: tests * samples, stainedOk: stainedOk,
      rate: o.rate, conc: o.conc
    };
  };

  // The same plan on every nozzle of a sorter, with that nozzle's defaults: for the comparison table.
  S.compare = function (o, cellUm) {
    var s = S.sorter(o.sorter) || S.sorter("custom");
    return s.nozzles.map(function (nz) {
      var p = S.plan(Object.assign({}, o, { rate: nz.rate, conc: nz.conc, mlPerM: nz.mlPerM }));
      return { um: nz.um, nz: nz, plan: p, fits: !(cellUm > 0) || cellUm <= nz.cell };
    });
  };

  // smallest nozzle whose largest cell is ≥ the cell diameter
  S.suggestNozzle = function (sorterId, cellUm) {
    var s = S.sorter(sorterId); if (!s || !(cellUm > 0)) return null;
    for (var i = 0; i < s.nozzles.length; i++) if (cellUm <= s.nozzles[i].cell) return s.nozzles[i].um;
    return null;
  };

  // minutes → "3 h 30 min"
  S.hm = function (min) {
    if (!isFinite(min)) return "—";
    var m = Math.round(min);
    if (m < 60) return m + " min";
    var h = Math.floor(m / 60), r = m % 60;
    return h + " h" + (r ? " " + r + " min" : "");
  };

  if (typeof module === "object" && module.exports) module.exports = S;
  else root.LMSort = S;
})(typeof window !== "undefined" ? window : this);
