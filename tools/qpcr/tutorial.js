/* Guided tour for 2.5 qPCR Relative Quantification. See assets/tour.js. */
LMTour.define({
  tool: "qpcr",
  num: "2.5",
  title: "qPCR Relative Quantification, Standard Curve & Melt Curve",
  url: "https://labmate.tools/tools/qpcr/",
  minutes: 9,
  mount: ".lm-head",
  intro: "<p>We'll take a QuantStudio run from the export file to fold changes with error bars, one box at a time: groups and genes, the quality checks, and the result. Then we open the <b>STANDARD CURVE</b> tab to measure a primer efficiency and read copy numbers, and the <b>MELT CURVE</b> tab to check that each primer pair made one product. Every step shows where to click and why it matters.</p>",
  need: [
    "The results export from your qPCR software (.txt, .csv, .xlsx or RDML), or a table of sample, gene and Cq.",
    "Sample names that say the group, such as Ctrl_1, Ctrl_2, KO_1.",
    "Which genes are references (GAPDH, ACTB…) and, if you have them, measured primer efficiencies or standard-curve wells."
  ],
  get: [
    "Fold change for every gene and group against the control group, with SEM, SD or 95% CI and p-values.",
    "Checks on replicate wells, primer efficiency, reference-gene stability and no-template controls.",
    "From a dilution series: slope, efficiency with its 95% CI, R², the linear range, LOD and copy numbers for your samples.",
    "From the melt data: Tm per well and gene, and flags for double peaks, primer dimers, Tm shifts and peaks in the NTCs.",
    "The working for every sample, a chart, CSV and a methods paragraph."
  ],
  terms: [
    ["Cq (Ct)", "The cycle at which a well's signal crosses the threshold. 1 cycle earlier ≈ twice as much template."],
    ["Reference gene", "A gene expected not to change between groups (GAPDH, ACTB…). Every sample is normalised to it."],
    ["2^−ΔΔCq", "The Livak method: assumes every primer pair doubles each cycle (100% efficiency)."],
    ["Efficiency (E)", "How much product grows per cycle: E = 2 is 100%. Measured from a standard curve; 90–110% is normal. With measured E the Pfaffl method is used."],
    ["Technical vs biological replicate", "Technical = the same cDNA in several wells. Biological = separate animals, wells of cells or patients. Only biological replicates count as n."],
    ["NRQ", "Normalised relative quantity: a sample's target level divided by its reference level, relative to the calibrator."],
    ["geNorm M", "How stable the reference genes are against each other. Below 0.5 is stable in similar samples."],
    ["NTC", "No-template control: water instead of cDNA. It should not amplify, or only very late."],
    ["Standard curve", "Cq of a dilution series plotted against log₁₀ of the amount. The slope gives the efficiency: −3.32 is 100%."],
    ["Melt curve / Tm", "After the run the product is heated slowly; it falls apart at its melting temperature (Tm) and the SYBR signal drops. −dF/dT turns that drop into a peak: one product, one peak."],
    ["Linear range / LOD", "The run of dilutions that sits on the straight line, and the lowest amount that still amplifies in (almost) every well."]
  ],
  prepare: function (a) { return a.click("#tabRel").then(function () { return a.click("#example"); }).then(function () { return a.wait(900); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Bring in the qPCR export",
      body: "<p>Drop the results file from your qPCR software onto the box, or click it to choose. Bio-Rad CFX, QuantStudio, 7500, StepOne, LightCycler, Rotor-Gene, RDML and any table with sample, gene and Cq columns are read. Several files (one per plate or per gene) can go in together.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: LPS-stimulated macrophages, IL6 and MYC against GAPDH and ACTB.</p>",
      why: "Reading the software's own export keeps the well, sample, gene and Cq together, so nothing is mixed up by hand.",
      tip: "Only have numbers in Excel? Open <b>PASTE A TABLE</b> under the box and paste three columns: sample, gene, Cq.",
      do: function (a) { return a.click("#tabRel").then(function () { return a.click("#example"); }).then(function () { return a.wait(900); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#files",
      title: "Check what was read",
      body: "<p>For each file: the instrument it came from, and how many wells, samples, genes, standards and NTCs were found. The example: 86 wells, 6 samples, 4 genes, 10 standard wells, 4 NTC/NRT wells.</p>",
      why: "If these counts don't match your plate, a column was read wrong. Better to see it here than in the fold change."
    },
    {
      el: ".qp-samples",
      title: "Samples and their groups",
      body: "<p>Each sample is a <b>biological replicate</b>. The group is read from the name: <i>Ctrl_1, Ctrl_2, Ctrl_3</i> → <b>Ctrl</b>; <i>LPS_1…3</i> → <b>LPS</b>. Type over a group if it was guessed wrong. Untick <b>USE</b> to leave a sample out.</p>",
      why: "Samples in the same group are averaged, and n is the number of samples, not wells."
    },
    {
      el: ".qp-targets",
      title: "Genes: role and efficiency",
      body: "<p>Common reference genes are marked as <b>Reference gene</b> for you (GAPDH and ACTB here); the rest are targets. With two or more references, their geometric mean is used.</p><p><b>EFFICIENCY</b>: 100% is the classic 2<sup>−ΔΔCq</sup>. If the file has a dilution series, choose <i>From standard curve</i>: the example's IL6 primers run at 96.3%.</p>",
      why: "A primer pair at 90% instead of 100% makes a 10-cycle difference look about 2× bigger than it is. Measured efficiencies remove that error."
    },
    {
      el: ".qp-opts",
      title: "Control group and flags",
      body: "<p><b>CONTROL GROUP</b>: the group everything is compared with (fold change 1). <b>CALIBRATOR</b>: leave on the control group's mean unless you have a reason.</p><p><b>FLAG SD ABOVE</b> marks technical replicates that disagree (0.3 cycles is a common limit); <b>LATE Cq ABOVE</b> (35 by default) marks wells that came up too late to trust.</p>"
    },
    {
      el: "#plates",
      title: "Look at the plate",
      body: "<p>Every well with its Cq, coloured by gene. Flagged wells stand out. Tap a well to leave it out, tap again to bring it back.</p>",
      tip: "Leave a well out only if you know it went wrong (bubble, evaporation, a pipetting slip), not because its number looks odd."
    },
    {
      el: ".qp-reps",
      title: "Check the technical replicates",
      body: "<p>One row per sample and gene: the Cq of each well, the mean and SD. <b>CHECK</b> says ✓ or why the set is flagged. Tick <i>only sets with a flag</i> to see just the problems.</p><p>In the example every set agrees to within 0.11 cycles.</p>",
      why: "Replicate wells that disagree by more than ~0.3 cycles usually mean a pipetting error, and the mean is then unreliable."
    },
    {
      el: ".qp-qc3",
      title: "Efficiency, references and NTCs",
      body: "<p><b>STANDARD CURVES</b>: slope, efficiency and R² from the dilution series (IL6: slope −3.42, 96.3%, R² 0.9998). <b>REFERENCE GENES</b>: geNorm M and whether the reference level shifts between groups. <b>NO-TEMPLATE CONTROLS</b>: should not amplify.</p><p>The example's IL6 NTC comes up at Cq 37.9, more than 10 cycles after the samples: flagged, but too late to matter.</p>",
      why: "A reference gene that changes with treatment, or an NTC close to your samples, makes every fold change wrong."
    },
    {
      el: "#chart",
      title: "Read the fold changes",
      body: "<p>Fold change of each gene in each group against the control (= 1), on a log₂ axis so up and down look the same size. Choose <b>ERROR BARS</b> (SEM, SD or 95% CI) and turn <b>p-values</b> on or off above the chart.</p><p>The example: IL6 goes up <b>4.9×</b> with LPS; MYC goes down to <b>0.57×</b>.</p>"
    },
    {
      el: ".qp-res",
      title: "The numbers behind the chart",
      body: "<p>For every gene and group: n, the fold change, its error and the log₂ value. The p-value is a Welch t-test against the control, corrected for the number of comparisons (Holm).</p><p>MYC's fall has p = 0.07 with n = 3: a trend, not yet a result.</p>",
      why: "Fold change is the geometric mean of the biological replicates, so a 2× rise and a 2× fall carry the same weight."
    },
    {
      el: function () {
        var w = document.getElementById("work");
        if (w && /LPS_1 · IL6/.test(w.textContent)) return w;
        return Array.prototype.filter.call(document.querySelectorAll("#perRows tr"), function (r) { return /LPS_1/.test(r.textContent) && /IL6/.test(r.textContent); })[0] || document.querySelector(".qp-pert");
      },
      title: "See the working for one sample",
      body: "<p>Under <b>EACH BIOLOGICAL REPLICATE</b>, tap a row. The working shows each gene's Cq against the calibrator, the normalisation factor from the references, and how that becomes the sample's NRQ.</p><p>We opened <b>LPS_1 · IL6</b>.</p>",
      do: function (a) {
        var w = document.getElementById("work");
        if (w && /LPS_1 · IL6/.test(w.textContent)) return a.wait(0);
        var row = Array.prototype.filter.call(document.querySelectorAll("#perRows tr"), function (r) { return /LPS_1/.test(r.textContent) && /IL6/.test(r.textContent); })[0];
        return a.click(row).then(function () { return a.wait(300); });
      },
      doLabel: "OPEN LPS_1 · IL6"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>COPY TABLE</kbd> pastes into Excel or Prism. <kbd>CHART PNG</kbd> / <kbd>SVG</kbd> for figures. <kbd>COPY METHODS</kbd> gives a methods paragraph that says which method and efficiencies were used. <kbd>SAVE RECORD (.json)</kbd> keeps the whole analysis so you can open it here again.</p>"
    },
    {
      el: "#tabCur",
      title: "Measure efficiency: STANDARD CURVE",
      body: "<p>The second tab works on the same file. It turns a dilution series into a primer efficiency, a linear range and an LOD, and reads sample amounts off the curve.</p><p>No dilution series in your run? Paste one under <b>PASTE A DILUTION SERIES</b>: a quantity, then the Cq of each well.</p>",
      do: function (a) { return a.click("#tabCur").then(function () { return a.wait(400); }); },
      doLabel: "OPEN STANDARD CURVE"
    },
    {
      el: ".qp-ser",
      title: "Which wells are the standards",
      body: "<p>The example's IL6 standards came in with their quantities from the file: five 10-fold levels, 10⁵ down to 10 copies, in duplicate. Untick a row to leave it out, or tick another sample and type its amount.</p>",
      tip: "Sample names like 1e6, 10^5 or 1:100 are read as quantities. With Std1…Std7, tick them and use <b>FILL</b>: top amount and dilution factor.",
      why: "The efficiency depends only on the spacing of the dilutions, so one wrong quantity bends the whole slope."
    },
    {
      el: "#curStats",
      title: "Efficiency, R², range and LOD",
      body: "<p>IL6: slope −3.415, efficiency <b>96.3%</b> (95% CI 94.8–97.7%), R² 0.9998. All five levels sit on the line, so the linear range is 10 to 10⁵ copies, and the LOD is at or below the lowest standard.</p>",
      why: "90–110% with R² ≥ 0.98 is the usual bar. A value outside it changes every fold change computed with this primer pair."
    },
    {
      el: ".qp-lev",
      title: "Each dilution level",
      body: "<p>Mean Cq, SD and how far each level sits off the line. Levels that come up late at the top (inhibition), flatten at the bottom (plateau) or don't amplify in every well are left out of the range, with the reason in <b>USED</b>. Tap a Cq to drop one bad well; set the range by hand above the table if you disagree.</p>"
    },
    {
      el: "#useEff",
      title: "Send the efficiency to the fold changes",
      body: "<p>Here IL6 already uses this curve in <b>RELATIVE QUANTIFICATION</b> (the Pfaffl calculation). For a gene that doesn't, the button reads <kbd>USE … IN RELATIVE QUANTIFICATION</kbd>.</p>"
    },
    {
      el: ".qp-abs",
      title: "Copies in your samples",
      body: "<p>Every IL6 sample well is read off the curve: copies per reaction, and per µL of sample from the template volume and any dilution you set above the table. Samples above or below the linear range, or below the LOD, are flagged instead of quietly extrapolated.</p><p>For standards weighed in ng, choose the unit and the length of the molecule in step 2 and copies are worked out for you.</p>"
    },
    {
      el: "#tabMelt",
      title: "Check specificity: MELT CURVE",
      body: "<p>The third tab reads the melt data of a SYBR run: raw fluorescence or −dF/dT from CFX, QuantStudio, 7500, StepOne, LightCycler, Rotor-Gene, AriaMx or any table of temperature × wells. If the melt file has no sample names, open the results file of the same run with it.</p><p>We load its example: a CFX run with GAPDH, ACTB, IL6 and MYC, two NTCs per gene.</p>",
      do: function (a) { return a.click("#tabMelt").then(function () { return a.click("#mcExample"); }).then(function () { return a.wait(900); }); },
      doLabel: "OPEN MELT CURVE"
    },
    {
      el: "#mcChart",
      title: "One peak per product",
      body: "<p>Each line is one well's −dF/dT. A clean assay gives one sharp peak at the same temperature in every well; the dashed line is the gene's Tm, the shaded band the primer-dimer zone. NTCs are dashed.</p><p>IL6: the product melts at 81.2 °C, and the control wells, which have little IL6, also show a peak near 75 °C — primer dimer.</p>",
      why: "With SYBR Green every double-stranded product gives signal, so a Cq is only as specific as its melt curve."
    },
    {
      el: ".mc-genes-t",
      title: "A verdict per gene",
      body: "<p>The Tm of each gene, its spread, the NTCs and a verdict. In the example GAPDH is a single specific product; ACTB has its product in one NTC (contamination or genomic DNA); MYC has a well with a second peak and one replicate that melts 1.2 °C high.</p>",
      tip: "Paste the amplicon sequence in the last column to compare the Tm with a rough prediction."
    },
    {
      el: ".mc-wells",
      title: "Each well and its flags",
      body: "<p>Tm, other peaks with their size against the main peak, and the flags: <b>DOUBLE PEAK</b>, <b>PRIMER DIMER</b>, <b>Tm SHIFT</b>, <b>REPLICATES DIFFER</b>, <b>PRODUCT IN NTC</b>. Tap a row to draw that well in black with its peaks marked. Fix a gene or a well type here if the file had it wrong; untick a well to leave it out.</p>",
      tip: "Thresholds are under JUDGEMENT THRESHOLDS below the table. Export with CSV, CHART PNG / SVG and COPY METHODS."
    }
  ],
  own: [
    "Export the results table from your qPCR software (or RDML).",
    "Press <b>CLEAR</b> at the top right, then drop the file into <b>1 · LOAD</b>.",
    "Check each sample's group, mark the reference genes and set the efficiencies.",
    "Choose the control group.",
    "Go through <b>3 · CHECK</b>: replicates, efficiency, reference stability, NTCs.",
    "Read the fold changes, then <b>SAVE RECORD (.json)</b> and <b>COPY METHODS</b>.",
    "For efficiency or copy numbers, open <b>STANDARD CURVE</b>, check the standards and their quantities, and read the curve and the samples.",
    "For specificity, open <b>MELT CURVE</b>, drop the melt export (with the results file if it has no sample names) and go through the flagged genes and wells."
  ],
  trouble: [
    ["My file wasn't read right.", "Export the results table (not the amplification data). Or paste three columns, sample, gene and Cq, into PASTE A TABLE."],
    ["The groups are wrong.", "Type the right group next to each sample. Names like Ctrl_1, KO-2 or “LPS 3” are split for you."],
    ["Efficiency is outside 90–110%.", "Check the standard curve for an outlier dilution or inhibition in the most concentrated point. Remake the primers if it stays off."],
    ["The reference level differs between groups.", "Your treatment may change the reference gene. Add a second reference, or pick one that doesn't move."],
    ["A sample's replicates disagree.", "Look at the wells on the plate. Leave one out only if you know it went wrong; otherwise repeat the sample."],
    ["Efficiency is above 110%.", "The top standards usually come up late (inhibition). Check that they are left out of the linear range, or start the series one dilution lower."],
    ["The standard curve has no quantities.", "Tick the standards in step 2 of STANDARD CURVE and type the amounts, or FILL them from the top amount and the dilution factor."],
    ["The NTC amplifies.", "Within ~5 cycles of your samples it is contamination or primer-dimer: check it in the MELT CURVE tab and remake the mix."],
    ["My melt file isn't read.", "Export the melt data itself (temperature and fluorescence or derivative per well), not the run file. Or paste temperature + one column per well into PASTE MELT DATA, and tell us the instrument through the contact form."],
    ["All wells show as one gene.", "The melt export has no gene names. Open the Cq results file of the same run with it, or type the gene for each well in the well table."]
  ]
});
