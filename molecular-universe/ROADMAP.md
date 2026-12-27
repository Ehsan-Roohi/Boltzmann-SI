# Roadmap

Ideas for the next versions, in the order in which they would help most. Each item says what it would take. Nothing here is promised, and nothing here is part of version 1.0.

## First

1. **Test on real hardware.** Safari on a Mac, Chrome and Edge on Windows; an integrated GPU, an NVIDIA laptop, an iPhone, an iPad and a mid-range Android phone. **More, Measure this computer** lists the frame rates and copies them; adjust `QUALITY` in `src/engine/stage.ts` with the results.
2. **Read-through by a second kinetic theorist**, above all chapters 5, 8 and 10 at the graduate level.
3. **A class or two as test audience.** Watch where people stop, then shorten.
4. **Archive and DOI.** Tag the release and archive it on Zenodo so that it can be cited.

## Physics

- **Rotational energy** for nitrogen and oxygen (Borgnakke–Larsen in DSMC, rough or linear rotors in molecular dynamics). Air would get its true heat capacity.
- **Mixtures between plates**: diffusion, and thermal diffusion as the effect that Chapman and Enskog predicted before it was seen.
- **Moment equations (R13, R26)** as a further method in chapter 10, between Navier–Stokes and the Boltzmann equation.
- **Measured and ab initio potentials.** Scattering angles from the argon potential next to HS, VHS and VSS in chapter 4.
- **Navier–Stokes and molecular dynamics for the cavity**, so that no row in chapter 10 stays empty.
- **Light and vanes**: a turning radiometer with several vanes instead of one fixed cross-section.

## Computing

- **WebGPU.** Compute shaders in WGSL for DSMC with the hard-sphere collision operator instead of BGK, sorted cell lists on the graphics card, and ten million simulators or more on a workstation. WebGL 2 stays as the fallback.
- **WebAssembly with SIMD** for the spectral collision operator, so that the space-dependent Boltzmann equation can be solved live and not only the uniform one.
- **Three-dimensional flow** past a sphere or a small satellite.

## Learning from data

- **Networks for the cavity and the shock**, trained like those for the plates, with the training set stated on the screen.
- **A page where visitors train the surrogate themselves** on a few Boltzmann solutions and see it fail outside the training range.
- **New results of the Boltzmann-SI project** as they are published. `tools/data/pack_boltzmann_si.py` already reads its data files.

## Teaching

- **Worksheets** for one 50-minute class per chapter, with questions that can only be answered by an experiment on the screen.
- **Links to a prepared state**: a web address that carries level, sliders and camera.
- **Spoken tours and more languages.** All texts are in `src/chapters` and `src/content` and can be moved into language files.
- **Descriptions of the scenes for screen readers**, beyond the labels that exist today.
- **Virtual reality** through WebXR. The camera already flies freely; the particle shader needs a version for two eyes.
