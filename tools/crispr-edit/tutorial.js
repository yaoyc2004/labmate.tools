/* Guided tour + PDF guide for 11.2 CRISPR Edit Analyzer. See assets/tour.js. */
LMTour.define({
  tool: "crispr-edit",
  num: "11.2",
  title: "CRISPR Edit Analyzer",
  url: "https://labmate.tools/tools/crispr-edit/",
  minutes: 4,
  pdf: "crispr-edit-tutorial.pdf",
  mount: ".lm-head",
  intro: "<p>We'll measure the editing efficiency of a cell pool, then genotype five single-cell clones made with the same guide. Every step shows where to click and why it matters.</p>",
  need: [
    "The Sanger trace (.ab1) of unedited control cells, amplified and sequenced with the same primers as the edited samples.",
    "The .ab1 trace of each edited sample: an edited pool, or every clone from the plate.",
    "The guide sequence (the 20 bases before the PAM), and the donor sequence if you made a knock-in."
  ],
  get: [
    "Editing efficiency (indel %), KO score, frameshift and in-frame shares, and R² for each sample.",
    "Every indel with its share and its sequence around the cut.",
    "For clones: homozygous, compound heterozygous, heterozygous, wild type or not clonal, for the whole plate in one table.",
    "An indel spectrum and both chromatograms around the cut as a figure, a CSV and a methods paragraph."
  ],
  terms: [
    ["Control trace", "Sanger trace of the same PCR product from cells that were not edited. The tool uses it as the reference for what each allele should look like."],
    ["Protospacer / guide", "The 20 bases of the target that the guide RNA matches, written 5′→3′ without the PAM."],
    ["PAM", "The short motif next to the target that the nuclease needs: NGG for SpCas9, TTTV (5′ of the target) for Cas12a."],
    ["Cut site", "Where the nuclease breaks the DNA: 3 bases before the PAM for SpCas9. Indels start there."],
    ["Indel %", "Share of alleles with an insertion or deletion (100 − wild type − HDR)."],
    ["KO score", "Share of alleles likely to knock the protein out: frameshifts plus in-frame indels of 21 bp or more."],
    ["R²", "How much of the edited trace the alleles explain (1 = all). Below 0.9 the result is flagged."],
    ["Discordance", "At each base, the share of the signal that is not the control's base. It jumps after the cut when the sample is edited."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(1500); }); },
  steps: [
    {
      el: "#ctrlDrop",
      title: "Open the control trace",
      body: "<p>Drop the .ab1 of the unedited cells here. It must be the same PCR product, read with the same primer, as the edited samples.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: simulated traces of one guide, a pool and five clones.</p>",
      why: "Each candidate allele is built from the control's own peaks, so the control sets what a clean trace of this amplicon looks like.",
      tip: "Sequence from a primer 150–300 bases before the cut: the trace needs about 50 clean bases before the cut and 150 readable ones after.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(1500); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: ".cr-guide",
      title: "Type the guide and pick the nuclease",
      body: "<p>Paste the 20 bases of the protospacer, without the PAM. The tool finds it on either strand of the control and shows the PAM and where the cut falls (the | in the sequence).</p><p>Here: <b>GACCTTCGTCAGCAAGCTGA</b>, PAM TGG, SpCas9.</p>",
      why: "The cut site anchors everything: the alignment stops before it and the indels are placed at it.",
      tip: "Two guides for a deletion? Put the second on its own line: the piece between the cuts is modelled too."
    },
    {
      el: "#edDrop",
      title: "Drop the edited traces",
      body: "<p>Drop one edited pool, or every clone from the plate at once. Each trace is analysed against the same control.</p>"
    },
    {
      el: ".cr-res",
      title: "Read the table",
      body: "<p>One row per sample: <b>INDEL %</b>, <b>KO SCORE</b> and <b>R²</b>, with the main alleles.</p><p>The example pool: about 80% edited, all of it frameshift, at R² 0.97.</p>",
      why: "R² tells you whether to trust the row. Above 0.9 the alleles explain the trace; below, look at the warning in the sample."
    },
    {
      el: "#detail",
      title: "Open a sample for its alleles",
      body: "<p>Each allele with its share and its sequence around the cut, the control above it: dashes are deleted bases, lower case letters inserted ones. Here −1 (34%), +1 T (19%), wild type (18%), −7 (12%) and smaller ones.</p>",
      why: "The same indel % can hide a single −3 in-frame allele that still makes protein, or many frameshifts. The list tells you which."
    },
    {
      el: "#figs",
      title: "Check the spectrum and the peaks",
      body: "<p>The indel spectrum, then both chromatograms around the cut (guide in green, PAM in yellow, cut as a red dashed line), then the discordance along the read.</p>",
      why: "In an edited sample the peaks turn into a mixture right at the cut. If they are already messy before it, the control or the primer is the problem, not the editing."
    },
    {
      el: "#modeSeg",
      title: "Switch to CLONES for genotypes",
      body: "<p>For single-cell clones, choose <b>CLONES</b>. Each clone is explained by the best 2 equal-share alleles (3 or 4 for polyploid lines).</p><p>In the example: clone-01 homozygous −1, clone-02 −1 / +1 T (compound heterozygous knockout), clone-03 wild type / −7, clone-04 not clonal, clone-05 wild type.</p>",
      do: function (a) { var b = document.querySelector('#modeSeg button[data-v="clone"]'); return b ? a.click(b).then(function () { return a.wait(400); }) : a.wait(0); },
      doLabel: "SWITCH TO CLONES",
      why: "A clone with two frameshift alleles is a knockout at the DNA level; a clone with one wild-type allele is not, however high its indel %."
    },
    {
      el: "#setBox",
      title: "Settings, if you need them",
      body: "<p>Largest deletion (30 bp) and insertion (10 bp) modelled, the p value an allele needs to be kept (0.001), and when R² is flagged (0.9). Changes are saved and written into the methods paragraph.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>RESULTS CSV</kbd> for the whole plate, <kbd>ALLELES CSV</kbd> for the open sample, <kbd>FIGURE SVG</kbd> / <kbd>PNG</kbd> with the spectrum and the peaks, <kbd>PRINT REPORT / PDF</kbd> and <kbd>COPY METHODS</kbd>.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Drop the control .ab1 into <b>1 · CONTROL &amp; GUIDE</b> and type the guide; check that the PAM and cut look right.",
    "Paste the donor if you made a knock-in.",
    "Drop the edited .ab1 files into <b>2 · EDITED SAMPLES</b>; choose POOL or CLONES.",
    "Open any sample with R² below 0.9 or a warning, and look at the peaks.",
    "Export the CSV, the figure and the methods paragraph."
  ],
  trouble: [
    ["“Guide not found in the control read.”", "Check the sequence (no PAM, 5′→3′), the nuclease, and that the control trace actually covers the site with good bases."],
    ["“The edited trace does not line up with the control before the cut.”", "Different amplicon or primer, or a poor start of the read. Use the same PCR and primer for control and samples."],
    ["R² is low.", "Larger indels than the setting (raise the largest deletion), a large deletion that removes a primer site, a second edit site, or a noisy trace."],
    ["A clone is called not clonal.", "Two cells in the well, or a locus with 3–4 copies: try ALLELES PER CELL 3 or 4, or re-subclone."],
    ["Low editing (under 5%) is not found.", "Sanger decomposition reaches its limit there. Use amplicon NGS for low-level edits."],
    ["The numbers differ a bit from ICE or TIDE.", "ICE multiplies by R² and TIDE does not rescale. Compare shares, not the headline number, and see the FAQ."]
  ]
});
