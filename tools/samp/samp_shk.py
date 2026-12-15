"""Schematic: where the hard-sphere normal-shock PINN (Boltzmann_Shock_PINN_20261118: boltz_pinn.py, train.py) samples.

Stations (boltz_pinn.stations): stratified random over |x| < L, the core |x| < L/3 and the shock layer |x| < 10,
8 + 8 + 8 per Adam step (redrawn every step), L = 40.  Velocity nodes: uniform Cartesian cube N^3, N = 40, centred at
(u1 + u2)/2, half-width 0.5 (3 + sqrt 2) S, S = (u1 - u2)/2 + 5 sqrt(T2), support radius 2S; the network sees the distinct
(v_x, v_r) pairs.  Drawn for Mach 10 with velocities in (kT1/m)^(1/2) and the Rankine-Hugoniot downstream state.
"""
import math, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

plt.rcParams.update({"font.family": "serif", "mathtext.fontset": "dejavuserif", "font.size": 12})
M, g = 10.0, 5 / 3
u1 = M * math.sqrt(g)
r2 = (g + 1) * M**2 / ((g - 1) * M**2 + 2)
u2 = u1 / r2
T2 = (2 * g * M**2 - (g - 1)) * ((g - 1) * M**2 + 2) / ((g + 1) ** 2 * M**2)
L = 40.0
rng = np.random.default_rng(2)
fig = plt.figure(figsize=(12.4, 5.6), facecolor="white")
a = fig.add_axes([0.06, 0.3, 0.46, 0.6])
x = np.linspace(-L, L, 400)
a.plot(x, 1 + (r2 - 1) * 0.5 * (1 + np.tanh(x / 3)), color="#bbbbbb", lw=2, label=r"density $\rho/\rho_1$ (sketch)")
cols = [("#7f7f7f", L, "whole domain $|x|<L$"), ("#2066b0", L / 3, "core $|x|<L/3$"), ("#c0392b", 10, r"shock layer $|x|<10$")]
for k, (c, h, lab) in enumerate(cols):
    xs = -h + 2 * h * (np.arange(8) + rng.random(8)) / 8
    a.plot(xs, np.full(8, -0.35 - 0.45 * k), "o", ms=6, color=c, label=f"8 stations, {lab}")
a.axvline(0, color="k", ls=":", lw=1); a.text(0.6, 3.6, r"phase pin: $\rho(0)=(\rho_1+\rho_2)/2$", fontsize=10.5)
a.set_xlim(-L - 1, L + 1); a.set_ylim(-1.8, 4.4); a.set_yticks([1, 2, 3, 4])
a.set_xlabel("$x$"); a.set_ylabel(r"$\rho/\rho_1$")
a.text(-0.08, 1.04, "(a)", transform=a.transAxes, fontsize=15)
a.set_title("one Adam step: 24 stations, redrawn every step", fontsize=12)
a.legend(loc="upper center", bbox_to_anchor=(0.5, -0.14), ncol=2, frameon=False, fontsize=10)

S = (u1 - u2) / 2 + 5 * math.sqrt(T2)
vc, Lv, N = (u1 + u2) / 2, 0.5 * (3 + math.sqrt(2)) * S, 40
h = 2 * Lv / N
v = -Lv + h * (np.arange(N) + 0.5)
vr = np.unique(np.round(np.hypot(*np.meshgrid(v, v)), 9))
VX, VR = np.meshgrid(vc + v, vr)
inb = (VX - vc) ** 2 + VR**2 < (2 * S) ** 2
b = fig.add_axes([0.6, 0.3, 0.37, 0.6])
b.plot(VX[inb], VR[inb], ".", ms=1.6, color="#2066b0", label=r"distinct $(v_x, v_r)$ nodes of the $40^3$ cube")
t = np.linspace(0, np.pi, 200)
b.plot(vc + 2 * S * np.cos(t), 2 * S * np.sin(t), "-", color="#c0392b", lw=1.4, label="support of the collision operator, radius $2S$")
for uu, TT, c, lab in ((u1, 1.0, "#d97a00", "upstream"), (u2, T2, "#2a9d5a", "downstream")):
    for kk in (1, 2, 3):
        b.plot(uu + kk * math.sqrt(TT) * np.cos(t), kk * math.sqrt(TT) * np.sin(t), "-", color=c, lw=1.2,
               label=f"{lab} Maxwellian (1, 2, 3 thermal widths)" if kk == 1 else None)
b.set_aspect("equal"); b.set_xlim(vc - Lv, vc + Lv); b.set_ylim(0, Lv)
b.set_xlabel(r"$v_x/\sqrt{kT_1/m}$"); b.set_ylabel(r"$v_r/\sqrt{kT_1/m}$")
b.text(-0.12, 1.04, "(b)", transform=b.transAxes, fontsize=15)
b.set_title("velocity nodes, Mach 10 (same at every station)", fontsize=12)
b.legend(loc="upper center", bbox_to_anchor=(0.5, -0.2), frameon=False, fontsize=10)
fig.savefig(sys.argv[1], dpi=160, facecolor="white")
