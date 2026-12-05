/* Guided tour + PDF guide for 11.1 Sanger Sequence Verifier. See assets/tour.js. */
LMTour.define({
  tool: "sanger-verify",
  num: "11.1",
  title: "Sanger Sequence Verifier",
  url: "https://labmate.tools/tools/sanger-verify/",
  minutes: 4,
  pdf: "sanger-verify-tutorial.pdf",
  mount: ".lm-head",
  intro: "<p>We'll check four GFP clones in pUC19, each sequenced from both ends, and see why one passes, one fails and two need a second look. Every step shows where to click and why it matters.</p>",
  need: [
    "Your plasmid map as GenBank (.gb), exported from SnapGene, Benchling, Addgene or NCBI, or the sequence as text.",
    "The .ab1 files from the sequencing run, all of them at once.",
    "To know which part you cloned or changed (the insert or its CDS)."
  ],
  get: [
    "PASS, REVIEW or FAIL for every clone, with the reason in plain words.",
    "Each difference with its quality, second peak and amino-acid change.",
    "The chromatogram lined up under the reference, a figure without watermark, CSVs and the consensus sequence."
  ],
  terms: [
    [".ab1 file", "The raw trace file from an Applied Biosystems sequencer: the base calls, their qualities and the four coloured peak curves."],
    ["Phred quality (Q)", "How sure the base call is. Q20 = 1 in 100 chance of being wrong, Q30 = 1 in 1000, Q40 = 1 in 10 000."],
    ["Second peak", "The height of the next-tallest colour under a base, as a share of the tallest. Above 25% means the template may hold two sequences."],
    ["Trimming", "Cutting off the first and last bases, where the trace is always poor (Mott algorithm)."],
    ["Reverse read", "A read from a primer on the other strand. The tool flips it (reverse complement) so it lines up with the plasmid."],
    ["Region to judge", "The part of the plasmid the verdict is about, usually your insert or CDS. Differences outside it are listed but don't change the verdict."],
    ["Noise", "A low-quality miscall that another read, at Q30 or better, shows to be the reference base."],
    ["HGVS (p.Y66H)", "Standard name for a protein change: tyrosine at codon 66 became histidine."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(1200); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Open the plasmid",
      body: "<p>Drop your plasmid map here, or click the box to choose it. <b>GenBank</b> is best: its features (your insert, the CDS, the primers) show up as buttons. FASTA or a pasted sequence works too.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: GFP cloned into pUC19.</p>",
      why: "Every read is compared with this sequence. A wrong map makes every clone look wrong.",
      tip: "In SnapGene: File › Export › GenBank. The .dna file itself can't be read yet.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(1200); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#refInfo",
      title: "Check the name, length and topology",
      body: "<p>The plasmid's name and length (pUC19-GFP, 3,403 bp). Keep <b>CIRCULAR</b> for a plasmid: a read that runs through base 1 then still aligns in one piece. Use <b>LINEAR</b> for a PCR product.</p>"
    },
    {
      el: "#roiBox",
      title: "Choose the region to judge",
      body: "<p>Tap the feature you cloned or mutated. Here <b>GFP</b> is chosen, so the verdict only looks at bases 61–777. Say whether it codes for protein and on which strand, to get amino-acid changes.</p>",
      why: "A clone is good if your insert is right. A difference far away in the backbone, or the noisy start of a read, shouldn't fail it.",
      tip: "No features? Type FROM and TO. Or leave it empty to judge everything the reads cover."
    },
    {
      el: "#readDrop",
      title: "Drop all the trace files",
      body: "<p>Select every .ab1 file from the run and drop them together. Files with the same name before the primer go into one clone: <i>C3_M13F</i> and <i>C3_M13R</i> both belong to <b>C3</b>.</p>",
      why: "Two reads of one clone are judged together: one read can cover what the other misses, and a good read overrules noise in the other."
    },
    {
      el: ".sg-reads",
      title: "Check each read",
      body: "<p>Each file: its clone (edit it if the grouping is wrong), its strand (← = reverse read, flipped for you), how many bases were usable after trimming, the mean quality, and where it aligned.</p><p><b>C4_M13F</b> failed: almost no good bases. That happens; it is reported, not hidden.</p>"
    },
    {
      el: ".sg-res",
      title: "Read the verdict for each clone",
      body: "<p><b>PASS</b>: the whole region is covered by good bases and matches. <b>REVIEW</b>: nothing proven wrong, but something is unsure. <b>FAIL</b>: a confident change in the region.</p><p>Example: C1 PASS, C2 FAIL (p.Y66H), C3 REVIEW (double peak), C4 REVIEW (only 72.5% of GFP covered).</p>",
      why: "With a dozen clones, this table tells you which ones to keep and which to open, without clicking through every file."
    },
    {
      el: "#detail",
      title: "Open a clone to see why",
      body: "<p>Tap a row. You get the reasons in plain words, a map of where each read lies on the plasmid (blue →, orange ←, red lines = differences) and the list of differences.</p><p>We opened <b>C2</b>: both reads read C instead of T at base 256 at Q59, a clean peak. That turns codon 66 from TAC (Tyr) into CAC (His): <b>p.Y66H</b>.</p>",
      do: function (a) {
        var row = document.querySelector('#resRows tr[data-c="C2"]');
        if (row && !row.classList.contains("is-sel")) return a.click(row).then(function () { return a.wait(400); });
        return a.wait(0);
      },
      doLabel: "OPEN C2"
    },
    {
      el: "#viewWrap",
      title: "Look at the peaks",
      body: "<p>The plasmid on top (with the amino acids of the region), and under it each read with its chromatogram, lined up base by base. Coloured boxes mark differences; the small bar under each base is its quality.</p><p>Use <kbd>NEXT DIFFERENCE →</kbd>, tap a base for its numbers, or scroll sideways.</p>",
      why: "A real mutation is one clean peak of a new colour. Noise is a low, wide or doubled peak. Seeing it takes a second and settles most REVIEW cases.",
      tip: "Open C1: the forward read misreads base 401 at Q9, but the reverse read reads it right at high quality, so it is listed as NOISE and C1 still passes."
    },
    {
      el: "#thBox",
      title: "Thresholds, if you need them",
      body: "<p>The defaults: a difference is confident at <b>Q30</b> with a second peak under <b>25%</b>; a base counts as covered at <b>Q20</b>. Change them here if your lab uses other rules; they are saved and written into the methods paragraph.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>FIGURE SVG</kbd> / <kbd>PNG</kbd>: the peaks around the selected difference, no watermark. <kbd>RESULTS CSV</kbd> and <kbd>DIFFERENCES CSV</kbd> for your records, <kbd>CONSENSUS FASTA</kbd> for each clone, <kbd>PRINT REPORT / PDF</kbd> for the notebook and <kbd>COPY METHODS</kbd> for the paper.</p>"
    }
  ],
  own: [
    "Export your plasmid map as GenBank (.gb).",
    "Press <b>CLEAR</b> at the top right, then drop the .gb into <b>1 · REFERENCE</b>.",
    "Tap your insert or CDS to make it the region; set CODING and the strand.",
    "Drop all the .ab1 files of the run into <b>2 · TRACES</b>; fix any clone name that is grouped wrong.",
    "Open every REVIEW and FAIL clone and look at the peaks of each difference.",
    "Export the figure, the CSVs and the methods paragraph."
  ],
  trouble: [
    ["A read says “does not match the reference”.", "The file belongs to another plasmid, the wrong map is open, or the read is mostly noise. Check the file name and the plasmid."],
    ["Everything is REVIEW for coverage.", "The region is longer than one read (~700–900 good bases). Sequence from the other end too, or with an internal primer."],
    ["A difference sits in a run of the same base.", "Indels in homopolymers are often sequencing slippage, so they are marked CHECK. Look at the peaks, or read that part from the other strand."],
    ["Double peaks along the whole read.", "The template is mixed: two colonies or two plasmids. Re-streak and pick a single colony."],
    ["My .ab1 file can't be read.", "It may be cut off by the email or download. Download it again. .scf files are not read yet; ask your provider for .ab1."],
    ["The protein change looks wrong.", "Check the region: FROM must be the A of ATG (or the last base of the stop on ← strand) and the strand must be right."]
  ]
});
