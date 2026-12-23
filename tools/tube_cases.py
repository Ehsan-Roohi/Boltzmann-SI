"""Viscous shock tube, Re = 50, nitrogen: cases of the Interactive Benchmark.

Usage: python tools/tube_cases.py <results folder> [docs/benchmark/data]
Reads from the results folder
  2d/moments_t0.2000.npz, 2d/moments_t0.4000.npz, re50_350_vista/moments_t{0.6000,0.8000,1.0000}.npz   two-dimensional run, 350 x 175 cells
  re50_350_vista/paper_fig12.npz                         density on the lower wall at t = 1, read from fig. 12 of Zhang & Xu (2026)
  ref2_L12.5/moments_t*.npz                              one-dimensional tube, characteristic-integral scheme, 2800 cells
  L125/rk2_Re50_N60_L12.5_Nx1400/moments_t*.npz          one-dimensional tube, explicit second-order Runge-Kutta scheme, 1400 cells
Writes one file per time and adds the cases to index.json; files that exist are replaced.

Units of the site: x and y in the tube length L, time in L/c, velocities in c (speed of sound of the gas at rest), density in the
reference density rho0 of the Reynolds number Re = rho0 c L / mu0 = 50, temperatures in the initial temperature T0, stresses in rho0 c^2, heat fluxes in rho0 c^3.  The solver works with velocities in sqrt(2 R T0): factor F below.
"""
import json
import os
import sys

import numpy as np

F = (2 / 1.4) ** 0.5
T2 = ("1.0000", "0.8000", "0.6000", "0.4000", "0.2000")
T1 = ("1.0000", "0.6000", "0.4000", "0.1750")
Q2 = [("rho", "Density ρ/ρ₀"), ("ux", "Velocity u_x/c"), ("uy", "Velocity u_y/c"), ("Tt", "Translational temperature T_tr/T₀"),
      ("Tr", "Rotational temperature T_rot/T₀"), ("sxx", "Stress σ_xx/(ρ₀c²)"), ("sxy", "Stress σ_xy/(ρ₀c²)"),
      ("qx", "Heat flux q_x/(ρ₀c³)"), ("qy", "Heat flux q_y/(ρ₀c³)")]
Q1 = [("rho", "Density ρ/ρ₀"), ("ux", "Velocity u_x/c"), ("Tt", "Translational temperature T_tr/T₀"), ("Tr", "Rotational temperature T_rot/T₀"),
      ("sxx", "Stress σ_xx/(ρ₀c²)"), ("qx", "Heat flux q_x/(ρ₀c³)")]
SETUP = ("Nitrogen at rest at temperature T₀ in a closed tube of length L, density 120ρ₀ for x < L/2 and 1.2ρ₀ for x > L/2, "
         "Re = ρ₀cL/μ₀ = 50 with μ₀ the viscosity at T₀ (the viscous shock tube of Daru and Tenaud, at a low Reynolds number studied by Zhang and Xu 2026). ")
MODEL = "Full Boltzmann equation for nitrogen with rotational energy (collision model of Wu et al. 2015, viscosity exponent 0.74), fast spectral method, 60³ velocities. "
UNITS = ("Units: x and y in L, time in L/c with c the speed of sound of the gas at rest, density in ρ₀, velocities in c, temperatures in T₀, stress in ρ₀c², "
         "heat flux (translational and rotational) in ρ₀c³. ")


DEC = {"rho": 3, "Tt": 3, "Tr": 3}                              # decimals of the maps, 4 for the other quantities


def num(a):
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in np.asarray(a, float)]


def fixed(a, k):
    n = DEC.get(k, 4)
    return [None if not np.isfinite(v) else (int(w) if (w := round(float(v), n)) == int(w) else w) for v in a]


def fields(d):
    g = lambda k: np.asarray(d[k], float)
    o = {"rho": g("rho"), "ux": g("u_their"), "Tt": g("Tt"), "Tr": g("Tr"), "sxx": g("sigma_xx") * F ** 2, "qx": (g("q_x") + 0.5 * g("q_rx")) * F ** 3}
    if "v_their" in d.files:
        o.update(uy=g("v_their"), sxy=g("sigma_xy") * F ** 2, qy=(g("q_y") + 0.5 * g("q_ry")) * F ** 3)
        for k in ("sxx", "sxy", "qx", "qy"):                    # cells next to a wall: the flux there is too small (see NOTE2)
            o[k][:, 0] = o[k][0, :] = o[k][-1, :] = np.nan
    return o


def average(f, n):
    """Cell averages of a uniform-cell field on n uniform cells."""
    c = np.concatenate([[0.0], np.cumsum(f) / len(f)])
    return np.diff(np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(f) + 1), c)) * n


NOTE2 = (SETUP + "Two dimensions: height L, only the lower half is computed; diffuse adiabatic walls. " + MODEL + "350 × 175 cells. "
         "Preliminary: at this cell size our treatment of the wall makes the friction on it too high, by 10 to 34 % in a test with the conditions behind the shock, "
         "most in a young boundary layer; stresses and heat fluxes in the cells next to a wall are left out for this reason. A comparison with "
         "the UGKS solution of Zhang and Xu is stored for the density on the lower wall at t = 1: mean absolute difference 5.4 % for x > 0.4. Their viscosity is constant and ours grows with temperature, "
         "by 15 % on average in the layer between the shock and the corner, so the two solutions are not expected to coincide. ")
NOTE1 = (SETUP + "One dimension: no side walls, specular end walls. " + MODEL + "Two solutions that share the collision operator but differ in the time stepping and in the cells: "
         "their densities, velocities and temperatures agree within 0.1 % (mean over the tube), stress and heat flux within 3 %. Both fields are shown as averages over 1400 cells. ")


def two(root, t):
    d = np.load(os.path.join(root, "2d" if float(t) < 0.45 else "re50_350_vista", f"moments_t{t}.npz"))
    o = fields(d)
    c = {"id": "tube_2d_t" + t[0] + t[2:4], "type": "tube", "grid": {"x": num(d["x"]), "y": num(d["y"])}, "refname": "UGKS",
         "lead": "There is no PINN solution and no DSMC of this case yet: the maps show the deterministic solution alone. ",
         "series": {"fsm": "Deterministic Boltzmann (N₂): fast spectral method (ours, 350 × 175 cells)"}, "note": NOTE2 + UNITS,
         "quantities": [{"id": k, "label": l, "kind": "map"} for k, l in Q2], "maps": {"fsm": {k: [fixed(r, k) for r in o[k].T] for k, _ in Q2}}, "lines": {}}
    if t == "1.0000":
        p = np.load(os.path.join(root, "re50_350_vista", "paper_fig12.npz"))["UGKS_Re50"]
        p = p[np.argsort(p[:, 0], kind="stable")]
        w = 1.5 * o["rho"][:, 0] - 0.5 * o["rho"][:, 1]          # linear extrapolation to the wall
        m = d["x"] >= p[0, 0]
        l = "Density on the lower wall ρ/ρ₀"
        c["series"]["ref"] = "UGKS of Zhang and Xu (2026), read from their figure 12"
        c["quantities"].append({"id": "w:rho", "label": l, "kind": "line"})
        c["lines"]["w:rho"] = {"label": l, "x": "x/L", "data": {"ref": [num(p[:, 0]), num(p[:, 1])], "fsm": [num(d["x"][m]), num(w[m])]}}
        a, b = np.interp(d["x"][m], p[:, 0], p[:, 1]), w[m]
        print("wall density against UGKS: mean difference %.1f %%, peak %.0f at %.3f, UGKS %.0f at %.3f" % (100 * np.mean(np.abs(b / a - 1)), b.max(), d["x"][m][b.argmax()], p[:, 1].max(), p[p[:, 1].argmax(), 0]))
    return c, ["fsm", "ref"]


def one(root, t):
    a = fields(np.load(os.path.join(root, "ref2_L12.5", f"moments_t{t}.npz")))
    b = fields(np.load(os.path.join(root, "L125", "rk2_Re50_N60_L12.5_Nx1400", f"moments_t{t}.npz")))
    x = num((np.arange(1400) + 0.5) / 1400)
    a, b = ({k: average(v, 1400) for k, v in s.items()} for s in (a, b))
    print("1D t", t, " ".join("%s %.2f%%" % (k, 100 * np.abs(b[k] - a[k]).sum() / np.abs(a[k]).sum()) for k, _ in Q1))
    c = {"id": "tube_1d_t" + t[0] + t[2:5].rstrip("0").ljust(2, "0"), "type": "tube", "refname": "characteristic-integral",
         "lead": "There is no PINN solution and no DSMC of this case yet: two deterministic solutions are compared with each other. ",
         "series": {"fsm": "Fast spectral method, explicit second-order Runge-Kutta (ours, 1400 cells)", "ref": "Fast spectral method, characteristic-integral scheme (ours, 2800 cells)"},
         "note": NOTE1 + UNITS, "quantities": [{"id": k, "label": l, "kind": "line"} for k, l in Q1],
         "lines": {k: {"label": l, "x": "x/L", "data": {"ref": [x, num(a[k])], "fsm": [x, num(b[k])]}} for k, l in Q1}}
    return c, ["fsm", "ref"]


if __name__ == "__main__":
    root, out = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join("docs", "benchmark", "data")
    new = []
    for f, times, name in ((two, T2, "Two-dimensional, with side walls"), (one, T1, "One-dimensional, no side walls")):
        for t in times:
            c, refs = f(root, t)
            p = os.path.join(out, c["id"] + ".json")
            with open(p, "w", encoding="utf-8", newline="\n") as fh:
                json.dump(c, fh, ensure_ascii=False, separators=(",", ":"))
            print("wrote", c["id"], round(os.path.getsize(p) / 1e3), "kB")
            new.append({"geo": "Viscous shock tube", "mach": name, "kn": "t = " + str(float(t)), "op": "Boltzmann (N₂)", "id": c["id"],
                        "refs": refs, "detonly": True, "lm": "Set-up", "lk": "Time"})
    p = os.path.join(out, "index.json")
    with open(p, encoding="utf-8") as fh:
        ix = [c for c in json.load(fh) if not c["id"].startswith("tube_")]
    with open(p, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(ix + new, fh, ensure_ascii=False, separators=(",", ":"))
    print(len(ix), "+", len(new), "cases in index.json")
