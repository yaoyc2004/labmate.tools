/* Guided tour for 5.2 Protein Loading. See assets/tour.js. */
LMTour.define({
  tool: "protein-loading",
  num: "5.2",
  title: "Protein Loading",
  url: "https://labmate.tools/tools/protein-loading/",
  minutes: 4,
  mount: ".lm-head",
  fresh: ["lm-protein-v1"],
  intro: "<p>We'll take a BCA assay from the plate reader to a western blot loading table: fit the BSA standards, read four lysates off the curve, and load 20 µg of each in 20 µL.</p>",
  need: [
    "Absorbance readings of your standards and samples (or the 8 × 12 block from the reader).",
    "How much you diluted each lysate before the assay.",
    "How many µg you want per lane, the lane volume and your sample buffer (4X, 6X…)."
  ],
  get: [
    "A standard curve with its R².",
    "The protein concentration of every sample, in µg/µL.",
    "A loading table: sample, buffer and water per lane, all lanes the same µg."
  ],
  terms: [
    ["BCA / Bradford", "Colour assays for total protein. The colour (absorbance) rises with the amount of protein."],
    ["Standard curve", "Known amounts of BSA and their absorbance. Samples are read off it."],
    ["Blank", "The 0 µg/mL standard. Its absorbance is the background, taken off every reading."],
    ["µg/µL", "The same as mg/mL."]
  ],
  steps: [
    {
      el: "#srcSeg",
      title: "What do you have?",
      body: "<p><b>ABSORBANCE READINGS</b> from the plate reader, or <b>CONCENTRATIONS ALREADY</b> if you measured them elsewhere and only need the loading table.</p>"
    },
    {
      el: "#assayTools",
      title: "Standards from the kit",
      body: "<p>Tap your kit's series to fill the standard concentrations: <b>BCA 2000 → 25 µg/mL</b> here.</p><p>Readings in a plate reader export? Open <b>PASTE FROM THE PLATE READER</b> and paste the 8 × 12 block.</p>"
    },
    {
      el: "#stdTable",
      title: "Standard readings",
      body: "<p>Each standard and its absorbance. Several replicates go in one box, separated by spaces; they're averaged.</p><p>Keep the <b>0 µg/mL</b> standard: it is the blank.</p>"
    },
    {
      el: ".pp-chart",
      title: "Check the curve",
      body: "<p>The example fitted as a straight line gives R² = 0.9931, but the top standards bend away from it.</p><p>We switched to <b>QUADRATIC</b>: R² = 1.0000, and the curve follows the points.</p>",
      why: "BCA curves flatten at high protein. A straight line through them under-reads the top and over-reads the middle.",
      do: function (a) { return a.click(function () { return document.querySelectorAll("#fitSeg button")[1]; }); },
      doLabel: "TRY QUADRATIC"
    },
    {
      el: "#sTable",
      title: "Enter the samples",
      body: "<p>Name, absorbance readings (replicates separated by spaces) and <b>DIL. ×</b>: the example lysates were diluted 1:5 for the assay.</p><p>The µg/µL column is the lysate itself, already multiplied back.</p>",
      why: "Lysates are often too concentrated for the curve. Diluting them into range and multiplying back is more accurate than reading off the flat top."
    },
    {
      el: ".pp-load",
      title: "What to load",
      body: "<p><b>20 µg</b> per lane in <b>20 µL</b>, with <b>4X</b> sample buffer. Add extra if you load a little more than you need.</p>"
    },
    {
      el: "#lTable",
      title: "The loading table",
      body: "<p>For every lane: sample, buffer and water to reach the lane volume. Control: 6.61 µL lysate + 5 µL buffer + 8.39 µL water.</p><p><kbd>COPY TABLE</kbd>, <kbd>PRINT</kbd>, or <kbd>QUANTIFY THE BLOT →</kbd> to send the lane names to Blot Densitometry.</p>",
      why: "Loading the same µg in every lane is what lets you compare band intensities later."
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Tap your kit's standard series and type (or paste) the standard readings.",
    "Pick LINEAR or QUADRATIC, whichever follows your points.",
    "Enter each sample's readings and its dilution.",
    "Set µg per lane, lane volume and buffer, then <b>PRINT</b> the loading table."
  ],
  trouble: [
    ["A sample is above the top standard.", "Dilute it more and read it again; values off the end of the curve are extrapolated."],
    ["The sample volume doesn't fit in the lane.", "The lysate is too dilute for that many µg. Load fewer µg in every lane, or a larger lane volume."],
    ["R² is low.", "Look for a standard that is off the curve (a pipetting slip) and remove it, or re-run the standards."]
  ]
});
