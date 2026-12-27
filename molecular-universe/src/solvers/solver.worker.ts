/** Background worker that runs the jobs of jobs.ts and sends back their frames. */
import { JOBS, type Control } from './jobs';
const live = new Map<number, Control>();
const buffers = (o: unknown, out: ArrayBuffer[] = []): ArrayBuffer[] => {
  if (ArrayBuffer.isView(o)) {
    if (o.buffer instanceof ArrayBuffer && !out.includes(o.buffer)) out.push(o.buffer);
  } else if (Array.isArray(o)) o.forEach((q) => buffers(q, out));
  else if (o && typeof o === 'object') Object.values(o).forEach((q) => buffers(q, out));
  return out;
};
self.onmessage = (e: MessageEvent<{ id: number; job?: string; params?: unknown; stop?: boolean }>) => {
  const { id, job, params, stop } = e.data;
  if (stop) {
    const c = live.get(id);
    if (c) c.stop = true;
    live.delete(id);
    return;
  }
  const c: Control = { stop: false, msg: null };
  live.set(id, c);
  const g = JOBS[job!](params, c);
  const pump = () => {
    if (c.stop) return;
    const r = g.next();
    if (r.done) {
      (self as unknown as Worker).postMessage({ id, done: true });
      live.delete(id);
      return;
    }
    (self as unknown as Worker).postMessage({ id, data: r.value }, buffers(r.value));
    setTimeout(pump, 0);
  };
  pump();
};
