import * as THREE from 'three';
import { h } from '../ui/dom';

// One reusable, on-demand scene. The unit of length is the molecular diameter.
function makeScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(760, 440, false);
  renderer.setClearColor(0x08172c);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.9, 1.9, 1.1, -1.1, 0.1, 20);
  camera.position.z = 6;
  const light = new THREE.DirectionalLight(0xfffaff, 2.4);
  light.position.set(-2, 4, 3);
  scene.add(light, new THREE.HemisphereLight(0xe4f6ff, 0x293f6e, 1.4));
  const unit = new THREE.SphereGeometry(1, 48, 32);
  function sphere(col: number) {
    const ball = new THREE.Mesh(unit, new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }));
    ball.scale.setScalar(0.5);
    scene.add(ball);
    return ball;
  }
  const blue = sphere(0x418cff),
    orange = sphere(0xff953a);
  blue.position.x = -0.58;
  const shell = new THREE.Mesh(
    unit,
    new THREE.MeshBasicMaterial({
      color: 0x5bddff,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  shell.position.copy(blue.position);
  scene.add(shell);
  const circle = new THREE.BufferGeometry().setFromPoints(
    Array.from(
      { length: 96 },
      (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 48), Math.sin((i * Math.PI) / 48), 0),
    ),
  );
  for (const angle of [0, 0.9, -0.9]) {
    const ring = new THREE.LineLoop(
      circle,
      new THREE.LineBasicMaterial({ color: 0x72ddfc, transparent: true, opacity: angle ? 0.38 : 0.93 }),
    );
    ring.rotation.y = angle;
    shell.add(ring);
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineDashedMaterial({
      color: 0xffffff,
      dashSize: 0.052,
      gapSize: 0.034,
      depthTest: false,
      transparent: true,
    }),
  );
  line.renderOrder = 4;
  scene.add(line);
  const pins = [blue, orange].map(() => {
    const p = new THREE.Mesh(
      unit,
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }),
    );
    p.scale.setScalar(0.032);
    p.renderOrder = 5;
    scene.add(p);
    return p;
  });
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    'Two hard spheres. The transparent shell around the blue sphere marks the region forbidden to the orange centre.',
  );
  const gap = h('input', {
    type: 'range',
    min: 100,
    max: 180,
    step: 1,
    value: 160,
    'aria-label': 'Centre distance in hundredths of a diameter',
  });
  const angle = h('input', { type: 'range', min: -50, max: 50, value: 0, 'aria-label': 'Viewing angle' });
  const caption = h('output', null);
  function draw() {
    const d = gap.valueAsNumber / 100,
      a = (angle.valueAsNumber * Math.PI) / 180;
    orange.position.set(blue.position.x + d * Math.cos(a), 0, d * Math.sin(a));
    shell.rotation.y = a;
    shell.rotation.x = a * 0.36;
    pins[0].position.copy(blue.position);
    pins[1].position.copy(orange.position);
    line.geometry.setFromPoints([blue.position, orange.position]);
    line.computeLineDistances();
    renderer.render(scene, camera);
    caption.textContent = d === 1 ? 'Contact · centres exactly d apart' : 'Centre distance = ' + d.toFixed(2) + ' d';
    gap.setAttribute('aria-valuetext', caption.textContent);
  }
  let frame = 0;
  function refresh() {
    cancelAnimationFrame(frame);
    draw();
  }
  gap.oninput = angle.oninput = refresh;
  const approach = h(
    'button',
    {
      class: 'btn',
      type: 'button',
      onclick: () => {
        cancelAnimationFrame(frame);
        angle.value = '0';
        const start = performance.now(),
          initial = gap.valueAsNumber === 100 ? 160 : gap.valueAsNumber;
        const advance = (time: number) => {
          if (!canvas.isConnected || !canvas.closest('details[open]')) return;
          const t = matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 1
            : Math.min(1, Math.max(0, (time - start) / 1100));
          gap.value = String(Math.round(initial - (initial - 100) * t));
          draw();
          if (t < 1) frame = requestAnimationFrame(advance);
        };
        frame = requestAnimationFrame(advance);
      },
    },
    'Bring to contact',
  );
  const box = h(
    'div',
    { class: 'excluded-model' },
    canvas,
    caption,
    h('label', null, 'Separation', gap),
    h('label', null, 'Rotate view', angle),
    approach,
  );
  return { box, refresh };
}
let model: ReturnType<typeof makeScene> | undefined;
export function excludedVolume(): HTMLElement {
  const slot = h('div', null);
  queueMicrotask(() => {
    const note = slot.closest('details');
    note?.addEventListener('toggle', () => {
      if (!note.open || !note.isConnected) return;
      model ??= makeScene();
      slot.replaceChildren(model.box);
      model.refresh();
    });
  });
  return slot;
}
