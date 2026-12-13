/* Guided tour for 9.3 Tumor Growth Study Tracker. See assets/tour.js. */
(function () {
  function tab(t, sel) { return function () { if (window.LMT_TG) window.LMT_TG.tab(t); return typeof sel === "function" ? sel() : document.querySelector(sel); }; }
  LMTour.define({
    tool: "tumor-growth",
    num: "9.3",
    title: "Tumor Growth Study Tracker",
    url: "https://labmate.tools/tools/tumor-growth/",
    minutes: 5,
    pdf: "tumor-growth-tutorial.pdf",
    mount: ".lm-head",
    intro: "<p>We'll walk through the example study: 40 nude mice with HCT116 xenografts, randomized into four groups on Day 0 and now on day 21. You'll record a mouse at the cage, see the endpoint alerts, read TGI and send the data from phone to computer by QR code.</p>",
    need: [
      "Your animals' ear tags (and cages, if you like).",
      "Calipers and a balance: length, width and body weight for each mouse.",
      "The endpoints in your approved protocol (tumor volume, diameter, weight loss)."
    ],
    get: [
      "Tumor volume and change since last time the moment you type, with red and amber endpoint alerts.",
      "Groups randomized and balanced on tumor volume, with a reproducible seed.",
      "Growth curves, TGI and T/C with tests, the predicted endpoint day for every mouse, and time to endpoint.",
      "The study on your computer by QR code or file: no account, nothing uploaded."
    ],
    terms: [
      ["L × W² / 2", "The usual caliper formula: L is the longest diameter, W the one at right angles to it, in mm. Gives mm³."],
      ["Day 0", "The day treatment starts, usually the day of randomization. Study days count from it."],
      ["TGI", "Tumor growth inhibition: (1 − ΔT/ΔC) × 100. 100% means the treated tumors did not grow."],
      ["T/C", "Mean treated volume ÷ mean control volume on one day, in %."],
      ["Humane endpoint", "The tumor size, weight loss or condition at which a mouse must leave the study, set by your protocol."]
    ],
    prepare: function (a) { return a.click("#example").then(function () { return a.wait(300); }); },
    steps: [
      {
        el: "#studyBar",
        title: "One study per experiment",
        body: "<p>Studies live in this browser on this device. <kbd>+ NEW STUDY</kbd> starts one; the example is loaded now.</p>",
        tip: "Nothing is uploaded. Save the .json under SYNC now and then as a backup."
      },
      {
        el: tab("animals", "#animalTable"),
        title: "Animals and groups",
        body: "<p>Under <b>ANIMALS</b>: add tags as a range (M01–M40, five per cage) or paste a list, name the groups and pick the control. Status follows each mouse: on study, endpoint, found dead or excluded.</p>"
      },
      {
        el: tab("animals", "#thForm"),
        title: "Endpoints from your protocol",
        body: "<p>Defaults are 1,500 mm³, 20 mm and 20% weight loss, amber from 80% of the volume and 15% loss. Change them to your protocol's; changed values turn yellow.</p>",
        why: "Limits differ between institutions. The alerts are only as right as these numbers."
      },
      {
        el: tab("randomize", "#rzOut"),
        title: "Randomize on volume",
        body: "<p>Pick the day's measurements and the eligible range (80–220 mm³ in the example). <kbd>RANDOMIZE</kbd> sorts by volume, shuffles within blocks and keeps the best of 2,000 tries: the groups start with the same mean and spread.</p><p><kbd>APPLY</kbd> would assign the groups and set Day 0. The example is already randomized, so we don't apply.</p>",
        do: function (a) { return a.click("#tabs [data-tab=randomize]").then(function () { return a.set("#rzMin", "80"); }).then(function () { return a.set("#rzMax", "220"); }).then(function () { return a.set("#rzSeed", "4242"); }).then(function () { return a.click("#rzGo"); }); },
        doLabel: "RANDOMIZE"
      },
      {
        el: tab("record", "#recInputs"),
        title: "Record at the cage",
        body: "<p><b>RECORD</b> is made for a phone in a gloved hand: pick the tag, type length, width and weight, and <kbd>NEXT ANIMAL</kbd> goes to the next mouse not yet measured today. Enter moves between boxes.</p><p>Every keystroke is saved on the phone, signal or not.</p>",
        do: function (a) { return a.click("#tabs [data-tab=record]").then(function () { return a.set("#inL", "12.4"); }).then(function () { return a.set("#inW", "9.1"); }).then(function () { return a.set("#inBW", "21.6"); }); },
        doLabel: "TYPE A MOUSE"
      },
      {
        el: tab("record", "#recOut"),
        title: "Volume and alerts at once",
        body: "<p>12.4 × 9.1 mm is 513 mm³, with the change since the last measurement and the weight against baseline. Red means an endpoint is reached (a button marks the mouse as euthanized); amber means close, ulcerated, or predicted to reach the endpoint within 7 days.</p>"
      },
      {
        el: tab("results", "#chart"),
        title: "Growth curves",
        body: "<p>Group mean ± SEM by study day, or every animal, as volume, relative volume or body weight change. A group's curve stops once fewer than half its mice are measured, so the control curve doesn't sag when the biggest tumors leave.</p>"
      },
      {
        el: tab("results", "#tgiTable"),
        title: "TGI, T/C and tests",
        body: "<p>On the last day the control group still has half its mice: TGI, T/C, T/C on relative volume, and a Welch t-test against control with Holm correction. Drug A at 30 mg/kg: TGI about 87%.</p>"
      },
      {
        el: tab("results", "#watchTable"),
        title: "Who needs you next",
        body: "<p>The watch list sorts mice on study by what's coming: endpoints reached, then the date each tumor is predicted to reach " + "1,500 mm³ from its last four measurements, with doubling time and weight change.</p>",
        tip: "Use the predicted dates to plan euthanasia and tissue collection days."
      },
      {
        el: tab("sync", "#qrShow"),
        title: "Phone to computer by QR code",
        body: "<p>On the phone: <kbd>SHOW QR CODE</kbd> (today's changes, 7 days, or the whole study). On the computer: <kbd>SCAN WITH CAMERA</kbd>. Bigger studies cycle through a few codes. No internet needed.</p><p>Or save a .json and send it by AirDrop, email or a messaging app. Either way the copies merge: for each mouse and day, the newest edit wins.</p>"
      }
    ],
    own: [
      "Press <b>+ NEW STUDY</b> and name it.",
      "Under ANIMALS, add the tags, the groups and the control, and set your protocol's endpoints.",
      "Open the page on your phone once with signal, then RECORD at the cage.",
      "On randomization day, RANDOMIZE on that day's volumes and APPLY.",
      "Send the study to your computer under SYNC and read RESULTS."
    ],
    trouble: [
      ["The page doesn't open in the animal room.", "Open it once with signal first, on the same phone and browser. Then it opens offline."],
      ["The camera won't scan.", "Allow camera access for labmate.tools, hold the phone 20–30 cm from the screen, and turn the screen brightness up. Or use a .json file."],
      ["My curves stop early.", "A group curve stops when fewer than 50% of its mice are measured. Change it under ANIMALS › ENDPOINTS."],
      ["Two people edited the same mouse.", "The newer edit of that measurement wins when you merge; other measurements are kept from both."]
    ]
  });
})();
