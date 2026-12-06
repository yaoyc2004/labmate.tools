/* Guided tour for 7.2 Flow Antibody Titration Calculator. See assets/tour.js. */
LMTour.define({
  tool: "antibody-titration",
  num: "7.2",
  title: "Flow Antibody Titration Calculator",
  url: "https://labmate.tools/tools/antibody-titration/",
  minutes: 4,
  mount: ".lm-head",
  intro: "<p>We'll titrate a CD4 PE antibody: plan an 8-tube dilution series with the pipetting steps, then paste the results from FlowJo and find the amount to use. Every step shows where to click and why it matters.</p>",
  need: [
    "The antibody's stock concentration (on the vial or datasheet) and the vendor's recommended amount per test.",
    "Your staining volume and how many cells go in each tube.",
    "After the run: for each tube, the median of the positive and negative populations and the robust SD (rSD) of the negative."
  ],
  get: [
    "A tube plan: amount, dilution and what to pipette into each tube, ready to print.",
    "The stain index of every tube, a chart, and the amount that separates best without wasting antibody.",
    "That amount saved to MY ANTIBODIES, where the Staining Cocktail page picks it up."
  ],
  terms: [
    ["Titration", "Staining the same cells with a series of antibody amounts to find the one that separates positive from negative best."],
    ["Per test", "The amount for one stain, usually 10⁶ cells in 100 µL. Check what your datasheet means by it."],
    ["Serial transfer", "Make the top tube, then carry part of it into the next tube, and so on. Quick, and errors carry down the series."],
    ["MFI / median", "The middle fluorescence of a gated population. Medians are less pulled by outliers than means."],
    ["rSD", "Robust standard deviation: the spread of the negative population, ignoring outliers."],
    ["Stain index", "(positive median − negative median) ÷ (2 × negative rSD). Higher = better separation."],
    ["Saturating vs separating", "More antibody can keep brightening the positives while raising the negatives too. The best amount is where separation peaks, not where the positives are brightest."]
  ],
  prepare: function (a) { return a.click("#clear").then(function () { return a.wait(300); }); },
  steps: [
    {
      el: function () { var s = document.getElementById("s1"); return s && s.nextElementSibling; },
      title: "Describe the antibody",
      body: "<p>Type the <b>TARGET</b> and <b>FLUOROCHROME</b> (clone and lot are optional, for your records). Then the <b>STOCK CONCENTRATION</b> from the vial and the <b>RECOMMENDED PER TEST</b> from the datasheet.</p><p>The example: CD4 PE, 0.2 mg/mL, 0.25 µg per test.</p>",
      why: "The series is built around the vendor's recommendation, which is often more than you need.",
      tip: "Datasheet says µL per test? Switch the unit to µL/test; the stock can then stay empty."
    },
    {
      el: function () { var e = document.getElementById("finalVol"); return e && e.closest(".rc-input"); },
      title: "Set up the series",
      body: "<p><b>STAINING VOLUME</b> and <b>CELLS ADDED</b>: the total in each tube and how much of that is cell suspension. <b>START AT</b> a multiple of the recommendation, <b>STEP</b> the dilution between tubes, <b>TUBES</b> how many.</p><p>The example: 100 µL with 50 µL cells, from 4× the recommendation down in 2-fold steps, 8 tubes. <b>SPARE</b> adds 10% so the last tube isn't short.</p>",
      why: "Starting above the recommendation and going well below it shows both where staining saturates and where it falls off."
    },
    {
      el: ".rc-row-actions",
      title: "Serial transfer or tube by tube",
      body: "<p><b>SERIAL TRANSFER</b>: one mix carried from tube to tube. <b>TUBE BY TUBE</b>: each tube gets its own amount of stock, with a pre-dilution when the volume would be too small to pipette.</p><p>Tick <i>Add an unstained tube</i> if you want one in the plan.</p>"
    },
    {
      el: "#ans",
      title: "Your tube plan",
      body: "<p>The range at a glance: 8 tubes from 1 µg down to 0.0078 µg per test, and what goes into each tube. <kbd>COPY PLAN</kbd>, <kbd>PRINT</kbd> or <kbd>CSV</kbd> to take it to the bench.</p>"
    },
    {
      el: "#tubes",
      title: "Each tube",
      body: "<p>For each tube: how many times the recommendation, the amount per test and the µL of stock, the dilution, and the final concentration. Tick the box at the start of a row as you finish that tube.</p>"
    },
    {
      el: "#steps",
      title: "The pipetting steps",
      body: "<p>Exactly what to pipette, in order: make tube 1, put buffer in the rest, carry the mix down the series changing tips, discard the extra from the last tube, then add the cells.</p>",
      why: "Every tube ends with the same volume, so the only thing that changes between tubes is the amount of antibody."
    },
    {
      el: "#paste",
      title: "After the run: paste the statistics",
      body: "<p>Gate the positive and negative populations in each tube, then export the <b>median</b> of both and the <b>robust SD</b> of the negative, one row per tube. Paste the table here, or open the .csv.</p><p>For the tour we pressed <kbd>LOAD AN EXAMPLE</kbd>: a FlowJo table for the 8 CD4 PE tubes.</p>",
      tip: "In FlowJo: Table Editor, add Median and Robust SD for the gated populations, then copy the table.",
      do: function (a) {
        var p = document.getElementById("paste");
        if (p && p.value.trim()) return a.wait(0);
        return a.click("#example").then(function () { return a.wait(500); });
      },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#colBox",
      title: "Check the columns",
      body: "<p>Which column holds the sample name, the positive median, the negative median and the negative SD. They are picked from the headers; change one if it is wrong.</p><p><b>INDEX</b> to the right: AUTO uses the stain index when an SD is there.</p>"
    },
    {
      el: function () { return document.getElementById("siRows").closest("table"); },
      title: "Stain index of each tube",
      body: "<p>The amount is read from each sample name (“1:160”) or taken in order from the series. Then both medians, the SD and the index.</p><p>The best tube is marked <b>BEST</b>. <b>BG ↑</b> marks tubes where the negative cells are getting brighter: too much antibody sticking where it shouldn't.</p>",
      tip: "An amount read wrong? Type over it in the table."
    },
    {
      el: "#chartBox",
      title: "The titration curve",
      body: "<p>Stain index against amount (log scale). The filled dot is the best; the ring is the lowest amount still within 90% of the best. <kbd>SVG</kbd>, <kbd>PNG</kbd> and <kbd>CSV</kbd> are under it.</p>",
      why: "Past the peak, more antibody only adds background. The curve shows where that starts."
    },
    {
      el: "#siAns",
      title: "The amount to use",
      body: "<p>The example: <b>0.125 µg per test</b>, 1:160 in 100 µL. It gives the highest index (124) and no lower amount comes within 90% of it.</p><p>Choose <b>LOWEST WITHIN 90%</b> or <b>BEST INDEX</b>, then <kbd>SAVE TO MY ANTIBODIES</kbd>.</p>",
      why: "The lowest amount that still separates well saves antibody and keeps background low."
    },
    {
      el: "#lib",
      title: "My antibodies",
      body: "<p>Every antibody you save, with its lot, stock and titre, kept in this browser. <kbd>LOAD</kbd> puts one back on the page, <kbd>EXPORT .JSON</kbd> backs the list up or moves it to another computer.</p><p><b>BUILD A COCKTAIL →</b> opens the Staining Cocktail page, which uses these titres.</p>"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right.",
    "Type the target, fluorochrome, stock concentration and the vendor's amount per test.",
    "Set the staining volume, cells, start, step and number of tubes. Print the tube plan.",
    "Stain and acquire. Export the positive and negative medians and the negative rSD for each tube.",
    "Paste the table into <b>3 · STAIN INDEX</b> and check the columns and amounts.",
    "Save the amount to <b>MY ANTIBODIES</b>."
  ],
  trouble: [
    ["The columns were picked wrong.", "Choose each one by hand in the boxes above the table. Headers with “Median” and “Robust SD” are found more reliably."],
    ["Amounts are wrong or missing.", "Name the files with the dilution (“CD4 PE 1:160”), or type the amount in the table."],
    ["No clear peak in the stain index.", "Your series may not reach far enough. Start higher, or go lower, so the curve rises and falls inside it."],
    ["BG ↑ on the top tubes.", "Too much antibody gives non-specific binding. Stay below those amounts."],
    ["Only a few positive cells.", "With a dim or rare population, the positive median is noisy. Gate generously and stain more cells."],
    ["Different cell number or volume next time.", "The best amount is per cells and volume. Re-titrate, or keep the same concentration in µg/mL."]
  ]
});
