"""Simulated dual-luciferase example for tools/luciferase (5.8).
Rows A–E: five groups; columns 1–3, 4–6, 7–9: three independent transfections (experiments 1–3) in triplicate;
row F 1–9: mock-transfected cells (background). Other wells: empty-well background.
Run: python3 scripts/make-luciferase-example.py  → tools/luciferase/example-dual-luciferase.txt
"""
import numpy as np, os

rng = np.random.default_rng(5808)
ROWS = "ABCDEFGH"
groups = [  # name, promoter activity (Fluc per unit transfection), Renilla factor
    ("WT promoter, vehicle", 1.20, 1.00),
    ("ARE-mutant promoter, vehicle", 0.42, 1.00),
    ("WT promoter, agonist", 1.20 * 1.5, 1 / 2.2),   # real induction 1.5x, but the agonist also suppresses Renilla 2.2x
    ("ARE-mutant promoter, agonist", 0.42 * 1.1, 1 / 2.2),
    ("Empty vector", 0.012, 1.00),
]
exp_tf = [1.00, 0.65, 1.35]      # transfection efficiency per experiment (both reporters)
exp_ratio = [1.00, 1.15, 0.85]   # day-to-day change in the Fluc/Rluc ratio (all groups alike)
REN = 2.0e5
F = np.zeros((8, 12)); R = np.zeros((8, 12))
for r in range(8):
    for c in range(12):
        F[r, c] = max(60, rng.normal(120, 15)); R[r, c] = max(100, rng.normal(260, 30))
for gi, (name, act, renf) in enumerate(groups):
    for e in range(3):
        unit = np.exp(rng.normal(0, 0.12))  # biological noise of this group in this experiment
        for k in range(3):
            c = 3 * e + k
            t = exp_tf[e] * np.exp(rng.normal(0, 0.30))
            rl = REN * t * renf
            fl = act * REN * t * exp_ratio[e] * unit
            F[gi, c] = fl * np.exp(rng.normal(0, 0.04)) + rng.normal(120, 15)
            R[gi, c] = rl * np.exp(rng.normal(0, 0.04)) + rng.normal(260, 30)
# special wells
# B5: transfection failed (Renilla near background) and light bleeding in from the bright neighbour
F[1, 4] = 0.42 * REN * 0.65 * 0.012 * 1.15 + 120 + 380
R[1, 4] = REN * 0.65 * 0.012 + 255
# C8: Firefly reagent short-pipetted → about half the Firefly signal
F[2, 7] *= 0.45
lines = ["Simulated luminometer export — dual-luciferase reporter assay (labmate.tools example)",
         "96-well white opaque plate. Integration 1 s per read.", ""]
def block(title, M):
    out = [title, "\t" + "\t".join(str(i) for i in range(1, 13))]
    for r in range(8):
        out.append(ROWS[r] + "\t" + "\t".join(str(int(round(v))) for v in M[r]))
    return out
lines += block("Read 1: Firefly (LAR II)  RLU", F) + [""] + block("Read 2: Renilla (Stop & Glo)  RLU", R) + [""]
p = os.path.join(os.path.dirname(__file__), "..", "tools", "luciferase", "example-dual-luciferase.txt")
open(p, "w").write("\n".join(lines))
print(open(p).read())
