"""Sphere cases of the Interactive Benchmark (imported by make_benchmark_data.py).

root is Sphere_PINN_20261209/figs_site/data, which holds the stored fields on axisymmetric polar grids (rows: radius,
columns: polar angle from the front stagnation point):
  pinn_m1b.npz, pinn_m2a.npz, pinn_ma5_fields.npz, pinn_ma10_fields.npz   Shakhov (S-model) PINN
  dvm/c_ma1_s96.npz, dvm/c_ma2_s72v2.npz, dvm/h_ma5_s96.npz, dvm/h_ma10_s72.npz   our deterministic S-model DVM
  dsmc_ma5_ref_polar_ma5.npz, dsmc_ma10_ref_polar_ma10.npz              hard-sphere DSMC on the PINN grid
Stored units: n/n_inf, T/T_inf, velocities in v_inf = (2kT_inf/m)^1/2, lengths in R. The benchmark shows velocities in
(kT_inf/m)^1/2, as for the cylinder, and puts every field on one Cartesian plotting grid (x, r) by linear interpolation in
(radius, angle). delta = 1 (Kn about 0.9), diffuse wall at T_inf.
"""
import os
import numpy as np
from scipy.interpolate import RegularGridInterpolator as RGI

XG = np.round(np.arange(-5.0, 5.0001, 0.05), 4)
RG = np.round(np.arange(0.0, 4.5001, 0.05), 4)
Q = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("uy", "Velocity u_r/(kT∞/m)^½"), ("T", "Temperature T/T∞"),
     ("M", "Local Mach number")]
LQ = [("rho", "Density n/n∞"), ("ux", "Velocity u_x/(kT∞/m)^½"), ("T", "Temperature T/T∞")]
CASES = [(1, "pinn_m1b.npz", [("dvm", "Deterministic Shakhov: discrete velocity method (96 × 96 cells)", "dvm/c_ma1_s96.npz")]),
         (2, "pinn_m2a.npz", [("dvm", "Deterministic Shakhov: discrete velocity method (72 × 72 cells)", "dvm/c_ma2_s72v2.npz")]),
         (5, "pinn_ma5_fields.npz", [("dsmc", "DSMC (hard spheres)", "dsmc_ma5_ref_polar_ma5.npz"),
                                     ("dvm", "Deterministic Shakhov: discrete velocity method (96 × 96 cells)", "dvm/h_ma5_s96.npz")]),
         (10, "pinn_ma10_fields.npz", [("dsmc", "DSMC (hard spheres)", "dsmc_ma10_ref_polar_ma10.npz"),
                                       ("dvm", "Deterministic Shakhov: discrete velocity method (72 × 72 cells)", "dvm/h_ma10_s72.npz")])]


def axisfill(a):
    """The DSMC cells on the axis (first angle column) that hold no sample take the value of the next column."""
    a = np.array(a, float)
    m = np.isnan(a[:, 0])
    a[m, 0] = a[m, 1]
    return a


def fields(F, dsmc=False):
    s2 = np.sqrt(2.0)
    g = axisfill if dsmc else (lambda a: np.asarray(a, float))
    n, ux, ur, T = g(F["n"]), g(F["ux"]) * s2, g(F["ur"]) * s2, g(F["T"])
    if dsmc:   # near-vacuum cells behind the sphere (n < 0.005 n_inf) have too few particles for a temperature
        T = np.where(n < 0.005, np.nan, T)
    return {"rho": n, "ux": ux, "uy": ur, "T": T,
            "M": np.sqrt(ux ** 2 + ur ** 2) / np.sqrt(5 / 3 * np.where(T > 0, T, np.nan))}


def on_cart(F, dsmc=False):
    R = np.hypot(F["x"][:, 0], F["r"][:, 0])
    TH = np.arctan2(F["r"][0, :], -F["x"][0, :])
    X, Y = np.meshgrid(XG, RG, indexing="ij")
    rr, tt = np.hypot(X, Y), np.arctan2(Y, -X)
    ok = (rr >= 1.0) & (rr <= R[-1])
    pts = np.stack([np.clip(rr, R[0], R[-1]), np.clip(tt, TH[0], TH[-1])], -1)   # the rows next to the axis and the wall take the nearest stored value
    out = {}
    for q, v in fields(F, dsmc).items():
        out[q] = np.where(ok, RGI((R, TH), v, bounds_error=False, fill_value=np.nan)(pts), np.nan)
    return out


def stag(F, dsmc=False):
    x = np.asarray(F["x"][:, 0], float)
    Z = fields(F, dsmc)
    k = (x >= -5.0) & (x <= -1.0)
    o = np.argsort(x[k])
    return {q: [x[k][o], Z[q][:, 0][k][o]] for q, _ in LQ}


def build(root, r4):
    out = []
    for M, pf, refs in CASES:
        P = np.load(os.path.join(root, pf))
        series, maps, lines = {"pinn": "Shakhov (S-model) PINN"}, {"pinn": on_cart(P)}, {}
        sl = {"pinn": stag(P)}
        for key, lab, f in refs:
            F = np.load(os.path.join(root, f))
            series[key], maps[key], sl[key] = lab, on_cart(F, key == "dsmc"), stag(F, key == "dsmc")
        for q, lab in LQ:
            lines["l:" + q] = {"label": "Stagnation line: " + lab, "x": "x / R (sphere surface at −1)",
                               "data": {k: [r4(v[q][0]), r4(v[q][1])] for k, v in sl.items()}}
        case = {"id": f"sph_shk_m{M}", "type": "cylinder", "grid": {"x": r4(XG), "y": r4(RG)},
                "quantities": [{"id": q, "label": lab, "kind": "map"} for q, lab in Q] +
                              [{"id": k, "label": v["label"], "kind": "line"} for k, v in lines.items()],
                "maps": {k: {q: r4(v[q].T) for q, _ in Q} for k, v in maps.items()}, "lines": lines, "series": series,
                "note": "Axisymmetric: the map is the meridian plane, r the distance from the axis (drawn as y). "
                        + ("DSMC is for hard spheres, the PINN and the deterministic solution for the Shakhov model, so part of the "
                           "difference from DSMC is the collision model. DSMC temperature and Mach number are left blank in the near-vacuum cells "
                           "behind the sphere (n < 0.005 n∞), where too few particles are sampled. " if any(k == "dsmc" for k, _, _ in refs) else "")
                        + "Velocities in (kT∞/m)^½."}
        out.append((case, {"id": case["id"], "geo": "Sphere", "mach": str(M), "kn": "δ = 1 (Kn ≈ 0.9)", "op": "Shakhov (S-model)",
                           "refs": [k for k, _, _ in refs], "sort": (3, M)}))
    return out
