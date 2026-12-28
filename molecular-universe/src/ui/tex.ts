import katex from 'katex';

/** TeX to HTML with KaTeX. */
export const tex = (s: string, display = false): string =>
  katex.renderToString(s, { displayMode: display, throwOnError: false, trust: true, strict: false, output: 'html' });

/**
 * Text with $inline math$ and **bold**. **+gain** is written in the colour of what comes in, **-loss** in that of
 * what goes out, and [[#9db8f2|nitrogen]] puts a dot of that colour before the word, as a key to the scene.
 */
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
          .replace(
            /\*\*([+-]?)([^*]+)\*\*/g,
            (_, k: string, t: string) => `<strong${k ? ` class="${k === '+' ? 'gain' : 'loss'}"` : ''}>${t}</strong>`,
          )
          .replace(/_([^_]+)_/g, '<em>$1</em>')
          .replace(/\[\[(#[0-9a-f]{6})\|([^\]]+)\]\]/gi, '<span class="key"><i style="background:$1"></i>$2</span>'),
      );
  }
  return out.join('');
}
