/* Guided tour for 5.1 Cell Count & Seeding. See assets/tour.js. */
LMTour.define({
  tool: "cell-seeding",
  num: "5.1",
  title: "Cell Count & Seeding",
  url: "https://labmate.tools/tools/cell-seeding/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-cellseed-v1"],
  intro: "<p>We'll go from hemocytometer counts to a seeding mix: two corner squares counted after a 1:1 trypan blue mix, then 10 000 cells per well into 60 wells of a 96-well plate.</p>",
  need: [
    "Your hemocytometer counts (live and dead per large corner square), or a count from an automated counter.",
    "How you mixed the cells with trypan blue.",
    "The plate or flask, cells per well, and medium per well."
  ],
  get: [
    "Live cells per mL and the viability.",
    "How much cell suspension and medium to mix, and what to put in each well."
  ],
  terms: [
    ["Large corner square", "One of the four 1 × 1 mm squares at the corners of the grid: 0.1 µL under the coverslip, so cells per square × 10⁴ = cells per mL."],
    ["Trypan blue", "A dye that enters dead cells only. Clear cells are live, blue cells are dead."],
    ["Dilution factor", "How much the cells were diluted before counting. 10 µL cells + 10 µL dye = ×2."],
    ["Viability", "Live ÷ (live + dead)."]
  ],
  steps: [
    {
      el: "#modeSeg",
      title: "What do you have?",
      body: "<p><b>HEMOCYTOMETER COUNTS</b>: raw counts from the grid. <b>A CELL COUNT</b>: a number from an automated counter, typed in directly.</p>"
    },
    {
      el: "#hemo",
      title: "Count the corner squares",
      body: "<p>Type the live (clear) cells in each large corner square you counted, and the dead (blue) ones if you want viability.</p><p>The example: 52 and 48 live in squares 1 and 2, a mean of <b>50 per square</b>. Squares 3 and 4 are optional.</p>",
      why: "Counting more squares averages out the uneven spread of cells over the grid."
    },
    {
      el: "#hemoDil",
      title: "How you diluted the cells",
      body: "<p><b>TRYPAN BLUE MIX</b>: 10 µL cells + 10 µL dye is ×2 (the 1 : 1 button). Diluted a dense culture before that? Turn on <b>PRE-DILUTION</b>; the two are multiplied.</p>",
      why: "Forgetting the dye dilution halves your count, so you would seed twice as many cells."
    },
    {
      el: "#countOut",
      title: "Live cells per mL",
      body: "<p><b>1 × 10⁶ live cells/mL</b> = 50 per square × 2 (dye) × 10⁴. Viability 92.6%.</p>",
      tip: "Type how many mL you have under <b>You have</b> and press <kbd>LOG FOR DOUBLING TIME →</kbd> to send the count to the doubling-time worksheet."
    },
    {
      el: ".cs-seed",
      title: "What you want to seed",
      body: "<p>Pick the vessel (96-well here), the cells per well (<b>1e4</b>, or per cm²), how many wells (<b>60</b>), the medium per well (<b>100 µL</b>) and the extra to make (<b>10%</b>).</p>",
      tip: "Scientific notation works: 5e4 = 50 000."
    },
    {
      el: "#ans",
      title: "Mix and plate",
      body: "<p>Mix <b>660 µL</b> of cells with <b>5.94 mL</b> of medium, then put 100 µL in each of the 60 wells.</p>",
      why: "Cells settle in the tube within minutes. Mix gently between wells or the last wells get more cells than the first."
    },
    {
      el: "#slip",
      title: "The seeding slip",
      body: "<p>Suspension, medium, total, per-well volume and cells per well. <kbd>PRINT</kbd> gives it on paper for the hood.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Type your corner-square counts (or switch to A CELL COUNT).",
    "Set the trypan blue mix, and the pre-dilution if you made one.",
    "Pick the vessel, cells per well, number of wells and volume per well.",
    "Mix suspension and medium as shown and plate."
  ],
  trouble: [
    ["“Too dense” warning.", "Over about 200 cells per square is hard to count. Pre-dilute the cells 1:10 and turn on PRE-DILUTION."],
    ["The cell suspension volume is bigger than the total.", "Your cells are too dilute for that density. Spin them down and resuspend in less medium, or seed fewer cells."],
    ["I seed per cm², not per well.", "Switch the unit next to the cells to seed to per cm²; the well area comes from the vessel."]
  ]
});
