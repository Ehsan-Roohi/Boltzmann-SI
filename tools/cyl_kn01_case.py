"""Cylinder, Kn 0.1 (argon VHS, Mach 10, wall 2.5 T_inf): stagnation line and wall loads only, PINN run bz25 against DSMC.

    python cyl_kn01_case.py DIR OUT       DIR holds stagnation_line_b.npz, surface_b.npz (run bz25) and field_Kn0.1.npz (DSMC)
The network's field file on the PINN grid has not been exported yet, so there are no maps for this case.
Writes OUT/cyl_vhs_kn01.json and inserts the case into OUT/index.json after the Kn 0.25 VHS case.
"""
import json, os, sys
import numpy as np

D, OUT = sys.argv[1], sys.argv[2]


def r4(a):
    a = np.asarray(a, float)
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


def sxy(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    o = np.argsort(x)
    return [r4(x[o]), r4(y[o])]


L, S, F = (np.load(os.path.join(D, f)) for f in ("stagnation_line_b.npz", "surface_b.npz", "field_Kn0.1.npz"))
assert abs(float(F["kn"]) - 0.1) < 1e-9
xc, yc = np.asarray(F["xc"]), np.asarray(F["yc"])
rows = yc < 0.014                                   # the two DSMC rows next to the axis, as for Kn 0.25
ok = xc < -1.0
dline = {q: sxy(xc[ok][::4], np.asarray(F["c_" + k])[:, rows].mean(1)[ok][::4]) for q, k in (("rho", "n"), ("ux", "ux"), ("T", "T"))}
e = np.arange(0.0, 180.0 + 1e-9, 3.0)
ph = np.asarray(F["s_phi"])
kk = np.clip(np.digitize(ph, e) - 1, 0, len(e) - 2)
mid = 0.5 * (e[1:] + e[:-1])
dsurf = {q: [r4(mid), r4([np.asarray(F["s_" + q])[kk == i].mean() for i in range(len(mid))])] for q in ("p", "q")}
LQ = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("T", "Temperature T/T∞")]
SQ = [("p", "Wall pressure p/(n∞kT∞)"), ("q", "Wall heat flux q/(n∞kT∞(kT∞/m)^½)")]
lines = {}
for q, lab in SQ:
    lines["s:" + q] = {"label": lab, "x": "angle from the stagnation point, degrees", "data": {"pinn": sxy(S["phi_deg"], S[q]), "dsmc": dsurf[q]}}
for q, lab in LQ:
    lines["l:" + q] = {"label": "Stagnation line: " + lab, "x": "x / R (cylinder surface at −1)", "data": {"pinn": sxy(L["x"], L[q]), "dsmc": dline[q]}}
case = {"id": "cyl_vhs_kn01", "type": "cylinder", "grid": {"x": [-1, 1], "y": [0, 1]},
        "quantities": [{"id": k, "label": v["label"], "kind": "line"} for k, v in lines.items()], "maps": {}, "lines": lines,
        "series": {"pinn": "Boltzmann (VHS) PINN", "dsmc": "DSMC (VHS)"},
        "note": "Kn 0.1: wall loads and the stagnation line only; the field maps of this network have not been exported yet. "
                "Velocities in (kT∞/m)^½."}
with open(os.path.join(OUT, "cyl_vhs_kn01.json"), "w") as fh:
    json.dump(case, fh, separators=(",", ":"))
P = os.path.join(OUT, "index.json")
I = [m for m in json.load(open(P, encoding="utf-8")) if m["id"] != "cyl_vhs_kn01"]
k = [i for i, m in enumerate(I) if m["id"] == "cyl_vhs_kn025"][0]
I.insert(k, {"geo": "Cylinder", "mach": "10", "kn": "0.1", "op": "Boltzmann (VHS, argon)", "id": "cyl_vhs_kn01", "refs": ["dsmc"]})
with open(P, "w", encoding="utf-8") as fh:
    json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
print("cases", len(I))
