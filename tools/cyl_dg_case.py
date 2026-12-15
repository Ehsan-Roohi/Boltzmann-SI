"""Cylinder, Kn 0.25: discontinuous Galerkin fast spectral solution (DGFS, deterministic Boltzmann, VHS argon, Mach 10) added to
cyl_vhs_kn025.json as series 'dgfs'.

    python cyl_dg_case.py DIR OUT       DIR/post_boltz holds fields.npz (moments at the DG points), surface.npz, stagline.npz
DG output is scaled with the free stream: u/U, heat flux /(rho U^3 / 2), wall Cp, Cf = p, tau /(rho U^2 / 2), Ch = q /(rho U^3 / 2);
it is converted here to the benchmark units (kT_inf/m)^1/2 and n_inf k T_inf, with U = 12.9106 (kT_inf/m)^1/2 (Mach 10, argon).
"""
import json, os, sys
import numpy as np
from scipy.interpolate import griddata

D, OUT = sys.argv[1], sys.argv[2]
U = 12.9106
P2, P3 = 0.5 * U * U, 0.5 * U ** 3


def r4(a):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


def sxy(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    m = np.isfinite(x) & np.isfinite(y)
    o = np.argsort(x[m])
    return [r4(x[m][o]), r4(y[m][o])]


p = os.path.join(OUT, "cyl_vhs_kn025.json")
c = json.load(open(p, encoding="utf-8"))
xg, yg = np.array(c["grid"]["x"], float), np.array(c["grid"]["y"], float)
F = np.load(os.path.join(D, "post_boltz", "fields.npz"))
SC = {"n": 1, "ux": U, "uy": U, "T": 1, "Txx": 1, "Tyy": 1, "Tzz": 1, "qx": P3, "qy": P3}
x, y = np.asarray(F["x"]), np.asarray(F["y"])
pts = np.concatenate([np.stack([x, y], -1), np.stack([x, -y], -1)])
X, Y = np.meshgrid(xg, yg, indexing="ij")
inside = np.hypot(X, Y) < 1.0
M = {}
for q, k in (("rho", "n"), ("ux", "ux"), ("uy", "uy"), ("T", "T"), ("Txx", "Txx"), ("Tyy", "Tyy"), ("Tzz", "Tzz"), ("qx", "qx"), ("qy", "qy")):
    v = np.asarray(F[k], float) * SC[k]
    s = -1.0 if q in ("uy", "qy") else 1.0
    M[q] = np.where(inside, np.nan, griddata(pts, np.concatenate([v, s * v]), (X, Y), method="linear"))
M["aniso"] = M["Txx"] - M["Tyy"]
c["series"]["dgfs"] = "Deterministic Boltzmann (VHS): discontinuous Galerkin fast spectral method (352 elements, order 2, 80 velocity points per direction)"
c["maps"]["dgfs"] = {q: r4(v.T) for q, v in M.items()}
S = np.load(os.path.join(D, "post_boltz", "surface.npz"))
for q, k, s in (("p", "Cp", P2), ("tau", "Cf", P2), ("q", "Ch", P3)):
    c["lines"]["s:" + q]["data"]["dgfs"] = sxy(S["th"], np.asarray(S[k]) * s)
L = np.load(os.path.join(D, "post_boltz", "stagline.npz"))
for q, k, s in (("rho", "n", 1), ("ux", "ux", U), ("T", "T", 1), ("Txx", "Txx", 1), ("Tyy", "Tyy", 1), ("qx", "qx", P3)):
    if "l:" + q in c["lines"]:
        c["lines"]["l:" + q]["data"]["dgfs"] = sxy(L["x"], np.asarray(L["dg_" + k]) * s)
with open(p, "w") as fh:
    json.dump(c, fh, separators=(",", ":"))
P = os.path.join(OUT, "index.json")
I = json.load(open(P, encoding="utf-8"))
for m in I:
    if m["id"] == "cyl_vhs_kn025" and "dgfs" not in m["refs"]:
        m["refs"].append("dgfs")
with open(P, "w", encoding="utf-8") as fh:
    json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
print("ok")
