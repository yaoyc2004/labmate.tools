/* Guided tour for 6.1 Poster Check. See assets/tour.js. */
LMTour.define({
  tool: "poster-check",
  num: "6.1",
  title: "Poster Check",
  url: "https://labmate.tools/tools/poster-check/",
  minutes: 3,
  mount: ".hero",
  needsCdn: true,     // the samples are drawn with jsPDF and read with pdf.js (tests: LMT_CDN_MODULES)
  intro: "<p>We'll check a sample poster made at half size against a 48 × 36 in print on a 48 × 42 in board, then see what happens when the file is the wrong shape, and get an email for the print shop.</p>",
  need: [
    "Your poster file: PDF, PPTX, PNG or JPG. It is read on this computer and never uploaded.",
    "The print size you will order, and the board size from the conference page."
  ],
  get: [
    "Whether the file prints at that size: shape, orientation, board fit, image resolution and text size once printed.",
    "What to set text to in your file to print at a given size.",
    "A checklist PDF and an email to send the print shop."
  ],
  terms: [
    ["Scale", "Print size ÷ file size. A 24 × 18 in file printed at 48 × 36 in is scaled 200%."],
    ["PPI", "Pixels per inch of a picture once printed. Under about 150 it can look soft from close up."],
    ["Aspect ratio", "Width to height (4:3, 16:9). If the file and the print differ, there is blank space or something is cut."],
    ["Board", "The space you are given at the venue. A limit, not a size you must fill."]
  ],
  prepare: function (a) { return a.click('[data-sample="half"]').then(function () { return a.wait(3000); }); },
  steps: [
    {
      el: "#drop",
      title: "Your file",
      body: "<p>Drop the PDF, PPTX, PNG or JPG you will send to the printer. It is read here and never uploaded, so it's safe for unpublished work.</p><p>For the tour we pressed the <kbd>HALF-SIZE</kbd> sample.</p>"
    },
    {
      el: "#fileInfo",
      title: "What was read",
      body: "<p>The page size (<b>24 × 18 in</b>, 4:3, landscape), the page boxes, the fonts, and the smallest and most common text size in the file (9 and 12 pt).</p>"
    },
    {
      el: function () { var h = document.getElementById("s2"); return h && h.closest("section"); },
      title: "Print size and board",
      body: "<p>The size you will order (<b>48 × 36 in</b>) and the board limit from the conference page (<b>48 × 42 in</b>). Leave the board blank if the conference doesn't say.</p>"
    },
    {
      el: "#verdict",
      title: "The verdict",
      body: "<p><b>PASS: prints at 200%.</b> A smaller file is normal; ask the print shop to scale it proportionally.</p>"
    },
    {
      el: "#checks",
      title: "Every check",
      body: "<p>Shape, orientation, fit on the board, the lowest image resolution once printed (170 PPI), and the text size once printed: 9 pt × 2 = 18 pt, 12 pt × 2 = 24 pt.</p>",
      why: "Text that looks fine on screen can be too small to read from a metre away once printed. The check works it out at the real print size."
    },
    {
      el: function () { var h = document.getElementById("s3"); return h && h.closest("section"); },
      title: "Text size lookup",
      body: "<p>Want text printed at 28 pt? At 200%, set it to <b>14 pt</b> in your file. The common guide shows title, headings, body and captions in your file's own sizes.</p>"
    },
    {
      el: function () { var c = document.getElementById("choice"); return c && !c.hidden ? c : document.getElementById("verdict"); },
      title: "When the shape is wrong",
      body: "<p>We loaded the <b>WRONG SHAPE</b> sample: a 16:9 slide for a 4:3 print. Pick how to handle it:</p><p><b>FIT</b> (×3.60): nothing is cut, 4.5 in blank top and bottom. <b>FILL</b> (×4.80): no blank space, but 8 in is cut off each side.</p>",
      why: "If you don't tell the print shop which one, they choose, and a cut-off logo or a blank band is a surprise on the day.",
      do: function (a) { return a.click('[data-sample="wide"]').then(function () { return a.wait(3000); }); },
      doLabel: "LOAD WRONG SHAPE"
    },
    {
      el: function () { var b = document.getElementById("downloadPdf"); return b && b.parentNode; },
      title: "Checklist PDF",
      body: "<p><kbd>DOWNLOAD CHECKLIST PDF</kbd> keeps every check on paper. Colour profile, bleed, transparency and spelling can't be judged in a browser; they go on the list as questions for the print shop.</p>"
    },
    {
      el: function () { var h = document.getElementById("emailTitle"); return h && h.closest("section"); },
      title: "Email the print shop",
      body: "<p>A message with the print size, the scale or the fit/fill choice, and the questions to ask. Edit it, then <kbd>COPY MESSAGE</kbd> or open it in your mail app.</p><p>Attach the checklist PDF and your poster yourself: this page never sends anything.</p>"
    }
  ],
  own: [
    "Drop your poster file into 01 — YOUR FILE.",
    "Set the print size you'll order and the board size from the conference.",
    "Fix anything not marked PASS; choose FIT or FILL if the shape differs.",
    "Use the text size lookup for any text you're unsure of.",
    "Download the checklist PDF and send the email to the print shop."
  ],
  trouble: [
    ["My file has several pages or slides.", "Pick the poster under PAGE TO CHECK. A .pptx that won't open: save it again from PowerPoint, or export it to PDF."],
    ["Images flagged as low resolution.", "Replace them with the original, larger files, then export again."],
    ["Fonts not embedded.", "Export to PDF with “embed fonts” (or PDF/A); standard PDF fonts are usually fine."]
  ]
});
