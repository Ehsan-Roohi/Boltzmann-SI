/** Minimal DOM and reactive helpers. */
type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string; style?: string | Partial<CSSStyleDeclaration> };

/** Create an element with attributes, listeners and children. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props)
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = String(v);
      else if (k === 'style') {
        if (typeof v === 'string') e.style.cssText = v;
        else Object.assign(e.style, v);
      } else if (k.startsWith('on') && typeof v === 'function')
        e.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'html') e.innerHTML = String(v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, String(v));
    }
  append(e, kids);
  return e;
}
/** Append children; arrays are flattened, null and false are skipped. */
export function append(e: Element, kids: Child[]): void {
  for (const c of kids) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(e, c);
    else e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
/** Remove all children. */
export const clear = (e: Element) => {
  while (e.firstChild) e.firstChild.remove();
  return e;
};

/** Observable value. */
export class Signal<T> {
  private subs = new Set<(v: T) => void>();
  constructor(private v: T) {}
  get value(): T {
    return this.v;
  }
  set value(x: T) {
    if (x === this.v) return;
    this.v = x;
    this.emit();
  }
  emit(): void {
    for (const f of [...this.subs]) f(this.v);
  }
  /** Subscribe and call at once. Returns the unsubscribe function. */
  on(f: (v: T) => void, now = true): () => void {
    this.subs.add(f);
    if (now) f(this.v);
    return () => this.subs.delete(f);
  }
}

const SUP: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
/** Digits as Unicode superscripts. */
export const sup = (n: number | string) =>
  String(n)
    .split('')
    .map((c) => SUP[c] ?? c)
    .join('');

/** Significant-digit formatting with real minus signs and powers of ten. */
export function fmt(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e5 || a < 1e-3) {
    let e = Math.floor(Math.log10(a));
    let m = x / Math.pow(10, e);
    if (Math.abs(+m.toFixed(sig - 1)) >= 10) {
      m /= 10;
      e++;
    }
    return `${m.toFixed(sig - 1).replace('-', '−')} × 10${sup(e)}`;
  }
  const d = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
  const s = x.toFixed(Math.min(8, d));
  return (a >= 1e4 ? Number(s).toLocaleString('en-US') : s).replace('-', '−');
}
/** A rounded number with thousands separators. */
export const int = (x: number) => Math.round(x).toLocaleString('en-US').replace('-', '−');

const PRE: [number, string][] = [
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
  [1e-12, 'p'],
  [1e-15, 'f'],
];
/** Engineering prefix for a length, time and so on. */
export function eng(x: number, unit: string, sig = 3): string {
  const a = Math.abs(x);
  if (a === 0) return `0 ${unit}`;
  for (const [f, p] of PRE) if (a >= f * 0.9995) return `${fmt(x / f, sig)} ${p}${unit}`;
  return `${fmt(x, sig)} ${unit}`;
}
