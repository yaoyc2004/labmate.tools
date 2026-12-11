// labmate.tools — 2.7 Buffer Recipe
(function () {
  "use strict";
  var LM = window.LM, R = window.LMR, PH = window.LMPH;
  var KEY = "lm-buffer-v1";
  var $ = function (id) { return document.getElementById(id); };
  var UNITS = [["M", "M"], ["mM", "mM"], ["µM", "µM"], ["w/v", "% w/v"], ["v/v", "% v/v"]];
  var FORMS = [["powder", "powder"], ["liquid", "neat liquid"], ["stock", "stock solution"]];

  function fresh(k) {
    var p = R.clonePreset(k) || R.clonePreset("tgs");
    return { k: p.k, comps: p.comps.map(function (c) { return toRow(c); }), ph: p.ph };
  }
  function toRow(c) {
    return { name: c.name, c: String(c.c), u: c.u, form: c.form, mw: c.mw != null ? String(c.mw) : "", stock: c.stock != null ? String(c.stock) : "", atUse: !!c.atUse, note: c.note || "" };
  }
  function defaults(k) {
    var p = R.preset(k) || R.preset("tgs");
    return { mode: "make", x: String(p.usual), to: "1", v: "1", vu: "1000", recipes: {}, cur: p.k };
  }

  var st = LM.load(KEY);
  if (!st || !st.recipes) st = defaults("tgs");
  var q = new URLSearchParams(location.search);
  if (q.get("preset") && R.preset(q.get("preset"))) { st.cur = q.get("preset"); st.x = String(R.preset(st.cur).usual); st.mode = "make"; }
  function cur() { if (!st.recipes[st.cur]) st.recipes[st.cur] = fresh(st.cur); return st.recipes[st.cur]; }
  function edited(k) {
    var r = st.recipes[k]; if (!r || k === "custom") return false;
    return JSON.stringify(r.comps) !== JSON.stringify(fresh(k).comps);
  }

  // ---------- pH: which recipe rows the buffering species is ----------
  // rows = component indices of the buffering species in the built-in recipe (mix: acid form row first)
  var LINKS = {
    tbs: { buf: "tris", rows: [0], pH: 7.6, method: "titrate", form: "base" },
    tbst: { buf: "tris", rows: [0], pH: 7.6, method: "titrate", form: "base" },
    pbs: { buf: "phosphate", rows: [3, 2], pH: 7.4, method: "mix", acid: "kh2", base: "na2h" },
    pbst: { buf: "phosphate", rows: [3, 2], pH: 7.4, method: "mix", acid: "kh2", base: "na2h" },
    tris88: { buf: "tris", rows: [0], pH: 8.8, method: "titrate", form: "base" },
    tris68: { buf: "tris", rows: [0], pH: 6.8, method: "titrate", form: "base" }
  };
  function phDefaults(k) {
    var L = LINKS[k];
    return { on: !!L && L.method !== "mix", buf: L ? L.buf : "hepes", c: "20", pH: L ? String(L.pH) : "7.4", tu: "25", tp: "25",
      method: L ? L.method : "titrate", form: L && L.form || "", tit: "auto", acid: L && L.acid || "", base: L && L.base || "", salt: "",
      cus: { pk: "7.5", dT: "-0.015", z: "0", mwA: "", mwB: "" } };
  }
  function phs() { var r = cur(); if (!r.phs) r.phs = phDefaults(st.cur); return r.phs; }

  // ---------- presets ----------
  function renderPresets() {
    var groups = [];
    R.PRESETS.forEach(function (p) {
      var g = groups.filter(function (x) { return x.name === p.group; })[0];
      if (!g) groups.push(g = { name: p.group, items: [] });
      g.items.push(p);
    });
    $("presets").innerHTML = groups.map(function (g) {
      return '<div class="rc-group"><span class="rc-k">' + LM.esc(g.name.toUpperCase()) + "</span>" + g.items.map(function (p) {
        return '<button type="button" class="chip' + (edited(p.k) ? " is-edited" : "") + '" data-preset="' + p.k + '" aria-pressed="' + (p.k === st.cur) + '" title="' + LM.esc(p.name) + '">' + LM.esc(p.short) + "</button>";
      }).join("") + "</div>";
    }).join("");
  }

  // ---------- component rows ----------
  function opts(list, val) {
    return list.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === val ? " selected" : "") + ">" + o[1] + "</option>"; }).join("");
  }
  function rowHTML(r, i) {
    var molar = R.isMolar(r.u);
    var needMW = r.form === "powder" && molar, needStock = r.form === "stock" || (r.form === "liquid" && molar);
    var ph = needMW ? "MW g/mol" : needStock ? (molar ? "stock M" : "stock %") : "";
    var val = needMW ? r.mw : needStock ? r.stock : "";
    return '<tr data-i="' + i + '" data-shape="' + shapeKey(r) + '">' +
      '<td class="c-name" data-l="COMPONENT"><label class="sr" for="cn' + i + '">Component ' + (i + 1) + '</label><input id="cn' + i + '" class="cn" type="text" maxlength="60" autocomplete="off" placeholder="Name" value="' + LM.esc(r.name) + '">' + (r.note ? '<span class="c-note">' + LM.esc(r.note) + "</span>" : "") + "</td>" +
      '<td data-l="AT 1×"><div class="cell2"><label class="sr" for="cc' + i + '">Concentration at 1×</label><input id="cc' + i + '" class="num cc" type="text" inputmode="decimal" autocomplete="off" value="' + LM.esc(r.c) + '"><label class="sr" for="cu' + i + '">Unit</label><select id="cu' + i + '" class="cu">' + opts(UNITS, r.u) + "</select></div></td>" +
      '<td data-l="FORM"><label class="sr" for="cf' + i + '">Form</label><select id="cf' + i + '" class="cf">' + opts(FORMS, r.form) + "</select></td>" +
      '<td data-l="MW · STOCK">' + (ph ? '<label class="sr" for="cm' + i + '">' + ph + '</label><input id="cm' + i + '" class="num cm" data-role="' + (needMW ? "mw" : "stock") + '" type="text" inputmode="decimal" autocomplete="off" placeholder="' + ph + '" value="' + LM.esc(val) + '">' : '<span class="muted">—</span>') + "</td>" +
      '<td class="c-use" data-l="AT USE"><input type="checkbox" class="cuse" aria-label="Add at use"' + (r.atUse ? " checked" : "") + "></td>" +
      '<td class="c-out" data-l="AMOUNT">—</td>' +
      '<td class="c-x"><button type="button" class="rc-x" aria-label="Remove component">×</button></td></tr>';
  }
  function renderComps() {
    var r = cur();
    $("comps").innerHTML = r.comps.map(rowHTML).join("");
    $("presetName").textContent = "· " + R.preset(st.cur).name.toUpperCase();
    $("restore").hidden = st.cur === "custom" || !edited(st.cur);
  }
  function readComps() {
    var r = cur();
    Array.prototype.forEach.call(document.querySelectorAll("#comps tr"), function (tr, i) {
      var c = r.comps[i];
      c.name = tr.querySelector(".cn").value; c.c = tr.querySelector(".cc").value;
      c.u = tr.querySelector(".cu").value; c.form = tr.querySelector(".cf").value;
      c.atUse = tr.querySelector(".cuse").checked;
      var m = tr.querySelector(".cm");
      if (m) { if (m.getAttribute("data-role") === "mw") c.mw = m.value; else c.stock = m.value; }
    });
  }
  // a row's shape changed (unit or form) → re-render it so the MW / stock box follows
  function shapeKey(c) { var molar = R.isMolar(c.u); return (c.form === "powder" && molar) + "|" + (c.form === "stock" || (c.form === "liquid" && molar)); }

  // ---------- pH designer ----------
  function phBuffer(p) {
    if (p.buf !== "custom") return PH.buffer(p.buf);
    var c = p.cus, pk = LM.parse(c.pk), dT = LM.parse(c.dT);
    if (pk == null || isNaN(pk) || dT == null || isNaN(dT)) return null;
    var mA = LM.parse(c.mwA), mB = LM.parse(c.mwB);
    return PH.customBuffer({ pk: pk, dT: dT, z: parseInt(c.z, 10) || 0, mwA: mA > 0 ? mA : 0, mwB: mB > 0 ? mB : 0 });
  }
  // the link between the pH designer and this recipe's rows, if the species matches and the rows are molar
  function phLink(p) {
    var L = LINKS[st.cur], comps = cur().comps;
    if (!L || p.buf !== L.buf) return null;
    var C = 0;
    for (var i = 0; i < L.rows.length; i++) {
      var c = comps[L.rows[i]]; if (!c || !R.isMolar(c.u)) return null;
      var v = LM.parse(c.c); if (v == null || isNaN(v) || v < 0) return null;
      C += R.toM(v, c.u);
    }
    return { rows: L.rows, C: C };
  }
  function autoSalt(link) {
    var I = 0;
    cur().comps.forEach(function (c, i) {
      if (link && link.rows.indexOf(i) >= 0) return;
      if (!R.isMolar(c.u) || c.atUse && c.form === "liquid") return;
      var v = LM.parse(c.c); if (v == null || isNaN(v)) return;
      I += PH.saltI(c.name, R.toM(v, c.u));
    });
    return I;
  }
  function formOpts(b, val, filter) {
    return b.forms.filter(filter || function () { return true; }).map(function (f) { return '<option value="' + f.k + '"' + (f.k === val ? " selected" : "") + ">" + LM.esc(f.name) + "</option>"; }).join("");
  }
  function phRender() {
    var p = phs();
    $("phBuf").innerHTML = PH.BUFFERS.map(function (b) {
      return '<option value="' + b.k + '"' + (b.k === p.buf ? " selected" : "") + ">" + LM.esc(b.name) + " · pKa " + b.pk.map(function (x) { return x.toFixed(2); }).filter(function (x) { return Math.abs(x - 7.5) < 4.5; }).join(" / ") + "</option>";
    }).join("") + '<option value="custom"' + (p.buf === "custom" ? " selected" : "") + ">Your own conjugate pair…</option>";
    ["c", "pH", "tu", "tp", "salt"].forEach(function (k) { $({ c: "phC", pH: "phPH", tu: "phTu", tp: "phTp", salt: "phSalt" }[k]).value = p[k]; });
    $("cuPk").value = p.cus.pk; $("cuDt").value = p.cus.dT; $("cuZ").value = p.cus.z; $("cuMa").value = p.cus.mwA; $("cuMb").value = p.cus.mwB;
    phForms();
  }
  // form / titrant selects follow the buffer and the method
  function phForms() {
    var p = phs(), b = phBuffer(p) || PH.customBuffer({ pk: 7, dT: 0, z: 0 });
    var two = b.forms.length >= 2;
    if (!two && p.method === "mix") p.method = "titrate";
    $("phMethod").querySelector('[value="mix"]').disabled = !two;
    $("phMethod").value = p.method;
    if (!P_form(b, p.form)) p.form = b.forms[0].k;
    var hs = b.forms.map(function (f) { return f.h; }), hi = Math.max.apply(null, hs), lo = Math.min.apply(null, hs);
    if (!P_form(b, p.acid) || P_form(b, p.acid).h === lo) p.acid = b.forms.filter(function (f) { return f.h === hi; })[0].k;
    if (!P_form(b, p.base) || P_form(b, p.base).h >= P_form(b, p.acid).h) p.base = b.forms.filter(function (f) { return f.h < P_form(b, p.acid).h; }).sort(function (x, y) { return y.h - x.h; })[0].k;
    $("phForm").innerHTML = formOpts(b, p.form);
    $("phTit").innerHTML = '<option value="auto"' + (p.tit === "auto" ? " selected" : "") + ">Acid or base: picked for you</option>" + PH.TITRANTS.map(function (t) { return '<option value="' + t.k + '"' + (t.k === p.tit ? " selected" : "") + ">" + LM.esc(t.name) + "</option>"; }).join("");
    $("phAcid").innerHTML = formOpts(b, p.acid, function (f) { return f.h > lo; });
    $("phBase").innerHTML = formOpts(b, p.base, function (f) { return f.h < P_form(b, p.acid).h; });
    var mix = p.method === "mix";
    ["phForm", "phTit"].forEach(function (id) { $(id).hidden = mix; });
    ["phAcid", "phBase"].forEach(function (id) { $(id).hidden = !mix; });
    $("phFormsName").textContent = mix ? "ACID FORM + BASE FORM" : "FORM · ACID OR BASE";
    $("phCustom").hidden = p.buf !== "custom";
  }
  function P_form(b, k) { return k ? PH.form(b, k) : null; }
  function phRead() {
    var p = phs();
    p.buf = $("phBuf").value; p.c = $("phC").value; p.pH = $("phPH").value; p.tu = $("phTu").value; p.tp = $("phTp").value; p.salt = $("phSalt").value;
    p.method = $("phMethod").value; p.form = $("phForm").value; p.tit = $("phTit").value; p.acid = $("phAcid").value; p.base = $("phBase").value;
    p.cus = { pk: $("cuPk").value, dT: $("cuDt").value, z: $("cuZ").value, mwA: $("cuMa").value, mwB: $("cuMb").value };
  }
  function num(id, lo, hi, what) {
    var v = LM.parse($(id).value);
    if (v == null) { setMsg(id, "Required"); return NaN; }
    if (isNaN(v)) { setMsg(id, "Not a number"); return NaN; }
    if (v < lo || v > hi) { setMsg(id, what); return NaN; }
    return v;
  }
  // → { off } | { bad, msg } | { plan, b, link, p }
  function phCompute(x, V) {
    var p = phs();
    Array.prototype.forEach.call(document.querySelectorAll("#phOnSeg button"), function (bt) { bt.setAttribute("aria-pressed", String((bt.getAttribute("data-on") === "1") === !!p.on)); });
    $("phBody").hidden = !p.on;
    ["phC", "phPH", "phTu", "phTp", "phSalt", "phBuf", "phForms"].forEach(function (k) { setMsg(k, ""); });
    var L = LINKS[st.cur], link = phLink(p);
    $("phC").disabled = !!link;
    if (link) $("phC").value = LM.fmtPlain(link.C * 1000, 4);
    $("phLink").innerHTML = !p.on ? (R.preset(st.cur).ph ? "The recipe says: " + LM.esc(R.preset(st.cur).ph) + " Choose <b>WORK OUT THE pH</b> for what to add and what the meter should read at your temperature." : "Choose <b>WORK OUT THE pH</b> to add a buffer at a set pH and temperature.")
      : link ? "Uses the " + LM.esc(L.rows.map(function (i) { return cur().comps[i].name; }).join(" and ")) + " row" + (L.rows.length > 1 ? "s" : "") + " of this recipe (" + LM.fmt(link.C * 1000, 4) + " mM at 1×); the recipe below weighs what this works out."
      : L && p.buf !== L.buf ? "This recipe's own buffer rows are left as they are; remove them if you swap to " + LM.esc((phBuffer(p) || { name: "another buffer" }).name) + ". The weighed forms below are added to the recipe."
      : "The weighed forms and the acid or base below are added to the recipe.";
    if (!p.on && L && L.method === "mix" && p.buf === L.buf) {
      var aw = asWritten(L, PH.buffer(L.buf), autoSalt(link), 25);
      if (aw) $("phLink").innerHTML += " As written, this recipe is pH " + phV(aw.pH) + " at 25 °C at 1×.";
    }
    if (!p.on) return { off: true };
    var b = phBuffer(p);
    if (!b) { if (p.buf === "custom") { $("phRes").className = "ph-res is-error"; } return { bad: true, msg: "Type the pKa at 25 °C and dpKa/dT of your pair." }; }
    var C = link ? link.C : num("phC", 1e-9, 5000, "Between 0 and 5000 mM") / 1000;
    if (link && !(C > 0)) { return { bad: true, msg: "The buffer row has no concentration." }; }
    var pH = num("phPH", 0, 14, "Between 0 and 14"), tu = num("phTu", -5, 95, "Between −5 and 95 °C"), tp = num("phTp", -5, 95, "Between −5 and 95 °C");
    var auto = autoSalt(link);
    $("phSalt").placeholder = "auto " + LM.fmtPlain(auto * 1000, 3);
    var salt = $("phSalt").value.trim() === "" ? auto : num("phSalt", 0, 5000, "Between 0 and 5000 mM") / 1000;
    if ([C, pH, tu, tp, salt].some(isNaN)) return { bad: true, msg: "Check the highlighted value." };
    if (isNaN(x) || isNaN(V)) return { bad: true, msg: "Set the strength and volume above." };
    var plan = PH.plan({ b: b, C: C, pH: pH, tUse: tu, tPrep: tp, other: salt, N: x, V: V, method: p.method, form: p.form, titrant: p.tit === "auto" ? null : p.tit, acid: p.acid, base: p.base });
    if (!plan.ok) {
      if (plan.error === "out-of-pair") { setMsg("phForms", "Can't reach this pH"); return { bad: true, msg: "These two forms only reach pH " + LM.fmt(Math.min.apply(null, plan.reach), 3) + "–" + LM.fmt(Math.max.apply(null, plan.reach), 3) + " at " + LM.fmt(tu, 3) + " °C. Pick another pair, or weigh one form and titrate." }; }
      return { bad: true, msg: "Check the pH settings." };
    }
    // a linked row's own MW wins (hydrates)
    if (link && plan.kind === "mix") plan.parts.forEach(function (pt, j) { var c = cur().comps[link.rows[j]]; var mw = c && LM.parse(c.mw); if (pt.g != null && c && c.form === "powder" && mw > 0) { pt.g = pt.mol * mw; pt.mw = mw; } });
    if (link && plan.kind === "titrate") { var c0 = cur().comps[link.rows[0]], mw0 = LM.parse(c0.mw); if (plan.parts[0].g != null && c0.form === "powder" && mw0 > 0 && plan.parts[0].form.k === (L.form || "")) { plan.parts[0].g = plan.parts[0].mol * mw0; plan.parts[0].mw = mw0; } }
    plan.parts.forEach(function (pt) { if (!(pt.mw > 0 || pt.form.mw > 0) && !pt.form.liquid) pt.noMW = true; });
    if (link && plan.kind === "mix" && L.acid === p.acid && L.base === p.base) plan.asWritten = asWritten(L, b, salt, tu);
    plan.at = [4, 25, 37].concat([tu]).filter(function (t, i, a) { return a.indexOf(t) === i; }).sort(function (a, c) { return a - c; }).map(function (t) { return { t: t, pH: PH.solvePH(b, C, plan.cat, plan.an, t, salt).pH }; });
    return { plan: plan, b: b, link: link, p: p, C: C, salt: salt };
  }
  // pH of a two-form recipe as written (rows[0] = acid form, rows[1] = base form)
  function asWritten(L, b, salt, t) {
    var A = cur().comps[L.rows[0]], B = cur().comps[L.rows[1]];
    if (!A || !B || !R.isMolar(A.u) || !R.isMolar(B.u)) return null;
    var ca = R.toM(LM.parse(A.c), A.u), cb = R.toM(LM.parse(B.c), B.u);
    if (!(ca >= 0) || !(cb >= 0) || !(ca + cb > 0)) return null;
    var ions = ca * PH.form(b, L.acid).ion + cb * PH.form(b, L.base).ion;
    return { ca: ca, cb: cb, pH: PH.solvePH(b, ca + cb, Math.max(0, ions), Math.max(0, -ions), t, salt).pH };
  }
  function partText(pt) {
    if (pt.noMW) return pt.mol > 0 ? "MW?" : "—";
    if (pt.mL != null) return volText(pt.mL);
    return pt.g >= 1 ? LM.fmt(pt.g, 4) + " g" : LM.show(pt.g, LM.MASS, 3);
  }
  function phT(t) { return LM.fmt(t, 3) + " °C"; }
  function phV(v) { return v.toFixed(2); }
  // lines the recipe card shows for the pH designer: [{name, v, sub}]
  function phLines(r) {
    var pl = r.plan, out = pl.parts.filter(function (pt) { return pt.mol > 0 || pl.kind === "titrate"; }).map(function (pt) {
      return { name: pt.form.name, v: partText(pt), sub: LM.fmt(pt.c * 1000, 4) + " mM at 1×" + (pt.form.liquid ? " · neat ≈ " + pt.form.liquid + " M" : pt.form.mw ? " · MW " + LM.fmt(pt.mw || pt.form.mw, 6) : "") };
    });
    return out;
  }
  function titLine(pl) {
    if (pl.kind !== "titrate" || pl.tiny) return null;
    return { name: pl.titrant.name, v: "≈ " + volText(pl.mL), sub: "add about 90%, then finish to pH " + phV(pl.meter) + " on the meter" };
  }
  function phStepText(pl) {
    if (pl.kind === "titrate") return pl.tiny ? "No acid or base needed: check the meter reads pH " + phV(pl.meter) + " at " + phT(pl.tPrep) + "." : "Adjust to pH " + phV(pl.meter) + " on the meter at " + phT(pl.tPrep) + " (" + (pl.need === "acid" ? "add acid" : "add base") + ").";
    return "No titration: the meter should read pH " + phV(pl.meter) + " at " + phT(pl.tPrep) + ". Small differences are normal; trim with a drop of the acid or base form.";
  }
  function showPH(r) {
    var el = $("phRes");
    if (!r || r.off) { el.innerHTML = ""; el.className = "ph-res"; return; }
    if (r.bad) { el.className = "ph-res is-error"; el.innerHTML = '<div class="ph-big">' + LM.esc(r.msg) + "</div>"; return; }
    el.className = "ph-res";
    var pl = r.plan, N = pl.N, b = r.b;
    var what = N === 1 ? "the 1× buffer" : "the " + strength(N) + " stock";
    var h = '<div class="ph-big">Set ' + LM.esc(what) + " to <b>pH " + phV(pl.meter) + "</b> at " + LM.esc(phT(pl.tPrep)) + "</div>";
    var say = "So that the 1× is pH " + phV(pl.pH) + " at " + phT(pl.tUse) + ".";
    if (N !== 1 && Math.abs(pl.meter1x - pl.meter) > 0.005) say += " Diluting to 1× lowers the ionic strength, so the stock and the 1× read differently.";
    if (pl.tPrep !== pl.tUse) say += " The 1× reads pH " + phV(pl.meter1x) + " at " + phT(pl.tPrep) + " and pH " + phV(pl.pH) + " once at " + phT(pl.tUse) + ".";
    if (pl.kind === "titrate" && !pl.tiny) say += " " + LM.esc(pl.parts[0].form.name) + " alone starts at about pH " + phV(pl.startPH) + "; you need ≈ " + volText(pl.mL) + " " + pl.titrant.name + " (" + LM.fmt(pl.mol * 1000, 3) + " mmol).";
    if (pl.kind === "mix") say += " " + Math.round((1 - pl.x) * 1000) / 10 + "% " + pl.parts[0].form.name + " and " + Math.round(pl.x * 1000) / 10 + "% " + pl.parts[1].form.name + ": " + pl.parts.map(function (pt) { return partText(pt); }).join(" + ") + ".";
    if (pl.asWritten) say += " The recipe as written (" + LM.fmt(pl.asWritten.ca * 1000, 4) + " mM " + pl.parts[0].form.name + ", " + LM.fmt(pl.asWritten.cb * 1000, 4) + " mM " + pl.parts[1].form.name + ") would be pH " + phV(pl.asWritten.pH) + " at " + phT(pl.tUse) + ".";
    h += '<p class="ph-say">' + LM.esc(say) + "</p>";
    h += '<p class="rc-k">THE SAME 1× BUFFER AT</p><div class="ph-temps">' + pl.at.map(function (a) { return '<span class="' + (a.t === pl.tUse ? "is-target" : "") + '">' + LM.esc(phT(a.t)) + " · pH " + phV(a.pH) + "</span>"; }).join("") + "</div>";
    h += '<dl class="ph-facts">' +
      "<div><dt>pKa′ AT " + LM.esc(phT(pl.tUse)).toUpperCase() + ", 1×</dt><dd>" + pl.pKa.toFixed(2) + "</dd></div>" +
      "<div><dt>pKa AT I = 0, " + LM.esc(phT(pl.tUse)).toUpperCase() + "</dt><dd>" + pl.pKaUse0.toFixed(2) + (pl.tUse !== 25 ? " (" + b.pk[pl.pKaIdx].toFixed(2) + " at 25 °C)" : "") + "</dd></div>" +
      "<div><dt>dpKa/dT</dt><dd>" + (pl.dpKadT >= 0 ? "+" : "−") + Math.abs(pl.dpKadT).toFixed(4) + " /°C</dd></div>" +
      "<div><dt>IONIC STRENGTH, 1×</dt><dd>" + LM.fmt(pl.I * 1000, 3) + " mM</dd></div>" +
      "<div><dt>BUFFER CAPACITY β, 1×</dt><dd>" + LM.fmt(pl.beta * 1000, 3) + " mM/pH</dd></div>" +
      "</dl>";
    var notes = [];
    if (pl.warn.indexOf("range") >= 0) notes.push('<li class="note">pH ' + phV(pl.pH) + " is more than 1 unit from the pKa′ (" + pl.pKa.toFixed(2) + "): " + LM.esc(b.name) + " barely buffers here. Pick another buffer under WHICH BUFFER?</li>");
    else if (pl.warn.indexOf("edge") >= 0) notes.push('<li class="note">pH ' + phV(pl.pH) + " is near the edge of " + LM.esc(b.name) + "'s range (pKa′ " + pl.pKa.toFixed(2) + "); buffering is weak on this side.</li>");
    if (pl.warn.indexOf("ionic") >= 0) notes.push('<li class="note">Ionic strength above 0.5 M (' + LM.fmt(Math.max(pl.I, pl.Iprep), 3) + " M in what you make): the activity correction is approximate here. Check the pH of the 1× after dilution.</li>");
    if (pl.warn.indexOf("temp") >= 0) notes.push('<li class="note">The pKa data are good from about 0 to 60 °C.</li>');
    if (Math.abs(pl.tUse - pl.tPrep) >= 5 && Math.abs(pl.dpKadT) >= 0.015) notes.push('<li class="note info">' + LM.esc(b.name) + " moves " + Math.abs(pl.dpKadT).toFixed(3) + " pH per °C. Set the pH at " + LM.esc(phT(pl.tPrep)) + " to the number above, not to " + phV(pl.pH) + ".</li>");
    if (pl.kind === "titrate" && !pl.tiny && pl.mL > 0.1 * pl.V) notes.push('<li class="note">That much ' + LM.esc(pl.titrant.name) + " is over 10% of the volume. Use a stronger acid or base.</li>");
    if (b.custom) notes.push('<li class="note info">Custom pair: pKa(T) from your dpKa/dT; charges taken as the acid form ' + (b.z > 0 ? "+" : "") + b.z + ", base form " + (b.z - 1 > 0 ? "+" : "") + (b.z - 1) + ".</li>");
    else if (b.note) notes.push('<li class="note info">' + LM.esc(b.name) + ": " + LM.esc(b.note) + "</li>");
    notes.push('<li class="note info">Calibrate the meter at ' + LM.esc(phT(pl.tPrep)) + ". Temperature compensation (ATC) corrects the electrode, not the buffer's own change with temperature.</li>");
    h += '<ul class="notes">' + notes.join("") + "</ul>";
    el.innerHTML = h;
  }
  function recRender() {
    var p = phs(), pH = LM.parse(p.pH), t = LM.parse(p.tu);
    if (pH == null || isNaN(pH) || t == null || isNaN(t)) { $("recList").innerHTML = '<li><span class="r-empty">Type a target pH and temperature.</span></li>'; return; }
    var list = PH.recommend({ pH: pH, t: t, metal: $("rfMetal").checked, uv: $("rfUv").checked, cold: $("rfCold").checked, redox: $("rfRedox").checked, I: 0.1 }).slice(0, 6);
    $("recSum").textContent = list.length ? "Best fit at pH " + phV(pH) + ", " + phT(t) + ": " + list.slice(0, 3).map(function (r) { return r.name; }).join(", ") : "Nothing within 1 unit of pH " + phV(pH);
    $("recList").innerHTML = list.length ? list.map(function (r) {
      return '<li><span class="r-n">' + LM.esc(r.name) + "<small>pKa′ " + r.pKa.toFixed(2) + " at " + LM.esc(phT(t)) + " · |dpKa/dT| " + r.dT.toFixed(3) + "</small></span>" +
        '<span class="r-d">' + r.why.map(function (w) { return '<span class="ok">' + LM.esc(w) + "</span>"; }).concat(r.bad.map(function (w) { return '<span class="bad">' + LM.esc(w) + "</span>"; })).join(" · ") + (r.why.length || r.bad.length ? " · " : "") + LM.esc(r.note) + "</span>" +
        '<button type="button" class="r-use" data-use="' + r.k + '" aria-pressed="' + (r.k === p.buf) + '">' + (r.k === p.buf ? "IN USE" : "USE") + "</button></li>";
    }).join("") : '<li><span class="r-empty">No buffer here has a pKa within 1 unit of pH ' + LM.esc(phV(pH)) + " at " + LM.esc(phT(t)) + ".</span></li>";
  }

  // ---------- compute ----------
  function setMsg(id, text) {
    $(id + "m").textContent = text || "";
    document.querySelector('[data-term="' + id + '"]').classList.toggle("is-bad", !!text);
  }
  function pos(id) {
    var v = LM.parse($(id).value);
    if (v == null) { setMsg(id, "Required"); return NaN; }
    if (isNaN(v)) { setMsg(id, "Not a number"); return NaN; }
    if (v <= 0) { setMsg(id, "Must be above zero"); return NaN; }
    return v;
  }
  function amountText(a) {
    if (a.kind === "mass") return a.g >= 1 ? LM.fmt(a.g, 4) + " g" : LM.show(a.g, LM.MASS, 3);
    return LM.show(a.mL / 1000, LM.VOL, 4);
  }
  function volText(mL) { return LM.show(mL / 1000, LM.VOL, 4); }
  function strength(x) { return LM.fmt(x, 3) + "×"; }

  var last = null;
  function parsedComps(markBad) {
    var r = cur(), bad = false;
    var list = r.comps.map(function (c, i) {
      var tr = document.querySelectorAll("#comps tr")[i];
      var cv = LM.parse(c.c), mw = LM.parse(c.mw), sv = LM.parse(c.stock);
      var o = { name: c.name || "Component " + (i + 1), c: cv, u: c.u, form: c.form, mw: mw, stock: sv, atUse: c.atUse };
      var blank = cv == null && !c.name;
      var cOk = blank || (cv != null && !isNaN(cv) && cv >= 0);
      var formOk = blank || !(c.form === "powder" && c.u === "v/v");
      if (tr && markBad) {
        tr.querySelector(".cc").closest("td").classList.toggle("is-bad", !cOk);
        tr.querySelector(".cf").closest("td").classList.toggle("is-bad", !formOk);
      }
      if (!cOk || !formOk) bad = true;
      if (blank) o.blank = true;
      return o;
    }).filter(function (o) { return !o.blank; });
    return { list: list, bad: bad };
  }

  function update() {
    readComps(); phRead();
    st.mode = st.mode === "dilute" ? "dilute" : "make";
    st.x = $("x").value; st.to = $("to").value; st.v = $("v").value; st.vu = $("vu").value;
    LM.save(KEY, st);
    ["x", "to", "v"].forEach(function (k) { setMsg(k, ""); });
    Array.prototype.forEach.call(document.querySelectorAll("#modeSeg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === st.mode)); });
    var dil = st.mode === "dilute";
    $("toTerm").hidden = !dil;
    $("xName").textContent = dil ? "STOCK YOU HAVE" : "STRENGTH TO MAKE";
    $("outHead").textContent = dil ? "AT USE" : "AMOUNT";
    $("toDilute").hidden = dil;
    $("restore").hidden = st.cur === "custom" || !edited(st.cur);
    Array.prototype.forEach.call(document.querySelectorAll("#presets .chip"), function (b) { b.classList.toggle("is-edited", edited(b.getAttribute("data-preset"))); });

    var pc = parsedComps(true);
    var x = pos("x"), V = pos("v"), to = dil ? pos("to") : 1;
    var phr = phCompute(x, isNaN(V) ? NaN : V * parseFloat(st.vu));
    showPH(phr); recRender();
    phr = phr && phr.plan ? phr : null;
    Array.prototype.forEach.call(document.querySelectorAll("#comps .c-out"), function (td) { td.textContent = "—"; td.classList.remove("is-bad"); });
    if (pc.bad || isNaN(x) || isNaN(V) || isNaN(to)) return empty("Check the highlighted value.", true);
    if (!pc.list.length) return empty("Add a component", false, "Type a name and its concentration at 1×.");
    V = V * parseFloat(st.vu);
    if (dil) {
      if (to > x) { setMsg("to", "Above the stock strength"); return empty("Check the highlighted value.", true); }
      var d = R.diluteStock({ from: x, to: to, V: V, components: pc.list });
      if (!d.ok) return empty(d.errors[0].error === "no-room" ? "The additions don't fit" : "Check the at-use rows.", true);
      last = { mode: "dilute", d: d, x: x, to: to, V: V, list: pc.list, ph: phr };
      showDilute(d, x, to, V, pc.list);
    } else {
      var m = R.makeFromComponents({ components: pc.list, x: x, V: V, includeAtUse: x === 1 });
      if (!m.ok) {
        var rows = document.querySelectorAll("#comps tr");
        m.errors.forEach(function (e) {
          var real = cur().comps.map(function (c, i) { return i; }).filter(function (i) { var c = cur().comps[i]; return !(LM.parse(c.c) == null && !c.name); });
          if (e.i != null && rows[real[e.i]]) rows[real[e.i]].querySelector(".c-out").textContent = e.error === "mw" ? "MW?" : e.error === "stock" ? "stock?" : e.error === "over-stock" ? "stock too weak" : "?";
        });
        var e0 = m.errors[0];
        return empty(e0.error === "no-room" ? "The liquids add up to more than the volume" : e0.error === "over-stock" ? "A stock is weaker than the strength you want" : "Fill in the MW or stock for each row", true,
          e0.error === "no-room" ? "Make a weaker stock or use more concentrated stock solutions." : e0.error === "over-stock" ? "Use a stronger stock solution, weigh it as a powder, or make a lower strength." : "");
      }
      last = { mode: "make", m: m, x: x, V: V, list: pc.list, ph: phr };
      showMake(m, x, V, phr);
    }
  }

  function empty(big, isErr, say) {
    last = null;
    $("ans").classList.toggle("is-error", !!isErr); $("ans").classList.toggle("is-empty", !isErr);
    $("ansBig").textContent = big; $("ansSay").textContent = say || "";
    ["copy", "print", "toDilute"].forEach(function (id) { $(id).disabled = true; });
    $("out").innerHTML = ""; $("notes").innerHTML = "";
  }
  function name() { var p = R.preset(st.cur); return st.cur === "custom" ? "custom buffer" : p.short; }
  function phStep() { return R.preset(st.cur).ph || ""; }
  function li(label, v, sub) {
    return '<li><input type="checkbox" aria-label="Done: ' + LM.esc(label) + '"><span class="n">' + LM.esc(label) + (sub ? "<small>" + LM.esc(sub) + "</small>" : "") + '</span><span class="v">' + LM.esc(v) + "</span></li>";
  }
  function subFor(c) {
    if (c.form === "powder") return R.isMolar(c.u) ? LM.fmt(c.c, 4) + " " + c.u + " at 1× · MW " + LM.fmt(c.mw, 6) : LM.fmt(c.c, 4) + "% w/v at 1×";
    if (c.form === "stock") return "from " + LM.fmt(c.stock, 4) + (R.isMolar(c.u) ? " M" : "%") + " stock";
    return R.isMolar(c.u) ? "neat, " + LM.fmt(c.stock, 4) + " M" : "neat";
  }
  function done() { ["copy", "print"].forEach(function (id) { $(id).disabled = false; }); $("ans").classList.remove("is-empty", "is-error"); }

  // the weigh lines of a made recipe, with the pH designer's forms and acid/base in place of linked rows
  function makeLines(m, ph) {
    var real = cur().comps.map(function (c, i) { return i; }).filter(function (i) { var c = cur().comps[i]; return !(LM.parse(c.c) == null && !c.name); });
    var linked = ph && ph.link ? ph.link.rows : [], put = false, lines = [];
    var phL = ph ? phLines(ph) : [], tl = ph ? titLine(ph.plan) : null;
    m.rows.forEach(function (r, j) {
      if (r.skipped) return;
      if (linked.indexOf(real[j]) >= 0) { if (!put) { lines = lines.concat(phL); put = true; } return; }
      lines.push({ name: r.cmp.name, v: amountText(r.amount), sub: subFor(r.cmp) });
    });
    if (ph && !put) lines = lines.concat(phL);
    return { lines: lines, tit: tl };
  }
  function showMake(m, x, V, ph) {
    done(); $("toDilute").disabled = x <= 1;
    var rows = document.querySelectorAll("#comps tr"), notes = [];
    var real = cur().comps.map(function (c, i) { return i; }).filter(function (i) { var c = cur().comps[i]; return !(LM.parse(c.c) == null && !c.name); });
    var linked = ph && ph.link ? ph.link.rows : [];
    m.rows.forEach(function (r, j) {
      var td = rows[real[j]] && rows[real[j]].querySelector(".c-out");
      if (!td) return;
      var li_ = linked.indexOf(real[j]);
      if (li_ >= 0) { var pts = ph.plan.parts; td.textContent = ph.plan.kind === "mix" ? (pts[li_] ? partText(pts[li_]) : "—") : li_ === 0 ? partText(pts[0]) : "—"; return; }
      td.textContent = r.skipped ? "at use" : amountText(r.amount);
    });
    var title = strength(x) + " " + name();
    $("ansBig").textContent = volText(V) + " of " + title;
    var ml = makeLines(m, ph);
    var skipped = m.rows.filter(function (r) { return r.skipped; });
    $("ansSay").innerHTML = ml.lines.map(function (l) { return "<b>" + LM.esc(l.v) + "</b> " + LM.esc(l.name); }).join(", ") +
      (ml.tit ? ", " + LM.esc(ph.plan.kind === "titrate" ? (ph.plan.need === "acid" ? "acid" : "base") : "") + " to pH " + phV(ph.plan.meter) + " at " + LM.esc(phT(ph.plan.tPrep)) + " (≈ " + LM.esc(volText(ph.plan.mL)) + " " + LM.esc(ph.plan.titrant.name) + ")" : "") +
      ", made up to " + LM.esc(volText(V)) + "." +
      (skipped.length ? " " + LM.esc(skipped.map(function (r) { return r.cmp.name; }).join(" and ")) + " go in when you dilute it." : "");
    var h = '<section class="rc-card"><div class="rc-card-h"><b>' + LM.esc(title) + "</b><span>" + LM.esc(volText(V)) + "</span></div><ol class=\"rc-steps\">";
    h += '<li class="sep">DISSOLVE IN ABOUT ' + LM.esc(volText(V * 0.8)).toUpperCase() + " WATER</li>";
    ml.lines.forEach(function (l) { h += li(l.name, l.v, l.sub); });
    var phTxt = ph ? phStepText(ph.plan) : phStep();
    if (phTxt) h += '<li class="sep">' + LM.esc(phTxt.toUpperCase()) + "</li>";
    if (ml.tit) h += li(ml.tit.name, ml.tit.v, ml.tit.sub);
    h += '<li class="total"><span></span><span class="n">MAKE UP TO</span><span class="v">' + LM.esc(volText(V)) + "</span></li></ol>";
    if (ph) h += '<p class="rc-card-foot">pH ' + phV(ph.plan.pH) + " at " + LM.esc(phT(ph.plan.tUse)) + " once diluted to 1×" + (x !== 1 ? "" : "") + ". " + LM.esc(ph.b.name) + " " + LM.fmt(ph.C * 1000, 4) + " mM at 1×.</p>";
    if (skipped.length) h += '<p class="rc-card-foot">At use, per 1× litre: ' + skipped.map(function (r) { var a = R.componentAmount(r.cmp, 1, 1000); return LM.esc(r.cmp.name) + " " + (a.error ? "?" : LM.esc(amountText(a))); }).join(", ") + ". <b>NOW DILUTE IT →</b> works it out for your volume.</p>";
    h += "</section>";
    $("out").innerHTML = h;
    var pre = R.preset(st.cur);
    if (pre && pre.usual > 1 && x > pre.usual) notes.push('<li class="note">Stronger than the usual ' + pre.usual + "× stock for " + LM.esc(pre.short) + ". Check that it dissolves and stays in solution.</li>");
    var weigh = m.rows.filter(function (r) { return !r.skipped; });
    weigh.forEach(function (r) {
      if (r.amount.kind === "mass" && r.amount.g > 0 && r.amount.g < 0.01) notes.push('<li class="note">' + LM.esc(r.cmp.name) + ": " + LM.esc(amountText(r.amount)) + " is hard to weigh well. Make more, or add it from a stock solution.</li>");
      if (r.amount.kind === "volume" && r.amount.mL > 0 && r.amount.mL < 0.002) notes.push('<li class="note">' + LM.esc(r.cmp.name) + ": " + LM.esc(amountText(r.amount)) + " is hard to pipette accurately.</li>");
    });
    if (m.liquids > V * 0.5) notes.push('<li class="note info">Liquids take ' + Math.round(m.liquids / V * 100) + "% of the volume; dissolve the powders in the water left.</li>");
    $("notes").innerHTML = notes.join("");
    $("printHead").innerHTML = "<b>" + LM.esc(title) + "</b> · " + LM.esc(volText(V)) + " · " + new Date().toLocaleDateString() + " · labmate.tools/tools/buffer-recipes";
  }

  function showDilute(d, x, to, V, list) {
    done();
    var rows = document.querySelectorAll("#comps tr");
    var real = cur().comps.map(function (c, i) { return i; }).filter(function (i) { var c = cur().comps[i]; return !(LM.parse(c.c) == null && !c.name); });
    d.adds.forEach(function (a) { var td = rows[real[a.i]] && rows[real[a.i]].querySelector(".c-out"); if (td) td.textContent = amountText(a.amount); });
    var title = strength(to) + " " + name();
    $("ansBig").textContent = volText(d.stockV) + " of " + strength(x) + " in " + volText(V);
    $("ansSay").innerHTML = "Take <b>" + LM.esc(volText(d.stockV)) + "</b> of the " + strength(x) + " stock" +
      d.adds.map(function (a) { return ", <b>" + LM.esc(amountText(a.amount)) + "</b> " + LM.esc(a.cmp.name); }).join("") +
      " and <b>" + LM.esc(volText(d.water)) + "</b> water for " + LM.esc(volText(V)) + " of " + LM.esc(title) + ".";
    var h = '<section class="rc-card"><div class="rc-card-h"><b>' + LM.esc(title) + "</b><span>" + LM.esc(volText(V)) + " FROM " + strength(x) + "</span></div><ol class=\"rc-steps\">";
    h += li("Water", volText(d.water), "");
    h += li(strength(x) + " " + name() + " stock", volText(d.stockV), "1 part in " + LM.fmt(x / to, 4));
    d.adds.forEach(function (a) { h += li(a.cmp.name, amountText(a.amount), subFor(a.cmp)); });
    h += '<li class="total"><span></span><span class="n">TOTAL</span><span class="v">' + LM.esc(volText(V)) + "</span></li></ol></section>";
    $("out").innerHTML = h;
    var notes = [];
    if (list.some(function (c) { return c.atUse && /methanol/i.test(c.name); })) notes.push('<li class="note info">Add methanol to the diluted buffer, not to the stock; mixing warms it, so chill before use.</li>');
    if (list.some(function (c) { return c.atUse && /tween|triton|np-40/i.test(c.name); })) notes.push('<li class="note info">Detergents are viscous: cut the pipette tip or weigh it (Tween-20 is about 1.1 g/mL), and rinse the tip in the buffer.</li>');
    $("notes").innerHTML = notes.join("");
    $("printHead").innerHTML = "<b>" + LM.esc(title) + "</b> · " + LM.esc(volText(V)) + " · " + new Date().toLocaleDateString() + " · labmate.tools/tools/buffer-recipes";
  }

  function recipeText() {
    if (!last) return "";
    var L = [];
    if (last.mode === "make") {
      var m = last.m, ml = makeLines(m, last.ph);
      L.push(volText(last.V) + " of " + strength(last.x) + " " + R.preset(st.cur).name);
      ml.lines.forEach(function (l) { L.push("  " + l.name + "\t" + l.v); });
      var pt = last.ph ? phStepText(last.ph.plan) : phStep();
      if (pt) L.push("  " + pt);
      if (ml.tit) L.push("  " + ml.tit.name + "\t" + ml.tit.v);
      if (last.ph) L.push("  → pH " + phV(last.ph.plan.pH) + " at " + phT(last.ph.plan.tUse) + " at 1×");
      L.push("  Make up to " + volText(last.V) + " with water.");
      var sk = m.rows.filter(function (r) { return r.skipped; });
      if (sk.length) L.push("  At use: " + sk.map(function (r) { return r.cmp.name; }).join(", ") + ".");
    } else {
      var d = last.d;
      L.push(volText(last.V) + " of " + strength(last.to) + " " + R.preset(st.cur).name + " from " + strength(last.x));
      L.push("  Water\t" + volText(d.water));
      L.push("  " + strength(last.x) + " stock\t" + volText(d.stockV));
      d.adds.forEach(function (a) { L.push("  " + a.cmp.name + "\t" + amountText(a.amount)); });
    }
    L.push("labmate.tools/tools/buffer-recipes");
    return L.join("\n");
  }

  // ---------- events ----------
  function choose(k) {
    readComps(); st.cur = k;
    var p = R.preset(k); st.x = String(st.mode === "dilute" ? p.usual : p.usual); $("x").value = st.x;
    renderPresets(); renderComps(); phRender(); update();
  }
  $("x").value = st.x; $("to").value = st.to; $("v").value = st.v; $("vu").value = st.vu;
  renderPresets(); renderComps();
  $("presets").addEventListener("click", function (e) { var b = e.target.closest("[data-preset]"); if (b) choose(b.getAttribute("data-preset")); });
  $("comps").addEventListener("input", update);
  $("comps").addEventListener("change", function (e) {
    var tr = e.target.closest("tr"); if (!tr) return;
    var c = cur().comps[+tr.getAttribute("data-i")];
    readComps();
    if (shapeKey(c) !== tr.getAttribute("data-shape")) renderComps();
    update();
  });
  $("comps").addEventListener("click", function (e) {
    var b = e.target.closest(".rc-x"); if (!b) return;
    readComps(); cur().comps.splice(+b.closest("tr").getAttribute("data-i"), 1); renderComps(); update();
  });
  $("addComp").addEventListener("click", function () {
    readComps(); cur().comps.push({ name: "", c: "", u: "mM", form: "powder", mw: "", stock: "", atUse: false, note: "" });
    renderComps(); update(); var n = document.querySelectorAll("#comps .cn"); n[n.length - 1].focus();
  });
  $("restore").addEventListener("click", function () { var keep = cur().phs; st.recipes[st.cur] = fresh(st.cur); if (keep) st.recipes[st.cur].phs = keep; renderPresets(); renderComps(); update(); });
  ["x", "to", "v", "vu"].forEach(function (id) { $(id).addEventListener("input", update); $(id).addEventListener("change", update); });
  $("modeSeg").addEventListener("click", function (e) {
    var b = e.target.closest("[data-mode]"); if (!b) return;
    st.mode = b.getAttribute("data-mode"); update();
  });
  $("toDilute").addEventListener("click", function () {
    st.mode = "dilute"; $("to").value = "1"; update();
    $("modeSeg").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("out").addEventListener("change", function (e) { if (e.target.type === "checkbox") e.target.closest("li").classList.toggle("is-done", e.target.checked); });
  $("clear").addEventListener("click", function () { st = defaults("tgs"); $("x").value = st.x; $("to").value = st.to; $("v").value = st.v; $("vu").value = st.vu; renderPresets(); renderComps(); phRender(); update(); });
  $("copy").addEventListener("click", function () {
    LM.copy(recipeText(), function (ok) { $("copied").textContent = ok ? "Copied" : "Copy failed"; setTimeout(function () { $("copied").textContent = ""; }, 2000); });
  });
  $("print").addEventListener("click", function () { window.print(); });
  // pH designer
  $("phOnSeg").addEventListener("click", function (e) { var b = e.target.closest("[data-on]"); if (!b) return; phs().on = b.getAttribute("data-on") === "1"; update(); });
  ["phC", "phPH", "phTu", "phTp", "phSalt", "cuPk", "cuDt", "cuMa", "cuMb"].forEach(function (id) { $(id).addEventListener("input", update); });
  ["phBuf", "phMethod", "phAcid", "cuZ"].forEach(function (id) { $(id).addEventListener("change", function () { phRead(); phForms(); update(); }); });
  ["phForm", "phTit", "phBase"].forEach(function (id) { $(id).addEventListener("change", update); });
  Array.prototype.forEach.call(document.querySelectorAll(".ph-chips"), function (g) {
    g.addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; $(g.getAttribute("data-for")).value = b.getAttribute("data-t"); update(); });
  });
  ["rfMetal", "rfUv", "rfCold", "rfRedox"].forEach(function (id) { $(id).addEventListener("change", recRender); });
  $("recList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-use]"); if (!b) return;
    phRead(); var p = phs(); p.buf = b.getAttribute("data-use"); p.form = ""; p.acid = ""; p.base = "";
    var L = LINKS[st.cur]; if (!(L && L.buf === p.buf) && !(LM.parse(p.c) > 0)) p.c = "20";
    phRender(); update(); $("phBuf").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  phRender();
  update();
  window.LMT_BUF = { state: function () { return st; }, last: function () { return last; }, text: recipeText, ph: function () { return last && last.ph ? last.ph.plan : null; } };
})();
