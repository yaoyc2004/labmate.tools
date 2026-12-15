/* Guided tour for 7.4 Cell Sorting Planner. See assets/tour.js. */
LMTour.define({
  tool: "sort-planner",
  num: "7.4",
  title: "Cell Sorting Planner",
  url: "https://labmate.tools/tools/sort-planner/",
  minutes: 3,
  pdf: "sort-planner-tutorial.pdf",
  mount: ".lm-head",
  fresh: ["lm-sort-v1"],
  intro: "<p>We'll plan a sort of CD4 T cells and Tregs from a mouse spleen on a BD FACSAria with the 70 µm nozzle: how many cells to stain, how long to book, which tubes to bring.</p>",
  need: [
    "The populations you sort, how many cells you need of each and how frequent each is (from a pilot stain or the literature).",
    "Which sorter and nozzle your core will use. Ask them for their event rate and sample concentration if you can."
  ],
  get: [
    "How many cells to stain, the volume to resuspend them in, the sort time and how long to book the sorter.",
    "A collection tube per population with its preload, the antibody tests to stain, and a sort request to print for the core."
  ],
  terms: [
    ["Frequency", "The share of live single cells in your gate. 30 × 60 means 60% of a 30% parent: 18%."],
    ["Recovery", "The share of target cells that end up in the tube. Plan on about 50% in a purity sort."],
    ["Event rate", "Cells per second through the sorter. Bigger nozzles run slower."],
    ["Sheath per 10⁶ sorted", "Every sorted cell brings a drop of sheath fluid with it, which fills and dilutes the collection tube."]
  ],
  steps: [
    {
      el: "#pops",
      title: "What you need",
      body: "<p><b>1 × 10⁶</b> CD4 T cells and <b>2 × 10⁵</b> Tregs. Type the gate frequencies along the hierarchy: Tregs are <b>30 × 60 × 10</b>, 10% of CD4 T cells that are 60% of T cells that are 30% of live cells: 1.8%.</p>",
      tip: "Numbers can be typed as 2e5, 2×10^5, 200k or 0.2M."
    },
    {
      el: ".rc-grid.is-4",
      title: "Live cells, recovery and extra",
      body: "<p><b>80%</b> of events are live single cells, plan on <b>50%</b> recovery and stain <b>25%</b> extra.</p>",
      why: "Clumps, dead cells, aborts and losses in washing all eat into the cells you get. Planning on half is what many cores advise."
    },
    {
      el: '.term[data-term="nozzle"]',
      title: "Sorter and nozzle",
      body: "<p>FACSAria, <b>70 µm</b>: 18,000 events/s at 2 × 10⁷ cells/mL fill in from published core facility guidance. The line below names the sources; type your core's numbers over them.</p>",
      tip: "Give a cell diameter and the page says which nozzle is the smallest that fits."
    },
    {
      el: "#ans",
      title: "Cells to stain",
      body: "<p>Tregs are the rarer population, so they set the number: 2 × 10⁵ ÷ (1.8% × 80% × 50%) = 2.78 × 10⁷, plus 25% = <b>3.47 × 10⁷ cells</b>. Book <b>2 h 30 min</b>.</p>"
    },
    {
      el: "#cards",
      title: "Sample, time and antibodies",
      body: "<p>Resuspend in <b>1.74 mL</b>, sort for <b>32 min</b>, and stain <b>35 tests</b> at 10⁶ cells per 100 µL. <kbd>SEND TO STAINING COCKTAIL</kbd> takes the tests to 7.3 to work out the antibodies.</p>"
    },
    {
      el: "#popOut",
      title: "Collection tubes",
      body: "<p>One tube per population, sized for the sheath that comes with the sorted cells, with its preload of collection medium and how far the sheath dilutes the serum.</p>"
    },
    {
      el: "#bookOut",
      title: "The booking",
      body: "<p>Start-up, compensation, tube set-up, the sort, sample changes and cleaning add up to 2 h 9 min, rounded up to <b>2 h 30 min</b>. Tick purity checks above to add 5 min per tube.</p>",
      why: "The set-up and cleaning often take longer than the sort itself. Ask your core which of these steps they include in a booking."
    },
    {
      el: "#cmpOut",
      title: "Every nozzle",
      body: "<p>The same plan on each nozzle of this sorter: a 100 µm nozzle would take 1 h 36 min to sort the same cells.</p>"
    },
    {
      el: "#sheet",
      title: "The sort request",
      body: "<p>Fill in the lab, date, sample and biosafety, then <kbd>PRINT SORT REQUEST</kbd> or save it as a PDF to send to the core.</p>"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right.",
    "List each population, its gate frequencies and the cells you need.",
    "Set live single cells, recovery and extra.",
    "Pick your sorter and nozzle, and type your core's event rate and concentration if they differ.",
    "Send the panel from Panel Designer, or type it, then print the sort request."
  ],
  trouble: [
    ["The number of cells is huge.", "A rare population drives it. Check the frequency, pre-enrich (for example with magnetic beads), or sort in yield mode first."],
    ["My core uses different numbers.", "Type their event rate, sample concentration and times over the defaults: they are only starting points."],
    ["The sample is more than 4 mL.", "Raise the sample concentration if your cells allow it, or split the sample over several tubes."]
  ]
});
