import * as THREE from 'three';

/**
 * A rarefied-gas solver that lives entirely on the graphics card (WebGL 2): flow of a monatomic gas past a
 * cylinder in two space dimensions with three velocity components. Up to several million simulators.
 *
 * Collisions follow the BGK relaxation model: in each cell a simulator is given, with probability
 * 1 - exp(-nu dt), a new velocity from the Maxwellian that has the cell's own density, velocity and energy.
 * Mass is conserved exactly, momentum and energy on average. This is not the full Boltzmann collision term,
 * and its Prandtl number is 1.
 *
 * Units: cylinder radius, v0 = sqrt(2 R T_inf), free-stream density and temperature.
 */
export interface GpuGasOptions {
  side: number;
  Mach: number;
  Kn: number;
  Tw: number;
  nx?: number;
  ny?: number;
  Lx?: number;
  Ly?: number;
  cx?: number;
  body?: boolean;
}

const QUAD = 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }';
const HEAD = `precision highp float; precision highp int; precision highp sampler2D;
uniform int uSide; uniform vec2 uL, uN; uniform float uDt, uMach, uNu, uTw, uInf, uOmega, uBody; uniform uint uStep; uniform vec2 uC;
uint pcg(inout uint s){ s = s * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rnd(inout uint s){ return (float(pcg(s) >> 8u) + .5) / 16777216.; }
vec2 gauss(inout uint s){ float r = sqrt(-2. * log(rnd(s))), a = 6.28318531 * rnd(s); return r * vec2(cos(a), sin(a)); }
uint seed(ivec2 q, uint k){ uint s = uint(q.x) + uint(q.y) * 65536u; s ^= uStep * 2654435761u + k * 1013904223u; pcg(s); pcg(s); return s; }`;
const INIT = `${HEAD}
layout(location=0) out vec4 a; layout(location=1) out vec4 b;
void main(){ uint s = seed(ivec2(gl_FragCoord.xy), 77u); vec2 x; for (int i = 0; i < 40; i++) { x = vec2(rnd(s), rnd(s)) * uL; if (uBody < .5 || distance(x, uC) > 1.02) break; } vec2 g = gauss(s) * .70710678, h = gauss(s) * .70710678; float u = uMach * .91287093; a = vec4(x, u + g.x, g.y); b = vec4(h.x, 0., 0., 0.); }`;
const DEPOSIT_V = `${HEAD}
uniform sampler2D uA, uB; flat out vec4 vM; flat out vec2 vE;
void main(){ ivec2 q = ivec2(gl_VertexID % uSide, gl_VertexID / uSide); vec4 a = texelFetch(uA, q, 0); vec4 b = texelFetch(uB, q, 0); float z = b.x; vec2 c = (floor(a.xy / uL * uN) + .5) / uN; vM = vec4(1., a.zw, z); vE = vec2(dot(a.zw, a.zw) + z * z, b.z); gl_PointSize = 1.; gl_Position = vec4(c * 2. - 1., 0., 1.); }`;
const DEPOSIT_F = `precision highp float; flat in vec4 vM; flat in vec2 vE; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ a = vM; b = vec4(vE, 0., 1.); }`;
const PUSH = `${HEAD}
uniform sampler2D uA, uB, uM0, uM1; layout(location=0) out vec4 oa; layout(location=1) out vec4 ob;
vec3 inflow(inout uint s){ float u = uMach * .91287093, m = u + 3.2; float v = u; for (int i = 0; i < 24; i++) { v = u + gauss(s).x * .70710678; if (v > 0. && rnd(s) * m < v) break; } if (v <= 0.) v = u; vec2 h = gauss(s) * .70710678; return vec3(v, h); }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy); uint s = seed(q, 5u); vec4 a = texelFetch(uA, q, 0), b = texelFetch(uB, q, 0); vec2 x = a.xy; vec3 v = vec3(a.zw, b.x); float hit = b.y * .96, fresh = 0.;
  ivec2 c = clamp(ivec2(x / uL * uN), ivec2(0), ivec2(uN) - 1); vec4 m = texelFetch(uM0, c, 0); float e = texelFetch(uM1, c, 0).x;
  if (m.x > 1.5) { vec3 u = m.yzw / m.x; float T = max(1e-3, (e / m.x - dot(u, u)) * .66666667), n = m.x / uInf; if (rnd(s) < 1. - exp(-uNu * n * pow(T, 1. - uOmega) * uDt)) { vec2 g = gauss(s), h = gauss(s); v = u + sqrt(.5 * T) * vec3(g, h.x); } }
  vec2 p = x + v.xy * uDt; float left = 0.;
  if (uBody > .5) { vec2 r = x - uC, d = v.xy * uDt; if (dot(p - uC, p - uC) < 1.) { float A = dot(d, d), B = dot(r, d), C = dot(r, r) - 1., D = max(0., B * B - A * C), t = clamp((-B - sqrt(D)) / max(A, 1e-12), 0., 1.); vec2 h = r + d * t, nn = normalize(h), tt = vec2(-nn.y, nn.x); vec2 g = gauss(s) * sqrt(.5 * uTw); float vn = sqrt(-uTw * log(rnd(s))); v = vec3(nn * vn + tt * g.x, g.y); p = uC + nn * 1.0005 + v.xy * uDt * (1. - t); hit = 1.; } }
  if (uBody > .5) { // a simulator that leaves is replaced by one from the free stream, through the front or the sides in proportion to the flux
    if (p.x < 0. || p.x >= uL.x || p.y < 0. || p.y >= uL.y) { float fx = uMach * .91287093 * uL.y, fy = .28209479 * uL.x, r = rnd(s) * (fx + 2. * fy), t = uDt * rnd(s); if (r < fx) { v = inflow(s); p = vec2(v.x * t, rnd(s) * uL.y); } else { float g = r < fx + fy ? 1. : -1., w = sqrt(-log(rnd(s))); vec2 h = gauss(s) * .70710678; v = vec3(uMach * .91287093 + h.x, g * w, h.y); p = vec2(rnd(s) * uL.x, (g > 0. ? 0. : uL.y) + v.y * t); } hit = 0.; fresh = 1.; }
  } else p -= uL * floor(p / uL);
  p = clamp(p, vec2(0.), uL * .999999); oa = vec4(p, v.xy); ob = vec4(v.z, hit, fresh, 0.);
}`;
const AVG = `precision highp float; uniform sampler2D uM0, uM1, uP0, uP1; uniform float uK; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ ivec2 q = ivec2(gl_FragCoord.xy); a = mix(texelFetch(uP0, q, 0), texelFetch(uM0, q, 0), uK); b = mix(texelFetch(uP1, q, 0), texelFetch(uM1, q, 0), uK); }`;

/** Particle state, cell moments and averages live in textures; step() moves, reflects and collides every simulator once. */
export class GpuGas {
  readonly N: number;
  readonly nx: number;
  readonly ny: number;
  readonly L: [number, number];
  readonly c: [number, number];
  readonly dt: number;
  readonly u: Record<string, { value: unknown }>;
  steps = 0;
  time = 0;
  nInf: number;
  private s: THREE.WebGLRenderTarget[];
  private m: THREE.WebGLRenderTarget;
  private av: THREE.WebGLRenderTarget[];
  private si = 0;
  private ai = 0;
  private quad: THREE.Mesh;
  private pts: THREE.Points;
  private qs = new THREE.Scene();
  private ps = new THREE.Scene();
  private cam = new THREE.Camera();
  private mats: Record<string, THREE.RawShaderMaterial>;
  private seen = 0;

  /** The extensions this solver needs. */
  static available(r: THREE.WebGLRenderer): boolean {
    const g = r.getContext();
    return !!g.getExtension('EXT_color_buffer_float');
  }
  constructor(
    private r: THREE.WebGLRenderer,
    readonly o: GpuGasOptions,
  ) {
    const g = r.getContext(),
      blend32 = !!g.getExtension('EXT_float_blend');
    g.getExtension('EXT_color_buffer_float');
    this.N = o.side * o.side;
    this.nx = o.nx ?? 256;
    this.ny = o.ny ?? 160;
    this.L = [o.Lx ?? 12.8, o.Ly ?? 8];
    this.c = [o.cx ?? 4.6, this.L[1] / 2];
    const h = this.L[0] / this.nx,
      uInf = o.Mach * Math.sqrt(5 / 6);
    this.dt = (0.42 * h) / (uInf + 1.2);
    this.nInf = this.N / (this.nx * this.ny);
    const rt = (w: number, ht: number, type: THREE.TextureDataType) => {
      const t = new THREE.WebGLRenderTarget(w, ht, {
        count: 2,
        type,
        format: THREE.RGBAFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      });
      return t;
    };
    this.s = [rt(o.side, o.side, THREE.FloatType), rt(o.side, o.side, THREE.FloatType)];
    const mt = blend32 ? THREE.FloatType : THREE.HalfFloatType;
    this.m = rt(this.nx, this.ny, mt);
    this.av = [rt(this.nx, this.ny, THREE.FloatType), rt(this.nx, this.ny, THREE.FloatType)];
    this.u = {
      uSide: { value: o.side },
      uL: { value: new THREE.Vector2(...this.L) },
      uN: { value: new THREE.Vector2(this.nx, this.ny) },
      uDt: { value: this.dt },
      uMach: { value: o.Mach },
      uNu: { value: 0.9027 / o.Kn },
      uTw: { value: o.Tw },
      uInf: { value: this.nInf },
      uOmega: { value: 0.81 },
      uBody: { value: o.body === false ? 0 : 1 },
      uStep: { value: 1 },
      uC: { value: new THREE.Vector2(...this.c) },
      uA: { value: null },
      uB: { value: null },
      uM0: { value: this.m.textures[0] },
      uM1: { value: this.m.textures[1] },
      uP0: { value: null },
      uP1: { value: null },
      uK: { value: 1 },
    };
    const M = (vs: string, fs: string, add = false) =>
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: vs,
        fragmentShader: fs,
        uniforms: this.u,
        depthTest: false,
        depthWrite: false,
        ...(add
          ? {
              transparent: true,
              blending: THREE.CustomBlending,
              blendSrc: THREE.OneFactor,
              blendDst: THREE.OneFactor,
              blendSrcAlpha: THREE.OneFactor,
              blendDstAlpha: THREE.OneFactor,
            }
          : { blending: THREE.NoBlending }),
      });
    this.mats = { init: M(QUAD, INIT), push: M(QUAD, PUSH), avg: M(QUAD, AVG), dep: M(DEPOSIT_V, DEPOSIT_F, true) };
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(q, this.mats.init);
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);
    const p = new THREE.BufferGeometry();
    p.setDrawRange(0, this.N);
    p.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.pts = new THREE.Points(p, this.mats.dep);
    this.pts.frustumCulled = false;
    this.ps.add(this.pts);
    this.full('init', this.s[0]);
    this.deposit();
    this.accumulate(1);
  }
  private keep(f: () => void): void {
    const r = this.r,
      t = r.getRenderTarget(),
      a = r.autoClear;
    r.autoClear = false;
    f();
    r.setRenderTarget(t);
    r.autoClear = a;
  }
  private full(m: string, to: THREE.WebGLRenderTarget): void {
    this.keep(() => {
      this.quad.material = this.mats[m];
      this.r.setRenderTarget(to);
      this.r.render(this.qs, this.cam);
    });
  }
  private deposit(): void {
    const s = this.s[this.si],
      c = new THREE.Color(),
      al = this.r.getClearAlpha();
    this.r.getClearColor(c);
    this.u.uA.value = s.textures[0];
    this.u.uB.value = s.textures[1];
    this.keep(() => {
      this.r.setRenderTarget(this.m);
      this.r.setClearColor(0, 0);
      this.r.clear(true, false, false);
      this.r.render(this.ps, this.cam);
      this.r.setClearColor(c, al);
    });
  }
  private accumulate(k: number): void {
    const a = this.av[this.ai],
      b = this.av[1 - this.ai];
    this.u.uP0.value = a.textures[0];
    this.u.uP1.value = a.textures[1];
    this.u.uK.value = k;
    this.full('avg', b);
    this.ai = 1 - this.ai;
  }
  step(): void {
    const a = this.s[this.si],
      b = this.s[1 - this.si];
    this.steps++;
    this.time += this.dt;
    this.u.uStep.value = this.steps + 1;
    this.u.uInf.value = this.nInf;
    this.u.uA.value = a.textures[0];
    this.u.uB.value = a.textures[1];
    this.full('push', b);
    this.si = 1 - this.si;
    this.deposit();
    this.seen++;
    this.accumulate(Math.max(1 / this.seen, this.time * this.o.Mach < 14 ? 0.03 : 0.004));
  }
  /** Wait until the card has finished; used to measure its speed. */
  sync(): void {
    this.r.readRenderTargetPixels(this.m, 0, 0, 1, 1, new Float32Array(4), undefined, 0);
  }
  /** Forget the averages, for example when the flow has settled. */
  restartAverage(): void {
    this.seen = 0;
  }
  get state(): THREE.Texture[] {
    return this.s[this.si].textures;
  }
  get mean(): THREE.Texture[] {
    return this.av[this.ai].textures;
  }
  /** Averaged moments of a block of cells, read back to the CPU: count, momentum, energy sums. */
  read(x: number, y: number, w: number, h: number): Float32Array {
    const a = new Float32Array(w * h * 4),
      b = new Float32Array(w * h * 4),
      t = this.av[this.ai];
    this.r.readRenderTargetPixels(t, x, y, w, h, a, undefined, 0);
    this.r.readRenderTargetPixels(t, x, y, w, h, b, undefined, 1);
    const o = new Float32Array(w * h * 5);
    for (let i = 0; i < w * h; i++) {
      o[5 * i] = a[4 * i];
      o[5 * i + 1] = a[4 * i + 1];
      o[5 * i + 2] = a[4 * i + 2];
      o[5 * i + 3] = a[4 * i + 3];
      o[5 * i + 4] = b[4 * i];
    }
    return o;
  }
  /** Free-stream count per cell. It follows from the number of simulators that enter per step, because their flux through the
   *  open sides is known. Counting them near the inlet would include molecules that come back from the cylinder. */
  calibrate(): number {
    if (this.o.body === false) return this.nInf;
    const t = this.av[this.ai],
      sum = (x: number, y: number, w: number, h: number) => {
        const q = new Float32Array(w * h * 4);
        this.r.readRenderTargetPixels(t, x, y, w, h, q, undefined, 1);
        let s = 0;
        for (let i = 0; i < w * h; i++) s += q[4 * i + 1];
        return s;
      };
    const come = sum(0, 0, 1, this.ny) + sum(1, 0, this.nx - 1, 1) + sum(1, this.ny - 1, this.nx - 1, 1),
      [X, Y] = this.L,
      flux = this.o.Mach * Math.sqrt(5 / 6) * Y + X / Math.sqrt(Math.PI),
      n = (come / (this.dt * flux)) * ((X * Y) / (this.nx * this.ny));
    if (n > 0) this.nInf = n;
    return n;
  }
  dispose(): void {
    [...this.s, this.m, ...this.av].forEach((t) => t.dispose());
    Object.values(this.mats).forEach((m) => m.dispose());
    this.quad.geometry.dispose();
    this.pts.geometry.dispose();
  }
}

/** Shader that shows a field of the averaged moments, optionally as a relief. */
export const FIELD_V = `precision highp sampler2D; in vec3 position; in vec2 uv; uniform mat4 modelViewMatrix, projectionMatrix; uniform mat3 normalMatrix; uniform sampler2D uP0, uP1; uniform float uInf, uRelief, uTop; uniform vec2 uN; uniform int uWhat; out vec2 vUv; out float vF; out vec3 vNn, vP;
float val(vec2 q){ ivec2 c = clamp(ivec2(q * uN), ivec2(0), ivec2(uN) - 1); float n = 0., x = 0., y = 0., z = 0., e = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 k = clamp(c + ivec2(i, j), ivec2(0), ivec2(uN) - 1); float w = (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); vec4 m = texelFetch(uP0, k, 0); n += w * m.x; x += w * m.y; y += w * m.z; z += w * m.w; e += w * texelFetch(uP1, k, 0).x; } if (n < .02) return 0.; vec3 u = vec3(x, y, z) / n; float T = max(0., (e / n - dot(u, u)) * .6666667); return uWhat == 0 ? n / 16. / uInf : uWhat == 1 ? T : length(u.xy) / sqrt(.8333333 * max(T, .05)); }
void main(){ vUv = uv; vec2 d = 1.5 / uN; float f = val(uv); vF = f; float k = uRelief / uTop, a = val(uv + vec2(d.x, 0.)) - val(uv - vec2(d.x, 0.)), b = val(uv + vec2(0., d.y)) - val(uv - vec2(0., d.y)); vNn = normalMatrix * normalize(vec3(-a * k * 6., -b * k * 6., 1.)); vec4 p = modelViewMatrix * vec4(position.xy, position.z + min(f, uTop * 1.3) * k, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }`;
export const FIELD_F = `precision highp float; in vec2 vUv; in float vF; in vec3 vNn, vP; uniform sampler2D uRamp; uniform float uTop, uRelief; uniform vec2 uL, uC; out vec4 o; void main(){ vec2 x = vUv * uL - uC; float r = length(x); if (r < 1.) discard; vec3 c = texture(uRamp, vec2(clamp(vF / uTop, 0.002, .998), .5)).rgb; vec3 n = normalize(vNn), v = normalize(-vP); if (dot(n, v) < 0.) n = -n; vec3 l = normalize(vec3(-.42, .78, .46)); float d = max(dot(n, l), 0.), s = pow(max(dot(reflect(-l, n), v), 0.), 30.); float k = step(.001, uRelief); o = vec4(c * mix(1., .50 + .62 * d, k) + s * .14 * k, 1.); }`;
export const DOTS_V = `precision highp float; precision highp sampler2D; uniform mat4 modelViewMatrix, projectionMatrix; uniform sampler2D uA, uB, uRamp; uniform int uSide, uSkip; uniform vec2 uL; uniform float uW, uPx, uMach; out vec4 vC; void main(){ int id = gl_VertexID * uSkip; ivec2 q = ivec2(id % uSide, id / uSide); vec4 a = texelFetch(uA, q, 0), b = texelFetch(uB, q, 0); float s = uW / uL.x; vec3 p = vec3((a.x - .5 * uL.x) * s, (a.y - .5 * uL.y) * s, .03 + .0 * b.x); float c = length(vec3(a.zw, b.x)) / (uMach * .91287 + .8); vC = vec4(texture(uRamp, vec2(clamp(c * .62, .002, .998), .5)).rgb, 1.); gl_Position = projectionMatrix * (modelViewMatrix * vec4(p, 1.)); gl_PointSize = uPx; }`;
export const DOTS_F = `precision highp float; in vec4 vC; uniform float uA0; out vec4 o; void main(){ vec2 d = gl_PointCoord - .5; float a = smoothstep(.5, .2, length(d)); o = vec4(vC.rgb, a * uA0); }`;
