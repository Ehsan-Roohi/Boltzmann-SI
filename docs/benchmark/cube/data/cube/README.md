# Lid-driven cavity in a cube, hard spheres, delta = 1, lid Mach number 0.55

Deterministic solution of the steady Boltzmann equation with the full collision integral (three-dimensional RaySpec) and an independent
DSMC solution of the same problem; also DSMC solutions of the square cavity for the two faster lids of the Boltzmann-SI Cavity Benchmark v1.

## Problem
* Cube 0 <= x, y, z <= L, monatomic hard-sphere gas, steady state; all walls diffuse at temperature T0.
* The wall y = L moves in x with u_w = U sin^2(pi x/L) sin^2(pi z/L), U = 0.5 sqrt(2 R T0) (0.55 of the speed of sound); the other walls are at rest.
* delta = p0 L/(mu0 sqrt(2 R T0)) = 1, Kn = 1/(sqrt2 muh delta) = 0.8885 with muh = 1.016034 (5 pi/32) sqrt(8/pi).
* Units: lengths in L, velocities in sqrt(R T0), density in the mean density, temperature in T0, stresses in p0, heat flux in p0 sqrt(R T0).
* The flow is symmetric about z = L/2; the files hold the half 0 <= z <= L/2 (uz, Pxz, Pyz and qz are odd in z - L/2).

## Files
`cube_d1_m055_hs.h5`
* `rayspec/n8`, `n12`, `n16`, `n24`: values at the grid nodes, walls included (`x`, `y`, `z`; arrays [ix][iy][iz]): rho, ux, uy, uz, T, Pxx ... Pyz, qx, qy, qz.
  They have 384 to 624 directions per station. `rayspec/n16_finer_directions` has 864 to 1296 and is the closest to DSMC; `n24` is the solution on the finest grid.
* `dsmc`: averages over cells of side L/40, as sampled (arrays [ix][iy][iz]): rho, ux, uy, uz, T, Pxy, Pxz, Pyz, sxx, syy, szz (deviatoric stresses), qx, qy, qz;
  `dsmc/standard_error`: their standard errors from independent blocks; `dsmc/walls`: momentum and energy given to the walls.

`square_d1_m055_hs_dsmc.h5`, `square_d1_m110_hs_dsmc.h5`: DSMC averages over 80 x 80 cells for the cases `cav_f1_hs` and `cav_f2_hs` of the benchmark.

`timings.csv`: cores, wall time, core-hours and largest memory of the runs, on the CPU cores of one laptop that also did other work.
