# Boltzmann-SI: Boltzmann Super Intelligence

Website: https://ehsan-roohi.github.io/Boltzmann-SI/

Research led by Ehsan Roohi (University of Massachusetts Amherst) on solving the Boltzmann equation for the molecular velocity distribution function f itself, in two ways: with deterministic solvers of the full collision integral (fast spectral, conservative projection, RaySpec and [boltzmannFoam](https://github.com/Ehsan-Roohi/boltzmannFoam)) and with physics-informed neural networks (PINNs). The networks are trained on the kinetic equation alone, with the part of f that is known exactly (equilibrium end states, wall Maxwellians, free-stream beams and the jumps between them) written into the formula. Every result is checked against direct simulation Monte Carlo (DSMC) or deterministic Boltzmann solutions.

## Results

| Problem | Page | Main result |
|---|---|---|
| Normal shock waves | [shocks](https://ehsan-roohi.github.io/Boltzmann-SI/shocks/) | Hard-sphere Boltzmann at Mach 30: all eight reported quantities within 0.34 % of a 48-member DSMC ensemble; BGK to Mach 50 and nitrogen (Rykov) to Mach 30, blind |
| Rarefied lid-driven cavity | [cavity](https://ehsan-roohi.github.io/Boltzmann-SI/cavity/) | BGK and hard-sphere Boltzmann, Kn 0.09 to 8.9, no field data; f jumps exactly across the corner characteristics |
| Hypersonic cylinder | [cylinder](https://ehsan-roohi.github.io/Boltzmann-SI/cylinder/) | Mach 10, Kn 0.25, 0.1, 0.05 and 0.01, full Boltzmann (VHS) by the fast spectral, conservative projection and DG fast spectral methods: drag within 0.21 % and heat load within 1.8 % of DSMC, with data files; neural-network solutions [on their own page](https://ehsan-roohi.github.io/Boltzmann-SI/cylinder/pinn/) |
| Sphere | [sphere](https://ehsan-roohi.github.io/Boltzmann-SI/sphere/) | Full hard-sphere Boltzmann equation at Mach 1 to 10 and three degrees of rarefaction, 15 cases with grid refinement: drag within 0.15 % and heat transfer within 0.4 % of DSMC, with data files; also a PINN on the Shakhov model |
| Thermal creep | [thermal-creep](https://ehsan-roohi.github.io/Boltzmann-SI/thermal-creep/) | Short channel between two reservoirs at Kn = 10: deterministic hard-sphere Boltzmann mass flow within 0.4 % of DSMC, with a measured error budget and open data |
| Cold-to-hot heat transfer | [cold-to-hot](https://ehsan-roohi.github.io/Boltzmann-SI/cold-to-hot/) | Which terms of the heat-flux balance carry heat up the temperature gradient in a cavity, a shock and around a cylinder |
| momentFoam | [momentFoam](https://ehsan-roohi.github.io/Boltzmann-SI/momentFoam/) | R13 and R26 equations on any OpenFOAM mesh ([source](https://github.com/Ehsan-Roohi/momentFoam)): published R13 and R26 solutions, where R26 helps and where it does not, shocks with a kinetic precursor, and cylinders and a sphere up to Mach 10 against DSMC |
| Choked ramp channel | [ramp](https://ehsan-roohi.github.io/Boltzmann-SI/ramp/) | Schematic of a narrowing channel with a Mach 3.2 argon inlet |
| Turbulence | [turbulence](https://ehsan-roohi.github.io/Boltzmann-SI/turbulence/) | Taylor–Green vortex at Re 100, 500 and 1600 with the full hard-sphere Boltzmann equation in three dimensions, without statistical noise: the loss of energy follows Navier–Stokes within 0.15 % of its maximum; with a film |
| Crookes radiometer | [radiometer](https://ehsan-roohi.github.io/Boltzmann-SI/radiometer/) | Why the rotor turns, and why it turned backwards in 39 of 65 recordings after the lamp went out: experiments, 3D DSMC and a Boltzmann solution of the middle section, and a hollow star-shaped rotor predicted to give two to three times the torque (manuscript in preparation) |
| Compensated collision disk | [collision-disk](https://ehsan-roohi.github.io/Boltzmann-SI/collision-disk/) | DSMC with Lennard–Jones and ab initio potentials without a cutoff: one event with one angle replaces all distant encounters, with the exact diffusion and viscosity cross-sections and 88 % fewer collisions in a Mach 10 cylinder flow; with a film (manuscript in revision) |
| The Molecular Universe | [molecular-universe](https://ehsan-roohi.github.io/Boltzmann-SI/molecular-universe/) | Interactive 3D laboratory for kinetic theory in the browser ([source](molecular-universe/), MIT licence): eleven chapters that explain, step by step, the way from single molecules to the Boltzmann equation, with live molecular dynamics, DSMC and neural networks, and a [validation report](molecular-universe/VALIDATION.md) |

The Molecular Universe is a program of its own. Its source is in [`molecular-universe/`](molecular-universe/) under the [MIT licence](molecular-universe/LICENSE), and `docs/molecular-universe/` is the finished build, written by `npm run release` in that folder.

The site is the static folder `docs/` (GitHub Pages). The earlier Boltzmann-AI site redirects here. Course materials are in [FlowMLLab](https://github.com/Ehsan-Roohi/FlowMLLab).

The search box of the site is the one script `docs/assets/search.js`. It reads the pages themselves when a visitor opens it, so there is no index to rebuild. A new page needs the script line in its head, as on the other pages, and a link from any page of the site.

The small Python package below keeps its import name `boltzmann_ai` for compatibility.

## Install and run

Use Python 3.10 or later. From the repository directory, run:

```sh
python -m pip install .
python -m boltzmann_ai maxwellian -2 -1 0 1 2
python -m boltzmann_ai publications
```

The installed command `boltzmann-ai` accepts the same arguments. The package uses the Python standard library at runtime.

## Equilibrium velocity distribution

For a gas at equilibrium, let `v` be one Cartesian component of molecular velocity, `u` the corresponding bulk velocity and `a = sqrt(k_B T / m)` its thermal standard deviation. The command accepts dimensionless values `c = (v - u) / a` and prints the probability density

```text
p(c) = exp(-c^2 / 2) / sqrt(2 pi).
```

The integral of `p(c)` over all real `c` is one. Its mean is zero and its variance is one. At `c = 0` the result is approximately 0.39894228. To recover a probability density per unit physical velocity, use `p(c) / a`. This is a one-component marginal. The three-dimensional speed distribution also includes the spherical volume factor.

## Normal shock end states

The function below predicts the downstream Mach number of a stationary plane normal shock in a calorically perfect gas. Use a finite upstream Mach number greater than one and a heat-capacity ratio greater than one (default 1.4). At Mach 2 with the default ratio it gives 0.57735027. It relates equilibrium conditions on opposite sides of the shock. Resolving the kinetic structure inside the shock requires a separate model.

```python
from boltzmann_ai.normal_shock import normal_shock_downstream_mach

print(normal_shock_downstream_mach(2.0))
```

The function and its default ratio are reproduced from [FlowMLLab at commit 385dc08](https://github.com/Ehsan-Roohi/FlowMLLab/blob/385dc08ef8fa1ceb3c1075d1ac7ef60d546cff38/flowmllab/gas_dynamics.py#L220-L228). Its [original MIT notice](third-party/FlowMLLab-LICENSE) accompanies the source and the wheel. That notice applies to the imported material.

## Research catalog

- **Kinetic PINNs and normal shocks.** Roohi's preprint compares predictions of steady planar shocks with independent kinetic reference solutions, including checks of higher-order moments. [arXiv preprint](https://arxiv.org/abs/2611.31996)
- **Neural closure for Fokker–Planck simulations.** Roohi's *Journal of Computational Physics* article evaluates a learned closure within a particle simulation. The internal-flow cases include planar Couette flow and a lid-driven cavity. [Journal article](https://doi.org/10.1016/j.jcp.2026.115261) · [Open preprint](https://arxiv.org/abs/2606.15622)

Related collaborative work on kinetic models of thermal cavity flows is maintained in the [BGK, Shakhov and DSMC cavity repository](https://github.com/Ehsan-Roohi/jfm-thermal-cavity-bgk-shakhov-dsmc).

## Adding research cases

The next candidates are the planar Couette verification case, the lid-driven cavity comparison and a one-dimensional normal-shock benchmark. For each imported case, record its originating publication or repository, version, contributors, redistribution terms, physical conditions and reference data. Keep the numerical inputs and units with the case so its results can be reproduced.
