/* Gelo Revela: maçarico 3D original. Three.js é carregado do arquivo local. */
import * as THREE from './three.module.min.js';

const API_NAME = 'GeloTorch3D';
const WIDTH = 180, HEIGHT = 140;
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
let instance = null;

const px = (x, y) => new THREE.Vector3(x - WIDTH / 2, HEIGHT / 2 - y, 0);

function makeTorch(stage, host) {
  const svg = host.querySelector('svg');
  if (!svg || !window.WebGLRenderingContext) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: true,
      stencil: false,
      depth: true
    });
  } catch (_) { return null; }

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'torch3d-canvas';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-WIDTH / 2, WIDTH / 2, HEIGHT / 2, -HEIGHT / 2, 0.1, 60);
  camera.position.set(0, 0, 25);
  camera.lookAt(0, 0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  scene.add(new THREE.HemisphereLight(0xf5fbff, 0x28323a, 1.75));
  const key = new THREE.DirectionalLight(0xfff0d5, 2.5);
  key.position.set(-75, 105, 100);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8bdcff, 1.35);
  rim.position.set(95, -48, 65);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 0.8);
  fill.position.set(0, -10, 90);
  scene.add(fill);

  const metal = new THREE.MeshStandardMaterial({ color: 0xc2ced1, metalness: 0.84, roughness: 0.25 });
  const brightSteel = new THREE.MeshStandardMaterial({ color: 0xf0f5f1, metalness: 0.76, roughness: 0.19 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3b4c53, metalness: 0.72, roughness: 0.34 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd79a47, metalness: 0.72, roughness: 0.27 });
  const black = new THREE.MeshStandardMaterial({ color: 0x20282c, metalness: 0.25, roughness: 0.48 });
  const grip = new THREE.MeshStandardMaterial({ color: 0xb95038, metalness: 0.18, roughness: 0.38 });
  const gripLight = new THREE.MeshStandardMaterial({ color: 0xe17a54, metalness: 0.12, roughness: 0.31 });
  const groove = new THREE.MeshStandardMaterial({ color: 0x713b32, metalness: 0.12, roughness: 0.55 });

  function addCylinder(a, b, radiusA, radiusB, material, segments = 18, z = 0) {
    const start = px(a[0], a[1]), end = px(b[0], b[1]);
    const delta = end.clone().sub(start);
    const length = delta.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusB, radiusA, length, segments, 1, false), material);
    mesh.position.copy(start.add(end).multiplyScalar(0.5));
    mesh.position.z = z;
    mesh.rotation.z = Math.atan2(delta.y, delta.x) - Math.PI / 2;
    scene.add(mesh);
    return mesh;
  }

  function addSphere(x, y, sx, sy, sz, material, z = 0) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), material);
    mesh.position.copy(px(x, y)); mesh.position.z = z;
    mesh.scale.set(sx, sy, sz); scene.add(mesh); return mesh;
  }

  function addDisk(x, y, radius, depth, material, z = 0) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.94, depth, 24, 1), material);
    mesh.position.copy(px(x, y)); mesh.position.z = z;
    mesh.rotation.x = Math.PI / 2;
    scene.add(mesh); return mesh;
  }

  // Handle: tapered, rubberized grip with raised longitudinal ribs.
  addCylinder([91, 52], [148, 100], 12.7, 14.2, grip, 22, 0.5);
  addCylinder([89, 51], [97, 58], 12.4, 12.8, darkSteel, 20, 0.45);
  addCylinder([143, 96], [151, 103], 14.4, 13.0, darkSteel, 20, 0.6);
  addCylinder([94, 56], [143, 97], 1.2, 1.1, gripLight, 10, 13.5);
  addCylinder([100, 61], [142, 96], 1.0, 0.85, groove, 10, 13.5);
  addCylinder([95, 59], [137, 94], 0.72, 0.68, groove, 10, 13.7);

  // Main burner tube, collar bands and a bright beveled nozzle.
  addCylinder([49, 67], [88, 34], 5.9, 6.4, metal, 20, 2.2);
  addCylinder([55, 62], [83, 38], 6.45, 6.15, brightSteel, 20, 2.9);
  addCylinder([58, 60], [63, 56], 7.0, 6.7, darkSteel, 20, 3.5);
  addCylinder([61, 57], [64, 54], 6.0, 6.0, brass, 20, 4.2);
  addCylinder([66, 52], [68, 50], 6.1, 5.7, metal, 20, 3.2);
  addCylinder([81, 40], [84, 37], 7.2, 7.4, darkSteel, 20, 3.3);
  addCylinder([84, 37], [87, 34], 7.8, 7.1, brass, 20, 3.8);
  addDisk(49, 67, 7.0, 3.0, brass, 6.3);
  addDisk(49, 67, 5.25, 3.2, darkSteel, 8.1);
  addDisk(49, 67, 3.1, 3.3, black, 9.9);
  addDisk(49, 67, 1.2, 3.4, brass, 11.0);

  // Trigger, pivot, gas valve and knurled adjustment wheel.
  addCylinder([82, 63], [91, 73], 2.1, 2.2, black, 12, 2.7);
  addCylinder([91, 73], [98, 81], 1.7, 1.1, brightSteel, 12, 3.6);
  addSphere(91, 73, 3.1, 3.1, 2.2, brass, 5.2);
  addCylinder([89, 48], [98, 43], 3.3, 3.0, darkSteel, 16, 5.0);
  addDisk(98, 43, 4.0, 2.4, brass, 7.5);
  addDisk(98, 43, 2.0, 2.5, black, 9.0);
  addCylinder([95, 42], [101, 39], 1.1, 1.1, brightSteel, 10, 10.0);
  addSphere(101, 39, 2.0, 2.0, 1.7, brass, 11.0);

  // A restrained raised grip seam catches the light and gives the handle depth.
  addCylinder([109, 65], [135, 87], 0.8, 0.8, gripLight, 10, 14.3);
  addCylinder([112, 70], [133, 88], 0.65, 0.65, groove, 10, 14.4);

  // Blue flame geometry sits exactly at the existing cursor-alignment point.
  const flameRoot = new THREE.Group();
  flameRoot.position.copy(px(27, 87));
  scene.add(flameRoot);
  function flameShape(points) {
    const shape = new THREE.Shape();
    const point = ([x, y]) => [x - 27, 87 - y];
    const first = point(points[0]); shape.moveTo(first[0], first[1]);
    for (let i = 1; i < points.length; i++) {
      const item = points[i];
      if (item.curve) {
        const c = point(item.curve), p = point(item.to);
        shape.quadraticCurveTo(c[0], c[1], p[0], p[1]);
      } else {
        const p = point(item); shape.lineTo(p[0], p[1]);
      }
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape, 8);
  }
  const outerFlame = new THREE.Mesh(flameShape([
    [47, 63], { curve: [38, 83], to: [11, 111] },
    { curve: [20, 89], to: [42, 66] }
  ]), new THREE.MeshBasicMaterial({ color: 0x278eff, transparent: true, opacity: 0.88, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  outerFlame.position.z = 1.5; flameRoot.add(outerFlame);
  const innerFlame = new THREE.Mesh(flameShape([
    [47, 64], { curve: [37, 81], to: [22, 97] },
    { curve: [31, 78], to: [45, 65] }
  ]), new THREE.MeshBasicMaterial({ color: 0x9af1ff, transparent: true, opacity: 0.94, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  innerFlame.position.z = 2.0; flameRoot.add(innerFlame);
  const core = new THREE.Mesh(new THREE.CircleGeometry(2.2, 12), new THREE.MeshBasicMaterial({ color: 0xd8ffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  core.position.copy(px(45, 65)); core.position.sub(flameRoot.position); core.position.z = 2.2; flameRoot.add(core);
  flameRoot.visible = false;

  const disposeMaterials = [metal, brightSteel, darkSteel, brass, black, grip, gripLight, groove, outerFlame.material, innerFlame.material, core.material];
  let burning = false, raf = 0, lastDraw = 0, disposed = false;

  function draw(now = 0) {
    if (disposed) return;
    if (burning && !reducedMotion?.matches && now - lastDraw < 32) {
      raf = requestAnimationFrame(draw);
      return;
    }
    lastDraw = now;
    if (burning) {
      const t = now * 0.012;
      const flicker = 1 + Math.sin(t) * 0.055 + Math.sin(t * 2.13) * 0.025;
      flameRoot.scale.set(1, flicker, 1);
      outerFlame.material.opacity = 0.78 + 0.13 * (0.5 + 0.5 * Math.sin(t * 1.7));
      innerFlame.material.opacity = 0.78 + 0.17 * (0.5 + 0.5 * Math.sin(t * 1.2 + 1));
    } else {
      flameRoot.scale.set(1, 1, 1);
    }
    renderer.render(scene, camera);
    if (burning && !reducedMotion?.matches) raf = requestAnimationFrame(draw);
    else raf = 0;
  }

  function setBurning(value) {
    if (disposed) return;
    burning = Boolean(value);
    flameRoot.visible = burning;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    draw(performance.now());
  }

  function cleanup(fallback = true) {
    if (disposed) return;
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    flameRoot.visible = false;
    scene.traverse((obj) => { if (obj.isMesh) obj.geometry.dispose(); });
    disposeMaterials.forEach((material) => material.dispose());
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas.remove();
    if (fallback) svg.style.removeProperty('display');
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    cleanup(true);
    if (instance?.canvas === canvas) instance = null;
  }, { once: true });
  const visibilityHandler = () => {
    if (!document.hidden && burning && !raf) draw(performance.now());
  };
  document.addEventListener('visibilitychange', visibilityHandler);

  try {
    renderer.render(scene, camera);
    svg.style.display = 'none';
  } catch (_) {
    document.removeEventListener('visibilitychange', visibilityHandler);
    cleanup(true);
    return null;
  }

  return {
    canvas,
    setBurning,
    destroy() {
      document.removeEventListener('visibilitychange', visibilityHandler);
      cleanup(true);
    }
  };
}

function init() {
  if (instance) return instance;
  const stage = document.querySelector('.stage');
  const flame = document.querySelector('.flame');
  if (!stage || !flame) return null;
  const renderer = makeTorch(stage, flame);
  if (!renderer) return null; // O SVG original continua como fallback.

  const sync = () => renderer.setBurning(stage.classList.contains('is-burning'));
  const observer = new MutationObserver(sync);
  observer.observe(stage, { attributes: true, attributeFilter: ['class'] });
  instance = {
    canvas: renderer.canvas,
    setBurning: renderer.setBurning,
    destroy() { observer.disconnect(); renderer.destroy(); instance = null; }
  };
  sync();
  return instance;
}

const api = {
  init,
  setBurning(value) {
    if (!instance) init();
    instance?.setBurning(Boolean(value));
  },
  destroy() { instance?.destroy(); },
  get available() { return Boolean(instance); }
};
window[API_NAME] = api;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
