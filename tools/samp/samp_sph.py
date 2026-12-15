"""Schematic: where the sphere kinetic PINN (S-model, sph_pinn/train_s.py, sph_kin.py) samples.

Stations (train_s.stations): 384 per outer step, half with R - 1 log-uniform in [2e-3, R_out - 1.02] (towards the wall),
half uniform in R; theta half uniform, half area-weighted; R_out = 10.  64 wall angles (sph_kin, n_wall).  Direction rule
(sph_kin.Rule, 3 Gauss nodes per panel): mu = d.a about the axis a towards the centre, panel breaks at the tangent cone
mu_c = sqrt(1 - 1/R^2) and at angular distances k w (k = 0.6 ... 5) from the free-stream beam, w = 0.75/S;
azimuth beta in [0, pi] (mirror weight 2) with breaks pi - k w / sin(alpha_b).  Speeds (not drawn): composite Gauss.
"""
import math, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Wedge

plt.rcParams.update({"font.family": "serif", "mathtext.fontset": "dejavuserif", "font.size": 12})
ROUT, MA = 10.0, 10.0
S = math.sqrt(5 / 6) * MA
rng = np.random.default_rng(5)
n = 384
u = rng.random((n, 2))
Rl = 1 + np.exp(np.log(2e-3) + (np.log(ROUT - 1.02) - np.log(2e-3)) * u[:, 0])
Ru = 1 + (ROUT - 1.02) * u[:, 0]
half = np.arange(n) % 2 == 0
R = np.where(half, Rl, Ru)
th = np.where(np.arange(n) % 4 < 2, np.pi * u[:, 1], np.arccos(1 - 2 * u[:, 1])).clip(1e-3, np.pi - 1e-3)
X, Y = -R * np.cos(th), R * np.sin(th)
PS = np.array([-1.6, 1.0])

fig = plt.figure(figsize=(12.4, 6.0), facecolor="white")
a = fig.add_axes([0.05, 0.3, 0.5, 0.62])
a.add_patch(Wedge((0, 0), ROUT, 0, 180, fill=False, ec="k", lw=1.0))
a.add_patch(Wedge((0, 0), 1, 0, 180, fc="#d9d9d9", ec="k", lw=1.4, zorder=3))
a.plot(X[~half], Y[~half], "o", ms=2.8, color="#7f7f7f", label="192 uniform in $R$")
a.plot(X[half], Y[half], "o", ms=2.8, color="#2066b0", label="192 log-clustered towards the wall")
tw = (np.arange(64) + 0.5) * np.pi / 64
a.plot(-np.cos(tw), np.sin(tw), "s", ms=2.4, color="#d97a00", zorder=4, label="64 wall angles (wall density)")
a.plot(*PS, "*", ms=14, color="#c0392b", mec="k", zorder=6, label="station of panel (b)")
a.annotate("", xy=(-7.5, 9.0), xytext=(-10, 9.0), arrowprops=dict(arrowstyle="->", lw=1.5))
a.text(-10, 9.3, r"$M_\infty=10$")
a.axhline(0, color="k", lw=0.6)
a.text(5.2, 0.25, "symmetry axis", fontsize=10)
ins = a.inset_axes([0.70, 0.62, 0.29, 0.36])
ins.add_patch(Wedge((0, 0), 1, 0, 180, fc="#d9d9d9", ec="k", lw=1.2))
ins.plot(X[~half], Y[~half], "o", ms=2.5, color="#7f7f7f"); ins.plot(X[half], Y[half], "o", ms=2.5, color="#2066b0")
ins.plot(-np.cos(tw), np.sin(tw), "s", ms=2, color="#d97a00")
ins.plot(*PS, "*", ms=11, color="#c0392b", mec="k")
ins.set_xlim(-2.2, 2.2); ins.set_ylim(0, 2.2); ins.set_aspect("equal"); ins.set_xticks([]); ins.set_yticks([])
a.set_aspect("equal"); a.set_xlim(-10.3, 10.3); a.set_ylim(-0.3, 10.3)
a.set_xlabel("$x/R$"); a.set_ylabel("$r/R$")
a.text(-0.06, 1.04, "(a)", transform=a.transAxes, fontsize=15)
a.set_title("one outer step: 384 new random stations in the meridian plane", fontsize=12)
a.legend(loc="upper center", bbox_to_anchor=(0.5, -0.13), ncol=2, frameon=False, fontsize=10.5)

# direction nodes at PS
x, r = PS; Rp = math.hypot(x, r)
muc = math.sqrt(1 - 1 / Rp ** 2)
alb = math.acos(x / Rp)
ks = np.array([0.6, 1.3, 2.2, 3.4, 5.0]); w = 0.75 / max(S, 0.75)
al = np.clip(np.concatenate((alb - ks * w, alb + ks * w)), 0, np.pi)
mbr = np.sort(np.concatenate(([-1, 1, muc], np.cos(al))))
g, _ = np.polynomial.legendre.leggauss(3); g = 0.5 * (g + 1)
mu = np.concatenate([lo + (hi - lo) * g for lo, hi in zip(mbr[:-1], mbr[1:])])
wb = w / max(math.sin(alb), w)
bbr = np.sort(np.concatenate(([0, np.pi], np.clip(np.pi - ks * wb, 0, np.pi))))
be = np.concatenate([lo + (hi - lo) * g for lo, hi in zip(bbr[:-1], bbr[1:])])
A, B = np.meshgrid(np.degrees(np.arccos(mu)), np.degrees(be))
body = np.cos(np.radians(A)) > muc
b = fig.add_axes([0.63, 0.3, 0.33, 0.62])
b.axvspan(0, math.degrees(math.acos(muc)), color="#fbe3c5", zorder=0)
b.plot(A[~body], B[~body], ".", ms=4, color="#2066b0", label="rays from the outer boundary")
b.plot(A[body], B[body], ".", ms=4, color="#d97a00", label="rays from the sphere")
b.axvline(math.degrees(math.acos(muc)), color="#c0392b", lw=1.6, label=r"tangent cone $\mu_c=\sqrt{1-1/R^2}$: panel edge")
b.plot([math.degrees(alb)], [180], "+", ms=14, mew=2, color="k", clip_on=False)
b.text(math.degrees(alb) - 48, 100, "free-stream\nbeam (fine panels)", fontsize=10)
b.set_xlim(0, 180); b.set_ylim(0, 180)
b.set_xlabel(r"polar angle $\arccos\mu$ of the ray-back direction (deg)")
b.set_ylabel(r"azimuth $\beta$ (deg)")
b.text(-0.14, 1.04, "(b)", transform=b.transAxes, fontsize=15)
b.set_title("direction nodes at the station (speeds not drawn)", fontsize=12)
b.legend(loc="upper center", bbox_to_anchor=(0.5, -0.15), frameon=False, fontsize=10.5)
fig.savefig(sys.argv[1], dpi=160, facecolor="white")
