import { JOBS, type Control } from './jobs';
let next = 1;
export interface Job {
  stop: () => void;
}
/** Start a long calculation. Falls back to the main thread where workers are not available. */
export function run<T>(job: string, params: unknown, on: (d: T) => void, done?: () => void): Job {
  const id = next++;
  try {
    const w = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
    let dead = false;
    w.onmessage = (e) => {
      if (dead || e.data.id !== id) return;
      if (e.data.done) {
        done?.();
        w.terminate();
        dead = true;
      } else on(e.data.data as T);
    };
    w.onerror = (e) => {
      if (dead) return;
      dead = true;
      w.terminate();
      console.warn('worker unavailable, using the main thread', e.message);
      fb = local(job, params, on, done);
    };
    w.postMessage({ id, job, params });
    let fb: Job | null = null;
    return {
      stop: () => {
        dead = true;
        w.terminate();
        fb?.stop();
      },
    };
  } catch {
    return local(job, params, on, done);
  }
}
function local<T>(job: string, params: unknown, on: (d: T) => void, done?: () => void): Job {
  const c: Control = { stop: false, msg: null },
    g = JOBS[job](params, c);
  const go = () => {
    if (c.stop) return;
    const r = g.next();
    if (r.done) {
      done?.();
      return;
    }
    on(r.value as T);
    setTimeout(go, 30);
  };
  setTimeout(go, 30);
  return {
    stop: () => {
      c.stop = true;
    },
  };
}
