"""Schematic: where the cylinder kinetic PINN samples, in physical space and in velocity space.

Re-implements (numpy) the sampling of cylinder_pinn/cyl_pinn.py: random_stations (60 % in 1 < r < 3.5 clustered to the
wall, 40 % uniform in the box; 192 per outer step, train_f.py --n-st), the 96 wall nodes of the wall density (cyl_int.py),
the backward ray with 64 Chebyshev points (cyl_kin.py), and the per-station polar velocity rule of class Nodes:
direction panels split at the fixed breaks FB, the two tangent directions of the cylinder and the four box corners,
n_theta = 5 Gauss nodes per panel; speed panels CB with n_c = 4 Gauss nodes each; v_z (not drawn) on ZB.
"""
import sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Circle

plt.rcParams.update({"font.family": "serif", "mathtext.fontset": "dejavuserif", "font.size": 12})
XLO, XHI, YHI, U = -6.2493438320209975, 5.233595800524934, 4.593175853018372, 12.910616647736838
FB = (-2.2, -1.4, -0.8, -0.4, -0.12, 0.12, 0.4, 0.8, 1.4, 2.2)
CB = (0.0, 0.25, 0.8, 2.0, 4.0, 6.5, 8.9, 10.9, 12.9, 14.9, 16.9, 20.0, 26.0, 36.0)
rng = np.random.default_rng(3)
n = 192
n1 = int(0.6 * n)
u = rng.random((n1, 2))
r, ph = 1 + 2.5 * u[:, 0] ** 1.5, np.pi * u[:, 1]
P1 = np.stack((-r * np.cos(ph), r * np.sin(ph)), -1)
P2 = np.zeros((0, 2))
while len(P2) < n - n1:
    q = np.stack((XLO + (XHI - XLO) * rng.random(400), YHI * rng.random(400)), -1)
    P2 = np.concatenate((P2, q[(q * q).sum(-1) > 1.0002]))
P2 = P2[:n - n1]
phw = np.pi * (np.arange(96) + 0.5) / 96
PS = np.array([-1.35, 0.9])                       # the station whose velocity rule is drawn

fig = plt.figure(figsize=(12.4, 6.0), facecolor="white")
a = fig.add_axes([0.05, 0.3, 0.5, 0.62])
a.add_patch(Circle((0, 0), 1, fc="#d9d9d9", ec="k", lw=1.4, zorder=3))
a.plot([XLO, XHI, XHI, XLO, XLO], [0, 0, YHI, YHI, 0], "k", lw=1.2)
a.plot(P2[:, 0], P2[:, 1], "o", ms=3.4, color="#7f7f7f", label=f"{n - n1} uniform in the box")
a.plot(P1[:, 0], P1[:, 1], "o", ms=3.4, color="#2066b0", label=f"{n1} drawn towards the cylinder ($1<r<3.5$)")
a.plot(-np.cos(phw), np.sin(phw), "s", ms=3, color="#d97a00", zorder=4, label="96 wall nodes (wall density)")
# one backward ray from the drawn station, for the velocity direction of a molecule coming from the upper left
d = np.array([np.cos(np.radians(-25)), np.sin(np.radians(-25))])      # molecule velocity direction
look = -d
s = min((XLO - PS[0]) / look[0], (YHI - PS[1]) / look[1])
t = 0.5 * (1 - np.cos(np.pi * np.arange(64) / 63))
R = PS[None] + (s * t)[:, None] * look[None]
a.plot(R[:, 0], R[:, 1], "-", color="#2a9d5a", lw=1.2)
a.plot(R[:, 0], R[:, 1], "|", color="#2a9d5a", ms=7, label="backward ray: 64 points")
a.plot(*PS, "*", ms=15, color="#c0392b", mec="k", zorder=6, label="station of panel (b)")
a.annotate("", xy=(XLO + 1.6, 4.1), xytext=(XLO + 0.2, 4.1), arrowprops=dict(arrowstyle="->", lw=1.5))
a.text(XLO + 0.25, 4.22, r"$M_\infty=10$", fontsize=12)
a.set_aspect("equal"); a.set_xlim(XLO - 0.2, XHI + 0.2); a.set_ylim(-0.25, YHI + 0.25)
a.set_xlabel("$x/R$"); a.set_ylabel("$y/R$")
a.text(-0.06, 1.04, "(a)", transform=a.transAxes, fontsize=15)
a.legend(loc="upper center", bbox_to_anchor=(0.5, -0.13), ncol=2, frameon=False, fontsize=10.5)
a.set_title("one outer step: 192 new random stations (symmetry plane $y=0$)", fontsize=12)

# velocity rule at PS
x, y = PS
rr = np.hypot(x, y)
base, al = np.arctan2(-y, -x), np.arcsin(1 / rr)
cor = np.array([[XLO, -YHI], [XLO, YHI], [XHI, -YHI], [XHI, YHI]])
look = np.concatenate(([base + al, base - al], np.arctan2(cor[:, 1] - y, cor[:, 0] - x)))
var = np.remainder(look + 2 * np.pi, 2 * np.pi) - np.pi
br = np.concatenate(([-np.pi], np.sort(np.concatenate((FB, var))), [np.pi]))
gt, gw = np.polynomial.legendre.leggauss(5); gt = 0.5 * (gt + 1)
gc, _ = np.polynomial.legendre.leggauss(4); gc = 0.5 * (gc + 1)
th = np.concatenate([lo + (hi - lo) * gt for lo, hi in zip(br[:-1], br[1:])])
cs = np.concatenate([lo + (hi - lo) * gc for lo, hi in zip(CB[:-1], CB[1:])])
TH, C = np.meshgrid(th, cs)
VX, VY = C * np.cos(TH), C * np.sin(TH)
lk = TH + np.pi
dl = np.angle(np.exp(1j * (lk - base)))
wall = np.abs(dl) < al
b = fig.add_axes([0.62, 0.3, 0.34, 0.62])
b.plot(VX[~wall], VY[~wall], ".", ms=3, color="#2066b0", label="molecules from the free stream / box")
b.plot(VX[wall], VY[wall], ".", ms=3, color="#d97a00", label="molecules from the cylinder wall")
for v in var[:2]:
    b.plot([0, 38 * np.cos(v)], [0, 38 * np.sin(v)], "-", color="#c0392b", lw=1.6)
for v in var[2:]:
    b.plot([0, 38 * np.cos(v)], [0, 38 * np.sin(v)], ":", color="k", lw=1)
for v in FB:
    b.plot([0, 38 * np.cos(v)], [0, 38 * np.sin(v)], "-", color="#bbbbbb", lw=0.6, zorder=0)
for c in CB[1:]:
    b.add_patch(Circle((0, 0), c, fill=False, ec="#bbbbbb", lw=0.6, zorder=0))
b.plot([U], [0], "+", ms=14, mew=2, color="k"); b.text(U + 0.8, 1.0, r"$U_\infty$", fontsize=12)
b.plot([], [], "-", color="#c0392b", lw=1.6, label="grazing (tangent) directions: panel edges")
b.plot([], [], ":", color="k", lw=1, label="box-corner directions: panel edges")
b.set_aspect("equal"); b.set_xlim(-22, 22); b.set_ylim(-22, 22)
b.set_xlabel(r"$v_x/\sqrt{kT_\infty/m}$"); b.set_ylabel(r"$v_y/\sqrt{kT_\infty/m}$")
b.text(-0.12, 1.04, "(b)", transform=b.transAxes, fontsize=15)
b.set_title(r"velocity nodes at the station ($v_z$ not drawn)", fontsize=12)
b.legend(loc="upper center", bbox_to_anchor=(0.5, -0.13), ncol=1, frameon=False, fontsize=10.5)
fig.savefig(sys.argv[1], dpi=160, facecolor="white")
