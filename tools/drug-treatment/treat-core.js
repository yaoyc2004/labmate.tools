/* labmate.tools — 2.9 Drug Treatment Planner: pure calculations (no DOM).
 * window.LMTreat in the browser, require() in Node. Algorithm id: labmate-treat-1.
 * Units inside: volumes in µL, concentrations in mol/L (M), masses in g, molecular weights in g/mol,
 * solvent shares as % (v/v) of the final well volume.
 *
 * The plan, in order:
 *   1. formula weight of what is in the vial = free base (or acid) + salt × n + water × n (or the label MW)
 *   2. stock: solvent to add = mass × purity ÷ FW ÷ stock concentration
 *   3. each dose is first made in 100% solvent at (100 ÷ share) × the final dose, so every dose,
 *      and the vehicle control, ends up with the same solvent % in the well
 *   4. those solvent dilutions go into medium (working solutions) or straight into the well;
 *      volumes too small to pipette are scaled up, and a pre-dilution is put in when a step is too big
 */
(function (root) {
  "use strict";
  var T = {};
  T.ALGO = "labmate-treat-1";
  T.WATER = 18.015;
  T.DEAD = 2;          // µL left in every solvent tube so the last draw isn't from an empty tube
  T.MAX_STEP = 10;     // (in the solvent dilutions)
  T.MIN_TUBE = 10;     // µL: the smallest solvent dilution worth making     // a dilution step above this is split with a pre-dilution when its volume is too small

  // Counter-ions and solvates: g/mol added per unit (per molecule of the active compound).
  // Acids are added whole (HCl salt = base + HCl). Sodium/potassium salts replace an H.
  T.SALTS = [
    { id: "none", label: "none (free base or free acid)", add: 0 },
    { id: "hcl", label: "hydrochloride (HCl)", add: 36.461 },
    { id: "hbr", label: "hydrobromide (HBr)", add: 80.912 },
    { id: "mesylate", label: "mesylate (methanesulfonate)", add: 96.106 },
    { id: "tosylate", label: "tosylate (p-toluenesulfonate)", add: 172.20 },
    { id: "besylate", label: "besylate (benzenesulfonate)", add: 158.17 },
    { id: "sulfate", label: "sulfate (H₂SO₄; hemisulfate = 0.5)", add: 98.079 },
    { id: "phosphate", label: "phosphate (H₃PO₄)", add: 97.994 },
    { id: "maleate", label: "maleate", add: 116.072 },
    { id: "fumarate", label: "fumarate (hemifumarate = 0.5)", add: 116.072 },
    { id: "succinate", label: "succinate", add: 118.088 },
    { id: "tartrate", label: "tartrate", add: 150.087 },
    { id: "malate", label: "malate", add: 134.087 },
    { id: "citrate", label: "citrate", add: 192.124 },
    { id: "lactate", label: "lactate", add: 90.078 },
    { id: "acetate", label: "acetate", add: 60.052 },
    { id: "tfa", label: "trifluoroacetate (TFA)", add: 114.023 },
    { id: "na", label: "sodium salt (Na replaces H)", add: 21.982 },
    { id: "k", label: "potassium salt (K replaces H)", add: 38.090 },
    { id: "dmso", label: "DMSO solvate", add: 78.133 }
  ];
  T.salt = function (id) { for (var i = 0; i < T.SALTS.length; i++) if (T.SALTS[i].id === id) return T.SALTS[i]; return T.SALTS[0]; };

  T.SOLVENTS = {
    dmso: { label: "DMSO", organic: true },
    etoh: { label: "Ethanol", organic: true },
    water: { label: "Water / PBS", organic: false }
  };
  // Solvent in the well. 0.1% is the usual target; many cell lines take up to 0.5%; above 1% DMSO
  // lowers readouts in every cell type tested (Timm et al., Cytotechnology 2013).
  T.LIMITS = { target: 0.1, max: 0.5, hard: 1 };
  T.UNITS = { pM: 1e-12, nM: 1e-9, "µM": 1e-6, mM: 1e-3, M: 1 };
  T.MASS = { "µg": 1e-6, mg: 1e-3, g: 1 };

  // ------------------------------------------------------------------ helpers
  function num(x) { return typeof x === "number" ? x : x == null || x === "" ? null : parseFloat(x); }
  function ok(x) { return x != null && isFinite(x) && x > 0; }
  // round a pipetting volume up to a step you can set on a pipette
  T.niceUp = function (v) {
    if (!(v > 0)) return 0;
    var step = v <= 10 ? 0.1 : v <= 100 ? 0.5 : v <= 1000 ? 5 : 10;
    if (v <= 2) step = 0.05;
    return Math.round(Math.ceil(v / step - 1e-7) * step * 1000) / 1000;
  };
  // a concentration in the unit that reads best
  T.conc = function (M) {
    if (!(M > 0)) return { v: 0, u: "µM" };
    var list = [["M", 1], ["mM", 1e-3], ["µM", 1e-6], ["nM", 1e-9], ["pM", 1e-12]];
    for (var i = 0; i < list.length; i++) if (M / list[i][1] >= 0.9995) return { v: M / list[i][1], u: list[i][0] };
    return { v: M / 1e-12, u: "pM" };
  };

  // Parse a dose list: "10, 3, 1, 0.3" (any separator). Returns numbers high → low or null.
  T.parseList = function (s) {
    s = String(s == null ? "" : s).trim(); if (!s) return null;
    var parts = s.split(/[\s,;\/]+/).filter(Boolean), out = [];
    for (var i = 0; i < parts.length; i++) { var v = parseFloat(parts[i].replace(/[×x]10\^?/i, "e")); if (!(v > 0)) return NaN; out.push(v); }
    out.sort(function (a, b) { return b - a; });
    return out;
  };

  // ------------------------------------------------------------------ 1 · formula weight
  // c: { mw (free base), salt, saltN, water, labelMw }
  T.fw = function (c) {
    var base = num(c.mw), s = T.salt(c.salt), n = num(c.saltN), w = num(c.water), label = num(c.labelMw);
    if (n == null) n = s.add ? 1 : 0;
    if (w == null) w = 0;
    var computed = ok(base) ? base + (s.add ? s.add * n : 0) + w * T.WATER : null;
    var out = { base: ok(base) ? base : null, computed: computed, label: ok(label) ? label : null, salt: s, saltN: n, water: w };
    out.fw = out.label || computed;
    out.from = out.label ? "label" : computed ? "computed" : null;
    out.mismatch = !!(out.label && computed && Math.abs(out.label - computed) / computed > 0.005);
    out.saltShare = computed && out.base ? (computed - out.base) / computed : 0;
    return out;
  };

  // ------------------------------------------------------------------ dose series
  // c: { top, unit, fold, n, list } → doses in M, high → low
  T.doses = function (c) {
    var f = T.UNITS[c.unit] || 1e-6;
    var list = typeof c.list === "string" ? T.parseList(c.list) : c.list;
    if (list && list.length) return list.map(function (v) { return v * f; });
    if (list !== null && list !== undefined && isNaN(list)) return null;
    var top = num(c.top), fold = num(c.fold), n = Math.round(num(c.n));
    if (!ok(top) || !(n >= 1)) return null;
    if (n > 1 && !(fold > 1)) return null;
    var out = [];
    for (var i = 0; i < n; i++) out.push(top * f / Math.pow(fold || 1, i));
    return out;
  };

  // ------------------------------------------------------------------ solvent dilution chain
  // From a tube at Chi make V µL at Clo. Returns { tubes: [...from the hi side to Clo], take: µL drawn from Chi }.
  // Tubes: { conc, total, transfer, solvent, pre } — pre = a pre-dilution put in only to keep volumes pipettable.
  function chain(Chi, Clo, V, minPip) {
    var f = Chi / Clo;
    if (f <= 1 + 1e-9) return { tubes: [], take: V, same: true };
    var total = T.niceUp(Math.max(V, T.MIN_TUBE)), t = total / f;
    if (t >= minPip - 1e-9 || f <= T.MAX_STEP) {
      t = T.niceUp(Math.max(t, minPip));
      total = Math.max(total, t * f);
      t = T.niceUp(total / f); total = Math.round(t * f * 1000) / 1000;
      return { tubes: [{ conc: Clo, total: total, transfer: t, solvent: Math.round((total - t) * 1000) / 1000 }], take: t };
    }
    // the step is large and its volume too small: go through a pre-dilution at m × Clo (m a power of ten)
    var m = 10;
    while (m * 10 < f - 1e-9 && total / (m * 10) >= minPip) m *= 10;
    total = Math.max(total, minPip * m);
    t = T.niceUp(total / m); total = Math.round(t * m * 1000) / 1000;
    var up = chain(Chi, Clo * m, t + T.DEAD, minPip);
    if (up.tubes.length) up.tubes[up.tubes.length - 1].pre = true;
    return { tubes: up.tubes.concat([{ conc: Clo, total: total, transfer: t, solvent: Math.round((total - t) * 1000) / 1000 }]), take: up.take };
  }
  T.chain = chain;

  // ------------------------------------------------------------------ the plan
  /* o = {
   *   comps: [{ name, solvent, mass (g), fw (g/mol, from T.fw), purity (%), stock (M), solubility (M or null),
   *             doses: [M high→low], share (% v/v in the well) }],
   *   design: "each" | "matrix", mode: "add" | "replace" | "direct",
   *   vFinal (µL in the well), vAdd (µL added per well, mode add), reps, plates, extra (%), minPip (µL), limit (%),
   *   medium (bool: medium-only control)
   * }
   */
  T.plan = function (o) {
    var err = [], warn = [];
    var comps = (o.comps || []).filter(function (c) { return c; });
    if (!comps.length) return { ok: false, err: [{ k: "comps", msg: "Add a compound." }] };
    if (!ok(o.vFinal)) err.push({ k: "vFinal", msg: "Above zero" });
    if (o.mode === "add" && !(o.vAdd > 0 && o.vAdd <= o.vFinal)) err.push({ k: "vAdd", msg: "Above zero and no more than the final volume" });
    if (!(o.reps >= 1)) err.push({ k: "reps", msg: "1 or more" });
    if (!(o.plates >= 1)) err.push({ k: "plates", msg: "1 or more" });
    if (!(o.extra >= 0)) err.push({ k: "extra", msg: "Can't be negative" });
    if (!ok(o.minPip)) err.push({ k: "minPip", msg: "Above zero" });
    if (!ok(o.limit)) err.push({ k: "limit", msg: "Above zero" });
    comps.forEach(function (c, ci) {
      if (!ok(c.mass)) err.push({ k: "mass", c: ci, msg: "Above zero" });
      if (!ok(c.fw)) err.push({ k: "mw", c: ci, msg: "Give the MW" });
      if (!ok(c.stock)) err.push({ k: "stock", c: ci, msg: "Above zero" });
      if (!(c.purity > 0 && c.purity <= 100)) err.push({ k: "purity", c: ci, msg: "0–100%" });
      if (!c.doses || !c.doses.length) err.push({ k: "doses", c: ci, msg: "Top dose, fold and number of doses, or a list" });
      if (!(c.share > 0 && c.share < 100)) err.push({ k: "share", c: ci, msg: "Between 0 and 100%" });
    });
    if (o.design === "matrix" && comps.length < 2) err.push({ k: "design", msg: "A combination needs two compounds" });
    if (err.length) return { ok: false, err: err };

    var design = o.design === "matrix" ? "matrix" : "each";
    var used = design === "matrix" ? comps.slice(0, 2) : comps;
    if (design === "matrix" && comps.length > 2) warn.push("matrixTwo");
    var wells = o.reps * o.plates, ex = 1 + o.extra / 100, minPip = o.minPip;

    // ---- how the drug gets into the well
    var mode = o.mode, vAdd = o.vAdd, auto = false;
    var minShare = Math.min.apply(null, used.map(function (c) { return c.share; }));
    if (mode === "direct" && o.vFinal * minShare / 100 < minPip - 1e-9) { mode = "add"; vAdd = o.vFinal / 10; auto = true; }
    if (mode === "replace") vAdd = o.vFinal;
    var k = mode === "direct" ? null : o.vFinal / vAdd;          // working solution strength (× final)

    // ---- stock and solvent concentrations
    var C = used.map(function (c, ci) {
      var moles = c.mass * (c.purity / 100) / c.fw;
      var stockUl = moles / c.stock * 1e6;
      var mult = 100 / c.share;                                     // solvent dilution = mult × final dose
      return { i: ci, name: c.name || "Compound " + (ci + 1), solvent: c.solvent || "dmso", share: c.share, stock: c.stock, mult: mult,
        moles: moles, stockUl: stockUl, fw: c.fw, mass: c.mass, purity: c.purity, solubility: c.solubility || null,
        doses: c.doses.slice(), dil: c.doses.map(function (d) { return d * mult; }), need: c.doses.map(function () { return 0; }),
        weigh1mL: c.stock * 1e-3 * c.fw / (c.purity / 100) * 1000 };       // mg for 1 mL of stock
    });

    // ---- treatments: which dose of each compound (−1 = none: plain solvent instead)
    var tr = [];
    if (design === "each") {
      C.forEach(function (c) { c.doses.forEach(function (d, di) { var lv = C.map(function () { return null; }); lv[c.i] = di; tr.push({ lv: lv }); }); });
    } else {
      for (var a = -1; a < C[0].doses.length; a++) for (var b = -1; b < C[1].doses.length; b++) if (a >= 0 || b >= 0) tr.push({ lv: [a, b] });
    }
    // vehicle controls: one per (solvent, share) in "each"; one with both shares in "matrix"
    var veh = [];
    if (design === "each") {
      var seen = {};
      C.forEach(function (c) { var key = c.solvent + "|" + c.share; if (!seen[key]) { seen[key] = 1; var lv = C.map(function () { return null; }); lv[c.i] = -1; veh.push({ lv: lv, vehicle: true }); } });
    } else veh.push({ lv: [-1, -1], vehicle: true });
    tr = tr.concat(veh);
    if (o.medium) tr.push({ lv: C.map(function () { return null; }), medium: true });

    // ---- volumes per treatment
    tr.forEach(function (t) {
      t.wells = wells;
      var parts = [];
      t.lv.forEach(function (lv, ci) { if (lv !== null) parts.push({ c: ci, lv: lv }); });
      t.parts = parts;
      t.solventPct = parts.reduce(function (s, p) { return s + C[p.c].share; }, 0);
      t.organicPct = parts.reduce(function (s, p) { return s + (T.SOLVENTS[C[p.c].solvent].organic ? C[p.c].share : 0); }, 0);
      if (mode === "direct") {
        t.perWell = parts.map(function (p) { return o.vFinal * C[p.c].share / 100; });
        parts.forEach(function (p, j) { p.vol = wells * t.perWell[j] * ex; });
        t.medium = !!t.medium;
      } else {
        var vNeed = wells * vAdd * ex;
        if (!parts.length) { t.vw = T.niceUp(vNeed); t.mediumUl = t.vw; }
        else {
          var sm = Math.min.apply(null, parts.map(function (p) { return C[p.c].share; }));
          var fmin = k * sm / 100;                                    // solvent fraction of the smallest share
          var vw0 = Math.max(vNeed, minPip / fmin);
          var s1 = T.niceUp(vw0 * fmin);
          t.vw = Math.round(s1 / fmin * 1000) / 1000;
          t.scaled = t.vw > vNeed * 1.05 && minPip / fmin > vNeed;
          parts.forEach(function (p) { p.vol = t.vw * k * C[p.c].share / 100; });
          t.mediumUl = t.vw - parts.reduce(function (s, p) { return s + p.vol; }, 0);
          t.vNeed = vNeed;
        }
      }
      parts.forEach(function (p) { if (p.lv >= 0) C[p.c].need[p.lv] += p.vol; });
    });

    // ---- solvent dilution tubes, from the lowest dose back up to the stock
    C.forEach(function (c) {
      var n = c.doses.length, req = c.need[n - 1] + T.DEAD, links = [], doseTube = [];
      if (c.dil[0] > c.stock * (1 + 1e-9)) { c.tooDilute = true; return; }
      for (var i = n - 1; i >= 0; i--) {
        var parent = i > 0 ? c.dil[i - 1] : c.stock;
        var ch = chain(parent, c.dil[i], req, minPip);
        links[i] = ch;
        if (ch.same) req = (i > 0 ? c.need[i - 1] : 0) + ch.take;      // the dose is drawn from its parent directly
        else req = (i > 0 ? c.need[i - 1] + T.DEAD : 0) + ch.take;
      }
      c.stockUse = req;                                                  // µL of stock this plan uses
      // flatten in pipetting order: stock → (pre-dilutions) → dose 1 → (pre) → dose 2 …
      var tubes = [], from = "stock";
      for (var j = 0; j < n; j++) {
        var L = links[j];
        if (L.same) { doseTube[j] = from; continue; }
        L.tubes.forEach(function (tb) {
          var label = tb.pre ? "P" + (tubes.filter(function (x) { return x.pre; }).length + 1) : String(j + 1);
          tubes.push({ label: label, conc: tb.conc, dose: tb.pre ? null : c.doses[j], doseIdx: tb.pre ? null : j, pre: !!tb.pre,
            from: from, transfer: tb.transfer, solvent: tb.solvent, total: tb.total, fold: null });
          from = label;
        });
        doseTube[j] = from;
      }
      // fold of each step and what is drawn from each tube
      tubes.forEach(function (tb, q) {
        var pc = tb.from === "stock" ? c.stock : tubes.filter(function (x) { return x.label === tb.from; })[0].conc;
        tb.fold = pc / tb.conc;
        tb.used = (tb.doseIdx != null ? c.need[tb.doseIdx] : 0) + (tubes[q + 1] && tubes[q + 1].from === tb.label ? tubes[q + 1].transfer : 0);
        // a dose that equals this tube's concentration draws from it too
        c.doses.forEach(function (d, di) { if (doseTube[di] === tb.label && tb.doseIdx !== di) tb.used += c.need[di]; });
        tb.left = tb.total - tb.used;
      });
      c.tubes = tubes; c.doseTube = doseTube;
      c.preCount = tubes.filter(function (x) { return x.pre; }).length;
      c.smallest = Math.min.apply(null, tubes.map(function (x) { return x.transfer; }).concat([Infinity]));
      // aliquots: enough stock for one run of this plan, rounded up to a tube-friendly size
      var sizes = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
      var want = c.stockUse * 1.1, size = sizes[sizes.length - 1];
      for (var s = 0; s < sizes.length; s++) if (sizes[s] >= want) { size = sizes[s]; break; }
      c.aliquot = { size: size, n: Math.floor(c.stockUl / size + 1e-9) };
      c.runs = Math.floor(c.stockUl / c.stockUse + 1e-9);
      if (c.stockUse > c.stockUl + 1e-9) c.notEnough = true;
    });

    // ---- warnings
    C.forEach(function (c) {
      if (c.tooDilute) warn.push("tooDilute");
      if (c.notEnough) warn.push("notEnough");
      if (c.solubility && c.stock > c.solubility * (1 + 1e-9)) warn.push("solubility");
      if (c.stockUl < 20) warn.push("tinyStock");
      if (c.preCount) warn.push("preDilution");
    });
    var maxOrg = Math.max.apply(null, tr.map(function (t) { return t.organicPct || 0; }));
    if (maxOrg > o.limit + 1e-9) warn.push("overLimit");
    else if (maxOrg > T.LIMITS.target + 1e-9) warn.push("aboveTarget");
    if (maxOrg >= T.LIMITS.hard - 1e-9) warn.push("overHard");
    if (design === "each" && veh.length > 1) warn.push("severalVehicles");
    if (auto) warn.push("autoWorking");
    if (tr.some(function (t) { return t.scaled; })) warn.push("scaledWorking");
    if (mode !== "direct" && k * maxOrg > 10 + 1e-9) warn.push("strongWorking");
    var totalWells = tr.length * wells;
    var perPlate = tr.length * o.reps;
    if (perPlate > 96) warn.push("over96"); else if (perPlate > 60) warn.push("over60");

    return {
      ok: true, err: [], warn: uniq(warn), comps: C, tr: tr, design: design, mode: mode, modeAsked: o.mode, auto: auto, k: k, vAdd: vAdd,
      vFinal: o.vFinal, wells: wells, totalWells: totalWells, perPlate: perPlate, maxSolvent: Math.max.apply(null, tr.map(function (t) { return t.solventPct; })),
      maxOrganic: maxOrg, limit: o.limit, minPip: minPip, extra: o.extra,
      ready: C.every(function (c) { return !c.tooDilute && !c.notEnough; })
    };
  };
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  if (typeof module !== "undefined" && module.exports) module.exports = T;
  else root.LMTreat = T;
})(this);
