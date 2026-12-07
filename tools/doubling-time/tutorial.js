/* Guided tour for 5.4 Doubling Time & Growth Rate. See assets/tour.js. */
LMTour.define({
  tool: "doubling-time",
  num: "5.4",
  title: "Doubling Time & Growth Rate",
  url: "https://labmate.tools/tools/doubling-time/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["labmate.doublingTime.v1"],
  intro: "<p>We'll read five example cultures, from HEK293 to a Jurkat flask that was split halfway, as doubling times, growth rates and an overall figure per cell line.</p>",
  need: [
    "Live cell counts at the start and end of each interval, counted the same way.",
    "The time between the counts (hours or days), or the clock times.",
    "Any split you made in between (1:4 → 4)."
  ],
  get: [
    "Fold change, number of doublings, doubling time and growth rate μ for every row.",
    "Cumulative doublings and an overall doubling time per cell line.",
    "CSV, a reopenable record and a printed worksheet."
  ],
  terms: [
    ["N₀ / N", "Live cells at the start and at the end of the interval."],
    ["Doubling time", "t × ln 2 ÷ ln(N ÷ N₀): how long the population takes to double, on average over the interval."],
    ["μ (growth rate)", "ln(N ÷ N₀) ÷ t, per hour. Not the same as doublings per hour (μ = that × ln 2)."],
    ["Split ×", "If you passaged 1:4 during the interval, the end count is multiplied by 4."]
  ],
  steps: [
    {
      el: ".dt-opts",
      title: "How you logged the counts",
      body: "<p><b>TIME AS</b>: an interval, or the date and time of each count. <b>INTERVAL IN</b>: hours or days. <b>COUNTS ARE</b>: total cells in the vessel, or cells/mL.</p>",
      why: "Cells/mL only works if the culture volume didn't change. Total cells (cells/mL × mL) is always safe."
    },
    {
      el: "#inTable",
      title: "One row per culture and interval",
      body: "<p>Name, live count at the start (N₀), at the end (N), any split, the interval and a note.</p><p>Row 5, Jurkat, was split <b>1:4</b> at 24 h, so <b>SPLIT ×</b> is 4.</p>",
      tip: "Rows with the same name and a trailing passage number (HEK293 · P14, · P15) are grouped as one cell line below."
    },
    {
      el: "#importBox",
      title: "Or paste from Excel",
      body: "<p><b>PASTE OR IMPORT</b> takes one culture per line from Excel, a CSV file, or a saved .growth.json record.</p>"
    },
    {
      el: "#outTable",
      title: "Read the results",
      body: "<p>Fold, doublings, doubling time and μ per row. HEK293 P14: ×8 in 72 h = 3 doublings = <b>24 h</b>.</p><p>The CHECK column flags anything to look at, such as a split that was applied.</p>"
    },
    {
      el: "#work",
      title: "Open a row to see the working",
      body: "<p>Tap a result row. We opened row 5, Jurkat: 4.2 × 10⁵ × split 4 = 1.68 × 10⁶, fold 5.6, so a doubling time of <b>19.3 h</b>, with the range if the counts are ±10% off.</p>",
      why: "Two counts only give an average over the interval. The ±10% range shows how much a counting error moves the answer.",
      do: function (a) { return a.click("#outRows tr:nth-child(5)"); },
      doLabel: "OPEN ROW 5"
    },
    {
      el: "#sumWrap",
      title: "One figure per cell line",
      body: "<p>Rows of the same line are chained: HEK293 over 142 h, 5.85 cumulative doublings, an overall doubling time of <b>24.3 h</b>.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Keep the record",
      body: "<p><kbd>COPY TABLE</kbd> or <kbd>CSV</kbd> for Excel, <kbd>SAVE RECORD (.json)</kbd> to reopen it here, <kbd>PRINT WORKSHEET</kbd> for the notebook.</p>",
      tip: "Counting with Cell Count &amp; Seeding? Its LOG FOR DOUBLING TIME button starts and ends rows here for you."
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Choose interval or date &amp; time, hours or days, total cells or cells/mL.",
    "Add one row per culture and interval, with the split if you passaged.",
    "Tap a row to check the working; read the per-line summary.",
    "<b>SAVE RECORD (.json)</b> so you can add the next passage later."
  ],
  trouble: [
    ["The doubling time is negative or blank.", "N is smaller than N₀. Check the counts, and whether a split is missing."],
    ["Numbers look too fast after a passage.", "Without the split, the cells you threw away are not counted. Enter SPLIT × or start a new row at the split."],
    ["Cells/mL rows disagree with the flask.", "The volume changed (medium added or removed). Use total cells instead."]
  ]
});
