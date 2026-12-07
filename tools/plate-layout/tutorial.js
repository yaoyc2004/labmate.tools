/* Guided tour for 1.2 Plate Layout. See assets/tour.js. */
LMTour.define({
  tool: "plate-layout",
  num: "1.2",
  title: "Plate Layout",
  url: "https://labmate.tools/tools/plate-layout/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-platelayout-v1"],
  intro: "<p>We'll lay out 24 samples and two controls in triplicate on a 96-well plate, then keep the outer wells empty and watch the layout move on to a second plate.</p>",
  need: [
    "Your sample names, one per line (a column copied from Excel works).",
    "Your controls, and how many replicates of everything."
  ],
  get: [
    "A plate map you can print, with the well list on page 2.",
    "A CSV of plate, well, sample, type and replicate for qPCR or plate reader software."
  ],
  terms: [
    ["Replicates across / down", "Side by side in a row (A1, A2, A3) or one above the other in a column (A1, B1, C1)."],
    ["Fill order", "BY COL fills A1, B1, C1… down the columns; BY ROW fills A1, A2, A3… along the rows."],
    ["Edge effect", "Outer wells evaporate faster and warm up differently, which can shift their readings."]
  ],
  steps: [
    {
      el: "#fmtSeg",
      title: "96 or 384 wells",
      body: "<p>Pick the plate. The example uses a <b>96-well</b> plate.</p>"
    },
    {
      el: function () { var s = document.getElementById("samples"); return s && s.closest(".pl-field"); },
      title: "Paste the samples",
      body: "<p>One name per line. Here S01 to S24. The count updates as you paste.</p>"
    },
    {
      el: function () { var s = document.getElementById("controls"); return s && s.closest(".pl-field"); },
      title: "Add controls",
      body: "<p>NTC and Positive in the example. With <b>Repeat controls on every plate</b> ticked, each plate gets its own set.</p>"
    },
    {
      el: function () { return document.querySelectorAll(".pl-row2")[0]; },
      title: "Replicates and direction",
      body: "<p><b>3</b> replicates, going <b>→ ACROSS</b>: each sample takes three wells side by side.</p>",
      tip: "Using a multichannel down the plate? ↓ DOWN puts replicates in a column."
    },
    {
      el: function () { return document.querySelectorAll(".pl-row2")[1]; },
      title: "Fill order and controls",
      body: "<p><b>BY COL</b> fills down the columns first. Controls go <b>FIRST</b> or <b>LAST</b>; here they are last.</p>"
    },
    {
      el: "#plate",
      title: "The plate map",
      body: "<p>Every well with its sample; colours match the key below. Tap any well to keep it empty (a cracked well, or one saved for later): the layout flows around it.</p>"
    },
    {
      el: "#stats",
      title: "Leave the outer wells empty",
      body: "<p>We ticked <b>Leave outer wells empty</b>. 78 wells no longer fit in the 60 inner wells, so the layout carries on to <b>plate 2</b>. Use the tabs above the plate to switch.</p>",
      why: "Edge wells evaporate faster. Leaving them empty (or filled with buffer) keeps them from skewing your results.",
      do: function (a) { return a.click("#skipEdges"); },
      doLabel: "SKIP THE EDGES"
    },
    {
      el: function () { var b = document.getElementById("print"); return b && b.parentNode; },
      title: "Print or export",
      body: "<p><kbd>PRINT</kbd>: the plate maps, with the well list on page 2. <kbd>DOWNLOAD CSV</kbd>: Plate, Well, Sample, Type, Replicate. <kbd>COPY MAP</kbd> and <kbd>COPY WELL LIST</kbd> paste into Excel.</p>"
    },
    {
      el: "#sendRow",
      title: "Send it on",
      body: "<p><kbd>TRACK IN PLATE TRACKER</kbd> to tick wells off as you pipette, <kbd>MASTER MIX FOR THESE WELLS</kbd>, or <kbd>CRYO LABELS FOR THESE SAMPLES</kbd>.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Pick 96 or 384 wells and paste your samples and controls.",
    "Set replicates, direction, fill order and where controls go.",
    "Tick Leave outer wells empty if you want; tap any well to keep it empty.",
    "<b>PRINT</b> or <b>DOWNLOAD CSV</b>."
  ],
  trouble: [
    ["The layout runs onto a second plate.", "Too many wells for one plate. Use fewer replicates, a 384-well plate, or use the edge wells."],
    ["I want a well left empty.", "Tap it on the plate map. Tap again to use it."],
    ["My instrument needs a different CSV layout.", "Download the CSV and rearrange the columns in Excel; every well is one row."]
  ]
});
