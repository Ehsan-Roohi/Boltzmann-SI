"""Data files of the Interactive Benchmark page (docs/benchmark/data/*.json), reduced from stored solver and PINN outputs.
No new computation: fields are interpolated to a coarser plotting grid and rounded to four significant digits.

    python make_benchmark_data.py <cavity folder> <cylinder PINN folder> <surf_refs.npz> <out folder>

cavity folder        dvm_hs.npz, pinn_hs.npz, dvm_bgk.npz, pinn_bgk.npz   (delta = 1, U = 0.05 sqrt 2)
cylinder PINN folder surface_b.npz, stagnation_line_b.npz, fields_f.npz, f_*.npz   (Mach 10, Kn 0.25, Boltzmann VHS)
surf_refs.npz        fast spectral (VHS and BGK) and DSMC wall loads and stagnation-line profiles
"""
import glob, json, math, os, sys
import numpy as np
from scipy.interpolate import RegularGridInterpolator as RGI

cav, cyl, refs, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)
U = 0.05 * math.sqrt(2)


def r4(a):
    a = np.asarray(a, float)
    f = np.vectorize(lambda v: None if not np.isfinite(v) else float(f"{v:.4g}"), otypes=[object])
    return f(a).tolist()


def dump(name, obj):
    p = os.path.join(out, name)
    with open(p, "w") as fh:
        json.dump(obj, fh, separators=(",", ":"))
    print("wrote", p, round(os.path.getsize(p) / 1e3), "kB")


# ---- cavity: fields on a uniform 80 x 80 plotting grid, in units of U
QC = ("rho", "ux", "uy", "T", "sxy", "qx", "qy")
g = np.linspace(0.00625, 0.99375, 80)
GP = np.stack(np.meshgrid(g, g, indexing="ij"), -1)
for tag, fr, fp in (("hs", "dvm_hs.npz", "pinn_hs.npz"), ("bgk", "dvm_bgk.npz", "pinn_bgk.npz")):
    D, N = np.load(os.path.join(cav, fr)), np.load(os.path.join(cav, fp))
    res = {"g": r4(g), "cells": int(len(D["xc"])), "ref": {}, "pinn": {}}
    for k in QC:
        for key, S in (("ref", D), ("pinn", N)):
            v = RGI((S["xc"], S["xc"]), S[k], bounds_error=False, fill_value=None)(GP)
            v = (v - (1.0 if k in ("rho", "T") else 0.0)) / U
            res[key][k] = r4(v.T)                  # rows are y, columns are x
    dump(f"cavity_{tag}.json", res)

# ---- cylinder
S = np.load(os.path.join(cyl, "surface_b.npz"))
L = np.load(os.path.join(cyl, "stagnation_line_b.npz"))
F = np.load(os.path.join(cyl, "fields_f.npz"))
Ff = np.load(glob.glob(os.path.join(cyl, "f_*.npz"))[0])
R = np.load(refs)


def binned(phi, v, width=3.0):
    """DSMC surface elements (0.3 deg) averaged over 3 deg bins, as in the published figure."""
    e = np.arange(0.0, 180.0 + 1e-9, width)
    k = np.clip(np.digitize(phi, e) - 1, 0, len(e) - 2)
    return 0.5 * (e[1:] + e[:-1]), np.array([v[k == i].mean() for i in range(len(e) - 1)])


res = {"surface": {}, "line": {}}
for key in ("p", "tau", "q"):
    o, ob = np.argsort(R["vhs_s_phi"]), np.argsort(R["bgk_s_phi"])
    xd, yd = binned(R["dsmc_s_phi"], R["dsmc_s_" + key])
    res["surface"][key] = {"pinn": [r4(S["phi_deg"]), r4(S[key])], "fsm": [r4(R["vhs_s_phi"][o]), r4(R["vhs_s_" + key][o])],
                           "dsmc": [r4(xd), r4(yd)], "bgk": [r4(R["bgk_s_phi"][ob]), r4(R["bgk_s_" + key][ob])]}
jl = -1                                             # last angular column of the solver's polar grid, 1.4 deg off the line
for key, rk in (("rho", "n"), ("T", "T"), ("ux", "ux")):
    m, mb = R["vhs_active"][:, jl] > 0, R["bgk_active"][:, jl] > 0
    xd = R["dsmc_x"]
    md = (xd < -1.0) & (R["dsmc_line_cut"][:, 0] == 0) & np.isfinite(R["dsmc_line_" + rk][:, 0])
    o = np.argsort(L["x"])
    res["line"][key] = {"pinn": [r4(L["x"][o]), r4(L[key][o])], "fsm": [r4(R["vhs_xc"][:, jl][m]), r4(R["vhs_" + rk][:, jl][m])],
                        "dsmc": [r4(xd[md][::6]), r4(R["dsmc_line_" + rk][:, :2].mean(1)[md][::6])],
                        "bgk": [r4(R["bgk_xc"][:, jl][mb]), r4(R["bgk_" + rk][:, jl][mb])]}
res["map"] = {"x": r4(F["x"]), "y": r4(F["y"]), "T": r4(F["T"].T)}
mk = Ff["inball"].any(-1)
cut = lambda a: [r4(np.where(mk, a[k], np.nan).T) for k in range(len(Ff["P"]))]      # rows are v_y, columns are v_x
res["f"] = {"P": r4(Ff["P"]), "vx": r4(Ff["vx"]), "vy": r4(Ff["vy"]), "mom": r4(Ff["dvm_mom"]),
            "pinn": cut(Ff["N_g"]), "fsm": cut(Ff["dvm_g"]), "bgk": cut(Ff["bgk_g"])}
dump("cylinder.json", res)
