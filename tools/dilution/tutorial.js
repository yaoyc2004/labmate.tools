/* Guided tour for 2.2 Dilution Calculator. See assets/tour.js. */
LMTour.define({
  tool: "dilution",
  num: "2.2",
  title: "Dilution Calculator",
  url: "https://labmate.tools/tools/dilution/",
  minutes: 2,
  mount: ".lm-head",
  fresh: ["lm-dilution-v1"],
  intro: "<p>We'll make 1 mL of a 10 µM working solution from a 1 mM stock: how much stock, how much diluent, and what to do when the volume is too small to pipette.</p>",
  need: [
    "The concentration of your stock (on the tube or the datasheet).",
    "The concentration and the volume you want to end up with."
  ],
  get: [
    "How much stock and how much diluent to mix.",
    "A two-step plan with an intermediate dilution when the stock volume is under 1 µL."
  ],
  terms: [
    ["C₁ V₁ = C₂ V₂", "Stock concentration × stock volume = final concentration × final volume. The amount of compound doesn't change, only the volume it's in."],
    ["Diluent", "What you dilute into: water, buffer or medium. Diluent volume = V₂ − V₁."],
    ["Dilution factor", "C₁ ÷ C₂. 1:100 means 1 part stock in 100 parts total (1 + 99)."]
  ],
  steps: [
    {
      el: "#solveSeg",
      title: "Pick what you want to find",
      body: "<p>Under <b>SOLVE FOR</b>, choose the one value you don't know. Most of the time it is <b>V1</b>: how much stock to add. That box turns grey and fills in by itself.</p>",
      tip: "Know how much stock you have and want to know how much you can make? Pick <b>V2</b>."
    },
    {
      el: "#form",
      title: "Type the other three",
      body: "<p>Stock <b>C1</b> 1 mM, final <b>C2</b> 10 µM, final <b>V2</b> 1 mL. Units can differ from box to box: the tool converts mM to µM and mL to µL.</p><p>Both concentrations must be the same kind: molar with molar, mg/mL with mg/mL, % with %, X with X.</p>",
      why: "Mixing units is where most dilution mistakes come from; letting the tool convert removes the factor-of-1000 slips.",
      tip: "Stock in mg/mL but you want µM? Convert it first in the Molarity tool."
    },
    {
      el: "#ans",
      title: "Read the answer",
      body: "<p><b>V1 = 10 µL</b>: add 10 µL of the 1 mM stock to 990 µL of diluent, for 1 mL at 10 µM.</p><p><kbd>COPY RECIPE</kbd> puts the sentence on your clipboard for the notebook.</p>"
    },
    {
      el: "#slip",
      title: "The recipe slip",
      body: "<p>The same recipe as a slip for the bench: the dilution factor (1:100), how much stock, how much diluent and what you end up with.</p>"
    },
    {
      el: function () { var n = document.getElementById("notes"); return n && n.offsetHeight ? n : document.querySelector('.term[data-term="c2"]'); },
      title: "When the volume is too small",
      body: "<p>Change the unit of C2 to <b>nM</b>: we now ask for 10 nM instead. That needs 10 nL of stock, which no pipette can measure.</p><p>The tool then gives a two-step plan: first a 1:1000 intermediate (2 µL stock + 1.998 mL diluent → 1 µM), then 10 µL of that into 990 µL.</p>",
      why: "Volumes under about 1 µL can't be pipetted accurately, so a small error becomes a large error in the final concentration.",
      do: function (a) { return a.set("#c2u", "nM").then(function () { return a.wait(200); }); },
      doLabel: "ASK FOR 10 nM"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Pick what to find under <b>SOLVE FOR</b> (usually V1).",
    "Type the other three values and choose their units.",
    "Pipette the stock and diluent shown, or follow the two-step plan if one appears.",
    "<b>COPY RECIPE</b> into your notebook."
  ],
  trouble: [
    ["The answer says the units don't match.", "Both concentrations must be the same kind (molar with molar, mass with mass). Convert mg/mL ↔ µM in the Molarity tool first."],
    ["V1 comes out bigger than V2.", "The final concentration is higher than the stock. Check C1 and C2 aren't swapped, and check their units."],
    ["I need a series of dilutions, not one.", "Use the Serial Dilution calculator: it plans every tube of a 2×, 3× or 10× series."]
  ]
});
