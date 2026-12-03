/* labmate.tools — 9.2 Mouse Breeding & Cohort Planner: pure calculations (no DOM).
 * window.LMB (and module.exports for Node tests). Algorithm id: labmate-breeding-1.
 *
 * Model
 *  - Loci are unlinked. Each locus is an autosomal two-allele locus ("allele": knock-out, flox, knock-in),
 *    an autosomal transgene ("tg": Cre, CreER, most BAC/random transgenes; carriers are hemizygous), or
 *    X-linked ("x"). A genotype is the number of mutant copies: 0, 1, 2. An X-linked male is coded 0 (+/Y) or 2 (m/Y).
 *  - Each pup is female with probability pf (0.5) and its genotype follows Mendel's laws locus by locus.
 *  - A dam that breeds ("productive", probability f) gives R litters; pups weaned per litter ~ Poisson(m × s)
 *    (litter size at birth ~ Poisson(m) as in Milchevskaya et al. 2023, each pup weaned with probability s).
 *    Given L litters, the number of weaned pups in each (disjoint) target class is then Poisson(L·m·s·p_k),
 *    independent between classes, so  P(all targets met | D dams) = Σ_j Binom(j; D, f) · Π_k P(Poisson(R·j·m·s·p_k) ≥ n_k).
 *  - Dams needed at confidence c = the smallest D with that probability ≥ c.
 * Dates are whole days (UTC day numbers) so time zones never shift them.
 */
(function (root) {
  "use strict";
  var B = {};
  B.ALGO = "labmate-breeding-1";
  var DAY = 86400000;

  // ---------- strains ----------
  // JAX "Breeding Strategies for Maintaining Colonies of Laboratory Mice" (2009), Table 1: mean litter size weaned and
  // wean:born ratio from ~50 mated females per strain in JAX production colonies (2005–2007). Born = weaned ÷ wean:born.
  // Productive matings: 85% as in the manual's worked example A5 ("15% non-productive"); JAX gives no per-strain value.
  function S(k, name, stock, weaned, wb, extra) {
    var o = { k: k, name: name, stock: stock, born: Math.round(weaned / wb * 10) / 10, wean: Math.round(wb * 100), fert: 85, pf: 50, src: "jax", weanedJax: weaned, wb: wb };
    if (extra) for (var x in extra) o[x] = extra[x];
    return o;
  }
  B.STRAINS = [
    S("b6j", "C57BL/6J", "000664", 5.6, 0.92),
    S("balbcj", "BALB/cJ", "000651", 5.4, 0.99),
    S("balbcbyj", "BALB/cByJ", "001026", 5.2, 0.96),
    S("fvb", "FVB/NJ", "001800", 7.3, 0.98),
    S("c3h", "C3H/HeJ", "000659", 5.0, 0.92),
    S("dba2", "DBA/2J", "000671", 4.7, 0.93),
    S("129s1", "129S1/SvImJ", "002448", 4.9, 0.89),
    S("cba", "CBA/J", "000656", 4.0, 0.93),
    S("nod", "NOD/ShiLtJ", "001976", 7.7, 0.92),
    S("nsg", "NSG (NOD.Cg-Prkdc scid Il2rg tm1Wjl/SzJ)", "005557", 6.4, 0.97),
    { k: "nc3rs", name: "Generic (NC3Rs worked example)", stock: "", born: 7.2, wean: 82, fert: 90, pf: 50, src: "nc3rs" },
    { k: "custom", name: "My colony (type your own)", stock: "", born: 6, wean: 90, fert: 80, pf: 50, src: "custom" }
  ];
  B.strain = function (k) { for (var i = 0; i < B.STRAINS.length; i++) if (B.STRAINS[i].k === k) return B.STRAINS[i]; return null; };

  // ---------- loci and genotypes ----------
  B.KINDS = [
    { k: "allele", name: "Knock-out / flox / knock-in (two alleles)" },
    { k: "tg", name: "Transgene (Cre, CreER…; carriers hemizygous)" },
    { k: "x", name: "X-linked" }
  ];
  function al(l) { return (l.allele || l.name || "m").trim() || "m"; }
  // heterozygote: "fl/+", but the usual "+/−" for a null allele written as − or -
  function het(a) { return a === "−" || a === "-" ? "+/" + a : a + "/+"; }
  B.het = het;
  // label of a genotype code for one sex ("f" / "m")
  B.gtLabel = function (l, code, sex) {
    var a = al(l);
    if (l.kind === "tg") return code === 0 ? a + "−" : code === 1 ? a + "+" : a + "/" + a;
    if (l.kind === "x" && sex === "m") return code === 0 ? "+/Y" : a + "/Y";
    return code === 0 ? "+/+" : code === 1 ? het(a) : a + "/" + a;
  };
  // genotypes a parent of that sex can have
  B.parentCodes = function (l, sex) { return l.kind === "x" && sex === "m" ? [0, 2] : [0, 1, 2]; };
  // what a target can ask for at one locus
  B.TARGETS = ["any", "0", "1", "2", "c", "n"];
  B.targetCodes = function (t) {
    return { any: [0, 1, 2], "0": [0], "1": [1], "2": [2], c: [1, 2], n: [0, 1] }[t] || [0, 1, 2];
  };
  B.targetLabel = function (l, t) {
    var a = al(l);
    if (t === "any") return "any";
    if (l.kind === "tg") return { "0": a + "−", "1": a + "+ (hemizygous)", "2": a + "/" + a, c: a + "+", n: "not " + a + "/" + a }[t];
    if (l.kind === "x") return { "0": "+/+ or +/Y", "1": het(a) + " (♀ only)", "2": a + "/" + a + " or " + a + "/Y", c: "carrier (" + het(a) + ", " + a + "/" + a + ", " + a + "/Y)", n: "not " + a + "/" + a + " or " + a + "/Y" }[t];
    return { "0": "+/+", "1": het(a), "2": a + "/" + a, c: het(a) + " or " + a + "/" + a, n: "+/+ or " + het(a) }[t];
  };
  // short label for a target at a locus (used in a whole genotype string)
  B.targetShort = function (l, t) {
    var a = al(l);
    if (t === "any") return "";
    if (l.kind === "tg") return { "0": a + "−", "1": a + "+", "2": a + "/" + a, c: a + "+", n: a + " ≤1 copy" }[t];
    if (l.kind === "x") return { "0": "+/+(Y)", "1": het(a), "2": a + "/" + a + "(Y)", c: a + " carrier", n: "not " + a + "/" + a + "(Y)" }[t];
    return { "0": "+/+", "1": het(a), "2": a + "/" + a, c: a + " carrier", n: "+/+ or " + het(a) }[t];
  };
  B.genotypeString = function (loci, codes, sex) {
    return loci.map(function (l, i) { return B.gtLabel(l, codes[i], sex); }).join("; ");
  };
  B.targetString = function (loci, gts) {
    var parts = [];
    loci.forEach(function (l, i) { var s = B.targetShort(l, gts[i] || "any"); if (s) parts.push(s); });
    return parts.length ? parts.join("; ") : "any genotype";
  };

  // offspring genotype distribution at one locus: { f: [p0,p1,p2], m: [p0,p1,p2] }
  B.locusDist = function (l, dam, sire) {
    var pa = dam / 2;
    if (l.kind === "x") {
      var q = sire === 2 ? 1 : 0; // a male passes his X to every daughter, his Y to every son
      return {
        f: [(1 - pa) * (1 - q), pa * (1 - q) + q * (1 - pa), pa * q],
        m: [1 - pa, 0, pa]
      };
    }
    var pb = sire / 2;
    var v = [(1 - pa) * (1 - pb), pa * (1 - pb) + pb * (1 - pa), pa * pb];
    return { f: v, m: v.slice() };
  };

  // every offspring class with its probability: [{sex, codes, p}]
  B.classes = function (loci, cross, pf) {
    pf = pf == null ? 0.5 : pf;
    var d = loci.map(function (l, i) { return B.locusDist(l, cross.dam[i], cross.sire[i]); });
    var out = [];
    ["f", "m"].forEach(function (sex) {
      var ps = sex === "f" ? pf : 1 - pf;
      (function rec(i, codes, p) {
        if (p <= 0) return;
        if (i === loci.length) { out.push({ sex: sex, codes: codes.slice(), p: p }); return; }
        for (var c = 0; c < 3; c++) { codes.push(c); rec(i + 1, codes, p * d[i][sex][c]); codes.pop(); }
      })(0, [], ps);
    });
    return out;
  };

  function sexOk(tsex, sex) { return !tsex || tsex === "any" || tsex === sex; }
  function matches(loci, t, cls) {
    if (!sexOk(t.sex, cls.sex)) return false;
    for (var i = 0; i < loci.length; i++) if (B.targetCodes(t.gt[i] || "any").indexOf(cls.codes[i]) < 0) return false;
    return true;
  }
  B.matches = matches;
  // probability that one pup matches target t
  B.targetP = function (loci, cross, t, pf) {
    return B.classes(loci, cross, pf).reduce(function (s, c) { return s + (matches(loci, t, c) ? c.p : 0); }, 0);
  };
  // pairs of targets that one pup could satisfy at once (with probability > 0)
  B.overlaps = function (loci, cross, targets, pf) {
    var cls = B.classes(loci, cross, pf), out = [];
    for (var a = 0; a < targets.length; a++) for (var b = a + 1; b < targets.length; b++) {
      var p = 0;
      cls.forEach(function (c) { if (matches(loci, targets[a], c) && matches(loci, targets[b], c)) p += c.p; });
      if (p > 1e-12) out.push([a, b, p]);
    }
    return out;
  };

  // ---------- probability ----------
  var LG = [0];
  function lfact(n) { while (LG.length <= n) LG.push(LG[LG.length - 1] + Math.log(LG.length)); return LG[n]; }
  // P(X ≥ n), X ~ Poisson(lam)
  B.poisTail = function (n, lam) {
    if (n <= 0) return 1;
    if (!(lam > 0)) return 0;
    var cdf = 0, ll = Math.log(lam);
    for (var k = 0; k < n; k++) cdf += Math.exp(-lam + k * ll - lfact(k));
    return Math.max(0, Math.min(1, 1 - cdf));
  };
  B.binomPmf = function (j, n, f) {
    if (f >= 1) return j === n ? 1 : 0;
    if (f <= 0) return j === 0 ? 1 : 0;
    return Math.exp(lfact(n) - lfact(j) - lfact(n - j) + j * Math.log(f) + (n - j) * Math.log(1 - f));
  };
  // params: { born, wean (0–1), fert (0–1), litters (R per productive dam) }
  // targets: [{ p, n }] — disjoint classes
  B.probMet = function (D, targets, P) {
    var mu = P.born * P.wean * (P.litters || 1), tot = 0;
    for (var j = 0; j <= D; j++) {
      var w = B.binomPmf(j, D, P.fert);
      if (w < 1e-15) continue;
      var pr = 1;
      for (var k = 0; k < targets.length && pr > 0; k++) pr *= B.poisTail(targets[k].n, j * mu * targets[k].p);
      tot += w * pr;
    }
    return Math.min(1, tot);
  };
  B.MAX_DAMS = 2000;
  // smallest D with probMet ≥ conf (null if no pup can match a target, or beyond MAX_DAMS)
  B.damsNeeded = function (targets, P, conf) {
    var need = targets.filter(function (t) { return t.n > 0; });
    if (!need.length) return 0;
    if (need.some(function (t) { return !(t.p > 0); })) return null;
    if (!(P.born > 0 && P.wean > 0 && P.fert > 0)) return null;
    var hi = 1;
    while (B.probMet(hi, need, P) < conf) { hi *= 2; if (hi > B.MAX_DAMS) return null; }
    var lo = Math.floor(hi / 2); // probMet(lo) < conf (or lo = 0)
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (B.probMet(mid, need, P) >= conf) hi = mid; else lo = mid; }
    return hi;
  };
  // the usual "divide by the averages" estimate (NC3Rs worked example), per target, worst target wins
  B.naiveDams = function (targets, P) {
    var worst = 0;
    targets.forEach(function (t) {
      if (!(t.n > 0)) return;
      var d = t.n / (t.p * P.born * P.wean * P.fert * (P.litters || 1));
      if (d > worst) worst = d;
    });
    return worst === 0 ? 0 : isFinite(worst) ? Math.ceil(worst - 1e-9) : null;
  };

  // ---------- cages ----------
  B.SETUPS = [{ k: "pair", name: "Pairs (1♂ 1♀)", dams: 1 }, { k: "trio", name: "Trios (1♂ 2♀)", dams: 2 }];
  B.cages = function (dams, setup) {
    var per = setup === "trio" ? 2 : 1, c = Math.ceil(dams / per);
    return { cages: c, males: c, females: dams };
  };

  // ---------- one generation ----------
  // gen: { dam:[codes], sire:[codes], targets:[{gt:[..], sex, n, label}] }
  // P: strain params in UI units { born, wean %, fert %, pf %, litters, setup }
  B.params = function (P) {
    return { born: +P.born, wean: +P.wean / 100, fert: +P.fert / 100, pf: (P.pf == null ? 50 : +P.pf) / 100, litters: Math.max(1, Math.round(+P.litters || 1)) };
  };
  B.CONFS = [0.8, 0.9, 0.95];
  B.solveGen = function (loci, gen, P, conf) {
    var q = B.params(P);
    var cls = B.classes(loci, gen, q.pf);
    var tg = gen.targets.map(function (t) {
      var p = cls.reduce(function (s, c) { return s + (matches(loci, t, c) ? c.p : 0); }, 0);
      return { p: p, n: Math.max(0, Math.round(+t.n || 0)), label: t.label, gt: t.gt, sex: t.sex || "any", auto: !!t.auto };
    });
    var r = { classes: cls, targets: tg, overlaps: B.overlaps(loci, gen, gen.targets, q.pf), params: q, conf: conf };
    r.impossible = tg.filter(function (t) { return t.n > 0 && !(t.p > 0); }).map(function (t) { return tg.indexOf(t); });
    r.byConf = {};
    B.CONFS.concat(B.CONFS.indexOf(conf) < 0 ? [conf] : []).forEach(function (c) {
      r.byConf[c] = r.impossible.length || r.overlaps.length ? null : B.damsNeeded(tg, q, c);
    });
    r.dams = r.byConf[conf];
    r.naive = r.impossible.length ? null : B.naiveDams(tg, q);
    if (r.dams != null) {
      var cg = B.cages(r.dams, P.setup);
      r.cages = cg.cages; r.males = cg.males; r.females = cg.females;
      r.pMet = B.probMet(r.dams, tg.filter(function (t) { return t.n > 0; }), q);
      r.pMetNaive = r.naive ? B.probMet(r.naive, tg.filter(function (t) { return t.n > 0; }), q) : null;
      r.expLitters = r.dams * q.fert * q.litters;
      r.expBorn = r.expLitters * q.born;
      r.expWeaned = r.expBorn * q.wean;
      r.expF = r.expWeaned * q.pf; r.expM = r.expWeaned - r.expF;
      tg.forEach(function (t) { t.expected = r.expWeaned * t.p; });
      r.expUsed = tg.reduce(function (s, t) { return s + Math.min(t.n, t.expected); }, 0);
      r.expSurplus = Math.max(0, r.expWeaned - tg.reduce(function (s, t) { return s + t.n; }, 0));
    }
    return r;
  };

  // ---------- a whole route (G1 → … → experimental cross) ----------
  // P.reuse: breeding cages one bred male serves, one after another (1 = a male per cage).
  // route: { loci, gens:[{ dam, sire, damSrc:'stock'|'bred', sireSrc, damHave, sireHave, targets (last gen only) }] }
  // Generations are solved from the last one back: breeders a cross needs become targets of the cross before it.
  B.solveRoute = function (route, P, conf) {
    var loci = route.loci, G = route.gens.length, res = new Array(G);
    for (var g = G - 1; g >= 0; g--) {
      var gen = route.gens[g], targets;
      if (g === G - 1) targets = (gen.targets || []).map(function (t) { return { gt: t.gt, sex: t.sex, n: t.n, label: t.label }; });
      else {
        var nx = res[g + 1], ng = route.gens[g + 1];
        targets = [];
        var needF = nx.dams == null ? null : nx.females, needM = nx.dams == null ? null : Math.ceil(nx.males / Math.max(1, Math.round(+P.reuse || 1))); // a bred male can serve several cages in turn
        if (ng.damSrc === "bred") targets.push({ gt: ng.dam.map(String), sex: "f", n: needF == null ? 0 : Math.max(0, needF - (+ng.damHave || 0)), label: "G" + (g + 2) + " dams", auto: true, need: needF, have: +ng.damHave || 0 });
        if (ng.sireSrc === "bred") targets.push({ gt: ng.sire.map(String), sex: "m", n: needM == null ? 0 : Math.max(0, needM - (+ng.sireHave || 0)), label: "G" + (g + 2) + " sires", auto: true, need: needM, have: +ng.sireHave || 0 });
      }
      var r = B.solveGen(loci, { dam: gen.dam, sire: gen.sire, targets: targets }, P, conf);
      r.blocked = g < G - 1 && res[g + 1].dams == null;
      r.targets.forEach(function (t, i) { if (targets[i].auto) { t.need = targets[i].need; t.have = targets[i].have; } });
      res[g] = r;
    }
    return res;
  };

  // ---------- timeline (back-scheduled from the experiment) ----------
  B.day = function (iso) { // "2027-03-01" → day number
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(t);
    if (d.getUTCMonth() !== +m[2] - 1) return null;
    return Math.round(t / DAY);
  };
  B.iso = function (d) { return new Date(d * DAY).toISOString().slice(0, 10); };
  B.fmtDay = function (d) {
    var x = new Date(d * DAY);
    return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][x.getUTCDay()] + " " + x.getUTCDate() + " " +
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][x.getUTCMonth()] + " " + x.getUTCFullYear();
  };
  // T: { start (day no.), ageMin, ageMax (days), gestMin, gestMax, latency, wean, breedAge, breedMax, interval, litters, genoFrom, genoTo, today }
  // Pairing at day P gives births between P + gestMin and P + latency + gestMax (+ (litters−1) × interval for later litters).
  B.schedule = function (G, T) {
    var R = Math.max(1, T.litters || 1);
    var spread = T.latency + T.gestMax + (R - 1) * T.interval; // pairing → last birth
    var gens = new Array(G), hiB = T.start - T.ageMin, loB = T.start - T.ageMax;
    for (var g = G - 1; g >= 0; g--) {
      var e = { birthLo: loB, birthHi: hiB };
      e.pairLate = hiB - spread;
      e.pairEarly = loB - T.gestMin;
      e.tight = e.pairEarly > e.pairLate; // window shorter than the pairing → birth spread
      if (e.tight) e.short = e.pairEarly - e.pairLate; // days the age window is too narrow
      var pe = e.tight ? e.pairLate : e.pairEarly, pl = e.pairLate;
      e.pair = [pe, pl];
      e.births = [pe + T.gestMin, pl + spread];
      e.firstLitter = [pe + T.gestMin, pl + T.latency + T.gestMax];
      e.geno = [e.births[0] + T.genoFrom, e.births[1] + T.genoTo];
      e.weanDays = [e.births[0] + T.wean, e.births[1] + T.wean];
      if (g === G - 1) e.use = [T.start, T.start];
      gens[g] = e;
      // breeders for this cross come from the one before: old enough (breedAge) by the latest pairing, not older than breedMax at the earliest
      hiB = pl - T.breedAge; loB = pe - T.breedMax;
    }
    for (var i = 0; i < G - 1; i++) gens[i].use = [gens[i + 1].pair[0], gens[i + 1].pair[1]];
    for (i = 0; i < G - 1; i++) gens[i].ready = [gens[i].births[0] + T.breedAge, gens[i].births[1] + T.breedAge];
    var last = gens[G - 1];
    var out = { gens: gens, spread: spread, first: gens[0].pair[0], firstLate: gens[0].pair[1], ages: [T.start - last.births[1], T.start - last.births[0]] };
    out.totalDays = T.start - gens[0].pair[1];
    if (T.today != null) {
      out.lateBy = T.today - gens[0].pair[1]; // > 0: the latest pairing date has passed
      if (out.lateBy > 0) out.earliestStart = T.start + out.lateBy;
    }
    return out;
  };

  // ---------- share link / record ----------
  B.b64u = function (str) {
    var b = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(str))) : Buffer.from(str, "utf8").toString("base64");
    return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  B.unb64u = function (s) {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return typeof atob === "function" ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, "base64").toString("utf8");
  };

  // ---------- CSV ----------
  B.csvCell = function (v) {
    var s = v == null ? "" : String(v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  B.csv = function (rows) { return rows.map(function (r) { return r.map(B.csvCell).join(","); }).join("\n") + "\n"; };

  root.LMB = B;
  if (typeof module !== "undefined" && module.exports) module.exports = B;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
