# labmate.tools — changelog

Newest first. One entry per working day; each line says what changed for someone using the site.

## 2026-12-22

### New: SuperPlot & Dot Plot Maker (13.1), in a new section, Figures
- **SuperPlot & Dot Plot Maker**: paste group, value and experiment, and get a figure for the paper with the right statistics.
- Figure types: **SuperPlot** (every cell plus the mean of each experiment), **dots**, **bar + dots**, **box** and **violin**. Points are colored and shaped by experiment; color-blind-safe colors by default.
- **n is the number of experiments.** Cells or wells are averaged within each experiment before the test. A crossed-out column shows the p-value you would get by counting every cell, so the difference is plain.
- Tests follow the design, with the reasons written out: paired, Welch's or Student's t-test; repeated-measures, Welch or one-way ANOVA with Dunnett, Tukey, Games–Howell or Holm; or rank-based tests.
- Reads one row per value or one column per group, pasted or from .csv, .txt or .xlsx. Linear or log axis.
- Export: **SVG**, **PNG** at 300 or 600 dpi at 85, 114, 174 mm or any width, the statistics and the n values as CSV, a **figure legend**, a methods paragraph and SAVE RECORD (.json). Nothing is uploaded.
- **qPCR (2.5)**, **Dual-Luciferase (5.8)** and **Scratch Assay (8.3)** have a new button, **OPEN IN SUPERPLOT MAKER**, that sends the results straight to a figure.
- **SHOW ME HOW** tour and a step-by-step PDF guide.
- It compares groups only: no time courses, dose-response curves or two-way designs.
- Tested: 18 Node tests (t-tests, ANOVA, Welch, repeated measures with Greenhouse–Geisser, Tukey, Dunnett and Games–Howell against SciPy, statsmodels and numerical integration; reading tables) and 17 headless-browser tests (example, all figure types, settings, groups, pasted tables, exports, record, reload, the three hand-offs, no horizontal scroll at 1440 / 834 / 390 px, no JS errors); the guided-tour tests and the page tests of the three linked tools still pass.

## 2026-12-20

### New in qPCR (2.5): MELT CURVE tab
- **qPCR ΔΔCq** gets a third tab, **MELT CURVE**, to check that every primer pair made one product — no more eyeballing peaks well by well in the instrument software.
- Open the melt export: **Bio-Rad CFX** (Melt Curve Derivative or RFU Results, with the Cq results file for the sample names), **QuantStudio / ViiA 7** (Melt Curve Raw Data, .xlsx or .txt), **7500 / StepOne** (Melt Curve Raw Data or Melt Region data), **LightCycler 480** text, **LightCycler 96** RDML, **Rotor-Gene** and **AriaMx / Mx3005P** chart exports, **RDML**, or any table of temperature + one column per well (also by paste). Raw fluorescence or −dF/dT; raw and derivative files of the same run are joined. Run files (.pcrd, .eds, .ixo, .rex) get a message saying what to export instead, and a file that isn't read links to the contact form.
- Per well: −dF/dT, every peak and its **Tm**. Per gene: the median Tm, its spread, the NTCs and a verdict — *Single specific product* or what to check.
- Flags: **DOUBLE PEAK**, **PRIMER DIMER** (a peak ≥ 5 °C below the product), **ONLY PRIMER DIMER**, **NO PEAK**, **Tm SHIFT** (> 1 °C), **REPLICATES DIFFER** (> 0.5 °C), **PRODUCT IN NTC** (contamination or gDNA) and **PRIMER DIMER IN NTC**. All thresholds can be changed.
- Melt chart per gene with the Tm line and the primer-dimer zone, a plate map, and a well table where a wrong gene or well type can be fixed and a well left out. Paste the amplicon to compare with a rough predicted Tm.
- CSV, chart PNG / SVG, a methods paragraph, print and SAVE RECORD (.json). The guided tour covers the new tab. Nothing is uploaded.
- Tested: 18 Node tests (Savitzky–Golay, Tm within 0.1 °C on model curves, shoulder peaks, flipped derivatives, noise in NTCs, thresholds, predicted Tm, labels, every instrument layout against the simulated Tm and flags, the CFX example, run-file messages, paste) and 16 headless-browser tests (deep link and example, verdicts, selecting and fixing wells, thresholds, amplicon, exports and record, CLEAR, QuantStudio .xlsx, missing gene names, paste, contact link, reload, no horizontal scroll at 1440 / 834 / 390 px, no JS errors); the existing qPCR and tour tests still pass.

## 2026-12-19

### New: CRISPR Edit Analyzer (11.2)
- **CRISPR Edit Analyzer** in Sequences: a free **TIDE / ICE alternative** for Sanger traces of CRISPR-edited cells.
- Open the **control** .ab1 (unedited cells, same PCR and primer) and one or many **edited** .ab1 files, and type the guide (20 nt, without the PAM). SpCas9 (NGG), SaCas9, SpCas9-NG / SpRY and Cas12a (TTTV); several guides for a deletion between two cuts. Reads from the reverse primer are flipped to match.
- **Pool mode**: editing efficiency (indel %), **KO score** (frameshifts and indels of 21 bp or more, as in ICE), frameshift and in-frame shares, R², and every allele with its share and its sequence around the cut. With a **donor** sequence it also gives **HDR %**.
- **Clone mode**: the genotype of each clone for 2, 3 or 4 alleles per cell: wild type, homozygous or compound heterozygous knockout, heterozygous, knock-in, or **mixed / not clonal** when no clean set of alleles explains the trace.
- Batch table for a whole plate, results and allele CSV, SVG / PNG figure (indel spectrum + chromatograms with the guide, PAM and cut), print and a methods paragraph. Settings for largest deletion and insertion, R² warning and significance. **SHOW ME HOW** tour and a step-by-step PDF guide. Nothing is uploaded.
- How it was checked: on 525 simulated mixtures built from seven real control traces, indel % was off by 0.75 points on average (99.8% within 5 points) and all 175 simulated clones were called right. On ICE's public example the allele shares agree within a few points; with a donor, HDR 34% vs ICE 33%.
- Tested: 17 Node tests (guide finding on both strands and Cas12a, NNLS, pools, clones, ploidy 4, reverse reads, errors, KO rule, HDR, two-guide dropout, simulated accuracy) and 12 headless-browser tests (example, clone calls, CSV / SVG export, wrong guide, opening files, settings, reload, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests.

## 2026-12-17

### New: Matrigel & BME Calculator (2.10)
- **Matrigel & BME Calculator** in Calculators, for organoid domes, plate coating and aliquoting a new lot of Matrigel, Cultrex BME or Geltrex.
- Type the **lot's protein concentration** from its certificate of analysis. Lots run from about 7 to 12 mg/mL, so the same "50% Matrigel" is a different gel with every lot: the page works in mg/mL.
- **Organoid domes**: ask for a final mg/mL, **the same mg/mL as your last lot** (its mg/mL and the % you used), or a % of this lot. Give the dome volume and the liquid the cells come in (µL per dome, or cells per dome and their density). You get the gel, medium and cells per dome and for the whole run, with extra for loss (15% by default), the protein used and **how many of your aliquots to thaw**.
- The cells' liquid is counted in the dome. When there is too much of it, the page says the highest mg/mL this lot can reach and how little liquid the cells must come in.
- Checks: below 3 mg/mL the gel may not form (Corning); below the softest dome you accept (7 mg/mL by default) domes may flatten or dissolve; over 13 mg/mL is very thick; a lot outside the usual ranges; a lot of liquid with the cells.
- **2D coating** for 96-well plates to T175 flasks: by µg/cm² (8.7 by default), the hESC-qualified **CoA dilution factor** (µL per 25 mL), µg/mL, a 1:N dilution, or an undiluted gel layer in µL/cm². Coating volumes per well fill in from published protocols (marked est. where they are labmate estimates). It says when a coating solution would set as a gel.
- **Aliquot a new lot**: the vial volume, what stays in the vial, and the tube sizes you use. One size can fill the rest of the vial; **+ ONE DOME RUN** and **+ ONE COATING RUN** add tubes sized to the plan. **PRINT ALIQUOT LIST** prints the list with a label per tube (product, lot, µL, mg/mL, mg, date).
- **PRINT BENCH SHEET**, copy a text summary or a share link. **SHOW ME HOW** tour and a step-by-step PDF guide. Nothing is uploaded.
- Tested: 13 Node tests (dome recipes by hand, % and last-lot targets, cells as a count, impossible domes, gel limits, input checks, every coating mode, aliquot rows, and 200 random domes checked for volumes that add up to the dome at the mg/mL asked for) and 11 headless-browser tests (example plan, targets, cells, plate defaults, coating, aliquots and labels, summary and share link, both prints, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests.

## 2026-12-16

### New: Drug Treatment Planner (2.9)
- **Drug Treatment Planner** in Calculators, for treating cells with small-molecule drugs: from the vial to the plate.
- For each compound give the **mg in the vial** (or what you weighed) and the **MW of the free base with the salt and water it comes as**: HCl, HBr, mesylate, tosylate, besylate, sulfate (hemisulfate as 0.5), phosphate, maleate, fumarate, succinate, tartrate, malate, citrate, lactate, acetate, TFA, sodium or potassium salt, DMSO solvate, any number of waters. Or type the batch MW from the label or certificate; the page says when it disagrees with the formula. Purity and solubility are optional.
- You get the **DMSO (or ethanol or water) to add for your stock**, the mg to weigh per mL, and **aliquots sized to one run** of the plan.
- Give the **doses in the well** as a top dose, fold and number, or a list, and the solvent each compound may bring into the well (0.1% by default). Every dose is made in 100% DMSO at the same multiple of its dose (1000× for 0.1%), so **every dose and the vehicle control get the same DMSO %**.
- **Two drugs in one well**: the combination design (first × second compound, single drugs and vehicle included) adds up each drug's DMSO and gives plain DMSO in place of the drug that is missing, so every well has the same total.
- Add the drug as a **working solution in medium** (any strength), by **replacing the medium**, or **straight into the well**. Volumes are rounded up to steps a pipette can be set to and never go below the smallest volume you pipette (1 µL by default): working solutions are made larger, a **10-fold pre-dilution in DMSO** is put in where a step from the stock is too large, and DMSO straight into a small well becomes a 10× working solution.
- Checks: solvent over the limit you set (0.5% by default) or over 1%, a stock too weak for the top dose (with the stock, top dose or share that would work), not enough stock in the vial, a stock above the solubility you gave, under 20 µL of stock, a strong working solution, more wells than a 96-well plate (or its 60 inner wells).
- **SEND DOSES TO IC50 ANALYZER** opens 5.7 with every compound, its top dose and fold (or list) and the unit filled in. **PRINT BENCH SHEET** prints the plan without the inputs. Copy a text summary or a share link. **SHOW ME HOW** tour and a step-by-step PDF guide. Nothing is uploaded.
- Tested: 13 Node tests (formula weights against published salt MWs, stock volumes, dose series, 1000× dilutions, pre-dilutions, combinations, direct addition, warnings, rounding, and 300 random plans checked for the dose in every well, the same solvent in every well, no volume below the smallest pipetted and a dead volume left in every tube) and 11 headless-browser tests (example plan, salts and batch MW, combination, ways of adding, errors, adding and removing compounds, summary and share link, print, the hand-off to 5.7, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests.

### Dose-Response & IC50 Analyzer (5.7)
- Takes the compounds and doses sent from the Drug Treatment Planner, so only the plate reader file and the well map are left to do.

## 2026-12-14

### New: Cell Sorting Planner (7.4)
- **Cell Sorting Planner** in Cytometry, for planning a cell sort before you stain and book the sorter.
- List the populations you sort, the cells you need of each and how frequent each is. Type the gate frequencies in a row (**30 × 60 × 10**) and the page multiplies them. Add the share of live single cells, the recovery you plan on (50% in purity mode by default) and the extra cells to stain. When several populations are sorted at once, the rarest one sets the number.
- Pick the **sorter and nozzle**: BD FACSAria (70/85/100/130 µm), Sony MA900 and SH800 (70/100/130 µm chips), Beckman Coulter MoFlo Astrios EQ (70/100 µm) and CytoFLEX SRT (100 µm), or type your own. The event rate, sample concentration and sheath volume fill in from published core facility and vendor guidance, each with its source; numbers that are labmate estimates are marked **est.** Type your core's numbers over them. Give a cell diameter and the page says which nozzle is the smallest that fits.
- You get **how many cells to stain**, the volume to resuspend them in, the **sort time**, the **booking** (start-up, compensation, tube set-up, sorting, sample changes, optional purity checks and cleaning, rounded up to 30 min), a **collection tube** per population with its preload of collection medium and how far the sheath dilutes the serum, and the antibody tests to stain. A table shows the same plan on every nozzle of the sorter.
- Checks: more populations than the sorter sorts at once, frequencies that add up to more than all events, too few cells stained, rare populations, a sample over 4 mL, a sort over 2 hours, tubes that will need swapping.
- **Works with the other cytometry tools**: **PLAN A SORT** on Panel Designer (7.1) and Staining Cocktail (7.3) sends the panel over (with lasers from Panel Designer, and the number of tests from Staining Cocktail, checked against the plan). **SEND TO STAINING COCKTAIL** sends the tests back to 7.3, which then says how much cocktail to add to each sample.
- **PRINT SORT REQUEST** gives a one-page sheet for the core (lab, date, sorter, nozzle, mode, sample, biosafety, populations and gates, collection tubes, panel, time); save it as a PDF from the print dialog. Copy a text summary or a share link. **SHOW ME HOW** tour and a step-by-step PDF guide. Nothing is uploaded.
- Tested: 11 Node tests (worked examples by hand, frequency and cell-count parsing, booking, tube choice, yield mode, warnings, the sorter library and its sources) and 14 headless-browser tests (example plan, nozzle and sorter defaults, typed core numbers, populations, stained-cell check, purity checks, request sheet, share link, hand-offs 7.4 → 7.3, 7.3 → 7.4 and 7.1 → 7.4, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests.

## 2026-12-13

### New: Dual-Luciferase Reporter Analyzer (5.8)
- **Dual-Luciferase Reporter Analyzer** in Cells & Protein, for promoter, enhancer, 3′UTR and pathway reporter assays with a Firefly reporter and a Renilla control.
- Open the luminometer export (Promega GloMax, BioTek Gen5, SoftMax Pro, Tecan, BMG MARS, Thermo SkanIt, PerkinElmer, any 8 × 12 block or well list) or paste the Firefly and Renilla blocks. Both reads in one file are told apart by their labels; two files can be opened one after the other. Several plates at once, one tab each.
- **Plate map**: tap groups, the control and the mock (background) wells, or pick a common layout. Each well belongs to an **experiment** (an independent transfection): one plate per experiment, or several experiments on one plate.
- Background from the mock wells is subtracted per plate in each channel; Firefly ÷ Renilla in every well; per group and experiment the mean of the well ratios, or a robust regression slope when there are 6 or more wells (Repele & Manu 2019).
- **Fold change against the control within each experiment**, summarised as the geometric mean with 95% CI over experiments. Triplicate wells are averaged first: n is the number of experiments, not wells (a WELLS mode is there for a first look, and says it isn't independent).
- **The test picked for the design**, with the reasons spelled out: paired t-test or repeated-measures ANOVA on log₂ ratios when every experiment has the control, Welch's t-test or Welch's ANOVA when not, rank-based tests on request (with a note when n is too small for them to ever reach p < 0.05). Each group vs control or all pairs, Holm-corrected.
- **Flags**: Renilla near background or far below the rest of the plate, Firefly near background, saturated or clipped reads (and an optional detector limit), outlier wells, replicate wells that disagree, fewer than 3 experiments, and **Renilla that changes with treatment** (more than 2-fold vs control), which silently inflates or hides a fold change. All thresholds are adjustable. A well is never dropped for you; tap it to exclude it.
- Dot plot with every experiment and the wells behind it (log₂ or linear axis), SVG and PNG; results CSV, every-well CSV, a methods paragraph and a record file to reopen the analysis.
- Example: a simulated promoter experiment (WT and ARE-mutant promoter, vehicle and agonist, empty vector; three transfections) with a failed well, a short-pipetted well and an agonist that also suppresses Renilla. **SHOW ME HOW** tour and a step-by-step PDF guide. Nothing is uploaded.
- Tested: 21 Node tests (t, Welch, ANOVA, repeated-measures ANOVA, Mann–Whitney, Wilcoxon, Kruskal–Wallis, Friedman and Holm against SciPy and statsmodels; the robust slope against a reference implementation; the example plate end to end against NumPy; flags, saturation, thresholds, layouts) and 11 headless-browser tests (example, excluding a well, settings, thresholds, control switch, exports, record round-trip, pasting, two files, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests.

### New: Tumor Growth Study Tracker (9.3)
- **Tumor Growth Study Tracker** in Animals, for subcutaneous xenograft and syngeneic studies. Five tabs: RECORD, ANIMALS, RANDOMIZE, RESULTS and SYNC.
- **RECORD** is made for a phone at the cage: pick the ear tag, type length, width and body weight in big boxes with the number keypad. Enter moves to the next box, and **NEXT ANIMAL** goes to the next mouse not yet measured that day. Each entry is saved on the phone as you type.
- Volume appears at once (L × W² / 2; π/6 × L × W² and π/6 × L × W × H can be chosen), with the change since last time and the weight change against baseline. Red when an endpoint is reached (1,500 mm³, 20 mm longest diameter, 20% weight loss by default, all adjustable); amber when close, ulcerated, or predicted to reach the volume endpoint within 7 days. A button marks the mouse as euthanized.
- **Works offline**: open the page once with signal and it opens and saves with no connection, like the Protocol Timeline Planner.
- **RANDOMIZE** on one day's volumes: eligible range, group sizes, body weight balance on or off. Block randomization in volume order, best of 2,000 tries, with a seed to reproduce it and an ANOVA check. **APPLY** assigns the groups and sets Day 0.
- **RESULTS**: group growth curves (mean ± SEM or SD; volume, relative volume or body weight change; log scale) or one line per mouse; TGI %, T/C % and T/C on relative volume with Welch t-tests against control (Holm-corrected); a watch list with each mouse's predicted endpoint date and doubling time; time to endpoint (Kaplan–Meier, log-rank). A group curve stops once fewer than half its mice are measured. Exports: CSV (long or one row per mouse), SVG and PNG chart, and a methods paragraph.
- **SYNC** between phone and computer without a server: show a QR code on one device and scan it with the other's camera (larger studies cycle through a few codes; no internet needed), or save a .json file and send it by AirDrop, email or a messaging app. CSV files from Excel can be opened too. The copies merge per mouse and measurement (ear tag + date): the newest edit wins.
- **SHOW ME HOW** tour and a step-by-step PDF guide. Nothing is uploaded.
- Tested: 18 Node tests (curves, TGI, T/C, Welch and Holm, ANOVA, growth prediction, Kaplan–Meier and log-rank against NumPy/SciPy; randomization, merging, base45 and QR frames, CSV) and 16 headless-browser tests (phone recording, endpoints, randomize and apply, results and exports, file and QR transfer between two devices including a real QR code decoded back, the offline copy, no horizontal scroll at 390 / 834 / 1440 px, no JS errors), plus the guided-tour tests.

### English only
- The ELISA (5.5), IC50 (5.7), Scratch Assay (8.3), Sanger Verifier (11.1) and Growth Curve (12.1) pages are now English only: the language switch is gone, and old `?lang=zh` links open the English page. Results, methods paragraphs and exports are unchanged.

## 2026-12-11

### qPCR (2.5): new STANDARD CURVE tab
- The qPCR tool now has two tabs: **RELATIVE QUANTIFICATION** (as before) and **STANDARD CURVE**. Still one tool, 2.5; the page is now called qPCR Relative Quantification & Standard Curve. A link to the tab: `/tools/qpcr/#standard-curve`.
- Open the export with your dilution series (the same instrument files as before), or paste a quantity and the Cq of each well under **PASTE A DILUTION SERIES**. Standard wells come in with their quantities; samples named like 1e6, 10^5, 250 copies or 1:100 are recognised as a series; any other wells (Std1…Std7) can be ticked and filled from the top amount and the dilution factor.
- You get the slope, the efficiency (10^(−1/slope) − 1) with its 95% confidence interval, R², the y-intercept, the linear dynamic range and the LOD (the lowest level at which ≥ 95% of the wells amplified), on a chart with every well.
- The linear range is picked for you: levels at the top that come up late (inhibition), levels at the bottom that flatten or don't amplify in every well are left out, each with the reason. Set the range by hand if you disagree; tap a Cq to drop a bad well (an outlier is pointed out, never removed for you).
- Flags for efficiency outside 90–110%, R² below 0.98, fewer than 5 levels, a range under 3 log units and replicate SD above 0.3 cycles. The limits are adjustable under JUDGEMENT THRESHOLDS.
- Absolute quantification: sample wells of the same gene are read off the curve as copies (or ng) per reaction and per µL of sample, from the template volume and any dilution before qPCR. Samples above the range, below it or below the LOD are flagged instead of quietly extrapolated. Standards weighed in ng, pg or fg are turned into copies from the length of the molecule (dsDNA, ssDNA or RNA, NEB molecular weights); a small calculator gives copies per µL of a stock.
- **USE … IN RELATIVE QUANTIFICATION** sends the measured efficiency to the Pfaffl calculation. In relative quantification, "From standard curve" now uses the curve with its linear range and excluded wells; standard curves in the CHECK step link to the tab.
- Exports: the sample table (copy or CSV with the curve, every level and every well), the curve as PNG or SVG, a methods paragraph, and the record file, which now keeps the standard-curve settings too.
- Example: a Bio-Rad CFX run with a 16S rRNA gene plasmid standard (10⁸ to 10 copies in triplicate, an inhibited top level, an outlier well, a stochastic bottom level) and eight stool DNA samples. **SHOW ME HOW** has six new steps for the tab.
- Tested: 14 Node tests (curve, CI and interpolation against SciPy, automatic range, LOD, flags, names read as quantities, ng → copies, pasted series, efficiency passed to the relative calculation) and 17 headless-browser tests (both examples, tabs and the link, excluding a well, manual range, thresholds, units and copies, FILL, pasted tables and series, exports, record round-trip, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests. The relative-quantification example gives the same fold changes as before.

### Buffer Recipes (2.7): pH at the temperature you use it
- New **pH** step on the Buffer Recipe page. Choose **WORK OUT THE pH**, give the target pH of the 1×, the temperature you use it at and the temperature you set the pH at. The page says what the meter should read when you adjust, e.g. 50 mM Tris for pH 7.5 at 25 °C reads 8.14 when set at 4 °C.
- Two ways to get there: weigh one form and add HCl or NaOH (mmol and mL, with the strength of acid or base picked to keep the volume small), or weigh two forms with no titration (e.g. NaH₂PO₄ + Na₂HPO₄).
- pKa is corrected for temperature and for ionic strength (the buffer, its counter-ions, the acid or base you add and the other salts in the recipe). For a 10× stock the page gives the stock's own reading, so the 1× comes out right: 10× PBS reads about 0.3 lower than 1×, 10× Tris about 0.1 higher.
- TBS, TBST and the 1.5 M / 0.5 M Tris gel stocks work this out on their own Tris row. PBS and PBST keep the Fisher recipe until you switch it on, and show the pH the recipe gives as written. On any other recipe, including Custom, the buffer is added to it.
- 24 buffers (MES, Bis-Tris, PIPES, MOPS, HEPES, Tris, Tricine, Bicine, CHES, CAPS, phosphate, citrate, acetate, glycine and more) or your own conjugate pair (pKa, dpKa/dT, charge, MWs).
- **WHICH BUFFER?** lists the buffers whose pKa at your temperature is within 1 of your pH, ranked by what you tick: metal ions, UV readings, cold, redox. **USE** swaps one in.
- The temperature row shows the same 1× at 4, 25 and 37 °C. Warnings when the pH is far from the pKa, the ionic strength is above 0.5 M, or the acid or base would be over 10% of the volume.
- pKa, ΔH and ΔCp come from the NIST review (Goldberg et al. 2002); metal-binding notes from Ferreira et al. 2015. Checked against Sigma's 0.1 M phosphate table (within 1.2 points of Na₂HPO₄ from pH 5.8 to 8.0) and Trizma pH tables at 5, 25 and 37 °C (within 0.04 pH).
- New FAQs (Tris at 4 °C, how much HCl, why a 10× stock reads differently, which Good's buffer) and a pKa table. The **SHOW ME HOW** tour now ends with TBS for the cold room.
- Tested: 13 Node tests of the pH core against the published tables, 6 new headless-browser tests (TBS, PBS, Custom with MOPS, unreachable pH, WHICH BUFFER?, your own pair) on top of the 16 existing ones for 2.7 and 5.6, the guided-tour tests for both pages, no horizontal scroll at 1440 / 834 / 390 px, no JS errors.

## 2026-12-09

### New: Scratch Assay Analyzer (8.3)
- **Scratch Assay Analyzer** in Imaging: drop wound healing (scratch, insert-gap) images, TIFF, PNG or JPG, and it pairs them by well and time from the file names. You can fix any pairing in the table.
- The open gap is outlined on every image. Check them on one grid, then fix any image with a brush (ADD GAP / ERASE) or a per-image sensitivity slider. Later time points of a well follow the first image's scratch, so debris elsewhere is not counted.
- Per well: wound area, mean width, closure %, migration rate in µm/h (and front speed per edge) and t½. Per group: mean ± SD and a Welch t-test against your reference group at the time you pick. Flags for no scratch found, gap widening, uneven edges, closed gaps and replicate outliers.
- Uses the µm per pixel saved in Scale Bar Maker, or read from the TIFF. Exports overlays (PNG, ZIP), CSV per image, well and group, a chart and a methods paragraph.
- Checked on the public BBBC019 set (165 images with hand-drawn masks): mean Dice 0.84, versus 0.70–0.77 for TScratch, TopMan and MultiCellSeg. The weakest set (low-texture DIC) is shown on the page.
- **SHOW ME HOW** tour and a step-by-step PDF guide. Images never leave your browser.

## 2026-12-07

### Guided tours on every tool
- **SHOW ME HOW** is now on all 30 tools. The nineteen that had no tour yet got one: Plate Tracker (1.1), Plate Layout (1.2), Master Mix (2.1), Dilution (2.2), Molarity (2.3), Serial Dilution (2.4), Cloning Reaction (2.6), Buffer Recipes (2.7), RPM ↔ g (3.1), Cryo Labels (4.1), Cell Count & Seeding (5.1), Protein Loading (5.2), Blot Densitometry (5.3), Doubling Time (5.4), SDS-PAGE Gel (5.6), Poster Check (6.1), Staining Cocktail (7.3), Scale Bar (8.1) and the Rodent Dosing Sheet (9.1).
- Each walks through the page on its example, one box at a time, with **DO IT FOR ME** where a step changes something: ask Dilution for 10 nM to see the two-step plan, switch Protein Loading to a quadratic fit, add three genes in Master Mix, skip the edge wells in Plate Layout, use a Hamilton syringe on the dosing sheet, fix a low-contrast bar in Scale Bar, load the wrong-shape poster in Poster Check.
- On the calculators that remember your last values, the tour sets them aside and opens on the page's own example; at the end you can put them back. Plate Tracker's tour only points at things and never touches the plate you are pipetting.
- On-page tours only; no PDF guides for these.
- Tested: the guided-tour tests now run on all 30 tools (every step finds its box, every action runs, own work set aside and put back, leaving halfway, phone width, no horizontal scroll, no JS errors).

## 2026-12-06

New tool: **Microbial Growth Curve Analyzer (12.1)** in a new SECTION 12 — MICROBIOLOGY.

### Microbial Growth Curve Analyzer (12.1) — new
- Drop the kinetic OD export from the plate reader as it comes: BioTek Gen5, Tecan i-control / SparkControl (also rotated and with decimal commas), BMG MARS, SoftMax Pro (plate or time format), any time × well table or a long table, as .xlsx, .csv or text, 96 or 384 wells. Times in clock format, seconds, minutes or hours are recognised; overflow marks count as saturated readings. A file with several reads (e.g. OD600 and GFP) lets you pick the read.
- Tap or drag the replicate groups and the medium blanks on a plate that shows each well's curve; rows and columns fill with one tap, common layouts and pasted plate maps fill the whole plate, and the layout is reused for the next file of the same plate size.
- Every well gets µmax (steepest 1-hour window of ln OD with R² ≥ 0.95), doubling time, lag (tangent method), max OD, AUC and generations; logistic and modified Gompertz fits are optional. Blanks are subtracted per time point, and a blank that grew is left out and named.
- Flags: no growth, no clean exponential phase, saturated readings, two-phase (diauxic) growth, decline after the peak, noisy points, too few readings and replicates that disagree. Every threshold is adjustable under JUDGEMENT THRESHOLDS.
- Each group shows mean ± SD and the fold µ against a reference group with Welch's t-test. Open a well to see its OD and ln OD curves; drag the edges of the µmax window, use the arrow keys or type it, or exclude the well.
- Export the groups and wells as CSV (or copy to Excel), the blanked curves, the curves and the µmax plot as SVG or PNG, a printable report and a methods paragraph; save a record to reopen later. Nothing is uploaded.
- Example: a simulated E. coli plate (eight strains and conditions, a contaminated blank, one odd replicate) opens on the first visit. SHOW ME HOW and the STEP-BY-STEP PDF GUIDE walk through it.

### Site (microbiology)
- Homepage SECTION 12 entry and index; structured data lists 30 tools, every tool page says ALL 30 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/growth-curve.png`), About page sources, contact topic "12.1 Growth Curve Analyzer"; related links from Doubling Time, IC50 and Plate Layout.
- Tested: 14 Node tests (the reader on ten export layouts, window fits, lag, AUC and model fits against NumPy/SciPy, path length, flags and verdicts) and 28 headless-browser tests (example verdicts, excluding a well, the window typed, dragged and moved with the keyboard, layout painting, settings, thresholds, every export, record round-trip, every fixture file including .xlsx and 384 wells, error messages, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests on all eleven toured tools.

### Guided tours on six more tools
- **SHOW ME HOW** now sits under the title of the ELISA Standard Curve Analyzer (5.5), qPCR Relative Quantification (2.5), Flow Antibody Titration (7.2), DNA & RNA Normalization (2.8), Microscopy Nyquist Calculator (8.2) and Protocol Timeline Planner (10.1). Each walks through the page on its example, one box at a time: what to do, why it matters, and **DO IT FOR ME** where a step loads or opens something (open sample S5 in ELISA, the LPS_1 working in qPCR, a 1.5× camera adapter in Nyquist, the overnight primary in the timeline).
- These six have the on-page tour only, no PDF guide yet.
- Your own work on these pages is set aside while the tour runs and can be put back at the end, as on the other toured tools — including the titration, normalization and Nyquist pages, whose saved settings the tour did not cover before.
- Tested: the guided-tour tests now run on all ten toured tools (every step finds its box, every action runs, own work put back, leaving halfway, phone width, no JS errors).

## 2026-12-05

New tool: **Sanger Sequence Verifier (11.1)** in a new SECTION 11 — SEQUENCES.

### Sanger Sequence Verifier (11.1) — new
- Drop a batch of .ab1 files from the sequencing core together with your plasmid (GenBank, FASTA or a pasted sequence). Reads are grouped into clones by file name (C2_M13F and C2_M13R are one clone); the grouping can be edited per read.
- Every read is trimmed by quality (Mott, error limit 0.05), turned round if it is a reverse read, and aligned to the plasmid — including reads that run across the origin of a circular plasmid. Failed reads and reads that don't match the plasmid are named as such.
- Pick the region that matters (the one coding feature that is not a resistance gene is picked for you, or choose any feature or type positions). Each clone gets **PASS**, **REVIEW** or **FAIL** on that region, with the reason: confident amino-acid changes (missense, nonsense, frameshift, in-frame insertions and deletions, lost stop or start), silent changes, mixed peaks, indels in homopolymer runs, reads that disagree, and parts of the region no good read covers.
- A difference is **confident** at Phred Q ≥ 30 with the second peak below 25% of the main peak; lower-quality or double-peak calls are CHECK, and very low quality is set aside. All cut-offs (also good-base Q 20, homopolymer length, mixed-template share, failed-read length, trimming limit) are in JUDGEMENT THRESHOLDS; changed values are marked and stated in the methods text.
- The trace viewer shows the reference, every read's chromatogram and the consensus base by base. Tap a difference to jump to its peaks; NEXT / PREVIOUS, go to position and three zoom levels.
- Export the clone table and the list of differences (CSV, or copy to Excel), the consensus of every clone (FASTA), the trace around the selected difference as SVG or PNG for a slide, a printable report and a methods paragraph. No watermark; nothing is uploaded.
- Example: pUC19 with a GFP insert and four clones (one clean, one with p.Y66H, one with a mixed peak, one with a failed read) opens on the first visit. SHOW ME HOW and the STEP-BY-STEP PDF GUIDE cover it as for the other piloted tools.

### Site (sequences)
- Homepage SECTION 11 entry and index; structured data lists 29 tools, every tool page says ALL 29 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/sanger-verify.png`), About page sources, contact topic "11.1 Sanger Verifier".
- Tested: 25 Node tests (the .ab1 reader against Biopython on three instrument files, alignment scores against Biopython's PairwiseAligner in 42 cases, trimming, orientation, origin-crossing reads, amino-acid effects and verdicts) and 18 headless-browser tests (example verdicts, detail and viewer, stepping through differences, thresholds and reset, every export, uploading files, regrouping and removing reads, a broken file, reload, print, no horizontal scroll at 1440 / 834 / 390 px, no JS errors), plus the guided-tour tests for all four piloted tools.

## 2026-12-04

### Guided tours and step-by-step PDF guides (pilot: IC50, Breeding Planner, Panel Designer)
- Under the title of the Dose-Response & IC50 Analyzer (5.7), the Mouse Breeding & Cohort Planner (9.2) and the Panel Designer (7.1): **SHOW ME HOW** walks you through the page on the example data, one box at a time — the box is highlighted, the card says what to do and why, and **DO IT FOR ME** does the step if you'd rather watch. Arrow keys move, Esc stops; on a phone the card sits at the bottom of the screen.
- Your own work is set aside while the tour runs. At the end, **PUT MY OWN WORK BACK** or **KEEP THE EXAMPLE**; if you leave halfway, the page offers the same choice next time.
- **STEP-BY-STEP PDF GUIDE**: the same steps as a printable guide, with a picture of the page at every step, the words you'll meet, a checklist for doing it with your own data, and what to do when something looks wrong.
- Panel Designer: **LOAD EXAMPLE PANEL** puts the 9-colour T-cell example back on the page.

## 2026-12-02

New tool: **Dose-Response & IC50 Analyzer (5.7)** in SECTION 05 — CELLS & PROTEIN.

New tool: **Mouse Breeding & Cohort Planner (9.2)** in SECTION 09 — ANIMALS.

### Mouse Breeding & Cohort Planner (9.2) — new
- Say which mice you need — genotype, sex and how many for each group — and get how many breeding females, pairs or trios and males to set up, for an 80%, 90% or 95% chance of getting all of them. The usual divide-by-the-averages number is shown next to it with its real chance of success (for 10 knock-outs and 10 wild-type littermates from het × het C57BL/6J pairs: 9 pairs by averages, enough only 41% of the time; 14 pairs for 90%).
- One to three loci: knock-out, flox or knock-in alleles, hemizygous transgenes such as Cre, and X-linked genes. Templates for Cre × flox, het × het, a Cre × flox × reporter triple cross and Cre × reporter.
- Routes over up to three generations: a parent marked BRED IN G1 is bred in the generation before, which works out how many to breed (minus any you already have).
- The offspring table shows every genotype as a share of females, males and all pups, and tags the ones each group can use. Groups that overlap, groups no pup can be, Cre+ × Cre+ crosses and very rare genotypes are flagged.
- Strain numbers for C57BL/6J, BALB/c, FVB/N, C3H, DBA/2, 129S1, CBA, NOD and NSG from the JAX breeding manual (litter size weaned and wean:born ratio), a generic set from the NC3Rs worked example, or your colony's own litter size, weaning rate and productive matings. One, two or three litters per dam.
- Dates worked back from the experiment: the age the mice should be, gestation, time to mating, biopsy, weaning and breeder age give a pairing window for every generation, a timeline, the total weeks, and the earliest possible start if the last pairing day has passed.
- Every default can be changed: confidence (80 / 90 / 95% or any value from 50 to 99%), litter size, weaning rate, productive matings, share of females, pairs or trios, litters per dam, cages each bred male serves in turn, mice per weaning cage, and every timing (age at start, gestation, pairing to mating, weaning, biopsy, breeder age, interval between litters). Values that differ from the strain's or the page's defaults are highlighted and counted, and RESET TO DEFAULTS puts them back; the plan, CSV and printed sheet state the values used.
- PRINT PLAN, PRINT CAGE CARDS (one per breeding cage, four to a page, numbered from the first cage number you give), COPY PLAN, CSV, a saved record and SHARE LINK (the plan travels in the link; nothing is uploaded).

### Site (animals)
- Homepage SECTION 09 entry and index count; structured data lists 28 tools, every tool page says ALL 28 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/breeding-planner.png`), About page sources, contact topic "9.2 Breeding Planner". The Dosing Sheet links to it under related tools.
- Tested: 13 Node tests (Mendelian ratios against a brute-force gamete enumeration for 1–3 loci and X-linked genes, the probability against an independent pup-by-pup calculation to 1e-9 and a 40 000-run simulation, the NC3Rs worked example, the JAX strain values, routes and dates) and 16 headless-browser tests (templates, groups and messages, strains, adjustable defaults and reset, generations, dates, CSV, copy, record, share link, print, no horizontal scroll at 1440 / 834 / 390 px, no JS errors).

### Dose-Response & IC50 Analyzer (5.7) — new
- Paste or open a plate reader export from an MTT, CCK-8, MTS, CellTiter-Glo, resazurin or SRB plate (it uses the ELISA analyzer's reader import: BioTek Gen5, SoftMax Pro, Tecan, BMG MARS, Thermo SkanIt, PerkinElmer, Bio-Rad and any 8×12 block). Several plates can be loaded as tabs; a file with several reads can be split into plates or used as signal and reference wavelength.
- Tap wells to mark compound, vehicle (100%), kill control or blank (0%), or excluded. The series brush paints a whole dilution series (top dose, fold, triplicate down or across) in one tap, and five ready layouts cover the usual plate designs. The layout can be copied to every plate.
- Each plate is normalised to its own controls (% of vehicle after subtracting the 0% reference), with Z′, S/B and vehicle CV per plate.
- Every compound on every plate is fitted with a four-parameter logistic curve in one go: relative IC50 with 95% CI, absolute IC50 (where the curve crosses 50%) with its CI, pIC50, Hill slope, top, bottom and R². Top, bottom and Hill slope can be fixed for all compounds or per compound. Compounds on several plates also get per-plate fits and a geometric mean. Choose a reference compound to get fold differences with a CI and p value.
- Each result has a verdict (reliable, use with caution, not reliable, inactive, no fit) and plain-language flags with what to do: no bottom or top plateau, IC50 outside the doses, CI wider than 10-fold, Hill slope outside 0.5–3, replicates that disagree, saturated wells, few doses on the slope, partial effect, plates that disagree.
- JUDGEMENT THRESHOLDS in step 3: every cut-off behind the verdicts and flags can be changed (inactive below 30% inhibition, CI wider than 10-fold, plateau covered to 80%, Hill slope 0.5–3, replicate SD 15%, R² 0.9, plates 3-fold apart, Z′ 0.5, vehicle CV 15%, S/B 3). Changed values are marked, kept in the browser, saved in the record and stated in the methods paragraph; RESET TO DEFAULTS puts them back.
- Tap a result for its curve and every well; tap a point to exclude it. TRY buttons refit with Bottom = 0, Top = 100 / Bottom = 0 or all free.
- Suggests the dose range for the next run (IC50 in the middle, at most 10× shift per round, a 2-fold series when few doses fall on the slope) and copies it.
- Overlay chart of up to 8 compounds; COPY TABLE, results CSV, normalised-data CSV, SVG and PNG of the curves, a print report, a saved record that recalculates when opened, and a methods paragraph for the paper. A table of values already normalised in Excel or Prism can be pasted instead of a plate.

### Flow Staining Cocktail (7.3)
- An antibody added from MY ANTIBODIES now remembers the staining volume its titer was saved at. If you change the staining volume afterwards, its amount per test is rescaled to the same concentration (before, it kept the amount from the moment it was added). Each row says what its amount is based on: the titer and its volume, "scaled to … from titer … (same concentration; not titrated at this volume)", a datasheet amount whose staining volume is not recorded, or "as entered". Typing over the amount makes it your own and stops the rescaling.
- The printed sheet shows the same line under each antibody. The CSV adds "amount as entered" and "basis" columns, rounds to 4 significant figures, and states the staining volume and cocktail per tube in its last line.
- The page says it runs in the browser with nothing to install.

### Panel Designer (7.1)
- The CSV export adds each dye's brightness (1–5) and where it comes from: the vendor's index (a relative scale for that vendor), your own rating, or unknown.
- The page says it runs in the browser with nothing to install.

### Site (cells & protein)
- Homepage SECTION 05 entry and index count; structured data lists 27 tools, every tool page says ALL 27 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/ic50.png`), About page sources, contact topic "5.7 Dose-Response & IC50".
- Tested: 21 Node tests (fits against SciPy to 1e-4, CIs to 2e-3, normalisation, flags, verdicts, adjustable thresholds, next-run ranges, series painting, table paste) and 16 headless-browser tests (example, detail panel, excluding a well, constraints, thresholds, language switch, every download, record round-trip, table paste, print, no horizontal scroll at 1440 / 834 / 390 px, no JS errors). The ELISA tests still pass with the shared fitting code.

## 2026-11-27

New tool: **DNA & RNA Normalization (2.8)** in SECTION 02 — CALCULATORS.

### DNA & RNA Normalization (2.8) — new
- Paste the results table from a NanoDrop or Qubit, or open the exported file (.csv, .tsv, .txt, .xlsx, or drop it on the box). It reads NanoDrop One/OneC, Eight, 8000 and 2000/Lite and Qubit 4 and Qubit Flex layouts, says which columns it used, converts ng/mL, µg/mL and mg/mL to ng/µL, reads decimal commas, and uses the Qubit's original sample concentration rather than the tube concentration. A plain list (name, ng/µL, optional 260/280 and 260/230) works too.
- Repeat readings of the same sample are averaged, with their CV; readings that disagree by more than 10% are flagged.
- Set the amount per tube (ng or µg) and the final volume, or the same ng/µL in every tube. One tap for common set-ups: RT 1 µg or 500 ng in 10 µL, RNA-seq 500 ng in 50 µL, DNA library 100 ng in 50 µL, 20 ng/µL for sequencing.
- Volumes are rounded to steps a pipette can set (0.01 µL under 2 µL, 0.1 µL up to 20 µL…), and GIVES shows the amount after rounding.
- Samples under the smallest volume you pipette (0.5 µL by default) get a pre-dilution (e.g. 1:4 — 2 µL + 6 µL water) and the volume of the diluted sample to add. Samples too dilute for the target use the whole volume and show what they give; the page offers the largest amount every sample can reach as a one-click target.
- 260/280 and 260/230 in green, amber or red for DNA or RNA (from the file, or chosen), with the likely cause (protein or phenol, RNA in a DNA prep, guanidine or EDTA carry-over) and what to do. Ratios under 10 ng/µL are greyed out as unreliable. The cut-offs can be changed.
- Pipetting sheet: tubes numbered 1, 2, 3… or a 96/384-well plate (down columns or along rows, any start well, skip edge wells) with a colour-coded plate map. Tick each tube on screen or on the plate map; ticks and settings are kept in the browser. Leave a sample out with × and bring it back.
- PRINT SHEET gives a one-page bench sheet with a title, date, target, tick boxes, the plate map and the notes. EXCEL saves a workbook with the sheet (purity colours, frozen header) and a plate-map tab; CSV and COPY TABLE for notebooks; LIQUID HANDLER saves a generic worklist CSV or a Tecan .gwl (diluent first, then sample).
- Hands the sample count to the Master Mix calculator and the sample names to Cryo Labels.

### Site (calculators)
- Homepage SECTION 02 entry and index count; structured data lists 26 tools, every tool page says ALL 26 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/nucleic-acid-normalization.png`), About page sources, contact topic "2.8 DNA/RNA Normalization". Cryo Labels now names the tool the IDs came from.
- Tested: 17 Node tests (each export layout, plain lists, repeats, purity, volumes against hand calculations, pre-dilution, plate positions, CSV, .gwl, an .xlsx that opens in openpyxl) and 21 headless-browser tests (example, presets, modes, limits, leaving out, ticks after reload, plate map, every download, Qubit paste, file open and drop, hand-offs, print layout, no horizontal scroll at 1440 / 834 / 390 px, no JS errors). Real NanoDrop and Qubit exports from the Allotropy test data were also read correctly.

## 2026-11-26

### Protocol Timeline Planner (10.1) — bench mode
- START BENCH MODE follows the plan live on a phone: one card per group with what to do now, a countdown and a progress bar, the step after next, and a COMING UP list. Press DONE as you finish each step.
- Re-plans on every DONE: the next step starts then, step buffers take up a delay first, a flexible wait shrinks or stretches inside its window to land back on plan, and whatever is left moves the rest of the group (shown as +10 min / −5 min). A step running long is shown as over time; a passive step that is due says how long it may still wait.
- Beeps and buzzes (where the phone allows) when a hands-on moment arrives, keeps the screen on, shows the countdown in the tab title, and warns when two groups will need you at once. START EVERYTHING NOW moves the whole plan to now, keeping the stagger; UNDO takes back a DONE.
- The run is saved in the browser, so a reload or a closed tab picks up where you were. BACK TO PLAN keeps it; END RUN clears it.
- SHARE PLAN copies a link (or opens the phone's share sheet) that rebuilds the protocol, times and groups on another device; nothing is uploaded.
- Works offline once opened: a service worker for this tool only keeps a copy of the page, its scripts, styles and fonts.
- Dates and times always show in English, whatever the browser language.
- Tested: 3 more Node tests of the re-plan, 12 headless-browser tests of bench mode with a faked clock (start, overrun, late DONE, alarm, reload, undo, end, two groups, 390 / 1280 px), share links and an offline reload.

## 2026-11-25

New tool: **Protocol Timeline Planner (10.1)** in a new SECTION 10 — PLANNING.

### Protocol Timeline Planner (10.1) — new
- Eight editable templates: western blot (overnight primary), IHC on paraffin (DAB), immunofluorescence on cells, lipofection, sandwich ELISA, co-IP, RNA to qPCR, plasmid miniprep — or a blank protocol. Each step has a time, an optional shortest–longest window, and the minutes you are needed at its start and end (washes: the minutes at each change). Times can be typed as 45, 1:30, 1 h 30 or 16 h.
- Plan from START AT or back from DONE BY, with your working day and minutes kept free at the end. A hands-on step that would fall at night is moved by stretching the nearest flexible step inside its window; the page says which step and by how much, and lists overnight leave and return windows.
- Groups (up to 12) staggered AUTO (earliest clash-free start for 1–3 people), FIXED GAP or SIDE BY SIDE. Each group has an optional buffer (a guard band after each of its hands-on minutes); every hands-on step gets a step buffer (10% by default).
- Timeline: summary, a to-scale chart of every group with nights shaded, notes for clashes, after-hours and weekend work, and a when-to-do-what list built for a phone.
- ADD TO CALENDAR saves an .ics file with every step and an alarm 5 minutes before each (calendar alarms ring when the phone is locked; a web page can't). COPY SCHEDULE and PRINT BENCH CARD.
- MY TEMPLATES: save your edited protocols in the browser, export and import them as JSON.

### Site (planning)
- Homepage SECTION 10 — PLANNING, finder chip and index; structured data lists 25 tools, every tool page says ALL 25 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/protocol-timeline.png`), About page sources, contact topic "10.1 Protocol Timeline".
- Tested: 14 Node tests of the scheduling core (forward and backward plans, stagger with buffers and 1–2 people, night stretching inside windows, the end of daylight saving, calendar file format) and headless-browser tests of the page, no JS errors, no horizontal scroll at 1440 / 834 / 390 px.

## 2026-11-24

New tool: **Microscopy Nyquist Calculator (8.2)** in SECTION 08 — IMAGING, with an open hardware library (objectives, cameras, confocal and spinning-disk systems) under CC BY 4.0.

### Microscopy Nyquist Calculator (8.2) — new
- Pick the mode (widefield, confocal, spinning disk, two-photon), the stand (tube lens), the objective, the camera or scanner, and up to four channels by dye. Results: target pixel and z step per channel (SVI definitions), the pixel you actually get, the verdict (UNDERSAMPLED / OK / OVERSAMPLED), resolution (Nikon MicroscopyU forms), field of view and the z-stack plan.
- Library: 31 objectives (Nikon, Evident, Zeiss, Leica), 15 cameras, 15 point-scan and spinning-disk systems, 34 dyes. Every entry links to the page its numbers were read from; values not yet confirmed against the maker are marked (check). Discontinued models are kept and marked.
- Every value can be typed by hand (magnification, NA, immersion, tube lens, pixel size, binning, adapter, scan field, zoom, frame, pinhole, wavelengths), so the calculation works for hardware that isn't in the library. Edited values are marked EDITED.
- Suggestions: camera adapter and binning combinations that reach Nyquist, the confocal zoom for a frame size, the spinning-disk pinhole in Airy units, tube-lens mismatch between stand and objective, vignetting for large sensors.
- MY HARDWARE: save your own objectives and cameras in the browser, export and import them as JSON.
- Large SUBMIT TO THE LIBRARY button opens the contact form with the hardware already written in.
- COPY SETTINGS, PRINT CARD, COPY SHARE LINK, and USE µm/px IN SCALE BAR.

### Scale Bar Maker (8.1)
- Camera calibration can now be filled from the library (camera and objective lists), and takes the µm/px sent from the Nyquist Calculator.

### Site (imaging)
- Homepage card in SECTION 08 (2 tools), structured data lists 24 tools, every tool page says ALL 24 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/nyquist.png`), About page sources, contact topic "8.2 Nyquist Calculator" with a hardware submission template.
- Data lives in `assets/data/microscopy-data.json`; `assets/data/build_data.py` checks it and rebuilds the page script and the library tables.
- Tested: Nyquist, resolution, camera and scan geometry matched an independent Python implementation (largest relative difference 2.2 × 10⁻¹⁶) in 43 Node tests, including the 63×/1.4 oil confocal check (43 nm / 130 nm at 488 nm); 19 headless-browser tests (every mode, manual entry, my hardware, share link, submit hand-off, scale-bar hand-off), no JS errors, no horizontal scroll at 1440 / 834 / 390 px.

## 2026-11-23

New tools: **Flow Antibody Titration Calculator (7.2)** and **Flow Staining Cocktail Calculator (7.3)** in SECTION 07 — CYTOMETRY, sharing one antibody list saved in the browser.

### Flow Antibody Titration Calculator (7.2) — new
- Enter the antibody (target, fluor, clone, lot), the stock in mg/mL and the datasheet's amount per test in µg or µL. Set the staining volume, the cell suspension you add, the start (4× the recommendation by default), the step (2-fold) and the number of tubes (8).
- SERIAL TRANSFER: one top mix carried from tube to tube, with the exact volumes (default: tube 1 = 11 µL antibody + 99 µL buffer, 55 µL into 55 µL buffer each step, 55 µL discarded from the last tube). The antibody mix is made concentrated for the cells you add (50 µL mix + 50 µL cells → 2×). TUBE BY TUBE: antibody and buffer per tube, with one shared predilution for every tube under 0.5 µL. Print with tick boxes, copy or CSV.
- STAIN INDEX: paste a statistics table (FlowJo table editor, FCS Express, Diva, Kaluza, a spreadsheet; tab, comma or semicolon, decimal commas) or open a .csv. Columns are found by name (Median, Robust SD, 84th percentile, + / − populations) and can be changed; amounts are read from sample names (1:200, 0.25 µg, 2 µL, 4x) or taken in order from the series, and can be typed over.
- Stain index (Maecker et al. 2004: (pos − neg) ÷ 2 rSD of the negative), 84th-percentile separation index, or positive ÷ negative when there is no spread column. Marks the best amount and the lowest amount within 90% of it, flags a negative population more than twice as bright as at the lowest amount, and says when the best is at the top or bottom of the series. Chart as SVG or PNG, results CSV.
- SAVE TO MY ANTIBODIES keeps the chosen amount with the staining volume, cells, date and index; the list can be exported and imported as JSON.

### Flow Staining Cocktail Calculator (7.3) — new
- Tubes to stain with extra as a percentage or whole tubes, final staining volume and cocktail per tube. Antibodies in µL per test, µg per test (with stock) or 1:X of the staining volume; add them from MY ANTIBODIES (a titer from another staining volume is scaled to the same concentration) or send the panel from Panel Designer.
- One table in order of addition — staining buffer, Brilliant Stain Buffer (presets 50 µL / Plus 10 µL per test, editable), Fc block, antibodies — with per-tube and total volumes, µg used, tick boxes, and the cocktail total.
- Checks: totals under 0.5 µL (with a predilution and the tube count that avoids it), antibodies that don't fit the cocktail volume (with the smallest volume that works), two or more Brilliant polymer dyes without Brilliant Stain Buffer. Rows ticked VIABILITY go to their own table, to stain in protein-free PBS first.
- PRINT SHEET, CSV and COPY SHARE LINK (the whole cocktail in the link).

### Site (cytometry)
- Panel Designer: new BUILD STAINING COCKTAIL button sends its markers and dyes to 7.3; related tools now point to 7.2 and 7.3.
- The ELISA page's file reading moved to a shared `assets/grid-core.js`, also used by 7.2; ELISA behaves the same (its 50 tests pass unchanged).
- Homepage cards in SECTION 07 (3 tools), structured data lists 23 tools, every tool page says ALL 23 TOOLS; 404 index, `llms.txt`, sitemap, social cards (`assets/og/antibody-titration.png`, `assets/og/staining-cocktail.png`), About page sources, and contact topics "7.2 Antibody Titration" and "7.3 Staining Cocktail".
- Tested: series, indexes and cocktails matched an independent Python implementation (largest relative difference 2 × 10⁻¹⁶) in 23 Node tests; 17 headless-browser tests (series plan, shared predilution, paste → stain index, separation index from semicolon CSV, downloads, library across both pages, titer scaling, warnings, row removal right after typing, share link, Panel Designer hand-off), no JS errors, no horizontal scroll at 1440 / 834 / 390 px.

## 2026-11-21

New tools: **ELISA Standard Curve Analyzer (5.5)** and **SDS-PAGE Gel Recipe Calculator (5.6)** in SECTION 05 — CELLS & PROTEIN, and **Buffer Recipe Calculator (2.7)** in SECTION 02 — CALCULATORS.

### SDS-PAGE Gel Recipe Calculator (5.6) — new
- Pick the plates — Bio-Rad Mini-PROTEAN 0.75, 1.0 or 1.5 mm (4.2 / 5.6 / 8.4 mL cassettes, from the Mini-PROTEAN Tetra manual) or any glass size by width × height × spacer — and the number of gels. Up to four resolving percentages in one batch (e.g. two 10% and two 12% gels), one stacking gel for all of them.
- Overage (10% by default) and an optional round-up of each mix to 0.5, 1 or 5 mL. The resolving gel takes 75% of the cassette by default (about 1.5–2 cm left for the stacking gel and comb on a mini gel); the share can be changed, and the page shows what to pour per gel.
- YOUR STOCKS, kept in the browser: 30% or 40% acrylamide/bis (ratio label 37.5:1, 29:1 or 19:1), Tris-HCl pH 8.8 and pH 6.8 molarities, SDS and APS strengths, and the final concentration of every component (Laemmli defaults: 0.375 M / 0.125 M Tris, 0.1% SDS, 0.05% APS, 0.05% / 0.1% TEMED). Any of them can be 0, e.g. no SDS for a native gel. A link opens the stocks in the Buffer Recipe Calculator.
- Water EXACT TOTAL (the mix is exactly the volume shown) or AS PRINTED (APS and TEMED left out of the water sum, the way most printed recipes are written).
- One recipe card per mix in order of addition — water, Tris, acrylamide, SDS, then APS and TEMED last — with a tick box per component, the total and the volume to pour per gel. Flags volumes under 2 µL, a stacking gel not below the resolving gel and percentages above 20%; refuses a gel percentage at or above the acrylamide stock and mixes whose components add up to more than the volume.
- COPY RECIPE and PRINT (recipe cards only, with tick boxes).
- Tested: every volume matched an independent Python implementation on six single mixes and three multi-gel plans (largest relative difference 3 × 10⁻¹⁶), and reproduces the Bio-Rad manual's 10 mL 10% gel (4.1 mL water as printed, 3.33 mL acrylamide, 2.5 mL Tris, 0.1 mL SDS, 50 µL APS, 5 µL TEMED) and the Robertson lab's 40% acrylamide resolving and stacking gels; 8 headless-browser tests (stocks kept after reload, ticking, refusals, extra percentages, notes, copy), no JS errors, no horizontal scroll at 1440 / 834 / 390 px.

### Buffer Recipe Calculator (2.7) — new
- 14 built-in recipes, each with its 1× composition and source on the page: Tris-glycine-SDS running buffer, Towbin transfer buffer, TBS, TBST, PBS, PBST, RIPA, TAE, TBE, 1.5 M Tris-HCl pH 8.8, 0.5 M Tris-HCl pH 6.8, 10% SDS, 10% APS and 0.5 M EDTA pH 8.0, plus a custom recipe.
- MAKE FROM POWDER: any strength (5×, 10×, 50× or 1×) and volume gives the grams or millilitres of each component, the pH step and the volume to make up to. DILUTE A STOCK: stock, water and the at-use additions for any volume and strength.
- Every row can be edited: concentration at 1× in M, mM, µM, % w/v or % v/v; powder (needs the MW), neat liquid (methanol, Tween-20, NP-40, glacial acetic acid as 17.5 M) or a stock solution you already have; AT USE for what goes in only at working strength, such as the methanol in transfer buffer or the Tween in TBST. Hydrates: type the MW on the bottle (Na₂HPO₄ forms listed). Edited recipes are marked and can be restored.
- Notes when a stock is stronger than the usual one, a mass is under 10 mg, a stock solution is too weak for the strength asked, or the liquids don't fit.
- COPY RECIPE and PRINT. `?preset=` opens a recipe directly.
- Tested: every amount matched an independent Python implementation on nine recipes and four dilutions, and reproduces 10× PBS (Fisher: 80 g NaCl, 2 g KCl, 14.4 g Na₂HPO₄, 2.4 g KH₂PO₄), 5× TBE (CSH Protocols: 54 g, 27.5 g, 20 mL) and 10× TAE (Fisher: 48.4 g, 11.4 mL); 8 headless-browser tests (presets, Towbin dilution 100 + 200 + 700 mL, hydrate MW, editing a row's form, weak-stock refusal, `?preset=`, copy), no JS errors, no horizontal scroll at 1440 / 834 / 390 px.

### Site (gels & buffers)
- Homepage cards in SECTION 02 (7 tools) and SECTION 05 (6 tools), structured data lists 21 tools, every tool page says ALL 21 TOOLS; 404 index, `llms.txt`, sitemap, social cards (`assets/og/sds-page-gel.png`, `assets/og/buffer-recipes.png`), About page sources, and contact topics "2.7 Buffer Recipes" and "5.6 SDS-PAGE Gel Recipe".

### ELISA Standard Curve Analyzer (5.5) — new
- Open or drop the plate reader export, or paste the 8×12 block from Excel (with or without the A–H / 1–12 labels, or as a well + value list). Reads BioTek Gen5 (also two reads on alternate lines), SoftMax Pro plate format (wavelengths side by side, UTF-16), Tecan i-control / Magellan, BMG MARS (plate or list, decimal commas), Thermo SkanIt and PerkinElmer EnVision / VICTOR layouts, .txt, .csv or .xlsx. With several reads the 450 nm signal and the 570–690 nm reference are picked and the reference is subtracted per well; both can be changed. Overflow marks (OVRFLW, Over, Range?, ***) count as saturated wells. REPORT A FORMAT PROBLEM (step 1, opens by itself when a file can't be read) sends what went wrong, the reader and what the page detected through the site's contact form, optionally with the file's first rows with every digit masked; the preview shows exactly what is sent and the file is never uploaded.
- Layout on a tappable 8×12 plate: STANDARD, SAMPLE, CONTROL, BLANK, EXCLUDE or ERASE, 1–4 replicates across or down, auto-numbered; four common kit layouts in one tap. Standard concentrations typed or filled from the top and the fold (last one 0); a name and dilution per sample, typed, set for all, or pasted as a list; controls take an expected value.
- Fit: 4PL or 5PL by weighted least squares (1/Y², 1/Y or none, weights from each standard level's mean OD so the fit can be reproduced elsewhere), Levenberg–Marquardt from many starting values. AUTO uses 5PL only when an F-test favours it and its parameters are well determined; otherwise it says why 4PL was used (no convergence, a parameter on its limit, asymmetry with SE larger than itself, starts disagreeing, too few points). Parameters with SE, R², S<sub>y.x</sub>, iterations and how many starts agree.
- Zero standard fitted as a point or subtracted; blank wells subtracted when there are any. Sandwich and competitive assays (direction detected, %B/B0 shown, a warning if it contradicts the type you chose).
- Standards read back off the curve with recovery; the quantification range (LLOQ–ULOQ) is the widest run recovering 80–120% with CV ≤ 20%, one more level at either end at 75–125% / 25% (FDA 2018, ICH M10), or simply all standards. LOD from the zero standard or blanks (mean ± 3 SD).
- Results: in-well concentration, × dilution, the value to report (> ULOQ × dilution or < LLOQ × dilution when out of range, the extrapolated number only in grey), flags for > ULOQ, < LLOQ, above / below the curve, saturated, high replicate CV (15% by default), single well, < LOD and control recovery outside 80–120%. Each flagged sample gets the next step, e.g. "Dilute 10× more — re-run at 1:20", "Re-run less diluted, at 1:2", or "Replicates disagree", collected in a copyable re-run list. Tap a row for the working with its numbers.
- Curve chart (log axis, zero standard on a broken axis, range shaded, samples on the curve) as SVG or PNG; COPY TABLE; CSV; COPY METHODS paragraph; PRINT REPORT (or save as PDF) with analyte, lot, operator, date, plate map, fit, standards, results and re-run list; SAVE RECORD (`.elisa.json`, algorithm `labmate-elisa-1`; reopening recalculates and says whether every result matches).
- Example on first visit: a simulated human IL-6 sandwich ELISA in Gen5 format; the file can be downloaded.
- Tested: 4PL and 5PL parameters, standard errors, residual sums of squares and F-test p-values match SciPy's MINPACK Levenberg–Marquardt on four simulated curves × three weightings (largest relative parameter difference 5 × 10⁻⁶), and 5PL is refused on a curve with too few points; 11 rule tests (range, flags, advice, blank handling, competitive, exclusions); the same plate written in eight export layouts gives identical values; 15 page tests (layout painting, exclusion, settings, language switch, CSV, record round-trip and tamper check, paste, print), no JS errors, no horizontal scroll at 1440 / 834 / 390 px in both languages. The export layouts were written from the vendors' documented formats, not from files exported in a lab.

### Site (ELISA)
- Homepage card in SECTION 05 (5 tools), structured data lists 19 tools, every tool page says ALL 19 TOOLS; 404 index, `llms.txt`, sitemap, social card (`assets/og/elisa.png`), About page sources, and contact topic "5.5 ELISA Standard Curve" with a template for adding a plate reader.

## 2026-11-20

New tool: **Cloning Reaction Calculator (2.6)** in SECTION 02 — CALCULATORS.

### Panel Designer (7.1) — SUGGEST explains its picks
- Two suggested dyes that need the same detector (conventional) or have near-identical signatures (spectral), such as BV421 and Alexa Fluor 405, are now labelled "either this or …, not both". The list says it holds alternatives for one row; dyes already in the panel were, and still are, kept off a detector they would share.
- Brightness values from the BioLegend Fluorophore Brightness Index (1–5) added for 18 more dyes: BV421, BV510, BV570, BV605, BV650, BV711, BV750, FITC, Alexa Fluor 488, PerCP, PerCP-Cy5.5, PE-Cy5, PE-Cy7, APC, Alexa Fluor 647, Alexa Fluor 700, APC-Cy7 and APC-Fire 810 — 27 of the 199 built-in dyes now have one, including every antibody dye in the sample panel. EXPRESSION now changes the suggestions for most common panels (on the sample Attune NxT panel, LOW brings in BV605 and drops PerCP).
- Each suggestion shows the brightness it was scored with and whose rating it is (e.g. "4/5, BioLegend"), or "brightness unknown". The page now says plainly that brightness is each vendor's relative rating for its own conjugates, not one absolute scale across vendors (DYE 1–5 header, the hover on each value, the note under SUGGEST and a new FAQ). Pick a number in DYE 1–5 to use your own.
- On a row marked CHECK, your own DYE 1–5 rating for the dye already on it is now used when that dye is scored again, the same way the CHECK column uses it.
- Rankings are otherwise unchanged. Tested: 14 headless-browser regression tests (same-row and cross-row BV421 / Alexa Fluor 405 on the Attune NxT and Cytek Aurora, expression with known and unknown brightness, your own rating, share-link restore), no JS errors, no horizontal scroll at 1440 / 390 px.

### Cloning Reaction Calculator (2.6) — new
- One fragment table for three systems: ligation with T4 DNA ligase, Gibson and NEBuilder HiFi assembly, and Golden Gate with BsaI-HFv2 or BsmBI-v2. Switching keeps your fragments and changes only the rules and the mix.
- Per fragment: length in bp and a concentration in ng/µL or nM give pmol/µL, nM and the µL to take, with the pmol and ng that volume really delivers and the molar ratio it really gives after rounding to your pipette (0.1, 0.25 or 0.5 µL).
- Ratios start at what the protocol asks for and can be typed over: a 2-fold excess of each insert for 2–3 fragments by NEBuilder HiFi, 1:1 for 4–6, 5-fold for an insert under 200 bp, 2:1 insert:vector for Golden Gate, 1:3 for a ligation (1:10 at 100 bp or less).
- Set the amount by the vector in ng, the way protocols are written, or by the total pmol you want in the tube.
- Checks with the number that fixes them: the fragments will not fit in the reaction (run it in 25 or 50 µL, scale the DNA down if the lower total stays in range, or concentrate the fragment that takes the most room — one tap applies it), a volume under 0.5 µL (the dilution that makes it 1 µL), unpurified PCR product over 20% of the reaction, total DNA outside the vendor's range, vector outside 50–100 ng, a short insert below the 5-fold excess, a ratio rule that changed at 4 fragments, rounding over 10%, and a concentration that looks like the wrong unit.
- Master mix, buffer, enzyme and water are worked out from the reaction volume, with the incubation for the system and fragment count printed beside it. Scale to any number of reactions with overage.
- WORKING panel shows the arithmetic for any fragment. COPY RECIPE and PRINT SHEET (components, per-reaction and master-mix volumes, check boxes, the fragment table, incubation, checks and sign-off lines).
- On a phone each fragment becomes a card, so TAKE µL is never off-screen.
- Tested: every pmol/µL, volume, rounded amount, molar ratio, water volume and total matched an independent Python implementation on five test sets (two-fragment HiFi, five-fragment HiFi by total pmol, a ligation with a short insert, a nine-insert Golden Gate and an nM-input Gibson in 25 µL at 0.5 µL steps), 0 mismatches; fix buttons, paste, printing and the example were checked in a headless browser, no JS errors, no horizontal scroll at 1440 / 834 / 390 px.
- Reference section: total DNA and molar ratio by system with the vendor sources, and an ng-per-pmol table by fragment length. Contact topic "2.6 Cloning Reaction".

## 2026-11-18

New tools: **qPCR Relative Quantification (2.5)** in SECTION 02 — CALCULATORS, and **Rodent Dosing Sheet (9.1)** in a new SECTION 09 — ANIMALS.

### Rodent Dosing Sheet (9.1) — new
- Paste the batch from Excel or a weighing log (ID, cage, group, weight in g), or open a CSV. Columns are found by header name, or by position without one; tabs, commas, semicolons, decimal commas and "25.3 g" are read. A list that looks like it was typed in kg can be converted with one click.
- Species (mouse, rat, other) and route (PO, IP, SC, IV bolus, IV slow injection, IM). Two ways to dose: a known working concentration (mg/mL), or a fixed volume (mL/kg) that gives the concentration to make. Doses per group in mg/kg or µg/kg; a dose of 0 is a vehicle group and gets the same mL/kg as the dosed groups.
- Each volume is rounded to the chosen syringe's graduations (0.3 / 0.5 / 1 / 3 / 5 mL, 100 µL Hamilton, or your own), with the change in dose shown; TOO SMALL (under 2 graduations) and ROUNDING (over 5%) flags suggest a finer syringe or the dilution that fixes it. OVER SYRINGE when one dose won't fit.
- Volume limits: good-practice (amber) and maximum (red) from Diehl et al. 2001, a CONSERVATIVE set (lower of Diehl and the ULAM-based tables of Wayne State / WVU), or MY INSTITUTION — your own table, kept in the browser. IM is checked per site with the number of sites needed; mouse SC over 1 mL is told to split sites. When a group is over, the page gives the lowest concentration that brings it back to good practice. Also flagged: unusual weights, missing weights, duplicate IDs, oil or suspension vehicles for IV, more than 10% DMSO for IP/IV.
- Recipe per group: days × doses per day, overage %, dead volume per animal, salt factor and purity; drug to weigh, or stock to take (the stock counts toward its solvent, e.g. the 10% DMSO, and the page says when the stock is too weak to fit); each vehicle component in order of addition. Presets: saline, PBS, corn oil, 0.5% CMC-Na, 10% DMSO / 40% PEG300 / 5% Tween-80 / 45% saline, 10% DMSO in corn oil, 10% DMSO in 20% SBE-β-CD, or custom.
- WORKING panel puts any animal's numbers into the formula. COPY TABLE, CSV, SAVE RECORD (`.dosing.json`, algorithm `labmate-dosing-1`; reopening recalculates and says whether every volume matches).
- PRINT DOSING SHEET: study, protocol, compound/lot, date and operator; per group, large-type volumes, a check box per dose day, time, initials and notes columns, flagged animals marked ⚠, the preparation recipe with prepared-by / checked-by lines; optionally a new page per group.
- Example on first visit: tamoxifen 75 mg/kg IP in corn oil, 5 days, two cages.
- Tested: every per-animal dose, volume, rounding, mL/kg, limit flag and recipe total matched an independent Python implementation on four test sets (120 values, largest relative difference 2 × 10⁻¹⁶), including fixed mL/kg with four dose groups, a DMSO stock with salt factor and purity, a rat SC course in µg/kg and IM per-site limits; kg conversion, stock and vehicle-sum errors, custom limits, CSV, record round-trip and printing (A4 / Letter, one page per group) work; no horizontal scroll at 1440 / 834 / 390 px; no JS errors.
- Contact: "9.1 Dosing Sheet" in the contact form; "Send it to us" next to the limits opens the form with a template for an institution's volume table.

### Site (dosing)
- Homepage: new SECTION 09 — ANIMALS with its filter chip and INDEX line; structured data lists 17 tools; every tool page says ALL 17 TOOLS. 404 index, `llms.txt`, sitemap, social card (`assets/og/dosing.png`) and the About page's sources list updated.

### qPCR Relative Quantification (2.5) — new
- Open or drop the results export from the qPCR instrument (several files at once): Bio-Rad CFX (Quantification Cq Results, .csv/.xlsx), Thermo QuantStudio / ViiA 7 / 7500 / StepOne (.txt with its [Results] section, or .xlsx), Roche LightCycler 480 (text, one file per channel — name the gene) and LightCycler 96, Qiagen Rotor-Gene, RDML, or any table with sample, gene and Cq columns. Paste from Excel works too, including a samples × genes table. Semicolon files with decimal commas are read correctly. The header row is found automatically; the columns used can be changed per file. Old .xls and run files (.eds) get a message saying what to export instead.
- **Can't read your instrument?** A link on the page and in the reference table opens the contact form set to qPCR, with a template for the instrument, software version and export menu.
- Design: samples are biological replicates, grouped from names like Ctrl_1 / KO 3 (or CFX's Biological Set Name); common reference genes are recognised; control group and calibrator (control-group mean or one sample) can be chosen.
- Efficiency per gene: 100% (2^−ΔΔCq), a typed value (95 or 1.95), or fitted from the standard wells in the file (slope, E, R², number of levels, flags outside 90–110%, R² < 0.98, < 5 levels).
- Check: plate map (96/384) coloured by gene — tap a well to exclude it; replicate table with HIGH SD, NO AMP, NOT DETECTED, LATE Cq and SINGLE WELL flags; for triplicates the well furthest from the median is pointed out when dropping it brings the SD below 0.2. Nothing is removed automatically. Undetermined wells are never set to 40. NTC / no-RT wells within 5 cycles of the samples are flagged.
- Reference genes: geNorm M with two or more references, and a REFERENCE SHIFT warning when the reference level differs by more than 0.5 log₂ units between groups.
- Calculation: efficiency-corrected relative quantities normalised to the geometric mean of the references (Hellemans 2007); with E = 2 this is exactly −ΔΔCq, with one reference it is Pfaffl. Group fold change = 2^mean of the replicates' log₂ values, with error bars (SEM, SD or 95% CI) on the log scale; one sample per group shows the technical error only and is labelled so. Welch t-test against the control with Holm correction (n ≥ 3 per group).
- Results: fold-change chart (log₂ or linear axis, dots for every replicate, p-values optional) as PNG or SVG; table; per-replicate values with a WORKING panel that puts the numbers into the formula; COPY TABLE; CSV with groups, replicates, efficiencies and every well (and why it was excluded); COPY METHODS paragraph with efficiencies, references, calibrator, exclusions, statistics and geNorm M; SAVE RECORD (`.qpcr.json`, algorithm `labmate-qpcr-1`; reopening recalculates and says whether every result matches); PRINT.
- Example run (QuantStudio text export) on first visit; the file can be downloaded.
- Tested: results match an independent NumPy/SciPy implementation (relative difference ≤ 3 × 10⁻⁶ on three test sets, including three groups, three references and typed efficiencies); the same run written as CFX .csv/.xlsx, QuantStudio .txt/.xlsx, 7500, LightCycler 480 (incl. a UTF-16 file), LightCycler 96, Rotor-Gene, RDML, a semicolon/decimal-comma file and a wide table gives identical fold changes; excluding a well, the record round-trip and all exports work; no horizontal scroll at 1440 / 834 / 390 px; no JS errors. The export layouts were written from the instruments' documented formats, not from files exported in a lab.

### Contact form — new
- New **Contact** page (`/contact/`) replaces the hello@labmate.tools email links everywhere. Pick what it's about from a list of every tool (or the site in general, or a new tool request), choose Question / Problem / Request, add a name and email if you want a reply, and send. Messages go through Formspree; the Privacy page says so.
- Every tool page has a CONTACT link in the footer and "Question or problem? Contact us" under Related tools; both open the form with that tool already selected.
- Homepage "Send a request", the FAQ, About and Privacy now point to the form.

### Site
- Homepage: qPCR ΔΔCq in SECTION 02 (now "Mixes, dilutions, molarity, qPCR"), INDEX shows 5 calculators; structured data lists 16 tools.
- 404 index, `llms.txt`, sitemap, social card (`assets/og/qpcr.png`) and the About page's sources list updated; every tool page now says ALL 16 TOOLS.

## 2026-11-10

New tool: **Doubling Time & Growth Rate (5.4)** in SECTION 05 — CELLS & PROTEIN.

### Doubling Time (5.4) — new
- One table for a whole batch of cultures: name/batch, start count N₀, end count N, optional split factor, interval, note. Up to 300 rows; Enter on the last row adds the next one (P14 → P15).
- Time as an **interval** (hours or days — switching converts the numbers) or as **start and end date-times**; the interval is then worked out and locked.
- Counts are total cells, or cells/mL with a warning that the volume must not have changed.
- For each row: fold change, **population doublings**, **doubling time** and **specific growth rate μ** (/h and /day), kept apart; doublings per hour is shown separately and labelled "not μ".
- Tap a row for the full **working**, plus the doubling-time range if each count is off by 10%.
- Checks: NO NET GROWTH (no doubling time given, nothing forced positive), SMALL CHANGE (< 1.5-fold), SHORT INTERVAL (< 12 h), LONG INTERVAL (> 7 days), VERY FAST (< 10 h), SPLIT (assumed exact). Bad inputs are highlighted and the row says why.
- **By cell line**: rows with the same name (a trailing passage number like P14 ignored) give cumulative doublings and an overall doubling time = total time × ln 2 ÷ total ln(fold).
- Import: paste from Excel or open a CSV — columns by position, or found by header name (start, end, hours/days, split, start time, end time, note).
- Export: COPY TABLE, CSV with every intermediate value, **SAVE RECORD** (`.growth.json` with inputs, settings, results, algorithm `labmate-dt-1`; reopening recalculates and says whether every value matches), **PRINT WORKSHEET** (landscape, with formula line and Counted by / Checked by).
- Table kept on this device; CLEAR empties it. Example cultures on first visit.
- Tested in headless Chromium: 100,000 → 400,000 in 48 h gives 2 doublings, 24 h, μ 0.02888 /h; hours ↔ days and date-time intervals give the same result; per-line overall values checked by hand; record round-trip matches; Cell Count hand-off; no horizontal scroll at 1440 / 834 / 390 px; no JS errors.

### Site
- Cell Count & Seeding: **LOG FOR DOUBLING TIME →** sends this count (cells/mL × mL you have) with the time now. The first count starts a row, the next one finishes it. Related tools include Doubling Time.
- Homepage: Doubling Time in SECTION 05 (now "Counting, growth, loading & blots"), INDEX shows 4 tools; structured data lists 15 tools.
- 404 index, `llms.txt`, sitemap and social card (`assets/og/doubling-time.png`) added; every tool page now says ALL 15 TOOLS.

## 2026-11-08

New tool: **Blot Densitometry (5.3)** in SECTION 05 — CELLS & PROTEIN.

### Blot Densitometry (5.3) — new
- Open the blot image from your imager; it is measured in the browser and never uploaded. Own PNG and TIFF readers take the **raw pixel values** (no browser colour or gamma correction): 1–16-bit grey PNG; 8/16/32-bit grey TIFF incl. float, uncompressed, LZW, PackBits, Deflate. RGB with equal channels is used as grey; true colour is measured as (R+G+B) ÷ 3 like ImageJ and flagged; JPEG/WebP open but are flagged as lossy. White-is-zero TIFFs are flipped to match the display. Vendor formats (.scn, .1sc…) get an "export a TIFF" message. Up to 40 MP.
- Lanes: count, reference lane, sample names pasted one per line (or sent from Protein Loading).
- Band rows (up to 6): name, role (target / loading control), NORMALISE TO, one box size per row. **PLACE ROW** — click the first and last band, boxes go on every lane evenly spaced; drag, arrow keys (Shift = 10 px), MOVE WHOLE ROW; background box per band, placed above or below; exclude a lane.
- Arithmetic: corrected = Σ − background × area (light bands) or background × area − Σ (dark bands); background = mean or median of the equal-size box, or none. Normalised = target ÷ control in the same lane; relative to the reference lane. Negatives are reported as they are.
- Checks: file type and bit depth, polarity vs. the image, saturated pixels (0 or the type maximum) per band, boxes past the edge, background overlapping a band, bands within 3× background noise, missing lanes, loading-control spread > 1.5×, unusable reference lane.
- Display contrast (black/white, auto, full range, invert) never changes the numbers. Selected-box panel with values and a profile down the box.
- Results table + bar chart. Export: **project file** (`.blot.json`: original image, boxes, settings, algorithm `labmate-bd-1`, saved results — reopening recomputes and says whether every value matches), CSV with every intermediate value, COPY TABLE for Excel, image with boxes (PNG), **ImageJ macro** that draws and measures the same rectangles in Fiji, COPY METHODS sentence.
- Box positions for the last image are remembered on this device; reopening the same file offers RESTORE BOXES.
- SAMPLE BLOT: a fictional 16-bit blot (6 lanes, target + β-actin, one over-exposed band).
- Tested in headless Chromium: 11 file variants (16-bit TIFF ×4 compressions, 16/8-bit PNG, 8-bit TIFF, RGB equal/unequal PNG, 32-bit float TIFF, white-is-zero TIFF) — box sums, areas and median backgrounds match NumPy exactly; project file round-trip matches all 12 values; no horizontal scroll at 1440 / 834 / 390 px; no JS errors.

### Site
- Homepage: Blot Densitometry in SECTION 05 (now "Counting, seeding, loading & blots"), INDEX shows 3 tools; structured data lists 14 tools.
- 404 index, `llms.txt`, sitemap and social card (`assets/og/blot-densitometry.png`) added; every tool page now says ALL 14 TOOLS.
- Protein Loading: **QUANTIFY THE BLOT →** sends the sample names as lanes; related tools include Blot Densitometry.

## 2026-10-15

New section and tool: **SECTION 08 — IMAGING · Scale Bar Maker (8.1)**.

### Scale Bar (8.1) — new
- Drop a batch of microscope images (PNG, JPG, WebP, BMP, TIFF). Images are opened in the browser and never uploaded.
- Calibration three ways: type µm/px (or nm/px, px/µm); **MEASURE** — drag a line across a stage micrometer or any known length, with 1-px nudges and a horizontal lock; **CAMERA** — camera pixel × binning ÷ magnification, marked as an estimate.
- Named **presets** per microscope set-up (objective, camera, binning, image size), kept in this browser; export/import as JSON. A preset used on images of a different size is flagged ("fine if cropped, wrong if resized").
- Reads the scale saved in **ImageJ / Fiji TIFFs, OME-TIFF PhysicalSizeX**, centimetre TIFF resolution tags and PNG pHYs; shown as a suggestion and checked against the value in use. Print DPI values are ignored.
- Built-in TIFF reader: 1/8/16/32-bit grey, RGB, palette; uncompressed, LZW, PackBits, Deflate; first page of a stack. 16/32-bit images become an 8-bit display copy (MIN–MAX or FULL RANGE), noted per image. Tiled TIFF, BigTIFF and vendor formats (.czi, .nd2, .lif, .oib) are refused with a clear message.
- One bar for the whole batch: AUTO picks the largest 1-2-5 round length up to 20% of the narrowest field, or FIXED length in nm/µm/mm. Corner, colour, label above/below/none, Arial or Plex Sans, background box, outline; thickness, text and margin scale with each image.
- Drag the bar on any image; USE THIS SPOT ON ALL; per-image calibration (batch, from the file, or its own / a preset).
- Checks per image: calibration and source, scale in file, bar length in px with rounding error (flagged > 1%), fits on the image, contrast behind the bar, bit depth, stack pages, > 16.7 MP on iPad.
- Export: ZIP of copies at the original pixel size (PNG, JPG or same as file) + `calibration.csv` + settings JSON; single image; CSV only; COPY LEGEND ("Scale bars, 50 µm."). Own ZIP writer, no libraries.
- SAMPLE BATCH: a drawn stage micrometer (measured automatically), three fictional micrographs and a 16-bit ImageJ TIFF, all at 0.5 µm/px.
- Tested in headless Chromium: 10 TIFF variants decoded pixel-identical to the source; bars measured in the exported PNGs at exactly 80 px (20 µm at 0.25 µm/px) and 100 px (50 µm at 0.5 µm/px); no horizontal scroll at 1440 / 834 / 390 px; no JS errors.

### Site
- Homepage: SECTION 08 — IMAGING in the catalog, INDEX and filter chips; intro mentions the microscope; structured data lists 13 tools.
- 404 index, `llms.txt`, sitemap and social card (`assets/og/scale-bar.png`) added; every tool page now says ALL 13 TOOLS.
- Poster Check's related tools now include Scale Bar.

## 2026-10-12

Making every page easier for search engines and AI assistants to read, trust and quote.

### Every tool page
- New **REFERENCE** block above the FAQ: the values each tool uses, as plain tables on the page instead of only inside the script — plate and flask areas (Cell Count & Seeding), the 13 cytometer presets with their source sheets and the dye list by laser (Panel Designer), the built-in cryo label sheets (Cryo Labels), poster sizes, check thresholds and text sizes (Poster Check), samples per plate by replicate (Plate Layout), SLAS plate geometry (Plate Tracker), 1× from concentrated stocks (Dilution), common buffer reagents (Molarity), rpm for common × g (RPM ↔ g), kit standard series (Protein Loading), overage (Master Mix) and two common series (Serial Dilution).
- Worked examples added where there were none: Plate Layout, Plate Tracker, Cryo Labels, Poster Check, Panel Designer. Every example was run through the tool itself.
- 2–4 more questions per FAQ (37 in all), answered in a sentence or two with numbers; the structured data matches the visible text.
- "Last updated" date on every tool page, with `dateModified` in the structured data.
- Section headings no longer run their two parts together when read as text.

### Site
- New **About** page: what the site is, who it is for, where the values come from and how they are checked. Linked from the homepage, Privacy and every tool page.
- Homepage: one-sentence definition of labmate.tools under Good to know, and a short FAQ.
- The organisation's LinkedIn page is linked in the structured data of every page.
- New `llms.txt`: a plain list of every tool with its address and what it does.
- Sitemap: About page added; dates updated.
- IndexNow key file added, so Bing can be told about updates straight away.

## 2026-10-05

Review of all 12 live tools, then the changes below.

### Site
- Homepage strip and intro no longer say "small tools" or list individual tools; the intro now describes the toolbox by area.
- All 12 tools show **READY** instead of IN PROGRESS in the catalog.
- Cryo Labels, Poster Check and Panel Designer use the same top bar as the other tools (logo, section number, ALL TOOLS); their links point to `#find`.
- Plate Tracker footer gains Privacy and Plate Layout links; old-style footers now include INDEX.
- New `assets/handoff.js`: passes data from one tool page to the next through browser storage, once, within 15 minutes. Nothing is uploaded.

### Tools working together
- **Plate Layout → Plate Tracker**: TRACK IN PLATE TRACKER opens every layout plate as a tracker plate; empty wells start skipped and each well carries its sample name.
- **Plate Layout → Master Mix**: the number of filled wells becomes the number of reactions.
- **Plate Layout → Cryo Labels**: the sample list becomes the label list.
- **Serial Dilution → Plate Layout**: PUT ON A PLATE sends the tubes (and blank) as standards, in duplicate, ahead of the samples.
- **Molarity → Dilution**: DILUTE THIS STOCK makes the stock just calculated the C₁ of a new dilution.

### Plate Tracker (1.1)
- Up to 12 plates per format, shown as chips under PLATES; + NEW adds one, DELETE THIS PLATE asks for a second tap. Saved state moves to v3; v1/v2 plates are migrated.
- ROUND LOG records the time each round reached PASS (removed again on undo); COPY LOG pastes the plate, rounds and times into a notebook.
- With an imported layout, NEXT WELL also shows the sample, and every well's tooltip names it.

### Master Mix (2.1)
- SEVERAL TARGETS? — list genes / primer pairs; the answer, summary, copy and print give one mix per target with the same recipe.

### Protein Loading (5.2)
- One-tap kit standard series: BCA (2000 → 25 µg/mL), Micro BCA (200 → 0.5), Bradford BSA (2000 → 125), each with a 0 blank.
- PASTE FROM THE PLATE READER: paste the 8 × 12 export, choose single / duplicate / triplicate across and the read order; a mini plate shows which wells become standards and which samples, then both tables are filled.

### Panel Designer (7.1)
- SUGGEST on open rows and rows marked CHECK: ranks up to four dyes by detector clash, spill sent and received (spectral: signature similarity), brightness against expression and how well the instrument excites and detects them. Viability, DNA, proliferation dyes and fluorescent proteins are only offered on matching rows.
- FPbase attribution with the CC BY-SA 4.0 licence link in Good to know, the spectra chart caption and the footer. The static "published peak values" line is replaced.

### Not done today
- RPM ↔ g rotor presets and TESTED marks on Cryo Labels sheets: both need checking against manufacturer specs or a real printer first.
