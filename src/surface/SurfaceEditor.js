import * as THREE from '../../vendor/three/three.module.js';

const TOOL_TYPE={tree:'trees',shrub:'shrubs',grass:'grass',rock:'rocks',crater:'craters',debris:'debris'};

export class SurfaceEditor{
  constructor({renderer,camera,controls,terrain,surfaces,status,getSettings,onChange}){
    Object.assign(this,{renderer,camera,controls,terrain,surfaces,status,getSettings,onChange});
    this.tool='surfaceSelect';
    this.raycaster=new THREE.Raycaster();
    this.pointer=new THREE.Vector2();
    this.painting=false;
    this.lastPaint=0;
    this.strokeBefore=null;
    this.selected=null;
    this.dragging=false;
    this.beforeDrag=null;
    this.enabled=false;
    this.cursor=this.makeCursor();
    this.bind();
  }
  makeCursor(){
    const group=new THREE.Group();
    group.name='Surface brush cursor';
    const ring=new THREE.Mesh(
      new THREE.RingGeometry(.94,1,64),
      new THREE.MeshBasicMaterial({color:0xffff66,transparent:true,opacity:.9,side:THREE.DoubleSide,depthTest:false})
    );
    ring.rotation.x=-Math.PI/2;
    ring.renderOrder=999;
    group.add(ring);
    const dot=new THREE.Mesh(
      new THREE.CircleGeometry(1.35,20),
      new THREE.MeshBasicMaterial({color:0xff3b30,side:THREE.DoubleSide,depthTest:false})
    );
    dot.rotation.x=-Math.PI/2;
    dot.position.y=.15;
    dot.renderOrder=1000;
    group.add(dot);
    group.visible=false;
    this.terrain.scene.add(group);
    return group;
  }
  bind(){
    const el=this.renderer.domElement;
    el.addEventListener('pointerdown',e=>this.down(e));
    el.addEventListener('pointermove',e=>this.move(e));
    el.addEventListener('pointerup',()=>this.up());
    el.addEventListener('pointerleave',()=>{this.cursor.visible=false;this.up()});
  }
  setEnabled(v){this.enabled=!!v;this.cursor.visible=false;if(!v){this.painting=false;this.dragging=false;this.controls.enabled=true}}
  setTool(t){this.tool=t;this.clearSelection();this.status.textContent=this.helpText(t)}
  helpText(t){return ({surfaceSelect:'Select/Move: click an object, then drag it.',tree:'Trees: click or hold to paint. The red dot is the exact brush center.',shrub:'Shrubs: click or hold to paint.',grass:'Grass: click or hold to paint.',rock:'Rocks: click or hold to paint.',crater:'Craters: click or hold to paint.',debris:'Debris: click or hold to paint.',erase:'Eraser: hold the left mouse button to erase inside the yellow circle.'})[t]||`Surface tool: ${t}`}
  setPointer(e){const r=this.renderer.domElement.getBoundingClientRect();this.pointer.x=((e.clientX-r.left)/r.width)*2-1;this.pointer.y=-((e.clientY-r.top)/r.height)*2+1;this.raycaster.setFromCamera(this.pointer,this.camera)}
  terrainHit(e){this.setPointer(e);return this.terrain.raycast(this.raycaster)}
  updateCursor(e){if(!this.enabled||this.tool==='surfaceSelect'){this.cursor.visible=false;return null}const h=this.terrainHit(e);if(!h){this.cursor.visible=false;return null}const radius=Math.max(1,+this.getSettings().brushSize||1);this.cursor.visible=true;this.cursor.position.copy(h.point);this.cursor.position.y+=2.2;this.cursor.scale.set(radius,radius,radius);return h}
  rootSurface(o){let n=o;while(n&&!n.userData?.surface)n=n.parent;return n?.userData?.surface?n:null}
  objectHit(e){this.setPointer(e);return this.raycaster.intersectObjects(this.surfaces.selectableObjects(),true).find(h=>this.rootSurface(h.object))??null}
  down(e){
    if(!this.enabled||e.button!==0)return;
    if(this.tool==='surfaceSelect'){
      const hit=this.objectHit(e);
      if(hit){const root=this.rootSurface(hit.object);this.select(root);this.dragging=true;this.controls.enabled=false;this.beforeDrag=structuredClone(root.userData.item);this.strokeBefore=this.surfaces.serialize()}
      else this.clearSelection();
      return;
    }
    this.painting=true;this.controls.enabled=false;this.strokeBefore=this.surfaces.serialize();this.paint(e,true);
  }
  move(e){
    if(!this.enabled)return;
    this.updateCursor(e);
    if(this.dragging&&this.selected){const h=this.terrainHit(e);if(!h)return;const map=this.terrain.mapPixelFromWorld(h.point.x,h.point.z);const type=this.beforeDrag.type,id=this.beforeDrag.id;this.surfaces.move(type,id,map);this.selected=this.surfaces.layers.get(type).children.find(x=>x.userData.surfaceId===id);return}
    if(this.painting&&performance.now()-this.lastPaint>70)this.paint(e,false);
  }
  up(){if(!this.enabled)return;if(this.dragging){this.dragging=false;this.controls.enabled=true;this.onChange?.('surface-move',this.strokeBefore,this.surfaces.serialize());this.beforeDrag=null;this.strokeBefore=null}if(this.painting){this.painting=false;this.controls.enabled=true;this.onChange?.('surface-stroke',this.strokeBefore,this.surfaces.serialize());this.strokeBefore=null}}
  paint(e,firstClick){
    const h=this.terrainHit(e);if(!h)return;
    this.lastPaint=performance.now();
    const s=this.getSettings();
    if(this.tool==='erase'){const n=this.surfaces.removeWithin(h.point.x,h.point.z,s.brushSize,s.eraseAll?null:s.activeType);this.status.textContent=`Erased ${n} surface object${n===1?'':'s'} at the yellow brush circle.`;return}
    const type=TOOL_TYPE[this.tool];if(!type||this.surfaces.isLocked(type)){this.status.textContent=type?`${type} layer is locked.`:'Choose a surface paint tool.';return}
    const count=Math.max(1,Math.round(s.density*(firstClick?1:.45)));
    let placed=0;
    for(let i=0;i<count;i++){
      // The first object of every click is exactly under the red cursor dot.
      const exact=firstClick&&i===0;
      const a=Math.random()*Math.PI*2,r=exact?0:Math.sqrt(Math.random())*s.brushSize;
      const x=h.point.x+Math.cos(a)*r,z=h.point.z+Math.sin(a)*r;
      const elevation=this.terrain.elevationAtWorld(x,z,true),slope=this.terrain.slopeDegreesAtWorld(x,z);
      if(elevation<s.minElevation||elevation>s.maxElevation||slope<s.minSlope||slope>s.maxSlope)continue;
      const c=this.terrain.mapPixelFromWorld(x,z),scale=THREE.MathUtils.lerp(s.minScale,s.maxScale,Math.random());
      this.surfaces.add(type,c,{scale,rotation:Math.random()*Math.PI*2});placed++;
    }
    this.status.textContent=`Painted ${placed} ${type}. Red dot = exact click point; other objects scatter inside the yellow brush.`;
  }
  select(o){this.clearSelection();this.selected=o;o.traverse?.(x=>x.material?.emissive?.setHex?.(0x444400));this.status.textContent=`Selected ${o.userData.surfaceType}. Drag to move; Delete removes it.`}
  clearSelection(){if(this.selected)this.surfaces.renderType(this.selected.userData.surfaceType);this.selected=null}
  deleteSelected(){if(!this.selected){this.status.textContent='Nothing selected. Choose Select/Move and click a surface object first.';return}const before=this.surfaces.serialize();const {surfaceType,surfaceId}=this.selected.userData;this.surfaces.removeById(surfaceType,surfaceId);this.selected=null;this.onChange?.('surface-delete',before,this.surfaces.serialize());this.status.textContent='Surface object deleted.'}
}
