import * as THREE from 'three';

/**
 * The study. Geometry and light were path traced offline (Blender Cycles, sources in tools/room) and are
 * drawn here as textures. Reflections on floor, metal and glass, the light shaft and the dust are live.
 * Units are metres, y up. Room: 6 m by 5 m by 3 m.
 */
export const ROOM = {
  size: [6, 3, 5] as const,
  volume: 90,
  focus: new THREE.Vector3(1.95, 1.14, -3.2),
  eye: new THREE.Vector3(5.3, 1.58, -0.62),
  sun: new THREE.Vector3(0.8, -0.55, -0.25).normalize(),
  win: { y0: 1.35, y1: 3.75, z0: 0.86, z1: 2.62, x: -0.13 },
  bulb: new THREE.Vector3(2.42, 0.755, -3.47),
};

const VS = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec2 vUv; out vec3 vN, vP;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const ENV = /* glsl */ `
uniform sampler2D uEnv; uniform vec3 cameraPosition;
// reflection probe corrected for parallax against the walls of the room
vec3 envAt(vec3 p, vec3 r, float lod){ vec3 a = (vec3(0.,0.,-5.) - p) / r, b = (vec3(6.,3.,0.) - p) / r; vec3 m = max(a, b); float t = min(m.x, min(m.y, m.z)); vec3 q = normalize(p + r * t - vec3(3., 1.4, -2.5)); vec2 uv = vec2(atan(q.x, -q.z) / 6.2831853 + .5, asin(clamp(q.y, -1., 1.)) / 3.14159265 + .5); return textureLod(uEnv, uv, lod).rgb; }`;
const FS = /* glsl */ `
precision highp float; in vec2 vUv; in vec3 vN, vP; uniform sampler2D uMap; uniform float uGloss, uLod, uHas; ${ENV} out vec4 o;
void main(){ vec3 c = uHas > .5 ? texture(uMap, vUv).rgb : vec3(.4); if (uGloss > 0.) { vec3 v = normalize(vP - cameraPosition), n = normalize(vN); float f = .035 + .965 * pow(1. - max(dot(-v, n), 0.), 5.); vec3 e = envAt(vP + n * .01, reflect(v, n), uLod); c += e * e * f * uGloss; } o = vec4(c, 1.); }`;
const METAL = /* glsl */ `
precision highp float; in vec2 vUv; in vec3 vN, vP; ${ENV} out vec4 o;
void main(){ vec3 v = normalize(vP - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.) n = -n; vec3 e = envAt(vP + n * .01, reflect(v, n), 1.6); float f = pow(1. - max(dot(-v, n), 0.), 5.); o = vec4(mix(vec3(.86, .64, .32), vec3(1.), f) * (e * 1.05 + .05), 1.); }`;
const GLASS = /* glsl */ `
precision highp float; in vec2 vUv; in vec3 vN, vP; ${ENV} out vec4 o;
void main(){ vec3 v = normalize(vP - cameraPosition), n = normalize(vN); float f = .04 + .96 * pow(1. - abs(dot(-v, n)), 4.); vec3 e = envAt(vP, reflect(v, n), .5); float s = pow(max(dot(reflect(v, n), normalize(vec3(-.8, .55, .25))), 0.), 220.) * 3.; o = vec4(e * 1.2 + s, clamp(f + s, 0., 1.)); }`;
const FLAT = /* glsl */ `precision highp float; in vec2 vUv; in vec3 vN, vP; uniform sampler2D uMap; uniform vec3 uTint; uniform float uHas; out vec4 o; void main(){ o = vec4((uHas > .5 ? texture(uMap, vUv).rgb : vec3(1.)) * uTint, 1.); }`;

/** Light scattered by dust in the sunlight that passes the window panes, integrated along each view ray. */
const BEAM = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uColor, uDepth; uniform mat4 uInvPV; uniform vec3 uEye, uSun; uniform vec4 uWin; uniform float uWinX, uTime, uAmt; uniform int uSteps;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
float noise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float n = dot(i, vec3(1., 57., 113.)); vec4 a = fract(sin(vec4(n, n+1., n+57., n+58.)) * 43758.5453), b = fract(sin(vec4(n+113., n+114., n+170., n+171.)) * 43758.5453); vec4 c = mix(a, b, f.z); vec2 d = mix(c.xz, c.yw, f.x); return mix(d.x, d.y, f.y); }
float lit(vec3 p){ float t = (p.x - uWinX) / uSun.x; vec3 q = p - uSun * t; float y = -q.z, z = q.y; float a = smoothstep(uWin.x, uWin.x + .02, y) * smoothstep(uWin.y, uWin.y - .02, y) * smoothstep(uWin.z, uWin.z + .02, z) * smoothstep(uWin.w, uWin.w - .02, z); float w = uWin.y - uWin.x, h = uWin.w - uWin.z; a *= smoothstep(.024, .04, abs(y - uWin.x - w * .5)); a *= smoothstep(.01, .022, abs(y - uWin.x - w * .25)) * smoothstep(.01, .022, abs(y - uWin.x - w * .75)); a *= smoothstep(.01, .022, abs(z - uWin.z - h / 3.)) * smoothstep(.01, .022, abs(z - uWin.z - 2. * h / 3.)); return a; }
void main(){
  vec4 c = texture(uColor, vUv); float d = texture(uDepth, vUv).r; vec4 q = uInvPV * vec4(vUv * 2. - 1., d * 2. - 1., 1.); vec3 e = q.xyz / q.w; vec3 r = e - uEye; float L = min(length(r), 9.); r = normalize(r);
  float s = 0., n = float(uSteps), j = hash(gl_FragCoord.xy + uTime); for (int i = 0; i < uSteps; i++) { float t = (float(i) + j) / n * L; vec3 p = uEye + r * t; if (p.x < 0. || p.x > 6. || p.z > 0. || p.z < -5. || p.y < 0.) continue; float light = lit(p); if (light <= 0.) continue; s += light * (.72 + .56 * noise(p * 3.1 + vec3(uTime * .03, -uTime * .02, uTime * .025))); }
  s *= L / n; float mu = dot(r, uSun); float ph = .55 + .9 * pow(max(0., .5 - .5 * mu), 2.) + .5 * pow(max(mu, 0.), 6.); o = vec4(1. - (1. - c.rgb) * exp(-vec3(1., .86, .66) * s * ph * uAmt), 1.);
}`;
/** Final picture of the room: defocus grows as the camera closes in on a point in the air, as in macro photography. */
const BLUR = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform float uR, uDim, uAspect; uniform vec3 uNight; uniform float uNightAmt;
void main(){ vec3 c = vec3(0.); if (uR < .0006) c = texture(uT, vUv).rgb; else { float lod = max(0., log2(uR * float(textureSize(uT, 0).y)) - 1.3); float w = 0.; for (int i = 0; i < 8; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / 8.); vec2 k = vec2(cos(a) / uAspect, sin(a)) * r * uR; c += textureLod(uT, clamp(vUv + k, .002, .998), lod).rgb; w++; } c /= w; } c = mix(c * uDim, uNight, uNightAmt); o = vec4(c, 1.); }`;
const QUAD_V =
  'in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

const DUST_V = /* glsl */ `
in vec3 position; in vec4 seed; uniform mat4 viewMatrix, projectionMatrix; uniform float uTime, uH, uScale; uniform vec3 uSun; uniform vec4 uWin; uniform float uWinX; out float vA;
void main(){ vec3 p = position; p += .10 * vec3(sin(uTime * .11 * (1. + seed.x) + seed.y * 6.3), sin(uTime * .09 * (1. + seed.y) + seed.z * 6.3), cos(uTime * .10 * (1. + seed.z) + seed.x * 6.3)); p.y -= mod(uTime * .006 * (1. + seed.w), .5); float t = (p.x - uWinX) / uSun.x; vec3 q = p - uSun * t; float y = -q.z, z = q.y; float a = step(uWin.x, y) * step(y, uWin.y) * step(uWin.z, z) * step(z, uWin.w); vec4 m = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; float d = -m.z; float s = uH * .0011 * (.5 + 1.2 * seed.w) / max(d, .05); vA = a * clamp(s, .12, 1.) * smoothstep(.12, .5, d) * (.45 + .55 * sin(uTime * (1. + 3. * seed.x) + seed.z * 20.)); gl_PointSize = clamp(s, 1.2, 22.) * uScale; }`;
const DUST_F =
  'precision highp float; in float vA; out vec4 o; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = vA * smoothstep(1., .25, r); if (a < .01) discard; o = vec4(vec3(1., .93, .80) * a, a); }';

const mat = (fs: string, u: Record<string, { value: unknown }>, o: THREE.ShaderMaterialParameters = {}) =>
  new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fs, uniforms: u, ...o });

/** The room of chapter 1: baked light, sunbeam, dust and depth of field. */
export class Room {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1.6, 0.05, 40);
  ready = false;
  private env = { value: null as THREE.Texture | null };
  private rt!: THREE.WebGLRenderTarget;
  private rt2!: THREE.WebGLRenderTarget;
  private q: THREE.Mesh;
  private qs = new THREE.Scene();
  private qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private beam: THREE.RawShaderMaterial;
  private blur: THREE.RawShaderMaterial;
  private vanes = new THREE.Group();
  private dust: THREE.Points;
  private time = { value: 0 };
  private w = 0;
  private h = 0;
  steps = 28;
  scale = 1;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const W = ROOM.win,
      win = { value: new THREE.Vector4(W.y0, W.y1, W.z0, W.z1) },
      sun = { value: ROOM.sun };
    this.beam = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: QUAD_V,
      fragmentShader: BEAM,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uColor: { value: null },
        uDepth: { value: null },
        uInvPV: { value: new THREE.Matrix4() },
        uEye: { value: new THREE.Vector3() },
        uSun: sun,
        uWin: win,
        uWinX: { value: W.x },
        uTime: this.time,
        uAmt: { value: 0.105 },
        uSteps: { value: 28 },
      },
    });
    this.blur = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: QUAD_V,
      fragmentShader: BLUR,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uT: { value: null },
        uR: { value: 0 },
        uDim: { value: 1 },
        uAspect: { value: 1.6 },
        uNight: { value: new THREE.Color('#0a1a35') },
        uNightAmt: { value: 0 },
      },
    });
    this.q = new THREE.Mesh(g, this.beam);
    this.q.frustumCulled = false;
    this.qs.add(this.q);
    const n = 900,
      p = new Float32Array(n * 3),
      s = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 4.2,
        t = (x - W.x) / ROOM.sun.x,
        y = W.y0 + Math.random() * (W.y1 - W.y0),
        z = W.z0 + Math.random() * (W.z1 - W.z0);
      p[3 * i] = x;
      p[3 * i + 1] = z + ROOM.sun.y * t;
      p[3 * i + 2] = -y + ROOM.sun.z * t;
      for (let k = 0; k < 4; k++) s[4 * i + k] = Math.random();
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    dg.setAttribute('seed', new THREE.BufferAttribute(s, 4));
    this.dust = new THREE.Points(
      dg,
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: DUST_V,
        fragmentShader: DUST_F,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uTime: this.time,
          uH: { value: 800 },
          uScale: { value: 1 },
          uSun: sun,
          uWin: win,
          uWinX: { value: W.x },
        },
      }),
    );
    this.dust.frustumCulled = false;
  }
  async load(base: string, small: boolean, progress: (p: number) => void): Promise<void> {
    const asset = async (name: string) => {
      const response = await fetch(base + name);
      if (!response.ok) throw new Error(name + ' returned HTTP ' + response.status);
      return response;
    };
    const meta = (await (await asset('room.json')).json()) as {
      groups: Record<
        string,
        {
          count: number;
          tri: number;
          lo: number[];
          hi: number[];
          p: number;
          n: number;
          uv: number;
          i: number;
          wide: boolean;
        }
      >;
    };
    const buf = await (await asset('room.bin')).arrayBuffer();
    progress(0.25);
    let done = 0;
    const names = Object.keys(meta.groups),
      total = names.length + 1;
    const tl = new THREE.TextureLoader();
    const tex = async (f: string, mip = true) => {
      const t = await tl.loadAsync(`${base}${f}.jpg`);
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = true;
      t.generateMipmaps = mip;
      t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.anisotropy = small ? 2 : 8;
      progress(0.25 + (0.75 * ++done) / total);
      return t;
    };
    const gloss: Record<string, [number, number]> = {
      floor: [0.55, 2.2],
      furn: [0.34, 2.6],
      small: [0.5, 1.6],
      board: [0.1, 3],
      shell: [0, 0],
      rug: [0, 0],
      soft: [0, 0],
      books: [0.12, 3],
    };
    await Promise.all([
      tex('env').then((t) => {
        t.wrapS = THREE.RepeatWrapping;
        this.env.value = t;
      }),
      ...names.map(async (k) => {
        const m = meta.groups[k],
          g = new THREE.BufferGeometry();
        g.setAttribute(
          'position',
          new THREE.InterleavedBufferAttribute(
            new THREE.InterleavedBuffer(new Uint16Array(buf, m.p, m.count * 4), 4),
            3,
            0,
            true,
          ),
        );
        g.setAttribute(
          'normal',
          new THREE.InterleavedBufferAttribute(
            new THREE.InterleavedBuffer(new Int8Array(buf, m.n, m.count * 4), 4),
            3,
            0,
            true,
          ),
        );
        g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, m.uv, m.count * 2), 2, true));
        g.setIndex(
          new THREE.BufferAttribute(m.wide ? new Uint32Array(buf, m.i, m.tri) : new Uint16Array(buf, m.i, m.tri), 1),
        );
        const [gl, lod] = gloss[k] ?? [0, 0];
        const M =
          k === 'metal'
            ? mat(METAL, { uEnv: this.env }, { side: THREE.DoubleSide })
            : mat(
                FS,
                {
                  uMap: { value: await tex(k + (small && k !== 'board' ? '-sm' : '')) },
                  uGloss: { value: gl },
                  uLod: { value: lod },
                  uHas: { value: 1 },
                  uEnv: this.env,
                },
                { side: k === 'soft' ? THREE.DoubleSide : THREE.FrontSide },
              );
        const o = new THREE.Mesh(g, M);
        o.position.set(m.lo[0], m.lo[1], m.lo[2]);
        o.scale.set(m.hi[0] - m.lo[0] || 1e-6, m.hi[1] - m.lo[1] || 1e-6, m.hi[2] - m.lo[2] || 1e-6);
        o.frustumCulled = false;
        o.name = k;
        this.scene.add(o);
        if (k === 'metal') progress(0.25 + (0.75 * ++done) / total);
      }),
    ]);
    const out = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 9),
      mat(
        FLAT,
        { uMap: { value: await tex('outside') }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uHas: { value: 1 } },
        { side: THREE.DoubleSide },
      ),
    );
    out.position.set(-7.5, 1.9, -2.55);
    out.rotation.y = Math.PI / 2;
    this.scene.add(out);
    this.radiometer();
    this.scene.add(this.dust);
    this.ready = true;
  }
  /** A Crookes radiometer on the desk. Its vanes turn with the bright side leading, as in the experiment. */
  private radiometer(): void {
    const g = new THREE.Group();
    g.position.copy(ROOM.bulb);
    const pr: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 40;
      pr.push(
        new THREE.Vector2(
          Math.max(0.0001, 0.04 * Math.cos(a) * (1 + 0.04 * Math.sin(a))),
          0.107 + 0.046 * Math.sin(a) + (i > 34 ? 0.0022 * (i - 34) : 0),
        ),
      );
    }
    const bulb = new THREE.Mesh(
      new THREE.LatheGeometry(pr, 48),
      mat(GLASS, { uEnv: this.env }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    bulb.renderOrder = 3;
    const flat = (c: [number, number, number]) =>
      mat(
        FLAT,
        { uMap: { value: null }, uTint: { value: new THREE.Vector3(...c) }, uHas: { value: 0 } },
        { side: THREE.FrontSide },
      );
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0011, 0.055, 8), flat([0.72, 0.72, 0.7]));
    pin.position.y = 0.088;
    g.add(pin);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      arm.rotation.y = (k * Math.PI) / 2;
      const v = new THREE.PlaneGeometry(0.0165, 0.0165);
      const a = new THREE.Mesh(v, flat([0.97, 0.94, 0.86])),
        b = new THREE.Mesh(v, flat([0.055, 0.05, 0.05]));
      for (const q of [a, b]) q.position.x = 0.0205;
      b.rotation.y = Math.PI;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0005, 0.0005, 0.014, 6), flat([0.7, 0.7, 0.68]));
      rod.rotation.z = Math.PI / 2;
      rod.position.x = 0.007;
      arm.add(a, b, rod);
      this.vanes.add(arm);
    }
    this.vanes.position.y = 0.112;
    g.add(this.vanes, bulb);
    this.scene.add(g);
  }
  private size(r: THREE.WebGLRenderer): boolean {
    const v = r.getDrawingBufferSize(new THREE.Vector2()),
      // Bound the cost of the offscreen light integration on high-DPI screens.
      maxPixels = this.steps <= 6 ? 230400 : this.steps <= 10 ? 518400 : this.steps <= 16 ? 1440000 : 3840000,
      scale = Math.min(this.scale, Math.sqrt(maxPixels / Math.max(1, v.x * v.y))),
      w = Math.max(64, Math.round(v.x * scale)),
      h = Math.max(64, Math.round(v.y * scale));
    if (w === this.w && h === this.h) return false;
    this.w = w;
    this.h = h;
    this.rt?.dispose();
    this.rt2?.dispose();
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      samples: this.steps <= 10 ? 0 : 2,
      depthTexture: depth,
      colorSpace: THREE.NoColorSpace,
    });
    this.rt2 = new THREE.WebGLRenderTarget(w, h, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      colorSpace: THREE.NoColorSpace,
    });
    return true;
  }
  update(dt: number): void {
    this.time.value += dt;
    this.vanes.rotation.y += dt * 5.2;
  }
  /** Draw the room to the current target. blur in fractions of the picture height, night mixes in the computed world. */
  render(r: THREE.WebGLRenderer, o: { blur: number; dim: number; night: number; refresh?: boolean }): void {
    const resized = this.size(r);
    const u = this.beam.uniforms;
    if (resized || o.refresh !== false) {
      this.camera.updateMatrixWorld();
      (this.dust.material as THREE.RawShaderMaterial).uniforms.uH.value = this.h;
      r.setRenderTarget(this.rt);
      r.setClearColor(0xe9f1fa, 1);
      r.clear();
      r.render(this.scene, this.camera);
      u.uColor.value = this.rt.texture;
      u.uDepth.value = this.rt.depthTexture;
      u.uSteps.value = this.steps;
      (u.uInvPV.value as THREE.Matrix4)
        .multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
        .invert();
      (u.uEye.value as THREE.Vector3).setFromMatrixPosition(this.camera.matrixWorld);
      this.q.material = this.beam;
      r.setRenderTarget(this.rt2);
      r.render(this.qs, this.qc);
    }
    const b = this.blur.uniforms;
    b.uT.value = this.rt2.texture;
    b.uR.value = o.blur;
    b.uDim.value = o.dim;
    b.uNightAmt.value = o.night;
    b.uAspect.value = this.w / this.h;
    this.q.material = this.blur;
    r.setRenderTarget(null);
    r.setClearColor(0x071226, 1);
    r.clear();
    r.render(this.qs, this.qc);
  }
}
