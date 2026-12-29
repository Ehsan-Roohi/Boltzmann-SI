import { it, expect } from 'vitest';
import { Departure } from '../src/physics/departure';
import { reflect } from '../src/physics/gsi';
import { Rng } from '../src/physics/rng';

it('counts all projected diffuse directions and approaches the integrated cosine law', () => {
  const a = new Departure(),
    r = new Rng(313);
  for (let i = 0; i < 1000000; i++) {
    const v = [-2, 1, 0];
    reflect({ kind: 'diffuse' }, r, v, 1);
    a.add(v[0], v[1]);
  }
  expect(a.bins.reduce((s, n) => s + n, 0)).toBe(1000000);
  const density = a.density();
  for (let i = 0; i < 18; i++) {
    const lo = i * a.width - Math.PI / 2;
    const expected = (Math.sin(lo + a.width) - Math.sin(lo)) / 2;
    expect(Math.abs(density[i] * a.width - expected)).toBeLessThan(0.001);
  }
});
it('limits the sample, includes grazing rays and clears all counts', () => {
  const a = new Departure();
  a.limit = 2;
  a.add(0, -1);
  a.add(0, 1);
  a.add(1, 0);
  expect(a.count).toBe(2);
  expect(a.bins[0] + a.bins[17]).toBe(2);
  a.reset();
  expect(a.count).toBe(0);
  expect(a.density().every((x) => x === 0)).toBe(true);
});
