/* Guided tour for 8.2 Microscopy Nyquist Calculator. See assets/tour.js. */
LMTour.define({
  tool: "nyquist",
  num: "8.2",
  title: "Microscopy Nyquist Calculator",
  url: "https://labmate.tools/tools/nyquist/",
  minutes: 4,
  mount: ".lm-head",
  intro: "<p>We'll check whether a widefield set-up, a Nikon 60× oil objective on a Hamamatsu ORCA-Fusion camera, samples fine enough for EGFP and mCherry, and find what to change when it doesn't. Every step shows where to click and why it matters.</p>",
  need: [
    "Which microscope: widefield, confocal, spinning disk or two-photon.",
    "The objective (magnification and NA, printed on its barrel) and the camera or scan settings you use.",
    "The dyes or fluorescent proteins you image."
  ],
  get: [
    "Your pixel size on the sample and the pixel size Nyquist asks for, for each channel.",
    "Whether you are undersampled, at Nyquist or oversampled, and ways to fix it with the hardware you have.",
    "The z step for a stack, the field of view, and a µm/px value to send to the Scale Bar tool."
  ],
  terms: [
    ["Nyquist sampling", "To record detail of a given size, the pixel must be at most about half that size (2.3× smaller, to be safe)."],
    ["Undersampled", "Pixels too big: fine detail is lost and can't be brought back, even by deconvolution."],
    ["Oversampled", "Pixels smaller than needed: no extra detail, but more light per image and a smaller field of view."],
    ["NA", "Numerical aperture of the objective. Higher NA = finer resolution, so it needs smaller pixels."],
    ["Pixel on the sample", "The camera pixel divided by the total magnification (objective × any adapter)."],
    ["Binning", "Adding 2 × 2 camera pixels into one. Brighter and faster, but pixels twice as big."],
    ["Airy unit (AU)", "Confocal pinhole size relative to the spot the objective makes. 1 AU is the usual setting."]
  ],
  prepare: function (a) { return a.click("#clear").then(function () { return a.wait(300); }); },
  steps: [
    {
      el: function () { var s = document.getElementById("s1"); return s && s.nextElementSibling; },
      title: "Pick the kind of microscope",
      body: "<p><b>MODE</b>: WIDEFIELD (camera), CONFOCAL (point scanning), SPINNING DISK or TWO-PHOTON. The rest of the page changes to ask for the right detector.</p><p>Leave <b>STAND · TUBE LENS</b> on <i>same maker as the objective</i> unless the objective sits on another maker's microscope.</p>",
      why: "Each kind of microscope makes a different-sized spot, so Nyquist asks for a different pixel size."
    },
    {
      el: function () { var e = document.getElementById("objBrand"); return e && e.closest(".lm-sheet"); },
      title: "Choose the objective",
      body: "<p>Pick the maker and the model: the magnification, NA, immersion and design tube lens fill in from the maker's spec (the source is linked under it). Or type them from the barrel.</p><p>The example: Nikon Plan Apo λD 60× oil, NA 1.42.</p>",
      tip: "Use one often? <kbd>SAVE TO MY OBJECTIVES</kbd> keeps it in this browser for next time."
    },
    {
      el: "#camBox",
      title: "Choose the camera",
      body: "<p>Pick the camera: its pixel size and sensor fill in. Set <b>BINNING</b> if you use it, and the <b>CAMERA ADAPTER</b> (the C-mount or relay magnification, 1× if none).</p><p>The example: Hamamatsu ORCA-Fusion, 6.5 µm pixels, 2304 × 2304, no binning, 1× adapter.</p>",
      tip: "On a confocal this box asks for the scan field, frame size, zoom and pinhole instead."
    },
    {
      el: function () { return document.getElementById("chRows").closest(".lm-sheet"); },
      title: "Add your channels",
      body: "<p>Pick each dye or protein: its peak excitation and emission fill in. Type the laser line or filter centre you really use if it differs. <kbd>+ ADD CHANNEL</kbd> for more.</p><p>The example: EGFP and mCherry.</p>",
      why: "Shorter wavelengths resolve finer detail, so the bluest channel usually sets the pixel size you need."
    },
    {
      el: function () { return document.getElementById("zstep").closest(".lm-sheet"); },
      title: "Z stack (optional)",
      body: "<p>If you take stacks, type your <b>Z STEP</b> and the <b>STACK DEPTH</b>: the page checks the step against Nyquist in z and counts the slices.</p>"
    },
    {
      el: "#ans",
      title: "Read the verdict",
      body: "<p>The example: <b>undersampled 1.21×</b>. Each pixel covers 108 nm of the sample; Nyquist for EGFP needs 89 nm or less.</p><p>The line under it already says the fix: a 1.5× camera adapter gives 72 nm.</p>",
      why: "Undersampling throws away detail for good. 1.2× is mild, but for spots, filaments or deconvolution it matters."
    },
    {
      el: "#kpis",
      title: "The numbers at a glance",
      body: "<p><b>PIXEL ON SAMPLE</b> with the total magnification, <b>NYQUIST XY</b> and which channel sets it, the <b>FIELD OF VIEW</b> in µm, and the largest <b>Z STEP</b> for a stack.</p>"
    },
    {
      el: function () { return document.getElementById("chOut").closest("table"); },
      title: "Each channel",
      body: "<p>For every channel: the wavelengths used, the lateral and axial resolution, and the pixel and z step Nyquist asks for. EGFP needs 89 nm pixels, mCherry 107 nm: the shorter wavelength sets the limit.</p>"
    },
    {
      el: "#notes",
      title: "Ways to fix it",
      body: "<p>Changes that reach Nyquist with this objective and camera: here a 1.5× adapter (72 nm), or a 2.5× adapter with 2 × 2 binning (87 nm). The notes also say what each costs: a bigger adapter shrinks the field of view by the same factor.</p>"
    },
    {
      el: function () { var e = document.getElementById("adapter"); return e && e.closest(".term"); },
      title: "Try a change",
      body: "<p>Type a new value and the whole page updates. We set the <b>CAMERA ADAPTER</b> to <b>1.5×</b>.</p>",
      do: function (a) { return a.set("#adapter", "1.5").then(function () { return a.wait(300); }); },
      doLabel: "SET 1.5×"
    },
    {
      el: "#ans",
      title: "Check again",
      body: "<p>Now <b>at Nyquist</b>: 72 nm pixels against the 89 nm EGFP needs. The field of view drops from 250 to 166 µm across, the price of the extra magnification.</p>",
      why: "Every change is a trade between detail, field of view, light and speed. Seeing the numbers side by side makes the choice easy."
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Keep the settings",
      body: "<p><kbd>COPY SETTINGS</kbd> for your notebook or methods, <kbd>PRINT CARD</kbd> to tape next to the microscope, <kbd>COPY SHARE LINK</kbd> for a colleague. <kbd>USE µm/px IN SCALE BAR →</kbd> sends the pixel size to the Scale Bar tool.</p>",
      tip: "Your objective or camera isn't in the list? Use SUBMIT TO THE LIBRARY below and it will be added."
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right.",
    "Pick the mode, then your objective (or type its magnification and NA).",
    "Pick your camera with its binning and adapter, or your confocal's zoom and frame size.",
    "Pick your dyes, and type your z step if you take stacks.",
    "Read the verdict; if undersampled, try the changes in the notes.",
    "Save your objective and camera to <b>MY HARDWARE</b>, and copy or print the settings."
  ],
  trouble: [
    ["My objective or camera isn't listed.", "Choose the nearest maker and type the values from the barrel or datasheet. Then send it in with SUBMIT TO THE LIBRARY."],
    ["Undersampled, and no adapter to hand.", "On a confocal, raise the zoom. On a camera, turn off binning, or move to a higher-NA, higher-magnification objective."],
    ["Strongly oversampled.", "You are spending light and field of view for nothing. Bin 2 × 2, or zoom out on a confocal."],
    ["The objective is on another maker's stand.", "Set STAND · TUBE LENS to that stand: the real magnification differs from the number on the barrel."],
    ["Which channel to trust?", "The shortest-wavelength channel needs the smallest pixels. Sample for that one."],
    ["Z step too big.", "Use the Z STEP Nyquist gives, at least where you need 3-D detail or will deconvolve."]
  ]
});
