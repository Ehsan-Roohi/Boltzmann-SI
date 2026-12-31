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
// Equal masses exchange normal velocities at contact. The tracked molecule
// keeps its horizontal speed. Each blue partner enters and leaves vertically.
const stops = [
  [24, 76],
  [58, 40],
  [113, 76],
  [155, 40],
];
const hold = 0.88,
  speed = 30;
const arrivals = stops.map(([x], i) => (x - stops[0][0]) / speed + i * hold);
const cycle = arrivals[3] + hold;
const flight = `<g fill="url(#len-blue)" opacity=".34">
<circle cx="18" cy="24" r="7"/><circle cx="67" cy="93" r="7"/><circle cx="109" cy="22" r="7"/><circle cx="159" cy="93" r="7"/></g>
<polyline points="${stops.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#ffd378" stroke-width="1.5" stroke-dasharray="3 4" opacity=".58"/>
<polyline class="flight-line" fill="none" stroke="#ffce59" stroke-width="2.4"/>
${stops.map(() => '<circle class="flight-partner" r="10" fill="url(#len-blue)" stroke="#97eaff" stroke-width="1.5"/>').join('')}
<circle class="flight-dot" r="10" fill="url(#len-gold)"/>
<g class="flight-flash">
<ellipse rx="17" ry="25" fill="none" stroke="white" stroke-width="2"/>
<path d="M-8 0L-2 -2L0 -6L2 -2L8 0L2 2L0 6L-2 2Z" fill="white"/>
</g>`;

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
  private partners = this.el.querySelectorAll<SVGElement>('.flight-partner');
  private state = h('span', { class: 'flight-state' });
  private time = arrivals[1];
  private layoutKey = '';
  constructor(private app: App) {
    this.el.hidden = true;
    this.values[2].after(this.state);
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
    if (!REDUCED) this.time = (this.time + dt) % cycle;
    const t = this.time;
    const k = t >= arrivals[3] ? 3 : t >= arrivals[2] ? 2 : t >= arrivals[1] ? 1 : 0;
    const [x, y] = stops[k];
    const elapsed = t - arrivals[k];
    const contact = elapsed < hold;
    const dx = Math.max(0, elapsed - hold) * speed;
    const dy = contact ? 0 : (dx * (stops[k + 1][1] - y)) / (stops[k + 1][0] - x);
    const point = [x + dx, y + dy];
    this.dot.setAttribute('transform', `translate(${point.join(' ')})`);
    this.line.setAttribute('points', [...stops.slice(0, k + 1), point].map((p) => p.join(',')).join(' '));
    this.partners.forEach((partner, j) => {
      const [px, py] = stops[j],
        sign = j % 2 === 0 ? 1 : -1;
      const before = t < arrivals[j];
      const other = before ? stops[j + 1] : stops[j - 1];
      const normalSpeed = other ? speed * Math.abs((other[1] - py) / (other[0] - px)) : speed;
      const gap = Math.max(0, arrivals[j] - t, t - arrivals[j] - hold) * normalSpeed;
      partner.setAttribute('cy', String(py + sign * (20 + gap)));
      partner.setAttribute('cx', String(px));
      partner.style.opacity = String(Math.max(0, 1 - gap / 28));
    });
    this.flash.setAttribute('transform', `translate(${x} ${y + (k % 2 === 0 ? 10 : -10)})`);
    this.flash.style.opacity = contact ? '1' : '0';
    const label = contact ? 'Collision' : 'Free flight';
    if (this.state.textContent !== label) this.state.textContent = label;
  }
}
