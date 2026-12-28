/** Sliders, choices, switches, readings and text blocks of the instrument panel. */
import { h, Signal, fmt } from './dom';
import { rich, tex } from './tex';

let uid = 0;

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  log?: boolean;
  unit?: string;
  format?: (v: number) => string;
  on: (v: number) => void;
  live?: boolean;
  hint?: string;
  sym?: string;
}
export interface Control {
  el: HTMLElement;
  set: (v: number, silent?: boolean) => void;
  get: () => number;
  enable?: (b: boolean) => void;
}

/** Slider with a ruled scale. The value can also be typed. */
export function slider(o: SliderOptions): Control {
  const id = `s${++uid}`,
    N = 1000;
  const toPos = (v: number) =>
    o.log ? Math.log(v / o.min) / Math.log(o.max / o.min) : (v - o.min) / (o.max - o.min);
  const toVal = (p: number) => {
    let v = o.log ? o.min * Math.pow(o.max / o.min, p) : o.min + (o.max - o.min) * p;
    if (o.step) v = Math.round(v / o.step) * o.step;
    return Math.min(o.max, Math.max(o.min, v));
  };
  let v = o.value;
  const show = (x: number) => (o.format ? o.format(x) : `${fmt(x)}${o.unit ? ` ${o.unit}` : ''}`);
  const out = h('output', { for: id, class: 'val' }, show(v));
  const inp = h('input', {
    id,
    type: 'range',
    min: 0,
    max: N,
    step: 1,
    value: Math.round(toPos(v) * N),
    'aria-label': o.label,
  });
  const paint = () => {
    inp.style.setProperty('--p', `${toPos(v) * 100}%`);
    out.textContent = show(v);
    inp.setAttribute('aria-valuetext', show(v));
  };
  inp.addEventListener('input', () => {
    v = toVal(+inp.value / N);
    paint();
    if (o.live !== false) o.on(v);
  });
  inp.addEventListener('change', () => {
    if (o.live === false) o.on(v);
  });
  inp.addEventListener('dblclick', () => {
    v = o.value;
    inp.value = String(Math.round(toPos(v) * N));
    paint();
    o.on(v);
  });
  paint();
  const el = h(
    'div',
    { class: 'ctl slider' },
    h(
      'div',
      { class: 'row' },
      h('label', { for: id }, o.label, o.sym ? h('span', { class: 'sym', html: tex(o.sym) }) : null),
      out,
    ),
    inp,
    o.hint ? h('p', { class: 'hint', html: rich(o.hint) }) : null,
  );
  return {
    el,
    get: () => v,
    set: (x, silent) => {
      v = Math.min(o.max, Math.max(o.min, x));
      inp.value = String(Math.round(toPos(v) * N));
      paint();
      if (!silent) o.on(v);
    },
    enable: (b) => {
      inp.disabled = !b;
      el.classList.toggle('off', !b);
    },
  };
}

/** One of several, shown as a segmented control. */
export function choice<T extends string>(o: {
  label?: string;
  options: { id: T; label: string; title?: string }[];
  value: T;
  on: (v: T) => void;
  wrap?: boolean;
}) {
  const name = `c${++uid}`;
  let v = o.value;
  const inputs = o.options.map((q) => {
    const i = h('input', { type: 'radio', name, value: q.id, id: `${name}-${q.id}`, checked: q.id === v });
    i.addEventListener('change', () => {
      if (i.checked) {
        v = q.id;
        o.on(v);
      }
    });
    return { i, l: h('label', { for: `${name}-${q.id}`, title: q.title }, q.label) };
  });
  const el = h(
    'fieldset',
    { class: `ctl choice${o.wrap ? ' wrap' : ''}` },
    o.label ? h('legend', null, o.label) : null,
    h(
      'div',
      { class: 'seg' },
      inputs.map((q) => [q.i, q.l]),
    ),
  );
  return {
    el,
    get: () => v,
    set: (x: T, silent = false) => {
      v = x;
      for (const q of inputs) q.i.checked = q.i.value === x;
      if (!silent) o.on(x);
    },
  };
}

/** Drop-down for longer lists. */
export function select<T extends string>(o: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  on: (v: T) => void;
}) {
  const id = `d${++uid}`;
  const s = h(
    'select',
    { id },
    o.options.map((q) => h('option', { value: q.id, selected: q.id === o.value }, q.label)),
  );
  s.addEventListener('change', () => o.on(s.value as T));
  return {
    el: h('div', { class: 'ctl select' }, h('label', { for: id }, o.label), s),
    get: () => s.value as T,
    set: (x: T, silent = false) => {
      s.value = x;
      if (!silent) o.on(x);
    },
  };
}

/** Show a block of the instruments only while one of these topics is open. */
export function only<T extends HTMLElement>(topics: string, e: T): T {
  e.dataset.for = topics;
  return e;
}

/** A switch with a label; color adds a dot in the colour that the thing has in the scene. */
export function toggle(o: {
  label: string;
  value: boolean;
  on: (v: boolean) => void;
  title?: string;
  color?: string;
}) {
  const id = `t${++uid}`;
  const i = h('input', { type: 'checkbox', id, checked: o.value, role: 'switch' });
  i.addEventListener('change', () => o.on(i.checked));
  return {
    el: h(
      'div',
      { class: 'ctl toggle', title: o.title },
      i,
      h('label', { for: id }, o.color ? h('i', { class: 'swatch', style: `background:${o.color}` }) : null, o.label),
    ),
    get: () => i.checked,
    set: (v: boolean, silent = false) => {
      i.checked = v;
      if (!silent) o.on(v);
    },
  };
}

/** A push button. */
export function button(
  label: string,
  on: () => void,
  kind: 'main' | 'plain' | 'quiet' = 'plain',
  title?: string,
): HTMLButtonElement {
  return h('button', { type: 'button', class: `btn ${kind}`, title, onclick: on }, label);
}
/** Buttons in a row. */
export const buttons = (...b: HTMLElement[]) => h('div', { class: 'ctl buttons' }, b);

export interface Readout {
  el: HTMLElement;
  set: (v: string, note?: string) => void;
}
/** A labelled number that updates in place. */
export function readout(label: string, unit = '', o: { sym?: string; note?: string; big?: boolean } = {}): Readout {
  const v = h('span', { class: 'num' }, '–'),
    n = h('span', { class: 'note' }, o.note ?? '');
  const el = h(
    'div',
    { class: `readout${o.big ? ' big' : ''}` },
    h('span', { class: 'lab' }, label, o.sym ? h('span', { class: 'sym', html: tex(o.sym) }) : null),
    h('span', { class: 'fig' }, v, unit ? h('span', { class: 'unit' }, ` ${unit}`) : null),
    n,
  );
  let last = '',
    lastN = o.note ?? '';
  return {
    el,
    set: (s, note) => {
      if (s !== last) {
        v.textContent = s;
        last = s;
      }
      if (note !== undefined && note !== lastN) {
        n.textContent = note;
        lastN = note;
      }
    },
  };
}
/** A titled block of the instrument panel. */
export const group = (title: string | null, ...kids: (HTMLElement | null | undefined | false)[]) =>
  h('section', { class: 'grp' }, title ? h('h3', null, title) : null, kids as HTMLElement[]);
/** A paragraph; accepts **bold**, _italic_ and $formulas$. */
export const para = (s: string, cls = '') => h('p', { class: cls, html: rich(s) });
/** A displayed equation. */
export const eq = (s: string) => h('div', { class: 'eq', html: tex(s, true) });

/** Speed, temperature or other scale drawn from the same stops that colour the molecules. */
export function colorbar(css: string, ticks: { p: number; t: string }[], label: string): HTMLElement {
  return h(
    'div',
    { class: 'cbar', role: 'img', 'aria-label': `${label}: ${ticks.map((q) => q.t).join(', ')}` },
    h('span', { class: 'lab' }, label),
    h('div', { class: 'ramp', style: `background:${css}` }),
    h(
      'div',
      { class: 'ticks' },
      ticks.map((q) => h('span', { style: `left:${q.p * 100}%` }, q.t)),
    ),
  );
}

export { Signal };
