/* Guided tour + PDF guide for 7.1 Panel Designer. See assets/tour.js. */
(function () {
  function rows() { return Array.prototype.slice.call(document.querySelectorAll("#rows tr[data-i]:not(.sg-row)")); }
  function lastRow() { var r = rows(); return r[r.length - 1]; }

  LMTour.define({
    tool: "panel-designer",
    num: "7.1",
    title: "Panel Designer",
    url: "https://labmate.tools/tools/panel-designer/",
    minutes: 4,
    pdf: "panel-designer-tutorial.pdf",
    mount: ".hero",
    intro: "<p>We'll take a 9-colour T-cell panel on a Thermo Attune NxT, add one more marker, let the tool suggest a dye for it, and read where every colour spills, before you buy a single antibody.</p>",
    need: [
      "Which cytometer you'll run on (or its laser and filter list from your core facility).",
      "Your markers, and roughly how strongly each is expressed: high, medium or low.",
      "Any fluors you already have or must use."
    ],
    get: [
      "A fluor for every marker that fits your instrument's lasers and detectors.",
      "An estimate of how much each dye spills into the others' detectors, with the worst pairs flagged.",
      "A panel sheet to print or share, and a hand-off to the staining cocktail calculator."
    ],
    terms: [
      ["Fluor / fluorochrome", "The dye on the antibody, e.g. FITC, PE, BV421."],
      ["Laser / detector", "Each laser excites dyes; each detector (with its filter, e.g. 530/30) collects one colour band."],
      ["Spillover", "Light from one dye that lands in another dye's detector. It's corrected by compensation, but it adds spread."],
      ["Expression", "How much of the marker a cell carries. Dim (LOW) markers need bright dyes and little spill."],
      ["Brightness 1–5", "A vendor's relative rating of how bright a dye is. Not comparable between vendors."],
      ["Tandem dye", "Two dyes linked so one passes energy to the other, e.g. PE-Cy7. Bright, but can break down."],
      ["Conventional vs spectral", "Conventional: one detector per dye. Spectral (Aurora, ID7000…): the whole spectrum is read, and dyes must differ in shape."]
    ],
    prepare: function (a) { if (window.LMT_PD_EXAMPLE) window.LMT_PD_EXAMPLE(); return a.wait(300); },
    steps: [
      {
        el: function () { return document.getElementById("inst").closest(".sec") || document.getElementById("inst"); },
        title: "Pick your cytometer",
        body: "<p>Choose your instrument from the list. Each preset is a published or core-facility configuration, with its source linked underneath. Ours is a <b>Thermo Attune NxT</b> with 4 lasers and 14 detectors.</p><p>Filters differ from yours? <kbd>EDIT FILTERS</kbd>. Not in the list? <kbd>+ ADD YOUR OWN</kbd>.</p>",
        why: "Which dyes work, and how much they spill, depends entirely on the lasers and filters of the machine you'll run."
      },
      {
        el: "#detGrid",
        title: "See which detectors are taken",
        body: "<p>Every detector of every laser, with its filter. A used one shows the dye and marker in it; the rest say <b>— free</b>. Two dyes in one detector are outlined as a clash.</p>",
        tip: "Free detectors are where a new marker can go."
      },
      {
        el: "#panel",
        title: "Read the panel table",
        body: "<p>One row per marker: <b>EXPRESSION</b> (HIGH / MED / LOW), the <b>FLUOR</b>, its <b>DYE 1–5</b> brightness, the <b>DETECTOR</b> it lands in, <b>RECEIVES (MAX)</b>: the most spill from any other dye into that detector, and <b>CHECK</b>.</p>",
        why: "The classic mistake is a dim marker on a dim dye in a detector that receives a lot of spill. This table shows all three side by side."
      },
      {
        el: function () { return document.getElementById("addRow").parentNode; },
        title: "Add a marker",
        body: "<p>Press <kbd>+ ADD MARKER</kbd>, type its name and set its expression. Have a list? <kbd>PASTE MARKER LIST</kbd> takes two columns straight from Excel.</p><p>We added <b>CD56</b>, set to <b>LOW</b>.</p>",
        do: function (a) {
          return a.click("#addRow").then(function () {
            return a.set(function () { return lastRow().querySelector("input[data-k=marker]"); }, "CD56");
          }).then(function () {
            return a.set(function () { return lastRow().querySelector("select[data-k=expr]"); }, "low");
          });
        },
        doLabel: "ADD CD56"
      },
      {
        el: function () { return lastRow(); },
        title: "Ask for a suggestion",
        pdfBefore: true,
        body: "<p>A row without a fluor has a <kbd>SUGGEST</kbd> button. It ranks a few dyes that fit a free detector, spill little into the rest of the panel, and are bright enough for the expression you set.</p><p>Prefer to choose yourself? <kbd>CHOOSE…</kbd> opens every dye this instrument can use, with search.</p>",
        do: function (a) { return a.click(function () { return lastRow().querySelector(".sg-btn"); }); },
        doLabel: "PRESS SUGGEST"
      },
      {
        el: function () { return document.querySelector("#rows .sg-row") || lastRow(); },
        title: "Pick one of the suggestions",
        pdfBefore: true,
        body: "<p>Each suggestion says why it is there: the detector it would use, how much it would spill, how bright it is. Click one to put it on the row. We took the first.</p>",
        why: "Suggestions are ranked against the panel as it is now. Change another row and the ranking changes.",
        do: function (a) { return a.click(function () { return document.querySelector("#rows .sg-row .sg-pick"); }); },
        doLabel: "USE THE FIRST ONE"
      },
      {
        el: function () { return rows()[0]; },
        title: "Read the CHECK column",
        body: "<p><b>PASS</b> means nothing to worry about. <b>CHECK</b> names the problem, e.g. here: <i>BV421 gets 11.6% from Zombie Aqua</i>. Hover over the cell to see every check for that row.</p>",
        tip: "A CHECK isn't always wrong: spill between markers on different cells (CD4 and CD8, say) does little harm."
      },
      {
        el: ".chart-fig",
        title: "Look at the spectra",
        body: "<p>Emission curves of every dye in the panel. Black lines are the lasers; shaded bands are the detectors in use. Where a curve runs into another dye's band, that's spillover. Switch to <kbd>EXCITATION</kbd> to see which lasers excite each dye.</p>"
      },
      {
        el: "#matrixArea",
        title: "Read the spillover matrix",
        body: "<p>Each row is a dye, each column a detector: the % of that dye's signal landing there. Under 2% is fine, 2–10% is normal (compensate), over 10% is worth a check if the two markers are on the same cells. <b>WORST PAIR</b> on the right says what to do about the biggest one.</p>",
        why: "These numbers are estimated from published spectra. Your single-stain controls give the real compensation."
      },
      {
        el: function () { return document.getElementById("printBtn").parentNode; },
        title: "Print, share, or go on to the cocktail",
        body: "<p><kbd>PRINT PANEL SHEET</kbd> for the notebook or the core facility. <kbd>COPY SHARE LINK</kbd> opens exactly this panel for a colleague. <kbd>DOWNLOAD CSV</kbd> for Excel. <kbd>BUILD STAINING COCKTAIL →</kbd> takes the markers to the calculator for antibody volumes.</p>",
        tip: "The panel saves itself in this browser. It's still there next time you open the page."
      }
    ],
    own: [
      "Choose your cytometer, or add your own from its laser and filter list.",
      "Press <b>CLEAR PANEL</b>, then <b>PASTE MARKER LIST</b> or add markers one by one.",
      "Set each marker's expression: HIGH, MED or LOW.",
      "Give the brightest dyes to the LOW markers; use <b>SUGGEST</b> for any row you're unsure about.",
      "Work through every CHECK, then read the WORST PAIR in the spillover matrix.",
      "Print the panel sheet or copy the share link, then build the staining cocktail."
    ],
    trouble: [
      ["My instrument isn't in the list.", "Press + ADD YOUR OWN and paste the laser / detector / filter table from your core facility's website."],
      ["My dye isn't in the list.", "In the fluor menu press + ADD CUSTOM FLUOR: give its peaks, or paste its spectrum from FPbase or a CSV."],
      ["The fluor menu doesn't offer a dye I own.", "This instrument can't excite or detect it well enough. Untick “Only dyes this instrument can excite and detect” to see it anyway."],
      ["SUGGEST says no dye fits.", "Every detector is taken or would clash. Free a detector, or move a marker to another laser."],
      ["The numbers don't match my compensation.", "They are estimates from published spectra and your filters. Always run single-stain controls."]
    ]
  });
})();
