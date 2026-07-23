import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';

const app = document.querySelector('#app');
const status = document.querySelector('#status');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb7bebd);
scene.fog = new THREE.FogExp2(0xb7bebd, 0.014);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.05, 250);
camera.position.set(15, 8.5, 17);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.35, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 2;
controls.maxDistance = 75;
controls.maxPolarAngle = Math.PI * 0.49;

let seed = 19521014;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, ux), THREE.MathUtils.lerp(c, d, ux), uz);
}
function fbm(x, z) {
  let value = 0, amplitude = 0.5, frequency = 1;
  for (let i = 0; i < 5; i += 1) {
    value += (smoothNoise(x * frequency, z * frequency) - 0.5) * amplitude;
    frequency *= 2.03;
    amplitude *= 0.49;
  }
  return value;
}
function groundHeight(x, z) {
  const broad = 0.095 * (-z) + 0.018 * x;
  const erosion = -0.23 * Math.exp(-Math.pow((x + 2.2) / 2.2, 2)) * Math.exp(-Math.pow((z - 1.0) / 5.6, 2));
  const micro = fbm(x * 0.18, z * 0.18) * 0.38 + fbm(x * 0.56 + 8, z * 0.56 - 3) * 0.08;
  return broad + erosion + micro;
}

const world = new THREE.Group();
scene.add(world);
const terrainGroup = new THREE.Group();
const outcropGroup = new THREE.Group();
const boulderGroup = new THREE.Group();
const screeGroup = new THREE.Group();
const grassGroup = new THREE.Group();
world.add(terrainGroup, outcropGroup, boulderGroup, screeGroup, grassGroup);

const tex = new THREE.TextureLoader();
function loadTexture(path, colorSpace = null) {
  const t = tex.load(path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (colorSpace) t.colorSpace = colorSpace;
  return t;
}
const soilMap = loadTexture('./public/materials/soil_albedo.jpg', THREE.SRGBColorSpace);
const soilRough = loadTexture('./public/materials/soil_roughness.png');
soilMap.repeat.set(5.2, 5.2); soilRough.repeat.copy(soilMap.repeat);
const graniteMap = loadTexture('./public/materials/granite_albedo.jpg', THREE.SRGBColorSpace);
const graniteRough = loadTexture('./public/materials/granite_roughness.png');
graniteMap.repeat.set(1.25, 1.25); graniteRough.repeat.copy(graniteMap.repeat);

const groundGeometry = new THREE.PlaneGeometry(20, 20, 150, 150);
groundGeometry.rotateX(-Math.PI / 2);
const gp = groundGeometry.attributes.position;
const groundColors = new Float32Array(gp.count * 3);
const soilColor = new THREE.Color(0x6c6047), grassColor = new THREE.Color(0x827c4e), dampColor = new THREE.Color(0x4f5140);
for (let i = 0; i < gp.count; i += 1) {
  const x = gp.getX(i), z = gp.getZ(i), y = groundHeight(x, z);
  gp.setY(i, y);
  const n = fbm(x * .22 + 31, z * .22 - 11);
  const c = soilColor.clone().lerp(grassColor, THREE.MathUtils.clamp(.34 + n * .72, .08, .72));
  if (x < -1.1 && x > -3.8) c.lerp(dampColor, .18);
  groundColors[i * 3] = c.r; groundColors[i * 3 + 1] = c.g; groundColors[i * 3 + 2] = c.b;
}
groundGeometry.setAttribute('color', new THREE.BufferAttribute(groundColors, 3));
groundGeometry.computeVertexNormals();
const groundMaterial = new THREE.MeshStandardMaterial({ map: soilMap, roughnessMap: soilRough, vertexColors: true, roughness: 1, metalness: 0 });
const groundMesh = new THREE.Mesh(groundGeometry, groundMaterial);
groundMesh.receiveShadow = true;
terrainGroup.add(groundMesh);

function fracturedRockGeometry(radius, detail, fractureSeed) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const p = geometry.attributes.position;
  const v = new THREE.Vector3();
  const planes = [
    new THREE.Vector3(.82, .23, .53).normalize(),
    new THREE.Vector3(-.38, .88, .27).normalize(),
    new THREE.Vector3(.21, .42, -.88).normalize(),
  ];
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const nx = fbm(v.x * 1.9 + fractureSeed, v.z * 1.9 - fractureSeed) * .20;
    const angular = Math.sin(Math.atan2(v.z, v.x) * 5 + fractureSeed) * .045;
    v.multiplyScalar(1 + nx + angular);
    v.y *= .78;
    for (let k = 0; k < planes.length; k += 1) {
      const d = v.dot(planes[k]);
      const limit = radius * (0.52 + k * .08);
      if (d > limit) v.addScaledVector(planes[k], -(d - limit) * .62);
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  geometry.deleteAttribute('normal');
  geometry.computeVertexNormals();
  return geometry;
}
const rockMaterial = new THREE.MeshStandardMaterial({
  map: graniteMap, roughnessMap: graniteRough, color: 0xb7b1a2,
  roughness: .94, metalness: 0, flatShading: true
});

function placeRock({ x, z, sx, sy, sz, ry = 0, rz = 0, seedValue = 1, group = outcropGroup }) {
  const mesh = new THREE.Mesh(fracturedRockGeometry(1, 2, seedValue), rockMaterial.clone());
  mesh.position.set(x, groundHeight(x, z) + sy * .38, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.set((random() - .5) * .12, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.material.color.offsetHSL((random() - .5) * .01, (random() - .5) * .03, (random() - .5) * .08);
  group.add(mesh);
  return mesh;
}

// One readable outcrop family, deliberately clustered instead of scattered everywhere.
placeRock({ x: 2.1, z: -1.7, sx: 3.9, sy: 2.7, sz: 2.4, ry: -.42, rz: -.08, seedValue: 11 });
placeRock({ x: 4.6, z: -1.25, sx: 2.7, sy: 1.85, sz: 1.75, ry: .38, rz: .06, seedValue: 19 });
placeRock({ x: 1.0, z: -3.25, sx: 2.25, sy: 1.45, sz: 1.7, ry: .75, rz: -.09, seedValue: 27 });
placeRock({ x: 3.65, z: -3.4, sx: 2.05, sy: 1.25, sz: 1.55, ry: -.18, rz: .12, seedValue: 34 });

// Partially buried boulders form a transition between bedrock and loose talus.
for (let i = 0; i < 16; i += 1) {
  const angle = random() * Math.PI * 2;
  const radius = 3.0 + random() * 3.8;
  const x = 2.8 + Math.cos(angle) * radius;
  const z = -1.9 + Math.sin(angle) * radius * .68;
  if (Math.abs(x) > 9 || Math.abs(z) > 9) continue;
  const size = .28 + random() * .72;
  placeRock({ x, z, sx: size * (1.0 + random() * .55), sy: size * (.55 + random() * .45), sz: size * (.9 + random() * .55), ry: random() * Math.PI, rz: (random() - .5) * .35, seedValue: 50 + i, group: boulderGroup });
}

// Scree occupies a compact apron below the outcrop; size decreases downslope.
const screeGeo = fracturedRockGeometry(1, 0, 91);
const screeMat = rockMaterial.clone(); screeMat.color.set(0x918a7b); screeMat.flatShading = true;
const screeCount = 560;
const scree = new THREE.InstancedMesh(screeGeo, screeMat, screeCount);
scree.castShadow = true; scree.receiveShadow = true;
const dummy = new THREE.Object3D();
for (let i = 0; i < screeCount; i += 1) {
  const depth = Math.pow(random(), .72);
  const spread = 1.1 + depth * 4.2;
  const x = 2.8 + (random() - .5) * spread * 1.55;
  const z = .05 + depth * 5.8 + (random() - .5) * spread * .35;
  const size = THREE.MathUtils.lerp(.18, .045, depth) * (.65 + random() * .85);
  dummy.position.set(x, groundHeight(x, z) + size * .35, z);
  dummy.rotation.set(random() * .8, random() * Math.PI, random() * .8);
  dummy.scale.set(size * (1.0 + random() * .9), size * (.45 + random() * .6), size * (.8 + random() * .75));
  dummy.updateMatrix(); scree.setMatrixAt(i, dummy.matrix);
}
scree.instanceMatrix.needsUpdate = true;
screeGroup.add(scree);

// Sparse late-autumn grass cards; intentionally absent on the exposed rock and dense scree core.
const bladeGeo = new THREE.PlaneGeometry(.055, .42, 1, 2);
bladeGeo.translate(0, .21, 0);
const bladeMat = new THREE.MeshStandardMaterial({ color: 0x857c3e, roughness: 1, side: THREE.DoubleSide, alphaTest: .1 });
const grassCount = 1900;
const grass = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
grass.castShadow = false; grass.receiveShadow = true;
let grassPlaced = 0;
for (let attempts = 0; attempts < 10000 && grassPlaced < grassCount; attempts += 1) {
  const x = (random() - .5) * 19.2, z = (random() - .5) * 19.2;
  const dx = x - 2.8, dz = z + 1.9;
  const rockDistance = Math.sqrt(dx * dx + dz * dz);
  const inScree = z > -.2 && z < 6.4 && Math.abs(x - 2.8) < 1.2 + (z + .2) * .38;
  if (rockDistance < 4.2 || inScree || random() < .27) continue;
  const h = .22 + random() * .42;
  dummy.position.set(x, groundHeight(x, z) + .015, z);
  dummy.rotation.set(0, random() * Math.PI, (random() - .5) * .12);
  dummy.scale.set(.75 + random() * .85, h / .42, 1);
  dummy.updateMatrix(); grass.setMatrixAt(grassPlaced, dummy.matrix); grassPlaced += 1;
}
grass.count = grassPlaced;
grass.instanceMatrix.needsUpdate = true;
grassGroup.add(grass);

const grid = new THREE.GridHelper(20, 20, 0x39483f, 0x69736c);
grid.position.y = 0.03; grid.visible = false; world.add(grid);

const hemisphere = new THREE.HemisphereLight(0xe8efed, 0x4b453b, 1.55);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight(0xfff3d6, 2.25);
sun.position.set(-11, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
sun.shadow.bias = -0.00015;
scene.add(sun);

function updateLighting() {
  const angle = THREE.MathUtils.degToRad(+document.querySelector('#sunAngle').value);
  const cloud = +document.querySelector('#cloud').value / 100;
  sun.position.set(Math.sin(angle) * 21, 13 + Math.cos(angle) * 8, 12);
  sun.intensity = THREE.MathUtils.lerp(3.1, 1.05, cloud);
  hemisphere.intensity = THREE.MathUtils.lerp(.95, 1.9, cloud);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, .96, cloud);
}
function setCamera(position, target) {
  camera.position.copy(position); controls.target.copy(target); controls.update();
}
const views = {
  ground: [new THREE.Vector3(15, 6.2, 17), new THREE.Vector3(1.8, 1.15, -1.2)],
  drone: [new THREE.Vector3(22, 30, 25), new THREE.Vector3(1.5, 0, 0)],
  close: [new THREE.Vector3(8.2, 4.0, 5.1), new THREE.Vector3(2.8, 1.45, -1.8)],
  top: [new THREE.Vector3(.01, 36, .01), new THREE.Vector3(0, 0, 0)],
};
function activateView(name) {
  document.querySelectorAll('.buttons button').forEach(button => button.classList.remove('active'));
  const id = { ground: 'groundView', drone: 'droneView', close: 'closeView', top: 'topView' }[name];
  document.querySelector('#' + id)?.classList.add('active');
  setCamera(...views[name]);
}

document.querySelector('#showTerrain').onchange = e => terrainGroup.visible = e.target.checked;
document.querySelector('#showOutcrop').onchange = e => outcropGroup.visible = e.target.checked;
document.querySelector('#showBoulders').onchange = e => boulderGroup.visible = e.target.checked;
document.querySelector('#showScree').onchange = e => screeGroup.visible = e.target.checked;
document.querySelector('#showGrass').onchange = e => grassGroup.visible = e.target.checked;
document.querySelector('#showGrid').onchange = e => grid.visible = e.target.checked;
for (const id of ['sunAngle', 'cloud']) document.querySelector('#' + id).oninput = e => {
  document.querySelector('#' + id + 'Val').textContent = e.target.value + (id === 'sunAngle' ? '°' : '%'); updateLighting();
};
document.querySelector('#groundView').onclick = () => activateView('ground');
document.querySelector('#droneView').onclick = () => activateView('drone');
document.querySelector('#closeView').onclick = () => activateView('close');
document.querySelector('#topView').onclick = () => activateView('top');
document.querySelector('#reset').onclick = () => activateView('ground');

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
updateLighting();
status.textContent = `RP-1 ready — ${grassPlaced.toLocaleString()} grass blades, 560 scree stones, one controlled outcrop family.`;
setTimeout(() => status.style.opacity = '.82', 1800);
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
