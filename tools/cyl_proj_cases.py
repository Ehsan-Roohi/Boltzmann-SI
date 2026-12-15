"""Cylinder, conservative projection method (deterministic Boltzmann, VHS argon, Mach 10, wall 2.5 T_inf) against DSMC.

    python cyl_proj_cases.py DIR OUT
DIR holds the runs prod_64x90 (Kn 0.25), kn01_96x72 (Kn 0.1), kn005_64x48 (Kn 0.05), each with fields.npz (cell moments),
fields_dsmc.npz (DSMC averaged on the same cells; 'clean' marks full cells), surface.csv / surface_dsmc.csv and
stagline.csv / stagline_dsmc.csv. Units: R, (kT_inf/m)^1/2, n_inf, T_inf, n_inf k T_inf.
Adds the projection solution to cyl_vhs_kn025.json and cyl_vhs_kn01.json (and, at Kn 0.1, DSMC maps on the same cells), and
writes the deterministic-only case cyl_det_kn005.json. Run after make_benchmark_data.py and cyl_kn01_case.py.
"""
import json, os, sys
import numpy as np
from scipy.interpolate import griddata

D, OUT = sys.argv[1], sys.argv[2]
MAPQ = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("uy", "Velocity u_y/(kT∞/m)^½"), ("T", "Temperature T/T∞"),
        ("Txx", "Directional temperature T_xx/T∞"), ("Tyy", "Directional temperature T_yy/T∞"), ("Tzz", "Directional temperature T_zz/T∞"),
        ("aniso", "Anisotropy (T_xx − T_yy)/T∞"), ("qx", "Heat flux q_x/(n∞kT∞(kT∞/m)^½)"), ("qy", "Heat flux q_y/(n∞kT∞(kT∞/m)^½)")]
LQ = [("rho", "n", "Density n/n∞"), ("ux", "ux", "Velocity u_x/(kT∞/m)^½"), ("T", "T", "Temperature T/T∞"),
      ("Txx", "Txx", "Directional temperature T_xx/T∞"), ("Tyy", "Tyy", "Directional temperature T_yy/T∞"), ("qx", "qx", "Heat flux q_x/(n∞kT∞(kT∞/m)^½)")]
SQ = [("p", "Wall pressure p/(n∞kT∞)"), ("tau", "Wall shear stress τ/(n∞kT∞)"), ("q", "Wall heat flux q/(n∞kT∞(kT∞/m)^½)")]
RUNS = {"0.25": ("prod_64x90", "64 × 90"), "0.1": ("kn01_96x72", "96 × 72"), "0.05": ("kn005_64x48", "64 × 48")}


def r4(a):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


def sxy(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    o = np.argsort(x)
    return [r4(x[o]), r4(y[o])]


def csv(p):
    return np.genfromtxt(p, delimiter=",", names=True)


def onto(F, xg, yg, mask=None):
    """cell values -> plotting nodes (linear, with the cells mirrored about y = 0); NaN inside the body and outside the cells"""
    x, y = np.asarray(F["x"]).ravel(), np.asarray(F["y"]).ravel()
    m = np.ones_like(x, bool) if mask is None else np.asarray(mask).ravel().astype(bool)
    pts = np.concatenate([np.stack([x[m], y[m]], -1), np.stack([x[m], -y[m]], -1)])
    X, Y = np.meshgrid(xg, yg, indexing="ij")
    inside = np.hypot(X, Y) < 1.0
    out = {}
    for q, k in (("rho", "n"), ("ux", "ux"), ("uy", "uy"), ("T", "T"), ("Txx", "Txx"), ("Tyy", "Tyy"), ("Tzz", "Tzz"), ("qx", "qx"), ("qy", "qy")):
        v = np.asarray(F[k], float).ravel()[m]
        s = -1.0 if q in ("uy", "qy") else 1.0
        Z = griddata(pts, np.concatenate([v, s * v]), (X, Y), method="linear")
        out[q] = np.where(inside, np.nan, Z)
    out["aniso"] = out["Txx"] - out["Tyy"]
    return {q: r4(v.T) for q, v in out.items()}


def proj_lines(run):
    S, SD = csv(os.path.join(run, "surface.csv")), csv(os.path.join(run, "surface_dsmc.csv"))
    L, LD = csv(os.path.join(run, "stagline.csv")), csv(os.path.join(run, "stagline_dsmc.csv"))
    pl = {"s:" + q: sxy(S["phi_deg"], S[q]) for q, _ in SQ}
    dl = {"s:" + q: sxy(SD["phi_deg"], SD[q + "_ref"]) for q, _ in SQ}
    pl.update({"l:" + q: sxy(L["x"], L[k]) for q, k, _ in LQ})
    dl.update({"l:" + q: sxy(LD["x"], LD[k]) for q, k, _ in LQ})
    return pl, dl


def label(kn):
    return f"Deterministic Boltzmann (VHS): conservative projection method ({RUNS[kn][1]} cells)"


def line_meta(k):
    if k.startswith("s:"):
        return {"label": dict(SQ)[k[2:]], "x": "angle from the stagnation point, degrees"}
    return {"label": "Stagnation line: " + {q: lab for q, _, lab in LQ}[k[2:]], "x": "x / R (cylinder surface at −1)"}


def load(cid):
    return json.load(open(os.path.join(OUT, cid + ".json"), encoding="utf-8"))


def save(c):
    with open(os.path.join(OUT, c["id"] + ".json"), "w") as fh:
        json.dump(c, fh, separators=(",", ":"))


def add_proj(c, kn, dsmc_maps):
    run = os.path.join(D, RUNS[kn][0])
    xg, yg = np.array(c["grid"]["x"], float), np.array(c["grid"]["y"], float)
    c["series"]["proj"] = label(kn)
    c["maps"]["proj"] = onto(np.load(os.path.join(run, "fields.npz")), xg, yg)
    if dsmc_maps:
        FD = np.load(os.path.join(run, "fields_dsmc.npz"))
        c["maps"]["dsmc"] = onto(FD, xg, yg, FD["clean"])
    pl, dl = proj_lines(run)
    have = {q["id"] for q in c["quantities"]}
    c.setdefault("detq", [])
    for k, xy in pl.items():
        if k not in c["lines"]:
            c["lines"][k] = dict(line_meta(k), data={})
        c["lines"][k]["data"]["proj"] = xy
        c["lines"][k]["data"].setdefault("dsmc", dl[k])
        if k not in have and k not in {q["id"] for q in c["detq"]}:
            c["detq"].append({"id": k, "label": c["lines"][k]["label"], "kind": "line"})
    for q, lab in MAPQ:
        if q not in have and q not in {d["id"] for d in c["detq"]} and q in c["maps"].get("dsmc", {}):
            c["detq"].append({"id": q, "label": lab, "kind": "map"})


g = load("cyl_vhs_kn025")
add_proj(g, "0.25", False)
save(g)
k1 = load("cyl_vhs_kn01")
k1["grid"] = g["grid"]
add_proj(k1, "0.1", True)
k1["note"] = ("Kn 0.1: the PINN is shown on the stagnation line and the wall; its field maps have not been exported yet. "
              "The conservative projection solution is compared with DSMC also on maps (deterministic mode). Velocities in (kT∞/m)^½.")
save(k1)
k5 = {"id": "cyl_det_kn005", "type": "cylinder", "grid": g["grid"], "quantities": [], "maps": {}, "lines": {},
      "series": {"dsmc": "DSMC (VHS)"},
      "note": "Kn 0.05: deterministic solution and DSMC only (no PINN yet); one spatial grid. Velocities in (kT∞/m)^½."}
add_proj(k5, "0.05", True)
k5["quantities"], k5["detq"] = k5["detq"], []
save(k5)
P = os.path.join(OUT, "index.json")
I = [m for m in json.load(open(P, encoding="utf-8")) if m["id"] != "cyl_det_kn005"]
for m in I:
    if m["id"] in ("cyl_vhs_kn025", "cyl_vhs_kn01") and "proj" not in m["refs"]:
        m["refs"].append("proj")
k = [i for i, m in enumerate(I) if m["id"] == "cyl_vhs_kn01"][0]
I.insert(k, {"geo": "Cylinder", "mach": "10", "kn": "0.05", "op": "Boltzmann (VHS, argon)", "id": "cyl_det_kn005", "refs": ["dsmc", "proj"], "detonly": True})
with open(P, "w", encoding="utf-8") as fh:
    json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
print("cases", len(I))
