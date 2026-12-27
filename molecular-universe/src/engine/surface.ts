import * as THREE from 'three';

/** A lit height field over a square, coloured per vertex. Used for slices of the distribution function and flow fields. */
export class HeightField {
  mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private geo: THREE.BufferGeometry;
  readonly n: number;
  private grid: THREE.LineSegments;
  constructor(
    readonly nx: number,
    readonly ny: number,
    readonly sx: number,
    readonly sy: number,
    o: { opacity?: number; lines?: number } = {},
  ) {
    this.n = nx * ny;
    this.pos = new Float32Array(this.n * 3);
    this.col = new Float32Array(this.n * 3).fill(0.5);
    this.geo = new THREE.BufferGeometry();
    const idx: number[] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        this.pos[3 * k] = (i / (nx - 1) - 0.5) * sx;
        this.pos[3 * k + 2] = -(j / (ny - 1) - 0.5) * sy;
        if (i < nx - 1 && j < ny - 1) idx.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx);
      }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n * 3), 3));
    this.geo.setIndex(idx);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      transparent: (o.opacity ?? 1) < 1,
      uniforms: { uO: { value: o.opacity ?? 1 } },
      vertexShader:
        'in vec3 position, normal, color; uniform mat4 modelViewMatrix, projectionMatrix; uniform mat3 normalMatrix; out vec3 vN, vC, vP; void main(){ vN = normalMatrix * normal; vC = color; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader:
        'precision highp float; in vec3 vN, vC, vP; uniform float uO; out vec4 o; void main(){ vec3 n = normalize(vN), v = normalize(-vP); if (dot(n, v) < 0.) n = -n; vec3 l = normalize(vec3(-.42, .78, .46)); float d = max(dot(n, l), 0.), s = pow(max(dot(reflect(-l, n), v), 0.), 36.); o = vec4(vC * (.42 + .68 * d) + s * .16, uO); }',
    });
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.renderOrder = 0;
    const st = o.lines ?? Math.max(1, Math.round((nx - 1) / 16)),
      li: number[] = [];
    for (let j = 0; j < ny; j += st) for (let i = 0; i < nx - 1; i++) li.push(j * nx + i, j * nx + i + 1);
    for (let i = 0; i < nx; i += st) for (let j = 0; j < ny - 1; j++) li.push(j * nx + i, (j + 1) * nx + i);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', this.geo.getAttribute('position'));
    lg.setIndex(li);
    lg.boundingSphere = this.geo.boundingSphere;
    this.grid = new THREE.LineSegments(
      lg,
      new THREE.LineBasicMaterial({ color: 0xeaf2fa, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    this.grid.position.y = 0.012;
    this.mesh.add(this.grid);
  }
  set(k: number, h: number, c: ArrayLike<number>): void {
    this.pos[3 * k + 1] = h;
    this.col[3 * k] = c[0];
    this.col[3 * k + 1] = c[1];
    this.col[3 * k + 2] = c[2];
  }
  commit(): void {
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}
/** Bilinear sample of a square array with n cells per side at fractional cell coordinates. */
export function sample2(a: ArrayLike<number>, n: number, x: number, y: number): number {
  const i = Math.max(0, Math.min(n - 2, Math.floor(x))),
    j = Math.max(0, Math.min(n - 2, Math.floor(y))),
    u = Math.max(0, Math.min(1, x - i)),
    v = Math.max(0, Math.min(1, y - j));
  return (
    (a[i * n + j] * (1 - v) + a[i * n + j + 1] * v) * (1 - u) +
    (a[(i + 1) * n + j] * (1 - v) + a[(i + 1) * n + j + 1] * v) * u
  );
}
/** Cubic (Catmull-Rom) sample of a square array with n cells per side at fractional cell coordinates. */
export function cubic2(a: ArrayLike<number>, n: number, x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    c = (q: number) => Math.max(0, Math.min(n - 1, q)),
    W = (t: number) => [
      ((-t + 2) * t - 1) * t * 0.5,
      ((3 * t - 5) * t * t + 2) * 0.5,
      ((-3 * t + 4) * t + 1) * t * 0.5,
      (t - 1) * t * t * 0.5,
    ],
    wu = W(u),
    wv = W(v);
  let s = 0;
  for (let p = 0; p < 4; p++) {
    const r = c(i + p - 1) * n;
    let q = 0;
    for (let k = 0; k < 4; k++) q += wv[k] * a[r + c(j + k - 1)];
    s += wu[p] * q;
  }
  return s;
}
/** A solid body lit like the rest of the scene. */
export function solid(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, opacity = 1): THREE.Mesh {
  const c = new THREE.Color(color);
  return new THREE.Mesh(
    geo,
    new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      transparent: opacity < 1,
      depthWrite: opacity >= 0.95,
      uniforms: { uC: { value: c }, uO: { value: opacity } },
      vertexShader:
        'in vec3 position, normal; uniform mat4 modelViewMatrix, projectionMatrix; uniform mat3 normalMatrix; out vec3 vN, vP; void main(){ vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader:
        'precision highp float; in vec3 vN, vP; uniform vec3 uC; uniform float uO; out vec4 o; void main(){ vec3 n = normalize(vN), v = normalize(-vP); if (dot(n, v) < 0.) n = -n; vec3 l = normalize(vec3(-.42, .78, .46)); float d = max(dot(n, l), 0.), s = pow(max(dot(reflect(-l, n), v), 0.), 40.), f = pow(1. - max(dot(n, v), 0.), 3.); o = vec4(uC * (.38 + .72 * d) + s * .22 + f * .10, uO); }',
    }),
  );
}
