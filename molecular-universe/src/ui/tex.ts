import katex from 'katex';

/** TeX to HTML with KaTeX. */
export const tex = (s: string, display = false): string =>
  katex.renderToString(s, { displayMode: display, throwOnError: false, trust: true, strict: false, output: 'html' });

/** Text with $inline math$ and **bold**. */
export function rich(s: string): string {
  const out: string[] = [];
  const parts = s.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g);
  for (const p of parts) {
    if (p.startsWith('$$')) out.push(tex(p.slice(2, -2), true));
    else if (p.startsWith('$')) out.push(tex(p.slice(1, -1)));
    else
      out.push(
        p
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/_([^_]+)_/g, '<em>$1</em>'),
      );
  }
  return out.join('');
}
