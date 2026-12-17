// labmate.tools — 2.10 Matrigel & BME Calculator: the page. Maths in gel-core.js (window.LMGel).
(function () {
  "use strict";
  var LM = window.LM, G = window.LMGel;
  var KEY = "lm-matrigel-v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;

  var DEF = {
    lot: "8.6", product: "Matrigel", lotNo: "", aliquot: "500",
    tmode: "mgml", target: "7", prevLot: "10.4", prevPct: "70",
    dome: "50", cellMode: "ul", cellUl: "5", cells: "5000", density: "1e6",
    plate: "24", domesPerWell: "1", wells: "24", plates: "1", extra: "15", floor: "7",
    cmode: "ugcm2", cvalue: "8.7", cplate: "6", cvol: "1", cwells: "6", cplates: "2", cextra: "10",
    vial: "10", loss: "100", date: "",
    rows: [{ label: "Domes · one 24-well plate", size: "1500", count: "2" }, { label: "Coating · two 6-well plates", size: "150", count: "6" }, { label: "Domes · small runs", size: "500", count: "" }]
  };
  var FIELDS = ["lot", "product", "lotNo", "aliquot", "tmode", "target", "prevLot", "prevPct", "dome", "cellMode", "cellUl", "cells", "density",
    "plate", "domesPerWell", "wells", "plates", "extra", "floor", "cmode", "cvalue", "cplate", "cvol", "cwells", "cplates", "cextra", "vial", "loss", "date"];
  var CVALUE = { ugcm2: ["COATING", "µg/cm²", "8.7"], coa: ["CoA DILUTION FACTOR", "µL / 25 mL", "300"], ugml: ["IN THE COATING SOLUTION", "µg/mL", "100"], ratio: ["DILUTE 1 :", "", "100"], layer: ["GEL LAYER", "µL/cm²", "50"] };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function sane(s) {
    if (!s || typeof s !== "object") return clone(DEF);
    Object.keys(DEF).forEach(function (k) { if (s[k] === undefined || s[k] === null) s[k] = clone(DEF[k]); });
    if (!Array.isArray(s.rows)) s.rows = clone(DEF.rows);
    s.rows = s.rows.slice(0, 12).map(function (r) { return { label: String(r.label || ""), size: String(r.size == null ? "" : r.size), count: String(r.count == null ? "" : r.count) }; });
    return s;
  }
  var st = sane(LM.load(KEY));

  var P = function (v) { var x = LM.parse(v); return x == null || isNaN(x) ? null : x; };
  var ul = function (v) { return v == null || !isFinite(v) ? "—" : v >= 1000 ? LM.fmt(v / 1000, 4) + " mL" : LM.fmt(Math.round(v * 100) / 100, v < 100 ? 3 : 4) + " µL"; };
  var mgml = function (v) { return v == null || !isFinite(v) ? "—" : LM.fmt(v, 3) + " mg/mL"; };
  var mg = function (v) { return v == null || !isFinite(v) ? "—" : v < 1 ? LM.fmt(v * 1000, 3) + " µg" : LM.fmt(v, 3) + " mg"; };
  var num = function (v, s) { return LM.fmt(v, s || 4); };

  // plate selects + reference table
  ["plate", "cplate"].forEach(function (id) {
    $(id).innerHTML = G.PLATES.filter(function (p) { return id === "cplate" || p.domes > 0; })
      .map(function (p) { return '<option value="' + p.id + '">' + esc(p.label) + "</option>"; }).join("");
  });
  $("plateRows").innerHTML = G.PLATES.map(function (p) {
    var cv = p.coat >= 1 ? LM.fmt(p.coat, 3) + " mL" : LM.fmt(p.coat * 1000, 3) + " µL";
    return "<tr><th scope=\"row\">" + esc(p.label) + "</th><td>" + LM.fmt(p.area, 3) + "</td><td>" + cv + (p.coatSrc ? "" : " <i>est.</i>") + "</td><td>" +
      (p.domes ? p.domes + " × " + p.dome + " µL" + (p.domeSrc ? "" : " <i>est.</i>") : "—") + "</td></tr>";
  }).join("");

  function fill() {
    FIELDS.forEach(function (k) { $(k).value = st[k]; });
    renderRows();
  }
  function read() {
    FIELDS.forEach(function (k) { st[k] = $(k).value; });
    Array.prototype.forEach.call($("rows").querySelectorAll("tr"), function (tr, i) {
      var r = st.rows[i]; if (!r) return;
      Array.prototype.forEach.call(tr.querySelectorAll("[data-k]"), function (el) { r[el.getAttribute("data-k")] = el.value; });
    });
  }
  function renderRows() {
    $("rows").innerHTML = st.rows.map(function (r, i) {
      return '<tr data-r="' + i + '"><td><label class="sr" for="rl' + i + '">Tube ' + (i + 1) + ' is for</label><input id="rl' + i + '" data-k="label" type="text" autocomplete="off" value="' + esc(r.label) + '" placeholder="e.g. Domes · one plate"></td>' +
        '<td class="c-num"><label class="sr" for="rs' + i + '">µL per tube, row ' + (i + 1) + '</label><input id="rs' + i + '" data-k="size" class="num" type="text" inputmode="decimal" autocomplete="off" value="' + esc(r.size) + '"></td>' +
        '<td class="c-num"><label class="sr" for="rc' + i + '">Tubes, row ' + (i + 1) + ' (empty fills the vial)</label><input id="rc' + i + '" data-k="count" class="num" type="text" inputmode="numeric" autocomplete="off" value="' + esc(r.count) + '" placeholder="fill"></td>' +
        '<td class="c-x"><button type="button" class="rc-x" data-act="rm" aria-label="Remove row ' + (i + 1) + '">×</button></td></tr>';
    }).join("");
    $("addRow").disabled = st.rows.length >= 12;
  }
  function setMsg(id, text) {
    var m = $(id + "m"); if (m) m.textContent = text || "";
    var t = document.querySelector('[data-term="' + id + '"]'); if (t) t.classList.toggle("is-bad", !!text);
  }
  function show(id, on) { var t = document.querySelector('[data-term="' + id + '"]'); if (t) t.hidden = !on; }

  // ---------------- compute ----------------
  var dome = null, coat = null, ali = null;
  function compute() {
    FIELDS.forEach(function (k) { setMsg(k, ""); });
    var lot = P(st.lot), plate = G.plate(st.plate) || G.PLATES[2];

    // which fields show
    var tm = st.tmode;
    show("target", tm !== "prev"); show("prevLot", tm === "prev"); show("prevPct", tm === "prev");
    $("targetName").textContent = tm === "pct" ? "OF THIS LOT IN THE DOME" : "FINAL IN THE DOME";
    $("targetUnit").textContent = tm === "pct" ? "% v/v" : "mg/mL";
    show("cellUl", st.cellMode === "ul"); show("cells", st.cellMode === "count"); show("density", st.cellMode === "count");
    var cv = CVALUE[st.cmode] || CVALUE.ugcm2;
    $("cvalueName").textContent = cv[0]; $("cvalueUnit").textContent = cv[1];
    show("cvol", st.cmode !== "layer");

    dome = G.dome({ lot: lot, target: { mode: tm, value: P(st.target), prevLot: P(st.prevLot), prevPct: P(st.prevPct) }, dome: P(st.dome),
      cellMode: st.cellMode, cellUl: P(st.cellUl), cells: P(st.cells), density: P(st.density),
      plate: st.plate, domesPerWell: P(st.domesPerWell), wells: P(st.wells), plates: P(st.plates), extra: P(st.extra), floor: P(st.floor), aliquot: P(st.aliquot) });
    if (!dome.ok) (dome.err || []).forEach(function (e) { setMsg(e.k, e.msg); });
    if (P(st.floor) != null && !(P(st.floor) > 0)) setMsg("floor", "Above zero");
    if (st.aliquot.trim() && !(P(st.aliquot) > 0)) setMsg("aliquot", "Above zero");

    coat = G.coat({ lot: lot, mode: st.cmode, value: P(st.cvalue), plate: st.cplate, volPerWell: P(st.cvol), wells: P(st.cwells), plates: P(st.cplates), extra: P(st.cextra) });
    if (!coat.ok) coat.err.forEach(function (e) { setMsg(e.k, e.msg); });

    ali = G.aliquots({ vial: P(st.vial), lot: lot, loss: P(st.loss), rows: st.rows.map(function (r) { return { label: r.label.trim(), size: P(r.size), count: r.count.trim() === "" ? null : P(r.count) }; }) });
    Array.prototype.forEach.call($("rows").querySelectorAll("tr"), function (tr) { tr.classList.remove("is-bad"); Array.prototype.forEach.call(tr.querySelectorAll("td"), function (td) { td.classList.remove("is-bad"); }); });
    if (!ali.ok) ali.err.forEach(function (e) {
      if (e.row != null) { var tr = $("rows").children[e.row]; if (tr) tr.children[e.k === "size" ? 1 : 2].classList.add("is-bad"); }
      else setMsg(e.k, e.msg);
    });

    lotHint(lot);
    renderDome(); renderCoat(); renderAli();
    LM.save(KEY, st);
    writeHash();
  }
  function lotHint(lot) {
    var h = "";
    if (lot > 0) {
      if (lot >= 18) h = "A high-concentration lot: dilute it to the mg/mL you want, or use it as it is for firm domes.";
      else if (lot > 13) h = "Over 13 mg/mL: very thick undiluted, so pipette it slowly with cold wide-bore tips.";
      else if (lot < 7) h = "Below the usual 7 to 12 mg/mL for standard Matrigel. Check the CoA for this lot.";
      else h = "50% of this lot is <b>" + mgml(lot / 2) + "</b>; 100% with 10% cell suspension is " + mgml(lot * 0.9) + ".";
    } else h = "The protein concentration is on the lot's certificate of analysis (CoA), found by lot number on the vendor's site.";
    $("lotHint").innerHTML = h;
  }

  function renderDome() {
    var a = $("ans"), r = dome;
    a.classList.toggle("is-error", !r.ok); a.classList.remove("is-empty");
    var notes = [];
    if (!r.ok) {
      if (r.infeasible) {
        $("ansBig").textContent = "Too dilute: at most " + mgml(r.maxConc);
        $("ansSay").innerHTML = "The cells bring " + ul(r.cellUl) + " into a " + ul(r.dome) + " dome. Even with no medium, this lot only reaches <b>" + mgml(r.maxConc) + "</b>. Bring the cells in at most <b>" + ul(r.cellMax) + "</b> per dome (spin them down and take off more liquid), lower the target, or use a more concentrated lot.";
      } else if (r.tooHigh) {
        $("ansBig").textContent = "Above the lot";
        $("ansSay").innerHTML = "This lot is " + mgml(r.lot) + "; a dome can't be more concentrated than the gel itself. Lower the target, or use a high-concentration lot.";
      } else {
        $("ansBig").textContent = "Check the red fields";
        $("ansSay").textContent = "Give the lot's mg/mL, what you want in the dome, the dome volume, the cells and the plate.";
      }
      $("cards").innerHTML = ""; $("domeOut").innerHTML = ""; $("domeNotes").innerHTML = ""; $("domeHint").innerHTML = "";
      return;
    }
    $("ansBig").innerHTML = ul(r.gelUl) + " gel + " + ul(r.mediumUl) + " medium + " + ul(r.cellUl) + " cells";
    $("ansSay").innerHTML = "One " + ul(r.dome) + " dome at <b>" + mgml(r.final) + "</b> (" + LM.fmt(r.pctOfLot, 3) + "% of this lot). For " + r.n + " domes + " + LM.fmt(r.extra, 3) + "%: <b>" + ul(r.total.gel) + " of gel</b>" + (r.thaw ? ", thaw <b>" + r.thaw + " × " + ul(r.aliquot) + "</b>" : "") + ".";
    var cards = [
      ["FINAL IN THE DOME", mgml(r.final), LM.fmt(r.pctOfLot, 3) + "% v/v of " + mgml(r.lot), r.final < r.floor],
      ["GEL FOR THE RUN", ul(r.total.gel), mg(r.mg) + " protein", true],
      ["DOMES", String(r.n), (G.plate(st.plate) || {}).label ? st.domesPerWell + " × " + st.wells + " wells × " + st.plates + " plate" + (P(st.plates) > 1 ? "s" : "") : ""],
      ["THAW", r.thaw ? r.thaw + " × " + ul(r.aliquot) : "—", r.thaw ? ul(r.spare) + " spare" : "set YOUR ALIQUOTS HOLD"]
    ];
    $("cards").innerHTML = cards.map(function (c) { return '<div class="mg-card' + (c[3] ? " is-key" : "") + '"><div class="k">' + c[0] + '</div><div class="v">' + c[1] + '</div><div class="s">' + c[2] + "</div></div>"; }).join("");
    var cellLabel = st.cellMode === "count" ? "Cells (" + num(r.cellsPerDome, 3) + " per dome)" : "Cell suspension";
    var rows = [
      ["1", "Medium (cold)", r.mediumUl, r.total.medium, "on ice"],
      ["2", cellLabel, r.cellUl, r.total.cells, r.totalCells ? num(r.totalCells, 3) + " cells" : "the pellet's leftover liquid counts"],
      ["3", "Gel, " + esc(st.product) + " " + mgml(r.lot), r.gelUl, r.total.gel, "add last, cold tips"],
    ];
    $("domeOut").innerHTML = '<thead><tr><th scope="col">ADD, IN THIS ORDER</th><th scope="col" class="c-num">PER DOME</th><th scope="col" class="c-num">FOR ' + r.n + " + " + LM.fmt(r.extra, 3) + '%</th><th scope="col">NOTE</th></tr></thead><tbody>' +
      rows.map(function (x) { return '<tr><td data-l="ADD" class="c-wide"><b>' + x[0] + " · " + x[1] + '</b></td><td class="c-num" data-l="PER DOME">' + ul(x[2]) + '</td><td class="c-num c-add" data-l="FOR THE RUN">' + ul(x[3]) + '</td><td data-l="NOTE"><small>' + x[4] + "</small></td></tr>"; }).join("") +
      '<tr class="is-total"><td data-l="" class="c-wide">Dome mix</td><td class="c-num" data-l="PER DOME">' + ul(r.dome) + '</td><td class="c-num" data-l="FOR THE RUN">' + ul(r.total.mix) + '</td><td data-l="NOTE"><small>' + mgml(r.final) + "</small></td></tr></tbody>";
    var W = r.warn;
    if (W.indexOf("noGel") >= 0) notes.push('<li class="note"><b>' + mgml(r.final) + " may not gel.</b> Corning gives 3 mg/mL as the point where Matrigel forms a gel. Domes need more: raise the gel share or use less liquid with the cells.</li>");
    else if (W.indexOf("soft") >= 0) notes.push('<li class="note"><b>' + mgml(r.final) + " is a soft dome</b>, below the " + mgml(r.floor) + " you set. Expect domes to flatten or dissolve before the next passage. The most this lot can give with these cells is " + mgml(r.maxConc) + ".</li>");
    if (W.indexOf("pctUsed") >= 0) notes.push('<li class="note info">' + LM.fmt(P(st.target), 3) + "% of this lot is " + mgml(r.final) + ". The same % of the next lot will be a different gel: note the mg/mL in your protocol, not the %.</li>");
    if (st.tmode === "prev") notes.push('<li class="note info">Your last lot at ' + LM.fmt(P(st.prevPct), 3) + "% gave " + mgml(r.target) + ". With this lot that takes <b>" + LM.fmt(r.pctOfLot, 3) + "%</b> gel, not " + LM.fmt(P(st.prevPct), 3) + "%.</li>");
    if (W.indexOf("thick") >= 0) notes.push('<li class="note info">Over 13 mg/mL is very thick: pipette slowly with cold wide-bore tips, and expect more to stay in the tips.</li>');
    if (W.indexOf("lotOdd") >= 0) notes.push('<li class="note info">' + mgml(r.lot) + " is outside the usual ranges (standard Matrigel 7 to 12, high concentration 18 to 22 mg/mL). Check the number on the CoA.</li>");
    if (W.indexOf("wetCells") >= 0) notes.push('<li class="note info">The cells bring ' + LM.fmt(r.cellUl / r.dome * 100, 3) + "% of the dome's volume. Less liquid on the pellet leaves more room for gel.</li>");
    if (W.indexOf("tinyDome") >= 0) notes.push('<li class="note info">Domes under 5 µL dry out fast: keep the plate humid and add medium soon after they set.</li>');
    notes.push('<li class="note info">Keep the gel, tips and tubes on ice: it starts to gel above 10 °C. Mix medium and cells, add the gel last, pipette without bubbles, set the domes 15 to 30 min at 37 °C (upside down helps them stay round), then add warm medium.</li>');
    $("domeNotes").innerHTML = notes.join("");
    $("domeHint").innerHTML = r.n + " domes: " + st.domesPerWell + " per well × " + st.wells + " wells × " + st.plates + " plate" + (P(st.plates) > 1 ? "s" : "") + ".";
  }

  function renderCoat() {
    var r = coat, notes = [];
    if (!r.ok) { $("coatOut").innerHTML = ""; $("coatNotes").innerHTML = '<li class="note">Check the red fields above.</li>'; $("coatHint").innerHTML = ""; return; }
    var p = r.plate, what = p.wells > 1 ? "well" : p.label.split(" ").slice(-1)[0];
    var rows;
    if (r.mode === "layer") {
      rows = [["Gel, undiluted (cold)", ul(r.gelPerWell), ul(r.gel)]];
      $("coatHint").innerHTML = "A gel layer: " + LM.fmt(P(st.cvalue), 3) + " µL/cm² × " + LM.fmt(p.area, 3) + " cm² per " + what + ", spread cold, set 30 min at 37 °C." + (r.ugcm2 ? " That is " + LM.fmt(r.ugcm2, 3) + " µg/cm²." : "");
    } else {
      rows = [["Cold medium (DMEM/F-12 or PBS)", ul(r.diluent / r.units / (1 + r.extra / 100)), ul(r.diluent)], ["Gel (cold)", ul(r.gel / r.units / (1 + r.extra / 100)), ul(r.gel)]];
      var bits = [LM.fmt(r.solution, 4) + " mL of coating solution, " + ul(P(st.cvol) * 1000) + " per " + what];
      if (r.ugml != null) bits.push(LM.fmt(r.ugml, 3) + " µg/mL");
      if (r.ugcm2 != null) bits.push("<b>" + LM.fmt(r.ugcm2, 3) + " µg/cm²</b>");
      bits.push("1:" + LM.fmt(1 / r.frac, 3));
      $("coatHint").innerHTML = bits.join(" · ");
    }
    $("coatOut").innerHTML = '<thead><tr><th scope="col">WHAT</th><th scope="col" class="c-num">PER ' + what.toUpperCase() + '</th><th scope="col" class="c-num">FOR ' + r.units + " + " + LM.fmt(r.extra, 3) + '%</th></tr></thead><tbody>' +
      rows.map(function (x) { return '<tr><td data-l="WHAT"><b>' + x[0] + '</b></td><td class="c-num" data-l="PER ' + what.toUpperCase() + '">' + x[1] + '</td><td class="c-num c-add" data-l="FOR THE RUN">' + x[2] + "</td></tr>"; }).join("") +
      (r.mg != null ? '<tr class="is-total"><td data-l="WHAT">Protein</td><td class="c-num" data-l="PER ' + what.toUpperCase() + '">' + mg(r.mg / r.units / (1 + r.extra / 100)) + '</td><td class="c-num" data-l="FOR THE RUN">' + mg(r.mg) + "</td></tr>" : "") + "</tbody>";
    var W = r.warn;
    if (W.indexOf("notThin") >= 0 || W.indexOf("gels") >= 0) notes.push('<li class="note">That much gel in the coating solution will set as a gel, not a thin coat. For a gel layer pick <b>A GEL LAYER</b>; for a thin coating use less gel.</li>');
    if (W.indexOf("lowVolume") >= 0) notes.push('<li class="note">' + LM.fmt(r.volPerCm2, 3) + " µL/cm² may not cover the well evenly; Corning's thin coating uses 50 µL/cm² or more.</li>");
    if (W.indexOf("oddDensity") >= 0) notes.push('<li class="note info">' + LM.fmt(r.ugcm2, 3) + " µg/cm² is far from the usual thin coating (around 5 to 20 µg/cm²). Check the units.</li>");
    if (W.indexOf("oddCoa") >= 0) notes.push('<li class="note info">Corning hESC-qualified dilution factors are typically 270 to 350 µL per 25 mL. Check the CoA.</li>');
    if (W.indexOf("noGel") >= 0) notes.push('<li class="note">Below 3 mg/mL the layer may not set.</li>');
    if (r.mode === "coa" && r.ugcm2 == null) notes.push('<li class="note info">Type the lot\'s mg/mL at the top to see the µg/cm² this gives.</li>');
    notes.push('<li class="note info">Coat for 1 h at room temperature or 30 min at 37 °C; take the solution off just before plating, and don\'t let the well dry. Coated plates keep up to a week at 4 °C, sealed.</li>');
    $("coatNotes").innerHTML = notes.join("");
  }

  function runSizes() {
    return {
      dome: dome && dome.ok ? G.nice(dome.total.gel) : null,
      coat: coat && coat.ok ? G.nice(coat.gel) : null
    };
  }
  function renderAli() {
    var r = ali, notes = [];
    if (!r.ok) { $("aliOut").innerHTML = ""; $("labels").innerHTML = ""; $("aliNotes").innerHTML = '<li class="note">Check the red fields above.</li>'; return; }
    var lot = P(st.lot);
    $("aliOut").innerHTML = '<thead><tr><th scope="col">FOR</th><th scope="col" class="c-num">µL PER TUBE</th><th scope="col" class="c-num">TUBES</th><th scope="col" class="c-num">GEL</th><th scope="col" class="c-num">PROTEIN PER TUBE</th></tr></thead><tbody>' +
      r.rows.map(function (x) { return '<tr><td data-l="FOR" class="c-wide"><b>' + esc(x.label || "Tube " + (x.i + 1)) + "</b>" + (x.auto ? '<span class="fl-tag is-best">FILLS THE VIAL</span>' : "") + '</td><td class="c-num" data-l="µL PER TUBE">' + ul(x.size) + '</td><td class="c-num c-add" data-l="TUBES">' + x.n + '</td><td class="c-num" data-l="GEL">' + ul(x.n * x.size) + '</td><td class="c-num" data-l="PROTEIN PER TUBE">' + mg(x.mg) + "</td></tr>"; }).join("") +
      '<tr class="is-total"><td data-l="" class="c-wide">Total</td><td class="c-num" data-l=""></td><td class="c-num" data-l="TUBES">' + r.tubes + '</td><td class="c-num" data-l="GEL">' + ul(r.used) + '</td><td class="c-num" data-l="LEFT">' + (r.left >= 0 ? ul(r.left) + " left" : ul(-r.left) + " short") + "</td></tr></tbody>";
    var head = esc(st.product) + (st.lotNo.trim() ? " · lot " + esc(st.lotNo.trim()) : "");
    var labs = [];
    r.rows.forEach(function (x) { for (var j = 0; j < Math.min(x.n, 60); j++) labs.push('<div class="mg-label"><b>' + head + "</b><span>" + ul(x.size) + (lot > 0 ? " · " + mgml(lot) + " · " + mg(x.mg) : "") + "</span><span>" + esc(x.label || "") + "</span><span>" + esc(st.date.trim() || "date: ______") + "</span></div>"); });
    $("labels").innerHTML = labs.join("");
    var W = r.warn;
    if (W.indexOf("over") >= 0) notes.push('<li class="note">These tubes need ' + ul(r.used) + ", more than the " + ul(r.usable) + " you can get from the vial. Fewer or smaller tubes.</li>");
    if (W.indexOf("twoFill") >= 0) notes.push('<li class="note info">Only the first row with no number of tubes fills the vial; give the others a number.</li>');
    if (W.indexOf("roomLeft") >= 0) notes.push('<li class="note info">' + ul(r.left) + " is left over. Leave one row's TUBES empty to fill the vial with that size.</li>");
    if (W.indexOf("manyTubes") >= 0) notes.push('<li class="note info">' + r.tubes + " tubes is a long session: aliquot fast on ice and change tips every few tubes, or split the vial over two people.</li>");
    var rs = runSizes();
    if (rs.dome || rs.coat) notes.push('<li class="note info">From the plan above: one dome run is ' + (rs.dome ? ul(dome.total.gel) + " (a " + ul(rs.dome) + " tube)" : "—") + "; one coating run is " + (rs.coat ? ul(coat.gel) + " (a " + ul(rs.coat) + " tube)" : "—") + ".</li>");
    notes.push('<li class="note info">Thaw the vial overnight on ice in the fridge. Pre-chill tubes, tips and a rack; work on ice, quickly. Freeze at −20 °C or −70 °C in a non-defrosting freezer, and thaw each tube once.</li>');
    $("aliNotes").innerHTML = notes.join("");
  }

  function summary() {
    var L = [], r = dome;
    L.push("Matrigel / BME plan · " + st.product + (st.lotNo.trim() ? " lot " + st.lotNo.trim() : "") + " · " + LM.fmtPlain(P(st.lot), 4) + " mg/mL");
    if (r && r.ok) {
      L.push("Domes: " + LM.fmtPlain(r.dome, 4) + " uL at " + LM.fmtPlain(r.final, 3) + " mg/mL (" + LM.fmtPlain(r.pctOfLot, 3) + "% of this lot)");
      L.push("  per dome: " + LM.fmtPlain(r.gelUl, 4) + " uL gel + " + LM.fmtPlain(r.mediumUl, 4) + " uL medium + " + LM.fmtPlain(r.cellUl, 4) + " uL cells");
      L.push("  " + r.n + " domes + " + LM.fmtPlain(r.extra, 3) + "%: " + LM.fmtPlain(r.total.gel, 4) + " uL gel, " + LM.fmtPlain(r.total.medium, 4) + " uL medium, " + LM.fmtPlain(r.total.cells, 4) + " uL cells" + (r.thaw ? "; thaw " + r.thaw + " x " + LM.fmtPlain(r.aliquot, 4) + " uL" : ""));
    }
    if (coat && coat.ok) {
      L.push("Coating: " + coat.units + " x " + coat.plate.label + (coat.mode === "layer" ? " well(s), gel layer: " + LM.fmtPlain(coat.gel, 4) + " uL gel" :
        ": " + LM.fmtPlain(coat.gel, 4) + " uL gel in " + LM.fmtPlain(coat.solution, 4) + " mL cold medium") + (coat.ugcm2 != null ? " (" + LM.fmtPlain(coat.ugcm2, 3) + " ug/cm2)" : ""));
    }
    if (ali && ali.ok) L.push("Aliquots: " + ali.rows.map(function (x) { return x.n + " x " + LM.fmtPlain(x.size, 4) + " uL" + (x.label ? " (" + x.label + ")" : ""); }).join(", ") + "; " + LM.fmtPlain(ali.left, 4) + " uL left");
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
      if (o && o.v === 1 && o.st) { st = sane(o.st); return true; }
    } catch (e) { /* bad link */ }
    return false;
  }

  // ---------------- events ----------------
  function inPage(e) { return e.target.closest(".lm-page") && !e.target.closest(".lm-tour-strip"); }
  document.addEventListener("input", function (e) { if (!inPage(e)) return; read(); compute(); });
  document.addEventListener("change", function (e) {
    if (!inPage(e) || e.target.tagName !== "SELECT") return;
    read();
    var p;
    if (e.target.id === "plate" && (p = G.plate(st.plate))) { st.domesPerWell = String(p.domes); st.dome = String(p.dome); st.wells = String(p.wells); fill(); }
    if (e.target.id === "cplate" && (p = G.plate(st.cplate))) { st.cvol = String(p.coat); st.cwells = String(p.wells); fill(); }
    if (e.target.id === "cmode") { st.cvalue = CVALUE[st.cmode][2]; fill(); }
    compute();
  });
  $("rows").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-act=rm]"); if (!b) return;
    read(); st.rows.splice(+b.closest("tr").getAttribute("data-r"), 1); renderRows(); compute();
  });
  function addRow(r) { if (st.rows.length >= 12) return; read(); st.rows.push(r); renderRows(); compute(); }
  $("addRow").addEventListener("click", function () { addRow({ label: "", size: "500", count: "" }); $("rl" + (st.rows.length - 1)).focus(); });
  $("addDome").addEventListener("click", function () {
    var s = runSizes(); if (!s.dome) return;
    addRow({ label: "Domes · " + dome.n + " × " + LM.fmtPlain(dome.dome, 3) + " µL", size: String(s.dome), count: "1" });
  });
  $("addCoat").addEventListener("click", function () {
    var s = runSizes(); if (!s.coat) return;
    addRow({ label: "Coating · " + coat.units + " × " + coat.plate.label.replace(/ plate$/, "") + (coat.units > 1 && coat.plate.wells > 1 ? " wells" : ""), size: String(s.coat), count: "1" });
  });
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 2500); }
  $("print").addEventListener("click", function () { if (window.gtag) window.gtag("event", "gel_print"); document.body.classList.remove("mg-print-ali"); window.print(); });
  $("printAli").addEventListener("click", function () {
    if (window.gtag) window.gtag("event", "gel_print_aliquots");
    document.body.classList.add("mg-print-ali"); window.print();
    setTimeout(function () { document.body.classList.remove("mg-print-ali"); }, 500);
  });
  $("share").addEventListener("click", function () { LM.copy(location.origin + location.pathname + (writeHash.last || ""), function (ok) { flash(ok ? "LINK COPIED" : "COPY FAILED"); }); });
  $("copyTxt").addEventListener("click", function () { LM.copy(summary(), function (ok) { flash(ok ? "SUMMARY COPIED" : "COPY FAILED"); }); });
  $("clear").addEventListener("click", function () { st = clone(DEF); history.replaceState(null, "", location.pathname); fill(); compute(); });

  // ---------------- start ----------------
  var fromLink = readHash();
  fill(); compute();
  if (fromLink && window.LMH) setTimeout(function () { window.LMH.note("Opened a shared Matrigel plan. RESET starts fresh.", document.querySelector(".lm-page")); }, 0);

  if (window.LMT_GEL_TEST) { window.LMT_GEL_TEST.state = function () { return st; }; window.LMT_GEL_TEST.result = function () { return { dome: dome, coat: coat, ali: ali }; }; window.LMT_GEL_TEST.summary = summary; }
  window.LMT_GEL_EXAMPLE = function () { st = clone(DEF); fill(); compute(); };
})();
