"""Cavity figure of the Deterministic Boltzmann page (docs/boltzmann/fig/cavity_fields.png).
Hard spheres, delta = 1, lid speed U sin^2(pi x), U = 0.05 sqrt 2.
Top row: deterministic Boltzmann solver (finite volumes, fast spectral collision operator), 192^2 cells, 48^3 velocities.
Bottom row: Boltzmann PINN.  Each column shares one set of contour levels and one colour bar.
   python make_cavity_fields.py cavity_fields_data ../docs/boltzmann/fig/cavity_fields.png"""
import sys, math, numpy as np
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from scipy.interpolate import RegularGridInterpolator as RGI
dd, out = sys.argv[1], sys.argv[2]
U = 0.05 * math.sqrt(2)
plt.rcParams.update({"font.size": 10, "font.family": "serif", "mathtext.fontset": "cm", "axes.linewidth": 0.7,
                     "xtick.direction": "in", "ytick.direction": "in", "xtick.top": True, "ytick.right": True})
ROWS = [("Deterministic Boltzmann solver", np.load(f"{dd}/dvm_hs.npz")), ("Boltzmann PINN", np.load(f"{dd}/pinn_hs.npz"))]
g = np.linspace(0.004, 0.996, 160); GX, GY = np.meshgrid(g, g, indexing="ij"); GP = np.stack((GX, GY), -1)
def fld(D):
    F = {k: RGI((D["xc"], D["xc"]), D[k], bounds_error=False, fill_value=None)(GP) for k in ("ux", "uy", "T", "qx", "qy")}
    F = {k: (v - (1.0 if k == "T" else 0.0)) / U for k, v in F.items()}
    F["u"] = np.hypot(F["ux"], F["uy"]); F["q"] = np.hypot(F["qx"], F["qy"]); return F
FS = [fld(D) for _, D in ROWS]
um = max(F["u"].max() for F in FS); tm = max(np.abs(F["T"]).max() for F in FS); qm = max(F["q"].max() for F in FS)
up = lambda v, s: math.ceil(v / s - 1e-9) * s
LEV = {"u": np.linspace(0, up(um, 0.05), 21), "T": np.linspace(-up(tm, 0.004), up(tm, 0.004), 21), "q": np.linspace(0, up(qm, 0.005), 23)}
COLS = [("u", "viridis", r"$|\mathbf{u}|/U$"), ("T", "RdBu_r", r"$(T-T_w)/(T_w U)$" if False else r"$(T-1)/U$"), ("q", "magma_r", r"$|\mathbf{q}|/U$")]
fig, ax = plt.subplots(2, 3, figsize=(10.5, 7.0), constrained_layout=True)
for j, (k, cmap, lab) in enumerate(COLS):
    for r, ((name, _), F) in enumerate(zip(ROWS, FS)):
        a = ax[r, j]; cf = a.contourf(g, g, F[k].T, LEV[k], cmap=cmap)
        if k == "u": a.streamplot(g, g, F["ux"].T, F["uy"].T, color="w", linewidth=0.5, density=1.2, arrowsize=0.6)
        if k == "q":
            sk = slice(6, None, 13); a.quiver(GX[sk, sk], GY[sk, sk], (F["qx"] / (F["q"] + 1e-12))[sk, sk], (F["qy"] / (F["q"] + 1e-12))[sk, sk], color="k", scale=30, width=0.004)
        a.set_aspect("equal"); a.set_xlim(0, 1); a.set_ylim(0, 1); a.set_xticks([0, .5, 1]); a.set_yticks([0, .5, 1])
        a.set_title(name, fontsize=10)
        if r == 1: a.set_xlabel("$x$")
        if j == 0: a.set_ylabel("$y$")
    cb = fig.colorbar(cf, ax=ax[:, j], orientation="horizontal", fraction=0.045, pad=0.03, label=lab)
    cb.set_ticks(LEV[k][::5] if k != "q" else LEV[k][::4])
fig.savefig(out, dpi=200, bbox_inches="tight", pad_inches=0.15); print("wrote", out, {k: (float(v[0]), float(v[-1])) for k, v in LEV.items()})
