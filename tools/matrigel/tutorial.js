/* Guided tour for 2.10 Matrigel & BME Calculator. See assets/tour.js. */
LMTour.define({
  tool: "matrigel",
  num: "2.10",
  title: "Matrigel & BME Calculator",
  url: "https://labmate.tools/tools/matrigel/",
  minutes: 3,
  pdf: "matrigel-tutorial.pdf",
  mount: ".lm-head",
  fresh: ["lm-matrigel-v1"],
  intro: "<p>A new lot of Matrigel has arrived at 8.6 mg/mL. We'll passage organoids into one 24-well plate of 50 µL domes at 7 mg/mL, coat two 6-well plates, and split the new vial into aliquots.</p>",
  need: [
    "The protein concentration of your lot, from its certificate of analysis (CoA).",
    "The dome volume, the liquid the cells come in, and the plate; or the coating you use."
  ],
  get: [
    "Gel, medium and cells per dome and for the whole run, at the same mg/mL with every lot.",
    "Coating per well, how many aliquots to thaw, and a printable aliquot list with labels."
  ],
  terms: [
    ["mg/mL", "The protein in the gel. It sets how firm a dome is, and it changes from lot to lot."],
    ["% v/v", "The share of the dome's volume that is gel. The same % of two lots is two different gels."],
    ["CoA", "Certificate of analysis: the vendor's sheet for each lot, with its protein concentration (or, for hESC-qualified Matrigel, its dilution factor)."],
    ["Dome", "A drop of gel with the cells in it, set at 37 °C on the bottom of the well, then covered with medium."]
  ],
  steps: [
    {
      el: '.term[data-term="lot"]',
      title: "The lot",
      body: "<p>This lot is <b>8.6 mg/mL</b>. The number is on the certificate of analysis; look it up by lot number on the vendor's site.</p>",
      why: "Matrigel lots run from about 7 to 12 mg/mL. Everything else on the page starts from this number."
    },
    {
      el: '.term[data-term="target"]',
      title: "What you want in the dome",
      body: "<p>A final <b>7 mg/mL</b>. You can also ask for the same mg/mL as your last lot, or a % of this one.</p>",
      tip: "Write the mg/mL in your protocol, not the %: then the next lot gives the same dome."
    },
    {
      el: '.term[data-term="cellUl"]',
      title: "The cells bring liquid",
      body: "<p>The organoid fragments come in <b>5 µL</b> per dome, with what is left on the pellet. That liquid is part of the dome, so it is taken out of the medium you add.</p>"
    },
    {
      el: "#ans",
      title: "One dome",
      body: "<p><b>40.7 µL gel + 4.3 µL medium + 5 µL cells</b> = 50 µL at 7 mg/mL. For 24 domes + 15%: 1.12 mL of gel, so thaw <b>three 500 µL aliquots</b>.</p>"
    },
    {
      el: "#domeOut",
      title: "A · The dome mix",
      body: "<p>Medium and cells first, the cold gel last. Each line gives the volume per dome and for the run.</p>"
    },
    {
      el: "#ans",
      title: "The old recipe",
      body: "<p>Switch to <b>a % of this lot</b> at 50%: the dome is only <b>4.3 mg/mL</b>, and the page warns that it is soft. That is why domes fall apart when the lot changes.</p>",
      do: function (a) { return a.set("#tmode", "pct").then(function () { return a.set("#target", "50"); }); },
      doLabel: "Try 50% of this lot"
    },
    {
      el: '.term[data-term="tmode"]',
      title: "Same as the last lot",
      body: "<p>Or tell the page what worked before: <b>70% of a 10.4 mg/mL lot</b> was 7.28 mg/mL. With this lot that takes <b>84.7%</b> gel.</p>",
      do: function (a) { return a.set("#tmode", "prev"); },
      doLabel: "Match my last lot"
    },
    {
      el: "#coatOut",
      title: "Coating",
      body: "<p><b>8.7 µg/cm²</b> on two 6-well plates, 1 mL per well: 127 µL of gel in 13.2 mL of cold medium. Pick the CoA dilution factor instead for hESC-qualified Matrigel.</p>",
      do: function (a) { return a.set("#tmode", "mgml").then(function () { return a.set("#target", "7"); }); },
      doLabel: "Back to 7 mg/mL"
    },
    {
      el: "#aliOut",
      title: "Aliquot the new vial",
      body: "<p>10 mL in the vial, 100 µL lost to the walls: two 1.5 mL tubes for full dome plates, six 150 µL tubes for coating, and the rest as <b>twelve 500 µL tubes</b>. <kbd>+ ONE DOME RUN</kbd> adds a tube sized to the plan above.</p>"
    },
    {
      el: "#printAli",
      title: "Print it",
      body: "<p><kbd>PRINT ALIQUOT LIST</kbd> prints the list with a label for each tube: product, lot, µL, mg/mL, mg and date. <kbd>PRINT BENCH SHEET</kbd> prints the dome and coating plan.</p>"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right, then type your lot's mg/mL from the CoA.",
    "Say what you want in the dome: a mg/mL, the same as your last lot, or a %.",
    "Give the dome volume, the liquid the cells come in, and the plate.",
    "Add your coating if you coat plates.",
    "When a new lot arrives, list your tube sizes and print the aliquot list."
  ],
  trouble: [
    ["The page says the dome is too dilute.", "The cells bring too much liquid. Spin them down and take off more supernatant, use smaller fragments in less medium, or lower the target."],
    ["My domes flatten or dissolve.", "Raise the final mg/mL, keep the gel cold until it is on the plate, set the domes upside down at 37 °C, and don't thaw an aliquot twice."],
    ["The coating solution set as a gel.", "Too much gel for a thin coat. Below about 3 mg/mL it stays liquid; a thin coat is usually well under 1 mg/mL."]
  ]
});
