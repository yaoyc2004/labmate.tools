/* Guided tour for 3.1 RPM ↔ g Calculator. See assets/tour.js. */
LMTour.define({
  tool: "rpm-to-g",
  num: "3.1",
  title: "RPM ↔ g Calculator",
  url: "https://labmate.tools/tools/rpm-to-g/",
  minutes: 2,
  mount: ".lm-head",
  fresh: ["lm-rpm-v1"],
  intro: "<p>A protocol says 12 000 × g, your centrifuge only shows rpm. We'll find the setting, then translate someone else's rpm to your rotor.</p>",
  need: [
    "Your rotor radius (on the rotor, its lid, or in the manual).",
    "The force or speed the protocol asks for."
  ],
  get: [
    "The rpm to set for a given × g, or the × g of a given rpm.",
    "The rpm on your rotor that matches a protocol written for another centrifuge."
  ],
  terms: [
    ["× g (RCF)", "Relative centrifugal force: how many times stronger than gravity. It depends on speed and radius."],
    ["rpm", "Revolutions per minute. The same rpm gives more force on a larger rotor."],
    ["Rotor radius", "From the centre of the rotor to the bottom of the tube (r max), in cm or mm."]
  ],
  steps: [
    {
      el: "#solveSeg",
      title: "Pick what you want",
      body: "<p><b>RPM</b> if the protocol gives × g and you need the setting; <b>× g</b> if you know the rpm and want the force.</p>"
    },
    {
      el: '.term[data-term="r"]',
      title: "Rotor radius",
      body: "<p>The example rotor is <b>8.4 cm</b>. It is printed on most rotors or lids, or listed in the manual (as r max).</p>",
      why: "Force grows with the radius, so the same rpm on a bigger rotor spins harder. Without the radius, rpm means little."
    },
    {
      el: "#form",
      title: "Type the force",
      body: "<p>The protocol asks for <b>12 000 × g</b>. Type it in the force box; the rpm fills in.</p>"
    },
    {
      el: "#ans",
      title: "Set the centrifuge",
      body: "<p><b>11 300 rpm</b> on an 8.4 cm rotor gives 12 000 × g. Rounded to a setting you can dial in.</p>",
      tip: "Many centrifuges can show × g (RCF) directly. Check the display settings."
    },
    {
      el: '.term[data-term="prpm"]',
      title: "Match another lab's protocol",
      body: "<p>Protocol written as <b>13 000 rpm</b> for someone else's centrifuge? Enter their rpm and their rotor radius (7.3 cm here).</p>"
    },
    {
      el: "#matchSay",
      title: "Same force on your rotor",
      body: "<p>13 000 rpm on their 7.3 cm rotor is 13 793 × g. On your 8.4 cm rotor the same force is <b>12 120 rpm</b>.</p>",
      why: "Copying the rpm from a protocol written for a different rotor would spin your samples at a different force."
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Enter your rotor radius.",
    "Pick RPM or × g under SOLVE FOR and type the other value.",
    "For a protocol in rpm from another centrifuge, use <b>Match another centrifuge</b>."
  ],
  trouble: [
    ["I can't find the radius.", "Search the rotor model and “r max”. Or measure from the centre of the rotor to the bottom of a tube in its holder."],
    ["The rpm is above what my centrifuge can do.", "Your rotor can't reach that force. Use a rotor with a larger radius or a different centrifuge."]
  ]
});
