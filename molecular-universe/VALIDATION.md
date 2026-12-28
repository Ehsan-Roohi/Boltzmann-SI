# Validation

This report says how well the solvers of The Molecular Universe reproduce results that are known independently: exact solutions, kinetic theory, published data, and other methods. The equations are in [SCIENTIFIC_FOUNDATIONS.md](SCIENTIFIC_FOUNDATIONS.md), the sources in [REFERENCES.md](REFERENCES.md).

**93 of 93 checks pass. 112 of 112 automated tests pass.** The file is written by `tools/validation_report.py` from the output of the runs; no number in the tables was typed by hand. Last run: 2026-12-27.

| Solver | Used in chapters | Compared with | Largest difference |
|---|---|---|---|
| Molecular dynamics | 1, 2, 3, 6, 10 | kinetic theory: collision rate, free path, molecular chaos | 0.3 % |
| DSMC, collision step | 5, 7, 9, 10 | kinetic theory: collision rate | 0.1 % |
| DSMC, flows between plates | 7, 9, 10 | this project’s Boltzmann solutions | 0.9 % in friction and heat flux |
| DSMC, shock waves | 10 | published profiles | 0.3 % in density and temperature, 3.4 % in stress and heat flux |
| DSMC, cavity | 10 | published solution | 3.5 % in velocity, noise included |
| Spectral solver of the Boltzmann equation | 5, 10, 11 | exact solution | $1.1\times10^{-4}$ with 32³ velocities |
| Kinetic model (Shakhov) | 5, 7, 9, 10 | this project’s Boltzmann solutions | 3.3 %, the error of the model |
| Surrogate networks | 10, 11 | Boltzmann solutions they were not trained on | 0.2 % in friction and heat flux |

## What this report does not show

- The solvers are written for teaching and run in seconds. They are not a replacement for a production code, and none of the live results should be cited.
- Molecules are smooth spheres in all live solvers. Rotation, vibration and chemistry are left out, so air behaves as a monatomic gas in the collisions.
- Agreement with another solution of the same equation shows that the equation was solved correctly. It does not show how well the hard-sphere model describes a real gas.
- The published shock and cavity data come from Dr. Roohi’s own open benchmark. The comparison with this project’s independent Boltzmann solutions and with exact results does not depend on it.
- The graphics-card solver uses the BGK model with Prandtl number 1. For a given viscosity the model conducts a third less heat than a real monatomic gas.

## Automated tests

They run in about a minute with `npm test`.

| Property | Tested in |
|---|---|
| Conservation of mass | molecular dynamics, all nine DSMC schemes, closed box, full Boltzmann operator, learned operator |
| Conservation of momentum | molecular dynamics, all nine DSMC schemes, binary collisions, full Boltzmann operator |
| Conservation of energy | molecular dynamics, all nine DSMC schemes, binary collisions, elastic walls, full Boltzmann operator, learned operator |
| Maxwellian equilibrium | molecular dynamics from one common speed, DSMC from two streams, reciprocity of four wall models, zero of the collision operator |
| Speed statistics | mean, mean square and maximum of the distribution; textbook speeds of nitrogen; samplers |
| Mean free path | theory for air, molecular dynamics, DSMC |
| Collision frequency | molecular dynamics, all nine DSMC schemes, isotropic Boltzmann equation |
| Statistical convergence | noise of the cell temperature against the number of samples |

<details><summary>All tests</summary>

**boltzmann.test.ts**

- pass: the full collision operator, fast spectral method: agrees with the exact solution of Bobylev, Krook and Wu
- pass: the full collision operator, fast spectral method: conserves mass, momentum and energy
- pass: the full collision operator, fast spectral method: vanishes for a Maxwellian
- pass: the isotropic Boltzmann equation for hard spheres: conserves density and energy, and H never rises
- pass: the isotropic Boltzmann equation for hard spheres: has the collision rate of kinetic theory in equilibrium
- pass: the discrete velocity solver between two plates: gives the published velocity slip and temperature jump coefficients of the BGK model
- pass: the discrete velocity solver between two plates: keeps shear stress and energy flux constant across the gap
- pass: the discrete velocity solver between two plates: approaches free flight for large and Navier–Stokes for small Knudsen numbers

**collisions.test.ts**

- pass: binary collisions: conserve momentum and energy for any masses and angles
- pass: binary collisions: relate impact parameter and angle consistently
- pass: binary collisions: draw scattering angles from the law of the model
- pass: binary collisions: hard spheres and VHS spheres reproduce the reference viscosity
- pass: binary collisions: follow a Lennard-Jones path without losing energy

**data.test.ts**

- pass: stored solutions of the full Boltzmann equation between two plates: are converged, carry a constant flux and the mean density one
- pass: stored solutions of the full Boltzmann equation between two plates: are close to, but not the same as, the kinetic model equation
- pass: surrogate networks: reproduce Boltzmann solutions at Knudsen numbers they were not trained on
- pass: published data of the Boltzmann-SI benchmark: shock profiles start and end in the Rankine–Hugoniot states
- pass: published data of the Boltzmann-SI benchmark: the binary files have the size that their descriptions announce
- pass: precomputed small flows: thermal transpiration approaches the square root of the temperature ratio from above
- pass: precomputed small flows: the force on the vane rises to its free-flight value
- pass: text and structure: there are eleven chapters, each with explanations in steps or with a text for each level
- pass: text and structure: the build needs no server, no key and no other host
- pass: the page: describes every chapter in words, under the address of the chapter
- pass: the documents: write formulas in a way that GitHub does not change

**dsmc.test.ts**

- pass: collision step of DSMC: NTC with HS conserves mass, momentum and energy
- pass: collision step of DSMC: NTC with VHS conserves mass, momentum and energy
- pass: collision step of DSMC: NTC with VSS conserves mass, momentum and energy
- pass: collision step of DSMC: MFS with HS conserves mass, momentum and energy
- pass: collision step of DSMC: MFS with VHS conserves mass, momentum and energy
- pass: collision step of DSMC: MFS with VSS conserves mass, momentum and energy
- pass: collision step of DSMC: SBT with HS conserves mass, momentum and energy
- pass: collision step of DSMC: SBT with VHS conserves mass, momentum and energy
- pass: collision step of DSMC: SBT with VSS conserves mass, momentum and energy
- pass: collision step of DSMC: NTC with HS has the collision frequency of kinetic theory
- pass: collision step of DSMC: NTC with VHS has the collision frequency of kinetic theory
- pass: collision step of DSMC: NTC with VSS has the collision frequency of kinetic theory
- pass: collision step of DSMC: MFS with HS has the collision frequency of kinetic theory
- pass: collision step of DSMC: MFS with VHS has the collision frequency of kinetic theory
- pass: collision step of DSMC: MFS with VSS has the collision frequency of kinetic theory
- pass: collision step of DSMC: SBT with HS has the collision frequency of kinetic theory
- pass: collision step of DSMC: SBT with VHS has the collision frequency of kinetic theory
- pass: collision step of DSMC: SBT with VSS has the collision frequency of kinetic theory
- pass: collision step of DSMC: has the mean free path that defines the Knudsen number
- pass: a closed box: conserves mass and energy between elastic walls
- pass: a closed box: stays Maxwellian, and becomes Maxwellian from two opposing streams
- pass: a closed box: has noise that falls with the square root of the number of samples
- pass: flows: Couette flow: stress inside equals the drag on the walls and agrees with the kinetic model
- pass: flows: a shock wave keeps the fluxes of mass, momentum and energy

**fluid.test.ts**

- pass: Navier–Stokes: Couette flow without slip becomes linear with friction mu U/L for slow walls
- pass: Navier–Stokes: viscous heating gives the parabola of the exact solution for constant viscosity
- pass: Navier–Stokes: slip lowers the friction
- pass: shock waves: Mach 1.5: the jump conserves mass, momentum and energy
- pass: shock waves: Mach 2: the jump conserves mass, momentum and energy
- pass: shock waves: Mach 5: the jump conserves mass, momentum and energy
- pass: shock waves: Mach 10: the jump conserves mass, momentum and energy
- pass: shock waves: the Navier–Stokes profile connects the two states and is monotonic
- pass: shock waves: the shock gets thinner from Mach 1.5 to Mach 3

**kinetic-theory.test.ts**

- pass: numbers of the air: gives the CODATA Loschmidt constant and the density at 20 °C
- pass: numbers of the air: puts neighbours 3.4 nm apart
- pass: numbers of the air: reproduces the measured viscosity of nitrogen, oxygen and argon at 20 °C within 2 %
- pass: numbers of the air: gives a mean free path of nitrogen between 60 and 70 nm at one atmosphere
- pass: numbers of the air: makes a mixture of one gas with itself equal to the pure gas
- pass: Maxwell–Boltzmann distribution: is normalised and has the right mean, mean square and maximum
- pass: Maxwell–Boltzmann distribution: has the textbook speeds of nitrogen at 20 °C
- pass: Maxwell–Boltzmann distribution: has consistent density and cumulative function
- pass: Maxwell–Boltzmann distribution: special functions agree with known values
- pass: random sampling: draws normal and flux-weighted velocities from the right distributions
- pass: random sampling: draws the molecules of a stream that enter through a surface
- pass: random sampling: is reproducible

**lessons.test.ts**

- pass: the explanations beside the scenes: air: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: air: every formula can be typeset
- pass: the explanations beside the scenes: follow-a-molecule: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: follow-a-molecule: every formula can be typeset
- pass: the explanations beside the scenes: maxwell-boltzmann: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: maxwell-boltzmann: every formula can be typeset
- pass: the explanations beside the scenes: collisions: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: collisions: every formula can be typeset
- pass: the explanations beside the scenes: boltzmann-equation: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: boltzmann-equation: every formula can be typeset
- pass: the explanations beside the scenes: entropy: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: entropy: every formula can be typeset
- pass: the explanations beside the scenes: knudsen: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: knudsen: every formula can be typeset
- pass: the explanations beside the scenes: surfaces: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: surfaces: every formula can be typeset
- pass: the explanations beside the scenes: dsmc: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: dsmc: every formula can be typeset
- pass: the explanations beside the scenes: molecules-to-fluids: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: molecules-to-fluids: every formula can be typeset
- pass: the explanations beside the scenes: future: every topic has steps with a title and plain words for everyone
- pass: the explanations beside the scenes: future: every formula can be typeset
- pass: the explanations beside the scenes: every button in the history opens an explanation that exists
- pass: the explanations beside the scenes: the page in words and the README list them all (scripts/outline.ts writes both)

**molecular-dynamics.test.ts**

- pass: molecular dynamics of air, 6,500 molecules: conserves mass: every molecule stays in the box and none overlap
- pass: molecular dynamics of air, 6,500 molecules: conserves momentum to round-off
- pass: molecular dynamics of air, 6,500 molecules: conserves energy to round-off
- pass: molecular dynamics of air, 6,500 molecules: has the collision frequency of kinetic theory
- pass: molecular dynamics of air, 6,500 molecules: has the mean free path of kinetic theory
- pass: molecular dynamics of air, 6,500 molecules: keeps the Maxwell speed distribution for each species
- pass: approach to equilibrium: turns one speed for all molecules into Maxwell’s distribution
- pass: approach to equilibrium: returns to its starting half when every velocity is reversed

**networks.test.ts**

- pass: automatic differentiation: agrees with finite differences, also for the derivative of the network with respect to time
- pass: the physics-informed network: learns the exact relaxation from the equation alone, and conservation terms help
- pass: the learned collision operator: conserves density and energy after projection
- pass: the learned collision operator: is far closer to the Boltzmann operator than BGK on states it has not seen

**surfaces.test.ts**

- pass: reflection at a wall: specular leaves a gas in equilibrium with the wall in equilibrium (reciprocity)
- pass: reflection at a wall: diffuse leaves a gas in equilibrium with the wall in equilibrium (reciprocity)
- pass: reflection at a wall: Maxwell, 40 % diffuse leaves a gas in equilibrium with the wall in equilibrium (reciprocity)
- pass: reflection at a wall: CLL leaves a gas in equilibrium with the wall in equilibrium (reciprocity)
- pass: reflection at a wall: specular reflection conserves energy and tangential momentum
- pass: reflection at a wall: the CLL model has the accommodation coefficients that were asked for
- pass: reflection at a wall: the analytic CLL densities are normalised

</details>

## 1. Molecular dynamics

Chapters 1, 2, 3 and 6, the test of molecular chaos in chapter 5 and the atoms between sliding plates in chapter 10 use event-driven hard-sphere dynamics. Between collisions the motion is exact, so there is no time step and no integration error. The run below has 6,500 molecules of air at 20 °C and 1 atm in a periodic box.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Collisions of one molecule of air per nanosecond | 7.044 | 7.022 | within 0.6 % | pass |
| Mean free path averaged over all molecules (nm) | 65.79 | 66.02 | within 0.6 % | pass |
| Change of energy after 6 ns, relative | 2.6e-15 | 0 | below 1.0e-12 | pass |
| Change of momentum, relative to the thermal momentum | 2.4e-17 | 0 | below 1.0e-12 | pass |
| Speed distribution of nitrogen, chi-square probability | 0.56 | uniform on 0 to 1 | above 0.001 | pass |
| Collisions counted over collisions predicted from molecular chaos | 0.9992 | 1.000 | within 0.8 % | pass |

![Free paths and collision counts of the molecular dynamics](docs/validation/molecular-dynamics.png)

The measured mean free path and collision rate agree with theory within the statistical error. The lengths of free flights follow an exponential law only approximately: a fast molecule has a longer mean free path than a slow one.

## 2. The collision step of DSMC

Three schemes (NTC, MFS and SBT) are combined with three collision models (HS, VHS, VSS). Each count is compared with the rate that kinetic theory gives for the same density and temperature.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Collision frequency, NTC with HS, over theory | 1.001 | 1.000 | within 0.5 % | pass |
| Energy drift after 721 collisions per particle, NTC with HS | 1.1e-16 | 0 | below 1.0e-11 | pass |
| Collision frequency, NTC with VHS, over theory | 0.9987 | 1.000 | within 0.5 % | pass |
| Energy drift after 949 collisions per particle, NTC with VHS | 5.6e-16 | 0 | below 1.0e-11 | pass |
| Collision frequency, NTC with VSS, over theory | 0.9991 | 1.000 | within 0.5 % | pass |
| Energy drift after 922 collisions per particle, NTC with VSS | 7.8e-16 | 0 | below 1.0e-11 | pass |
| Collision frequency, MFS with HS, over theory | 0.9988 | 1.000 | within 0.5 % | pass |
| Energy drift after 719 collisions per particle, MFS with HS | 2.4e-15 | 0 | below 1.0e-11 | pass |
| Collision frequency, MFS with VHS, over theory | 1.000 | 1.000 | within 0.5 % | pass |
| Energy drift after 951 collisions per particle, MFS with VHS | 1.1e-16 | 0 | below 1.0e-11 | pass |
| Collision frequency, MFS with VSS, over theory | 1.000 | 1.000 | within 0.5 % | pass |
| Energy drift after 923 collisions per particle, MFS with VSS | 4.0e-15 | 0 | below 1.0e-11 | pass |
| Collision frequency, SBT with HS, over theory | 1.000 | 1.000 | within 0.5 % | pass |
| Energy drift after 720 collisions per particle, SBT with HS | 1.8e-15 | 0 | below 1.0e-11 | pass |
| Collision frequency, SBT with VHS, over theory | 1.000 | 1.000 | within 0.5 % | pass |
| Energy drift after 950 collisions per particle, SBT with VHS | 2.4e-15 | 0 | below 1.0e-11 | pass |
| Collision frequency, SBT with VSS, over theory | 0.9990 | 1.000 | within 0.5 % | pass |
| Energy drift after 922 collisions per particle, SBT with VSS | 1.6e-15 | 0 | below 1.0e-11 | pass |
| Exponent of the noise against the number of samples | -0.486 | -0.500 | within 0.03 | pass |
| Noise after one sample over the prediction for independent samples | 1.035 | 1.000 | within 8 % | pass |

![Collision rates of nine combinations, and statistical noise](docs/validation/dsmc.png)

The scatter of a cell temperature falls with the square root of the number of independent samples, as it must. That noise is present in every live DSMC view, and longer averaging is the only cure.

## 3. Relaxation of two streams: DSMC against the full Boltzmann equation

Two streams of hard spheres run against each other in uniform space. One curve is the solution of the full equation with this project’s spectral method, the other a DSMC run from the same start. Nothing is adjusted.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Largest difference of Tx/T between DSMC and the Boltzmann solution | 0.0036 | 0 | below 0.01 | pass |
| Largest rise of H between two stored instants | 0.0e+0 | 0 | none | pass |
| Drift of the density over the whole relaxation | 1.8e-6 | 0 | below 1.0e-4 | pass |
| Drift of the temperature over the whole relaxation | 1.7e-5 | 0 | below 1.0e-4 | pass |

![Anisotropy and H of two opposing streams](docs/validation/relaxation.png)

## 4. Deterministic solvers and gas data

The spectral collision operator is compared with the exact solution of Bobylev, Krook and Wu for Maxwell molecules. The discrete-velocity solver between plates is compared with the slip and jump coefficients of the BGK model and with free flight.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Collision integral of the exact solution of Bobylev, Krook and Wu, error at 32³ velocities | 1.1e-4 | 0 | below 3e-4 | pass |
| The same at 64³ velocities | 6.6e-10 | 0 | below the value at 32³ | pass |
| Velocity slip coefficient, BGK model | 1.0145 | 1.0162 | within 0.5 % | pass |
| Temperature jump coefficient, BGK model | 1.2994 | 1.3027 | within 0.5 % | pass |
| Friction at Kn = 450 over the exact free-flight value | 0.9982 | 1.000 | within 0.5 % | pass |
| Navier–Stokes shock at Mach 2, density ratio against Rankine–Hugoniot | 2.286 | 2.286 | within 0.3 % | pass |
| Navier–Stokes shock at Mach 5, density ratio against Rankine–Hugoniot | 3.571 | 3.571 | within 0.3 % | pass |
| Viscosity of nitrogen at 20 °C (µPa s), power law against the measured value | 17.46 | 17.57 | within 2 % | pass |

## 5. Couette flow and heat transfer from Kn = 0.1 to 10

Five methods for the same two problems, as chapter 10 shows them. The full Boltzmann equation was solved beforehand for hard spheres (plates that move at ±0.5 $v_0$ in the first case, plates at $T_0$ and 1.5 $T_0$ in the second). The network was trained at other Knudsen numbers than those shown.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Friction at Kn = 0.1: DSMC against the Boltzmann equation | 0.04744 | 0.04745 | within 1 % | pass |
| Friction at Kn = 0.2: DSMC against the Boltzmann equation | 0.08036 | 0.08000 | within 1 % | pass |
| Friction at Kn = 0.5: DSMC against the Boltzmann equation | 0.13605 | 0.13625 | within 1 % | pass |
| Friction at Kn = 1: DSMC against the Boltzmann equation | 0.17954 | 0.17980 | within 1 % | pass |
| Friction at Kn = 2: DSMC against the Boltzmann equation | 0.21607 | 0.21649 | within 1 % | pass |
| Friction at Kn = 5: DSMC against the Boltzmann equation | 0.24905 | 0.25021 | within 1 % | pass |
| Friction at Kn = 10: DSMC against the Boltzmann equation | 0.26389 | 0.26562 | within 1 % | pass |
| Heat flux at Kn = 0.1: DSMC against the Boltzmann equation | 0.04172 | 0.04168 | within 1 % | pass |
| Heat flux at Kn = 0.2: DSMC against the Boltzmann equation | 0.06344 | 0.06402 | within 1 % | pass |
| Heat flux at Kn = 0.5: DSMC against the Boltzmann equation | 0.09501 | 0.09541 | within 1 % | pass |
| Heat flux at Kn = 1: DSMC against the Boltzmann equation | 0.11524 | 0.11554 | within 1 % | pass |
| Heat flux at Kn = 2: DSMC against the Boltzmann equation | 0.13040 | 0.13061 | within 1 % | pass |
| Heat flux at Kn = 5: DSMC against the Boltzmann equation | 0.14340 | 0.14353 | within 1 % | pass |
| Heat flux at Kn = 10: DSMC against the Boltzmann equation | 0.14840 | 0.14931 | within 1 % | pass |

![Friction and heat flux against the Knudsen number](docs/validation/plates.png)

DSMC and the Boltzmann equation agree within 1 %. The Shakhov model lies 0.5 to 3 % below them. Navier–Stokes with slip is good at Kn = 0.1 and fails beyond; that it passes near the right friction around Kn = 1 is a coincidence, because its velocity profile is wrong there.

## 6. Normal shock waves

The live solver of chapter 10 against published profiles of the open Boltzmann-SI benchmark, for hard spheres. The stress and the heat flux are given in the benchmark’s units.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Mach 2: density against the published DSMC, L2 | 0.28 % | 0 | below 1 % | pass |
| Mach 2: temperature, L2 | 0.27 % | 0 | below 1 % | pass |
| Mach 2: normal stress, L2 | 2.64 % | 0 | below 6 % | pass |
| Mach 2: heat flux, L2 | 3.37 % | 0 | below 6 % | pass |
| Mach 5: density against the published deterministic solution, L2 | 0.24 % | 0 | below 1 % | pass |
| Mach 5: temperature, L2 | 0.22 % | 0 | below 1 % | pass |
| Mach 5: normal stress, L2 | 1.51 % | 0 | below 6 % | pass |
| Mach 5: heat flux, L2 | 1.73 % | 0 | below 6 % | pass |
| Mach 8: density against the published deterministic solution, L2 | 0.34 % | 0 | below 1 % | pass |
| Mach 8: temperature, L2 | 0.31 % | 0 | below 1 % | pass |
| Mach 8: normal stress, L2 | 2.70 % | 0 | below 6 % | pass |
| Mach 8: heat flux, L2 | 1.70 % | 0 | below 6 % | pass |

![Shock profiles at Mach 2, 5 and 8](docs/validation/shock.png)

## 7. Lid-driven cavity

The live solver against the published solution of the same benchmark at Kn = 0.89. The error is taken over all 1,600 cells, corners included. “Of which noise” is half the difference between two halves of the run.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Cavity at Kn 0.89, Mach 0.55: horizontal velocity, L2 over the whole box | 2.92 %, of which noise 1.77 % | 0 | below 3 % | pass |
| Cavity at Kn 0.89, Mach 0.55: vertical velocity, L2 over the whole box | 3.51 %, of which noise 2.40 % | 0 | below 4 % | pass |
| Cavity at Kn 0.89, Mach 0.55: temperature, L2 over the whole box | 6.79 %, of which noise 6.34 % | 0 | below 8 % | pass |
| Cavity at Kn 0.89, Mach 1.1: horizontal velocity, L2 over the whole box | 2.97 %, of which noise 1.04 % | 0 | below 3 % | pass |
| Cavity at Kn 0.89, Mach 1.1: vertical velocity, L2 over the whole box | 2.96 %, of which noise 1.45 % | 0 | below 4 % | pass |
| Cavity at Kn 0.89, Mach 1.1: temperature, L2 over the whole box | 3.35 %, of which noise 2.25 % | 0 | below 8 % | pass |

![Velocities and temperature on the centrelines of the cavity](docs/validation/cavity.png)

After the noise is taken out, 2 to 3 % remain in the velocity. Most of that sits in the two corners where the moving lid meets a wall at rest and the solution is singular.

## 8. Errors of cell size and time step

The laboratory of chapter 9 lets the reader choose cells and steps that are too large. Friction then rises. The curves are the leading errors of the viscosity of hard spheres (Alexander, Garcia and Alder 1998, with their 2000 erratum; Hadjiconstantinou 2000), turned into friction with slip at both walls.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Friction with cells of half a mean free path, over a fine run | 1.033 | 1.027 | within 1 % | pass |
| Friction with cells of one mean free path, over a fine run | 1.098 | 1.103 | within 1 % | pass |
| Friction with time steps of half a mean collision time, over a fine run | 1.028 | 1.028 | within 1 % | pass |
| Friction with time steps of one mean collision time, over a fine run | 1.065 | 1.064 | within 1 % | pass |
| Stress inside over drag on the walls, samples before and after the collisions | 0.9969 | 1.000 | within 1 % | pass |
| The same with half the time step | 0.9970 | 1.000 | within 1 % | pass |

![Friction for large cells and long time steps](docs/validation/cells-and-steps.png)

For cells the formula holds up to about one and a half mean free paths; beyond that the measured error stays below it. For time steps it holds up to about four mean collision times. The first two points of each series are compared in the table.

The last two rows concern sampling. If the flow is sampled only after the collisions, stress and heat flux come out low by a term that is linear in the time step. This project samples alternately before and after the collisions, which removes the term.

## 9. Two weak effects

The force on a heated vane and thermal transpiration are too weak to read off a short live run. The curves were computed beforehand with the same DSMC code and are shown next to the live run.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Force on the vane without any collisions over the exact value | 0.9922 | 1.000 | within 4 % | pass |
| Force on the vane at Kn = 5 and 15 over the exact free-flight value | 1.034 | 1.000 | within 5 % | pass |
| Pressure ratio at Kn = 30 over the ratio without any collisions, same slit | 0.9985 | 1.000 | within 1 % | pass |
| Pressure ratio without collisions for a slit of one tenth of the wall | 0.7319 | 0.7071 for a very small slit | 0 to 4 % above | pass |

![Vane force and transpiration against the Knudsen number](docs/validation/small-flows.png)

A slit whose height is a tenth of the chamber lets a few molecules through that remember the other side, so the ratio ends near 0.73 and not at 0.707.

## 10. Neural networks

The physics-informed network of chapter 11 is trained in the browser on the BGK equation, whose solution is known exactly. Four versions differ in what they are told. The learned collision operator and the two surrogate networks were trained beforehand on solutions of the Boltzmann equation and are tested on cases outside the training set.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Physics-informed network after 2,500 steps, initial state built in: error against the exact solution | 0.69 % | 0 | below 1 % | pass |
| Physics-informed network after 2,500 steps, initial state built in, with conservation: error against the exact solution | 0.40 % | 0 | below 1 % | pass |
| Learned collision operator, error on 400 new states | 0.71 % | BGK: 28.0 % | below 3 % | pass |
| Density and energy created by the learned operator after projection | 1.1e-15 | 0 | below 1.0e-10 | pass |
| Surrogate for Couette flow: largest flux error at 7 Knudsen numbers it was not trained on | 0.17 % | 0 | below 2 % | pass |
| Surrogate for heat transfer: largest flux error at 7 Knudsen numbers it was not trained on | 0.12 % | 0 | below 2 % | pass |

![Networks with and without built-in knowledge](docs/validation/networks.png)

A network that gets its initial state only as a penalty ends with an error of 10 to 16 % and, without a conservation term, loses a sixth of its mass. Building the initial state into the network brings the error below 1 %. The interface shows both.

## 11. The solver on the graphics card

Chapter 11 moves up to four million simulators on the graphics card. The collision model is BGK, not the Boltzmann operator. This check ran the same shaders on a software renderer.

| Check | Result | Reference | Tolerance | |
|---|---|---|---|---|
| Decay of a temperature difference between two directions, greatest distance from exp(−νt) | 0.0093 | 0 | below 0.01 | pass |
| Energy of the uniform gas after 3.5 relaxation times, change | 0.36 % | 0 | below 1 % (kept on average, not exactly) | pass |
| Density ahead of the cylinder without collisions, L2 against the exact integral | 1.39 % | 0 | below 2 % | pass |
| Density of the free stream at Kn = 0.05, Mach 5, from the inflow | 1.0012 | 1 | within 1 % | pass |
| Velocity of the free stream | 4.5643 | 4.5644 | within 0.5 % | pass |
| Temperature of the free stream | 1.0032 | 1 | within 1 % | pass |
| Highest temperature in the bow shock, between the jump and the total temperature | 9.12 | 8.68 to 9.33 | within 3 % of that range | pass |

![Three tests of the solver on the graphics card](docs/validation/graphics-card.png)

At Kn = 0.05 the shock is thick and the wall is cold. The density still has a short shoulder at the jump value before it rises towards the wall, and the temperature peaks between the jump and the total temperature. This check found an error in an earlier version: the density of the free stream was counted near the inlet, where at large Knudsen numbers molecules arrive that come back from the cylinder. It now follows from the number of simulators that enter.

## Run it again

```
npm install
npm test                          # automated tests, one minute
npm run validate                  # all comparisons, about 25 minutes on one core
npm run validate -- shock plates  # or only some of them
npm run build && node tools/gpu_check.mjs
python3 tools/validation_report.py
```

The names of the sections are `md`, `dsmc`, `relax`, `deterministic`, `plates`, `shock`, `cavity`, `steps`, `small` and `networks`.
