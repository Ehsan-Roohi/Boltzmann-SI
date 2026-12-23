"""Sphere, full hard-sphere Boltzmann equation (fast spectral method) against hard-sphere DSMC, for the Interactive Benchmark.

    python sphere_hs_cases.py ROOT OUT [--check] [--only 0.1|1|10|smodel] [--mach M]     build (or only check) cases
    python sphere_hs_cases.py ROOT OUT --index                                          rewrite the sphere entries of index.json

ROOT is Sphere_PINN_20261209. Case files written to OUT (docs/benchmark/data):
  sph_hs_d{01,1,10}_m{1,2,5,7,10}.json   deterministic solution and DSMC (no PINN)
  sph_shk_m7.json                        Shakhov (S-model) PINN, S-model DVM and DSMC at Mach 7, delta = 1
  sph_shk_m1.json, sph_shk_m2.json       get the DSMC reference they did not have
The cases can be built in parallel (one --only/--mach each); --index is run once at the end.

Solver output (boltz/bench_data/fsm/<run>/fields.npz): polar cells, rows radius, columns angle from the front stagnation point;
n/n_inf, T/T_inf, velocities in (2kT_inf/m)^1/2, lengths in R, Fx_surf and Q_surf per unit wall area. The scheme is first order in
space, so every quantity is extrapolated to zero cell size from the two finest grids (error proportional to 1/N), as was done for
the S-model on the Sphere page; wall loads and stagnation line are also stored as computed on the finest grid.
The solution is averaged over the DSMC cells and both are then put on the plotting grid (step 0.05 R) in the same way.
Runs q0.1_*, q1_*, d10q_*: velocity transfers that keep mass, momentum, energy, stress and heat flux. Runs p_* (delta 0.1) and
d1_* (delta 1): first version of the transfers, used only while the new runs are not finished.
"""
import json, os, sys, time
import numpy as np
from scipy.interpolate import LinearNDInterpolator, PchipInterpolator, RegularGridInterpolator as RGI
from scipy.spatial import Delaunay
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sphere_cases as SC

ROOT, OUT = sys.argv[1], sys.argv[2]
opt = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
CHECK, ONLY, MSEL = "--check" in sys.argv, opt("--only"), opt("--mach")
XG, RG = SC.XG, SC.RG
H = XG[1] - XG[0]
X, Y = np.meshgrid(XG, RG, indexing="ij")
BODY = np.hypot(X, Y) < 1.0 - 1e-9
FSM = os.path.join(ROOT, "boltz", "bench_data", "fsm")
D1 = os.path.join(ROOT, "boltz", "bench_data", "dsmc_d1")
DS = {"0.1": lambda m: os.path.join(ROOT, "from_unity", "Sphere_PINN_20261209", "dsmc", f"d01_ma{m}", "post"),
      "1": lambda m: os.path.join(D1, "dsmc", f"ma{m}", "post"),
      "10": lambda m: os.path.join(ROOT, "boltz", "bench_data", "dsmc_d10", "dsmc", f"d10_ma{m}", "post")}
RUNS = {"0.1": [("q0.1_m{}_g{}", (64, 96, 144), True), ("p_m{}_g{}", (48, 72, 96), False)],
        "1": [("q1_m{}_g{}", (64, 96, 144), True), ("d1_m{}_g{}", (48, 72, 96), False)],
        "10": [("d10q_m{}_g{}", (64, 96, 144), True)]}
KN = {"0.1": "δ = 0.1 (Kn ≈ 9)", "1": "δ = 1 (Kn ≈ 0.9)", "10": "δ = 10 (Kn ≈ 0.09)"}
MACH = (1, 2, 5, 7, 10)
SQ = {"cx": "Wall: axial force per unit area f_x/(½ρ∞U∞²)", "cq": "Wall: heat flux q/(ρ∞U∞³)"}
QS = ("rho", "ux", "uy", "T")
S2, G53 = np.sqrt(2.0), np.sqrt(5 / 3)


def r4(a):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


def dump(path, c):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(c, fh, ensure_ascii=False, separators=(",", ":"))


# ---------------- deterministic solution ----------------
def load(run):
    p = os.path.join(FSM, run)
    if not os.path.exists(os.path.join(p, "fields.npz")):
        return None
    F = dict(np.load(os.path.join(p, "fields.npz")))
    F["res"] = json.load(open(os.path.join(p, "result.json")))
    Rn, n = np.asarray(F["Rn"], float), F["x"].shape[0]
    rc = np.hypot(F["x"][:, 0], F["r"][:, 0])
    xi = PchipInterpolator(Rn, np.arange(n + 1.0))(rc)                 # the mesh is a smooth map of the cell index
    xf = np.linspace(0, n, 8 * n + 1)
    th = np.arctan2(F["r"][0, :], -F["x"][0, :])
    F["fun"] = {}
    for q, k in (("rho", "n"), ("ux", "ux"), ("uy", "ur"), ("T", "T")):
        v = np.asarray(F[k], float)
        v = np.log(v) if q in ("rho", "T") else v * S2
        w = v[:1] + (v[:1] - v[1:2]) * xi[0] / (xi[1] - xi[0])           # first half cell: linear in the index
        o = v[-1:] + (v[-1:] - v[-2:-1]) * (n - xi[-1]) / (xi[-1] - xi[-2])
        v = PchipInterpolator(np.concatenate([[0.0], xi, [n]]), np.concatenate([w, v, o]), axis=0)(xf)
        z = 0.0 if q == "uy" else 1.0                                  # symmetry axis: u_r = 0, the others even
        v = np.concatenate([z * v[:, :1], v, z * v[:, -1:]], 1)
        F["fun"][q] = RGI((PchipInterpolator(np.arange(n + 1.0), Rn)(xf), np.concatenate([[0.0], th, [np.pi]])), v, bounds_error=False, fill_value=None)
    F["rmax"], F["rc"] = Rn[-1], rc
    return F


def at(F, x, y):
    rr, tt = np.hypot(x, y), np.arctan2(y, -x)
    ok = (rr >= 1.0 - 1e-9) & (rr <= F["rmax"])
    p = np.stack([np.clip(rr, 1.0, F["rmax"]), tt], -1)
    Z = {q: np.where(ok, f(p), np.nan) for q, f in F["fun"].items()}
    Z["rho"], Z["T"] = np.exp(Z["rho"]), np.exp(Z["T"])
    return Z


def cells(F, C, m=4):
    """The solution averaged over the gas part of the DSMC cells C (n over volume, u and T over mass)."""
    d = ((np.arange(m) + 0.5) / m - 0.5)
    S, V = {q: np.zeros(C["x"].shape) for q in QS}, np.zeros(C["x"].shape)
    for a in d:
        for b in d:
            y = np.abs(C["y"] + b * C["d"])
            Z = at(F, C["x"] + a * C["d"], y)
            g = np.isfinite(Z["rho"])
            w = np.where(g, y, 0.0)
            V += w
            n = np.where(g, Z["rho"], 0.0) * w
            S["rho"] += n
            for q in ("ux", "uy", "T"):
                S[q] += n * np.where(g, Z[q], 0.0)
    e = V <= 0                                                                    # cell centre and corners inside the body: value at the wall
    if e.any():
        r = np.hypot(C["x"][e], C["y"][e])
        Z = at(F, C["x"][e] / r, C["y"][e] / r)
        near = r < 1.5
        for q in QS:
            S[q][e] = np.where(near, Z[q] * (1.0 if q == "rho" else Z["rho"]), np.nan)
        V[e] = 1.0
    out = {q: S[q] / S["rho"] for q in ("ux", "uy", "T")}
    out["rho"] = S["rho"] / V
    return out


def mach(Z):
    Z["M"] = np.sqrt(Z["ux"] ** 2 + Z["uy"] ** 2) / np.sqrt(5 / 3 * Z["T"])
    return Z


def zero_h(fc, ff, nc, nf, positive=False):
    """First-order extrapolation to zero cell size from grids nc < nf. For n and T it is done on the logarithm (equal to first
    order), which keeps them positive in the near-vacuum behind the sphere."""
    k = nc / (nf - nc)
    return ff * (ff / fc) ** k if positive else ff + (ff - fc) * k


def wall(F):
    U = F["res"]["ma"] * np.sqrt(5 / 6)
    return {"cx": np.asarray(F["Fx_surf"], float) / (0.5 * U ** 2), "cq": np.asarray(F["Q_surf"], float) / U ** 3}


def integ(th, c):
    """C_D = 2 int c_x sin dth, C_Q = int c_q sin dth on uniform angle cells."""
    d = th[1] - th[0]
    w = np.cos(th - d / 2) - np.cos(th + d / 2)
    return 2 * float((c["cx"] * w).sum()), float((c["cq"] * w).sum())


# ---------------- DSMC ----------------
def table(path):
    with open(path) as fh:
        head = fh.readline().strip().split(",")
    return dict(zip(head, np.loadtxt(path, delimiter=",", skiprows=1, unpack=True)))


def dsmc_cells(post, Ma):
    a = table(os.path.join(post, "grid_fields_avg.csv"))
    g = (a["n_over_ninf"] > 0) & (a["T_over_Tinf"] > 0) & (np.abs(a["x"]) < 0.065) & (a["r"] < 0.06)      # R = 0.01 m
    a = {q: v[g] for q, v in a.items()}
    k = np.abs(a["ux_over_U"]) > 0.1
    U = float(np.median(a["ux"][k] / a["ux_over_U"][k]))
    return {"x": a["x"] / 0.01, "y": a["r"] / 0.01, "d": a["dx"] / 0.01, "rho": a["n_over_ninf"], "T": a["T_over_Tinf"],
            "ux": a["ux_over_U"] * Ma * G53, "uy": a["ur"] / U * Ma * G53}


class Grid:
    """Cells C to the plotting grid: volume (n) and mass (u, T) averages of the cells whose centre lies in a plotting box;
    linear interpolation between the cell centres where the cells are larger than the box. Used for both solutions."""

    def __init__(s, C):
        i, j = np.rint((C["x"] - XG[0]) / H).astype(int), np.rint(C["y"] / H).astype(int)
        s.m = (i >= 0) & (i < len(XG)) & (j >= 0) & (j < len(RG)) & (C["d"] <= H * 1.01)
        s.k, s.N = i[s.m] * len(RG) + j[s.m], X.size
        s.V = (C["y"] * C["d"] ** 2)[s.m]
        s.v = np.bincount(s.k, s.V, s.N)
        s.miss = (s.v <= 0) & ~BODY.ravel()
        s.e = C["y"] < 0.6                                                        # mirror images are needed near the axis only
        s.tri = Delaunay(np.stack([np.concatenate([C["x"], C["x"][s.e]]), np.concatenate([C["y"], -C["y"][s.e]])], -1))
        s.pts = np.stack([X.ravel()[s.miss], Y.ravel()[s.miss]], -1)

    def __call__(s, Z):
        has = s.v > 0
        n = np.bincount(s.k, s.V * Z["rho"][s.m], s.N)
        val = np.stack([np.concatenate([Z[q], (-1.0 if q == "uy" else 1.0) * Z[q][s.e]]) for q in QS], -1)
        w = LinearNDInterpolator(s.tri, val)(s.pts)
        out = {}
        for c, q in enumerate(QS):
            o = np.full(s.N, np.nan)
            o[has] = n[has] / s.v[has] if q == "rho" else np.bincount(s.k, s.V * Z["rho"][s.m] * Z[q][s.m], s.N)[has] / n[has]
            o[s.miss] = w[:, c]
            out[q] = np.where(BODY, np.nan, o.reshape(X.shape))
        out["uy"][:, 0] = np.where(np.isfinite(out["uy"][:, 0]), 0.0, np.nan)
        return out


def dsmc_maps(post, Ma):
    C = dsmc_cells(post, Ma)
    G = Grid(C)
    D = G(C)
    D["T"] = np.where(D["rho"] < 0.005, np.nan, D["T"])                          # too few particles for a temperature
    return mach(D), C, G


def dsmc_lines(post, Ma):
    s = table(os.path.join(post, "stagnation_line.csv"))
    k = (s["x_over_R"] >= -5.0) & (s["x_over_R"] <= -1.0) & (s["n_over_ninf"] > 0)
    o = np.argsort(s["x_over_R"][k])
    s = {q: v[k][o] for q, v in s.items()}
    L = {"l:rho": [s["x_over_R"], s["n_over_ninf"]], "l:ux": [s["x_over_R"], s["ux_over_U"] * Ma * G53], "l:T": [s["x_over_R"], s["T_over_Tinf"]]}
    w = table(os.path.join(post, "surface_distribution.csv"))
    th = np.radians(w["theta_deg_from_front"])
    d = th[1] - th[0]
    area = 2 * np.pi * 1e-4 * (np.cos(th - d / 2) - np.cos(th + d / 2))          # R = 0.01 m
    k = np.abs(w["p_over_rhoU2half"]) > 1e-3
    pd = float(np.median(w["p_Pa"][k] / w["p_over_rhoU2half"][k]))              # dynamic pressure
    c = {"cx": w["fx_elem_N"] / area / pd, "cq": w["q_over_rhoU3"].copy()}
    tot = json.load(open(os.path.join(post, "summary.json")))
    if abs(integ(th, c)[1] / tot["CQ"]["mean"] - 2) < 0.02:                       # q was divided by rho U^3 / 2
        c["cq"] /= 2
    n, sw = len(th) // 4, np.sin(th)                                             # 4 elements together for less scatter
    av = lambda z: (z * sw).reshape(n, 4).sum(1) / sw.reshape(n, 4).sum(1)
    for q in c:
        L["s:" + q] = [np.degrees(th.reshape(n, 4).mean(1)), av(c[q])]
    return L, integ(th, c), (tot["CD"]["mean"], tot["CQ"]["mean"])


def l2(a, b):
    k = np.isfinite(a) & np.isfinite(b)
    return 100 * np.sqrt(((a - b)[k] ** 2).sum() / (b[k] ** 2).sum())


def hs_case(dl, M):
    for pat, grids, new in RUNS[dl]:
        sol = [(g, F) for g, F in ((g, load(pat.format(M, g))) for g in grids) if F is not None]
        if len(sol) > 1:
            break
    else:
        print(f"delta {dl} Ma {M}: fewer than two grids finished, skipped")
        return
    (gc, Fc), (gf, Ff) = sol[-2:]
    post = DS[dl](M)
    D, C, G = dsmc_maps(post, M)
    a, b = G(cells(Fc, C)), G(cells(Ff, C))
    Z = mach({q: zero_h(a[q], b[q], gc, gf, q in ("rho", "T")) for q in QS})
    L, idl, tot = dsmc_lines(post, M)
    xs = -Ff["rc"][::-1]
    xs = xs[xs >= -5.0]
    la, lb = at(Fc, xs, 0 * xs), at(Ff, xs, 0 * xs)
    th = np.asarray(Ff["theta"], float)
    wf, wc = wall(Ff), wall(Fc)
    wz = {q: zero_h(PchipInterpolator(np.asarray(Fc["theta"], float), wc[q], extrapolate=True)(th), wf[q], gc, gf) for q in wf}
    far = xs <= -1.0 - (Fc["Rn"][2] - 1.0)                                      # the extrapolation needs a few cells from the wall
    lz = {"l:" + q: [xs[far], zero_h(la[q], lb[q], gc, gf, q != "ux")[far]] for q in ("rho", "ux", "T")}
    lg = {"l:" + q: [xs, lb[q]] for q in ("rho", "ux", "T")}
    for q in wf:
        lz["s:" + q], lg["s:" + q] = [np.degrees(th), wz[q]], [np.degrees(th), wf[q]]
    r = Ff["res"]
    iff, izz = integ(th, wf), integ(th, wz)
    if CHECK:
        Zf = mach(dict(b))
        print(f"d {dl:>3} Ma {M:>2} grids {gc}/{gf} {'mom9' if new else 'old'} it {Fc['res']['it']}/{r['it']} | wall integrals fine {iff[0]:.4f} {iff[1]:.4f} (run {r['CD']:.4f} {r['CQ']:.4f})"
              f" zero-h {izz[0]:.4f} {izz[1]:.4f} DSMC {idl[0]:.4f} {idl[1]:.4f} (summary {tot[0]:.4f} {tot[1]:.4f})"
              f" | far u_x {Z['ux'][0, 60]:.4f} / {D['ux'][0, 60]:.4f} exact {M * G53:.4f}"
              f" | min n {np.nanmin(Z['rho']):.4f} T {np.nanmin(Z['T']):.2f}..{np.nanmax(Z['T']):.2f} DSMC max T {np.nanmax(D['T']):.2f} | {time.process_time():.0f} s")
        for nm, S in (("fine  ", Zf), ("zero-h", Z)):
            lin = lg if nm[0] == "f" else lz
            ln = []
            for k in L:
                xx, yy = lin[k]
                ref = np.interp(xx, np.asarray(L[k][0]), np.asarray(L[k][1]), left=np.nan, right=np.nan)
                ln.append(f"{k} {l2(yy, ref):.2f}")
            if nm[0] == "z":
                e = np.where(np.isfinite(Z["rho"] - D["rho"]), (Z["rho"] - D["rho"]) ** 2, 0.0)
                w = np.hypot(X, Y) < 1.05
                print(f"      share of the density error within 0.05 R of the wall {100 * e[w].sum() / e.sum():.0f} %; without that ring L2 {l2(np.where(w, np.nan, Z['rho']), D['rho']):.2f} %")
            print(f"      L2 % {nm}: " + "  ".join(f"{q} {l2(S[q], D[q]):6.2f}" for q in QS + ("M",)) + "   lines: " + "  ".join(ln))
        return
    keys = ["l:rho", "l:ux", "l:T", "s:cx", "s:cq"]
    meta = lambda k: ({"label": SQ[k[2:]], "x": "angle from the front stagnation point, degrees"} if k[0] == "s" else
                      {"label": "Stagnation line: " + dict(SC.LQ)[k[2:]], "x": "x / R (sphere surface at −1)"})
    lines = {k: dict(meta(k), data={"dsmc": [r4(v) for v in L[k]], "fsm": [r4(v) for v in lz[k]], "fsmg": [r4(v) for v in lg[k]]}) for k in keys}
    note = ("Hard-sphere gas, diffuse wall at the free-stream temperature. No PINN: the deterministic solution of the full Boltzmann equation is "
            "compared with DSMC. The transport scheme is first order in space; the solution shown is extrapolated to zero cell size from the "
            f"{gc}² and {gf}² grids, and the wall and stagnation-line profiles are also given as computed on {gf}² cells. "
            f"Drag and heat transfer coefficients C_D and C_Q: {izz[0]:.3f} and {izz[1]:.4f} extrapolated in the same way, {r['CD']:.3f} and {r['CQ']:.4f} "
            f"on {gf}² cells, {tot[0]:.3f} and {tot[1]:.4f} in DSMC. "
            + ("" if new else "These runs used the first version of the transfers between the velocity grids, which relaxes the heat flux too slowly. ")
            + ("In the DSMC, 12–14 % of the cells are larger than the local mean free path. " if dl == "10" else "")
            + "The deterministic solution is averaged over the DSMC cells before the two are compared. DSMC temperature and Mach number are left blank in the near-vacuum cells "
            "behind the sphere (n < 0.005 n∞). Axisymmetric: the map is the meridian plane, r the distance from the axis (drawn as y). "
            "Velocities in √(kT∞/m).")
    c = {"id": f"sph_hs_d{dl.replace('.', '')}_m{M}", "type": "cylinder", "grid": {"x": r4(XG), "y": r4(RG)},
         "quantities": [{"id": q, "label": lab, "kind": "map"} for q, lab in SC.Q] + [{"id": k, "label": lines[k]["label"], "kind": "line"} for k in keys],
         "maps": {"dsmc": {q: r4(D[q].T) for q, _ in SC.Q}, "fsm": {q: r4(Z[q].T) for q, _ in SC.Q}}, "lines": lines,
         "series": {"dsmc": "DSMC (hard spheres)",
                    "fsm": f"Deterministic Boltzmann (hard spheres): fast spectral method, extrapolated to zero cell size ({gc}² and {gf}² cells)",
                    "fsmg": f"Deterministic Boltzmann (hard spheres): fast spectral method, as computed on {gf}² cells (profiles only)"},
         "note": note}
    dump(os.path.join(OUT, c["id"] + ".json"), c)
    print(c["id"], "new" if new else "old", gc, gf, os.path.getsize(os.path.join(OUT, c["id"] + ".json")) // 1024, "kB")


def smodel(M):
    D = dsmc_maps(DS["1"](M), M)[0]
    L, _, _ = dsmc_lines(DS["1"](M), M)
    note = json.load(open(os.path.join(OUT, "sph_shk_m5.json"), encoding="utf-8"))["note"]          # same remarks for all S-model cases
    f = os.path.join(OUT, f"sph_shk_m{M}.json")
    if M == 7:
        Pn = np.load(os.path.join(D1, "pinn_eval", "runs", "m7c", "fields_at_dvm.npz"))
        Dv = np.load(os.path.join(D1, "runs", "h_ma7_s96", "fields.npz"))
        maps = {"pinn": SC.on_cart(Pn), "dsmc": D, "dvm": SC.on_cart(Dv)}
        sl = {"pinn": SC.stag(Pn), "dsmc": {q: L["l:" + q] for q, _ in SC.LQ}, "dvm": SC.stag(Dv)}
        lines = {"l:" + q: {"label": "Stagnation line: " + lab, "x": "x / R (sphere surface at −1)",
                            "data": {k: [r4(v[q][0]), r4(v[q][1])] for k, v in sl.items()}} for q, lab in SC.LQ}
        c = {"id": "sph_shk_m7", "type": "cylinder", "grid": {"x": r4(XG), "y": r4(RG)},
             "quantities": [{"id": q, "label": lab, "kind": "map"} for q, lab in SC.Q] + [{"id": k, "label": v["label"], "kind": "line"} for k, v in lines.items()],
             "maps": {k: {q: r4(v[q].T) for q, _ in SC.Q} for k, v in maps.items()}, "lines": lines,
             "series": {"pinn": "Shakhov (S-model) PINN", "dsmc": "DSMC (hard spheres)",
                        "dvm": "Deterministic Shakhov: discrete velocity method (96 × 96 cells)"}, "note": note}
    else:
        c = json.load(open(f, encoding="utf-8"))
        c["series"] = {"pinn": c["series"]["pinn"], "dsmc": "DSMC (hard spheres)", "dvm": c["series"]["dvm"]}
        c["maps"]["dsmc"] = {q: r4(D[q].T) for q, _ in SC.Q}
        for q, _ in SC.LQ:
            c["lines"]["l:" + q]["data"]["dsmc"] = [r4(v) for v in L["l:" + q]]
        c["note"] = note
    if CHECK:
        A = {k: {q: np.array(c["maps"][k][q], float).T for q, _ in SC.Q} for k in ("pinn", "dvm")}
        print(f"S-model Ma {M}: L2 %  PINN-DVM", "  ".join(f"{q} {l2(A['pinn'][q], A['dvm'][q]):.2f}" for q, _ in SC.Q),
              "| PINN-DSMC", "  ".join(f"{q} {l2(A['pinn'][q], D[q]):.2f}" for q, _ in SC.Q),
              "| DVM-DSMC", "  ".join(f"{q} {l2(A['dvm'][q], D[q]):.2f}" for q, _ in SC.Q))
        return
    dump(f, c)
    print(c["id"], "with DSMC", os.path.getsize(f) // 1024, "kB")


def index():
    P = os.path.join(OUT, "index.json")
    I = json.load(open(P, encoding="utf-8"))
    I = [m for m in I if not m["id"].startswith("sph_")]
    for M in MACH:
        if os.path.exists(os.path.join(OUT, f"sph_shk_m{M}.json")):
            I.append({"id": f"sph_shk_m{M}", "geo": "Sphere", "mach": str(M), "kn": KN["1"], "op": "Shakhov (S-model)", "refs": ["dsmc", "dvm"]})
    for dl in KN:
        for M in MACH:
            i = f"sph_hs_d{dl.replace('.', '')}_m{M}"
            if os.path.exists(os.path.join(OUT, i + ".json")):
                I.append({"id": i, "geo": "Sphere", "mach": str(M), "kn": KN[dl], "op": "Hard-sphere Boltzmann", "refs": ["dsmc", "fsm", "fsmg"], "detonly": True})
    dump(P, I)
    print("cases", len(I), "of which spheres", sum(m["geo"] == "Sphere" for m in I))


if "--index" in sys.argv:
    index()
else:
    for dl in KN:
        for M in MACH:
            if ONLY in (None, dl) and MSEL in (None, str(M)):
                hs_case(dl, M)
    if ONLY in (None, "smodel"):
        for M in (1, 2, 7):
            if MSEL in (None, str(M)):
                smodel(M)
