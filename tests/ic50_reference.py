"""Independent reference for tools/ic50 (5.7 Dose-Response & IC50 Analyzer).

1. Builds synthetic dose-response sets and fits them with SciPy (least_squares, MINPACK LM, many starts)
   using the same model the page uses:
       y = Bottom + (Top - Bottom) / (1 + (x / IC50)^h)
   with Top / Bottom / h free or fixed. Standard errors come from s^2 (J'J)^-1 on theta = [Top, Bottom, ln IC50, ln h],
   95% CIs use Student t with n - k df (IC50 and h on the log scale). The absolute IC50 (curve crosses 50) gets its CI
   from the delta method on ln x. Writes tests/fixtures/ic50/scipy-fits.json, read by tests/ic50-core.test.js.
2. Writes the page's example file tools/ic50/example-cck8.txt: two simulated CCK-8 plates (450 nm), layout "rows3":
   compound 1 in rows A-C, 2 in D-F, 3 in G-H, 10 doses 30 uM -> 3-fold in columns 1-10, vehicle column 11, medium column 12.

Run from the repo root:  python3 tests/ic50_reference.py      (needs numpy, scipy)
All data here are simulated, not lab data.
"""
import json, os
import numpy as np
from scipy.optimize import least_squares
from scipy.stats import t as tdist

rng = np.random.default_rng(57)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def model(T, B, C, h, x):
    return B + (T - B) / (1 + (x / C) ** h)


def fit(x, y, fix):
    x = np.asarray(x, float); y = np.asarray(y, float)
    free = [fix.get("top") is None, fix.get("bot") is None, True, fix.get("h") is None]

    def full(q):
        th = []; k = 0
        defaults = [fix.get("top"), fix.get("bot"), None, None if fix.get("h") is None else np.log(fix["h"])]
        for i in range(4):
            if free[i]:
                th.append(q[k]); k += 1
            else:
                th.append(defaults[i])
        return np.array(th, float)

    def res(q):
        T, B, lc, lh = full(q)
        with np.errstate(all="ignore"):
            return model(T, B, np.exp(lc), np.exp(lh), x) - y

    lo, hi = x.min(), x.max()
    best = None
    for T0 in [y[x == lo].mean(), y.max(), 100]:
        for B0 in [y[x == hi].mean(), y.min(), 0]:
            for lc in np.linspace(np.log(lo), np.log(hi), 7):
                for lh in [np.log(0.5), 0.0, np.log(2)]:
                    q0 = [v for v, f in zip([T0, B0, lc, lh], free) if f]
                    try:
                        r = least_squares(res, q0, method="lm", xtol=1e-15, ftol=1e-15, gtol=1e-15, max_nfev=20000)
                    except Exception:
                        continue
                    if not np.all(np.isfinite(r.x)):
                        continue
                    if best is None or r.cost < best.cost:
                        best = r
    th = full(best.x)
    k = sum(free); n = len(x); df = n - k
    ssr = 2 * best.cost
    J = best.jac
    cov = np.linalg.inv(J.T @ J) * ssr / df
    se = np.sqrt(np.diag(cov))
    tc = tdist.ppf(0.975, df)
    out = {"top": th[0], "bot": th[1], "ic50": float(np.exp(th[2])), "h": float(np.exp(th[3])), "ssr": ssr, "df": df}
    names = [nm for nm, f in zip(["top", "bot", "lnc", "lnh"], free) if f]
    sed = dict(zip(names, se))
    out["ci_ic50"] = [float(np.exp(th[2] - tc * sed["lnc"])), float(np.exp(th[2] + tc * sed["lnc"]))]
    # absolute IC50 (crosses 50)
    T, B, lc, lh = th
    h = np.exp(lh)
    q = (T - 50) / (50 - B)
    if q > 0:
        lnx = lc + np.log(q) / h
        g_all = np.array([1 / (h * (T - 50)), 1 / (h * (50 - B)), 1.0, -np.log(q) / h])
        g = np.array([gv for gv, f in zip(g_all, free) if f])
        v = g @ cov @ g
        out["abs"] = float(np.exp(lnx))
        out["ci_abs"] = [float(np.exp(lnx - tc * np.sqrt(v))), float(np.exp(lnx + tc * np.sqrt(v)))]
    return out


def make(T, B, C, h, top, fold, n, reps, noise):
    x = np.repeat(top / fold ** np.arange(n), reps)
    y = model(T, B, C, h, x) + rng.normal(0, noise, len(x))
    return x, y


cases = []
specs = [
    ("complete", dict(T=100, B=3, C=0.8, h=1.1, top=100, fold=3, n=10, reps=3, noise=4), [{}, {"bot": 0}, {"top": 100, "bot": 0}, {"h": 1}]),
    ("steep", dict(T=98, B=8, C=2.5, h=2.4, top=50, fold=2, n=10, reps=3, noise=3), [{}]),
    ("incomplete", dict(T=100, B=0, C=40, h=1.0, top=30, fold=3, n=9, reps=3, noise=4), [{}, {"bot": 0}]),
    ("partial", dict(T=102, B=45, C=1.0, h=1.3, top=30, fold=3, n=10, reps=2, noise=3), [{}]),
    ("raw-lum", dict(T=152000, B=3100, C=0.05, h=0.9, top=10, fold=4, n=8, reps=3, noise=4000), [{}]),
]
for name, s, fixes in specs:
    x, y = make(**s)
    for fx in fixes:
        cases.append({"name": name, "fix": fx, "x": x.tolist(), "y": y.tolist(), "scipy": fit(x, y, fx)})

os.makedirs(os.path.join(ROOT, "tests/fixtures/ic50"), exist_ok=True)
with open(os.path.join(ROOT, "tests/fixtures/ic50/scipy-fits.json"), "w") as fh:
    json.dump(cases, fh, indent=0)
print(len(cases), "reference fits written")

# ---------------------------------------------------------------- example plates (CCK-8, 450 nm)
conc = 30 / 3 ** np.arange(10)
plates = []
truth = [  # (Top, Bottom, IC50 uM, h) per compound, per plate
    [(100, 4, 0.11, 1.05), (100, 9, 13.0, 1.2), (100, 78, 3.0, 1.0)],
    [(100, 5, 0.16, 0.95), (100, 7, 17.0, 1.1), (100, 80, 4.0, 1.0)],
]
for k in range(2):
    od = np.zeros((8, 12))
    blank = 0.085 + 0.004 * k
    vehicle = 1.62 - 0.08 * k
    rows = [(0, 3, 0), (3, 3, 1), (6, 2, 2)]
    for r0, nr, ci in rows:
        T, B, C, h = truth[k][ci]
        for r in range(r0, r0 + nr):
            for c in range(10):
                v = model(T, B, C, h, conc[c]) / 100
                od[r, c] = blank + (vehicle - blank) * v * (1 + rng.normal(0, 0.045)) + rng.normal(0, 0.006)
    for r in range(8):
        od[r, 10] = blank + (vehicle - blank) * (1 + rng.normal(0, 0.04))
        od[r, 11] = blank + rng.normal(0, 0.004)
    # one obviously bad well on plate 1 (bubble): compound 3, row H, dose 4
    if k == 0:
        od[7, 3] = 0.41
    plates.append(od)

lines = ["Simulated example (not lab data) - CCK-8 cell viability, 72 h, 5000 cells/well",
         "Layout: compound 1 rows A-C, compound 2 rows D-F, compound 3 rows G-H; 30 uM, 3-fold, columns 1-10; vehicle (0.1% DMSO) column 11; medium only column 12",
         ""]
for k, od in enumerate(plates):
    lines.append("Plate %d - Read 1:450" % (k + 1))
    lines.append("\t" + "\t".join(str(i) for i in range(1, 13)))
    for r in range(8):
        lines.append("ABCDEFGH"[r] + "\t" + "\t".join("%.3f" % max(v, 0.03) for v in od[r]))
    lines.append("")
with open(os.path.join(ROOT, "tools/ic50/example-cck8.txt"), "w") as fh:
    fh.write("\n".join(lines))
print("example written")
