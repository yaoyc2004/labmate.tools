// labmate.tools — 7.4 Cell Sorting Planner: the page. Maths and sorter library in sort-core.js (window.LMSort).
(function () {
  "use strict";
  var LM = window.LM, S = window.LMSort;
  var KEY = "lm-sort-v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc || function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  function pop(name, gate, freq, need) { return { name: name || "", gate: gate || "", freq: freq == null ? "" : String(freq), need: need == null ? "" : String(need) }; }
  function mk(marker, fluor, det) { return { marker: marker || "", fluor: fluor || "", det: det || "" }; }
  var DEF = {
    pops: [pop("CD4 T cells", "Live > CD3+ > CD4+ Foxp3−", "30 × 60 × 90", "1e6"), pop("Tregs", "Live > CD3+ > CD4+ Foxp3-GFP+", "30 × 60 × 10", "2e5")],
    live: "80", recovery: "50", margin: "25", samples: "1",
    sorter: "aria", nozzle: 70, mode: "purity", cell: "", rate: "18000", conc: "20", mlPerM: "1", serum: "20", purity: false,
    panel: [mk("CD3", "BV421", "405 nm"), mk("CD4", "PE", "561 nm"), mk("Foxp3", "GFP (reporter)", "488 nm"), mk("Live/Dead", "Zombie NIR", "640 nm")],
    stained: "", cpt: "1", testUl: "100",
    rq: { lab: "", user: "", contact: "", date: "", sample: "Mouse spleen, single-cell suspension", bsl: "", notes: "" }
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var st = LM.load(KEY);
  if (!st || !Array.isArray(st.pops)) st = clone(DEF);
  Object.keys(DEF).forEach(function (k) { if (st[k] === undefined) st[k] = clone(DEF[k]); });
  if (!st.rq || typeof st.rq !== "object") st.rq = clone(DEF.rq);

  var FIELDS = ["live", "recovery", "margin", "samples", "cell", "rate", "conc", "mlPerM", "serum", "stained", "cpt", "testUl"];
  var RQ = ["lab", "user", "contact", "date", "sample", "bsl", "notes"];
  var big = function (v, sig) { return v == null || !isFinite(v) ? "—" : LM.fmt(v, sig || 3); };
  var ml = function (v) { return v == null || !isFinite(v) ? "—" : v < 1 ? LM.fmt(v * 1000, 3) + " µL" : LM.fmt(v, 3) + " mL"; };
  var pct = function (v) { return v == null || !isFinite(v) ? "—" : LM.fmt(v * 100, v < 0.001 ? 2 : 3) + "%"; };

  // ---------------- sorter controls ----------------
  function fillSorters() {
    $("sorter").innerHTML = S.SORTERS.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + "</option>"; }).join("");
  }
  function fillNozzles() {
    var s = S.sorter(st.sorter) || S.SORTERS[0];
    if (!S.nozzle(s.id, st.nozzle)) st.nozzle = s.nozzles[0].um;
    $("nozzle").innerHTML = s.nozzles.map(function (n) { return '<option value="' + n.um + '">' + n.um + " µm" + (n.psi ? " · " + n.psi + " psi" : "") + "</option>"; }).join("");
    $("nozzle").value = String(st.nozzle);
  }
  function nozzleDefaults() {
    var n = S.nozzle(st.sorter, st.nozzle); if (!n) return;
    st.rate = String(n.rate); st.conc = LM.fmtPlain(n.conc / 1e6, 3); st.mlPerM = LM.fmtPlain(n.mlPerM, 3);
    ["rate", "conc", "mlPerM"].forEach(function (k) { $(k).value = st[k]; });
  }
  function estTag(n, k) { return n.est.indexOf(k) >= 0 ? '<span class="sp-est" title="labmate estimate, not from a source">est.</span>' : ""; }
  function nzInfo() {
    var s = S.sorter(st.sorter), n = S.nozzle(st.sorter, st.nozzle); if (!s || !n) { $("nzInfo").innerHTML = ""; return; }
    var src = n.src.map(function (k) { var x = S.SRC[k]; return x ? '<a href="' + x.u + '" target="_blank" rel="noopener">' + esc(x.t.split(" — ")[0]) + "</a>" : ""; }).filter(Boolean);
    $("nzInfo").innerHTML = s.id === "custom" ? "Starting numbers only: type the rate, concentration and sheath volume your core uses."
      : "<b>" + esc(s.name) + ", " + n.um + " µm</b>: " + (n.psi ? n.psi + " psi" : "") + (n.khz && n.khz !== "—" ? ", drop drive " + n.khz + " kHz" + estTag(n, "khz") : "") +
        "; default " + LM.fmt(n.rate, 3) + " events/s" + estTag(n, "rate") + ", " + LM.fmt(n.conc / 1e6, 3) + " × 10⁶/mL" + estTag(n, "conc") +
        ", cells up to ~" + n.cell + " µm" + estTag(n, "cell") + ", " + LM.fmt(n.mlPerM, 2) + " mL sheath per 10⁶ sorted" + estTag(n, "mlPerM") +
        ". " + s.ways + "-way" + (s.est && s.est.indexOf("ways") >= 0 ? '<span class="sp-est">est.</span>' : "") + ". Sources: " + (src.join(", ") || "none") + ".";
  }

  // ---------------- rows ----------------
  function renderPops() {
    $("pops").innerHTML = st.pops.map(function (p, i) {
      return '<tr data-i="' + i + '">' +
        '<td data-l="POPULATION"><label class="sr" for="pn' + i + '">Population, row ' + (i + 1) + '</label><input type="text" id="pn' + i + '" data-k="name" value="' + esc(p.name) + '" placeholder="CD4 T cells" autocomplete="off"></td>' +
        '<td data-l="GATE"><label class="sr" for="pg' + i + '">Gate, row ' + (i + 1) + '</label><input type="text" id="pg' + i + '" data-k="gate" value="' + esc(p.gate) + '" placeholder="Live > CD3+ > CD4+" autocomplete="off"></td>' +
        '<td data-l="FREQUENCY %" class="c-num"><label class="sr" for="pf' + i + '">Frequency, % of live single cells, row ' + (i + 1) + '</label><input type="text" class="num" id="pf' + i + '" data-k="freq" value="' + esc(p.freq) + '" placeholder="30 × 60" autocomplete="off"><small data-f></small></td>' +
        '<td data-l="CELLS NEEDED" class="c-num"><label class="sr" for="pc' + i + '">Cells needed, row ' + (i + 1) + '</label><input type="text" class="num" id="pc' + i + '" data-k="need" value="' + esc(p.need) + '" placeholder="1e6" autocomplete="off"><small data-c></small></td>' +
        '<td class="c-x"><button type="button" class="rc-x" data-act="rm" aria-label="Remove population ' + (i + 1) + '">×</button></td></tr>';
    }).join("");
  }
  function renderPanel() {
    $("panel").innerHTML = st.panel.map(function (r, i) {
      return '<tr data-i="' + i + '">' +
        '<td data-l="MARKER"><label class="sr" for="mm' + i + '">Marker, row ' + (i + 1) + '</label><input type="text" id="mm' + i + '" data-k="marker" value="' + esc(r.marker) + '" placeholder="CD4" autocomplete="off" spellcheck="false"></td>' +
        '<td data-l="FLUOR"><label class="sr" for="mf' + i + '">Fluor, row ' + (i + 1) + '</label><input type="text" id="mf' + i + '" data-k="fluor" value="' + esc(r.fluor) + '" placeholder="PE" autocomplete="off" spellcheck="false"></td>' +
        '<td data-l="LASER / DETECTOR"><label class="sr" for="md' + i + '">Laser or detector, row ' + (i + 1) + '</label><input type="text" id="md' + i + '" data-k="det" value="' + esc(r.det) + '" placeholder="561 nm · 586/15" autocomplete="off" spellcheck="false"></td>' +
        '<td class="c-x"><button type="button" class="rc-x" data-act="rm" aria-label="Remove marker ' + (i + 1) + '">×</button></td></tr>';
    }).join("");
  }
  function fill() {
    FIELDS.forEach(function (k) { $(k).value = st[k]; });
    RQ.forEach(function (k) { $("rq-" + k).value = st.rq[k] || ""; });
    $("sorter").value = st.sorter; fillNozzles(); $("mode").value = st.mode; $("purityChk").checked = !!st.purity;
    renderPops(); renderPanel(); nzInfo();
  }
  function readRows(tbody, list) {
    Array.prototype.forEach.call(tbody.querySelectorAll("tr"), function (tr) {
      var r = list[+tr.getAttribute("data-i")]; if (!r) return;
      Array.prototype.forEach.call(tr.querySelectorAll("[data-k]"), function (el) { r[el.getAttribute("data-k")] = el.value; });
    });
  }
  function read() {
    FIELDS.forEach(function (k) { st[k] = $(k).value; });
    RQ.forEach(function (k) { st.rq[k] = $("rq-" + k).value; });
    st.mode = $("mode").value; st.purity = $("purityChk").checked;
    readRows($("pops"), st.pops); readRows($("panel"), st.panel);
  }
  function setMsg(id, text) {
    var m = $(id + "m"); if (m) m.textContent = text || "";
    var t = document.querySelector('[data-term="' + id + '"]'); if (t) t.classList.toggle("is-bad", !!text);
  }
  function colors() { return st.panel.filter(function (r) { return String(r.fluor).trim(); }).length; }

  // ---------------- compute ----------------
  var res = null, opts = null, cmp = null;
  function options() {
    var p = function (k) { var v = LM.parse(st[k]); return v == null || isNaN(v) ? null : v; };
    var cpt = p("cpt"), conc = p("conc"), stained = S.parseCount(st.stained);
    return {
      pops: st.pops.filter(function (r) { return String(r.name + r.freq + r.need).trim(); }).map(function (r) {
        return { name: r.name.trim(), freq: S.parseFreq(r.freq), need: S.parseCount(r.need) };
      }),
      live: p("live"), recovery: p("recovery"), margin: p("margin") == null ? 0 : p("margin"), samples: p("samples") == null ? 1 : p("samples"),
      sorter: st.sorter, mode: st.mode, rate: p("rate"), conc: conc == null ? null : conc * 1e6, mlPerM: p("mlPerM"), serum: p("serum"),
      colors: colors(), times: { purity: st.purity ? S.TIMES.purity : 0 },
      stained: stained > 0 ? stained : null, cellsPerTest: cpt > 0 ? cpt * 1e6 : null, testUl: p("testUl")
    };
  }
  function compute() {
    ["live", "recovery", "margin", "samples", "rate", "conc", "mlPerM", "serum", "stained", "cpt", "cell", "nozzle"].forEach(function (k) { setMsg(k, ""); });
    opts = options();
    res = S.plan(opts);
    // row hints
    Array.prototype.forEach.call($("pops").querySelectorAll("tr"), function (tr) {
      var r = st.pops[+tr.getAttribute("data-i")]; if (!r) return;
      var f = S.parseFreq(r.freq), c = S.parseCount(r.need);
      tr.querySelector("[data-f]").textContent = f > 0 ? "= " + pct(f) : r.freq.trim() ? "numbers in %, e.g. 30 × 60" : "";
      tr.querySelector("[data-c]").textContent = c > 0 ? "= " + big(c) : r.need.trim() ? "e.g. 1e6, 2×10^5, 500k" : "";
      tr.querySelector('[data-k="freq"]').closest("td").classList.toggle("is-bad", !!r.freq.trim() && !(f > 0));
      tr.querySelector('[data-k="need"]').closest("td").classList.toggle("is-bad", !!r.need.trim() && !(c > 0));
    });
    if (!res.ok) {
      var M = { live: "0–100%", recovery: "0–100%", margin: "Can't be negative", samples: "Whole number, 1 or more", rate: "Above zero", conc: "Above zero", mlPerM: "Above zero" };
      res.err.forEach(function (k) { setMsg(k, M[k]); });
    }
    if (st.stained.trim() && !(S.parseCount(st.stained) > 0)) setMsg("stained", "e.g. 3e7, 30M");
    var cell = LM.parse(st.cell), sug = S.suggestNozzle(st.sorter, cell);
    if (cell > 0) {
      var nz = S.nozzle(st.sorter, st.nozzle);
      if (nz && cell > nz.cell) setMsg("nozzle", sug ? "Cells of " + LM.fmt(cell, 3) + " µm: use " + sug + " µm or larger" : "Larger than this sorter's nozzles take");
      setMsg("cell", sug ? "smallest nozzle that fits: " + sug + " µm" : "");
      if (!sug) setMsg("cell", "larger than ~" + S.sorter(st.sorter).nozzles.slice(-1)[0].cell + " µm: ask the core");
    }
    $("colors").textContent = colors() ? String(colors()) : "—";
    cmp = res.ok ? S.compare(opts, cell) : null;
    render();
    LM.save(KEY, st);
    writeHash();
  }

  // ---------------- render ----------------
  function render() {
    var ans = $("ans");
    if (!res.ok) {
      ans.className = "ans is-empty"; $("ansBig").textContent = "—";
      $("ansSay").textContent = res.err.indexOf("pops") >= 0 ? "Add a population with its frequency and the cells you need." : "Fill in the marked fields.";
      ["cards"].forEach(function (id) { $(id).innerHTML = ""; });
      ["popOut", "bookOut", "cmpOut"].forEach(function (id) { $(id).innerHTML = ""; });
      $("notes").innerHTML = ""; renderSheet(); return;
    }
    var r = res, lim = r.rows[r.limiting], n = r.samples;
    ans.className = r.stainedOk === false ? "ans is-error" : "ans";
    $("ansBig").innerHTML = big(r.start) + ' <span class="eq">cells' + (n > 1 ? " per sample" : "") + "</span>";
    $("ansSay").innerHTML = "Stain <b>" + big(r.start) + "</b> cells" + (n > 1 ? " per sample (" + big(r.totalStart) + " for " + n + " samples)" : "") + ". " +
      (lim.name ? "<b>" + esc(lim.name) + "</b>" : "The rarest population") + " sets the number: " + big(lim.need) + " needed at " + pct(lim.fTotal) + " of all events and " + LM.fmt(opts.recovery, 3) + "% recovery = " + big(r.startNoMargin) + ", plus " + LM.fmt(opts.margin, 3) + "%." +
      " Book <b>" + S.hm(r.bookMin) + "</b>.";

    var nz = S.nozzle(st.sorter, st.nozzle);
    $("cards").innerHTML = [
      { k: "RESUSPEND IN", v: ml(r.resuspendMl), s: "at " + big(opts.conc) + " cells/mL" + (r.resuspendMl > r.sampleMl + 1e-9 ? " (at least 250 µL; " + big(r.start / r.resuspendMl) + "/mL)" : "") + ", filtered", key: true },
      { k: "SORT TIME", v: S.hm(r.sortMin), s: "at " + LM.fmt(opts.rate, 3) + " events/s" + (n > 1 ? "; " + S.hm(r.sortMinAll) + " for " + n + " samples" : "") },
      { k: "BOOK THE SORTER", v: S.hm(r.bookMin), s: "work adds up to " + S.hm(r.totalMin) + ", rounded up to 30 min", key: true },
      { k: "ANTIBODY TESTS", v: r.tests + (n > 1 ? " × " + n : ""), s: big(r.start) + " cells at " + big(opts.cellsPerTest || S.CELLS_PER_TEST) + " per " + LM.fmt(opts.testUl || S.TEST_UL, 3) + " µL test: stain in " + ml(r.stainUl / 1000) }
    ].map(function (c) { return '<div class="sp-card' + (c.key ? " is-key" : "") + '"><div class="k">' + c.k + '</div><div class="v">' + c.v + '</div><div class="s">' + c.s + "</div></div>"; }).join("");

    $("popOut").innerHTML = '<thead><tr><th>POPULATION</th><th class="c-num">OF ALL EVENTS</th><th class="c-num">NEEDED</th><th class="c-num">CELLS TO STAIN FOR IT</th><th class="c-num">EXPECTED SORTED</th><th>COLLECTION TUBE</th><th class="c-num">TUBE ENDS AT</th><th class="c-num">SERUM AT END</th></tr></thead><tbody>' +
      r.rows.map(function (x) {
        var pk = x.pick;
        return '<tr class="' + (x.limiting ? "is-lean" : "") + '"><td class="c-wide" data-l="POPULATION"><b>' + esc(x.name || "—") + "</b>" + (x.limiting ? '<span class="fl-tag is-lean">SETS THE NUMBER</span>' : "") + "</td>" +
          '<td class="c-num" data-l="OF ALL EVENTS">' + pct(x.fTotal) + "</td>" +
          '<td class="c-num" data-l="NEEDED">' + big(x.need) + "</td>" +
          '<td class="c-num" data-l="CELLS TO STAIN FOR IT">' + big(x.startNoMargin * (1 + opts.margin / 100)) + "</td>" +
          '<td class="c-num c-add" data-l="EXPECTED SORTED">' + big(x.sorted) + "</td>" +
          '<td data-l="COLLECTION TUBE">' + (pk ? (pk.count > 1 ? pk.count + " × " : "") + esc(pk.tube.label) + "<small>preload " + ml(pk.preload) + " medium" + (pk.swap ? "; swap tubes during the sort" : "") + "</small>" : "—") + "</td>" +
          '<td class="c-num" data-l="TUBE ENDS AT">' + (pk ? ml(x.finalMl) + "<small>" + big(x.cellsPerMl) + "/mL</small>" : "—") + "</td>" +
          '<td class="c-num" data-l="SERUM AT END">' + (x.serumEnd != null ? LM.fmt(x.serumEnd, 2) + "%" : "—") + "</td></tr>";
      }).join("") + "</tbody>";

    var LBL = { startup: "Start-up, fluidics, drop delay", panel: "Compensation and gates (" + (colors() || "?") + " colors)", tubeSetup: "Collection tube set-up", sorting: "Sorting" + (n > 1 ? " (" + n + " samples)" : ""), change: "Sample and tube changes", purity: "Purity checks (" + r.tubesCollected + " tubes)", clean: "Cleaning" };
    $("bookOut").innerHTML = '<thead><tr><th>STEP</th><th class="c-num">MINUTES</th></tr></thead><tbody>' +
      r.parts.filter(function (p) { return p.min > 0; }).map(function (p) { return '<tr><td class="c-wide" data-l="STEP">' + LBL[p.k] + '</td><td class="c-num" data-l="MINUTES">' + LM.fmt(Math.round(p.min * 10) / 10, 3) + "</td></tr>"; }).join("") +
      '<tr class="is-total"><td class="c-wide" data-l="">TOTAL · BOOK</td><td class="c-num" data-l="">' + S.hm(r.totalMin) + " → " + S.hm(r.bookMin) + "</td></tr></tbody>";

    $("cmpOut").innerHTML = '<thead><tr><th>NOZZLE</th><th class="c-num">EVENTS/S</th><th class="c-num">CONC. /mL</th><th class="c-num">SAMPLE</th><th class="c-num">SORT</th><th class="c-num">BOOK</th><th>FITS</th></tr></thead><tbody>' +
      cmp.map(function (c) {
        var p = c.plan, cur = c.um === +st.nozzle;
        return '<tr class="' + (cur ? "is-cur" : "") + (c.fits ? "" : " is-off") + '"><td class="c-wide" data-l="NOZZLE"><b>' + c.um + " µm</b>" + (cur ? '<span class="fl-tag is-best">PICKED</span>' : "") + "<small>" + (c.nz.psi ? c.nz.psi + " psi · " : "") + "cells up to ~" + c.nz.cell + " µm</small></td>" +
          '<td class="c-num" data-l="EVENTS/S">' + LM.fmt(c.nz.rate, 3) + estTag(c.nz, "rate") + "</td>" +
          '<td class="c-num" data-l="CONC. /mL">' + big(c.nz.conc) + estTag(c.nz, "conc") + "</td>" +
          '<td class="c-num" data-l="SAMPLE">' + (p.ok ? ml(p.resuspendMl) : "—") + "</td>" +
          '<td class="c-num" data-l="SORT">' + (p.ok ? S.hm(p.sortMin) : "—") + "</td>" +
          '<td class="c-num" data-l="BOOK">' + (p.ok ? S.hm(p.bookMin) : "—") + "</td>" +
          '<td data-l="FITS">' + (c.fits ? "yes" : "cells too large") + "</td></tr>";
      }).join("") + "</tbody>";

    var notes = [];
    if (r.stainedOk === false) notes.push('<li class="note">You stained ' + big(opts.stained) + " cells per sample but the plan needs " + big(r.start) + (r.warn.indexOf("stainedNoMargin") >= 0 ? ": enough with no extra at all, so any loss in washing leaves you short." : ". Expect about " + big(lim.need * opts.stained / r.startNoMargin) + " " + esc(lim.name || "target") + " cells instead of " + big(lim.need) + ".") + "</li>");
    else if (r.stainedOk === true) notes.push('<li class="note info">The ' + big(opts.stained) + " cells you stained cover the plan (" + big(r.start) + ").</li>");
    if (r.warn.indexOf("tooManyPops") >= 0) notes.push('<li class="note">' + r.rows.length + " populations but the " + esc(r.sorter.name) + " sorts " + r.sorter.ways + " at a time. Sort the sample twice or drop a population.</li>");
    if (r.warn.indexOf("freqOver100") >= 0) notes.push('<li class="note">The populations add up to more than all events. Check the frequencies: they should not overlap.</li>');
    if (r.warn.indexOf("swapTubes") >= 0) notes.push('<li class="note">At least one population fills more than one collection tube. Bring spares and swap during the sort.</li>');
    if (r.warn.indexOf("lowSerum") >= 0) notes.push('<li class="note">Sheath dilutes the collection medium below 2% serum. Use more serum, a bigger preload, or swap tubes halfway.</li>');
    if (r.warn.indexOf("bigSample") >= 0) notes.push('<li class="note">' + ml(r.sampleMl) + " of sample: split it over several tubes, or ask whether the core loads 15 mL tubes.</li>");
    if (r.warn.indexOf("longSort") >= 0) notes.push('<li class="note">Over 2 hours of sorting per sample. Keep the sample and collection tubes cold, consider a yield or enrichment pre-sort (e.g. magnetic beads), or split it over two sessions.</li>');
    if (r.warn.indexOf("rare") >= 0) notes.push('<li class="note">Under 0.1% of events: rare-event sorts often recover less than planned. Consider pre-enriching, and lower the recovery here if your core advises it.</li>');
    if (st.mode === "yield") notes.push('<li class="note info">Yield mode sorts more drops per cell: more recovery and more sheath in the tube, lower purity. Re-sort in purity mode if purity matters.</li>');
    if (nz && nz.est.length) notes.push('<li class="note info">Numbers marked est. for this nozzle are labmate estimates, not from a source. Ask your core.</li>');
    notes.push('<li class="note info">Collection medium: ' + (opts.serum > 0 ? LM.fmt(opts.serum, 3) + "% FBS or BSA" : "protein-rich medium") + " preloaded in each tube. Coat the tubes with serum first for long sorts; for RNA, ask about sorting into PBS or lysis buffer.</li>");
    $("notes").innerHTML = notes.join("");
    renderSheet();
  }

  // ---------------- request sheet ----------------
  function renderSheet() {
    var s = S.sorter(st.sorter), q = st.rq, r = res && res.ok ? res : null;
    var tr = function (k, v) { return "<tr><th>" + k + "</th><td>" + (v || "&nbsp;") + "</td></tr>"; };
    var h = '<h3>Cell sort request</h3><div class="meta">' + esc(q.lab || "Lab ______") + " · " + esc(q.user || "Requested by ______") + (q.contact ? " · " + esc(q.contact) : "") + " · prepared " + new Date().toISOString().slice(0, 10) + "</div>";
    h += '<div class="sec">SORT</div><table>' +
      tr("DATE WANTED", esc(q.date)) + tr("INSTRUMENT", esc(s ? s.name : "")) + tr("NOZZLE", st.nozzle + " µm" + (st.cell ? " · cells ~" + esc(st.cell) + " µm" : "")) +
      tr("MODE", st.mode === "yield" ? "Yield / enrich" : "Purity") + tr("SAMPLE", esc(q.sample)) + tr("BIOSAFETY", esc(q.bsl)) +
      tr("SAMPLES", r ? String(r.samples) : "") +
      tr("CELLS PER SAMPLE", r ? big(r.start) + " stained, in " + ml(r.resuspendMl) + " at " + big(r.start / r.resuspendMl) + "/mL" : "") +
      tr("EVENT RATE", r ? LM.fmt(opts.rate, 3) + " events/s" : "") +
      tr("TIME", r ? "sort " + S.hm(r.sortMinAll) + " · booking " + S.hm(r.bookMin) + (st.purity ? " incl. purity checks" : "") : "") + "</table>";
    h += '<div class="sec">POPULATIONS</div><table><thead><tr><th>POPULATION</th><th>GATE</th><th>FREQUENCY</th><th>NEEDED</th><th>EXPECTED</th><th>COLLECT INTO</th></tr></thead><tbody>' +
      st.pops.filter(function (p) { return String(p.name + p.freq + p.need).trim(); }).map(function (p, i) {
        var x = r && r.rows[i];
        return "<tr><td>" + esc(p.name) + "</td><td>" + esc(p.gate) + "</td><td>" + (x ? pct(x.fTotal) + " of events" : esc(p.freq)) + "</td><td>" + (x ? big(x.need) : esc(p.need)) + "</td><td>" + (x ? big(x.sorted) : "") + "</td><td>" +
          (x && x.pick ? (x.pick.count > 1 ? x.pick.count + " × " : "") + esc(x.pick.tube.label) + " + " + ml(x.pick.preload) + (opts.serum > 0 ? " of " + LM.fmt(opts.serum, 3) + "% serum medium" : " medium") : "") + "</td></tr>";
      }).join("") + "</tbody></table>";
    var pan = st.panel.filter(function (p) { return String(p.marker + p.fluor).trim(); });
    if (pan.length) h += '<div class="sec">PANEL · ' + pan.length + ' COLORS</div><table><thead><tr><th>MARKER</th><th>FLUOR</th><th>LASER / DETECTOR</th></tr></thead><tbody>' +
      pan.map(function (p) { return "<tr><td>" + esc(p.marker) + "</td><td>" + esc(p.fluor) + "</td><td>" + esc(p.det) + "</td></tr>"; }).join("") + "</tbody></table>";
    h += '<div class="sec">CONTROLS AND NOTES</div><table>' + tr("CONTROLS", "Unstained · single stains / beads for compensation · FMOs where gates are dim") + tr("NOTES", esc(q.notes)) + "</table>";
    h += '<div class="sign"><span>Requester</span><span>Core facility</span></div>';
    h += '<p class="foot">Planned with labmate.tools 7.4 Cell Sorting Planner (' + S.ALGO + "). Estimates: the core's settings and rules apply.</p>";
    $("sheet").innerHTML = h;
  }

  function summary() {
    if (!res || !res.ok) return "";
    var r = res, L = [];
    L.push("Cell sort plan — " + (S.sorter(st.sorter) || {}).name + ", " + st.nozzle + " µm, " + (st.mode === "yield" ? "yield" : "purity") + " mode");
    r.rows.forEach(function (x) { L.push("- " + (x.name || "population") + ": " + LM.fmtPlain(x.need, 3) + " needed, " + LM.fmtPlain(x.fTotal * 100, 3) + "% of events, expect " + LM.fmtPlain(x.sorted, 3) + (x.pick ? "; " + x.pick.tube.label + " with " + LM.fmtPlain(x.pick.preload * 1000, 3) + " uL medium" : "")); });
    L.push("Stain " + LM.fmtPlain(r.start, 3) + " cells per sample (" + r.samples + " sample" + (r.samples > 1 ? "s" : "") + "), " + r.tests + " antibody tests each");
    L.push("Resuspend in " + LM.fmtPlain(r.resuspendMl, 3) + " mL at " + LM.fmtPlain(r.start / r.resuspendMl, 3) + " cells/mL");
    L.push("Sort " + S.hm(r.sortMinAll) + " at " + opts.rate + " events/s; book " + S.hm(r.bookMin));
    return L.join("\n");
  }

  // ---------------- share link ----------------
  function writeHash() {
    try {
      var s = btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, st: st })))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      writeHash.last = "#s=" + s;
    } catch (e) { writeHash.last = ""; }
  }
  function readHash() {
    var m = location.hash.match(/^#s=([\w-]+)/); if (!m) return false;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
      if (o && o.v === 1 && o.st && Array.isArray(o.st.pops)) { st = Object.assign(clone(DEF), o.st); if (!st.rq) st.rq = clone(DEF.rq); return true; }
    } catch (e) { /* bad link */ }
    return false;
  }

  // ---------------- events ----------------
  document.addEventListener("input", function (e) {
    var id = e.target.id;
    if (!e.target.closest(".lm-page") || e.target.closest(".lm-tour-strip")) return;
    if (id === "sorter") { st.sorter = e.target.value; fillNozzles(); nozzleDefaults(); nzInfo(); }
    else if (id === "nozzle") { st.nozzle = +e.target.value; nozzleDefaults(); nzInfo(); }
    else if (id === "mode") { st.mode = e.target.value; $("recovery").value = String(S.MODES[st.mode].recovery); }
    read(); compute();
  });
  document.addEventListener("change", function (e) { if (e.target.id === "purityChk" || e.target.id === "rq-date" || e.target.id === "rq-bsl") { read(); compute(); } });
  function rowRemover(tbodyId, listName, blank) {
    $(tbodyId).addEventListener("click", function (e) {
      var b = e.target.closest("button[data-act=rm]"); if (!b) return;
      read(); st[listName].splice(+b.closest("tr").getAttribute("data-i"), 1);
      if (!st[listName].length) st[listName].push(blank());
      if (listName === "pops") renderPops(); else renderPanel();
      compute();
    });
  }
  rowRemover("pops", "pops", function () { return pop(); });
  rowRemover("panel", "panel", function () { return mk(); });
  $("addPop").addEventListener("click", function () { read(); st.pops.push(pop()); renderPops(); compute(); $("pn" + (st.pops.length - 1)).focus(); });
  $("addMarker").addEventListener("click", function () { read(); st.panel.push(mk()); renderPanel(); compute(); $("mm" + (st.panel.length - 1)).focus(); });
  $("nzReset").addEventListener("click", function () { nozzleDefaults(); read(); compute(); });
  $("print").addEventListener("click", function () { if (window.gtag) window.gtag("event", "sort_request_print"); window.print(); });
  function flash(t) { $("copied").textContent = t; setTimeout(function () { $("copied").textContent = ""; }, 2500); }
  $("share").addEventListener("click", function () { LM.copy(location.origin + location.pathname + (writeHash.last || ""), function (ok) { flash(ok ? "LINK COPIED" : "COPY FAILED"); }); });
  $("copyTxt").addEventListener("click", function () { var t = summary(); if (!t) return; LM.copy(t, function (ok) { flash(ok ? "SUMMARY COPIED" : "COPY FAILED"); }); });
  // 7.4 → 7.3: the antibody tests for the cells to stain
  $("toCocktail").addEventListener("click", function () {
    if (!res || !res.ok) return;
    var rows = st.panel.filter(function (p) { return String(p.marker + p.fluor).trim(); }).map(function (p) { return { marker: p.marker, fluor: p.fluor }; });
    var data = { from: "sort-planner", rows: rows, name: (st.pops[res.limiting] && st.pops[res.limiting].name ? "Sort: " + res.rows.map(function (x) { return x.name; }).filter(Boolean).join(" + ") : "Cell sort"),
      sort: { samples: res.samples, tests: res.tests, cells: res.start, cellsPerTest: opts.cellsPerTest || S.CELLS_PER_TEST, testUl: opts.testUl || S.TEST_UL } };
    if (!window.LMH) { location.href = "../staining-cocktail/"; return; }
    window.LMH.send("staining-cocktail", data, "../staining-cocktail/");
  });
  $("clear").addEventListener("click", function () { st = clone(DEF); history.replaceState(null, "", location.pathname); fill(); compute(); });

  // ---------------- start ----------------
  fillSorters();
  var fromLink = readHash();
  var inbound = window.LMH && window.LMH.take("sort-planner"), inNote = "";
  if (inbound && Array.isArray(inbound.rows)) {
    var rows = inbound.rows.filter(function (r) { return r && (r.marker || r.fluor); });
    if (rows.length) st.panel = rows.map(function (r) { return mk(r.marker, r.fluor, [r.laser, r.det].filter(Boolean).join(" · ")); });
    var src = inbound.from === "staining-cocktail" ? "Staining Cocktail" : "Panel Designer";
    inNote = "Imported " + rows.length + " markers from " + src;
    if (inbound.from === "staining-cocktail" && inbound.tubes > 0) {
      var cpt = (LM.parse(st.cpt) || 1) * 1e6, per = inbound.tubes * cpt / Math.max(1, LM.parse(st.samples) || 1);
      st.stained = LM.fmtPlain(per, 3);
      inNote += "; " + inbound.tubes + " tests there = " + LM.fmt(inbound.tubes * cpt, 3) + " cells at " + LM.fmt(cpt, 3) + " per test, checked against the plan below";
    }
    if (inbound.instrument) inNote += " (panel for " + inbound.instrument + ")";
    inNote += ".";
  }
  fill(); compute();
  if (inNote) setTimeout(function () { window.LMH.note(inNote, document.querySelector(".lm-page")); }, 0);
  if (fromLink) setTimeout(function () { window.LMH && window.LMH.note("Opened a shared sort plan. Your own last plan is replaced here; RESET starts fresh.", document.querySelector(".lm-page")); }, 0);

  if (window.LMT_SORT_TEST) { window.LMT_SORT_TEST.state = function () { return st; }; window.LMT_SORT_TEST.result = function () { return res; }; window.LMT_SORT_TEST.summary = summary; }
  window.LMT_SORT_EXAMPLE = function () { st = clone(DEF); fill(); compute(); };
})();
