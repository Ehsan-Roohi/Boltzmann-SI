import { h, fmt } from './dom';

/** Compact scientific plots on a 2D canvas: axes, lines, bars, points, reference lines and a crosshair readout. */

export type Mark = 'line' | 'bars' | 'dots' | 'area' | 'steps';
export interface Series {
  id: string;
  name: string;
  mark: Mark;
  color: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  dash?: number[];
  width?: number;
  size?: number;
  alpha?: number;
  hidden?: boolean;
  colors?: string[];
  /** where the numbers come from, shown in the legend and in the exported file */
  source?: string;
}
export interface RefLine {
  axis: 'x' | 'y';
  at: number;
  label?: string;
  color?: string;
}
export interface Axis {
  label: string;
  min?: number;
  max?: number;
  log?: boolean;
  ticks?: number;
  fmt?: (v: number) => string;
  pad?: number;
}
export interface PlotOptions {
  title: string;
  x: Axis;
  y: Axis;
  height?: number;
  legend?: boolean;
  note?: string;
}

const INK = '#eef4fa',
  DIM = '#a7bbd0',
  GRID = 'rgba(170,198,226,.13)',
  AX = 'rgba(170,198,226,.38)',
  SURF = '#0b1a35';
export const FONT = '"Commissioner Variable", system-ui, sans-serif';

function niceTicks(a: number, b: number, n: number): number[] {
  const span = b - a;
  if (!(span > 0)) return [a];
  const raw = span / n,
    p = Math.pow(10, Math.floor(Math.log10(raw))),
    f = raw / p,
    s = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + 1e-9 * s; v += s) out.push(Math.abs(v) < 1e-12 * s ? 0 : v);
  return out;
}

/** A small canvas plot. Every series carries its source, which the legend shows; the data can be exported. */
export class Plot {
  el: HTMLElement;
  private cv: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private legendEl: HTMLElement;
  private tip: HTMLElement;
  series: Series[] = [];
  refs: RefLine[] = [];
  private box = { l: 44, r: 10, t: 8, b: 34 };
  private W = 300;
  private H = 170;
  private hover: number | null = null;
  private dirty = true;
  private rx: [number, number] = [0, 1];
  private ry: [number, number] = [0, 1];
  private ro: ResizeObserver;
  private legendKey = '';
  /** optional marker drawn at one x position, for example the present time */
  cursor: number | null = null;

  constructor(public o: PlotOptions) {
    this.cv = h('canvas', { role: 'img', 'aria-label': o.title });
    this.c = this.cv.getContext('2d')!;
    this.legendEl = h('div', { class: 'legend' });
    this.tip = h('div', { class: 'tip', 'aria-hidden': 'true' });
    this.el = h(
      'figure',
      { class: 'plot' },
      h('figcaption', null, o.title),
      h('div', { class: 'pbox', style: `height:${o.height ?? 170}px` }, this.cv, this.tip),
      this.legendEl,
      o.note ? h('p', { class: 'hint' }, o.note) : null,
    );
    const move = (e: PointerEvent) => {
      const r = this.cv.getBoundingClientRect();
      this.hover = e.clientX - r.left;
      this.dirty = true;
      this.draw();
    };
    this.cv.addEventListener('pointermove', move);
    this.cv.addEventListener('pointerdown', move);
    this.cv.addEventListener('pointerleave', () => {
      this.hover = null;
      this.tip.style.opacity = '0';
      this.dirty = true;
      this.draw();
    });
    this.ro = new ResizeObserver(() => {
      this.dirty = true;
      this.draw();
    });
    this.ro.observe(this.cv.parentElement!);
  }
  dispose(): void {
    this.ro.disconnect();
  }
  set(series: Series[], refs: RefLine[] = this.refs): void {
    this.series = series;
    this.refs = refs;
    this.dirty = true;
    this.draw();
  }
  redraw(): void {
    this.dirty = true;
    this.draw();
  }

  private range(ax: Axis, k: 'x' | 'y'): [number, number] {
    let a = Infinity,
      b = -Infinity;
    for (const s of this.series)
      if (!s.hidden) {
        const v = s[k];
        for (let i = 0; i < v.length; i++) {
          const q = v[i];
          if (Number.isFinite(q) && (!ax.log || q > 0)) {
            if (q < a) a = q;
            if (q > b) b = q;
          }
        }
        if (k === 'y' && (s.mark === 'bars' || s.mark === 'area') && !ax.log) a = Math.min(a, 0);
      }
    if (!(a < b)) {
      if (Number.isFinite(a)) {
        b = a + (Math.abs(a) || 1) * 0.1;
        a -= (Math.abs(a) || 1) * 0.1;
      } else if (ax.log) {
        a = 0.1;
        b = 10;
      } else {
        a = 0;
        b = 1;
      }
    }
    const pad = ax.pad ?? (k === 'y' ? 0.06 : 0);
    if (ax.log) {
      const f = Math.pow(b / a, pad);
      a /= f;
      b *= f;
    } else {
      const d = (b - a) * pad;
      if (a !== 0 || k === 'x') a -= d;
      b += d;
    }
    a = ax.min ?? a;
    b = ax.max ?? b;
    if (!(b > a)) b = ax.log ? a * 10 : a + 1;
    return [a, b];
  }
  private X(v: number): number {
    const { l, r } = this.box,
      [a, b] = this.rx,
      t = this.o.x.log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a);
    return l + t * (this.W - l - r);
  }
  private Y(v: number): number {
    const { t, b: bb } = this.box,
      [a, b] = this.ry,
      q = this.o.y.log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a);
    return this.H - bb - q * (this.H - t - bb);
  }
  private invX(px: number): number {
    const { l, r } = this.box,
      t = (px - l) / (this.W - l - r),
      [a, b] = this.rx;
    return this.o.x.log ? a * Math.pow(b / a, t) : a + t * (b - a);
  }

  draw(): void {
    if (!this.dirty || !this.cv.isConnected) return;
    this.dirty = false;
    const p = this.cv.parentElement!,
      W = p.clientWidth,
      H = p.clientHeight;
    if (W < 20 || H < 20) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1),
      c = this.c;
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) {
      this.cv.width = Math.round(W * dpr);
      this.cv.height = Math.round(H * dpr);
    }
    this.W = W;
    this.H = H;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    this.rx = this.range(this.o.x, 'x');
    this.ry = this.range(this.o.y, 'y');
    c.font = `500 11px ${FONT}`;
    c.textBaseline = 'middle';
    const ticks = (ax: Axis, r: [number, number], n: number) => {
      if (!ax.log) return niceTicks(r[0], r[1], ax.ticks ?? n);
      // powers of ten, as many as fit; closer together if that would leave fewer than two
      for (let st = Math.max(1, Math.ceil(Math.log10(r[1] / r[0]) / (ax.ticks ?? n))); st > 0; st--) {
        const out: number[] = [];
        for (let e = Math.ceil(Math.log10(r[0]) - 1e-9); e <= Math.log10(r[1]) + 1e-9; e++)
          if (e % st === 0) out.push(Math.pow(10, e));
        if (out.length > 1) return out;
      }
      return niceTicks(r[0], r[1], 4);
    };
    const tx = ticks(this.o.x, this.rx, Math.max(3, Math.floor(W / 74))),
      ty = ticks(this.o.y, this.ry, Math.max(3, Math.floor(H / 44)));
    const lab = (ax: Axis, v: number, all: number[]) => {
      if (ax.fmt) return ax.fmt(v);
      if (v === 0) return '0';
      const a = Math.abs(v),
        m = Math.max(...all.map(Math.abs));
      if (ax.log || m >= 1e5 || m < 1e-3) {
        const e = Math.floor(Math.log10(a) + 1e-9),
          q = v / Math.pow(10, e);
        const S = '⁰¹²³⁴⁵⁶⁷⁸⁹';
        const es =
          (e < 0 ? '⁻' : '') +
          String(Math.abs(e))
            .split('')
            .map((k) => S[+k])
            .join('');
        if (e >= -2 && e <= 3 && ax.log) return String(+v.toPrecision(3));
        return Math.abs(q - 1) < 1e-6 ? `10${es}` : `${+q.toPrecision(2)}×10${es}`;
      }
      const st = all.length > 1 ? Math.abs(all[1] - all[0]) : 1;
      return v.toFixed(Math.max(0, -Math.floor(Math.log10(st) + 1e-9))).replace('-', '−');
    };
    let wl = 0;
    for (const v of ty) wl = Math.max(wl, c.measureText(lab(this.o.y, v, ty)).width);
    this.box.l = Math.ceil(wl) + 24;
    const { l, r, t, b } = this.box;
    c.strokeStyle = GRID;
    c.lineWidth = 1;
    c.beginPath();
    for (const v of ty) {
      const y = Math.round(this.Y(v)) + 0.5;
      c.moveTo(l, y);
      c.lineTo(W - r, y);
    }
    c.stroke();
    c.strokeStyle = AX;
    c.beginPath();
    c.moveTo(l, H - b + 0.5);
    c.lineTo(W - r, H - b + 0.5);
    for (const v of tx) {
      const x = Math.round(this.X(v)) + 0.5;
      c.moveTo(x, H - b);
      c.lineTo(x, H - b + 4);
    }
    c.stroke();
    c.fillStyle = DIM;
    c.textAlign = 'right';
    for (const v of ty) c.fillText(lab(this.o.y, v, ty), l - 6, this.Y(v));
    c.textAlign = 'center';
    for (const v of tx) {
      const x = this.X(v),
        s = lab(this.o.x, v, tx),
        w = c.measureText(s).width / 2;
      c.fillText(s, Math.min(W - w - 1, Math.max(l - 8 + w * 0, x)), H - b + 12);
    }
    c.fillText(this.o.x.label, l + (W - l - r) / 2, H - 6);
    c.save();
    c.translate(8, t + (H - t - b) / 2);
    c.rotate(-Math.PI / 2);
    c.fillText(this.o.y.label, 0, 0);
    c.restore();
    c.save();
    c.beginPath();
    c.rect(l - 1, t - 2, W - l - r + 2, H - t - b + 3);
    c.clip();
    for (const s of this.series) if (!s.hidden) this.mark(s);
    if (this.cursor !== null) {
      const x = this.X(this.cursor);
      c.strokeStyle = 'rgba(238,244,250,.5)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, t);
      c.lineTo(x, H - b);
      c.stroke();
    }
    c.restore();
    // reference lines carry their names, staggered so that near neighbours stay readable
    const taken: { x0: number; x1: number; y: number }[] = [],
      names: [string, number, number, number][] = [];
    for (const q of this.refs) {
      c.strokeStyle = q.color ?? DIM;
      c.lineWidth = 1.5;
      c.setLineDash([5, 4]);
      c.beginPath();
      if (q.axis === 'x') {
        const x = this.X(q.at);
        if (x < l || x > W - r) {
          c.setLineDash([]);
          continue;
        }
        c.moveTo(x, t + 2);
        c.lineTo(x, H - b);
        c.stroke();
        c.setLineDash([]);
        if (q.label) {
          c.font = `500 11px ${FONT}`;
          const w = c.measureText(q.label).width;
          let x0 = x + 4;
          if (x0 + w > W - r) x0 = x - 4 - w;
          let y = t + 8;
          while (taken.some((z) => Math.abs(z.y - y) < 12 && x0 < z.x1 + 3 && x0 + w > z.x0 - 3)) y += 13;
          taken.push({ x0, x1: x0 + w, y });
          names.push([q.label, x0, y, w]);
        }
      } else {
        const y = this.Y(q.at);
        if (y < t - 1 || y > H - b + 1) {
          c.setLineDash([]);
          continue;
        }
        c.moveTo(l, y);
        c.lineTo(W - r, y);
        c.stroke();
        c.setLineDash([]);
        if (q.label) {
          // the side and the end of the line with the fewest data points under the text
          c.font = `500 11px ${FONT}`;
          const w = c.measureText(q.label).width,
            spots = [
              [W - r - 2 - w, y - 8],
              [l + 4, y - 8],
              [W - r - 2 - w, y + 9],
              [l + 4, y + 9],
            ];
          let best = spots[0],
            low = Infinity;
          for (const p of spots) {
            if (p[1] < t + 5 || p[1] > H - b - 5) continue;
            let k = 0;
            for (const s of this.series)
              if (!s.hidden)
                for (let i = 0; i < s.x.length; i++) {
                  const X = this.X(s.x[i]),
                    Y = this.Y(s.y[i]);
                  if (X > p[0] - 4 && X < p[0] + w + 4 && (s.mark === 'bars' ? Y < p[1] + 8 : Math.abs(Y - p[1]) < 9))
                    k++;
                }
            for (const z of taken) if (Math.abs(z.y - p[1]) < 12 && p[0] < z.x1 + 3 && p[0] + w > z.x0 - 3) k += 50;
            if (k < low) {
              low = k;
              best = p;
            }
          }
          taken.push({ x0: best[0], x1: best[0] + w, y: best[1] });
          names.push([q.label, best[0], best[1], w]);
        }
      }
    }
    // the names come last, so that no line runs through them
    c.font = `500 11px ${FONT}`;
    c.textAlign = 'left';
    for (const [name, x, y, w] of names) {
      c.fillStyle = 'rgba(11,26,53,.82)';
      c.fillRect(x - 1, y - 7, w + 2, 13);
      c.fillStyle = INK;
      c.fillText(name, x, y);
    }
    this.crosshair();
    this.legend();
  }

  private mark(s: Series): void {
    const c = this.c,
      n = Math.min(s.x.length, s.y.length);
    c.globalAlpha = s.alpha ?? 1;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const y0 = this.o.y.log ? this.H - this.box.b : this.Y(Math.max(this.ry[0], Math.min(this.ry[1], 0)));
    if (s.mark === 'line' || s.mark === 'area' || s.mark === 'steps') {
      c.beginPath();
      let pen = false,
        px = 0;
      for (let i = 0; i < n; i++) {
        const a = s.x[i],
          b = s.y[i];
        if (!Number.isFinite(b) || (this.o.y.log && b <= 0)) {
          pen = false;
          continue;
        }
        const X = this.X(a),
          Y = this.Y(b);
        if (!pen) {
          c.moveTo(X, Y);
          pen = true;
        } else {
          if (s.mark === 'steps') c.lineTo(X, this.Y(s.y[i - 1]));
          c.lineTo(X, Y);
        }
        px = X;
      }
      if (s.mark === 'area') {
        c.lineTo(px, y0);
        c.lineTo(this.X(s.x[0]), y0);
        c.globalAlpha = 0.16;
        c.fillStyle = s.color;
        c.fill();
        c.globalAlpha = 1;
      } else {
        c.strokeStyle = s.color;
        c.lineWidth = s.width ?? 2;
        c.setLineDash(s.dash ?? []);
        c.stroke();
        c.setLineDash([]);
      }
    } else if (s.mark === 'bars') {
      const w = n > 1 ? Math.abs(this.X(s.x[1]) - this.X(s.x[0])) : 12,
        g = w > 6 ? 2 : w > 3 ? 1 : 0;
      c.fillStyle = s.color;
      for (let i = 0; i < n; i++) {
        const X = this.X(s.x[i]),
          Y = this.Y(s.y[i]);
        if (!Number.isFinite(Y)) continue;
        if (s.colors) c.fillStyle = s.colors[i];
        const hh = y0 - Y,
          bw = Math.min(24, Math.max(1, w - g));
        c.fillRect(X - bw / 2, Math.min(Y, y0), bw, Math.abs(hh));
      }
    } else {
      const r = (s.size ?? 5) / 2;
      c.fillStyle = s.color;
      c.strokeStyle = SURF;
      c.lineWidth = r > 2.4 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const b = s.y[i];
        if (!Number.isFinite(b) || (this.o.y.log && b <= 0)) continue;
        if (s.colors) c.fillStyle = s.colors[i];
        c.beginPath();
        c.arc(this.X(s.x[i]), this.Y(b), r, 0, 6.2832);
        c.fill();
        if (c.lineWidth && r > 2.4) c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  private crosshair(): void {
    const px = this.hover,
      { l, r, t, b } = this.box;
    if (px === null || px < l - 4 || px > this.W - r + 4) {
      this.tip.style.opacity = '0';
      return;
    }
    const x = this.invX(Math.max(l, Math.min(this.W - r, px))),
      c = this.c;
    c.strokeStyle = 'rgba(238,244,250,.55)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(px, t);
    c.lineTo(px, this.H - b);
    c.stroke();
    const rows: Node[] = [h('div', { class: 'tx' }, `${this.o.x.label.split(' (')[0]} = ${fmt(x)}`)];
    for (const s of this.series) {
      if (s.hidden || s.x.length === 0) continue;
      let k = 0,
        d = Infinity;
      for (let i = 0; i < s.x.length; i++) {
        const q = Math.abs(this.X(s.x[i]) - px);
        if (q < d && Number.isFinite(s.y[i])) {
          d = q;
          k = i;
        }
      }
      if (d > 24) continue;
      rows.push(
        h(
          'div',
          { class: 'tr' },
          h('i', { style: `background:${s.color}` }),
          h('b', null, fmt(s.y[k])),
          h('span', null, s.name),
        ),
      );
    }
    this.tip.replaceChildren(...rows);
    this.tip.style.opacity = '1';
    const w = this.tip.offsetWidth;
    this.tip.style.left = `${px + 12 + w > this.W ? Math.max(0, px - 12 - w) : px + 12}px`;
    this.tip.style.top = `${t}px`;
  }
  private legend(): void {
    const show = this.series.filter((s) => s.name && !s.hidden),
      key = show.map((s) => s.id + s.name + s.source + s.color).join('|');
    if (key === this.legendKey) return;
    this.legendKey = key;
    if (this.o.legend === false || (show.length < 2 && !show.some((s) => s.source))) {
      this.legendEl.replaceChildren();
      return;
    }
    this.legendEl.replaceChildren(
      ...show.map((s) =>
        h(
          'span',
          { class: 'li' },
          h('i', {
            class:
              s.mark === 'line' || s.mark === 'steps' ? (s.dash ? 'ln da' : 'ln') : s.mark === 'dots' ? 'dt' : 'bx',
            style: `--c:${s.colors ? 'rgba(238,244,250,.75)' : s.color}`,
          }),
          s.name,
          s.source ? h('em', null, s.source) : null,
        ),
      ),
    );
  }
  /** Columns for the CSV export. */
  table(): { name: string; columns: string[]; rows: (number | string)[][] } {
    const S = this.series.filter((s) => s.x.length && !s.hidden),
      n = Math.max(0, ...S.map((s) => s.x.length)),
      rows: (number | string)[][] = [];
    for (let i = 0; i < n; i++)
      rows.push(S.flatMap((s): (number | string)[] => (i < s.x.length ? [s.x[i], s.y[i]] : ['', ''])));
    return {
      name: this.o.title,
      columns: S.flatMap((s) => [
        `${this.o.x.label} [${s.name}]`,
        `${this.o.y.label} [${s.name}${s.source ? `; ${s.source}` : ''}]`,
      ]),
      rows,
    };
  }
}
