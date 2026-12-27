import * as THREE from 'three';

export interface Pose {
  target?: [number, number, number];
  yaw?: number;
  pitch?: number;
  dist?: number;
}
export type CameraMode = 'orbit' | 'fly' | 'custom';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Orbit, pan, zoom and free flight with smoothing, touch support and scripted moves. */
export class Rig {
  target = new THREE.Vector3();
  yaw = 0.6;
  pitch = 0.3;
  dist = 20;
  private cT = new THREE.Vector3();
  private cYaw = 0.6;
  private cPitch = 0.3;
  private cDist = 20;
  min = 0.5;
  max = 80;
  pitchMin = -1.45;
  pitchMax = 1.45;
  yawRange: [number, number] | null = null;
  pan = true;
  mode: CameraMode = 'orbit';
  /** called each frame in custom mode */
  custom: ((cam: THREE.PerspectiveCamera, dt: number) => void) | null = null;
  /** moving target, for tracking */
  follow: (() => THREE.Vector3 | null) | null = null;
  /** return true to consume a zoom gesture */
  onZoom: ((logFactor: number) => boolean) | null = null;
  onUser: (() => void) | null = null;
  /** idle rotation in rad/s */
  drift = 0;
  flySpeed = 1;
  private keys = new Set<string>();
  readonly flyPos = new THREE.Vector3();
  private flyVel = new THREE.Vector3();
  private before: CameraMode = 'orbit';
  private flyYaw = 0;
  private flyPitch = 0;
  private tween: { t: number; d: number; a: Required<Pose>; b: Required<Pose>; done?: () => void } | null = null;
  private ptr = new Map<number, { x: number; y: number }>();
  private moved = 0;
  private pinch = 0;
  private mid = { x: 0, y: 0 };
  onTap: ((x: number, y: number) => void) | null = null;
  onHover: ((x: number, y: number) => void) | null = null;
  enabled = true;

  constructor(
    readonly cam: THREE.PerspectiveCamera,
    readonly el: HTMLElement,
  ) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.moved = 0;
      this.startPinch();
    });
    el.addEventListener('pointermove', (e) => this.move(e));
    const up = (e: PointerEvent) => {
      if (this.ptr.delete(e.pointerId) && this.moved < 6 && this.ptr.size === 0) this.onTap?.(e.clientX, e.clientY);
      this.startPinch();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', (e) => {
      this.ptr.delete(e.pointerId);
      this.startPinch();
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.zoom(
          Math.max(-0.5, Math.min(0.5, e.deltaY * (e.ctrlKey ? 0.01 : 0.0013) * (e.deltaMode === 1 ? 16 : 1))),
        );
      },
      { passive: false },
    );
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (
        this.mode === 'fly' &&
        !(e.target instanceof HTMLInputElement) &&
        !e.metaKey &&
        !e.ctrlKey &&
        'wasdqe'.includes(e.key.toLowerCase())
      ) {
        this.keys.add(e.key.toLowerCase());
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }
  private startPinch(): void {
    if (this.ptr.size === 2) {
      const [a, b] = [...this.ptr.values()];
      this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      this.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }
  private zoom(l: number): void {
    this.onUser?.();
    this.stopTween();
    if (this.onZoom?.(l)) return;
    if (this.mode === 'fly') {
      this.flySpeed = Math.min(8, Math.max(0.1, this.flySpeed * Math.exp(-l)));
      return;
    }
    this.dist = Math.min(this.max, Math.max(this.min, this.dist * Math.exp(l)));
  }
  private move(e: PointerEvent): void {
    const p = this.ptr.get(e.pointerId);
    if (!p) {
      this.onHover?.(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (!this.enabled || this.moved < 4) return;
    this.onUser?.();
    this.stopTween();
    const H = this.el.clientHeight || 1;
    if (this.ptr.size === 2) {
      const [a, b] = [...this.ptr.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y),
        m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.pinch > 10) this.zoom(Math.log(this.pinch / Math.max(10, d)));
      this.pinch = d;
      if (this.pan) this.shift(m.x - this.mid.x, m.y - this.mid.y);
      this.mid = m;
      return;
    }
    if (this.mode === 'fly') {
      this.flyYaw -= (dx / H) * 2.2;
      this.flyPitch = Math.max(-1.5, Math.min(1.5, this.flyPitch - (dy / H) * 2.2));
      return;
    }
    if ((e.buttons & 2 || e.shiftKey) && this.pan) {
      this.shift(dx, dy);
      return;
    }
    this.yaw -= (dx / H) * 3.4;
    this.pitch = Math.max(this.pitchMin, Math.min(this.pitchMax, this.pitch + (dy / H) * 3.0));
    if (this.yawRange) this.yaw = Math.max(this.yawRange[0], Math.min(this.yawRange[1], this.yaw));
  }
  private shift(dx: number, dy: number): void {
    const s = (2 * this.cDist * Math.tan((this.cam.fov * Math.PI) / 360)) / (this.el.clientHeight || 1);
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion),
      u = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion);
    this.target.addScaledVector(r, -dx * s).addScaledVector(u, dy * s);
  }
  private stopTween(): void {
    this.tween = null;
  }
  pose(): Required<Pose> {
    return {
      target: [this.target.x, this.target.y, this.target.z],
      yaw: this.yaw,
      pitch: this.pitch,
      dist: this.dist,
    };
  }
  /** Jump without animation. */
  set(p: Pose): void {
    this.assign(p);
    this.cT.copy(this.target);
    this.cYaw = this.yaw;
    this.cPitch = this.pitch;
    this.cDist = this.dist;
    this.tween = null;
  }
  private assign(p: Pose): void {
    if (p.target) this.target.set(...p.target);
    if (p.yaw !== undefined) this.yaw = p.yaw;
    if (p.pitch !== undefined) this.pitch = p.pitch;
    if (p.dist !== undefined) this.dist = p.dist;
  }
  flyTo(p: Pose, d = 1.6, done?: () => void): void {
    const a = this.pose(),
      b = { ...a, ...p } as Required<Pose>;
    let dy = b.yaw - a.yaw;
    dy -= 2 * Math.PI * Math.round(dy / (2 * Math.PI));
    b.yaw = a.yaw + dy;
    if (REDUCED || d <= 0) {
      this.set(b);
      done?.();
      return;
    }
    this.tween = { t: 0, d, a, b, done };
  }
  /** Keys and the on-screen pad both steer through here: w a s d q e. */
  steer(k: string, on: boolean): void {
    if (on) this.keys.add(k);
    else this.keys.delete(k);
  }
  /** Enter or leave free flight; leaving returns to the camera that was in use before. */
  fly(on: boolean): void {
    if (on === (this.mode === 'fly')) return;
    if (on) {
      this.before = this.mode;
      this.tween = null;
      this.flySpeed = 1;
      this.flyVel.set(0, 0, 0);
      this.setMode('fly');
    } else {
      this.keys.clear();
      const p = this.cam.position.clone().sub(this.target),
        d = p.length();
      this.mode = this.before === 'custom' && this.custom ? 'custom' : 'orbit';
      if (this.mode === 'orbit' && d > 1e-3) {
        this.dist = Math.min(this.max, Math.max(this.min, d));
        this.yaw = Math.atan2(p.x, p.z);
        this.pitch = Math.max(this.pitchMin, Math.min(this.pitchMax, Math.asin(p.y / d)));
        this.cT.copy(this.target);
        this.cYaw = this.yaw;
        this.cPitch = this.pitch;
        this.cDist = this.dist;
      }
    }
  }
  setMode(m: CameraMode): void {
    if (m === this.mode) return;
    if (m === 'fly') {
      this.flyPos.copy(this.cam.position);
      const e = new THREE.Euler().setFromQuaternion(this.cam.quaternion, 'YXZ');
      this.flyYaw = e.y;
      this.flyPitch = e.x;
    }
    if (this.mode !== 'orbit' && m === 'orbit') {
      this.cT.copy(this.target);
    }
    this.mode = m;
  }
  update(dt: number): void {
    if (this.tween) {
      const w = this.tween;
      w.t += dt;
      const s = ease(Math.min(1, w.t / w.d)),
        L = (a: number, b: number) => a + (b - a) * s;
      this.target.set(
        L(w.a.target[0], w.b.target[0]),
        L(w.a.target[1], w.b.target[1]),
        L(w.a.target[2], w.b.target[2]),
      );
      this.yaw = L(w.a.yaw, w.b.yaw);
      this.pitch = L(w.a.pitch, w.b.pitch);
      this.dist = Math.exp(L(Math.log(w.a.dist), Math.log(w.b.dist)));
      this.cT.copy(this.target);
      this.cYaw = this.yaw;
      this.cPitch = this.pitch;
      this.cDist = this.dist;
      if (w.t >= w.d) {
        this.tween = null;
        w.done?.();
      }
    }
    if (this.mode === 'custom' && this.custom) {
      this.custom(this.cam, dt);
      this.cam.updateMatrixWorld();
      return;
    }
    if (this.mode === 'fly') {
      this.cam.quaternion.setFromEuler(new THREE.Euler(this.flyPitch, this.flyYaw, 0, 'YXZ'));
      const v = new THREE.Vector3(
        (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0),
        (this.keys.has('e') ? 1 : 0) - (this.keys.has('q') ? 1 : 0),
        (this.keys.has('s') ? 1 : 0) - (this.keys.has('w') ? 1 : 0),
      );
      v.applyQuaternion(this.cam.quaternion).multiplyScalar(5 * this.flySpeed);
      this.flyVel.lerp(v, 1 - Math.exp(-dt / 0.16));
      this.flyPos.addScaledVector(this.flyVel, dt);
      this.cam.position.copy(this.flyPos);
      this.cam.updateMatrixWorld();
      return;
    }
    const f = this.follow?.();
    if (f) this.target.copy(f);
    if (this.drift && !this.ptr.size && !this.tween && !REDUCED) this.yaw += this.drift * dt;
    const k = 1 - Math.exp(-dt / 0.09);
    if (f) this.cT.copy(this.target);
    else this.cT.lerp(this.target, k);
    this.cYaw += (this.yaw - this.cYaw) * k;
    this.cPitch += (this.pitch - this.cPitch) * k;
    this.cDist *= Math.pow(this.dist / this.cDist, k);
    const c = Math.cos(this.cPitch);
    this.cam.position.set(
      this.cT.x + this.cDist * Math.sin(this.cYaw) * c,
      this.cT.y + this.cDist * Math.sin(this.cPitch),
      this.cT.z + this.cDist * Math.cos(this.cYaw) * c,
    );
    this.cam.lookAt(this.cT);
    this.cam.updateMatrixWorld();
  }
  get distance(): number {
    return this.cDist;
  }
  get center(): THREE.Vector3 {
    return this.cT;
  }
}
export const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
