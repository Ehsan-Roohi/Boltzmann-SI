"""Figures of docs/benchmark/shock-tube/ (viscous shock tube, Re = 50, nitrogen, full Boltzmann equation).

Usage: python tools/tube_figures.py <results folder> <output folder> [figure names]
The results folder is the one described in tube_cases.py (plus 2d/moments_t0.3000.npz, Re50/moments_t*.npz and grid/wall_t1.npz); units as there.
"""
import os
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import LineCollection
from matplotlib.colors import LinearSegmentedColormap
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import maximum_filter, minimum_filter
from tube_cases import average, fields

plt.rcParams.update({"font.family": "STIXGeneral", "mathtext.fontset": "stix", "font.size": 15, "axes.linewidth": 1.1, "axes.labelsize": 18,
                     "xtick.direction": "in", "ytick.direction": "in", "xtick.top": True, "ytick.right": True, "xtick.major.size": 6, "ytick.major.size": 6,
                     "xtick.minor.visible": True, "ytick.minor.visible": True, "xtick.minor.size": 3, "ytick.minor.size": 3, "legend.frameon": False})
root, out = sys.argv[1], sys.argv[2]
CM = LinearSegmentedColormap.from_list("t", plt.get_cmap("turbo")(np.linspace(0, 1, 256)), N=2048)   # blue-green-red without visible steps


def load(t):
    d = np.load(os.path.join(root, "2d" if t < 0.45 else "re50_350_vista", f"moments_t{t:.4f}.npz"))
    o = fields(d)
    o["x"], o["y"] = d["x"], d["y"]
    return o


def smooth(x, y, f, X, Y):
    """Cubic interpolation of cell values to the points X, Y of a fine grid, kept between the neighbouring cell values (no ringing at a shock)."""
    lo, hi = minimum_filter(f, 3, mode="nearest"), maximum_filter(f, 3, mode="nearest")
    g = [RectBivariateSpline(x, y, a, kx=k, ky=k)(X, Y) for a, k in ((f, 3), (lo, 1), (hi, 1))]
    return np.clip(*g)


def fine(o, k, x0=0.0, x1=1.0, y1=0.5, n=2800):
    """Field on a fine uniform grid of the window [x0, x1] x [0, y1]; the outermost cell values are carried to the walls."""
    f = np.asarray(o[k], float).copy()
    for q in (0, 1):                                            # cells left out next to a wall: the neighbour's value, for drawing only
        f = np.moveaxis(f, q, 0)
        f[0], f[-1] = np.where(np.isfinite(f[0]), f[0], f[1]), np.where(np.isfinite(f[-1]), f[-1], f[-2])
        f = np.moveaxis(f, 0, q)
    f = np.pad(f, 1, mode="edge")
    X, Y = np.linspace(x0, x1, n), np.linspace(0, y1, int(round(n * y1 / (x1 - x0))))
    return X, Y, smooth(np.r_[0, o["x"], 1], np.r_[0, o["y"], 0.5], f, X, Y)


def picture(ax, o, k, lo, hi, window=(0.0, 1.0, 0.5), lines=None, **kw):
    X, Y, g = fine(o, k, *window)
    c = ax.imshow(g.T, origin="lower", extent=(X[0], X[-1], 0, Y[-1]), cmap=CM, vmin=lo, vmax=hi, interpolation="bilinear", aspect="equal", **kw)
    if lines is not None:
        ax.contour(X[::4], Y[::4], g[::4, ::4].T, lines, colors="k", linewidths=0.5, alpha=0.45)
    ax.set(xlim=(X[0], X[-1]), ylim=(0, Y[-1]))
    return c


def bar(fig, c, ax, label, ticks=None, extend="neither", w=0.022):
    """Colour bar of exactly the height of the map."""
    b = fig.colorbar(c, cax=ax.inset_axes([1.018, 0, w, 1]), ticks=ticks, extend=extend, extendfrac=0.03)
    b.set_label(label, fontsize=19, labelpad=8)
    b.ax.tick_params(direction="in", length=4)
    b.ax.minorticks_off()
    b.outline.set_linewidth(1.0)
    return b


def save(fig, name):
    p = os.path.join(out, name + ".png")
    fig.savefig(p, dpi=200, bbox_inches="tight", pad_inches=0.08, facecolor="white")
    plt.close(fig)
    print(name, round(os.path.getsize(p) / 1e3), "kB", flush=True)


def corner(ax, o, x0, y1, density, lw=1.0, front=47.0, **kw):
    """Streamlines in the lower corner only, none in the uniform flow ahead of the shock."""
    w = (x0, 1.0, y1, 900)
    X, Y, r = fine(o, "rho", *w)
    ahead = np.arange(X.size)[:, None] < np.argmax(r > front, axis=0)[None, :] + 6
    u, v = (np.ma.array(fine(o, k, *w)[2], mask=ahead).T for k in ("ux", "uy"))
    ax.streamplot(X, np.linspace(0, y1, Y.size), u, v, density=density, color="k", linewidth=lw, arrowsize=1.05, **kw)


def hero():
    """Density of the computed half at t = 1, with streamlines in the lower corner only."""
    o = load(1.0)
    fig, ax = plt.subplots(figsize=(13, 6.6))
    c = picture(ax, o, "rho", 36, 118)
    corner(ax, o, 0.48, 0.15, (1.5, 0.9), 0.9)
    ax.set(xlabel="$x/L$", ylabel="$y/L$", xlim=(0, 1), ylim=(0, 0.5))
    ax.tick_params(pad=6)
    bar(fig, c, ax, r"$\rho/\rho_0$", np.arange(40, 119, 10))
    save(fig, "tube-density")


def vortex():
    """The lower corner at t = 1: (a) density and streamlines, (b) magnitude of the density gradient in grey, as in a schlieren picture."""
    o, w = load(1.0), (0.46, 1.0, 0.2)
    fig, ax = plt.subplots(2, 1, figsize=(13, 10.6), sharex=True, gridspec_kw={"hspace": 0.13})
    c = picture(ax[0], o, "rho", 36, 118, w)
    corner(ax[0], o, 0.47, 0.2, (1.5, 0.9), 1.15)
    bar(fig, c, ax[0], r"$\rho/\rho_0$", np.arange(40, 119, 10), w=0.018)
    gx, gy = np.gradient(o["rho"], o["x"], o["y"])                # differences of the cell values, then drawn smoothly
    X, Y, g = fine(dict(o, g=np.hypot(gx, gy)), "g", *w)
    ax[1].imshow(np.exp(-0.0011 * g).T, origin="lower", extent=(X[0], X[-1], 0, Y[-1]), cmap="gray", vmin=0, vmax=1, interpolation="bilinear", aspect="equal")
    k = {"fontsize": 17, "color": "#9b0f2e", "arrowprops": {"arrowstyle": "-|>", "color": "#9b0f2e", "lw": 1.5, "shrinkA": 1, "shrinkB": 1}}
    for text, at, to in (("main shock", (0.655, 0.183), (0.599, 0.17)), ("triple point", (0.485, 0.142), (0.578, 0.115)), ("front leg", (0.475, 0.092), (0.541, 0.071)),
                         ("rear leg", (0.655, 0.152), (0.597, 0.094)), ("slip layer", (0.79, 0.155), (0.755, 0.127)), ("shear layer", (0.885, 0.135), (0.828, 0.091))):
        ax[1].annotate(text, xy=to, xytext=at, va="center", ha="left", **k)
    for a, t in zip(ax, "ab"):
        a.set(xlim=(0.46, 1), ylim=(0, 0.2), ylabel="$y/L$")
        a.set_yticks([0, 0.05, 0.1, 0.15, 0.2])
        a.tick_params(pad=6)
        a.set_title(f"({t})", loc="left", fontsize=18, pad=7)
    ax[1].set_xlabel("$x/L$")
    save(fig, "tube-vortex")


def times():
    """Density at six times."""
    T = (0.2, 0.3, 0.4, 0.6, 0.8, 1.0)
    fig, ax = plt.subplots(3, 2, figsize=(14, 11.4), sharex=True, sharey=True, gridspec_kw={"wspace": 0.12, "hspace": 0.16})
    for i, (a, t) in enumerate(zip(ax.ravel(), T)):
        c = picture(a, load(t), "rho", 0, 120, lines=np.arange(4, 120, 8))
        a.set_title(f"({'abcdef'[i]})  $t = {t}$", loc="left", fontsize=18, pad=7)
        a.set_yticks([0, 0.1, 0.2, 0.3, 0.4, 0.5])
        a.tick_params(pad=6)
    for a in ax[:, 0]:
        a.set_ylabel("$y/L$")
    for a in ax[2]:
        a.set_xlabel("$x/L$")
    b = fig.colorbar(c, cax=ax[2, 0].inset_axes([0.42, -0.46, 1.24, 0.065]), orientation="horizontal", ticks=np.arange(0, 121, 20))
    b.set_label(r"$\rho/\rho_0$", fontsize=19)
    b.ax.tick_params(direction="in")
    b.ax.minorticks_off()
    save(fig, "tube-density-times")


def noneq():
    """Temperature, its translational-rotational split, stress and heat flux at t = 1."""
    o = load(1.0)
    o["dT"] = o["Tt"] - o["Tr"]
    P = [("Tt", r"$T_{\mathrm{tr}}/T_0$", 0.6, 2.2, np.arange(0.6, 2.3, 0.4), "neither"), ("dT", r"$(T_{\mathrm{tr}}-T_{\mathrm{rot}})/T_0$", 0, 0.06, np.arange(0, 0.07, 0.02), "both"),
         ("sxy", r"$\sigma_{xy}/(\rho_0c^2)$", -1.2, 1.2, np.arange(-1, 1.1, 0.5), "both"), ("qy", r"$q_y/(\rho_0c^3)$", -2, 2, np.arange(-2, 2.1, 1), "both")]
    fig, ax = plt.subplots(2, 2, figsize=(15.4, 7.0), sharex=True, sharey=True, gridspec_kw={"wspace": 0.32, "hspace": 0.18})
    for i, (a, (k, l, lo, hi, tk, e)) in enumerate(zip(ax.ravel(), P)):
        c = picture(a, o, k, lo, hi, (0.45, 1.0, 0.25))
        a.set_title(f"({'abcd'[i]})", loc="left", fontsize=18, pad=7)
        a.set_yticks([0, 0.05, 0.1, 0.15, 0.2, 0.25])
        a.tick_params(pad=6)
        bar(fig, c, a, l, tk, e, 0.028)
    for a in ax[1]:
        a.set_xlabel("$x/L$")
    for a in ax[:, 0]:
        a.set_ylabel("$y/L$")
    save(fig, "tube-nonequilibrium")


def waterfall():
    """One-dimensional tube: 40 density profiles, one every 0.025 in time, coloured by the density."""
    D = os.path.join(root, "Re50")
    F = sorted(f for f in os.listdir(D) if f.startswith("moments_t"))
    x = np.load(os.path.join(D, F[0]))["x"]
    S = [(0.0, np.where(x < 0.5, 120.0, 1.2))] + [(float(f[9:15]), np.load(os.path.join(D, f))["rho"]) for f in F]
    h = 0.13 / 120                                              # height of the profiles in units of time
    fig, ax = plt.subplots(figsize=(11.6, 8.6))
    for i, (t, r) in enumerate(reversed(S)):
        ax.fill_between(x, t, t + h * r, color="white", lw=0, zorder=2 * i)
        P = np.stack([x, t + h * r], 1)
        L = LineCollection(np.stack([P[:-1], P[1:]], 1), cmap=CM, norm=plt.Normalize(0, 120), lw=2.0, zorder=2 * i + 1, capstyle="round")
        L.set_array(0.5 * (r[1:] + r[:-1]))
        c = ax.add_collection(L)
    ax.set(xlim=(0, 1), ylim=(-0.01, 1.13), xlabel="$x/L$", ylabel="$t$")
    ax.set_yticks(np.arange(0, 1.01, 0.2))
    bar(fig, c, ax, r"$\rho/\rho_0$", np.arange(0, 121, 20))
    save(fig, "tube-waterfall")


def wall():
    """Density on the lower wall at t = 1 against the UGKS solution of Zhang and Xu."""
    o, p = load(1.0), np.load(os.path.join(root, "re50_350_vista", "paper_fig12.npz"))["UGKS_Re50"]
    p = p[np.argsort(p[:, 0], kind="stable")]
    fig, ax = plt.subplots(figsize=(10.6, 5.4), constrained_layout=True)
    ax.plot(o["x"], 1.5 * o["rho"][:, 0] - 0.5 * o["rho"][:, 1], color="#0072B2", lw=2.6, label="full Boltzmann (N$_2$), this work")
    ax.plot(p[:, 0], p[:, 1], color="#D55E00", lw=2.2, ls=(0, (6, 3)), label="UGKS, Zhang and Xu (2026)")
    ax.set(xlim=(0.4, 1), ylim=(30, 125), xlabel="$x/L$", ylabel=r"$\rho/\rho_0$ on the lower wall")
    ax.legend(loc="upper left", fontsize=15)
    save(fig, "tube-wall-density")


def grid():
    """Density on the lower wall at t = 1 with the kinetic model: walls, cells and viscosity law changed one after the other."""
    o, p, m = load(1.0), np.load(os.path.join(root, "re50_350_vista", "paper_fig12.npz"))["UGKS_Re50"], np.load(os.path.join(root, "grid", "wall_t1.npz"))
    p = p[np.argsort(p[:, 0], kind="stable")]
    fig, ax = plt.subplots(figsize=(10.6, 5.8), constrained_layout=True)
    ax.plot(o["x"], 1.5 * o["rho"][:, 0] - 0.5 * o["rho"][:, 1], color="#0072B2", lw=2.6, label="full Boltzmann, 350 \u00d7 175 cells")
    ax.plot(m["x_w700"], m["w700"], color="#009E73", lw=2.4, label="model, corrected walls, 700 \u00d7 350 cells")
    ax.plot(m["x_w700c"], m["w700c"], color="#CC79A7", lw=2.4, label="the same with constant viscosity")
    ax.plot(p[:, 0], p[:, 1], color="#D55E00", lw=2.2, ls=(0, (6, 3)), label="UGKS, Zhang and Xu (2026)")
    ax.set(xlim=(0.4, 1), ylim=(30, 130), xlabel="$x/L$", ylabel=r"$\rho/\rho_0$ on the lower wall")
    ax.legend(loc="upper left", fontsize=15)
    save(fig, "tube-grid-study")


def line():
    """One-dimensional tube: two independent solutions at four times."""
    T, col = ("0.1750", "0.4000", "0.6000", "1.0000"), ("#0072B2", "#009E73", "#D55E00", "#CC79A7")
    Q = (("rho", r"$\rho/\rho_0$"), ("ux", "$u_x/c$"), ("Tt", r"$T_{\mathrm{tr}}/T_0$"), ("qx", r"$q_x/(\rho_0c^3)$"))
    fig, ax = plt.subplots(2, 2, figsize=(14, 9.4), constrained_layout=True, sharex=True)
    x = (np.arange(1400) + 0.5) / 1400
    for t, c in zip(T, col):
        a = fields(np.load(os.path.join(root, "ref2_L12.5", f"moments_t{t}.npz")))
        b = fields(np.load(os.path.join(root, "L125", "rk2_Re50_N60_L12.5_Nx1400", f"moments_t{t}.npz")))
        for p, (k, l) in zip(ax.ravel(), Q):
            p.plot(x, average(a[k], 1400), color=c, lw=2, label="$t = " + ("1.0" if t == "1.0000" else f"{float(t):g}") + "$")
            p.plot(x[::28], average(b[k], 1400)[::28], "o", ms=5, mfc="none", mec=c, mew=1.1)
            p.set_ylabel(l)
    for i, p in enumerate(ax.ravel()):
        p.set_title(f"({'abcd'[i]})", loc="left", fontsize=17)
        p.set_xlim(0, 1)
    for p in ax[1]:
        p.set_xlabel("$x/L$")
    h, l = ax[0, 0].get_legend_handles_labels()
    h += [plt.Line2D([], [], color="k", lw=2), plt.Line2D([], [], color="k", marker="o", ls="", mfc="none")]
    fig.legend(h, l + ["characteristic integral, 2800 cells", "Runge\u2013Kutta, 1400 cells"], loc="outside upper center", ncol=6, fontsize=15, columnspacing=1.4, handlelength=1.6)
    save(fig, "tube-one-dimensional")


if __name__ == "__main__":
    os.makedirs(out, exist_ok=True)
    for f in sys.argv[3:] or ("hero", "vortex", "times", "noneq", "wall", "grid", "waterfall", "line"):
        globals()[f]()
