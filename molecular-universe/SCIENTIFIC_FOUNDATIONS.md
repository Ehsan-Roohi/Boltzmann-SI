# Scientific foundations

This document states the physics behind The Molecular Universe: the definitions, the equations, the numerical methods, the origin of every number, and what has been simplified. The papers and books are listed in [REFERENCES.md](REFERENCES.md). How well the solvers reproduce known results is reported in [VALIDATION.md](VALIDATION.md).

## 1. What a particle on the screen stands for

The project keeps three things apart, and a label at the lower left of the screen always names the one in view.

| Name in the interface | Meaning | Where |
|---|---|---|
| **Molecule** | One physical molecule. Its path is computed by molecular dynamics at the number density that a gas has at the stated temperature and pressure. | Chapters 1, 2, 3, 6; the molecular-dynamics parts of 5 and 10 |
| **Simulator** | A computational particle of DSMC that stands for many molecules. It has the right statistics; no real molecule follows its path. | Chapters 5, 7, 9, 10, 11 |
| **Dot** | A mark that stands for a stated number of molecules and only shows how they fill space. | Chapter 1, between 1.8 µm and 140 nm of picture height |
| **Illustration** | A shape or a motion drawn by hand, a few particles placed so that one idea can be seen, or molecules moved for a demonstration. Where such particles fly and collide, their motion is computed exactly. | The room and the objects of chapter 1, "Gather them all", and the steps of chapters 4, 5, 6 and 8 that show single particles or a map of velocities |

No view shows all molecules of a macroscopic volume. The room of chapter 1 holds about $2.3\times10^{27}$; the largest molecular dynamics run here holds a few thousand.

## 2. Constants and gas data

Constants are the 2022 CODATA values; $k$, $N_A$ and the standard atmosphere are exact.

| Gas | $m$ (10⁻²⁷ kg) | $\mu$ at 273 K (10⁻⁵ Pa s) | $\omega$ | VSS $\alpha$ | Bond (Å) | Van der Waals radius (Å) |
|---|---|---|---|---|---|---|
| H₂ | 3.34 | 0.845 | 0.67 | 1.35 | 0.741 | 1.20 |
| He | 6.65 | 1.865 | 0.66 | 1.26 | | 1.40 |
| Ne | 33.5 | 2.975 | 0.66 | 1.31 | | 1.54 |
| N₂ | 46.5 | 1.656 | 0.74 | 1.36 | 1.098 | 1.55 |
| O₂ | 53.12 | 1.919 | 0.77 | 1.40 | 1.208 | 1.52 |
| Ar | 66.3 | 2.117 | 0.81 | 1.40 | | 1.88 |
| CO₂ | 73.1 | 1.380 | 0.93 | 1.61 | 1.16 | 1.70 |
| Kr | 139.1 | 2.328 | 0.80 | 1.32 | | 2.02 |
| Xe | 218.0 | 2.107 | 0.85 | 1.44 | | 2.16 |

Mass, viscosity, $\omega$ and $\alpha$: Bird (1994), appendix A. Bond lengths: Huber and Herzberg (1979). Van der Waals radii: Bondi (1964). Air is 78.084 % N₂, 20.9476 % O₂ and 0.934 % Ar by number (US Standard Atmosphere 1976); the remaining 0.04 % is left out.

**A molecular diameter is not a measured edge.** The diameters are computed, not tabulated: a hard sphere gets the size that reproduces the measured viscosity at the temperature in question, in the first Chapman–Enskog approximation,

$$d^2=\frac{5}{16}\thinspace\frac{\sqrt{mkT/\pi}}{\mu(T)},\qquad \mu(T)=\mu_{273}\left(\frac{T}{273\ \mathrm K}\right)^{\omega}.$$

For nitrogen at 20 °C this gives 3.72 Å. Another collision model needs another size for the same viscosity: at 273 K, 4.17 Å for a variable hard sphere and 4.11 Å for a variable soft sphere. The dumbbells of chapter 1 are drawn with bond lengths and van der Waals radii and serve the eye only.

## 3. A gas in equilibrium

| Quantity | Formula | Nitrogen, 20 °C, 1 atm |
|---|---|---|
| Number density | $n=p/kT$ | $2.50\times10^{25}$ m⁻³ |
| Distance between neighbours | $n^{-1/3}$ | 3.42 nm |
| Volume fraction | $\phi=\tfrac{\pi}{6}nd^3$ | $6.8\times10^{-4}$ |
| Excluded volume, van der Waals $b$ | $4\phi$ per unit volume | $2.7\times10^{-3}$ |
| Most probable, mean, root-mean-square speed | $\sqrt{2kT/m},\ \sqrt{8kT/\pi m},\ \sqrt{3kT/m}$ | 417, 471, 511 m/s |
| Mean free path, hard spheres | $\lambda=1/(\sqrt2\thinspace\pi d^2n)$ | 65 nm (66 nm for N₂ in air) |
| Collisions of one molecule | $\nu=\bar c/\lambda$ | $7.3\times10^{9}$ s⁻¹ ($7.1\times10^{9}$ for N₂ in air) |
| Distribution of speeds | $F(c)=4\pi c^2\left(\frac{m}{2\pi kT}\right)^{3/2}e^{-mc^2/2kT}$ | |

In a mixture a molecule of species $p$ collides at the rate $\nu_p=\sum_q n_q\thinspace\pi d_{pq}^2\thinspace\sqrt{8kT/\pi m_{pq}}$ with $d_{pq}=(d_p+d_q)/2$ and the reduced mass $m_{pq}$. Free paths follow, to a very good approximation, an exponential law.

"Gather the molecules" in chapter 1 moves them into a face-centred cubic stack, which fills $\pi/\sqrt{18}=74$ % of its volume, the densest packing of equal spheres. The move is an illustration and is labelled as one.

## 4. Binary collisions

With the relative velocity $\mathbf c_r=\mathbf v_1-\mathbf v_2$ and the velocity of the centre of mass $\mathbf v_m$,

$$\mathbf v_1'=\mathbf v_m+\frac{m_2}{m_1+m_2}\thinspace\mathbf c_r',\qquad \mathbf v_2'=\mathbf v_m-\frac{m_1}{m_1+m_2}\thinspace\mathbf c_r',\qquad |\mathbf c_r'|=|\mathbf c_r| ,$$

so momentum and energy are conserved for every deflection angle $\chi$. The models differ in $\chi(b)$ and in the cross-section $\sigma_T$:

| Model | Deflection | Cross-section |
|---|---|---|
| Hard sphere | $b=d\cos(\chi/2)$ | $\pi d^2$, constant |
| Variable hard sphere (Bird 1981) | $b=d\cos(\chi/2)$ | $\pi d^2$ with $d\propto c_r^{-(\omega-1/2)}$ |
| Variable soft sphere (Koura and Matsumoto 1991) | $b=d\cos^{\alpha}(\chi/2)$ | the same law with its own reference diameter |

VHS and VSS are not pictures of molecules. They are rules for drawing collisions at random that give the right viscosity, and in the case of VSS also the right diffusion. The Lennard-Jones paths of chapter 4 are integrated from Newton's equations and show what the models leave out.

## 5. The Boltzmann equation

$$\frac{\partial f}{\partial t}+\mathbf v\cdot\nabla_{\negthinspace\mathbf x}f+\mathbf a\cdot\nabla_{\negthinspace\mathbf v}f=Q(f,f),\qquad Q=\iint\left(f'f_1'-ff_1\right)c_r\thinspace\sigma\thinspace d\Omega\thinspace d\mathbf v_1 .$$

$f(\mathbf x,\mathbf v,t)\thinspace d\mathbf x\thinspace d\mathbf v$ is the number of molecules in a cell of the six-dimensional phase space. The equation holds for a dilute gas ($nd^3\ll1$) in which collisions involve two molecules, happen at a point, and find partners whose velocities are uncorrelated before they meet. That last assumption is **molecular chaos**. Lanford (1975) proved it from mechanics for hard spheres in the dilute limit, for a fraction of a mean free time.

- **Gain and loss.** $Q=Q^+-\nu f$. The loss term removes molecules with velocity $\mathbf v$ at the rate $\nu(\mathbf v)=\int c_r\sigma_Tf_1\thinspace d\mathbf v_1$, and the gain term $Q^+$ is the integral over $f'f_1'$. Both are counts per second and cannot be negative; both have the same integral over all velocities. In the program gain is always green and loss always red.
- **Invariants.** $\int\psi\thinspace Q\thinspace d\mathbf v=0$ for $\psi=1,\ \mathbf v,\ v^2$. These integrals are shown as computed and after a projection that removes the discretisation error.
- **Moments.** $n=\int f$, $n\mathbf u=\int\mathbf vf$, $\tfrac32nkT=\tfrac12m\int C^2f$, $P_{ij}=m\int C_iC_jf$, $q_i=\tfrac12m\int C^2C_if$ with $\mathbf C=\mathbf v-\mathbf u$.
- **Equilibrium.** $Q=0$ exactly when $\ln f$ is a combination of the invariants, that is, for a Maxwellian.
- **H-theorem.** $H=\int f\ln f\thinspace d\mathbf v$ cannot rise in a uniform gas.

What the views of chapter 5 compute: the sheared and heated layer and the released slab are live DSMC; the surfaces of $f$, $Q$, gain and loss come from the full operator (section 11.4); the test of molecular chaos counts collisions in molecular dynamics and compares them with $\tfrac12Nn\pi d^2\langle c_r\rangle$, evaluated from the velocities of random pairs. The first steps on phase space, streaming, force, collisions, gain and loss show one to five particles whose motion follows from the exact laws of flight and impact.

Phase space is drawn as one plane, position $x$ sideways and velocity $v_x$ upwards. The other four coordinates are summed over. The balance of a marked cell ("Three ways in, three ways out") is measured, not evaluated: in every time step the program counts the simulators in the cell after the push, after the flight and after the collisions, and the three differences are the three bars.

## 6. Entropy and time

The gas of chapter 6 is hard-sphere molecular dynamics between elastic walls. The entropy is Boltzmann's count for a coarse grid of 16 cells in $x$ and 12 in $v_x$:

$$\frac{S}{k}=\ln W,\qquad W=\frac{N!}{\prod_in_i!} .$$

With the same cells $H=\sum_ip_i\ln p_i$, $p_i=n_i/N$, equals $-S/Nk$ up to terms of order $1/n_i$. Nothing forces $S$ to rise. The dashed line is its mean over the occupation numbers of an ideal gas in equilibrium. The increase tends to $\ln2$ per molecule for free expansion into twice the volume when the cells hold many molecules; with a few molecules per cell it is smaller, and the line accounts for that.

**Reversal.** The velocities are reversed exactly, and the program solves the same equations again. A small error grows by about $\lambda/d$ per collision, here a factor near 60. In 16-digit arithmetic the way back exists for about three collisions per molecule. The interface reports how many molecules returned.

## 7. The Knudsen number

$\mathrm{Kn}=\lambda/L$ uses the hard-sphere mean free path everywhere in the interface. Solvers that define $\lambda$ by the VHS model convert. The rarefaction parameter of the kinetic equations is $\delta=p_0L/(\mu_0v_0)$ with $v_0=\sqrt{2kT_0/m}$, and for hard spheres $\delta=8/(5\sqrt\pi\thinspace\mathrm{Kn})$.

The limits 0.001, 0.1 and 10 between continuum, slip, transition and free molecular flow are conventions (Schaaf and Chambré 1961); nothing jumps there. Velocity slip and temperature jump are, in units of $\mu v_0/p$:

| | Velocity slip | Temperature jump |
|---|---|---|
| Maxwell (1879), Smoluchowski (1898) | 0.886 | 1.662 |
| Linearised Boltzmann equation, hard spheres (Sone 2007) | 0.987 | 1.890 |

Free flight between two diffuse walls has exact fluxes, with $T$ in units of $T_0$ and $U$ in units of $v_0$: $|P_{xy}|=\rho_0v_0^2\thinspace\Delta U/(2\sqrt\pi)$ for walls of equal temperature $T_0$, and $|q|=\rho_0v_0^3\sqrt{T_1T_2}\thinspace|\sqrt{T_2}-\sqrt{T_1}|/\sqrt\pi$ for walls at rest.

## 8. Gas and surface

Velocities are taken relative to the wall; $C_w^2=2kT_w/m$.

- **Specular.** The normal component changes sign.
- **Diffuse.** The molecule leaves with a flux-weighted Maxwellian at $T_w$, whatever it brought.
- **Maxwell.** A share $\alpha$ is reflected diffusely, the rest specularly.
- **Cercignani–Lampis–Lord.** Normal energy and tangential momentum are accommodated separately:

$$K_n=\frac{2v_n'}{\alpha_nC_w^2}\thinspace I_0\negthinspace\left(\frac{2\sqrt{1-\alpha_n}\thinspace v_nv_n'}{\alpha_nC_w^2}\right)\exp\negthinspace\left(-\frac{v_n'^2+(1-\alpha_n)v_n^2}{\alpha_nC_w^2}\right),$$

$$K_t=\frac{1}{\sqrt{\pi\beta}\thinspace C_w}\exp\negthinspace\left(-\frac{\left(v_t'-(1-\sigma_t)v_t\right)^2}{\beta C_w^2}\right),\qquad\beta=\sigma_t(2-\sigma_t).$$

All four obey reciprocity: a gas in equilibrium with the wall stays in equilibrium, which the tests check. An accommodation coefficient is measured in the interface as $(E_i-E_r)/(E_i-E_w)$. The preset values near 0.95, 0.85 and 0.45 for argon, nitrogen and helium are thermal accommodation coefficients measured on untreated surfaces by Trott and co-workers (2011), used here as the diffuse share of Maxwell's model.

The wall itself is not simulated. There is no lattice, no adsorption time and no roughness.

## 9. DSMC

One time step: move all simulators and apply the boundaries; sort them into cells; choose candidate pairs in each cell; accept some; give the accepted pairs new directions; sample.

- **No time counter, NTC** (Bird 1994). Each cell with $N$ simulators tests $\tfrac12N(N-1)F\Sigma\Delta t/V_c$ pairs and carries the fraction over. $\Sigma$ is the largest $\sigma_Tc_r$ that the cell has met so far. A pair is accepted with probability $\sigma_Tc_r/\Sigma$.
- **Majorant frequency, MFS** (Ivanov and Rogasinsky 1988). The same acceptance, with the number of trials drawn from exponential waiting times.
- **Simplified Bernoulli trials, SBT** (Stefanov 2011). Simulator $i$ of a cell meets one random partner among the $k$ that follow it, with probability $kF\sigma_Tc_r\Delta t/V_c$.

$F$ is the number of molecules per simulator.

**Errors.** Wagner (1992) proved convergence to the Boltzmann equation. For finite cells and steps the viscosity of a hard-sphere gas is too large by the factors $1+\tfrac{16}{45\pi}(\Delta x/\lambda)^2$ (Alexander, Garcia and Alder 1998, with erratum) and $1+\tfrac{16}{75\pi}(c_0\Delta t/\lambda)^2$, $c_0=\sqrt{2kT/m}$ (Hadjiconstantinou 2000; Garcia and Wagner 2000). Noise falls with the square root of the number of samples (Hadjiconstantinou and co-workers 2003).

**The instant of sampling matters.** Stress and heat flux build up during free flight and relax during the collision step. Sampled always after the collisions they come out too small by a term of first order in $\Delta t$. The solver samples alternately before and after the collisions, which removes that term. The validation report shows the effect.

## 10. The flows of chapter 10

| Flow | Definition | Exact limits shown |
|---|---|---|
| Couette | Plates at $T_0$ sliding with $\mp0.5\thinspace v_0$, hard spheres, diffuse | Navier–Stokes, free flight |
| Heat between plates | Plates at $T_0$ and $1.5\thinspace T_0$ | Navier–Stokes, free flight |
| Shock wave | Hard spheres, Mach 2 to 10; the frame follows the shock, whose position is computed from the mass in the domain. The landscape is $f(x,v_x)$, summed over $v_y$ and $v_z$. Thickness $\delta=(\rho_2-\rho_1)/\max(d\rho/dx)$ | Rankine–Hugoniot states |
| Driven cavity | Square, walls at $T_0$, lid velocity $U\sin^2(\pi x/L)$, hard spheres | |
| Into the vacuum | Slab of length $L_0$ released at $t=0$ next to a closed end; temperatures along and across the flow from the spread of $v_x$ and of $v_y,v_z$ | Free flight; rarefaction wave of the Euler equations |
| Thermal transpiration | Two chambers at 250 K and 500 K joined by a slit | $p_1/p_2=\sqrt{T_1/T_2}$ in free flight, for a very small slit |
| Radiometer | Thin vane, one face at 450 K, the other at 300 K, in a square chamber at 300 K | $F/p_0A=\tfrac12(\sqrt{T_h/T_c}-1)$ in free flight |

The motion of the gas around the vane is a hundred times slower than the molecules, and the push along its height is a small difference of two large pressures. Neither can be seen in a live run of some minutes. The arrows for them come from long runs of the same solver at Kn = 0.1, 0.5 and 3, and the scene says so.

The molecular dynamics of the two plate flows uses argon at several atmospheres in a gap of some tens of nanometres. The Knudsen number is the same as in the other methods; the pressure is the price for a gap that holds enough molecules. Above Kn = 2 the gap would be only a few dozen atoms wide, and the interface says that no run is available.

The flows with two space dimensions (cavity, transpiration, radiometer) are infinitely long in the third. The vane is therefore a strip and not a disk.

## 11. Numerical methods

1. **Molecular dynamics.** Event driven, without a time step: the time of each collision is the root of a quadratic equation. Local clocks, cell lists, one scheduled event per molecule and a binary heap (Rapaport 1980; Lubachevsky 1991).
2. **DSMC.** Section 9. Uniform cells, exact flight, walls treated along the path. Written for one and two space dimensions and three velocity components.
3. **Kinetic model equation.** The Shakhov model ($\mathrm{Pr}=2/3$) or BGK ($\mathrm{Pr}=1$) between two plates, discrete velocities, transport along characteristics, Anderson acceleration of the fields. The curve is always labelled "kinetic model" and never "Boltzmann equation".
4. **Full collision operator.** The fast spectral method of Mouhot and Pareschi (2006) in the form of Gamba, Haack, Hauck and Hu (2017), with $32^3$ velocities. It is used for the relaxation of two streams (chapter 5) and, in a C++ program in `tools/boltzmann1d`, for the plate flows. Mass, momentum and energy are restored by the smallest correction in the least-squares sense; the size of the correction is shown.
5. **Isotropic gas.** For distributions that depend only on speed the collision integral of hard spheres reduces to two integrals over energy, which the project solves on a grid that maps onto itself. Density and energy are conserved to round-off, and $H$ falls monotonically.
6. **Navier–Stokes.** Plate flows with $\mu\propto T^\omega$ and variable conductivity, with and without slip; the structure of a shock as a boundary-value problem.
7. **Physics-informed network.** The equation $\partial_tf=\nu(M[f]-f)$ in one velocity dimension, starting from two humps. The network receives no solution data. Its loss is the mean square of the residual, with the time derivative from automatic differentiation, plus terms for the initial state and for the conserved moments if chosen. "Built in" means $f=f_0+(1-e^{-t})\thinspace g(v)\thinspace N(t,v)$, which satisfies the initial state by construction. The exact solution $M+(f_0-M)e^{-\nu t}$ is used only to measure the error.
8. **Learned collision operator.** A network of 48–96–96–48 units is trained on states and exact collision terms of the isotropic hard-sphere gas and predicts the correction to BGK. The projection removes the density and energy that it would create, together with those that appear where a negative value is cut off, so that both stay constant to round-off.
9. **Surrogates.** Two small networks map the Knudsen number and the position to velocity, temperature, density and flux. They are trained on full Boltzmann solutions at eight Knudsen numbers and tested at seven others. Chapter 11 also shows the velocity network outside its training range and divides its friction by a reference: Navier–Stokes with slip below Kn = 0.085, the Boltzmann solutions in between, free flight above Kn = 45.
10. **Solver on the graphics card.** Up to several million simulators past a cylinder in WebGL 2. Collisions follow the BGK model, so the Prandtl number is 1, and momentum and energy are conserved on average rather than exactly. The interface states both.

## 12. Where each result comes from

| View | Origin |
|---|---|
| Chapter 1, room and objects | Room modelled and lit for this project; sizes are real, shapes illustrative |
| Chapter 1, molecules; chapters 2, 3, 6 | Live molecular dynamics |
| Chapter 3, curve; levels of the plots | Analytical; for isotropic starts also a live deterministic Boltzmann solution |
| Chapter 4 | Exact kinematics; Lennard-Jones paths integrated live |
| Chapter 5, layers and phase space | Live DSMC; reference moments from the live kinetic model; steps with single particles: exact flight and impact |
| Chapter 5, collision integral | Precomputed with the full operator; can be repeated on the reader's device on a smaller grid |
| Chapter 7 | Live DSMC, live kinetic model, analytical Navier–Stokes |
| Chapter 8 | Live sampling of the wall models; analytical densities |
| Chapter 9 | Live DSMC; reference from a finely resolved DSMC run computed beforehand |
| Chapter 10, Couette and heat | Live molecular dynamics, live DSMC, live kinetic model, precomputed full Boltzmann, analytical Navier–Stokes, trained network evaluated live |
| Chapter 10, shock and cavity | Live DSMC; deterministic Boltzmann and network curves published in Boltzmann-SI, repacked without change |
| Chapter 10, vacuum, transpiration, radiometer | Live DSMC; curves against Kn, and the motion around the vane, precomputed with the same solver; analytical limits |
| Chapter 11 | Networks trained live or beforehand as stated; published results from Boltzmann-SI |

## 13. Simplifications to keep in mind

- Collisions are those of monatomic molecules. Nitrogen and oxygen do not exchange rotational energy here; the turning of the dumbbells in chapter 1 has a thermal rate but no influence on the motion.
- Molecular dynamics uses hard spheres. Attraction between molecules appears only in chapter 4.
- Heating the gas in chapter 3 rescales all velocities at once. A real gas is heated through its walls.
- Spheres are often drawn larger than life. The factor is stated beside the scene.
- Colour scales are fixed by physics, not by the picture: speed relative to the mean speed, temperature relative to a stated reference.
- The mill on the desk of the opening room turns at a steady pace for the eye. The simulated vane is in chapter 10.
- The shock and cavity of the live solver are run with far fewer simulators than a research calculation would use. The noise that remains is part of the lesson.

## 14. History

Dates, titles and quotations were checked against the original papers where these are accessible and otherwise against Brush and Hall (2003), Uffink's article in the Stanford Encyclopedia of Philosophy, Gallis (2019) and Garcia (2025). Each entry of the history sheet names its source. The project covers Bernoulli, Clausius, Loschmidt, Maxwell, Boltzmann, Crookes, Reynolds, Zermelo, Knudsen, Chapman, Enskog, Alder and Wainwright, Bird, Cercignani and Lampis, Lord, and Wagner.
