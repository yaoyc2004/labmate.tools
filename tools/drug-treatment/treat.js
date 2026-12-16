// labmate.tools — 2.9 Drug Treatment Planner: the page. Maths in treat-core.js (window.LMTreat).
(function () {
  "use strict";
  var LM = window.LM, T = window.LMTreat;
  var KEY = "lm-treat-v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc || function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  function comp(o) {
    var c = { name: "", solvent: "dmso", amt: "", amtU: "mg", mw: "", salt: "none", saltN: "1", water: "0", labelMw: "", purity: "100",
      stock: "10", sol: "", top: "", unit: "µM", fold: "3", n: "8", list: "", share: "0.1" };
    Object.keys(o || {}).forEach(function (k) { c[k] = o[k]; });
    return c;
  }
  var DEF = {
    comps: [
      comp({ name: "Imatinib mesylate", amt: "10", mw: "493.60", salt: "mesylate", top: "10", unit: "µM" }),
      comp({ name: "Trametinib", amt: "1", mw: "615.39", salt: "dmso", top: "100", unit: "nM" })
    ],
    design: "each", mode: "add", vFinal: "200", vAdd: "100", reps: "3", plates: "1", extra: "20", minPip: "1", limit: "0.5", medium: false
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function sane(s) {
    if (!s || !Array.isArray(s.comps) || !s.comps.length) return clone(DEF);
    Object.keys(DEF).forEach(function (k) { if (s[k] === undefined) s[k] = clone(DEF[k]); });
    s.comps = s.comps.map(function (c) { return comp(c); });
    return s;
  }
  var st = sane(LM.load(KEY));

  var FIELDS = ["vFinal", "vAdd", "reps", "plates", "extra", "minPip", "limit"];
  var CF = ["name", "solvent", "amt", "amtU", "mw", "salt", "saltN", "water", "labelMw", "purity", "stock", "sol", "top", "unit", "fold", "n", "list", "share"];
  var MAXC = 4;
  var p3 = function (v) { return v == null || !isFinite(v) ? "—" : LM.fmt(v, 4); };
  var conc = function (M) { if (!(M > 0)) return "—"; var c = T.conc(M); return LM.fmt(c.v, 3) + " " + c.u; };
  var ul = function (v) { return v == null || !isFinite(v) ? "—" : v >= 1000 ? LM.fmt(v / 1000, 4) + " mL" : LM.fmt(Math.round(v * 1000) / 1000, 4) + " µL"; };
  var pct = function (v) { return LM.fmt(Math.round(v * 1e6) / 1e6, 3) + "%"; };
  function solvLabel(id) { return (T.SOLVENTS[id] || T.SOLVENTS.dmso).label; }
  function solvShort(id) { return id === "water" ? "water" : solvLabel(id); }

  // ---------------- compound cards ----------------
  function opt(list, v) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); }
  function term(ci, k, name, sym, body, cls) {
    return '<div class="term' + (cls ? " " + cls : "") + '" data-term="' + k + ci + '"><div class="term-head">' + (sym ? '<span class="term-sym">' + sym + "</span>" : "") + '<span class="term-name">' + name + "</span></div>" +
      '<div class="term-body">' + body + '</div><div class="term-msg" data-m="' + k + '"></div></div>';
  }
  function inp(ci, k, label, v, extra) {
    return '<label class="sr" for="' + k + ci + '">' + label + ", compound " + (ci + 1) + '</label><input id="' + k + ci + '" data-k="' + k + '" type="text" autocomplete="off" value="' + esc(v) + '"' + (extra || ' inputmode="decimal"') + ">";
  }
  function sel(ci, k, label, list, v, style) {
    return '<label class="sr" for="' + k + ci + '">' + label + ", compound " + (ci + 1) + '</label><select id="' + k + ci + '" data-k="' + k + '"' + (style ? ' style="' + style + '"' : "") + ">" + opt(list, v) + "</select>";
  }
  function renderComps() {
    var SOLV = Object.keys(T.SOLVENTS).map(function (k) { return [k, T.SOLVENTS[k].label]; });
    var SALTS = T.SALTS.map(function (s) { return [s.id, s.label]; });
    var UNITS = [["nM", "nM"], ["µM", "µM"], ["mM", "mM"]];
    $("comps").innerHTML = st.comps.map(function (c, ci) {
      var u = '<span class="term-unit">';
      return '<fieldset class="dt-comp" data-c="' + ci + '"><legend><span class="dt-num">' + (ci + 1) + "</span> " + esc(c.name || "Compound " + (ci + 1)) + "</legend>" +
        (st.comps.length > 1 ? '<button type="button" class="rc-x dt-rm" data-act="rm" aria-label="Remove compound ' + (ci + 1) + '">×</button>' : "") +
        '<div class="rc-grid is-4">' +
          term(ci, "name", "NAME", "", inp(ci, "name", "Name", c.name, ' placeholder="e.g. Imatinib mesylate" spellcheck="false"'), "term-wide") +
          term(ci, "solvent", "SOLVENT", "", sel(ci, "solvent", "Solvent", SOLV, c.solvent)) +
          term(ci, "amt", "IN THE VIAL", "m", inp(ci, "amt", "Amount in the vial or weighed", c.amt) + sel(ci, "amtU", "Mass unit", [["µg", "µg"], ["mg", "mg"], ["g", "g"]], c.amtU, "max-width:4.6em")) +
          term(ci, "stock", "STOCK", "C", inp(ci, "stock", "Stock concentration, mM", c.stock) + u + "mM</span>") +
        "</div>" +
        '<div class="rc-grid is-4">' +
          term(ci, "mw", "MW, FREE BASE", "M", inp(ci, "mw", "Molecular weight of the free base or free acid, g/mol", c.mw) + u + "g/mol</span>") +
          term(ci, "salt", "SALT OR SOLVATE", "+", sel(ci, "salt", "Salt or solvate", SALTS, c.salt) + '<span class="term-unit">×</span>' + inp(ci, "saltN", "Salt count per drug molecule", c.saltN, ' inputmode="decimal" style="max-width:3.4em"')) +
          term(ci, "water", "WATER (HYDRATE)", "H₂O", inp(ci, "water", "Waters of hydration per drug molecule", c.water) + u + "× H₂O</span>") +
          term(ci, "labelMw", "OR BATCH MW", "", inp(ci, "labelMw", "Batch molecular weight from the label or certificate (optional)", c.labelMw, ' inputmode="decimal" placeholder="optional"') + u + "g/mol</span>") +
        "</div>" +
        '<div class="rc-grid is-4">' +
          term(ci, "top", "TOP DOSE IN THE WELL", "▲", inp(ci, "top", "Top dose, final in the well", c.top) + sel(ci, "unit", "Dose unit", UNITS, c.unit, "max-width:4.6em")) +
          term(ci, "fold", "FOLD", "÷", inp(ci, "fold", "Fold between doses", c.fold)) +
          term(ci, "n", "DOSES", "#", inp(ci, "n", "Number of doses", c.n, ' inputmode="numeric"')) +
          term(ci, "share", "SOLVENT IN THE WELL", "%", inp(ci, "share", "Solvent from this compound in the well, %", c.share) + u + "% v/v</span>") +
        "</div>" +
        '<div class="rc-grid is-4">' +
          term(ci, "list", "OR A LIST OF DOSES", "", inp(ci, "list", "List of doses, same unit as the top dose", c.list, ' placeholder="e.g. 10, 5, 1, 0.5, 0.1" spellcheck="false"'), "term-wide dt-span2") +
          term(ci, "purity", "PURITY", "", inp(ci, "purity", "Purity, %", c.purity) + u + "%</span>") +
          term(ci, "sol", "DISSOLVES UP TO", "", inp(ci, "sol", "Solubility in the solvent, mM (optional)", c.sol, ' inputmode="decimal" placeholder="optional"') + u + "mM</span>") +
        "</div>" +
        '<p class="rc-hint dt-info" data-info></p></fieldset>';
    }).join("");
    $("addComp").hidden = st.comps.length >= MAXC;
  }
  function fill() {
    FIELDS.forEach(function (k) { $(k).value = st[k]; });
    $("design").value = st.design; $("mode").value = st.mode; $("mediumChk").checked = !!st.medium;
    renderComps();
  }
  function read() {
    FIELDS.forEach(function (k) { st[k] = $(k).value; });
    st.design = $("design").value; st.mode = $("mode").value; st.medium = $("mediumChk").checked;
    Array.prototype.forEach.call($("comps").querySelectorAll(".dt-comp"), function (fs) {
      var c = st.comps[+fs.getAttribute("data-c")]; if (!c) return;
      Array.prototype.forEach.call(fs.querySelectorAll("[data-k]"), function (el) { c[el.getAttribute("data-k")] = el.value; });
    });
  }
  function setMsg(id, text) {
    var m = $(id + "m"); if (m) m.textContent = text || "";
    var t = document.querySelector('[data-term="' + id + '"]'); if (t) t.classList.toggle("is-bad", !!text);
  }
  function setCMsg(ci, k, text) {
    var fs = $("comps").querySelector('.dt-comp[data-c="' + ci + '"]'); if (!fs) return;
    var t = fs.querySelector('[data-term="' + k + ci + '"]'); if (!t) return;
    t.querySelector("[data-m]").textContent = text || "";
    t.classList.toggle("is-bad", !!text);
  }

  // ---------------- compute ----------------
  var res = null, opts = null, fws = [];
  var P = function (v) { var x = LM.parse(v); return x == null || isNaN(x) ? null : x; };
  function options() {
    fws = st.comps.map(function (c) { return T.fw({ mw: P(c.mw), salt: c.salt, saltN: P(c.saltN), water: P(c.water), labelMw: P(c.labelMw) }); });
    return {
      comps: st.comps.map(function (c, ci) {
        var amt = P(c.amt), stock = P(c.stock), sol = P(c.sol), pur = P(c.purity);
        return { name: c.name.trim(), solvent: c.solvent, mass: amt > 0 ? amt * (T.MASS[c.amtU] || 1e-3) : null, fw: fws[ci].fw, purity: pur == null ? 100 : pur,
          stock: stock > 0 ? stock * 1e-3 : null, solubility: sol > 0 ? sol * 1e-3 : null, share: P(c.share),
          doses: T.doses({ top: P(c.top), unit: c.unit, fold: P(c.fold), n: P(c.n), list: c.list }) };
      }),
      design: st.design, mode: st.mode, vFinal: P(st.vFinal), vAdd: P(st.vAdd), reps: Math.round(P(st.reps)), plates: Math.round(P(st.plates)),
      extra: P(st.extra) == null ? 0 : P(st.extra), minPip: P(st.minPip), limit: P(st.limit), medium: !!st.medium
    };
  }
  function compute() {
    FIELDS.concat(["design", "mode"]).forEach(function (k) { setMsg(k, ""); });
    st.comps.forEach(function (c, ci) { CF.forEach(function (k) { setCMsg(ci, k, ""); }); });
    opts = options();
    res = T.plan(opts);
    // per-compound info lines and field checks
    Array.prototype.forEach.call($("comps").querySelectorAll(".dt-comp"), function (fs) {
      var ci = +fs.getAttribute("data-c"), c = st.comps[ci], f = fws[ci], o = opts.comps[ci], bits = [];
      fs.querySelector("legend").lastChild.textContent = " " + (c.name.trim() || "Compound " + (ci + 1));
      if (f.fw) {
        bits.push("<b>FW " + LM.fmt(f.fw, 5) + " g/mol</b>" + (f.from === "label" ? " (batch MW)" :
          f.salt.add || f.water ? " = " + LM.fmt(f.base, 5) + (f.salt.add ? " + " + (f.saltN !== 1 ? LM.fmt(f.saltN, 3) + " × " : "") + esc(f.salt.label.split(" (")[0]) + " " + LM.fmt(f.salt.add, 5) : "") + (f.water ? " + " + LM.fmt(f.water, 3) + " × water 18.015" : "") : ""));
        if (f.saltShare > 0.005 && f.from !== "label") bits.push("the salt and water are " + LM.fmt(f.saltShare * 100, 3) + "% of the mass");
        if (o.mass > 0 && o.stock > 0) {
          var mol = o.mass * (o.purity / 100) / f.fw;
          bits.push(LM.fmt(mol * 1e6, 4) + " µmol → <b>" + ul(mol / o.stock * 1e6) + " " + esc(solvShort(c.solvent)) + "</b> for " + LM.fmt(o.stock * 1e3, 4) + " mM");
        }
        if (o.doses && o.doses.length) bits.push(o.doses.length + " doses: " + o.doses.map(conc).join(", "));
      }
      fs.querySelector("[data-info]").innerHTML = bits.join(" · ");
      if (f.mismatch) setCMsg(ci, "labelMw", "free base + salt + water = " + LM.fmt(f.computed, 5) + ": check which form you have");
      if (o.doses && o.doses.length > 24) setCMsg(ci, "n", "24 at most");
    });
    if (!res.ok) {
      var M = { vFinal: "Above zero", reps: "1 or more", plates: "1 or more", extra: "Can't be negative", minPip: "Above zero", limit: "Above zero" };
      res.err.forEach(function (e) {
        if (e.c != null) setCMsg(e.c, e.k === "doses" ? (st.comps[e.c].list.trim() ? "list" : "top") : e.k === "mass" ? "amt" : e.k, e.msg);
        else setMsg(e.k, e.msg || M[e.k]);
      });
    } else {
      res.comps.forEach(function (c) {
        if (c.tooDilute) setCMsg(c.i, "stock", "too weak for the top dose: at least " + LM.fmt(c.dil[0] * 1e3, 3) + " mM");
        if (c.solubility && c.stock > c.solubility * (1 + 1e-9)) setCMsg(c.i, "sol", "the stock is above this");
      });
      if (res.maxOrganic > res.limit + 1e-9) setMsg("limit", "the plan puts " + pct(res.maxOrganic) + " in a well");
    }
    st.comps.forEach(function (c, ci) { if (c.list.trim() && isNaN(T.parseList(c.list))) setCMsg(ci, "list", "numbers only, e.g. 10, 3, 1"); });
    $("vAdd").disabled = st.mode !== "add";
    $("vAdd").closest(".term").classList.toggle("is-off", st.mode !== "add");
    modeHint();
    render();
    LM.save(KEY, st);
    writeHash();
  }
  function modeHint() {
    var V = P(st.vFinal), A = P(st.vAdd), r = res && res.ok ? res : null, h = "";
    if (r && r.auto) h = "Straight into the well would be " + ul(V * Math.min.apply(null, opts.comps.map(function (c) { return c.share; })) / 100) + " per well, below the " + ul(r.minPip) + " you pipette. The plan uses a <b>10× working solution in medium</b> instead: cells in " + ul(V * 0.9) + " + " + ul(V / 10) + ".";
    else if (st.mode === "add" && V > 0 && A > 0 && A <= V) h = "Cells in " + ul(V - A) + " + " + ul(A) + " of a <b>" + LM.fmt(V / A, 3) + "× working solution</b> = " + ul(V) + ".";
    else if (st.mode === "replace" && V > 0) h = "Take the medium off and give each well " + ul(V) + " of drug medium (1×).";
    else if (st.mode === "direct" && V > 0) h = "Each DMSO dilution goes straight into the " + ul(V) + " in the well; mix at once.";
    $("modeHint").innerHTML = h;
  }

  // ---------------- render ----------------
  function doseLabel(c, lv) { return lv >= 0 ? conc(c.doses[lv]) : "—"; }
  function trName(t) {
    if (t.medium) return "Medium only";
    var C = res.comps;
    if (t.vehicle) {
      return "Vehicle" + (res.design === "each" && res.tr.filter(function (x) { return x.vehicle; }).length > 1 ? " for " + t.parts.map(function (p) { return esc(C[p.c].name); }).join(", ") : "");
    }
    var on = t.parts.filter(function (p) { return p.lv >= 0; });
    return on.map(function (p) { return esc(C[p.c].name) + " " + doseLabel(C[p.c], p.lv); }).join(" + ") + (res.design === "matrix" && on.length === 1 ? " alone" : "");
  }
  function solventSummary(t) {
    if (!t.parts.length) return "none";
    var by = {};
    t.parts.forEach(function (p) { var c = res.comps[p.c]; by[c.solvent] = (by[c.solvent] || 0) + c.share; });
    return Object.keys(by).map(function (k) { return pct(by[k]) + " " + solvShort(k); }).join(" + ");
  }
  function srcLabel(c, p) {
    if (p.lv < 0) return "plain " + esc(solvShort(c.solvent));
    if (!c.doseTube) return "—";
    var tb = c.doseTube[p.lv];
    return tb === "stock" ? "stock" : "tube " + tubeName(c, tb);
  }
  function tubeName(c, label) { return esc(c.tag) + (/^P/.test(label) ? "-" : "") + esc(label); }
  function render() {
    var ans = $("ans");
    if (!res.ok) {
      ans.className = "ans is-empty"; $("ansBig").textContent = "—";
      $("ansSay").textContent = "Fill in the marked fields.";
      ["cards", "stockOut", "dilOut", "wellOut", "notes"].forEach(function (id) { $(id).innerHTML = ""; });
      return;
    }
    var r = res, C = r.comps;
    C.forEach(function (c, i) { c.tag = String.fromCharCode(65 + i); });
    var solvs = {}; C.forEach(function (c) { solvs[c.solvent] = 1; });
    var solvName = Object.keys(solvs).length === 1 ? solvShort(C[0].solvent) : "solvent";
    var vehTr = r.tr.filter(function (t) { return t.vehicle; });
    var shares = vehTr.map(function (t) { return t.solventPct; });
    var same = shares.every(function (s) { return Math.abs(s - shares[0]) < 1e-9; });
    ans.className = !r.ready || r.warn.indexOf("overLimit") >= 0 ? "ans is-error" : "ans";
    $("ansBig").innerHTML = (same ? pct(shares[0]) : pct(Math.min.apply(null, shares)) + "–" + pct(Math.max.apply(null, shares))) + ' <span class="eq">' + esc(solvName) + "</span>";
    var first = C.map(function (c) { return "<b>" + ul(c.stockUl) + " " + esc(solvShort(c.solvent)) + "</b> into the " + esc(LM.fmt(c.mass * 1e3 >= 1 ? c.mass * 1e3 : c.mass * 1e6, 4) + (c.mass * 1e3 >= 1 ? " mg" : " µg")) + " of " + esc(c.name) + " (" + LM.fmt(c.stock * 1e3, 4) + " mM)"; });
    $("ansSay").innerHTML = (r.design === "matrix" ? "Every well of the combination, the single drugs and the vehicle control get " : same ? "Every dose and its vehicle control get " : "Each dose has the same solvent as its own vehicle control: ") +
      "<b>" + (same ? pct(shares[0]) : "see below") + " " + esc(solvName) + "</b>" + (r.design === "matrix" ? " (" + C.map(function (c) { return pct(c.share) + " from " + esc(c.name); }).join(" + ") + ")" : "") + ". " +
      "Start with " + first.join(", and ") + ". " + r.totalWells + " wells" + (opts.plates > 1 ? " over " + opts.plates + " plates (" + r.perPlate + " per plate)" : "") + ".";

    $("cards").innerHTML = C.map(function (c) {
      return { k: "STOCK · " + esc(c.name).toUpperCase(), v: "+ " + ul(c.stockUl), s: esc(solvLabel(c.solvent)) + " → " + LM.fmt(c.stock * 1e3, 4) + " mM. " + (c.tooDilute ? "Too weak for the top dose." : c.notEnough ? "Not enough for this plan." : c.aliquot.n + " aliquots of " + ul(c.aliquot.size) + ", one run each"), key: true };
    }).concat([
      { k: "WELLS", v: String(r.totalWells), s: r.tr.length + " treatments × " + opts.reps + " wells" + (opts.plates > 1 ? " × " + opts.plates + " plates" : "") },
      { k: r.mode === "direct" ? "ADD PER WELL" : "WORKING SOLUTION", v: r.mode === "direct" ? ul(r.vFinal * C[0].share / 100) : LM.fmt(r.k, 3) + "×", s: r.mode === "direct" ? "of each " + esc(solvName) + " dilution into " + ul(r.vFinal) : ul(r.vAdd) + " per well, " + pct(r.k * r.maxSolvent) + " " + esc(solvName) + " in it" }
    ]).map(function (c) { return '<div class="dt-card' + (c.key ? " is-key" : "") + '"><div class="k">' + c.k + '</div><div class="v">' + c.v + '</div><div class="s">' + c.s + "</div></div>"; }).join("");

    // A · stock
    $("stockOut").innerHTML = '<thead><tr><th>COMPOUND</th><th class="c-num">FW, g/mol</th><th class="c-num">IN THE VIAL</th><th class="c-num">ADD</th><th class="c-num">STOCK</th><th>ALIQUOTS</th><th class="c-num">THIS PLAN USES</th></tr></thead><tbody>' +
      C.map(function (c) {
        return '<tr><td class="c-wide" data-l="COMPOUND"><b>' + esc(c.tag + " · " + c.name) + "</b><small>" + esc(solvLabel(c.solvent)) + ", " + pct(c.share) + " in the well</small></td>" +
          '<td class="c-num" data-l="FW, g/mol">' + LM.fmt(c.fw, 5) + "</td>" +
          '<td class="c-num" data-l="IN THE VIAL">' + LM.fmt(c.mass * 1e3, 4) + " mg<small>" + LM.fmt(c.moles * 1e6, 4) + " µmol" + (c.purity < 100 ? " at " + LM.fmt(c.purity, 3) + "%" : "") + "</small></td>" +
          '<td class="c-num c-add" data-l="ADD">' + ul(c.stockUl) + " " + esc(solvShort(c.solvent)) + "</td>" +
          '<td class="c-num" data-l="STOCK">' + LM.fmt(c.stock * 1e3, 4) + " mM<small>or weigh " + LM.fmt(c.weigh1mL, 4) + " mg per mL</small></td>" +
          '<td data-l="ALIQUOTS">' + (c.tooDilute ? "—" : c.aliquot.n + " × " + ul(c.aliquot.size) + "<small>" + (c.runs >= 1 ? "enough for " + c.runs + " run" + (c.runs > 1 ? "s" : "") + " of this plan" : "not enough for one run") + "</small>") + "</td>" +
          '<td class="c-num" data-l="THIS PLAN USES">' + (c.tooDilute ? "—" : ul(c.stockUse)) + "</td></tr>";
      }).join("") + "</tbody>";

    // B · dilutions in solvent
    $("dilOut").innerHTML = C.map(function (c) {
      var head = '<p class="rc-k fl-section-gap">B' + (C.length > 1 ? (c.i + 1) : "") + " · DILUTIONS IN " + esc(solvLabel(c.solvent)).toUpperCase() + " · " + esc(c.name).toUpperCase() + " <small>EACH " + LM.fmt(c.mult, 4) + "× ITS DOSE</small></p>";
      if (c.tooDilute) return head + '<p class="note">The top dose needs ' + conc(c.dil[0]) + " in " + esc(solvShort(c.solvent)) + " (" + LM.fmt(c.mult, 4) + "× " + conc(c.doses[0]) + "), more than the " + LM.fmt(c.stock * 1e3, 4) + " mM stock. Make a stock of at least " + LM.fmt(c.dil[0] * 1e3, 3) + " mM, lower the top dose to " + conc(c.stock / c.mult) + ", or raise this compound's solvent share to " + pct(c.doses[0] / c.stock * 100) + ".</p>";
      var rows = [];
      c.doses.forEach(function (d, di) { if (c.doseTube[di] === "stock") rows.push('<tr><td class="c-wide" data-l="TUBE"><b>' + c.tag + (di + 1) + '</b><span class="fl-tag is-best">THE STOCK</span></td><td class="c-num" data-l="IN SOLVENT">' + conc(c.dil[di]) + '</td><td class="c-num" data-l="GIVES IN THE WELL">' + conc(d) + '</td><td data-l="MADE FROM" colspan="4">use the stock as it is</td><td class="c-num" data-l="USED">' + ul(c.need[di]) + "</td></tr>"); });
      c.tubes.forEach(function (tb) {
        rows.push('<tr class="' + (tb.pre ? "is-pre" : "") + '"><td class="c-wide" data-l="TUBE"><b>' + tubeName(c, tb.label) + "</b>" + (tb.pre ? '<span class="fl-tag is-lean">PRE-DILUTION</span>' : "") + "</td>" +
          '<td class="c-num" data-l="IN SOLVENT">' + conc(tb.conc) + "</td>" +
          '<td class="c-num" data-l="GIVES IN THE WELL">' + (tb.pre ? "—" : conc(tb.dose)) + "</td>" +
          '<td data-l="MADE FROM">' + (tb.from === "stock" ? "stock" : tubeName(c, tb.from)) + "<small>1 : " + LM.fmt(tb.fold, 4) + "</small></td>" +
          '<td class="c-num c-add" data-l="TAKE">' + ul(tb.transfer) + "</td>" +
          '<td class="c-num" data-l="+ SOLVENT">' + ul(tb.solvent) + "</td>" +
          '<td class="c-num" data-l="TOTAL">' + ul(tb.total) + "</td>" +
          '<td class="c-num" data-l="USED">' + ul(tb.used) + "</td></tr>");
      });
      return head + '<div class="fl-scroll"><table class="fl-out is-stack dt-dil"><thead><tr><th>TUBE</th><th class="c-num">IN SOLVENT</th><th class="c-num">GIVES IN THE WELL</th><th>MADE FROM</th><th class="c-num">TAKE</th><th class="c-num">+ ' + esc(solvShort(c.solvent)).toUpperCase() + '</th><th class="c-num">TOTAL</th><th class="c-num">USED</th></tr></thead><tbody>' + rows.join("") + "</tbody></table></div>";
    }).join("");

    // C · into the wells
    var direct = r.mode === "direct";
    $("wellK").textContent = direct ? "C · STRAIGHT INTO THE WELLS" : "C · WORKING SOLUTIONS IN MEDIUM (" + LM.fmt(r.k, 3) + "×), " + ul(r.vAdd) + " PER WELL";
    var used = C.filter(function (c) { return r.tr.some(function (t) { return t.parts.some(function (p) { return p.c === c.i; }); }); });
    $("wellOut").innerHTML = "<thead><tr><th>TREATMENT</th>" + (direct ? "" : '<th class="c-num">MEDIUM</th>') +
      used.map(function (c) { return '<th class="c-num">+ ' + esc(c.tag) + (direct ? " PER WELL" : "") + "</th>"; }).join("") +
      (direct ? "" : '<th class="c-num">MAKES</th>') + '<th class="c-num">WELLS</th><th class="c-num">SOLVENT IN WELL</th></tr></thead><tbody>' +
      r.tr.map(function (t) {
        var cells = used.map(function (c) {
          var p = t.parts.filter(function (x) { return x.c === c.i; })[0];
          if (!p) return '<td class="c-num" data-l="+ ' + c.tag + '">—</td>';
          var v = direct ? r.vFinal * c.share / 100 : p.vol;
          return '<td class="c-num c-add" data-l="+ ' + c.tag + '">' + ul(v) + "<small>" + srcLabel(c, p) + "</small></td>";
        }).join("");
        var cls = t.vehicle ? "is-veh" : t.medium ? "is-med" : "";
        return '<tr class="' + cls + '"><td class="c-wide" data-l="TREATMENT"><b>' + trName(t) + "</b>" + (t.vehicle ? '<span class="fl-tag is-best">VEHICLE</span>' : "") + "</td>" +
          (direct ? "" : '<td class="c-num" data-l="MEDIUM">' + ul(t.mediumUl) + "</td>") + cells +
          (direct ? "" : '<td class="c-num" data-l="MAKES">' + ul(t.vw) + (t.scaled ? "<small>wells need " + ul(t.vNeed) + "</small>" : "") + "</td>") +
          '<td class="c-num" data-l="WELLS">' + t.wells + '</td><td class="c-num" data-l="SOLVENT IN WELL">' + solventSummary(t) + "</td></tr>";
      }).join("") + "</tbody>";

    // notes
    var notes = [], W = r.warn;
    var nm = function (pred) { return C.filter(pred).map(function (c) { return esc(c.name); }).join(", "); };
    if (W.indexOf("tooDilute") >= 0) notes.push('<li class="note">' + nm(function (c) { return c.tooDilute; }) + ": the stock is too weak for the top dose at this solvent share. See B.</li>");
    if (W.indexOf("notEnough") >= 0) notes.push('<li class="note">' + nm(function (c) { return c.notEnough; }) + ": the plan needs more stock than the vial makes. Use fewer wells or doses, a lower top dose, or a second vial.</li>");
    if (W.indexOf("overLimit") >= 0) notes.push('<li class="note">Up to <b>' + pct(r.maxOrganic) + "</b> DMSO or ethanol in a well, above the " + pct(r.limit) + " you set. Lower each compound's share (with a stronger stock) or test fewer drugs per well.</li>");
    if (W.indexOf("overHard") >= 0) notes.push('<li class="note">1% solvent or more lowers readouts in every cell type tested (Timm et al. 2013).</li>');
    else if (W.indexOf("aboveTarget") >= 0) notes.push('<li class="note info">' + pct(r.maxOrganic) + " solvent in a well. Many cell lines take it, but 0.25–0.5% already changes readouts in some cell types: keep the vehicle control at exactly the same %.</li>");
    if (W.indexOf("solubility") >= 0) notes.push('<li class="note">' + nm(function (c) { return c.solubility && c.stock > c.solubility * (1 + 1e-9); }) + ": the stock is above the solubility you gave. Make a weaker stock and raise the solvent share if needed.</li>");
    if (W.indexOf("autoWorking") >= 0) notes.push('<li class="note">Straight into the well would mean less than ' + ul(r.minPip) + " per well, so the plan uses a 10× working solution in medium: seed the cells in " + ul(r.vFinal * 0.9) + " and add " + ul(r.vFinal / 10) + ".</li>");
    if (W.indexOf("preDilution") >= 0) notes.push('<li class="note info">Pre-dilutions (P) were put in where one step from the tube above would need less than ' + ul(r.minPip) + ". They are only a way to pipette; they don't go on cells.</li>");
    if (W.indexOf("scaledWorking") >= 0) notes.push('<li class="note info">Some working solutions are larger than the wells need, so the ' + esc(solvName) + " in them is at least " + ul(r.minPip) + ". Use the rest for a spare plate or discard it.</li>");
    if (W.indexOf("strongWorking") >= 0) notes.push('<li class="note">The working solution has over 10% solvent. Hydrophobic drugs may come out of solution when it meets the cells: use a weaker working solution (a larger volume added per well).</li>');
    if (W.indexOf("severalVehicles") >= 0) notes.push('<li class="note info">The compounds have different solvents or shares, so each gets its own vehicle control. Give them the same share to share one.</li>');
    if (W.indexOf("matrixTwo") >= 0) notes.push('<li class="note info">The combination uses the first two compounds; the others are left out.</li>');
    if (W.indexOf("tinyStock") >= 0) notes.push('<li class="note info">' + nm(function (c) { return c.stockUl < 20; }) + ": under 20 µL of stock is hard to handle. Use a lower stock concentration.</li>");
    if (W.indexOf("over96") >= 0) notes.push('<li class="note">' + r.perPlate + " wells per plate: more than a 96-well plate holds. Fewer doses or replicates, or split over plates.</li>");
    else if (W.indexOf("over60") >= 0) notes.push('<li class="note info">' + r.perPlate + " wells per plate: more than the 60 inner wells of a 96-well plate. Fill the edge wells with medium if edge effects matter.</li>");
    notes.push('<li class="note info">Make the dilutions in ' + esc(solvName) + " the day you treat, add them to medium while mixing, and use the working solutions within the hour. Aliquots: single use, frozen, protected from light.</li>");
    $("notes").innerHTML = notes.join("");
  }

  function summary() {
    if (!res || !res.ok) return "";
    var r = res, L = [];
    L.push("Drug treatment plan (" + (r.design === "matrix" ? "combination" : "each compound alone") + ", " + r.totalWells + " wells, " + LM.fmtPlain(r.vFinal, 4) + " uL per well)");
    r.comps.forEach(function (c) {
      L.push(c.tag + ". " + c.name + ": FW " + LM.fmtPlain(c.fw, 5) + " g/mol; add " + LM.fmtPlain(c.stockUl, 4) + " uL " + solvShort(c.solvent) + " to " + LM.fmtPlain(c.mass * 1e3, 4) + " mg -> " + LM.fmtPlain(c.stock * 1e3, 4) + " mM" + (c.aliquot ? "; " + c.aliquot.n + " aliquots of " + c.aliquot.size + " uL" : ""));
      L.push("   doses: " + c.doses.map(function (d) { var q = T.conc(d); return LM.fmtPlain(q.v, 3) + " " + q.u; }).join(", ") + " at " + LM.fmtPlain(c.share, 3) + "% " + solvShort(c.solvent));
      if (c.tooDilute) { L.push("   stock too weak for the top dose"); return; }
      (c.tubes || []).forEach(function (tb) { var q = T.conc(tb.conc); L.push("   " + c.tag + (tb.pre ? "-" : "") + tb.label + (tb.pre ? " (pre-dilution)" : "") + ": " + LM.fmtPlain(tb.transfer, 4) + " uL " + (tb.from === "stock" ? "stock" : c.tag + (/^P/.test(tb.from) ? "-" : "") + tb.from) + " + " + LM.fmtPlain(tb.solvent, 4) + " uL " + solvShort(c.solvent) + " = " + LM.fmtPlain(q.v, 3) + " " + q.u); });
    });
    if (r.mode !== "direct") L.push("Working solutions " + LM.fmtPlain(r.k, 3) + "x in medium, " + LM.fmtPlain(r.vAdd, 4) + " uL per well; vehicle gets the same solvent.");
    L.push("Solvent in every well: " + LM.fmtPlain(r.maxSolvent, 3) + "%");
    return L.join("\n");
  }

  // ---------------- share link ----------------
  function writeHash() {
    try { writeHash.last = "#s=" + btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, st: st })))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
    catch (e) { writeHash.last = ""; }
  }
  function readHash() {
    var m = location.hash.match(/^#s=([\w-]+)/); if (!m) return false;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
      if (o && o.v === 1 && o.st && Array.isArray(o.st.comps)) { st = sane(o.st); return true; }
    } catch (e) { /* bad link */ }
    return false;
  }

  // ---------------- events ----------------
  document.addEventListener("input", function (e) {
    if (!e.target.closest(".lm-page") || e.target.closest(".lm-tour-strip")) return;
    if (e.target.id === "mode" && e.target.value === "replace") { /* nothing to change */ }
    read(); compute();
  });
  document.addEventListener("change", function (e) {
    if (!e.target.closest(".lm-page") || e.target.closest(".lm-tour-strip")) return;
    if (e.target.tagName === "SELECT" || e.target.type === "checkbox") { read(); compute(); }
  });
  $("comps").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-act=rm]"); if (!b) return;
    read(); st.comps.splice(+b.closest(".dt-comp").getAttribute("data-c"), 1);
    if (st.comps.length < 2 && st.design === "matrix") { st.design = "each"; $("design").value = "each"; }
    renderComps(); compute();
  });
  $("addComp").addEventListener("click", function () {
    if (st.comps.length >= MAXC) return;
    read(); st.comps.push(comp({ top: "10", unit: "µM" })); renderComps(); compute();
    $("name" + (st.comps.length - 1)).focus();
  });
  $("print").addEventListener("click", function () { if (window.gtag) window.gtag("event", "treat_print"); window.print(); });
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 2500); }
  $("share").addEventListener("click", function () { LM.copy(location.origin + location.pathname + (writeHash.last || ""), function (ok) { flash(ok ? "LINK COPIED" : "COPY FAILED"); }); });
  $("copyTxt").addEventListener("click", function () { var t = summary(); if (!t) return; LM.copy(t, function (ok) { flash(ok ? "SUMMARY COPIED" : "COPY FAILED"); }); });
  // 2.9 → 5.7: the compounds and their doses, in the first compound's unit
  function ic50Payload() {
    if (!res || !res.ok) return null;
    var unit = st.comps[0].unit || "µM", f = T.UNITS[unit];
    return { from: "drug-treatment", unit: unit, vehicle: pct(res.maxSolvent) + " " + (res.comps.every(function (c) { return c.solvent === res.comps[0].solvent; }) ? solvShort(res.comps[0].solvent) : "solvent"),
      compounds: res.comps.map(function (c, i) {
        var s = st.comps[i], fold = LM.parse(s.fold), list = s.list.trim() ? c.doses.map(function (d) { return +LM.fmtPlain(d / f, 4); }) : null;
        return { name: c.name, top: +LM.fmtPlain(c.doses[0] / f, 4), fold: list ? null : fold, n: c.doses.length, list: list };
      }) };
  }
  $("toIc50").addEventListener("click", function () {
    var data = ic50Payload(); if (!data) return;
    if (window.gtag) window.gtag("event", "treat_to_ic50");
    if (!window.LMH) { location.href = "../ic50/"; return; }
    window.LMH.send("ic50", data, "../ic50/");
  });
  $("clear").addEventListener("click", function () { st = clone(DEF); history.replaceState(null, "", location.pathname); fill(); compute(); });

  // ---------------- start ----------------
  var fromLink = readHash();
  fill(); compute();
  if (fromLink) setTimeout(function () { window.LMH && window.LMH.note("Opened a shared treatment plan. Your own last plan is replaced here; RESET starts fresh.", document.querySelector(".lm-page")); }, 0);

  if (window.LMT_TREAT_TEST) { window.LMT_TREAT_TEST.state = function () { return st; }; window.LMT_TREAT_TEST.result = function () { return res; }; window.LMT_TREAT_TEST.summary = summary; window.LMT_TREAT_TEST.ic50 = ic50Payload; }
  window.LMT_TREAT_EXAMPLE = function () { st = clone(DEF); fill(); compute(); };
})();
