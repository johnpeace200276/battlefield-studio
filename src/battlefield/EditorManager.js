import * as THREE from '../../vendor/three/three.module.js';

const TOOL_TO_LAYER={trench:'trenches',tunnel:'tunnels',bunker:'bunkers',defensivePosition:'defensivePositions',observationPost:'observationPosts'};
const makeId=p=>`${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;

export class EditorManager{
  constructor({renderer,camera,controls,terrain,layers,status}){
    Object.assign(this,{renderer,camera,controls,terrain,layers,status});
    this.tool='select';this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();this.drawing=[];this.preview=null;this.selected=null;this.dragging=false;this.undoStack=[];this.redoStack=[];this.enabled=true;this.hoverMarker=this.makeMarker();this.bind();
  }
  makeMarker(){const m=new THREE.Mesh(new THREE.RingGeometry(7,11,28),new THREE.MeshBasicMaterial({color:0xfff36b,side:THREE.DoubleSide,depthTest:false}));m.rotation.x=-Math.PI/2;m.renderOrder=900;m.visible=false;this.terrain.scene.add(m);return m}
  setEnabled(v){this.enabled=!!v;this.hoverMarker.visible=false;if(!v)this.cancel()}
  bind(){const el=this.renderer.domElement;el.addEventListener('pointerdown',e=>this.onDown(e));el.addEventListener('pointermove',e=>this.onMove(e));el.addEventListener('pointerup',()=>this.onUp());el.addEventListener('dblclick',e=>{if(this.enabled&&this.tool==='trench'){e.preventDefault();this.finishTrench()}});el.addEventListener('pointerleave',()=>this.hoverMarker.visible=false);window.addEventListener('keydown',e=>{if(!this.enabled)return;if(e.key==='Enter')this.finishTrench();if(e.key==='Escape')this.cancel();if(e.key==='Delete')this.deleteSelected();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?this.redo():this.undo()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();this.redo()}})}
  instruction(t){return ({select:'Select/Move: click a military feature, then drag it.',trench:'Draw Trench: click terrain points. Double-click, Enter, or Finish Trench to complete.',tunnel:'Tunnel Entrance: click once on the terrain to place it.',bunker:'Bunker: click once on the terrain to place it.',defensivePosition:'Defense Position: click once on the terrain to place it.',observationPost:'Observation Post: click once on the terrain to place it.'})[t]||`Tool: ${t}`}
  setTool(t){this.cancelPreview();this.tool=t;this.clearSelection();this.status.textContent=this.instruction(t)}
  setPointer(e){const r=this.renderer.domElement.getBoundingClientRect();this.pointer.x=((e.clientX-r.left)/r.width)*2-1;this.pointer.y=-((e.clientY-r.top)/r.height)*2+1;this.raycaster.setFromCamera(this.pointer,this.camera)}
  terrainHit(e){this.setPointer(e);return this.terrain.raycast(this.raycaster)}
  rootFeature(o){let n=o;while(n&&!n.userData?.featureId)n=n.parent;return n?.userData?.featureId?n:null}
  objectHit(e){this.setPointer(e);return this.raycaster.intersectObjects(this.layers.selectableObjects(),true).map(h=>({...h,root:this.rootFeature(h.object)})).find(h=>h.root)??null}
  updateMarker(e){if(!this.enabled||this.tool==='select'){this.hoverMarker.visible=false;return}const h=this.terrainHit(e);if(!h){this.hoverMarker.visible=false;return}this.hoverMarker.visible=true;this.hoverMarker.position.copy(h.point);this.hoverMarker.position.y+=2}
  onDown(e){
    if(!this.enabled||e.button!==0)return;
    if(this.tool==='select'){
      const hit=this.objectHit(e);
      if(hit){this.select(hit.root);this.dragging=true;this.controls.enabled=false;this.beforeDrag=structuredClone(hit.root.userData.feature)}
      else{this.clearSelection();this.status.textContent='No feature selected. Click directly on a colored military object or trench line.'}
      return;
    }
    const hit=this.terrainHit(e);if(!hit){this.status.textContent='No terrain under the cursor.';return}
    const layer=TOOL_TO_LAYER[this.tool];if(!layer){this.status.textContent='Choose a battlefield tool.';return}if(this.layers.isLocked(layer)){this.status.textContent=`${layer} layer is locked. Uncheck Lock first.`;return}
    const map=this.terrain.mapPixelFromWorld(hit.point.x,hit.point.z);
    if(this.tool==='trench'){this.drawing.push(map);this.updatePreview();this.status.textContent=`Trench point ${this.drawing.length} added. Double-click, press Enter, or click Finish Trench.`}
    else{this.commit(()=>this.layers.addFeature(layer,{type:'Feature',properties:{id:makeId(this.tool),type:this.tool,created:new Date().toISOString()},geometry:{type:'Point',coordinates:map}}));this.afterChange();this.status.textContent=`${this.instruction(this.tool).split(':')[0]} placed. Click again to place another.`}
  }
  onMove(e){if(!this.enabled)return;this.updateMarker(e);if(!this.dragging||!this.selected)return;const hit=this.terrainHit(e);if(!hit)return;const map=this.terrain.mapPixelFromWorld(hit.point.x,hit.point.z);const {layerId,featureId,feature}=this.selected.userData;const nf=structuredClone(feature);if(nf.geometry.type==='Point')nf.geometry.coordinates=map;else{const old=nf.geometry.coordinates[0],dx=map[0]-old[0],dy=map[1]-old[1];nf.geometry.coordinates=nf.geometry.coordinates.map(c=>[c[0]+dx,c[1]+dy])}this.layers.replaceFeature(layerId,featureId,nf);this.selected=this.layers.layers.get(layerId).children.find(o=>o.userData.featureId===featureId);this.highlight()}
  onUp(){if(!this.dragging)return;this.dragging=false;this.controls.enabled=true;const now=this.selected?.userData.feature;if(this.beforeDrag&&now&&JSON.stringify(this.beforeDrag)!==JSON.stringify(now)){const layer=this.selected.userData.layerId,id=this.selected.userData.featureId,before=this.beforeDrag,after=structuredClone(now);this.undoStack.push({undo:()=>this.layers.replaceFeature(layer,id,before),redo:()=>this.layers.replaceFeature(layer,id,after)});this.redoStack=[];this.afterChange();this.status.textContent='Feature moved.'}this.beforeDrag=null}
  updatePreview(){if(this.preview){this.preview.geometry.dispose();this.preview.material.dispose();this.preview.removeFromParent();this.preview=null}if(this.drawing.length<1)return;const pts=this.drawing.map(c=>this.terrain.worldPointFromMapPixel(c,12));const g=new THREE.BufferGeometry().setFromPoints(pts),m=new THREE.LineDashedMaterial({color:0xffffff,dashSize:12,gapSize:7,depthTest:false});this.preview=new THREE.Line(g,m);this.preview.renderOrder=850;this.preview.computeLineDistances();this.layers.root.add(this.preview)}
  finishTrench(){if(this.tool!=='trench'){this.status.textContent='Choose Draw Trench first.';return}if(this.drawing.length<2){this.status.textContent='A trench needs at least two points.';return}const coords=structuredClone(this.drawing);this.cancelPreview();this.commit(()=>this.layers.addFeature('trenches',{type:'Feature',properties:{id:makeId('trench'),type:'trench',created:new Date().toISOString()},geometry:{type:'LineString',coordinates:coords}}));this.afterChange();this.status.textContent='Trench finished. Continue clicking to draw another trench.'}
  cancelPreview(){if(this.preview){this.preview.geometry.dispose();this.preview.material.dispose();this.preview.removeFromParent()}this.preview=null;this.drawing=[]}
  cancel(){this.cancelPreview();this.dragging=false;this.controls.enabled=true;this.status.textContent=this.instruction(this.tool)}
  select(o){this.clearSelection();this.selected=o;this.highlight();this.status.textContent=`Selected ${o.userData.layerId}. Drag to move; Delete removes it.`}
  highlight(){if(this.selected?.material){this.selected.material.emissive?.set?.(0x555500);this.selected.material.opacity=1}}
  clearSelection(){if(this.selected){const id=this.selected.userData.layerId;this.layers.renderLayer(id)}this.selected=null}
  deleteSelected(){if(!this.selected){this.status.textContent='Nothing selected. Choose Select/Move and click a feature first.';return}const {layerId,featureId,feature}=this.selected.userData,saved=structuredClone(feature);this.layers.deleteFeature(layerId,featureId);this.undoStack.push({undo:()=>this.layers.addFeature(layerId,saved),redo:()=>this.layers.deleteFeature(layerId,featureId)});this.redoStack=[];this.selected=null;this.afterChange();this.status.textContent='Feature deleted.'}
  commit(action){const before=this.layers.serialize();action();const after=this.layers.serialize();this.undoStack.push({undo:()=>this.layers.importData(before),redo:()=>this.layers.importData(after)});this.redoStack=[]}
  undo(){const a=this.undoStack.pop();if(!a){this.status.textContent='Nothing to undo.';return}a.undo();this.redoStack.push(a);this.clearSelection();this.afterChange(false);this.status.textContent='Undo.'}
  redo(){const a=this.redoStack.pop();if(!a){this.status.textContent='Nothing to redo.';return}a.redo();this.undoStack.push(a);this.clearSelection();this.afterChange(false);this.status.textContent='Redo.'}
  afterChange(save=true){if(save)localStorage.setItem('triangleHillStep34',JSON.stringify(this.layers.serialize()))}
}
