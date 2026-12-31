import { Vector3 } from 'three';
import type { App } from '../app/app';
import type { CollisionRecord } from '../physics/edmd';
import { h, fmt, int } from '../ui/dom';
import { button, group } from '../ui/controls';
import { REDUCED } from '../engine/rig';
import './collisionView.css';

const names = ['Before', 'At contact', 'After'];
const colours = ['#ffcf60', '#53e5ed'];
const line = (x: number, y: number, X: number, Y: number, color: string, dash = false) =>
  `<path d="M${x} ${y}L${X} ${Y}" stroke="${color}" stroke-width="2.2" fill="none" ${dash ? 'stroke-dasharray="6 5"' : ''}/>`;
const defs = colours
  .map(
    (c, i) =>
      `<radialGradient id="pair-fill-${i}" cx=".33" cy=".2" r=".83"><stop stop-color="white"/><stop offset=".18" stop-color="${i ? '#b4ffff' : '#fff4bf'}"/><stop offset=".5" stop-color="${c}"/><stop offset=".93" stop-color="${i ? '#027b9e' : '#bf6705'}"/><stop offset="1" stop-color="${c}"/></radialGradient>`,
  )
  .join('');

export class CollisionView {
  private cards = names.map((name, i) =>
    h('div', { class: 'pair-card' }, h('b', null, name), h('div', { class: 'pair-image' })),
  );
  private tabs = names.map((name, i) => button(name, () => this.select(i)));
  private timer = h('span');
  private legend = h('div', { class: 'pair-key' });
  private nextButton = button('Next collision', () => this.next(), 'main');
  private replayButton = button('Replay', () => this.replay());
  readonly info = group('Collision details');
  readonly el = h(
    'section',
    { class: 'pair-view', hidden: true, 'aria-label': 'Collision replay' },
    h('div', { class: 'pair-head' }, this.legend, this.timer),
    h('div', { class: 'pair-cards' }, this.cards),
    h('div', { class: 'pair-tabs' }, this.tabs),
    h('div', { class: 'pair-actions' }, this.replayButton, this.nextButton),
  );
  private event?: CollisionRecord;
  private drawScene?: (i: number, t: number) => string;
  private elapsed = 0;
  private span = 0;
  private layoutKey = '';
  running = false;
  pending = false;
  constructor(
    private app: App,
    private next: () => void,
  ) {
    this.info.hidden = true;
    app.addExtra(this.el);
  }
  open(on: boolean) {
    this.el.hidden = this.info.hidden = !on;
    this.app.root.classList.toggle('pair-open', on);
    if (!on) this.pending = this.running = false;
  }
  request() {
    this.pending = true;
    this.running = false;
    this.event = undefined;
    this.timer.textContent = 'Finding next collision…';
    this.legend.replaceChildren();
    this.info.replaceChildren(h('h3', null, 'Collision details'));
    this.cards.forEach((c) => c.lastElementChild!.replaceChildren());
    this.el.querySelectorAll('button').forEach((b) => (b.disabled = true));
  }
  set(c: CollisionRecord, radii: number[], species: string[]) {
    if (!c.k || !c.jb || !c.ja) return;
    this.event = c;
    this.pending = false;
    this.el.querySelectorAll('button').forEach((b) => (b.disabled = false));
    const before = [c.b, c.jb],
      after = [c.a, c.ja];
    // Project the lab velocities onto the plane containing the contact normal and relative motion.
    const n = new Vector3(...c.k);
    const up = new Vector3(...c.b).sub(new Vector3(...c.jb));
    up.addScaledVector(n, -up.dot(n));
    if (up.lengthSq() < 1e-18) up.crossVectors(n, Math.abs(n.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0));
    up.normalize();
    const [vi, vo] = [before, after].map((pair) =>
      pair.map((v) => {
        const a = new Vector3(...v);
        return [a.dot(n), -a.dot(up)];
      }),
    );
    const scale = 27 / Math.max(...radii),
      r = radii.map((a) => a * scale);
    const max = Math.max(...[...vi, ...vo].map((v) => Math.hypot(...v)), 1e-9);
    this.span = 53 / (max * scale);
    const labels = species.map((s, i) => 'AB'[i] + ' · ' + s);
    this.legend.replaceChildren(...labels.map((s, i) => h('b', { style: { color: colours[i] } }, s)));
    this.info.replaceChildren(
      h('h3', null, 'Collision at ' + fmt(c.t, 5) + ' ps'),
      ...labels.map((s, i) =>
        h(
          'div',
          { class: 'pair-reading' },
          h('b', { style: { color: colours[i] } }, s + '  ·  #' + ((i ? c.j : c.i) + 1)),
          h('p', null, 'Speed before → after'),
          h(
            'strong',
            null,
            int(Math.hypot(...before[i]) * 1000) + ' → ' + int(Math.hypot(...after[i]) * 1000) + ' m/s',
          ),
        ),
      ),
      h(
        'p',
        null,
        'The arrows show velocity projected onto the collision plane. The speeds above include all three dimensions.',
      ),
      h('p', null, 'Dashed lines trace the approach. Solid lines show the paths after contact.'),
    );
    this.drawScene = (i, t) => {
      const contact = t === 0,
        v = t < 0 ? vi : vo;
      let paths = '',
        balls = '',
        arrows = '';
      for (let j = 0; j < 2; j++) {
        const color = colours[j],
          cx = 145 + (j ? 1 : -1) * r[j],
          cy = 116;
        const [u, w] = v[j],
          x = cx + (u * t * 53) / max,
          y = cy + (w * t * 53) / max;
        if (!contact) paths += line(cx - (vi[j][0] * 94) / max, cy - (vi[j][1] * 94) / max, cx, cy, color, true);
        if (t > 0) paths += line(cx, cy, x, y, color);
        balls += `<circle cx="${x}" cy="${y}" r="${r[j]}" fill="url(#pair-fill-${i}-${j})" stroke="${color}"/>`;
        if (!contact) {
          const len = (48 * Math.hypot(u, w)) / max;
          if (len > 1)
            arrows += `<g transform="translate(${x} ${y}) rotate(${(Math.atan2(w, u) * 180) / Math.PI})" fill="${color}" stroke="#071327" stroke-width="1.7"><path d="M0 -2 H${len} v-5 l10 7 -10 7 v-5 H0Z"/></g>`;
        }
      }
      if (contact)
        arrows =
          line(23, 116, 267, 116, 'white', true) +
          line(145, 116, 145, 176, 'white') +
          `<g fill="white"><circle cx="${145 - r[0]}" cy="116" r="3"/><circle cx="${145 + r[1]}" cy="116" r="3"/><circle cx="145" cy="116" r="5"/><circle cx="145" cy="116" r="11" fill="none" stroke="white"/><text x="145" y="201" text-anchor="middle" font-size="18">Point of contact</text></g>`;
      return `<svg role="img" aria-label="${names[i]} collision" viewBox="0 0 290 232"><defs>${defs.replace(/pair-fill-/g, 'pair-fill-' + i + '-')}</defs>${paths + balls + arrows}</svg>`;
    };
    this.select(1);
    if (!REDUCED) this.replay();
  }
  private paint(k: number, t: number) {
    if (!this.event || !this.drawScene) return;
    this.cards.forEach((card, i) => {
      const active = i === k;
      if (active || card.classList.contains('selected') || !card.lastElementChild!.childElementCount)
        card.lastElementChild!.innerHTML = this.drawScene!(i, active ? t : i - 1);
      card.classList.toggle('selected', active);
      this.tabs[i].setAttribute('aria-pressed', String(active));
    });
    this.timer.textContent = t === 0 ? 'Contact' : (t < 0 ? '−' : '+') + Math.abs(t * this.span).toFixed(2) + ' ps';
  }
  select(i: number) {
    this.running = false;
    this.elapsed = 0;
    this.paint(i, i - 1);
  }
  replay() {
    if (!this.event) return;
    this.running = true;
    this.elapsed = 0;
    this.paint(0, -1);
  }
  toggle() {
    if (this.running) this.running = false;
    else if (this.elapsed > 0 && this.elapsed < 4) this.running = true;
    else this.replay();
  }
  frame(dt: number) {
    const { width: w, height: h, inset: i } = this.app.stage;
    const key = [w, h, i.right, i.bottom, this.app.root.className].join('/');
    if (this.layoutKey !== key) {
      const mobile = this.app.narrow,
        inline = mobile || h <= 500;
      const left = inline ? 9 : (this.app.root.querySelector<HTMLElement>('.story')?.offsetWidth ?? 0) + 38;
      const area = w - i.right - left - 10;
      const width = Math.min(980, area);
      const top = mobile ? 52 : h <= 500 ? 42 : 66;
      const avail = h - top - i.bottom - 6;
      const height = Math.min(avail, width >= 550 ? width * 0.28 + 160 : Math.min(480, width * 0.8 + 155));
      Object.assign(this.el.style, {
        width: width + 'px',
        height: height + 'px',
        left: left + (area - width) / 2 + 'px',
        top: top + (avail - height) / 2 + 'px',
      });
      this.layoutKey = key;
    }
    if (!this.running) return;
    this.elapsed += dt;
    const t = this.elapsed;
    if (t < 1.5) this.paint(0, t / 1.5 - 1);
    else if (t < 2.5) this.paint(1, 0);
    else if (t < 4) this.paint(2, (t - 2.5) / 1.5);
    else this.select(2);
  }
}
