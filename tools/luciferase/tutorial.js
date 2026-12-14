/* Guided tour + PDF guide for 5.8 Dual-Luciferase Reporter Analyzer. See assets/tour.js. */
LMTour.define({
  tool: "luciferase",
  num: "5.8",
  title: "Dual-Luciferase Reporter Analyzer",
  url: "https://labmate.tools/tools/luciferase/",
  minutes: 5,
  pdf: "luciferase-tutorial.pdf",
  mount: ".lm-head",
  fresh: ["labmate.luciferase.v1"],
  intro: "<p>We'll take a promoter-reporter experiment from the luminometer file to fold changes you can defend: background, ratios, the right n, the right test, and the wells that need a second look.</p>",
  need: [
    "The export from your luminometer with both reads, Firefly and Renilla (.txt, .csv or .xlsx), or the two 8 × 12 blocks in Excel.",
    "Your plate map: which wells hold which construct or treatment, which group is the control, and the mock (background) wells.",
    "Which wells came from which independent transfection (experiment)."
  ],
  get: [
    "The fold change of every group against your control, with its 95% confidence interval.",
    "The test that fits your design, with p-values corrected for multiple comparisons.",
    "Flags for wells with Renilla near background, saturated reads, outliers, and a Renilla signal that moves with treatment; a dot plot, CSVs and a methods paragraph."
  ],
  terms: [
    ["Firefly (Fluc)", "The experimental reporter: its light tracks the promoter, enhancer or 3′UTR you are testing."],
    ["Renilla (Rluc)", "The co-transfected control reporter. Dividing by it corrects for how many cells were transfected in each well."],
    ["Mock wells", "Cells without the reporters (or untransfected), read with both reagents. Their light is background, subtracted from every well."],
    ["Ratio", "Firefly ÷ Renilla in one well, after background subtraction."],
    ["Experiment", "One independent transfection, usually on its own day. This is your n."],
    ["Technical replicates", "Wells from the same transfection mix. They are averaged within the experiment; they are not n."],
    ["Fold change", "A group's ratio divided by the control's ratio from the same experiment."],
    ["Geometric mean", "The average of fold changes on a log scale: 2-fold up and 2-fold down average to 1, as they should."],
    ["Holm correction", "Adjusts p-values when several groups are compared with the control, so the chance of a false hit stays at 5%."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(700); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Bring in the luminometer file",
      body: "<p>Drop the export onto the box, or click it to choose the file. Both reads in one file are split into Firefly and Renilla; two separate files can be opened one after the other.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: five constructs or treatments, three independent transfections, all on one plate.</p>",
      why: "Reading the instrument's own file, instead of retyping numbers, avoids copy mistakes.",
      tip: "No file? Open <b>PASTE THE TWO READS</b> and paste the Firefly block and the Renilla block from Excel.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(700); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#blockBox",
      title: "Check which read is which",
      body: "<p><b>FIREFLY READ</b> and <b>RENILLA READ</b> are guessed from the labels in the file (Firefly, LAR II, Luc 1… and Renilla, Stop &amp; Glo, Luc 2…). Check them: swapped channels turn every fold change upside down.</p><p><b>THIS PLATE IS EXPERIMENT</b>: when each plate is its own transfection, give each plate its number.</p>",
      why: "Without labels the first read is taken as Firefly, which is the order of the standard dual-luciferase protocol."
    },
    {
      el: "#brushSeg",
      title: "Draw the plate map",
      body: "<p>Choose a brush, then tap wells:</p><ul><li><b>GROUP</b>: the construct or treatment in that well</li><li><b>MOCK / BACKGROUND</b>: cells without the reporters</li><li><b>EXCLUDE</b>: leave out a well you know went wrong</li></ul><p>Tap a row letter or a column number to set the whole line.</p>"
    },
    {
      el: "#grpTools",
      title: "Pick the group and the experiment",
      body: "<p><b>GROUP</b>: what the next taps paint. <b>EXPERIMENT OF THE WELLS YOU TAP</b>: leave it on the plate's number when each plate is one transfection; pick 1, 2, 3… when several transfections share a plate, as here (columns 1–3, 4–6, 7–9).</p><p><b>SHOW IN WELLS</b> switches the numbers in the wells between Firefly, Renilla and the ratio.</p>",
      why: "Wells of one transfection share its mix and its day. Keeping experiments apart is what makes n honest."
    },
    {
      el: "#plate",
      title: "Read the plate",
      body: "<p>Each well shows its group and experiment (G2·2 = group 2, experiment 2) and the ratio. An amber ring means low Renilla, a red dot an outlier, a red frame a saturated read.</p><p>In the example, <b>B5</b> has Renilla almost at background and <b>C8</b> got about half the Firefly reagent.</p>",
      tip: "A common layout (below the plate) fills a whole map in one go."
    },
    {
      el: ".lu-grp-t",
      title: "Name the groups and tick the control",
      body: "<p>Type a name for each group and tick the <b>CONTROL</b>: the group every fold change is taken against. In the example it is the WT promoter with vehicle.</p>",
      why: "Usually the empty or minimal-promoter vector, the untreated cells, or the non-targeting siRNA."
    },
    {
      el: ".lu-opts",
      title: "Settings: background, ratio, n, test",
      body: "<p><b>BACKGROUND</b>: subtract the mock wells (recommended). <b>PER EXPERIMENT</b>: the mean of the well ratios, or a robust slope when you have 6 or more wells. <b>n IS THE NUMBER OF</b>: EXPERIMENTS. <b>TEST</b>: AUTO picks it from your design.</p>",
      why: "Wells from one transfection are not independent. Testing them as n = 9 gives p-values that are far too small."
    },
    {
      el: ".lu-qc",
      title: "Check the plate",
      body: "<p>The mock Firefly and Renilla (the background), the median Renilla of your sample wells, and Renilla S/B. Here Renilla is about 480 times background: plenty.</p>",
      why: "If Renilla is only a few times background, every ratio divides by noise."
    },
    {
      el: "#warnings",
      title: "Read the warnings",
      body: "<p>The example has two. <b>Renilla moves with treatment</b>: the agonist cut Renilla to about 0.4× of control, so the agonist's fold change is inflated by the same factor. And <b>B5</b> has Renilla near background.</p>",
      why: "A drug that changes Renilla expression is one of the most common ways a luciferase result goes wrong without anyone noticing."
    },
    {
      el: "#chart",
      title: "The dot plot",
      body: "<p>One filled marker per experiment (circle, square, triangle), the wells behind them as open dots, and the geometric mean with its 95% CI. Stars are the corrected p-values against the control.</p><p>Switch the Y axis between log₂ and linear just above.</p>"
    },
    {
      el: ".lu-res",
      title: "Fold change, CI and p",
      body: "<p>For each group: n (experiments), the fold change, its 95% CI, the mean ± SD, Renilla relative to the control, the p-value against the control and the flags.</p><p>The ARE-mutant promoter comes out at about 0.35-fold, but p = 0.075: its CI is wide because of B5.</p>"
    },
    {
      el: "#testBox",
      title: "Why this test",
      body: "<p>Every experiment has the control, so the comparison is <b>paired</b>; with five groups the tool runs a repeated-measures ANOVA on log₂ ratios, then paired t-tests against the control with Holm's correction. Each reason is spelled out here.</p>"
    },
    {
      el: ".lu-units",
      title: "Look at the wells, exclude what went wrong",
      body: "<p>Every group in every experiment, with its wells and their ratios. A red well is flagged. Tap a well to exclude it; tap again to bring it back.</p><p>We excluded <b>B5</b> (failed transfection): the mutant's CI narrows and its p drops below 0.05.</p>",
      why: "The tool never drops a well by itself. Exclude a well only when you can name what went wrong.",
      do: function (a) {
        var b = document.querySelector('.lu-units .qp-chip[data-w="B5"]');
        if (!b || b.classList.contains("is-ex")) return a.wait(0);
        return a.click(b).then(function () { return a.wait(300); });
      },
      doLabel: "EXCLUDE B5"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>COPY TABLE</kbd> pastes into Excel or Prism. <kbd>RESULTS CSV</kbd> and <kbd>EVERY WELL CSV</kbd> keep all the numbers. <kbd>DOT PLOT SVG</kbd> / <kbd>PNG</kbd> for figures, <kbd>COPY METHODS</kbd> for the paper, <kbd>SAVE RECORD (.json)</kbd> to open the analysis here again.</p>",
      tip: "Fill in <b>FOR THE REPORT</b> (cells, plasmids, kit) just below; it goes into the methods paragraph."
    }
  ],
  own: [
    "Export the plate from your luminometer with both reads (.txt, .csv or .xlsx).",
    "Press <b>CLEAR</b> at the top right, then drop the file into <b>1 · READINGS</b>. Check FIREFLY READ and RENILLA READ.",
    "Draw the plate map or pick a common layout; mark the mock wells; set the experiment of each well or plate.",
    "Name the groups and tick the control.",
    "Read the warnings, then the fold changes and p-values. Exclude only wells you know went wrong.",
    "<b>SAVE RECORD (.json)</b> to come back later, and <b>COPY METHODS</b> for the write-up."
  ],
  trouble: [
    ["My file wasn't read right.", "Open PASTE THE TWO READS and paste the Firefly and Renilla blocks from Excel. Then tell us (link under the drop box) and we'll add your reader's format."],
    ["The fold changes are upside down.", "FIREFLY READ and RENILLA READ are swapped. Pick the right read in each box."],
    ["No test, only fold changes.", "All wells are in one experiment. Repeat the transfection on other days and give each its experiment number. WELLS (NOT INDEPENDENT) shows p-values for a first look only."],
    ["Renilla changes with treatment.", "Compare the raw Firefly too. Use a control plasmid with a weaker or different promoter, or normalise to protein instead."],
    ["Renilla near background.", "Too little Renilla plasmid, few cells, or a failed transfection in that well. Exclude it if you know why, and use more control plasmid next time."],
    ["A p-value can't get below 0.05 with RANK-BASED.", "With 3 experiments a rank test simply can't. Use t / ANOVA ON LOG, or add experiments."]
  ]
});
