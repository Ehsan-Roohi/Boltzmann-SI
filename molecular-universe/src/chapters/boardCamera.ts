import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { App } from '../app/app';
import type { GasBox } from '../app/gasbox';
import type { World } from '../app/world';
import type { CollisionRecord } from '../physics/edmd';
import { h, fmt } from '../ui/dom';

const approach = 2.2,
  pause = 1;
export class BoardCamera {
  watching = false;
  private tag = h('div', {
    hidden: true,
    role: 'status',
    style: {
      position: 'absolute',
      zIndex: '5',
      transform: 'translateX(-50%)',
      pointerEvents: 'none',
      color: '#83fff7',
      background: '#05172de8',
      borderRadius: '18px',
      padding: '7px 12px',
      fontWeight: '600',
      whiteSpace: 'nowrap',
      fontSize: 'clamp(12px,1.15vw,17px)',
    },
  });
  private partner = -1;
  private elapsed = 0;
  private span = 0;
  private name = '';
  private contact = new Vector3();
  private relative = new Vector3();
  private position = new Vector3();
  private start = new Vector3();
  private initial = true;
  private up = new Vector3(0, 1, 0);
  constructor(private app: App) {
    app.addExtra(this.tag);
  }
  get active() {
    return this.partner >= 0;
  }
  get approaching() {
    return this.active && this.elapsed < approach;
  }
  get remaining() {
    return this.approaching ? this.span * (1 - this.elapsed / approach) : 0;
  }
  get message() {
    return this.tag.textContent || '';
  }
  clear() {
    this.partner = -1;
    this.tag.hidden = true;
    this.elapsed = 0;
    this.initial = true;
  }
  dispose() {
    this.clear();
    this.tag.remove();
    this.app.stage.camera.near = 0.02;
  }
  // Replay only the final straight segment shared by the two recorded particles.
  capture(c: CollisionRecord, g: GasBox, last: number, name: string) {
    this.clear();
    this.partner = c.j;
    this.name = name;
    this.contact.set(...c.k!).multiplyScalar(g.md.r[c.i] + g.md.r[c.j]);
    this.relative.set(...c.jb!).sub(new Vector3(...c.b));
    this.span = Math.max(0, Math.min(4, c.t - last, 2.4 / Math.max(1e-8, this.relative.length())));
    this.step(0);
  }
  step(dt: number) {
    this.elapsed += dt;
    if (this.elapsed >= approach + pause) {
      this.clear();
      return;
    }
    const left = this.remaining;
    this.position.copy(this.contact).addScaledVector(this.relative, -left);
    this.tag.hidden = false;
    this.tag.textContent =
      this.elapsed >= approach ? 'Collision! · ' + this.name : this.name + ' · ' + fmt(left, 2) + ' ps to contact';
  }
  highlight(w: World, g: GasBox) {
    if (!this.active) return;
    const j = this.partner,
      p = this.position,
      S = g.S;
    // Keep the eye outside the partner even when the size slider is above 1×.
    w.put(j, p.x * S, p.y * S, p.z * S, g.md.r[j] * S);
    w.color(j, [0.04, 0.97, 0.94]);
    for (let i = 0; i < g.N; i++) if (i !== j) w.tc[4 * i + 3] *= 0.32;
  }
  orient(cam: PerspectiveCamera, dir: Vector3, velocity: Vector3, dt: number) {
    const st = this.app.stage,
      { width: w, height: h, inset: i } = st;
    const left =
      this.app.narrow || h <= 500 ? 0 : (this.app.root.querySelector<HTMLElement>('.story')?.offsetWidth ?? 0) + 26;
    const area = Math.max(140, w - left - i.right),
      height = Math.max(135, h - i.top - i.bottom);
    const cx = left + area / 2,
      cy = i.top + height / 2;
    cam.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    const extent = Math.max(120, Math.min(area, height));
    cam.fov = Math.min(148, Math.max(75, (360 / Math.PI) * Math.atan((0.89 * h) / extent)));
    cam.updateProjectionMatrix();
    this.tag.style.left = cx + 'px';
    this.tag.style.top = Math.max(i.top + 10, cy - extent * 0.47) + 'px';
    const target = this.active ? this.position.clone().normalize() : velocity;
    if (this.initial) {
      this.start.copy(dir);
      this.initial = false;
    }
    const q = new Quaternion().setFromUnitVectors(this.active ? this.start : dir, target);
    const u = Math.min(1, this.elapsed / 0.82);
    const amount = this.active ? u * u * (3 - 2 * u) : 1 - Math.exp(-dt / 0.18);
    const turn = new Quaternion().slerp(q, amount);
    if (this.active) dir.copy(this.start);
    const old = dir.clone();
    if (this.active) old.copy(cam.getWorldDirection(new Vector3()));
    dir.applyQuaternion(turn).normalize();
    this.up.applyQuaternion(new Quaternion().setFromUnitVectors(old, dir));
    if (Math.abs(this.up.dot(dir)) > 0.98)
      this.up.set(0, Math.abs(dir.y) > 0.9 ? 0 : 1, Math.abs(dir.y) > 0.9 ? 1 : 0);
    this.up.addScaledVector(dir, -this.up.dot(dir)).normalize();
    cam.position.set(0, 0, 0);
    cam.up.copy(this.up);
    cam.lookAt(dir);
  }
}
