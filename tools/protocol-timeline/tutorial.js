/* Guided tour for 10.1 Protocol Timeline Planner. See assets/tour.js. */
LMTour.define({
  tool: "protocol-timeline",
  num: "10.1",
  title: "Protocol Timeline Planner",
  url: "https://labmate.tools/tools/protocol-timeline/",
  minutes: 4,
  mount: ".lm-head",
  intro: "<p>We'll plan two western blots run side by side: when to start each one, when you're needed at the bench, and how the overnight primary fits your working day. Every step shows where to click and why it matters.</p>",
  need: [
    "Your protocol's steps with their times, or one of the built-in templates.",
    "When you want to start, or when it has to be done by.",
    "How many samples or groups you run in parallel, and how many people are at the bench."
  ],
  get: [
    "A clock-time schedule for every group, staggered so two groups never need you at once.",
    "A chart and an agenda of what to do when, with waits stretched to keep hands-on work in your working day.",
    "Bench mode with countdowns, calendar events, a printable bench card and a share link."
  ],
  terms: [
    ["Hands-on step", "A step that needs you the whole time (loading a gel, assembling a sandwich)."],
    ["Wait / incubate", "A step that runs by itself: you only start and maybe finish it (blocking, a 16 h primary)."],
    ["Washes", "Repeated short hands-on moments with waits in between (3 × 10 min in TBST)."],
    ["Window", "The shortest and longest a wait may run (12–18 h for an overnight primary). The planner may stretch a wait inside it."],
    ["Group", "One set of samples run through the whole protocol, such as one blot. Groups are staggered so you can serve them all."],
    ["Buffer", "Spare minutes kept free after a hands-on step, so running late doesn't knock on to the next group."]
  ],
  prepare: function (a) { return a.click("#clear").then(function () { return a.wait(300); }); },
  steps: [
    {
      el: "#tplChips",
      title: "Start from a template",
      body: "<p>Tap a template: western blot, IHC on paraffin, IF, transfection, ELISA, co-IP, qPCR, miniprep, or <b>Blank</b> to type your own. The line under it says where its times come from.</p><p>The example uses <b>WB</b>: an 11-step western blot with an overnight primary at 4 °C.</p>",
      why: "The templates carry realistic windows for each wait, which is what lets the planner fit the day around you."
    },
    {
      el: function () { return document.querySelector('#steps .tl-step[data-i="6"]') || document.getElementById("steps"); },
      title: "Check the steps",
      body: "<p>The list above this box holds each step with its time and how much of it needs you. Tap a step to change its name, type (HANDS-ON, WAIT / INCUBATE, WASHES), time, window or buffer; move, duplicate or delete it there too.</p><p>We opened step 7, the primary antibody: <b>16 h, allowed 12 – 18 h</b>, with 5 minutes of you at the start.</p>",
      tip: "<kbd>+ ADD STEP</kbd> under the list adds one; <kbd>SAVE AS MY TEMPLATE</kbd> keeps your version for next time.",
      do: function (a) {
        var d = document.querySelector('#steps .tl-step[data-i="6"]');
        if (d && !d.open) d.open = true;
        return a.wait(300);
      },
      doLabel: "OPEN STEP 7"
    },
    {
      el: function () { var e = document.getElementById("anchorSeg"); return e && e.closest(".lm-sheet"); },
      title: "When",
      body: "<p><b>START AT</b> plans forward from a time; <b>DONE BY</b> plans backwards from a deadline. Then your <b>WORKDAY</b>: hands-on steps are kept inside it where the windows allow.</p><p>Tick <i>Stretch flexible steps</i> to let waits run a little longer so you aren't needed at 3 a.m.</p>",
      why: "An overnight step that ends at 4 a.m. is no use. Stretching it inside its allowed window moves the next step into the morning."
    },
    {
      el: function () { var e = document.getElementById("n"); return e && e.closest(".lm-sheet"); },
      title: "Groups and people",
      body: "<p><b>GROUPS</b>: how many sets run in parallel (2 blots here). <b>PEOPLE</b>: how many hands at the bench. <b>STAGGER</b> AUTO starts each group as early as possible without two needing you at once; FIXED GAP and SIDE BY SIDE are there too.</p><p>Name each group in the table and give it a <b>buffer</b> if it tends to run late.</p>"
    },
    {
      el: "#ans",
      title: "The plan at a glance",
      body: "<p>Start to finish, how much of it is hands-on, and whether any steps clash. The example: two blots, about 26 hours in all, under 4 hours of it at the bench, <b>no clashes</b>.</p>"
    },
    {
      el: function () { var c = document.getElementById("chart"); return c && c.parentNode; },
      title: "The timeline chart",
      body: "<p>One lane per group (A, B) on a clock axis. The key under it: when you're needed, hands-on steps, waiting, buffers, and time outside your working hours. You can see group B slotting into A's gaps.</p>"
    },
    {
      el: "#notes",
      title: "What the planner changed",
      body: "<p>Every wait it stretched inside its window, and why: to land in your working day, or to stay clear of another group. For each long wait it also says when you leave and when you're back.</p>",
      why: "You should know which incubations ran longer than the protocol's usual time, and be able to say so in your notebook."
    },
    {
      el: function () { return document.getElementById("agenda").closest("table"); },
      title: "The agenda",
      body: "<p>Every step in clock order, with the group, what to do, how long you're busy, and when the wait after it ends. This is the list you follow at the bench.</p>"
    },
    {
      el: function () { var b = document.getElementById("bench"); return b && b.parentNode; },
      title: "Take it to the bench",
      body: "<p><kbd>START BENCH MODE</kbd> follows the plan live on your phone: what to do now, countdowns, a beep when you're needed, and a re-plan each time you press DONE. <kbd>ADD TO CALENDAR</kbd> puts every hands-on step in your calendar with an alarm.</p><p><kbd>SHARE PLAN</kbd>, <kbd>COPY SCHEDULE</kbd> and <kbd>PRINT BENCH CARD</kbd> for colleagues and the notebook.</p>",
      tip: "Bench mode only beeps while the page is open. For alarms with the phone locked, add the plan to your calendar."
    },
    {
      el: function () { var e = document.getElementById("mineRows"); return e && e.closest(".lm-sheet"); },
      title: "My templates",
      body: "<p>Protocols you saved with <kbd>SAVE AS MY TEMPLATE</kbd>, kept in this browser. <kbd>USE</kbd> puts one back on the page. <kbd>EXPORT .JSON</kbd> moves them to another computer or a colleague.</p>"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right.",
    "Pick the template closest to your protocol, or <b>Blank</b>, and adjust the steps and windows.",
    "Set START AT or DONE BY, and your working day.",
    "Set the number of groups and people.",
    "Check the plan for clashes, then read the notes and the agenda.",
    "Start bench mode or add it to your calendar; save your version as a template."
  ],
  trouble: [
    ["The plan has a clash.", "Two groups need you at once. Add a person, use a larger stagger, or widen the window of a wait so it can move."],
    ["A step lands in the night.", "Widen that wait's window if the protocol allows, tick Stretch flexible steps, or start earlier or later."],
    ["The total is much longer than expected.", "Check each wait's longest time and the buffers; a big step buffer adds up over many hands-on steps."],
    ["A step doesn't need me the whole time.", "Make it WAIT / INCUBATE and set the minutes you're needed at the start and end."],
    ["I fell behind at the bench.", "In bench mode press DONE when you finish a step: the rest of the plan moves to match."],
    ["No alarm with the phone locked.", "A web page can't ring then. ADD TO CALENDAR gives alarms that do."]
  ]
});
