#!/usr/bin/env python3
"""Score a solution of the Boltzmann-SI rarefied-cavity benchmark.

usage:  python score.py CASE.h5 SUBMISSION.npz [--against reference|dvm]

SUBMISSION.npz holds the moments on the benchmark grid: 80 x 80 cell centres x = y = (i + 0.5)/80, arrays indexed
[iy][ix], in the benchmark's nondimensional units (lengths in L, velocities in sqrt(R T0), density in the mean density,
temperature in T0): rho, ux, uy, T and, optionally, sxx, syy, sxy, qx, qy, mxxy, Rxy, Delta (definitions in README.md).
Optionally gred: the reduced distribution int f dvz at the 10 benchmark points on the case's velocity grid, shape
(10, nv, nv) indexed [point][ivy][ivx].

Printed: for each quantity the rms difference in units of the lid speed U over the cavity, under the lid (y > 0.85) and
elsewhere, and the relative L2 and Linf errors; for the distribution function the relative L1 error at each point.
"""
import argparse, sys
import numpy as np
import h5py

ap = argparse.ArgumentParser()
ap.add_argument("case"); ap.add_argument("submission")
ap.add_argument("--against", default="reference", choices=("reference", "dvm"))
a = ap.parse_args()
H = h5py.File(a.case, "r"); S = np.load(a.submission)
U = float(H.attrs["U"]); rest = dict(rho=1.0, T=1.0)
R = H["maps/" + a.against]
y = np.asarray(H["grid/x"]); lid = (y[:, None] * np.ones((1, len(y)))) > 0.85          # [iy][ix]
print(f"case {H.attrs['name']}  (delta = {H.attrs['delta']}, U = {U:.6g})  against: {R.attrs['label']}")
print(f"{'quantity':9s} {'rms/U':>8s} {'lid':>8s} {'rest':>8s} {'rel L2 %':>9s} {'rel Linf %':>10s}")
for k in R:
    if k not in S.files: continue
    sub = np.asarray(S[k], dtype=float) - rest.get(k, 0.0)
    ref = np.asarray(R[k]) * U                                                           # stored as (q - rest)/U
    if k == "Delta" and np.abs(ref + ref[:, ::-1]).max() < 1e-5 * np.abs(ref).max():
        sub = 0.5 * (sub - sub[:, ::-1])                                                 # slow lids: only the antisymmetric part in x is stored
    d = (sub - ref) / U
    print(f"{k:9s} {np.sqrt(np.mean(d**2)):8.4f} {np.sqrt(np.mean(d[lid]**2)):8.4f} {np.sqrt(np.mean(d[~lid]**2)):8.4f} "
          f"{100*np.linalg.norm(sub-ref)/np.linalg.norm(ref):9.3f} {100*np.abs(sub-ref).max()/np.abs(ref).max():10.3f}")
if "gred" in S.files and "f" in H:
    g = np.asarray(S["gred"]); G = np.asarray(H["f/" + a.against]); names = [n.decode() if isinstance(n, bytes) else n for n in H["f/names"]]
    print("distribution function, relative L1 error of int f dvz:")
    for p in range(G.shape[0]):
        m = np.isfinite(G[p])
        print(f"  point {p+1:2d} {names[p]:28s} {100*np.abs(g[p][m]-G[p][m]).sum()/np.abs(G[p][m]).sum():7.3f} %")
