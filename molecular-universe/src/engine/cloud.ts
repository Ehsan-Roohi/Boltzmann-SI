import * as THREE from 'three';
// all colours of this project are display values; this must be set before the first colour is created
THREE.ColorManagement.enabled = false;

/**
 * Slices and exploded views act in the vertex shaders, so every chapter has them. A slice keeps what lies
 * between two parallel planes. An exploded view divides a region into cells and moves the cells apart; the
 * contents of a cell move with it and keep their arrangement.
 */
export const VIEW_GLSL = /* glsl */ `
uniform vec3 uCutN, uCut, uPull, uPullA, uPullB, uPullN;
vec3 pulled(vec3 p){ if (dot(uPull, uPull) < 1e-9) return vec3(0.); vec3 c = (uPullB - uPullA) / uPullN, m = min(.35 * c, vec3(.3)); if (any(lessThan(p, uPullA - m)) || any(greaterThan(p, uPullB + m))) return vec3(0.); vec3 i = clamp(floor((p - uPullA) / c), vec3(0.), uPullN - 1.); return (i + .5 - .5 * uPullN) * c * uPull; }`;

/**
 * Instanced spheres drawn as ray-traced impostors: one quad per sphere, exact silhouettes, normals and
 * depth at any magnification. Position and radius come from one buffer, colour from another, so a frame
 * costs two uploads whatever the zoom.
 */
const VERT = /* glsl */ `${VIEW_GLSL}
in vec3 position; in vec4 aPos; in vec4 aCol;
uniform mat4 modelViewMatrix, projectionMatrix; uniform float uH, uMinPx, uScale;
out vec3 vC; out float vR; out vec3 vP; out vec4 vCol; flat out float vDim;
void main(){
  float r = aPos.w * uScale; vCol = aCol;
  float cut = dot(aPos.xyz, uCutN);
  if (r <= 0. || aCol.a <= 0.003 || (uCut.z > .5 && (cut < uCut.x || cut > uCut.y))) { gl_Position = vec4(2.,2.,2.,1.); return; }
  vec3 c = (modelViewMatrix * vec4(aPos.xyz + pulled(aPos.xyz), 1.)).xyz; float d = length(c);
  float px = r * projectionMatrix[1][1] * uH * .5 / max(1e-6, -c.z);
  float k = max(1., uMinPx / max(px, 1e-6)); vDim = 1. / (k * k); r *= k;
  if (d <= r * 1.001) { gl_Position = vec4(2.,2.,2.,1.); return; }
  vec3 w = -c / d; vec3 u = normalize(cross(vec3(0.,1.,0.), w)); vec3 v = cross(w, u);
  float s = r * d / sqrt(max(d*d - r*r, 1e-9)) * (1. + 1.5 / max(px * k, 1.5));
  vec3 p = c + (position.x * u + position.y * v) * s;
  vC = c; vR = r; vP = p; gl_Position = projectionMatrix * vec4(p, 1.);
}`;
const FRAG = /* glsl */ `
precision highp float;
in vec3 vC; in float vR; in vec3 vP; in vec4 vCol; flat in float vDim;
uniform mat4 projectionMatrix; uniform vec3 uTop, uLow; uniform float uDim, uFogD, uFog0; uniform vec3 uLight; uniform float uFlat, uGhost, uShaft; uniform mat4 uInv; uniform vec3 uShaftP, uShaftD; uniform float uShaftR;
out vec4 o;
// the sky behind this pixel, so that distant spheres fade into it instead of into a fixed colour
vec3 sky(vec3 rd){ vec3 w = normalize(mat3(uInv) * rd), c = mix(uLow, uTop, smoothstep(-.75, .95, w.y)), k = cross(w, uShaftD); float s = length(k), d = abs(dot(uInv[3].xyz - uShaftP, k)) / max(s, 1e-3); return (c + vec3(.052, .092, .150) * exp(-d * d / (uShaftR * uShaftR * .42)) / max(s, .35) * uShaft) * uDim; }
void main(){
  vec3 rd = normalize(vP); float b = dot(rd, vC); float q = dot(vC, vC) - vR * vR; float h = b*b - q;
  float d2 = dot(vC, vC) - b*b; float edge = sqrt(max(d2, 0.)) / vR; float fw = fwidth(edge);
  float cov = 1. - smoothstep(1. - fw, 1. + fw * .5, edge); if (cov <= .01) discard;
  float t = b - sqrt(max(h, 0.)); vec3 p = rd * t; vec3 n = normalize(p - vC);
  float dif = max(dot(n, uLight), 0.), hemi = .5 + .5 * n.y; float rim = pow(1. - max(dot(n, -rd), 0.), 3.);
  vec3 col = vCol.rgb;
  if (uGhost > .5) { float f = pow(1. - max(dot(n, -rd), 0.), 2.2); o = vec4(col, cov * vCol.a * (.05 + .75 * f)); }
  else {
    float beam = 1.;
    if (uShaft > 0.) { vec3 wp = (uInv * vec4(p, 1.)).xyz - uShaftP; float r2 = length(wp - uShaftD * dot(wp, uShaftD)); beam = mix(1., mix(.62, 1.22, smoothstep(uShaftR, uShaftR * .25, r2)), uShaft); }
    float lit = (.26 + .20 * hemi + .72 * dif) * beam;
    float spec = pow(max(dot(reflect(rd, n), uLight), 0.), 48.) * .32;
    vec3 c3 = col * mix(lit, 1., uFlat) + vec3(spec) * (1. - uFlat) + col * rim * .10 * (1. - uFlat);
    float fog = 1. - exp(-pow(max(0., length(p) - uFog0) * uFogD, 1.35));
    vec3 bg = sky(rd); c3 = mix(c3, bg, clamp(fog, 0., .985)); c3 = mix(bg, c3, clamp(vDim * 1.35 + .12, 0., 1.));
    // faint spheres fade into the sky behind them; coverage alone would need multisampling
    o = vec4(mix(bg, c3, clamp(vCol.a, 0., 1.)), cov);
  }
  vec4 cp = projectionMatrix * vec4(p, 1.); gl_FragDepth = clamp((cp.z / cp.w) * .5 + .5, 0., 1.);
}`;

export interface CloudOptions {
  ghost?: boolean;
  minPx?: number;
  flat?: number;
  blend?: boolean;
}

/** Many spheres in one draw call. Each is a quad on which the fragment shader finds the exact hit of ray and sphere. */
export class Cloud {
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  geo: THREE.InstancedBufferGeometry;
  /** x, y, z, radius per sphere */
  pos: Float32Array;
  /** r, g, b, opacity per sphere */
  col: Float32Array;
  count = 0;
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;

  constructor(
    readonly cap: number,
    o: CloudOptions = {},
  ) {
    this.pos = new Float32Array(cap * 4);
    this.col = new Float32Array(cap * 4).fill(1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
    );
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aPos', this.aPos);
    this.geo.setAttribute('aCol', this.aCol);
    this.geo.instanceCount = 0;
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const tr = !!(o.ghost || o.blend);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: tr,
      depthWrite: !o.ghost,
      alphaToCoverage: !tr,
      side: THREE.DoubleSide,
      // opaque spheres: the alpha of the shader only steers edge coverage and must not reach the canvas
      ...(tr
        ? {}
        : {
            blending: THREE.CustomBlending,
            blendEquation: THREE.AddEquation,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.ZeroFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
          }),
      uniforms: {
        ...SHARED,
        uMinPx: { value: o.minPx ?? 0.9 },
        uScale: { value: 1 },
        uFlat: { value: o.flat ?? 0 },
        uGhost: { value: o.ghost ? 1 : 0 },
      },
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = o.ghost ? 5 : 1;
  }
  /** Upload the first n spheres. */
  commit(n = this.count, colors = true): void {
    this.count = n;
    this.geo.instanceCount = n;
    this.aPos.clearUpdateRanges();
    this.aPos.addUpdateRange(0, n * 4);
    this.aPos.needsUpdate = true;
    if (colors) {
      this.aCol.clearUpdateRanges();
      this.aCol.addUpdateRange(0, n * 4);
      this.aCol.needsUpdate = true;
    }
  }
  setColor(i: number, c: ArrayLike<number>, a = 1): void {
    const k = 4 * i;
    this.col[k] = c[0];
    this.col[k + 1] = c[1];
    this.col[k + 2] = c[2];
    this.col[k + 3] = a;
  }
  put(i: number, x: number, y: number, z: number, r: number): void {
    const k = 4 * i;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = z;
    this.pos[k + 3] = r;
  }
  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** Uniforms shared by every cloud and line set: fog, light and the light shaft. */
export const SHARED = {
  uH: { value: 800 },
  uTop: { value: new THREE.Color('#0f2547') },
  uLow: { value: new THREE.Color('#060f20') },
  uDim: { value: 1 },
  uFogD: { value: 0.03 },
  uFog0: { value: 0 },
  uLight: { value: new THREE.Vector3(-0.42, 0.78, 0.46).normalize() },
  uInv: { value: new THREE.Matrix4() },
  uShaft: { value: 1 },
  uShaftP: { value: new THREE.Vector3(0, 0, 0) },
  uShaftD: { value: new THREE.Vector3(0.42, -0.86, 0.28).normalize() },
  uShaftR: { value: 7 },
  uCutN: { value: new THREE.Vector3(0, 0, 1) },
  uCut: { value: new THREE.Vector3(-1e9, 1e9, 0) },
  uPull: { value: new THREE.Vector3() },
  uPullA: { value: new THREE.Vector3(-5, -5, -5) },
  uPullB: { value: new THREE.Vector3(5, 5, 5) },
  uPullN: { value: new THREE.Vector3(1, 1, 1) },
};
const PV = new THREE.Vector3();
/** The displacement of a label that stands above, below or beside the region: it keeps its distance from the outermost cells. */
export function pushedBy(p: THREE.Vector3): THREE.Vector3 {
  const u = SHARED.uPull.value,
    a = SHARED.uPullA.value,
    b = SHARED.uPullB.value,
    n = SHARED.uPullN.value,
    K = ['x', 'y', 'z'] as const,
    m = 0.8;
  PV.set(0, 0, 0);
  for (const k of K) {
    const out = p[k] > b[k] ? 1 : p[k] < a[k] ? -1 : 0;
    if (
      !out ||
      !u[k] ||
      Math.abs(p[k] - (out > 0 ? b[k] : a[k])) > 1.6 ||
      K.some((q) => q !== k && (p[q] < a[q] - m || p[q] > b[q] + m))
    )
      continue;
    PV[k] = out * 0.5 * (b[k] - a[k]) * (1 - 1 / n[k]) * u[k];
  }
  return PV;
}
/** The displacement that the shaders apply at a point, for labels. */
export function pulledBy(p: THREE.Vector3): THREE.Vector3 {
  const u = SHARED.uPull.value,
    a = SHARED.uPullA.value,
    b = SHARED.uPullB.value,
    n = SHARED.uPullN.value;
  for (const k of ['x', 'y', 'z'] as const) {
    const c = (b[k] - a[k]) / n[k];
    PV[k] = (Math.min(n[k] - 1, Math.max(0, Math.floor((p[k] - a[k]) / c))) + 0.5 - 0.5 * n[k]) * c * u[k];
  }
  return PV;
}
