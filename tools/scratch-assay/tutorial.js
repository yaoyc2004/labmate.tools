/* Guided tour + PDF guide for 8.3 Scratch Assay Analyzer. See assets/tour.js. */
/* wait until the example's 24 images are segmented (up to ~20 s on a slow phone) */
function saReady(a, n) {
  n = n || 0;
  if ((window.LMT_SA_TEST && window.LMT_SA_TEST.ready()) || n > 130) return a.wait(150);
  return a.wait(150).then(function () { return saReady(a, n + 1); });
}
LMTour.define({
  tool: "scratch-assay",
  num: "8.3",
  title: "Scratch Assay Analyzer",
  url: "https://labmate.tools/tools/scratch-assay/",
  minutes: 5,
  pdf: "scratch-assay-tutorial.pdf",
  mount: ".lm-head",
  intro: "<p>We'll analyse a wound healing assay with two conditions, three wells each, imaged at 0, 12, 24 and 48 h: pair the images into wells, check the gap the tool found in every image, correct one by hand, and read closure %, migration rate and half-closure time for each group.</p>",
  need: [
    "The images of every well at every time point (phase contrast or DIC; TIFF, PNG or JPG), named by well and time, e.g. DMSO-1_24h.tif.",
    "µm per pixel for your objective and camera, if you want widths in µm and rates in µm/h (optional).",
    "About 5 minutes."
  ],
  get: [
    "The cell-free gap drawn on every image, corrected wherever you need.",
    "Wound area, mean gap width, closure %, gap closure rate, front speed and time to half closure for every well and group (mean ± SD), with a Welch t-test against your control.",
    "A closure curve (SVG/PNG), overlay images as a ZIP, CSVs and a methods paragraph."
  ],
  terms: [
    ["Gap / wound", "The cell-free area the scratch left. It shrinks as cells migrate in from both sides."],
    ["Closure %", "(A₀ − Aₜ) ÷ A₀ × 100: how much of the starting gap area has filled in."],
    ["Gap closure rate", "How fast the mean gap width shrinks, in µm/h: the slope of width against time."],
    ["Front speed", "Half the gap closure rate: each of the two cell fronts moves this fast."],
    ["t½", "Time to 50% closure, interpolated between the images before and after it."],
    ["Sensitivity", "Moves the threshold between smooth (gap) and grainy (cells). Higher finds more gap."],
    ["Dice", "Overlap between two masks, from 0 (none) to 1 (identical); used to check the automatic gap against hand tracings."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return saReady(a); }); },
  steps: [
    {
      el: ".qp-load",
      title: "Drop all the images at once",
      body: "<p>Select every image of the experiment — all wells, all time points — and drop them here. TIFF (8- or 16-bit), PNG, JPG and BMP work.</p><p>For this tour we pressed <kbd>TRY THE EXAMPLE</kbd>: 24 simulated phase-contrast images.</p>",
      why: "Images are read in your browser and never uploaded, so unpublished data stay on your computer.",
      tip: "Name files like DMSO-1_0h.tif. Times written as 24h, 30min, 2d, T03 or a trailing number are all recognised.",
      do: function (a) { return a.click("#example").then(function () { return saReady(a); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#calBox",
      title: "µm per pixel",
      body: "<p>Type it, pick a preset you saved in the <b>Scale Bar Maker</b>, or let the tool read it from an ImageJ or OME-TIFF file. The example uses <b>0.65 µm/px</b> (10× objective).</p>",
      why: "Without it closure % and t½ still work, but widths and rates are in pixels and can't be compared between microscopes."
    },
    {
      el: "#pairSheet",
      title: "Check the wells and times",
      body: "<p>Each row is one well with the time points found in the file names. Wells with the same <b>group</b> name are replicates: here Control-1 to -3 and DrugX-1 to -3.</p>",
      tip: "Open EVERY IMAGE to fix a file that was paired wrong: change its well or time and it moves at once."
    },
    {
      el: "#setSheet",
      title: "Settings: usually leave them",
      body: "<p><b>THE SCRATCH</b> measures the scratch found in the 0 h image and, later, only open space inside it. Choose <b>EVERY OPEN AREA</b> for sparse cultures or scatter assays.</p><p><b>REFERENCE GROUP</b> and <b>COMPARE AT</b> set the t-test.</p>"
    },
    {
      el: "#grid",
      title: "Look at every image",
      body: "<p>One row per well, one column per time point. Blue is where the tool sees no cells, outlined in yellow; the corner shows closure % (or the width at 0 h).</p>",
      why: "Automatic segmentation is right most of the time, but you sign the paper: a glance at each image catches debris, out-of-focus fields and edges the tool missed."
    },
    {
      el: function () { var e = document.getElementById("editor"); return e && !e.hidden ? e : document.getElementById("reviewSheet"); },
      title: "Correct an image by hand",
      body: "<p>Tap an image to open it. Paint with <b>ADD GAP</b> over empty space the tool missed, or <b>ERASE</b> over cells it took for gap. <b>THIS IMAGE'S SENSITIVITY</b> changes the threshold for this image only; <kbd>UNDO</kbd> and <kbd>BACK TO AUTO</kbd> are there if you change your mind.</p>",
      tip: "Edited images get a ✎ and are counted in the methods paragraph and the CSV, so corrections stay traceable.",
      do: function (a) { var c = document.querySelector(".sa-cell:nth-of-type(2)") || document.querySelector(".sa-cell"); return c ? a.click(c).then(function () { return a.wait(500); }) : a.wait(0); },
      doLabel: "OPEN AN IMAGE"
    },
    {
      el: "#chart",
      title: "The closure curves",
      body: "<p>Mean ± SD closure % per group over time. Switch to <b>MEAN WIDTH</b> to see the gap in µm, or <b>EVERY WELL</b> to see the replicates.</p>"
    },
    {
      el: ".sa-res",
      title: "The numbers for each group",
      body: "<p>Closure % at each time point, the gap closure rate and front speed in µm/h, t½, and the comparison with the reference: difference in closure at the chosen time and in rate, each with a Welch t-test p value.</p>",
      why: "Here Drug X closes about half as fast as Control. n is the number of wells, which is what the t-test uses."
    },
    {
      el: ".sa-wres",
      title: "Check each well",
      body: "<p>Width and closure at every time point, the well's own rate and t½, and flags: <b>uneven scratch</b>, <b>gap widened</b>, <b>replicate off</b>, or t½ in italics when it was extrapolated.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Export and write it up",
      body: "<p><kbd>COPY TABLE</kbd> for Excel or Prism, the <kbd>IMAGES</kbd> / <kbd>WELLS</kbd> / <kbd>GROUPS</kbd> CSVs, the curve as SVG or PNG, <kbd>OVERLAYS ZIP</kbd> with every image and its outlined gap for the supplement, <kbd>PRINT REPORT / PDF</kbd> and <kbd>COPY METHODS</kbd>.</p>"
    }
  ],
  own: [
    "Image the same marked field of each well at every time point and name the files by well and time.",
    "Press <b>CLEAR</b> at the top right, then drop all images into <b>1 · IMAGES</b> and enter µm per pixel.",
    "In <b>2 · WELLS &amp; TIMES</b>, give replicate wells the same group name.",
    "In <b>4 · REVIEW</b>, look at every image and correct any that are wrong.",
    "Read closure %, rate and t½ per group; check the flagged wells.",
    "Export the table, the curve, the overlays and the methods paragraph."
  ],
  trouble: [
    ["All images end up in one well, or the times are missing.", "The file names don't contain a time the tool recognises. Add one (e.g. _24h) or set the well and time of each image under EVERY IMAGE."],
    ["The gap is found in the wrong place at 0 h.", "Usually a large empty area at the edge of the field. Erase it by hand, or crop the images to the scratch before loading."],
    ["Too much or too little is marked as gap.", "Move SENSITIVITY (all images) or THIS IMAGE'S SENSITIVITY (one image). Faint DIC images often need +3 to +6."],
    ["Closure is negative at a later time point.", "The field moved, cells peeled off at the edge, or the later image is out of focus. Look at both images and correct the mask, or leave the well out."],
    ["A 16-bit TIFF looks black or washed out.", "It is shown with its own contrast stretch, which does not affect the measurement. If it does not open at all, save it as an uncompressed TIFF or PNG in Fiji."]
  ]
});
