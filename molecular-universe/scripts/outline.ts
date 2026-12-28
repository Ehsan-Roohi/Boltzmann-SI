/** Writes the list of explanations into index.html (for search, and for browsers without WebGL 2) and README.md.
 *  Usage: npx tsx scripts/outline.ts, after a topic was added, renamed or given another number of steps.
 *  tests/lessons.test.ts fails when the two files are behind the chapters. */
import { readFileSync, writeFileSync } from 'fs';
import type { App } from '../src/app/app';
import { AirChapter } from '../src/chapters/ch01';
import { FollowChapter } from '../src/chapters/ch02';
import { MaxwellChapter } from '../src/chapters/ch03';
import { CollisionChapter } from '../src/chapters/ch04';
import { BoltzmannChapter } from '../src/chapters/boltzmann';
import { EntropyChapter } from '../src/chapters/ch06';
import { KnudsenChapter } from '../src/chapters/ch07';
import { SurfaceChapter } from '../src/chapters/ch08';
import { DsmcChapter } from '../src/chapters/ch09';
import { FluidsChapter } from '../src/chapters/ch10';
import { FutureChapter } from '../src/chapters/ch11';
import { outlineOf, topicsOf, totals } from '../src/content/outline';

const ALL = [
  AirChapter,
  FollowChapter,
  MaxwellChapter,
  CollisionChapter,
  BoltzmannChapter,
  EntropyChapter,
  KnudsenChapter,
  SurfaceChapter,
  DsmcChapter,
  FluidsChapter,
  FutureChapter,
].map((K) => new K({} as App));

let page = readFileSync('index.html', 'utf8'),
  readme = readFileSync('README.md', 'utf8');
for (const [i, c] of ALL.entries()) {
  const head = `<section id="${c.id}"><h2>${c.title}</h2>`,
    a = page.indexOf(head),
    b = page.indexOf('</section>', a);
  if (a < 0 || b < 0) throw new Error(`index.html has no section for ${c.id}`);
  const text = page.slice(a, b).replace(/<p class="steps">.*?<\/p>/, '');
  page = page.slice(0, a) + text + outlineOf(c) + page.slice(b);
  const row = readme.split('\n').find((l) => l.startsWith(`| ${i + 1} | ${c.title} |`));
  if (!row) throw new Error(`README.md has no row for chapter ${i + 1}`);
  const cells = row.split(' | ');
  cells[2] = topicsOf(c);
  readme = readme.replace(row, cells.join(' | '));
}
const n = totals(ALL);
readme = readme
  .replace(/\d+ explanations in \d+ steps/g, `${n.topics} explanations in ${n.steps} steps`)
  .replace(/guided tour of \d+ steps/g, `guided tour of ${n.tour} steps`);
writeFileSync('index.html', page);
writeFileSync('README.md', readme);
console.log(n);
