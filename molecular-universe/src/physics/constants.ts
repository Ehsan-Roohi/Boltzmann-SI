/** Exact SI defining constants (2019 revision) and derived values. */
export const KB = 1.380649e-23; // J/K, exact
export const NA = 6.02214076e23; // 1/mol, exact
export const RU = KB * NA; // J/(mol K)
export const ATM = 101325; // Pa, exact
export const EV = 1.602176634e-19; // J, exact
export const H_PLANCK = 6.62607015e-34; // J s, exact
export const T_ZERO_C = 273.15; // K
/** Loschmidt constant: number density of an ideal gas at 273.15 K and 101 325 Pa. */
export const LOSCHMIDT = ATM / (KB * T_ZERO_C);

/** Ideal gas law, molecules per cubic metre. */
export const numberDensity = (p: number, T: number) => p / (KB * T);
/** Mean spacing between molecules, n^(-1/3). */
export const meanSpacing = (n: number) => Math.cbrt(1 / n);
