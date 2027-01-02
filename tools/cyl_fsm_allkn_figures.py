"""Cylinder, Mach 10, VHS argon: the fast spectral solutions at Kn 0.25, 0.1, 0.05 and 0.01 against DSMC, figures of the page docs/boltzmann.

    python cyl_fsm_allkn_figures.py DIR OUT [KN001]
DIR holds <run>_vs_dsmc.npz (see cyl_fsm_cases.py): both solutions on the same polar cells, sol_* fast spectral and ref_* DSMC, and the wall
values s_*. KN001 is the file of Kn 0.01 (default DIR/vhs001_n1_vs_dsmc_domain.npz, with the DSMC run on the larger domain).
Writes cyl_fsm_allkn_{error,surface,stagline,moments}.png.
"""
import os, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import Circle
from matplotlib.ticker import FixedLocator, FuncFormatter, NullFormatter

D, OUT = sys.argv[1], sys.argv[2]
FILES = {"0.25": "vhs_g1_N144_vs_dsmc.npz", "0.1": "vhs10_m1_vs_dsmc.npz", "0.05": "vhs05_k1_vs_dsmc.npz", "0.01": "vhs001_n1_vs_dsmc_domain.npz"}
Z = {k: np.load(sys.argv[3] if k == "0.01" and len(sys.argv) > 3 else os.path.join(D, f)) for k, f in FILES.items()}
COL = {"0.25": "#7fb0dc", "0.1": "#3d84c4", "0.05": "#1f5d9a", "0.01": "#0b2f5a"}
INK, AXIS, GRID = "#1d282b", "#52636a", "#e6ebe9"
plt.rcParams.update({"font.family": "serif", "font.serif": ["DejaVu Serif"], "mathtext.fontset": "dejavuserif", "axes.edgecolor": AXIS, "axes.labelcolor": INK,
                     "axes.titlecolor": INK, "xtick.color": AXIS, "ytick.color": AXIS, "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True,
                     "grid.color": GRID, "axes.axisbelow": True, "axes.titlelocation": "left", "axes.titlesize": 11.5, "axes.labelsize": 10.5,
                     "xtick.labelsize": 9.5, "ytick.labelsize": 9.5, "xtick.major.size": 4, "ytick.major.size": 4, "legend.frameon": False})
DPI = 200


def canvas(w, h):
    return plt.figure(figsize=(w / DPI, h / DPI), dpi=DPI)


def box(fig, x0, y0, x1, y1, **k):                       # axes from pixel positions, y downwards
    w, h = fig.get_size_inches() * DPI
    return fig.add_axes([x0 / w, 1 - y1 / h, (x1 - x0) / w, (y1 - y0) / h], **k)


def legend(fig, x, y):
    h = [Line2D([], [], color=c, lw=2, label="Kn = " + k) for k, c in COL.items()]
    h += [Line2D([], [], color=AXIS, lw=2, label="fast spectral (line)"),
          Line2D([], [], color=AXIS, ls="", marker="o", ms=6, mfc="white", mew=1.4, label="DSMC (circles)")]
    w, ht = fig.get_size_inches() * DPI
    fig.legend(handles=h, loc="center", bbox_to_anchor=(x / w, 1 - (y + 2) / ht), ncol=6, fontsize=10.2, handlelength=2.1, columnspacing=2.1, handletextpad=0.8)


def dots(ax, x, y, c):
    ax.plot(x, y, ls="", marker="o", ms=4, mfc="white", mec=c, mew=1.4, zorder=3)


def wall(z):
    o = np.argsort(z["s_phi"])
    return z["s_phi"][o], {k: (z[f"s_{k}_sol"][o], z[f"s_{k}_ref"][o]) for k in ("p", "tau", "q")}


# fast spectral - DSMC in per cent: drag, p0, q0 (means of the first three wall faces), total heat flux; the table of the page (section cylinder-kn)
ERR = {"0.25": (0.02, 0.07, 0.12, 0.13), "0.1": (0.05, 0.13, 0.31, 0.29), "0.05": (0.11, 0.10, 0.74, 1.12), "0.01": (0.21, 0.17, 1.66, 1.78)}


def surface():
    fig = canvas(2247, 902)
    for (x0, x1), q, t in (((108, 723.6), "p", r"Pressure  $p/p_0$"), ((847, 1462.6), "tau", r"Shear stress  $\tau/\tau_{max}$"),
                           ((1585.8, 2201.4), "q", r"Heat flux  $q/q_0$")):
        ax = box(fig, x0, 160, x1, 792)
        for k, z in Z.items():
            phi, w = wall(z)
            s = w[q][1].max() if q == "tau" else w[q][1][0]
            ax.plot(phi, w[q][0] / s, color=COL[k], lw=2)
            dots(ax, phi[::3], w[q][1][::3] / s, COL[k])
        if q != "tau":
            ax.set_yscale("log")
        ax.set_ylim(*((-0.05, 1.06) if q == "tau" else (5e-4, 1.5)))
        ax.set_xlim(0, 180)
        ax.set_xticks(range(0, 181, 30))
        ax.set_title(t)
        ax.set_xlabel(r"Angle from stagnation point  $\phi$ (deg)")
    legend(fig, 1123, 43)
    fig.savefig(os.path.join(OUT, "cyl_fsm_allkn_surface.png"))


def stagline():
    fig = canvas(2673, 1517)
    step = {"0.25": 1, "0.1": 2, "0.05": 3, "0.01": 4}
    P = [("n", r"Density  $n/n_\infty$"), ("T", r"Temperature  $T/T_\infty$"), ("Txx", r"$T_{xx}/T_\infty$ (along the flow)"), ("Tyy", r"$T_{yy}/T_\infty$ (across)"),
         ("ux", r"Velocity  $u_x$"), ("qx", r"Heat flux  $q_x$")]
    for i, (q, t) in enumerate(P):
        x0, y0, y1 = 91 + 901 * (i % 3), (123, 826)[i // 3], (704, 1407)[i // 3]
        ax = box(fig, x0, y0, x0 + 726, y1)
        for k, z in Z.items():
            a = z["act"][:, -1] > 0
            x = -z["rc"][a]
            ax.plot(x, z["sol_" + q][a, -1], color=COL[k], lw=2)
            dots(ax, x[::step[k]], z["ref_" + q][a, -1][::step[k]], COL[k])
        if q == "n":
            ax.set_yscale("log")
        ax.set_xlim(-3.2, -1.0)
        ax.set_xticks([-3, -2.5, -2, -1.5, -1])
        ax.set_title(t)
        if i > 2:
            ax.set_xlabel(r"$x/R$  (wall at $-1$)")
    legend(fig, 1336, 43)
    fig.savefig(os.path.join(OUT, "cyl_fsm_allkn_stagline.png"))


def error():
    fig = canvas(1278, 806)
    ax = box(fig, 143, 19, 1260, 697)
    kn = [float(k) for k in Z]
    for i, (c, m, t) in enumerate((("#0072b2", "o", r"drag $C_d$"), ("#e69f00", "s", r"stagnation pressure $p_0$"), ("#009e73", "D", r"stagnation heat flux $q_0$"),
                                   ("#cc79a7", "^", r"heat load $Q$"))):
        x, y = zip(*((float(k), v[i]) for k, v in ERR.items() if v[i] is not None))
        ax.plot(x, y, color=c, marker=m, lw=2, ms=7.5, mec="white", mew=1.2, label=t)
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlim(0.293, 0.0085)
    ax.set_ylim(0.0159, 2.5)
    ax.xaxis.set_major_locator(FixedLocator(kn))
    ax.xaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:g}"))
    ax.xaxis.set_minor_formatter(NullFormatter())
    ax.yaxis.set_major_locator(FixedLocator([0.02, 0.05, 0.1, 0.2, 0.5, 1, 2]))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:g}"))
    ax.yaxis.set_minor_formatter(NullFormatter())
    ax.set_xlabel("Knudsen number  (rarefied → dense)")
    ax.set_ylabel("fast spectral − DSMC  (%)")
    ax.legend(loc="upper left", fontsize=9)
    fig.savefig(os.path.join(OUT, "cyl_fsm_allkn_error.png"))


def moments():
    """upper half of each disc: fast spectral, lower half: DSMC, mirrored (sxy is odd in y and changes sign)"""
    fig = canvas(2764, 2520)
    T = [r"$T/T_\infty$", r"$(T_{xx}-T_{yy})/T_\infty$", r"shear stress $\sigma_{xy}$", r"heat flux $|\mathbf{q}|$"]
    for i, (k, z) in enumerate(Z.items()):
        lim = 2.2 if k == "0.01" else 3.45
        r, th, rc, tc = z["r"], z["th"], z["rc"], z["thc"]
        a = z["act"] > 0
        F = {}
        for p in ("sol_", "ref_"):
            g = lambda n: np.where(a, z[p + n], np.nan)
            F[p] = [g("T"), g("Txx") - g("Tyy"), g("sxy"), np.hypot(g("qx"), g("qy"))]
        for j in range(4):
            u, v = F["sol_"][j], F["ref_"][j]
            w = np.concatenate([x[(rc <= lim)[:, None] & np.isfinite(x)] for x in (u, v)])
            if j in (1, 2):
                hi = np.percentile(abs(w), 99.5)
                lo, cm = -hi, "RdBu_r"
            else:
                lo, hi, cm = (np.percentile(w, 0.5), np.percentile(w, 99.7), "magma") if j == 0 else (0.0, np.percentile(w, 99.7), "viridis")
            xc, yc = 353.5 + 676.17 * j, 336 + 630.4 * i
            ax = box(fig, xc - 270, yc - 270, xc + 270, yc + 270)
            ax.set_aspect("equal")
            ax.axis("off")
            clip = Circle((0, 0), lim, transform=ax.transData)
            R, TH = np.meshgrid(r, th, indexing="ij")
            lev = np.linspace(lo, hi, 9)[1:-1]
            for f, s, sg in ((u, 1, 1), (v, -1, -1 if j == 2 else 1)):
                m = ax.pcolormesh(R * np.cos(TH), s * R * np.sin(TH), np.ma.masked_invalid(sg * f), cmap=cm, vmin=lo, vmax=hi, shading="flat", rasterized=True)
                m.set_clip_path(clip)
                t2 = np.concatenate([[0.0], tc, [np.pi]])
                R2, T2 = np.meshgrid(rc, t2, indexing="ij")
                f2 = sg * np.concatenate([f[:, :1], f, f[:, -1:]], 1)
                g2 = (F["sol_"] if s > 0 else F["ref_"])[0]
                f2 = np.where(np.concatenate([g2[:, :1], g2, g2[:, -1:]], 1) < 1.1, np.nan, f2)      # no lines in the free stream (statistical scatter around zero)
                c = ax.contour(R2 * np.cos(T2), s * R2 * np.sin(T2), np.ma.masked_invalid(f2), levels=lev, colors="k", linewidths=0.5, alpha=0.7)
                c.set_clip_path(clip)
            ax.add_patch(Circle((0, 0), 1, fc="#9aa5a8", ec="#9aa5a8", lw=0.8, zorder=4))
            ax.plot([-lim, -1], [0, 0], color="white", lw=1, zorder=5)
            ax.plot([1, lim], [0, 0], color="white", lw=1, zorder=5)
            ax.add_patch(Circle((0, 0), lim, fc="none", ec="#ced7d4", lw=1, zorder=6))
            ax.set_xlim(-lim * 270 / 267, lim * 270 / 267)
            ax.set_ylim(-lim * 270 / 267, lim * 270 / 267)
            cb = fig.colorbar(m, cax=box(fig, 633 + 676.17 * j, yc - 239, 654 + 676.17 * j, yc + 240))
            cb.outline.set_visible(False)
            cb.ax.tick_params(labelsize=7.5)
            cb.ax.grid(False)
            if i == 0:
                fig.text(xc / 2764, 1 - 37 / 2520, T[j], ha="center", va="center", fontsize=12, color=INK)
            if j == 0:
                fig.text(81 / 2764, 1 - (yc - 254) / 2520, "fast spectral", ha="left", va="center", fontsize=9, color=AXIS)
                fig.text(81 / 2764, 1 - (yc + 251) / 2520, "DSMC", ha="left", va="center", fontsize=9, color=AXIS)
                fig.text(38 / 2764, 1 - yc / 2520, "Kn = " + k, ha="center", va="center", rotation=90, fontsize=12, fontweight="bold", color=INK)
    fig.savefig(os.path.join(OUT, "cyl_fsm_allkn_moments.png"))


if __name__ == "__main__":
    surface()
    stagline()
    error()
    moments()
