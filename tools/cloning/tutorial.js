/* Guided tour for 2.6 Cloning Reaction Calculator. See assets/tour.js. */
LMTour.define({
  tool: "cloning",
  num: "2.6",
  title: "Cloning Reaction Calculator",
  url: "https://labmate.tools/tools/cloning/",
  minutes: 4,
  mount: ".lm-head",
  fresh: ["labmate.cloning.v1"],
  intro: "<p>We'll set up a NEBuilder HiFi assembly of a 1.1 kb PCR insert into a 5.2 kb pET vector: the molar ratio, the µL of each fragment, the master mix and the incubation.</p>",
  need: [
    "The assembly system and kit (ligation, Gibson / HiFi, Golden Gate).",
    "Each fragment's length in bp and its concentration (NanoDrop ng/µL, or nM).",
    "How much vector you want in the reaction (or the total pmol)."
  ],
  get: [
    "The µL of each fragment at the right molar ratio, plus water and master mix.",
    "Warnings with the number that fixes them (dilute, scale up, use less DNA).",
    "The incubation, a master mix for several reactions, and a printable sheet."
  ],
  terms: [
    ["pmol", "Amount of DNA molecules. ng → pmol = ng × 1000 ÷ (bp × 650)."],
    ["Molar ratio", "Insert molecules per vector molecule. 1:2 means a 2-fold molar excess of each insert."],
    ["Vector / insert", "The backbone that is opened, and the pieces that go into it."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(300); }); },
  steps: [
    {
      el: ".cl-opts",
      title: "Pick the assembly and kit",
      body: "<p><b>LIGATION</b> for sticky or blunt ends, <b>GIBSON / HIFI</b> for overlaps, <b>GOLDEN GATE</b> for a one-tube Type IIS reaction. The kit sets the master mix and the incubation.</p><p>The example: <b>NEBuilder HiFi</b>, 20 µL.</p>"
    },
    {
      el: ".cl-opts-2",
      title: "How much DNA",
      body: "<p>Set it by the <b>vector in ng</b> (as most protocols say, 50 ng here) or by the <b>total pmol</b> in the tube.</p><p><b>PROTOCOL IN FORCE</b> shows the rule for this kit: 2–3 fragments, 2-fold excess of each insert, 0.03–0.2 pmol in total.</p>",
      why: "Too much DNA lowers efficiency, too little gives few colonies. Each kit has its own window."
    },
    {
      el: ".cl-ftable",
      title: "Your fragments",
      body: "<p>Each fragment's name, role, length and concentration. One row is the <b>VECTOR</b>.</p><p>The <b>RATIO</b> starts at what the protocol asks for (2 for the insert here); type over it if you want another.</p>",
      tip: "Paste a list (name, bp, concentration) under <b>PASTE A LIST</b> for many fragments."
    },
    {
      el: "#work",
      title: "See the working",
      body: "<p>Tap a fragment row to see how its volume is worked out: 50 ng/µL of a 5200 bp vector is 0.0148 pmol/µL, so 50 ng is <b>1 µL</b>.</p>"
    },
    {
      el: "#ans",
      title: "Pipette",
      body: "<p>1 µL vector + 0.8 µL insert + 8.2 µL water + 10 µL master mix. Volumes are rounded to what you can pipette, and the sentence below gives the ratio you really get (1.89×).</p>"
    },
    {
      el: "#slip",
      title: "Master mix for several reactions",
      body: "<p>Set <b>REACTIONS</b> and <b>OVERAGE</b> to scale up the shared components for several assemblies.</p>"
    },
    {
      el: "#incub",
      title: "Incubate and transform",
      body: "<p>50 °C for 15 min, then on ice, then transform 2 µL. Up to 60 min can help a stubborn assembly.</p>",
      tip: "Anything in 3 · MIX marked amber or red comes with the fix: a dilution, a larger reaction or less DNA."
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Pick the assembly, kit and reaction volume.",
    "Type each fragment's length and concentration; mark the vector.",
    "Set the vector ng (or total pmol); fix any amber or red warning.",
    "<b>COPY RECIPE</b> or <b>PRINT SHEET</b>."
  ],
  trouble: [
    ["A fragment needs under 0.5 µL.", "Dilute it as suggested in 3 · MIX, so you pipette a volume you can trust."],
    ["The fragments don't fit in the reaction.", "They are too dilute. Use a larger reaction, less DNA, or concentrate the fragments."],
    ["My insert is very short.", "Under 200 bp the ratio goes up to 5-fold for HiFi; the tool sets it when the length is typed."]
  ]
});
