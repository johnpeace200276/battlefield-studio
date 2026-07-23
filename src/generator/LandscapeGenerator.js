import * as THREE from '../../vendor/three/three.module.js';
import { GeologyGenerator } from './GeologyGenerator.js';

/** THRE 3.1: ecology-zoned, geometry-first landscape generation. */
export class LandscapeGenerator extends GeologyGenerator {
  constructor(args) {
    super(args);
    this.root.name = 'THRE X1 realistic landscape';
  }

  zone(d) {
    const aspect = this.terrain.aspectDegreesAtWorld(d.x, d.z, 9);
    const north = Math.max(0, Math.cos(THREE.MathUtils.degToRad(aspect)));
    const broad = this.noise(d.x, d.z, 170, 1201);
    const patch = this.noise(d.x, d.z, 58, 2203);
    const ridge = this.noise(d.x, d.z, 95, 3307);
    const drainage = this.noise(d.x, d.z, 210, 4421) - Math.abs(this.noise(d.x, d.z, 42, 4429)) * 0.45;
    const exposed = THREE.MathUtils.clamp((d.slope - 24) / 18 + Math.max(0, ridge) * 0.45, 0, 1);
    const sheltered = THREE.MathUtils.clamp(north * 0.52 + Math.max(0, drainage) * 0.55 + (1 - d.slope / 42) * 0.22, 0, 1);
    return { north, broad, patch, ridge, drainage, exposed, sheltered };
  }

  makeTransforms(target, predicate, maker, attempts = target * 65) {
    return this.sampleCandidates(target, d => predicate(d, this.zone(d)), d => maker(d, this.zone(d)), attempts);
  }

  uprightTransform(x, z, sx, sy, sz, color, yaw = 0, lift = 0) {
    return {
      position: this.point(x, z, lift),
      quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      scale: new THREE.Vector3(sx, sy, sz),
      color: new THREE.Color(color),
    };
  }

  createTrees(target = 1700) {
    const data = this.makeTransforms(target,
      (d, z) => d.slope < 29 && d.elevation > 300 && z.sheltered > 0.43 && z.broad > -0.20 && z.patch > -0.10,
      (d, z) => ({ ...d, h: 5.5 + this.random() * 10.5, r: 1.45 + this.random() * 2.4, z }), target * 95);

    const trunks = [], crownA = [], crownB = [], crownC = [];
    for (const d of data) {
      const yaw = this.random() * Math.PI * 2;
      const lean = (this.random() - 0.5) * 0.08;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, lean * 0.45));
      const trunkColor = new THREE.Color().setHSL(0.075, 0.34, 0.24 + this.random() * 0.05);
      const needle = new THREE.Color().setHSL(0.29 + this.random() * 0.025, 0.34, 0.25 + this.random() * 0.055);
      trunks.push({ position: this.point(d.x,d.z,d.h*0.48), quaternion:q, scale:new THREE.Vector3(.20+d.h*.013,d.h,.20+d.h*.013), color:trunkColor });
      crownA.push(this.uprightTransform(d.x,d.z,d.r*1.05,d.h*.34,d.r*.92,needle,yaw,d.h*.38));
      crownB.push(this.uprightTransform(d.x,d.z,d.r*.82,d.h*.30,d.r*.76,needle.clone().offsetHSL(0,0,.025),yaw+.8,d.h*.58));
      crownC.push(this.uprightTransform(d.x,d.z,d.r*.55,d.h*.24,d.r*.52,needle.clone().offsetHSL(0,0,.045),yaw+1.6,d.h*.76));
    }
    const trunkMat = new THREE.MeshStandardMaterial({ color:0xffffff, roughness:1, vertexColors:true });
    const foliageMat = new THREE.MeshStandardMaterial({ color:0xffffff, roughness:.98, vertexColors:true, flatShading:true });
    this.createMesh('Pine trunks', new THREE.CylinderGeometry(1,1.15,1,7), trunkMat, trunks, true);
    this.createMesh('Pine lower crowns', this.makePineCrownGeometry(301), foliageMat, crownA, true);
    this.createMesh('Pine middle crowns', this.makePineCrownGeometry(509), foliageMat.clone(), crownB, true);
    this.createMesh('Pine upper crowns', this.makePineCrownGeometry(811), foliageMat.clone(), crownC, true);
    return data.length;
  }

  createShrubs(target = 5200) {
    const shrubs = this.makeTransforms(target,
      (d,z) => d.slope < 37 && z.sheltered > .28 && z.patch > -.18 && z.exposed < .76,
      (d,z) => {
        const size=.42+this.random()*1.35;
        const hue=.07+this.random()*.08;
        const tone=new THREE.Color().setHSL(hue,.28,.27+this.random()*.12);
        return this.uprightTransform(d.x,d.z,size*(.85+this.random()*.6),size*.72,size*(.85+this.random()*.6),tone,this.random()*6.28,size*.28);
      });
    const mat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,vertexColors:true,flatShading:true});
    this.createMesh('Late autumn shrub patches',this.makeRockGeometry(1,1,211),mat,shrubs,true);
    return shrubs.length;
  }

  createGrass(target = 18000) {
    const grass=this.makeTransforms(target,
      (d,z)=>d.slope<33 && z.exposed<.78 && z.patch>-.35,
      (d,z)=>{
        const s=.24+this.random()*.56;
        const c=new THREE.Color().setHSL(.105+this.random()*.045,.28,.38+this.random()*.10);
        return this.uprightTransform(d.x,d.z,s,.42+this.random()*.9,s,c,this.random()*6.28,.20);
      },target*35);
    const mat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,vertexColors:true,side:THREE.DoubleSide});
    this.createMesh('Dry grass patches',new THREE.ConeGeometry(.58,1,4),mat,grass,false);
    return grass.length;
  }

  applyEcologicalColoring() {
    const t=this.terrain, positions=t.geometry.attributes.position;
    let colors=t.geometry.getAttribute('color');
    if(!colors||colors.count!==positions.count){colors=new THREE.BufferAttribute(new Float32Array(positions.count*3),3);t.geometry.setAttribute('color',colors);}
    const bedrock=new THREE.Color(0x77756f), scree=new THREE.Color(0x837c6d), drySoil=new THREE.Color(0x6b5d47), grass=new THREE.Color(0x77704b), damp=new THREE.Color(0x4f5548), out=new THREE.Color();
    for(let i=0;i<positions.count;i+=1){
      const x=positions.getX(i),z=positions.getZ(i),slope=t.slopeDegreesAtWorld(x,z,7), elevation=t.elevationAtWorld(x,z);
      const d={x,z,slope,elevation,rough:0}, q=this.zone(d); const fine=this.noise(x,z,26,5501);
      const rockiness=THREE.MathUtils.clamp(q.exposed*.82+Math.max(0,q.ridge)*.20,0,1);
      const loose=THREE.MathUtils.clamp((slope-13)/23,0,1)*(1-rockiness*.65);
      const vegetation=THREE.MathUtils.clamp((1-slope/39)*(.48+q.sheltered*.48),0,1);
      out.copy(drySoil).lerp(grass,vegetation*.72).lerp(damp,q.sheltered*.28).lerp(scree,loose*.62).lerp(bedrock,rockiness*.88);
      out.offsetHSL(fine*.006,fine*.008,fine*.018);
      colors.setXYZ(i,out.r,out.g,out.b);
    }
    colors.needsUpdate=true;t.material.vertexColors=true;t.material.color.set(0xffffff);t.material.roughness=.99;t.material.needsUpdate=true;
  }

  generate(options = {}){
    const cfg = {
      outcrops: options.outcrops ?? 260,
      boulders: options.boulders ?? 980,
      scree: options.scree ?? 3400,
      trees: options.trees ?? 620,
      shrubs: options.shrubs ?? 2400,
      grass: options.grass ?? 7200,
    };
    this.seed=19521014;
    this.clear();
    this.status.textContent='Natural Terrain Pass: building geology and sparse late-autumn ecology…';
    this.applyEcologicalColoring();
    const graniteMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.96,vertexColors:true,flatShading:true});
    const outcrops=this.makeTransforms(cfg.outcrops,
      (d,z)=>d.slope>28&&z.exposed>.53&&z.ridge>-.08,
      (d,z)=>{const tr=this.rockTransform(d,'outcrop');tr.scale.multiplyScalar(.95+this.random()*.55);tr.color.setHSL(.10,.04,.50+this.random()*.13);return tr;},cfg.outcrops*110);
    const boulders=this.makeTransforms(cfg.boulders,
      (d,z)=>d.slope>12&&z.exposed>.28&&z.patch>-.25,
      (d,z)=>{const tr=this.rockTransform(d,'boulder');tr.scale.multiplyScalar(.75+this.random()*.65);tr.color.setHSL(.10,.045,.46+this.random()*.15);return tr;},cfg.boulders*85);
    const scree=this.makeTransforms(cfg.scree,
      (d,z)=>d.slope>20&&d.slope<43&&z.exposed>.34&&z.patch>.02,
      (d,z)=>{const tr=this.rockTransform(d,'scree');tr.scale.multiplyScalar(.75+this.random()*.8);tr.color.setHSL(.095,.04,.45+this.random()*.16);return tr;},cfg.scree*75);
    this.createMesh('Clustered granite outcrops',this.makeRockGeometry(1,2,17),graniteMat,outcrops,true);
    this.createMesh('Clustered granite boulders',this.makeRockGeometry(1,1,43),graniteMat.clone(),boulders,true);
    this.createMesh('Localized scree fields',this.makeRockGeometry(1,0,71),graniteMat.clone(),scree,false);
    const trees=this.createTrees(cfg.trees),shrubs=this.createShrubs(cfg.shrubs),grass=this.createGrass(cfg.grass);
    const total=outcrops.length+boulders.length+scree.length+trees+shrubs+grass;
    this.status.textContent=`Natural Terrain Pass complete: ${total.toLocaleString()} terrain objects. Canonical DEM unchanged.`;
    return{outcrops:outcrops.length,boulders:boulders.length,scree:scree.length,trees,shrubs,grass,total};
  }}
