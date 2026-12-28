import { describe, expect, it } from 'vitest';
import katex from 'katex';
import type { App } from '../src/app/app';
import type { Chapter } from '../src/app/chapter';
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
import { history } from '../src/content/history';
import { outlineOf, topicsOf, totals } from '../src/content/outline';
import { readFileSync } from 'fs';

// the texts are part of the chapters; nothing is drawn here
const ALL: Chapter[] = [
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

describe('the explanations beside the scenes', () => {
  for (const { id, topics, groups, tour } of ALL) {
    it(`${id}: every topic has steps with a title and plain words for everyone`, () => {
      expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length);
      for (const t of topics) {
        expect(t.steps.length).toBeGreaterThan(0);
        for (const s of t.steps) {
          expect(s.title.length).toBeGreaterThan(4);
          expect(s.say.length, `${t.id}: ${s.title}`).toBeGreaterThan(120);
          // what a newcomer reads at first sight stays short
          expect(s.say.length, `${t.id}: ${s.title}`).toBeLessThan(620);
          // plain words may name a quantity, but formulas belong to the texts for students
          for (const m of s.say.match(/\$[^$]+\$/g) ?? []) expect(m.length, `${t.id}: ${s.title}`).toBeLessThan(26);
        }
      }
      if (groups) expect(groups.flatMap((g) => g[1]).sort()).toEqual(topics.map((t) => t.id).sort());
      expect(tour.length).toBeGreaterThan(0);
    });
    it(`${id}: every formula can be typeset`, () => {
      for (const t of topics)
        for (const s of t.steps)
          for (const text of [s.title, s.say, s.more ?? '', s.deep ?? '']) {
            expect((text.match(/\$/g) ?? []).length % 2, text).toBe(0);
            for (const m of text.match(/\$\$[^$]+\$\$|\$[^$]+\$/g) ?? [])
              expect(
                () => katex.renderToString(m.replace(/^\$+|\$+$/g, ''), { throwOnError: true }),
                m,
              ).not.toThrow();
          }
    });
  }
  it('every button in the history opens an explanation that exists', () => {
    for (const { see } of history) {
      if (!see) continue;
      const c = ALL.find((q) => q.id === see.id);
      expect(c, see.id).toBeDefined();
      if (see.topic) {
        const t = c!.topics.find((q) => q.id === see.topic);
        expect(t, `${see.id}: ${see.topic}`).toBeDefined();
        expect(t!.steps.length).toBeGreaterThan(see.step ?? 0);
      }
    }
  });
  it('the page in words and the README list them all (scripts/outline.ts writes both)', () => {
    const at = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'),
      page = at('index.html'),
      readme = at('README.md'),
      n = totals(ALL);
    for (const c of ALL) {
      expect(page).toContain(outlineOf(c));
      expect(readme).toContain(` | ${topicsOf(c)} | `);
    }
    expect(readme).toContain(`${n.topics} explanations in ${n.steps} steps`);
    expect(readme).toContain(`guided tour of ${n.tour} steps`);
  });
});
