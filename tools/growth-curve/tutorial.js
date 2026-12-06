/* Guided tour + PDF guide for 12.1 Microbial Growth Curve Analyzer. See assets/tour.js. */
LMTour.define({
  tool: "growth-curve",
  num: "12.1",
  title: "Microbial Growth Curve Analyzer",
  url: "https://labmate.tools/tools/growth-curve/",
  minutes: 5,
  pdf: "growth-curve-tutorial.pdf",
  mount: ".lm-head",
  intro: "<p>We'll analyse an 18-hour E. coli plate with eight strains and conditions, mark the replicates and blanks, read µmax, doubling time and lag for each group, and check the one replicate that doesn't agree. Every step shows where to click and why it matters.</p>",
  need: [
    "The kinetic export from your plate reader (BioTek Gen5, Tecan, BMG, SoftMax Pro or any time × well table) as .xlsx, .csv or text.",
    "Which wells hold which strain or condition, and which hold medium only (blanks).",
    "About 5 minutes."
  ],
  get: [
    "µmax, doubling time, lag, max OD and area under the curve for every well and every group (mean ± SD).",
    "Flags for wells that didn't grow, blanks that did, saturated ODs, two-phase growth and replicates that disagree.",
    "Curve figures without watermark, CSVs, a methods paragraph and a record you can reopen."
  ],
  terms: [
    ["µmax", "Maximum specific growth rate (h⁻¹): the steepest slope of ln OD against time, during exponential growth."],
    ["Doubling time", "How long the culture takes to double in the exponential phase: ln 2 ÷ µmax."],
    ["Lag (λ)", "The time before exponential growth starts: where the tangent at µmax crosses the starting ln OD."],
    ["Blank", "A well with medium only. Its OD (medium + plastic) is subtracted from every well at each time point."],
    ["Window", "The stretch of readings (1 h by default) where ln OD rises fastest and in a straight line. µmax is its slope."],
    ["AUC", "Area under the blanked OD curve (OD·h): one number that combines lag, rate and yield."],
    ["Saturation", "Above about OD 1 a plate reader's reading stops rising in proportion to the cells, so max OD is underestimated."],
    ["Diauxie", "Two growth phases with a pause between them, as when bacteria use glucose first and lactose next."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(1500); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Open the reader export",
      body: "<p>Drop the kinetic export here, or click the box to choose it. Excel (.xlsx), CSV and text all work, straight from the reader software: the tool finds the time × well table itself.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: a simulated 96-well plate read every 10 min for 18 h.</p>",
      why: "The file is read in your browser and never uploaded, so unpublished data stay on your computer.",
      tip: "Exported several reads (e.g. OD600 and GFP)? Pick the OD read under READ, which appears when the file holds more than one table.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(1500); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#srcInfo",
      title: "Check what was read",
      body: "<p>The file name, the reader it came from, the number of wells and readings, the interval and the temperature. Here: <b>96 wells, 109 readings, every 10 min over 18 h, 37 °C</b>.</p>",
      tip: "If the times look wrong (e.g. seconds read as hours), set the unit by hand under READ."
    },
    {
      el: "#plate",
      title: "Mark the replicate groups",
      body: "<p>Choose <b>GROUP</b>, pick the group in the list, then tap a well or drag across several. Tap a row letter or column number to fill a whole row or column. <kbd>+ NEW GROUP</kbd> starts the next one.</p><p>Each well shows a tiny copy of its curve, so empty or odd wells stand out before you start.</p>",
      why: "Each well is analysed on its own and the group is the mean ± SD of its wells. That is what makes a difference between strains believable.",
      tip: "Same layout every week? It is kept in this browser and reused for the next file of the same plate size. Or paste a plate map from Excel under PASTE A LAYOUT."
    },
    {
      el: ".el-preset",
      title: "Blanks and common layouts",
      body: "<p>Choose <b>BLANK (MEDIUM)</b> and tap the medium-only wells; here they are row G. Common layouts fill a whole plate in one go; <b>From the file's Content</b> uses sample names saved by BMG or Tecan.</p>",
      why: "The blank is subtracted at each time point. Without it a low OD of 0.09 looks like 0.18 and µmax is badly underestimated."
    },
    {
      el: "#setSheet",
      title: "Settings: the defaults are usually right",
      body: "<p><b>Blank wells per time point</b> is the best choice when you have blanks. The µmax window is <b>1 h</b>. <b>Convert to 1 cm</b> only if you need cuvette-equivalent ODs. Logistic and Gompertz fits are optional, for papers that ask for them.</p><p>The <b>reference group</b> is what every other group is compared with (fold µ and a Welch t-test).</p>"
    },
    {
      el: "#warnings",
      title: "Read the warnings first",
      body: "<p>Problems with the whole plate come first. Here blank well <b>G12</b> grew (ΔOD ≥ 0.05): it is probably contaminated, so it was left out of the blank.</p>",
      why: "A contaminated blank is subtracted from every well, which makes every curve too low late in the run."
    },
    {
      el: "#chart",
      title: "Compare the curves",
      body: "<p>Each group's mean ± SD. Switch to <b>OD (LOG)</b>: exponential growth becomes a straight line, so different rates are easy to see. <b>EVERY WELL</b> shows the replicates one by one.</p>"
    },
    {
      el: ".gc-res",
      title: "The numbers for each group",
      body: "<p>n, µmax, doubling time, lag, max OD and AUC (mean ± SD), the fold µ against the reference with its p value, and a verdict.</p><p><b>OK</b>: nothing to worry about. <b>CHECK</b>: read the chips (saturated, noisy point, replicate disagrees …). <b>NO GROWTH</b>: max OD rose less than 0.05.</p>",
      why: "WT + Amp did not grow; WT TB saturates above OD 1, so its max OD is underestimated; M9 glucose + lactose shows two growth phases."
    },
    {
      el: "#detail",
      title: "Open a group, then a well",
      body: "<p>Tap a group to list its wells, then tap a well. Here we opened <b>Isolate 7</b> and well <b>F9</b>: its µmax is about half of the other eight, so it is flagged <b>REPLICATE DISAGREES</b>.</p>",
      do: function (a) {
        var row = document.querySelector('#resRows tr[data-g="G7"]');
        if (row && !row.classList.contains("is-sel")) return a.click(row).then(function () { return a.wait(400); });
        return a.wait(0);
      },
      doLabel: "OPEN ISOLATE 7"
    },
    {
      el: "#lnChart",
      title: "Check the window on the ln OD curve",
      body: "<p>The blue band is the window used for µmax; blue points are inside it. If it sits in the wrong place (a bump at the start, the second phase of a diauxie), <b>drag its edges</b>, use the arrow keys, or type FROM and TO under the chart.</p><p><kbd>EXCLUDE THIS WELL</kbd> leaves out a well that really went wrong, such as a pipetting error.</p>",
      why: "µmax is only as good as the window. Looking at the straight part of the ln curve takes a few seconds and is what reviewers ask about.",
      tip: "A well whose window you set by hand gets a ✎ in the table and in the CSV, so it stays traceable."
    },
    {
      el: "#map",
      title: "See the whole plate",
      body: "<p>Every well coloured by verdict with its µmax. An edge effect, a row that was pipetted differently or a contaminated well shows up at once. Tap a well to open it.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>COPY TABLE</kbd> for Excel or Prism, the <kbd>GROUPS</kbd> / <kbd>WELLS</kbd> / <kbd>BLANKED CURVES</kbd> CSVs, the curves and the µmax plot as SVG or PNG, <kbd>PRINT REPORT / PDF</kbd> for the notebook and <kbd>COPY METHODS</kbd> for the paper. <kbd>SAVE RECORD</kbd> keeps the readings, layout and windows to reopen later.</p>"
    }
  ],
  own: [
    "Export the kinetic run from your reader software as .xlsx, CSV or text.",
    "Press <b>CLEAR</b> at the top right, then drop the file into <b>1 · READINGS</b>.",
    "In <b>2 · LAYOUT</b>, mark each replicate group and the medium-only blank wells.",
    "Leave the settings at their defaults unless you need 1 cm ODs or model fits.",
    "Read the warnings, then open every CHECK group and look at the window of each flagged well.",
    "Export the table, the figure and the methods paragraph; save the record."
  ],
  trouble: [
    ["“No time × well table was found.”", "The file needs a time column (or row) and well names such as A1, A2. Export the table view from the reader software, or paste the table from Excel."],
    ["The times are wrong (e.g. 600 h).", "The time unit wasn't in the header. Set it under READ, or write it in the header, e.g. Time [s]."],
    ["Every well says NO GROWTH.", "Check the blank: if sample wells were marked as blanks, everything is subtracted away. Also check that the OD read, not fluorescence, is chosen."],
    ["µmax looks too high for wells starting near zero.", "At very low OD the noise is large on the log scale. Readings under the detection limit (0.005 after blanking) are skipped; raise it under JUDGEMENT THRESHOLDS if your reader is noisier."],
    ["A two-phase (diauxic) curve picks the wrong phase.", "The steepest phase wins. Drag the window to the phase you want; it is marked as set by hand."],
    ["Max OD stops at about 1–1.5.", "The reader is saturating. Dilute, use less volume, or read at a second wavelength; µmax is still fine because it uses readings below 0.8 × max."]
  ]
});
