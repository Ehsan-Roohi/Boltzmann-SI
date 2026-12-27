/* Search box of the site.
   One line in the head of a page switches it on (path relative to the page):
     <script defer src="../assets/search.js"></script>
   There is no index file to rebuild. When a visitor opens the search, the script reads the pages
   themselves: it starts from the menu and follows every internal link, so a new page or a new
   sentence is found as soon as it is online. The cases of the interactive benchmark come from
   benchmark/data/index.json. Nothing is loaded before the visitor turns to the search. */
(() => {
'use strict';
if (window.siteSearch) return;
window.siteSearch = true;

const ROOT = new URL('../', document.currentScript.src).href;
const STORE = 'site-search-1', KEEP = 10 * 60e3;          /* the pages read are kept for ten minutes, per tab */
const EXAMPLES = ['normal shock', 'thermal creep', 'RaySpec', 'cold to hot', 'momentFoam', 'Crookes radiometer'];

/* ---------- 1. From a page to its sections ----------
   Text that does not stand on the page letter for letter (formulas turned into plain signs, spaces
   added between table cells) is put between the private characters IN and OUT; a block ends with \n. */
const IN = '\uE000', OUT = '\uE001', MARKS = /[\uE000\uE001]/g;
const added = s => IN + s + OUT, CELL = added(' · ');
const show = s => s.replace(MARKS, '');

const GREEK = {alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',chi:'χ',psi:'ψ',omega:'ω'};
const SIGNS = Object.assign({varepsilon:'ε',vartheta:'θ',varphi:'φ',varsigma:'ς',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Sigma:'Σ',Phi:'Φ',Omega:'Ω',int:'∫',sum:'∑',partial:'∂',nabla:'∇',infty:'∞',times:'×',cdot:'·',pm:'±',le:'≤',leq:'≤',ge:'≥',geq:'≥',lt:'<',gt:'>',ll:'≪',gg:'≫',lesssim:'≲',gtrsim:'≳',ne:'≠',neq:'≠',approx:'≈',simeq:'≈',sim:'~',propto:'∝',to:'→',rightarrow:'→',mapsto:'↦',leftarrow:'←',in:'∈',ell:'ℓ',sqrt:'√',circ:'°',odot:'⊙',ast:'*',dots:'…',ldots:'…',cdots:'…',langle:'⟨',rangle:'⟩',parallel:'∥',perp:'⊥',prime:'′',quad:' ',qquad:' '}, GREEK);
const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
const raised = s => /^[+−-]?\d+$/.test(s) ? s.replace(/\d/g, d => SUPER[d]).replace(/[−-]/, '⁻').replace('+', '⁺') : '^' + s;
const lowered = s => /^\d+$/.test(s) ? s.replace(/\d/g, d => SUB[d]) : '_' + s;
const plainMath = s => s.replace(/~/g, ' ')
  .replace(/\\(?:math[a-z]+|text[a-z]*|rm|bf|it|boldsymbol|operatorname|left|right|[bB]igg?[lr]?|displaystyle|tilde|widetilde|hat|widehat|bar|overline|vec|dot)(?![A-Za-z])\s*/g, '')
  .replace(/\\[dt]?frac\s*(?:\{([^{}]*)\}|(\w))\s*(?:\{([^{}]*)\}|(\w))/g, (_, a, b, c, d) => (a || b) + '/' + (c || d))
  .replace(/\\([A-Za-z]+)(\s?)/g, (_, c, gap) => SIGNS[c] || c + gap)
  .replace(/\\[,;:! ]/g, ' ').replace(/\\(.)/g, '$1')
  .replace(/\^\{?(\d+)\}?/g, (_, d) => raised(d)).replace(/_\{?(\d+)\}?/g, (_, d) => lowered(d))
  .replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();

const literal = s => s.replace(MARKS, '')
  .replace(/\\\[[\s\S]*?\\\]/g, added(' … '))
  .replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => added(plainMath(m)))
  .replace(/[\u00a0\u2007\u2009\u202f]/g, added(' '))
  .replace(/[ \t\r\n]+/g, ' ');

const SKIP = new Set(['script', 'style', 'svg', 'noscript', 'template', 'nav', 'video', 'audio', 'select', 'output', 'math']);
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'cite', 'code', 'del', 'dfn', 'em', 'i', 'ins', 'kbd', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr']);
const SMALL = new Set(['sub', 'sup']);

/* writes the text of a node with write(); heading(el) may take an element over */
function walk(node, write, heading) {
  for (const n of node.childNodes) {
    const prev = n.previousSibling;
    if (n.nodeType === 3) {
      if (/^\s*\d{1,2}:\d\d\s*$/.test(n.data)) continue;                        /* time stamps of the films */
      if (prev && prev.nodeType === 1 && !SMALL.has(prev.localName) && /[a-z]{3}\|[A-Z]|\d\|[A-Z][a-z ]/.test(prev.textContent.slice(-3) + '|' + n.data.slice(0, 2))) write(added(' '));
      write(literal(n.data));
      continue;
    }
    if (n.nodeType !== 1) continue;
    const tag = n.localName;
    if (SKIP.has(tag) || n.hasAttribute('hidden') || n.getAttribute('aria-hidden') === 'true') continue;
    if (n.className === 'n' && /^\d+$/.test(n.textContent)) continue;            /* number of entries beside a heading */
    if (heading && heading(n, tag)) continue;
    if (tag === 'br') { write(added(' ')); continue; }
    if (SMALL.has(tag)) {
      if (!n.children.length && !/\\\(/.test(n.textContent)) { write(added((tag === 'sup' ? raised : lowered)(n.textContent.trim()))); continue; }
      write(added(tag === 'sup' ? '^' : '_'));
    }
    const block = !INLINE.has(tag), cell = tag === 'td' || tag === 'th';
    if (cell) { if (n.previousElementSibling) write(CELL); }
    else if (block) write('\n');
    else if (prev && !SMALL.has(tag) && (prev.nodeType === 1 ? !SMALL.has(prev.localName) : /[a-z]$/.test(prev.data || '') && /^\d/.test(n.textContent))) write(added(' '));
    walk(n, write, heading);
    if (block && !cell) write('\n');
  }
}
const tidy = s => s.replace(/ *\n[\n ]*/g, '\n').replace(/ {2,}/g, ' ').trim();
const textOf = el => { let s = ''; walk(el, t => { s += t; }); return tidy(s).replace(/\n/g, ' '); };

/* address of a page of this site, without anchor; null for anything else */
function pageAddress(href, base) {
  let u;
  try { u = new URL(href, base); } catch (e) { return null; }
  u.hash = u.search = '';
  const s = u.href.replace(/index\.html$/, '');
  return s.startsWith(ROOT) && /(\/|\.html)$/.test(s) ? s : null;
}

/* a page: {u: address, t: title, c: second part of the title, m: name in the menu, k: its lists of contents, s: sections}
   a section: {l: level, i: anchor, n: 1 if the anchor is only near, h: heading, x: heading above it, w: weight, t: text} */
function readPage(doc, url) {
  const main = doc.querySelector('main');
  if (!main) return null;
  const home = url === ROOT;
  const name = doc.title.split('|').map(s => s.trim()).filter(s => s && s !== 'Boltzmann-SI');
  const page = {u: url.slice(ROOT.length), t: home ? 'Home' : name[0] || url.slice(ROOT.length), c: home ? 'Boltzmann Super Intelligence' : name[1] || '', m: menu.get(url) || '',
    k: [...main.querySelectorAll('nav')].map(n => n.textContent).join('\n'), s: []};
  const above = [];
  let cur;
  const start = (level, id, near, head, teaser) => {
    above.length = Math.min(above.length, level);
    cur = {l: level, i: id, n: near ? 1 : 0, h: head, x: above.filter(Boolean).pop() || '', w: (home ? .6 : menu.has(url) ? 1 : .85) * (teaser ? .5 : 1), t: ''};
    above[level] = level > 1 ? head : '';
    page.s.push(cur);
  };
  start(1, '', false, '', false);
  const about = doc.querySelector('meta[name="description"]');
  if (about) cur.t = added(about.content.replace(/\s+/g, ' ')) + '\n';

  walk(main, t => { cur.t += t; }, function heading(n, tag) {
    if (tag === 'details') { const back = cur; walk(n, t => { cur.t += t; }, heading); cur = back; cur.t += '\n'; return true; }
    if (!/^(h[1-4]|summary)$/.test(tag)) return false;
    const head = textOf(n);
    if (!head) return true;
    if (tag === 'h1' && !page.s[0].h) { page.s[0].h = head; return true; }
    /* the anchor of the section if this heading opens it, otherwise the heading's own */
    let box = n.parentElement;
    while (box && box !== main && !box.id) box = box.parentElement;
    if (box === main) box = null;
    const opens = box && box.querySelector('h1,h2,h3,h4,summary') === n;
    const link = n.closest('a[href]') || n.querySelector('a[href]');
    const goes = link && pageAddress(link.getAttribute('href'), url);
    start(tag === 'summary' ? 5 : +tag[1], opens ? box.id : n.id || (box ? box.id : ''), !opens && !n.id, head, goes && goes !== url);
    return true;
  });
  page.s.forEach(s => { s.t = tidy(s.t); });
  return page;
}

/* the cases of the interactive benchmark, as sections of its page */
async function readCases() {
  const page = pages.find(p => p.u === 'benchmark/');
  if (!page) return;
  const value = (label, v) => !v || /^not a parameter/.test(v) ? '' : /^(\p{Lu}|\S+ [=≈])/u.test(v) ? v : label + ' ' + v;
  const list = await (await fetch(ROOT + 'benchmark/data/index.json')).json();
  list.forEach(c => page.s.push({l: 3, i: c.id, x: 'Interactive case', w: .7, t: '', e: 1,
    h: [c.geo, value('Mach', c.mach), value('Kn', c.kn), c.op].filter(Boolean).join(' · ')}));
}

/* ---------- 2. Reading the site ---------- */
let pages = [], reading = null, ready = false, seen = new Set(), done = 0, failed = 0;
const menu = new Map();                                                          /* address: name in the menu */

function restore() {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE));
    if (s && Date.now() - s.time < KEEP && s.root === ROOT) { pages = s.pages; return true; }
  } catch (e) {}
  return false;
}

function readSite() {
  if (reading) return reading;
  pages = []; seen = new Set(); done = failed = 0; ready = false;
  return reading = (async () => {
    if (!restore()) {
      const queue = [];
      const add = u => { if (u && !seen.has(u)) { seen.add(u); queue.push(u); } };
      add(ROOT);
      document.querySelectorAll('header a[href]').forEach(a => { const u = pageAddress(a.href, ROOT); if (u && !menu.get(u)) menu.set(u, a.textContent.replace(/^\d+ · /, '').trim()); add(u); });
      const one = async url => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(r.status);
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        doc.querySelectorAll('a[href]').forEach(a => add(pageAddress(a.getAttribute('href'), url)));
        const page = readPage(doc, url);
        if (page) pages.push(page);
      };
      await new Promise(end => {
        let busy = 0;
        (function next() {
          while (busy < 8 && queue.length) {
            busy++;
            one(queue.shift()).catch(() => { failed++; }).then(() => { busy--; done++; progress(); next(); });
          }
          if (!busy && !queue.length) end();
        })();
      });
      await readCases().catch(() => {});
      if (!failed) try { sessionStorage.setItem(STORE, JSON.stringify({time: Date.now(), root: ROOT, pages: pages.map(p => ({u: p.u, t: p.t, c: p.c, m: p.m, k: p.k, s: p.s.map(s => ({l: s.l, i: s.i, n: s.n, h: s.h, x: s.x, w: s.w, t: s.t, e: s.e}))}))})); } catch (e) {}
    }
    ready = true;
    if (!pages.length) reading = null;                    /* no connection: the next attempt starts again */
    progress(true);
  })();
}

/* ---------- 3. Finding ---------- */
const folded = {};
SUPER.concat('⁻⁺').split('').forEach(c => { folded[c] = ' '; });
SUB.split('').forEach((c, i) => { folded[c] = String(i); });
'‐‑‒–—−'.split('').forEach(c => { folded[c] = ' '; });
folded['’'] = folded['‘'] = "'"; folded['µ'] = 'μ'; folded[IN] = folded[OUT] = ' ';
/* small letters without accents, hyphens as spaces; every character keeps its place */
const fold = s => s.replace(/İ/g, 'I').toLowerCase().replace(/[-_]/g, ' ')
  .replace(/[^\x00-\x7f]/g, c => folded[c] || (folded[c] = c.normalize('NFD')[0]));

const LETTER = /[\p{L}\p{N}]/u, WORD = /[\p{L}\p{N}]+(?:\.\p{N}+)*/gu;
const COMMON = new Set('a an and are as at be by can do does for from how in into is it its of on or that the this to was what when where which who why with'.split(' '));
const TWIN = {}; Object.keys(GREEK).forEach(k => { TWIN[k] = GREEK[k]; TWIN[GREEK[k]] = k; });      /* delta finds δ, δ finds delta */

const queryWords = q => {
  const all = [...new Set(fold(q).replace(/'\p{L}*/gu, ' ').match(WORD) || [])], rare = all.filter(w => !COMMON.has(w));
  return rare.length ? rare : all;
};

/* places of a word in a folded text: whole word 1, beginning of a word 0.8, inside a word 0.35 */
function places(text, word, k, out) {
  for (const w of TWIN[word] ? [word, TWIN[word]] : [word]) {
    for (let p = text.indexOf(w); p >= 0; p = text.indexOf(w, p + w.length)) {
      const before = text[p - 1] || ' ', after = text[p + w.length] || ' ';
      if (/\d/.test(w[0]) && (/\d/.test(before) || before === '.' && /\d/.test(text[p - 2] || ' '))) continue;
      if (/\d$/.test(w) && (/\d/.test(after) || /[.,]/.test(after) && /\d/.test(text[p + w.length + 1] || ' '))) continue;
      const opens = !LETTER.test(before), closes = !LETTER.test(after) || after === 's' && w.length > 2 && !LETTER.test(text[p + w.length + 1] || ' ');
      const q = opens ? (closes ? 1 : w.length > 1 ? .8 : 0) : (w.length > 2 && !/^\d/.test(w) ? .35 : 0);
      if (q) out.push({p, n: w.length, k, q});
    }
  }
  return out;
}
const queryPhrase = q => { const w = fold(q).match(WORD) || []; while (w.length > 1 && COMMON.has(w[0])) w.shift(); while (w.length > 1 && COMMON.has(w[w.length - 1])) w.pop(); return w.join(' '); };
const best = (text, words) => { const b = words.map(() => 0); words.forEach((w, k) => places(text, w, k, []).forEach(m => { b[k] = Math.max(b[k], m.q); })); return b; };

function prepare() {
  pages.forEach(p => {
    if (p.f === undefined) { p.f = fold([p.t, p.c, p.m].join(' | ')); p.fm = fold(p.m); p.fc = fold(p.t); }
    p.s.forEach(s => { if (s.ft === undefined) { s.p = p; s.fh = fold(s.h); s.fx = fold(s.x); s.ft = fold(s.t); } });
  });
}

function find(words, phrase) {
  prepare();
  const sections = [], count = words.map(() => 0);
  let total = 0;
  pages.forEach(p => {
    const title = best(p.f, words);
    p.s.forEach(s => {
      total++;
      const hits = [];
      words.forEach((w, k) => places(s.ft, w, k, hits));
      const head = best(s.fh, words), own = words.map((w, k) => head[k] || (s.l === 1 && title[k]) || hits.some(m => m.k === k));
      own.forEach((o, k) => { if (o) count[k]++; });
      if (own.some(Boolean)) sections.push({s, hits, head, title, above: best(s.fx, words)});
    });
  });
  const rare = count.map(c => Math.log(1 + total / (1 + c))), all = rare.reduce((a, b) => a + b, 0) || 1;
  const sum = f => words.reduce((a, w, k) => a + rare[k] * f(k), 0) / all;
  sections.forEach(r => {
    const {s, hits, head, title, above} = r;
    hits.sort((a, b) => a.p - b.p);
    /* the densest 170 characters inside one block carry the excerpt */
    let top = 0;
    hits.forEach((m, a) => {
      const end = s.t.indexOf('\n', m.p), q = [];
      for (let b = a; b < hits.length && b < a + 40 && hits[b].p < m.p + 170 && (end < 0 || hits[b].p < end); b++) q[hits[b].k] = Math.max(q[hits[b].k] || 0, hits[b].q);
      const from = s.t.lastIndexOf('\n', m.p) + 1, row = s.t.slice(from, end < 0 ? undefined : end).includes(CELL);
      const v = sum(k => q[k] || 0) * (row ? .8 : 1);
      if (v > top + 1e-6) { top = v; r.at = m; }
    });
    r.cover = sum(k => head[k] || title[k] || above[k] || hits.some(m => m.k === k) ? 1 : 0);
    r.inHead = head.every(Boolean);
    const h = sum(k => head[k]), t = sum(k => title[k]), several = phrase.includes(' '), first = s.l === 1;
    r.score = (3 * h * Math.sqrt(h) + (first ? 5.5 : 1.2) * t * t + .7 * sum(k => above[k]) + 1.6 * top + .25 * Math.log(1 + hits.length) + (r.inHead ? 1 : 0) + (s.fh.startsWith(words[0]) ? .3 : 0)
      + (s.fh === phrase ? 2 : 0) + (first && (s.p.fm === phrase || s.p.fc === phrase) ? 3 : 0)
      + (several ? (s.fh.includes(phrase) ? 2 : 0) + (first && s.p.f.includes(phrase) ? 2 : 0) + (s.ft.includes(phrase) ? 1 : 0) : 0))
      * r.cover * r.cover * s.w;
  });
  const most = sections.reduce((a, r) => Math.max(a, r.cover), 0);
  const groups = new Map();
  sections.filter(r => r.cover > most - 1e-6).sort((a, b) => b.score - a.score).forEach(r => {
    const g = groups.get(r.s.p) || {page: r.s.p, list: [], score: 0};
    g.score += g.list.length ? (g.list.length < 6 ? .06 * r.score : 0) : r.score;
    g.list.push(r);
    groups.set(r.s.p, g);
  });
  return {groups: [...groups.values()].sort((a, b) => b.score - a.score), most, count};
}

/* a word that is nowhere on the site: the nearest word that is */
let vocabulary = null;
function nearest(word) {
  if (!vocabulary) {
    vocabulary = new Map();
    pages.forEach(p => p.s.forEach(s => {
      const raw = s.h + ' ' + s.t;
      (fold(raw).match(WORD) || []).forEach(w => { if (w.length > 3 && !/\d/.test(w)) vocabulary.set(w, (vocabulary.get(w) || 0) + 1); });
      (raw.match(/[A-Za-z]+(?:[-‑–][A-Za-z]+)+/g) || []).forEach(w => { const f = fold(w); vocabulary.set(f.replace(/ /g, ''), f); });
    }));
  }
  const parts = word.match(/^([a-z]+)(\d[\d.]*)$/);                              /* mach10, kn0.25 */
  if (parts) return parts.slice(1).join(' ');
  if (typeof vocabulary.get(word) === 'string') return vocabulary.get(word);     /* raypinn: ray pinn */
  if (word.length < 4) return '';
  let found = '', least = word.length < 8 ? 1.5 : 2.5, often = 0;
  vocabulary.forEach((n, w) => {
    if (typeof n === 'string' || Math.abs(w.length - word.length) >= least) return;
    const d = distance(word, w, least);
    if (d < least || d === least && n > often) { found = w; least = d; often = n; }
  });
  return found;
}
function distance(a, b, limit) {                                                 /* letters changed, missing, added or swapped */
  let two = [], one = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
      low = Math.min(low, row[j]);
    }
    if (low > limit) return 99;
    two = one; one = row;
  }
  return one[b.length];
}

/* ---------- 4. Links that lead to the very sentence ----------
   Browsers with text fragments scroll to the words and mark them; the others go to the section. */
function target(r) {                                                             /* {href, i: anchor, w: words} */
  const s = r.s, page = ROOT + s.p.u;
  if (s.e) return {href: page + '#' + s.i, i: 'm-pinn', w: ''};                  /* a benchmark case: to its menus and plot */
  let w = '';
  if (!r.inHead && r.at) w = sentence(s, 't', r.at.p);
  if (!w && s.l > 1 && (s.n || !s.i)) w = sentence(s, 'h', 0);
  const mark = w && 'fragmentDirective' in document ? ':~:text=' + encodeURIComponent(w).replace(/-/g, '%2D') : '';
  return {href: page + (s.i || mark ? '#' + encodeURIComponent(s.i) + mark : ''), i: s.i, w};
}
/* Many figures have no stated size and push the text away while they load:
   after a jump the place is held until the page is at rest or the visitor moves. */
function arrive(go) {
  const has = e => e.textContent.replace(/\s+/g, ' ').includes(go.w);
  const main = document.querySelector('main');
  let e = null;
  if (go.w && main && has(main)) {
    e = main;
    for (let c; (c = [...e.children].find(has));) e = c;                         /* the smallest element with the words */
  } else if (go.i) e = document.getElementById(go.i);
  if (!e) return;
  const closed = e.closest('details');
  if (closed) closed.open = true;
  const hold = () => {
    const r = e.getBoundingClientRect(), away = r.top > innerHeight * .7 || (go.w ? r.bottom < 40 : r.top < -4);
    if (away) e.scrollIntoView({block: go.w ? 'center' : 'start', behavior: 'instant'});
  };
  const watch = new ResizeObserver(hold), stop = () => watch.disconnect();
  watch.observe(document.body);
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(t => addEventListener(t, stop, {once: true, passive: true}));
  setTimeout(stop, 8000);
}
/* the words of a section around a place, as many as it takes to be unmistakable; '' if that fails */
function sentence(s, field, at) {
  const p = s.p, text = s[field];
  if (p.all === undefined) {
    p.all = '';
    p.s.forEach(x => ['h', 't'].forEach(f => { x[f + 'o'] = p.all.length; p.all += x[f].replace(/\uE000[^\uE001]*\uE001/g, m => '\n'.repeat(m.length)).toLowerCase() + '\n'; }));
    p.nav = (p.k || '').toLowerCase();
  }
  if (text.lastIndexOf(IN, at) > text.lastIndexOf(OUT, at)) at = text.indexOf(OUT, at) + 1;
  const stop = /[\n\uE000\uE001]/, sign = /[^\p{L}\p{N}]/u;
  let a = at, b = at;
  while (a > 0 && !stop.test(text[a - 1])) a--;
  while (b < text.length && !stop.test(text[b])) b++;
  let from = at, to = at, words = 0;
  while (from > a && text[from - 1] !== ' ') from--;
  for (let back = false; words < 14; words++, back = words % 4 === 2) {           /* a word more, now and then one in front */
    if (back && from > a || to >= b) { if (from <= a) break; from = Math.max(a, text.lastIndexOf(' ', from - 2) + 1); }
    else { to = text.indexOf(' ', to + 1); if (to < 0 || to > b) to = b; }
    if (words < 3 && (from > a || to < b)) continue;
    let x = from, y = to;
    while (x < y && sign.test(text[x])) x++;
    while (y > x && sign.test(text[y - 1])) y--;
    const w = text.slice(x, y).toLowerCase();
    if (w.includes(' ') && !p.nav.includes(w) && p.all.indexOf(w) === s[field + 'o'] + x) return text.slice(x, y);
  }
  return '';
}

/* ---------- 5. The box ---------- */
const make = (tag, set, ...kids) => { const e = Object.assign(document.createElement(tag), set); e.append(...kids.filter(k => k !== null && k !== undefined && k !== '')); return e; };
const marked = (text, hits, from, to) => {                                       /* text[from, to) with the words found in bold */
  const out = [];
  let p = from;
  hits.filter(m => m.p >= from && m.p + m.n <= to).forEach(m => {
    if (m.p < p) return;
    out.push(show(text.slice(p, m.p)), make('mark', {textContent: show(text.slice(m.p, m.p + m.n))}));
    p = m.p + m.n;
  });
  out.push(show(text.slice(p, to)));
  return out.map(x => typeof x === 'string' ? x.replace(/([.:;!?…])\n/g, '$1 ').replace(/\n/g, ' · ') : x).filter(x => x !== '');
};
function excerpt(r) {
  const t = r.s.t, SIZE = 185, lines = [];
  for (let a = 0, b; a < t.length; a = b + 1) { b = t.indexOf('\n', a); if (b < 0) b = t.length; lines.push([a, b]); }
  const words = l => /\p{L}{3}/u.test(t.slice(l[0], l[1]));
  /* the line with the match; if there is none, or only numbers in it, the first real sentence */
  let k = r.at ? lines.findIndex(l => l[1] > r.at.p) : -1;
  if (k < 0 || !words(lines[k])) k = lines.findIndex(l => l[1] - l[0] > 60 && !t.slice(l[0], l[1]).includes(CELL));
  if (k < 0) k = lines.findIndex(words);
  if (k < 0) return null;
  let [a, b] = lines[k];
  const from = a, to = b;
  if (b - a > SIZE + 25) {
    if (r.at && r.at.p > a + 70 && r.at.p < b) a = Math.min(t.lastIndexOf(' ', r.at.p - 45) + 1, Math.max(a, t.lastIndexOf(' ', b - SIZE) + 1));
    if (b - a > SIZE + 25) b = t.lastIndexOf(' ', a + SIZE);
  }
  while (b - a < 90 && lines[k + 1] && b === lines[k][1]) { k++; b = Math.min(lines[k][1], a + SIZE); if (b < lines[k][1]) b = Math.max(lines[k][0], t.lastIndexOf(' ', b)); }
  return make('span', {className: 'text'}, a > from ? '… ' : '', ...marked(t, r.hits, a, b), b < to || k < lines.length && b < lines[k][1] ? ' …' : '');
}

const host = document.createElement('site-search');
const root = host.attachShadow({mode: 'open'});
const lens = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="8.6" cy="8.6" r="5.6"/><path d="m12.9 12.9 4.3 4.3"/></svg>';
root.innerHTML = `<style>
:host{all:initial;display:block;flex:none;align-self:center;margin:-6px 0 -6px auto;--w:var(--wine,#840028);--i:#1d282b;--m:#52636a;--l:#ced7d4;color:var(--i);font:400 16px/1.5 Inter,"Segoe UI",Arial,sans-serif}
*{box-sizing:border-box}
button{font:inherit;color:inherit;cursor:pointer}
a{color:inherit;text-decoration:none}
:focus-visible{outline:3px solid var(--w);outline-offset:2px}
input:focus-visible{outline:0}
kbd{font:600 11px/1 Inter,"Segoe UI",Arial,sans-serif;color:var(--m);border:1px solid var(--l);border-radius:4px;padding:3px 6px;background:#fff}
.open{display:flex;align-items:center;gap:9px;width:clamp(180px,19vw,250px);height:38px;margin-right:clamp(6px,1.4vw,18px);padding:0 9px 0 13px;border:1px solid #b3bfbc;border-radius:999px;background:#fff;color:var(--m);font-size:15px}
.open:hover{border-color:var(--w);color:var(--i)}
.open kbd{margin-left:auto}
dialog{width:min(740px,calc(100vw - 40px));max-width:none;height:fit-content;max-height:min(80vh,780px);margin:8vh auto auto;padding:0;border:0;border-radius:12px;background:#fcfcf9;color:var(--i);box-shadow:0 24px 70px rgba(20,28,30,.3);overflow:hidden}
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:rgba(29,40,43,.45)}
form{display:flex;align-items:center;gap:6px;flex:none;margin:0;padding:0 8px 0 20px;background:#fff;border-bottom:1px solid var(--l);color:var(--w)}
form:focus-within{box-shadow:inset 0 -2px 0 var(--w)}
input{flex:1;min-width:0;height:62px;padding:0 0 0 8px;border:0;outline:0;background:none;color:var(--i);font:400 19px/1.3 Inter,"Segoe UI",Arial,sans-serif;appearance:none;-webkit-appearance:none}
input::placeholder{color:#64737a;opacity:1}
input::-webkit-search-cancel-button,input::-webkit-search-decoration{display:none;-webkit-appearance:none}
.clear{display:grid;place-items:center;flex:none;width:36px;height:44px;padding:0;border:0;background:none}
.clear[hidden]{display:none}
.close{flex:none;height:44px;padding:0 12px;border:0;border-radius:8px;background:none;color:var(--w);font-weight:600;font-size:15px}
.close:hover{background:#f6eef1}
.body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 12px 14px}
.note{margin:0;padding:12px 10px 4px;color:var(--m);font-size:14px}
.note b{color:var(--i);font-weight:600}
ul{list-style:none;margin:0;padding:0}
.page{padding:8px 0;border-top:1px solid #e3e8e6}
.page:first-child{border-top:0}
.r{display:block;padding:8px 10px;border-radius:7px}
.r:hover{background:#f3f5f3}
.r:focus-visible,.first{background:#f6eef1}
.r:focus-visible{outline-offset:-2px}
.title{font:500 20px/1.25 Georgia,"Times New Roman",serif;letter-spacing:-.01em}
.title+.part{margin-left:9px}
.part{color:var(--m);font-size:13.5px}
.sections{margin-left:10px;border-left:2px solid #e3e8e6;padding-left:6px}
.head{font-weight:600;font-size:15px;line-height:1.35}
.text{display:block;margin-top:2px;color:var(--m);font-size:14px;line-height:1.5;overflow-wrap:anywhere}
mark{background:#f6dfe6;color:var(--w);border-radius:2px;font-weight:600}
.more{margin:2px 0 4px 18px;padding:5px 10px;border:0;border-radius:6px;background:none;color:var(--w);font-weight:600;font-size:14px}
.more:hover{text-decoration:underline}
.try{display:flex;flex-wrap:wrap;gap:8px;padding:10px 10px 8px}
.try button{padding:7px 14px;border:1px solid var(--l);border-radius:999px;background:#fff;font-size:14px}
.try button:hover{border-color:var(--w);color:var(--w)}
.keys{display:flex;gap:18px;flex:none;margin:0;padding:9px 20px;border-top:1px solid var(--l);background:#fff;color:var(--m);font-size:12.5px}
@media(hover:none){kbd,.keys{display:none}.first{background:none}}
@media(max-width:700px){
.open{width:40px;height:40px;margin-right:2px;padding:0;justify-content:center;color:var(--i)}.open span,.open kbd,.keys{display:none}
dialog{width:100vw;height:var(--seen,100dvh);max-height:none;margin:0;border-radius:0}
form{gap:4px;padding:0 4px 0 16px}input{height:58px;font-size:17px}.body{padding:0 6px 20px}.sections{margin-left:8px;padding-left:2px}}
@media(max-width:400px){.open{width:36px;height:36px;margin-right:0}}
@media(max-width:340px){.open{width:32px;height:32px}}
@media print{:host{display:none}}
</style>
<button class="open" type="button" aria-haspopup="dialog" aria-label="Search the site">${lens}<span>Search</span><kbd>/</kbd></button>
<dialog aria-label="Search the site">
<form role="search">${lens}<input type="search" placeholder="Search the site" aria-label="Search the site" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button class="clear" type="button" aria-label="Clear the words" hidden><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="8.4" fill="#8b999d"/><path d="m7 7 6 6M13 7l-6 6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg></button><button class="close" type="button">Close</button></form>
<div class="body"><p class="note"><span class="said" role="status"></span><span class="state"></span></p><div class="list"></div></div>
<p class="keys"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></p>
</dialog>`;
const $ = s => root.querySelector(s);
const button = $('.open'), box = $('dialog'), input = $('input'), note = $('.said'), state = $('.state'), list = $('.list'), body = $('.body'), clear = $('.clear');
const remember = q => { try { q === undefined ? 0 : sessionStorage.setItem(STORE + '-q', q); return sessionStorage.getItem(STORE + '-q') || ''; } catch (e) { return ''; } };

let limit = 12;
const link = (r, ...kids) => {
  const go = target(r), a = make('a', {className: 'r', href: go.href}, ...kids);
  a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;                            /* a new tab or window */
    if (pageAddress(a.href) === pageAddress(location.href)) { box.close(); setTimeout(() => arrive(go)); }
    else try { sessionStorage.setItem(STORE + '-go', JSON.stringify({u: pageAddress(a.href), i: go.i, w: go.w, time: Date.now()})); } catch (err) {}
  });
  return a;
};
function group(g, words) {
  const page = g.page, mark = t => { const h = []; words.forEach((w, k) => places(fold(t), w, k, h)); h.sort((a, b) => a.p - b.p); return marked(t, h, 0, t.length); };
  const intro = g.list.find(r => r.s.l === 1), rest = g.list.filter(r => r !== intro);
  const li = make('li', {className: 'page'});
  const top = link(intro || {s: page.s[0], inHead: true}, make('span', {className: 'title'}, ...mark(page.t)), page.c ? make('span', {className: 'part'}, ...mark(page.c)) : null, intro ? excerpt(intro) : null);
  li.append(top);
  g.links = [intro ? {a: top, score: intro.score} : null].filter(Boolean);
  if (rest.length) {
    const ul = make('ul', {className: 'sections'});
    const put = r => {
      const a = link(r, make('span', {className: 'head'}, ...mark(r.s.h)), r.s.x ? make('span', {className: 'part'}, ' · ' + show(r.s.x)) : null, excerpt(r));
      ul.append(make('li', {}, a));
      return a;
    };
    rest.slice(0, 3).forEach(r => g.links.push({a: put(r), score: r.score}));
    li.append(ul);
    if (rest.length > 3) {
      const more = make('button', {className: 'more', type: 'button', textContent: (rest.length - 3) + ' more on this page'});
      more.addEventListener('click', () => { const a = rest.slice(3).map(put)[0]; more.remove(); a.focus(); });
      li.append(more);
    }
  }
  return li;
}

function results() {
  const q = input.value.trim();
  clear.hidden = !input.value;
  list.textContent = state.textContent = '';
  if (q.length < 2 || !queryWords(q).length) {
    note.textContent = 'Methods, results, benchmark cases, publications and films. For example:';
    list.append(make('div', {className: 'try'}, ...EXAMPLES.map(t => { const b = make('button', {type: 'button', textContent: t}); b.addEventListener('click', () => { input.value = t; input.focus(); changed(); }); return b; })));
    return;
  }
  if (ready && !pages.length) { note.textContent = 'The pages could not be read. Please check the connection and try again.'; return; }
  let words = queryWords(q), phrase = queryPhrase(q), found = find(words, phrase), instead = '';
  if (ready && found.count.some(c => !c)) {
    const fixed = words.map((w, k) => found.count[k] ? w : nearest(w) || w).join(' ');
    if (fixed !== words.join(' ')) { instead = fixed; words = queryWords(fixed); phrase = fixed; found = find(words, phrase); }
  }
  const n = found.groups.length, m = found.groups.reduce((a, g) => a + g.list.length, 0);
  state.textContent = (n && (!ready || failed) ? ' · ' : '') + (!ready ? count() : failed ? failed + (failed === 1 ? ' page' : ' pages') + ' could not be read' : '');
  note.textContent = '';
  if (!n) { if (ready) note.textContent = 'Nothing on the site matches “' + q + '”. A shorter or more general word may help. '; return; }
  note.append(...[
    instead ? make('span', {}, 'Showing results for ', make('b', {textContent: instead}), '. ') : '',
    found.most < .999 && ready ? 'No section has all the words; these come closest. ' : '',
    m + (m === 1 ? ' result on ' : ' results on ') + n + (n === 1 ? ' page' : ' pages')].filter(Boolean));
  list.append(make('ul', {}, ...found.groups.slice(0, limit).map(g => group(g, words))));
  const first = found.groups[0].links.sort((a, b) => b.score - a.score)[0];
  if (first) first.a.classList.add('first');
  if (n > limit) {
    const all = make('button', {className: 'more', type: 'button', textContent: 'Show ' + (n - limit) + ' more pages'});
    all.addEventListener('click', () => { const k = limit; limit = 1e9; results(); const p = list.querySelectorAll('.page')[k]; if (p) p.querySelector('a').focus(); });
    list.append(all);
  }
}
const count = () => 'Reading the site: ' + done + ' of ' + seen.size + ' pages';

/* While pages come in, the count runs; the list itself is renewed once a second at most, so that it
   does not move under the visitor's hands, and at the end. */
let timer = 0;
function progress(last) {
  if (last) vocabulary = null;
  if (!box.open || input.value.trim().length < 2) return;
  const at = list.contains(root.activeElement) && root.activeElement.href;
  if (last) {
    clearTimeout(timer); timer = 0;
    results();
    if (at) ([...list.querySelectorAll('a.r')].find(a => a.href === at) || input).focus();
  } else {
    if (state.textContent) state.textContent = state.textContent.replace(/Reading.*/, count());
    timer = timer || setTimeout(() => { timer = 0; if (!ready && box.open && !list.contains(root.activeElement)) results(); }, 1000);
  }
}
function changed() { limit = 12; body.scrollTop = 0; remember(input.value); if (!reading) readSite(); results(); }

function open() {
  if (box.open) return;
  const bar = innerWidth - document.documentElement.clientWidth, page = document.documentElement.style;
  page.overflow = 'hidden';
  if (bar > 0) page.paddingRight = bar + 'px';
  box.showModal();
  input.value = input.value || remember();
  input.focus();
  input.select();
  readSite();
  results();
}
box.addEventListener('close', () => { document.documentElement.style.overflow = document.documentElement.style.paddingRight = ''; });
box.addEventListener('mousedown', e => { if (e.target === box) box.close(); });  /* a click beside the box */
button.addEventListener('click', open);
button.addEventListener('pointerdown', () => readSite());                        /* a moment before the click */
$('.close').addEventListener('click', () => box.close());
clear.addEventListener('click', () => { input.value = ''; input.focus(); changed(); });
input.addEventListener('input', changed);
$('form').addEventListener('submit', e => {
  e.preventDefault();
  if (matchMedia('(hover:none)').matches) { input.blur(); return; }              /* on a phone: put the keyboard away */
  const q = input.value;
  readSite().then(() => { const first = list.querySelector('.first'); if (first && box.open && input.value === q) first.click(); });
});
box.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); box.close(); return; }           /* some browsers only empty the field */
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || e.altKey || e.ctrlKey || e.metaKey) return;
  const all = [input, ...list.querySelectorAll('a.r,.more')], k = all.indexOf(root.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
  e.preventDefault();
  if (all[k]) { all[k].focus(); if (!k) body.scrollTop = 0; }
});
document.addEventListener('keydown', e => {
  const t = e.composedPath()[0];
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !(t.matches && t.matches('input,textarea,select,[contenteditable]')) || (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); }
});
if (window.visualViewport) visualViewport.addEventListener('resize', () => host.style.setProperty('--seen', visualViewport.height * visualViewport.scale + 'px'));  /* room left by the keyboard of a phone */

try {
  const go = JSON.parse(sessionStorage.getItem(STORE + '-go'));
  sessionStorage.removeItem(STORE + '-go');
  if (go && Date.now() - go.time < 30e3 && go.u === pageAddress(location.href)) arrive(go);
} catch (e) {}

const header = document.querySelector('header');
const logo = header && header.querySelector('a');
if (logo) logo.after(host); else (header || document.body).prepend(host);
})();
