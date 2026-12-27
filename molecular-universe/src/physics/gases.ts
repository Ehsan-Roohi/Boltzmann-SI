import { KB, NA } from './constants';

/**
 * Molecular data.
 *
 * Mass, viscosity at 273 K and viscosity index: Bird (1994), Molecular Gas Dynamics and the Direct
 * Simulation of Gas Flows, Appendix A, table A1. VSS exponent alpha: table A3.
 * Diameters are NOT tabulated here. They are computed from the viscosity, because that is what a
 * "molecular diameter" means in kinetic theory: the size a model molecule needs in order to
 * reproduce a measured transport coefficient.
 * Bond lengths: Huber & Herzberg (1979), as listed by NIST. Van der Waals radii: Bondi (1964).
 */
export interface Gas {
  id: string;
  name: string;
  formula: string; // plain text with unicode subscripts
  m: number; // kg
  muRef: number; // Pa s at TREF
  omega: number; // viscosity index, mu ~ T^omega
  alpha: number; // VSS scattering exponent
  zeta: number; // rotational degrees of freedom
  bond?: number; // m, internuclear distance for diatomics
  rvdw: number; // m, van der Waals radius of one atom
  atoms: 1 | 2 | 3;
}

export const TREF = 273; // K, reference temperature of Bird's tables

const A = 1e-10;
export const GASES: Record<string, Gas> = {
  N2: {
    id: 'N2',
    name: 'Nitrogen',
    formula: 'N₂',
    m: 46.5e-27,
    muRef: 1.656e-5,
    omega: 0.74,
    alpha: 1.36,
    zeta: 2,
    bond: 1.0977 * A,
    rvdw: 1.55 * A,
    atoms: 2,
  },
  O2: {
    id: 'O2',
    name: 'Oxygen',
    formula: 'O₂',
    m: 53.12e-27,
    muRef: 1.919e-5,
    omega: 0.77,
    alpha: 1.4,
    zeta: 2,
    bond: 1.2075 * A,
    rvdw: 1.52 * A,
    atoms: 2,
  },
  Ar: {
    id: 'Ar',
    name: 'Argon',
    formula: 'Ar',
    m: 66.3e-27,
    muRef: 2.117e-5,
    omega: 0.81,
    alpha: 1.4,
    zeta: 0,
    rvdw: 1.88 * A,
    atoms: 1,
  },
  He: {
    id: 'He',
    name: 'Helium',
    formula: 'He',
    m: 6.65e-27,
    muRef: 1.865e-5,
    omega: 0.66,
    alpha: 1.26,
    zeta: 0,
    rvdw: 1.4 * A,
    atoms: 1,
  },
  Ne: {
    id: 'Ne',
    name: 'Neon',
    formula: 'Ne',
    m: 33.5e-27,
    muRef: 2.975e-5,
    omega: 0.66,
    alpha: 1.31,
    zeta: 0,
    rvdw: 1.54 * A,
    atoms: 1,
  },
  Kr: {
    id: 'Kr',
    name: 'Krypton',
    formula: 'Kr',
    m: 139.1e-27,
    muRef: 2.328e-5,
    omega: 0.8,
    alpha: 1.32,
    zeta: 0,
    rvdw: 2.02 * A,
    atoms: 1,
  },
  Xe: {
    id: 'Xe',
    name: 'Xenon',
    formula: 'Xe',
    m: 218.0e-27,
    muRef: 2.107e-5,
    omega: 0.85,
    alpha: 1.44,
    zeta: 0,
    rvdw: 2.16 * A,
    atoms: 1,
  },
  H2: {
    id: 'H2',
    name: 'Hydrogen',
    formula: 'H₂',
    m: 3.34e-27,
    muRef: 0.845e-5,
    omega: 0.67,
    alpha: 1.35,
    zeta: 2,
    bond: 0.7414 * A,
    rvdw: 1.2 * A,
    atoms: 2,
  },
  CO2: {
    id: 'CO2',
    name: 'Carbon dioxide',
    formula: 'CO₂',
    m: 73.1e-27,
    muRef: 1.38e-5,
    omega: 0.93,
    alpha: 1.61,
    zeta: 2,
    bond: 1.16 * A,
    rvdw: 1.7 * A,
    atoms: 3,
  },
};

/** Dry air by mole fraction: US Standard Atmosphere (1976), the three major species. */
export const AIR = { N2: 0.78084, O2: 0.209476, Ar: 0.00934 };

/** Viscosity by the power law through the 273 K value. */
export const viscosity = (g: Gas, T: number) => g.muRef * Math.pow(T / TREF, g.omega);

/** Hard-sphere diameter that reproduces the viscosity at temperature T (Chapman-Enskog, first approximation). */
export const dHS = (g: Gas, T: number) =>
  Math.sqrt(((5 / 16) * Math.sqrt((g.m * KB * T) / Math.PI)) / viscosity(g, T));

/** VHS reference diameter at TREF (Bird 1994, eq. 4.62). */
export const dVHS = (g: Gas) =>
  Math.sqrt(
    (15 * Math.sqrt(Math.PI * g.m * KB * TREF)) / (2 * Math.PI * (5 - 2 * g.omega) * (7 - 2 * g.omega) * g.muRef),
  );

/** VSS reference diameter at TREF (Bird 1994, eq. 4.62 generalised with alpha). */
export const dVSS = (g: Gas) => {
  const a = g.alpha;
  return Math.sqrt(
    (5 * (a + 1) * (a + 2) * Math.sqrt(Math.PI * g.m * KB * TREF)) /
      (4 * a * Math.PI * (5 - 2 * g.omega) * (7 - 2 * g.omega) * g.muRef),
  );
};

export const molarMass = (g: Gas) => g.m * NA; // kg/mol

// Characteristic speeds of a Maxwellian
export const cMostProbable = (m: number, T: number) => Math.sqrt((2 * KB * T) / m);
/** Mean speed. */
export const cMean = (m: number, T: number) => Math.sqrt((8 * KB * T) / (Math.PI * m));
/** Root-mean-square speed. */
export const cRms = (m: number, T: number) => Math.sqrt((3 * KB * T) / m);
/** Speed of sound; zeta counts the rotational degrees of freedom. */
export const soundSpeed = (g: Gas, T: number) => Math.sqrt((((5 + g.zeta) / (3 + g.zeta)) * KB * T) / g.m);

/** Hard-sphere mean free path 1/(sqrt2 pi d^2 n). */
export const mfpHS = (d: number, n: number) => 1 / (Math.SQRT2 * Math.PI * d * d * n);
/** VHS equilibrium mean free path (Bird 1994, eq. 4.65). */
export const mfpVHS = (g: Gas, n: number, T: number) =>
  Math.pow(T / TREF, g.omega - 0.5) / (Math.SQRT2 * Math.PI * dVHS(g) ** 2 * n);
/** Mean free path from viscosity, the hard-sphere definition mu = (5 pi/32) rho cbar lambda. */
export const mfpFromViscosity = (mu: number, m: number, n: number, T: number) =>
  (32 * mu) / (5 * Math.PI * n * m * cMean(m, T));

export interface MixtureComponent {
  m: number;
  d: number;
  n: number;
}
/** Equilibrium hard-sphere collision frequency of species p in a mixture (Bird 1994, eqs 4.74-4.76). */
export function mixtureCollisionRate(p: number, comps: MixtureComponent[], T: number): number {
  let nu = 0;
  for (const q of comps) {
    const dpq = 0.5 * (comps[p].d + q.d);
    const mr = (comps[p].m * q.m) / (comps[p].m + q.m);
    nu += q.n * Math.PI * dpq * dpq * Math.sqrt((8 * KB * T) / (Math.PI * mr));
  }
  return nu;
}
