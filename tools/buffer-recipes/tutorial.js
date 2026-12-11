/* Guided tour for 2.7 Buffer Recipe Calculator. See assets/tour.js. */
LMTour.define({
  tool: "buffer-recipes",
  num: "2.7",
  title: "Buffer Recipe Calculator",
  url: "https://labmate.tools/tools/buffer-recipes/",
  minutes: 4,
  mount: ".lm-head",
  fresh: ["lm-buffer-v1"],
  intro: "<p>We'll make 1 L of 10× Tris-glycine-SDS running buffer from powder, then dilute it to 1× for the tank. Then we'll make 10× TBS for use at 4 °C and see what the pH meter should read at room temperature.</p>",
  need: [
    "Which buffer, and your lab's recipe if it differs from the usual one.",
    "The strength (10×, 1×) and the volume you want.",
    "The MW on your bottles, if you use a hydrate or a different salt."
  ],
  get: [
    "What to weigh or measure for each component, the pH step and the volume to make up to.",
    "How much stock and water for a working solution, with any at-use additions.",
    "A recipe to print and tick off.",
    "For pH-adjusted buffers: the acid or base to add and what the meter should read at your bench temperature, so the buffer is right where you use it."
  ],
  terms: [
    ["10× / 1×", "A 10× stock is ten times the working strength; dilute 1 part in 10 to use it."],
    ["% w/v", "Grams per 100 mL. 0.1% SDS = 1 g per litre."],
    ["Make up to", "Dissolve in less than the final volume, then add water to the mark."],
    ["pKa", "The pH where half the buffer is in its acid form. It moves with temperature (Tris: −0.028 per °C) and ionic strength."]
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
    },
    {
      el: "#phSheet",
      title: "Set the pH for where you use it",
      body: "<p>Now 1 L of <b>10× TBS</b>, pH 7.6, for washing blots in the cold room. <b>WORK OUT THE pH</b> uses the recipe's Tris row; <b>USED AT</b> 4 °C, <b>pH SET AT</b> 25 °C.</p>",
      why: "Tris pKa falls 0.028 per °C. A Tris buffer set to 7.6 at room temperature is about 8.2 at 4 °C.",
      do: function (a) {
        return a.click('[data-preset="tbs"]').then(function () { return a.click('#modeSeg [data-mode="make"]'); })
          .then(function () { return a.click('#phOnSeg [data-on="1"]'); })
          .then(function () { return a.set("#phTu", "4"); }).then(function () { return a.set("#phTp", "25"); });
      },
      doLabel: "TBS FOR 4 °C"
    },
    {
      el: "#phRes",
      title: "What the meter should read",
      body: "<p>Adjust the 10× stock to about <b>pH 7.0</b> at 25 °C, with roughly 38 mL of 5 M HCl, and the 1× is pH 7.6 at 4 °C. The temperature row shows the same 1× at 4, 25 and 37 °C.</p><p>The warning says Tris barely buffers at 7.6 in the cold: its pKa there is 8.8.</p>",
      tip: "The meter's ATC corrects the electrode, not the buffer. Calibrate at the temperature you measure."
    },
    {
      el: "#recBox",
      title: "Which buffer instead?",
      body: "<p>Open <b>WHICH BUFFER?</b> and tick what matters: metal ions, UV readings, cold, redox. At pH 7.6 and 4 °C, HEPES or MOPS fit better than Tris. <kbd>USE</kbd> swaps it in.</p>",
      do: function (a) { return a.open("#recBox").then(function () { var c = a.q("#rfCold"); return c && !c.checked ? a.click("#rfCold") : a.wait(0); }); },
      doLabel: "SHOW ME"
    }
  ],
  own: [
    "Pick your buffer, or Custom.",
    "Check each component against your lab's recipe and bottle MWs.",
    "Choose MAKE FROM POWDER or DILUTE A STOCK.",
    "Set the strength and volume.",
    "If it needs a pH: WORK OUT THE pH, with the temperature you use it at.",
    "<b>PRINT</b> the recipe and tick off each line."
  ],
  trouble: [
    ["A component has no mass.", "A powder in mM or M needs its MW. Type it from the bottle."],
    ["My lab's recipe is different.", "Change the values in the table; they are kept in this browser. RESTORE THIS RECIPE puts the usual one back."],
    ["I just need one compound at a molarity.", "That is quicker in the Molarity calculator."],
    ["My pH lands a bit off the predicted reading.", "Normal: purity, hydration and the electrode differ. Add about 90% of the acid or base, then finish by the meter."]
  ]
});
