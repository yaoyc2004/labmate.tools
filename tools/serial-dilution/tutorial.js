/* Guided tour for 2.4 Serial Dilution Calculator. See assets/tour.js. */
LMTour.define({
  tool: "serial-dilution",
  num: "2.4",
  title: "Serial Dilution Calculator",
  url: "https://labmate.tools/tools/serial-dilution/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-serial-v1"],
  intro: "<p>We'll plan an 8-tube, 2-fold standard series from 1000 ng/mL, with 100 µL left in every tube, and make the top tube from a stronger stock.</p>",
  need: [
    "The concentration you want in the first tube (the top of the series).",
    "The fold per step and how many tubes.",
    "How much you need left in each tube for the assay."
  ],
  get: [
    "What goes into every tube, in order, and the concentration in each.",
    "How much diluent to prepare in total, and a printable bench sheet."
  ],
  terms: [
    ["Fold", "How much each tube is diluted from the one before. 2-fold halves it; 10-fold gives a log series."],
    ["Transfer volume", "What you carry from one tube to the next. For an F-fold step: volume left ÷ (F − 1)."],
    ["Blank", "A tube with diluent only: the zero of a standard curve."]
  ],
  steps: [
    {
      el: '.term[data-term="top"]',
      title: "Top concentration",
      body: "<p>What you want in tube 1, the highest point of the series. The example: <b>1000 ng/mL</b>.</p>"
    },
    {
      el: '.term[data-term="fold"]',
      title: "Fold per step",
      body: "<p><b>2×</b> halves each time, <b>10×</b> gives a log series. The quick buttons set the common ones.</p>",
      why: "A 2-fold series spreads points evenly on a log axis, which is how most standard curves are plotted."
    },
    {
      el: '.term[data-term="n"]',
      title: "Number of tubes",
      body: "<p>Tubes in the series, not counting the blank. 8 tubes at 2-fold go from 1000 down to 7.8 ng/mL.</p>"
    },
    {
      el: '.term[data-term="vol"]',
      title: "Volume left in each tube",
      body: "<p>What your assay needs from every tube, here <b>100 µL</b>. The tool works backwards to the transfer volume and how much goes into tube 1.</p>"
    },
    {
      el: ".sd-opts",
      title: "Two options",
      body: "<p><b>Take the extra out of the last tube</b>: every tube ends with the same volume. <b>Add a blank</b>: a diluent-only tube for the zero.</p>"
    },
    {
      el: "#strip",
      title: "The series at a glance",
      body: "<p>Every tube and its concentration: 1000 → 500 → 250 … → 7.81 ng/mL, then the blank.</p>"
    },
    {
      el: '.term[data-term="stock"]',
      title: "Starting from a stronger stock",
      body: "<p>If tube 1 must itself be made from a stock, enter it. We put in a <b>100 000 ng/mL</b> (100 µg/mL) stock.</p><p>The plan gains a step: tube 1 = 2 µL stock + 198 µL diluent.</p>",
      do: function (a) { return a.set("#stock", "100000"); },
      doLabel: "ADD A STOCK"
    },
    {
      el: "#ans",
      title: "Follow the steps",
      body: "<p>Diluent into tubes 2–8 and the blank first, then make tube 1, then transfer 100 µL from tube to tube, mixing each time.</p><p><kbd>COPY PLAN</kbd> for the notebook, <kbd>PRINT</kbd> for a bench sheet, <kbd>PUT ON A PLATE →</kbd> sends the tubes to Plate Layout as standards.</p>",
      why: "A fresh tip for every transfer stops carry-over of the stronger solution, which would push every lower point up."
    },
    {
      el: "#slip",
      title: "Check the totals",
      body: "<p>Highest and lowest concentration, the transfer volume, and how much diluent to prepare for the whole series.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Enter the top concentration, fold, number of tubes and volume per tube.",
    "Enter a stock if tube 1 must be made from one.",
    "Prepare the diluent shown, then follow the steps tube by tube.",
    "<b>PRINT</b> the bench sheet, or <b>PUT ON A PLATE →</b>."
  ],
  trouble: [
    ["The transfer volume is too small to pipette.", "Increase the volume left in each tube, or use a smaller fold."],
    ["I need a specific lowest point.", "Change the number of tubes or the fold until the lowest concentration in the slip is where you want it."],
    ["Tube 1 needs less than 1 µL of stock.", "Make an intermediate dilution of the stock first with the Dilution calculator."]
  ]
});
