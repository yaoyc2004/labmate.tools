/* Guided tour + PDF guide for 9.2 Mouse Breeding & Cohort Planner. See assets/tour.js. */
LMTour.define({
  tool: "breeding-planner",
  num: "9.2",
  title: "Mouse Breeding &amp; Cohort Planner",
  url: "https://labmate.tools/tools/breeding-planner/",
  minutes: 4,
  pdf: "breeding-planner-tutorial.pdf",
  mount: ".lm-head",
  intro: "<p>We'll plan a classic conditional knock-out: Cre × flox, ending with 10 knock-outs and 10 littermate controls for an experiment six months from now. You'll see how many breeding cages to set up, and on which dates.</p>",
  need: [
    "The genotypes you need at the end, how many mice of each, and whether sex matters.",
    "The mice you can start from (bought, or already in your colony).",
    "When the experiment starts and how old the mice should be then.",
    "Optional: your colony's real litter size and weaning rate."
  ],
  get: [
    "The breeding route, generation by generation, with the expected genotype ratios.",
    "How many pairs or trios to set up at 80%, 90% or 95% confidence.",
    "The pairing date for each generation, a printable plan and cage cards."
  ],
  terms: [
    ["Dam / sire", "The mother / the father of a litter."],
    ["Pair / trio", "One male with one female, or one male with two females, in a breeding cage."],
    ["Locus", "A gene or transgene you are following, e.g. Cre or the floxed gene."],
    ["fl/fl, fl/+, +/+", "Two, one or no copies of the floxed (loxP-flanked) allele."],
    ["Cre+ (hemizygous)", "Carries one copy of a Cre transgene. Crossing Cre+ × Cre− gives about half Cre+ pups."],
    ["Generation (G1, G2)", "G2 is the cross that gives your experimental mice. G1 breeds the parents G2 needs."],
    ["Productive mating", "A breeding cage that actually produces a litter. Not all do."],
    ["Confidence", "The chance that the cages you set up give at least the mice you need. 90% means 1 run in 10 falls short."]
  ],
  prepare: function (a) { return a.click("#clear").then(function () { return a.wait(300); }); },
  steps: [
    {
      el: ".bp-tpl",
      title: "Start from the closest template",
      body: "<p>Pick the cross that looks most like yours: <b>CRE × FLOX</b>, <b>HET × HET</b>, a <b>CRE × FLOX × REPORTER</b> triple cross, or <b>CRE × REPORTER</b> for lineage tracing. Everything below fills in and can then be changed.</p><p>We're using Cre × flox.</p>",
      why: "Starting from a worked route is faster and safer than building every cross from scratch.",
      do: function (a) { return a.click(".bp-tplb[data-v=creflox]"); },
      doLabel: "PICK CRE × FLOX"
    },
    {
      el: ".bp-ltable",
      title: "Name your genes",
      body: "<p>One line per gene you follow. <b>LOCUS</b> is its name, <b>ALLELE</b> the short symbol on your genotyping sheet (Cre, fl), and <b>TYPE</b> says how it is inherited: a normal two-allele gene (knock-out, flox, knock-in), a hemizygous transgene such as Cre, or X-linked.</p>",
      why: "The TYPE decides the genotype ratios. A Cre transgene is usually carried as one copy, so it's inherited differently from a floxed allele.",
      tip: "Rename “Floxed gene” to your gene (e.g. Pten) so the plan and cage cards are readable."
    },
    {
      el: function () { return document.querySelector("#gens .bp-gen:last-child .bp-ptable"); },
      title: "Set the parents of the experimental cross",
      body: "<p>This is <b>G2</b>, the cross that gives your experimental mice. Choose each parent's genotype: here fl/fl Cre− mothers × fl/+ Cre+ fathers.</p><p><b>SOURCE</b> says where a parent comes from: <b>FROM COLONY / VENDOR</b> if you have or can buy it, <b>BRED IN G1</b> if you still have to breed it. Type how many you already <b>have</b>.</p>",
      why: "A Cre+ fl/+ male usually can't be bought, so the planner adds a generation (G1) to breed it."
    },
    {
      el: function () { return document.querySelector("#gens .bp-gen:last-child .bp-offs"); },
      title: "See what the litters will look like",
      body: "<p>The offspring table gives the share of pups with each genotype, by sex. Here each of the four genotypes is 1 pup in 4: 12.5% ♀ and 12.5% ♂.</p>",
      why: "Your knock-outs are only a quarter of each litter, which is why you need more cages than you'd guess."
    },
    {
      el: function () { return document.querySelector(".bp-ttable"); },
      title: "Say which mice you need",
      body: "<p>One line per experimental group: <b>GROUP</b> name, the genotype at each gene, <b>SEX</b> and how many <b>MICE</b>. <b>1 IN</b> shows how many pups you breed for each one that fits.</p><p>We changed the knock-outs from 10 to 12. Watch the plan below update.</p>",
      why: "Each pup can only be counted once, so groups must differ in genotype or sex.",
      tip: "Need only males? Set SEX to ♂: the number of cages roughly doubles.",
      do: function (a) { return a.set(".bp-ttable input.bp-n[data-tk='0']", "12"); },
      doLabel: "MAKE IT 12"
    },
    {
      el: function () { return document.querySelector("#gens .bp-gen:first-child"); },
      title: "The generation before is worked out for you",
      body: "<p><b>G1</b> breeds the Cre+ fl/+ fathers that G2 needs, from fl/fl females × Cre+ males. <b>BREEDS FOR G2</b> shows how many it has to give.</p><p>You can add one more generation before with <kbd>+ GENERATION BEFORE</kbd> (up to 3).</p>"
    },
    {
      el: ".bp-opts",
      title: "Strain, cages and confidence",
      body: "<p><b>STRAIN</b> loads typical litter numbers for that background (C57BL/6J here). <b>SET UP AS</b> pairs or trios. <b>LITTERS PER DAM</b>: 1 unless you keep breeders for a second litter. <b>CONFIDENCE</b>: how sure you want to be of getting enough mice.</p>",
      why: "Planning on averages gets you enough mice only about half the time. 90% means only 1 run in 10 falls short."
    },
    {
      el: ".bp-params",
      title: "Use your own colony's numbers if you have them",
      body: "<p>Pups born per litter, % weaned, % of matings that are productive and % females. Defaults come from the JAX breeding manual. Anything you change is highlighted, and <kbd>RESET TO DEFAULTS</kbd> puts it back.</p>",
      why: "Genetically altered lines often breed worse than the wild-type strain. Your own records give a more honest plan."
    },
    {
      el: ".bp-dates",
      title: "Work back from the experiment date",
      body: "<p>Type when the experiment <b>STARTS</b> and how old the mice must be (<b>AGE AT START</b>, in weeks). The rest (gestation, weaning, genotyping, breeder age) has sensible defaults you can change.</p>",
      why: "The planner counts backwards from this date to tell you when to set up each generation."
    },
    {
      el: "#plan",
      title: "Read the plan",
      body: "<p>For each generation: how many breeding females, cages and males at <b>80%, 90% and 95%</b> confidence, next to the plain average. The line under the table says how often the average would actually be enough.</p><p>The <b>5 · PLAN</b> header sums it up: cages for each generation and the date to pair G1 by.</p>",
      why: "Set up the 90% column, not the averages column."
    },
    {
      el: "#timeline",
      title: "The calendar",
      body: "<p>When to pair each generation, when litters arrive, when to genotype and wean, and when the experimental mice reach the right age.</p>"
    },
    {
      el: function () { var b = document.getElementById("copy"); return b && b.parentNode; },
      title: "Share it with the animal facility",
      body: "<p><kbd>COPY PLAN</kbd> as text for an email. <kbd>CSV</kbd> for Excel. <kbd>SHARE LINK</kbd> opens exactly this plan for your colony manager. <kbd>SAVE RECORD (.json)</kbd> keeps it to open here again.</p>"
    },
    {
      el: ".bp-rec",
      title: "Print the plan and cage cards",
      body: "<p>Fill in project, protocol number, PI, room and the first cage number, then press <kbd>PRINT PLAN</kbd> or <kbd>PRINT CAGE CARDS</kbd> just below. Cards come four to a page, one per breeding cage, with parents, pairing window and what the cage is for.</p>"
    }
  ],
  own: [
    "Press <b>RESET</b> at the top right, then pick the template closest to your cross.",
    "Rename the genes to your own and check each TYPE.",
    "Set the G2 parents, and mark parents you still have to breed as <b>BRED IN G1</b>.",
    "List the mice you need: genotype, sex and number for each group.",
    "Choose the strain (or your colony's numbers), pairs or trios, and 90% confidence.",
    "Set the experiment start date and age, then share the link or print the cage cards."
  ],
  trouble: [
    ["Groups OVERLAP.", "Two groups can be filled by the same pup. Make them differ by genotype or sex."],
    ["The pairing date is already past.", "Move the experiment later, or accept older or younger mice under AGE AT START."],
    ["Far more cages than expected.", "Check SEX (one sex doubles the cages) and whether a rare genotype (1 in 8 or 16) is needed. A different cross may give it more often."],
    ["The flox and the reporter are on the same chromosome.", "The planner assumes the loci are unlinked. Linked alleles rarely separate, so the real ratios will differ."]
  ]
});
