/* Guided tour for 5.6 SDS-PAGE Gel Recipe Calculator. See assets/tour.js. */
LMTour.define({
  tool: "sds-page-gel",
  num: "5.6",
  title: "SDS-PAGE Gel Recipe Calculator",
  url: "https://labmate.tools/tools/sds-page-gel/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-gel-v1"],
  intro: "<p>We'll cast four 1.0 mm Mini-PROTEAN gels, two at 10% and two at 12%, with a 4% stacking gel: every component in the order you add it.</p>",
  need: [
    "Your casting plates and spacer thickness (or the inside width and height of the glass).",
    "The resolving gel percentages and how many gels of each.",
    "Your stock solutions (30% or 40% acrylamide, Tris, SDS, APS); set once."
  ],
  get: [
    "A recipe card for each gel mix, in order of addition, with APS and TEMED last.",
    "How much to pour per gel, and the total to make with overage."
  ],
  terms: [
    ["Resolving gel", "The lower gel that separates proteins by size. Higher % for smaller proteins."],
    ["Stacking gel", "The low-% gel on top, at pH 6.8, that lines the proteins up before they enter the resolving gel."],
    ["APS / TEMED", "Start polymerisation. Add them last and pour straight away."],
    ["37.5:1", "Acrylamide to bis-acrylamide ratio of the stock."]
  ],
  steps: [
    {
      el: '.term[data-term="sys"]',
      title: "Your plates",
      body: "<p>Pick the casting plates: <b>Mini-PROTEAN, 1.0 mm</b> here. For anything else, choose <b>Other plates</b> and enter the inside width, height and spacer.</p>",
      why: "The cassette volume sets how much gel to mix. Too little and the last gel is short; too much and it's wasted."
    },
    {
      el: ".rc-block",
      title: "Resolving gels",
      body: "<p>One row per percentage, with the number of gels: <b>10% × 2</b> and <b>12% × 2</b>. The quick buttons add 8, 10, 12 or 15%.</p>"
    },
    {
      el: '.term[data-term="stk"]',
      title: "Stacking gel and fill height",
      body: "<p>Stacking <b>4%</b>. The resolving gel fills <b>75%</b> of the cassette, the stacking gel the rest: 4.20 + 1.40 mL per gel here.</p>"
    },
    {
      el: '.term[data-term="over"]',
      title: "Overage and rounding",
      body: "<p><b>10%</b> extra for what stays in the tube and pipette, and each mix rounded up to a volume that's easy to measure (0.5 mL).</p>"
    },
    {
      el: "#stocksBox",
      title: "Your stocks (once)",
      body: "<p>Open <b>STOCKS &amp; FINAL CONCENTRATIONS</b> and set your acrylamide (30% or 40%, and its ratio), Tris, SDS and APS stocks. They are kept in this browser for next time.</p>",
      why: "A 40% stock used as if it were 30% gives a gel a third stronger than you meant."
    },
    {
      el: "#ans",
      title: "What to make",
      body: "<p>4 gels, 25.5 mL in all: 9.5 mL of each resolving mix and 6.5 mL of stacking gel. <kbd>COPY RECIPE</kbd> or <kbd>PRINT</kbd>.</p>"
    },
    {
      el: "#out",
      title: "Follow the cards",
      body: "<p>Each card is in order of addition: water, Tris, acrylamide, SDS, then APS and TEMED just before pouring. Tick each line as you add it.</p><p>Overlay the resolving gel with water or isopropanol while it sets, then pour the stacking gel and insert the comb.</p>"
    }
  ],
  own: [
    "Pick your plates (or enter their size).",
    "Add a row for each resolving gel percentage and the number of gels.",
    "Set the stacking %, overage and rounding.",
    "Once: set your stocks under 2 · YOUR STOCKS.",
    "<b>PRINT</b> the recipe and tick off each component."
  ],
  trouble: [
    ["The gel didn't set.", "Make 10% APS fresh (or use frozen single-use aliquots), and check the TEMED is not old."],
    ["It set in the tube.", "APS and TEMED went in too early. Add them last and pour within a few minutes."],
    ["Bands are smiling or blurry.", "Check the running buffer strength and that the stacking gel is pH 6.8 (0.5 M Tris stock)."]
  ]
});
