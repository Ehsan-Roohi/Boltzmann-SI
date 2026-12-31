import { h, fmt } from '../ui/dom';
import { REDUCED } from '../engine/rig';
import type { App } from '../app/app';
import './lengths.css';

// The three drawings use independent scales. The path illustrates flights,
// while the displayed mean comes from the equilibrium gas model.
const defs = `<defs>
<radialGradient id="len-blue" cx=".32" cy=".2" r=".84">
<stop stop-color="#f8ffff"/><stop offset=".09" stop-color="#a8d7ff"/><stop offset=".4" stop-color="#5a89ed"/><stop offset=".88" stop-color="#172969"/><stop offset="1" stop-color="#568bdc"/></radialGradient>
<radialGradient id="len-gold" cx=".33" cy=".22" r=".85">
<stop stop-color="white"/><stop offset=".24" stop-color="#ffe794"/><stop offset=".65" stop-color="#ffb628"/><stop offset="1" stop-color="#a75800"/></radialGradient>
<linearGradient id="len-glass" x2="1" y2="1"><stop stop-color="#75ebff" stop-opacity=".35"/><stop offset="1" stop-color="#368ddc" stop-opacity=".04"/></linearGradient>
</defs>`;
const sphere = `${defs}<circle cx="90" cy="58" r="48" stroke="#90c0ff" fill="url(#len-blue)"/>
<path d="M43 58H137" stroke="white" stroke-width="2"/><path fill="white" d="M43 58l9 -5v10zM137 58l-9 -5v10z"/>`;
const cube = `<g stroke="#75deff" stroke-width="1.3" stroke-linejoin="round" fill="url(#len-glass)">
<path d="M46 23L77 5L136 14L105 32Z"/><path d="M105 32L136 14V74L105 92Z"/>
<path d="M46 23L105 32V92L46 83Z"/>
<path opacity=".5" stroke-dasharray="3 3" fill="none" d="M77 5V65L136 74M77 65L46 83"/></g>
<circle cx="91" cy="48.5" r="11" fill="url(#len-blue)"/>
<g transform="translate(46 95) rotate(8.67)" stroke="white" fill="white">
<path d="M0 -9V5M60 -9V5M0 0H60"/><path d="M0 0l6 -3v6zM60 0l-6 -3v6z"/></g>`;
const flight = `<g fill="url(#len-blue)">
<circle cx="10" cy="86" r="7"/><circle cx="50" cy="16" r="7"/><circle cx="108" cy="98" r="7"/><circle cx="167" cy="33" r="7"/>
<circle cx="12" cy="35" r="5"/><circle cx="69" cy="89" r="5"/><circle cx="100" cy="28" r="6"/><circle cx="158" cy="86" r="5"/></g>
<path d="M20 76L50 30L108 84L157 43" fill="none" stroke="#ffd378" stroke-width="1.5" stroke-dasharray="3 4" opacity=".58"/>
<path class="flight-line" d="M20 76L50 30L108 84L157 43" fill="none" stroke="#ffce59" stroke-width="2" pathLength="1" stroke-dasharray="1"/>
<g fill="#fff1ba"><circle cx="20" cy="76" r="2.6"/><circle cx="50" cy="30" r="2.6"/><circle cx="108" cy="84" r="2.6"/><circle cx="157" cy="43" r="2.6"/></g>
<circle class="flight-flash" r="10" fill="none" stroke="#ffe592" stroke-width="2"/>
<circle class="flight-dot" r="7" fill="url(#len-gold)"/>`;

export class Lengths {
  private values = ['d', 'δ', 'λ'].map(() => h('strong'));
  private row(index: number, title: string, drawing: string, description: string, note = '') {
    return h(
      'div',
      { class: 'length-row' },
      h('div', { html: `<svg role="img" aria-label="${description}" viewBox="0 0 180 116">${drawing}</svg>` }),
      h('div', null, h('b', null, title), this.values[index], note ? h('small', null, note) : null),
    );
  }
  el = h(
    'section',
    { class: 'lengths', 'aria-label': 'Three molecular lengths' },
    h('header', null, h('b', null, 'Three molecular lengths'), h('small', null, 'Not to scale')),
    this.row(0, 'Collision diameter', sphere, 'A diameter across a nitrogen hard sphere'),
    this.row(
      1,
      'Characteristic spacing',
      cube,
      'The edge of a cube containing one molecule on average',
      'One molecule per cube on average',
    ),
    this.row(
      2,
      'Mean free path',
      flight,
      'Three flights of different lengths between four collisions',
      'Average distance between collisions',
    ),
  );
  private dot = this.el.querySelector<SVGElement>('.flight-dot')!;
  private line = this.el.querySelector<SVGElement>('.flight-line')!;
  private flash = this.el.querySelector<SVGElement>('.flight-flash')!;
  private time = 3.6;
  private layoutKey = '';
  constructor(private app: App) {
    this.el.hidden = true;
    app.addExtra(this.el);
  }
  valuesAt(d: number, spacing: number, path: number) {
    [d, spacing, path].forEach((v, i) => {
      this.values[i].textContent = ['d', 'δ', 'λ'][i] + ' = ' + fmt(v, i === 0 ? 2 : 3) + ' nm';
    });
  }
  draw(dt: number) {
    const { width: w, height: h, inset: i } = this.app.stage;
    const key = [w, h, i.right, i.bottom, this.app.root.className].join('/');
    if (this.layoutKey !== key) {
      const mobile = this.app.narrow,
        inline = mobile || h <= 500;
      const story = this.app.root.querySelector<HTMLElement>('.story');
      const left = inline || !story?.offsetWidth ? 10 : story.offsetWidth + 39;
      const room = w - i.right - left;
      const compact = room < 565 || inline;
      this.app.root.classList.toggle('lengths-compact', compact);
      const width = Math.min(620, room - (compact ? 58 : 205));
      const top = mobile ? 73 : h <= 500 ? 44 : 68;
      const available = h - i.bottom - top - (mobile ? 0 : 16);
      const height = Math.min(570, available, Math.max(345, width * 1.16));
      Object.assign(this.el.style, {
        width: width + 'px',
        height: height + 'px',
        left: left + (room - width - (compact ? 52 : 198)) / 2 + 'px',
        top: top + (available - height) / 2 + 'px',
      });
      this.layoutKey = key;
    }
    if (!REDUCED) this.time = (this.time + dt) % 4.65;
    const t = Math.min(3.6, this.time);
    const k = Math.min(2, Math.floor(t / 1.2)),
      u = t / 1.2 - k;
    const points = [
      [20, 76],
      [50, 30],
      [108, 84],
      [157, 43],
    ];
    const [x, y] = points[k],
      [X, Y] = points[k + 1];
    this.dot.setAttribute('transform', `translate(${x + (X - x) * u} ${y + (Y - y) * u})`);
    const steps = [0, 0.277, 0.677, 1];
    this.line.style.strokeDashoffset = String(1 - steps[k] - (steps[k + 1] - steps[k]) * u);
    const hit = Math.min(3, Math.floor(this.time / 1.2)),
      age = this.time - 1.2 * hit;
    this.flash.setAttribute('transform', `translate(${points[hit].join(' ')}) scale(${0.65 + age * 2})`);
    this.flash.style.opacity = String(REDUCED ? 0 : Math.max(0, 1 - age * 3.5));
  }
}
