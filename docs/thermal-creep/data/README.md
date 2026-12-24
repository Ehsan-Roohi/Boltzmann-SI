# Thermal creep at Kn = 10: data

Data behind https://ehsan-roohi.github.io/Boltzmann-SI/thermal-creep/

Geometry: channel of gap h = 1 um and length 5 h between two 10 h x 10 h reservoirs.
Reservoir 1: T1 = 300 K, p1 = 696.749675 Pa. Reservoir 2: T2 = 1.21 T1, p2 = 0.88 p1.
Hard spheres, Kn = 10 at reservoir 1. D5: diffuse channel walls with linear wall temperature. S3: specular channel walls.

Mass flow per unit depth is divided by rho1 * h * sqrt(2 R T1), with sqrt(2 R T1) = 353.4764643646427 m/s.
DSMC reference values: D5 0.019035596, S3 0.047721797.

| File | Content |
|---|---|
| mass_flow_runs.csv | Every deterministic run: r (mesh has 65 r^2 upper-half cells), N (N^3 velocity points), angular rule, velocity cutoff, cell-average mass flow, mean face flux, difference of the cell average from DSMC, iterations, run time on one laptop GPU. The two series were run with different batch settings, so their times are not comparable. |
| low_memory_run.csv | Case D5, r = 4, N = 56, 3x6, solved with the earlier solver on the laptop GPU and with its low-memory version on six CPU cores of the same laptop. Same mesh, scheme and stopping rule. Memory in units of 10^9 bytes; for the CPU run it is that of the whole process. |
| D5_boltzmann_fields.csv, S3_boltzmann_fields.csv | Cell centres x, y and sizes dx, dy in units of h (upper half, y from the centreline; channel at 10 < x < 15), then n, ux, uy, uz, T, p in units of n1, sqrt(2 R T1), T1, p1. D5: r = 6, N = 56, 3x6. S3: r = 4, N = 56, 3x6. |
| D5_dsmc_channel.dat, S3_dsmc_channel.dat | DSMC time-averaged fields in the 100 x 20 channel cells, SI units; columns are listed in the file header. x and y start at the lower left of reservoir 1. |
| dsmc_block_means.csv | DSMC mass flow averaged over consecutive blocks of 1,000 time steps. |
| dsmc_repeats.csv | Eight repeated DSMC runs: SPARTA with an independently written input, 500 x 220 cells, about 2.1 million simulated molecules, time step 4 ps, four seeds per case, 720,000 steps (D5) and 420,000 steps (S3). mean_mass_flow is the dimensionless mass flow averaged over the 1,000 steps that end at last_step. The start-up is included; the page discards the first 60 blocks. |
| *_axial_*.csv | Pressure and axial velocity averaged across the gap, against distance from the channel inlet. |
| *_midsection_*.csv | Axial velocity across the gap, averaged over 2.25 <= x/h <= 2.75. |
| shakhov_all_kn.csv | Section 5. Shakhov model, six cases (S1, S2, S3 specular; D4, D3, D5 diffuse; T2/T1 and p2/p1 in the file), Kn = 1 to 30, p1 = 6967.49675/Kn Pa. Dimensionless mass flow of the particle solution, deterministic cell-average mass flow on meshes r = 4, 8, 16 (half-range Gauss-Legendre quadrature, 40 nodes per half-range, cutoff 6.5), first-order mesh limit 2 C(16) - C(8), and its difference from the particle value in percent. |
| hard_sphere_all_kn.csv | Section 5. Hard spheres, 13 conditions. DSMC mass flow, deterministic Boltzmann estimate (one r = 4 run plus the corrections named in the last column, each measured separately), difference in percent. |
