"""Simulated SYBR Green melt-curve example for the MELT CURVE tab of tools/qpcr (2.5), plus test fixtures.

Plate (96): rows A-F = Ctrl_1..3, LPS_1..3; columns 1-3 GAPDH, 4-6 ACTB, 7-9 IL6, 10-12 MYC (technical triplicates);
row G = no-template controls, two per gene (G1 G2 GAPDH, G4 G5 ACTB, G7 G8 IL6, G10 G11 MYC).
What is built in, so the example shows every check:
  GAPDH  Tm 83.6, clean, NTCs flat
  ACTB   Tm 85.9, NTC G5 has the specific product (contamination / gDNA), G4 flat
  IL6    Tm 81.2, low in the controls (rows A-C): small primer-dimer peak at ~75 C; both NTCs show only primer dimer
  MYC    Tm 87.4, E11 has a second product at 90.6 C; C12 sits 1.2 C high (replicate disagreement)
Melt model: each species melts as a two-state transition, fraction double-stranded th(T) = 1 / (1 + exp((T - Tm) / w)),
SYBR signal = amount * th(T) * (1 - 0.01 (T - 65)), on top of a dye background that falls with temperature.
The CFX derivative file is -dRFU/dT of the noisy RFU, lightly smoothed, as CFX Maestro writes it.

Run: python3 scripts/make-melt-examples.py
  -> tools/qpcr/example-cfx-melt-rfu.csv, example-cfx-melt-derivative.csv, example-cfx-melt-cq.csv
  -> tests/fixtures/melt/* (the same wells in other instruments' layouts, for tests/qpcr-melt-*.test.js)
"""
import numpy as np, os, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rng = np.random.default_rng(20261220)
T = np.round(np.arange(65.0, 95.0001, 0.5), 2)  # CFX default: 65-95 C, 0.5 C steps

GENES = [("GAPDH", 83.6, 0.55), ("ACTB", 85.9, 0.55), ("IL6", 81.2, 0.60), ("MYC", 87.4, 0.55)]
SAMPLES = ["Ctrl_1", "Ctrl_2", "Ctrl_3", "LPS_1", "LPS_2", "LPS_3"]
CQ_BASE = {"GAPDH": 18.0, "ACTB": 19.4, "IL6": 27.2, "MYC": 23.9}
DIMER = (75.0, 0.95)


def theta(t, tm, w):
    return 1.0 / (1.0 + np.exp((t - tm) / w))


def rfu(species, bg):
    """species: list of (amount, Tm, w)."""
    s = np.zeros_like(T)
    for a, tm, w in species:
        s += a * theta(T, tm, w) * (1 - 0.01 * (T - 65))
    s += bg * np.exp(-(T - 65) / 18.0)
    return s


wells = []  # dicts: well, sample, gene, content, cq, species, bg
for gi, (g, tm, w) in enumerate(GENES):
    for si, s in enumerate(SAMPLES):
        for k in range(3):
            well = "ABCDEF"[si] + str(3 * gi + k + 1)
            amt = rng.uniform(2600, 3300)
            sp = [(amt, tm + rng.normal(0, 0.07), w)]
            cq = CQ_BASE[g] + (0 if si < 3 else {"IL6": -2.3, "MYC": 0.8}.get(g, 0)) + rng.normal(0, 0.35 if k == 0 else 0.08)
            if g == "IL6" and si < 3:  # low template: some of the primers go into dimer
                sp[0] = (amt * 0.85, sp[0][1], w)
                sp.append((amt * rng.uniform(0.30, 0.42), DIMER[0] + rng.normal(0, 0.15), DIMER[1]))
            if well == "E11":  # non-specific second product
                sp[0] = (amt * 0.62, sp[0][1], w)
                sp.append((amt * 0.36, 90.6, 0.5))
            if well == "C12":
                sp[0] = (amt, tm + 1.2, w)
            wells.append(dict(well=well, sample=s, gene=g, content="Unkn", cq=round(cq, 2), species=sp, bg=rng.uniform(380, 460)))
    for k in range(2):
        well = "G" + str(3 * gi + k + 1)
        sp, cq = [], None
        if g == "ACTB" and k == 1:
            sp = [(1800, tm + 0.05, w)]; cq = 33.84
        if g == "IL6":
            sp = [(rng.uniform(900, 1100), DIMER[0] + rng.normal(0, 0.15), DIMER[1])]; cq = [36.52, 37.18][k]
        wells.append(dict(well=well, sample="NTC", gene=g, content="NTC", cq=cq, species=sp, bg=rng.uniform(380, 460)))

order = sorted(wells, key=lambda d: ("ABCDEFGH".index(d["well"][0]), int(d["well"][1:])))
RFU, DER = {}, {}
for d in order:
    f = rfu(d["species"], d["bg"]) + rng.normal(0, 4.0, T.size)
    der = -np.gradient(f, T)
    der = np.convolve(np.pad(der, 1, mode="edge"), [0.25, 0.5, 0.25], mode="valid")
    RFU[d["well"]] = f
    DER[d["well"]] = der


def w2(well):  # A1 -> A01
    return well[0] + well[1:].zfill(2)


out = os.path.join(ROOT, "tools", "qpcr")
names = [d["well"] for d in order]
with open(os.path.join(out, "example-cfx-melt-rfu.csv"), "w", newline="") as fh:
    fh.write("," + "Temperature," + ",".join(names) + "\n")
    for i, t in enumerate(T):
        fh.write(str(i) + "," + "%.2f" % t + "," + ",".join("%.3f" % RFU[n][i] for n in names) + "\n")
with open(os.path.join(out, "example-cfx-melt-derivative.csv"), "w", newline="") as fh:
    fh.write("," + "Temperature," + ",".join(names) + "\n")
    for i, t in enumerate(T):
        fh.write(str(i) + "," + "%.2f" % t + "," + ",".join("%.4f" % DER[n][i] for n in names) + "\n")
with open(os.path.join(out, "example-cfx-melt-cq.csv"), "w", newline="") as fh:
    fh.write(",Well,Fluor,Target,Content,Sample,Biological Set Name,Cq,Cq Mean,Cq Std. Dev,Starting Quantity (SQ),Log Starting Quantity,SQ Mean,SQ Std. Dev,Set Point,Well Note\n")
    for i, d in enumerate(order):
        fh.write("%d,%s,SYBR,%s,%s,%s,,%s,,,,,,,60,\n" % (i, w2(d["well"]), d["gene"], d["content"], "" if d["content"] == "NTC" else d["sample"], "NaN" if d["cq"] is None else "%.2f" % d["cq"]))

# ---- fixtures: the same curves in other layouts (a subset of wells keeps them small)
fx = os.path.join(ROOT, "tests", "fixtures", "melt")
os.makedirs(fx, exist_ok=True)
SUB = ["A1", "A2", "A7", "A8", "E10", "E11", "G4", "G5", "G7"]
sub = [d for d in order if d["well"] in SUB]
truth = {d["well"]: {"gene": d["gene"], "sample": d["sample"], "ntc": d["content"] == "NTC",
                     "tms": sorted([round(sp[1], 2) for sp in d["species"]], reverse=True)} for d in sub}
json.dump(truth, open(os.path.join(fx, "truth.json"), "w"), indent=1)
Tf = np.round(np.arange(60.0, 95.0001, 0.25), 2)  # a finer instrument, 0.25 C


def fine(d, noise=3.0):
    s = np.zeros_like(Tf)
    for a, tm, w in d["species"]:
        s += a * theta(Tf, tm, w) * (1 - 0.01 * (Tf - 65))
    s += d["bg"] * np.exp(-(Tf - 65) / 18.0)
    return s + rng.normal(0, noise, Tf.size)


FF = {d["well"]: fine(d) for d in sub}
DD = {w: -np.gradient(FF[w], Tf) for w in FF}
idx = {d["well"]: i + 1 for i, d in enumerate(order)}

# QuantStudio / ViiA 7 / StepOne text export: header lines, [Sample Setup], [Melt Curve Raw Data] (long)
with open(os.path.join(fx, "quantstudio-melt.txt"), "w") as fh:
    fh.write("* Block Type = 96-Well Block (0.2mL)\n* Chemistry = SYBR_GREEN\n* Instrument Type = QuantStudio™ 3 System\n\n[Sample Setup]\n")
    fh.write("Well\tWell Position\tSample Name\tSample Color\tBiogroup Name\tTarget Name\tTask\tReporter\tQuencher\n")
    for d in sub:
        fh.write("%d\t%s\t%s\t\"RGB(1,2,3)\"\t\t%s\t%s\tSYBR\tNone\n" % (idx[d["well"]], d["well"], d["sample"], d["gene"], "NTC" if d["content"] == "NTC" else "UNKNOWN"))
    fh.write("\n[Melt Curve Raw Data]\nWell\tWell Position\tReading\tTemperature\tFluorescence\tDerivative\tTarget Name\n")
    for d in sub:
        for i, t in enumerate(Tf):
            fh.write("%d\t%s\t%d\t%.3f\t%.3f\t%.5f\t%s\n" % (idx[d["well"]], d["well"], i + 1, t, FF[d["well"]][i] / 10, DD[d["well"]][i] / 10, d["gene"]))

# 7500 / StepOne (SDS v2) text: [Melt Region Temperature Data] + [Melt Region Derivative Data], wells as rows
with open(os.path.join(fx, "abi7500-melt.txt"), "w") as fh:
    fh.write("* Instrument Type = sds7500fast\n\n[Melt Region Temperature Data]\n")
    hdr = "Well\tWell Position\tSample Name\tTarget Name\t" + "\t".join("Reading %d" % (i + 1) for i in range(Tf.size)) + "\n"
    fh.write(hdr)
    for d in sub:
        fh.write("%d\t%s\t%s\t%s\t" % (idx[d["well"]], d["well"], d["sample"], d["gene"]) + "\t".join("%.3f" % t for t in Tf) + "\n")
    fh.write("\n[Melt Region Derivative Data]\n" + hdr)
    for d in sub:
        fh.write("%d\t%s\t%s\t%s\t" % (idx[d["well"]], d["well"], d["sample"], d["gene"]) + "\t".join("%.5f" % (v / 1e4) for v in DD[d["well"]]) + "\n")

# LightCycler 480 text export: long, one row per reading, filter column "465-510", amplification rows too (Prog 2)
with open(os.path.join(fx, "lightcycler480-melt.txt"), "w") as fh:
    fh.write("Experiment: example  Selected Filter: SYBR Green I / HRM Dye (465-510)\n")
    fh.write("SamplePos\tSampleName\tProg\tSeg\tCycle\tTime\tTemp\t465-510\n")
    for d in sub:
        for c in range(1, 41):
            fh.write("%s\t%s\t2\t3\t%d\t%d\t72\t%.2f\n" % (d["well"], d["sample"] + " " + d["gene"], c, 1000 + c * 30, 5 + c * 0.4))
        for i, t in enumerate(Tf):
            fh.write("%s\t%s\t3\t2\t1\t%d\t%.2f\t%.3f\n" % (d["well"], d["sample"] + " " + d["gene"], 5000 + i * 3, t, FF[d["well"]][i] / 100))

# Rotor-Gene: melt chart exported to .csv, wide, one column per tube named by sample, raw fluorescence
with open(os.path.join(fx, "rotorgene-melt.csv"), "w") as fh:
    fh.write("Melt analysis of Green\n\nTemperature (°C)," + ",".join("%s %s" % (d["sample"], d["gene"]) for d in sub) + "\n")
    for i, t in enumerate(Tf):
        fh.write("%.2f," % t + ",".join("%.3f" % (FF[d["well"]][i] / 30) for d in sub) + "\n")

# AriaMx / MxPro: chart data, pairs of columns per well (temperature, fluorescence)
with open(os.path.join(fx, "ariamx-melt.csv"), "w") as fh:
    fh.write(",".join('"%s - %s, SYBR - Temperature","%s - %s, SYBR - Fluorescence (R)"' % (d["well"], d["sample"], d["well"], d["sample"]) for d in sub) + "\n")
    for i, t in enumerate(Tf):
        fh.write(",".join("%.2f,%.2f" % (t + 0.01 * (j % 3), FF[d["well"]][i]) for j, d in enumerate(sub)) + "\n")

# generic: temperature + one column per well, header "A1" etc, -dF/dT
with open(os.path.join(fx, "generic-derivative.tsv"), "w") as fh:
    fh.write("Temp\t" + "\t".join(d["well"] for d in sub) + "\n")
    for i, t in enumerate(Tf):
        fh.write("%.2f\t" % t + "\t".join("%.4f" % DD[d["well"]][i] for d in sub) + "\n")
print("wrote examples and", len(sub), "fixture wells")


# QuantStudio .xlsx (Sample Setup + Melt Curve Raw Data sheets), written by hand: inline strings, no extra libraries
def xlsx(path, sheets):
    import zipfile
    from xml.sax.saxutils import escape

    def col(i):
        s = ""
        i += 1
        while i:
            i, r = divmod(i - 1, 26)
            s = chr(65 + r) + s
        return s

    def sheet_xml(rows):
        out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>']
        for r, row in enumerate(rows):
            out.append('<row r="%d">' % (r + 1))
            for c, v in enumerate(row):
                ref = col(c) + str(r + 1)
                if isinstance(v, (int, float)):
                    out.append('<c r="%s"><v>%s</v></c>' % (ref, repr(float(v)) if isinstance(v, float) else v))
                elif v != "":
                    out.append('<c r="%s" t="inlineStr"><is><t>%s</t></is></c>' % (ref, escape(str(v))))
            out.append("</row>")
        out.append("</sheetData></worksheet>")
        return "".join(out)

    z = zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED)
    z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + "".join('<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' % (i + 1) for i in range(len(sheets))) + "</Types>")
    z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
    z.writestr("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + "".join('<sheet name="%s" sheetId="%d" r:id="rId%d"/>' % (n, i + 1, i + 1) for i, (n, _) in enumerate(sheets)) + "</sheets></workbook>")
    z.writestr("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join('<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>' % (i + 1, i + 1) for i in range(len(sheets))) + "</Relationships>")
    for i, (_, rows) in enumerate(sheets):
        z.writestr("xl/worksheets/sheet%d.xml" % (i + 1), sheet_xml(rows))
    z.close()


head = [["Block Type", "96-Well Block (0.2mL)"], ["Instrument Type", "QuantStudio™ 5 System"], []]
setup = head + [["Well", "Well Position", "Sample Name", "Target Name", "Task", "Reporter"]] + [[idx[d["well"]], d["well"], d["sample"], d["gene"], "NTC" if d["content"] == "NTC" else "UNKNOWN", "SYBR"] for d in sub]
raw = head + [["Well", "Well Position", "Reading", "Temperature", "Fluorescence", "Derivative"]]
for d in sub:
    for i, t in enumerate(Tf):
        raw.append([idx[d["well"]], d["well"], i + 1, round(float(t), 3), round(float(FF[d["well"]][i]), 3), round(float(DD[d["well"]][i]), 4)])
xlsx(os.path.join(fx, "quantstudio-melt.xlsx"), [("Sample Setup", setup), ("Melt Curve Raw Data", raw)])
print("wrote quantstudio-melt.xlsx")
