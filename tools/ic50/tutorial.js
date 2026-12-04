/* Guided tour + PDF guide for 5.7 Dose-Response & IC50 Analyzer. See assets/tour.js. */
LMTour.define({
  tool: "ic50",
  num: "5.7",
  title: "Dose-Response &amp; IC50 Analyzer",
  url: "https://labmate.tools/tools/ic50/",
  minutes: 5,
  pdf: "ic50-tutorial.pdf",
  mount: ".lm-head",
  intro: "<p>We'll take a real-looking CCK-8 viability experiment from the plate reader file all the way to an IC50 you can trust, one box at a time. Every step shows where to click and why it matters.</p>",
  need: [
    "The export from your plate reader (.txt, .csv or .xlsx), or the 8 × 12 block of numbers in Excel.",
    "Your plate map: which wells hold which compound, the vehicle (DMSO) wells and the medium-only blank wells.",
    "Each compound's highest concentration and the dilution step (for example 30 µM, 3-fold)."
  ],
  get: [
    "An IC50 with its 95% confidence interval for every compound, on every plate.",
    "A plain verdict on whether each IC50 can be trusted, and why.",
    "The concentration range to use next time, plus figures, CSV and a methods paragraph."
  ],
  terms: [
    ["IC50", "The concentration that brings the response halfway down. Lower IC50 = more potent."],
    ["Vehicle", "Cells treated with the drug's solvent only (e.g. 0.1% DMSO). This is 100% viability."],
    ["Blank", "Medium with no cells. Its signal is background, subtracted from every well; it is 0%."],
    ["Kill control", "Cells given something that kills them all. If you have it, it is a better 0% than the blank."],
    ["4PL", "Four-parameter logistic curve: Top, Bottom, IC50 and Hill slope. The standard sigmoid fit."],
    ["Hill slope", "How steep the drop is. Around −1 is typical; very shallow or very steep curves are flagged."],
    ["Relative vs absolute IC50", "Relative = halfway between the fitted top and bottom. Absolute = where the curve crosses 50% of vehicle. Same when the curve goes from 100% to 0%."],
    ["95% CI", "The range the true IC50 probably lies in. Wider than 10-fold means the IC50 is not pinned down."],
    ["Z′ (Z-prime)", "Plate quality from the vehicle and 0% wells. 0.5 or more is a good assay window."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(700); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Bring in the plate reader file",
      body: "<p>Drop the export from your plate reader onto the box, or click it to choose the file. It reads BioTek Gen5, SoftMax Pro, Tecan, BMG MARS, SkanIt, EnVision, Bio-Rad and any plain 8 × 12 block.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: two plates of a CCK-8 assay with three compounds.</p>",
      why: "Reading the reader's own file, instead of retyping numbers, avoids copy mistakes.",
      tip: "No file? Open <b>PASTE PLATE READINGS</b> below and paste the block from Excel. Already have % of control? Use <b>OR PASTE A TABLE</b>.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(700); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#plateTabs",
      title: "One tab per plate",
      body: "<p>Each plate in the file gets its own tab. The example has <b>Plate 1</b> and <b>Plate 2</b>: the same experiment run on two different days. Click a tab to see that plate.</p>",
      why: "Each plate is scaled to its own vehicle and blank, so a plate that reads brighter overall doesn't shift the IC50."
    },
    {
      el: "#blockBox",
      title: "Check which reading is used",
      body: "<p>If the reader measured more than one wavelength, <b>SIGNAL</b> and <b>SUBTRACT REFERENCE</b> appear here: pick the main read and, for MTT or CCK-8, the reference wavelength (e.g. 630 nm). If the file holds several blocks, say whether they are <b>SEPARATE PLATES</b> or <b>READS OF ONE PLATE</b>.</p><p>The grey text says what was read: <i>example-cck8.txt, Plate 1, read at 450 nm</i>.</p>"
    },
    {
      el: "#brushSeg",
      title: "Pick what you are marking",
      body: "<p>Choose a brush, then tap wells on the plate below:</p><ul><li><b>COMPOUND SERIES</b>: a whole dilution series in one tap</li><li><b>VEHICLE 100%</b>: cells with solvent only</li><li><b>BLANK</b>: medium, no cells</li><li><b>KILL CONTROL 0%</b>: optional, all cells dead</li><li><b>EXCLUDE</b>: leave out a bad well</li></ul>",
      why: "The vehicle sets 100% and the blank (or kill control) sets 0%. Without them there is nothing to turn readings into % viability."
    },
    {
      el: "#seriesTools",
      title: "Describe the dilution series",
      body: "<p><b>COMPOUND</b>: which compound you're painting. <b>DOSES</b>: how many concentrations. <b>REPLICATES</b>: wells per dose, side by side. <b>HIGH → LOW</b>: which way the series runs on the plate.</p><p>The example: 10 doses, in triplicate, highest dose on the left (→).</p>"
    },
    {
      el: "#plate",
      title: "Tap the highest-dose well",
      body: "<p>With <b>COMPOUND SERIES</b> selected, tap the well with the highest concentration. The rest of the series and its replicates fill in by themselves.</p><p>In the example: rows A–C Doxorubicin, D–F Cmpd-17, G–H Cmpd-22; column 11 vehicle; column 12 blank. Colours match the key under the plate.</p>",
      tip: "A bubble or an edge well that dried out? Pick <b>EXCLUDE</b> and tap it. <b>ERASE</b> undoes."
    },
    {
      el: ".el-preset",
      title: "Or use a common layout",
      body: "<p>If your plate looks like one of these, choose it and press <kbd>APPLY TO THIS PLATE</kbd>. Then <kbd>COPY THIS LAYOUT TO ALL PLATES</kbd> so every run uses the same map.</p>",
      why: "Most 96-well viability plates use one of a handful of layouts; this saves a lot of tapping."
    },
    {
      el: ".ic-cpd-t",
      title: "Name each compound and its concentrations",
      body: "<p>For each compound type the <b>NAME</b>, the <b>TOP</b> concentration and the <b>FOLD</b> between doses. The <b>DOSES</b> column shows what that works out to, high → low: check it against your dilution sheet. The unit (µM here) is set just above the table.</p>",
      why: "The IC50 comes out in this unit. A wrong top or fold shifts every IC50 by the same factor, and nothing on the curve would look wrong.",
      tip: "Doses not evenly spaced? Type the list into the DOSES cell, e.g. 50, 20, 10, 5, 1."
    },
    {
      el: ".el-opts",
      title: "Normalise and choose the fit",
      body: "<p><b>RESPONSE</b>: % OF VEHICLE for viability. <b>0% REFERENCE</b>: <i>auto</i> uses a kill control if you marked one, otherwise the blank. <b>TOP</b>, <b>BOTTOM</b>, <b>HILL SLOPE</b>: leave on FIT unless you have a reason. <b>REFERENCE COMPOUND</b>: the others get a fold difference from it.</p>",
      why: "Fixing Bottom = 0 is right only if the drug kills every cell and your top dose just didn't get there. For a drug that only slows growth it gives a wrong IC50."
    },
    {
      el: ".ic-qc",
      title: "Check plate quality first",
      body: "<p>One line per plate. Look for <b>Z′ of 0.5 or more</b>, vehicle CV under 15% and S/B above 3. Both example plates are fine (Z′ 0.90 and 0.91), so CHECK says OK.</p>",
      why: "If a plate fails here, every IC50 from it is suspect, however nice the curve looks."
    },
    {
      el: "#chart",
      title: "Look at the curves",
      body: "<p>All compounds on one chart: the mean ± SD at each dose and the fitted curve. The dashed line is 50%.</p><p>A curve you can trust has a flat top, a clear drop through the middle, and a flat bottom.</p>"
    },
    {
      el: ".ic-res",
      title: "Read the verdict for each compound",
      body: "<p>Read <b>VERDICT</b> first: RELIABLE, USE WITH CAUTION, NOT RELIABLE or INACTIVE, with the reason under it. Then the IC50 and its 95% CI.</p><p>Example: Doxorubicin is <b>RELIABLE</b> (≈ 0.14 µM). Cmpd-17 is <b>NOT RELIABLE</b>: no bottom plateau, and its 95% CI spans more than 10-fold. Cmpd-22 is <b>INACTIVE</b> (IC50 above 30 µM).</p>",
      why: "Software always returns a number. The verdict tells you whether that number means anything."
    },
    {
      el: "#detail",
      title: "Open a compound to see why",
      body: "<p>Click a row in the table to open that compound: its own curve, every well, and each flag with what to do about it. Click a dot on its chart to leave out or bring back that well.</p><p>We opened <b>Cmpd-17</b>: its curve is still falling at the top dose (30 µM), so the bottom of the curve, and with it the IC50, is partly a guess.</p>",
      do: function (a) {
        var d = document.getElementById("detail");
        if (d && d.getClientRects().length && /Cmpd-17/.test(d.textContent)) return a.wait(0);   // already open; a click would close it
        var row = Array.prototype.filter.call(document.querySelectorAll("#resRows tr[data-id]"), function (r) { return /Cmpd-17/.test(r.textContent); })[0];
        return a.click(row).then(function () { return a.wait(300); });
      },
      doLabel: "OPEN CMPD-17"
    },
    {
      el: "#nextBox",
      title: "Plan the next run",
      body: "<p>For every compound that needs it, the concentration range to use next time. For Cmpd-17: start at 300 µM so the curve reaches its bottom. <kbd>COPY</kbd> puts the list on your clipboard.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Save, export and write it up",
      body: "<p><kbd>COPY TABLE</kbd> pastes into Excel or Prism. <kbd>CURVES SVG</kbd> / <kbd>PNG</kbd> for figures. <kbd>PRINT REPORT / PDF</kbd> for the notebook. <kbd>COPY METHODS</kbd> gives a methods paragraph. <kbd>SAVE RECORD (.json)</kbd> keeps the whole analysis so you can open it here again.</p>",
      tip: "Fill in <b>FOR THE REPORT</b> (cell line, treatment time…) just below; it goes into the methods paragraph and the report."
    }
  ],
  own: [
    "Export the plate from your reader software (.txt, .csv or .xlsx).",
    "Press <b>CLEAR</b> at the top right, then drop the file into <b>1 · READINGS</b>.",
    "Paint each compound series, the vehicle and the blank on Plate 1, or pick a common layout. Then <b>COPY THIS LAYOUT TO ALL PLATES</b>.",
    "Type each compound's name, top concentration and fold.",
    "Check <b>PLATE QC</b>, then the <b>VERDICT</b> column. Open every compound that is flagged.",
    "<b>SAVE RECORD (.json)</b> to come back later, and <b>COPY METHODS</b> for the write-up."
  ],
  trouble: [
    ["My file wasn't read right.", "Open PASTE PLATE READINGS and paste the 8 × 12 block from Excel instead. Then tell us (link under the drop box) and we'll add your reader's format."],
    ["NOT RELIABLE: no bottom plateau.", "The drug never finished killing the cells. Use the range in NEXT RUN. Fix Bottom = 0 only if you know the drug kills every cell at high doses."],
    ["CI too wide.", "Too few doses on the steep part of the curve, or noisy replicates. Use narrower steps (2-fold) around the IC50 next time."],
    ["REPLICATES DISAGREE.", "Open the compound and look at its wells. Exclude a well only if you know it went wrong (bubble, pipetting, edge)."],
    ["Z′ below 0.5.", "The vehicle and 0% wells overlap too much. Check cell seeding, incubation time and the blank wells before trusting this plate."],
    ["INACTIVE.", "The compound never inhibited more than 30%. Report IC50 > your top concentration, or test higher if solubility allows."]
  ]
});
