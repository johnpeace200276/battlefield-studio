import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';

const ASSET_ROOT = './public/assets/r001/';
const GLTF_URL = ASSET_ROOT + 'coast_land_rocks_04_1k.gltf';
const app = document.querySelector('#app');
const status = document.querySelector('#status');
const metrics = document.querySelector('#metrics');
const catalogEl = document.querySelector('#catalog');
let catalogRecord = null;
let loadStartedAt = performance.now();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfc5c2);
scene.fog = new THREE.FogExp2(0xbfc5c2, 0.006);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.05, 250);
camera.position.set(10.8, 4.0, 12.4);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
app.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.22, -0.2);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 1.2;
controls.maxDistance = 70;
controls.maxPolarAngle = Math.PI * 0.485;

const placementRoot = new THREE.Group();
scene.add(placementRoot);
const world = new THREE.Group();
placementRoot.add(world);
const scanGroup = new THREE.Group();
const substrateGroup = new THREE.Group();
world.add(substrateGroup, scanGroup);

function terrainHeight(x, z) {
  return -0.012 * z + 0.004 * x + Math.sin(x * 0.30) * Math.cos(z * 0.27) * 0.018;
}

// A dark mineral-soil substrate sits immediately beneath the photogrammetry shell.
// It prevents the sky/background from showing through unavoidable scan holes.
const substrateGeo = new THREE.PlaneGeometry(18, 18, 96, 96);
substrateGeo.rotateX(-Math.PI / 2);
const sp = substrateGeo.attributes.position;
for (let i = 0; i < sp.count; i++) sp.setY(i, terrainHeight(sp.getX(i), sp.getZ(i)) - 0.075);
substrateGeo.computeVertexNormals();
const substrateTex = new THREE.TextureLoader().load('./public/materials/soil_albedo.jpg');
substrateTex.colorSpace = THREE.SRGBColorSpace;
substrateTex.wrapS = substrateTex.wrapT = THREE.RepeatWrapping;
substrateTex.repeat.set(7, 7);
const substrateRough = new THREE.TextureLoader().load('./public/materials/soil_roughness.png');
substrateRough.wrapS = substrateRough.wrapT = THREE.RepeatWrapping;
substrateRough.repeat.copy(substrateTex.repeat);
const substrate = new THREE.Mesh(substrateGeo, new THREE.MeshStandardMaterial({
  map: substrateTex,
  roughnessMap: substrateRough,
  color: 0x4f493d,
  roughness: 1,
  metalness: 0,
}));
substrate.receiveShadow = true;
substrateGroup.add(substrate);

const grid = new THREE.GridHelper(16, 16, 0x304940, 0x77817c);
grid.position.y = 0.015;
grid.visible = false;
world.add(grid);

const hemi = new THREE.HemisphereLight(0xeaf0ed, 0x443e36, 1.45);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d7, 2.0);
sun.position.set(-10, 14, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -12;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 55;
sun.shadow.bias = -0.00012;
scene.add(sun);

function componentArray(componentType, buffer, byteOffset, count) {
  switch (componentType) {
    case 5126: return new Float32Array(buffer, byteOffset, count);
    case 5125: return new Uint32Array(buffer, byteOffset, count);
    case 5123: return new Uint16Array(buffer, byteOffset, count);
    default: throw new Error(`Unsupported glTF component type: ${componentType}`);
  }
}
function itemSize(type) {
  return ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 })[type];
}

let scan = null;
let scanMaterial = null;
let originalMaps = null;

async function loadScan() {
  status.textContent = 'Loading 552,864 scanned vertices…';
  const gltf = await fetch(GLTF_URL).then(r => {
    if (!r.ok) throw new Error(`glTF HTTP ${r.status}`);
    return r.json();
  });
  const binary = await fetch(ASSET_ROOT + gltf.buffers[0].uri).then(r => {
    if (!r.ok) throw new Error(`binary HTTP ${r.status}`);
    return r.arrayBuffer();
  });
  const primitive = gltf.meshes[0].primitives[0];
  const geometry = new THREE.BufferGeometry();
  function attributeFromAccessor(accessorIndex) {
    const accessor = gltf.accessors[accessorIndex];
    const view = gltf.bufferViews[accessor.bufferView];
    const size = itemSize(accessor.type);
    const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const array = componentArray(accessor.componentType, binary, offset, accessor.count * size);
    return new THREE.BufferAttribute(array, size, accessor.normalized || false);
  }
  geometry.setAttribute('position', attributeFromAccessor(primitive.attributes.POSITION));
  geometry.setAttribute('normal', attributeFromAccessor(primitive.attributes.NORMAL));
  geometry.setAttribute('uv', attributeFromAccessor(primitive.attributes.TEXCOORD_0));
  geometry.setAttribute('uv1', geometry.getAttribute('uv'));
  geometry.setIndex(attributeFromAccessor(primitive.indices));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const loader = new THREE.TextureLoader();
  const materialSpec = gltf.materials[primitive.material];
  const imageUri = index => ASSET_ROOT + gltf.images[gltf.textures[index].source].uri;
  const albedo = loader.load(imageUri(materialSpec.pbrMetallicRoughness.baseColorTexture.index));
  albedo.colorSpace = THREE.SRGBColorSpace;
  const normal = loader.load(imageUri(materialSpec.normalTexture.index));
  const arm = loader.load(imageUri(materialSpec.pbrMetallicRoughness.metallicRoughnessTexture.index));
  originalMaps = { albedo, normal, arm };

  scanMaterial = new THREE.MeshStandardMaterial({
    map: albedo,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: arm,
    aoMap: arm,
    aoMapIntensity: 0.55,
    roughness: 1,
    metalness: 0,
    // FrontSide is intentional: DoubleSide exposed the hollow underside of the scan.
    side: THREE.FrontSide,
  });

  scan = new THREE.Mesh(geometry, scanMaterial);
  scan.name = 'G-001 Coast Land Rocks 04 — scanned rocky ground';
  scan.castShadow = true;
  scan.receiveShadow = true;
  scan.rotation.y = THREE.MathUtils.degToRad(-8);

  const box = geometry.boundingBox.clone();
  const width = box.max.x - box.min.x;
  const height = box.max.y - box.min.y;
  const depth = box.max.z - box.min.z;
  scan.position.y = terrainHeight(0, 0) - box.min.y - 0.018;
  scanGroup.add(scan);

  metrics.innerHTML = `Classification: <b>rocky ground scan</b><br>` +
    `Authored size: <b>${width.toFixed(2)} × ${height.toFixed(2)} × ${depth.toFixed(2)} m</b><br>` +
    `Vertices: <b>${geometry.getAttribute('position').count.toLocaleString()}</b><br>` +
    `Triangles: <b>${(geometry.index.count / 3).toLocaleString()}</b>`;
  const loadMs = performance.now() - loadStartedAt;
  status.textContent = 'G-001 loaded into Asset Library v0.2 — technology reference only.';
  metrics.innerHTML += `<br>Load time: <b>${loadMs.toFixed(0)} ms</b>`;
  setMaterialMode('dry');
}

function setMaterialMode(mode) {
  if (!scanMaterial || !originalMaps) return;
  document.querySelectorAll('button[data-material]').forEach(b => b.classList.toggle('active', b.dataset.material === mode));
  scanMaterial.map = originalMaps.albedo;
  scanMaterial.normalMap = originalMaps.normal;
  scanMaterial.roughnessMap = originalMaps.arm;
  scanMaterial.aoMap = originalMaps.arm;
  scanMaterial.color.setHex(0xffffff);
  scanMaterial.wireframe = false;
  if (mode === 'source') {
    scanMaterial.normalScale.set(0.82, 0.82);
    scanMaterial.aoMapIntensity = 0.72;
    scanMaterial.roughness = 1;
    renderer.toneMappingExposure = 1.02;
  } else if (mode === 'dry') {
    scanMaterial.normalScale.set(0.42, 0.42);
    scanMaterial.aoMapIntensity = 0.48;
    scanMaterial.roughness = 1;
    scanMaterial.color.setRGB(0.88, 0.84, 0.76);
    renderer.toneMappingExposure = 0.92;
  } else if (mode === 'clay') {
    scanMaterial.map = null;
    scanMaterial.normalMap = null;
    scanMaterial.roughnessMap = null;
    scanMaterial.aoMap = null;
    scanMaterial.color.setHex(0x7d7465);
    scanMaterial.roughness = 1;
    renderer.toneMappingExposure = 1.0;
  }
  scanMaterial.needsUpdate = true;
}

loadCatalog().catch(error => { catalogEl.textContent = `Catalog load failed: ${error.message}`; });

async function loadCatalog() {
  const data = await fetch('./public/assets/catalog/assets.json').then(r => {
    if (!r.ok) throw new Error(`catalog HTTP ${r.status}`);
    return r.json();
  });
  catalogRecord = data.assets.find(asset => asset.id === 'G-001');
  if (!catalogRecord) throw new Error('G-001 missing from catalog');
  catalogEl.innerHTML = `<b>${catalogRecord.id}: ${catalogRecord.name}</b><br>` +
    `Category: ${catalogRecord.category} / ${catalogRecord.subtype}<br>` +
    `Source: ${catalogRecord.source} · ${catalogRecord.license}<br>` +
    `Status: <span class="pass">${catalogRecord.status}</span><br>` +
    `Triangle Hill: <span class="reject">${catalogRecord.triangleHillSuitability}</span><br>` +
    `<span class="reject">${catalogRecord.rejectionReason}</span>`;
}

function updatePlacement() {
  const slope = +document.querySelector('#slope').value;
  const aspect = +document.querySelector('#aspect').value;
  placementRoot.rotation.order = 'YXZ';
  placementRoot.rotation.y = THREE.MathUtils.degToRad(aspect);
  placementRoot.rotation.x = THREE.MathUtils.degToRad(slope);
  document.querySelector('#slopeVal').textContent = slope + '°';
  document.querySelector('#aspectVal').textContent = aspect + '°';
}

const reviewIds = ['reviewTechnical', 'reviewPerformance', 'reviewGeological', 'reviewHistorical'];
function saveReview() {
  const review = Object.fromEntries(reviewIds.map(id => [id.replace('review','').toLowerCase(), document.querySelector('#' + id).checked]));
  localStorage.setItem('triangleHill.G001.review', JSON.stringify(review));
  return review;
}
function loadReview() {
  const saved = JSON.parse(localStorage.getItem('triangleHill.G001.review') || '{}');
  reviewIds.forEach(id => {
    const key = id.replace('review','').toLowerCase();
    if (key in saved) document.querySelector('#' + id).checked = !!saved[key];
    document.querySelector('#' + id).onchange = saveReview;
  });
}
function exportReview() {
  const review = saveReview();
  const payload = {
    assetId: 'G-001',
    timestamp: new Date().toISOString(),
    review,
    decision: review.technical && review.performance && review.geological && review.historical ? 'approved' : 'not-approved',
    catalog: catalogRecord
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'G-001-review.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

loadScan().catch(error => {
  console.error(error);
  status.textContent = `Asset load failed: ${error.message}`;
  status.style.background = '#6d2020dd';
});

const views = {
  overview: [new THREE.Vector3(10.8, 4.0, 12.4), new THREE.Vector3(0, 0.25, -0.2)],
  eye: [new THREE.Vector3(7.4, 1.65, 8.2), new THREE.Vector3(0, 0.30, -0.5)],
  detail: [new THREE.Vector3(3.8, 1.25, 4.1), new THREE.Vector3(0.2, 0.24, -0.3)],
  drone: [new THREE.Vector3(12, 15, 14), new THREE.Vector3(0, 0, -0.2)],
  top: [new THREE.Vector3(0.01, 19, 0.01), new THREE.Vector3(0, 0, 0)],
};
function setView(name) {
  document.querySelectorAll('button[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  camera.position.copy(views[name][0]);
  controls.target.copy(views[name][1]);
  controls.update();
}
function updateLighting() {
  const angle = THREE.MathUtils.degToRad(+document.querySelector('#sunAngle').value);
  const cloud = +document.querySelector('#cloud').value / 100;
  sun.position.set(Math.sin(angle) * 17, 9 + Math.cos(angle) * 8, 8);
  sun.intensity = THREE.MathUtils.lerp(2.8, 0.95, cloud);
  hemi.intensity = THREE.MathUtils.lerp(0.95, 1.75, cloud);
}

document.querySelector('#showSubstrate').onchange = e => substrateGroup.visible = e.target.checked;
document.querySelector('#showScan').onchange = e => scanGroup.visible = e.target.checked;
document.querySelector('#showGrid').onchange = e => grid.visible = e.target.checked;
document.querySelectorAll('button[data-material]').forEach(button => button.onclick = () => setMaterialMode(button.dataset.material));
for (const id of ['slope', 'aspect']) document.querySelector('#' + id).oninput = updatePlacement;
document.querySelector('#exportReview').onclick = exportReview;
document.querySelector('#resetReview').onclick = () => { localStorage.removeItem('triangleHill.G001.review'); reviewIds.forEach(id => document.querySelector('#' + id).checked = id === 'reviewTechnical'); };
loadReview();
for (const id of ['sunAngle', 'cloud']) {
  document.querySelector('#' + id).oninput = e => {
    document.querySelector('#' + id + 'Val').textContent = e.target.value + (id === 'sunAngle' ? '°' : '%');
    updateLighting();
  };
}
document.querySelectorAll('button[data-view]').forEach(button => button.onclick = () => setView(button.dataset.view));
document.querySelector('#reset').onclick = () => setView('overview');
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

updatePlacement();
updateLighting();
setView('overview');
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
