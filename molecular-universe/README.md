# The Molecular Universe

**From individual molecules to the Boltzmann equation.** An interactive 3D laboratory for the kinetic theory of gases, created by Dr. Ehsan Roohi, University of Massachusetts Amherst.

**Open it: [ehsan-roohi.github.io/Boltzmann-SI/molecular-universe](https://ehsan-roohi.github.io/Boltzmann-SI/molecular-universe/).** It runs in the browser. Nothing has to be installed.

![The opening room](docs/screens/room.jpg)

The visitor starts in a quiet room, falls into a sunbeam, passes a pollen grain and soot, and arrives among single molecules of nitrogen, oxygen and argon. From there eleven connected chapters lead to the Boltzmann equation, to DSMC, and to networks that learn the equation. Almost everything that moves is computed while you watch.

| | Chapter | What runs in it |
|---|---|---|
| 1 | The air around you | Continuous zoom from 3 m to half a nanometre; hard-sphere molecular dynamics of air at the chosen temperature and pressure |
| 2 | Follow a single molecule | The same dynamics from the outside, from behind and from on board; collision history with replay |
| 3 | The Maxwell–Boltzmann distribution | Relaxation of four starting distributions; molecules arranged in space, by speed or by velocity |
| 4 | Binary molecular collisions | HS, VHS and VSS scattering, Lennard-Jones paths, conservation to round-off |
| 5 | The Boltzmann equation | Every term can be clicked; physical, velocity and phase space side by side; the full collision operator |
| 6 | Entropy and the arrow of time | Free expansion, coarse-grained entropy, Boltzmann's H, reversal of all velocities |
| 7 | The Knudsen number | DSMC and kinetic-model solutions between plates from continuum to free flight |
| 8 | Gas and surface | Specular, diffuse, Maxwell and Cercignani–Lampis–Lord reflection |
| 9 | How DSMC works | Nine operations one at a time, then a working solver with cells and time steps you can spoil; NTC, MFS and SBT |
| 10 | From molecules to fluid mechanics | Couette flow, heat transfer, shock wave, cavity, expansion into vacuum, thermal transpiration, radiometer; each by several methods |
| 11 | The future of kinetic theory | A physics-informed network trained in the browser, a learned collision operator, surrogate networks, published results, and up to four million simulators on the graphics card |

Three levels (everyone, undergraduate, graduate) change the text, the equations and some of the instruments. A guided tour of 56 steps runs through all chapters. The presentation mode shows it in large type for a lecture hall.

| | |
|---|---|
| ![Single molecules of air](docs/screens/molecules.jpg) | ![The Boltzmann equation](docs/screens/boltzmann.jpg) |
| ![Averaging in DSMC](docs/screens/dsmc.jpg) | ![The inside of a shock wave](docs/screens/shock.jpg) |

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22.12 or later.

```
git clone --depth 1 https://github.com/Ehsan-Roohi/Boltzmann-SI
cd Boltzmann-SI/molecular-universe
npm install
npm run dev        # development server with live reload
npm test           # automated tests, about one minute
npm run build      # finished site in dist/
npm run preview    # look at the finished site
```

The site is static. It needs no server program, no key and no other host. The browser needs WebGL 2. All chapters were checked in Chrome, in Firefox 162 and in WebKit, the engine of Safari.

## Put a new version online

GitHub Pages serves the folder `docs/` of this repository. The program there is a finished build of this folder:

```
npm test
npm run release    # builds, then replaces ../docs/molecular-universe
```

Look at the changes, commit and push them. The site is up to date a minute or two later. All paths are relative, so the program also works on any other static host: copy the contents of `dist/`.

## Controls

| Action | Mouse and keyboard | Touch |
|---|---|---|
| Turn | drag | one finger |
| Zoom | wheel | pinch |
| Pan | right-drag, or Shift and drag | two fingers |
| Start and stop time | Space | button |
| Chapters, tour steps | arrow keys | the path at the bottom |
| Level | 1, 2, 3 | tabs |
| View: slices, exploded view, layers | V | button |
| Free flight | G, then W A S D Q E and drag | on-screen pad |
| Presentation, bare picture | F, H | |
| Save a picture or data | S | button |
| Reset the experiment | R | button |

Saved data are CSV files that carry the parameters of the run and the source of every column.

**Quality.** The program picks one of four settings and lowers the resolution when frames take too long. Under More you can choose another, or press **Measure this computer**: six scenes run for about half a minute, the rate of each is listed, and the setting that fits is chosen. The settings are `Low` for phones (12,000 simulators), `Medium`, `High`, and `Ultra` for workstation graphics (160,000 simulators, 16,000 molecules). The solver on the graphics card in chapter 11 has its own control, up to four million.

## What a particle on the screen is

A label at the lower left always says it: a **molecule** computed by molecular dynamics, a **simulator** of DSMC that stands for many molecules, a **dot** that stands for a stated number, or an **illustration**. No view shows every molecule of a macroscopic gas. Every curve names its source in the legend: live, analytical, precomputed with this project's solvers, or published.

## Documents

| File | Contents |
|---|---|
| [SCIENTIFIC_FOUNDATIONS.md](SCIENTIFIC_FOUNDATIONS.md) | Definitions, equations, methods, gas data, history, simplifications |
| [VALIDATION.md](VALIDATION.md) | Comparison of every solver with exact, published or independent results |
| [REFERENCES.md](REFERENCES.md) | Books, papers and data, with DOIs |
| [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) | State of the work, decisions, and how to continue |
| [ROADMAP.md](ROADMAP.md) | What could come next |

## How the code is organized

```
index.html              page and loading screen
src/main.ts             start; registers the chapters
src/app/                frame of the application: layout, tours, sheets, export, view tools
src/chapters/           one file per chapter; fluids/ holds the flows of chapter 10
src/content/            history and the page "What you are looking at"
src/physics/            solvers and formulas; no drawing, no DOM; everything here is tested
src/solvers/            ready-made cases (slab, shock, cavity, slit, vane) and the background worker
src/engine/             drawing: particles, lines, labels, camera, room, solver on the graphics card
src/ui/                 sliders, plots, equations
public/data/            precomputed and published solutions; public/room/ baked light of the room
tests/                  automated tests
scripts/, validation/   comparison runs and their results
tools/                  programs that made the precomputed data, the networks, the room and the report
```

`src/physics` does not import anything from the drawing code, so the solvers can be used in Node, in a worker or in another project.

| Solver | File |
|---|---|
| Event-driven hard-sphere molecular dynamics | `physics/edmd.ts` |
| DSMC: NTC, majorant frequency, simplified Bernoulli trials; HS, VHS, VSS | `physics/dsmc.ts` |
| Full Boltzmann operator, fast spectral method | `physics/fsm.ts` |
| Isotropic Boltzmann equation | `physics/isotropic.ts` |
| Discrete-velocity solver for the BGK and Shakhov models | `physics/dvm1d.ts` |
| Navier–Stokes between plates and in a shock | `physics/ns.ts`, `physics/shock.ts` |
| Wall reflection | `physics/gsi.ts` |
| Networks, automatic differentiation, physics-informed training | `physics/nn.ts`, `physics/pinn.ts` |
| Learned collision operator, surrogate networks | `physics/learned.ts`, `physics/surrogate.ts` |
| Particle BGK solver on the graphics card | `engine/gpugas.ts` |

## Make the precomputed data again

| File | Made by |
|---|---|
| `plates-boltzmann.json` | `tools/boltzmann1d/couette.cpp` (full Boltzmann equation, C++), then `tools/data/collect_plates.py` |
| `plates-network.json` | `tools/train/plates.py` |
| `operator-network.json` | `tools/train/learned_operator.py` |
| `relax.bin`, `small-flows.json`, `src/data/couette-fine.json` | scripts in `scripts/` |
| `bsi-shock.json`, `bsi-cavity.bin` | `tools/data/pack_boltzmann_si.py` from the open Boltzmann-SI benchmark |
| `public/room/` | `tools/room/` (Blender 5 as a Python module, `pip install bpy`; path-traced light baked into textures) |

`VALIDATION.md` is written by `tools/validation_report.py` after `npm run validate`.

## Licence

The code and the texts are published under the [MIT licence](LICENSE), © 2026 Ehsan Roohi. You may use, change and pass them on, also in a course or in a product, if the copyright notice stays with them. If the program helps your teaching or research, please name it: *E. Roohi, The Molecular Universe, version 1.0, 2026, https://ehsan-roohi.github.io/Boltzmann-SI/molecular-universe/*.

Parts by others keep their own licences, listed in [public/licenses.txt](public/licenses.txt): three.js and KaTeX (MIT licence), the typeface Commissioner and the handwriting fonts Caveat and Kalam (SIL Open Font License), PocketFFT (BSD licence). The published shock and cavity data come from Dr. Roohi's open benchmark [Boltzmann-SI](https://ehsan-roohi.github.io/Boltzmann-SI/).
