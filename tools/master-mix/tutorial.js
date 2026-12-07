/* Guided tour for 2.1 Master Mix Calculator. See assets/tour.js. */
LMTour.define({
  tool: "master-mix",
  num: "2.1",
  title: "Master Mix Calculator",
  url: "https://labmate.tools/tools/master-mix/",
  minutes: 3,
  mount: ".lm-head",
  fresh: ["lm-mastermix-v1"],
  intro: "<p>We'll scale a 20 µL qPCR reaction to 24 wells with 10% extra, leave the cDNA out of the mix, and split it into one mix per gene.</p>",
  need: [
    "Your reaction recipe: each reagent and its volume in one reaction (from the kit manual).",
    "How many reactions: every sample, control and replicate."
  ],
  get: [
    "The volume of each reagent for the whole mix, with the water worked out.",
    "How much mix to put in each well, and what to add separately.",
    "A table to paste into your notebook, or a one-page bench sheet."
  ],
  terms: [
    ["Master mix", "Everything shared by all reactions, mixed once and dispensed, instead of pipetting each reagent into every well."],
    ["Overage", "Extra mix to cover what stays in tips and tubes. 10% or one or two extra reactions is common."],
    ["IN MIX", "Ticked: the reagent goes into the master mix. Unticked: you add it to each well yourself (usually the template)."]
  ],
  steps: [
    {
      el: ".mm-presets",
      title: "Start from an example or a blank table",
      body: "<p><b>qPCR · 20 µL</b> and <b>PCR · 25 µL</b> fill a typical recipe; <b>Blank</b> starts empty. The tour uses the qPCR example.</p>",
      tip: "These are examples only. Change the rows to match your kit's manual."
    },
    {
      el: '.term[data-term="n"]',
      title: "Number of reactions",
      body: "<p>Count every sample, control and replicate: here <b>24</b>.</p>"
    },
    {
      el: '.term[data-term="over"]',
      title: "Add overage",
      body: "<p><b>10%</b> extra, or switch to a number of extra reactions. The mix is made for 26.4 reactions.</p>",
      why: "Some mix stays in every tip and on the tube wall. Without overage the last wells come up short."
    },
    {
      el: '.term[data-term="vol"]',
      title: "Reaction volume and water",
      body: "<p>Total volume per reaction, <b>20 µL</b>. With <b>Top up with water</b> ticked, the water is whatever the reagents don't fill: 6.4 µL per reaction here.</p>"
    },
    {
      el: "#table",
      title: "The reagent table",
      body: "<p>Type each reagent and its volume in <b>one</b> reaction. The right column is the amount for the whole mix.</p><p><b>Template (cDNA)</b> has <b>IN MIX</b> unticked: it counts toward the 20 µL but you add it to each well yourself.</p>",
      why: "Samples differ well to well, so they can't go into a shared mix."
    },
    {
      el: "#ans",
      title: "Read the answer",
      body: "<p>Make <b>475.2 µL</b> of mix, put <b>18 µL</b> in each well, then add 2 µL of template.</p><p><kbd>COPY TABLE</kbd> pastes into Excel or your notebook; <kbd>PRINT</kbd> gives a bench sheet.</p>"
    },
    {
      el: "#targetsBox",
      title: "Several genes? One mix each",
      body: "<p>Open <b>SEVERAL TARGETS?</b> and list the genes or primer pairs, one per line. We added GAPDH, IL6 and TNF.</p><p>You now get <b>3 × 475.2 µL</b> mixes with the same recipe, each with its own primers.</p>",
      do: function (a) { return a.open("#targetsBox").then(function () { return a.set("#targets", "GAPDH\nIL6\nTNF"); }); },
      doLabel: "ADD 3 GENES"
    },
    {
      el: "#slip",
      title: "Check the summary",
      body: "<p>Reactions with overage, total mix, mix per well, what to add after, and how many mixes to make.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right, or start from qPCR, PCR or Blank.",
    "Type each reagent and its volume per reaction; untick IN MIX for the template.",
    "Set the number of reactions, the overage and the reaction volume.",
    "List your targets if you run several genes.",
    "<b>COPY TABLE</b> or <b>PRINT</b> and make the mix."
  ],
  trouble: [
    ["The water comes out negative.", "The reagents add up to more than the reaction volume. Check the volumes per reaction, or raise the reaction volume."],
    ["My primers are added separately per gene.", "List the genes under SEVERAL TARGETS? and keep the primers in the table: each mix gets its own pair."],
    ["The total doesn't match my kit.", "Make sure every volume is per reaction, not for the whole kit or plate."]
  ]
});
