/* labmate.tools — 9.3 Tumor Growth Study Tracker: the page.
 * State lives in localStorage (labmate.tumor.v1): every study on this device, which one is open, and view settings.
 * RECORD is built for a phone at the cage; RESULTS for a desk. SYNC moves a study between devices by QR code
 * (base45 frames, deflate-raw when the browser has CompressionStream) or by a .json / CSV file, and merges by newest edit.
 */
(function () {
  "use strict";
  var T = window.LMTG, KEY = "labmate.tumor.v1";
  var COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#8A918C"];
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  function ok(x) { return typeof x === "number" && isFinite(x); }

  // ------------------------------------------------------------------ state
  var state = LM.load(KEY);
  var firstVisit = !state || !state.studies;
  if (firstVisit) state = { cur: null, studies: {}, ui: {} };
  state.ui = state.ui || {};
  var ui = state.ui;
  var mem = { recDate: localToday(), recTag: null, rz: null, qr: null, scan: null };

  function localToday() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function now() { return Date.now(); }
  function save() { LM.save(KEY, state); }
  function cur() { return state.studies[state.cur] || null; }
  function touch(st) { st.mt = now(); }
  function fmtN(x, d) { if (x == null || !ok(x)) return "–"; return Number(x).toLocaleString("en-US", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function fmtV(v) { return v == null || !ok(v) ? "–" : v === 0 ? "0" : v >= 100 ? fmtN(v, 0) : v >= 10 ? fmtN(v, 1) : fmtN(v, 2); }
  function fmtP(p) { if (p == null || !ok(p)) return "–"; return p < 0.0001 ? "< 0.0001" : p < 0.001 ? p.toFixed(4) : p.toFixed(3); }
  function sgn(x, d) { return x == null || !ok(x) ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "") + fmtN(Math.abs(x), d); }
  function shortDate(iso) { if (!iso) return ""; var m = T.ms(iso); return new Date(m).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }); }
  function color(st, gid) { for (var i = 0; i < st.groups.length; i++) if (st.groups[i].id === gid) return COL[i % COL.length]; return "#B9BDB8"; }
  function gname(st, gid) { var g = T.group(st, gid); return g ? g.name : ""; }
  function order(st) {   // cage by cage, then tag — the order you walk the rack in
    return T.liveAnimals(st).sort(function (a, b) { return T.tagCmp(a.cage || "~", b.cage || "~") || T.tagCmp(a.tag, b.tag); });
  }
  function dayOf(st, date) { var ref = st.d0 || T.dates(st)[0]; return ref ? T.diff(date, ref) : null; }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || "text/plain" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function slug(s) { return String(s || "study").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "study"; }
  function seg(el, opts, val, on) {
    el.innerHTML = opts.map(function (o) { return '<button type="button" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(o[0]) === String(val)) + '">' + o[1] + "</button>"; }).join("");
    el.onclick = function (e) { var b = e.target.closest("button"); if (b) on(b.getAttribute("data-v")); };
  }

  // first visit: open on the example
  if (firstVisit) { var ex = T.example(T.addDays(localToday(), -1)); state.studies[ex.id] = ex; state.cur = ex.id; ui.tab = window.innerWidth < 720 ? "record" : "results"; save(); }
  if (!state.studies[state.cur]) state.cur = Object.keys(state.studies)[0] || null;

  // ------------------------------------------------------------------ study bar and tabs
  function renderBar() {
    var ids = Object.keys(state.studies).sort(function (a, b) { return (state.studies[b].mt || 0) - (state.studies[a].mt || 0); });
    $("study").innerHTML = ids.length ? ids.map(function (id) { return '<option value="' + esc(id) + '"' + (id === state.cur ? " selected" : "") + ">" + esc(state.studies[id].name || "Untitled") + "</option>"; }).join("") : "<option>No study yet</option>";
    $("study").disabled = !ids.length;
    $("delStudy").hidden = !ids.length;
    $("exampleNote").hidden = state.cur !== "EXAMPLE1";
    var tab = ui.tab || "record";
    Array.prototype.forEach.call(document.querySelectorAll("#tabs button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-tab") === tab)); });
    Array.prototype.forEach.call(document.querySelectorAll(".tg-pane"), function (p) { p.hidden = p.getAttribute("data-pane") !== tab; });
  }
  function setTab(t) { ui.tab = t; save(); render(); if (history.replaceState) history.replaceState(null, "", "#" + t); }
  $("tabs").onclick = function (e) { var b = e.target.closest("button"); if (b) setTab(b.getAttribute("data-tab")); };
  $("study").onchange = function () { state.cur = this.value; mem.recTag = null; mem.rz = null; save(); render(); };
  $("newStudy").onclick = function () {
    var st = T.newStudy("Study " + localToday(), now());
    state.studies[st.id] = st; state.cur = st.id; mem.recTag = null; mem.rz = null; ui.tab = "animals"; save(); render();
    $("stName").focus(); $("stName").select();
  };
  $("example").onclick = function () {
    var ex = T.example(T.addDays(localToday(), -1));
    state.studies[ex.id] = ex; state.cur = ex.id; mem.recTag = null; mem.rz = null; save(); render();
  };
  $("delStudy").onclick = function () {
    var st = cur(); if (!st) return;
    var b = $("delStudy");
    if (b.getAttribute("data-armed") !== "1") { b.setAttribute("data-armed", "1"); b.textContent = "TAP AGAIN TO DELETE “" + (st.name || "study").toUpperCase() + "”"; setTimeout(function () { b.removeAttribute("data-armed"); b.textContent = "DELETE STUDY"; }, 4000); return; }
    delete state.studies[st.id]; state.cur = Object.keys(state.studies)[0] || null; b.removeAttribute("data-armed"); b.textContent = "DELETE STUDY"; save(); render();
  };

  function render() {
    renderBar();
    var st = cur(), tab = ui.tab || "record";
    if (!st) { renderEmpty(); return; }
    if (tab === "record") renderRecord();
    else if (tab === "animals") renderAnimals();
    else if (tab === "randomize") renderRandomize();
    else if (tab === "results") renderResults();
    else if (tab === "sync") renderSync();
  }
  function renderEmpty() {
    Array.prototype.forEach.call(document.querySelectorAll(".tg-pane"), function (p) { p.hidden = true; });
    var p = document.querySelector('.tg-pane[data-pane="' + (ui.tab === "sync" ? "sync" : "record") + '"]');
    if (ui.tab === "sync") { p.hidden = false; renderSync(); return; }
    p.hidden = false;
    $("recSum").textContent = "NO STUDY YET";
    $("recInfo").innerHTML = "No study on this device. Press <b>+ NEW STUDY</b>, <b>LOAD EXAMPLE</b>, or receive one under SYNC.";
  }

  // ------------------------------------------------------------------ RECORD
  var IN = ["inL", "inW", "inH", "inBW"];
  function recAnimals(st) { return order(st).filter(function (a) { return a.status !== "out"; }); }
  function measured(st, tag, date) { var m = st.meas[T.key(tag, date)]; return m && !m.del; }
  function renderRecord() {
    var st = cur(), list = recAnimals(st), date = mem.recDate;
    $("recDate").value = date;
    var day = dayOf(st, date);
    $("recDay").textContent = day == null ? "" : "DAY " + day;
    if (!mem.recTag || !st.animals[mem.recTag] || st.animals[mem.recTag].del) {
      var firstTodo = list.filter(function (a) { return a.status === "on" && !measured(st, a.tag, date); })[0];
      mem.recTag = (firstTodo || list[0] || {}).tag || null;
    }
    $("recTag").innerHTML = list.map(function (a) {
      var done = measured(st, a.tag, date), g = gname(st, a.group);
      return '<option value="' + esc(a.tag) + '"' + (a.tag === mem.recTag ? " selected" : "") + ">" + (done ? "✓ " : "") + esc(a.tag) + (g ? " · " + esc(g) : "") + (a.cage ? " · " + esc(a.cage) : "") + (a.status !== "on" ? " · " + (a.status === "end" ? "ended" : "dead") : "") + "</option>";
    }).join("") || "<option value=''>Add animals first</option>";
    $("hWrap").hidden = st.formula !== "lwh";
    var dis = !mem.recTag;
    IN.concat(["inZero", "inUlcer", "inNote", "saveNext", "prev", "next"]).forEach(function (id) { $(id).disabled = dis; });
    fillInputs();
    renderRecOut();
    renderDayTable();
  }
  function fillInputs() {
    var st = cur(), m = mem.recTag ? st.meas[T.key(mem.recTag, mem.recDate)] : null;
    if (m && m.del) m = null;
    $("inL").value = m && m.l != null ? m.l : "";
    $("inW").value = m && m.w != null ? m.w : "";
    $("inH").value = m && m.h != null ? m.h : "";
    $("inBW").value = m && m.bw != null ? m.bw : "";
    $("inZero").checked = !!(m && m.zero);
    $("inUlcer").checked = !!(m && m.ulcer);
    $("inNote").value = m ? m.note || "" : "";
    $("inL").disabled = $("inW").disabled = $("inH").disabled = !mem.recTag || $("inZero").checked;
    $("saved").textContent = m ? "Saved " + new Date(m.mt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
  }
  function writeRecord() {
    var st = cur(), tag = mem.recTag; if (!st || !tag) return;
    var k = T.key(tag, mem.recDate), old = st.meas[k];
    var m = { tag: tag, date: mem.recDate, l: T.num($("inL").value), w: T.num($("inW").value), h: T.num($("inH").value), bw: T.num($("inBW").value), note: $("inNote").value.trim(), mt: now() };
    if ($("inZero").checked) { m.zero = true; m.l = m.w = m.h = null; }
    if ($("inUlcer").checked) m.ulcer = true;
    var empty = m.l == null && m.w == null && m.h == null && m.bw == null && !m.zero && !m.ulcer && !m.note;
    if (empty) { if (old && !old.del) st.meas[k] = { tag: tag, date: mem.recDate, del: true, mt: m.mt }; else if (!old) return; }
    else st.meas[k] = m;
    save();
    $("saved").textContent = empty ? "Cleared" : "Saved " + new Date(m.mt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    renderRecOut(); renderDayTable();
    var opt = $("recTag").options[$("recTag").selectedIndex];
    if (opt) opt.textContent = opt.textContent.replace(/^✓ /, "").replace(/^/, empty ? "" : "✓ ");
  }
  function renderRecOut() {
    var st = cur(), tag = mem.recTag, out = $("recOut"), endRow = $("endRow");
    if (!st || !tag) { out.innerHTML = ""; endRow.innerHTML = ""; $("recInfo").textContent = st ? "No animals yet: add them under ANIMALS, or type an ear tag below." : ""; $("recSum").textContent = ""; return; }
    var a = st.animals[tag], ser = T.animalSeries(st, tag), set = T.set(st.set);
    var p = null, prev = null;
    ser.pts.forEach(function (q) { if (q.date === mem.recDate) p = q; else if (q.date < mem.recDate) prev = q; });
    var prevV = null; ser.pts.forEach(function (q) { if (q.date < mem.recDate && ok(q.v)) prevV = q; });
    $("recInfo").innerHTML = (a.group ? '<span class="tg-sw" style="background:' + color(st, a.group) + '"></span>' + esc(gname(st, a.group)) : "Not randomized") + (a.cage ? " · cage " + esc(a.cage) : "") + (prev ? " · last measured " + shortDate(prev.date) + (prevV && ok(prevV.v) ? ", " + fmtV(prevV.v) + " mm³" : "") : "");
    var h = "";
    if (p && p.zero) h += '<div class="tg-vbig"><b>0</b> mm³ <span class="tg-d">no palpable tumor</span></div>';
    else if (p && ok(p.v)) {
      h += '<div class="tg-vbig"><b>' + fmtV(p.v) + '</b> mm³' + (prevV && prevV.v > 0 ? ' <span class="tg-d">' + sgn((p.v / prevV.v - 1) * 100, 0) + "% since day " + prevV.day + "</span>" : "") + "</div>";
    } else h += '<div class="tg-vbig tg-dim">Volume appears when you type length and width.</div>';
    if (p && ok(p.bw)) h += '<div class="tg-wline">' + fmtN(p.bw, 1) + " g" + (ok(p.bwPct) ? " · " + sgn(p.bwPct, 1) + "% vs baseline" + (ser.bw0 ? " (" + fmtN(ser.bw0, 1) + " g)" : "") : "") + "</div>";
    var flags = p ? T.flags(st, ser, p) : T.flags(st, ser);
    if (flags.length) h += '<ul class="tg-flags">' + flags.map(function (f) { return '<li class="tg-' + f.lv + '"><b>' + (f.lv === "end" ? "ENDPOINT" : "WATCH") + "</b> " + esc(f.text) + "</li>"; }).join("") + "</ul>";
    var upTo = ser.pts.filter(function (q) { return q.date <= mem.recDate; });
    var pr = T.predict(upTo, set);
    if (pr && !pr.reached) h += '<div class="tg-pred">' + (pr.growing ? (pr.far ? "Growing slowly: no endpoint within a year." : set.volMax + " mm³ predicted around <b>" + shortDate(pr.date) + "</b> (day " + Math.ceil(pr.day) + ") · doubling time " + fmtN(pr.td, 1) + " d") : "Not growing over the last " + pr.n + " measurements.") + "</div>";
    out.innerHTML = h;
    var lv = T.level(flags), e = "";
    if (a.status === "on" && lv === "end") e = '<button type="button" class="btn tg-endbtn" id="endBtn">MARK ENDPOINT · EUTHANIZED ' + shortDate(mem.recDate).toUpperCase() + "</button>";
    else if (a.status !== "on") e = '<span class="tg-ended">' + esc(T.STATUS[a.status] || a.status) + (a.endDate ? " on " + shortDate(a.endDate) : "") + '</span> <button type="button" class="lm-link" id="unendBtn">PUT BACK ON STUDY</button>';
    else e = '<button type="button" class="lm-link" id="endBtn2">END THIS ANIMAL…</button>';
    endRow.innerHTML = e;
    var why = flags.filter(function (f) { return f.lv === "end"; }).map(function (f) { return f.code; }).join("+");
    if ($("endBtn")) $("endBtn").onclick = function () { endAnimal(tag, "end", why); };
    if ($("endBtn2")) $("endBtn2").onclick = function () {
      endRow.innerHTML = '<span class="tg-endpick">On ' + shortDate(mem.recDate) + ': <button type="button" class="lm-link" data-s="end">EUTHANIZED</button> <button type="button" class="lm-link" data-s="dead">FOUND DEAD</button> <button type="button" class="lm-link" data-s="out">EXCLUDE</button> <button type="button" class="lm-link" data-s="">CANCEL</button></span>';
      endRow.onclick = function (ev) { var b = ev.target.closest("button[data-s]"); if (!b) return; endRow.onclick = null; if (b.getAttribute("data-s")) endAnimal(tag, b.getAttribute("data-s"), "other"); else renderRecOut(); };
    };
    if ($("unendBtn")) $("unendBtn").onclick = function () { var x = st.animals[tag]; x.status = "on"; x.endDate = ""; x.endWhy = ""; x.mt = now(); save(); renderRecord(); };
    var list = recAnimals(st).filter(function (x) { return x.status === "on"; }), done = list.filter(function (x) { return measured(st, x.tag, mem.recDate); }).length;
    var day = dayOf(st, mem.recDate);
    $("recSum").textContent = (day != null ? "DAY " + day + " · " : "") + done + " OF " + list.length + " MEASURED";
  }
  function endAnimal(tag, status, why) {
    var st = cur(), a = st.animals[tag];
    a.status = status; a.endDate = mem.recDate; a.endWhy = why || ""; a.mt = now();
    save(); renderRecord();
  }
  function renderDayTable() {
    var st = cur(), date = mem.recDate, rows = recAnimals(st);
    var h = "<thead><tr><th>TAG</th><th>GROUP</th><th class='n'>L × W</th><th class='n'>MM³</th><th class='n'>G</th><th class='n'>Δ%</th><th>ALERT</th></tr></thead><tbody>";
    rows.forEach(function (a) {
      var ser = T.animalSeries(st, a.tag), p = null;
      ser.pts.forEach(function (q) { if (q.date === date) p = q; });
      var flags = p ? T.flags(st, ser, p) : [], lv = T.level(flags);
      h += '<tr data-tag="' + esc(a.tag) + '" class="' + (a.tag === mem.recTag ? "is-cur " : "") + (a.status !== "on" ? "is-off " : "") + (lv ? "tg-row-" + lv : "") + '">' +
        "<td><b>" + esc(a.tag) + "</b></td><td>" + (a.group ? '<span class="tg-sw" style="background:' + color(st, a.group) + '"></span>' + esc(gname(st, a.group)) : "<span class='tg-dim'>–</span>") + "</td>" +
        "<td class='n'>" + (p ? (p.zero ? "0" : (p.l != null ? p.l : "–") + " × " + (p.w != null ? p.w : "–")) : "") + "</td><td class='n'>" + (p ? fmtV(p.v) : "") + "</td><td class='n'>" + (p && ok(p.bw) ? fmtN(p.bw, 1) : "") + "</td><td class='n'>" + (p && ok(p.bwPct) ? sgn(p.bwPct, 1) : "") + "</td>" +
        "<td>" + (a.status !== "on" ? esc(a.status === "end" ? "ended" : a.status === "dead" ? "dead" : "") : flags.map(function (f) { return '<span class="tg-chip tg-' + f.lv + '">' + f.code + "</span>"; }).join(" ")) + "</td></tr>";
    });
    $("dayTable").innerHTML = h + "</tbody>";
  }
  function selectTag(tag, focus) { mem.recTag = tag; renderRecord(); if (focus) { var el = $("inZero").checked ? $("inBW") : $("inL"); el.focus(); } }
  function step(dir) {
    var st = cur(), list = recAnimals(st), i = list.map(function (a) { return a.tag; }).indexOf(mem.recTag);
    if (dir > 0) {   // next animal on study not yet measured today; else simply the next one
      for (var j = 1; j <= list.length; j++) { var a = list[(i + j) % list.length]; if (a.status === "on" && !measured(st, a.tag, mem.recDate)) return selectTag(a.tag, true); }
    }
    var n = list[(i + dir + list.length) % list.length]; if (n) selectTag(n.tag, true);
  }
  IN.concat(["inNote"]).forEach(function (id) { $(id).addEventListener("input", writeRecord); });
  ["inZero", "inUlcer"].forEach(function (id) { $(id).addEventListener("change", function () { if (id === "inZero") { $("inL").disabled = $("inW").disabled = $("inH").disabled = this.checked; } writeRecord(); }); });
  IN.concat(["inNote"]).forEach(function (id) {
    $(id).addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var seq = IN.filter(function (x) { return !$(x).disabled && !$(x).closest("[hidden]"); }), i = seq.indexOf(id);
      if (id !== "inNote" && i >= 0 && i < seq.length - 1) { $(seq[i + 1]).focus(); return; }
      step(1);
    });
  });
  $("recTag").onchange = function () { selectTag(this.value, false); };
  $("recDate").onchange = function () { if (T.parseDate(this.value)) { mem.recDate = this.value; renderRecord(); } };
  $("prev").onclick = function () { step(-1); };
  $("next").onclick = function () { step(1); };
  $("saveNext").onclick = function () { step(1); };
  $("dayTable").onclick = function (e) { var tr = e.target.closest("tr[data-tag]"); if (tr) { selectTag(tr.getAttribute("data-tag"), false); window.scrollTo({ top: $("paneRecord").offsetTop - 60, behavior: "smooth" }); } };
  function addAnimal(tag, cage, sex, group) {
    var st = cur(); tag = String(tag).trim(); if (!st || !tag) return false;
    var a = st.animals[tag];
    if (a && !a.del) return false;
    st.animals[tag] = { tag: tag, cage: cage || "", sex: sex || "", group: group || "", status: "on", mt: now() };
    return true;
  }
  $("quickAdd").onclick = function () {
    var t = $("quickTag").value.trim(); if (!t) return;
    if (!cur()) { var st = T.newStudy("Study " + localToday(), now()); state.studies[st.id] = st; state.cur = st.id; }
    addAnimal(t); $("quickTag").value = ""; save(); mem.recTag = t; render(); $("inL").focus();
  };
  $("quickTag").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("quickAdd").click(); } });

  // ------------------------------------------------------------------ ANIMALS
  function renderAnimals() {
    var st = cur();
    $("stName").value = st.name || ""; $("stModel").value = st.model || ""; $("stImplant").value = st.implant || ""; $("stD0").value = st.d0 || "";
    seg($("formulaSeg"), Object.keys(T.FORMULAS).map(function (k) { return [k, T.FORMULAS[k].label]; }), st.formula || "lw2", function (v) { st.formula = v; touch(st); save(); renderAnimals(); });
    var live = T.liveAnimals(st);
    // groups
    var gh = "<thead><tr><th></th><th>GROUP</th><th>CONTROL</th><th class='n'>ANIMALS</th><th class='x'><span class='sr'>Remove</span></th></tr></thead><tbody>";
    st.groups.forEach(function (g, i) {
      var n = live.filter(function (a) { return a.group === g.id && a.status !== "out"; }).length;
      gh += '<tr data-g="' + esc(g.id) + '"><td class="x"><span class="tg-sw tg-sw-l" style="background:' + COL[i % COL.length] + '"></span></td><td><input type="text" class="pp-in" data-f="name" value="' + esc(g.name) + '" aria-label="Group name"></td>' +
        '<td><input type="radio" name="ctrl" data-f="ctrl"' + (st.ctrl === g.id ? " checked" : "") + ' aria-label="Control group"></td><td class="n">' + n + '</td><td class="x"><button type="button" class="lm-link" data-f="del" aria-label="Remove group">✕</button></td></tr>';
    });
    $("groupTable").innerHTML = gh + "</tbody>";
    $("groupSum").textContent = st.groups.length + " GROUP" + (st.groups.length === 1 ? "" : "S") + (st.ctrl && T.group(st, st.ctrl) ? " · CONTROL: " + gname(st, st.ctrl).toUpperCase() : st.groups.length ? " · NO CONTROL SET" : "");
    // animals
    var opts = '<option value="">–</option>' + st.groups.map(function (g) { return '<option value="' + esc(g.id) + '">' + esc(g.name) + "</option>"; }).join("");
    var ah = "<thead><tr><th>TAG</th><th>CAGE</th><th>SEX</th><th>GROUP</th><th>STATUS</th><th>ENDED</th><th>NOTE</th><th class='x'><span class='sr'>Remove</span></th></tr></thead><tbody>";
    order(st).forEach(function (a) {
      ah += '<tr data-a="' + esc(a.tag) + '"><td><b>' + esc(a.tag) + '</b></td><td><input type="text" class="pp-in tg-short" data-f="cage" value="' + esc(a.cage || "") + '" aria-label="Cage"></td>' +
        '<td><select class="ds-sel tg-short" data-f="sex" aria-label="Sex">' + ["", "F", "M"].map(function (s) { return '<option value="' + s + '"' + ((a.sex || "") === s ? " selected" : "") + ">" + (s || "–") + "</option>"; }).join("") + "</select></td>" +
        '<td><select class="ds-sel" data-f="group" aria-label="Group">' + opts.replace('value="' + esc(a.group || "") + '"', 'value="' + esc(a.group || "") + '" selected') + "</select></td>" +
        '<td><select class="ds-sel" data-f="status" aria-label="Status">' + Object.keys(T.STATUS).map(function (s) { return '<option value="' + s + '"' + (a.status === s ? " selected" : "") + ">" + T.STATUS[s] + "</option>"; }).join("") + "</select></td>" +
        '<td><input type="date" class="pp-in" data-f="endDate" value="' + esc(a.endDate || "") + '" aria-label="End date"' + (a.status === "on" ? " disabled" : "") + "></td>" +
        '<td><input type="text" class="pp-in" data-f="note" value="' + esc(a.note || "") + '" aria-label="Note"></td><td class="x"><button type="button" class="lm-link" data-f="del" aria-label="Remove animal">✕</button></td></tr>';
    });
    $("animalTable").innerHTML = ah + "</tbody>";
    var on = live.filter(function (a) { return a.status === "on"; }).length;
    $("animalSum").textContent = live.length + " ANIMALS · " + on + " ON STUDY";
    // thresholds
    var set = T.set(st.set), changed = [];
    Object.keys(T.DEF).forEach(function (k) {
      var el = $("th_" + k);
      if (el) { if (document.activeElement !== el) el.value = st.set && st.set[k] != null && st.set[k] !== "" ? st.set[k] : T.DEF[k]; el.classList.toggle("tg-changed", set[k] !== T.DEF[k]); }
      if (set[k] !== T.DEF[k]) changed.push(k);
    });
    seg($("wtRefSeg"), [["base", "BASELINE"], ["peak", "HIGHEST SO FAR"]], set.wtRef, function (v) { st.set = st.set || {}; st.set.wtRef = v; touch(st); save(); renderAnimals(); });
    $("thChanged").textContent = changed.length ? changed.length + " changed from the defaults" : "";
  }
  [["stName", "name"], ["stModel", "model"], ["stImplant", "implant"], ["stD0", "d0"]].forEach(function (p) {
    $(p[0]).addEventListener(p[0] === "stName" || p[0] === "stModel" ? "input" : "change", function () { var st = cur(); if (!st) return; st[p[1]] = this.value.trim ? this.value.trim() : this.value; touch(st); save(); if (p[1] === "name") renderBar(); });
  });
  $("groupTable").addEventListener("input", function (e) {
    var tr = e.target.closest("tr[data-g]"), st = cur(); if (!tr) return;
    var g = T.group(st, tr.getAttribute("data-g"));
    if (e.target.getAttribute("data-f") === "name") { g.name = e.target.value; touch(st); save(); }
  });
  $("groupTable").addEventListener("change", function (e) {
    var tr = e.target.closest("tr[data-g]"), st = cur(); if (!tr) return;
    if (e.target.getAttribute("data-f") === "ctrl") { st.ctrl = tr.getAttribute("data-g"); touch(st); save(); renderAnimals(); }
    if (e.target.getAttribute("data-f") === "name") renderAnimals();
  });
  $("groupTable").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-f=del]"), st = cur(); if (!b) return;
    var gid = b.closest("tr").getAttribute("data-g");
    st.groups = st.groups.filter(function (g) { return g.id !== gid; });
    if (st.ctrl === gid) st.ctrl = "";
    T.liveAnimals(st).forEach(function (a) { if (a.group === gid) { a.group = ""; a.mt = now(); } });
    touch(st); save(); renderAnimals();
  });
  function addGroup(st, name) {
    var id = "g" + T.newId().slice(0, 5).toLowerCase();
    st.groups.push({ id: id, name: name });
    if (!st.ctrl) st.ctrl = id;
    touch(st);
    return id;
  }
  $("groupAdd").onclick = function () { var st = cur(); addGroup(st, st.groups.length ? "Group " + (st.groups.length + 1) : "Vehicle"); save(); renderAnimals(); };
  function animalEdit(e) {
    var tr = e.target.closest("tr[data-a]"), st = cur(); if (!tr) return;
    var a = st.animals[tr.getAttribute("data-a")], f = e.target.getAttribute("data-f");
    if (!f || f === "del") return;
    a[f] = e.target.value;
    if (f === "status") { if (a.status === "on") { a.endDate = ""; a.endWhy = ""; } else if (!a.endDate) a.endDate = localToday(); }
    a.mt = now(); save();
    if (f === "status" || f === "group") renderAnimals();
  }
  $("animalTable").addEventListener("change", animalEdit);
  $("animalTable").addEventListener("input", function (e) { if (e.target.tagName === "INPUT" && e.target.type === "text") animalEdit(e); });
  $("animalTable").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-f=del]"); if (!b) return;
    var tr = b.closest("tr"), tag = tr.getAttribute("data-a"), st = cur();
    if (b.getAttribute("data-armed") !== "1") { b.setAttribute("data-armed", "1"); b.textContent = "DELETE?"; setTimeout(function () { if (b.isConnected) { b.removeAttribute("data-armed"); b.textContent = "✕"; } }, 3000); return; }
    var t = now();
    st.animals[tag] = { tag: tag, del: true, mt: t };
    Object.keys(st.meas).forEach(function (k) { if (st.meas[k].tag === tag && !st.meas[k].del) st.meas[k] = { tag: tag, date: st.meas[k].date, del: true, mt: t }; });
    save(); renderAnimals();
  });
  $("rgAdd").onclick = function () {
    var st = cur(), pre = $("rgPrefix").value.trim(), a = parseInt($("rgFrom").value, 10), b = parseInt($("rgTo").value, 10), pc = parseInt($("rgCage").value, 10);
    if (!(a >= 0) || !(b >= a) || b - a > 499) return;
    var w = String(b).length, n = 0;
    for (var i = a; i <= b; i++) if (addAnimal(pre + (w > 1 ? ("000" + i).slice(-w) : i), pc > 0 ? "C" + (Math.floor((i - a) / pc) + 1) : "")) n++;
    save(); renderAnimals();
  };
  $("pasteAdd").onclick = function () {
    var st = cur(), byName = {};
    st.groups.forEach(function (g) { byName[g.name.toLowerCase()] = g.id; });
    $("pasteList").value.split(/\r?\n/).forEach(function (line) {
      var c = line.split(/\t|,|;/).map(function (x) { return x.trim(); });
      if (!c[0] || /^(tag|id|animal)$/i.test(c[0])) return;
      var gid = "";
      if (c[3]) { gid = byName[c[3].toLowerCase()]; if (!gid) { gid = addGroup(st, c[3]); byName[c[3].toLowerCase()] = gid; } }
      var sex = /^f/i.test(c[2] || "") ? "F" : /^m/i.test(c[2] || "") ? "M" : "";
      if (!addAnimal(c[0], c[1], sex, gid)) { var a = st.animals[c[0]]; if (c[1]) a.cage = c[1]; if (sex) a.sex = sex; if (gid) a.group = gid; a.mt = now(); }
    });
    $("pasteList").value = ""; save(); renderAnimals();
  };
  Object.keys(T.DEF).forEach(function (k) {
    var el = $("th_" + k); if (!el) return;
    el.addEventListener("input", function () { var st = cur(); st.set = st.set || {}; st.set[k] = el.value.trim(); touch(st); save(); var set = T.set(st.set); el.classList.toggle("tg-changed", set[k] !== T.DEF[k]); });
    el.addEventListener("change", renderAnimals);
  });
  $("thReset").onclick = function () { var st = cur(); st.set = {}; touch(st); save(); renderAnimals(); };

  // ------------------------------------------------------------------ RANDOMIZE
  function rzCands(st, date) {
    return order(st).filter(function (a) { return a.status === "on" || (a.status === "out" && a.endWhy === "not randomized"); }).map(function (a) {
      var s = T.animalSeries(st, a.tag), p = null;
      s.pts.forEach(function (q) { if (q.date === date) p = q; });
      return { tag: a.tag, cage: a.cage, v: p && ok(p.v) ? p.v : null, bw: p && ok(p.bw) ? p.bw : null, group: a.group };
    }).filter(function (c) { return c.v != null; });
  }
  function rzGroupsN(st, nElig) {
    ui.rzN = ui.rzN || {};
    var k = st.groups.length;
    return st.groups.map(function (g) {
      var v = ui.rzN[st.id + "|" + g.id];
      return { id: g.id, n: v != null && v !== "" ? Math.max(0, parseInt(v, 10) || 0) : (k ? Math.floor(nElig / k) : 0) };
    });
  }
  function renderRandomize() {
    var st = cur(), dates = T.dates(st).slice().reverse();
    if (!mem.rzDate || dates.indexOf(mem.rzDate) < 0) mem.rzDate = st.rz && dates.indexOf(st.rz.date) >= 0 ? st.rz.date : dates[0];
    $("rzDate").innerHTML = dates.length ? dates.map(function (d) { return '<option value="' + d + '"' + (d === mem.rzDate ? " selected" : "") + ">" + shortDate(d) + " · " + rzCands(st, d).length + " tumors</option>"; }).join("") : "<option value=''>No measurements yet</option>";
    if (ui.rzSeed == null) ui.rzSeed = 1 + Math.floor(Math.random() * 999999);
    $("rzSeed").value = ui.rzSeed;
    if (document.activeElement !== $("rzMin")) $("rzMin").value = ui.rzMin != null ? ui.rzMin : "";
    if (document.activeElement !== $("rzMax")) $("rzMax").value = ui.rzMax != null ? ui.rzMax : "";
    var cands = mem.rzDate ? rzCands(st, mem.rzDate) : [], vmin = T.num(ui.rzMin), vmax = T.num(ui.rzMax);
    var elig = cands.filter(function (c) { return (vmin == null || c.v >= vmin) && (vmax == null || c.v <= vmax); });
    $("rzStrip").innerHTML = stripSVG(cands.map(function (c) { return c.v; }), vmin, vmax) + '<p class="cs-hint">' + cands.length + " tumors measured on this day · <b>" + elig.length + " eligible</b>" + (cands.length ? " · median " + fmtV(T.median(cands.map(function (c) { return c.v; }))) + " mm³" : "") + "</p>";
    var gs = rzGroupsN(st, elig.length), total = gs.reduce(function (s, g) { return s + g.n; }, 0);
    if (st.groups.length) {
      $("rzGroups").innerHTML = "<thead><tr><th></th><th>GROUP</th><th class='n'>ANIMALS</th></tr></thead><tbody>" + st.groups.map(function (g, i) {
        return '<tr><td class="x"><span class="tg-sw tg-sw-l" style="background:' + COL[i % COL.length] + '"></span></td><td>' + esc(g.name) + (st.ctrl === g.id ? " <span class='tg-dim'>(control)</span>" : "") + '</td><td class="n"><input type="text" class="pp-in tg-short" inputmode="numeric" data-g="' + esc(g.id) + '" value="' + gs[i].n + '" aria-label="Animals in ' + esc(g.name) + '"></td></tr>';
      }).join("") + "<tr class='tg-total'><td></td><td>TOTAL</td><td class='n'>" + total + " of " + elig.length + "</td></tr></tbody>";
      $("rzQuick").innerHTML = '<span class="cs-hint">Change the groups under ANIMALS.</span>';
    } else {
      $("rzGroups").innerHTML = "";
      $("rzQuick").innerHTML = '<label class="ds-unit-in"><span class="presets-k">GROUPS</span> <input type="text" class="pp-in tg-short" id="rzK" inputmode="numeric" value="4"></label> <button type="button" class="lm-link" id="rzMake">CREATE GROUPS</button>';
      $("rzMake").onclick = function () { var k = Math.min(12, Math.max(2, parseInt($("rzK").value, 10) || 4)); for (var i = 0; i < k; i++) addGroup(st, i === 0 ? "Vehicle" : "Group " + (i + 1)); save(); renderRandomize(); };
    }
    $("rzGo").disabled = !st.groups.length || !cands.length;
    renderRzOut();
  }
  function stripSVG(vs, vmin, vmax) {
    if (!vs.length) return "";
    var W = 640, H = 46, lo = Math.max(1, Math.min.apply(null, vs.filter(function (v) { return v > 0; }).concat([vmin || 1e9]))), hi = Math.max.apply(null, vs.concat([vmax || 0]));
    lo = Math.pow(10, Math.floor(Math.log10(lo))); hi = Math.pow(10, Math.ceil(Math.log10(Math.max(hi, lo * 10))));
    var x = function (v) { return 10 + (Math.log10(Math.max(v, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * (W - 20); };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="tg-svg" role="img" aria-label="Tumor volumes on this day">';
    if (vmin != null || vmax != null) s += '<rect x="' + x(vmin != null ? vmin : lo) + '" y="4" width="' + Math.max(1, x(vmax != null ? vmax : hi) - x(vmin != null ? vmin : lo)) + '" height="24" fill="#DDEBE3"/>';
    vs.forEach(function (v, i) { var ok = (vmin == null || v >= vmin) && (vmax == null || v <= vmax); s += '<circle cx="' + x(v).toFixed(1) + '" cy="' + (12 + (i % 3) * 5) + '" r="4" fill="' + (ok ? "#17403D" : "#FAF7EE") + '" stroke="#17403D" stroke-width="1.2"/>'; });
    for (var d = lo; d <= hi * 1.001; d *= 10) s += '<text x="' + x(d) + '" y="42" text-anchor="middle" class="tg-ax">' + fmtN(d) + "</text>";
    return s + '<text x="' + (W - 10) + '" y="42" text-anchor="end" class="tg-ax">mm³</text></svg>';
  }
  function renderRzOut() {
    var st = cur(), r = mem.rz, out = $("rzOut");
    if (!r || r.study !== st.id) { out.innerHTML = st.rz ? '<p class="cs-hint">Last applied: ' + shortDate(st.rz.date) + ", seed " + st.rz.seed + (st.rz.vmin != null || st.rz.vmax != null ? ", " + (st.rz.vmin != null ? st.rz.vmin : "") + "–" + (st.rz.vmax != null ? st.rz.vmax : "") + " mm³" : "") + ", " + st.rz.n + " animals in " + st.rz.k + " groups.</p>" : ""; return; }
    if (r.error) { out.innerHTML = '<p class="tg-err">' + esc(r.error) + "</p>"; return; }
    var h = '<div class="mm-wrap"><table class="pp-table"><thead><tr><th>GROUP</th><th class="n">n</th><th class="n">MEAN ± SD (MM³)</th><th class="n">MEDIAN</th><th class="n">RANGE</th><th class="n">WEIGHT (G)</th></tr></thead><tbody>';
    r.stats.forEach(function (s) {
      h += '<tr><td><span class="tg-sw" style="background:' + color(st, s.id) + '"></span>' + esc(gname(st, s.id)) + '</td><td class="n">' + s.n + '</td><td class="n">' + fmtV(s.mean) + " ± " + fmtV(s.sd) + '</td><td class="n">' + fmtV(s.median) + '</td><td class="n">' + fmtV(s.min) + "–" + fmtV(s.max) + '</td><td class="n">' + (ok(s.bwMean) ? fmtN(s.bwMean, 1) + " ± " + fmtN(s.bwSd, 1) : "–") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    h += '<p class="tg-ok">One-way ANOVA across groups: volume p = ' + fmtP(r.pVol) + (r.pBw != null ? ", body weight p = " + fmtP(r.pBw) : "") + ". A high p means the groups start alike. Seed " + r.seed + ": the same seed, date and settings give the same groups.</p>";
    h += groupDots(st, r);
    var existing = T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; }).length;
    h += '<div class="tg-apply"><label class="tg-check"><input type="checkbox" id="rzOut1" checked> Mark the ' + r.excluded.length + " animals left out as excluded</label>" +
      '<label class="tg-check"><input type="checkbox" id="rzD0"' + (!st.d0 || st.d0 === r.date ? " checked" : "") + "> Day 0 = " + shortDate(r.date) + (st.d0 && st.d0 !== r.date ? " (now " + shortDate(st.d0) + ")" : "") + "</label>" +
      (existing ? '<p class="tg-warnp">' + existing + " animals already have a group; APPLY replaces their groups.</p>" : "") +
      '<div class="ans-actions"><button type="button" class="btn" id="rzApply">APPLY TO THE STUDY</button><button type="button" class="lm-link" id="rzCsv">CSV</button><span class="btn-copied" id="rzDone" role="status"></span></div></div>';
    var rows = Object.keys(r.assign).sort(T.tagCmp);
    h += '<details class="tg-paste"><summary>Every animal (' + rows.length + " in groups, " + r.excluded.length + " left out)</summary>" + '<div class="mm-wrap"><table class="pp-table"><thead><tr><th>TAG</th><th>CAGE</th><th class="n">MM³</th><th class="n">G</th><th>GROUP</th></tr></thead><tbody>' +
      rows.map(function (t) { var c = r.byTag[t]; return "<tr><td>" + esc(t) + "</td><td>" + esc(c.cage || "") + '</td><td class="n">' + fmtV(c.v) + '</td><td class="n">' + (c.bw != null ? fmtN(c.bw, 1) : "") + '</td><td><span class="tg-sw" style="background:' + color(st, r.assign[t]) + '"></span>' + esc(gname(st, r.assign[t])) + "</td></tr>"; }).join("") +
      r.excluded.map(function (x) { return "<tr class='is-off'><td>" + esc(x.tag) + "</td><td>" + esc((r.byTag[x.tag] || {}).cage || "") + "</td><td class='n'>" + fmtV(x.v) + "</td><td></td><td>left out: " + esc(x.why) + "</td></tr>"; }).join("") + "</tbody></table></div></details>";
    out.innerHTML = h;
    $("rzApply").onclick = function () {
      var t = now();
      Object.keys(r.assign).forEach(function (tag) { var a = st.animals[tag]; a.group = r.assign[tag]; if (a.status === "out" && a.endWhy === "not randomized") { a.status = "on"; a.endWhy = ""; a.endDate = ""; } a.mt = t; });
      if ($("rzOut1").checked) r.excluded.forEach(function (x) { var a = st.animals[x.tag]; if (a && a.status === "on") { a.status = "out"; a.endWhy = "not randomized"; a.endDate = r.date; a.group = ""; a.mt = t; } });
      if ($("rzD0").checked) st.d0 = r.date;
      st.rz = { date: r.date, seed: r.seed, vmin: r.vmin, vmax: r.vmax, iter: 2000, bw: r.bw, n: rows.length, k: r.stats.length };
      st.mt = t; save();
      $("rzDone").textContent = "Applied: " + rows.length + " animals in " + r.stats.length + " groups.";
    };
    $("rzCsv").onclick = function () {
      var lines = ["tag,cage,volume_mm3,body_weight_g,group"];
      rows.forEach(function (t) { var c = r.byTag[t]; lines.push([t, c.cage || "", c.v.toFixed(1), c.bw != null ? c.bw : "", gname(st, r.assign[t])].map(T.csvCell).join(",")); });
      r.excluded.forEach(function (x) { var c = r.byTag[x.tag] || {}; lines.push([x.tag, c.cage || "", x.v != null ? x.v.toFixed(1) : "", c.bw != null ? c.bw : "", "left out: " + x.why].map(T.csvCell).join(",")); });
      download("randomization-" + slug(st.name) + "-" + r.date + ".csv", lines.join("\r\n") + "\r\n", "text/csv");
    };
  }
  function groupDots(st, r) {
    var all = []; r.stats.forEach(function (s) { all = all.concat(s.v); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.1 || 10; lo = Math.max(0, lo - pad); hi += pad;
    var W = 640, row = 30, H = r.stats.length * row + 26, x0 = 150, x = function (v) { return x0 + (v - lo) / (hi - lo) * (W - x0 - 14); };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="tg-svg tg-dots" role="img" aria-label="Volumes by group">';
    r.stats.forEach(function (g, i) {
      var y = 14 + i * row, c = color(st, g.id);
      s += '<text x="' + (x0 - 10) + '" y="' + (y + 4) + '" text-anchor="end" class="tg-lab">' + esc(gname(st, g.id)).slice(0, 22) + "</text>";
      g.v.forEach(function (v, j) { s += '<circle cx="' + x(v).toFixed(1) + '" cy="' + (y + ((j % 3) - 1) * 4) + '" r="4" fill="' + c + '" stroke="#FAF7EE" stroke-width="1.5"/>'; });
      s += '<path d="M' + x(g.mean).toFixed(1) + " " + (y - 10) + " V" + (y + 10) + '" stroke="#1B2224" stroke-width="2"/>';
    });
    var yb = H - 8;
    [lo, (lo + hi) / 2, hi].forEach(function (v) { s += '<text x="' + x(v) + '" y="' + yb + '" text-anchor="middle" class="tg-ax">' + fmtV(v) + "</text>"; });
    return s + '<text x="' + (x0 - 10) + '" y="' + yb + '" text-anchor="end" class="tg-ax">mm³ · bar = mean</text></svg>';
  }
  $("rzDate").onchange = function () { mem.rzDate = this.value; mem.rz = null; renderRandomize(); };
  $("rzMin").addEventListener("input", function () { ui.rzMin = this.value.trim(); save(); renderRandomize(); });
  $("rzMax").addEventListener("input", function () { ui.rzMax = this.value.trim(); save(); renderRandomize(); });
  $("rzSeed").addEventListener("input", function () { ui.rzSeed = parseInt(this.value, 10) || 1; save(); });
  $("rzNewSeed").onclick = function () { ui.rzSeed = 1 + Math.floor(Math.random() * 999999); save(); renderRandomize(); };
  $("rzGroups").addEventListener("input", function (e) { var g = e.target.getAttribute("data-g"); if (!g) return; ui.rzN = ui.rzN || {}; ui.rzN[cur().id + "|" + g] = e.target.value; save(); });
  $("rzGroups").addEventListener("change", function () { renderRandomize(); });
  $("rzGo").onclick = function () {
    var st = cur(), date = mem.rzDate, cands = rzCands(st, date), vmin = T.num(ui.rzMin), vmax = T.num(ui.rzMax);
    var elig = cands.filter(function (c) { return (vmin == null || c.v >= vmin) && (vmax == null || c.v <= vmax); }).length;
    var r = T.randomize(cands, rzGroupsN(st, elig), { seed: ui.rzSeed, iter: 2000, useBw: $("rzBw").checked, vmin: vmin, vmax: vmax });
    r.study = st.id; r.date = date; r.vmin = vmin; r.vmax = vmax; r.bw = $("rzBw").checked; r.byTag = {};
    cands.forEach(function (c) { r.byTag[c.tag] = c; });
    mem.rz = r; renderRzOut();
  };

  // ------------------------------------------------------------------ RESULTS
  var chartModel = null;
  function renderResults() {
    var st = cur(), set = T.set(st.set);
    var metric = ui.metric || "v", view = ui.view || "mean", err = ui.err || "sem";
    seg($("metricSeg"), [["v", "VOLUME"], ["rtv", "RELATIVE VOLUME"], ["bwPct", "BODY WEIGHT %"]], metric, function (v) { ui.metric = v; save(); renderResults(); });
    seg($("viewSeg"), [["mean", "GROUP MEANS"], ["each", "EACH ANIMAL"]], view, function (v) { ui.view = v; save(); renderResults(); });
    seg($("errSeg"), [["sem", "SEM"], ["sd", "SD"], ["none", "NONE"]], err, function (v) { ui.err = v; save(); renderResults(); });
    $("errSeg").closest(".dt-opt").hidden = view !== "mean";
    $("logY").checked = !!ui.log && metric !== "bwPct";
    $("logY").disabled = metric === "bwPct";
    var curves = T.curves(st, metric), series = [], notes = [];
    var label = { v: "Tumor volume (mm³)", rtv: "Relative tumor volume (V / V₀)", bwPct: "Body weight change (%)" }[metric];
    if (view === "mean") {
      curves.forEach(function (c) {
        var pts = c.pts.filter(function (p) { return !p.thin; });
        if (c.pts.some(function (p) { return p.thin; })) notes.push(c.name + " after day " + (pts.length ? pts[pts.length - 1].day : "–"));
        series.push({ id: c.gid, name: c.name, color: color(st, c.gid), n: c.n0, pts: pts.map(function (p) { var e = err === "sd" ? p.sd : err === "sem" ? p.sem : NaN; return { x: p.day, y: p.mean, e: e, n: p.n }; }) });
      });
    } else {
      T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; }).forEach(function (a) {
        var s = T.animalSeries(st, a.tag);
        series.push({ id: a.group, tag: a.tag, name: a.tag, color: color(st, a.group), thin: true, pts: s.pts.filter(function (p) { return ok(p[metric]); }).map(function (p) { return { x: p.day, y: p[metric] }; }) });
      });
    }
    var any = series.some(function (s) { return s.pts.length; });
    $("legend").innerHTML = st.groups.map(function (g) { return '<span class="tg-leg"><span class="tg-sw" style="background:' + color(st, g.id) + '"></span>' + esc(g.name) + " <span class='tg-dim'>n = " + T.liveAnimals(st).filter(function (a) { return a.group === g.id && a.status !== "out"; }).length + "</span></span>"; }).join("");
    var hline = metric === "v" ? { y: set.volMax, label: "endpoint " + fmtN(set.volMax) + " mm³" } : metric === "bwPct" ? { y: -set.wtLoss, label: "−" + set.wtLoss + "%" } : null;
    chartModel = any ? { series: series, xlab: "Day" + (st.d0 ? "" : " (from first measurement)"), ylab: label, log: $("logY").checked, hline: hline, metric: metric, view: view } : null;
    $("chart").innerHTML = any ? chartSVG(chartModel, $("chart").clientWidth || 800) : '<p class="tg-empty">No groups with measurements yet. Randomize, or set groups under ANIMALS.</p>';
    $("chartNote").textContent = view === "mean" ? (notes.length ? "Curves stop when fewer than " + set.minFrac + "% of a group's animals are measured: " + notes.join("; ") + ". " : "") + "Mean" + (err === "none" ? "" : " ± " + err.toUpperCase()) + " of the animals measured on each day." : "One line per animal, coloured by group.";
    var nAn = T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; }).length;
    $("curveSum").textContent = nAn + " ANIMALS · " + st.groups.length + " GROUPS" + (st.d0 ? " · DAY 0 " + shortDate(st.d0).toUpperCase() : "");
    renderTGI(st); renderWatch(st, set); renderKM(st); renderMethods(st, set);
  }
  function nice(lo, hi, n) {
    var span = hi - lo || Math.abs(hi) || 1, stp = Math.pow(10, Math.floor(Math.log10(span / n))), f = span / n / stp;
    stp *= f >= 5 ? 5 : f >= 2 ? 2 : 1;
    var a = Math.floor(lo / stp) * stp, out = [];
    for (var v = a; v <= hi + stp * 0.001; v += stp) out.push(+v.toFixed(10));
    return out;
  }
  function chartSVG(m, width, opts) {
    opts = opts || {};
    var W = Math.max(300, Math.min(width, 1100)), H = opts.h || (W < 600 ? 280 : 380), L = 62, R = 16, Tp = 14, B = 44;
    var xs = [], ys = [];
    m.series.forEach(function (s) { s.pts.forEach(function (p) { xs.push(p.x); ys.push(p.y); if (ok(p.e)) { ys.push(p.y + p.e); ys.push(p.y - p.e); } }); });
    if (m.hline && !opts.noHlineScale) ys.push(m.hline.y);
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs); if (x1 === x0) x1 = x0 + 1;
    var log = m.log, y0, y1, ticks;
    if (log) { var pos = ys.filter(function (y) { return y > 0; }); y0 = Math.pow(10, Math.floor(Math.log10(Math.min.apply(null, pos)))); y1 = Math.pow(10, Math.ceil(Math.log10(Math.max.apply(null, pos)))); ticks = []; for (var t = y0; t <= y1 * 1.001; t *= 10) ticks.push(t); }
    else { y0 = Math.min(0, Math.min.apply(null, ys)); y1 = Math.max.apply(null, ys); if (opts.y01) { y0 = 0; y1 = 1; } ticks = nice(y0, y1, 5); y0 = Math.min(y0, ticks[0]); y1 = Math.max(y1, ticks[ticks.length - 1]); }
    var X = function (x) { return L + (x - x0) / (x1 - x0) * (W - L - R); };
    var Y = function (y) { return log ? Tp + (1 - (Math.log10(Math.max(y, y0)) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0))) * (H - Tp - B) : Tp + (1 - (y - y0) / (y1 - y0)) * (H - Tp - B); };
    m.X = X; m.Y = Y; m.W = W; m.H = H; m.L = L; m.R = R; m.Tp = Tp; m.B = B;
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" class="tg-svg tg-plot" role="img" aria-label="' + esc(m.ylab) + ' by day">';
    ticks.forEach(function (t) { s += '<path d="M' + L + " " + Y(t).toFixed(1) + " H" + (W - R) + '" class="tg-grid"/><text x="' + (L - 6) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" class="tg-ax">' + (opts.pct ? Math.round(t * 100) + "%" : fmtN(t, Math.abs(t) < 10 && t % 1 ? 1 : 0)) + "</text>"; });
    nice(x0, x1, W < 600 ? 5 : 10).filter(function (t) { return t >= x0 - 1e-9 && t <= x1 + 1e-9 && t % 1 === 0; }).forEach(function (t) { s += '<text x="' + X(t).toFixed(1) + '" y="' + (H - B + 16) + '" text-anchor="middle" class="tg-ax">' + t + "</text>"; });
    s += '<path d="M' + L + " " + Tp + " V" + (H - B) + " H" + (W - R) + '" class="tg-axis"/>';
    if (!log && y0 < 0 && y1 > 0) s += '<path d="M' + L + " " + Y(0).toFixed(1) + " H" + (W - R) + '" class="tg-axis" opacity=".5"/>';
    s += '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle" class="tg-lab">' + esc(m.xlab) + "</text>";
    s += '<text transform="translate(14 ' + ((Tp + H - B) / 2) + ') rotate(-90)" text-anchor="middle" class="tg-lab">' + esc(m.ylab) + "</text>";
    if (m.hline && m.hline.y >= y0 && m.hline.y <= y1) s += '<path d="M' + L + " " + Y(m.hline.y).toFixed(1) + " H" + (W - R) + '" stroke="#A3341F" stroke-width="1.2" stroke-dasharray="5 4"/><text x="' + (W - R - 4) + '" y="' + (Y(m.hline.y) - 5).toFixed(1) + '" text-anchor="end" class="tg-ax" fill="#A3341F">' + esc(m.hline.label) + "</text>";
    m.series.forEach(function (sr) {
      if (!sr.pts.length) return;
      var d = "";
      sr.pts.forEach(function (p, i) {
        if (opts.step && i) d += " H" + X(p.x).toFixed(1) + " V" + Y(p.y).toFixed(1);
        else d += (i ? " L" : "M") + X(p.x).toFixed(1) + " " + Y(p.y).toFixed(1);
      });
      if (opts.step && sr.end != null) d += " H" + X(sr.end).toFixed(1);
      if (!sr.thin && !opts.step) sr.pts.forEach(function (p) { if (ok(p.e) && p.e > 0) s += '<path d="M' + X(p.x).toFixed(1) + " " + Y(p.y + p.e).toFixed(1) + " V" + Y(log ? Math.max(p.y - p.e, y0) : p.y - p.e).toFixed(1) + '" stroke="' + sr.color + '" stroke-width="1.2"/>'; });
      s += '<path d="' + d + '" fill="none" stroke="' + sr.color + '" stroke-width="' + (sr.thin ? 1.3 : 2) + '"' + (sr.thin ? ' opacity=".75"' : "") + ' stroke-linejoin="round"/>';
      if (!sr.thin && !opts.step) sr.pts.forEach(function (p) { s += '<circle cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="4" fill="' + sr.color + '" stroke="#FFFFFF" stroke-width="1.5"/>'; });
    });
    s += '<g class="tg-hover"></g></svg><div class="tg-tip" hidden></div>';
    return s;
  }
  function hover(box, getModel, fmt) {
    box.addEventListener("mousemove", function (e) {
      var m = getModel(); if (!m || !m.X) return;
      var svg = box.querySelector("svg"), tip = box.querySelector(".tg-tip"), g = box.querySelector(".tg-hover"); if (!svg || !tip) return;
      var r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) * m.W / r.width, sy = (e.clientY - r.top) * m.H / r.height;
      if (sx < m.L || sx > m.W - m.R) { tip.hidden = true; g.innerHTML = ""; return; }
      var best = null;
      m.series.forEach(function (s) { s.pts.forEach(function (p) { var dx = Math.abs(m.X(p.x) - sx); if (!best || dx < best.dx - 0.01) best = { dx: dx, x: p.x }; }); });
      if (!best) return;
      var rows = [], each = m.view === "each";
      m.series.forEach(function (s) { s.pts.forEach(function (p) { if (p.x === best.x) rows.push({ s: s, p: p, dy: Math.abs(m.Y(p.y) - sy) }); }); });
      if (each) { rows.sort(function (a, b) { return a.dy - b.dy; }); rows = rows.slice(0, 1); }
      g.innerHTML = '<path d="M' + m.X(best.x).toFixed(1) + " " + m.Tp + " V" + (m.H - m.B) + '" stroke="#1B2224" stroke-width="1" opacity=".35"/>' + rows.map(function (x) { return '<circle cx="' + m.X(x.p.x).toFixed(1) + '" cy="' + m.Y(x.p.y).toFixed(1) + '" r="5.5" fill="none" stroke="#1B2224" stroke-width="1.5"/>'; }).join("");
      tip.innerHTML = "<b>Day " + best.x + "</b>" + rows.map(function (x) { return '<div><span class="tg-sw" style="background:' + x.s.color + '"></span>' + esc(x.s.name) + ": " + fmt(x.p, m) + "</div>"; }).join("");
      tip.hidden = false;
      var bx = box.getBoundingClientRect(), left = e.clientX - bx.left + 14;
      if (left + 220 > bx.width) left = e.clientX - bx.left - 230;
      tip.style.left = Math.max(0, left) + "px"; tip.style.top = (e.clientY - bx.top + 10) + "px";
    });
    box.addEventListener("mouseleave", function () { var t = box.querySelector(".tg-tip"), g = box.querySelector(".tg-hover"); if (t) t.hidden = true; if (g) g.innerHTML = ""; });
  }
  hover($("chart"), function () { return chartModel; }, function (p, m) {
    var u = m.metric === "v" ? " mm³" : m.metric === "bwPct" ? "%" : "";
    var y = m.metric === "v" ? fmtV(p.y) : m.metric === "bwPct" ? sgn(p.y, 1) : fmtN(p.y, 2);
    return y + u + (ok(p.e) ? " ± " + (m.metric === "v" ? fmtV(p.e) : fmtN(p.e, m.metric === "rtv" ? 2 : 1)) : "") + (p.n ? " (n = " + p.n + ")" : "");
  });
  var kmModel = null;
  hover($("kmChart"), function () { return kmModel; }, function (p) { return Math.round(p.y * 100) + "% without endpoint"; });

  function renderTGI(st) {
    var ctrl = T.group(st, st.ctrl);
    if (!ctrl) { $("tgiTable").innerHTML = ""; $("tgiDay").innerHTML = ""; $("tgiNote").textContent = "Pick a control group under ANIMALS to get TGI and T/C."; $("tgiSum").textContent = ""; return; }
    var cv = T.curves(st, "v").filter(function (c) { return c.gid === st.ctrl; })[0], days = cv ? cv.pts.filter(function (p) { return p.day > 0; }).map(function (p) { return p.day; }) : [];
    var def = T.tgiDay(st);
    if (ui.tgiDay == null || days.indexOf(+ui.tgiDay) < 0 || ui.tgiStudy !== st.id) { ui.tgiDay = def; ui.tgiStudy = st.id; }
    $("tgiDay").innerHTML = days.map(function (d) { var p = cv.pts.filter(function (x) { return x.day === d; })[0]; return '<option value="' + d + '"' + (d === +ui.tgiDay ? " selected" : "") + ">Day " + d + " · control n = " + p.n + (d === def ? " (default)" : "") + "</option>"; }).join("");
    if (ui.tgiDay == null) { $("tgiTable").innerHTML = ""; $("tgiNote").textContent = "No treatment-day measurements in the control group yet."; return; }
    var r = T.tgi(st, +ui.tgiDay);
    var h = "<thead><tr><th>GROUP</th><th class='n'>n</th><th class='n'>MEAN ± SEM (MM³)</th><th class='n'>CHANGE FROM DAY 0</th><th class='n'>TGI %</th><th class='n'>T/C %</th><th class='n'>T/C RTV %</th><th class='n'>p (HOLM)</th></tr></thead><tbody>";
    r.rows.forEach(function (x) {
      h += "<tr><td><span class='tg-sw' style='background:" + color(st, x.gid) + "'></span>" + esc(x.name) + (x.ctrl ? " <span class='tg-dim'>control</span>" : "") + "</td><td class='n'>" + x.n + "</td><td class='n'>" + fmtV(x.mean) + " ± " + fmtV(x.sem) + "</td><td class='n'>" + sgn(x.dV, 0) + "</td>" +
        "<td class='n'><b>" + (x.ctrl ? "" : fmtN(x.tgi, 1)) + "</b></td><td class='n'>" + (x.ctrl ? "" : fmtN(x.tc, 1)) + "</td><td class='n'>" + (x.ctrl ? "" : fmtN(x.tcRtv, 1)) + "</td><td class='n'>" + (x.ctrl ? "" : fmtP(x.pAdj)) + "</td></tr>";
    });
    $("tgiTable").innerHTML = h + "</tbody>";
    var c = r.rows.filter(function (x) { return x.ctrl; })[0];
    $("tgiSum").textContent = "DAY " + r.day + " VS " + ctrl.name.toUpperCase();
    $("tgiNote").textContent = "TGI = (1 − ΔT/ΔC) × 100 on group mean volumes from Day 0 to day " + r.day + "; T/C = treated mean ÷ control mean. p: Welch t-test of volumes on day " + r.day + " against control, Holm-adjusted across " + (r.rows.length - 1) + " comparisons." + (c && c.n < (cv ? cv.n0 : 0) ? " Only " + c.n + " of " + cv.n0 + " control animals are still measured on this day, which lowers the control mean." : "");
  }
  function renderWatch(st, set) {
    var rows = [];
    T.liveAnimals(st).filter(function (a) { return a.status === "on"; }).forEach(function (a) {
      var s = T.animalSeries(st, a.tag), f = T.flags(st, s), pr = T.predict(s.pts, set), last = null;
      s.pts.forEach(function (p) { if (ok(p.v) || ok(p.bw)) last = p; });
      var soon = pr && pr.growing && !pr.far && pr.days <= set.predDays * 2;
      if (!f.length && !soon) return;
      rows.push({ a: a, s: s, f: f, pr: pr, last: last, lv: T.level(f), key: T.level(f) === "end" ? -1 : pr && (pr.reached ? 0 : pr.growing && !pr.far ? pr.days : 999) || 999 });
    });
    rows.sort(function (x, y) { return x.key - y.key || T.tagCmp(x.a.tag, y.a.tag); });
    if (!rows.length) { $("watchTable").innerHTML = "<tbody><tr><td class='tg-empty'>No animal on study is at or near an endpoint.</td></tr></tbody>"; return; }
    $("watchTable").innerHTML = "<thead><tr><th>TAG</th><th>GROUP</th><th>LAST MEASURED</th><th class='n'>MM³</th><th class='n'>DOUBLING</th><th>REACHES " + fmtN(set.volMax) + " MM³</th><th class='n'>WEIGHT</th><th>ALERTS</th></tr></thead><tbody>" + rows.map(function (r) {
      var p = r.last || {};
      return "<tr class='" + (r.lv ? "tg-row-" + r.lv : "") + "'><td><b>" + esc(r.a.tag) + "</b></td><td><span class='tg-sw' style='background:" + color(st, r.a.group) + "'></span>" + esc(gname(st, r.a.group) || "–") + "</td><td>" + (p.date ? shortDate(p.date) + " · day " + p.day : "") + "</td><td class='n'>" + fmtV(p.v) + "</td><td class='n'>" + (r.pr && r.pr.td ? fmtN(r.pr.td, 1) + " d" : "–") + "</td>" +
        "<td>" + (r.pr ? (r.pr.reached ? "<b>reached</b>" : r.pr.growing && !r.pr.far ? shortDate(r.pr.date) + " · in ~" + Math.max(1, Math.ceil(r.pr.days - T.diff(localToday(), r.pr.fromDate))) + " d" : "not growing") : "–") + "</td><td class='n'>" + (ok(p.bwPct) ? sgn(p.bwPct, 1) + "%" : "") + "</td><td>" + r.f.map(function (f) { return '<span class="tg-chip tg-' + f.lv + '" title="' + esc(f.text) + '">' + f.code + "</span>"; }).join(" ") + "</td></tr>";
    }).join("") + "</tbody>";
  }
  function renderKM(st) {
    var te = T.timeToEnd(st), ser = [], rows = [], ctrlObs = te[st.ctrl];
    st.groups.forEach(function (g) {
      var obs = te[g.id]; if (!obs || !obs.length) return;
      var k = T.km(obs), lr = g.id !== st.ctrl && ctrlObs ? T.logrank(obs, ctrlObs) : null;
      ser.push({ id: g.id, name: g.name, color: color(st, g.id), pts: k.steps.map(function (p) { return { x: p.t, y: p.s }; }), end: k.end });
      rows.push("<tr><td><span class='tg-sw' style='background:" + color(st, g.id) + "'></span>" + esc(g.name) + "</td><td class='n'>" + k.n + "</td><td class='n'>" + k.events + "</td><td class='n'>" + (k.median != null ? "day " + k.median : "not reached") + "</td><td class='n'>" + (g.id === st.ctrl ? "control" : lr ? fmtP(lr.p) : "–") + "</td></tr>");
    });
    if (!ser.length) { $("kmChart").innerHTML = ""; $("kmTable").innerHTML = ""; kmModel = null; return; }
    kmModel = { series: ser, xlab: "Day", ylab: "Without endpoint", log: false, metric: "km" };
    $("kmChart").innerHTML = chartSVG(kmModel, $("kmChart").clientWidth || 800, { step: true, y01: true, pct: true, h: 260 });
    $("kmTable").innerHTML = "<thead><tr><th>GROUP</th><th class='n'>n</th><th class='n'>EVENTS</th><th class='n'>MEDIAN</th><th class='n'>LOG-RANK p</th></tr></thead><tbody>" + rows.join("") + "</tbody>";
  }
  function methodsText(st, set) {
    var live = T.liveAnimals(st).filter(function (a) { return a.group && a.status !== "out"; });
    var parts = [];
    parts.push((st.model ? st.model.replace(/\.$/, "") + ". " : "") + "Tumors were measured with calipers" + (st.formula === "lwh" ? " in three dimensions" : "") + " and volume was calculated as " + T.FORMULAS[st.formula || "lw2"].say.replace(/^V = /, "") + ", where L is the longest diameter and W the perpendicular diameter" + (st.formula === "lwh" ? " and H the height" : "") + ". Body weight was recorded at each measurement.");
    if (st.rz) parts.push("On " + st.rz.date + (st.d0 === st.rz.date ? " (Day 0)" : "") + ", mice" + (st.rz.vmin != null || st.rz.vmax != null ? " with tumors of " + (st.rz.vmin != null ? st.rz.vmin : "") + "–" + (st.rz.vmax != null ? st.rz.vmax : "") + " mm³" : "") + " were randomized into " + st.rz.k + " groups (n = " + st.groups.map(function (g) { return live.filter(function (a) { return a.group === g.id; }).length; }).join(", ") + ") balanced on tumor volume" + (st.rz.bw ? " and body weight" : "") + " by block randomization in volume order, keeping the best of " + fmtN(st.rz.iter) + " allocations by group mean and SD (labmate.tools Tumor Growth Study Tracker, seed " + st.rz.seed + ").");
    parts.push("Humane endpoints were a tumor volume of " + fmtN(set.volMax) + " mm³" + (set.diamMax > 0 ? ", a longest diameter of " + set.diamMax + " mm" : "") + " or " + set.wtLoss + "% body weight loss from " + (set.wtRef === "peak" ? "the highest recorded weight" : "baseline") + ".");
    var day = ui.tgiDay;
    if (T.group(st, st.ctrl) && day != null) parts.push("Tumor growth inhibition on day " + day + " was calculated as TGI = (1 − ΔT/ΔC) × 100, where ΔT and ΔC are the changes in mean tumor volume from Day 0 in the treated and control (" + gname(st, st.ctrl) + ") groups, and T/C as the ratio of mean volumes. Volumes on day " + day + " were compared with control by Welch's t-test with Holm correction. Group curves are shown while at least " + set.minFrac + "% of a group's animals were measured.");
    parts.push("Time to endpoint was estimated by the Kaplan–Meier method and compared with control by the log-rank test.");
    return parts.join(" ");
  }
  function renderMethods(st, set) { $("methods").textContent = methodsText(st, set); }
  $("copyMethods").onclick = function () { LM.copy($("methods").textContent, function (ok) { $("copied").textContent = ok ? "Copied" : "Select and copy the text"; setTimeout(function () { $("copied").textContent = ""; }, 2500); }); };
  $("logY").onchange = function () { ui.log = this.checked; save(); renderResults(); };
  $("tgiDay").onchange = function () { ui.tgiDay = +this.value; save(); renderResults(); };
  var CSS_EXPORT = '<style>text{font-family:"IBM Plex Sans",Helvetica,Arial,sans-serif;font-size:12px;fill:#4A5655}.tg-grid{stroke:#E8E4D8}.tg-axis{stroke:#1B2224;stroke-width:1.2;fill:none}.tg-lab{fill:#1B2224}</style>';
  function exportSVG() {
    var st = cur(), m = chartModel; if (!m) return null;
    var svg = $("chart").querySelector("svg").cloneNode(true);
    svg.querySelector(".tg-hover").remove();
    var W = m.W, H = m.H, legH = 22 * Math.ceil(st.groups.length / 3) + 10;
    svg.setAttribute("viewBox", "0 0 " + W + " " + (H + legH)); svg.setAttribute("height", H + legH); svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    var leg = st.groups.map(function (g, i) { var x = 62 + (i % 3) * ((W - 80) / 3), y = H + 16 + Math.floor(i / 3) * 22; return '<rect x="' + x + '" y="' + (y - 9) + '" width="12" height="12" rx="2" fill="' + color(st, g.id) + '"/><text x="' + (x + 18) + '" y="' + (y + 1) + '" class="tg-lab">' + esc(g.name) + "</text>"; }).join("");
    return svg.outerHTML.replace(/<svg([^>]*)>/, "<svg$1>" + CSS_EXPORT + '<rect width="100%" height="100%" fill="#FFFFFF"/>').replace("</svg>", leg + "</svg>");
  }
  $("svgOut").onclick = function () { var s = exportSVG(); if (s) download("tumor-growth-" + slug(cur().name) + ".svg", s, "image/svg+xml"); };
  $("pngOut").onclick = function () {
    var s = exportSVG(); if (!s) return;
    var img = new Image(), vb = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(s);
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = vb[1] * 2; c.height = vb[2] * 2;
      var g = c.getContext("2d"); g.scale(2, 2); g.drawImage(img, 0, 0);
      c.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "tumor-growth-" + slug(cur().name) + ".png"; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500); });
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  };
  $("csvLong").onclick = function () { var st = cur(); download("tumor-growth-" + slug(st.name) + ".csv", T.toCSV(st), "text/csv"); };
  $("csvWide").onclick = function () { var st = cur(); download("tumor-volumes-by-day-" + slug(st.name) + ".csv", T.toWideCSV(st, "v"), "text/csv"); };
  var rT; window.addEventListener("resize", function () { clearTimeout(rT); rT = setTimeout(function () { if ((ui.tab || "record") === "results" && cur()) renderResults(); }, 200); });

  // ------------------------------------------------------------------ SYNC
  function renderSync() {
    var st = cur();
    seg($("scopeSeg"), [["day", "TODAY'S CHANGES"], ["week", "LAST 7 DAYS"], ["all", "WHOLE STUDY"]], ui.scope || "all", function (v) { ui.scope = v; save(); renderSync(); if (mem.qr) showQR(); });
    $("qrShow").disabled = $("saveJson").disabled = $("saveCsv").disabled = !st;
  }
  function since(scope) {
    if (scope === "day") { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
    if (scope === "week") return now() - 7 * T.dayMs;
    return 0;
  }
  function compress(bytes) {
    if (typeof CompressionStream === "undefined") return Promise.resolve(null);
    var cs = new CompressionStream("deflate-raw"), w = cs.writable.getWriter(); w.write(bytes); w.close();
    return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function decompress(bytes) {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot unpack the code. Update it, or use a file."));
    var ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter(); w.write(bytes); w.close();
    return new Response(ds.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function payloadOf(st, scope) {
    var json = JSON.stringify(T.pack(st, since(scope))), raw = T.utf8(json);
    return compress(raw).then(function (z) { return z && z.length < raw.length ? "Z" + T.b45enc(z) : "J" + T.b45enc(raw); });
  }
  function readPayload(p) {
    var kind = p.charAt(0), bytes = T.b45dec(p.slice(1));
    return (kind === "Z" ? decompress(bytes) : Promise.resolve(bytes)).then(function (b) { return T.unpack(JSON.parse(T.unutf8(b))); });
  }
  function qrSVG(text) {
    var q = qrcode(0, "M"); q.addData(text, "Alphanumeric"); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  }
  function showQR() {
    var st = cur(); if (!st) return;
    stopQR();
    payloadOf(st, ui.scope || "all").then(function (p) {
      var frames = T.frames(p, T.newId().slice(0, 4)), svgs = frames.map(qrSVG), i = 0;
      mem.qr = { frames: frames, svgs: svgs, i: 0, paused: false, timer: null };
      $("qrBox").hidden = false;
      function draw() {
        $("qrImg").innerHTML = svgs[mem.qr.i];
        $("qrPart").textContent = frames.length > 1 ? "CODE " + (mem.qr.i + 1) + " OF " + frames.length + " · they change by themselves" : "ONE CODE · " + Object.keys(st.meas).length + " measurements in the study";
      }
      draw();
      if (frames.length > 1) mem.qr.timer = setInterval(function () { if (mem.qr.paused) return; mem.qr.i = (mem.qr.i + 1) % frames.length; draw(); }, 900);
      $("qrPause").hidden = frames.length < 2;
      $("qrPause").textContent = "PAUSE";
      $("qrBox").scrollIntoView({ block: "nearest" });
    });
  }
  function stopQR() { if (mem.qr && mem.qr.timer) clearInterval(mem.qr.timer); mem.qr = null; $("qrBox").hidden = true; $("qrImg").innerHTML = ""; }
  $("qrShow").onclick = showQR;
  $("qrStop").onclick = stopQR;
  $("qrPause").onclick = function () { if (!mem.qr) return; mem.qr.paused = !mem.qr.paused; this.textContent = mem.qr.paused ? "PLAY" : "PAUSE"; if (mem.qr.paused) { mem.qr.i = (mem.qr.i + 1) % mem.qr.frames.length; $("qrImg").innerHTML = mem.qr.svgs[mem.qr.i]; $("qrPart").textContent = "CODE " + (mem.qr.i + 1) + " OF " + mem.qr.frames.length + " · tap PLAY, or PAUSE again for the next"; } };

  var collector = T.collector();
  function onScanText(text) {
    var r = collector.add(text);
    if (!r.ok) { $("scanProg").textContent = "That code is not from this tool."; return false; }
    $("scanProg").textContent = r.done ? "All " + r.n + " parts in." : "Got " + r.have + " of " + r.n + " parts · keep the camera on the codes";
    if (r.done) {
      var p = collector.payload(); collector = T.collector(); stopScan();
      readPayload(p).then(function (inc) { mergeIncoming(inc, "QR code"); }, function (e) { showMerge('<p class="tg-err">' + esc(e.message || "Could not read the transfer.") + "</p>"); });
      return true;
    }
    return false;
  }
  function decodeFrame(src, w, h) {
    var c = mem.canvas || (mem.canvas = document.createElement("canvas")), scale = Math.min(1, 900 / Math.max(w, h));
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0, c.width, c.height);
    if (!window.jsQR) return null;
    var d = g.getImageData(0, 0, c.width, c.height), r = window.jsQR(d.data, c.width, c.height, { inversionAttempts: "dontInvert" });
    return r ? r.data : null;
  }
  function stopScan() {
    if (mem.scan) { mem.scan.stop = true; if (mem.scan.stream) mem.scan.stream.getTracks().forEach(function (t) { t.stop(); }); }
    mem.scan = null; $("scanBox").hidden = true;
  }
  $("qrScan").onclick = function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showMerge('<p class="tg-err">This browser cannot open the camera here. Use READ A PHOTO, or a file.</p>'); return; }
    stopScan(); collector = T.collector();
    var sc = mem.scan = { stop: false }, v = $("qrVideo"), det = null;
    if ("BarcodeDetector" in window) { try { det = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { det = null; } }
    $("scanBox").hidden = false; $("scanProg").textContent = "Starting the camera…";
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false }).then(function (stream) {
      if (sc.stop) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      sc.stream = stream; v.srcObject = stream; v.play();
      $("scanProg").textContent = "Point the camera at the code on the other screen";
      (function loop() {
        if (sc.stop) return;
        if (v.readyState < 2) { setTimeout(loop, 150); return; }
        var p = det ? det.detect(v).then(function (rs) { return rs && rs[0] ? rs[0].rawValue : null; }, function () { return null; }) : Promise.resolve(decodeFrame(v, v.videoWidth, v.videoHeight));
        p.then(function (t) { if (t && onScanText(t)) return; setTimeout(loop, 120); });
      })();
    }, function (e) { stopScan(); showMerge('<p class="tg-err">The camera did not open (' + esc(e.name || e.message || "blocked") + "). Allow camera access for this site, or use READ A PHOTO.</p>"); });
  };
  $("scanStop").onclick = stopScan;
  $("qrPhoto").onchange = function () {
    var f = this.files && this.files[0]; this.value = ""; if (!f) return;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var t = decodeFrame(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(url);
      $("scanBox").hidden = false; $("qrVideo").hidden = true;
      if (!t) { $("scanProg").textContent = "No code found in that photo. Hold the phone closer and keep the code flat."; return; }
      if (!onScanText(t)) $("scanProg").textContent += " · read the next one with another photo or the camera";
    };
    img.src = url;
  };

  function showMerge(h) { var b = $("mergeBox"); b.innerHTML = h; b.hidden = false; if ((ui.tab || "") !== "sync") setTab("sync"); b.scrollIntoView({ block: "nearest" }); }
  function reportText(rep, src) {
    var m = rep.meas, a = rep.animals;
    return "<b>Merged from " + esc(src) + ".</b> Measurements: " + m.added + " added, " + m.updated + " updated" + (m.kept ? ", " + m.kept + " kept as they were here (this device's edit was newer)" : "") + ". Animals: " + a.added + " added, " + a.updated + " updated" + (a.kept ? ", " + a.kept + " kept" : "") + ". Study settings " + (rep.settings === "updated" ? "taken from the other copy (newer)" : "kept") + ".";
  }
  function mergeIncoming(inc, src) {
    var here = state.studies[inc.id];
    if (here) { var r = T.merge(here, inc); r.study.id = here.id; state.studies[here.id] = r.study; state.cur = here.id; save(); render(); showMerge('<p class="tg-ok">' + reportText(r.report, src) + "</p>"); return; }
    var other = cur(), h = '<p><b>“' + esc(inc.name || "Untitled") + "”</b> from " + esc(src) + " is not on this device yet (" + Object.keys(inc.animals).length + " animals, " + Object.keys(inc.meas).length + " measurements).</p><div class='ans-actions'><button type='button' class='btn' id='mAdd'>ADD AS A STUDY</button>" +
      (other && other.id !== "EXAMPLE1" ? "<button type='button' class='lm-link' id='mInto'>MERGE INTO “" + esc(other.name) + "”</button>" : "") + "<button type='button' class='lm-link' id='mNo'>CANCEL</button></div>";
    showMerge(h);
    $("mAdd").onclick = function () { state.studies[inc.id] = inc; state.cur = inc.id; save(); render(); showMerge('<p class="tg-ok"><b>Added “' + esc(inc.name || "Untitled") + "”.</b> Later transfers of this study merge into it.</p>"); };
    if ($("mInto")) $("mInto").onclick = function () { var r = T.merge(other, inc); r.study.id = other.id; state.studies[other.id] = r.study; save(); render(); showMerge('<p class="tg-ok">' + reportText(r.report, src) + "</p>"); };
    $("mNo").onclick = function () { $("mergeBox").hidden = true; };
  }
  $("saveJson").onclick = function () {
    var st = cur(); if (!st) return;
    var text = JSON.stringify({ app: "labmate.tools/tumor-growth", algo: T.ALGO, exported: new Date().toISOString(), study: T.pack(st, 0) });
    var name = "tumor-study-" + slug(st.name) + "-" + localToday() + ".json";
    var file = typeof File !== "undefined" ? new File([text], name, { type: "application/json" }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      navigator.share({ files: [file], title: st.name }).catch(function (e) { if (e && e.name !== "AbortError") download(name, text, "application/json"); });
    } else download(name, text, "application/json");
  };
  $("saveCsv").onclick = function () { var st = cur(); if (st) download("tumor-growth-" + slug(st.name) + ".csv", T.toCSV(st), "text/csv"); };
  $("fileIn").onchange = function () {
    var f = this.files && this.files[0]; this.value = ""; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { importText(String(rd.result), f.name); };
    rd.readAsText(f);
  };
  function importText(text, name) {
    var t = text.trim();
    if (t.charAt(0) === "{") {
      try {
        var o = JSON.parse(t), inc = T.unpack(o.study || o);
        mergeIncoming(inc, name);
      } catch (e) { showMerge('<p class="tg-err">' + esc(name) + " is not a study file from this tool (" + esc(e.message) + ").</p>"); }
      return;
    }
    var st = cur();
    if (!st) { st = T.newStudy(name.replace(/\.[^.]+$/, ""), now()); state.studies[st.id] = st; state.cur = st.id; }
    var r = T.fromCSV(T.parseCSV(t), now());
    if (r.error) { showMerge('<p class="tg-err">' + esc(name) + ": " + esc(r.error) + "</p>"); return; }
    var byName = {}; st.groups.forEach(function (g) { byName[g.name.toLowerCase()] = g.id; });
    var rep = { animals: { added: 0, updated: 0, kept: 0 }, meas: { added: 0, updated: 0, kept: 0 }, settings: "kept" };
    Object.keys(r.animals).forEach(function (tag) {
      var a = r.animals[tag], gid = "";
      if (a.group) { gid = byName[a.group.toLowerCase()] || (byName[a.group.toLowerCase()] = addGroup(st, a.group)); }
      var have = st.animals[tag];
      if (!have || have.del) { st.animals[tag] = { tag: tag, cage: a.cage, sex: a.sex, group: gid, status: a.status || "on", mt: a.mt }; rep.animals.added++; }
      else {
        var ch = false;
        if (a.cage && a.cage !== have.cage) { have.cage = a.cage; ch = true; }
        if (a.sex && a.sex !== have.sex) { have.sex = a.sex; ch = true; }
        if (gid && gid !== have.group) { have.group = gid; ch = true; }
        if (ch) { have.mt = Math.max(have.mt || 0, a.mt); rep.animals.updated++; }
      }
    });
    var m2 = T.merge({ mt: st.mt, animals: {}, meas: st.meas }, { mt: 0, animals: {}, meas: r.meas });
    st.meas = m2.study.meas; rep.meas = m2.report.meas;
    save(); render();
    showMerge('<p class="tg-ok">' + reportText(rep, name) + (r.skipped.length ? " " + r.skipped.length + " rows skipped (" + esc(r.skipped.slice(0, 3).map(function (s) { return "line " + s.line + ": " + s.why; }).join("; ")) + (r.skipped.length > 3 ? "…" : "") + ")." : "") + "</p>");
  }

  // ------------------------------------------------------------------ offline copy (service worker scoped to this tool)
  function offlineLabel() {
    var o = $("offline");
    if (!navigator.onLine) o.textContent = "OFFLINE · SAVING ON THIS DEVICE";
    else o.textContent = mem.sw ? "WORKS OFFLINE" : "";
  }
  window.addEventListener("online", offlineLabel); window.addEventListener("offline", offlineLabel);
  var secure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if ("serviceWorker" in navigator && secure) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
        var base = location.href.split("#")[0].split("?")[0];
        var urls = [location.href.split("#")[0]].concat(performance.getEntriesByType("resource").map(function (r) { return r.name; }).filter(function (u) {
          return u.indexOf(location.origin + "/") === 0 || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u);
        })).concat(["vendor/jsqr.min.js?v=1", "vendor/qrcode.min.js?v=1"].map(function (u) { return new URL(u, base).href; }));
        if (reg.active) reg.active.postMessage({ cache: urls });
        mem.sw = true; offlineLabel();
      }).catch(function () { /* no offline copy */ });
    });
  }

  // ------------------------------------------------------------------ start
  var h0 = (location.hash || "").slice(1);
  if (["record", "animals", "randomize", "results", "sync"].indexOf(h0) >= 0) ui.tab = h0;
  if (!ui.tab) ui.tab = window.innerWidth < 720 ? "record" : "results";
  window.addEventListener("hashchange", function () { var h = location.hash.slice(1); if (["record", "animals", "randomize", "results", "sync"].indexOf(h) >= 0 && h !== ui.tab) { ui.tab = h; save(); render(); } });
  render(); offlineLabel();

  window.LMT_TG = { tab: setTab };
  window.LMT_TG_TEST = { T: T, get state() { return state; }, mem: mem, cur: cur, render: render, importText: importText, readPayload: readPayload, payloadOf: payloadOf, onScanText: onScanText, methods: function () { return methodsText(cur(), T.set(cur().set)); } };
})();
