"""Independent reference for tools/tumor-growth (9.3 Tumor Growth Study Tracker).

Reads the example study (tests/fixtures/tumor/example-study.json, the page's packed format) and recomputes, in NumPy /
SciPy and without porting the JS:

  volume      V = L x W^2 / 2 with L the longer of the two diameters
  baseline    each animal's last volume on or before Day 0
  curves      group mean and SEM per study day (animals in a group, not excluded)
  TGI         (1 - dT/dC) x 100 on group means, dT = mean(day) - mean(baseline); T/C on means; T/C on mean RTV
  Welch       scipy.stats.ttest_ind(equal_var=False) of volumes on the day against control, Holm-adjusted
  ANOVA       scipy.stats.f_oneway on the Day 0 volumes of the four groups
  prediction  np.polyfit of ln V on day over each animal's last 4 positive volumes; days = ln(1500 / V_last) / slope
  KM          time to endpoint (first V >= 1500 or longest diameter >= 20 mm, or ended / found dead), Kaplan-Meier
              median, and scipy.stats.logrank against control

Writes tests/fixtures/tumor/reference.json, read by tests/tumor-core.test.js.
Run from the repo root:  python3 tests/tumor_reference.py      (needs numpy and scipy >= 1.11)
"""
import json, math, os, datetime as dt
import numpy as np
from scipy.stats import ttest_ind, f_oneway, logrank, CensoredData

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, "tests", "fixtures", "tumor")
S = json.load(open(os.path.join(FIX, "example-study.json")))
d0 = dt.date.fromisoformat(S["s"]["d0"])
ctrl = S["s"]["ctrl"]
groups = [g["id"] for g in S["s"]["groups"]]
VMAX, DMAX = 1500.0, 20.0

animals = {r[0]: {"group": r[3], "status": r[4], "end": r[5]} for r in S["a"]}
meas = {}
for r in S["m"]:
    tag, date, l, w = r[0], r[1], r[2], r[3]
    if l == "" or w == "":
        continue
    L, W = max(l, w), min(l, w)
    meas.setdefault(tag, []).append(((dt.date.fromisoformat(date) - d0).days, L * W * W / 2, max(L, W)))
for t in meas:
    meas[t].sort()

inst = [t for t, a in animals.items() if a["group"] and a["status"] != "out"]
base = {t: [v for d, v, _ in meas[t] if d <= 0][-1] for t in inst}


def at(tag, day):
    for d, v, _ in meas[tag]:
        if d == day:
            return v
    return None


out = {"curves": {}, "tgi": {}, "pred": {}, "km": {}}
for g in groups:
    mine = [t for t in inst if animals[t]["group"] == g]
    days = sorted({d for t in mine for d, _, _ in meas[t]})
    pts = []
    for d in days:
        ys = np.array([at(t, d) for t in mine if at(t, d) is not None])
        pts.append({"day": d, "n": int(len(ys)), "mean": float(ys.mean()), "sem": float(ys.std(ddof=1) / math.sqrt(len(ys))) if len(ys) > 1 else None})
    out["curves"][g] = pts

for day in (14, 17, 21):
    def vals(g):
        mine = [t for t in inst if animals[t]["group"] == g]
        v = np.array([at(t, day) for t in mine if at(t, day) is not None])
        rtv = np.array([at(t, day) / base[t] for t in mine if at(t, day) is not None])
        b = np.array([base[t] for t in mine])
        return v, b, rtv
    C, C0, Crtv = vals(ctrl)
    rows, ps = {}, []
    for g in groups:
        if g == ctrl:
            continue
        V, B, R = vals(g)
        p = ttest_ind(V, C, equal_var=False).pvalue
        rows[g] = {"tgi": float((1 - (V.mean() - B.mean()) / (C.mean() - C0.mean())) * 100), "tc": float(V.mean() / C.mean() * 100), "tcRtv": float(R.mean() / Crtv.mean() * 100), "p": float(p)}
        ps.append((p, g))
    ps.sort()
    m, run = len(ps), 0.0
    for i, (p, g) in enumerate(ps):
        run = max(run, min(1.0, (m - i) * p))
        rows[g]["pAdj"] = run
    out["tgi"][str(day)] = rows

out["anova0"] = float(f_oneway(*[np.array([base[t] for t in inst if animals[t]["group"] == g]) for g in groups]).pvalue)

for t in inst:
    if animals[t]["status"] != "on":
        continue
    pts = [(d, v) for d, v, _ in meas[t] if v > 0][-4:]
    x = np.array([p[0] for p in pts], float)
    y = np.log([p[1] for p in pts])
    slope = np.polyfit(x, y, 1)[0]
    vlast = pts[-1][1]
    out["pred"][t] = {"slope": float(slope), "days": float(math.log(VMAX / vlast) / slope) if slope > 0.005 and vlast < VMAX else None}

obs = {}
for t in inst:
    ev, last = None, None
    for d, v, dia in meas[t]:
        if d < 0:
            continue
        last = d
        if ev is None and (v >= VMAX or dia >= DMAX):
            ev = d
    a = animals[t]
    if ev is None and a["status"] in ("end", "dead") and a["end"]:
        ev = (dt.date.fromisoformat(a["end"]) - d0).days
    obs.setdefault(a["group"], []).append((ev, 1) if ev is not None else (last, 0))


def km_median(o):
    times = sorted({t for t, _ in o})
    s = 1.0
    for t in times:
        n = sum(1 for u, _ in o if u >= t)
        d = sum(1 for u, e in o if u == t and e)
        if d:
            s *= 1 - d / n
            if s <= 0.5 + 1e-12:
                return t
    return None


def cens(o):
    return CensoredData(uncensored=[t for t, e in o if e], right=[t for t, e in o if not e])


for g in groups:
    o = obs[g]
    r = {"n": len(o), "events": sum(e for _, e in o), "median": km_median(o)}
    if g != ctrl:
        r["p"] = float(logrank(cens(o), cens(obs[ctrl])).pvalue)
    out["km"][g] = r

json.dump(out, open(os.path.join(FIX, "reference.json"), "w"), indent=1)
print("wrote", os.path.join(FIX, "reference.json"))
