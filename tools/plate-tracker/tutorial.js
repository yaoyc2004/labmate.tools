/* Guided tour for 1.1 Plate Tracker. See assets/tour.js.
   The page holds a live plate the user may be pipetting: the tour only points at things and changes nothing. */
LMTour.define({
  tool: "plate-tracker",
  num: "1.1",
  title: "Plate Tracker",
  url: "https://labmate.tools/tools/plate-tracker/",
  minutes: 2,
  mount: "#frame",
  strip: "A 2-minute guided tour of the tracker. It only points; your plate is not touched.",
  intro: "<p>A walk around the bench tracker: how to tick wells off as you pipette, run each reagent as a round, use a multichannel, skip blanks, and set a plate right on an iPad screen. The tour only points; it doesn't touch your plate.</p>",
  need: [
    "A 96- or 384-well plate and the reagents you'll add, in order.",
    "Optional: a layout from Plate Layout, and an iPad to lay the plate on."
  ],
  get: [
    "A plate where every well you've filled is marked, so you never lose your place.",
    "A PASS ✓ per round and a log of when each round finished."
  ],
  terms: [
    ["Round", "One reagent added to the plate. Up to 8 per plate, each with its own colour."],
    ["Skip", "A well that doesn't get this reagent (a blank). It is left out of the count."],
    ["1:1", "The plate drawn at its real size on a tablet, so you can set the physical plate on top."]
  ],
  steps: [
    {
      el: ".pt-format",
      title: "96 or 384",
      body: "<p>Pick the plate format at the top. Each format keeps its own plates.</p>"
    },
    {
      el: "#plateTabs",
      title: "Plates",
      body: "<p>Working on several plates? <kbd>+ NEW</kbd> adds one (up to 12 per format); tap a plate to switch. Each keeps its own rounds.</p>"
    },
    {
      el: "#rounds",
      title: "One round per reagent",
      body: "<p>Name the round after what you are adding: tap its name to edit. <kbd>+ ADD ROUND</kbd> starts the next reagent, up to 8 per plate.</p>"
    },
    {
      el: "#plate",
      title: "Tap each well as you fill it",
      body: "<p>Tap a well when you pipette into it; drag to paint several. Tap again to un-mark. The thick ring is the next well.</p>",
      why: "Clear liquid in a clear plate looks the same filled or empty. Marking as you go is the only way to be sure after an interruption."
    },
    {
      el: "#markNext",
      title: "Or press MARK NEXT",
      body: "<p>The big button fills in order, so your eyes can stay on the plate. <kbd>↓ BY COL</kbd> at the top switches between column and row order. <kbd>UNDO</kbd> takes back the last mark.</p>"
    },
    {
      el: function () { var s = document.getElementById("scopes"); return s && s.closest(".pt-group"); },
      title: "Multichannel and blanks",
      body: "<p><b>ROW</b> or <b>COL</b>: a tap, or MARK NEXT, marks the whole line at once. <b>SKIP</b>: tap the wells that don't get this reagent; they leave the count, and the next round starts with them skipped.</p>"
    },
    {
      el: ".pt-progress",
      title: "Count to PASS",
      body: "<p>Wells done out of wells to fill. When every well is in, the round shows <b>PASS ✓</b>; then <kbd>NEXT ROUND →</kbd>.</p><p>The <b>ROUND LOG</b> below keeps when each round passed; <kbd>COPY LOG</kbd> pastes it into your notebook.</p>"
    },
    {
      el: "#opBtn",
      title: "Plate on an iPad",
      body: "<p><kbd>1:1</kbd> draws the plate at its real size. Calibrate once against the plate's edges (or a bank card), set the plate on the screen, and use the <b>MOVE NEXT</b> arrows to put the next well exactly where you are.</p>",
      tip: "Laid the plate out in Plate Layout? Its TRACK IN PLATE TRACKER button brings it here: empty wells come in skipped and the next well shows its sample name."
    }
  ],
  own: [
    "Pick 96 or 384 and name the first round after your reagent.",
    "Tap each well as you pipette, or press MARK NEXT.",
    "Use ROW / COL for a multichannel, SKIP for blanks.",
    "At PASS ✓, go to the next round.",
    "<b>COPY LOG</b> into your notebook at the end."
  ],
  trouble: [
    ["I marked the wrong well.", "Tap it again to un-mark, or press UNDO."],
    ["The 1:1 plate doesn't match my plate.", "Recalibrate against the plate's edges; standard SLAS plates all share one footprint."],
    ["I need a fresh plate.", "+ NEW adds a plate; RESET at the top clears them."]
  ]
});
