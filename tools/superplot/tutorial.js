/* Guided tour + PDF guide for 13.1 SuperPlot & Dot Plot Maker. See assets/tour.js. */
LMTour.define({
  tool: "superplot",
  num: "13.1",
  title: "SuperPlot & Dot Plot Maker",
  url: "https://labmate.tools/tools/superplot/",
  minutes: 4,
  pdf: "superplot-tutorial.pdf",
  mount: ".lm-head",
  fresh: ["labmate.superplot.v1"],
  intro: "<p>We'll turn 335 measured cells into a figure for a paper: every cell on show, four experiments as n, the right test, and the legend written out.</p>",
  need: [
    "Your measurements in Excel, with the group of each value.",
    "Which experiment (day, passage, donor or animal) each value came from.",
    "The figure width your journal asks for, if you know it."
  ],
  get: [
    "A SuperPlot, dot plot, bar with dots, box or violin plot as SVG and PNG at print size.",
    "A test that counts independent experiments, with p-values corrected for multiple comparisons.",
    "The figure legend and a methods paragraph."
  ],
  terms: [
    ["n", "The number of independent repeats: experiments on different days, mice, donors. Not the number of cells or wells."],
    ["Technical replicates", "Cells of one dish or wells of one plate. They make each experiment more precise, but they are not n."],
    ["SuperPlot", "A plot with every measurement as a small dot colored by experiment, and the mean of each experiment as a large marker."],
    ["Paired test", "Compares each experiment with itself, so a day when all values were high does not hide the effect."],
    ["SEM", "The SD of the experiments divided by √n: how well the mean is known."],
    ["Dunnett, Tukey, Holm", "Corrections for comparing several groups, so that the chance of one false hit stays at 5%."]
  ],
  prepare: function (a) { return a.click("#example").then(function () { return a.wait(500); }); },
  steps: [
    {
      el: ".sp-in",
      title: "Paste your table",
      body: "<p>Copy from Excel and paste, or drop a .csv or .xlsx file. The best layout is one row per value with three columns: <b>group</b>, <b>value</b> and <b>experiment</b>. One column per group works too.</p><p>For this tour we loaded the example: the simulated migration speed of 335 cells, three siRNAs, four experiments.</p>",
      tip: "The headers can have any name and any order.",
      do: function (a) { return a.click("#example").then(function () { return a.wait(500); }); },
      doLabel: "LOAD THE EXAMPLE"
    },
    {
      el: "#mapBox",
      title: "Check the columns",
      body: "<p>The tool guesses which column is the group, the value and the experiment. If a guess is wrong, pick the right column here.</p>",
      why: "Without an experiment column every value counts as independent. For cells of the same dish that is wrong."
    },
    {
      el: ".sp-grp",
      title: "Groups, names and the control",
      body: "<p>The table counts the values of every group in every experiment, so a gap or a typing error in a group name shows up here. Use the arrows to change the order, type the name to show on the figure, and tick the <b>CONTROL</b>.</p>",
      why: "n is 4 here, the number of experiments, although about 100 cells were measured per group."
    },
    {
      el: "#typeSeg",
      title: "Pick the type of figure",
      body: "<ul><li><b>SUPERPLOT</b>: every cell plus the mean of each experiment</li><li><b>DOTS</b> or <b>BAR + DOTS</b>: one dot per experiment</li><li><b>BOX</b> or <b>VIOLIN</b>: the spread of all cells</li></ul>",
      why: "A bar alone hides how many repeats there were and how much they differ. That is why journals ask for the data points."
    },
    {
      el: "#figure",
      title: "Read the SuperPlot",
      body: "<p>Small dots are cells, colored by experiment. Large markers are the mean of each experiment; a line joins the groups that were run together. The black line is the mean of the four experiments with its SEM.</p><p>siRNA A is lower in all four experiments. siRNA B is lower in three, by very different amounts.</p>",
      tip: "Rest the pointer on a dot to read its value."
    },
    {
      el: "#figOpts",
      title: "Make it fit the paper",
      body: "<p>Axis title, scale, error bars, stars or p-values, colors. Then the <b>WIDTH</b> in mm and the <b>TEXT</b> in points, as printed: at 85 mm and 7 pt the figure fits one column without being scaled.</p>",
      why: "A figure that is scaled later ends up with text of the wrong size."
    },
    {
      el: "#statOpts",
      title: "Tell it about your design",
      body: "<p><b>SAME EXPERIMENT IN EVERY GROUP?</b> AUTO says yes when the experiment names appear in every group. Choose NOT PAIRED if experiment 1 of one group has nothing to do with experiment 1 of another, for example different mice.</p><p><b>SPREAD</b>: EQUAL gives ordinary ANOVA with Tukey or Dunnett.</p>"
    },
    {
      el: "#testBox",
      title: "The test and why",
      body: "<p>Three groups from the same four experiments: a repeated-measures ANOVA, then paired t-tests against the control with Holm's correction. The reasons are listed.</p>"
    },
    {
      el: "#pairWrap",
      title: "The trap in the last column",
      body: "<p>siRNA B gives <b>p = 0.19</b> across the experiments. The crossed-out number is what a t-test on every cell would say: <b>0.0006</b>. It looks convincing and does not repeat.</p><p>Untick <b>ON FIGURE</b> to leave a comparison out of the figure.</p>",
      why: "Counting cells as n is one of the most common statistical errors in cell biology."
    },
    {
      el: ".sp-words",
      title: "Name your units",
      body: "<p>Say what one value is (a cell, a well, a field) and what one repeat is (an experiment, a mouse, a donor). The legend and the methods paragraph below use these words.</p>"
    },
    {
      el: "#exports",
      title: "Export",
      body: "<p><kbd>SVG</kbd> stays editable in Illustrator, Inkscape and PowerPoint. <kbd>PNG 600 DPI</kbd> keeps its print size in Word. <kbd>n VALUES CSV</kbd> holds the numbers the test used, for the source data file. <kbd>SAVE RECORD (.json)</kbd> opens the whole figure here again.</p>",
      tip: "Under the statistics, <b>COPY LEGEND</b> gives you the text that goes under the figure."
    }
  ],
  own: [
    "In Excel, put group, value and experiment in three columns and copy them.",
    "Paste over the example in <b>1 · DATA</b>. Check the columns and the counts per experiment.",
    "Order and name the groups; tick the control.",
    "Pick the figure type, type the axis title with its unit, and set the width.",
    "Read the test and its reasons. Change PAIRED / NOT PAIRED if your design is different.",
    "Export the SVG, copy the legend, and save the record."
  ],
  trouble: [
    ["My table is read the wrong way.", "Switch THE TABLE IS, pick the columns by hand, and check “first row is a header”."],
    ["There is no test.", "At least two groups are needed, each with two or more repeats. With one experiment there is nothing to test yet."],
    ["PAIRED can't be chosen.", "The experiment names must be the same in every group. “Day 1” and “day1” are two different names."],
    ["The p-value differs from Prism.", "Set SPREAD to EQUAL and choose the same pairing and comparisons as in Prism."],
    ["The brackets take too much room.", "Untick comparisons in the table of p-values, or make the figure higher."],
    ["I have more than one factor, or a time course.", "This tool compares groups only. Two-way designs need other software."]
  ]
});
