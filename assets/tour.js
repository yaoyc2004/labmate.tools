/* labmate.tools — guided tour ("show me how") for a tool page.
   One tutorial file per tool (tools/<tool>/tutorial.js) calls LMTour.define({...}).
   The same definition drives the in-page tour and the downloadable PDF guide
   (scripts/build-tutorial-pdfs.js), so there is one text to maintain.

   Definition:
     tool, title, minutes, pdf (file name next to the page), mount (selector the
     "new here?" strip goes after), strip (its text, if not the usual one), intro, need[], get[], terms[[term, meaning]],
     prepare(api) — puts the example on the page,
     fresh[] — the page's own localStorage keys; if any is set when the tour starts, they are
       set aside with the rest and the page reloads once (?tour=1) so it shows its built-in example,
     steps: [{ el, title, body, why, tip, do(api), doLabel, pdfBefore }],
     (pdfBefore: the PDF picture is taken before the step's action instead of after)
     results, trouble[[problem, fix]], own[] — the same steps with your own data.
   body / why / tip / intro are trusted HTML written in this repo.

   While the tour runs, the page's own saved work (localStorage "labmate.*", and the
   older "lm-<tool>-v1" keys) is
   set aside; at the end the user keeps the example or puts their work back. */
(function () {
  "use strict";
  var SNAP = "labmate.tour.snap.";
  var cfg = null, idx = -1, done = {}, ui = null, raf = 0, lastKey = "", busy = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function track(name, extra) {
    try { if (typeof window.gtag === "function") window.gtag("event", name, Object.assign({ tool: cfg && cfg.tool }, extra || {})); } catch (e) {}
  }

  /* ---------- actions a step can take on the real page ---------- */
  function find(sel) { return typeof sel === "function" ? sel() : (typeof sel === "string" ? $(sel) : sel); }
  var api = {
    q: find,
    wait: wait,
    click: function (sel) { var el = find(sel); if (el) el.click(); return wait(250); },
    set: function (sel, v) {
      var el = find(sel); if (!el) return wait(0);
      var proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var d = Object.getOwnPropertyDescriptor(proto, "value");
      if (d && d.set) d.set.call(el, v); else el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return wait(250);
    },
    open: function (sel) { var el = find(sel); if (el && el.tagName === "DETAILS") el.open = true; return wait(150); }
  };

  /* ---------- the user's own work, set aside during the tour ---------- */
  function own() {
    var o = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && (k.indexOf("labmate.") === 0 || /^lm-.+-v\d+$/.test(k)) && k.indexOf("labmate.tour") !== 0 && k !== "labmate.lang") o[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return o;
  }
  function snapKey() { return SNAP + cfg.tool; }
  function readSnap() { try { var s = localStorage.getItem(snapKey()); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function takeSnap() {
    if (readSnap()) return;                      // an earlier, unfinished tour already holds the user's work
    try { localStorage.setItem(snapKey(), JSON.stringify({ at: Date.now(), hash: location.hash, data: own() })); } catch (e) {}
  }
  function dropSnap() { try { localStorage.removeItem(snapKey()); } catch (e) {} }
  function snapHasWork(s) { return !!(s && Object.keys(s.data || {}).length); }
  function restoreSnap() {
    var s = readSnap(); if (!s) return;
    try {
      Object.keys(own()).forEach(function (k) { localStorage.removeItem(k); });
      Object.keys(s.data || {}).forEach(function (k) { localStorage.setItem(k, s.data[k]); });
    } catch (e) {}
    dropSnap();
    track("tour_restore");
    var u = location.pathname + location.search.replace(/([?&])tour=[^&]*&?/, "$1").replace(/[?&]$/, "") + (s.hash || "");
    if (u === location.pathname + location.search + location.hash) location.reload(); else location.replace(u);
  }

  /* ---------- the "new here?" strip ---------- */
  function mountStrip() {
    var after = $(cfg.mount || ".lm-head") ;
    var strip = document.createElement("div");
    strip.className = "lmt-strip";
    strip.setAttribute("data-tour-ui", "");
    strip.innerHTML = '<span class="lmt-strip-k">NEW TO THIS TOOL?</span>' +
      '<button type="button" class="lmt-go" id="lmtStart"><span aria-hidden="true">▶</span> SHOW ME HOW</button>' +
      '<span class="lmt-strip-t">' + (cfg.strip || "A " + cfg.minutes + "-minute guided tour on the example data, one box at a time.") + "</span>" +
      (cfg.pdf ? '<a class="lmt-pdf" id="lmtPdf" href="' + cfg.pdf + '" download><span aria-hidden="true">↓</span> STEP-BY-STEP PDF GUIDE</a>' : "") +
      '<div class="lmt-left" id="lmtLeft" hidden><b>YOU LEFT THE TOUR HALFWAY.</b> The example is still on the page. <button type="button" class="lmt-a" id="lmtBack">PUT MY OWN WORK BACK</button> <button type="button" class="lmt-a" id="lmtKeep">KEEP THE EXAMPLE</button></div>';
    if (after && after.parentNode) after.parentNode.insertBefore(strip, after.nextSibling);
    else document.body.insertBefore(strip, document.body.firstChild);
    $("#lmtStart").addEventListener("click", function () { start(); });
    if (cfg.pdf) $("#lmtPdf").addEventListener("click", function () { track("tutorial_pdf"); });
    var s = readSnap();
    if (s) {
      if (snapHasWork(s)) $("#lmtLeft").hidden = false; else dropSnap();
    }
    $("#lmtBack").addEventListener("click", restoreSnap);
    $("#lmtKeep").addEventListener("click", function () { dropSnap(); $("#lmtLeft").hidden = true; });
  }

  /* ---------- overlay ---------- */
  function build() {
    ui = document.createElement("div");
    ui.className = "lmt";
    ui.setAttribute("data-tour-ui", "");
    ui.innerHTML = '<div class="lmt-shade" data-s="t"></div><div class="lmt-shade" data-s="b"></div><div class="lmt-shade" data-s="l"></div><div class="lmt-shade" data-s="r"></div>' +
      '<div class="lmt-ring" aria-hidden="true"></div>' +
      '<div class="lmt-pop" role="dialog" aria-modal="false" aria-labelledby="lmtTitle" tabindex="-1"></div>';
    document.body.appendChild(ui);
    ui.addEventListener("click", function (e) {
      var b = e.target.closest("[data-a]"); if (!b) return;
      var a = b.getAttribute("data-a");
      if (a === "next") next();
      else if (a === "back") go(idx - 1);
      else if (a === "do") doStep(idx);
      else if (a === "close") end(false);
      else if (a === "begin") go(0);
      else if (a === "keep") { dropSnap(); close(); }
      else if (a === "restore") { close(); restoreSnap(); }
      else if (a === "pdf") track("tutorial_pdf", { from: "tour" });
    });
    document.addEventListener("keydown", onKey, true);
  }
  function onKey(e) {
    if (!ui) return;
    var tag = (e.target && e.target.tagName) || "";
    if (e.key === "Escape") { e.preventDefault(); end(false); }
    else if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
    else if (e.key === "ArrowRight" && idx >= 0 && idx < cfg.steps.length) { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft" && idx > 0 && idx < cfg.steps.length) { e.preventDefault(); go(idx - 1); }
  }
  function close() {
    cancelAnimationFrame(raf); raf = 0;
    document.removeEventListener("keydown", onKey, true);
    if (ui) ui.remove();
    ui = null; idx = -1; lastKey = "";
    var s = readSnap(); var left = $("#lmtLeft");
    if (left) left.hidden = !(s && snapHasWork(s));
  }

  function target(i) {
    var st = cfg.steps[i]; if (!st || !st.el) return null;
    var el = find(st.el);
    if (!el || !el.getClientRects().length) return null;
    return el;
  }
  function headerH() { var h = $(".lm-top"); return h && getComputedStyle(h).position !== "static" ? h.getBoundingClientRect().height : 0; }
  function bringIntoView(el) {
    var r = el.getBoundingClientRect(), top = headerH() + 16, vh = window.innerHeight;
    var narrow = window.innerWidth < 700, room = vh - top - (narrow ? Math.min(vh * 0.48, 340) : 24);
    var y;
    if (r.height <= room) y = window.scrollY + r.top - top - Math.max(0, (narrow ? 0 : (room - r.height) / 3));
    else y = window.scrollY + r.top - top;
    window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
  }

  function place() {
    if (!ui) return;
    var pop = $(".lmt-pop", ui), ring = $(".lmt-ring", ui);
    var el = idx >= 0 && idx < cfg.steps.length ? target(idx) : null;
    var vw = document.documentElement.clientWidth, vh = window.innerHeight, pad = 6;
    var sh = ui.querySelectorAll(".lmt-shade");
    var r = el ? el.getBoundingClientRect() : null;
    var key = r ? [r.left, r.top, r.width, r.height, vw, vh, pop.offsetHeight].map(Math.round).join() : "none" + vw + vh + pop.offsetHeight;
    if (key !== lastKey) {
      lastKey = key;
      if (!r) {
        sh[0].style.cssText = "left:0;top:0;width:100%;height:100%";
        sh[1].style.cssText = sh[2].style.cssText = sh[3].style.cssText = "display:none";
        ring.style.display = "none";
        pop.classList.add("is-center"); pop.style.left = pop.style.top = "";
      } else {
        var L = Math.max(0, r.left - pad), T = Math.max(0, r.top - pad), R = Math.min(vw, r.right + pad), B = Math.min(vh, r.bottom + pad);
        if (B < T) B = T;
        sh[0].style.cssText = "left:0;top:0;width:100%;height:" + T + "px";
        sh[1].style.cssText = "left:0;top:" + B + "px;width:100%;height:" + Math.max(0, vh - B) + "px";
        sh[2].style.cssText = "left:0;top:" + T + "px;width:" + L + "px;height:" + (B - T) + "px";
        sh[3].style.cssText = "left:" + R + "px;top:" + T + "px;width:" + Math.max(0, vw - R) + "px;height:" + (B - T) + "px";
        ring.style.cssText = "display:block;left:" + L + "px;top:" + T + "px;width:" + (R - L) + "px;height:" + (B - T) + "px";
        pop.classList.remove("is-center");
        if (vw < 700) { pop.classList.add("is-sheet"); pop.style.left = pop.style.top = ""; }
        else {
          pop.classList.remove("is-sheet");
          var pw = pop.offsetWidth, ph = pop.offsetHeight, g = 14, x, y;
          if (vh - B >= ph + g + 8) y = B + g;
          else if (T - headerH() >= ph + g + 8) y = T - ph - g;
          else if (vw - R >= pw + g + 8) { x = R + g; y = Math.min(Math.max(T, 8), vh - ph - 8); }
          else if (L >= pw + g + 8) { x = L - pw - g; y = Math.min(Math.max(T, 8), vh - ph - 8); }
          else { x = vw - pw - 16; y = vh - ph - 16; }
          if (x == null) x = Math.min(Math.max(8, r.left), vw - pw - 16);
          pop.style.left = Math.round(x) + "px"; pop.style.top = Math.round(y) + "px";
        }
      }
    }
    raf = requestAnimationFrame(place);
  }

  function btn(a, label, cls) { return '<button type="button" class="' + (cls || "lmt-b") + '" data-a="' + a + '">' + label + "</button>"; }
  function render() {
    var pop = $(".lmt-pop", ui), n = cfg.steps.length, h = "";
    if (idx === -1) {
      h = '<div class="lmt-k"><span>GUIDED TOUR · ' + cfg.minutes + ' MIN</span>' + btn("close", "×", "lmt-x") + "</div>" +
        '<h3 id="lmtTitle">' + cfg.title + "</h3>" + '<div class="lmt-body">' + cfg.intro + "</div>" +
        (cfg.get && cfg.get.length ? '<div class="lmt-sub">YOU WILL END UP WITH</div><ul class="lmt-ul">' + cfg.get.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>" : "") +
        '<p class="lmt-note">The tour puts the example on the page. ' + (snapHasWork(readSnap()) ? "Your own work is set aside, and you can put it back at the end." : "Nothing of yours is lost.") + " Use → and ← to move, Esc to stop.</p>" +
        '<div class="lmt-bar"><span></span>' + btn("close", "NOT NOW", "lmt-b lmt-ghost") + btn("begin", "START →", "lmt-b lmt-main") + "</div>";
    } else if (idx >= n) {
      var s = readSnap(), mine = snapHasWork(s);
      h = '<div class="lmt-k"><span>DONE</span>' + btn("close", "×", "lmt-x") + "</div>" +
        '<h3 id="lmtTitle">Now do it with your own data</h3>' +
        (cfg.own && cfg.own.length ? '<ol class="lmt-ol">' + cfg.own.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ol>" : "") +
        (cfg.pdf ? '<p class="lmt-note">Want this on paper next to the bench? <a href="' + cfg.pdf + '" download data-a="pdf">Download the step-by-step PDF guide</a>.</p>' : "") +
        '<div class="lmt-bar"><span></span>' + (mine ? btn("restore", "PUT MY OWN WORK BACK", "lmt-b lmt-ghost") + btn("keep", "KEEP THE EXAMPLE", "lmt-b lmt-main") : btn("keep", "FINISH", "lmt-b lmt-main")) + "</div>";
    } else {
      var st = cfg.steps[idx], dots = "";
      for (var i = 0; i < n; i++) dots += '<i class="' + (i < idx ? "d" : i === idx ? "c" : "") + '"></i>';
      h = '<div class="lmt-k"><span>STEP ' + (idx + 1) + " OF " + n + "</span>" + btn("close", "×", "lmt-x") + "</div>" +
        '<h3 id="lmtTitle">' + st.title + "</h3>" +
        '<div class="lmt-body">' + st.body + "</div>" +
        (st.why ? '<p class="lmt-why"><b class="lmt-lab">WHY</b> ' + st.why + "</p>" : "") +
        (st.tip ? '<p class="lmt-tip"><b class="lmt-lab">TIP</b> ' + st.tip + "</p>" : "") +
        '<div class="lmt-bar"><span class="lmt-dots" aria-hidden="true">' + dots + "</span>" +
        (idx > 0 ? btn("back", "← BACK", "lmt-b lmt-ghost") : "") +
        (st.do ? btn("do", done[idx] ? "✓ DONE" : (st.doLabel || "DO IT FOR ME"), "lmt-b" + (done[idx] ? " is-done" : "")) : "") +
        btn("next", idx === n - 1 ? "FINISH" : "NEXT →", "lmt-b lmt-main") + "</div>";
    }
    pop.innerHTML = h;
    lastKey = "";
  }

  function doStep(i) {
    var st = cfg.steps[i];
    if (!st || !st.do || done[i] || busy) return Promise.resolve();
    busy = true;
    return Promise.resolve(st.do(api)).then(function () { return wait(200); }).then(function () {
      busy = false; done[i] = true;
      if (ui && idx === i) { render(); var el = target(i); if (el) bringIntoView(el); }
    }, function () { busy = false; });
  }
  function next() {
    if (busy) return;
    var st = cfg.steps[idx];
    // a step the user skipped still gets done, so the next step finds the page as the tour expects
    var p = st && st.do && !done[idx] ? doStep(idx) : Promise.resolve();
    p.then(function () { go(idx + 1); });
  }
  function go(i) {
    if (!ui) return;
    idx = Math.max(-1, Math.min(i, cfg.steps.length));
    if (idx >= cfg.steps.length) track("tour_finish");
    render();
    var el = idx >= 0 && idx < cfg.steps.length ? target(idx) : null;
    if (el) bringIntoView(el);
    var pop = $(".lmt-pop", ui);
    setTimeout(function () { if (pop) { var f = pop.querySelector(".lmt-main"); (f || pop).focus({ preventScroll: true }); } }, 30);
  }
  function end(finished) {
    if (!ui) return;
    if (!finished && idx >= 0 && idx < cfg.steps.length && snapHasWork(readSnap())) { idx = cfg.steps.length; render(); return; }
    if (!snapHasWork(readSnap())) dropSnap();
    close();
  }

  function start() {
    if (ui) return;
    var auto = /[?&]tour=1\b/.test(location.search), again = false;
    try { again = sessionStorage.getItem("labmate.tour.reload") === cfg.tool; sessionStorage.removeItem("labmate.tour.reload"); } catch (e) {}
    if (!(auto && again)) track("tour_start");
    takeSnap();
    if (!auto && cfg.fresh && cfg.fresh.some(function (k) { try { return localStorage.getItem(k) !== null; } catch (e) { return false; } })) {
      // the page keeps the user's last values: clear them (they are in the snapshot) and reload on the built-in example
      try { cfg.fresh.forEach(function (k) { localStorage.removeItem(k); }); sessionStorage.setItem("labmate.tour.reload", cfg.tool); } catch (e) {}
      location.replace(location.pathname + (location.search ? location.search + "&" : "?") + "tour=1" + location.hash);
      return;
    }
    if (auto) { try { history.replaceState(null, "", location.pathname + location.search.replace(/([?&])tour=1\b&?/, "$1").replace(/[?&]$/, "") + location.hash); } catch (e) {} }
    var left = $("#lmtLeft"); if (left) left.hidden = true;
    done = {};
    build();
    busy = true;
    Promise.resolve(cfg.prepare ? cfg.prepare(api) : null).then(function () { return wait(250); }).then(function () {
      busy = false; go(-1); raf = requestAnimationFrame(place);
    }, function () { busy = false; go(-1); raf = requestAnimationFrame(place); });
  }

  window.LMTour = {
    define: function (c) {
      cfg = c;
      var boot = function () {
        mountStrip();
        if (/[?&]tour=1\b/.test(location.search)) start();
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
    },
    start: start,
    // used by scripts/build-tutorial-pdfs.js
    _cfg: function () { return cfg; },
    _api: api,
    _target: function (i) { return target(i); }
  };
})();
