/* Guided tour for 9.1 Rodent Dosing Sheet. See assets/tour.js. */
LMTour.define({
  tool: "dosing",
  num: "9.1",
  title: "Rodent Dosing Sheet",
  url: "https://labmate.tools/tools/dosing/",
  minutes: 4,
  mount: ".lm-head",
  fresh: ["labmate.dosing.v1"],
  intro: "<p>We'll dose ten mice with tamoxifen at 75 mg/kg IP in corn oil, with a vehicle group: a volume per animal rounded to the syringe, a check against volume limits, the recipe to prepare and a printed sheet.</p>",
  need: [
    "Today's body weights: ID, cage, group and weight in grams (paste from Excel).",
    "The route, the dose for each group (mg/kg), and either the solution's concentration or the mL/kg you dose at.",
    "The syringe you'll use, the vehicle, and how many days."
  ],
  get: [
    "The volume to give each animal, rounded to the syringe's graduations, with the dose error.",
    "Checks against volume limits for the species and route.",
    "How much drug to weigh and vehicle to mix, and a dosing sheet to print."
  ],
  terms: [
    ["mg/kg", "Milligrams of compound per kilogram of body weight. A 25 g mouse at 75 mg/kg gets 1.875 mg."],
    ["mL/kg", "Dose volume per kilogram. Limits depend on species and route (Diehl et al. 2001)."],
    ["Vehicle", "What the compound is dissolved or suspended in. The vehicle group gets it without the compound."],
    ["Overage", "Extra solution to cover syringe dead volume and losses."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(300); }); },
  steps: [
    {
      el: "#animals",
      title: "Paste the weights",
      body: "<p>One animal per line: <b>ID, cage, group, weight (g)</b>. A column block from Excel works; so does <kbd>OPEN CSV</kbd>. The example has 10 mice in two groups.</p>",
      tip: "One group only? Leave the Group column out."
    },
    {
      el: ".ds-opts",
      title: "Species, route and doses",
      body: "<p><b>MOUSE</b>, <b>IP</b>. Under <b>I KNOW THE</b>: CONCENTRATION if the solution is made (20 mg/mL here), or mL/kg TO GIVE if you dose at a fixed volume.</p><p>Each group's dose: Tamoxifen 75 mg/kg; Vehicle 0, which makes it a vehicle-only group.</p>"
    },
    {
      el: ".ds-opts-2",
      title: "Syringe and volume limits",
      body: "<p>Volumes are rounded to the syringe's graduations. The example starts on a 1 mL syringe, which can only give 0.01 mL steps: mouse M03 gets 5.3% more than its dose.</p><p>We switched to a <b>100 µL Hamilton</b>: every dose is now within 1%.</p>",
      why: "A mouse dose is often under 0.1 mL. Rounding it to the nearest 0.01 mL graduation can change the dose by 5% or more.",
      do: function (a) { return a.set("#syringe", "ham100"); },
      doLabel: "USE A HAMILTON"
    },
    {
      el: ".ds-prep",
      title: "Vehicle, days and overage",
      body: "<p>The vehicle (corn oil), or a mix of components that add up to 100%. Dosing from a stock? Tick <b>Dilute from a stock solution</b>.</p><p>Then <b>5 days</b>, once a day, <b>20%</b> overage; salt factor and purity if the compound needs them.</p>"
    },
    {
      el: ".ds-rtable",
      title: "Check every animal",
      body: "<p>Dose in mg, exact volume, the volume to give, mL/kg and a CHECK column: OK, ROUNDING, or over the volume limit.</p><p>Tap an animal to see its working.</p>"
    },
    {
      el: "#preps",
      title: "Prepare the solutions",
      body: "<p>For each group: what to weigh (tamoxifen) and each vehicle component to add, for all animals and days plus overage.</p>",
      tip: "Weigh again on each dosing day and print a new sheet. The recipe uses today's weights."
    },
    {
      el: function () { var b = document.getElementById("print"); return b && b.closest(".lm-sheet"); },
      title: "Print the dosing sheet",
      body: "<p>Fill in study, protocol number, compound and lot, date and operator, then <kbd>PRINT DOSING SHEET</kbd>. Tick <b>new page for each group</b> to hand groups out.</p><p><kbd>SAVE RECORD (.json)</kbd> above keeps the whole setup for next time.</p>"
    }
  ],
  own: [
    "Press <b>CLEAR</b> at the top right.",
    "Paste today's weights: ID, cage, group, weight.",
    "Set species, route, concentration (or mL/kg) and each group's dose.",
    "Pick your syringe; fix anything amber or red under CHECK.",
    "Set vehicle, days and overage, then print the sheet."
  ],
  trouble: [
    ["A volume is over the limit.", "Use a more concentrated solution, or split the dose. The CHECK column says by how much."],
    ["ROUNDING on small animals.", "Use a finer syringe, or dilute the solution so each dose fills more graduations."],
    ["My weights weren't read.", "Check the order: ID, cage, group, weight in grams, one animal per line."]
  ]
});
