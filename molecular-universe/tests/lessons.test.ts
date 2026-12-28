import { describe, expect, it } from 'vitest';
import katex from 'katex';
import type { Topic } from '../src/app/chapter';
import { LESSONS as boltzmann, GROUPS } from '../src/chapters/boltzmann/lessons';

const ALL: Record<string, Topic[]> = { boltzmann };

describe('the explanations beside the scenes', () => {
  for (const [name, topics] of Object.entries(ALL)) {
    it(`${name}: every topic has steps with a title and plain words for everyone`, () => {
      expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length);
      for (const t of topics) {
        expect(t.steps.length).toBeGreaterThan(0);
        for (const s of t.steps) {
          expect(s.title.length).toBeGreaterThan(4);
          expect(s.say.length, `${t.id}: ${s.title}`).toBeGreaterThan(120);
          // what a newcomer reads at first sight stays short
          expect(s.say.length, `${t.id}: ${s.title}`).toBeLessThan(620);
        }
      }
    });
    it(`${name}: every formula can be typeset`, () => {
      for (const t of topics)
        for (const s of t.steps)
          for (const text of [s.title, s.say, s.more ?? '', s.deep ?? ''])
            for (const m of text.match(/\$\$[^$]+\$\$|\$[^$]+\$/g) ?? [])
              expect(
                () => katex.renderToString(m.replace(/^\$+|\$+$/g, ''), { throwOnError: true }),
                m,
              ).not.toThrow();
    });
  }
  it('the list among the instruments holds every topic of the Boltzmann chapter once', () => {
    expect(GROUPS.flatMap((g) => g[1]).sort()).toEqual(boltzmann.map((t) => t.id).sort());
  });
});
