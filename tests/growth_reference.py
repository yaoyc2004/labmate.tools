"""Independent reference for tools/growth-curve (12.1 Microbial Growth Curve Analyzer).

Re-implements the per-well rules in NumPy (not a port of the JS: OLS by np.polyfit, medians by np.median) and fits the
two models with SciPy, then writes tests/fixtures/growth/reference.json, read by tests/growth-core.test.js.

  blank      time-matched mean of the blank wells (row G) whose smoothed max rises < 0.05 above their start
  smoothing  3-point moving median (ends kept)
  mu_max     steepest straight line through ln(OD) over w consecutive points, w = max(5, ceil(1 h / median step) + 1),
             using points with OD >= 0.005 and <= 0.8 x the well's max OD; R^2 >= 0.95
  lag        tangent method: (ln(y0) - intercept) / mu_max - t0, y0 = median of the first 3 readings
  AUC        trapezoid of the blanked OD over the whole run
  logistic   N = K / (1 + ((K - N0)/N0) e^(-r t)) on blanked OD; Gompertz (Zwietering) on ln(N/N0)
  Welch      two-sample t-test on per-well mu_max against the reference group (scipy.stats.ttest_ind, equal_var=False)

Run from the repo root:  python3 tests/growth_reference.py      (needs numpy, scipy; run scripts/make-growth-examples.py first)
"""
import json, math, os
import numpy as np
from scipy.optimize import least_squares
from scipy.stats import ttest_ind

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, "tests", "fixtures", "growth")
truth = json.load(open(os.path.join(FIX, "truth.json")))
T = np.array(truth["t"], float)
W = {w: np.array(v, float) for w, v in truth["wells"].items()}
GROUPS = truth["groups"]
LOD, R2, WINH, MINPTS, SATFRAC, CONTAM = 0.005, 0.95, 1.0, 5, 0.8, 0.05


def smooth(y):
    out = np.full(len(y), np.nan)
    idx = [i for i in range(len(y)) if np.isfinite(y[i])]
    for k, i in enumerate(idx):
        if k == 0 or k == len(idx) - 1:
            out[i] = y[i]
        else:
            out[i] = np.median([y[idx[k - 1]], y[i], y[idx[k + 1]]])
    return out


def first3(y):
    return [v for v in y if np.isfinite(v)][:3]


def win_pts(t):
    st = np.diff(t)
    st = st[st > 0]
    dt = float(np.median(st))
    return max(MINPTS, int(math.ceil(WINH / dt - 1e-9)) + 1)


def runs(ok):
    out, cur = [], []
    for i, v in enumerate(ok):
        if v:
            cur.append(i)
        elif cur:
            out.append(cur); cur = []
    if cur:
        out.append(cur)
    return out


def ols(t, z, idx):
    x, y = t[idx], z[idx]
    b, a = np.polyfit(x, y, 1)
    rss = float(np.sum((y - (a + b * x)) ** 2))
    syy = float(np.sum((y - y.mean()) ** 2))
    return dict(slope=float(b), icpt=float(a), r2=1 - rss / syy if syy > 0 else 1.0, t1=float(x[0]), t2=float(x[-1]), i1=idx[0], n=len(idx))


def well(t, y):
    ys = smooth(y)
    y0 = float(np.median(first3(y)))
    mx = float(np.nanmax(ys))
    fv = [i for i in range(len(y)) if np.isfinite(y[i])]
    auc = float(np.trapezoid(y[fv], t[fv]))
    out = dict(y0=y0, maxOD=mx, dOD=mx - y0, auc=auc)
    if mx - y0 < 0.05:
        out["nogrowth"] = True
        return out
    z = np.where(y >= LOD, np.log(np.where(y > 0, y, 1)), np.nan)
    ok = [bool(np.isfinite(z[i]) and y[i] <= SATFRAC * mx) for i in range(len(y))]
    w = win_pts(t)
    best = None
    for run in runs(ok):
        for k in range(0, len(run) - w + 1):
            f = ols(t, z, run[k:k + w])
            if f["slope"] > 0 and f["r2"] >= R2 and (best is None or f["slope"] > best["slope"]):
                best = f
    out["w"] = w
    if best is None:
        out["mu"] = None
        return out
    out.update(mu=best["slope"], r2=best["r2"], t1=best["t1"], t2=best["t2"], n=best["n"])
    lag = (math.log(y0) - best["icpt"]) / best["slope"]
    if lag < t[0] or best["i1"] == fv[0]:
        lag = max(lag, t[0])
    out["lag"] = lag - t[0]
    out["td"] = math.log(2) / best["slope"]
    return out


# ---- plate blank
blank_wells = [w for w, g in GROUPS.items() if g == "Blank"]
good = []
for w in blank_wells:
    y = W[w]
    if np.nanmax(smooth(y)) - np.median(first3(y)) < CONTAM:
        good.append(w)
BV = np.mean([W[w] for w in good], axis=0)
samples = sorted([w for w, g in GROUPS.items() if g != "Blank"], key=lambda w: ("ABCDEFGH".index(w[0]), int(w[1:])))
res = {}
for w in samples:
    res[w] = well(T, W[w] - BV)

# ---- groups and Welch t-tests against "WT LB"
names = []
for w in samples:
    if GROUPS[w] not in names:
        names.append(GROUPS[w])
grp = {}
ref = [res[w]["mu"] for w in samples if GROUPS[w] == "WT LB"]
for g in names:
    mus = [res[w]["mu"] for w in samples if GROUPS[w] == g and res[w].get("mu") is not None]
    o = dict(n=len(mus))
    if mus:
        o["mean"] = float(np.mean(mus))
        o["sd"] = float(np.std(mus, ddof=1)) if len(mus) > 1 else None
    if g != "WT LB" and len(mus) >= 2:
        tt = ttest_ind(mus, ref, equal_var=False)
        o["t"] = float(tt.statistic); o["p"] = float(tt.pvalue)
    grp[g] = o

# ---- an irregular run: A1 with 15 readings dropped and time stamps jittered (Tecan-like)
rng = np.random.default_rng(7)
keep = np.sort(rng.choice(len(T), len(T) - 15, replace=False))
TI = T[keep] + rng.normal(0, 0.003, len(keep))
TI.sort()
YI = (W["A1"] - BV)[keep]
irregular = dict(t=[float(x) for x in TI], y=[float(x) for x in YI], res=well(TI, YI))


# ---- models (SciPy least_squares, Levenberg-Marquardt, several starts)
def fit_logistic(t, y, mu0):
    m = np.isfinite(y) & (y > 0)
    x, yy = t[m] - t[0], y[m]
    best = None
    for s in [(1, 1, 1), (1, 0.5, 0.7), (1.05, 2, 1.3)]:
        K0 = yy.max() * s[0]; N00 = max(np.median(yy[:3]), yy.max() * 1e-3) * s[1]; r0 = mu0 * s[2]
        f = lambda th: np.exp(th[0]) / (1 + (np.exp(th[0]) - np.exp(th[1])) / np.exp(th[1]) * np.exp(-np.exp(th[2]) * x)) - yy
        try:
            r = least_squares(f, [math.log(K0), math.log(N00), math.log(r0)], method="lm", xtol=1e-14, ftol=1e-14, gtol=1e-14, max_nfev=20000)
        except Exception:
            continue
        if best is None or r.cost < best.cost:
            best = r
    K, N0, rr = np.exp(best.x)
    return dict(K=float(K), N0=float(N0), r=float(rr), ssr=float(2 * best.cost))


def fit_gompertz(t, y, y0, mu0, lag0):
    m = np.isfinite(y) & (y > 0)
    x, z = t[m], np.log(y[m] / y0)
    best = None
    for s in [(1, 1, 0), (1, 0.7, 0.5), (1.1, 1.3, -0.5)]:
        A0 = max(0.1, z.max()) * s[0]
        f = lambda th: np.exp(th[0]) * np.exp(-np.exp(np.exp(th[1]) * math.e * (th[2] - x) / np.exp(th[0]) + 1)) - z
        try:
            r = least_squares(f, [math.log(A0), math.log(mu0 * s[1]), lag0 + s[2]], method="lm", xtol=1e-14, ftol=1e-14, gtol=1e-14, max_nfev=20000)
        except Exception:
            continue
        if best is None or r.cost < best.cost:
            best = r
    return dict(A=float(np.exp(best.x[0])), mu=float(np.exp(best.x[1])), lag=float(best.x[2]), ssr=float(2 * best.cost))


models = {}
for w in ["A1", "A4", "A7", "D7"]:
    y = W[w] - BV
    r = res[w]
    models[w] = dict(logistic=fit_logistic(T, y, r["mu"]), gompertz=fit_gompertz(T, y, r["y0"], r["mu"], r["lag"] + T[0]))

out = dict(note="written by tests/growth_reference.py", blanks_used=good, blank=[float(x) for x in BV], wells=res, groups=grp, irregular=irregular, models=models)
with open(os.path.join(FIX, "reference.json"), "w") as f:
    json.dump(out, f, indent=0)
print("reference:", len(res), "wells,", len(grp), "groups, blanks used", len(good), "of", len(blank_wells))
