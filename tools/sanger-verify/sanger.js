// labmate.tools — 11.1 Sanger Sequence Verifier (page)
(function () {
  "use strict";
  var LM = window.LM, S = window.LMSG, AB = window.LMAB;
  var KEY = "labmate.sanger.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = LM.esc;
  var BASE_COL = { A: "#1F9E5B", C: "#257DE0", G: "#1B2224", T: "#E0453A" };
  var CLS_BG = { conf: "#F6D5CD", review: "#F6E7C8", low: "#E4E2DA", noise: "#ECEAE3" };


  // ---------------------------------------------------------------- state
  function thDefaults() { var t = {}; Object.keys(S.TH).forEach(function (k) { t[k] = String(S.TH[k]); }); return t; }
  function fresh() { return { ref: null, roi: null, th: thDefaults(), groups: {}, sel: null, example: false, zoom: 14 }; }
  var state = LM.load(KEY);
  if (!state || typeof state !== "object") state = null;
  var restored = !!(state && state.ref && state.ref.seq);
  if (!state) state = fresh();
  (function fill() { var f = fresh(); Object.keys(f).forEach(function (k) { if (state[k] == null) state[k] = f[k]; }); Object.keys(f.th).forEach(function (k) { if (state.th[k] == null) state.th[k] = f.th[k]; }); })();
  var reads = [];          // {file, raw (LMAB.parse output) | null, err}
  var res = null, selEv = null, selCol = null, refMsgs = null, readMsgs = null;
  var cache = new Map(), idxCache = { key: null, idx: null };
  function save() { try { LM.save(KEY, state); } catch (e) {} }

  function thParsed() { var t = {}; Object.keys(S.TH).forEach(function (k) { var v = LM.parse(state.th[k]); t[k] = v != null && isFinite(v) ? v : null; }); return S.th(t); }
  function refKey() { var r = state.ref; if (!r) return ""; var h = 0; for (var i = 0; i < r.seq.length; i += 7) h = (h * 31 + r.seq.charCodeAt(i)) | 0; return r.seq.length + ":" + h + ":" + (r.circular ? 1 : 0); }
  function roiCore() {
    var r = state.roi; if (!r || r.start == null || r.end == null) return null;
    return { start: r.start, end: r.end, cds: r.cds === "+" || r.cds === "-", strand: r.cds === "-" ? -1 : 1, label: r.label || "" };
  }
  function fmtPos(p) { return String(p + 1); }

  // ---------------------------------------------------------------- analysis
  function analyse() {
    res = null;
    if (!state.ref || !reads.length) return;
    var th = thParsed(), ref = { seq: state.ref.seq, circular: !!state.ref.circular }, rk = refKey();
    if (idxCache.key !== rk) { idxCache = { key: rk, idx: S.index(ref.seq, ref.circular) }; }
    var groups = {}, order = [];
    reads.forEach(function (x) {
      var g = state.groups[x.file] || S.groupKey(x.file);
      if (!groups[g]) { groups[g] = []; order.push(g); }
      if (x.err) { groups[g].push({ file: x.file, err: x.err, r: null, a: null, c: null }); return; }
      var key = x.file + "|" + rk + "|" + th.mott + "|" + th.minLen, hit = cache.get(key);
      if (!hit) {
        var r = S.prepRead(x.raw, x.file, th);
        hit = { r: r, a: S.alignRead(ref, idxCache.idx, r, th) };
        cache.set(key, hit);
      }
      groups[g].push({ file: x.file, r: hit.r, a: hit.a, c: hit.a.status === "ok" ? S.callRead(ref, hit.r, hit.a, th) : null });
    });
    order.sort(natural);
    var roi = roiCore();
    res = { th: th, roi: roi, ref: ref, clones: order.map(function (g) {
      var j = S.judge(ref, groups[g], roi, th);
      j.id = g; j.lay = null;
      return j;
    }) };
    if (!state.sel || !res.clones.some(function (c) { return c.id === state.sel; })) {
      var pick = res.clones.filter(function (c) { return c.verdict === "fail"; })[0] || res.clones.filter(function (c) { return c.verdict === "review"; })[0] || res.clones[0];
      state.sel = pick ? pick.id : null; selEv = null; selCol = null;
    }
  }
  function natural(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); }
  function clone() { return res && state.sel ? res.clones.filter(function (c) { return c.id === state.sel; })[0] : null; }
  function layOf(c) { if (c && !c.lay) c.lay = S.layout(res.ref, c); return c ? c.lay : null; }

  // ---------------------------------------------------------------- loading
  function setRef(p, src) {
    if (!p.seq || p.seq.length < 20) throw new Error("refshort");
    state.ref = { name: p.name || "reference", seq: p.seq, circular: p.circular == null ? p.seq.length > 1500 && p.seq.length < 30000 : !!p.circular, features: p.features || [], src: src || "", def: p.def || "", topoGiven: p.circular != null };
    state.roi = null;
    // the one coding feature that is not a marker gene becomes the region
    var cand = (p.features || []).filter(function (f) { return f.type === "CDS" && !/amp|bla\b|kan|neo|aph|cat\b|cm\b|chlor|tet|hyg|puro|pac\b|bsd|blast|zeo|bleo|sh ble|gent|spec|aad|strep|rop\b|rep\b|repa|lacI|resist/i.test(f.label); });
    if (cand.length === 1) pickFeature(cand[0]);
    cache.clear(); state.example = false; save();
  }
  function pickFeature(f) {
    state.roi = { start: f.start, end: f.end, cds: f.type === "CDS" ? (f.strand === -1 ? "-" : "+") : "no", label: f.label };
  }
  function refError(e, name) {
    var c = e && (e.code || e.message);
    if (c === "dna") return { en: name + ": a SnapGene .dna file — in SnapGene choose File › Export › GenBank, then open the .gb here." };
    if (c === "refshort") return { en: name + ": no DNA sequence found (at least 20 bases needed)." };
    return { en: name + ": could not be read as GenBank, FASTA or a plain sequence." };
  }
  function readRefFile(file) {
    if (/\.dna$/i.test(file.name)) { refMsgs = [Object.assign({ ok: false }, refError({ code: "dna" }, file.name))]; render(); return Promise.resolve(); }
    return file.text().then(function (t) {
      var p = S.parseRef(t, file.name);
      setRef(p, file.name);
      refMsgs = [refOk(p, file.name)];
    }).catch(function (e) { refMsgs = [Object.assign({ ok: false }, refError(e, file.name))]; }).then(render);
  }
  function refOk(p, name) {
    var f = p.features.length, roi = state.roi;
    var en = name + ": " + (p.format === "genbank" ? "GenBank" : p.format === "fasta" ? "FASTA" : "sequence") + ", " + p.seq.length + " bp" + (f ? ", " + f + " features" : "") + (roi ? ". Region set to " + roi.label + " — change it below." : "");
    var m = { ok: true, en: en };
    return m;
  }
  function readTraceFiles(files) {
    files = Array.prototype.slice.call(files || []);
    var refLike = files.filter(function (f) { return /\.(gb|gbk|genbank|gbff|fa|fasta|fas|fna|seq|ape|dna)$/i.test(f.name); });
    var traces = files.filter(function (f) { return refLike.indexOf(f) < 0; });
    var chain = refLike.length ? readRefFile(refLike[0]) : Promise.resolve();
    readMsgs = [];
    if (state.example) { reads = []; cache.clear(); state.example = false; state.groups = {}; state.sel = null; }
    return chain.then(function () {
      return Promise.all(traces.map(function (f) {
        return f.arrayBuffer().then(function (buf) {
          var raw = AB.parse(buf);
          return { file: f.name, raw: raw, err: null };
        }).catch(function (e) { return { file: f.name, raw: null, err: (e && (e.code || e.message)) || "bad" }; });
      }));
    }).then(function (list) {
      var ok = 0, bad = 0;
      list.forEach(function (x) {
        reads = reads.filter(function (y) { return y.file !== x.file; });
        reads.push(x);
        if (x.err) bad++; else ok++;
      });
      reads.sort(function (a, b) { return natural(a.file, b.file); });
      if (list.length) readMsgs.push({ ok: true, en: ok + " trace file" + (ok === 1 ? "" : "s") + " read" + (bad ? ", " + bad + " could not be read" : "") });
      if (!state.ref && list.length) readMsgs.push({ ok: false, en: "Now open the plasmid or reference sequence in step 1." });
      selEv = null; selCol = null;
      render();
    });
  }
  function errText(code) {
    var m = {
      notabif: ["not an ABI trace file (.ab1)", ""],
      scf: ["an SCF trace — not read yet; ask your provider for .ab1", ""],
      baddir: ["the file is damaged or cut off", ""],
      short: ["the file is damaged or cut off", ""],
      nobases: ["no base calls in the file", ""]
    }[code] || ["could not be read", ""];
    return m[0];
  }
  var EX_FILES = ["C1_M13F", "C1_M13R", "C2_M13F", "C2_M13R", "C3_M13F", "C3_M13R", "C4_M13F", "C4_M13R"];
  function loadExample() {
    var th = state.th, zoom = state.zoom;
    return fetch("examples/pUC19-GFP.gb").then(function (r) { if (!r.ok) throw new Error("x"); return r.text(); }).then(function (t) {
      return Promise.all(EX_FILES.map(function (f) { return fetch("examples/" + f + ".ab1").then(function (r) { if (!r.ok) throw new Error("x"); return r.arrayBuffer(); }); })).then(function (bufs) {
        state = fresh(); state.th = th; state.zoom = zoom;
        setRef(S.parseRef(t, "pUC19-GFP.gb"), "pUC19-GFP.gb");
        reads = bufs.map(function (b, i) { return { file: EX_FILES[i] + ".ab1", raw: AB.parse(b), err: null }; });
        cache.clear(); state.example = true; state.sel = "C2"; refMsgs = null; readMsgs = null; selEv = null; selCol = null;
        render();
        var c = clone(); if (c) { var e = c.events.filter(function (m) { return m.cls === "conf"; })[0]; if (e) selectEvent(c.events.indexOf(e), true); }
      });
    }).catch(function () { refMsgs = [{ ok: false, en: "The example could not be loaded." }]; render(); });
  }

  // ---------------------------------------------------------------- text helpers
  var VERDICT = { pass: ["PASS", "", "sg-v-pass"], review: ["REVIEW", "", "sg-v-review"], fail: ["FAIL", "", "sg-v-fail"] };
  function verdictHtml(v) { var q = VERDICT[v]; return '<span class="sg-v ' + q[2] + '">' + q[0] + "</span>"; }
  var CLS = { conf: ["CONFIDENT", ""], review: ["CHECK", ""], low: ["LOW QUALITY", ""], noise: ["NOISE", ""] };
  function clsHtml(c) { var q = CLS[c] || CLS.review; return '<span class="sg-c sg-c-' + c + '">' + q[0] + "</span>"; }
  function evLabel(m) {
    var L0 = res.ref.seq.length;
    if (m.type === "sub") return fmtPos(m.pos) + " " + m.ref + ">" + m.alt;
    if (m.type === "mix") return fmtPos(m.pos) + " " + m.ref + "/" + "2nd peak";
    if (m.type === "del") return m.len === 1 ? fmtPos(m.pos) + " del" + m.ref : fmtPos(m.pos) + "–" + fmtPos((m.pos + m.len - 1) % L0) + " del" + (m.len <= 6 ? m.ref : " " + m.len + " bp");
    return fmtPos(m.pos) + "_" + fmtPos((m.pos + 1) % L0) + " ins" + (m.alt.length <= 6 ? m.alt : " " + m.alt.length + " bp");
  }
  function typeText(m) {
    return { sub: "substitution", mix: "double peak", del: "deletion", ins: "insertion" }[m.type];
  }
  function whyText(m, th) {
    if (m.cls === "noise") return "overruled: another read reads the reference here at Q ≥ " + th.qHi;
    if (m.why === "hp") return "indel in a run of " + m.hp + " identical bases (polymerase slippage is common)";
    if (m.why === "disagree") return "the reads disagree";
    if (m.type === "mix") return "second peak " + pct(m.ratio) + " of the main one";
    if (m.cls === "low") return "Q " + m.q + " — below " + th.qLo;
    if (m.cls === "review") return m.q < th.qHi ? "Q " + m.q + " — below " + th.qHi : "second peak " + pct(m.ratio);
    return "clean peak, Q " + m.q;
  }
  function pct(x) { return Math.round(100 * x) + "%"; }
  function aaKind(a) {
    return { syn: "silent", missense: "missense", nonsense: "nonsense (stop)", stoplost: "stop lost", start: "start codon lost", frameshift: "frameshift", "inframe-del": "in-frame deletion", "inframe-ins": "in-frame insertion" }[a.kind] || "";
  }
  function regionText(c) {
    var r = c.region; if (!r) return "—";
    var roi = res.roi;
    if (r.span) return "what the reads cover, " + fmtPos(r.start) + "–" + fmtPos(r.end);
    return (roi && roi.label ? roi.label + " " : "") + fmtPos(r.start) + "–" + fmtPos(r.end) + " (" + c.regionLen + " bp" + (roi && roi.cds ? ", " + "coding " + (roi.strand === -1 ? "←" : "→") : "") + ")";
  }
  function gapsText(c) {
    return (c.gaps || []).slice(0, 4).map(function (g) { return g.start === g.end ? fmtPos(g.start) : fmtPos(g.start) + "–" + fmtPos(g.end); }).join(", ") + ((c.gaps || []).length > 4 ? "…" : "");
  }
  function reasonText(q, c, th) {
    var list = function (evs) { return evs.slice(0, 4).map(function (m) { return evLabel(m) + (m.aa ? " (" + m.aa.text + ")" : ""); }).join("; ") + (evs.length > 4 ? "…" : ""); };
    var nOk = c.reads.filter(function (x) { return x.a && x.a.status === "ok"; }).length;
    switch (q.code) {
      case "pass": return "The region is covered end to end at Q ≥ " + th.qLo + " (" + nOk + " read" + (nOk === 1 ? "" : "s") + ") and matches the reference.";
      case "diff": return q.n + " confident difference" + (q.n === 1 ? "" : "s") + " in the region: " + list(q.events) + ".";
      case "silent": return "Only silent change" + (q.n === 1 ? "" : "s") + ": " + list(q.events) + ". The protein is the same; check it doesn't touch a site you need (restriction site, primer, splice).";
      case "check": return q.n + " difference" + (q.n === 1 ? "" : "s") + " to check by eye: " + list(q.events) + ".";
      case "coverage": return Math.floor(q.pct * 10) / 10 + "% of the region is covered at Q ≥ " + th.qLo + ". Not covered: " + gapsText(c) + ". Sequence that part, from the other side if needed.";
      case "mixed": return Math.round(q.pct) + "% of the bases have a second peak ≥ " + pct(th.mix) + ": the template may be mixed. Re-streak and pick a single colony.";
      case "repeat": return "A read matches two places of the reference almost equally well (repeated sequence): check that it sits where you expect.";
      case "failedread": return q.n + " read" + (q.n === 1 ? "" : "s") + " failed (fewer than " + th.minLen + " usable bases): re-sequence, check the DNA amount and the primer.";
      case "nomatchread": return q.n + " read" + (q.n === 1 ? " doesn't" : "s don't") + " match this reference: wrong file, wrong plasmid or a contaminant?";
      case "nomatch": return "No read matches this reference. Check that you opened the right plasmid.";
      case "noreads": return "No usable read: every read failed. Re-sequence.";
    }
    return "";
  }

  // ---------------------------------------------------------------- render
  function render() {
    analyse();
    save();
    document.body.classList.toggle("el-empty", !res);
    $("exampleNote").hidden = !state.example;
    $("wait").hidden = !!res;
    renderMsgs(); renderRef(); renderReads(); renderTh(); renderResults();
  }
  function msgsHtml(ms) { return (ms || []).map(function (m) { return "<span" + (m.ok ? "" : ' class="bad"') + ">" + (m.ok ? "" : "✗ ") + esc(m.en) + "</span>"; }).join(""); }
  function renderMsgs() { $("refMsg").innerHTML = msgsHtml(refMsgs); $("readMsg").innerHTML = msgsHtml(readMsgs); }
  function segSet(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(v))); }); }
  function renderRef() {
    var r = state.ref;
    $("refInfo").hidden = !r; $("roiBox").hidden = !r;
    if (!r) return;
    $("refName").textContent = r.name;
    $("refLen").textContent = r.seq.length.toLocaleString("en-US") + " bp" + (r.src ? " · " + r.src : "");
    segSet("topoSeg", r.circular ? "circ" : "lin");
    var roi = state.roi;
    $("featList").innerHTML = (r.features || []).filter(function (f) { return f.type !== "source"; }).slice(0, 40).map(function (f, i) {
      var on = roi && roi.start === f.start && roi.end === f.end;
      return '<button type="button" class="sg-feat' + (on ? " is-on" : "") + (f.type === "CDS" ? " is-cds" : "") + '" data-f="' + i + '" aria-pressed="' + on + '"><b>' + esc(f.label) + "</b> <small>" + esc(f.type) + " · " + fmtPos(f.start) + "–" + fmtPos(f.end) + " " + (f.strand === -1 ? "←" : "→") + "</small></button>";
    }).join("") || '<span class="cs-hint">' + esc("No features in this file: type the region below, or leave it empty to judge everything the reads cover.") + "</span>";
    if (document.activeElement !== $("roiFrom")) $("roiFrom").value = roi ? fmtPos(roi.start) : "";
    if (document.activeElement !== $("roiTo")) $("roiTo").value = roi ? fmtPos(roi.end) : "";
    segSet("cdsSeg", roi ? roi.cds : "");
    Array.prototype.forEach.call($("cdsSeg").querySelectorAll("button"), function (b) { b.disabled = !roi; });
    $("roiNow").textContent = roi ? "· " + (roi.label ? roi.label + " " : "") + fmtPos(roi.start) + "–" + fmtPos(roi.end) + " (" + S.rangeLen(roi.start, roi.end, r.seq.length) + " bp)" : "· " + "none: everything the reads cover";
  }
  function cloneOfFile(f) { return state.groups[f] || S.groupKey(f); }
  function renderReads() {
    $("readsWrap").hidden = !reads.length; $("readHint").hidden = !reads.length;
    var byFile = {};
    if (res) res.clones.forEach(function (c) { c.reads.forEach(function (x) { byFile[x.file] = x; }); });
    $("readRows").innerHTML = reads.map(function (x) {
      var y = byFile[x.file], st, dir = "", use = "", mq = "";
      if (x.err) st = '<span class="sg-st bad">' + esc(errText(x.err)) + "</span>";
      else if (!y) st = '<span class="sg-st">' + esc("waiting for the reference") + "</span>";
      else {
        use = String(y.r.trim.end - y.r.trim.start); mq = String(Math.round(y.r.meanQ));
        if (y.a.status === "ok") { st = '<span class="sg-st ok">' + esc("aligned") + " · " + fmtPos(((y.a.u0 % res.ref.seq.length) + res.ref.seq.length) % res.ref.seq.length) + "–" + fmtPos((((y.a.u1 - 1) % res.ref.seq.length) + res.ref.seq.length) % res.ref.seq.length) + " · " + Math.round(1000 * y.a.identity) / 10 + "%</span>"; dir = y.a.rev ? "← " + "reverse" : "→ " + "forward"; }
        else if (y.a.status === "failed") st = '<span class="sg-st bad">' + esc("failed: too few good bases") + "</span>";
        else st = '<span class="sg-st bad">' + esc("does not match the reference") + "</span>";
      }
      return '<tr><td class="sg-file">' + esc(x.file) + '</td><td><input type="text" class="pp-in sg-grp" data-file="' + esc(x.file) + '" value="' + esc(cloneOfFile(x.file)) + '" aria-label="Clone of ' + esc(x.file) + '"></td><td>' + esc(dir) + '</td><td class="n">' + use + '</td><td class="n">' + mq + "</td><td>" + st + '</td><td><button type="button" class="ic-x" data-del="' + esc(x.file) + '" aria-label="Remove ' + esc(x.file) + '">×</button></td></tr>';
    }).join("");
  }
  function renderTh() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-th]"), function (inp) { if (document.activeElement !== inp) inp.value = state.th[inp.getAttribute("data-th")]; });
    var th = thParsed(), changed = Object.keys(S.TH).filter(function (k) { return th[k] !== S.TH[k]; });
    $("thSum").textContent = changed.length ? changed.length + " changed from the defaults" : "Q" + th.qHi + " · " + pct(th.mix) + " · Q" + th.qLo;
  }
  function counts(c) {
    var n = { conf: 0, review: 0, low: 0, noise: 0 };
    c.events.forEach(function (m) { if (m.inRoi) n[m.cls]++; });
    return n;
  }
  function renderResults() {
    if (!res) { ["summary", "resRows", "detail", "methods", "algo", "viewInfo"].forEach(function (id) { $(id).innerHTML = ""; }); drawView(); return; }
    var n = { pass: 0, review: 0, fail: 0 };
    res.clones.forEach(function (c) { n[c.verdict]++; });
    $("summary").innerHTML = '<span class="sg-s-pass"><b>' + n.pass + "</b> " + "pass" + '</span><span class="sg-s-review"><b>' + n.review + "</b> " + "review" + '</span><span class="sg-s-fail"><b>' + n.fail + "</b> " + "fail" + "</span><span>" + esc("of " + res.clones.length + " clone" + (res.clones.length === 1 ? "" : "s") + " · " + reads.length + " trace" + (reads.length === 1 ? "" : "s")) + "</span>";
    $("resRows").innerHTML = res.clones.map(function (c) {
      var k = counts(c), d = [];
      if (k.conf) d.push(k.conf + " " + "confident");
      if (k.review) d.push(k.review + " " + "to check");
      if (k.low) d.push(k.low + " " + "low quality");
      if (k.noise) d.push(k.noise + " " + "noise");
      var aa = []; c.events.forEach(function (m) { if (m.inRoi && m.aa && m.cls !== "noise" && m.cls !== "low" && aa.indexOf(m.aa.text) < 0) aa.push(m.aa.text); });
      var nf = c.reads.filter(function (x) { return !x.a || x.a.status !== "ok"; }).length;
      return '<tr data-c="' + esc(c.id) + '" class="' + (c.id === state.sel ? "is-sel" : "") + '" tabindex="0"><td class="nm">' + esc(c.id) + "</td><td>" + verdictHtml(c.verdict) + '</td><td class="n">' + (c.coverage == null ? "—" : Math.floor(c.coverage * 10) / 10 + "%") + "</td><td>" + esc(d.join(" · ") || "none") + '</td><td class="sg-aa">' + esc(aa.join(", ") || "—") + '</td><td class="n">' + c.reads.length + (nf ? ' <small>(' + nf + " " + "not used" + ")</small>" : "") + "</td></tr>";
    }).join("");
    renderDetail();
    $("methods").textContent = methods();
    $("algo").textContent = S.ALGO + " · Mott " + res.th.mott + " · k-mer 12 · Gotoh +2/−3/−5/−2 · Q" + res.th.qHi + "/Q" + res.th.qLo + " · 2nd peak " + res.th.mix;
  }

  // ---------------------------------------------------------------- clone detail
  function renderDetail() {
    var c = clone();
    if (!c) { $("detail").innerHTML = ""; drawView(); return; }
    var th = res.th, h = '<div class="sg-dhead"><h3>' + esc("Clone " + c.id) + " " + verdictHtml(c.verdict) + "</h3><span>" + esc("Region judged: " + regionText(c)) + "</span></div>";
    h += '<ul class="sg-why">' + c.reasons.map(function (q) { return "<li>" + esc(reasonText(q, c, th)) + "</li>"; }).join("") + "</ul>";
    h += '<figure class="sg-map" id="map">' + mapSvg(c) + "</figure>";
    if (c.events.length) {
      h += '<div class="mm-wrap"><table class="pp-table sg-diffs"><thead><tr><th>' + "POSITION · CHANGE" + "</th><th>" + "TYPE" + '</th><th class="n">' + "BEST Q" + '</th><th class="n">' + "2ND PEAK" + "</th><th>" + "SEEN IN" + "</th><th>" + "PROTEIN" + "</th><th>" + "CALL" + "</th></tr></thead><tbody>";
      h += c.events.map(function (m, i) {
        var who = m.by.map(function (b) { return shortName(okReads(c)[b.read].file); }).join(", ");
        return '<tr data-ev="' + i + '" class="' + (i === selEv ? "is-sel " : "") + (m.inRoi ? "" : "sg-out") + '" tabindex="0"><td class="nm">' + esc(evLabel(m)) + "</td><td>" + esc(typeText(m)) + '</td><td class="n">' + m.q + '</td><td class="n">' + pct(m.ratio) + "</td><td>" + esc(who) + (m.against ? ' <small>' + esc("(" + m.against + " against)") + "</small>" : "") + "</td><td>" + (m.aa ? esc(m.aa.text) + " <small>" + esc(aaKind(m.aa)) + "</small>" : m.inRoi ? "—" : '<small>' + esc("outside the region") + "</small>") + "</td><td>" + clsHtml(m.cls) + ' <small class="sg-whyc">' + esc(whyText(m, th)) + "</small></td></tr>";
      }).join("");
      h += "</tbody></table></div>";
    } else if (c.reads.some(function (x) { return x.a && x.a.status === "ok"; })) h += '<p class="cs-hint sg-nodiff">' + esc("No difference from the reference in any read.") + "</p>";
    $("detail").innerHTML = h;
    $("viewTitle").textContent = "CHROMATOGRAM & ALIGNMENT · CLONE " + c.id;
    setupView();
  }
  function okReads(c) { return c.reads.filter(function (x) { return x.a && x.a.status === "ok"; }); }
  function shortName(f) { return f.replace(/\.(ab1|abi)$/i, ""); }

  // coverage map: the reference as a line, features, the region, each read as an arrow, the differences as ticks
  function mapSvg(c) {
    var Lr = res.ref.seq.length, ok = okReads(c), W = 1000, rowH = 13, top = 40, H = top + ok.length * rowH + 18;
    var X = function (p) { return 10 + (W - 150) * p / Lr; };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="' + esc("Coverage map") + '">';
    var r = c.region;
    if (r) {
      var seg = r.start <= r.end ? [[r.start, r.end + 1]] : [[r.start, Lr], [0, r.end + 1]];
      seg.forEach(function (q) { s += '<rect x="' + X(q[0]).toFixed(1) + '" y="18" width="' + Math.max(1, X(q[1]) - X(q[0])).toFixed(1) + '" height="' + (H - 22) + '" fill="#E3F1E8"/>'; });
    }
    s += '<line x1="10" x2="' + X(Lr).toFixed(1) + '" y1="30" y2="30" stroke="#1B2224" stroke-width="1.5"/>';
    (state.ref.features || []).slice(0, 40).forEach(function (f, i) {
      var seg = f.start <= f.end ? [[f.start, f.end + 1]] : [[f.start, Lr], [0, f.end + 1]];
      seg.forEach(function (q, k) {
        var x0 = X(q[0]), x1 = X(q[1]);
        s += '<rect x="' + x0.toFixed(1) + '" y="25" width="' + Math.max(1.5, x1 - x0).toFixed(1) + '" height="10" fill="' + (f.type === "CDS" ? "#9CC7B6" : "#E8E4D8") + '" stroke="#1B2224" stroke-width=".8"><title>' + esc(f.label + " " + fmtPos(f.start) + "–" + fmtPos(f.end)) + "</title></rect>";
        if (!k && x1 - x0 > 46) s += '<text x="' + ((x0 + x1) / 2).toFixed(1) + '" y="20" text-anchor="middle" class="sg-mt">' + esc(f.label.slice(0, 18)) + "</text>";
      });
    });
    [0, Math.round(Lr / 4), Math.round(Lr / 2), Math.round(3 * Lr / 4), Lr - 1].forEach(function (p) { s += '<text x="' + X(p).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle" class="sg-mt">' + (p + 1) + "</text>"; });
    s += '<text x="' + (W - 128) + '" y="30" class="sg-mt">' + esc(String(state.ref.name).slice(0, 16)) + "</text>";
    ok.forEach(function (x, i) {
      var y = top + i * rowH + 4, a0 = ((x.a.u0 % Lr) + Lr) % Lr, len = x.a.u1 - x.a.u0, seg = a0 + len <= Lr ? [[a0, a0 + len]] : [[a0, Lr], [0, a0 + len - Lr]];
      var col = x.a.rev ? "#F47230" : "#257DE0";
      seg.forEach(function (q) { s += '<line x1="' + X(q[0]).toFixed(1) + '" x2="' + X(q[1]).toFixed(1) + '" y1="' + y + '" y2="' + y + '" stroke="' + col + '" stroke-width="4"/>'; });
      var tip = x.a.rev ? X(seg[0][0]) : X(seg[seg.length - 1][1]);
      s += '<path d="M' + tip.toFixed(1) + " " + (y - 5) + " l" + (x.a.rev ? -7 : 7) + " 5 l" + (x.a.rev ? 7 : -7) + ' 5 z" fill="' + col + '"/>';
      s += '<text x="' + (W - 128) + '" y="' + (y + 4) + '" class="sg-mt">' + esc(shortName(x.file)) + "</text>";
    });
    c.events.forEach(function (m) {
      var col = m.cls === "conf" ? "#A3341F" : m.cls === "review" ? "#C9860A" : "#8A918C";
      s += '<line x1="' + X(m.pos).toFixed(1) + '" x2="' + X(m.pos).toFixed(1) + '" y1="36" y2="' + (H - 16) + '" stroke="' + col + '" stroke-width="' + (m.cls === "conf" ? 2 : 1.2) + '"' + (m.cls === "noise" || m.cls === "low" ? ' stroke-dasharray="2 2"' : "") + "/>";
    });
    return s + "</svg>";
  }

  // ---------------------------------------------------------------- the chromatogram / alignment view
  var V = { c: null, lay: null, tracks: null, CW: 14, H: 0, rows: null };
  var RULER = 16, AAH = 15, REFH = 18, TR = 64, BASEH = 15, QH = 5, GAPH = 10;
  function setupView() {
    var c = clone(); V.c = c; V.lay = layOf(c); V.CW = +state.zoom || 14;
    segSet("zoomSeg", V.CW);
    if (!V.lay) { $("viewWrap").hidden = true; return; }
    $("viewWrap").hidden = false;
    var lay = V.lay, th = res.th;
    V.tracks = lay.reads.map(function (x) {
      var o = S.oriented(x.r, x.a.rev), r = x.r, sc = 1;
      if (r.trace && r.ploc) {
        var hs = [];
        for (var i = r.trim.start; i < r.trim.end; i++) { var p = r.ploc[i]; hs.push(Math.max(r.trace.A[p], r.trace.C[p], r.trace.G[p], r.trace.T[p])); }
        hs.sort(function (a, b) { return a - b; }); sc = hs.length ? hs[Math.floor(hs.length * 0.95)] || 1 : 1;
      }
      return { x: x, o: o, scale: sc * 1.08 };
    });
    // amino acids of the region, by reference position
    V.aa = null;
    var roi = res.roi;
    if (roi && roi.cds && c.protein) {
      var Lr = res.ref.seq.length, n = S.rangeLen(roi.start, roi.end, Lr), at = {}, changed = {};
      for (var i = 0; i < n; i++) { var p = roi.strand === -1 ? (((roi.end - i) % Lr) + Lr) % Lr : (roi.start + i) % Lr; at[p] = i; }
      c.events.forEach(function (m) { if (m.aa && m.inRoi && m.cls !== "noise" && m.cls !== "low") changed[m.aa.codon - 1] = m.aa; });
      V.aa = { at: at, prot: c.protein, changed: changed, strand: roi.strand };
    }
    V.H = RULER + (V.aa ? AAH : 0) + REFH + V.tracks.length * (TR + BASEH + QH + GAPH) + 4;
    $("view").style.height = (V.H + 16) + "px";
    $("spacer").style.width = (lay.cols.length * V.CW) + "px";
    $("spacer").style.height = V.H + "px";
    // event columns
    V.evCols = c.events.map(function (m) { var k = lay.at[m.u]; if (k == null) return null; return m.type === "ins" ? k + 1 : k; });
    $("viewLegend").innerHTML = ["A", "C", "G", "T"].map(function (b) { return '<span><i style="background:' + BASE_COL[b] + '"></i>' + b + "</span>"; }).join("") +
      '<span><i class="sg-lg-conf"></i>' + esc("confident difference") + '</span><span><i class="sg-lg-review"></i>' + esc("check / double peak") + '</span><span><i class="sg-lg-low"></i>' + esc("low quality") + '</span><span><i class="sg-lg-roi"></i>' + esc("region judged") + "</span><span>" + esc("bar under each base = quality") + "</span>";
    drawView();
    renderInfo();
  }
  function colOfPos(p) {
    var lay = V.lay; if (!lay) return null;
    var Lr = res.ref.seq.length, best = null;
    for (var k = 0; k < lay.cols.length; k++) if (!lay.cols[k].ins && ((lay.cols[k].u % Lr) + Lr) % Lr === p) { best = k; break; }
    return best;
  }
  function scrollToCol(k, smooth) {
    var sc = $("scroller"); if (k == null) return;
    var x = k * V.CW - sc.clientWidth / 2 + V.CW / 2;
    if (smooth && sc.scrollTo) sc.scrollTo({ left: x, behavior: "smooth" }); else sc.scrollLeft = x;
    drawView();
  }
  function selectEvent(i, smooth) {
    var c = clone(); if (!c || i == null || !c.events[i]) return;
    selEv = i; selCol = V.evCols ? V.evCols[i] : null;
    Array.prototype.forEach.call(document.querySelectorAll("#detail tr[data-ev]"), function (tr) { tr.classList.toggle("is-sel", +tr.getAttribute("data-ev") === i); });
    if (selCol != null) scrollToCol(selCol, smooth);
    renderInfo();
  }
  function renderInfo() {
    var el = $("viewInfo"); if (!V.lay || selCol == null) { el.innerHTML = V.lay ? esc("Tap a base for its quality and peaks; use ← → to step through the differences.") : ""; return; }
    var lay = V.lay, k = selCol, col = lay.cols[k], th = res.th;
    var h = "<b>" + (col.ins ? "insertion after base " + fmtPos(lay.pos(k)) + "" : "base " + fmtPos(lay.pos(k)) + "") + "</b> · " + "reference " + "<b>" + (col.ins ? "–" : lay.refRow[k]) + "</b>";
    V.tracks.forEach(function (t, i) {
      var qi = lay.rows[i][k];
      h += " · " + esc(shortName(t.x.file)) + ": ";
      if (qi === -2) h += "—";
      else if (qi === -1) h += "<b>–</b> (" + "gap" + ")";
      else h += "<b>" + t.o.seq[qi] + "</b> Q" + t.o.qual[qi] + ", " + "2nd peak " + pct(t.o.ratio[qi]);
    });
    el.innerHTML = h;
  }
  // a tiny drawing surface that records to SVG with the canvas calls the view uses
  function SvgCtx() { this.out = []; this.fillStyle = "#000"; this.strokeStyle = "#000"; this.lineWidth = 1; this.font = "11px sans-serif"; this.textAlign = "left"; this.globalAlpha = 1; this._p = null; }
  SvgCtx.prototype.fillRect = function (x, y, w, h) { this.out.push('<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" fill="' + this.fillStyle + '"' + (this.globalAlpha < 1 ? ' fill-opacity="' + this.globalAlpha + '"' : "") + "/>"); };
  SvgCtx.prototype.strokeRect = function (x, y, w, h) { this.out.push('<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" fill="none" stroke="' + this.strokeStyle + '" stroke-width="' + this.lineWidth + '"/>'); };
  SvgCtx.prototype.fillText = function (t, x, y) {
    var m = /(\d+)?\s*(\d+(?:\.\d+)?)px\s+(.+)$/.exec(this.font) || [], w = /^(600|bold)/.test(this.font) ? ' font-weight="600"' : "";
    var anchor = this.textAlign === "center" ? "middle" : this.textAlign === "right" ? "end" : "start";
    this.out.push('<text x="' + r1(x) + '" y="' + r1(y) + '" font-size="' + (m[2] || 11) + '" font-family="' + (/mono/i.test(this.font) ? "IBM Plex Mono, Menlo, monospace" : "IBM Plex Sans, Helvetica, Arial, sans-serif") + '"' + w + ' text-anchor="' + anchor + '" fill="' + this.fillStyle + '">' + esc(t) + "</text>");
  };
  SvgCtx.prototype.beginPath = function () { this._p = ""; };
  SvgCtx.prototype.moveTo = function (x, y) { this._p += "M" + r1(x) + " " + r1(y); };
  SvgCtx.prototype.lineTo = function (x, y) { this._p += "L" + r1(x) + " " + r1(y); };
  SvgCtx.prototype.stroke = function () { if (this._p) this.out.push('<path d="' + this._p + '" fill="none" stroke="' + this.strokeStyle + '" stroke-width="' + this.lineWidth + '" stroke-linejoin="round"/>'); };
  SvgCtx.prototype.save = SvgCtx.prototype.restore = function () {};
  function r1(x) { return Math.round(x * 10) / 10; }

  function baseCls(b, rb, q, ratio, th) {
    if (rb === "-") return q < th.qLo ? "low" : q >= th.qHi && ratio < th.mix ? "conf" : "review";
    if (b === rb || (S.compatible(b, rb) && "ACGT".indexOf(b) >= 0)) return q >= th.qLo && ratio >= th.mix ? "mix" : "";
    if (S.compatible(b, rb)) return q >= th.qLo ? "mix" : "low";
    return q < th.qLo ? "low" : q >= th.qHi && ratio < th.mix ? "conf" : "review";
  }
  // draw columns c0..c1-1 with column c0 at x = x0
  function paint(ctx, c0, c1, x0, W, opts) {
    var lay = V.lay, CW = V.CW, th = res.th, reg = V.c.region;
    var y = 0;
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, W, V.H);
    // region band and selected column
    for (var k = c0; k < c1; k++) {
      var x = x0 + (k - c0) * CW;
      if (reg && !reg.span && S.inRange(lay.pos(k), reg.start, reg.end)) { ctx.fillStyle = "#EEF6F0"; ctx.fillRect(x, RULER, CW, V.H - RULER); }
    }
    // ruler
    ctx.font = "10px IBM Plex Mono, monospace"; ctx.textAlign = "center"; ctx.fillStyle = "#6B7472";
    for (k = c0; k < c1; k++) {
      var col = lay.cols[k]; if (col.ins) continue;
      var p = lay.pos(k);
      if ((p + 1) % 10 === 0) { x = x0 + (k - c0) * CW + CW / 2; ctx.fillText(String(p + 1), x, 11); ctx.fillRect(x - 0.5, 12, 1, 4); }
    }
    y = RULER;
    // amino acids
    if (V.aa) {
      ctx.font = "600 11px IBM Plex Mono, monospace";
      for (k = c0; k < c1; k++) {
        if (lay.cols[k].ins) continue;
        var i = V.aa.at[lay.pos(k)]; if (i == null) continue;
        x = x0 + (k - c0) * CW;
        if (i % 3 === 0) { ctx.fillStyle = "#C9C4B6"; ctx.fillRect(V.aa.strand === -1 ? x + CW - 1 : x, y + 2, 1, AAH - 4); }
        if (i % 3 === 1) {
          var cod = Math.floor(i / 3), ch = V.aa.changed[cod], a = V.aa.prot[cod] || "";
          ctx.fillStyle = ch ? "#A3341F" : "#3A4443";
          ctx.fillText(ch ? a + (cod + 1) + (ch.kind === "frameshift" ? "fs" : ch.kind === "syn" ? "=" : ch.to || "") : a, x + CW / 2, y + 11);
        }
      }
      y += AAH;
    }
    // reference
    ctx.font = "600 " + (CW >= 12 ? 12 : 10) + "px IBM Plex Mono, monospace";
    for (k = c0; k < c1; k++) {
      x = x0 + (k - c0) * CW;
      var rb = lay.refRow[k];
      if (CW >= 8) { ctx.fillStyle = rb === "-" ? "#8A918C" : BASE_COL[rb] || "#4A5655"; ctx.fillText(rb, x + CW / 2, y + 13); }
    }
    ctx.fillStyle = "#1B2224"; ctx.fillRect(0, y + REFH - 1, W, 1);
    y += REFH;
    // reads
    V.tracks.forEach(function (t, ti) {
      var row = lay.rows[ti], r = t.x.r, rev = t.x.a.rev, o = t.o, ty = y, by = y + TR, n = r.n;
      // trace
      if (r.trace && r.ploc) {
        ["A", "C", "G", "T"].forEach(function (b) {
          var data = r.trace[rev ? S.comp(b) : b];
          ctx.strokeStyle = BASE_COL[b]; ctx.lineWidth = 1.2; ctx.beginPath();
          var started = false;
          for (var k = c0; k < c1; k++) {
            var qi = row[k]; if (qi < 0) { started = false; continue; }
            var oi = rev ? n - 1 - qi : qi, P = r.ploc[oi];
            var prev = oi > 0 ? r.ploc[oi - 1] : P - 12, next = oi < n - 1 ? r.ploc[oi + 1] : P + 12;
            var a = rev ? (P + next) / 2 : (P + prev) / 2, e = rev ? (P + prev) / 2 : (P + next) / 2;
            var xs = x0 + (k - c0) * CW, s0 = Math.min(a, e), s1 = Math.max(a, e), span = s1 - s0 || 1;
            var sa = Math.ceil(s0), sb = Math.floor(s1), step = rev ? -1 : 1;
            for (var s = rev ? sb : sa; rev ? s >= sa : s <= sb; s += step) {
              if (s < 0 || s >= data.length) continue;
              var fx = (s - s0) / span;
              var px = xs + CW * (rev ? 1 - fx : fx), py = ty + TR - 3 - Math.min(1.05, data[s] / t.scale) * (TR - 12);
              if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
            }
          }
          ctx.stroke();
        });
      }
      // label
      ctx.font = "600 10px IBM Plex Mono, monospace"; ctx.textAlign = "left";
      var lab = shortName(t.x.file) + (rev ? " ←" : " →");
      ctx.fillStyle = "#FFFFFF"; ctx.globalAlpha = 0.85; ctx.fillRect(opts && opts.labelX != null ? opts.labelX : 2, ty + 1, lab.length * 6.4 + 6, 13); ctx.globalAlpha = 1;
      ctx.fillStyle = "#3A4443"; ctx.fillText(lab, (opts && opts.labelX != null ? opts.labelX : 2) + 3, ty + 11);
      ctx.textAlign = "center";
      // bases + quality bars
      ctx.font = "600 " + (CW >= 12 ? 12 : 10) + "px IBM Plex Mono, monospace";
      for (var k2 = c0; k2 < c1; k2++) {
        var qi2 = row[k2], x2 = x0 + (k2 - c0) * CW;
        if (qi2 === -2) continue;
        if (qi2 === -1) {
          ctx.fillStyle = "#F6D5CD"; ctx.fillRect(x2, by, CW, BASEH);
          if (CW >= 8) { ctx.fillStyle = "#A3341F"; ctx.fillText("–", x2 + CW / 2, by + 12); }
          continue;
        }
        var b = o.seq[qi2], q = o.qual[qi2], cl = baseCls(b, lay.refRow[k2], q, o.ratio[qi2], th);
        if (cl) { ctx.fillStyle = cl === "mix" ? CLS_BG.review : CLS_BG[cl]; ctx.fillRect(x2, by, CW, BASEH); }
        if (CW >= 8) { ctx.fillStyle = cl === "conf" ? "#A3341F" : BASE_COL[b] || "#8A918C"; ctx.fillText(b, x2 + CW / 2, by + 12); }
        ctx.fillStyle = q >= th.qHi ? "#9CC7B6" : q >= th.qLo ? "#E3C27A" : "#D9A79C";
        var qh = Math.max(1, Math.min(60, q) / 60 * QH);
        ctx.fillRect(x2 + 1, by + BASEH + QH - qh, CW - 2, qh);
      }
      y += TR + BASEH + QH + GAPH;
    });
    // selected column
    if (selCol != null && selCol >= c0 && selCol < c1) {
      ctx.strokeStyle = "#17403D"; ctx.lineWidth = 2; ctx.strokeRect(x0 + (selCol - c0) * CW + 0.5, RULER, CW - 1, V.H - RULER - 2);
    }
  }
  var raf = null;
  function drawView() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = null; drawNow(); });
  }
  function drawNow() {
    var cv = $("cv"), sc = $("scroller");
    if (!V.lay || $("viewWrap").hidden || !res) { cv.width = cv.width; return; }
    var W = sc.clientWidth || 600, dpr = window.devicePixelRatio || 1;
    cv.style.width = W + "px"; cv.style.height = V.H + "px";
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(V.H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(V.H * dpr); }
    var ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var CW = V.CW, sl = sc.scrollLeft, c0 = Math.max(0, Math.floor(sl / CW)), c1 = Math.min(V.lay.cols.length, c0 + Math.ceil(W / CW) + 2);
    paint(ctx, c0, c1, c0 * CW - sl, W, { labelX: 2 });
  }
  function figureSvg() {
    var c = clone(); if (!c || !V.lay) return null;
    var CWsave = V.CW; V.CW = 14;
    var sc = $("scroller"), k0, k1;
    if (selCol != null) { k0 = Math.max(0, selCol - 20); k1 = Math.min(V.lay.cols.length, selCol + 21); }
    else { k0 = Math.max(0, Math.floor(sc.scrollLeft / CWsave)); k1 = Math.min(V.lay.cols.length, k0 + Math.max(10, Math.floor(sc.clientWidth / CWsave))); }
    var W = (k1 - k0) * V.CW + 20, TOP = 22, ctx = new SvgCtx();
    paint(ctx, k0, k1, 10, W, { labelX: 10 });
    V.CW = CWsave;
    var title = (state.ref.name || "") + " · " + "clone " + c.id + " · " + "bases " + fmtPos(V.lay.pos(k0)) + "–" + fmtPos(V.lay.pos(k1 - 1));
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + (V.H + TOP) + '" width="' + W + '" height="' + (V.H + TOP) + '"><rect width="100%" height="100%" fill="#fff"/><text x="10" y="15" font-size="12" font-family="IBM Plex Sans, Helvetica, Arial, sans-serif" font-weight="600" fill="#1B2224">' + esc(title) + '</text><g transform="translate(0 ' + TOP + ')">' + ctx.out.join("") + "</g></svg>";
  }

  // ---------------------------------------------------------------- exports
  function csvCell(v) { v = v == null ? "" : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function tableRows() {
    var out = [["Clone", "Verdict", "Region", "Region covered (%)", "Confident", "To check", "Low quality", "Noise", "Protein changes", "Reads", "Reads not used", "Why"]];
    res.clones.forEach(function (c) {
      var k = counts(c), aa = [];
      c.events.forEach(function (m) { if (m.inRoi && m.aa && m.cls !== "noise" && m.cls !== "low" && aa.indexOf(m.aa.text) < 0) aa.push(m.aa.text); });
      out.push([c.id, VERDICT[c.verdict][0], regionText(c), c.coverage == null ? "" : (Math.floor(c.coverage * 10) / 10).toFixed(1), k.conf, k.review, k.low, k.noise, aa.join("; "), c.reads.map(function (x) { return shortName(x.file); }).join("; "), c.reads.filter(function (x) { return !x.a || x.a.status !== "ok"; }).length, c.reasons.map(function (q) { return reasonText(q, c, res.th); }).join(" ")]);
    });
    return out;
  }
  function diffRows() {
    var out = [["Clone", "Position", "Change", "Type", "Call", "Best Q", "Second peak (%)", "Seen in", "Reads against", "In region", "Protein", "Protein effect", "Why"]];
    res.clones.forEach(function (c) {
      var ok = okReads(c);
      c.events.forEach(function (m) {
        out.push([c.id, m.pos + 1, evLabel(m), typeText(m), CLS[m.cls][0], m.q, Math.round(100 * m.ratio), m.by.map(function (b) { return shortName(ok[b.read].file); }).join("; "), m.against || 0, m.inRoi ? "yes" : "no", m.aa ? m.aa.text : "", m.aa ? aaKind(m.aa) : "", whyText(m, res.th)]);
      });
    });
    return out;
  }
  function fastaAll() {
    return res.clones.map(function (c) {
      var lay = layOf(c); if (!lay) return "";
      var seq = S.consensus(res.ref, c, lay), lines = seq.match(/.{1,70}/g) || [];
      return ">" + c.id + " consensus vs " + state.ref.name + " bases " + fmtPos(lay.pos(0)) + "-" + fmtPos(lay.pos(lay.cols.length - 1)) + " " + VERDICT[c.verdict][0] + "\n" + lines.join("\n");
    }).filter(Boolean).join("\n") + "\n";
  }
  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function stem() { return String((state.ref && state.ref.name) || "sanger").replace(/[^\w\-]+/g, "_").slice(0, 40); }
  function flash(msg) { $("copied").textContent = msg; setTimeout(function () { $("copied").textContent = ""; }, 1800); }
  function methods() {
    if (!res) return "";
    var th = res.th, nR = reads.filter(function (x) { return !x.err; }).length, roi = res.roi;
    var en = "Sanger traces (" + nR + " read" + (nR === 1 ? "" : "s") + ", " + res.clones.length + " clone" + (res.clones.length === 1 ? "" : "s") + ") were compared with the " + (state.ref.circular ? "circular" : "linear") + " reference " + state.ref.name + " (" + state.ref.seq.length + " bp) in labmate.tools Sanger Sequence Verifier (" + S.ALGO + ", https://labmate.tools/tools/sanger-verify/). Read ends were trimmed with the modified Mott algorithm (error limit " + th.mott + "); reads with fewer than " + th.minLen + " remaining bases were counted as failed. Each read was placed on the reference by 12-mer matches on both strands and aligned semi-globally with affine gaps (match +2, mismatch −3, gap open −5, extension −2). A difference was called confident at Phred ≥ " + th.qHi + " with a second peak below " + pct(th.mix) + " of the main peak, and set aside as noise when another read covered the position at Phred ≥ " + th.qHi + " in agreement with the reference; indels in runs of ≥ " + th.hp + " identical bases were flagged for review. " + (roi ? "Each clone was judged over " + (roi.label ? roi.label + ", " : "") + "bases " + fmtPos(roi.start) + "–" + fmtPos(roi.end) + (roi.cds ? " (coding, " + (roi.strand === -1 ? "minus" : "plus") + " strand; protein changes in HGVS notation)" : "") + ", " : "Each clone was judged over the stretch its reads covered, ") + "requiring coverage at Phred ≥ " + th.qLo + " for a pass.";
    return en;
  }

  // ---------------------------------------------------------------- events
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function segHandler(id, fn) { on(id, "click", function (e) { var b = e.target.closest("button[data-v]"); if (!b || b.disabled) return; fn(b.getAttribute("data-v")); }); }
  segHandler("topoSeg", function (v) { if (!state.ref) return; state.ref.circular = v === "circ"; cache.clear(); render(); });
  segHandler("cdsSeg", function (v) { if (!state.roi) return; state.roi.cds = v; render(); });
  segHandler("zoomSeg", function (v) {
    var sc = $("scroller"), mid = (sc.scrollLeft + sc.clientWidth / 2) / V.CW;
    state.zoom = +v; save(); setupView(); sc.scrollLeft = mid * V.CW - sc.clientWidth / 2; drawView();
  });
  on("refFile", "change", function () { if (this.files && this.files[0]) { if (state.example) { reads = []; state.groups = {}; } readRefFile(this.files[0]); } this.value = ""; });
  on("readFile", "change", function () { if (this.files && this.files.length) readTraceFiles(this.files); this.value = ""; });
  [["refDrop", function (fs) { if (state.example) { reads = []; state.groups = {}; } var tr = Array.prototype.filter.call(fs, function (f) { return /\.(ab1|abi)$/i.test(f.name); }); if (tr.length) readTraceFiles(fs); else readRefFile(fs[0]); }], ["readDrop", function (fs) { readTraceFiles(fs); }]].forEach(function (q) {
    var d = $(q[0]);
    ["dragenter", "dragover"].forEach(function (ev) { d.addEventListener(ev, function (e) { e.preventDefault(); d.classList.add("is-over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { d.addEventListener(ev, function () { d.classList.remove("is-over"); }); });
    d.addEventListener("drop", function (e) { e.preventDefault(); var f = e.dataTransfer && e.dataTransfer.files; if (f && f.length) q[1](f); });
  });
  on("example", "click", loadExample);
  on("refUse", "click", function () {
    var t = $("refText").value; if (!t.trim()) return;
    try { if (state.example) { reads = []; state.groups = {}; } var p = S.parseRef(t, ""); setRef(p, "pasted"); refMsgs = [refOk(p, "Pasted")]; if (p.warn.indexOf("multi") >= 0) refMsgs.push({ ok: false, en: "Only the first FASTA record is used." }); }
    catch (e) { refMsgs = [Object.assign({ ok: false }, refError(e, "Pasted text"))]; }
    $("pasteBox").open = false; render();
  });
  on("featList", "click", function (e) {
    var b = e.target.closest("[data-f]"); if (!b || !state.ref) return;
    var f = state.ref.features.filter(function (x) { return x.type !== "source"; })[+b.getAttribute("data-f")]; if (!f) return;
    pickFeature(f); state.example = false; render();
  });
  function roiInput() {
    if (!state.ref) return;
    var a = parseInt($("roiFrom").value, 10), b = parseInt($("roiTo").value, 10), Lr = state.ref.seq.length;
    if (!(a >= 1 && a <= Lr && b >= 1 && b <= Lr)) { if (!$("roiFrom").value.trim() && !$("roiTo").value.trim()) state.roi = null; render(); return; }
    if (a > b && !state.ref.circular) { var t = a; a = b; b = t; }
    var old = state.roi;
    state.roi = { start: a - 1, end: b - 1, cds: old ? old.cds : "no", label: "" };
    render();
  }
  on("roiFrom", "change", roiInput); on("roiTo", "change", roiInput);
  on("roiClear", "click", function () { state.roi = null; render(); });
  on("readRows", "change", function (e) {
    var t = e.target; if (!t.classList.contains("sg-grp")) return;
    var f = t.getAttribute("data-file"), v = t.value.trim();
    if (!v || v === S.groupKey(f)) delete state.groups[f]; else state.groups[f] = v;
    state.example = false; render();
  });
  on("readRows", "click", function (e) {
    var d = e.target.closest("[data-del]"); if (!d) return;
    var f = d.getAttribute("data-del"); reads = reads.filter(function (x) { return x.file !== f; }); delete state.groups[f]; state.example = false; selEv = null; selCol = null; render();
  });
  on("thBox", "change", function (e) { var k = e.target.getAttribute && e.target.getAttribute("data-th"); if (!k) return; state.th[k] = e.target.value.trim(); selEv = null; selCol = null; render(); });
  on("thReset", "click", function () { state.th = thDefaults(); render(); });
  function pickClone(id) { if (state.sel === id) return; state.sel = id; selEv = null; selCol = null; renderResults(); var c = clone(); if (c && c.events.length) { var i = c.events.findIndex(function (m) { return m.cls === "conf"; }); if (i < 0) i = c.events.findIndex(function (m) { return m.cls === "review"; }); if (i >= 0) selectEvent(i); else scrollToCol(0); } }
  on("resRows", "click", function (e) { var tr = e.target.closest("tr[data-c]"); if (tr) pickClone(tr.getAttribute("data-c")); });
  on("resRows", "keydown", function (e) { if (e.key !== "Enter" && e.key !== " ") return; var tr = e.target.closest("tr[data-c]"); if (tr) { e.preventDefault(); pickClone(tr.getAttribute("data-c")); } });
  on("detail", "click", function (e) {
    var tr = e.target.closest("tr[data-ev]"); if (tr) { selectEvent(+tr.getAttribute("data-ev"), true); $("viewWrap").scrollIntoView({ behavior: "smooth", block: "nearest" }); return; }
    var m = e.target.closest("#map svg");
    if (m && V.lay) {
      var r = m.getBoundingClientRect(), p = Math.round(((e.clientX - r.left) / r.width * 1000 - 10) / 850 * res.ref.seq.length);
      var k = colOfPos(Math.max(0, Math.min(res.ref.seq.length - 1, p)));
      if (k != null) { selCol = k; selEv = null; scrollToCol(k, true); renderInfo(); }
    }
  });
  on("detail", "keydown", function (e) { if (e.key !== "Enter") return; var tr = e.target.closest("tr[data-ev]"); if (tr) selectEvent(+tr.getAttribute("data-ev"), true); });
  function stepDiff(dir) {
    var c = clone(); if (!c || !V.evCols) return;
    var cur = selCol != null ? selCol : ($("scroller").scrollLeft + $("scroller").clientWidth / 2) / V.CW;
    var idx = c.events.map(function (m, i) { return i; }).filter(function (i) { return V.evCols[i] != null; });
    idx.sort(function (a, b) { return V.evCols[a] - V.evCols[b]; });
    var nxt = dir > 0 ? idx.filter(function (i) { return V.evCols[i] > cur || (V.evCols[i] === cur && selEv != null && i > selEv); })[0] : idx.filter(function (i) { return V.evCols[i] < cur; }).pop();
    if (nxt != null) selectEvent(nxt, true);
  }
  on("prevDiff", "click", function () { stepDiff(-1); });
  on("nextDiff", "click", function () { stepDiff(1); });
  on("gotoIn", "change", function () { var p = parseInt(this.value, 10); if (!(p >= 1) || !res) return; var k = colOfPos(p - 1); if (k != null) { selCol = k; selEv = null; scrollToCol(k, true); renderInfo(); } });
  on("scroller", "scroll", drawView);
  on("scroller", "click", function (e) {
    if (!V.lay) return;
    var r = $("scroller").getBoundingClientRect(), k = Math.floor(($("scroller").scrollLeft + e.clientX - r.left) / V.CW);
    if (k < 0 || k >= V.lay.cols.length) return;
    var ei = V.evCols ? V.evCols.indexOf(k) : -1;
    if (ei >= 0) selectEvent(ei); else { selCol = k; selEv = null; Array.prototype.forEach.call(document.querySelectorAll("#detail tr[data-ev]"), function (tr) { tr.classList.remove("is-sel"); }); drawView(); renderInfo(); }
  });
  on("scroller", "keydown", function (e) { if (e.key === "ArrowRight" && e.shiftKey) { e.preventDefault(); stepDiff(1); } else if (e.key === "ArrowLeft" && e.shiftKey) { e.preventDefault(); stepDiff(-1); } });
  window.addEventListener("resize", drawView);

  on("copy", "click", function () { if (res) LM.copy(tableRows().map(function (r) { return r.join("\t"); }).join("\n"), function (ok) { flash(ok ? "Copied — paste into Excel" : "Copy failed"); }); });
  on("csv", "click", function () { if (res) download(stem() + "_clones.csv", new Blob(["﻿" + tableRows().map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" })); });
  on("csvDiff", "click", function () { if (res) download(stem() + "_differences.csv", new Blob(["﻿" + diffRows().map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" })); });
  on("fasta", "click", function () { if (res) download(stem() + "_consensus.fasta", new Blob([fastaAll()], { type: "text/plain" })); });
  on("svg", "click", function () { var s = figureSvg(); if (s) download(stem() + "_" + state.sel + "_trace.svg", new Blob([s], { type: "image/svg+xml" })); });
  on("png", "click", function () {
    var svg = figureSvg(); if (!svg) return;
    var m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = Math.round(+m[1] * 3); c.height = Math.round(+m[2] * 3);
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { download(stem() + "_" + state.sel + "_trace.png", b); });
    };
    img.src = url;
  });
  on("copyMethods", "click", function () { LM.copy(methods(), function (ok) { flash(ok ? "Copied" : "Copy failed"); }); });
  on("print", "click", function () { window.print(); });
  on("clear", "click", function () {
    var th = state.th, zoom = state.zoom;
    state = fresh(); state.th = th; state.zoom = zoom; reads = []; cache.clear(); res = null; refMsgs = null; readMsgs = null; selEv = null; selCol = null;
    try { localStorage.removeItem(KEY); } catch (e) {}
    LM.save(KEY, state);
    render();
  });
  window.addEventListener("beforeprint", function () {
    var old = $("printHead"); if (old) old.remove();
    var d = document.createElement("div"); d.id = "printHead"; d.className = "el-printhead";
    d.innerHTML = "<h2>" + esc("Sanger verification report") + (state.ref ? " — " + esc(state.ref.name) : "") + "</h2><dl><dt>" + esc("Reference") + "</dt><dd>" + esc(state.ref ? state.ref.name + " (" + state.ref.seq.length + " bp, " + (state.ref.circular ? "circular" : "linear") + ")" : "") + "</dd><dt>" + esc("Traces") + "</dt><dd>" + esc(reads.map(function (x) { return x.file; }).join(", ")) + "</dd><dt>" + esc("Printed") + "</dt><dd>" + esc(new Date().toISOString().slice(0, 10)) + "</dd></dl>";
    document.querySelector(".lm-page").insertBefore(d, document.querySelector(".lm-page").children[1]);
    drawNow();
  });
  window.addEventListener("afterprint", function () { var old = $("printHead"); if (old) old.remove(); });

  // test hook
  if (window.LMT_SG_TEST) window.LMT_SG_TEST.api = { state: function () { return state; }, res: function () { return res; }, reads: function () { return reads; }, render: render, loadExample: loadExample, selectEvent: selectEvent, pickClone: pickClone, figureSvg: figureSvg, fasta: fastaAll, tableRows: tableRows, diffRows: diffRows, methods: methods, view: function () { return { cols: V.lay ? V.lay.cols.length : 0, selCol: selCol, selEv: selEv, CW: V.CW, H: V.H }; }, addFiles: readTraceFiles };

  if (restored) {
    render();
    refMsgs = [{ ok: true, en: "Reference " + state.ref.name + " kept from last time. Trace files are not stored: drop the .ab1 files again." }];
    renderMsgs();
  } else loadExample();
})();
