"""Data files of the Interactive Benchmark page (docs/benchmark/data/), reduced from stored solver and PINN outputs.
No new solutions are computed: fields are interpolated or bin-averaged to a plotting grid, the distribution function is
reduced to g(vx, vy) = integral of f over vz, and numbers are rounded to four significant digits.

    python make_benchmark_data.py --cav DIR --cavf DIR --cav1bgk DIR --cyl DIR [--shock DIR [--proj DIR]] --out DIR

--cav      folder with pinn/ and dvm/ (128 x 128 cavity fields of the paper, raw units)
--cavf     folder with the cavity f files (d01_hs.npz, d1_hs.npz, fast_hs.npz, fast2u_hs.npz, jfm/sone/fprobe_lim/*.npz)
--cav1bgk  folder with dvm_bgk.npz and pinn_bgk.npz (delta = 1, BGK)
--cyl      the cylinder_pinn folder (results/boltz/bz17p, results/boltz/ref, results/runs, shk0/results)
--shock    folder of the shock profiles (see shock_cases below)
--proj     folder of the conservative-projection shock runs (Mach 30 and 40)
--sphere   Sphere_PINN_20261209/figs_site/data (see sphere_cases below)
Each case is one JSON file, listed with its labels in index.json; the page loads a case only when it is selected.
"""
import argparse, json, math, os
import numpy as np
from scipy.interpolate import RegularGridInterpolator as RGI, griddata

ap = argparse.ArgumentParser()
for a in ("cav", "cavf", "cav1bgk", "cyl", "shock", "proj", "sphere", "out"):
    ap.add_argument("--" + a)
A = ap.parse_args()
os.makedirs(A.out, exist_ok=True)
INDEX = []


def r4(a, digits=4):
    a = np.asarray(a, float)
    out = np.empty(a.shape, object)
    fin = np.isfinite(a)
    out[~fin] = None
    out[fin] = [float(f"{v:.{digits}g}") for v in a[fin]]
    return out.tolist()


def dump(name, obj):
    p = os.path.join(A.out, name)
    with open(p, "w") as fh:
        json.dump(obj, fh, separators=(",", ":"))
    print("wrote", name, round(os.path.getsize(p) / 1e3), "kB")


def reduce_f(vx, vy, w2, F, vmax):
    """g(vx, vy) = sum over vz of f w2 / (dvx dvy) on the node lattice, cropped to |v| <= vmax. F: (npoint, nnode)."""
    ux, uy = np.unique(np.round(vx, 9)), np.unique(np.round(vy, 9))
    dvx, dvy = np.diff(ux).mean(), np.diff(uy).mean()
    ix, iy = np.searchsorted(ux, np.round(vx, 9)), np.searchsorted(uy, np.round(vy, 9))
    G = np.zeros((F.shape[0], len(uy), len(ux)))
    for k in range(F.shape[0]):
        np.add.at(G[k], (iy, ix), F[k] * w2 / (dvx * dvy))
    kx, ky = np.abs(ux) <= vmax, np.abs(uy) <= vmax
    return ux[kx], uy[ky], G[:, ky][:, :, kx]


def logg(G):
    m = np.nanmax(G)
    with np.errstate(divide="ignore", invalid="ignore"):
        L = np.where(G > m * 1e-7, np.log10(np.maximum(G, 1e-300)), np.nan)
    return r4(L, 4)


# ------------------------------------------------------------------------------------------------ cavity
CAV_Q = [("rho", "Density (ρ − 1)/U"), ("ux", "Velocity u_x/U"), ("uy", "Velocity u_y/U"), ("T", "Temperature (T − 1)/U"),
         ("sxx", "Normal stress σ_xx/U"), ("syy", "Normal stress σ_yy/U"), ("sxy", "Shear stress σ_xy/U"),
         ("qx", "Heat flux q_x/U"), ("qy", "Heat flux q_y/U"),
         ("mxxy", "Third moment m_xxy/U"), ("Rxy", "Fourth moment R_xy/U"), ("Delta", "Fourth moment Δ/U")]
CAV_PTS = ["centre", "under the lid, mid-span", "top-left corner", "top-right corner", "left wall, mid-height",
           "bottom wall, mid-span", "bottom-left corner", "bottom-right corner", "(0.25, 0.75)", "(0.75, 0.25)"]
U0 = 0.05 * math.sqrt(2)
HS_REF = "Deterministic Boltzmann: finite volumes, fast spectral hard-sphere operator"
BGK_REF = "Deterministic BGK: discrete-velocity finite volumes"
CAV = [  # id, operator, delta, U, PINN file, reference file, reference grid, f file
    ("cav_d01_hs", "hs", 0.1, U0, "pinn/pinn_d01_hs", "dvm/dvm_d01_hs_wb", "128² cells, 80³ velocities", "d01_hs.npz"),
    ("cav_d1_hs", "hs", 1.0, U0, "pinn/pinn_d1_hs", "dvm/dvm_d1_hs_wb", "128² cells, 80³ velocities", "d1_hs.npz"),
    ("cav_d10_hs", "hs", 10.0, U0, "pinn/pinn_d10_hs", "dvm/dvm_d10_hs_wbrich", "Richardson extrapolation of 256² and 128² cells, 64³ velocities", "jfm/sone/fprobe_lim/d10_hs_f.npz"),
    ("cav_f1_hs", "hs", 1.0, 10 * U0, "pinn/pinn_f1_hs", "dvm/dvm_f1_hs_wb", "128² cells, 80³ velocities", "fast_hs.npz"),
    ("cav_f2_hs", "hs", 1.0, math.sqrt(2), "pinn/pinn_f2_hs", "dvm/dvm_f2_hs_wb", "128² cells, 64³ velocities", "fast2u_hs.npz"),
    ("cav_d01_bgk", "bgk", 0.1, U0, "pinn/pinn_d01_bgk", "dvm/dvm_d01_bgk_n128_N80", "128² cells, 80³ velocities", None),
    ("cav_d1_bgk", "bgk", 1.0, U0, "@1bgk/pinn_bgk", "@1bgk/dvm_bgk", "128² cells", None),
    ("cav_d10_bgk", "bgk", 10.0, U0, "pinn/pinn_d10_bgk", "dvm/dvm_d10_bgk_n128_N64", "128² cells, 64³ velocities", "jfm/sone/fprobe_lim/d10_bgk_f.npz"),
    ("cav_f1_bgk", "bgk", 1.0, 10 * U0, "pinn/pinn_f1_bgk", "dvm/dvm_fast_bgk_n128_N80", "128² cells, 80³ velocities", None),
]
KN = {0.1: "8.9 (δ = 0.1)", 1.0: "0.89 (δ = 1)", 10.0: "0.089 (δ = 10)"}


def cav_load(rel):
    return np.load(os.path.join(A.cav1bgk, rel[6:] + ".npz") if rel.startswith("@1bgk/") else os.path.join(A.cav, rel + ".npz"))


g = np.linspace(0.00625, 0.99375, 80)
GP = np.stack(np.meshgrid(g, g, indexing="ij"), -1)
for cid, op, delta, U, fp, fr, grid, ff in CAV:
    P, R = cav_load(fp), cav_load(fr)
    maps, quants = {"pinn": {}, "ref": {}}, []
    for k, lab in CAV_Q:
        if k not in P.files or k not in R.files:
            continue
        quants.append({"id": k, "label": lab, "kind": "map"})
        for key, S in (("pinn", P), ("ref", R)):
            v = np.array(S[k], float)
            if k == "Delta" and cid in ("cav_d01_hs", "cav_d1_hs", "cav_d10_hs", "cav_d01_bgk", "cav_d1_bgk", "cav_d10_bgk"):
                v = 0.5 * (v - v[::-1, :])          # antisymmetric part in x, as in the paper's figures (slow lid only)
            v = RGI((S["xc"], S["xc"]), v, bounds_error=False, fill_value=None)(GP)
            v = (v - (1.0 if k in ("rho", "T") else 0.0)) / U
            maps[key][k] = r4(v.T)
    case = {"id": cid, "type": "cavity", "grid": {"x": r4(g), "y": r4(g)}, "quantities": quants, "maps": maps,
            "series": {"pinn": ("Boltzmann PINN" if op == "hs" else "BGK PINN"), "ref": (HS_REF if op == "hs" else BGK_REF) + " (" + grid + ")"},
            "note": ("Fourth moment Δ: antisymmetric part in x, as in the paper figures. " if delta and U < 0.1 else "")}
    if ff:
        D = np.load(os.path.join(A.cavf, ff), mmap_mode="r")
        vx, vy, w2 = np.array(D["vx"]), np.array(D["vy"]), np.array(D["w2"])
        ux, uy, Gd = reduce_f(vx, vy, w2, np.array(D["f_dvm"]), 6.0 + U)
        _, _, Gp = reduce_f(vx, vy, w2, np.array(D["f_pinn"]), 6.0 + U)
        n = (np.array(D["f_dvm"]) * w2).sum(1)
        bulk = np.stack([(np.array(D["f_dvm"]) * w2 * vx).sum(1) / n, (np.array(D["f_dvm"]) * w2 * vy).sum(1) / n], -1)
        refgrid = str(D["dvm"]).split("_")[-1] if "dvm" in D.files else ""
        case["f"] = {"P": r4(D["P"]), "names": CAV_PTS[: len(D["P"])], "vx": r4(ux), "vy": r4(uy), "bulk": r4(bulk),
                     "pinn": [logg(Gp[k]) for k in range(len(Gp))], "ref": [logg(Gd[k]) for k in range(len(Gd))],
                     "refnote": "reference f from the deterministic solution on " + str(D["dvm"]).split("/")[-1].replace("hs_", "").replace("bgk_", "")}
        case["quantities"].append({"id": "f", "label": "Distribution function at a point", "kind": "f"})
    dump(cid + ".json", case)
    INDEX.append({"id": cid, "geo": "Lid-driven cavity", "mach": f"{U / math.sqrt(5 / 3):.2g} (lid)",
                  "kn": KN[delta], "op": "Hard-sphere Boltzmann" if op == "hs" else "BGK", "refs": ["ref"], "sort": (1, 0 if op == "hs" else 1, delta, U)})

# ------------------------------------------------------------------------------------------------ cylinder
C = A.cyl
PT8 = ["upstream, ahead of the shock", "shock, stagnation line", "behind the shock, stagnation line", "next to the stagnation point",
       "near the wall, 32°", "shoulder, 0.5 R off the wall", "wake, behind the body", "wake, outer"]
CYL_MAPQ = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("uy", "Velocity u_y/(kT∞/m)^½"), ("T", "Temperature T/T∞"),
            ("Txx", "Directional temperature T_xx/T∞"), ("Tyy", "Directional temperature T_yy/T∞"), ("Tzz", "Directional temperature T_zz/T∞"),
            ("aniso", "Anisotropy (T_xx − T_yy)/T∞"), ("sxy", "Shear stress σ_xy/(n∞kT∞)"),
            ("qx", "Heat flux q_x/(n∞kT∞(kT∞/m)^½)"), ("qy", "Heat flux q_y/(n∞kT∞(kT∞/m)^½)")]
CYL_LINEQ = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("T", "Temperature T/T∞"), ("Txx", "Directional temperature T_xx/T∞"),
             ("Tyy", "Directional temperature T_yy/T∞"), ("qx", "Heat flux q_x/(n∞kT∞(kT∞/m)^½)")]
SURFQ = [("p", "Wall pressure p/(n∞kT∞)"), ("tau", "Wall shear stress τ/(n∞kT∞)"), ("q", "Wall heat flux q/(n∞kT∞(kT∞/m)^½)")]


def fieldset(Z, names):
    out = {}
    for k in ("rho", "ux", "uy", "T", "Txx", "Tyy", "Tzz", "sxy", "qx", "qy"):
        kk = names.get(k, k)
        if kk in Z.files:
            out[k] = np.array(Z[kk], float)
    if "Txx" in out and "Tyy" in out:
        out["aniso"] = out["Txx"] - out["Tyy"]
    return out


def body_mask(X, Y):
    return np.hypot(X, Y) < 1.0


def on_grid_cart(x, y, Z, X, Y):
    """Cartesian field (ix, iy) linearly interpolated at the plotting nodes; NaN where the source is NaN."""
    out = {}
    for k, v in Z.items():
        out[k] = RGI((x, y), v, bounds_error=False, fill_value=np.nan)(np.stack([X, Y], -1))
    return out


def on_grid_polar(F, X, Y):
    m = F["active"] > 0
    pts = np.stack([F["xc"][m], F["yc"][m]], -1)
    Z = fieldset(F, {"rho": "n"})
    # the flow is symmetric about y = 0: mirror the cells, so that the rows next to the axis are interpolated, not left empty
    pm = np.concatenate([pts, pts * [1, -1]])
    odd = ("uy", "sxy", "qy")
    return {k: griddata(pm, np.concatenate([v[m], -v[m] if k in odd else v[m]]), (X, Y), method="linear") for k, v in Z.items()}


def on_grid_dsmc(D, x, y):
    """DSMC cells averaged over the plotting cells centred on the nodes x, y (uncut, fully open cells only)."""
    ok = (np.array(D["cut"]) == 0) & (np.array(D["volfrac"]) > 0.99)
    ex = np.concatenate([[x[0] - (x[1] - x[0]) / 2], (x[1:] + x[:-1]) / 2, [x[-1] + (x[-1] - x[-2]) / 2]])
    ey = np.concatenate([[max(0, y[0] - (y[1] - y[0]) / 2)], (y[1:] + y[:-1]) / 2, [y[-1] + (y[-1] - y[-2]) / 2]])
    ix = np.digitize(D["x"], ex) - 1
    iy = np.digitize(D["y"], ey) - 1
    IX, IY = np.meshgrid(ix, iy, indexing="ij")
    sel = ok & (IX >= 0) & (IX < len(x)) & (IY >= 0) & (IY < len(y))
    Z = fieldset(D, {"rho": "n"})
    out = {}
    cnt = np.zeros((len(x), len(y)))
    np.add.at(cnt, (IX[sel], IY[sel]), 1)
    for k, v in Z.items():
        s = np.zeros((len(x), len(y)))
        np.add.at(s, (IX[sel], IY[sel]), np.array(v)[sel])
        with np.errstate(invalid="ignore"):
            out[k] = np.where(cnt >= 4, s / np.maximum(cnt, 1), np.nan)
    return out


def sort_xy(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    o = np.argsort(x)
    return [r4(x[o]), r4(y[o])]


def dsmc_binned(phi, v, width=3.0):
    e = np.arange(0.0, 180.0 + 1e-9, width)
    k = np.clip(np.digitize(phi, e) - 1, 0, len(e) - 2)
    return 0.5 * (e[1:] + e[:-1]), np.array([v[k == i].mean() for i in range(len(e) - 1)])


def cyl_case(cid, op, label_pinn, run, fpath, refs):
    """refs: list of (key, label, dict with optional 'fields' (on the grid), 'surface', 'line', 'f')."""
    Pf = np.load(os.path.join(run, "fields_f.npz"))
    x, y = np.array(Pf["x"]), np.array(Pf["y"])
    X, Y = np.meshgrid(x, y, indexing="ij")
    inside = body_mask(X, Y)
    pin = fieldset(Pf, {})
    sfile = [f for f in os.listdir(run) if f.startswith("surface_") and f.endswith(".npz")][0]
    lfile = [f for f in os.listdir(run) if f.startswith("stagnation_line_") and f.endswith(".npz")][0]
    S, L = np.load(os.path.join(run, sfile)), np.load(os.path.join(run, lfile))
    series = {"pinn": label_pinn}
    maps = {"pinn": {}}
    lines = {}
    for q, lab in SURFQ:
        lines["s:" + q] = {"label": lab, "x": "angle from the stagnation point, degrees", "data": {"pinn": sort_xy(S["phi_deg"], S[q])}}
    for q, lab in CYL_LINEQ:
        lines["l:" + q] = {"label": "Stagnation line: " + lab, "x": "x / R (cylinder surface at −1)", "data": {"pinn": sort_xy(L["x"], L[q])}}
    for key, lab, R in refs:
        series[key] = lab
        if "fields" in R:
            maps[key] = {}
            for q, v in R["fields"].items():
                maps[key][q] = r4(np.where(inside, np.nan, v).T)
        for q, xy in R.get("surface", {}).items():
            lines["s:" + q]["data"][key] = xy
        for q, xy in R.get("line", {}).items():
            if "l:" + q in lines:
                lines["l:" + q]["data"][key] = xy
    for q in list(pin):
        maps["pinn"][q] = r4(np.where(inside, np.nan, pin[q]).T)
    quants = [{"id": q, "label": lab, "kind": "map"} for q, lab in CYL_MAPQ if q in maps["pinn"] and any(q in maps[k] for k in maps if k != "pinn")]
    quants += [{"id": k, "label": v["label"], "kind": "line"} for k, v in lines.items() if len(v["data"]) > 1]
    case = {"id": cid, "type": "cylinder", "grid": {"x": r4(x), "y": r4(y)}, "quantities": quants, "maps": maps,
            "lines": {k: v for k, v in lines.items() if len(v["data"]) > 1}, "series": series}
    Ff = np.load(fpath, allow_pickle=True)
    mk = np.array(Ff["inball"]).any(-1)
    cut = lambda a: [logg(np.where(mk, a[k], np.nan).T) for k in range(len(Ff["P"]))]
    fser = {"pinn": cut(np.array(Ff["N_g"]))}
    for key, fkey in [(k, R["f"]) for k, _, R in refs if "f" in R]:
        fser[key] = cut(np.array(Ff[fkey]))
    momkey = [R["f"] for _, _, R in refs if "f" in R][0].replace("_g", "_mom")
    case["f"] = {"P": r4(Ff["P"]), "names": PT8, "vx": r4(Ff["vx"]), "vy": r4(Ff["vy"]),
                 "bulk": r4(np.array(Ff[momkey])[:, 1:3]), **fser}
    case["quantities"].append({"id": "f", "label": "Distribution function at a point", "kind": "f"})
    case["fmap"] = "T"
    return case


# Boltzmann (VHS), Kn 0.25
run = os.path.join(C, "results/boltz/bz17p")
Pf = np.load(os.path.join(run, "fields_f.npz"))
X, Y = np.meshgrid(Pf["x"], Pf["y"], indexing="ij")
FS = np.load(os.path.join(C, "results/boltz/ref/fsm/runs/vhs_g1_N144/fields.npz"))
DS = np.load(os.path.join(C, "results/boltz/ref/dsmc/Kn0.25_dsmc.npz"))
SR = np.load(os.path.join(C, "results/boltz/ref/surf_refs.npz"))
fsm_f = on_grid_polar(FS, X, Y)
dsmc_f = on_grid_dsmc(DS, np.array(Pf["x"]), np.array(Pf["y"]))
o = np.argsort(FS["s_phi"])
jl = int(np.argmax(FS["thc"]))                      # polar column nearest the stagnation line (178.6 deg)
mfs = FS["active"][:, jl] > 0
fsm_line = {q: sort_xy(FS["xc"][:, jl][mfs], FS[{"rho": "n"}.get(q, q)][:, jl][mfs]) for q, _ in CYL_LINEQ}
row = (np.array(DS["y"]) < 0.014)                    # the two DSMC rows next to the axis
okc = (np.array(DS["cut"])[:, row] == 0).all(1) & (np.array(DS["x"]) < -1.0)
dsmc_line = {q: sort_xy(np.array(DS["x"])[okc][::4], np.array(DS[{"rho": "n"}.get(q, q)])[:, row].mean(1)[okc][::4]) for q, _ in CYL_LINEQ}
dsmc_surf = {q: [r4(a) for a in dsmc_binned(np.array(DS["s_phi"]), np.array(DS["s_" + q]))] for q in ("p", "tau", "q")}
ob = np.argsort(SR["bgk_s_phi"])
mb = SR["bgk_active"][:, -1] > 0
cases = [cyl_case("cyl_vhs_kn025", "vhs", "Boltzmann (VHS) PINN", run, os.path.join(run, "f_bz17p.npz"), [
    ("dsmc", "DSMC (VHS)", {"fields": dsmc_f, "surface": dsmc_surf, "line": dsmc_line}),
    ("fsm", "Deterministic Boltzmann (VHS): fast spectral method", {"fields": fsm_f, "f": "dvm_g",
        "surface": {q: sort_xy(FS["s_phi"], FS["s_" + q]) for q in ("p", "tau", "q")}, "line": fsm_line}),
    ("bgk", "BGK, same deterministic solver", {"f": "bgk_g", "surface": {q: sort_xy(SR["bgk_s_phi"], SR["bgk_s_" + q]) for q in ("p", "tau", "q")},
        "line": {q: sort_xy(SR["bgk_xc"][:, -1][mb], SR["bgk_" + rk][:, -1][mb]) for q, rk in (("rho", "n"), ("ux", "ux"), ("T", "T"))}}),
])]
for cid, op, plab, rdir, fpath, kdir, rlab, fkey in (
        ("cyl_shk_kn025", "shakhov", "Shakhov PINN", "shk0/results/runs/L7Bc", "shk0/results/fcmp/f_L7Bc.npz", "results/runs/k_shk_130",
         "Shakhov model: exact grid solution (deterministic)", "R_g"),
        ("cyl_bgk_kn025", "bgk", "BGK PINN", "results/runs/Lg3", "results/fcmp/f_Lg3.npz", "results/runs/k_bgk_130",
         "BGK model: exact grid solution (deterministic)", "dvm_g")):
    run = os.path.join(C, rdir)
    Pf = np.load(os.path.join(run, "fields_f.npz"))
    X, Y = np.meshgrid(Pf["x"], Pf["y"], indexing="ij")
    K = np.load(os.path.join(C, kdir, "fields.npz"))
    kf = on_grid_cart(np.array(K["x"]), np.array(K["y"]), fieldset(K, {}), X, Y)
    KS, KL = np.load(os.path.join(C, kdir, "surface.npz")), np.load(os.path.join(C, kdir, "stagnation_line.npz"))
    cases.append(cyl_case(cid, op, plab, run, os.path.join(C, fpath), [
        ("ref", rlab, {"fields": kf, "f": fkey, "surface": {q: sort_xy(KS["phi_deg"], KS[q]) for q in ("p", "tau", "q")},
                       "line": {q: sort_xy(KL["x"], KL[q]) for q, _ in CYL_LINEQ if q in KL.files}})]))
OPN = {"cyl_vhs_kn025": "Boltzmann (VHS, argon)", "cyl_shk_kn025": "Shakhov", "cyl_bgk_kn025": "BGK"}
for c in cases:
    dump(c["id"] + ".json", c)
    INDEX.append({"id": c["id"], "geo": "Cylinder", "mach": "10", "kn": "0.25", "op": OPN[c["id"]],
                  "refs": [k for k in c["series"] if k != "pinn"], "sort": (2, 0.25, ["cyl_vhs_kn025", "cyl_shk_kn025", "cyl_bgk_kn025"].index(c["id"]))})

# ------------------------------------------------------------------------------------------------ shocks
if A.shock:
    import shock_cases                                  # tools/shock_cases.py: reads the stored shock profiles
    for c, meta in shock_cases.build(A.shock, r4, logg, A.proj):
        if not c["quantities"]:
            print("skipped", c["id"], "(one series only)")
            continue
        dump(c["id"] + ".json", c)
        INDEX.append(meta)

# ------------------------------------------------------------------------------------------------ sphere
if A.sphere:
    import sphere_cases                                 # tools/sphere_cases.py: stored axisymmetric fields
    for c, meta in sphere_cases.build(A.sphere, r4):
        dump(c["id"] + ".json", c)
        INDEX.append(meta)

INDEX.sort(key=lambda e: e.pop("sort"))
dump("index.json", INDEX)
