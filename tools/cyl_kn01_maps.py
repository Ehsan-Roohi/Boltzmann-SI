"""Cylinder Kn 0.1: put the PINN field maps of run bz25 (fields_f.npz, network f, on the PINN grid of bz17p) into cyl_vhs_kn01.json.

    python cyl_kn01_maps.py DIR OUT      run after cyl_kn01_case.py, cyl_proj_cases.py and cyl_fsm_cases.py
Map quantities that now have the PINN and a reference move from the deterministic-only list to the case's quantities.
"""
import json, os, sys
import numpy as np

D, OUT = sys.argv[1], sys.argv[2]


def r4(a):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


F = np.load(os.path.join(D, "fields_f.npz"))
p = os.path.join(OUT, "cyl_vhs_kn01.json")
c = json.load(open(p, encoding="utf-8"))
x, y = np.asarray(F["x"], float), np.asarray(F["y"], float)
assert np.allclose(x, c["grid"]["x"], atol=1e-3) and np.allclose(y, c["grid"]["y"], atol=1e-3), "grid differs from the Kn 0.25 PINN grid"
X, Y = np.meshgrid(x, y, indexing="ij")
inside = np.hypot(X, Y) < 1.0
M = {k: np.asarray(F[k], float) for k in ("rho", "ux", "uy", "T", "Txx", "Tyy", "Tzz", "sxy", "qx", "qy")}
M["aniso"] = M["Txx"] - M["Tyy"]
c["maps"]["pinn"] = {k: r4(np.where(inside, np.nan, v).T) for k, v in M.items()}
keep = []
for q in c.get("detq", []):
    if q["kind"] == "map" and q["id"] in c["maps"]["pinn"]:
        c["quantities"].append(q)
    else:
        keep.append(q)
c["detq"] = keep
c["quantities"].sort(key=lambda q: (q["kind"] != "map",))
c["note"] = ("Kn 0.1: PINN run bz25, which started from the Kn 0.25 network and never used DSMC in training. The fast spectral and "
             "conservative projection solutions are compared with DSMC in the deterministic mode. Velocities in (kT∞/m)^½.")
with open(p, "w") as fh:
    json.dump(c, fh, separators=(",", ":"))
print([q["id"] for q in c["quantities"]])
