/* labmate.tools — 9.2 Mouse Breeding & Cohort Planner (UI). Maths in breeding-core.js (window.LMB). */
(function () {
  "use strict";
  var B = window.LMB, LM = window.LM;
  var KEY = "labmate.breeding.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  var MAX_LOCI = 3, MAX_GENS = 3;

  // ---------- templates ----------
  function T(name, allele, kind) { return { name: name, allele: allele, kind: kind }; }
  function tg(label, gt, sex, n) { return { label: label, gt: gt, sex: sex || "any", n: n }; }
  var TEMPLATES = [
    { k: "creflox", name: "Cre × flox", note: "Cre × flox: G1 crosses fl/fl females with Cre+ males to breed Cre+ fl/+ males; G2 crosses those males with fl/fl females for Cre+ fl/fl knock-outs and Cre− fl/fl littermate controls.",
      loci: [T("Cre", "Cre", "tg"), T("Floxed gene", "fl", "allele")],
      gens: [
        { dam: [0, 2], sire: [1, 0], damSrc: "stock", sireSrc: "stock" },
        { dam: [0, 2], sire: [1, 1], damSrc: "stock", sireSrc: "bred", sireHave: 0, damHave: 0,
          targets: [tg("Knock-out", ["c", "2"], "any", 10), tg("Littermate control", ["0", "2"], "any", 10)] }
      ] },
    { k: "hethet", name: "Het × het", note: "Het × het: +/− females × +/− males give −/− knock-outs and +/+ wild-type littermates, one pup in four each.",
      loci: [T("Gene", "−", "allele")],
      gens: [{ dam: [1], sire: [1], damSrc: "stock", sireSrc: "stock",
        targets: [tg("Knock-out", ["2"], "any", 10), tg("Wild-type littermate", ["0"], "any", 10)] }] },
    { k: "triple", name: "Cre × flox × reporter", note: "Triple cross: fl/fl; reporter/reporter females (an established double-homozygous line) × Cre+ males give Cre+ fl/+; reporter/+ males, which go back onto fl/fl; reporter/reporter females for reporter-labelled knock-outs and Cre+ fl/+ controls. Check the flox allele and the reporter are not on the same chromosome.",
      loci: [T("Cre", "Cre", "tg"), T("Floxed gene", "fl", "allele"), T("Reporter (e.g. Ai14)", "Ai14", "allele")],
      gens: [
        { dam: [0, 2, 2], sire: [1, 0, 0], damSrc: "stock", sireSrc: "stock" },
        { dam: [0, 2, 2], sire: [1, 1, 1], damSrc: "stock", sireSrc: "bred", sireHave: 0, damHave: 0,
          targets: [tg("Knock-out, labelled", ["c", "2", "c"], "any", 8), tg("Het control, labelled", ["c", "1", "c"], "any", 8)] }
      ] },
    { k: "crerep", name: "Cre × reporter", note: "Cre × reporter (lineage tracing): reporter/reporter females × Cre+ males; every pup carries the reporter and half are Cre+.",
      loci: [T("Cre", "Cre", "tg"), T("Reporter (e.g. Ai14)", "Ai14", "allele")],
      gens: [{ dam: [0, 2], sire: [1, 0], damSrc: "stock", sireSrc: "stock",
        targets: [tg("Cre+ reporter", ["c", "c"], "any", 10), tg("Cre− reporter control", ["0", "c"], "any", 5)] }] }
  ];
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function todayDay() { var d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }

  function defaults() {
    var t = TEMPLATES[0], s = B.strain("b6j");
    return {
      tpl: t.k, loci: clone(t.loci), gens: clone(t.gens),
      strain: "b6j", P: { born: s.born, wean: s.wean, fert: s.fert, pf: s.pf, reuse: 1, perCage: 5 }, setup: "pair", litters: 1, conf: 0.9,
      T: { start: B.iso(todayDay() + 182), ageMin: 8, ageMax: 10, gestMin: 19, gestMax: 21, latency: 4, wean: 21, genoFrom: 10, genoTo: 14, breedMin: 6, breedMax: 12, interval: 28 },
      fields: { project: "", proto: "", pi: "", room: "", first: "1" }
    };
  }
  function normalise(s) {
    var d = defaults();
    s = Object.assign(d, s || {});
    s.P = Object.assign(defaults().P, s.P || {});
    s.T = Object.assign(defaults().T, s.T || {});
    s.fields = Object.assign(defaults().fields, s.fields || {});
    if (!Array.isArray(s.loci) || !s.loci.length) s.loci = clone(TEMPLATES[0].loci);
    s.loci = s.loci.slice(0, MAX_LOCI);
    if (!Array.isArray(s.gens) || !s.gens.length) s.gens = clone(TEMPLATES[0].gens);
    s.gens = s.gens.slice(-MAX_GENS);
    s.gens.forEach(function (g, i) {
      ["dam", "sire"].forEach(function (k) {
        g[k] = s.loci.map(function (l, j) { var c = +((g[k] || [])[j]); var ok = B.parentCodes(l, k === "dam" ? "f" : "m"); return ok.indexOf(c) >= 0 ? c : ok[0]; });
      });
      if (i === 0) { g.damSrc = "stock"; g.sireSrc = "stock"; }
      g.damSrc = g.damSrc === "bred" ? "bred" : "stock"; g.sireSrc = g.sireSrc === "bred" ? "bred" : "stock";
    });
    var last = s.gens[s.gens.length - 1];
    if (!Array.isArray(last.targets)) last.targets = [];
    last.targets.forEach(function (t) { t.gt = s.loci.map(function (l, j) { var v = (t.gt || [])[j]; return B.TARGETS.indexOf(String(v)) >= 0 ? String(v) : "any"; }); });
    s.conf = +s.conf >= 0.5 && +s.conf <= 0.99 ? Math.round(+s.conf * 1000) / 1000 : 0.9;
    s.litters = Math.min(3, Math.max(1, Math.round(+s.litters || 1)));
    if (s.setup !== "trio") s.setup = "pair";
    return s;
  }

  // ---------- state ----------
  var st, linkNote = "";
  function readLink(h) {
    var m = /^#p=([A-Za-z0-9_-]+)$/.exec(h || "");
    if (!m) return null;
    try { var d = JSON.parse(B.unb64u(m[1])); return d && d.loci && d.gens ? d : null; } catch (e) { return null; }
  }
  var linked = readLink(location.hash), saved = LM.load(KEY);
  if (linked) { st = normalise(linked); linkNote = "Opened from a shared link. Your own changes are kept on this device."; }
  else if (saved && saved.state) st = normalise(saved.state);
  else { st = defaults(); linkNote = "Showing the Cre × flox template with C57BL/6J numbers and an experiment in six months. Change anything; the plan updates as you type."; }
  if (linkNote) { $("exampleNote").textContent = linkNote; $("exampleNote").hidden = false; }

  function save() { LM.save(KEY, { state: st }); }
  function num(v) { var x = LM.parse(v); return x == null || isNaN(x) ? null : x; }
  function numStr(x) { return x == null || isNaN(x) ? "" : LM.fmtPlain(+x, 6); }

  // ---------- 1 · genes ----------
  function renderTemplates() {
    $("tplSeg").innerHTML = TEMPLATES.map(function (t) { return '<button type="button" class="bp-tplb" data-v="' + t.k + '" aria-pressed="' + (st.tpl === t.k) + '">' + esc(t.name.toUpperCase()) + "</button>"; }).join("");
    Array.prototype.forEach.call($("tplSeg").querySelectorAll("button"), function (b) {
      b.onclick = function () {
        var t = TEMPLATES.filter(function (x) { return x.k === b.getAttribute("data-v"); })[0];
        st.tpl = t.k; st.loci = clone(t.loci); st.gens = clone(t.gens);
        $("exampleNote").textContent = t.note; $("exampleNote").hidden = false;
        renderAll();
      };
    });
  }
  function kindOpts(cur) { return B.KINDS.map(function (k) { return '<option value="' + k.k + '"' + (k.k === cur ? " selected" : "") + ">" + esc(k.name) + "</option>"; }).join(""); }
  function renderLoci() {
    $("lociRows").innerHTML = st.loci.map(function (l, i) {
      return "<tr><td><input type=\"text\" class=\"pp-in bp-txt\" data-i=\"" + i + "\" data-f=\"name\" value=\"" + esc(l.name) + "\" aria-label=\"Locus " + (i + 1) + " name\"></td>" +
        "<td><input type=\"text\" class=\"pp-in bp-al\" data-i=\"" + i + "\" data-f=\"allele\" value=\"" + esc(l.allele) + "\" aria-label=\"Locus " + (i + 1) + " allele symbol\"></td>" +
        "<td><select class=\"ds-sel bp-kind\" data-i=\"" + i + "\" aria-label=\"Locus " + (i + 1) + " type\">" + kindOpts(l.kind) + "</select></td>" +
        "<td class=\"x\">" + (st.loci.length > 1 ? "<button type=\"button\" class=\"c-x\" data-rm=\"" + i + "\" aria-label=\"Remove locus " + (i + 1) + "\">×</button>" : "") + "</td></tr>";
    }).join("");
    $("locusAdd").disabled = st.loci.length >= MAX_LOCI;
  }
  $("lociRows").addEventListener("input", function (e) {
    var el = e.target, i = +el.getAttribute("data-i"), f = el.getAttribute("data-f");
    if (!f || !st.loci[i]) return;
    st.loci[i][f] = el.value.slice(0, 40); st.tpl = "";
    renderGens(); go();
  });
  $("lociRows").addEventListener("change", function (e) {
    var el = e.target;
    if (!el.classList.contains("bp-kind")) return;
    var i = +el.getAttribute("data-i");
    st.loci[i].kind = el.value; st.tpl = "";
    st = normalise(st); // parent codes valid for the new type
    renderAll();
  });
  $("lociRows").addEventListener("click", function (e) {
    var b = e.target.closest("[data-rm]");
    if (!b) return;
    var i = +b.getAttribute("data-rm");
    st.loci.splice(i, 1);
    st.gens.forEach(function (g) { g.dam.splice(i, 1); g.sire.splice(i, 1); (g.targets || []).forEach(function (t) { t.gt.splice(i, 1); }); });
    st.tpl = ""; renderAll();
  });
  $("locusAdd").addEventListener("click", function () {
    if (st.loci.length >= MAX_LOCI) return;
    st.loci.push(T("Gene " + (st.loci.length + 1), "m", "allele"));
    st.gens.forEach(function (g) { g.dam.push(0); g.sire.push(0); (g.targets || []).forEach(function (t) { t.gt.push("any"); }); });
    st.tpl = ""; renderAll();
  });

  // ---------- 2 · crosses ----------
  function codeOpts(l, sex, cur) {
    return B.parentCodes(l, sex).map(function (c) { return '<option value="' + c + '"' + (c === cur ? " selected" : "") + ">" + esc(B.gtLabel(l, c, sex)) + "</option>"; }).join("");
  }
  function targetOpts(l, cur) {
    return B.TARGETS.map(function (t) { return '<option value="' + t + '"' + (t === cur ? " selected" : "") + ">" + esc(B.targetLabel(l, t)) + "</option>"; }).join("");
  }
  function genTitle(g) {
    var G = st.gens.length;
    return "G" + (g + 1) + (g === G - 1 ? " · EXPERIMENTAL CROSS" : " · BREEDS PARENTS FOR G" + (g + 2));
  }
  function parentRow(g, who) {
    var gen = st.gens[g], sex = who === "dam" ? "f" : "m";
    var cells = st.loci.map(function (l, i) {
      return '<td><select class="ds-sel bp-code" data-g="' + g + '" data-w="' + who + '" data-i="' + i + '" aria-label="G' + (g + 1) + " " + (who === "dam" ? "mother" : "father") + " " + esc(l.name) + '">' + codeOpts(l, sex, gen[who][i]) + "</select></td>";
    }).join("");
    var src = "";
    if (g > 0) {
      var v = gen[who + "Src"];
      src = '<td><select class="ds-sel bp-src" data-g="' + g + '" data-w="' + who + '" aria-label="Where the G' + (g + 1) + " " + (who === "dam" ? "mothers" : "fathers") + ' come from">' +
        '<option value="stock"' + (v === "stock" ? " selected" : "") + ">From colony / vendor</option>" +
        '<option value="bred"' + (v === "bred" ? " selected" : "") + ">Bred in G" + g + "</option></select>" +
        (v === "bred" ? '<span class="bp-have">have <input type="text" class="pp-in bp-n" data-g="' + g + '" data-have="' + who + '" inputmode="numeric" value="' + numStr(gen[who + "Have"] || 0) + '" aria-label="G' + (g + 1) + " " + (who === "dam" ? "mothers" : "fathers") + ' you already have"></span>' : "") + "</td>";
    }
    return "<tr><th scope=\"row\" class=\"bp-who\">" + (who === "dam" ? "♀ MOTHER" : "♂ FATHER") + "</th>" + cells + src + "</tr>";
  }
  function renderGens() {
    var G = st.gens.length;
    $("gens").innerHTML = st.gens.map(function (gen, g) {
      var head = '<div class="bp-gen-h"><b>' + genTitle(g) + "</b>" +
        (g < G - 1 ? '<button type="button" class="lm-link" data-genrm="' + g + '">REMOVE G' + (g + 1) + "</button>" : "") + "</div>";
      var th = "<tr><th></th>" + st.loci.map(function (l) { return "<th>" + esc(l.name.toUpperCase()) + "</th>"; }).join("") + (g > 0 ? "<th>SOURCE</th>" : "") + "</tr>";
      var parents = '<div class="mm-wrap"><table class="pp-table bp-ptable"><thead>' + th + "</thead><tbody>" + parentRow(g, "dam") + parentRow(g, "sire") + "</tbody></table></div>";
      var offs = '<div class="bp-offs" id="offs' + g + '"></div>';
      var tgts;
      if (g === G - 1) {
        var tth = "<tr><th>GROUP</th>" + st.loci.map(function (l) { return "<th>" + esc(l.name.toUpperCase()) + "</th>"; }).join("") + '<th>SEX</th><th class="n">MICE</th><th class="n">1 IN</th><th class="x"><span class="sr">Remove</span></th></tr>';
        var rows = (gen.targets || []).map(function (t, k) {
          return '<tr data-k="' + k + '"><td><input type="text" class="pp-in bp-txt" data-tk="' + k + '" data-tf="label" value="' + esc(t.label || "") + '" aria-label="Group ' + (k + 1) + ' name"></td>' +
            st.loci.map(function (l, i) { return '<td><select class="ds-sel bp-tgt" data-tk="' + k + '" data-i="' + i + '" aria-label="Group ' + (k + 1) + " " + esc(l.name) + '">' + targetOpts(l, t.gt[i]) + "</select></td>"; }).join("") +
            '<td><select class="ds-sel bp-sex" data-tk="' + k + '" aria-label="Group ' + (k + 1) + ' sex"><option value="any"' + (t.sex === "any" ? " selected" : "") + '>Either</option><option value="f"' + (t.sex === "f" ? " selected" : "") + '>♀ Female</option><option value="m"' + (t.sex === "m" ? " selected" : "") + ">♂ Male</option></select></td>" +
            '<td class="n"><input type="text" class="pp-in bp-n" data-tk="' + k + '" data-tf="n" inputmode="numeric" value="' + numStr(t.n) + '" aria-label="Group ' + (k + 1) + ' number of mice"></td>' +
            '<td class="n bp-onein" id="onein' + k + '"></td>' +
            '<td class="x"><button type="button" class="c-x" data-trm="' + k + '" aria-label="Remove group ' + (k + 1) + '">×</button></td></tr>';
        }).join("");
        tgts = '<div class="presets-k bp-sub">MICE YOU NEED FROM THIS CROSS</div><div class="mm-wrap"><table class="pp-table bp-ttable"><thead>' + tth + "</thead><tbody>" + rows + "</tbody></table></div>" +
          '<div class="bp-foot"><button type="button" class="lm-link" id="tgtAdd">+ GROUP</button><span class="cs-hint">Each group needs its own genotype or sex: a pup can only be used once.</span></div>';
      } else tgts = '<div class="bp-auto" id="auto' + g + '"></div>';
      return '<div class="bp-gen">' + head + parents + offs + tgts + "</div>";
    }).join("");
    $("genAdd").disabled = G >= MAX_GENS;
  }
  $("gens").addEventListener("change", function (e) {
    var el = e.target, g = +el.getAttribute("data-g");
    if (el.classList.contains("bp-code")) { st.gens[g][el.getAttribute("data-w")][+el.getAttribute("data-i")] = +el.value; st.tpl = ""; go(); }
    else if (el.classList.contains("bp-src")) { st.gens[g][el.getAttribute("data-w") + "Src"] = el.value; renderGens(); go(); }
    else if (el.classList.contains("bp-tgt")) { lastGen().targets[+el.getAttribute("data-tk")].gt[+el.getAttribute("data-i")] = el.value; go(); }
    else if (el.classList.contains("bp-sex")) { lastGen().targets[+el.getAttribute("data-tk")].sex = el.value; go(); }
  });
  $("gens").addEventListener("input", function (e) {
    var el = e.target;
    if (el.hasAttribute("data-have")) { st.gens[+el.getAttribute("data-g")][el.getAttribute("data-have") + "Have"] = Math.max(0, Math.round(num(el.value) || 0)); go(); return; }
    var k = el.getAttribute("data-tk"), f = el.getAttribute("data-tf");
    if (k == null || !f) return;
    var t = lastGen().targets[+k];
    if (f === "label") t.label = el.value.slice(0, 60);
    else t.n = Math.max(0, Math.min(999, Math.round(num(el.value) || 0)));
    go();
  });
  $("gens").addEventListener("click", function (e) {
    var b = e.target.closest("[data-trm],[data-genrm],#tgtAdd");
    if (!b) return;
    if (b.id === "tgtAdd") {
      lastGen().targets.push(tg("Group " + (lastGen().targets.length + 1), st.loci.map(function () { return "any"; }), "any", 5));
    } else if (b.hasAttribute("data-trm")) lastGen().targets.splice(+b.getAttribute("data-trm"), 1);
    else {
      var g = +b.getAttribute("data-genrm");
      st.gens.splice(g, 1);
      if (st.gens[g]) { if (g === 0) { st.gens[0].damSrc = "stock"; st.gens[0].sireSrc = "stock"; } }
      st.gens.forEach(function (x, i) { if (i === 0) { x.damSrc = "stock"; x.sireSrc = "stock"; } });
    }
    st.tpl = ""; renderGens(); go();
  });
  $("genAdd").addEventListener("click", function () {
    if (st.gens.length >= MAX_GENS) return;
    var first = st.gens[0];
    // the new G1 breeds the first generation's father; start it as father × wild type
    st.gens.unshift({ dam: st.loci.map(function () { return 0; }), sire: first.sire.slice(), damSrc: "stock", sireSrc: "stock" });
    first.sireSrc = "bred"; first.sireHave = 0;
    st.tpl = ""; renderGens(); go();
  });
  function lastGen() { return st.gens[st.gens.length - 1]; }

  // ---------- 3 · breeding ----------
  function segFill(el, items, cur, onPick) {
    el.innerHTML = items.map(function (it) { return '<button type="button" data-v="' + it.k + '" aria-pressed="' + (String(it.k) === String(cur)) + '">' + esc(it.name) + "</button>"; }).join("");
    Array.prototype.forEach.call(el.querySelectorAll("button"), function (b) { b.onclick = function () { onPick(b.getAttribute("data-v")); syncBreeding(); go(); }; });
  }
  function syncBreeding() {
    $("strain").innerHTML = B.STRAINS.map(function (s) { return '<option value="' + s.k + '">' + esc(s.name + (s.stock ? " · JAX " + s.stock : "")) + "</option>"; }).join("");
    $("strain").value = st.strain;
    segFill($("setupSeg"), [{ k: "pair", name: "PAIRS 1♂ 1♀" }, { k: "trio", name: "TRIOS 1♂ 2♀" }], st.setup, function (v) { st.setup = v; });
    segFill($("littersSeg"), [{ k: 1, name: "1" }, { k: 2, name: "2" }, { k: 3, name: "3" }], st.litters, function (v) { st.litters = +v; });
    segFill($("confSeg"), [{ k: 0.8, name: "80%" }, { k: 0.9, name: "90%" }, { k: 0.95, name: "95%" }], st.conf, function (v) { st.conf = +v; });
    var s = B.strain(st.strain), D0 = defaults(), nCh = 0;
    PF.forEach(function (a) {
      var el = $(a[0]), ref = a[4] === "strain" ? s[a[1]] : D0.P[a[1]];
      if (document.activeElement !== el) { el.value = numStr(st.P[a[1]]); el.classList.remove("is-bad"); }
      var ch = s.k !== "custom" || a[4] !== "strain" ? Math.abs(st.P[a[1]] - ref) > 1e-9 : false;
      el.classList.toggle("is-changed", ch); if (ch) nCh++;
    });
    var confOdd = [0.8, 0.9, 0.95].indexOf(st.conf) < 0;
    if (document.activeElement !== $("confIn")) $("confIn").value = confOdd ? numStr(st.conf * 100) : "";
    $("confIn").classList.toggle("is-changed", confOdd);
    nCh += (confOdd || st.conf !== D0.conf ? 1 : 0) + (st.setup !== D0.setup ? 1 : 0) + (st.litters !== D0.litters ? 1 : 0);
    $("bChanged").textContent = nCh ? nCh + " CHANGED FROM THE DEFAULTS" + (s.k === "custom" ? "" : " (" + s.name.toUpperCase().split(" (")[0] + " VALUES, 90%, PAIRS, 1 LITTER)") : "";
    var src;
    if (s.src === "jax") src = "<b>" + esc(s.name) + "</b>: " + s.weanedJax + " weaned per litter, wean:born " + s.wb + " (JAX <i>Breeding Strategies</i>, Table 1) → " + s.born + " born, " + s.wean + "% weaned. Productive matings 85% (the manual's worked example; JAX gives no per-strain figure). Genetically altered lines often breed worse — use your colony's numbers when you have them.";
    else if (s.src === "nc3rs") src = "<b>Generic</b>: the NC3Rs “How to plan a colony” worked example — 7.2 pups per litter, 18% neonatal mortality, 90% productive matings.";
    else src = "<b>My colony</b>: type your own litter size, weaning rate and productive matings. They are saved in this browser and in the share link.";
    var ed = ["born", "wean", "fert", "pf"].filter(function (k) { return s.k !== "custom" && Math.abs(st.P[k] - s[k]) > 1e-9; });
    if (ed.length) src += " <b>Edited here:</b> " + ed.map(function (k) { return { born: "pups born " + s.born + " → " + st.P.born, wean: "weaned " + s.wean + "% → " + st.P.wean + "%", fert: "productive matings " + s.fert + "% → " + st.P.fert + "%", pf: "females " + s.pf + "% → " + st.P.pf + "%" }[k]; }).join(", ") + ".";
    $("strainSrc").innerHTML = src;
    $("ivBox").hidden = st.litters < 2;
  }
  $("strain").addEventListener("change", function () {
    var s = B.strain(this.value);
    st.strain = s.k;
    if (s.k !== "custom") ["born", "wean", "fert", "pf"].forEach(function (k) { st.P[k] = s[k]; });
    syncBreeding(); go();
  });
  // [input, key, min, max, compared with: "strain" values or the page defaults, whole numbers]
  var PF = [["pBorn", "born", 0.5, 20, "strain"], ["pWean", "wean", 1, 100, "strain"], ["pFert", "fert", 1, 100, "strain"], ["pPf", "pf", 1, 99, "strain"],
    ["pReuse", "reuse", 1, 10, "page", true], ["pPerCage", "perCage", 1, 10, "page", true]];
  PF.forEach(function (a) {
    $(a[0]).addEventListener("input", function () {
      var v = num(this.value);
      if (v == null || !(v >= a[2] && v <= a[3]) || (a[5] && v !== Math.round(v))) { this.classList.add("is-bad"); return; }
      this.classList.remove("is-bad");
      st.P[a[1]] = v;
      syncBreeding(); go();
    });
  });
  $("confIn").addEventListener("input", function () {
    var v = num(this.value);
    if (v == null) { if (this.value.trim() === "") { this.classList.remove("is-bad"); } return; }
    if (!(v >= 50 && v <= 99)) { this.classList.add("is-bad"); return; }
    this.classList.remove("is-bad");
    st.conf = Math.round(v * 10) / 1000;
    syncBreeding(); go();
  });
  $("bReset").addEventListener("click", function () {
    var s = B.strain(st.strain), D0 = defaults();
    if (s.k !== "custom") ["born", "wean", "fert", "pf"].forEach(function (k) { st.P[k] = s[k]; });
    st.P.reuse = D0.P.reuse; st.P.perCage = D0.P.perCage; st.conf = D0.conf; st.setup = D0.setup; st.litters = D0.litters;
    syncBreeding(); go();
  });

  // ---------- 4 · dates ----------
  var TF = [["tStart", "start"], ["tAgeMin", "ageMin"], ["tAgeMax", "ageMax"], ["tGestMin", "gestMin"], ["tGestMax", "gestMax"], ["tLat", "latency"], ["tWean", "wean"], ["tGenoFrom", "genoFrom"], ["tGenoTo", "genoTo"], ["tBreedMin", "breedMin"], ["tBreedMax", "breedMax"], ["tIv", "interval"]];
  function syncDates() {
    var D0 = defaults().T, nCh = 0;
    TF.forEach(function (a) {
      var el = $(a[0]);
      if (document.activeElement !== el) el.value = a[1] === "start" ? st.T.start : numStr(st.T[a[1]]);
      if (a[1] === "start") return;
      var ch = st.T[a[1]] !== D0[a[1]];
      el.classList.toggle("is-changed", ch); if (ch) nCh++;
    });
    $("tChanged").textContent = nCh ? nCh + " CHANGED FROM THE DEFAULTS" : "";
  }
  TF.forEach(function (a) {
    $(a[0]).addEventListener("input", function () {
      if (a[1] === "start") { if (B.day(this.value) != null) st.T.start = this.value; }
      else { var v = num(this.value); if (v != null && v >= 0 && v <= 400) st.T[a[1]] = v; }
      syncDates(); go();
    });
  });

  $("tReset").addEventListener("click", function () {
    var D0 = defaults().T;
    Object.keys(D0).forEach(function (k) { if (k !== "start") st.T[k] = D0[k]; });
    syncDates(); go();
  });

  // ---------- compute ----------
  var res, sch, warn;
  function tParams() {
    var t = st.T;
    return {
      start: B.day(t.start), ageMin: Math.round(Math.min(t.ageMin, t.ageMax) * 7), ageMax: Math.round(Math.max(t.ageMin, t.ageMax) * 7),
      gestMin: Math.min(t.gestMin, t.gestMax), gestMax: Math.max(t.gestMin, t.gestMax), latency: t.latency, wean: t.wean,
      genoFrom: Math.min(t.genoFrom, t.genoTo), genoTo: Math.max(t.genoFrom, t.genoTo),
      breedAge: Math.round(Math.min(t.breedMin, t.breedMax) * 7), breedMax: Math.round(Math.max(t.breedMin, t.breedMax) * 7),
      interval: Math.max(t.interval, Math.max(t.gestMin, t.gestMax)), litters: st.litters, today: todayDay()
    };
  }
  function compute() {
    var P = { born: st.P.born, wean: st.P.wean, fert: st.P.fert, pf: st.P.pf, litters: st.litters, setup: st.setup, reuse: st.P.reuse };
    res = B.solveRoute({ loci: st.loci, gens: st.gens }, P, st.conf);
    var tp = tParams();
    sch = tp.start == null ? null : B.schedule(st.gens.length, tp);
    warn = [];
    var G = st.gens.length, last = res[G - 1];
    if (!lastGen().targets.length || !lastGen().targets.some(function (t) { return t.n > 0; })) warn.push({ level: "err", code: "NO GROUPS", say: "Add the mice you need under the last cross (genotype, sex, number)." });
    res.forEach(function (r, g) {
      r.impossible.forEach(function (k) { warn.push({ level: "err", code: "CAN'T GET", say: "G" + (g + 1) + ": no pup from " + crossName(g) + " can be " + tName(g, r.targets[k]) + ". Change the parents or the group." }); });
      r.overlaps.forEach(function (o) { warn.push({ level: "err", code: "OVERLAP", say: "“" + (r.targets[o[0]].label || "Group " + (o[0] + 1)) + "” and “" + (r.targets[o[1]].label || "Group " + (o[1] + 1)) + "” overlap: " + pct1(o[2]) + " of pups fit both, but each pup can only be used once. Make them distinct, for example by sex or genotype." }); });
      if (!r.impossible.length && !r.overlaps.length && r.dams == null && r.targets.some(function (t) { return t.n > 0; }) && !r.blocked) warn.push({ level: "err", code: "TOO MANY", say: "G" + (g + 1) + " would need more than " + B.MAX_DAMS + " dams. Check the numbers or use a better cross." });
      // transgene carriers bred together: hemizygous and homozygous pups look the same on a standard PCR
      st.loci.forEach(function (l, i) {
        if (l.kind === "tg" && st.gens[g].dam[i] >= 1 && st.gens[g].sire[i] >= 1) warn.push({ level: "warn", code: "TG × TG", say: "G" + (g + 1) + ": both parents carry " + l.allele + ". A standard PCR can't tell " + l.allele + "+ from " + l.allele + "/" + l.allele + " pups; breed carriers to non-carriers unless you genotype by copy number." });
      });
      r.targets.forEach(function (t) { if (t.n > 0 && t.p > 0 && t.p < 1 / 32) warn.push({ level: "info", code: "RARE", say: "G" + (g + 1) + ": only 1 pup in " + LM.fmt(1 / t.p, 3) + " is " + tName(g, t) + ". An extra generation that makes a better parent often needs fewer cages." }); });
    });
    if (G > 1 && res.every(function (r) { return r.dams != null; })) warn.push({ level: "info", code: "OVERALL", say: "Each generation is planned at " + pctConf(st.conf) + "; " + (G === 2 ? "both" : "all " + G) + " together come through about " + Math.round(Math.pow(st.conf, G) * 100) + "% of the time." });
    if (st.loci.length > 1) warn.push({ level: "info", code: "UNLINKED", say: "Ratios assume the loci are unlinked. Alleles close together on one chromosome (e.g. a flox and Rosa26, both chr 6) rarely separate." });
    if (sch) {
      sch.gens.forEach(function (e, g) {
        if (e.tight) warn.push({ level: "warn", code: "AGE WINDOW", say: (g === G - 1 ? "Experimental pups" : "G" + (g + 1) + " breeders") + " from one pairing are born over " + (sch.spread - tParams().gestMin + 1) + " days, more than the " + (g === G - 1 ? "age" : "breeder-age") + " window allows: the oldest will be up to " + e.short + " days older than planned. Widen the window" + (st.litters > 1 ? ", use 1 litter per dam" : "") + " or pair in batches." });
      });
      if (sch.lateBy > 0) warn.push({ level: "err", code: "TOO LATE", say: "The last day to pair G1 was " + B.fmtDay(sch.firstLate) + ". Pairing today, the earliest start is " + B.fmtDay(sch.earliestStart) + "." });
    } else warn.push({ level: "err", code: "DATE", say: "Type the date the experiment starts." });
  }
  function pctConf(c) { return LM.fmtPlain(c * 100, 3) + "%"; }
  function assumptions() {
    var t = st.T;
    return "Bred males serve " + st.P.reuse + " cage" + (st.P.reuse > 1 ? "s" : "") + " each; up to " + st.P.perCage + " mice per weaning cage. Gestation " + t.gestMin + "–" + t.gestMax + " d, pairing to mating up to " + t.latency + " d, wean at " + t.wean + " d, biopsy P" + t.genoFrom + "–P" + t.genoTo + ", breeders " + t.breedMin + "–" + t.breedMax + " wk, mice " + t.ageMin + "–" + t.ageMax + " wk at start" + (st.litters > 1 ? ", up to " + t.interval + " d between litters" : "") + ".";
  }
  function pct1(p) { var x = p * 100; return (Math.abs(x - Math.round(x)) < 0.05 ? Math.round(x) : x < 10 ? x.toFixed(2).replace(/0$/, "") : x.toFixed(1)) + "%"; }
  function crossName(g) {
    var gen = st.gens[g];
    return B.genotypeString(st.loci, gen.dam, "f") + " ♀ × " + B.genotypeString(st.loci, gen.sire, "m") + " ♂";
  }
  function tName(g, t) {
    var s = B.targetString(st.loci, t.gt);
    return s + (t.sex === "f" ? " ♀" : t.sex === "m" ? " ♂" : "");
  }

  // ---------- render results ----------
  function renderOffspring() {
    st.gens.forEach(function (gen, g) {
      var r = res[g], el = $("offs" + g);
      if (!el) return;
      var rows = {};
      r.classes.forEach(function (c) {
        var key = c.codes.join("");
        if (!rows[key]) rows[key] = { codes: c.codes, f: 0, m: 0 };
        rows[key][c.sex] += c.p;
      });
      var list = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return (b.f + b.m) - (a.f + a.m); });
      var body = list.map(function (row) {
        var label = st.loci.map(function (l, i) {
          var c = row.codes[i];
          if (l.kind === "x" && c !== 1) return B.gtLabel(l, c, "f") + " · " + B.gtLabel(l, c, "m");
          return B.gtLabel(l, c, "f");
        }).join("; ");
        var tags = r.targets.map(function (t, k) {
          var hit = [];
          if (B.matches(st.loci, t, { sex: "f", codes: row.codes }) && row.f > 0) hit.push("♀");
          if (B.matches(st.loci, t, { sex: "m", codes: row.codes }) && row.m > 0) hit.push("♂");
          return hit.length ? '<span class="bp-tag bp-c' + (k % 4) + '">' + esc(t.label || "Group " + (k + 1)) + (t.sex === "any" ? "" : " " + hit.join("")) + "</span>" : "";
        }).join("");
        return "<tr><td>" + esc(label) + tags + '</td><td class="n">' + pct1(row.f) + '</td><td class="n">' + pct1(row.m) + '</td><td class="n"><b>' + pct1(row.f + row.m) + "</b></td></tr>";
      }).join("");
      el.innerHTML = '<div class="presets-k bp-sub">OFFSPRING · ' + esc(crossName(g)) + '</div><div class="mm-wrap"><table class="pp-table bp-otable"><thead><tr><th>GENOTYPE</th><th class="n">♀</th><th class="n">♂</th><th class="n">ALL</th></tr></thead><tbody>' + body + "</tbody></table></div>";
      if (g === st.gens.length - 1) r.targets.forEach(function (t, k) { var c = $("onein" + k); if (c) c.textContent = t.p > 0 ? LM.fmt(1 / t.p, 3) : "—"; });
      var au = $("auto" + g);
      if (au) {
        au.innerHTML = r.targets.length ? '<div class="presets-k bp-sub">BREEDS FOR G' + (g + 2) + "</div><ul class=\"bp-autol\">" + r.targets.map(function (t) {
          return "<li><b>" + (t.need == null ? "?" : t.need) + "</b> " + esc(tName(g, t)) + (t.have ? " − " + t.have + " you have = <b>" + t.n + "</b> to breed" : "") + ' <span class="bp-dim">(1 pup in ' + (t.p > 0 ? LM.fmt(1 / t.p, 3) : "—") + ")</span></li>";
        }).join("") + "</ul>" : '<p class="cs-hint">Set a G' + (g + 2) + " parent to <b>BRED IN G" + (g + 1) + "</b> to breed it here.</p>";
      }
    });
  }
  function cagesWord() { return st.setup === "trio" ? "trios" : "pairs"; }
  function renderPlan() {
    var G = st.gens.length, html = "";
    res.forEach(function (r, g) {
      var gen = st.gens[g];
      html += '<div class="bp-res"><div class="bp-res-h"><span>G' + (g + 1) + (g === G - 1 ? " · EXPERIMENT" : " · BREEDERS FOR G" + (g + 2)) + "</span><b>" + esc(crossName(g)) + "</b></div>";
      if (!r.targets.some(function (t) { return t.n > 0; })) { html += '<p class="bp-none">' + (r.blocked ? "Waiting for G" + (g + 2) + "." : "Nothing to breed here — you have enough parents.") + "</p></div>"; return; }
      if (r.dams == null) { html += '<p class="bp-none">No plan — see the messages above.</p></div>'; return; }
      // confidence table
      var confs = [0.8, 0.9, 0.95].concat([0.8, 0.9, 0.95].indexOf(st.conf) < 0 ? [st.conf] : []).sort(function (a, b) { return a - b; });
      html += '<div class="mm-wrap"><table class="pp-table bp-ctable"><thead><tr><th>CHANCE OF ENOUGH MICE</th>' + confs.map(function (c) { return '<th class="n' + (c === st.conf ? " is-cur" : "") + '">' + pctConf(c) + "</th>"; }).join("") + '<th class="n">AVERAGES</th></tr></thead><tbody>';
      function rowOf(name, f, naive) {
        return "<tr><th scope=\"row\">" + name + "</th>" + confs.map(function (c) { var d = r.byConf[c]; return '<td class="n' + (c === st.conf ? " is-cur" : "") + '">' + (d == null ? "—" : f(d)) + "</td>"; }).join("") + '<td class="n bp-dim">' + (r.naive == null ? "—" : naive) + "</td></tr>";
      }
      html += rowOf("Breeding females (dams)", function (d) { return d; }, r.naive);
      html += rowOf("Cages (" + cagesWord() + ")", function (d) { return B.cages(d, st.setup).cages; }, r.naive == null ? "" : B.cages(r.naive, st.setup).cages);
      html += rowOf("Males", function (d) { return B.cages(d, st.setup).males; }, r.naive == null ? "" : B.cages(r.naive, st.setup).males);
      html += "</tbody></table></div>";
      if (r.naive != null && r.pMetNaive != null) html += '<p class="bp-note">Dividing by the averages gives <b>' + r.naive + " dams</b>, which yields enough mice only <b>" + Math.round(r.pMetNaive * 100) + "%</b> of the time. With " + r.dams + " dams: " + Math.round(r.pMet * 100) + "%.</p>";
      // groups
      html += '<div class="mm-wrap"><table class="pp-table bp-gtable"><thead><tr><th>GROUP</th><th>GENOTYPE</th><th class="n">1 IN</th><th class="n">NEED</th><th class="n">EXPECTED</th></tr></thead><tbody>' +
        r.targets.map(function (t, k) {
          return '<tr><td><span class="bp-dot bp-c' + (k % 4) + '"></span>' + esc(t.label || "Group " + (k + 1)) + "</td><td>" + esc(tName(g, t)) + '</td><td class="n">' + (t.p > 0 ? LM.fmt(1 / t.p, 3) : "—") + '</td><td class="n"><b>' + t.n + '</b></td><td class="n">' + (t.expected == null ? "—" : "≈ " + LM.fmt(t.expected, 2)) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
      html += '<p class="bp-note">With ' + r.dams + " dams expect ≈ " + LM.fmt(r.expLitters, 2) + " litters, " + LM.fmt(r.expBorn, 2) + " pups born, " + LM.fmt(r.expWeaned, 2) + " weaned (" + LM.fmt(r.expF, 2) + " ♀, " + LM.fmt(r.expM, 2) + " ♂) — about " + LM.fmt(r.expSurplus, 2) + " more than the groups need on an average run. Weaning cages at up to " + st.P.perCage + " per cage, same sex: ≈ " + (Math.ceil(r.expF / st.P.perCage) + Math.ceil(r.expM / st.P.perCage)) + ".</p>";
      html += "</div>";
    });
    $("plan").innerHTML = html;
    var ok = res.every(function (r) { return r.dams != null; });
    if (ok) {
      var parts = res.map(function (r, g) { return "G" + (g + 1) + " " + B.cages(r.dams, st.setup).cages + " " + cagesWord().toUpperCase(); });
      $("sumLine").textContent = parts.join(" · ") + " · " + pctConf(st.conf) + (sch ? " · PAIR G1 BY " + B.fmtDay(sch.firstLate).toUpperCase() : "");
    } else $("sumLine").textContent = "";
  }
  function dr(a) { return a[0] === a[1] ? B.fmtDay(a[0]) : B.fmtDay(a[0]).slice(4) + " – " + B.fmtDay(a[1]).slice(4); }
  function milestones() {
    if (!sch) return [];
    var G = st.gens.length, out = [];
    sch.gens.forEach(function (e, g) {
      var n = "G" + (g + 1);
      out.push({ g: g, k: "pair", name: n + " · pair", a: e.pair });
      out.push({ g: g, k: "born", name: n + " · litters born", a: e.births });
      out.push({ g: g, k: "geno", name: n + " · biopsy & genotype", a: e.geno });
      out.push({ g: g, k: "wean", name: n + " · wean", a: e.weanDays });
      if (g < G - 1) out.push({ g: g, k: "ready", name: n + " · breeders ready (" + numStr(Math.min(st.T.breedMin, st.T.breedMax)) + " wk)", a: e.ready });
    });
    out.push({ g: G - 1, k: "exp", name: "Experiment starts", a: [B.day(st.T.start), B.day(st.T.start)] });
    return out;
  }
  function renderTimeline() {
    var el = $("timeline");
    if (!sch) { el.innerHTML = ""; return; }
    var ms = milestones();
    var lo = Math.min.apply(null, ms.map(function (m) { return m.a[0]; })), hi = Math.max.apply(null, ms.map(function (m) { return m.a[1]; }));
    var span = Math.max(1, hi - lo + 1), today = todayDay();
    function pc(d) { return ((d - lo) / span * 100).toFixed(2) + "%"; }
    var rows = ms.map(function (m) {
      return '<div class="bp-tl-row bp-k-' + m.k + '"><div class="bp-tl-name">' + esc(m.name) + '</div><div class="bp-tl-date">' + dr(m.a) + '</div><div class="bp-tl-track"><span style="left:' + pc(m.a[0]) + ";width:calc(" + pc(m.a[1] + 1) + " - " + pc(m.a[0]) + ')"></span></div></div>';
    }).join("");
    var todayMark = today >= lo && today <= hi ? '<i class="bp-tl-today" style="left:' + pc(today) + '" title="Today"></i>' : "";
    el.innerHTML = '<div class="presets-k bp-sub">TIMELINE · ' + Math.round(sch.totalDays / 7) + " WEEKS FROM THE LAST G1 PAIRING DAY TO THE EXPERIMENT · MICE " + Math.floor(sch.ages[0] / 7) + "–" + Math.floor(sch.ages[1] / 7) + " WK OLD AT START</div>" +
      '<div class="bp-tl-grid">' + rows + '<div class="bp-tl-axis"><span>' + B.fmtDay(lo) + "</span>" + todayMark + "<span>" + B.fmtDay(hi) + "</span></div></div>";
  }
  function renderWarnings() {
    $("warnings").innerHTML = warn.map(function (w) { return '<li class="' + (w.level === "err" ? "err" : w.level === "info" ? "info" : "") + '"><b>' + esc(w.code) + "</b>" + esc(w.say) + "</li>"; }).join("");
  }

  function go() {
    compute();
    renderOffspring(); renderPlan(); renderTimeline(); renderWarnings();
    save();
    window.LMT_BP_TEST = { st: st, res: res, sch: sch, warn: warn };
  }
  function renderAll() { renderTemplates(); renderLoci(); renderGens(); syncBreeding(); syncDates(); syncFields(); go(); }

  // ---------- exports ----------
  function planText() {
    var L = [];
    L.push("Mouse breeding plan — labmate.tools 9.2 (" + B.ALGO + ")");
    if (st.fields.project) L.push("Project: " + st.fields.project);
    L.push("Strain: " + B.strain(st.strain).name + " — " + st.P.born + " born/litter, " + st.P.wean + "% weaned, " + st.P.fert + "% productive matings, " + st.P.pf + "% female; " + cagesWord() + ", " + st.litters + " litter(s) per dam; " + pctConf(st.conf) + " confidence");
    L.push(assumptions());
    res.forEach(function (r, g) {
      L.push("");
      L.push("G" + (g + 1) + ": " + crossName(g));
      if (r.dams == null) { L.push("  no plan"); return; }
      L.push("  " + r.dams + " dams, " + B.cages(r.dams, st.setup).cages + " cages, " + B.cages(r.dams, st.setup).males + " males (80/90/95%: " + [0.8, 0.9, 0.95].map(function (c) { return r.byConf[c]; }).join("/") + " dams; averages: " + r.naive + ")");
      r.targets.forEach(function (t) { L.push("  " + (t.label || "Group") + ": " + t.n + " × " + tName(g, t) + " (1 in " + LM.fmtPlain(1 / t.p, 3) + ")"); });
    });
    if (sch) { L.push(""); milestones().forEach(function (m) { L.push(m.name + ": " + dr(m.a)); }); }
    return L.join("\n");
  }
  function csvRows() {
    var rows = [["section", "generation", "item", "value", "detail"]];
    rows.push(["settings", "", "strain", B.strain(st.strain).name, ""]);
    rows.push(["settings", "", "pups born per litter", st.P.born, ""]);
    rows.push(["settings", "", "weaned %", st.P.wean, ""]);
    rows.push(["settings", "", "productive matings %", st.P.fert, ""]);
    rows.push(["settings", "", "female %", st.P.pf, ""]);
    rows.push(["settings", "", "set-up", cagesWord(), st.litters + " litter(s) per dam"]);
    rows.push(["settings", "", "confidence", pctConf(st.conf), B.ALGO]);
    rows.push(["settings", "", "cages per bred male", st.P.reuse, ""]);
    rows.push(["settings", "", "mice per weaning cage", st.P.perCage, ""]);
    [["experiment start", "start"], ["age at start min (wk)", "ageMin"], ["age at start max (wk)", "ageMax"], ["gestation min (d)", "gestMin"], ["gestation max (d)", "gestMax"], ["pairing to mating max (d)", "latency"], ["wean at (d)", "wean"], ["biopsy from (P)", "genoFrom"], ["biopsy to (P)", "genoTo"], ["breeder age min (wk)", "breedMin"], ["breeder age max (wk)", "breedMax"], ["between litters max (d)", "interval"]].forEach(function (a) { rows.push(["settings", "", a[0], st.T[a[1]], ""]); });
    res.forEach(function (r, g) {
      var G = "G" + (g + 1);
      rows.push(["cross", G, "parents", crossName(g), ""]);
      Object.keys(r.byConf).map(Number).sort(function (a, b) { return a - b; }).forEach(function (c) { var d = r.byConf[c]; rows.push(["cages", G, "dams at " + pctConf(c), d == null ? "" : d, d == null ? "" : B.cages(d, st.setup).cages + " cages, " + B.cages(d, st.setup).males + " males"]); });
      rows.push(["cages", G, "dams by averages", r.naive == null ? "" : r.naive, r.pMetNaive == null ? "" : "chance of enough " + Math.round(r.pMetNaive * 100) + "%"]);
      r.targets.forEach(function (t) { rows.push(["group", G, t.label || "Group", t.n, tName(g, t) + "; 1 in " + LM.fmtPlain(1 / t.p, 4) + "; expected " + (t.expected == null ? "" : LM.fmtPlain(t.expected, 3))]); });
    });
    milestones().forEach(function (m) { rows.push(["date", "G" + (m.g + 1), m.name, B.iso(m.a[0]), B.iso(m.a[1])]); });
    return rows;
  }
  function download(name, text, type) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function fileBase() { return "breeding-plan" + (st.fields.project ? "-" + st.fields.project.replace(/[^\w-]+/g, "-").slice(0, 30) : ""); }
  function flash(msg) { $("copied").textContent = msg; setTimeout(function () { $("copied").textContent = ""; }, 2500); }
  $("copy").addEventListener("click", function () { LM.copy(planText(), function (ok) { flash(ok ? "COPIED" : "COPY FAILED"); }); });
  $("csv").addEventListener("click", function () { download(fileBase() + ".csv", B.csv(csvRows()), "text/csv"); });
  $("json").addEventListener("click", function () { download(fileBase() + ".json", JSON.stringify({ tool: "labmate.tools breeding-planner", algo: B.ALGO, saved: new Date().toISOString(), state: st }, null, 1), "application/json"); });
  $("jsonIn").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try { var d = JSON.parse(r.result); if (!d.state || !d.state.loci) throw new Error("x"); st = normalise(d.state); renderAll(); flash("RECORD OPENED"); }
      catch (e) { flash("NOT A BREEDING PLAN RECORD"); }
    };
    r.readAsText(f);
    this.value = "";
  });
  function shareLink() { return location.href.split("#")[0] + "#p=" + B.b64u(JSON.stringify(st)); }
  $("share").addEventListener("click", function () {
    var url = shareLink();
    if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { navigator.share({ title: "Breeding plan", url: url }).catch(function () {}); return; }
    LM.copy(url, function (ok) { flash(ok ? "LINK COPIED — THE PLAN IS IN THE LINK, NOTHING UPLOADED" : "COPY FAILED"); });
  });

  // ---------- print ----------
  var FF = [["fProject", "project"], ["fProto", "proto"], ["fPi", "pi"], ["fRoom", "room"], ["fFirst", "first"]];
  function syncFields() { FF.forEach(function (a) { $(a[0]).value = st.fields[a[1]] || ""; }); }
  FF.forEach(function (a) { $(a[0]).addEventListener("input", function () { st.fields[a[1]] = this.value.slice(0, 80); save(); }); });
  function headBox(title) {
    var f = st.fields;
    return '<div class="bp-sh-head"><div class="bp-sh-title">' + esc(title) + "</div>" +
      [["PROJECT / LINE", f.project], ["PROTOCOL", f.proto], ["PI / CONTACT", f.pi], ["ROOM / RACK", f.room]].map(function (x) { return '<div class="bp-f"><span>' + x[0] + "</span><b>" + esc(x[1] || "") + "</b></div>"; }).join("") + "</div>";
  }
  function renderPlanSheet() {
    var html = headBox("BREEDING PLAN");
    html += '<p class="bp-sh-par">' + esc(B.strain(st.strain).name) + ": " + st.P.born + " pups born per litter, " + st.P.wean + "% weaned, " + st.P.fert + "% productive matings, " + st.P.pf + "% female · " + cagesWord() + " · " + st.litters + " litter(s) per dam · planned at " + pctConf(st.conf) + " confidence per generation. " + esc(assumptions()) + " Printed " + B.fmtDay(todayDay()) + ".</p>";
    html += '<div class="bp-sh-plan">' + $("plan").innerHTML + "</div>";
    html += '<div class="bp-sh-tl">' + $("timeline").innerHTML + "</div>";
    if (warn.length) html += '<ul class="bp-sh-warn">' + warn.map(function (w) { return "<li><b>" + esc(w.code) + "</b> " + esc(w.say) + "</li>"; }).join("") + "</ul>";
    html += '<p class="bp-sh-foot">labmate.tools 9.2 Mouse Breeding &amp; Cohort Planner (' + B.ALGO + "). Litter sizes Poisson, fertility binomial (Milchevskaya et al., Lab Anim 2023); strain values from JAX <i>Breeding Strategies</i> Table 1 unless typed in. Animal numbers must match the approved protocol.</p>";
    $("sheet").className = "bp-sheet is-plan"; $("sheet").innerHTML = html;
  }
  function renderCards() {
    var cards = [], n0 = Math.max(1, Math.round(num(st.fields.first) || 1)), no = n0, G = st.gens.length;
    res.forEach(function (r, g) {
      if (r.dams == null || !r.dams) return;
      var e = sch ? sch.gens[g] : null, gen = st.gens[g], per = st.setup === "trio" ? 2 : 1;
      var cg = B.cages(r.dams, st.setup).cages;
      for (var c = 0; c < cg; c++) {
        var dams = Math.min(per, r.dams - c * per);
        var want = r.targets.filter(function (t) { return t.n > 0; }).map(function (t) { return esc(tName(g, t)) + (g < G - 1 ? " (for G" + (g + 2) + ")" : ""); }).join("<br>");
        cards.push('<div class="bp-card"><div class="bp-card-h"><b>CAGE ' + no + "</b><span>G" + (g + 1) + " · " + (dams === 2 ? "TRIO" : "PAIR") + " · " + (c + 1) + " OF " + cg + "</span></div>" +
          '<div class="bp-card-r"><span>LINE</span>' + esc(st.fields.project || "") + " · " + esc(B.strain(st.strain).k === "custom" ? "" : B.strain(st.strain).name) + "</div>" +
          '<div class="bp-card-r"><span>♀ ' + (dams === 2 ? "×2" : "") + "</span><b>" + esc(B.genotypeString(st.loci, gen.dam, "f")) + "</b></div>" +
          '<div class="bp-card-r"><span>♂</span><b>' + esc(B.genotypeString(st.loci, gen.sire, "m")) + "</b></div>" +
          '<div class="bp-card-ids"><span>♀ ID ________</span>' + (dams === 2 ? "<span>♀ ID ________</span>" : "") + "<span>♂ ID ________</span></div>" +
          (e ? '<div class="bp-card-r"><span>PAIR</span>' + dr(e.pair) + '</div><div class="bp-card-r"><span>LITTER DUE</span>' + dr(e.firstLitter) + '</div><div class="bp-card-r"><span>GENOTYPE</span>P' + numStr(st.T.genoFrom) + "–P" + numStr(st.T.genoTo) + " · WEAN P" + numStr(st.T.wean) + "</div>" : "") +
          '<div class="bp-card-r bp-card-keep"><span>KEEP</span>' + want + "</div>" +
          '<div class="bp-card-r"><span>PROTOCOL</span>' + esc(st.fields.proto || "") + " · " + esc(st.fields.pi || "") + "</div>" +
          '<div class="bp-card-notes">DOB OF LITTER ______  PUPS ____  NOTES</div></div>');
        no++;
      }
    });
    $("sheet").className = "bp-sheet is-cards";
    $("sheet").innerHTML = cards.length ? '<div class="bp-cards">' + cards.join("") + "</div>" : "<p>No breeding cages in the plan.</p>";
    return cards.length;
  }
  $("printPlan").addEventListener("click", function () { renderPlanSheet(); window.print(); });
  $("printCards").addEventListener("click", function () { renderCards(); window.print(); });
  window.LMT_BP_SHEETS = { plan: renderPlanSheet, cards: renderCards, csv: function () { return B.csv(csvRows()); }, text: planText, link: shareLink };

  $("clear").addEventListener("click", function () {
    st = defaults(); history.replaceState(null, "", location.pathname + location.search);
    $("exampleNote").textContent = TEMPLATES[0].note; $("exampleNote").hidden = false;
    renderAll();
  });
  window.addEventListener("hashchange", function () { var d = readLink(location.hash); if (d) { st = normalise(d); renderAll(); } });

  renderAll();
})();
