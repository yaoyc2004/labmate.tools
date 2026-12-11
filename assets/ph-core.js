/* labmate.tools — buffer pH with temperature and ionic-strength correction (2.7 Buffer Recipe).
 * Pure functions, no DOM. Browser: window.LMPH. Node: module.exports.
 * Algorithm id: labmate-ph-1.
 *
 * pKa(T): van 't Hoff with constant ΔrCp°, from pKa, ΔrH° and ΔrCp° at 298.15 K and I = 0
 *   (Goldberg, Kishore & Lennen 2002, J. Phys. Chem. Ref. Data 31:231, NIST).
 * Activities: Davies equation, log γ = −A z² (√I / (1 + √I) − 0.3 I), with A(T) for water.
 * pH means the meter reading, −log a(H⁺). Concentrations in mol/L, temperatures in °C.
 * The solution is solved by charge balance, so polyprotic buffers (phosphate, citrate, glycine)
 * and counter-ions (Na⁺, K⁺, Cl⁻ from salt forms and from the HCl / NaOH used) are counted.
 */
(function (root) {
  "use strict";
  var P = {};
  P.ALGO = "labmate-ph-1";
  var R = 8.314462618, LN10 = Math.LN10, T0 = 298.15;

  // ---------------------------------------------------------------- buffers
  // pk: pKa at 25 °C, I = 0, first dissociation first. dh: ΔrH° kJ/mol. cp: ΔrCp° J/(K·mol).
  // z: charge of the most protonated species. forms: what you weigh; h = protons it carries
  //   (counted from the fully deprotonated species; used to order a pair), ion = monovalent counter-ions
  //   per mole (+ = Na⁺/K⁺, − = Cl⁻; a free acid whose strong-acid proton is already off, like PIPES, has 0). liquid: neat molarity (measured by volume).
  // metal: 0 none/negligible, 1 weak (Cu²⁺ and a few), 2 binds or precipitates common metal ions.
  // uv: 0 fine at 230–280 nm, 1 absorbs below 230 nm, 2 absorbs at 260/280 nm.
  // redox: true = forms radicals (piperazine ring, Ferreira et al. 2015).
  function F(k, name, h, ion, mw, extra) { var o = { k: k, name: name, h: h, ion: ion, mw: mw }; for (var x in extra || {}) o[x] = extra[x]; return o; }
  P.BUFFERS = [
    { k: "citrate", name: "Citrate", pk: [3.128, 4.761, 6.396], dh: [4.07, 2.23, -3.38], cp: [-131, -178, -254], z: 0, metal: 2, uv: 1,
      note: "Chelates Ca²⁺, Mg²⁺ and other metal ions.",
      forms: [F("acid", "Citric acid monohydrate", 3, 0, 210.14), F("na3", "Trisodium citrate dihydrate", 0, 3, 294.10)] },
    { k: "acetate", name: "Acetate", pk: [4.756], dh: [-0.41], cp: [-142], z: 0, metal: 1, uv: 1,
      note: "Volatile acid; pKa barely moves with temperature.",
      forms: [F("acid", "Glacial acetic acid", 1, 0, 60.05, { liquid: 17.4 }), F("na", "Sodium acetate trihydrate", 0, 1, 136.08)] },
    { k: "mes", name: "MES", pk: [6.270], dh: [14.8], cp: [5], z: 0, metal: 0, uv: 0, good: true,
      note: "Good's buffer; negligible metal binding.",
      forms: [F("acid", "MES monohydrate (free acid)", 1, 0, 213.25), F("na", "MES sodium salt", 0, 1, 217.22)] },
    { k: "bistris", name: "Bis-Tris", pk: [6.484], dh: [28.4], cp: [27], z: 1, metal: 2, uv: 0, good: true,
      note: "Binds many metal ions.",
      forms: [F("base", "Bis-Tris (base)", 0, 0, 209.24)] },
    { k: "aces", name: "ACES", pk: [6.847], dh: [30.43], cp: [-49], z: 0, metal: 2, uv: 1, good: true,
      note: "Binds most common metals; absorbs at 230 nm.",
      forms: [F("acid", "ACES (free acid)", 1, 0, 182.20)] },
    { k: "mopso", name: "MOPSO", pk: [6.90], dh: [25.0], cp: [38], z: 0, metal: 0, uv: 0, good: true,
      note: "Good's buffer; little metal binding.",
      forms: [F("acid", "MOPSO (free acid)", 1, 0, 225.26), F("na", "MOPSO sodium salt", 0, 1, 247.24)] },
    { k: "imidazole", name: "Imidazole", pk: [6.993], dh: [36.64], cp: [-9], z: 1, metal: 2, uv: 2,
      note: "Binds Ni²⁺, Cu²⁺, Zn²⁺ (used to elute His-tags); absorbs at 280 nm.",
      forms: [F("base", "Imidazole", 0, 0, 68.08)] },
    { k: "pipes", name: "PIPES", pk: [7.141], dh: [11.2], cp: [22], z: -1, metal: 0, uv: 0, good: true, redox: true,
      note: "Free acid dissolves only as you add NaOH. Forms radicals: avoid for redox work.",
      forms: [F("acid", "PIPES (free acid)", 1, 0, 302.37), F("na15", "PIPES sesquisodium salt", 0.5, 1.5, 335.33), F("na2", "PIPES disodium salt", 0, 2, 346.33)] },
    { k: "bes", name: "BES", pk: [7.187], dh: [24.25], cp: [-2], z: 0, metal: 1, uv: 0, good: true,
      note: "Binds Cu²⁺ and Co²⁺.",
      forms: [F("acid", "BES (free acid)", 1, 0, 213.25), F("na", "BES sodium salt", 0, 1, 235.23)] },
    { k: "mops", name: "MOPS", pk: [7.184], dh: [21.1], cp: [25], z: 0, metal: 0, uv: 0, good: true,
      note: "Good's buffer; little metal binding. Interferes with the Lowry assay.",
      forms: [F("acid", "MOPS (free acid)", 1, 0, 209.26), F("na", "MOPS sodium salt", 0, 1, 231.25)] },
    { k: "phosphate", name: "Phosphate", pk: [2.148, 7.198, 12.35], dh: [-8.0, 3.6, 16.0], cp: [-141, -230, -242], z: 0, metal: 2, uv: 0,
      note: "Precipitates Ca²⁺ and Mg²⁺; inhibits some enzymes (kinases, dehydrogenases).",
      forms: [F("nah2", "NaH₂PO₄ (anhydrous)", 2, 1, 119.98), F("na2h", "Na₂HPO₄ (anhydrous)", 1, 2, 141.96),
        F("kh2", "KH₂PO₄", 2, 1, 136.09), F("k2h", "K₂HPO₄", 1, 2, 174.18)] },
    { k: "tes", name: "TES", pk: [7.550], dh: [32.13], cp: [0], z: 0, metal: 1, uv: 0, good: true,
      note: "Binds Cu²⁺.",
      forms: [F("acid", "TES (free acid)", 1, 0, 229.25), F("na", "TES sodium salt", 0, 1, 251.23)] },
    { k: "hepes", name: "HEPES", pk: [7.564], dh: [20.4], cp: [47], z: 0, metal: 0, uv: 0, good: true, redox: true,
      note: "Good's buffer; very weak metal binding. Forms radicals and H₂O₂ in light: avoid for redox work.",
      forms: [F("acid", "HEPES (free acid)", 1, 0, 238.30), F("na", "HEPES sodium salt", 0, 1, 260.29)] },
    { k: "tea", name: "Triethanolamine", pk: [7.762], dh: [33.6], cp: [50], z: 1, metal: 2, uv: 0,
      note: "Binds most metal ions.",
      forms: [F("base", "Triethanolamine (liquid)", 0, 0, 149.19, { liquid: 7.53 }), F("hcl", "Triethanolamine-HCl", 1, -1, 185.65)] },
    { k: "hepps", name: "HEPPS (EPPS)", pk: [7.957], dh: [21.3], cp: [48], z: 0, metal: 1, uv: 0, good: true, redox: true,
      note: "Weakly binds Cu²⁺; forms radicals.",
      forms: [F("acid", "HEPPS (free acid)", 1, 0, 252.33)] },
    { k: "tris", name: "Tris", pk: [8.072], dh: [47.45], cp: [-59], z: 1, metal: 2, uv: 0,
      note: "Binds Cu²⁺ and other metals; its primary amine reacts with aldehydes and NHS esters.",
      forms: [F("base", "Tris base", 0, 0, 121.14), F("hcl", "Tris-HCl", 1, -1, 157.60)] },
    { k: "tricine", name: "Tricine", pk: [2.023, 8.135], dh: [5.85, 31.37], cp: [-196, -53], z: 1, metal: 2, uv: 0, good: true,
      note: "Binds Cu²⁺ and most metals.",
      forms: [F("acid", "Tricine", 1, 0, 179.17)] },
    { k: "glygly", name: "Glycylglycine", pk: [3.140, 8.265], dh: [0.11, 43.4], cp: [-128, -16], z: 1, metal: 2, uv: 0,
      note: "Binds metal ions.",
      forms: [F("acid", "Glycylglycine", 1, 0, 132.12)] },
    { k: "bicine", name: "Bicine", pk: [8.334], dh: [26.34], cp: [0], z: 0, metal: 2, uv: 0, good: true,
      note: "Binds most metal ions.",
      forms: [F("acid", "Bicine", 1, 0, 163.17)] },
    { k: "taps", name: "TAPS", pk: [8.44], dh: [40.4], cp: [15], z: 0, metal: 1, uv: 0, good: true,
      note: "Weak binding of Cu²⁺, Ni²⁺, Zn²⁺; very weak for Mg²⁺ and Ca²⁺.",
      forms: [F("acid", "TAPS (free acid)", 1, 0, 243.28)] },
    { k: "borate", name: "Borate", pk: [9.237], dh: [13.8], cp: [-240], z: 0, metal: 0, uv: 0,
      note: "Binds cis-diols (sugars, RNA ribose, glycoproteins).",
      forms: [F("acid", "Boric acid", 1, 0, 61.83)] },
    { k: "ches", name: "CHES", pk: [9.394], dh: [39.55], cp: [9], z: 0, metal: 1, uv: 0, good: true,
      note: "Weak binding of Cu²⁺, Pb²⁺, Zn²⁺.",
      forms: [F("acid", "CHES (free acid)", 1, 0, 207.29)] },
    { k: "glycine", name: "Glycine", pk: [2.351, 9.780], dh: [4.00, 44.2], cp: [-139, -57], z: 1, metal: 2, uv: 0,
      note: "Two ranges: Glycine-HCl near pH 2–3.5 and glycine-NaOH near 9–10.5. Binds Cu²⁺.",
      forms: [F("zw", "Glycine", 1, 0, 75.07)] },
    { k: "caps", name: "CAPS", pk: [10.499], dh: [48.1], cp: [57], z: 0, metal: 1, uv: 0, good: true,
      note: "Weak binding of Cu²⁺, Pb²⁺, Zn²⁺. Used for transfer of basic proteins (pH 11).",
      forms: [F("acid", "CAPS (free acid)", 1, 0, 221.32)] }
  ];
  P.TITRANTS = [
    { k: "hcl12", name: "conc. HCl (37%, 12.1 M)", acid: true, M: 12.1 },
    { k: "hcl6", name: "6 M HCl", acid: true, M: 6 },
    { k: "hcl5", name: "5 M HCl", acid: true, M: 5 },
    { k: "hcl1", name: "1 M HCl", acid: true, M: 1 },
    { k: "naoh10", name: "10 M NaOH", acid: false, M: 10 },
    { k: "naoh5", name: "5 M NaOH", acid: false, M: 5 },
    { k: "naoh1", name: "1 M NaOH", acid: false, M: 1 },
    { k: "koh5", name: "5 M KOH", acid: false, M: 5 },
    { k: "koh1", name: "1 M KOH", acid: false, M: 1 }
  ];
  P.buffer = function (k) { for (var i = 0; i < P.BUFFERS.length; i++) if (P.BUFFERS[i].k === k) return P.BUFFERS[i]; return null; };
  P.form = function (b, k) { for (var i = 0; i < b.forms.length; i++) if (b.forms[i].k === k) return b.forms[i]; return null; };
  P.titrant = function (k) { for (var i = 0; i < P.TITRANTS.length; i++) if (P.TITRANTS[i].k === k) return P.TITRANTS[i]; return null; };

  // A custom conjugate pair: { pk (25 °C), dT (dpKa/dT per °C), z (charge of the acid form), mwA, mwB }.
  // Each form is taken as its neutral salt: acid form with −z counter-ions (Cl⁻ for z = +1, Na⁺ for z < 0),
  // base form with 1 − z (Na⁺).
  // dpKa/dT is turned into ΔrH° with ΔrCp° = 0: ΔrH = −dT · R · T0² · ln10.
  P.customBuffer = function (c) {
    var dh = -c.dT * R * T0 * T0 * LN10 / 1000;
    var z = c.z, forms = [];
    forms.push(F("acid", "Acid form", 1, -z, c.mwA > 0 ? c.mwA : null));
    forms.push(F("base", "Base form", 0, 1 - z, c.mwB > 0 ? c.mwB : null));
    return { k: "custom", name: "Custom pair", pk: [c.pk], dh: [dh], cp: [0], z: z, metal: null, uv: null, forms: forms, custom: true };
  };

  // ---------------------------------------------------------------- physics
  // pKa at t °C (I = 0)
  P.pKaT = function (pk25, dh, cp, t) {
    var T = t + 273.15;
    return pk25 + (dh * 1000) / (R * LN10) * (1 / T - 1 / T0) - (cp || 0) / (R * LN10) * (T0 / T - 1 + Math.log(T / T0));
  };
  P.dpKadT = function (dh, cp, t) { return (P.pKaT(0, dh, cp, t + 0.5) - P.pKaT(0, dh, cp, t - 0.5)); };
  // Debye–Hückel A for water, (kg/mol)^½, 0–60 °C (0.4918 at 0 °C, 0.5114 at 25 °C)
  P.debyeA = function (t) { return 0.4918 + 6.614e-4 * t + 4.975e-6 * t * t; };
  // pKw of water (Harned & Owen): 14.94 at 0 °C, 14.00 at 25 °C, 13.53 at 37 °C
  P.pKw = function (t) { var T = t + 273.15; return 4470.99 / T - 6.0875 + 0.01706 * T; };
  // Davies term √I/(1+√I) − 0.3·I peaks near I = 0.4 M and then falls, which would reverse the correction
  // in concentrated stocks. Above 0.4 M it keeps rising with the slope of √I/(1+√I) (Güntelberg), so 10×
  // Tris reads ~0.1 higher than 1× and 10× PBS ~0.3 lower, as seen at the bench; the page says it is approximate.
  P.DAVIES_CAP = 0.4;
  function gun(I) { var s = Math.sqrt(I); return s / (1 + s); }
  P.daviesF = function (I) {
    I = Math.max(0, I);
    if (I <= P.DAVIES_CAP) return gun(I) - 0.3 * I;
    return gun(P.DAVIES_CAP) - 0.3 * P.DAVIES_CAP + gun(I) - gun(P.DAVIES_CAP);
  };
  P.davies = function (I, t) { return P.debyeA(t) * P.daviesF(I); };
  // apparent (concentration) pKa' of each step at ionic strength I: pK' = pK + A·F(I)·(2 z_acid − 1)
  P.pKaApp = function (b, t, I) {
    var F_ = P.davies(I, t);
    return b.pk.map(function (pk, i) { var za = b.z - i; return P.pKaT(pk, b.dh[i], b.cp[i], t) + F_ * (2 * za - 1); });
  };
  // species fractions; index k = number of protons (0 … n)
  function fractions(pKs, pH) {
    var n = pKs.length, logs = [0], acc = 0;
    // log([H_k L]/[L]) = Σ_{i>n-k} (pK'_i − pH) for the last k steps
    for (var k = 1; k <= n; k++) { acc += pKs[n - k] - pH; logs.push(acc); }
    var mx = Math.max.apply(null, logs), s = 0, e = logs.map(function (l) { var v = Math.pow(10, l - mx); s += v; return v; });
    return e.map(function (v) { return v / s; });
  }
  // state of a solution at a given pH: mean protons, mean charge, Σ α z², free H⁺/OH⁻ (mol/L)
  function state(b, C, pH, t, I) {
    var pKs = P.pKaApp(b, t, I), a = fractions(pKs, pH), n = pKs.length;
    var g1 = Math.pow(10, -P.davies(I, t)); // γ for z = ±1
    var nb = 0, zbar = 0, z2 = 0;
    a.forEach(function (f, k) { var z = b.z - (n - k); nb += k * f; zbar += z * f; z2 += z * z * f; });
    var H = Math.pow(10, -pH) / g1, OH = Math.pow(10, -P.pKw(t) + pH) / g1;
    return { nbar: nb, zbar: zbar, z2: z2 * C, H: H, OH: OH, pKs: pKs, alpha: a };
  }
  // ionic strength of buffer species + monovalent counter-ions (cat, an) + H⁺/OH⁻ + other salts
  function ionic(s, cat, an, other) { return 0.5 * (s.z2 + cat + an + s.H + s.OH) + (other || 0); }

  // Net monovalent counter-ion (cations − anions, mol/L) the buffer needs to sit at pH:
  // charge balance C·z̄ + cat − an + [H⁺] − [OH⁻] = 0. cat and an split between salt forms and titrant later;
  // here only the net is fixed, ionic strength uses the given split.
  // o = { b, C, pH, t, other (I of other salts, mol/L), split: function(net) → {cat, an} }
  P.atPH = function (o) {
    var I = o.other || 0, s, net, sp, it;
    for (it = 0; it < 60; it++) {
      s = state(o.b, o.C, o.pH, o.t, I);
      net = -(o.C * s.zbar + s.H - s.OH);
      sp = o.split(net);
      var In = ionic(s, sp.cat, sp.an, o.other);
      if (Math.abs(In - I) < 1e-10) { I = In; break; }
      I = In;
    }
    s = state(o.b, o.C, o.pH, o.t, I);
    net = -(o.C * s.zbar + s.H - s.OH); sp = o.split(net);
    return { net: net, cat: sp.cat, an: sp.an, I: I, s: s, pKs: s.pKs };
  };

  // pH of a solution of known composition: C (buffer), cat, an (mol/L) at t °C.
  P.solvePH = function (b, C, cat, an, t, other) {
    var I = (other || 0) + 0.5 * (cat + an), pH = 7, it;
    for (it = 0; it < 60; it++) {
      var lo = -1, hi = 15;
      for (var j = 0; j < 80; j++) {
        var mid = (lo + hi) / 2, s = state(b, C, mid, t, I);
        var q = C * s.zbar + cat - an + s.H - s.OH; // decreases with pH
        if (q > 0) lo = mid; else hi = mid;
      }
      pH = (lo + hi) / 2;
      var In = ionic(state(b, C, pH, t, I), cat, an, other);
      if (Math.abs(In - I) < 1e-10) { I = In; break; }
      I = In;
    }
    return { pH: pH, I: I, pKs: P.pKaApp(b, t, I) };
  };

  // Buffer capacity β (mol/L per pH unit) at pH, numerically.
  P.capacity = function (b, C, pH, t, I) {
    var d = 0.01;
    function g(p) { var s = state(b, C, p, t, I); return -(C * s.zbar + s.H - s.OH); }
    return Math.abs(g(pH + d) - g(pH - d)) / (2 * d);
  };

  // ---------------------------------------------------------------- plan
  // o = { b, C (mol/L at 1×), pH (target at 1×, at tUse), tUse, tPrep, other (I of other salts at 1×, mol/L),
  //       N (strength made, default 1), V (mL made), method: "titrate"|"mix",
  //       form (titrate: the form weighed), titrant (key), acid, base (mix: form keys) }
  // Returns the amounts for V mL of N× and what the meter reads in that N× solution at tPrep.
  P.plan = function (o) {
    var b = o.b, N = o.N || 1, V = o.V, C = o.C;
    if (!b || !(C > 0) || !(V > 0) || !(N > 0) || !isFinite(o.pH)) return { ok: false, error: "input" };
    if (o.pH < 0 || o.pH > 14) return { ok: false, error: "ph" };
    var errs = [], parts = [], split, info = {};
    if (o.method === "mix") {
      var fa = P.form(b, o.acid), fb = P.form(b, o.base);
      if (!fa || !fb || fa.h - fb.h <= 0) return { ok: false, error: "pair" };
      // fraction x of base form: C·[(1−x)·ion_a + x·ion_b] = net ⇒ counter-ions follow
      split = function (net) {
        var x = (net / C - fa.ion) / (fb.ion - fa.ion);
        if (!isFinite(x)) x = 0;
        info.x = x;
        var xi = Math.min(1, Math.max(0, x));
        var ions = C * ((1 - xi) * fa.ion + xi * fb.ion);
        return { cat: Math.max(0, ions), an: Math.max(0, -ions) };
      };
      var r = P.atPH({ b: b, C: C, pH: o.pH, t: o.tUse, other: o.other, split: split });
      var x = info.x;
      if (x < -1e-6 || x > 1 + 1e-6) return { ok: false, error: "out-of-pair", x: x, reach: P.pairRange(b, fa, fb, C, o.tUse, o.other) };
      x = Math.min(1, Math.max(0, x));
      parts.push(partFor(fa, C * (1 - x), N, V));
      parts.push(partFor(fb, C * x, N, V));
      return finish(o, r, parts, { kind: "mix", x: x });
    }
    var f = P.form(b, o.form);
    if (!f) return { ok: false, error: "form" };
    var tit = null;
    split = function (net) {
      var base = C * f.ion, add = net - base; // + needs cations (NaOH/KOH), − needs anions (HCl)
      info.add = add;
      var cat = Math.max(0, base) + Math.max(0, add), an = Math.max(0, -base) + Math.max(0, -add);
      return { cat: cat, an: an };
    };
    var rr = P.atPH({ b: b, C: C, pH: o.pH, t: o.tUse, other: o.other, split: split });
    var add = info.add, need = add < 0 ? "acid" : "base";
    parts.push(partFor(f, C, N, V));
    tit = o.titrant ? P.titrant(o.titrant) : null;
    if (!tit || tit.acid !== (need === "acid")) tit = P.autoTitrant(need, Math.abs(add) * N * V, V);
    var mol = Math.abs(add) * N * V / 1000;
    var tv = mol / tit.M * 1000; // mL
    var natural = P.solvePH(b, C * N, Math.max(0, C * f.ion) * N, Math.max(0, -C * f.ion) * N, o.tPrep, (o.other || 0) * N);
    return finish(o, rr, parts, { kind: "titrate", need: need, mol: mol, titrant: tit, mL: tv, tiny: Math.abs(add) < 1e-6, startPH: natural.pH });
  };
  // pick a titrant that keeps the volume to ≤ 5% of V where possible, but not a stronger one than needed
  P.autoTitrant = function (need, mmolPerL_V, V) {
    var list = P.TITRANTS.filter(function (t) { return t.acid === (need === "acid") && t.k.indexOf("koh") < 0; }).sort(function (a, b) { return a.M - b.M; });
    for (var i = 0; i < list.length; i++) { if (mmolPerL_V / list[i].M <= 0.05 * V) return list[i]; }
    return list[list.length - 1];
  };
  function partFor(f, Cpart, N, V) {
    var mol = Cpart * N * V / 1000;
    if (f.liquid) return { form: f, mol: mol, mL: mol / f.liquid * 1000, c: Cpart };
    return { form: f, mol: mol, g: mol * f.mw, c: Cpart };
  }
  // pH range a pair of forms can reach (all acid form … all base form)
  P.pairRange = function (b, fa, fb, C, t, other) {
    function at(fm) { var ions = C * fm.ion; return P.solvePH(b, C, Math.max(0, ions), Math.max(0, -ions), t, other).pH; }
    return [at(fa), at(fb)];
  };
  function finish(o, r, parts, extra) {
    var N = o.N || 1, C = o.C, b = o.b;
    var cat = r.cat, an = r.an;
    // meter reading in the N× solution at the prep temperature
    var prep = P.solvePH(b, C * N, cat * N, an * N, o.tPrep, (o.other || 0) * N);
    // same 1× solution at the prep temperature (if you check the 1× before cooling / warming)
    var one = P.solvePH(b, C, cat, an, o.tPrep, o.other || 0);
    var near = nearest(r.pKs, o.pH);
    var res = {
      ok: true, parts: parts, pH: o.pH, tUse: o.tUse, tPrep: o.tPrep, N: N, V: o.V,
      I: r.I, Iprep: prep.I, pKa: near.pk, pKaIdx: near.i, pKaUse0: P.pKaT(b.pk[near.i], b.dh[near.i], b.cp[near.i], o.tUse),
      meter: prep.pH, meter1x: one.pH, beta: P.capacity(b, C, o.pH, o.tUse, r.I),
      dpKadT: P.dpKadT(b.dh[near.i], b.cp[near.i], (o.tUse + o.tPrep) / 2),
      cat: cat, an: an, warn: []
    };
    for (var k in extra) res[k] = extra[k];
    if (Math.abs(o.pH - near.pk) > 1) res.warn.push("range");
    else if (Math.abs(o.pH - near.pk) > 0.7) res.warn.push("edge");
    if (Math.max(r.I, prep.I) > 0.5) res.warn.push("ionic");
    if (o.tUse < 0 || o.tUse > 60 || o.tPrep < 0 || o.tPrep > 60) res.warn.push("temp");
    return res;
  }
  function nearest(pKs, pH) {
    var best = 0;
    pKs.forEach(function (p, i) { if (Math.abs(p - pH) < Math.abs(pKs[best] - pH)) best = i; });
    return { i: best, pk: pKs[best] };
  }

  // ---------------------------------------------------------------- recommend
  // o = { pH, t (use °C), metal, uv, cold (temperature changes), redox, I }
  P.recommend = function (o) {
    var out = [];
    P.BUFFERS.forEach(function (b) {
      var pKs = P.pKaApp(b, o.t, o.I || 0.1);
      var i = 0; pKs.forEach(function (p, j) { if (Math.abs(p - o.pH) < Math.abs(pKs[i] - o.pH)) i = j; });
      var d = Math.abs(pKs[i] - o.pH);
      if (d > 1) return;
      var dT = Math.abs(P.dpKadT(b.dh[i], b.cp[i], 25));
      var score = d, why = [], bad = [];
      if (o.metal) { if (b.metal === 2) { score += 2; bad.push("binds metal ions"); } else if (b.metal === 1) { score += 0.4; bad.push("weak Cu²⁺ binding"); } else why.push("negligible metal binding"); }
      if (o.uv) { if (b.uv === 2) { score += 2; bad.push("absorbs at 280 nm"); } else if (b.uv === 1) { score += 0.3; bad.push("absorbs below 230 nm"); } else why.push("clear at 230–280 nm"); }
      if (o.cold) { if (dT > 0.02) { score += 1.2; bad.push("pKa moves " + dT.toFixed(3) + "/°C"); } else if (dT > 0.012) { score += 0.4; } else why.push("pKa moves only " + dT.toFixed(3) + "/°C"); }
      if (o.redox && b.redox) { score += 1.5; bad.push("forms radicals"); }
      if (b.good) score -= 0.05;
      out.push({ k: b.k, name: b.name, pKa: pKs[i], d: d, dT: dT, score: score, why: why, bad: bad, note: b.note, good: !!b.good });
    });
    out.sort(function (a, b) { return a.score - b.score; });
    return out;
  };

  // ionic strength of common 1:1 and 2:1 salts in a recipe (mol/L at 1×), by name
  P.saltI = function (name, M) {
    var n = String(name || "").replace(/\s+/g, "");
    if (/^(NaCl|KCl|LiCl|NH4Cl|NH₄Cl|NaBr|KBr)$/i.test(n)) return M;
    if (/^(MgCl2|MgCl₂|CaCl2|CaCl₂|Na2SO4|Na₂SO₄|K2SO4|K₂SO₄|\(NH4\)2SO4|\(NH₄\)₂SO₄)/i.test(n)) return 3 * M;
    if (/^(MgSO4|MgSO₄)/i.test(n)) return 4 * M;
    return 0;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = P;
  else root.LMPH = P;
})(typeof window !== "undefined" ? window : this);
