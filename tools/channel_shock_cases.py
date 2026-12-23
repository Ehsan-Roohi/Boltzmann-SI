"""Interactive Benchmark: thermal creep channel, nitrogen shock with rotational levels, argon shock (deterministic solution and DSMC, no PINN).

    python channel_shock_cases.py PROJECTS SITE N2_RUNS ARGON_RUNS [--check]

PROJECTS is the folder with the project folders, SITE the docs folder of this repository, N2_RUNS and ARGON_RUNS the folders with
our runs of the conservative projection method for nitrogen and argon. Writes to SITE/benchmark/data:
  chan_creep_diffuse.json, chan_creep_specular.json   from SITE/thermal-creep/data (cases D5 and S3; see the README there)
  shk_n2lev_m7.json   nitrogen, 60 rotational levels: N2_RUNS/analysis/sM7_snaps against the DSMC with the same collision
                      kernel (N2_Rotational_Shock_JFMRapids_20261125/rykov), normalised as in the figure of the Deterministic page
  shk_ar_m5.json      argon, VHS omega 0.81: ARGON_RUNS/AR_vhs_M5 against ARGON_RUNS/dsmc/vhsAr_M5
and their entries in index.json. --check prints the numbers to compare with the published ones and writes nothing.
"""
import json, os, sys
import numpy as np
from scipy.interpolate import RegularGridInterpolator as RGI
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shock_cases as SH

PRJ, SITE, N2RUNS, ARGON = sys.argv[1:5]
OUT = os.path.join(SITE, "benchmark", "data")
CHECK = "--check" in sys.argv
I = json.load(open(os.path.join(OUT, "index.json"), encoding="utf-8"))
i = lambda s: "<i>" + s + "</i>"
NOPAR = "not a parameter (shock structure)"


def r4(a, n=4):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r, n) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.{n}g}") for v in a]


def put(case, entry):
    if CHECK:
        return
    p = os.path.join(OUT, case["id"] + ".json")
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(case, fh, ensure_ascii=False, separators=(",", ":"))
    entry = dict(entry, id=case["id"], detonly=True)
    at = [k for k, m in enumerate(I) if m["id"] == case["id"]]
    if at:
        I[at[0]] = entry
    else:                                                            # after the last case of the same geometry
        same = [k for k, m in enumerate(I) if m["geo"] == entry["geo"]]
        I.insert(same[-1] + 1 if same else len(I), entry)
    print(case["id"], os.path.getsize(p) // 1024, "kB")


def l2(a, b):
    return 100 * np.sqrt(((a - b) ** 2).sum() / (b ** 2).sum())


# ---------------- thermal creep, Kn = 10, L/h = 5 ----------------
V0, T1, P1 = 353.4764643646427, 300.0, 696.749675                      # sqrt(2RT1) in m/s, K, Pa
N1 = P1 / (1.380649e-23 * T1)
CQ = [("rho", "n", "Density n/n₁", i("n") + "/" + i("n") + "<sub>1</sub>"),
      ("ux", "ux", "Axial velocity u_x/(2RT₁)^½", i("u") + "<sub><i>x</i></sub>/(2" + i("RT") + "<sub>1</sub>)<sup>1/2</sup>"),
      ("T", "T", "Temperature T/T₁", i("T") + "/" + i("T") + "<sub>1</sub>"),
      ("p", "p", "Pressure p/p₁", i("p") + "/" + i("p") + "<sub>1</sub>")]
CD = os.path.join(SITE, "thermal-creep", "data")
for c, cid, wall, mesh in (("D5", "chan_creep_diffuse", "diffuse walls", "30 × 6 cells in the upper half of the channel, 56³ velocities"),
                           ("S3", "chan_creep_specular", "specular walls", "20 × 4 cells in the upper half of the channel, 56³ velocities")):
    d = np.loadtxt(os.path.join(CD, c + "_dsmc_channel.dat"), comments="%")
    x, y = d[:, 1] / 1e-6 - 10.0, d[:, 2] / 1e-6 - 5.0                  # from the channel inlet and from the centreline
    F = {"rho": d[:, 9] / N1, "ux": d[:, 3] / V0, "T": d[:, 6] / T1, "p": d[:, 7] / P1}
    xc, yc = np.unique(np.round(x, 6)), np.unique(np.round(y, 6))
    ix, iy = np.searchsorted(xc, np.round(x, 6)), np.searchsorted(yc, np.round(y, 6))
    full = {q: np.full((len(xc), len(yc)), np.nan) for q in F}
    for q in F:
        full[q][ix, iy] = F[q]
    up = yc > 0
    D = {q: 0.5 * (v[:, up] + v[:, ::-1][:, up]) for q, v in full.items()}   # mean of the two halves
    yh = yc[up]
    b = np.genfromtxt(os.path.join(CD, c + "_boltzmann_fields.csv"), delimiter=",", names=True)
    m = (b["y"] < 0.5) & (b["x"] > 9.0) & (b["x"] < 16.0)
    bx, by = np.unique(np.round(b["x"][m] - 10.0, 9)), np.unique(np.round(b["y"][m], 9))
    A, B = np.meshgrid(xc, yh, indexing="ij")
    S = {}
    for q, k, _, _ in CQ:
        g = np.full((len(bx), len(by)), np.nan)
        g[np.searchsorted(bx, np.round(b["x"][m] - 10.0, 9)), np.searchsorted(by, np.round(b["y"][m], 9))] = b[k][m]
        assert np.isfinite(g).all(), "mesh of the deterministic solution is not a product grid"
        g = np.concatenate([g[:, :1], g], 1)                              # even about the centreline
        S[q] = RGI((bx, np.concatenate([[-by[0]], by])), g, bounds_error=False, fill_value=None)(np.stack([A, B], -1))
    rd = lambda f: np.genfromtxt(os.path.join(CD, f"{c}_{f}.csv"), delimiter=",", names=True)
    ab, ad, mb, md = rd("axial_boltzmann"), rd("axial_dsmc"), rd("midsection_boltzmann"), rd("midsection_dsmc")
    xl, yl = "x/h (channel inlet at 0, outlet at 5)", "y/h (centreline at 0, walls at ±0.5)"
    xh, yh_ = i("x") + "/" + i("h") + " (inlet at 0, outlet at 5)", i("y") + "/" + i("h") + " (walls at ±0.5)"
    pn, un = [n for n in ab.dtype.names if "pressure" in n][0], [n for n in ab.dtype.names if "velocity" in n][0]
    vn = [n for n in mb.dtype.names if "velocity" in n][0]
    H = {q: h for q, _, _, h in CQ}
    L = {"l:p": ("Along the channel: pressure p/p₁, mean over the gap", xl, xh, H["p"], (ad["x_over_h"], ad[pn] / P1), (ab["x_over_h"], ab[pn] / P1)),
         "l:ux": ("Along the channel: axial velocity u_x/(2RT₁)^½, mean over the gap", xl, xh, H["ux"], (ad["x_over_h"], ad[un] / V0), (ab["x_over_h"], ab[un] / V0)),
         "s:ux": ("Across the gap: axial velocity u_x/(2RT₁)^½, mean over 2.25 ≤ x/h ≤ 2.75", yl, yh_, H["ux"], (md["y_over_h"], md[vn] / V0), (mb["y_over_h"], mb[vn] / V0))}
    # check: fields against the published profiles
    ga = D["p"].mean(1).reshape(20, 5).mean(1)
    print(f"{c}: DSMC gap-averaged pressure from the map vs published profile, max rel. diff {np.abs(ga * P1 / ad[pn] - 1).max():.1e};"
          f" L2 % Boltzmann-DSMC " + "  ".join(f"{q} {l2(S[q], D[q]):.2f}" for q in S) + f"; speed {S['ux'].max() * V0:.2f} m/s, Mach {(S['ux'] / np.sqrt(5 / 6 * S['T'])).max():.3f}")
    drift = ("The DSMC mass flow of this case still drifted by about 4 % over the averaging time, more than its statistical error."
             if c == "S3" else "The DSMC mass flow of this case drifted by about 2 % over the averaging time.")
    put({"id": cid, "type": "channel", "grid": {"x": r4(xc), "y": r4(yh)},
         "quantities": [{"id": q, "label": lab, "h": h, "kind": "map"} for q, _, lab, h in CQ] + [{"id": k, "label": v[0], "h": v[3], "kind": "line"} for k, v in L.items()],
         "maps": {"dsmc": {q: r4(D[q].T, 5) for q in D}, "fsm": {q: r4(S[q].T, 5) for q in S}},
         "lines": {k: {"label": v[0], "x": v[1], "xh": v[2], "data": {"dsmc": [r4(v[4][0]), r4(v[4][1], 5)], "fsm": [r4(v[5][0]), r4(v[5][1], 5)]}} for k, v in L.items()},
         "series": {"dsmc": "DSMC (hard spheres)", "fsm": f"Deterministic Boltzmann (hard spheres): fast spectral method ({mesh})"},
         "note": f"Thermal creep through a channel of length 5 h between two reservoirs, T₂/T₁ = 1.21 and p₂/p₁ = 0.88, {wall}, Kn = 10 at reservoir 1. Only the channel is shown, "
                 "with the gap stretched in the drawing. No PINN. DSMC: 100 × 20 cells in the channel, mean of the two halves of the gap; the deterministic solution is interpolated "
                 f"to these cells. {drift} The colour scales cover small ranges, so the scatter of DSMC is visible. The mass flows and the error budget are on the Thermal creep page."},
        {"geo": "Channel (thermal creep)", "mach": "below 0.1 (slow flow)", "kn": "10", "op": f"Hard-sphere Boltzmann, {wall}", "refs": ["dsmc", "fsm"]})

# ---------------- nitrogen, Mach 7, rotational levels ----------------
RK = os.path.join(PRJ, "N2_Rotational_Shock_JFMRapids_20261125", "rykov")
src = open(os.path.join(RK, "analyse_wcuz.py"), encoding="utf8").read()
g = {"__file__": os.path.join(RK, "analyse_wcuz.py"), "__name__": "aw"}
exec(compile(src[:src.index("res = {}")], "analyse_wcuz_helpers", "exec"), g)          # the helpers of the published figure
s = np.load(os.path.join(N2RUNS, "analysis", "sM7_snaps", "snap_t019.630.npz"))
x, n, tt, tr = s["x"], s["n"], s["Ttr"], s["Trot"]
nr = lambda v, a, b: (v - a) / (b - a)
T2 = tt[-20:].mean()
ns = nr(n, n[:20].mean(), n[-20:].mean())
W = {"n": ns, "tt": nr(tt, tt[:20].mean(), T2), "tr": nr(tr, tr[:20].mean(), T2)}
xw = (x - g["mid"](x, ns)) / g["red"].lstar(7.0)
xd, nd, td, rd_ = g["dsmc"]("kernel", "7")
Dn = {"n": nd, "tt": td, "tr": rd_}
gr = np.linspace(-6, 3, 400)
th = lambda a, f: 1 / np.gradient(f, a).max()
print("nitrogen Mach 7: largest difference", {k: round(float(np.abs(np.interp(gr, xw, W[k]) - np.interp(gr, xd, Dn[k])).max()), 4) for k in W},
      "peak T_tr", round(float(W["tt"].max()), 3), round(float(td.max()), 3), "thickness", round(float(th(xw, W["n"])), 2), round(float(th(xd, nd)), 2),
      "(published: 0.005, 0.012, 0.006; 1.099, 1.090; 5.73, 5.86)")
sub = lambda a, b: i(a) + "<sub>" + b + "</sub>"
NQ = [("n", "Normalised density (n − n₁)/(n₂ − n₁)", f"({i('n')} − {sub('n', '1')})/({sub('n', '2')} − {sub('n', '1')})"),
      ("tt", "Normalised translational temperature (T_tr − T₁)/(T₂ − T₁)", f"({sub('T', 'tr')} − {sub('T', '1')})/({sub('T', '2')} − {sub('T', '1')})"),
      ("tr", "Normalised rotational temperature (T_rot − T₁)/(T₂ − T₁)", f"({sub('T', 'rot')} − {sub('T', '1')})/({sub('T', '2')} − {sub('T', '1')})")]
lo, hi = -10.0, 6.0
cut = lambda a, v: [SH.r6(a[(a >= lo) & (a <= hi)]), SH.r6(np.asarray(v)[(a >= lo) & (a <= hi)])]
put({"id": "shk_n2lev_m7", "type": "shock", "quantities": [{"id": k, "label": lab, "h": h, "kind": "line"} for k, lab, h in NQ],
     "lines": {k: {"label": lab, "x": "x/L* (x = 0 at the density midpoint; L* = μ(T*)/(ρ₁u₁), T* the sonic temperature)", "xh": i("x") + "/" + i("L") + "*",
                   "data": {"dsmc": cut(xd, Dn[k]), "proj": cut(xw, W[k])}} for k, lab, _ in NQ},
     "series": {"dsmc": "DSMC (nitrogen, trajectory-based collision kernel)",
                "proj": "Deterministic, Wang Chang–Uhlenbeck equation: conservative projection method (60 rotational levels, same collision kernel)"},
     "note": "Nitrogen with discrete rotational levels, upstream temperature 28.3 K, as in the experiment of Robben & Talbot (1966). The collision kernel is the same in both methods. "
             "The state of the cold stream ahead of the shock and the rule for collisions below 200 K differ from the DSMC, so only the normalised profiles are compared; "
             "indices 1 and 2 are the states ahead of and behind the shock. No PINN. Method and film: Deterministic Boltzmann page."},
    {"geo": "Normal shock", "mach": "7", "kn": NOPAR, "op": "Nitrogen, rotational levels (Wang Chang–Uhlenbeck)", "refs": ["dsmc", "proj"]})

# ---------------- argon, Mach 5, VHS omega = 0.81 ----------------
u1 = 5 * np.sqrt(5 / 3)
ser = {}
for k, p in (("dsmc", os.path.join("dsmc", "vhsAr_M5")), ("proj", "AR_vhs_M5")):
    a = np.genfromtxt(os.path.join(ARGON, p, "profiles.csv"), delimiter=",", names=True)
    ser[k] = (SH.midshift(a["x"], a["rho"]), SH.scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "sigma": a["sigma"], "q": a["q"], "m": a["mxxx"], "R": a["Rclosure"], "Delta": a["Delta"]}, u1))
lo, hi = SH.window(ser["dsmc"][0], ser["dsmc"][1]["rho"])
lo, hi = max(lo, -14.5), min(hi, 12.0)
tk = {k: (Z["rho"][-1] - Z["rho"][0]) / np.gradient(Z["rho"], xx).max() for k, (xx, Z) in ser.items()}
gr = np.linspace(-10, 8, 600)
print("argon Mach 5: thickness", {k: round(float(v), 3) for k, v in tk.items()}, "(note of 19 Dec: 3.855 projection, 3.821 DSMC); largest difference, % of max |DSMC|",
      {q: round(float(100 * np.abs(np.interp(gr, ser["proj"][0], ser["proj"][1][q]) - np.interp(gr, ser["dsmc"][0], ser["dsmc"][1][q])).max() / np.abs(ser["dsmc"][1][q]).max()), 2) for q, _ in SH.HSQ})
S = {k: SH.series(xx, Z, lo, hi, None, 1000) for k, (xx, Z) in ser.items()}
put({"id": "shk_ar_m5", "type": "shock", "quantities": [{"id": q, "label": lab, "kind": "line"} for q, lab in SH.HSQ],
     "lines": {q: {"label": lab, "x": "x / λ₁ (upstream mean free path; x = 0 at the density midpoint)", "data": {k: S[k][q] for k in S}} for q, lab in SH.HSQ},
     "series": {"dsmc": "DSMC (argon, VHS ω = 0.81)", "proj": "Deterministic Boltzmann (argon, VHS ω = 0.81): conservative projection method"},
     "note": "Argon as variable hard spheres with viscosity ∝ T^0.81, upstream temperature 300 K. Both methods use the same collision model; the DSMC is the mean of 24 independent runs. "
             "No PINN at these conditions."},
    {"geo": "Normal shock", "mach": "5", "kn": NOPAR, "op": "Argon, VHS (ω = 0.81)", "refs": ["dsmc", "proj"]})

if not CHECK:
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
    print("cases", len(I))
