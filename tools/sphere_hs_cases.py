"""Sphere cases of the Interactive Benchmark: full hard-sphere Boltzmann equation (fast spectral method) and Shakhov model against DSMC.

    python sphere_hs_cases.py ROOT OUT [--check] [--only 0.1|1|10|smodel] [--mach M]     build (or only check) cases
    python sphere_hs_cases.py ROOT OUT --index                                          rewrite the sphere entries of index.json

ROOT is Sphere_PINN_20261209. Case files written to OUT (docs/benchmark/data):
  sph_hs_d{01,1,10}_m{1,2,5,7,10}.json   deterministic solution and DSMC (no PINN)
  sph_shk_m{1,2,5,7,10}.json             Shakhov (S-model) PINN, deterministic S-model solution and DSMC, delta = 1
The cases can be built in parallel (one --only/--mach each); --index is run once at the end.

Solver output (boltz/bench_data/gsis/<run>/fields.npz, solver sph_gsis.py): polar cells, rows radius, columns angle from the front
stagnation point; n/n_inf, T/T_inf, velocities in (2kT_inf/m)^1/2, lengths in R, Fx_surf and Q_surf per unit wall area. Second order
in space; the solution on the finest grid is stored, and the coefficients C_D and C_Q are also extrapolated to zero cell size from
the two finest grids (error proportional to 1/N^2).  S-model runs r1_m<M>_96: same solver, option --raw (no positivity limit).
The networks were evaluated at the cells and wall elements of the S-model runs (boltz/bench_data/pinn_eval/m<M>).
The solution is averaged over the DSMC cells and both are then put on the plotting grid (step 0.05 R) in the same way.
"""
import json, os, sys, time
import numpy as np
from scipy.interpolate import LinearNDInterpolator, PchipInterpolator, RegularGridInterpolator as RGI
from scipy.spatial import Delaunay, cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sphere_cases as SC

ROOT, OUT = sys.argv[1], sys.argv[2]
opt = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
CHECK, ONLY, MSEL = "--check" in sys.argv, opt("--only"), opt("--mach")
XG, RG = SC.XG, SC.RG
H = XG[1] - XG[0]
X, Y = np.meshgrid(XG, RG, indexing="ij")
BODY = np.hypot(X, Y) < 1.0 - 1e-9
FSM = os.path.join(ROOT, "boltz", "bench_data", "gsis")
PE = os.path.join(ROOT, "boltz", "bench_data", "pinn_eval")
OLD = {"0.1": lambda m: os.path.join(ROOT, "from_unity", "Sphere_PINN_20261209", "dsmc", f"d01_ma{m}", "post"),      # runs of December 13, replaced one by one
       "1": lambda m: os.path.join(ROOT, "boltz", "bench_data", "dsmc_d1", "dsmc", f"ma{m}", "post"),
       "10": lambda m: os.path.join(ROOT, "boltz", "bench_data", "dsmc_d10", "dsmc", f"d10_ma{m}", "post")}


def dsmc_post(dl, m):
    p = os.path.join(ROOT, "boltz", "bench_data", "dsmc2", f"f{dl.replace('.', '')}_m{m}", "post")
    return p if os.path.exists(os.path.join(p, "summary.json")) else OLD[dl](m)


DS = {dl: (lambda m, dl=dl: dsmc_post(dl, m)) for dl in OLD}
RUNS = {"0.1": "g01_m{}_{}", "1": "g1_m{}_{}", "10": "g10_m{}_{}"}                       # run names: Mach number, cells in angle
GRIDS = (48, 64, 96)
SV = {("0.1", 1): (4.876, .4497), ("0.1", 2): (2.998, .2938), ("0.1", 5): (2.155, .2352), ("0.1", 10): (1.953, .2246),      # Sharipov & Volkov 2022,
      ("1", 1): (3.683, .2909), ("1", 2): (2.278, .1953), ("1", 5): (1.734, .1649), ("1", 10): (1.659, .1633),            # DSMC, hard spheres
      ("10", 1): (2.061, .09339), ("10", 2): (1.531, .07696), ("10", 5): (1.243, .07150), ("10", 10): (1.179, .07068)}
DSMC_NOTE = {}                                                                          # remarks on the DSMC reference: by delta or by (delta, Mach)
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
    return prepare(F)


def prepare(F):
    """Interpolators of a solution on the polar cells (Rn: radii of the cell faces)."""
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


def zero_h(fc, ff, nc, nf):
    """Second-order extrapolation to zero cell size from grids nc < nf."""
    return ff + (ff - fc) * nc ** 2 / (nf ** 2 - nc ** 2)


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
    e = (a["n_over_ninf"] <= 0) | (a["T_over_Tinf"] <= 0)                          # cells without molecules: zero density if they contain gas,
    g = (np.abs(a["x"]) < 0.065) & (a["r"] < 0.06) & (~e | (gas({"x": a["x"] / 0.01, "y": a["r"] / 0.01, "d": a["dx"] / 0.01}) > 0))      # R = 0.01 m
    a, e = {q: v[g] for q, v in a.items()}, e[g]
    if e.any():                                                                    # velocity and temperature of the nearest cell with molecules
        i = np.where(~e)[0][cKDTree(np.stack([a["x"], a["r"]], -1)[~e]).query(np.stack([a["x"], a["r"]], -1)[e])[1]]
        for q in ("T_over_Tinf", "ux", "ur", "ux_over_U"):
            a[q][e] = a[q][i]
        a["n_over_ninf"][e] = 0.0
    k = np.abs(a["ux_over_U"]) > 0.1
    U = float(np.median(a["ux"][k] / a["ux_over_U"][k]))
    return {"x": a["x"] / 0.01, "y": a["r"] / 0.01, "d": a["dx"] / 0.01, "rho": a["n_over_ninf"], "T": a["T_over_Tinf"],
            "ux": a["ux_over_U"] * Ma * G53, "uy": a["ur"] / U * Ma * G53}


def gas(C, m=16):
    """Gas part of the volume of the cells C (cells cut by the sphere hold few molecules and a noisy density)."""
    f = np.ones(C["x"].shape)
    k = np.where(np.hypot(np.maximum(np.abs(C["x"]) - C["d"] / 2, 0), np.maximum(C["y"] - C["d"] / 2, 0)) < 1)[0]
    d = (np.arange(m) + 0.5) / m - 0.5
    x, y = C["x"][k, None, None] + C["d"][k, None, None] * d[:, None], C["y"][k, None, None] + C["d"][k, None, None] * d
    f[k] = (y * (np.hypot(x, y) > 1)).sum((1, 2)) / (y * np.ones_like(x)).sum((1, 2))
    return f


class Grid:
    """Cells C to the plotting grid: volume (n) and mass (u, T) averages of the cells whose centre lies in a plotting box;
    linear interpolation between the cell centres where the cells are larger than the box. Used for both solutions."""

    def __init__(s, C):
        i, j = np.rint((C["x"] - XG[0]) / H).astype(int), np.rint(C["y"] / H).astype(int)
        s.m = (i >= 0) & (i < len(XG)) & (j >= 0) & (j < len(RG)) & (C["d"] <= H * 1.01)
        s.k, s.N = i[s.m] * len(RG) + j[s.m], X.size
        s.V = (C["y"] * C["d"] ** 2 * gas(C))[s.m]
        s.v = np.bincount(s.k, s.V, s.N)
        s.miss = (s.v <= 0) & ~BODY.ravel()
        s.e = C["y"] < 0.6                                                        # mirror images are needed near the axis only
        s.tri = Delaunay(np.stack([np.concatenate([C["x"], C["x"][s.e]]), np.concatenate([C["y"], -C["y"][s.e]])], -1))
        s.pts = np.stack([X.ravel()[s.miss], Y.ravel()[s.miss]], -1)

    def __call__(s, Z):
        n = np.bincount(s.k, s.V * Z["rho"][s.m], s.N)
        has = n > 0                                                               # a box in which DSMC saw no molecule stays blank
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


BLANK = "DSMC temperature and Mach number are left blank where the gas behind the sphere is nearly a vacuum (n < 0.005 n∞) and too few particles are sampled. "
thin = lambda D: bool((~np.isfinite(D["T"]) & ~BODY & (np.hypot(X, Y) < 3)).any())


def dsmc_maps(post, Ma):
    C = dsmc_cells(post, Ma)
    G = Grid(C)
    D = G(C)
    D["T"] = np.where(D["rho"] < 0.005, np.nan, D["T"])                          # too few particles for a temperature
    return mach(D), C, G


def dsmc_axis(post, amax=5.0, dmin=0.002, dmax=4.0, nbin=72):
    """DSMC along the front stagnation line: cells within amax degrees of the axis and wholly outside the sphere, averaged over shells of
    the distance from the wall (logarithmic spacing) with the cell volumes; the position of a point is the mean position of its cells."""
    a = table(os.path.join(post, "grid_fields_avg.csv"))
    x, r = a["x"] / 0.01, a["r"] / 0.01                                          # R = 0.01 m
    h, d = a["dx"] / 0.01, np.hypot(x, r)
    k = (x < 0) & (r <= np.tan(np.radians(amax)) * -x) & (np.hypot(np.minimum(x + h / 2, 0), np.maximum(r - h / 2, 0)) > 1.0) & (d < 1 + dmax) & (a["n_over_ninf"] > 0)
    v, m = (r * h ** 2)[k], a["n_over_ninf"][k]
    b = np.digitize(np.log(d[k] - 1.0), np.linspace(np.log(dmin), np.log(dmax), nbin + 1))
    s = lambda z: np.bincount(b, z, nbin + 2)
    V, N = s(v), s(v * m)
    q = V > 0
    o = {"x": -(s(v * d[k])[q] / V[q]), "n": N[q] / V[q], "u": s(v * m * a["ux_over_U"][k])[q] / N[q], "T": s(v * m * a["T_over_Tinf"][k])[q] / N[q]}
    j = np.argsort(o["x"])
    return {c: z[j] for c, z in o.items()}


def dsmc_lines(post, Ma):
    s = dsmc_axis(post)
    L = {"l:rho": [s["x"], s["n"]], "l:ux": [s["x"], s["u"] * Ma * G53], "l:T": [s["x"], s["T"]]}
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


def rear_excess(F, post):
    """Largest deterministic / DSMC density within 5° of the rear axis, in shells 0.5 to 6 R behind the sphere, in percent above 1."""
    a = table(os.path.join(post, "grid_fields_avg.csv"))
    x, r, h, n = a["x"] / 0.01, a["r"] / 0.01, a["dx"] / 0.01, a["n_over_ninf"]
    q, o = np.hypot(x, r), []
    for lo, hi in ((1.5, 2), (2, 3), (3, 4), (4, 5), (5, 7)):
        k = (x > 0) & (r < np.tan(np.radians(5)) * x) & (q > lo) & (q <= hi)
        z, w = at(F, x[k], r[k])["rho"], (r * h ** 2)[k]
        g = np.isfinite(z)
        o.append((w * z)[g].sum() / (w * n[k])[g].sum())
    return 100 * (max(o) - 1)


def effort(dl, M, g):
    """All iterations, minutes and S-model iterations from a uniform gas to the final solution (bench_data/run_times.csv; the runs were made in one or two stages)."""
    import csv
    with open(os.path.join(ROOT, "boltz", "bench_data", "run_times.csv"), encoding="utf-8") as f:
        v = [q for q in csv.DictReader(f) if q["method"] == "deterministic" and (q["delta"], int(q["Mach"]), int(q["cells_in_angle"])) == (dl, M, g)]
    return sum(int(q["iterations_or_steps"]) for q in v), sum(float(q["seconds"]) for q in v) / 60, sum(int(q["of_which_S_model"]) for q in v)


def on_axis(Z, D):
    """Sentence for the note if the largest differences of density, axial velocity and temperature all lie in the DSMC cells on the axis (3 % of the maximum or more)."""
    o, g = [], np.hypot(X, Y) > 1 + 1e-6                                                     # points and norm as on the page
    for q in ("rho", "ux", "T"):
        e = np.where(g, np.nan_to_num(np.abs(Z[q] - D[q])), 0) / np.nanmax(np.where(g & np.isfinite(Z[q]), np.abs(D[q]), np.nan))
        if RG[np.unravel_index(e.argmax(), e.shape)[1]] > 0.051:
            return ""
        o.append(100 * e.max())
    return (f"The largest pointwise differences in density, axial velocity and temperature (up to {np.ceil(max(o)):.0f} %) are in the DSMC cells on the axis, where the statistical scatter is largest. "
            if max(o) >= 3 else "")


def shock_tail(M, grids=GRIDS):
    """Bow shock at delta = 10 (Mach 5 to 10), 2, 3 and 4 R downstream of the centre: {x: [peak density of DSMC (6 nearest cells, smoothed along r), peak density of the solver
    on each grid, DSMC cell and radial cell of the last grid in local mean free paths]}."""
    a = table(os.path.join(DS["10"](M), "grid_fields_avg.csv"))
    g = a["n_over_ninf"] > 0
    x, r, h, n = a["x"][g] / 0.01, a["r"][g] / 0.01, a["dx"][g] / 0.01, a["n_over_ninf"][g]
    T, F, t, o = cKDTree(np.stack([x, r], -1)), [load(RUNS["10"].format(M, c)) for c in grids], np.linspace(1, 5, 2000), {}
    for q in (2.0, 3.0, 4.0):
        i = T.query(np.stack([np.full(2000, q), t], -1), k=6)[1]
        v = np.convolve(n[i].mean(1), np.ones(9) / 9, "same")
        v[:9] = v[-9:] = 0
        k = v.argmax()
        c = v[k] * 10 / 0.888                                                                # length in R -> length in local mean free paths
        o[q] = [v[k]] + [float(np.nanmax(at(f, np.full(2000, q), t)["rho"])) for f in F] + [h[i[k, 0]] * c, np.interp(np.hypot(q, t[k]), F[-1]["rc"], np.diff(F[-1]["Rn"])) * c]
    return o


def hs_case(dl, M):
    sol = [(g, F) for g, F in ((g, load(RUNS[dl].format(M, g))) for g in GRIDS) if F is not None and F["res"]["converged"]]
    if len(sol) < 2:
        print(f"delta {dl} Ma {M}: fewer than two grids finished, skipped")
        return
    (gc, Fc), (gf, Ff) = sol[-2:]
    post = DS[dl](M)
    D, C, G = dsmc_maps(post, M)
    Z = mach(G(cells(Ff, C)))
    L, idl, tot = dsmc_lines(post, M)
    xs = -Ff["rc"][::-1]
    xs = xs[xs >= -5.0]
    lb, wf = at(Ff, xs, 0 * xs), wall(Ff)
    lf = {"l:" + q: [xs, lb[q]] for q in ("rho", "ux", "T")}
    for q in wf:
        lf["s:" + q] = [np.degrees(np.asarray(Ff["theta"], float)), wf[q]]
    r, rc = Ff["res"], Fc["res"]
    cz = [zero_h(rc[k], r[k], gc, gf) for k in ("CD", "CQ")]
    if CHECK:
        iff = integ(np.asarray(Ff["theta"], float), wf)
        print(f"d {dl:>3} Ma {M:>2} grids {gc}/{gf} it {rc['it']}/{r['it']} | wall integrals {iff[0]:.4f} {iff[1]:.5f} (run {r['CD']:.4f} {r['CQ']:.5f})"
              f" zero-h {cz[0]:.4f} {cz[1]:.5f} DSMC {idl[0]:.4f} {idl[1]:.5f} (summary {tot[0]:.4f} {tot[1]:.5f}) published {SV.get((dl, M))}"
              f" | far u_x {Z['ux'][0, 60]:.4f} / {D['ux'][0, 60]:.4f} exact {M * G53:.4f}"
              f" | min n {np.nanmin(Z['rho']):.4f} T {np.nanmin(Z['T']):.2f}..{np.nanmax(Z['T']):.2f} DSMC max T {np.nanmax(D['T']):.2f} | {time.process_time():.0f} s")
        ln = []
        for k in L:
            xx, yy = lf[k]
            ref = np.interp(xx, np.asarray(L[k][0]), np.asarray(L[k][1]), left=np.nan, right=np.nan)
            ln.append(f"{k} {l2(yy, ref):.2f}")
        e = np.where(np.isfinite(Z["rho"] - D["rho"]), (Z["rho"] - D["rho"]) ** 2, 0.0)
        w = np.hypot(X, Y) < 1.05
        print("      L2 %: " + "  ".join(f"{q} {l2(Z[q], D[q]):6.2f}" for q in QS + ("M",)) + "   lines: " + "  ".join(ln)
              + f" | density error within 0.05 R of the wall {100 * e[w].sum() / e.sum():.0f} %, L2 without that ring {l2(np.where(w, np.nan, Z['rho']), D['rho']):.2f} %")
        return
    keys = ["l:rho", "l:ux", "l:T", "s:cx", "s:cq"]
    meta = lambda k: ({"label": SQ[k[2:]], "x": "angle from the front stagnation point, degrees"} if k[0] == "s" else
                      {"label": "Stagnation line: " + dict(SC.LQ)[k[2:]], "x": "x / R (sphere surface at −1)"})
    lines = {k: dict(meta(k), data={"dsmc": [r4(v) for v in L[k]], "fsm": [r4(v) for v in lf[k]]}) for k in keys}
    pub, ex = SV.get((dl, M)), rear_excess(Ff, post)
    tl = max(100 * (1 - w[1] / w[0]) for w in shock_tail(M, (gf,)).values()) if dl == "10" and M >= 5 else 0.0
    note = ("Hard-sphere gas, diffuse wall at the free-stream temperature. No PINN: the deterministic solution of the full Boltzmann equation is "
            f"compared with DSMC. Fast spectral collision operator with its own velocity cube in every cell, second-order finite volumes on {Ff['x'].shape[0]} × {gf} cells, "
            f"iterated with the general synthetic iterative scheme (GSIS; {effort(dl, M, gf)[0]} iterations from a uniform gas). "
            f"Drag and heat transfer coefficients C_D and C_Q: {r['CD']:.3f} and {r['CQ']:.4f} on this grid, {cz[0]:.3f} and {cz[1]:.4f} extrapolated to zero cell size, "
            f"{tot[0]:.3f} and {tot[1]:.4f} in our DSMC" + (f", {pub[0]:.3f} and {pub[1]:.4f} in the DSMC of Sharipov and Volkov (J. Fluid Mech. 942, A17, 2022)" if pub else "") + ". "
            + DSMC_NOTE.get((dl, M), DSMC_NOTE.get(dl, ""))
            + (f"Close to the rear axis, 0.5 to 6 R behind the sphere, the deterministic density is up to {np.ceil(ex):.0f} % above DSMC, because the finite-volume scheme smears the edge "
               "of the nearly empty region. " if ex >= 3 else "")
            + (f"In the tail of the bow shock, 2 to 4 R downstream of the centre, the cells of the solver are longer than the local mean free path; the peak density there is up to {np.ceil(tl):.0f} % "
               "below DSMC. " if tl >= 2.5 else "")
            + on_axis(Z, D) + "The deterministic solution is averaged over the DSMC cells before the two are compared. On the stagnation line the DSMC values are averages over the cells within 5° of the axis. "
            + (BLANK if thin(D) else "") + "Axisymmetric: the map is the meridian plane, r the distance from the axis (drawn as y). "
            "Velocities in √(kT∞/m).")
    c = {"id": f"sph_hs_d{dl.replace('.', '')}_m{M}", "type": "cylinder", "grid": {"x": r4(XG), "y": r4(RG)},
         "quantities": [{"id": q, "label": lab, "kind": "map"} for q, lab in SC.Q] + [{"id": k, "label": lines[k]["label"], "kind": "line"} for k in keys],
         "maps": {"dsmc": {q: r4(D[q].T) for q, _ in SC.Q}, "fsm": {q: r4(Z[q].T) for q, _ in SC.Q}}, "lines": lines,
         "series": {"dsmc": "DSMC (hard spheres)",
                    "fsm": f"Deterministic Boltzmann (hard spheres): fast spectral method with GSIS, {Ff['x'].shape[0]} × {gf} cells"},
         "note": note}
    dump(os.path.join(OUT, c["id"] + ".json"), c)
    print(f"behind the sphere +{ex:.1f} %, tail of the bow shock -{tl:.1f} %", end="  ")
    print(c["id"], gc, gf, os.path.getsize(os.path.join(OUT, c["id"] + ".json")) // 1024, "kB")


def smodel(M):
    F = load(f"r1_m{M}_96")
    p = os.path.join(PE, f"m{M}", "fields_at_dvm.npz")
    if F is None or not F["res"]["converged"] or not os.path.exists(p):
        print(f"S-model Ma {M}: not finished, skipped")
        return
    P = {k: v for k, v in np.load(p).items() if k in ("x", "r", "n", "ux", "ur", "T")}
    P = prepare(dict(P, Rn=F["Rn"][:P["x"].shape[0] + 1]))
    post = DS["1"](M)
    D, C, G = dsmc_maps(post, M)
    maps = {"pinn": mach(G(cells(P, C))), "dsmc": D, "dvm": mach(G(cells(F, C)))}
    ld, _, tot = dsmc_lines(post, M)
    w, U = np.load(os.path.join(PE, f"m{M}", "surface.npz")), M * np.sqrt(5 / 6)
    co = json.load(open(os.path.join(PE, f"m{M}", "summary.json")))
    ln = {"dsmc": ld}
    for k, S, c in (("pinn", P, {"cx": w["Fx"] / (0.5 * U ** 2), "cq": w["Q"] / U ** 3}), ("dvm", F, wall(F))):
        xs = -S["rc"][::-1]
        xs = xs[xs >= -5.0]
        v = at(S, xs, 0 * xs)
        ln[k] = {"l:" + q: [xs, v[q]] for q, _ in SC.LQ}
        ln[k].update({"s:" + q: [np.degrees(np.asarray(F["theta"], float)), c[q]] for q in SQ})
    if CHECK:
        print(f"S-model Ma {M}: L2 %  " + " | ".join(f"{t} " + "  ".join(f"{q} {l2(maps[a][q], maps[b][q]):.2f}" for q, _ in SC.Q)
                                                     for t, a, b in (("PINN-S-model", "pinn", "dvm"), ("PINN-DSMC", "pinn", "dsmc"), ("S-model-DSMC", "dvm", "dsmc")))
              + f" | C_D C_Q PINN {co['CD_nth96']:.4f} {co['CQ_nth96']:.5f} S-model {F['res']['CD']:.4f} {F['res']['CQ']:.5f} DSMC {tot[0]:.4f} {tot[1]:.5f}"
              + " | wall PINN-S-model " + "  ".join(f"{q} {l2(ln['pinn']['s:' + q][1], ln['dvm']['s:' + q][1]):.2f}" for q in SQ))
        return
    lines = {}
    for q, lab in SC.LQ:
        lines["l:" + q] = {"label": "Stagnation line: " + lab, "x": "x / R (sphere surface at −1)"}
    for q in SQ:
        lines["s:" + q] = {"label": SQ[q], "x": "angle from the front stagnation point, degrees"}
    for k in lines:
        lines[k]["data"] = {s: [r4(v) for v in ln[s][k]] for s in ln}
    note = ("DSMC is for hard spheres, the PINN and the deterministic solution for the Shakhov model, so most of the difference from DSMC is the collision model. "
            f"Drag and heat transfer coefficients C_D and C_Q: {co['CD_nth96']:.3f} and {co['CQ_nth96']:.4f} (PINN), {F['res']['CD']:.3f} and {F['res']['CQ']:.4f} (deterministic Shakhov), "
            f"{tot[0]:.3f} and {tot[1]:.4f} (DSMC). The fields are averaged over the DSMC cells before they are compared. On the stagnation line the DSMC values are averages over the cells within 5° of the axis. "
            + on_axis(maps["dvm"], D) + (BLANK if thin(D) else "") + "Axisymmetric: the map is the meridian plane, r the distance from the axis (drawn as y). Velocities in √(kT∞/m).")
    c = {"id": f"sph_shk_m{M}", "type": "cylinder", "grid": {"x": r4(XG), "y": r4(RG)},
         "quantities": [{"id": q, "label": lab, "kind": "map"} for q, lab in SC.Q] + [{"id": k, "label": v["label"], "kind": "line"} for k, v in lines.items()],
         "maps": {k: {q: r4(v[q].T) for q, _ in SC.Q} for k, v in maps.items()}, "lines": lines,
         "series": {"pinn": "Shakhov (S-model) PINN", "dsmc": "DSMC (hard spheres)",
                    "dvm": f"Deterministic Shakhov: discrete velocities, second-order finite volumes ({F['x'].shape[0]} × 96 cells)"}, "note": note}
    dump(os.path.join(OUT, c["id"] + ".json"), c)
    print(c["id"], os.path.getsize(os.path.join(OUT, c["id"] + ".json")) // 1024, "kB")


def index():
    P = os.path.join(OUT, "index.json")
    I = json.load(open(P, encoding="utf-8"))
    at = next((k for k, m in enumerate(I) if m["id"].startswith("sph_")), len(I))      # keep the place of the spheres in the menu
    rest = [m for m in I[at:] if not m["id"].startswith("sph_")]
    I = I[:at]
    for M in MACH:
        if os.path.exists(os.path.join(OUT, f"sph_shk_m{M}.json")):
            I.append({"id": f"sph_shk_m{M}", "geo": "Sphere", "mach": str(M), "kn": KN["1"], "op": "Shakhov (S-model)", "refs": ["dsmc", "dvm"]})
    for dl in KN:
        for M in MACH:
            i = f"sph_hs_d{dl.replace('.', '')}_m{M}"
            if os.path.exists(os.path.join(OUT, i + ".json")):
                I.append({"id": i, "geo": "Sphere", "mach": str(M), "kn": KN[dl], "op": "Hard-sphere Boltzmann", "refs": ["dsmc", "fsm"], "detonly": True})
    I += rest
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
        for M in MACH:
            if MSEL in (None, str(M)):
                smodel(M)
