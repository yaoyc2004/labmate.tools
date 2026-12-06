/* Guided tour for 2.8 DNA & RNA Normalization. See assets/tour.js. */
LMTour.define({
  tool: "nucleic-acid-normalization",
  num: "2.8",
  title: "DNA &amp; RNA Normalization",
  url: "https://labmate.tools/tools/nucleic-acid-normalization/",
  minutes: 3,
  mount: ".lm-head",
  intro: "<p>We'll take eight RNA readings from a NanoDrop and set up 1 µg of each in 10 µL for reverse transcription: sample and water volumes, purity flags, and a sheet to print. Every step shows where to click and why it matters.</p>",
  need: [
    "Your NanoDrop or Qubit export (.csv, .txt or .xlsx), or a list of names and ng/µL.",
    "How much you want in each tube (an amount or a concentration) and the final volume.",
    "The smallest volume you are happy to pipette (0.5 µL by default)."
  ],
  get: [
    "Sample µL and water µL for every sample, with the total water to prepare.",
    "Flags for samples that are too dilute, need a pre-dilution, or look impure (260/280, 260/230).",
    "A pipetting sheet to print, Excel or CSV, a plate map, and worklists for a liquid handler."
  ],
  terms: [
    ["ng/µL", "The concentration the NanoDrop or Qubit reports."],
    ["260/280", "Purity against protein. About 1.8 is pure DNA, about 2.0 pure RNA; lower suggests protein or phenol."],
    ["260/230", "Purity against salts, guanidine, phenol and carbohydrate. Above ~2.0 is clean; low values often mean carry-over from the kit."],
    ["Too dilute", "Even with no water added, the sample can't give the amount you asked for in that volume."],
    ["Pre-dilution", "A sample so concentrated that its volume would be under your smallest pipetting volume is diluted first, then taken from."],
    ["NanoDrop vs Qubit", "NanoDrop measures absorbance (any nucleic acid, plus purity ratios). Qubit uses a dye specific to dsDNA or RNA: more accurate at low concentration, no purity."]
  ],
  prepare: function (a) {
    return a.click("#clear").then(function () { return a.set("#minv", "0.5"); }).then(function () { return a.wait(200); });
  },
  steps: [
    {
      el: "#drop",
      title: "Paste or open the readings",
      body: "<p>Paste the export from the NanoDrop or Qubit here, or drop the file on the box (<kbd>OPEN FILE…</kbd> works too). A plain list of name and ng/µL is fine.</p><p>For the tour we pressed the <kbd>NanoDrop RNA</kbd> example: eight RNA samples.</p>",
      why: "Pasting the instrument's own export keeps the names, concentrations and purity ratios together, with no retyping.",
      do: function (a) { return a.click('#exChips [data-ex="nd"]').then(function () { return a.wait(400); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#readInfo",
      title: "Check what was read",
      body: "<p>The instrument, the number of readings, and which column gave the name, the concentration and each purity ratio. The example: a NanoDrop One file with 8 readings, in ng/µL.</p>",
      why: "If a column was picked wrong, every volume below is wrong. One look here catches it."
    },
    {
      el: ".na-opts",
      title: "DNA or RNA, and repeat readings",
      body: "<p><b>SAMPLES ARE</b>: AS IN THE FILE uses the type the instrument recorded; set DNA or RNA if the file doesn't say. It decides which purity limits apply.</p><p>Tick <i>Average repeat readings</i> if you measured each sample more than once.</p>"
    },
    {
      el: ".na-presets",
      title: "Pick a common set-up",
      body: "<p>One tap fills the amount and the volume for common jobs: RT, RNA-seq or DNA library prep, sending samples for sequencing. We picked <b>RT · 1 µg · 10 µL</b>.</p>",
      tip: "These are typical inputs. Your kit's manual has the real range and the most template it takes.",
      do: function (a) { return a.click('#presets [data-p="rt1"]').then(function () { return a.wait(300); }); },
      doLabel: "PICK RT 1 µg"
    },
    {
      el: ".na-target",
      title: "Or set the target yourself",
      body: "<p><b>AMOUNT PER TUBE</b> (or switch to <b>CONCENTRATION</b> above it), the <b>FINAL VOLUME</b>, the <b>SMALLEST YOU PIPETTE</b> and what to <b>MAKE UP WITH</b> (nuclease-free water, low-EDTA TE or EB).</p>",
      why: "Volumes under ~0.5 µL are inaccurate on most pipettes. Below your limit, the page suggests a pre-dilution instead of a volume you can't pipette."
    },
    {
      el: "#summary",
      title: "Read the summary",
      body: "<p>How many samples are ready, how many need a pre-dilution, how many are too dilute, and how many have a purity flag. The example: 6 ready, 1 to pre-dilute, 1 too dilute, 3 with purity flags.</p>"
    },
    {
      el: "#maxBox",
      title: "When one sample is too dilute",
      body: "<p>If a sample can't reach the target, this box says the most every sample can give in your volume. Here KO 2 at 85.2 ng/µL limits the set to <b>800 ng</b>. <kbd>USE 800 ng FOR ALL</kbd> sets that for every tube.</p>",
      why: "For comparisons such as qPCR, every sample should go in at the same amount. Lowering all of them is usually better than one sample being short."
    },
    {
      el: "#tbl",
      title: "The pipetting sheet",
      body: "<p>For each sample: concentration, purity, <b>SAMPLE µL</b>, <b>WATER µL</b> and what the tube <b>GIVES</b>. Tick ✓ as you go. The last row adds up the water to prepare, with 10% spare.</p><p>KO 3 at 2650 ng/µL gets a <b>pre-dilution 1:4</b> first. KO 1 and Treated 1 have low 260/230, Treated 2 a low 260/280: each says what may be in the sample.</p>",
      tip: "Leave a sample out with × at the end of its row; it is listed under the table with ↺ to bring it back."
    },
    {
      el: ".na-layout",
      title: "Tubes or a plate",
      body: "<p>Choose <b>TUBES</b>, <b>96-WELL</b> or <b>384-WELL</b>. For a plate, set the fill order, the first well and whether to skip edge wells; a plate map appears under the table.</p>"
    },
    {
      el: "#limitsBox",
      title: "Purity limits",
      body: "<p>The green and amber cut-offs for 260/280 and 260/230, separately for DNA and RNA. Change them if your lab or kit uses other limits; <kbd>RESET TO DEFAULTS</kbd> puts them back.</p>"
    },
    {
      el: ".na-actions",
      title: "Print or export",
      body: "<p><kbd>PRINT SHEET</kbd> for the bench (add a title and your name above). <kbd>EXCEL</kbd>, <kbd>COPY TABLE</kbd> or <kbd>CSV</kbd> for your records. <b>LIQUID HANDLER</b> gives a worklist CSV or a Tecan .gwl with source and destination wells.</p>"
    }
  ],
  own: [
    "Export the readings from your NanoDrop or Qubit, or copy the table.",
    "Press <b>CLEAR</b> at the top right, then paste or drop the readings into <b>1 · CONCENTRATIONS</b>.",
    "Check what was read and whether the samples are DNA or RNA.",
    "Pick a common set-up, or type the amount, final volume and smallest volume you pipette.",
    "Deal with samples that are too dilute or flagged for purity.",
    "Print the sheet and tick off each tube."
  ],
  trouble: [
    ["The wrong column was used.", "Paste a plain list instead: name, ng/µL, and optionally 260/280 and 260/230."],
    ["A sample is TOO DILUTE.", "Use the lower amount offered for all samples, a larger final volume, or concentrate the sample."],
    ["Lots of pre-dilutions.", "Lower the smallest volume you pipette only if your pipette really is accurate there. Otherwise the pre-dilution is the safer way."],
    ["Low 260/230.", "Often guanidine or salt from the kit. Another wash or a clean-up column helps; many enzymes tolerate a little."],
    ["Low 260/280.", "Protein or phenol. Re-purify if the downstream step is sensitive (sequencing, long RT)."],
    ["Qubit and NanoDrop disagree.", "NanoDrop counts all nucleic acid, including RNA in a DNA prep and free nucleotides. Trust Qubit for the amount."]
  ]
});
