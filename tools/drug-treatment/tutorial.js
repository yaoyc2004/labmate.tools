/* Guided tour for 2.9 Drug Treatment Planner. See assets/tour.js. */
LMTour.define({
  tool: "drug-treatment",
  num: "2.9",
  title: "Drug Treatment Planner",
  url: "https://labmate.tools/tools/drug-treatment/",
  minutes: 3,
  pdf: "drug-treatment-tutorial.pdf",
  mount: ".lm-head",
  fresh: ["lm-treat-v1"],
  intro: "<p>We'll plan a 72 h viability assay with two kinase inhibitors on a 96-well plate: imatinib mesylate from 10 µM and trametinib from 100 nM, 8 doses each in triplicate, 0.1% DMSO in every well.</p>",
  need: [
    "The mg in each vial (or what you weighed) and the molecular weight, with the salt or hydrate it comes as.",
    "The doses you want in the well, the well volume and how you add the drug to the cells."
  ],
  get: [
    "How much DMSO dissolves each vial for your stock, and how to aliquot it.",
    "The dilutions to make in DMSO and the working solutions in medium, with the same DMSO % in every well and in the vehicle control."
  ],
  terms: [
    ["Free base and salt", "Many drugs are sold as a salt (HCl, mesylate…) or a hydrate. The vial's mass includes them, so the MW must too."],
    ["Solvent share", "The DMSO each compound brings into the well. 0.1% means every dilution in DMSO is 1000× its dose."],
    ["Vehicle control", "Cells with the same DMSO as the drug wells, and no drug."],
    ["Pre-dilution", "An extra dilution in DMSO, put in only so no volume is smaller than you can pipette."]
  ],
  steps: [
    {
      el: '.dt-comp[data-c="0"]',
      title: "The first vial",
      body: "<p><b>10 mg</b> of imatinib <b>mesylate</b>. The free base is 493.60 g/mol; the mesylate adds 96.11, so the vial holds 589.71 g/mol per molecule: <b>1.696 mL DMSO</b> makes 10 mM.</p>",
      why: "With the free base MW you would add 2.03 mL and the stock would be 16% weaker than its label."
    },
    {
      el: '.dt-comp[data-c="1"]',
      title: "The second vial",
      body: "<p><b>1 mg</b> of trametinib as the <b>DMSO solvate</b> (615.39 + 78.13 g/mol): 144 µL DMSO for 10 mM. Its doses start at <b>100 nM</b>.</p>",
      tip: "If the vial or certificate gives a batch MW, type it under OR BATCH MW: it wins."
    },
    {
      el: '.term[data-term="share0"]',
      title: "DMSO in the well",
      body: "<p><b>0.1%</b>: each dose is first made in 100% DMSO at <b>1000×</b>, then diluted 1000-fold on its way to the cells. Every dose ends up with the same 0.1%.</p>",
      why: "A series diluted in medium dilutes the DMSO along with the drug: the top dose would get far more DMSO than the lowest one and the vehicle control."
    },
    {
      el: '.term[data-term="mode"]',
      title: "How it goes on the cells",
      body: "<p>Cells in 100 µL, plus <b>100 µL of a 2× working solution</b> in medium: 200 µL per well, 3 wells per dose.</p>",
      tip: "Replacing the medium, or adding the DMSO dilution straight to large wells, work too. If the volume per well is below what you pipette, the plan switches to a 10× working solution."
    },
    {
      el: "#ans",
      title: "The same DMSO everywhere",
      body: "<p>Every dose and the vehicle control get <b>0.1% DMSO</b>. 51 wells: 16 doses and the vehicle, in triplicate.</p>"
    },
    {
      el: "#stockOut",
      title: "A · Stock and aliquots",
      body: "<p>Add the DMSO to each vial. One run of this plan uses 6.4 µL of the imatinib stock, so it goes into <b>10 µL aliquots</b>: thaw one per experiment.</p>"
    },
    {
      el: "#dilOut",
      title: "B · Dilutions in DMSO",
      body: "<p>Imatinib's top dose uses the 10 mM stock as it is; each next tube is 3.4 µL of the one before + 6.8 µL DMSO. Trametinib's top needs 100 µM, a 100-fold step from the stock, so a <b>1 mM pre-dilution</b> (P1) comes first: no volume below 1 µL.</p>"
    },
    {
      el: "#wellOut",
      title: "C · Working solutions",
      body: "<p><b>1 µL</b> of each DMSO dilution into <b>499 µL</b> of medium; the vehicle gets 1 µL of plain DMSO. 500 µL is more than the 360 µL the wells need, so that no volume is below 1 µL.</p>"
    },
    {
      el: "#ans",
      title: "Two drugs in one well",
      body: "<p>Switch the design to a <b>combination</b>: each drug brings 0.1%, so every well gets <b>0.2% DMSO</b>. Single-drug wells and the vehicle get plain DMSO for the drug that is missing. 8 × 8 doses is more than a 96-well plate holds, and the page says so.</p>",
      do: function (a) { return a.set("#design", "matrix"); },
      doLabel: "Switch to a combination"
    },
    {
      el: "#toIc50",
      title: "After the assay",
      body: "<p><kbd>SEND DOSES TO IC50 ANALYZER</kbd> opens 5.7 with both compounds and their doses filled in. Open the plate reader file there when the assay is done. <kbd>PRINT BENCH SHEET</kbd> prints the plan.</p>",
      do: function (a) { return a.set("#design", "each"); },
      doLabel: "Back to single drugs"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right, then type over the example compounds.",
    "For each vial: the mg, the free base MW with its salt and water (or the batch MW), the stock you want.",
    "Give the top dose, the fold and the number of doses, and the DMSO each compound may bring into the well.",
    "Set how the drug goes on the cells, the well volume and the wells per dose.",
    "Follow A → B → C, and print the bench sheet."
  ],
  trouble: [
    ["The stock is too weak for the top dose.", "At 0.1% DMSO a 10 µM dose needs 10 mM in DMSO. Make a stronger stock if it dissolves, lower the top dose, or allow more DMSO."],
    ["The DMSO in a well is over the limit.", "Combinations add up. Give each drug a smaller share with a stronger stock, or check what your cells tolerate with a vehicle series."],
    ["The drug comes out of solution in medium.", "Add the DMSO dilution to warm medium while mixing, keep the working solution weak (a larger volume added per well), and check the top dose against its solubility."]
  ]
});
