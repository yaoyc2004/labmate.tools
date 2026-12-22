"""Reference values for tests/superplot-core.test.js (tools/superplot/superplot-core.js), from SciPy / statsmodels.
Run from the repo root:  python3 tests/superplot_reference.py  → tests/fixtures/superplot/reference.json
"""
import json, os, numpy as np
from scipy import stats, integrate
from statsmodels.stats.oneway import anova_oneway

rng = np.random.default_rng(131)
HERE = os.path.dirname(os.path.abspath(__file__))
out = {"tukey": [], "dunnett": [], "cases": []}

for k in (2, 3, 4, 6, 10):
    for df in (2, 4, 6, 12, 60):
        for q in (1.5, 3.5, 6.0, 12.0):
            out["tukey"].append([q, k, df, float(stats.studentized_range.sf(q, k, df))])

# Dunnett: the multivariate t with one-factor correlation, integrated with nested adaptive quadrature
def dunnett(t, n0, ns, df):
    lam = [np.sqrt(n / (n + n0)) for n in ns]
    def inner(s):
        f = lambda z: stats.norm.pdf(z) * np.prod([stats.norm.cdf((l*z + t*s) / np.sqrt(1-l*l)) - stats.norm.cdf((l*z - t*s) / np.sqrt(1-l*l)) for l in lam])
        return integrate.quad(f, -8, 8, epsabs=1e-10, limit=200)[0]
    g = lambda s: stats.chi.pdf(s * np.sqrt(df), df) * np.sqrt(df) * (1 - inner(s))
    return float(integrate.quad(g, 0, 1 + 11 / np.sqrt(2*df), epsabs=1e-9, limit=200)[0])
for t, n0, ns, df in [(2.5, 3, [3, 3], 6), (3.4, 4, [4, 4, 4], 12), (1.2, 5, [3, 4, 6], 14), (6.0, 3, [3, 3, 3, 3], 10), (4.3, 4, [4, 4], 4), (2.0, 6, [6], 10)]:
    out["dunnett"].append({"t": t, "n0": n0, "ns": ns, "df": df, "p": dunnett(t, n0, ns, df)})

for k, n in [(2, 3), (2, 5), (3, 3), (3, 4), (4, 5), (5, 6)]:
    block = rng.normal(0, 2, n)
    g = [np.round(10 + rng.normal(0, 2) + block + rng.normal(0, rng.uniform(0.5, 2), n), 3) for _ in range(k)]
    c = {"g": [list(map(float, x)) for x in g]}
    if k == 2:
        c["student"] = float(stats.ttest_ind(g[1], g[0]).pvalue)
        c["welch"] = float(stats.ttest_ind(g[1], g[0], equal_var=False).pvalue)
        c["paired"] = float(stats.ttest_rel(g[1], g[0]).pvalue)
        c["mw"] = float(stats.mannwhitneyu(g[1], g[0], method="exact").pvalue)
    else:
        c["anova"] = float(stats.f_oneway(*g).pvalue)
        c["welchAnova"] = float(anova_oneway(g, use_var="unequal").pvalue)
        c["tukey"] = [[i, j, float(stats.tukey_hsd(*g).pvalue[i, j])] for i in range(k) for j in range(i + 1, k)]
        # Games–Howell written out
        gh = []
        for i in range(k):
            for j in range(i + 1, k):
                va, vb = g[i].var(ddof=1) / n, g[j].var(ddof=1) / n
                df = (va + vb) ** 2 / (va ** 2 / (n - 1) + vb ** 2 / (n - 1))
                gh.append([i, j, float(stats.studentized_range.sf(abs(g[i].mean() - g[j].mean()) / np.sqrt((va + vb) / 2), k, df))])
        c["gh"] = gh
        c["dunnettMC"] = list(map(float, stats.dunnett(*g[1:], control=g[0], random_state=np.random.default_rng(1)).pvalue))
        # repeated measures with Greenhouse–Geisser epsilon from orthonormal contrasts
        M = np.array(g).T
        Gm = M.mean(); ssg = n * ((M.mean(0) - Gm) ** 2).sum(); ssb = k * ((M.mean(1) - Gm) ** 2).sum(); sse = ((M - Gm) ** 2).sum() - ssg - ssb
        F = (ssg / (k - 1)) / (sse / ((k - 1) * (n - 1)))
        C = np.linalg.qr(np.column_stack([np.ones(k), np.eye(k)[:, :k - 1]]))[0][:, 1:]
        ev = np.linalg.eigvalsh(C.T @ np.cov(M.T) @ C); eps = ev.sum() ** 2 / ((k - 1) * (ev ** 2).sum())
        c["rm"] = {"F": float(F), "p": float(stats.f.sf(F, k - 1, (k - 1) * (n - 1))), "eps": float(eps), "pGG": float(stats.f.sf(F, eps * (k - 1), eps * (k - 1) * (n - 1)))}
        # Tukey after repeated measures: pooled block error
        c["rmTukey"] = [[i, j, float(stats.studentized_range.sf(abs(g[i].mean() - g[j].mean()) / np.sqrt(sse / ((k - 1) * (n - 1)) / n), k, (k - 1) * (n - 1)))] for i in range(k) for j in range(i + 1, k)]
    out["cases"].append(c)
os.makedirs(os.path.join(HERE, "fixtures", "superplot"), exist_ok=True)
json.dump(out, open(os.path.join(HERE, "fixtures", "superplot", "reference.json"), "w"), indent=0)
print("ok")
