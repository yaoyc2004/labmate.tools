"""Reference values for tests/luciferase-core.test.js (tools/luciferase/dlr-core.js), from NumPy / SciPy / statsmodels.
Run from the repo root:  python3 tests/luciferase_reference.py  → tests/fixtures/luciferase/reference.json
"""
import json, os, numpy as np
from scipy import stats, optimize
from statsmodels.stats.oneway import anova_oneway
from statsmodels.stats.anova import AnovaRM
from statsmodels.stats.multitest import multipletests
import pandas as pd

rng = np.random.default_rng(58)
HERE = os.path.dirname(os.path.abspath(__file__))
out = {"tests": [], "reiv": [], "example": {}}

def r(x): return [float(v) for v in x]

# ---- two-group and k-group tests on random log-normal data
for case in range(6):
    k = [2, 3, 4, 2, 3, 5][case]
    n = [3, 4, 5, 6, 3, 4][case]
    g = [list(np.round(rng.normal(rng.normal(0, 1), rng.uniform(0.2, 0.8), n), 4)) for _ in range(k)]
    t = {"groups": g}
    a, b = np.array(g[0]), np.array(g[1])
    t["welch"] = float(stats.ttest_ind(a, b, equal_var=False).pvalue)
    t["paired"] = float(stats.ttest_rel(a, b).pvalue)
    t["mw"] = float(stats.mannwhitneyu(a, b, alternative="two-sided", method="exact").pvalue)
    t["wilcoxon"] = float(stats.wilcoxon(a - b, method="exact").pvalue)
    if k >= 2:
        w = anova_oneway(g, use_var="unequal")
        t["welchAnova"] = [float(w.statistic), float(w.df[0]), float(w.df[1]), float(w.pvalue)]
        t["kruskal"] = float(stats.kruskal(*g).pvalue)
        if k >= 3:
            t["friedman"] = float(stats.friedmanchisquare(*g).pvalue)
        rows = [{"s": i, "g": j, "y": g[j][i]} for i in range(n) for j in range(k)]
        aov = AnovaRM(pd.DataFrame(rows), "y", "s", within=["g"]).fit().anova_table
        t["rmAnova"] = [float(aov["F Value"].iloc[0]), float(aov["Num DF"].iloc[0]), float(aov["Den DF"].iloc[0]), float(aov["Pr > F"].iloc[0])]
    ps = list(rng.uniform(0, 0.2, k + 1))
    t["holmIn"] = ps
    t["holm"] = list(multipletests(ps, method="holm")[1])
    out["tests"].append(t)

# ties: Mann–Whitney asymptotic with continuity (scipy default when ties)
a = [1.0, 2.0, 2.0, 3.0, 5.0]; b = [2.0, 3.0, 3.0, 6.0, 7.0, 8.0]
out["mwTies"] = {"a": a, "b": b, "p": float(stats.mannwhitneyu(a, b, alternative="two-sided", method="asymptotic", use_continuity=True).pvalue)}
out["chi2"] = [[x, k, float(stats.chi2.sf(x, k))] for x, k in [(3.2, 1), (7.5, 3), (12.0, 4), (0.4, 2), (25.0, 10)]]
out["tq"] = [[df, float(stats.t.ppf(0.975, df))] for df in [1, 2, 3, 5, 10, 30]]

# ---- robust errors-in-variables slope through the origin: Tukey biweight on orthogonal distance after median scaling
C = 4.685
def rho(u):
    u = np.abs(u); q = 1 - (u / C) ** 2
    return np.where(u >= C, C * C / 6, C * C / 6 * (1 - q ** 3))
def reiv(F, R):
    F = np.asarray(F, float); R = np.asarray(R, float)
    sF, sR = np.median(np.abs(F)), np.median(np.abs(R))
    y, x = F / sF, R / sR
    th = np.arctan(np.median(y / x))
    for _ in range(60):
        d = y * np.cos(th) - x * np.sin(th)
        s = 1.4826 * np.median(np.abs(d))
        if s < 1e-12: break
        lo, hi = max(1e-6, th - 0.5), min(np.pi / 2 - 1e-6, th + 0.5)
        grid = np.linspace(lo, hi, 201)
        vals = [rho((y * np.cos(t) - x * np.sin(t)) / s).sum() for t in grid]
        g0 = grid[int(np.argmin(vals))]; st = (hi - lo) / 200
        res = optimize.minimize_scalar(lambda t: rho((y * np.cos(t) - x * np.sin(t)) / s).sum(), bounds=(max(lo, g0 - st), min(hi, g0 + st)), method="bounded", options={"xatol": 1e-12})
        nt = res.x
        if abs(nt - th) < 1e-10: th = nt; break
        th = nt
    return float(np.tan(th) * sF / sR)
for case in range(5):
    n = [6, 8, 10, 12, 20][case]
    Rv = 1e5 * np.exp(rng.normal(0, 0.5, n))
    A = rng.uniform(0.5, 5)
    Fv = A * Rv * np.exp(rng.normal(0, 0.06, n))
    if case >= 2: Fv[0] *= 0.3   # one bad well
    if case == 4: Rv[1] *= 4
    Fv = np.round(Fv, 1); Rv = np.round(Rv, 1)
    out["reiv"].append({"F": r(Fv), "R": r(Rv), "slope": reiv(Fv, Rv), "meanRatio": float(np.mean(Fv / Rv)), "true": float(A)})

# ---- the example plate, by hand
txt = open(os.path.join(HERE, "..", "tools", "luciferase", "example-dual-luciferase.txt")).read().split("\n")
def block(title):
    i = [j for j, l in enumerate(txt) if l.startswith(title)][0]
    return np.array([[float(v) for v in txt[i + 2 + r_].split("\t")[1:13]] for r_ in range(8)])
F = block("Read 1"); R = block("Read 2")
bgF = F[5, 0:9].mean(); bgR = R[5, 0:9].mean()
Fn = F - bgF; Rn = R - bgR; ratio = Fn / Rn
val = np.zeros((5, 3))
for g in range(5):
    for e in range(3):
        val[g, e] = ratio[g, 3 * e:3 * e + 3].mean()
fc = val / val[0:1, :]
geo = np.exp(np.log(fc).mean(axis=1))
ci = []
for g in range(5):
    lg = np.log2(fc[g]); se = lg.std(ddof=1) / np.sqrt(3); tq = stats.t.ppf(0.975, 2)
    ci.append([float(2 ** (lg.mean() - tq * se)), float(2 ** (lg.mean() + tq * se))])
pp = [float(stats.ttest_1samp(np.log2(fc[g]), 0).pvalue) for g in range(1, 5)]
rows = [{"s": e, "g": g, "y": float(np.log2(fc[g, e]))} for e in range(3) for g in range(5)]
aov = AnovaRM(pd.DataFrame(rows), "y", "s", within=["g"]).fit().anova_table
renRel = []
for g in range(5):
    rr = [Rn[g, 3 * e:3 * e + 3].mean() / Rn[0, 3 * e:3 * e + 3].mean() for e in range(3)]
    renRel.append(float(np.exp(np.mean(np.log(rr)))))
out["example"] = {"bgF": float(bgF), "bgR": float(bgR), "unit": val.tolist(), "fc": fc.tolist(), "geo": r(geo), "ci": ci,
                  "p": pp, "pHolm": list(multipletests(pp, method="holm")[1]), "rmAnovaP": float(aov["Pr > F"].iloc[0]), "renRel": renRel}
os.makedirs(os.path.join(HERE, "fixtures", "luciferase"), exist_ok=True)
json.dump(out, open(os.path.join(HERE, "fixtures", "luciferase", "reference.json"), "w"), indent=1)
print("example geo", np.round(geo, 4), "p", np.round(pp, 4), "reiv", [(round(x["slope"], 4), round(x["true"], 4), round(x["meanRatio"], 4)) for x in out["reiv"]])
