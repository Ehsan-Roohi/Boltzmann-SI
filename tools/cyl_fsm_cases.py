"""Cylinder, fast spectral method (deterministic Boltzmann, VHS argon, Mach 10, wall 2.5 T_inf) against DSMC at Kn 0.1, 0.05, 0.01.

    python cyl_fsm_cases.py DIR OUT
DIR holds <run>_vs_dsmc.npz: FSM (sol_*) and DSMC (ref_*) on the same polar cells, rc (radius) x thc (angle, pi upstream), act mask,
surface s_phi, s_{p,tau,q}_{sol,ref}; the stagnation line is the last angle column. Kn 0.25 is already in cyl_vhs_kn025.json.
Run after cyl_proj_cases.py (it adds to cyl_vhs_kn01.json and cyl_det_kn005.json and writes cyl_det_kn001.json).
"""
import json, os, sys
import numpy as np
from scipy.interpolate import griddata

D, OUT = sys.argv[1], sys.argv[2]
RUNS = [("0.1", "vhs10_m1", "cyl_vhs_kn01"), ("0.05", "vhs05_k1", "cyl_det_kn005"), ("0.01", "vhs001_n1", "cyl_det_kn001")]
MAPQ = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("uy", "Velocity u_y/(kT∞/m)^½"), ("T", "Temperature T/T∞"),
        ("Txx", "Directional temperature T_xx/T∞"), ("Tyy", "Directional temperature T_yy/T∞"), ("Tzz", "Directional temperature T_zz/T∞"),
        ("aniso", "Anisotropy (T_xx − T_yy)/T∞"), ("sxy", "Shear stress σ_xy/(n∞kT∞)"), ("qx", "Heat flux q_x/(n∞kT∞(kT∞/m)^½)"),
        ("qy", "Heat flux q_y/(n∞kT∞(kT∞/m)^½)")]
LQ = [("rho", "n", "Density n/n∞"), ("ux", "ux", "Velocity u_x/(kT∞/m)^½"), ("T", "T", "Temperature T/T∞"),
      ("Txx", "Txx", "Directional temperature T_xx/T∞"), ("Tyy", "Tyy", "Directional temperature T_yy/T∞"), ("qx", "qx", "Heat flux q_x/(n∞kT∞(kT∞/m)^½)")]
SQ = [("p", "Wall pressure p/(n∞kT∞)"), ("tau", "Wall shear stress τ/(n∞kT∞)"), ("q", "Wall heat flux q/(n∞kT∞(kT∞/m)^½)")]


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


def onto(F, pre, xg, yg):
    R, TH = np.meshgrid(F["rc"], F["thc"], indexing="ij")
    x, y = (R * np.cos(TH)).ravel(), (R * np.sin(TH)).ravel()
    m = (np.asarray(F["act"]) > 0).ravel()
    pts = np.concatenate([np.stack([x[m], y[m]], -1), np.stack([x[m], -y[m]], -1)])
    X, Y = np.meshgrid(xg, yg, indexing="ij")
    inside = np.hypot(X, Y) < 1.0
    out = {}
    for q, k in (("rho", "n"), ("ux", "ux"), ("uy", "uy"), ("T", "T"), ("Txx", "Txx"), ("Tyy", "Tyy"), ("Tzz", "Tzz"), ("sxy", "sxy"), ("qx", "qx"), ("qy", "qy")):
        v = np.asarray(F[pre + k], float).ravel()[m]
        s = -1.0 if q in ("uy", "qy", "sxy") else 1.0
        out[q] = np.where(inside, np.nan, griddata(pts, np.concatenate([v, s * v]), (X, Y), method="linear"))
    out["aniso"] = out["Txx"] - out["Tyy"]
    return {q: r4(v.T) for q, v in out.items()}


def lines(F, pre):
    act = np.asarray(F["act"])[:, -1] > 0
    x = -np.asarray(F["rc"], float)[act]
    L = {"l:" + q: sxy(x, np.asarray(F[pre + k], float)[:, -1][act]) for q, k, _ in LQ}
    L.update({"s:" + q: sxy(np.degrees(np.pi - np.asarray(F["s_phi"], float)) if np.nanmax(F["s_phi"]) < 7 else F["s_phi"],
                            F["s_" + q + ("_sol" if pre == "sol_" else "_ref")]) for q, _ in SQ})
    return L


def meta(k):
    if k.startswith("s:"):
        return {"label": dict(SQ)[k[2:]], "x": "angle from the stagnation point, degrees"}
    return {"label": "Stagnation line: " + {q: lab for q, _, lab in LQ}[k[2:]], "x": "x / R (cylinder surface at −1)"}


grid = json.load(open(os.path.join(OUT, "cyl_vhs_kn025.json"), encoding="utf-8"))["grid"]
xg, yg = np.array(grid["x"], float), np.array(grid["y"], float)
P = os.path.join(OUT, "index.json")
I = json.load(open(P, encoding="utf-8"))
for kn, run, cid in RUNS:
    F = np.load(os.path.join(D, run + "_vs_dsmc.npz"))
    p = os.path.join(OUT, cid + ".json")
    if os.path.exists(p):
        c = json.load(open(p, encoding="utf-8"))
    else:
        c = {"id": cid, "type": "cylinder", "grid": grid, "quantities": [], "maps": {}, "lines": {}, "series": {"dsmc": "DSMC (VHS)"}, "detq": [],
             "note": f"Kn {kn}: deterministic solution and DSMC only (no PINN). Velocities in (kT∞/m)^½."}
    c["series"]["fsm"] = f"Deterministic Boltzmann (VHS): fast spectral method ({len(F['rc'])} × {len(F['thc'])} polar cells)"
    c["maps"]["fsm"] = onto(F, "sol_", xg, yg)
    if "dsmc" not in c["maps"]:
        c["maps"]["dsmc"] = onto(F, "ref_", xg, yg)
    ls, lr = lines(F, "sol_"), lines(F, "ref_")
    c.setdefault("detq", [])
    have = {q["id"] for q in c["quantities"]} | {q["id"] for q in c["detq"]}
    for k, xy in ls.items():
        c["lines"].setdefault(k, dict(meta(k), data={}))
        c["lines"][k]["data"]["fsm"] = xy
        c["lines"][k]["data"].setdefault("dsmc", lr[k])
        if k not in have:
            c["detq"].append({"id": k, "label": c["lines"][k]["label"], "kind": "line"})
    for q, lab in MAPQ:
        if q not in have and q in c["maps"]["dsmc"]:
            c["detq"].append({"id": q, "label": lab, "kind": "map"})
    if cid.startswith("cyl_det"):
        c["quantities"], c["detq"] = c["quantities"] + c["detq"], []
        c["note"] = f"Kn {kn}: deterministic solutions and DSMC only (no PINN). Velocities in (kT∞/m)^½."
    with open(p, "w") as fh:
        json.dump(c, fh, separators=(",", ":"))
    ent = [m for m in I if m["id"] == cid]
    if ent:
        if "fsm" not in ent[0]["refs"]:
            ent[0]["refs"].append("fsm")
    else:
        k = [i for i, m in enumerate(I) if m["id"] == "cyl_det_kn005"][0]
        I.insert(k, {"geo": "Cylinder", "mach": "10", "kn": kn, "op": "Boltzmann (VHS, argon)", "id": cid, "refs": ["dsmc", "fsm"], "detonly": True})
with open(P, "w", encoding="utf-8") as fh:
    json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
print("cases", len(I))
