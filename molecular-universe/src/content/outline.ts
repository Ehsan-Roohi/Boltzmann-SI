import type { Chapter } from '../app/chapter';

const stop = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);

/** The explanations of a chapter as one paragraph for the page in words. */
export const outlineOf = (c: Chapter): string =>
  `<p class="steps">Explained in ${c.topics.reduce((a, t) => a + t.steps.length, 0)} steps: ${c.topics
    .map((t) => stop(t.title))
    .join(' ')}</p>`;

/** The same, short, for the table in the README. */
export const topicsOf = (c: Chapter): string =>
  `${c.topics.map((t) => t.name).join('; ')} (${c.topics.reduce((a, t) => a + t.steps.length, 0)} steps)`;

export const totals = (all: Chapter[]) => ({
  topics: all.reduce((a, c) => a + c.topics.length, 0),
  steps: all.reduce((a, c) => a + c.topics.reduce((b, t) => b + t.steps.length, 0), 0),
  tour: all.reduce((a, c) => a + c.tour.length, 0),
});
