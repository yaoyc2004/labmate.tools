"""Writes the simulated example and the format fixtures for 12.1 Microbial Growth Curve Analyzer (tools/growth-curve).

One simulated 96-well kinetic run (OD600, every 10 min for 18 h, 37 °C) of E. coli strains and conditions,
built so the page shows every flag. All numbers are simulated, not lab data.

  Rows A-C, triplicates in columns 1-3 / 4-6 / 7-9 / 10-12:
    WT LB                (Baranyi model: mu 1.60 /h, lag 1.5 h)            -> OK
    delta-sdhA LB        (mu 0.90 /h, lag 2.0 h)            -> OK, slower
    delta-ptsG LB        (mu 1.30 /h, lag 4.5 h)            -> OK, long lag
    WT + ampicillin      (no growth)                        -> NO GROWTH
  Rows D-F:
    WT M9 glc + lac      (two phases: 1.20 then 0.80 /h)   -> DIAUXIE
    WT TB                (reaches raw OD ~1.7)              -> SATURATED / NON-LINEAR
    Isolate 7            (F9 grows at half the rate)        -> replicate disagrees
    WT + sub-MIC cipro   (slower, then lysis)               -> DECLINE
  Row G: medium blanks; G12 is contaminated (grows from ~8 h).
  Row H: medium, not used (edge wells).
  B2 has one bubble spike at 6 h.

Files:
  tools/growth-curve/example-gen5.txt          the page's example (BioTek Gen5 text export layout)
  tests/fixtures/growth/*                      the same run in every layout the reader supports, plus truth.json
  tests/fixtures/growth/plate384-gen5.txt      a 384-well Gen5 export (24 columns x 16 rows)

Run from the repo root:  python3 scripts/make-growth-examples.py      (needs numpy, openpyxl)
"""
import json, math, os
import numpy as np
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, "tests", "fixtures", "growth")
TOOL = os.path.join(ROOT, "tools", "growth-curve")
os.makedirs(FIX, exist_ok=True)
rng = np.random.default_rng(1206)

ROWS = "ABCDEFGH"
T = np.round(np.arange(0, 18 * 60 + 1, 10) / 60.0, 10)  # hours, 109 points
N = len(T)
BLANK = 0.088  # LB in a 96-well plate, 200 uL


def gompertz(t, A, mu, lag):
    # Zwietering 1990, z = ln(N/N0)
    return A * np.exp(-np.exp(mu * math.e * (lag - t) / A + 1))


def baranyi(t, y0, ymax, mu, lag):
    # Baranyi & Roberts 1994 in ln units (m = 1): constant mu through the exponential phase
    h0 = mu * lag
    A = t + np.log(np.exp(-mu * t) + np.exp(-h0) - np.exp(-mu * t - h0)) / mu
    return y0 + mu * A - np.log(1 + (np.exp(mu * A) - 1) / np.exp(ymax - y0))


def od(N0, K, mu, lag):
    return np.exp(baranyi(T, math.log(N0), math.log(K), mu, lag))


def noisy(y, sd=0.0018, rel=0.008):
    return y + rng.normal(0, sd, N) + y * rng.normal(0, rel, N)


groups = {}
wells = {}


def put(rows, cols, name, fn):
    for r in rows:
        for c in cols:
            w = r + str(c)
            wells[w] = fn(w)
            groups[w] = name


N0 = 0.004
put("ABC", [1, 2, 3], "WT LB", lambda w: BLANK + noisy(od(N0, 0.85, 1.60, 1.5)))
put("ABC", [4, 5, 6], "ΔsdhA LB", lambda w: BLANK + noisy(od(N0, 0.70, 0.90, 2.0)))
put("ABC", [7, 8, 9], "ΔptsG LB", lambda w: BLANK + noisy(od(N0, 0.75, 1.30, 4.5)))
put("ABC", [10, 11, 12], "WT + Amp", lambda w: BLANK + noisy(np.full(N, N0) + 0.006 * T / 18))


def diaux(w):
    z1 = baranyi(T, 0.0, math.log(0.10 / N0), 1.20, 1.5)
    z2 = baranyi(T, 0.0, math.log(0.60 / 0.10), 0.80, 8.5)
    return BLANK + noisy(N0 * np.exp(z1 + z2))


put("DEF", [1, 2, 3], "WT M9 glc+lac", diaux)
put("DEF", [4, 5, 6], "WT TB", lambda w: BLANK + noisy(od(N0, 1.62, 1.75, 1.3), rel=0.01))


def iso(w):
    mu = 0.70 if w == "F9" else 1.40
    return BLANK + noisy(od(N0, 0.80, mu, 2.2))


put("DEF", [7, 8, 9], "Isolate 7", iso)


def lysis(w):
    y = od(N0, 0.55, 1.00, 3.0)
    t0 = 9.0
    y = np.where(T > t0, y * (1 - 0.45 * (1 - np.exp(-(T - t0) / 3.0))), y)
    return BLANK + noisy(y)


put("DEF", [10, 11, 12], "WT + cipro", lysis)
for c in range(1, 13):
    w = "G" + str(c)
    if c == 12:
        wells[w] = BLANK + noisy(od(0.0004, 0.45, 1.2, 9.5), sd=0.0015, rel=0.004)
    else:
        wells[w] = BLANK + 0.004 * T / 18 + rng.normal(0, 0.0015, N)
    groups[w] = "Blank"
for c in range(1, 13):
    w = "H" + str(c)
    wells[w] = BLANK + 0.009 * T / 18 + rng.normal(0, 0.0015, N)
# a bubble
i6 = int(np.argmin(abs(T - 6.0)))
wells["B2"][i6] += 0.15
ORDER = [r + str(c) for r in ROWS for c in range(1, 13)]
V = {w: np.round(wells[w], 3) for w in ORDER}
TEMP = np.round(37.0 + rng.normal(0, 0.05, N), 1)


def hms(h):
    s = int(round(h * 3600))
    return "%d:%02d:%02d" % (s // 3600, (s % 3600) // 60, s % 60)


def f3(x, comma=False):
    s = "%.3f" % x
    return s.replace(".", ",") if comma else s


GEN5_HEAD = [
    "Software Version\t3.14.03",
    "Experiment File Path:\tC:\\Users\\lab\\Documents\\growth\\2026-12-06 E. coli strains.xpt",
    "Protocol File Path:\tC:\\Users\\lab\\Documents\\protocols\\OD600 18h 37C.prt",
    "Plate Number\tPlate 1",
    "Date\t12/6/2026",
    "Time\t9:12:44 AM",
    "Reader Type:\tSynergy H1",
    "Reader Serial Number:\t21061716",
    "Reading Type\tReader",
    "",
    "Procedure Details",
    "Plate Type\t96 WELL PLATE (Use plate lid)",
    "Set Temperature\tSetpoint 37°C",
    "Start Kinetic\tRuntime 18:00:00 (HH:MM:SS), Interval 0:10:00, 109 Reads",
    "    Shake\tDouble Orbital: Continuous",
    "    Read\tAbsorbance Endpoint",
    "\tFull Plate",
    "\tWavelengths:  600",
    "End Kinetic",
    "",
]


def gen5_text(path, wells_order, vals, temp, label="600", extra_read=None):
    lines = list(GEN5_HEAD)
    blocks = [(label, vals)]
    if extra_read:
        blocks.append(extra_read)
    for lab, vv in blocks:
        lines += [lab, "", "\tTime\tT° " + label + "\t" + "\t".join(wells_order)]
        for i in range(N):
            lines.append("\t" + hms(T[i]) + "\t" + "%.1f" % temp[i] + "\t" + "\t".join(f3(vv[w][i]) for w in wells_order))
        lines.append("")
    lines += ["Results", ""]
    with open(path, "w", encoding="utf-8", newline="\r\n") as f:
        f.write("\n".join(lines) + "\n")


# the page example
gen5_text(os.path.join(TOOL, "example-gen5.txt"), ORDER, V, TEMP)
# fixtures
gen5_text(os.path.join(FIX, "gen5.txt"), ORDER, V, TEMP,
          extra_read=("Blank 600", {w: V[w] - BLANK for w in ORDER}))

# Gen5 xlsx: times stored as fractions of a day (Excel time), one sheet
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Plate 1 - Sheet1"
for ln in GEN5_HEAD:
    ws.append(ln.split("\t") if ln else [None])
ws.append(["Read 1:600"]); ws.append([None])
ws.append([None, "Time", "T° Read 1:600"] + ORDER)
for i in range(N):
    ws.append([None, float(T[i] / 24.0), float(TEMP[i])] + [float(V[w][i]) for w in ORDER])
    ws.cell(row=ws.max_row, column=2).number_format = "[h]:mm:ss"
wb.save(os.path.join(FIX, "gen5.xlsx"))

# Tecan i-control: one row per well, cycles across (xlsx), OD600 label
TEC_HEAD = [["Application: Tecan i-control"], ["Tecan i-control , 2.0.10.0"], ["Device: infinite 200Pro", None, None, None, "Serial number: 1904003021"],
            ["Date:", "12/6/2026"], ["Time:", "9:15:02 AM"], [None], ["System", "TECAN-PC"], ["User", "lab"], ["Plate", "Corning 96 Flat Transparent [COS96ft.pdfx]"],
            ["Plate-ID (Stacker)"], [None], ["Kinetic Measurement"], ["Kinetic Cycles", 109], ["Interval Time", "600 s"], [None],
            ["Mode", "Absorbance"], ["Measurement Wavelength", 600, "nm"], ["Bandwidth", 9, "nm"], ["Number of Flashes", 25], [None],
            ["Start Time:", "12/6/2026 9:15:30 AM"], [None]]
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Sheet2"
for r in TEC_HEAD:
    ws.append(r)
ws.append(["OD600"])
ws.append(["Cycle Nr."] + list(range(1, N + 1)))
ws.append(["Time [s]"] + [float(round(T[i] * 3600 + 0.2 * i, 1)) for i in range(N)])
ws.append(["Temp. [°C]"] + [float(x) for x in TEMP])
for w in ORDER:
    ws.append([w] + [float(V[w][i]) for i in range(N)])
ws.append([None]); ws.append(["End Time:", "12/7/2026 3:16:01 AM"])
wb.save(os.path.join(FIX, "tecan-icontrol.xlsx"))

# Tecan, European CSV (semicolons, decimal comma), same layout
with open(os.path.join(FIX, "tecan-eu.csv"), "w", encoding="utf-8", newline="\r\n") as f:
    f.write("Application: Tecan i-control\nDevice: Spark\n\nMode;Absorbance\nMeasurement wavelength;600;nm\n\nOD600\n")
    f.write("Cycle Nr.;" + ";".join(str(i + 1) for i in range(N)) + "\n")
    f.write("Time [s];" + ";".join(("%.1f" % (T[i] * 3600 + 0.2 * i)).replace(".", ",") for i in range(N)) + "\n")
    f.write("Temp. [°C];" + ";".join(("%.1f" % x).replace(".", ",") for x in TEMP) + "\n")
    for w in ORDER:
        f.write(w + ";" + ";".join(f3(V[w][i], True) for i in range(N)) + "\n")
    f.write("\nEnd Time:;07.12.2026 03:16:01\n")

# Tecan rotated (cycles down, wells across), CSV
with open(os.path.join(FIX, "tecan-rotated.csv"), "w", encoding="utf-8", newline="\r\n") as f:
    f.write("Application: Tecan i-control\n\nOD600\n")
    f.write("Cycle Nr.,Time [s],Temp. [°C]," + ",".join(ORDER) + "\n")
    for i in range(N):
        f.write("%d,%.1f,%.1f," % (i + 1, T[i] * 3600, TEMP[i]) + ",".join(f3(V[w][i]) for w in ORDER) + "\n")


# BMG MARS table: Well Row, Well Col, Content, then one column per cycle with the time in the header
def mars_time(h):
    m = int(round(h * 60))
    hh, mm = divmod(m, 60)
    return "%d h" % hh + (" %d min" % mm if mm else "")


CONTENT = {}
for w in ORDER:
    g = groups.get(w, "")
    CONTENT[w] = "Blank B" if g == "Blank" else "" if not g else ("Sample X%d" % (sorted(set(v for v in groups.values() if v and v != "Blank"), key=list(groups.values()).index).index(g) + 1))
with open(os.path.join(FIX, "bmg-mars.csv"), "w", encoding="utf-8", newline="\r\n") as f:
    f.write("User: USER,Path: C:\\Program Data\\BMG\\MARS\\Data,Test ID: 1187\n")
    f.write("Test Name: OD600 kinetic 18h,Date: 06/12/2026,Time: 09:20:11\n")
    f.write("ID1: E. coli strains,,\nAbsorbance\n\n")
    f.write("Well Row,Well Col,Content," + ",".join("Raw Data (600) %d: %s" % (i + 1, mars_time(T[i])) for i in range(N)) + "\n")
    for w in ORDER:
        f.write("%s,%s,%s," % (w[0], w[1:], CONTENT[w]) + ",".join(f3(V[w][i]) for i in range(N)) + "\n")

# SoftMax Pro: plate format (one 8x12 block per time point)
with open(os.path.join(FIX, "softmax-plate.txt"), "w", encoding="latin-1", newline="\r\n") as f:
    f.write("##BLOCKS= 1\n")
    f.write("Plate:\tPlate1\t1.3\tPlateFormat\tKinetic\tAbsorbance\tRaw\tFALSE\t1\t\t\t\t\t%d\t600\t1\t12\t96\t1\t8\t\n" % N)
    f.write("\tTemperature(\xa1C)\t" + "\t".join(str(c) for c in range(1, 13)) + "\t\t\n")
    for i in range(N):
        for k, r in enumerate(ROWS):
            pre = (hms(T[i]).rjust(8, "0") + "\t" + "%.1f" % TEMP[i]) if k == 0 else "\t"
            f.write(pre + "\t" + "\t".join(f3(V[r + str(c)][i]) for c in range(1, 13)) + "\t\t\n")
        f.write("\n")
    f.write("~End\nOriginal Filename: growth; Date Last Saved: 12/6/2026 9:30:00 AM\n")

# SoftMax Pro: time format (columns)
with open(os.path.join(FIX, "softmax-time.txt"), "w", encoding="latin-1", newline="\r\n") as f:
    f.write("##BLOCKS= 1\n")
    f.write("Plate:\tPlate1\t1.3\tTimeFormat\tKinetic\tAbsorbance\tRaw\tFALSE\t1\t\t\t\t\t%d\t600\t1\t12\t96\t1\t8\t\n" % N)
    f.write("\tTime\tTemperature(\xa1C)\t" + "\t".join(ORDER) + "\t\n")
    for i in range(N):
        f.write("\t" + hms(T[i]).rjust(8, "0") + "\t" + "%.1f" % TEMP[i] + "\t" + "\t".join(f3(V[w][i]) for w in ORDER) + "\t\n")
    f.write("~End\n")

# long / tidy CSV
with open(os.path.join(FIX, "long.csv"), "w", encoding="utf-8", newline="\n") as f:
    f.write("Well,Time (min),OD600\n")
    for w in ORDER:
        for i in range(N):
            f.write("%s,%d,%s\n" % (w, round(T[i] * 60), f3(V[w][i])))

# pasted from Excel: plain wide table, time in hours
with open(os.path.join(FIX, "paste-wide.txt"), "w", encoding="utf-8", newline="\n") as f:
    f.write("Time (h)\t" + "\t".join(ORDER) + "\n")
    for i in range(N):
        f.write("%s\t" % ("%.4f" % T[i]).rstrip("0").rstrip(".") + "\t".join(f3(V[w][i]) for w in ORDER) + "\n")

# 384-well Gen5 text (wells A1..P24)
W384 = [r + str(c) for r in "ABCDEFGHIJKLMNOP" for c in range(1, 25)]
V384 = {}
for k, w in enumerate(W384):
    base = V[ORDER[k % 96]]
    V384[w] = base
gen5_text(os.path.join(FIX, "plate384-gen5.txt"), W384, V384, TEMP)

truth = {"t": [float(x) for x in T], "wells": {w: [float(x) for x in V[w]] for w in ORDER}, "groups": groups,
         "content": CONTENT, "temp": [float(x) for x in TEMP]}
with open(os.path.join(FIX, "truth.json"), "w") as f:
    json.dump(truth, f)
print("wrote", len(os.listdir(FIX)), "fixture files;", N, "time points")
