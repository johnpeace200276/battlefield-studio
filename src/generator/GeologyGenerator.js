import * as THREE from '../../vendor/three/three.module.js';

/**
 * THRE 2.0 geology-first naturalization.
 * Adds a non-destructive geological object layer above the protected terrain.
 */
export class GeologyGenerator {
  constructor({ scene, terrain, status }) {
    this.scene = scene;
    this.terrain = terrain;
    this.status = status;
    this.root = new THREE.Group();
    this.root.name = 'THRE X5.0 generated geology';
    scene.add(this.root);
    this.seed = 19521014;
    this.dummy = new THREE.Object3D();
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  noise(x, z, scale, seed) {
    return this.terrain.valueNoise(x / scale, z / scale, seed);
  }

  clear() {
    while (this.root.children.length) {
      const object = this.root.children.pop();
      object.geometry?.dispose?.();
      if (Array.isArray(object.material)) object.material.forEach(m => m.dispose?.());
      else object.material?.dispose?.();
    }
  }

  terrainNormal(x, z, sample = 5) {
    const t = this.terrain;
    const hL = t.terrainY(t.elevationAtWorld(x - sample, z));
    const hR = t.terrainY(t.elevationAtWorld(x + sample, z));
    const hD = t.terrainY(t.elevationAtWorld(x, z - sample));
    const hU = t.terrainY(t.elevationAtWorld(x, z + sample));
    return new THREE.Vector3(hL - hR, sample * 2, hD - hU).normalize();
  }

  point(x, z, lift = 0) {
    return new THREE.Vector3(x, this.terrain.terrainY(this.terrain.elevationAtWorld(x, z)) + lift, z);
  }

  makeRockGeometry(radius = 1, detail = 1, seed = 1) {
    const g = new THREE.IcosahedronGeometry(radius, Math.min(detail + 1, 2));
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p, i);
      const n1 = this.terrain.valueNoise(v.x * 2.17 + seed, v.z * 2.41 + v.y, seed);
      const n2 = this.terrain.valueNoise(v.y * 4.1, v.x * 3.7 - v.z, seed + 71);
      const angular = Math.sin(Math.atan2(v.z, v.x) * (3 + seed % 4) + seed) * 0.08;
      v.multiplyScalar(1 + n1 * 0.24 + n2 * 0.10 + angular);
      // Geological compression and several broad fracture planes create slabs,
      // shoulders and chipped faces instead of rounded black blobs.
      v.y *= 0.78 + ((seed % 5) * 0.035);
      const cutA = v.x * 0.72 + v.z * 0.38;
      const cutB = -v.x * 0.31 + v.y * 0.81 + v.z * 0.22;
      if (cutA > 0.48) v.addScaledVector(new THREE.Vector3(-.72,-.12,-.38), (cutA-.48)*0.34);
      if (cutB > 0.56) v.addScaledVector(new THREE.Vector3(.31,-.81,-.22), (cutB-.56)*0.22);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    p.needsUpdate = true;
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    return g;
  }

  makePineCrownGeometry(seed = 1) {
    const g = new THREE.ConeGeometry(1, 1, 11, 5, true);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i=0;i<p.count;i+=1) {
      v.fromBufferAttribute(p,i);
      const y01 = v.y + 0.5;
      const angle = Math.atan2(v.z,v.x);
      const ragged = 0.80 + 0.16*Math.sin(angle*5.0+seed) + 0.09*Math.sin(angle*9.0-seed*0.7);
      const tier = 0.86 + 0.16*Math.sin(y01*18.0 + seed);
      v.x *= ragged*tier; v.z *= ragged*tier;
      v.y += 0.035*Math.sin(angle*7.0+seed);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    p.needsUpdate=true; g.computeVertexNormals();
    return g;
  }

  createMesh(name, geometry, material, transforms, castShadow = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    transforms.forEach((tr, i) => {
      this.dummy.position.copy(tr.position);
      this.dummy.quaternion.copy(tr.quaternion);
      this.dummy.scale.copy(tr.scale);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
      if (tr.color) mesh.setColorAt(i, tr.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.root.add(mesh);
    return mesh;
  }

  sampleCandidates(target, predicate, maker, maxAttempts = target * 35) {
    const out = [];
    const t = this.terrain;
    for (let attempt = 0; attempt < maxAttempts && out.length < target; attempt += 1) {
      const x = (this.random() - 0.5) * t.meta.worldWidthMeters * 0.98;
      const z = (this.random() - 0.5) * t.meta.worldDepthMeters * 0.98;
      const slope = t.slopeDegreesAtWorld(x, z, 7);
      const elevation = t.elevationAtWorld(x, z);
      const rough = this.noise(x, z, 54, 313) * 0.5 + this.noise(x, z, 19, 919) * 0.5;
      if (!predicate({ x, z, slope, elevation, rough })) continue;
      out.push(maker({ x, z, slope, elevation, rough }));
    }
    return out;
  }

  rockTransform({ x, z, slope, rough }, kind) {
    const normal = this.terrainNormal(x, z, kind === 'scree' ? 2 : 6);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(normal, this.random() * Math.PI * 2));
    let sx; let sy; let sz; let lift;
    if (kind === 'outcrop') {
      sx = 9 + this.random() * 24; sy = 2.8 + this.random() * 9.0; sz = 7 + this.random() * 20; lift = 0.35;
    } else if (kind === 'slab') {
      sx = 4 + this.random() * 10; sy = 0.9 + this.random() * 3.0; sz = 3 + this.random() * 9; lift = 0.16;
    } else if (kind === 'scree') {
      sx = 0.35 + this.random() * 1.25; sy = 0.18 + this.random() * 0.60; sz = 0.30 + this.random() * 1.10; lift = 0.05;
    } else {
      sx = 1.2 + this.random() * 4.8; sy = 0.8 + this.random() * 3.2; sz = 1.0 + this.random() * 4.2; lift = 0.10;
    }
    const tone = THREE.MathUtils.clamp(0.48 + rough * 0.09 + this.random() * 0.08, 0.38, 0.62);
    return {
      position: this.point(x, z, lift), quaternion: q, scale: new THREE.Vector3(sx, sy, sz),
      color: new THREE.Color().setHSL(0.10, 0.045, tone),
    };
  }

  applyGeologicalColoring() {
    const t = this.terrain;
    const positions = t.geometry.attributes.position;
    let colors = t.geometry.getAttribute('color');
    if (!colors || colors.count !== positions.count) {
      colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
      t.geometry.setAttribute('color', colors);
    }
    const rock = new THREE.Color(0x66645d), scree = new THREE.Color(0x716b5e), soil = new THREE.Color(0x5a503d);
    const grass = new THREE.Color(0x716e45), damp = new THREE.Color(0x45493b), out = new THREE.Color();
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i), z = positions.getZ(i);
      const slope = t.slopeDegreesAtWorld(x, z, 6);
      const aspect = t.aspectDegreesAtWorld(x, z, 7);
      const ridge = Math.abs(this.noise(x, z, 120, 41));
      const fine = this.noise(x, z, 23, 67);
      const exposed = THREE.MathUtils.smoothstep(slope + ridge * 14 + fine * 5, 25, 47);
      const loose = THREE.MathUtils.smoothstep(slope + fine * 7, 16, 34) * (1 - exposed);
      const north = Math.max(0, Math.cos(THREE.MathUtils.degToRad(aspect)));
      const grassiness = THREE.MathUtils.clamp(1 - slope / 34, 0, 1) * (0.58 + fine * 0.16);
      out.copy(soil).lerp(grass, grassiness).lerp(damp, north * 0.18).lerp(scree, loose * 0.78).lerp(rock, exposed * 0.94);
      out.offsetHSL(fine * 0.008, fine * 0.012, fine * 0.025);
      colors.setXYZ(i, out.r, out.g, out.b);
    }
    colors.needsUpdate = true;
    t.material.vertexColors = true;
    t.material.color.set(0xffffff);
    t.material.roughness = 0.98;
    t.material.needsUpdate = true;
  }

  generate() {
    this.seed = 19521014;
    this.clear();
    this.status.textContent = 'THRE X5.0: generating geological geometry…';
    // Geological Reconstruction 0002: strong, visible geological zoning.
    // This changes only render colors; canonical elevation samples are untouched.
    this.applyGeologicalColoring();

    const graniteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0, flatShading: true, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -0.35, polygonOffsetUnits: -0.35 });
    const screeMat = graniteMat.clone();
    screeMat.roughness = 1;

    const outcrops = this.sampleCandidates(460,
      d => d.slope > 29 && (d.rough > -0.15 || d.slope > 39) && this.random() < Math.min(0.92, (d.slope - 22) / 25),
      d => this.rockTransform(d, 'outcrop'));
    const slabs = this.sampleCandidates(1100,
      d => d.slope > 19 && d.slope < 47 && this.random() < 0.55 + Math.max(0, d.rough) * 0.25,
      d => this.rockTransform(d, 'slab'));
    const boulders = this.sampleCandidates(3200,
      d => d.slope > 10 && this.random() < THREE.MathUtils.clamp((d.slope - 5) / 38 + 0.18, 0.16, 0.8),
      d => this.rockTransform(d, 'boulder'));
    const scree = this.sampleCandidates(9000,
      d => d.slope > 17 && d.slope < 43 && this.random() < 0.72,
      d => this.rockTransform(d, 'scree'), 300000);

    this.createMesh('Granite outcrops', this.makeRockGeometry(1, 1, 17), graniteMat, outcrops);
    this.createMesh('Broken granite slabs', this.makeRockGeometry(1, 0, 29), graniteMat.clone(), slabs);
    this.createMesh('Granite boulders', this.makeRockGeometry(1, 1, 43), graniteMat.clone(), boulders);
    this.createMesh('Scree and talus', this.makeRockGeometry(1, 0, 71), screeMat, scree, false);

    const counts = { outcrops: outcrops.length, slabs: slabs.length, boulders: boulders.length, scree: scree.length };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    this.status.textContent = `Geological Reconstruction 0002 complete: ${total.toLocaleString()} visible rock, slab, boulder and scree instances. Canonical DEM preserved.`;
    return counts;
  }
}
