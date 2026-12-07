/* Guided tour for 2.7 Buffer Recipe Calculator. See assets/tour.js. */
LMTour.define({
  tool: "buffer-recipes",
  num: "2.7",
  title: "Buffer Recipe Calculator",
  url: "https://labmate.tools/tools/buffer-recipes/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-buffer-v1"],
  intro: "<p>We'll make 1 L of 10× Tris-glycine-SDS running buffer from powder, then dilute it to 1× for the tank.</p>",
  need: [
    "Which buffer, and your lab's recipe if it differs from the usual one.",
    "The strength (10×, 1×) and the volume you want.",
    "The MW on your bottles, if you use a hydrate or a different salt."
  ],
  get: [
    "What to weigh or measure for each component, the pH step and the volume to make up to.",
    "How much stock and water for a working solution, with any at-use additions.",
    "A recipe to print and tick off."
  ],
  terms: [
    ["10× / 1×", "A 10× stock is ten times the working strength; dilute 1 part in 10 to use it."],
    ["% w/v", "Grams per 100 mL. 0.1% SDS = 1 g per litre."],
    ["Make up to", "Dissolve in less than the final volume, then add water to the mark."]
  ],
  steps: [
    {
      el: "#presets",
      title: "Pick a buffer",
      body: "<p>Gels and blots, saline buffers, lysis, DNA gels and common stocks. The example is <b>Running buffer (TGS)</b>.</p><p><b>Custom</b> starts an empty recipe.</p>"
    },
    {
      el: "#compTable",
      title: "Check the recipe against yours",
      body: "<p>Every component at <b>1×</b>: Tris base 25 mM, glycine 192 mM, SDS 0.1%. Change any value to match your lab; edits are kept in this browser.</p><p><b>FORM</b>: powder is weighed, a neat liquid measured, a stock diluted.</p>",
      why: "Hydrates and salt forms weigh more. Type the MW printed on your bottle, or the mass will be off."
    },
    {
      el: "#modeSeg",
      title: "From powder, or from a stock?",
      body: "<p><b>MAKE FROM POWDER</b> to weigh out a stock or working solution. <b>DILUTE A STOCK</b> to make a working solution from a stock you already have.</p>"
    },
    {
      el: ".rc-grid",
      title: "Strength and volume",
      body: "<p>We make <b>10×</b> (strength 10) in <b>1 L</b>.</p>"
    },
    {
      el: "#out",
      title: "Weigh, dissolve, make up",
      body: "<p>Dissolve in about 800 mL: 30.29 g Tris base, 144.1 g glycine, 10 g SDS. Don't adjust the pH (it is about 8.3). Make up to 1 L.</p><p>Tick each line as you add it.</p>"
    },
    {
      el: "#ans",
      title: "Copy or print",
      body: "<p><kbd>COPY RECIPE</kbd> for the notebook, <kbd>PRINT</kbd> for the bench. <kbd>NOW DILUTE IT →</kbd> switches to diluting this stock.</p>"
    },
    {
      el: "#out",
      title: "Dilute to 1×",
      body: "<p>Switch to <b>DILUTE A STOCK</b>: from the 10× stock to 1×, 1 L.</p><p>100 mL of 10× + 900 mL water.</p>",
      do: function (a) { return a.click('#modeSeg [data-mode="dilute"]'); },
      doLabel: "DILUTE IT"
    }
  ],
  own: [
    "Pick your buffer, or Custom.",
    "Check each component against your lab's recipe and bottle MWs.",
    "Choose MAKE FROM POWDER or DILUTE A STOCK.",
    "Set the strength and volume.",
    "<b>PRINT</b> the recipe and tick off each line."
  ],
  trouble: [
    ["A component has no mass.", "A powder in mM or M needs its MW. Type it from the bottle."],
    ["My lab's recipe is different.", "Change the values in the table; they are kept in this browser. RESTORE THIS RECIPE puts the usual one back."],
    ["I just need one compound at a molarity.", "That is quicker in the Molarity calculator."]
  ]
});
