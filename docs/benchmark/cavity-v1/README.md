# Boltzmann-SI Cavity Benchmark v1

Version 1.1.1 (27 December 2026): correction of `maps/reference/Delta` in `cav_f1_hs.h5` and `cav_f2_hs.h5` (lid Mach 0.55 and 1.1).
Version 1.1 held only the antisymmetric part in x of the RaySpec Δ there, while `dvm` and `pinn` held the whole Δ, so a direct comparison
of the arrays gave too large differences (rms 0.020 U and 0.042 U instead of 0.003 U and 0.005 U for the DVM). All three now hold the whole Δ.
No other array and none of the scores below changed; `score.py` handles both kinds of file.

Version 1.1 (16 December 2026): δ = 10 added.

Archived on Zenodo: [doi:10.5281/zenodo.25310432](https://doi.org/10.5281/zenodo.25310432) (version 1.1, with the two files as they were before the correction; all versions: 10.5281/zenodo.25310431). Please cite this DOI when using the data.

Reference solutions of the **full nonlinear hard-sphere Boltzmann equation** for the rarefied lid-driven cavity,
from two independent deterministic solvers, with a physics-informed neural network (PINN) solution and a scoring
script. Part of [Boltzmann-SI](https://ehsan-roohi.github.io/Boltzmann-SI/).

## Problem
* Square cavity 0 ≤ x, y ≤ L, monatomic hard-sphere gas, steady state.
* All walls diffuse, at temperature T0. The top wall (y = L) moves with u_w(x) = U sin²(πx/L); the other walls are at rest.
* Rarefaction parameter δ = p0 L /(μ0 √(2RT0)); Knudsen number Kn = 1/(√2 μ̂ δ) with the hard-sphere viscosity factor
  μ̂ = 1.016034 · (5π/32) √(8/π).
* Units: lengths in L, velocities in √(RT0), density in the mean density, temperature in T0.

| Case | δ | Kn | U | lid Mach |
|---|---|---|---|---|
| `cav_d01_hs` | 0.1 | 8.88 | 0.05√2 | 0.055 |
| `cav_d1_hs` | 1 | 0.888 | 0.05√2 | 0.055 |
| `cav_f1_hs` | 1 | 0.888 | 0.5√2 | 0.55 |
| `cav_f2_hs` | 1 | 0.888 | √2 | 1.1 |
| `cav_d10_hs` (v1.1) | 10 | 0.0888 | 0.05√2 | 0.055 |

## Reference solutions
1. **Primary reference: RaySpec, deterministic Boltzmann along characteristics, no network** ([method](../../theory/methods/rayspec/)). The steady equation is solved in
   integral form, f = ρ_w M_w e^{−τ} + ∫ (G/ν) e^{−τ} dτ along rays traced to the walls, with the Mouhot–Pareschi
   fast spectral hard-sphere operator (48³ cube, well-balanced form), 65² clustered nodes and a polar velocity rule
   aligned with the corner directions where f is discontinuous. Self-convergence (grid, cube, velocity rule):
   ≤ 5·10⁻⁴ U over the cavity, ≤ 10⁻³ U under the lid.
2. **DVM**: finite volumes with the fast spectral operator (128² cells, 80³ velocities; at δ = 1 also 192², 256²
   and their Richardson extrapolation). Away from the lid the DVM converges to the primary reference
   (rms ρ difference 1.3, 0.8, 0.6·10⁻³ U for 128², 192², 256²; 3·10⁻⁴ U extrapolated); under the lid the DVM
   difference falls as its velocity grid is refined (5.2→2.8·10⁻³ U for N = 48→96).
3. **Ray-PINN**: the network solution of the JFM paper (same decomposition along characteristics: analytic wall term plus a network for the remainder, trained on the Boltzmann residual alone). In `data/` and `leaderboard.json` its key is `pinn` / `PINN`.

## Files
`data/<case>.h5`:
* `grid/x` — 80 cell centres (i + 0.5)/80 (same in y).
* `maps/{reference,dvm,pinn}/<q>` — 80×80 arrays [iy][ix] of (q − rest)/U, rest = 1 for ρ and T, 0 otherwise:
  `rho ux uy T sxx syy sxy qx qy mxxy Rxy Delta` (Delta: its antisymmetric part in x for the slow lids `d01`, `d1`, `d10`; the whole field for `f1`, `f2`).
* `f/{reference,dvm,pinn}` — reduced distribution ∫ f dv_z at the 10 points `f/points` (names in `f/names`) on the
  velocity grid `f/vx` × `f/vx`, shape (10, nv, nv) [point][iv_y][iv_x]; NaN where not stored.
* `native/reference` — primary reference on its own clustered nodes (`xn`, arrays [ix][iy], raw moments).

`data/leaderboard.json` — scores below. `score.py` — scoring script. `fig/` — figures.

## Scoring
```
python score.py data/cav_d1_hs.h5 my_solution.npz
```
`my_solution.npz`: arrays `rho ux uy T …` on the 80×80 grid [iy][ix] in the units above (raw values, not
normalised), optionally `gred` (10, nv, nv). Output: rms/U over the cavity, under the lid (y > 0.85) and elsewhere,
relative L2 and L∞ errors per quantity, and the relative L1 error of ∫ f dv_z at each point.

## Results (rms difference from the primary reference, in units of U, whole cavity)

| Case | Method | ρ | u_x | u_y | T | σ_xy | q_x | q_y | f (L1 %) |
|---|---|---|---|---|---|---|---|---|---|
| δ = 0.1 | RaySpec, coarse (49², 32³) | 0.0004 | 0.0003 | 0.0002 | 0.0001 | 0.0002 | 0.0001 | 0.0001 | – |
| | Ray-PINN | 0.0004 | 0.0004 | 0.0005 | 0.0000 | 0.0003 | 0.0002 | 0.0003 | 0.05 |
| | DVM 128² | 0.0020 | 0.0020 | 0.0016 | 0.0007 | 0.0025 | 0.0012 | 0.0005 | 0.10 |
| δ = 1 | RaySpec, coarse (49², 32³) | 0.0004 | 0.0003 | 0.0002 | 0.0001 | 0.0002 | 0.0001 | 0.0001 | – |
| | Ray-PINN | 0.0009 | 0.0008 | 0.0008 | 0.0002 | 0.0006 | 0.0005 | 0.0005 | 0.06 |
| | DVM 128² | 0.0017 | 0.0019 | 0.0017 | 0.0005 | 0.0023 | 0.0009 | 0.0003 | 0.07 |
| δ = 10 | RaySpec, coarse (49², 32³) | 0.0004 | 0.0005 | 0.0004 | 0.0001 | 0.0001 | 0.0001 | 0.0001 | – |
| | Ray-PINN | 0.0007 | 0.0003 | 0.0003 | 0.0001 | 0.0001 | 0.0001 | 0.0001 | 0.04 |
| | DVM, extrapolated (256², 128²; 64³) | 0.0005 | 0.0003 | 0.0003 | 0.0001 | 0.0001 | 0.0002 | 0.0001 | 0.05 |
| δ = 1, Ma 0.55 | Ray-PINN | 0.0014 | 0.0009 | 0.0007 | 0.0005 | 0.0008 | 0.0009 | 0.0004 | 0.30 |
| | DVM 128² | 0.0017 | 0.0019 | 0.0016 | 0.0006 | 0.0024 | 0.0010 | 0.0005 | 0.43 |
| δ = 1, Ma 1.1 | Ray-PINN | 0.0023 | 0.0011 | 0.0012 | 0.0010 | 0.0014 | 0.0014 | 0.0007 | see note |
| | DVM 128² | 0.0019 | 0.0020 | 0.0015 | 0.0009 | 0.0027 | 0.0018 | 0.0011 | 0.87 |

At δ = 10 the PINN is the paper's final network continued with a 48³ collision cube, and the DVM is the Richardson extrapolation of 256² and 128² cells (64³ velocities).

Note: the stored Ray-PINN distribution function of the Ma 1.1 case is not consistent with the network's own moments
(its integral at the centre gives density 12.9 instead of 10); it is not scored, and the paper does not compare it either.

## Licence and citation
Data: CC BY 4.0. Code (`score.py`): MIT. Please cite the Boltzmann-SI website and the JFM paper on the Boltzmann PINN
for the lid-driven cavity (citation and DOI to be added).
