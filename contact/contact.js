// labmate.tools — contact page: preselect the topic from ?topic=, prefill templates, send to Formspree
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("ct-form"), topic = $("ct-topic"), msg = $("ct-msg"), status = $("ct-status"), send = $("ct-send");
  var done = $("ct-done");
  if (!form) return;

  var params;
  try { params = new URLSearchParams(location.search); } catch (e) { params = { get: function () { return null; } }; }

  // Older links or loose spellings → option values
  var ALIAS = { "dot-plot": "superplot", "super-plot": "superplot", "figure": "superplot", "statistics": "superplot", "crispr-edit": "crispr", "tide": "crispr", "ice": "crispr", "indel": "crispr", "knockout": "crispr", "bme": "matrigel", "organoid": "matrigel", "dome": "matrigel", "coating": "matrigel", "geltrex": "matrigel", "cultrex": "matrigel", "drug": "drug-treatment", "treatment": "drug-treatment", "dmso": "drug-treatment", "dosing-solution": "drug-treatment", "qpcr-relative-quantification": "qpcr", "melt-curve": "qpcr", "melt": "qpcr", "ddcq": "qpcr", "ddct": "qpcr", "rpm": "rpm-to-g", "cell-count": "cell-seeding",
    "western": "protein-loading", "4pl": "elisa", "5pl": "elisa", "densitometry": "blot-densitometry", "poster": "poster-check", "panel": "panel-designer",
    "scalebar": "scale-bar", "nyquist-calculator": "nyquist", "microscopy": "nyquist", "tool-request": "request", "breeding-planner": "breeding", "sanger-verify": "sanger", "sanger-verifier": "sanger", "growth": "growth-curve", "growth-curves": "growth-curve", "growthcurve": "growth-curve", "scratch": "scratch-assay", "wound-healing": "scratch-assay", "scratch-assay-analyzer": "scratch-assay", "migration": "scratch-assay", "dual-luciferase": "luciferase", "luciferase-reporter": "luciferase", "dlr": "luciferase", "reporter-assay": "luciferase", "tumor": "tumor-growth", "tumour-growth": "tumor-growth", "tumor-growth-tracker": "tumor-growth", "xenograft": "tumor-growth", "tgi": "tumor-growth", "sorting": "sort-planner", "cell-sorting": "sort-planner", "facs": "sort-planner", "sort": "sort-planner", "new-tool": "request", "home": "general", "about": "general" };

  // Message templates a page can ask for with ?about=
  var TEMPLATES = {
    instrument: {
      kind: "Request",
      text: "Please add my qPCR instrument.\n\nInstrument and software version:\n\nExport menu I used:\n\nWhat went wrong (no columns found, wrong genes, …):\n\n(We'll reply by email to ask for an example export — sample names can be replaced with codes.)\n"
    },
    melt: {
      kind: "Request",
      text: "Please add my instrument's melt-curve export to the qPCR melt curve tab.\n\nInstrument and software version:\n\nExport menu I used (raw fluorescence or derivative, .csv / .txt / .xlsx):\n\nWhat went wrong (no melt data found, wrong wells, wrong peaks, …):\n\n(We'll reply by email to ask for an example export — sample names can be replaced with codes.)\n"
    },
    reader: {
      kind: "Request",
      text: "Please add my plate reader to the ELISA analyzer.\n\nReader and software version:\n\nExport menu I used (plate view or list, .txt / .csv / .xlsx):\n\nWhat went wrong (no plate found, wrong read, …):\n\n(We'll reply by email to ask for an example export — sample names can be replaced with codes.)\n"
    },
    limits: {
      kind: "Request",
      text: "Please add my institution's dosing volume limits as a preset.\n\nInstitution / guideline name and link:\n\nSpecies and routes covered:\n\nGood-practice and maximum volumes (mL/kg or mL/site):\n"
    },
    hardware: {
      kind: "Request",
      text: "Please add this hardware to the Nyquist Calculator library.\n\nMaker and exact model (objective, camera or confocal):\n\nPart / catalogue number:\n\nKey numbers (magnification / NA / immersion; or pixel size and pixel count; or scan field, frame and zoom):\n\nLink to the maker's spec sheet or datasheet:\n"
    },
    tool: {
      kind: "Request",
      text: "The step that slows me down:\n\nHow I handle it today:\n\nHow often it comes up:\n"
    }
  };

  function optionExists(v) {
    for (var i = 0; i < topic.options.length; i++) if (topic.options[i].value === v) return true;
    return false;
  }
  function setKind(v) {
    var r = form.querySelector('input[name="kind"][value="' + v + '"]');
    if (r) r.checked = true;
  }

  var want = (params.get("topic") || "").trim().toLowerCase();
  if (ALIAS[want]) want = ALIAS[want];
  if (want && optionExists(want)) {
    topic.value = want;
    topic.classList.add("is-preset");
    if (want === "request") setKind("Request");
  }
  var kind = (params.get("kind") || "").toLowerCase();
  if (kind === "problem") setKind("Problem");
  else if (kind === "request") setKind("Request");
  else if (kind === "question") setKind("Question");

  var tpl = TEMPLATES[(params.get("about") || "").toLowerCase()];
  // a page can hand over a prefilled message (e.g. 8.2 Nyquist → SUBMIT TO THE LIBRARY)
  var handed = window.LMH && window.LMH.take("contact");
  if (handed && typeof handed.text === "string" && handed.text.trim()) tpl = { kind: handed.kind === "Problem" ? "Problem" : "Request", text: handed.text.slice(0, 4000) };
  if (!tpl && want === "request") tpl = TEMPLATES.tool;
  if (tpl && !msg.value) {
    msg.value = tpl.text;
    if (!params.get("kind")) setKind(tpl.kind);
  }

  // "Back" goes to the tool the visitor came from
  var back = $("ct-back");
  if (want && want !== "general" && want !== "request" && want !== "privacy" && optionExists(want)) back.href = "../tools/" + want + "/";
  else if (want === "privacy") back.href = "../privacy/";

  topic.addEventListener("change", function () { topic.classList.remove("is-preset"); });

  function label() {
    var o = topic.options[topic.selectedIndex];
    return o ? o.text : topic.value;
  }
  function kindValue() {
    var r = form.querySelector('input[name="kind"]:checked');
    return r ? r.value : "Question";
  }
  function fill() {
    $("ct-subject").value = "[labmate.tools] " + kindValue() + " — " + label();
    var ref = "";
    try { if (document.referrer && new URL(document.referrer).origin === location.origin) ref = document.referrer; } catch (e) {}
    $("ct-from").value = ref || (want ? location.href : "");
  }

  function setStatus(text, bad) {
    status.textContent = text;
    status.classList.toggle("is-err", !!bad);
  }

  form.addEventListener("submit", function (ev) {
    fill();
    if (!window.fetch || !window.FormData) return; // plain POST; Formspree shows its own thank-you page
    ev.preventDefault();
    if (!msg.value.trim()) { setStatus("Please write a message.", true); msg.focus(); return; }
    send.disabled = true;
    setStatus("Sending…");
    fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; });
      })
      .then(function (res) {
        send.disabled = false;
        if (res.ok) {
          setStatus("");
          var email = $("ct-email").value.trim();
          $("ct-done-say").textContent = email ? "We'll reply to " + email + "." : "You didn't leave an email, so we can't reply — but we read every message.";
          form.hidden = true;
          done.hidden = false;
          done.focus();
          form.reset();
          return;
        }
        var errs = res.data && res.data.errors;
        var why = errs && errs.length ? errs.map(function (e) { return e.message; }).join(" ") : "The message wasn't sent.";
        setStatus(why + " Please try again in a moment.", true);
      })
      .catch(function () {
        send.disabled = false;
        setStatus("No connection — the message wasn't sent. Check your network and try again.", true);
      });
  });

  $("ct-again").addEventListener("click", function () {
    done.hidden = true;
    form.hidden = false;
    if (want && optionExists(want)) topic.value = want;
    msg.focus();
  });
})();
