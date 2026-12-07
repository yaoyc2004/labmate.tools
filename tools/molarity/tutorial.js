/* Guided tour for 2.3 Molarity Calculator. See assets/tour.js. */
LMTour.define({
  tool: "molarity",
  num: "2.3",
  title: "Molarity Calculator",
  url: "https://labmate.tools/tools/molarity/",
  minutes: 2,
  mount: ".lm-head",
  fresh: ["lm-molarity-v1"],
  intro: "<p>We'll work out how much to weigh for 500 mL of a 1 M stock, swap the compound with one tap, and read a mg/mL label as millimolar.</p>",
  need: [
    "The molecular (formula) weight from the bottle, or a common reagent from the list.",
    "The concentration and the volume you want to make."
  ],
  get: [
    "How much to weigh, roughly how much to dissolve it in, and the volume to make up to.",
    "The same concentration in every molar and mass unit, from mg/mL to pM."
  ],
  terms: [
    ["Molecular weight (MW)", "Grams per mole of the compound. Use the formula weight on your bottle: hydrates and salts weigh more."],
    ["M, mM, µM", "Moles per litre, and its thousandth and millionth."],
    ["Make up to", "Dissolve in less than the final volume, then add solvent to the mark, so the solid's own volume doesn't throw off the concentration."]
  ],
  steps: [
    {
      el: ".lm-mw",
      title: "Set the molecular weight",
      body: "<p>Type the MW from the bottle, or tap a common reagent. The example is <b>NaCl, 58.44 g/mol</b>. For a protein, switch the unit to <b>kDa</b>.</p>",
      why: "Everything else is scaled by the MW, so a hydrate read as the anhydrous salt (MgCl₂·6H₂O is 203.30, not 95.21) gives a solution half as strong."
    },
    {
      el: "#solveSeg",
      title: "Pick what you want to find",
      body: "<p><b>MASS</b>: how much to weigh. <b>CONC.</b>: the molarity of what you already weighed. <b>VOLUME</b>: how far to make it up.</p>"
    },
    {
      el: "#form",
      title: "Fill in the other two",
      body: "<p>The example asks for <b>1 M</b> in <b>500 mL</b>. Units can be mixed: mM with mL, µM with µL.</p>"
    },
    {
      el: "#ans",
      title: "Weigh it out",
      body: "<p><b>m = 29.22 g</b>: weigh 29.22 g of NaCl and make up to 500 mL.</p><p><kbd>DILUTE THIS STOCK →</kbd> opens the Dilution tool with this stock filled in.</p>"
    },
    {
      el: "#slip",
      title: "Follow the recipe slip",
      body: "<p>Weigh, dissolve in about 80% of the volume (~400 mL here), then make up to 500 mL.</p>",
      why: "The dissolved solid takes up volume. Filling to the mark at the end keeps the concentration right."
    },
    {
      el: "#presets",
      title: "Swap the compound in one tap",
      body: "<p>Tap <b>Tris base</b>: the MW becomes 121.14 g/mol and the mass for the same 1 M, 500 mL becomes <b>60.57 g</b>.</p>",
      do: function (a) { return a.click(function () { return [].find.call(document.querySelectorAll("#presets .chip"), function (b) { return /Tris base/.test(b.textContent); }); }); },
      doLabel: "TAP TRIS BASE"
    },
    {
      el: "#convOut",
      title: "Read a mg/mL label as molar",
      body: "<p>Under <b>CONVERT A CONCENTRATION</b>, type what is on the label (1 mg/mL here). You get it in every molar and mass unit, using the MW above: 1 mg/mL Tris is 8.255 mM.</p>",
      tip: "Useful for a stock labelled in ng/µL or mg/mL when the protocol asks for µM."
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Type the MW from your bottle, or tap a common reagent.",
    "Pick <b>MASS</b>, <b>CONC.</b> or <b>VOLUME</b> under SOLVE FOR and fill in the other two.",
    "Weigh, dissolve in about 80% of the volume, then make up to the mark.",
    "<b>COPY RECIPE</b> into your notebook."
  ],
  trouble: [
    ["My compound isn't in the list.", "Type its MW in the box. The list is only a shortcut."],
    ["The mass looks far too small or large.", "Check the units of the concentration and volume (mM vs M, µL vs mL), and the MW unit (g/mol vs kDa)."],
    ["I need a %, not a molarity.", "% w/v is grams per 100 mL: 1% = 10 mg/mL. Use the converter below to see it as molar."]
  ]
});
