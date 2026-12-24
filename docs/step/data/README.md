# Backward-facing step at Kn = 0.01: data of the corrected DSMC run

Data behind https://ehsan-roohi.github.io/Boltzmann-SI/step/

Geometry: channel 5H long and H high, step 0.5H high for x < 1.5H. x is measured from the inlet and y from the lower wall.
Inlet pressure p_in, outlet pressure p_in/2, diffuse walls at T_w, inlet gas at T_w. Monatomic VHS gas (omega = 0.74), Kn = 0.01 based on H.

Units: x and y in H, density in rho_in, velocity in sqrt(R T_w), temperature in T_w, pressure and stress in p_in, heat flux in p_in sqrt(R T_w).

DSMC: SPARTA, 1000 x 200 cells, 2.09 million simulated molecules (12 per cell on average), time step 5.94e-14 s with H = 1.7094e-8 m,
eight blocks of 5,000 steps sampled every 5 steps. The molecules are sampled after the collisions of a time step, which lowers the
sampled stresses by about p dt / (2 mu), 4 % at the mean pressure, and the sampled heat fluxes by about two thirds of that.

The inlet and the outlet emit molecules at a prescribed pressure. The velocity of the entering molecules is the mean velocity in the
boundary cell averaged over about 1,000 steps. In the first run, shown on the page until 24 December 2026, it was the instantaneous
mean, whose fluctuations heated the entering gas by up to 2 %.

| File | Content |
|---|---|
| dsmc_kn001_cells.npz | The corrected run, cell by cell as sampled, without smoothing. NumPy arrays: x (1000), y (200), then ux, uy, rho, T, p, sxx, syy, sxy, qx, qy and count (mean number of simulated molecules), each 200 x 1000 with the y index first. Cells inside the step are NaN. sxx and syy are the deviatoric parts, p_xx - p and p_yy - p; sxy = p_xy. |
| dsmc_kn001_blocks.csv | Mass flow, the integral of rho ux over y at x = 0.15H, in each of the eight blocks. Mean 0.1957, standard error 0.14 %; the means of the first and the last four blocks differ by 0.5 %. |
| comparison_kn001.csv | Relative r.m.s. difference of each deterministic solution from the corrected run in percent, area-weighted over 0.15H < x < 4.85H, with DSMC averaged over 5 x 5 of its cells. The last column is the statistical part, estimated from the scatter of the eight blocks. |
| inlet_temperature_kn001.csv | Temperature averaged over the height of the inlet channel, 0 < x < 1.5H, in the first DSMC run, the corrected run and the four deterministic solutions. |

Reading the cells:

    import numpy as np
    z = np.load("dsmc_kn001_cells.npz")
    T = z["T"]                      # T[j, i] at (z["x"][i], z["y"][j])

The maps and profiles of all five solutions on one grid of spacing H/40 are in ../../benchmark/data/step_vhs_kn001.json.
