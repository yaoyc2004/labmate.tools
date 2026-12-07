/* Guided tour for 7.3 Flow Staining Cocktail Calculator. See assets/tour.js. */
LMTour.define({
  tool: "staining-cocktail",
  num: "7.3",
  title: "Flow Staining Cocktail Calculator",
  url: "https://labmate.tools/tools/staining-cocktail/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-cocktail-v1"],
  intro: "<p>We'll make one antibody cocktail for 12 tubes: CD3 BV421, CD4 PE, CD8 APC, with a fixable viability dye stained separately first.</p>",
  need: [
    "How many tubes you stain, the final staining volume and how much cocktail goes into each tube.",
    "Each antibody's amount per test, from your titration or the datasheet (µL, µg with the stock, or 1:X)."
  ],
  get: [
    "The volume of buffer and each antibody for the whole cocktail, in order of addition.",
    "A separate step for the viability dye, a printable sheet and a link to share the panel."
  ],
  terms: [
    ["Per test", "The amount of antibody for one tube in the final staining volume."],
    ["1:X", "A dilution in the final staining volume: 1:200 in 100 µL = 0.5 µL."],
    ["Brilliant Stain Buffer", "Stops BV, BUV and BB dyes sticking to each other when two or more share a tube."],
    ["Fixable viability dye", "Binds protein, so it is stained in protein-free PBS before the antibodies, then washed."]
  ],
  steps: [
    {
      el: ".rc-grid.is-4",
      title: "Tubes and volumes",
      body: "<p><b>12 tubes</b> plus <b>10%</b> extra. Each tube ends at <b>100 µL</b>, of which <b>50 µL</b> is cocktail and the rest is cells.</p>",
      why: "The amount per test is set for the final volume. Getting the cocktail-to-cells split right keeps every antibody at its titrated concentration."
    },
    {
      el: '.term[data-term="bsb"]',
      title: "Brilliant Stain Buffer and Fc block",
      body: "<p>Add Brilliant Stain Buffer when two or more BV, BUV or BB dyes share the tube. Fc block can go into the cocktail too. The example needs neither.</p>"
    },
    {
      el: "#rows",
      title: "The antibodies",
      body: "<p>Target, fluorochrome and the amount per test: <b>1 µL</b> of CD3, <b>0.125 µg</b> of CD4 (with its stock, 0.2 µg/µL), <b>1:200</b> of CD8.</p><p>Tick the box on a viability dye (Zombie NIR) and it is stained on its own.</p>",
      tip: "Saved antibodies from Antibody Titration can be added from the list below the table, or send a whole panel from Panel Designer."
    },
    {
      el: "#ans",
      title: "How much to make",
      body: "<p><b>660 µL</b> of cocktail, enough for 13.2 tubes. Add 50 µL to each tube of 50 µL cells.</p><p><kbd>PRINT SHEET</kbd>, <kbd>CSV</kbd>, or <kbd>COPY SHARE LINK</kbd> to send the panel to a colleague.</p>"
    },
    {
      el: "#out",
      title: "Mix in this order",
      body: "<p>Staining buffer first (631.9 µL), then each antibody. Tick each one as it goes in.</p>",
      why: "Antibodies added into a drop at the bottom of an empty tube can stick to the plastic. Buffer first avoids that."
    },
    {
      el: "#liveBox",
      title: "Viability dye first",
      body: "<p>Zombie NIR 1:1000: 1.32 µL in 1318.7 µL of protein-free PBS. Stain with it before the cocktail, then wash.</p>"
    },
    {
      el: "#lib",
      title: "Your antibody library",
      body: "<p>Antibodies saved with their lot, stock and titer on the Antibody Titration page appear here. <kbd>ADD</kbd> puts one in the cocktail. <kbd>EXPORT .JSON</kbd> to share it.</p>"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right.",
    "Enter the tubes, extra, final volume and cocktail volume per tube.",
    "List each antibody and its amount per test; tick viability dyes.",
    "Add Brilliant Stain Buffer if two or more BV/BUV/BB dyes share the tube.",
    "<b>PRINT SHEET</b> and tick each component as you add it."
  ],
  trouble: [
    ["The antibodies add up to more than the cocktail volume.", "Raise the cocktail volume per tube, or check the amounts (µL vs 1:X)."],
    ["I only have the µg per test.", "Choose µg and enter the stock concentration in µg/µL from the vial."],
    ["My viability dye is in the cocktail.", "Tick its box: fixable dyes are stained in PBS without protein, before the antibodies."]
  ]
});
