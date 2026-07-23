import * as THREE from '../../vendor/three/three.module.js';

/**
 * Canonical terrain manager for the Triangle Hill reconstruction.
 *
 * Non-destructive rule:
 * - masterHeights is loaded once and never modified.
 * - displayHeights is rebuilt from masterHeights whenever visual detail changes.
 */
export class TerrainManager {
  constructor(scene) {
    if (!scene) throw new Error('TerrainManager requires a THREE.Scene.');

    this.scene = scene;
    this.meta = null;
    this.mesh = null;
    this.geometry = null;
    this.masterHeights = null;
    this.displayHeights = null;
    this.detailField = null;
    this.detailStrength = 0;
    this.verticalScale = 1.3;
    this.geomorphologyTexture = null;

    this.textureLibrary = this.createTextureLibrary();
    this.material = this.createRealismMaterial();
  }


  createDetailNormalTexture(size = 256) {
    const data = new Uint8Array(size * size * 4);
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const broad = this.fbm(x / 34, y / 34, 4, 2.03, 0.52, 1409);
        const fracture = 1 - Math.abs(this.fbm(x / 11, y / 11, 3, 2.17, 0.50, 1877));
        const grain = this.fbm(x / 3.7, y / 3.7, 2, 2.23, 0.46, 1999);
        height[y * size + x] = broad * 0.52 + fracture * 0.34 + grain * 0.14;
      }
    }
    const strength = 2.8;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const xm = (x - 1 + size) % size, xp = (x + 1) % size;
        const ym = (y - 1 + size) % size, yp = (y + 1) % size;
        const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
        const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
        const n = new THREE.Vector3(-dx, -dy, 1).normalize();
        const i = (y * size + x) * 4;
        data[i] = Math.round((n.x * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
        data[i + 3] = 255;
      }
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(72, 72);
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  createRoughnessTexture(size = 256) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const n = this.fbm(x / 19, y / 19, 4, 2.07, 0.52, 2203);
        const r = THREE.MathUtils.clamp(0.82 + n * 0.12, 0.68, 1);
        const v = Math.round(r * 255);
        const i = (y * size + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
      }
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(48, 48);
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  createTextureLibrary() {
    const loader = new THREE.TextureLoader();
    const names = ['soil', 'dry_grass', 'granite', 'scree', 'shelter'];
    const library = {};

    for (const name of names) {
      const albedo = loader.load(`./public/materials/${name}_albedo.jpg`);
      const height = loader.load(`./public/materials/${name}_height.png`);
      const roughness = loader.load(`./public/materials/${name}_roughness.png`);
      for (const texture of [albedo, height, roughness]) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = 8;
      }
      // Custom shader sampling uses the stored texture values directly.
      albedo.colorSpace = THREE.NoColorSpace;
      height.colorSpace = THREE.NoColorSpace;
      roughness.colorSpace = THREE.NoColorSpace;
      library[name] = { albedo, height, roughness };
    }
    return library;
  }

  createRealismMaterial() {
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0,
      side: THREE.FrontSide,
      flatShading: false,
      vertexColors: false,
      dithering: true,
    });

    const lib = this.textureLibrary;
    material.onBeforeCompile = (shader) => {
      const bind = (prefix, set) => {
        shader.uniforms[`${prefix}Albedo`] = { value: set.albedo };
        shader.uniforms[`${prefix}Height`] = { value: set.height };
        shader.uniforms[`${prefix}Rough`] = { value: set.roughness };
      };
      bind('soil', lib.soil);
      bind('grass', lib.dry_grass);
      bind('granite', lib.granite);
      bind('scree', lib.scree);
      bind('shelter', lib.shelter);
      shader.uniforms.geomorphologyMap = { value: this.geomorphologyTexture };
      shader.uniforms.terrainWorldSize = { value: new THREE.Vector2(this.meta.worldWidthMeters, this.meta.worldDepthMeters) };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvTerrainWorldPos = worldPosition.xyz;\nvTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;
uniform sampler2D geomorphologyMap;
uniform vec2 terrainWorldSize;
uniform sampler2D soilAlbedo; uniform sampler2D soilHeight; uniform sampler2D soilRough;
uniform sampler2D grassAlbedo; uniform sampler2D grassHeight; uniform sampler2D grassRough;
uniform sampler2D graniteAlbedo; uniform sampler2D graniteHeight; uniform sampler2D graniteRough;
uniform sampler2D screeAlbedo; uniform sampler2D screeHeight; uniform sampler2D screeRough;
uniform sampler2D shelterAlbedo; uniform sampler2D shelterHeight; uniform sampler2D shelterRough;

float thHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float thNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(thHash(i),thHash(i+vec2(1,0)),f.x),mix(thHash(i+vec2(0,1)),thHash(i+vec2(1,1)),f.x),f.y);}
float thFbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*thNoise(p);p=p*2.03+17.13;a*=.5;}return v;}
float thRidged(vec2 p){return 1.0-abs(thFbm(p)*2.0-1.0);}
vec3 thWeights(vec3 n){vec3 w=pow(abs(n),vec3(5.0));return w/(w.x+w.y+w.z+0.0001);}
vec3 thTriColor(sampler2D t, vec3 p, vec3 n, float scale){vec3 w=thWeights(n);vec3 x=texture2D(t,p.yz*scale).rgb;vec3 y=texture2D(t,p.xz*scale).rgb;vec3 z=texture2D(t,p.xy*scale).rgb;return x*w.x+y*w.y+z*w.z;}
float thTriScalar(sampler2D t, vec3 p, vec3 n, float scale){vec3 w=thWeights(n);float x=texture2D(t,p.yz*scale).r;float y=texture2D(t,p.xz*scale).r;float z=texture2D(t,p.xy*scale).r;return x*w.x+y*w.y+z*w.z;}
`)
        .replace('#include <color_fragment>', `
          vec3 wp=vTerrainWorldPos;
          vec3 wn=normalize(vTerrainWorldNormal);
          float slope=1.0-clamp(wn.y,0.0,1.0);
          float elevation=clamp(wp.y/520.0,0.0,1.0);
          float north=clamp((-wn.z)*.5+.5,0.0,1.0);
          float macro=thFbm(wp.xz/610.0);
          float geology=thFbm(wp.xz/170.0+vec2(19.0,61.0));
          float fracture=thRidged(vec2((wp.x+wp.z)/58.0,(wp.z-wp.x)/91.0));
          vec2 gmUv=vec2(wp.x/terrainWorldSize.x+.5,wp.z/terrainWorldSize.y+.5);
          // X4.1: geomorphology is an invisible decision field, never a visible overlay.
          // Average nearby samples and break boundaries with world-space noise so DEM cells cannot imprint on color.
          vec2 gmTexel=vec2(1.0/512.0);
          vec4 gm=(texture2D(geomorphologyMap,gmUv)*4.0
            +texture2D(geomorphologyMap,gmUv+vec2(gmTexel.x,0.0))
            +texture2D(geomorphologyMap,gmUv-vec2(gmTexel.x,0.0))
            +texture2D(geomorphologyMap,gmUv+vec2(0.0,gmTexel.y))
            +texture2D(geomorphologyMap,gmUv-vec2(0.0,gmTexel.y)))/8.0;
          float decisionNoise=thFbm(wp.xz/95.0+vec2(31.7,9.4));
          float ridge=smoothstep(.18,.72,gm.r+decisionNoise*.10-.05);
          float drainage=smoothstep(.20,.78,gm.g+decisionNoise*.07-.04);
          float convexCliff=smoothstep(.24,.76,gm.b+decisionNoise*.09-.05);
          float deposition=smoothstep(.18,.74,gm.a+decisionNoise*.08-.04);

          // Analysis only biases material probability; slope, aspect and texture height remain visually dominant.
          float rock=clamp(smoothstep(.20,.48,slope)*.58+convexCliff*.24+ridge*.12+fracture*.14,0.0,1.0);
          float cliff=clamp(smoothstep(.36,.66,slope)*.72+convexCliff*.22,0.0,1.0);
          float screeMask=clamp(smoothstep(.11,.27,slope)*(1.0-smoothstep(.43,.61,slope))*.48+deposition*.25+geology*.10,0.0,1.0);
          float crest=clamp(ridge*.34+smoothstep(.68,.94,elevation)*.28+fracture*.10,0.0,1.0);
          float grassMask=(1.0-smoothstep(.14,.37,slope))*(.44+north*.28)*(1.0-crest*.40)*(1.0-drainage*.12);
          float shelterMask=drainage*.30*(1.0-rock)*(.54+north*.30);

          // World-space triplanar texture scales: broad top material plus finer rock breakup.
          vec3 soilC=thTriColor(soilAlbedo,wp,wn,.065);
          vec3 grassC=thTriColor(grassAlbedo,wp,wn,.075);
          vec3 rockC=thTriColor(graniteAlbedo,wp,wn,.052);
          vec3 screeC=thTriColor(screeAlbedo,wp,wn,.080);
          vec3 shelterC=thTriColor(shelterAlbedo,wp,wn,.070);
          float soilH=thTriScalar(soilHeight,wp,wn,.065);
          float grassH=thTriScalar(grassHeight,wp,wn,.075);
          float rockH=thTriScalar(graniteHeight,wp,wn,.052);
          float screeH=thTriScalar(screeHeight,wp,wn,.080);

          // Height-assisted transitions prevent uniform airbrushed blends.
          float grassBlend=clamp(grassMask+(grassH-soilH)*.24,0.0,.88);
          float screeBlend=clamp(screeMask+(screeH-soilH)*.22,0.0,.82);
          float rockBlend=clamp(rock+(rockH-soilH)*.20,0.0,.94);
          float shelterBlend=clamp(shelterMask*.76,0.0,.70);

          vec3 terrainColor=soilC;
          terrainColor=mix(terrainColor,grassC,grassBlend);
          terrainColor=mix(terrainColor,shelterC,shelterBlend);
          terrainColor=mix(terrainColor,screeC,screeBlend*(1.0-rockBlend*.40));
          terrainColor=mix(terrainColor,rockC,rockBlend);

          // Cold shaded granite, warm exposed granite, and bleached crest weathering.
          terrainColor*=mix(vec3(1.06,.99,.86),vec3(.82,.91,.96),rockBlend*north*.62);
          terrainColor=mix(terrainColor,terrainColor*vec3(1.16,1.12,1.05),crest*.30);
          terrainColor*=.88+(macro-.5)*.16;
          terrainColor=clamp(terrainColor,vec3(.035),vec3(.66));
          diffuseColor.rgb*=terrainColor;
        `)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = roughness;
          vec3 wpR=vTerrainWorldPos; vec3 wnR=normalize(vTerrainWorldNormal);
          float slopeR=1.0-clamp(wnR.y,0.0,1.0);
          vec2 gmUvR=vec2(wpR.x/terrainWorldSize.x+.5,wpR.z/terrainWorldSize.y+.5);
          vec2 gmTexelR=vec2(1.0/512.0);
          vec4 gmR=(texture2D(geomorphologyMap,gmUvR)*4.0+texture2D(geomorphologyMap,gmUvR+vec2(gmTexelR.x,0.0))+texture2D(geomorphologyMap,gmUvR-vec2(gmTexelR.x,0.0))+texture2D(geomorphologyMap,gmUvR+vec2(0.0,gmTexelR.y))+texture2D(geomorphologyMap,gmUvR-vec2(0.0,gmTexelR.y)))/8.0;
          float fractureR=thRidged(vec2((wpR.x+wpR.z)/58.0,(wpR.z-wpR.x)/91.0));
          float rockR=clamp(smoothstep(.20,.48,slopeR)*.58+gmR.b*.24+gmR.r*.12+fractureR*.14,0.0,1.0);
          float screeR=clamp(smoothstep(.11,.27,slopeR)*(1.0-smoothstep(.43,.61,slopeR))*.48+gmR.a*.25,0.0,1.0);
          float rSoil=thTriScalar(soilRough,wpR,wnR,.065);
          float rGrass=thTriScalar(grassRough,wpR,wnR,.075);
          float rRock=thTriScalar(graniteRough,wpR,wnR,.052);
          float rScree=thTriScalar(screeRough,wpR,wnR,.080);
          roughnessFactor=mix(rSoil,rGrass,(1.0-smoothstep(.10,.34,slopeR))*.55);
          roughnessFactor=mix(roughnessFactor,rScree,screeR*.65);
          roughnessFactor=mix(roughnessFactor,rRock,rockR*.88);
          roughnessFactor=clamp(roughnessFactor,.58,1.0);
        `);
    };

    material.customProgramCacheKey = () => 'triangle-hill-x41-invisible-geomorphology-v1';
    return material;
  }

  applyBaseTerrainColors() {
    if (!this.geometry || !this.meta) return;

    const positions = this.geometry.attributes.position;
    let colors = this.geometry.getAttribute('color');
    if (!colors || colors.count !== positions.count) {
      colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
      this.geometry.setAttribute('color', colors);
    }

    const valley = new THREE.Color(0x4d4b35);
    const soil = new THREE.Color(0x66553a);
    const dryGrass = new THREE.Color(0x777047);
    const weathered = new THREE.Color(0x776b4f);
    const graniteWarm = new THREE.Color(0x77736a);
    const graniteCold = new THREE.Color(0x626762);
    const scree = new THREE.Color(0x817969);
    const result = new THREE.Color();

    const minE = Number(this.meta.elevationMinMeters);
    const maxE = Number(this.meta.elevationMaxMeters);
    const range = Math.max(1, maxE - minE);

    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const elevation = this.elevationAtWorld(x, z);
      const elevation01 = THREE.MathUtils.clamp((elevation - minE) / range, 0, 1);
      const slope = this.slopeDegreesAtWorld(x, z, 7);
      const aspect = this.aspectDegreesAtWorld(x, z, 7);

      const macro = this.fbm((x + 5000) / 380, (z + 5000) / 380, 5, 2.01, 0.52, 307);
      const strata = this.fbm((x + z) / 88, (z - x) / 116, 4, 2.09, 0.50, 613);
      const fracture = 1 - Math.abs(this.fbm((x + 4000) / 47, (z + 4000) / 47, 3, 2.13, 0.52, 911));
      const drainageNoise = this.fbm((x + 4000) / 155, (z + 4000) / 155, 3, 2.03, 0.54, 1217);

      const rock = THREE.MathUtils.smoothstep(slope + strata * 8 + fracture * 5, 21, 39);
      const cliff = THREE.MathUtils.smoothstep(slope + fracture * 9, 31, 48);
      const summit = THREE.MathUtils.smoothstep(elevation01, 0.60, 0.92);
      const north = Math.max(0, Math.cos(THREE.MathUtils.degToRad(aspect)));
      const sheltered = north * (1 - THREE.MathUtils.smoothstep(slope, 18, 38));
      const drainage = THREE.MathUtils.clamp((0.35 - drainageNoise) * 1.6, 0, 0.55) * (1 - rock);
      const screeMask = THREE.MathUtils.smoothstep(slope, 24, 36) * (1 - cliff) * (0.45 + fracture * 0.55);
      const grass = THREE.MathUtils.clamp((1 - slope / 34) * (0.62 + sheltered * 0.28) * (1 - summit * 0.35), 0, 1);

      result.copy(soil)
        .lerp(valley, drainage * 0.68)
        .lerp(dryGrass, grass * 0.62)
        .lerp(weathered, summit * 0.30)
        .lerp(scree, screeMask * 0.46)
        .lerp(graniteWarm, rock * 0.70)
        .lerp(graniteCold, cliff * (0.72 + north * 0.18));

      const banding = Math.sin((elevation * 0.18) + strata * 2.8) * rock * 0.018;
      const lightness = macro * 0.035 + strata * 0.022 + fracture * rock * 0.018 + banding;
      result.offsetHSL(0, 0, lightness);
      colors.setXYZ(i, result.r, result.g, result.b);
    }

    colors.needsUpdate = true;
    this.material.vertexColors = false;
    this.material.needsUpdate = true;
  }

  async load({
    metaUrl = './public/data/terrain-meta.json',
    heightUrl = './public/data/elevation-512-f32le.bin',
    verticalScale = 1.3,
    detailStrength = 0.42,
  } = {}) {
    this.verticalScale = verticalScale;

    const [metaResponse, heightResponse] = await Promise.all([
      fetch(metaUrl),
      fetch(heightUrl),
    ]);

    if (!metaResponse.ok) {
      throw new Error(`Metadata failed: ${metaResponse.status} ${metaUrl}`);
    }
    if (!heightResponse.ok) {
      throw new Error(`Elevation failed: ${heightResponse.status} ${heightUrl}`);
    }

    this.meta = await metaResponse.json();
    const loaded = new Float32Array(await heightResponse.arrayBuffer());
    const resolution = Number(this.meta.gridSize);
    const expected = resolution * resolution;

    if (!Number.isInteger(resolution) || resolution < 2 || loaded.length !== expected) {
      throw new Error(`Elevation count mismatch. Expected ${expected}; received ${loaded.length}.`);
    }

    // Protected canonical data.
    this.masterHeights = new Float32Array(loaded);

    // Rendering copy; all visual modifications happen here.
    this.displayHeights = new Float32Array(loaded);

    // Deterministic detail is generated once, then scaled instantly by the UI.
    this.detailField = this.buildNaturalDetailField();
    this.geomorphologyTexture = this.buildGeomorphologyTexture();
    this.createMesh();
    this.setNaturalDetail(detailStrength);

    return this;
  }

  buildGeomorphologyTexture() {
    const r = this.meta.gridSize;
    const count = r * r;
    const h = this.masterHeights;
    const flow = new Uint32Array(count);
    flow.fill(1);
    const downstream = new Int32Array(count);
    downstream.fill(-1);
    const indices = Array.from({ length: count }, (_, i) => i);

    const sample = (x, z) => h[Math.max(0, Math.min(r - 1, z)) * r + Math.max(0, Math.min(r - 1, x))];
    const cellX = this.meta.worldWidthMeters / (r - 1);
    const cellZ = this.meta.worldDepthMeters / (r - 1);

    for (let z = 0; z < r; z += 1) {
      for (let x = 0; x < r; x += 1) {
        const i = z * r + x;
        let lowest = h[i];
        let target = -1;
        for (let dz = -1; dz <= 1; dz += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if ((!dx && !dz) || x + dx < 0 || x + dx >= r || z + dz < 0 || z + dz >= r) continue;
            const ni = (z + dz) * r + x + dx;
            if (h[ni] < lowest) { lowest = h[ni]; target = ni; }
          }
        }
        downstream[i] = target;
      }
    }

    indices.sort((a, b) => h[b] - h[a]);
    for (const i of indices) {
      const target = downstream[i];
      if (target >= 0) flow[target] += flow[i];
    }

    let maxFlow = 1;
    for (let i = 0; i < count; i += 1) maxFlow = Math.max(maxFlow, flow[i]);
    const logMaxFlow = Math.log1p(maxFlow);
    const data = new Uint8Array(count * 4);

    const ringAverage = (x, z, radius) => {
      let sum = 0;
      let samples = 0;
      const steps = 12;
      for (let k = 0; k < steps; k += 1) {
        const angle = (k / steps) * Math.PI * 2;
        sum += sample(Math.round(x + Math.cos(angle) * radius), Math.round(z + Math.sin(angle) * radius));
        samples += 1;
      }
      return sum / samples;
    };

    for (let z = 0; z < r; z += 1) {
      for (let x = 0; x < r; x += 1) {
        const i = z * r + x;
        const center = h[i];
        const curvNear = center - ringAverage(x, z, 2);
        const curvMid = center - ringAverage(x, z, 6);
        const curvBroad = center - ringAverage(x, z, 14);
        const dx = (sample(x + 1, z) - sample(x - 1, z)) / (cellX * 2);
        const dz = (sample(x, z + 1) - sample(x, z - 1)) / (cellZ * 2);
        const slope = Math.atan(Math.hypot(dx, dz));
        const ridge = THREE.MathUtils.clamp(curvNear * 0.17 + curvMid * 0.075 + curvBroad * 0.035, 0, 1);
        const concavity = THREE.MathUtils.clamp((-curvNear) * 0.14 + (-curvMid) * 0.060 + (-curvBroad) * 0.028, 0, 1);
        const accumulation = Math.log1p(flow[i]) / logMaxFlow;
        const drainage = THREE.MathUtils.clamp(concavity * 0.64 + THREE.MathUtils.smoothstep(accumulation, 0.28, 0.76) * 0.58, 0, 1);
        const steepness = THREE.MathUtils.smoothstep(slope, THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(43));
        const convexCliff = THREE.MathUtils.clamp(steepness * 0.68 + ridge * 0.48, 0, 1);
        const deposition = THREE.MathUtils.clamp(
          THREE.MathUtils.smoothstep(slope, THREE.MathUtils.degToRad(10), THREE.MathUtils.degToRad(29))
          * (1 - THREE.MathUtils.smoothstep(slope, THREE.MathUtils.degToRad(34), THREE.MathUtils.degToRad(48)))
          * (convexCliff * 0.45 + drainage * 0.34 + accumulation * 0.34),
          0, 1,
        );
        const o = i * 4;
        data[o] = Math.round(ridge * 255);
        data[o + 1] = Math.round(drainage * 255);
        data[o + 2] = Math.round(convexCliff * 255);
        data[o + 3] = Math.round(deposition * 255);
      }
    }

    const texture = new THREE.DataTexture(data, r, r, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  createMesh() {
    this.disposeMesh();

    const r = this.meta.gridSize;
    this.geometry = new THREE.PlaneGeometry(
      this.meta.worldWidthMeters,
      this.meta.worldDepthMeters,
      r - 1,
      r - 1,
    );
    this.geometry.rotateX(-Math.PI / 2);

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'Triangle Hill protected master terrain';
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.userData.isTerrain = true;
    this.mesh.userData.nonDestructive = true;

    this.scene.add(this.mesh);
    this.updateGeometry();
  }

  terrainY(elevation) {
    return (elevation - this.meta.elevationMinMeters) * this.verticalScale;
  }

  updateGeometry() {
    if (!this.geometry || !this.displayHeights) return;

    const positions = this.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      positions.setY(i, this.terrainY(this.displayHeights[i]));
    }

    positions.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
  }

  setVerticalScale(value) {
    if (!Number.isFinite(value) || value <= 0) return;
    this.verticalScale = value;
    this.updateGeometry();
  }

  /**
   * Applies 0..1 visual detail strength without touching masterHeights.
   * At 100%, offsets are approximately +/- 7 metres, usually less in valleys.
   */
  setNaturalDetail(value) {
    if (!this.masterHeights || !this.displayHeights || !this.detailField) return;

    this.detailStrength = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);

    for (let i = 0; i < this.masterHeights.length; i += 1) {
      this.displayHeights[i] = this.masterHeights[i] + this.detailField[i] * this.detailStrength;
    }

    this.updateGeometry();
  }

  resetDisplayTerrain() {
    this.setNaturalDetail(0);
  }

  /**
   * Creates a deterministic multi-scale erosion-like field.
   * Large historical landforms remain controlled by the master DEM.
   */
  buildNaturalDetailField() {
    const r = this.meta.gridSize;
    const result = new Float32Array(r * r);
    const width = this.meta.worldWidthMeters;
    const depth = this.meta.worldDepthMeters;
    const cellX = width / (r - 1);
    const cellZ = depth / (r - 1);

    for (let z = 0; z < r; z += 1) {
      for (let x = 0; x < r; x += 1) {
        const index = z * r + x;
        const worldX = x * cellX;
        const worldZ = z * cellZ;

        // Broad weathering, medium rock shelves, and fine broken ground.
        const broad = this.fbm(worldX / 310, worldZ / 310, 4, 2.03, 0.52, 17);
        const medium = this.fbm(worldX / 95, worldZ / 95, 3, 2.11, 0.50, 43);
        const fine = this.fbm(worldX / 31, worldZ / 31, 2, 2.17, 0.46, 79);

        // Ridged component gives subtle rocky crests instead of smooth noise blobs.
        const ridgeNoise = this.fbm(worldX / 145, worldZ / 145, 3, 2.0, 0.54, 101);
        const ridges = (1 - Math.abs(ridgeNoise)) * 2 - 1;

        // Use the canonical slope only as a mask: more detail on slopes/ridges,
        // less in broad valley floors. The master elevation itself remains unchanged.
        const slope = this.masterSlopeAtGrid(x, z);
        const slopeMask = THREE.MathUtils.smoothstep(slope, 0.35, 5.0);
        const amplitude = THREE.MathUtils.lerp(2.0, 7.0, slopeMask);

        // Fade only the outermost border to avoid a visible noisy vertical skirt.
        const edge = Math.min(x, z, r - 1 - x, r - 1 - z);
        const edgeFade = THREE.MathUtils.smoothstep(edge, 0, 12);

        const combined = broad * 0.48 + medium * 0.30 + fine * 0.10 + ridges * 0.12;
        result[index] = combined * amplitude * edgeFade;
      }
    }

    return result;
  }

  masterSlopeAtGrid(x, z) {
    const r = this.meta.gridSize;
    const xm = Math.max(0, x - 1);
    const xp = Math.min(r - 1, x + 1);
    const zm = Math.max(0, z - 1);
    const zp = Math.min(r - 1, z + 1);

    const dx = this.masterHeights[z * r + xp] - this.masterHeights[z * r + xm];
    const dz = this.masterHeights[zp * r + x] - this.masterHeights[zm * r + x];

    return Math.hypot(dx, dz) * 0.5;
  }

  fbm(x, z, octaves, lacunarity, gain, seed) {
    let value = 0;
    let amplitude = 1;
    let frequency = 1;
    let normalization = 0;

    for (let octave = 0; octave < octaves; octave += 1) {
      value += this.valueNoise(x * frequency, z * frequency, seed + octave * 19) * amplitude;
      normalization += amplitude;
      amplitude *= gain;
      frequency *= lacunarity;
    }

    return normalization > 0 ? value / normalization : 0;
  }

  valueNoise(x, z, seed) {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const tx = x - x0;
    const tz = z - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);

    const n00 = this.hash2D(x0, z0, seed);
    const n10 = this.hash2D(x0 + 1, z0, seed);
    const n01 = this.hash2D(x0, z0 + 1, seed);
    const n11 = this.hash2D(x0 + 1, z0 + 1, seed);

    const a = THREE.MathUtils.lerp(n00, n10, sx);
    const b = THREE.MathUtils.lerp(n01, n11, sx);
    return THREE.MathUtils.lerp(a, b, sz);
  }

  hash2D(x, z, seed) {
    let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return (h / 4294967295) * 2 - 1;
  }

  elevationAtWorld(x, z, useMaster = false) {
    const r = this.meta.gridSize;
    const u = THREE.MathUtils.clamp(x / this.meta.worldWidthMeters + 0.5, 0, 1);
    const v = THREE.MathUtils.clamp(z / this.meta.worldDepthMeters + 0.5, 0, 1);
    const gx = u * (r - 1);
    const gz = v * (r - 1);
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const x1 = Math.min(x0 + 1, r - 1);
    const z1 = Math.min(z0 + 1, r - 1);
    const tx = gx - x0;
    const tz = gz - z0;
    const heights = useMaster ? this.masterHeights : this.displayHeights;
    const a = THREE.MathUtils.lerp(heights[z0 * r + x0], heights[z0 * r + x1], tx);
    const b = THREE.MathUtils.lerp(heights[z1 * r + x0], heights[z1 * r + x1], tx);
    return THREE.MathUtils.lerp(a, b, tz);
  }

  mapPixelFromWorld(x, z) {
    const px = (x / this.meta.worldWidthMeters + 0.5) * this.meta.sourceMapPixels[0];
    const py = (z / this.meta.worldDepthMeters + 0.5) * this.meta.sourceMapPixels[1];
    return [
      THREE.MathUtils.clamp(px, 0, this.meta.sourceMapPixels[0]),
      THREE.MathUtils.clamp(py, 0, this.meta.sourceMapPixels[1]),
    ];
  }

  aspectDegreesAtWorld(x, z, sample = 6) {
    const hL = this.elevationAtWorld(x - sample, z);
    const hR = this.elevationAtWorld(x + sample, z);
    const hD = this.elevationAtWorld(x, z - sample);
    const hU = this.elevationAtWorld(x, z + sample);
    const dzdx = (hR - hL) / (sample * 2);
    const dzdz = (hU - hD) / (sample * 2);
    // 0 = north, 90 = east, clockwise.
    return (THREE.MathUtils.radToDeg(Math.atan2(-dzdx, dzdz)) + 360) % 360;
  }

  slopeDegreesAtWorld(x, z, sample = 6) {
    const hL = this.elevationAtWorld(x - sample, z);
    const hR = this.elevationAtWorld(x + sample, z);
    const hD = this.elevationAtWorld(x, z - sample);
    const hU = this.elevationAtWorld(x, z + sample);
    const rise = Math.hypot((hR - hL) / (sample * 2), (hU - hD) / (sample * 2));
    return THREE.MathUtils.radToDeg(Math.atan(rise));
  }

  worldPointFromMapPixel(point, lift = 0) {
    const x = (point[0] / this.meta.sourceMapPixels[0] - 0.5) * this.meta.worldWidthMeters;
    const z = (point[1] / this.meta.sourceMapPixels[1] - 0.5) * this.meta.worldDepthMeters;
    const elevation = this.elevationAtWorld(x, z);
    return new THREE.Vector3(x, this.terrainY(elevation) + lift, z);
  }

  raycast(raycaster) {
    return this.mesh ? raycaster.intersectObject(this.mesh, false)[0] ?? null : null;
  }

  disposeMesh() {
    if (this.mesh) this.scene.remove(this.mesh);
    this.geometry?.dispose();
    this.mesh = null;
    this.geometry = null;
  }
}
