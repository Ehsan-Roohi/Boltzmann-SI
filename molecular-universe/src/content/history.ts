export interface HistoryEntry {
  lesson: string;
  /** Optional one-based slide number within the lesson. */
  slide?: number;
  year: string;
  who: string;
  text: string;
  src: string;
  /** chapter, and the explanation in it, that shows what the entry is about */
  see?: { id: string; topic?: string; step?: number; label: string };
}
const doi = (d: string, t: string) => `<a href="https://doi.org/${d}" target="_blank" rel="noopener">${t}</a>`;

/** Every date and claim is sourced; see REFERENCES.md. */
export const history: HistoryEntry[] = [
  {
    lesson: 'air/zoom',
    slide: 1,
    year: '1738',
    who: 'Daniel Bernoulli and the molecular origin of pressure',
    text: 'Even when the air in this room seems still, molecules keep hitting the walls, floor and ceiling. Could these invisible impacts explain air pressure? In 1738, Daniel Bernoulli proposed just that in _Hydrodynamica_. He pictured tiny particles striking a piston. At a fixed temperature, squeezing the gas into half the volume doubles the rate of impacts per unit area and doubles the pressure. This explains Boyle’s law. Bernoulli’s model also linked pressure to the square of particle speed at fixed density. This early step toward the kinetic theory of gases attracted little attention for more than a century.',
    src: `Bernoulli, <cite>Hydrodynamica</cite> (Strasbourg, 1738), section X. Discussed in ${doi('10.1142/p281', 'Brush and Hall (2003)')}.`,
    see: { id: 'maxwell-boltzmann', label: 'See molecules in motion' },
  },
  {
    lesson: 'maxwell-boltzmann/sort',
    year: '1857',
    who: 'Rudolf Clausius computes how fast molecules move',
    text: 'He finds mean speeds of 461 m/s for oxygen, 492 m/s for nitrogen and 1844 m/s for hydrogen at the melting point of ice. The meteorologist C. H. D. Buys-Ballot objects: if molecules are that fast, why does a smell take minutes to cross a room?',
    src: doi('10.1002/andp.18571760302', 'Clausius, Annalen der Physik 176, 353 (1857)'),
  },
  {
    lesson: 'follow-a-molecule/averages',
    year: '1858',
    who: 'Clausius answers with the mean free path',
    text: 'Molecules have a finite size, so they collide and are turned aside again and again. He introduces the average distance between collisions. Fast molecules therefore travel slowly from place to place.',
    src: doi('10.1002/andp.18581811005', 'Clausius, Annalen der Physik 181, 239 (1858)'),
    see: { id: 'follow-a-molecule', topic: 'averages', label: 'Follow one molecule' },
  },
  {
    lesson: 'maxwell-boltzmann/sort',
    year: '1860',
    who: 'James Clerk Maxwell brings in probability',
    text: 'Reading Clausius, Maxwell stops asking for the speed of a molecule and asks how speeds are distributed. Proposition IV of his _Illustrations_ gives the law that carries his name. The same paper predicts that the viscosity of a gas does not depend on its density, which surprised him and which he later confirmed by experiment.',
    src: `${doi('10.1080/14786446008642818', 'Maxwell, Philosophical Magazine 19, 19 (1860)')}; experiment in ${doi('10.1098/rstl.1866.0013', 'Phil. Trans. R. Soc. 156, 249 (1866)')}.`,
    see: { id: 'maxwell-boltzmann', topic: 'sort', step: 2, label: 'Watch the law appear' },
  },
  {
    lesson: 'air/zoom',
    slide: 4,
    year: '1865',
    who: 'Josef Loschmidt estimates the size of a molecule',
    text: 'In 1865, Josef Loschmidt combined the mean free path with the volume of the condensed gas to estimate the effective diameter of the molecules that make up air. His result, about one nanometre, was a few times too large but was the first sound estimate. The number of molecules per unit volume of an ideal gas at standard temperature and pressure is now called the Loschmidt constant.',
    src: `See ${doi('10.1142/p281', 'Brush and Hall (2003)')}.`,
    see: { id: 'air', topic: 'empty', step: 1, label: 'Gather the molecules of a room' },
  },
  {
    lesson: 'boltzmann-equation/moments',
    year: '1867',
    who: 'Maxwell writes equations of transfer',
    text: 'He follows how mass, momentum and energy are carried by molecules and changed by collisions, and finds that the calculation closes exactly for molecules that repel as the inverse fifth power of distance. These _Maxwell molecules_ are still used to test solvers, including the ones in this project.',
    src: doi('10.1098/rstl.1867.0004', 'Maxwell, Phil. Trans. R. Soc. 157, 49 (1867)'),
  },
  {
    lesson: 'boltzmann-equation/equation',
    year: '1872',
    who: 'Ludwig Boltzmann writes his equation',
    text: 'In _Weitere Studien über das Wärmegleichgewicht unter Gasmolekülen_ he gives one equation for the change of the distribution function by flight and by collision. From it he shows that a quantity he calls $E$, now written $H$, can only decrease, and stops at Maxwell’s distribution.',
    src: doi('10.1007/978-3-322-84986-1_3', 'Boltzmann, Wiener Berichte 66, 275 (1872), reprinted'),
    see: { id: 'boltzmann-equation', label: 'Take the equation apart' },
  },
  {
    lesson: 'molecules-to-fluids/vane',
    year: '1874',
    who: 'William Crookes and a mill turned by light',
    text: 'Vanes blackened on one side spin in a partly evacuated bulb when light falls on them. The cause was argued over for years. It is a rarefied-gas effect: it vanishes in a good vacuum and in dense gas.',
    src: `${doi('10.1098/rstl.1874.0015', 'Crookes, Phil. Trans. R. Soc. 164, 501 (1874)')}; review by ${doi('10.1016/j.vacuum.2012.02.006', 'Ketsdever et al. (2012)')}.`,
    see: { id: 'molecules-to-fluids', topic: 'vane', label: 'Simulate the vane' },
  },
  {
    lesson: 'entropy/reverse',
    year: '1876',
    who: 'Loschmidt’s paradox',
    text: 'Reverse every velocity, says Loschmidt, and the gas must retrace its path, so $H$ must rise. Mechanics has no preferred direction of time. Boltzmann replies in 1877 that such states exist and are overwhelmingly improbable, and connects entropy with counting. The formula $S = k\\log W$ on his tombstone is one that he never wrote in that form.',
    src: `Boltzmann (1877), translated by ${doi('10.3390/e17041971', 'Sharp and Matschinsky (2015)')}; <a href="https://plato.stanford.edu/entries/statphys-Boltzmann/" target="_blank" rel="noopener">Uffink, Stanford Encyclopedia of Philosophy</a>.`,
    see: { id: 'entropy', topic: 'reverse', label: 'Reverse time yourself' },
  },
  {
    lesson: 'surfaces/wall',
    year: '1879',
    who: 'Reynolds and Maxwell look at the wall',
    text: 'Osborne Reynolds shows that gas creeps through a porous plug from cold to hot, and names it thermal transpiration. Maxwell, in his last paper, treats the reflection of molecules at a surface as part diffuse and part specular, and derives velocity slip.',
    src: `${doi('10.1098/rstl.1879.0078', 'Reynolds (1879)')}; ${doi('10.1098/rstl.1879.0067', 'Maxwell (1879)')}.`,
    see: { id: 'surfaces', topic: 'between', label: 'Bounce molecules off a wall' },
  },
  {
    lesson: 'entropy/reverse',
    year: '1896',
    who: 'Zermelo’s objection from recurrence',
    text: 'Ernst Zermelo, then Planck’s assistant, points out that a finite mechanical system returns arbitrarily close to its initial state. Boltzmann answers that for a visible amount of gas the wait is beyond any meaning.',
    src: '<a href="https://plato.stanford.edu/entries/statphys-Boltzmann/" target="_blank" rel="noopener">Uffink, Stanford Encyclopedia of Philosophy</a>.',
  },
  {
    lesson: 'knudsen/kn',
    year: '1909',
    who: 'Martin Knudsen measures flow without collisions',
    text: 'In narrow tubes and at low pressure he finds the regime in which molecules meet walls and hardly one another. The ratio of mean free path to size is now the Knudsen number.',
    src: doi('10.1002/andp.19093330106', 'Knudsen, Annalen der Physik 333, 75 (1909)'),
    see: { id: 'knudsen', topic: 'kn', label: 'Change the Knudsen number' },
  },
  {
    lesson: 'molecules-to-fluids/couette',
    year: '1916',
    who: 'Sydney Chapman and David Enskog reach fluid mechanics',
    text: 'Working independently in England and Sweden, they expand the distribution about the local Maxwellian and obtain viscosity, heat conduction and diffusion from the law of force. Enskog’s 1917 dissertation at Uppsala became the standard route. Both predicted thermal diffusion, which Chapman and F. W. Dootson observed in 1917.',
    src: `${doi('10.1098/rsta.1916.0006', 'Chapman, Phil. Trans. R. Soc. A 216, 279 (1916)')}; Enskog, <cite>Kinetische Theorie der Vorgänge in mässig verdünnten Gasen</cite> (Uppsala, 1917).`,
    see: { id: 'molecules-to-fluids', topic: 'couette', step: 3, label: 'Compare the theories' },
  },
  {
    lesson: 'collisions/meet',
    year: '1957',
    who: 'Alder and Wainwright follow hard spheres by computer',
    text: 'Berni Alder and Thomas Wainwright solve the motion of colliding hard spheres event by event. The molecular dynamics in this project descends from that method.',
    src: doi('10.1063/1.1730376', 'Alder and Wainwright, J. Chem. Phys. 31, 459 (1959)'),
  },
  {
    lesson: 'dsmc/idea',
    year: '1963',
    who: 'Graeme Bird simulates the gas by chance',
    text: 'Bird lets each computed particle stand for many molecules, moves them exactly and draws their collisions at random with the right rate. His note was first rejected, he recalled, because the referee took it for molecular dynamics. The direct simulation Monte Carlo method became the main tool of rarefied gas dynamics.',
    src: `${doi('10.1063/1.1710976', 'Bird, Physics of Fluids 6, 1518 (1963)')}; the anecdote is from <a href="https://arxiv.org/abs/2501.07785" target="_blank" rel="noopener">Garcia (2025)</a>.`,
    see: { id: 'dsmc', topic: 'idea', label: 'Step through DSMC' },
  },
  {
    lesson: 'surfaces/between',
    year: '1971',
    who: 'Carlo Cercignani and Maria Lampis describe the wall',
    text: 'They construct a scattering kernel for gas and surface that respects detailed balance and has separate accommodation of normal energy and tangential momentum. R. G. Lord gave the sampling rule that made it practical for DSMC in 1991. Cercignani’s books shaped the modern theory of the Boltzmann equation.',
    src: `${doi('10.1080/00411457108231440', 'Cercignani and Lampis (1971)')}; ${doi('10.1063/1.858076', 'Lord (1991)')}; ${doi('10.1007/978-1-4612-1039-9', 'Cercignani (1988)')}.`,
    see: { id: 'surfaces', topic: 'between', step: 1, label: 'Try the kernel' },
  },
  {
    lesson: 'dsmc/errors',
    year: '1992',
    who: 'Wolfgang Wagner proves that DSMC solves the Boltzmann equation',
    text: 'In the limit of many particles, small cells and small steps, Bird’s method converges to a solution of the Boltzmann equation.',
    src: doi('10.1007/BF01055714', 'Wagner, J. Stat. Phys. 66, 1011 (1992)'),
  },
  {
    lesson: 'future/train',
    year: 'Today',
    who: 'Deterministic solvers and learned ones',
    text: 'Fast spectral methods now evaluate the collision integral directly, and neural networks are trained on the equation itself. Both are at work in the last two chapters, next to published results from the Boltzmann-SI project at UMass Amherst.',
    src: `${doi('10.1090/S0025-5718-06-01874-6', 'Mouhot and Pareschi (2006)')}; ${doi('10.1016/j.jcp.2018.10.045', 'Raissi et al. (2019)')}; <a href="https://ehsan-roohi.github.io/Boltzmann-SI/" target="_blank" rel="noopener">Boltzmann-SI</a>.`,
    see: { id: 'future', topic: 'train', step: 2, label: 'Train a network' },
  },
];
