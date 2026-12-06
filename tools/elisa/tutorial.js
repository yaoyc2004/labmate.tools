/* Guided tour for 5.5 ELISA Standard Curve Analyzer. See assets/tour.js. */
LMTour.define({
  tool: "elisa",
  num: "5.5",
  title: "ELISA Standard Curve Analyzer",
  url: "https://labmate.tools/tools/elisa/",
  minutes: 5,
  mount: ".lm-head",
  intro: "<p>We'll take an IL-6 sandwich ELISA from the plate reader file to concentrations you can report, one box at a time: the layout, the standard curve, which samples are in range and which to run again.</p>",
  need: [
    "The export from your plate reader (.txt, .csv or .xlsx), or the 8 × 12 block of ODs in Excel.",
    "Your plate map: which wells hold the standards, the samples, any controls and blanks.",
    "The top standard concentration and the dilution step, and how much each sample was diluted."
  ],
  get: [
    "A weighted 4PL or 5PL standard curve with its quantification range (LLOQ – ULOQ).",
    "A concentration for every sample, already multiplied by its dilution, with a flag when it can't be trusted.",
    "A re-run list with the new dilution for each sample outside the range, plus figures, CSV and a methods paragraph."
  ],
  terms: [
    ["OD", "Optical density: the absorbance the reader measures in each well. More analyte → higher OD in a sandwich ELISA."],
    ["Reference wavelength", "A second read (often 570 or 630 nm) that catches scratches and smudges on the plate. It is subtracted well by well."],
    ["4PL / 5PL", "Four- or five-parameter logistic curve, the standard S-shaped fit for immunoassays. 5PL adds asymmetry and is used only if it is clearly better."],
    ["Weighting 1/Y²", "Gives low-OD standards as much say as high ones, so the low end of the curve is fitted well."],
    ["LLOQ / ULOQ", "Lower and upper limit of quantification: the lowest and highest standards that read back within 80–120% (75–125% at the ends)."],
    ["Back-calculation / recovery", "Reading each standard off the fitted curve and comparing it with its known value. 100% = the curve fits that standard perfectly."],
    ["CV %", "Coefficient of variation between replicate wells (SD ÷ mean). Above the cut-off (20% by default) the replicates disagree."],
    ["LOD", "Limit of detection: the mean of the zero standard + 3 SD. Below it you can't tell signal from background."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(900); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Bring in the plate reader file",
      body: "<p>Drop the export from your plate reader onto the box, or click it to choose the file. It reads BioTek Gen5, SoftMax Pro, Tecan, BMG MARS, SkanIt, EnVision, Bio-Rad iMark and any plain 8 × 12 block.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: a simulated human IL-6 ELISA, standards 500 → 7.8 pg/mL plus zero, in duplicate.</p>",
      why: "Reading the reader's own file, instead of retyping 96 numbers, avoids copy mistakes.",
      tip: "No file? Open <b>PASTE READINGS</b> just below and paste the 8 × 12 block from Excel.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(900); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#blockBox",
      title: "Check which reading is used",
      body: "<p>If the reader measured two wavelengths, pick the main one under <b>SIGNAL</b> (450 nm for TMB) and the reference under <b>SUBTRACT REFERENCE</b>.</p><p>The example has 450 and 630 nm, so 630 is taken off every well. The grey text says which file and reader it came from.</p>",
      why: "Subtracting the reference removes the plate's own optical faults (scratches, fingerprints, condensation)."
    },
    {
      el: "#brushSeg",
      title: "Pick what you are marking",
      body: "<p>Choose a brush, then tap wells on the plate below: <b>STANDARD</b>, <b>SAMPLE</b>, <b>CONTROL</b> (a sample of known concentration), <b>BLANK</b>. <b>EXCLUDE</b> leaves a bad well out; <b>ERASE</b> undoes.</p><p>Set <b>REPLICATES</b> and <b>DIRECTION</b> first: with 2 and ACROSS →, one tap marks a pair side by side.</p>"
    },
    {
      el: "#plate",
      title: "Tap the wells",
      body: "<p>Each tap marks the next standard or sample, with its replicates. The number under <b>NEXT ID</b> counts up for you.</p><p>In the example: standards STD1–STD8 in columns 1–2, samples S1–S38 in pairs, controls C1 and C2 in H9–H12. Colours match the key under the plate.</p>",
      tip: "A bubble or a well that dried out? Pick <b>EXCLUDE</b> and tap it. It stays visible but leaves the calculation."
    },
    {
      el: ".el-preset",
      title: "Or use a common layout",
      body: "<p>If your plate looks like one of these, pick it and press <kbd>APPLY</kbd>. It replaces the layout in one go.</p>",
      why: "Most kit plates use one of a handful of layouts; this saves a lot of tapping."
    },
    {
      el: ".el-groups",
      title: "Standard concentrations and sample dilutions",
      body: "<p><b>STANDARDS</b>: type the <b>TOP</b> concentration and the <b>FOLD</b>, tick <i>last one is 0</i> if the last standard is the zero, and press <kbd>FILL</kbd>. Check the unit.</p><p><b>SAMPLES</b>: give each a name and its dilution. <kbd>PASTE NAMES &amp; DILUTIONS</kbd> takes a list straight from Excel. <b>CONTROLS</b> get their expected value, for recovery.</p>",
      why: "Every result is read off the curve and then multiplied by the sample's own dilution. A wrong top standard or dilution shifts the result and nothing on the curve would look wrong."
    },
    {
      el: ".el-opts",
      title: "Choose the fit",
      body: "<p>Leave <b>MODEL</b> on AUTO: 4PL, and 5PL only if it is clearly better and well determined. <b>WEIGHTING</b> 1/Y² is usual. <b>ASSAY</b> AUTO tells sandwich from competitive by whether the signal rises or falls.</p><p><b>SUBTRACT</b>: what to take off as background. <b>QUANTIFICATION RANGE</b>: BY RECOVERY keeps only standards that read back well.</p>",
      why: "Without weighting, the high standards dominate and the low end of the curve, where many samples sit, is fitted poorly."
    },
    {
      el: ".el-fit",
      title: "Look at the curve",
      body: "<p>The standards (dots) and the fitted curve on a log axis, with the quantification range shaded. Next to it: the four parameters with their errors, R², the range and the LOD.</p><p>The example: <b>4PL</b>, R² 0.998, range <b>7.8 – 500 pg/mL</b> in the well. 5PL was tried and not trusted, and the box says why.</p>"
    },
    {
      el: ".el-stdres",
      title: "Check the standards read back",
      body: "<p>Each standard read back off the curve. <b>RECOVERY</b> should be 80–120% (75–125% at the ends), with low CV. The <b>RANGE</b> column marks the LLOQ and ULOQ.</p><p>In the example every standard recovers 98–102%.</p>",
      why: "If the standards themselves don't read back right, the samples won't either. This is the curve's own quality check."
    },
    {
      el: "#summary",
      title: "Read the summary",
      body: "<p>How many samples are in range, above, below, and how many have replicates that disagree. The example: 32 in range, 3 above, 5 below, 1 high CV.</p><p>The table under it gives each sample's concentration, already multiplied by its dilution. Grey numbers are outside the range: shown, but not for reporting.</p>"
    },
    {
      el: function () { var w = document.getElementById("work"); return w && /S5 ·/.test(w.textContent) ? w : document.querySelector('#smpRes tr[data-id="S5"]'); },
      title: "Open a sample to see the working",
      body: "<p>Tap a row in the results table. You get every step: the wells, the mean OD, the curve solved for concentration, times the dilution, and what to do next.</p><p>We opened <b>S5</b>: its mean OD 2.567 is above the top standard, so it reads &gt; 1000 pg/mL. Re-run it at 1:20 to land in the middle of the curve.</p>",
      do: function (a) {
        var w = document.getElementById("work");
        if (w && /S5 ·/.test(w.textContent)) return a.wait(0);   // already open; a click would close it
        return a.click('#smpRes tr[data-id="S5"]').then(function () { return a.wait(300); });
      },
      doLabel: "OPEN S5"
    },
    {
      el: "#rerunBox",
      title: "Take the re-run list to the bench",
      body: "<p>Every sample that needs another go, with the dilution to use: too concentrated (dilute more), too dilute (run less diluted or undiluted), or replicates that disagree. <kbd>COPY</kbd> puts the list on your clipboard.</p>",
      why: "Values outside the range are guesses from the flat ends of the curve. Re-running at a better dilution is the only way to a real number."
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>COPY TABLE</kbd> pastes into Excel or Prism. <kbd>CURVE SVG</kbd> / <kbd>PNG</kbd> for figures. <kbd>PRINT REPORT / PDF</kbd> for the notebook. <kbd>COPY METHODS</kbd> gives a methods paragraph. <kbd>SAVE RECORD (.json)</kbd> keeps the whole analysis so you can open it here again.</p>",
      tip: "Fill in the kit, lot and run date under the buttons; they go into the report and the methods paragraph."
    }
  ],
  own: [
    "Export the plate from your reader software (.txt, .csv or .xlsx).",
    "Press <b>CLEAR</b> at the top right, then drop the file into <b>1 · READINGS</b>.",
    "Mark the standards, samples, controls and blanks on the plate, or pick a common layout.",
    "Fill in the standard concentrations (TOP, FOLD, FILL) and each sample's name and dilution.",
    "Check that the standards read back at 80–120%, then read the summary and the sample table.",
    "Copy the re-run list, then <b>SAVE RECORD (.json)</b> and <b>COPY METHODS</b>."
  ],
  trouble: [
    ["My file wasn't read right.", "Open PASTE READINGS and paste the 8 × 12 block from Excel instead. Then use “Report the format” under the drop box and we'll add your reader."],
    ["5PL is “not trusted”.", "The extra asymmetry parameter can't be pinned down by your standards, so 4PL is used. That is normal for most kits."],
    ["The top or bottom standards fall out of the range.", "They didn't read back within 75–125%. The range shrinks to the standards that did; samples beyond it are flagged instead of reported."],
    ["Many samples are “below LLOQ”.", "Run them less diluted, or undiluted. If they are undiluted already, report them as below the LLOQ."],
    ["HIGH CV on a sample.", "Open the sample and look at its wells. Exclude a well only if you know it went wrong (bubble, pipetting, edge)."],
    ["The curve goes the wrong way.", "Check ASSAY: a competitive ELISA has signal falling as concentration rises. AUTO normally finds this by itself."]
  ]
});
