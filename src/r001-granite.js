import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';

const app = document.querySelector('#app');
const status = document.querySelector('#status');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb6bdba);
scene.fog = new THREE.FogExp2(0xb6bdba, 0.012);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 180);
camera.position.set(10.5, 5.1, 12.5);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.2, 1.15, -0.35);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 1.0;
controls.maxDistance = 55;
controls.maxPolarAngle = Math.PI * 0.495;

let rngState = 19521014;
function rand() {
  rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
  return rngState / 4294967296;
}
function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const h = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz);
  const x00 = THREE.MathUtils.lerp(h(0,0,0), h(1,0,0), sx);
  const x10 = THREE.MathUtils.lerp(h(0,1,0), h(1,1,0), sx);
  const x01 = THREE.MathUtils.lerp(h(0,0,1), h(1,0,1), sx);
  const x11 = THREE.MathUtils.lerp(h(0,1,1), h(1,1,1), sx);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(x00, x10, sy), THREE.MathUtils.lerp(x01, x11, sy), sz);
}
function fbm3(x, y, z) {
  let value = 0, amp = 0.52, freq = 1;
  for (let i = 0; i < 4; i += 1) {
    value += (noise3(x * freq, y * freq, z * freq) - 0.5) * amp;
    amp *= 0.48; freq *= 2.04;
  }
  return value;
}

const loader = new THREE.TextureLoader();
function texture(path, srgb = false) {
  const t = loader.load(path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const graniteAlbedo = texture('./public/materials/granite_albedo.jpg', true);
const graniteRough = texture('./public/materials/granite_roughness.png');
const graniteHeight = texture('./public/materials/granite_height.png');
graniteAlbedo.repeat.set(1.65, 1.65);
graniteRough.repeat.copy(graniteAlbedo.repeat);
graniteHeight.repeat.copy(graniteAlbedo.repeat);
const soilAlbedo = texture('./public/materials/soil_albedo.jpg', true);
const soilRough = texture('./public/materials/soil_roughness.png');
soilAlbedo.repeat.set(7, 7); soilRough.repeat.copy(soilAlbedo.repeat);

const graniteMaterial = new THREE.MeshStandardMaterial({
  map: graniteAlbedo,
  roughnessMap: graniteRough,
  bumpMap: graniteHeight,
  bumpScale: 0.045,
  color: 0xc1bbb0,
  roughness: 0.93,
  metalness: 0,
  flatShading: true,
});
const freshFaceMaterial = graniteMaterial.clone();
freshFaceMaterial.color.set(0xd0cbc1);
freshFaceMaterial.roughness = 0.87;
const soilMaterial = new THREE.MeshStandardMaterial({
  map: soilAlbedo,
  roughnessMap: soilRough,
  color: 0x756b57,
  roughness: 1,
  metalness: 0,
});

const world = new THREE.Group();
const rockGroup = new THREE.Group();
const groundGroup = new THREE.Group();
const jointGroup = new THREE.Group();
world.add(groundGroup, rockGroup, jointGroup);
scene.add(world);

function groundHeight(x, z) {
  const base = -0.035 * z + 0.012 * x;
  const micro = fbm3(x * 0.23 + 4, 0.1, z * 0.23 - 2) * 0.13;
  const buried = -0.14 * Math.exp(-((x * x) / 18 + ((z + 0.4) ** 2) / 10));
  return base + micro + buried;
}
const groundGeo = new THREE.PlaneGeometry(16, 14, 120, 105);
groundGeo.rotateX(-Math.PI / 2);
const gpos = groundGeo.attributes.position;
for (let i = 0; i < gpos.count; i += 1) {
  const x = gpos.getX(i), z = gpos.getZ(i);
  gpos.setY(i, groundHeight(x, z));
}
groundGeo.computeVertexNormals();
const ground = new THREE.Mesh(groundGeo, soilMaterial);
ground.receiveShadow = true;
groundGroup.add(ground);

function makeJointedBlock(width, height, depth, seed, bevel = 0.11) {
  const geo = new THREE.BoxGeometry(width, height, depth, 7, 6, 7);
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const v = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const halfY = height * 0.5;
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    normal.fromBufferAttribute(n, i);
    const macro = fbm3(v.x * 0.62 + seed, v.y * 0.62 - seed, v.z * 0.62 + seed * 0.3);
    const micro = fbm3(v.x * 2.4 - seed, v.y * 2.4 + seed, v.z * 2.4) * 0.26;
    const edgeWeight = 0.4 + 0.6 * Math.min(1, Math.abs(v.y) / Math.max(0.01, halfY));
    const displacement = (macro * 0.16 + micro * 0.055) * Math.min(width, height, depth) * edgeWeight;
    v.addScaledVector(normal, displacement);
    // Slightly weather horizontal edges while retaining jointed, slab-like mass.
    const topness = Math.abs(v.y) / Math.max(0.01, halfY);
    if (topness > 0.72) {
      v.x *= 1 - bevel * (topness - 0.72);
      v.z *= 1 - bevel * (topness - 0.72);
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  return geo;
}

function addBlock(spec) {
  const mesh = new THREE.Mesh(
    makeJointedBlock(spec.w, spec.h, spec.d, spec.seed, spec.bevel ?? 0.12),
    spec.fresh ? freshFaceMaterial.clone() : graniteMaterial.clone(),
  );
  mesh.position.set(spec.x, groundHeight(spec.x, spec.z) + spec.h * 0.43 + (spec.bury ?? 0), spec.z);
  mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.material.color.offsetHSL(0, (rand() - 0.5) * 0.025, (rand() - 0.5) * 0.06);
  rockGroup.add(mesh);
  return mesh;
}

// A single Korean-style granite outcrop: joint-controlled, horizontally bedded masses,
// embedded in soil rather than isolated spherical rocks.
const blocks = [
  { x:-0.65,z:-0.65,w:4.7,h:1.45,d:3.1,ry:-0.18,rz:-0.055,seed:11,bury:-0.18 },
  { x: 0.25,z:-0.55,w:3.55,h:1.65,d:2.7,ry: 0.10,rz: 0.035,seed:17,bury: 0.48,fresh:true },
  { x:-1.55,z:-0.25,w:2.25,h:1.28,d:2.1,ry:-0.34,rz:-0.08,seed:23,bury: 1.03 },
  { x: 1.65,z:-0.12,w:2.1,h:1.10,d:2.05,ry: 0.31,rz: 0.06,seed:29,bury: 0.78 },
  { x:-0.10,z: 0.35,w:2.75,h:0.82,d:1.7,ry:-0.06,rz:-0.02,seed:37,bury: 1.50 },
  { x: 0.78,z:-1.70,w:2.15,h:0.90,d:1.55,ry: 0.46,rz: 0.10,seed:43,bury: 0.10 },
];
blocks.forEach(addBlock);

// Deep joint shadows: deliberately sparse and aligned with the rock structure.
const jointMat = new THREE.MeshStandardMaterial({ color: 0x3c3934, roughness: 1, metalness: 0 });
function addJoint(x,y,z,w,h,d,ry=0,rz=0) {
  const j = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), jointMat);
  j.position.set(x,y,z); j.rotation.set(0,ry,rz); j.castShadow = false; j.receiveShadow = true;
  jointGroup.add(j);
}
addJoint(-0.34, 1.36, 0.15, 0.075, 1.55, 2.25, -0.20, 0.04);
addJoint( 0.98, 1.08,-0.22, 0.065, 1.18, 1.85,  0.28,-0.03);
addJoint(-1.18, 1.92,-0.08, 1.75, 0.055, 1.55, -0.22, 0.03);

// A few transition fragments, intentionally limited so the main outcrop remains readable.
for (let i = 0; i < 13; i += 1) {
  const side = i < 7 ? -1 : 1;
  const x = side * (2.5 + rand() * 2.4);
  const z = -0.1 + (rand() - 0.5) * 4.7;
  const s = 0.18 + rand() * 0.42;
  addBlock({ x, z, w:s*(1.15+rand()), h:s*(0.55+rand()*0.55), d:s*(0.9+rand()*0.7), ry:rand()*Math.PI, rz:(rand()-.5)*.28, seed:80+i, bury:-s*.18, bevel:.18 });
}

const grid = new THREE.GridHelper(16, 16, 0x385047, 0x6f7772);
grid.position.y = 0.025; grid.visible = false; world.add(grid);

const hemi = new THREE.HemisphereLight(0xe5ece9, 0x4a443b, 1.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.55);
sun.position.set(-8, 12, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0002;
scene.add(sun);

function updateLighting() {
  const angle = THREE.MathUtils.degToRad(+document.querySelector('#sunAngle').value);
  const cloud = +document.querySelector('#cloud').value / 100;
  sun.position.set(Math.sin(angle) * 15, 8 + Math.cos(angle) * 8, 8);
  sun.intensity = THREE.MathUtils.lerp(3.2, 1.15, cloud);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 1.75, cloud);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.03, 0.92, cloud);
}
const views = {
  close: [new THREE.Vector3(8.4, 4.4, 8.7), new THREE.Vector3(0.0, 1.25, -0.35)],
  low: [new THREE.Vector3(6.6, 2.1, 9.2), new THREE.Vector3(-0.2, 1.2, -0.4)],
  side: [new THREE.Vector3(-9.3, 3.9, 2.2), new THREE.Vector3(0.0, 1.25, -0.25)],
  drone: [new THREE.Vector3(12, 15, 14), new THREE.Vector3(0, 0.7, -0.2)],
};
function setView(name) {
  document.querySelectorAll('.buttons button[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  camera.position.copy(views[name][0]); controls.target.copy(views[name][1]); controls.update();
}

document.querySelector('#showGround').onchange = e => groundGroup.visible = e.target.checked;
document.querySelector('#showRock').onchange = e => rockGroup.visible = e.target.checked;
document.querySelector('#showJoints').onchange = e => jointGroup.visible = e.target.checked;
document.querySelector('#showGrid').onchange = e => grid.visible = e.target.checked;
for (const id of ['sunAngle','cloud']) {
  document.querySelector('#'+id).oninput = e => {
    document.querySelector('#'+id+'Val').textContent = e.target.value + (id === 'sunAngle' ? '°' : '%');
    updateLighting();
  };
}
document.querySelectorAll('button[data-view]').forEach(button => button.onclick = () => setView(button.dataset.view));
document.querySelector('#reset').onclick = () => setView('close');
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});

updateLighting();
setView('close');
status.textContent = 'R-001 ready — one jointed granite outcrop, no grass or scree distractions.';
setTimeout(() => status.style.opacity = '.82', 1600);
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
