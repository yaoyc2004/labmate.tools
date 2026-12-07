/* Guided tour for 8.1 Scale Bar. See assets/tour.js. */
LMTour.define({
  tool: "scale-bar",
  num: "8.1",
  title: "Scale Bar",
  url: "https://labmate.tools/tools/scale-bar/",
  minutes: 4,
  mount: ".hero",
  intro: "<p>We'll put the same 50 µm scale bar on a batch of five sample images: calibrate from a stage micrometer, check each image, fix one where the bar doesn't show, and export with a record of where the µm per pixel came from.</p>",
  need: [
    "The images, exported at full size (PNG, JPG, TIFF).",
    "The pixel size for that objective, camera, binning and zoom, or an image of a stage micrometer to measure it."
  ],
  get: [
    "A copy of every image with the same scale bar, at the right length.",
    "A CSV record: file, µm/px, where it came from, bar length in µm and px.",
    "A legend sentence for the figure."
  ],
  terms: [
    ["µm/px", "How many micrometres one pixel covers. It depends on the objective, camera, binning and zoom, not on the image size."],
    ["Stage micrometer", "A slide with a ruler of known divisions (often 10 µm), imaged to measure µm/px."],
    ["Calibration", "Where the µm/px came from: typed in, measured, or estimated from the camera."]
  ],
  prepare: function (a) { return a.click("#sampleBtn").then(function () { return a.wait(1200); }); },
  steps: [
    {
      el: "#drop",
      title: "Add the images",
      body: "<p>Drop all images from one set-up at once, or choose them. They are opened on this computer and never uploaded.</p><p>For the tour we pressed <kbd>SAMPLE BATCH</kbd>: a stage micrometer and four fictional micrographs at 0.5 µm/px.</p>"
    },
    {
      el: "#stripBox",
      title: "The batch",
      body: "<p>Every image with its status. Tap one to look at it in the preview.</p>"
    },
    {
      el: function () { var h = document.getElementById("s2"); return h && h.closest("section"); },
      title: "Calibrate once per set-up",
      body: "<p><b>I KNOW µm/px</b>: type it from the acquisition software or Fiji. <b>MEASURE</b>: draw a line over a known length. <b>CAMERA</b>: an estimate from the camera pixel and the objective.</p><p>The sample was measured: 800 px = 400 µm on the micrometer, so <b>0.5 µm/px</b>.</p>",
      why: "The objective alone doesn't give the pixel size; the camera, binning and zoom change it too. A measured or recorded value is the only one to trust."
    },
    {
      el: "#stage",
      title: "Measure on the micrometer",
      body: "<p>In MEASURE mode, drag a line across the ruler and type the known length. Drag the ends to adjust; the nudge buttons move them one pixel.</p>",
      tip: "Measure across many divisions (400 µm, not 10 µm): a one-pixel error then matters less."
    },
    {
      el: "#savePreset",
      title: "Save it as a preset",
      body: "<p>Name the objective, camera and binning and save. Next time, pick the preset instead of measuring again. Presets are kept in this browser.</p>"
    },
    {
      el: function () { var h = document.getElementById("s3"); return h && h.closest("section"); },
      title: "Style the bar",
      body: "<p>Length <b>AUTO</b> picks a round length (50 µm here), or set a fixed one. Corner, colour, label, font and background are the same on every image. Thickness, text size and margin scale with each image.</p>"
    },
    {
      el: "#checks",
      title: "Check each image",
      body: "<p>The summary said one image to look at. We opened <b>brightfield_field03.jpg</b>: <b>CONTRAST LOW</b>. The white bar sits on a bright background and can't be seen.</p>",
      do: function (a) { return a.click(function () { return document.querySelectorAll("#strip button")[3]; }).then(function () { return a.wait(300); }); },
      doLabel: "OPEN THAT IMAGE"
    },
    {
      el: function () { var b = document.querySelector('[data-box="dark"]'); return b && b.parentNode; },
      title: "Fix the contrast",
      body: "<p>We picked a <b>DARK</b> background box behind the bar. Contrast now passes on every image, and the batch is <b>READY</b>.</p>",
      tip: "An OUTLINE, or another corner, works too.",
      do: function (a) { return a.click('[data-box="dark"]'); },
      doLabel: "ADD A DARK BOX"
    },
    {
      el: "#perImage",
      title: "One image is different?",
      body: "<p><b>THIS IMAGE USES</b>: the batch value, the scale stored in the file, or its own µm/px. Drag the bar in the preview to move it on this image only.</p>"
    },
    {
      el: function () { var b = document.getElementById("downloadZip"); return b && b.parentNode; },
      title: "Export",
      body: "<p><kbd>DOWNLOAD ALL (ZIP + CSV)</kbd>: every image with its bar, calibration.csv and your settings. <kbd>COPY LEGEND</kbd> gives the sentence for the figure. Originals are never changed.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR ALL</b> and drop your images.",
    "Calibrate: type the µm/px, measure a stage micrometer, or pick a saved preset.",
    "Set the bar length, corner and style.",
    "Fix any image marked CHECK.",
    "<b>DOWNLOAD ALL (ZIP + CSV)</b> and copy the legend."
  ],
  trouble: [
    ["My .czi / .nd2 / .lif won't open.", "Export a TIFF from Fiji or the microscope software first, at full size."],
    ["The scale in the file doesn't match.", "The file says one µm/px and your calibration another. Check which is right before exporting."],
    ["The images were resized.", "µm/px only holds for full-size exports. Calibrate on images of the same size."]
  ]
});
