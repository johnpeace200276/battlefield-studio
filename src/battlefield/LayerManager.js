import * as THREE from '../../vendor/three/three.module.js';

const DEFS = [
  ['landmarks','./public/data/layers/landmarks.geojson','point'],
  ['ridges','./public/data/layers/ridges.geojson','line'],
  ['attackRoutes','./public/data/layers/attack-routes.geojson','line'],
  ['trenches','./public/data/layers/trenches.geojson','line'],
  ['tunnels','./public/data/layers/tunnels.geojson','point'],
  ['bunkers','./public/data/layers/bunkers.geojson','point'],
  ['defensivePositions','./public/data/layers/defensive-positions.geojson','point'],
  ['observationPosts','./public/data/layers/observation-posts.geojson','point'],
];

export class LayerManager {
  constructor(scene, terrain) {
    this.scene=scene; this.terrain=terrain; this.layers=new Map(); this.locks=new Map();
    this.root=new THREE.Group(); this.root.name='Battlefield layers'; scene.add(this.root);
  }
  async loadDefaultLayers(){ for(const [id,url,kind] of DEFS) await this.loadLayer(id,url,kind); return this; }
  async loadLayer(id,url,kind){
    const r=await fetch(url); if(!r.ok) throw new Error(`Layer failed: ${url}`);
    const data=await r.json(); const g=new THREE.Group(); g.name=id; g.userData={layerId:id,kind,geojson:data};
    this.root.add(g); this.layers.set(id,g); this.locks.set(id,false); this.renderLayer(id); return g;
  }
  colorFor(id){return new THREE.Color({landmarks:0xffe56b,ridges:0xffcf70,attackRoutes:0xef7d7d,trenches:0x56c8ff,tunnels:0xc7a0ff,bunkers:0xffa34d,defensivePositions:0x63df7a,observationPosts:0xffffff}[id]??0xffffff)}
  getGeoJSON(id){return this.layers.get(id)?.userData.geojson}
  setGeoJSON(id,data){const g=this.layers.get(id); if(!g) return; g.userData.geojson=data; this.renderLayer(id)}
  addFeature(id,feature){const data=this.getGeoJSON(id); if(!data) return; data.features.push(feature); this.renderLayer(id)}
  replaceFeature(id,featureId,newFeature){const d=this.getGeoJSON(id); const i=d?.features.findIndex(f=>f.properties?.id===featureId); if(i>=0){d.features[i]=newFeature;this.renderLayer(id)}}
  deleteFeature(id,featureId){const d=this.getGeoJSON(id); if(!d) return; d.features=d.features.filter(f=>f.properties?.id!==featureId); this.renderLayer(id)}
  clearEditable(){for(const id of ['trenches','tunnels','bunkers','defensivePositions','observationPosts']){const d=this.getGeoJSON(id); if(d){d.features=[];this.renderLayer(id)}}}
  renderLayer(id){const g=this.layers.get(id); if(!g)return; while(g.children.length){const o=g.children.pop();o.geometry?.dispose?.();o.material?.dispose?.()}
    for(const f of g.userData.geojson.features??[]){ if(f.geometry?.type==='LineString') this.addLine(g,f,id); else if(f.geometry?.type==='Point') this.addPoint(g,f,id); }
  }
  addLine(g,f,id){const pts=f.geometry.coordinates.map(c=>this.terrain.worldPointFromMapPixel(c,9)); const geo=new THREE.BufferGeometry().setFromPoints(pts); const mat=new THREE.LineBasicMaterial({color:this.colorFor(id),transparent:true,opacity:.95}); const o=new THREE.Line(geo,mat); o.userData={featureId:f.properties?.id,layerId:id,feature:f}; g.add(o)}
  addPoint(g,f,id){const pos=this.terrain.worldPointFromMapPixel(f.geometry.coordinates,15); let geo;
    if(id==='bunkers') geo=new THREE.BoxGeometry(26,14,22); else if(id==='tunnels') geo=new THREE.CylinderGeometry(13,13,7,18); else if(id==='defensivePositions') geo=new THREE.CylinderGeometry(16,18,8,12); else if(id==='observationPosts') geo=new THREE.ConeGeometry(13,24,12); else geo=new THREE.SphereGeometry(14,12,8);
    const col=this.colorFor(id); const mat=new THREE.MeshStandardMaterial({color:col,emissive:col.clone().multiplyScalar(.12),roughness:.85}); const o=new THREE.Mesh(geo,mat); o.position.copy(pos); o.userData={featureId:f.properties?.id,layerId:id,feature:f}; g.add(o)}
  setVisible(id,v){const g=this.layers.get(id);if(g)g.visible=!!v} setLocked(id,v){this.locks.set(id,!!v)} isLocked(id){return this.locks.get(id)??false}
  selectableObjects(){const out=[]; for(const [id,g] of this.layers) if(g.visible&&!this.isLocked(id)) out.push(...g.children); return out}
  refreshTerrainProjection(){for(const id of this.layers.keys())this.renderLayer(id)}
  serialize(){const layers={};for(const [id,g]of this.layers)layers[id]=structuredClone(g.userData.geojson);return {format:'triangle-hill-battlefield-step-3.4',version:1,layers}}
  importData(data){if(data.layers){for(const [id,v]of Object.entries(data.layers))if(this.layers.has(id))this.setGeoJSON(id,v)}else if(data.type==='FeatureCollection'){const id=data.layerId||data.name;if(id&&this.layers.has(id))this.setGeoJSON(id,data)} }
}
