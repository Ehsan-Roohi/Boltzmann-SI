import type { Stage } from '../engine/stage';

/** Draw the text below an element onto a canvas, run by run, at the place and in the font that the browser uses. */
export function paintText(g: CanvasRenderingContext2D, root: Element, s: number, dx = 0, dy = 0): void {
  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const seen = (e: Element) => {
    let a = 1;
    for (let q: Element | null = e; q && q !== document.body; q = q.parentElement)
      a *= Number(getComputedStyle(q).opacity) || 0;
    return a;
  };
  const none = (q: string) => /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(q);
  for (const e of root.querySelectorAll('*')) {
    // boxes behind the text, and the bars of fractions
    const c = getComputedStyle(e),
      b = e.getBoundingClientRect();
    if (b.width < 1 || e.closest('.katex-mathml')) continue;
    const bar = e.classList.contains('frac-line');
    const q = getComputedStyle(e, '::before');
    if (q.content !== 'none' && q.position === 'absolute' && !none(q.backgroundColor)) {
      const l = parseFloat(q.left) || 0,
        t = parseFloat(q.top) || 0;
      g.globalAlpha = seen(e);
      g.fillStyle = q.backgroundColor;
      g.beginPath();
      g.roundRect(
        (b.left + l + dx) * s,
        (b.top + t + dy) * s,
        (b.width - l - (parseFloat(q.right) || 0)) * s,
        (b.height - t - (parseFloat(q.bottom) || 0)) * s,
        5 * s,
      );
      g.fill();
    }
    if (!bar && none(c.backgroundColor)) continue;
    g.globalAlpha = seen(e);
    g.fillStyle = bar ? c.borderBottomColor : c.backgroundColor;
    const h = bar ? Math.max(1, parseFloat(c.borderBottomWidth)) : b.height;
    g.fillRect((b.left + dx) * s, (b.bottom - h + dy) * s, b.width * s, h * s);
  }
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
    r = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = (n.nodeValue ?? '').replace(/[ \n\t]+/g, ' '),
      e = n.parentElement;
    if (!e || !t.trim() || e.closest('.katex-mathml')) continue;
    r.selectNodeContents(n);
    const b = r.getBoundingClientRect(),
      c = getComputedStyle(e),
      a = seen(e);
    if (b.width < 0.5 || a < 0.02 || c.visibility === 'hidden') continue;
    g.font = `${c.fontStyle} ${c.fontWeight} ${parseFloat(c.fontSize) * s}px ${c.fontFamily}`;
    const m = g.measureText(t);
    g.globalAlpha = a;
    g.fillStyle = c.color;
    g.fillText(
      t,
      (b.left + dx) * s,
      (b.top + dy + b.height / 2) * s + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2,
    );
  }
  g.restore();
}

/** The scene in the middle of the frame, with its labels, and a line below that says what it shows. */
export function picture(st: Stage, title: string, note: string, equation: Element | null): HTMLCanvasElement {
  return st.centred(() => {
    const src = st.capture(2),
      c = document.createElement('canvas'),
      s = src.width / st.width,
      foot = Math.round(46 * s),
      g = c.getContext('2d')!;
    c.width = src.width;
    c.height = src.height + foot;
    g.fillStyle = '#071226';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0);
    const o = st.renderer.domElement.getBoundingClientRect();
    g.save();
    g.beginPath();
    g.rect(0, 0, src.width, src.height);
    g.clip();
    paintText(g, st.labelRoot, s, -o.left, -o.top);
    if (equation) {
      const b = equation.getBoundingClientRect();
      paintText(g, equation, s, st.width / 2 - (b.left + b.right) / 2, 24 - b.top);
    }
    g.restore();
    const F = '"Commissioner Variable", sans-serif',
      y = src.height + foot / 2,
      by = 'The Molecular Universe, E. Roohi';
    g.textBaseline = 'middle';
    g.fillStyle = '#eef4fa';
    g.font = `600 ${15 * s}px ${F}`;
    g.fillText(title, 16 * s, y);
    const x = 30 * s + g.measureText(title).width;
    g.fillStyle = '#a7bbd0';
    g.font = `400 ${13 * s}px ${F}`;
    const end = c.width > 900 * s ? c.width - 40 * s - g.measureText(by).width : c.width - 16 * s;
    let t = note;
    while (t && x + g.measureText(t).width > end) {
      const cut = t.replace(/[.]$/, '').lastIndexOf('. ');
      t = cut > 0 ? t.slice(0, cut + 1) : '';
    }
    if (t) g.fillText(t, x, y);
    g.textAlign = 'right';
    if (c.width > 900 * s) g.fillText(by, c.width - 16 * s, y);
    return c;
  });
}
