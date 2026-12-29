import summary from '../data/validation-summary.json';

const SOURCE = 'https://github.com/Ehsan-Roohi/Boltzmann-SI';
const rows = summary.rows.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('');

/** The explanation behind the badge: what a drawn particle is, and where each curve comes from. */
export const scienceHtml = `
<div class="cols">
<div><h3>Three kinds of particle</h3>
<p><b>A molecule.</b> In molecular dynamics each sphere is one physical molecule. The box is some tens of nanometres wide and holds the number that a real gas has at that temperature and pressure.</p>
<p><b>A simulator.</b> In DSMC each particle stands for many molecules, sometimes billions. It moves like a molecule and collides with the right statistics, but no real molecule follows its path.</p>
<p><b>A dot.</b> Where a view holds too many molecules to draw, each dot stands for a stated number of them and only shows how they fill space.</p>
<p>The label at the lower left always says which one you are looking at. No view shows every molecule of a macroscopic gas.</p></div>
<div><h3>Where the curves come from</h3>
<p>Every curve is marked as a live solver, a result computed beforehand with the solvers of this project, an exact solution, published data, or an illustration. Live solvers run in your browser: event-driven molecular dynamics, DSMC, a discrete-velocity method, a fast spectral method for the Boltzmann collision operator, Navier–Stokes and neural networks. Published data come from the open benchmark of the Boltzmann-SI project.</p>
<p>The molecular diameter is not a measured edge. It is the size a hard sphere needs to reproduce the measured viscosity.</p></div>
</div>`;
export const aboutHtml = `
<div>
<p>Created by Dr. Ehsan Roohi, Department of Mechanical and Industrial Engineering, University of Massachusetts Amherst. Research site: <a href="https://ehsan-roohi.github.io/Boltzmann-SI/" target="_blank" rel="noopener">Boltzmann-SI</a>.</p>
<p>The code is open under the MIT licence: <a href="${SOURCE}/tree/main/molecular-universe" target="_blank" rel="noopener">source on GitHub</a>. Read the <a href="${SOURCE}/blob/main/molecular-universe/SCIENTIFIC_FOUNDATIONS.md" target="_blank" rel="noopener">equations</a>, the <a href="${SOURCE}/blob/main/molecular-universe/REFERENCES.md" target="_blank" rel="noopener">references</a> and the <a href="${SOURCE}/blob/main/molecular-universe/VALIDATION.md" target="_blank" rel="noopener">validation report</a>. Parts by others keep <a href="./licenses.txt" target="_blank" rel="noopener">their own licences</a>.</p></div>
`;
export const validationHtml = `
<h3>How far the solvers agree with known results</h3>
<div class="wide"><table class="agree"><thead><tr><th>Solver</th><th>Compared with</th><th>Largest difference</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>${summary.checks[0]} of ${summary.checks[1]} comparisons and ${summary.tests[0]} of ${summary.tests[1]} automated tests pass. The live solvers are written for teaching. They are not a replacement for a production code.</p>`;
