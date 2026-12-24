# Small runs behind the figures of the algorithms

Our Perspective article on deterministic Boltzmann solutions (in preparation) has one figure for each algorithm of its appendix. The maps and curves
in these figures are computed. Most come from small runs of the same algorithm, made for the figure; they illustrate the steps and are not reference
solutions. Every data set in the files carries a note with its meaning and units.

| File | Figure | Run |
|---|---|---|
| `alg1_fast_spectral.h5` | Algorithm 1 | one evaluation of the hard-sphere collision integral, 48^3 nodes, 40 directions, f = the two Maxwellians of a Mach 3 shock |
| `alg2_projection.h5` | Algorithm 2 | relaxation of a uniform hard-sphere gas by the conservative projection method, 7208 velocity nodes |
| `alg3_fv_bgk_cavity.h5` | Algorithm 3 | source iteration for the square cavity, BGK model, 32^2 cells, delta = 0.1, 1 and 10 |
| `alg4_dg_bgk_shock.h5` | Algorithm 4 | Mach 3 shock, BGK model, eight elements of degree 2 |
| `alg5_rayspec_cavity.h5` | Algorithm 5 | RaySpec for the square cavity, hard spheres, 16^2 cells, delta = 1, lid Mach number 0.55 |
| `alg6_dsmc_cavity.h5` | Algorithm 6 | DSMC of the same cavity after 10, 100, 1000 and 10000 samples, as sampled |

The figure of Algorithm 7 uses the Ray-PINN and RaySpec solutions of the Cavity Benchmark v1 (case `cav_f1_hs`).
