/* Guided tour for 5.3 Blot Densitometry. See assets/tour.js. */
LMTour.define({
  tool: "blot-densitometry",
  num: "5.3",
  title: "Blot Densitometry",
  url: "https://labmate.tools/tools/blot-densitometry/",
  minutes: 4,
  mount: ".hero",
  intro: "<p>We'll quantify a sample western blot: six lanes, a target protein and β-actin, one band over-exposed on purpose. You'll see how the boxes go on, what the checks catch, and how the numbers are normalised.</p>",
  need: [
    "The original image from the imager, unadjusted: a 16-bit TIFF is best.",
    "The lane names, left to right (the marker lane left out).",
    "Which row is the target and which is the loading control."
  ],
  get: [
    "Background-corrected band intensities, divided by the loading control and relative to a reference lane.",
    "Checks for saturated bands and backgrounds that sit on a band.",
    "A project file with the image and every box, a CSV, an ImageJ macro and a methods paragraph."
  ],
  terms: [
    ["Integrated density", "The sum of the pixel values inside a box: the amount of signal in the band."],
    ["Local background", "An equal-size box next to each band. Its mean (or median) is taken off every pixel of the band."],
    ["Saturated", "Pixels at the detector's maximum. The real signal was higher, so the band is underestimated."],
    ["Loading control", "A protein expected to be equal in every lane (β-actin, GAPDH), used to correct for loading differences."]
  ],
  prepare: function (a) { return a.click("#sampleBtn").then(function () { return a.wait(1200); }); },
  steps: [
    {
      el: "#drop",
      title: "Open the original image",
      body: "<p>Drop the file from the imager here, or choose it. A saved <b>.blot.json</b> project opens here too. The image is read on this computer and never uploaded.</p><p>For this tour we pressed <kbd>SAMPLE BLOT</kbd>.</p>",
      why: "Exported JPGs or images with contrast adjusted have lost the raw values. Only the original file gives numbers you can compare.",
      do: function (a) { return a.click("#sampleBtn").then(function () { return a.wait(1200); }); },
      doLabel: "LOAD THE SAMPLE"
    },
    {
      el: "#fileInfo",
      title: "Check what was read",
      body: "<p>Type (grey 16-bit), the range of values, how many pixels sit at the minimum or maximum, and whether the bands are dark on light or light on dark.</p>"
    },
    {
      el: function () { var h = document.getElementById("s2"); return h && h.closest("section"); },
      title: "Lanes",
      body: "<p>The number of lanes, the <b>reference lane</b> (set to 1.0) and the sample names, one per line. Leave out the marker lane.</p>",
      tip: "Names can come straight from Protein Loading with its QUANTIFY THE BLOT → button."
    },
    {
      el: "#rows",
      title: "One row per protein",
      body: "<p>Press <kbd>PLACE ROW</kbd>, then click the middle of the first band and of the last band: a box goes on every lane, evenly spaced. Set each row's <b>ROLE</b>: Protein X is the target, normalised to β-actin, the loading control.</p><p>The sample comes with both rows placed.</p>"
    },
    {
      el: function () { var h = document.getElementById("s4"); return h && h.closest("section"); },
      title: "How to measure",
      body: "<p><b>DARK ON LIGHT</b> for most chemiluminescence exports, <b>LIGHT ON DARK</b> for fluorescence scans. <b>BACKGROUND</b>: mean or median of the box next to each band.</p>",
      why: "The median ignores a speck or a scratch in the background box."
    },
    {
      el: "#stage",
      title: "Fine-tune the boxes",
      body: "<p>Drag any box to move it, or select it and use the arrow keys (Shift = 10 px). The dashed box above each band is its background.</p><p>The <b>DISPLAY ONLY</b> sliders change what you see, not the numbers.</p>"
    },
    {
      el: "#checks",
      title: "Read the checks",
      body: "<p><b>SATURATED</b>: lane 6 of Protein X has 677 pixels at the detector limit. That band is underestimated: re-image with a shorter exposure.</p><p>The other checks pass: the file has raw values, and no background box sits on a band.</p>",
      why: "A saturated band can't show how much stronger it really is, so its ratio to the control is too low."
    },
    {
      el: function () { return document.querySelector(".res-box") || document.getElementById("results"); },
      title: "The results",
      body: "<p>For each band: raw integrated density, background, corrected value, ÷ the loading control, and <b>RELATIVE</b> to the reference lane. siRNA 2 is at 0.26 of the control.</p><p>Click a row to select its box on the image.</p>"
    },
    {
      el: function () { var b = document.getElementById("dlProject"); return b && b.parentNode; },
      title: "Save and export",
      body: "<p><kbd>SAVE PROJECT FILE</kbd> keeps the image, every box and the settings, so the same numbers can be reopened. <kbd>CSV</kbd> has every intermediate value; <kbd>IMAGEJ MACRO</kbd> draws the same boxes in Fiji; <kbd>COPY METHODS</kbd> gives a methods paragraph.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b>, then drop the original image (16-bit TIFF if you can).",
    "Set the number of lanes, the reference lane and the names.",
    "Place one row per protein; set the target's NORMALISE TO the loading control.",
    "Fix anything the checks mark, such as saturated bands.",
    "<b>SAVE PROJECT FILE</b> and export the CSV."
  ],
  trouble: [
    ["A band is SATURATED.", "Re-image with a shorter exposure. The tool can't correct over-exposure."],
    ["Background box sits on a band.", "Switch the row to BG BELOW (or ABOVE), or move the band boxes."],
    ["My image is an 8-bit JPG.", "Export the original from the imager software instead; 8-bit files saturate easily and lose detail."]
  ]
});
