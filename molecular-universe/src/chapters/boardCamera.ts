import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { App } from '../app/app';
import type { GasBox } from '../app/gasbox';
import type { World } from '../app/world';
import type { CollisionRecord } from '../physics/edmd';
import { h, fmt } from '../ui/dom';

const approach = 2.2,
  pause = 1,
  release = approach + pause,
  finish = release + 2.2;
function ease(x: number) {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
}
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
  private spark = h('div', {
    hidden: true,
    'aria-hidden': 'true',
    style: {
      position: 'absolute',
      pointerEvents: 'none',
      zIndex: '4',
      width: '10px',
      height: '10px',
      transform: 'translate(-50%,-50%)',
      borderRadius: '50%',
      background: '#fff',
      boxShadow: '0 0 7px 3px white,0 0 28px 9px #fff3ad',
    },
  });
  private partner = -1;
  private tracked = -1;
  private scale = 1;
  private radius = 0;
  private departureRate = 0;
  private side = new Quaternion();
  private viewStart = new Quaternion();
  private forward = new Vector3();
  private focus = new Vector3();
  private get pull() {
    return this.active ? ease((this.elapsed - 0.48) / 1.08) * (1 - ease((this.elapsed - release - 0.98) / 1.22)) : 0;
  }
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
    app.addExtra(this.spark);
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
    this.tag.hidden = this.spark.hidden = true;
    this.elapsed = 0;
    this.initial = true;
  }
  dispose() {
    this.clear();
    this.tag.remove();
    this.spark.remove();
    this.app.stage.camera.near = 0.02;
  }
  // Replay only the final straight segment shared by the two recorded particles.
  capture(c: CollisionRecord, g: GasBox, last: number, name: string) {
    this.clear();
    this.partner = c.j;
    this.tracked = c.i;
    this.scale = g.S;
    this.radius = g.md.r[c.i];
    this.departureRate = 0.48 / Math.max(0.22, new Vector3(...c.ja!).sub(new Vector3(...c.a)).length());
    this.name = name;
    this.contact.set(...c.k!).multiplyScalar(g.md.r[c.i] + g.md.r[c.j]);
    this.relative.set(...c.jb!).sub(new Vector3(...c.b));
    // Look perpendicular to the actual collision plane, with the line of centres horizontal.
    const x = new Vector3(...c.k!);
    const y = this.relative.clone().addScaledVector(x, -this.relative.dot(x));
    if (y.lengthSq() < 1e-14) y.crossVectors(x, Math.abs(x.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0));
    y.normalize();
    const z = new Vector3().crossVectors(x, y);
    this.side.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
    this.span = Math.max(0, Math.min(4, c.t - last, 2.4 / Math.max(1e-8, this.relative.length())));
    this.step(0);
  }
  step(dt: number): number {
    const prev = this.elapsed;
    this.elapsed += dt;
    if (this.elapsed >= finish) {
      this.clear();
      return 0;
    }
    const left = this.remaining;
    this.position.copy(this.contact).addScaledVector(this.relative, -left);
    this.tag.hidden = false;
    this.spark.hidden = this.elapsed < approach || this.elapsed >= release;
    this.tag.textContent =
      this.elapsed < approach
        ? this.name + ' · ' + fmt(left, 2) + ' ps to contact'
        : this.elapsed < release
          ? 'Collision! · ' + this.name
          : 'After collision';
    // Let the same gas solver evolve both outgoing trajectories, including any intervening impacts.
    return Math.max(0, this.elapsed - Math.max(release, prev)) * this.departureRate;
  }
  highlight(w: World, g: GasBox) {
    if (!this.active) return;
    const j = this.partner,
      k = this.tracked,
      p = this.position,
      S = g.S,
      blend = this.pull;
    const r = g.md.r[k];
    if (this.elapsed >= release) p.fromArray(w.tp, 4 * j).divideScalar(S);
    const other = g.md.r[j];
    w.put(j, p.x * S, p.y * S, p.z * S, other * S);
    w.color(j, [0.04, 0.97, 0.94]);
    // Fade in the tracked sphere only once the eye is outside it.
    w.put(k, 0, 0, 0, r * S);
    w.color(k, [1, 0.72, 0.15], ease((blend - 0.72) / 0.26));
    for (let i = 0; i < g.N; i++) if (i !== j && i !== k) w.tc[4 * i + 3] *= 0.22 * (1 - 0.98 * blend);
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
    this.spark.style.left = cx + 'px';
    this.spark.style.top = cy + 'px';
    if (this.initial) {
      this.start.copy(dir);
      this.viewStart.copy(cam.quaternion);
      this.initial = false;
    }
    const blend = this.pull;
    // Rotate from the incoming direction to the partner, then into a side view.
    const target = this.active && this.elapsed < release ? this.position.clone().normalize() : velocity;
    if (this.active) {
      const look = this.elapsed < release ? this.start : velocity;
      this.forward.copy(look);
      if (this.elapsed < release)
        this.forward.applyQuaternion(
          new Quaternion().slerp(new Quaternion().setFromUnitVectors(look, target), ease(this.elapsed / 0.66)),
        );
      const up = Math.abs(this.forward.y) > 0.96 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
      cam.quaternion.setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), this.forward, up));
      if (this.elapsed < release)
        cam.quaternion.slerpQuaternions(this.viewStart, cam.quaternion.clone(), ease(this.elapsed / 0.65));
      cam.quaternion.slerp(this.side, blend);
      dir.set(0, 0, -1).applyQuaternion(cam.quaternion);
      this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    } else {
      const turn = new Quaternion().slerp(new Quaternion().setFromUnitVectors(dir, target), 1 - Math.exp(-dt / 0.18));
      dir.applyQuaternion(turn).normalize();
      this.up.applyQuaternion(turn);
      this.up.addScaledVector(dir, -this.up.dot(dir)).normalize();
      cam.quaternion.setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), dir, this.up));
    }
    cam.up.copy(this.up);
    cam.position.set(0, 0, 0);
    if (blend > 0) {
      const p = this.position;
      this.focus.copy(p).multiplyScalar(this.radius / this.contact.length());
      const span = Math.max(1.25, 1.3 * (p.length() + this.contact.length()));
      const distance = (span * h * cam.zoom) / (2 * extent * Math.tan((cam.fov * Math.PI) / 360));
      cam.position
        .copy(this.focus)
        .addScaledVector(dir, -distance)
        .multiplyScalar(this.scale * blend);
    }
  }
}
