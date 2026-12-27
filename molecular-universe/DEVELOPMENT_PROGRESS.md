# Development progress

This file is the memory of the project. It says what exists, why it was built that way, what is known to be imperfect, and how to go on. Update it at the end of every working session.

## State

Version 1.0, 27 December 2026. All eleven chapters work at three levels. All automated tests and all validation checks pass (see [VALIDATION.md](VALIDATION.md)). Published on the same day under the MIT licence at https://ehsan-roohi.github.io/Boltzmann-SI/molecular-universe/.

| Phase | Content | State |
|---|---|---|
| 1 Research | Sources read and checked, 81 DOIs resolved, foundations written | done |
| 2 Foundation | Engine, camera, particle drawing, room, interface, molecular dynamics, DSMC, kinetic and Boltzmann solvers | done |
| 3 Chapters 1 to 4 | Air, one molecule, speeds, collisions | done |
| 4 Chapters 5 to 8 | The equation, entropy, Knudsen number, surfaces | done |
| 5 Chapters 9 to 11 | DSMC, seven flows, networks and the graphics card | done |
| 6 View tools | Free flight, slices, exploded views, layers, presentation, export | done |
| 7 Checking | Tests, validation report, inspection of every view on a wide screen, a tablet and a phone, upright and sideways | done |

## Decisions and their reasons

**Science**

- One definition of the mean free path everywhere: hard spheres, $\lambda=1/(\sqrt2\thinspace\pi d^2n)$, with the diameter that reproduces the viscosity. It keeps the Knudsen number of all methods comparable.
- Molecular dynamics is event-driven. There is no time step, energy is kept to round-off, and velocities can be reversed exactly. Reversal still fails after about 100 ps, because round-off grows from collision to collision; chapter 6 uses this as a lesson and does not hide it.
- DSMC samples alternately before and after the collisions. Sampling only after them makes stress and heat flux too small by a term linear in the time step.
- Scenes with walls of different temperature start from the Navier–Stokes profile at uniform pressure. A uniform start sends a pressure wave through the gas that takes long to die out.
- Navier–Stokes is shown with and without slip, so that it is not made to look worse than it is.
- Weak effects (radiometer, transpiration) carry a precomputed curve next to the noisy live value.
- Results that were not computed are named as missing, with the reason, instead of being drawn.

**Design**

- Colour belongs to the physics: speed, temperature, sign, method. The interface itself is white on navy.
- The chapter path at the bottom is the zigzag of a molecule. Particles travel from one chapter to the next.
- A label always says what a particle stands for. It cannot be switched off except with the whole interface.
- The room is a Blender scene whose light was path-traced once and stored in textures. The browser only draws it.

**Technology**

- The page holds a description of every chapter in plain words. The search of the Boltzmann-SI site and search engines read it, and a browser without WebGL 2 shows it.
- WebGL 2 with instanced impostor spheres (one quad per sphere, exact ray–sphere hit in the fragment shader), so 100,000 spheres stay smooth.
- WebGPU was left for later. WebGL 2 runs on every device today, and a second path would have doubled the shaders to be checked.
- No framework for the interface. State is small, and each chapter owns its instruments.
- Long calculations run in a worker or in slices of a few milliseconds per frame.

## Known limits

- Molecules are smooth spheres in all live solvers. No rotation, vibration, chemistry or quantum effects.
- The solver on the graphics card uses the BGK model (Prandtl number 1), not the Boltzmann operator.
- The cavity has no molecular dynamics and no Navier–Stokes curve; the interface says why.
- Frame rates were measured only on a software renderer. They have to be checked on real graphics cards, above all the setting `Ultra` and four million simulators in chapter 11. **More, Measure this computer** lists the rates and copies them as text, so that anyone can send them.
- All chapters, the tour, the export and the speed test were run in Chrome, Firefox 162 and WebKitGTK 2.52 (the engine of Safari), on Linux and with software rendering. Safari itself, on a Mac and on an iPhone, still needs a test.

## How to go on

```
npm install && npm run dev          # work with live reload
npm test                            # after every change in src/physics
npm run validate -- shock           # one part of the comparison, results in validation/parts/
node tools/shot.mjs plan.json       # pictures from a headless browser, for checking by eye
node tools/controls.mjs             # moves every slider and presses every button, reports errors
```

The last two need a finished build and Playwright: `npm run build`, then `npm install --no-save playwright` and `npx playwright install chromium`. Set `CHROME` to use another browser.

A plan for `tools/shot.mjs` is a list of steps, for example:

```json
{ "w": 1440, "h": 860, "steps": [
  { "eval": "await app.goto('entropy')", "ticks": 90, "wait": 300, "out": "entropy.png" } ] }
```

`app` is the running application, `ticks` advances it by fixed time steps, `out` names the picture.

To add a flow to chapter 10, write a class that extends `Problem` in `src/chapters/fluids/` and register it in `ch10.ts`. To add a chapter, extend `Chapter` and register it in `src/main.ts`; the path, the index, the tour and the export pick it up by themselves.

## Log

- **27 Dec 2026, first half.** Research, references, physics modules with their checks, engine, room, chapters 1 to 11, first complete build.
- **27 Dec 2026, second half.** View tools; correction of the DSMC sampling; full Boltzmann solutions for both plate flows; surrogate networks (friction and heat flux within 0.2 % on unseen cases); 86 tests; validation report; layouts for phones, upright and sideways, and for tablets; tour captions with their own space; saved pictures with labels; free-stream density of the graphics-card solver now follows from the inflow; Navier–Stokes with slip in chapter 10.
- **27 Dec 2026, evening.** Speed test for the visitor's own computer; checks in Firefox and WebKit, drop-down lists drawn by the page because WebKit showed them as white boxes; chapters described in words for search and for browsers without WebGL 2; MIT licence and notices; first public version.
