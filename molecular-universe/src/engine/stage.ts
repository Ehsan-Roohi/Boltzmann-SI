import * as THREE from 'three';
import { h } from '../ui/dom';
import { SHARED, pulledBy, pushedBy } from './cloud';
import { ASPECT } from './segments';
import { Rig } from './rig';

export type QualityName = 'low' | 'medium' | 'high' | 'ultra';
/** Budgets that the chapters read when they build their experiments. */
export interface Quality {
  name: QualityName;
  dpr: number;
  molecules: number;
  simulators: number;
  images: boolean;
}
export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', dpr: 1, molecules: 1500, simulators: 12000, images: false },
  medium: { name: 'medium', dpr: 1.5, molecules: 4000, simulators: 30000, images: true },
  high: { name: 'high', dpr: 2, molecules: 7000, simulators: 60000, images: true },
  ultra: { name: 'ultra', dpr: 2.5, molecules: 16000, simulators: 160000, images: true },
};

/** Gradient sky with a real three-dimensional light shaft, integrated analytically along each view ray. */
const BACK_F = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform mat4 uCamW, uProjI; uniform vec3 uShaftP, uShaftD; uniform float uShaftR, uShaft, uDim, uAlpha; uniform vec3 uTop, uLow;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec4 q = uProjI * vec4(vUv * 2. - 1., 1., 1.); vec3 rd = normalize((uCamW * vec4(normalize(q.xyz / q.w), 0.)).xyz); vec3 ro = uCamW[3].xyz;
  vec3 c = mix(uLow, uTop, smoothstep(-.75, .95, rd.y)); vec3 k = cross(rd, uShaftD); float s = length(k); float d = abs(dot(ro - uShaftP, k)) / max(s, 1e-3);
  float beam = exp(-d * d / (uShaftR * uShaftR * .42)) / max(s, .35); c += vec3(.052, .092, .150) * beam * uShaft; c *= uDim; c += (hash(gl_FragCoord.xy) - .5) / 255.; o = vec4(c, uAlpha);
}`;

/** cell: the label belongs to a cell and moves with it in an exploded view */
export interface LabelHandle {
  el: HTMLElement;
  at: THREE.Vector3;
  show: boolean;
  dx: number;
  dy: number;
  cell?: boolean;
  /** where the point lies in the text: -50 in the middle, 0 at its left end, -100 at its right end */
  ax?: number;
  remove: () => void;
}

/** Renderer, camera, background, labels and the frame loop. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1.6, 0.02, 4000);
  readonly rig: Rig;
  readonly root = new THREE.Group();
  private back: THREE.Mesh;
  private backScene = new THREE.Scene();
  private backCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  backU: Record<string, { value: unknown }>;
  private overlay: HTMLElement;
  private labels = new Set<LabelHandle>();
  quality: Quality;
  auto = true;
  /** area of the canvas that is covered by panels, in CSS pixels */
  inset = { left: 0, right: 0, top: 0, bottom: 0 };
  private cInset = { left: 0, right: 0, top: 0, bottom: 0 };
  /** makes the picture smaller where a caption takes height */ zoomTo = 1;
  private cZoom = 1;
  width = 1;
  height = 1;
  private last = 0;
  private stalls = 0;
  private slow = 0;
  private fast = 0;
  fps = 60;
  private scale = 1;
  onFrame: ((dt: number, t: number) => void) | null = null;
  /** replaces the standard render, for the room and other composed scenes */
  onRender: ((r: THREE.WebGLRenderer) => boolean) | null = null;
  running = true;
  time = 0;

  constructor(
    readonly host: HTMLElement,
    q: QualityName,
  ) {
    this.quality = QUALITY[q];
    this.renderer = new THREE.WebGLRenderer({
      antialias: q !== 'low',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are display values already
    THREE.ColorManagement.enabled = false;
    this.renderer.domElement.className = 'gl';
    host.append(this.renderer.domElement);
    this.overlay = h('div', { class: 'labels' });
    host.append(this.overlay);
    this.rig = new Rig(this.camera, this.renderer.domElement);
    this.scene.add(this.root);
    this.backU = {
      uCamW: { value: this.camera.matrixWorld },
      uProjI: { value: this.camera.projectionMatrixInverse },
      uShaftP: SHARED.uShaftP,
      uShaftD: SHARED.uShaftD,
      uShaftR: SHARED.uShaftR,
      uShaft: SHARED.uShaft,
      uDim: SHARED.uDim,
      uAlpha: { value: 1 },
      uTop: SHARED.uTop,
      uLow: SHARED.uLow,
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.back = new THREE.Mesh(
      g,
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        uniforms: this.backU,
        vertexShader:
          'in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: BACK_F,
      }),
    );
    this.back.frustumCulled = false;
    this.backScene.add(this.back);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }
  setQuality(q: QualityName): void {
    this.quality = QUALITY[q];
    this.scale = 1;
    this.resize();
  }
  resize(): void {
    const w = Math.max(1, this.host.clientWidth),
      ht = Math.max(1, this.host.clientHeight);
    this.width = w;
    this.height = ht;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dpr) * this.scale);
    this.renderer.setSize(w, ht);
    this.camera.aspect = w / ht;
    this.project();
  }
  /** Put the optical axis in the middle of the free area between the panels. */
  private project(): void {
    const i = this.cInset,
      w = this.width,
      ht = this.height,
      dx = (i.right - i.left) / 2,
      dy = (i.bottom - i.top) / 2;
    if (Math.abs(dx) + Math.abs(dy) > 0.5) this.camera.setViewOffset(w, ht, dx, dy, w, ht);
    else this.camera.clearViewOffset();
    this.camera.zoom = this.cZoom;
    this.camera.updateProjectionMatrix();
    SHARED.uH.value = ht;
    ASPECT.value = w / ht;
  }
  get upright(): boolean {
    return this.width < this.height;
  }
  /** Field of view in degrees. An upright screen gets a wider lens, so that every shape of screen shows the same width. */
  lens(fov?: number): void {
    const up = (360 / Math.PI) * Math.atan(0.267 / (this.width / this.height));
    this.camera.fov = fov ?? (this.upright ? Math.min(60, Math.max(38, up)) : 42);
    this.project();
  }
  label(content: string | HTMLElement, at: THREE.Vector3, cls = '', dx = 0, dy = 0): LabelHandle {
    const el = h('div', { class: `label ${cls}` });
    if (typeof content === 'string') el.innerHTML = content;
    else el.append(content);
    this.overlay.append(el);
    const L: LabelHandle = {
      el,
      at,
      show: true,
      dx,
      dy,
      remove: () => {
        el.remove();
        this.labels.delete(L);
      },
    };
    this.labels.add(L);
    return L;
  }
  /** the labels of the scene can be switched off as a layer */
  set labelsOn(v: boolean) {
    this.overlay.style.visibility = v ? '' : 'hidden';
  }
  clearLabels(): void {
    for (const l of [...this.labels]) l.remove();
  }
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  projectPoint(p: THREE.Vector3): { x: number; y: number; z: number } {
    const v = this.v.copy(p).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height, z: v.z };
  }
  private placeLabels(): void {
    const pull = SHARED.uPull.value.lengthSq() > 1e-9;
    for (const l of this.labels) {
      const p = this.projectPoint(pull ? this.w.copy(l.at).add(l.cell ? pulledBy(l.at) : pushedBy(l.at)) : l.at),
        on =
          l.show && p.z > -1 && p.z < 1 && p.x > -60 && p.x < this.width + 60 && p.y > -40 && p.y < this.height + 40;
      l.el.style.display = on ? '' : 'none';
      if (on)
        l.el.style.transform = `translate(${l.ax ?? -50}%,-50%) translate(${(p.x + l.dx).toFixed(1)}px,${(p.y + l.dy).toFixed(1)}px)`;
    }
  }
  /** called with the length of every frame in milliseconds, for the speed test */
  probe: ((ms: number) => void) | null = null;
  /** Full resolution and no adaptation while the computer is measured. */
  hold(on: boolean): void {
    this.auto = !on;
    this.stalls = this.slow = this.fast = 0;
    this.scale = 1;
    this.resize();
  }
  start(): void {
    this.renderer.setAnimationLoop((t) => {
      if (!this.running) return;
      if (this.last) this.probe?.(t - this.last);
      const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000));
      if (this.last) this.adapt((t - this.last) / 1000);
      this.last = t;
      this.tick(dt);
    });
  }
  /** One complete frame. Tests call this directly with a fixed dt. */
  tick(dt: number): void {
    this.time += dt;
    const k = 1 - Math.exp(-dt / 0.14);
    let moved = 0;
    for (const s of ['left', 'right', 'top', 'bottom'] as const) {
      const d = this.inset[s] - this.cInset[s];
      if (Math.abs(d) > 0.3) {
        this.cInset[s] += d * k;
        moved = 1;
      }
    }
    if (Math.abs(this.zoomTo - this.cZoom) > 1e-3) {
      this.cZoom += (this.zoomTo - this.cZoom) * k;
      moved = 1;
    }
    if (moved) this.project();
    this.onFrame?.(dt, this.time);
    this.rig.update(dt);
    this.render();
  }
  render(): void {
    this.camera.updateMatrixWorld();
    SHARED.uInv.value.copy(this.camera.matrixWorld);
    this.placeLabels();
    const r = this.renderer;
    if (this.onRender?.(r)) return;
    r.setRenderTarget(null);
    r.clear();
    r.render(this.backScene, this.backCam);
    r.render(this.scene, this.camera);
  }
  /** Lay the computed sky over whatever has been drawn. */
  renderBack(alpha = 1): void {
    this.backU.uAlpha.value = alpha;
    this.renderer.render(this.backScene, this.backCam);
    this.backU.uAlpha.value = 1;
  }
  /** Lower the resolution when frames are slow, raise it again when there is room. */
  private adapt(dt: number): void {
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    if (!this.auto || document.hidden || (!this.onRender && dt > 0.5)) return;
    // A very slow device used to miss adaptation entirely above 500 ms per frame.
    // Require consecutive stalls so one shader compilation or tab switch is harmless.
    this.stalls = this.onRender && dt > 0.095 ? this.stalls + 1 : 0;
    if (this.stalls >= 3 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.68);
      this.stalls = this.fast = this.slow = 0;
      this.resize();
      return;
    }
    if (dt > 1 / 38) {
      this.slow++;
      this.fast = 0;
    } else if (dt < 1 / 56) {
      this.fast++;
      this.slow = Math.max(0, this.slow - 1);
    }
    if (this.slow > 45 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.85);
      this.slow = 0;
      this.resize();
    } else if (this.fast > 420 && this.scale < 1) {
      this.scale = Math.min(1, this.scale * 1.12);
      this.fast = 0;
      this.resize();
    }
  }
  /** Ray through a point of the canvas, in world space. */
  ray(cx: number, cy: number): THREE.Ray {
    const b = this.renderer.domElement.getBoundingClientRect(),
      rc = new THREE.Raycaster();
    rc.setFromCamera(
      new THREE.Vector2(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1),
      this.camera,
    );
    return rc.ray;
  }
  get labelRoot(): HTMLElement {
    return this.overlay;
  }
  /** Do something with the scene in the middle of the whole canvas, as if no panel covered it. */
  centred<T>(f: () => T): T {
    const c = { ...this.cInset },
      z = this.cZoom;
    Object.assign(this.cInset, { left: 0, right: 0, top: 0, bottom: 0 });
    this.cZoom = 1;
    this.project();
    try {
      return f();
    } finally {
      Object.assign(this.cInset, c);
      this.cZoom = z;
      this.project();
      this.render();
    }
  }
  /** Render at high resolution and return a PNG canvas. */
  capture(scale = 2): HTMLCanvasElement {
    const pr = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(Math.max(pr, scale));
    this.renderer.setSize(this.width, this.height);
    this.render();
    const c = document.createElement('canvas'),
      s = this.renderer.domElement;
    c.width = s.width;
    c.height = s.height;
    c.getContext('2d')!.drawImage(s, 0, 0);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height);
    this.render();
    return c;
  }
}

/** Free everything below a group. */
export function disposeTree(o: THREE.Object3D): void {
  o.traverse((q) => {
    const m = q as THREE.Mesh;
    m.geometry?.dispose?.();
    const t = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(t)) t.forEach((x) => x.dispose());
    else t?.dispose?.();
  });
  o.clear();
}
