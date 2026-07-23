import * as THREE from '../../vendor/three/three.module.js';

/** One-click, deterministic naturalization of the protected canonical terrain. */
export class NaturalTerrainGenerator {
  constructor({ terrain, surfaces, status }) {
    this.terrain = terrain;
    this.surfaces = surfaces;
    this.status = status;
    this.seed = 19521014;
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  noise(x, z, scale = 120, seed = 0) {
    return this.terrain.valueNoise(x / scale, z / scale, 701 + seed);
  }

  applyTerrainColoring() {
    const { terrain } = this;
    const positions = terrain.geometry.attributes.position;
    let colors = terrain.geometry.getAttribute('color');
    if (!colors || colors.count !== positions.count) {
      colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
      terrain.geometry.setAttribute('color', colors);
    }

    const granite = new THREE.Color(0x77766f);
    const scree = new THREE.Color(0x706b60);
    const earth = new THREE.Color(0x665c48);
    const grass = new THREE.Color(0x77734b);
    const leafLitter = new THREE.Color(0x5d513e);
    const out = new THREE.Color();
    const min = terrain.meta.elevationMinMeters;
    const max = terrain.meta.elevationMaxMeters;

    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const elevation = terrain.displayHeights[i];
      const e = THREE.MathUtils.clamp((elevation - min) / Math.max(1, max - min), 0, 1);
      const slope = terrain.slopeDegreesAtWorld(x, z, 7);
      const aspect = terrain.aspectDegreesAtWorld(x, z, 7);
      const n = this.noise(x, z, 150, 3) * 0.5 + this.noise(x, z, 42, 7) * 0.22;
      const rocky = THREE.MathUtils.smoothstep(slope + n * 12 + e * 9, 27, 49);
      const screeAmount = THREE.MathUtils.smoothstep(slope + n * 8, 17, 35) * (1 - rocky);
      const northMoist = Math.max(0, Math.cos(THREE.MathUtils.degToRad(aspect))) * (1 - rocky);
      const grassAmount = THREE.MathUtils.clamp((1 - slope / 38) * (0.55 + n * 0.35), 0, 1);

      out.copy(earth).lerp(grass, grassAmount * 0.72);
      out.lerp(leafLitter, northMoist * 0.33);
      out.lerp(scree, screeAmount * 0.72);
      out.lerp(granite, rocky * 0.93);
      out.offsetHSL(n * 0.015, n * 0.02, n * 0.035);
      colors.setXYZ(i, out.r, out.g, out.b);
    }
    colors.needsUpdate = true;
    terrain.material.vertexColors = true;
    terrain.material.color.set(0xffffff);
    terrain.material.roughness = 0.96;
    terrain.material.needsUpdate = true;
  }

  candidate(type, x, z) {
    const t = this.terrain;
    const elevation = t.elevationAtWorld(x, z);
    const slope = t.slopeDegreesAtWorld(x, z, 8);
    const aspect = t.aspectDegreesAtWorld(x, z, 8);
    const n = this.noise(x, z, 110, 13);
    const sheltered = Math.max(0, Math.cos(THREE.MathUtils.degToRad(aspect))) * 0.55 + 0.45;
    if (type === 'trees') return slope > 5 && slope < 34 && elevation < 575 && this.random() < (0.32 + sheltered * 0.28 + n * 0.12);
    if (type === 'shrubs') return slope < 43 && this.random() < (0.48 + sheltered * 0.18);
    if (type === 'grass') return slope < 31 && this.random() < (0.58 - Math.max(0, n) * 0.15);
    if (type === 'rocks') return slope > 20 && this.random() < THREE.MathUtils.clamp((slope - 14) / 42 + Math.max(0, n) * 0.25, 0.16, 0.9);
    return false;
  }

  scatter(type, count, scaleMin, scaleMax) {
    const t = this.terrain;
    let placed = 0;
    const maxAttempts = count * 20;
    for (let attempt = 0; attempt < maxAttempts && placed < count; attempt += 1) {
      const x = (this.random() - 0.5) * t.meta.worldWidthMeters * 0.985;
      const z = (this.random() - 0.5) * t.meta.worldDepthMeters * 0.985;
      if (!this.candidate(type, x, z)) continue;
      this.surfaces.add(type, t.mapPixelFromWorld(x, z), {
        scale: THREE.MathUtils.lerp(scaleMin, scaleMax, this.random()),
        rotation: this.random() * Math.PI * 2,
        lift: type === 'rocks' ? 0.08 : 0.25,
      });
      placed += 1;
    }
    return placed;
  }

  generate({ clearExisting = true } = {}) {
    this.seed = 19521014;
    this.status.textContent = 'THRE: naturalizing the complete battlefield…';
    this.applyTerrainColoring();
    if (clearExisting) for (const type of ['trees', 'shrubs', 'grass', 'rocks']) this.surfaces.clear(type);
    const counts = {
      rocks: this.scatter('rocks', 520, 0.45, 2.25),
      trees: this.scatter('trees', 260, 0.65, 1.7),
      shrubs: this.scatter('shrubs', 360, 0.45, 1.35),
      grass: this.scatter('grass', 480, 0.35, 1.15),
    };
    this.status.textContent = `Natural terrain generated: ${Object.values(counts).reduce((a,b)=>a+b,0)} objects across the full battlefield.`;
    return counts;
  }
}
