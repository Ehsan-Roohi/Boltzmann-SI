import * as THREE from 'three';
import { SHARED, VIEW_GLSL } from './cloud';

/** Screen-space lines with independent width and colour at both ends: vectors, trails, frames and links. */
const VERT = /* glsl */ `${VIEW_GLSL}
in vec2 position; in vec4 aA; in vec4 aB; in vec4 cA; in vec4 cB;
uniform mat4 modelViewMatrix, projectionMatrix; uniform float uH, uAspect;
out vec4 vCol; out float vU; out float vW; out float vZ; out vec3 vPw; out float vFr;
void main(){
  vec3 off3 = pulled(.5 * (aA.xyz + aB.xyz)); vFr = aA.w < 0. ? 1. : 0.; // a line moves as a whole with the cell of its middle; a negative width marks the frame of the scene
  vec4 a = modelViewMatrix * vec4(aA.xyz + off3, 1.), b = modelViewMatrix * vec4(aB.xyz + off3, 1.); float near = -.02;
  if (a.z > near && b.z > near) { gl_Position = vec4(2.,2.,2.,1.); return; }
  if (a.z > near) a = mix(b, a, (near - b.z) / (a.z - b.z)); if (b.z > near) b = mix(a, b, (near - a.z) / (b.z - a.z));
  vec4 pa = projectionMatrix * a, pb = projectionMatrix * b; vec2 sa = pa.xy / pa.w * vec2(uAspect, 1.), sb = pb.xy / pb.w * vec2(uAspect, 1.);
  vec2 d = sb - sa; float l = length(d); d = l > 1e-6 ? d / l : vec2(1., 0.); vec2 n = vec2(-d.y, d.x);
  float t = position.x; vec4 p = mix(pa, pb, t); float w = abs(mix(aA.w, aB.w, t)); vPw = mix(aA.xyz, aB.xyz, t); float ww = max(w, 1.) + 1.2;
  vec2 off = n * position.y * ww / uH; p.xy += off / vec2(uAspect, 1.) * p.w;
  vCol = mix(cA, cB, t); vCol.a *= min(1., w) * (vFr > .5 ? 1. - smoothstep(0., .1, max(uPull.x, max(uPull.y, uPull.z))) : 1.); vU = position.y * ww; vW = max(w, 1.); vZ = length(mix(a.xyz, b.xyz, t)); gl_Position = p;
}`;
const FRAG = /* glsl */ `
precision highp float; in vec4 vCol; in float vU; in float vW; in float vZ; in vec3 vPw; in float vFr; uniform float uFogD, uFog0, uFogAmt; uniform vec3 uCutN, uCut; out vec4 o;
void main(){ if (uCut.z > .5 && vFr < .5) { float s = dot(vPw, uCutN); if (s < uCut.x || s > uCut.y) discard; } float a = 1. - smoothstep(vW - .6, vW + .6, abs(vU)); float fog = exp(-pow(max(0., vZ - uFog0) * uFogD, 1.35)); o = vec4(vCol.rgb, vCol.a * a * mix(1., fog, uFogAmt)); if (o.a < .004) discard; }`;

/** Many straight lines of constant width in pixels, with colour and opacity at both ends, in one draw call. */
export class Segments {
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  mat: THREE.RawShaderMaterial;
  private A: Float32Array;
  private B: Float32Array;
  private Ca: Float32Array;
  private Cb: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  count = 0;
  constructor(
    readonly cap: number,
    o: { depthTest?: boolean; fog?: number; order?: number } = {},
  ) {
    this.A = new Float32Array(cap * 4);
    this.B = new Float32Array(cap * 4);
    this.Ca = new Float32Array(cap * 4);
    this.Cb = new Float32Array(cap * 4);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 1, -1, 1, 1, 0, 1]), 2));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = [this.A, this.B, this.Ca, this.Cb].map((q) =>
      new THREE.InstancedBufferAttribute(q, 4).setUsage(THREE.DynamicDrawUsage),
    );
    ['aA', 'aB', 'cA', 'cB'].forEach((n, i) => this.geo.setAttribute(n, this.attrs[i]));
    this.geo.instanceCount = 0;
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: o.depthTest ?? true,
      side: THREE.DoubleSide,
      uniforms: {
        uH: SHARED.uH,
        uFogD: SHARED.uFogD,
        uFog0: SHARED.uFog0,
        uAspect: ASPECT,
        uCutN: SHARED.uCutN,
        uCut: SHARED.uCut,
        uPull: SHARED.uPull,
        uPullA: SHARED.uPullA,
        uPullB: SHARED.uPullB,
        uPullN: SHARED.uPullN,
        uFogAmt: { value: o.fog ?? 1 },
      },
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = o.order ?? 3;
  }
  clear(): void {
    this.count = 0;
  }
  /** w0, w1: full widths in CSS pixels at the two ends */
  add(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    c: ArrayLike<number>,
    a0 = 1,
    a1 = a0,
    w0 = 1.5,
    w1 = w0,
    c1: ArrayLike<number> = c,
  ): void {
    if (this.count >= this.cap) return;
    const k = 4 * this.count++;
    this.A[k] = ax;
    this.A[k + 1] = ay;
    this.A[k + 2] = az;
    this.A[k + 3] = w0;
    this.B[k] = bx;
    this.B[k + 1] = by;
    this.B[k + 2] = bz;
    this.B[k + 3] = w1;
    this.Ca[k] = c[0];
    this.Ca[k + 1] = c[1];
    this.Ca[k + 2] = c[2];
    this.Ca[k + 3] = a0;
    this.Cb[k] = c1[0];
    this.Cb[k + 1] = c1[1];
    this.Cb[k + 2] = c1[2];
    this.Cb[k + 3] = a1;
  }
  commit(): void {
    this.geo.instanceCount = this.count;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }
  /** Wire frame of an axis-aligned box. A frame of the scene is not cut by slices and gives way to exploded views; `part` marks a box that belongs to a cell. */
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    c: ArrayLike<number>,
    a = 0.5,
    w = 1,
    part = false,
  ): void {
    if (part) {
      const e = 0.004;
      const dx = (x1 - x0) * e,
        dy = (y1 - y0) * e,
        dz = (z1 - z0) * e;
      x0 += dx;
      x1 -= dx;
      y0 += dy;
      y1 -= dy;
      z0 += dz;
      z1 -= dz;
    } else w = -w;
    const X = [x0, x1],
      Y = [y0, y1],
      Z = [z0, z1];
    for (const y of Y) for (const z of Z) this.add(x0, y, z, x1, y, z, c, a, a, w);
    for (const x of X) for (const z of Z) this.add(x, y0, z, x, y1, z, c, a, a, w);
    for (const x of X) for (const y of Y) this.add(x, y, z0, x, y, z1, c, a, a, w);
  }
  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
export const ASPECT = { value: 1.6 };
