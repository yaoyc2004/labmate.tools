/* Guided tour for 4.1 Cryo Labels. See assets/tour.js. */
LMTour.define({
  tool: "cryo-labels",
  num: "4.1",
  title: "Cryo Labels",
  url: "https://labmate.tools/tools/cryo-labels/",
  minutes: 3,
  mount: ".hero",
  intro: "<p>We'll print two labels each for samples S001 to S048 on a 1.28 × 0.50 in cryo label sheet, and line the print up with your own printer.</p>",
  need: [
    "Your sample IDs: a range (S001–S048) or a list pasted from Excel.",
    "The label sheet you have: the label size and labels per sheet are on the box.",
    "A laser printer (thermal label printers are not supported)."
  ],
  get: [
    "A PDF laid out in millimetres for your sheet, with ID, date and a third line or a QR code.",
    "A calibration page and offsets, so the print lands on the labels."
  ],
  terms: [
    ["Pitch", "From one label's left (or top) edge to the next one's. Measure across 5 labels and divide by 5."],
    ["Offset", "How far to shift the whole print to land on the labels. Positive X moves it right, positive Y down."],
    ["Actual size", "Printing at 100%. “Fit to page” shrinks the layout and the labels no longer line up."]
  ],
  prepare: function (a) {
    return a.click("#modeRange")
      .then(function () { return a.set("#prefix", "S"); })
      .then(function () { return a.set("#from", "001"); })
      .then(function () { return a.set("#to", "048"); })
      .then(function () { return a.set("#copies", "2"); })
      .then(function () { return a.set("#sheet", "l-85"); });
  },
  steps: [
    {
      el: function () { var h = document.getElementById("s1"); return h && h.closest("section"); },
      title: "Your samples",
      body: "<p><b>RANGE</b>: a prefix and a from–to: S + 001 to 048 gives S001 … S048 (leading zeros are kept). <b>PASTE LIST</b>: one ID per line, from Excel or a .csv file.</p><p><b>2 copies</b> per ID, placed side by side. Line 2 is today's date; line 3 is the same on every label (a project, your initials).</p>",
      tip: "Coming from Plate Layout? Its CRYO LABELS FOR THESE SAMPLES button fills the list for you."
    },
    {
      el: function () { var s = document.getElementById("sheet"); return s && s.closest("label"); },
      title: "Match the sheet",
      body: "<p>Pick the sheet that matches the size on your box: <b>1.28 × 0.50 in, 5 × 17 = 85</b> per sheet here, for 1.5–2 mL tubes.</p>",
      why: "The layout is in millimetres for that sheet. The wrong sheet puts every label off by a little more each row."
    },
    {
      el: "#geomBox",
      title: "Sheet geometry",
      body: "<p>Margins, label size and pitch in mm. <b>ESTIMATED</b> means the spacing hasn't been checked on paper yet. Editing any value switches to a custom sheet, saved in this browser.</p>"
    },
    {
      el: function () { var s = document.getElementById("template"); return s && s.closest("label"); },
      title: "What goes on each label",
      body: "<p><b>3 LINES</b> (ID, date, line 3), <b>ID + QR</b>, or <b>ID ONLY · LARGE</b>. Text size fits itself down to 6 pt, and long IDs can wrap onto two lines.</p>"
    },
    {
      el: function () { var h = document.getElementById("s3"); return h && h.closest("section"); },
      title: "Align to your printer (once)",
      body: "<p>Print the calibration page on plain paper, hold it over a blank label sheet against the light, and enter how far the crosses are from the label centres. The offsets are saved for this sheet.</p>",
      why: "Every printer feeds paper a little differently. A 1 mm shift is enough to cut the ID off a 12 mm label."
    },
    {
      el: "#sheetFrame",
      title: "Preview",
      body: "<p>The labels as they fall on the sheet. 96 labels need two sheets; flip pages with ◀ ▶.</p>"
    },
    {
      el: "#status",
      title: "Check before printing",
      body: "<p><b>PASS: all 96 labels fit.</b> Below: sheets needed, empty labels left on the last sheet, and the offset applied.</p>"
    },
    {
      el: function () { var b = document.getElementById("downloadPdf"); return b && b.parentNode; },
      title: "Download and print",
      body: "<p><kbd>DOWNLOAD PDF →</kbd> and print at <b>Actual size / 100%</b>, never “Fit to page”. Feed each label sheet only once.</p>",
      tip: "Tick <b>Draw label outlines</b> for a test print on plain paper first."
    }
  ],
  own: [
    "Enter a range or paste your list of IDs.",
    "Set copies, date and line 3.",
    "Pick the label sheet that matches your box.",
    "Once per printer: print the calibration page and enter the offsets.",
    "<b>DOWNLOAD PDF</b> and print at actual size."
  ],
  trouble: [
    ["Top-left labels are right, bottom-right are off.", "The spacing is wrong, not the offset. Fix the pitch under Sheet geometry."],
    ["Everything is shifted the same way.", "Enter that shift under 03 — ALIGN TO YOUR PRINTER."],
    ["Text is cut off.", "Use ID ONLY · LARGE, let long IDs wrap, or a shorter line 3."]
  ]
});
