import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';
import { TerrainManager } from './terrain/TerrainManager.js';
import { LayerManager } from './battlefield/LayerManager.js';
import { EditorManager } from './battlefield/EditorManager.js';
import { SurfaceManager } from './surface/SurfaceManager.js';
import { SurfaceEditor } from './surface/SurfaceEditor.js';
import { TerrainAnalysisManager } from './analysis/TerrainAnalysisManager.js';
import { NaturalTerrainGenerator } from './generator/NaturalTerrainGenerator.js';
import { LandscapeGenerator } from './generator/LandscapeGenerator.js';
import { GeologyGenerator } from './generator/GeologyGenerator.js';

const app=document.querySelector('#app'),status=document.querySelector('#status'),hud=document.querySelector('#hud');
const scene=new THREE.Scene();scene.background=new THREE.Color(0x9aa3a0);scene.fog=new THREE.FogExp2(0x9aa3a0,.000038);
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,1,30000);camera.position.set(1850,1150,2100);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.96;app.appendChild(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,250,0);controls.maxPolarAngle=Math.PI*.495;controls.minDistance=120;controls.maxDistance=12000;
scene.add(new THREE.HemisphereLight(0xd8dfdc,0x30291f,0.82));const sun=new THREE.DirectionalLight(0xffdfb0,2.65);sun.position.set(-2700,4300,1800);sun.castShadow=true;sun.shadow.mapSize.set(3072,3072);sun.shadow.camera.left=-1800;sun.shadow.camera.right=1800;sun.shadow.camera.top=1800;sun.shadow.camera.bottom=-1800;sun.shadow.camera.near=100;sun.shadow.camera.far=9000;sun.shadow.bias=-0.0002;scene.add(sun);
const terrain=new TerrainManager(scene);await terrain.load({detailStrength:.58,verticalScale:1.34});
const layers=new LayerManager(scene,terrain);await layers.loadDefaultLayers();
const surfaces=new SurfaceManager(scene,terrain);
const naturalGenerator=new NaturalTerrainGenerator({terrain,surfaces,status});
const landscapeGenerator=new LandscapeGenerator({scene,terrain,status});
const geologyGenerator=new GeologyGenerator({scene,terrain,status});
window.naturalTerrainGenerator=naturalGenerator;window.landscapeGenerator=landscapeGenerator;window.geologyGenerator=geologyGenerator;
try{const saved=JSON.parse(localStorage.getItem('triangleHillStep35')||'null');if(saved?.battlefield)layers.importData(saved.battlefield);if(saved?.surface)surfaces.importData(saved.surface)}catch(e){console.warn('Autosave ignored',e)}
const saveAll=()=>localStorage.setItem('triangleHillStep35',JSON.stringify({battlefield:layers.serialize(),surface:surfaces.serialize()}));
const battlefield=new EditorManager({renderer,camera,controls,terrain,layers,status});
const originalBattlefieldAfterChange=battlefield.afterChange.bind(battlefield);
battlefield.afterChange=(save=true)=>{originalBattlefieldAfterChange(save);saveAll()};
const surfaceUndo=[],surfaceRedo=[];
const getSurfaceSettings=()=>({brushSize:+document.querySelector('#brushSize').value,density:+document.querySelector('#density').value,minScale:+document.querySelector('#minScale').value,maxScale:+document.querySelector('#maxScale').value,minSlope:+document.querySelector('#minSlope').value,maxSlope:+document.querySelector('#maxSlope').value,minElevation:+document.querySelector('#minElevation').value,maxElevation:+document.querySelector('#maxElevation').value,eraseAll:document.querySelector('#eraseAll').checked,activeType:document.querySelector('.surface-tool.active')?.dataset.surfaceType||null});
const surfaceEditor=new SurfaceEditor({renderer,camera,controls,terrain,surfaces,status,getSettings:getSurfaceSettings,onChange:(kind,before,after)=>{if(before&&after){surfaceUndo.push({before,after});surfaceRedo.length=0}saveAll()}});
const analysisResults=document.querySelector('#analysisResults');
const renderAnalysisResult=r=>{if(!r||r.kind==='clear'){analysisResults.innerHTML='<h3>Analysis result</h3><p>Click the terrain to inspect or measure it.</p><p><b>Canonical samples changed:</b> 0</p>';return}if(r.kind==='overlay'){const angular=r.mode==='slope'||r.mode==='aspect';const distance=r.mode==='ridgeDistance'||r.mode==='valleyDistance';const mean=angular?`${r.mean.toFixed(1)}°`:distance?`${r.mean.toFixed(1)} m`:`${(r.mean*100).toFixed(1)}%`;const max=angular?`${r.max.toFixed(1)}°`:distance?`${r.max.toFixed(1)} m`:`${(r.max*100).toFixed(1)}%`;analysisResults.innerHTML=`<h3>${r.mode[0].toUpperCase()+r.mode.slice(1)} Overlay</h3><p>Natural Mountain v0.6.1: corrected relative relief and roughness, converged distance fields, stronger landforms, and fan-shaped talus transport.</p><p><b>Mean:</b> ${Number.isFinite(r.mean)?mean:'n/a'}</p><p><b>Maximum:</b> ${Number.isFinite(r.max)?max:'n/a'}</p>${r.classStats?`<p><b>Class distribution:</b><br>${r.classStats.map(x=>`${x.name}: ${x.percent.toFixed(1)}%`).join('<br>')}</p>`:''}${r.topologyStats?`<p><b>Topology:</b> ${r.topologyStats.basins?`${r.topologyStats.basins} basins`:`${r.topologyStats.cells} high-confidence cells`}</p>`:''}<p><b>Canonical samples changed:</b> ${r.canonicalChanged}</p>`;return}if(r.kind==='probe'){analysisResults.innerHTML=`<h3>Terrain Probe</h3><p><b>World X/Z:</b> ${r.x.toFixed(1)} / ${r.z.toFixed(1)} m</p><p><b>Elevation:</b> ${r.elevation.toFixed(2)} m</p><p><b>Master elevation:</b> ${r.masterElevation.toFixed(2)} m</p><p><b>Slope:</b> ${r.slope.toFixed(2)}°</p><p><b>Aspect:</b> ${r.aspect.toFixed(1)}° (${r.aspectName})</p><p><b>Map pixel:</b> ${r.mapX.toFixed(1)}, ${r.mapY.toFixed(1)}</p><p><b>Landform:</b> ${r.landform}</p><p><b>Watershed:</b> Basin ${r.basinId}</p><p><b>Ridge / valley distance:</b> ${r.ridgeDistance.toFixed(1)} / ${r.valleyDistance.toFixed(1)} m</p><p><b>Geology:</b> ${r.geology} (${(r.confidence*100).toFixed(0)}% confidence)</p><p><b>Mobility:</b> ${(r.mobility*100).toFixed(0)}%</p><p><b>Military terrain score:</b> ${(r.military*100).toFixed(0)}%</p>`;return}if(r.kind==='measure-start'){analysisResults.innerHTML='<h3>Measurement</h3><p>Point A set. Click point B.</p>';return}analysisResults.innerHTML=`<h3>Measurement A → B</h3><p><b>Horizontal distance:</b> ${r.horizontal.toFixed(2)} m</p><p><b>Surface distance:</b> ${r.surfaceDistance.toFixed(2)} m</p><p><b>Elevation A/B:</b> ${r.elevationA.toFixed(2)} / ${r.elevationB.toFixed(2)} m</p><p><b>Elevation difference:</b> ${r.elevationDifference.toFixed(2)} m</p><p><b>Slope angle:</b> ${r.slopeAngle.toFixed(2)}°</p><p><b>Bearing:</b> ${r.bearing.toFixed(1)}°</p>`};
const analysis=new TerrainAnalysisManager({renderer,camera,controls,terrain,status,onResult:renderAnalysisResult});
window.terrainManager=terrain;window.layerManager=layers;window.surfaceManager=surfaces;window.editorManager=battlefield;window.surfaceEditor=surfaceEditor;window.terrainAnalysis=analysis;
let mode='battlefield';
function setMode(next){mode=next;document.querySelector('#battlefieldPanel').hidden=next!=='battlefield';document.querySelector('#surfacePanel').hidden=next!=='surface';document.querySelector('#analysisPanel').hidden=next!=='analysis';document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===next));battlefield.setEnabled(next==='battlefield');surfaceEditor.setEnabled(next==='surface');analysis.setEnabled(next==='analysis');status.textContent=next==='battlefield'?'Battlefield editor active. Choose a tool; the yellow ring marks the exact terrain point.':next==='surface'?'Surface editor active. Red dot = exact click point; yellow circle = brush area.':'Terrain Analysis active. Probe a point or measure between two points.'}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));

const helpModal=document.querySelector('#helpModal');
document.querySelector('#helpBtn').onclick=()=>helpModal.hidden=false;
document.querySelector('#closeHelp').onclick=()=>helpModal.hidden=true;
helpModal.addEventListener('pointerdown',e=>{if(e.target===helpModal)helpModal.hidden=true});
window.addEventListener('keydown',e=>{if(e.key==='F1'){e.preventDefault();helpModal.hidden=!helpModal.hidden}});


document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tool]').forEach(x=>x.classList.remove('active'));b.classList.add('active');battlefield.setTool(b.dataset.tool)});
document.querySelectorAll('.surface-tool').forEach(b=>b.onclick=()=>{document.querySelectorAll('.surface-tool').forEach(x=>x.classList.remove('active'));b.classList.add('active');surfaceEditor.setTool(b.dataset.surfaceTool)});
document.querySelectorAll('.analysis-tool').forEach(b=>b.onclick=()=>{document.querySelectorAll('.analysis-tool').forEach(x=>x.classList.remove('active'));b.classList.add('active');analysis.setTool(b.dataset.analysisTool)});
document.querySelector('#analysisClear').onclick=()=>analysis.clear();
document.querySelectorAll('.overlay-tool').forEach(b=>b.onclick=()=>{document.querySelectorAll('.overlay-tool').forEach(x=>x.classList.remove('active'));b.classList.add('active');analysis.setOverlay(b.dataset.overlay)});

const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
async function exportAnalysisCollage(){
  const button=document.querySelector('#exportAnalysisCollage');
  if(button.disabled)return;
  const overlayButtons=[...document.querySelectorAll('.overlay-tool')];
  const previousOverlay=analysis.overlay||'none';
  const previousActive=document.querySelector('.overlay-tool.active')?.dataset.overlay||previousOverlay;
  const labels=overlayButtons.map((b,index)=>({mode:b.dataset.overlay,label:`${String(index+1).padStart(2,'0')} ${b.textContent.trim()}`}));
  const columns=5;
  const tileWidth=480,tileHeight=300,titleHeight=34;
  const rows=Math.ceil(labels.length/columns);
  const collage=document.createElement('canvas');
  collage.width=columns*tileWidth;
  collage.height=rows*(tileHeight+titleHeight);
  const ctx=collage.getContext('2d',{alpha:false});
  ctx.fillStyle='#101312';ctx.fillRect(0,0,collage.width,collage.height);
  const oldText=button.textContent;
  button.disabled=true;
  try{
    for(let i=0;i<labels.length;i++){
      const item=labels[i];
      button.textContent=`Capturing ${i+1}/${labels.length}`;
      status.textContent=`Building test collage: ${item.label}`;
      analysis.setOverlay(item.mode);
      overlayButtons.forEach(b=>b.classList.toggle('active',b.dataset.overlay===item.mode));
      await nextFrame();
      controls.update();
      renderer.render(scene,camera);
      const col=i%columns,row=Math.floor(i/columns);
      const x=col*tileWidth,y=row*(tileHeight+titleHeight);
      ctx.fillStyle='#1b211e';ctx.fillRect(x,y,tileWidth,titleHeight);
      ctx.fillStyle='#f3f5ef';ctx.font='bold 18px Arial, sans-serif';ctx.textBaseline='middle';
      ctx.fillText(item.label,x+12,y+titleHeight/2);
      ctx.drawImage(renderer.domElement,0,0,renderer.domElement.width,renderer.domElement.height,x,y+titleHeight,tileWidth,tileHeight);
      ctx.strokeStyle='rgba(255,255,255,.24)';ctx.strokeRect(x+.5,y+.5,tileWidth-1,tileHeight+titleHeight-1);
    }
    const blob=await new Promise(resolve=>collage.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('The browser could not encode the collage PNG.');
    const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=`TriangleHill-v0.6.1-natural-mountain-collage-${stamp}.png`;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    status.textContent=`Test collage exported: ${labels.length} numbered overlays in one PNG.`;
  }catch(error){
    console.error(error);
    status.textContent=`Collage export failed: ${error.message}`;
  }finally{
    analysis.setOverlay(previousOverlay);
    overlayButtons.forEach(b=>b.classList.toggle('active',b.dataset.overlay===previousActive));
    button.textContent=oldText;button.disabled=false;
  }
}
document.querySelector('#exportAnalysisCollage').onclick=exportAnalysisCollage;
window.exportAnalysisCollage=exportAnalysisCollage;


document.querySelectorAll('[data-layer]').forEach(c=>{layers.setVisible(c.dataset.layer,c.checked);c.onchange=()=>layers.setVisible(c.dataset.layer,c.checked)});
document.querySelectorAll('[data-lock]').forEach(c=>{layers.setLocked(c.dataset.lock,c.checked);c.onchange=()=>layers.setLocked(c.dataset.lock,c.checked)});
document.querySelectorAll('[data-surface-layer]').forEach(c=>{surfaces.setVisible(c.dataset.surfaceLayer,c.checked);c.onchange=()=>surfaces.setVisible(c.dataset.surfaceLayer,c.checked)});
document.querySelectorAll('[data-surface-lock]').forEach(c=>{surfaces.setLocked(c.dataset.surfaceLock,c.checked);c.onchange=()=>surfaces.setLocked(c.dataset.surfaceLock,c.checked)});

document.querySelector('#finish').onclick=()=>battlefield.finishTrench();document.querySelector('#undo').onclick=()=>battlefield.undo();document.querySelector('#redo').onclick=()=>battlefield.redo();document.querySelector('#delete').onclick=()=>battlefield.deleteSelected();document.querySelector('#cancel').onclick=()=>battlefield.cancel();document.querySelector('#clearSelection').onclick=()=>battlefield.clearSelection();
document.querySelector('#surfaceDelete').onclick=()=>surfaceEditor.deleteSelected();document.querySelector('#surfaceUndo').onclick=()=>{const a=surfaceUndo.pop();if(!a)return;surfaces.importData(a.before);surfaceRedo.push(a);saveAll();status.textContent='Surface undo.'};document.querySelector('#surfaceRedo').onclick=()=>{const a=surfaceRedo.pop();if(!a)return;surfaces.importData(a.after);surfaceUndo.push(a);saveAll();status.textContent='Surface redo.'};document.querySelector('#generateNatural').onclick=()=>{document.querySelector('#surface').value='natural';terrain.mesh.material=terrain.material;const geology=geologyGenerator.generate();const ecology=landscapeGenerator.generate({trees:220,shrubs:1000,grass:2600,outcrops:0,boulders:0,scree:0});console.log('Geological Reconstruction 0002 generated',{geology,ecology})};
document.querySelector('#regenerateNatural').onclick=()=>document.querySelector('#generateNatural').click();
// X2.1 opens with terrain only. Dense procedural objects are generated only
// when requested, preventing distant black-speckle artifacts and faster startup.
terrain.applyBaseTerrainColors();
// Geological Reconstruction 0002: large, readable 3D granite formations and
// talus geometry over the full battlefield. Canonical DEM is never modified.
const geologyCounts=geologyGenerator.generate();
const ecologyCounts=landscapeGenerator.generate({trees:220,shrubs:1000,grass:2600,outcrops:0,boulders:0,scree:0});
console.log('Geological Reconstruction 0002 generated',{geology:geologyCounts,ecology:ecologyCounts});
status.textContent='Geological Reconstruction 0002 ready — visible granite outcrops, slabs, boulders and scree active.';
document.querySelector('#clearSurface').onclick=()=>{if(confirm('Clear all trees, grass, rocks, craters and debris?')){surfaceUndo.push({before:surfaces.serialize(),after:{version:1,layers:Object.fromEntries(surfaces.types().map(t=>[t,[]]))}});surfaces.clear();saveAll()}};
const updateLabel=(id,suffix='')=>{const el=document.querySelector('#'+id),out=document.querySelector('#'+id+'Val');if(out)out.textContent=el.value+suffix};['brushSize','density','minScale','maxScale','minSlope','maxSlope','minElevation','maxElevation'].forEach(id=>document.querySelector('#'+id).oninput=()=>updateLabel(id,id.includes('Slope')?'°':id.includes('Elevation')?'m':''));

const download=(name,text,type='application/json')=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
document.querySelector('#exportAll').onclick=()=>download('triangle-hill-project-v4-1.json',JSON.stringify({format:'triangle-hill-v4.1',version:1,battlefield:layers.serialize(),surface:surfaces.serialize()},null,2));
document.querySelector('#exportSurface').onclick=()=>download('triangle-hill-surface-layers.json',JSON.stringify(surfaces.serialize(),null,2));
document.querySelector('#exportGeoJSON').onclick=()=>{for(const [id,g]of layers.layers)download(`${id}.geojson`,JSON.stringify({...g.userData.geojson,layerId:id,name:id},null,2),'application/geo+json')};
document.querySelector('#importBtn').onclick=()=>document.querySelector('#importFile').click();document.querySelector('#importFile').onchange=async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(data.battlefield)layers.importData(data.battlefield);else layers.importData(data);if(data.surface)surfaces.importData(data.surface);saveAll();status.textContent='Imported successfully.'}catch(err){status.textContent=`Import failed: ${err.message}`}};
document.querySelector('#clearEditable').onclick=()=>{if(confirm('Clear all editable military features?')){battlefield.commit(()=>layers.clearEditable());battlefield.afterChange();saveAll()}};

const textureLoader=new THREE.TextureLoader(),natural=terrain.material;const hill=new THREE.MeshStandardMaterial({map:textureLoader.load('./public/textures/hillshade.png'),roughness:1,side:THREE.DoubleSide});const contours=new THREE.MeshStandardMaterial({map:textureLoader.load('./public/textures/contour-map.png'),roughness:1,side:THREE.DoubleSide});if(hill.map)hill.map.colorSpace=THREE.SRGBColorSpace;if(contours.map)contours.map.colorSpace=THREE.SRGBColorSpace;
document.querySelector('#surface').onchange=e=>terrain.mesh.material=e.target.value==='hillshade'?hill:e.target.value==='contours'?contours:natural;
const ex=document.querySelector('#ex'),detail=document.querySelector('#detail');ex.oninput=e=>{const v=+e.target.value;document.querySelector('#exVal').textContent=`${v.toFixed(1)}×`;terrain.setVerticalScale(v);layers.refreshTerrainProjection();surfaces.refreshTerrainProjection()};detail.oninput=e=>{const v=+e.target.value/100;document.querySelector('#detailVal').textContent=`${Math.round(v*100)}%`;terrain.setNaturalDetail(v);layers.refreshTerrainProjection();surfaces.refreshTerrainProjection()};
document.querySelector('#resetDetail').onclick=()=>{detail.value=0;document.querySelector('#detailVal').textContent='0%';terrain.resetDisplayTerrain();layers.refreshTerrainProjection();surfaces.refreshTerrainProjection()};document.querySelector('#defaultDetail').onclick=()=>{detail.value=42;document.querySelector('#detailVal').textContent='42%';terrain.setNaturalDetail(.42);layers.refreshTerrainProjection();surfaces.refreshTerrainProjection()};
document.querySelector('[data-view="overview"]').onclick=()=>{camera.position.set(1850,1150,2100);controls.target.set(0,260,0)};document.querySelector('#north').onclick=()=>{camera.position.set(0,7600,.01);controls.target.set(0,0,0)};
const r=new THREE.Raycaster(),p=new THREE.Vector2();renderer.domElement.addEventListener('pointermove',e=>{p.x=e.clientX/innerWidth*2-1;p.y=-(e.clientY/innerHeight)*2+1;r.setFromCamera(p,camera);const h=terrain.raycast(r);if(!h)return;const master=terrain.elevationAtWorld(h.point.x,h.point.z,true),display=terrain.elevationAtWorld(h.point.x,h.point.z,false),slope=terrain.slopeDegreesAtWorld(h.point.x,h.point.z);hud.innerHTML=`X ${h.point.x.toFixed(0)} m &nbsp; Z ${h.point.z.toFixed(0)} m<br>Elevation ${master.toFixed(1)} m &nbsp; Slope ${slope.toFixed(1)}°<br>Visual detail ${(display-master>=0?'+':'')+(display-master).toFixed(1)} m<br><span class="selected">Mode: ${mode}</span>`});
addEventListener('keydown',e=>{if(mode==='surface'&&e.key==='Delete')surfaceEditor.deleteSelected()});addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
setMode('battlefield');status.textContent='Step 3.5 ready — battlefield and surface editors active';console.log('Step 3.5 loaded. Terrain vertices:',terrain.geometry.attributes.position.count);

// ---- Version 4.0 production workspace additions ----
let referenceMaterial=null, referenceTexture=null, referenceObjectUrl=null;
const applyReferenceTransform=()=>{
  if(!referenceTexture)return;
  const scale=+document.querySelector('#referenceScale').value/100;
  referenceTexture.wrapS=referenceTexture.wrapT=THREE.RepeatWrapping;
  referenceTexture.center.set(.5,.5);
  referenceTexture.repeat.set(1/scale,1/scale);
  referenceTexture.rotation=THREE.MathUtils.degToRad(+document.querySelector('#referenceRotation').value);
  referenceTexture.offset.set(+document.querySelector('#referenceOffsetX').value/200,+document.querySelector('#referenceOffsetY').value/200);
  referenceTexture.needsUpdate=true;
};
const loadReferenceFile=async file=>{
  if(!file)return;
  if(referenceObjectUrl)URL.revokeObjectURL(referenceObjectUrl);
  referenceObjectUrl=URL.createObjectURL(file);
  referenceTexture=await new THREE.TextureLoader().loadAsync(referenceObjectUrl);
  referenceTexture.colorSpace=THREE.SRGBColorSpace;
  referenceMaterial?.dispose();
  referenceMaterial=new THREE.MeshStandardMaterial({map:referenceTexture,roughness:1,metalness:0,side:THREE.DoubleSide,transparent:true,opacity:+document.querySelector('#referenceOpacity').value/100});
  applyReferenceTransform();
  terrain.mesh.material=referenceMaterial;
  document.querySelector('#surface').value='natural';
  status.textContent=`Reference loaded: ${file.name}`;
};
document.querySelector('#referenceLoad').onclick=()=>document.querySelector('#referenceFile').click();
document.querySelector('#referenceFile').onchange=e=>loadReferenceFile(e.target.files?.[0]);
document.querySelector('#referenceClear').onclick=()=>{terrain.mesh.material=natural;if(referenceObjectUrl)URL.revokeObjectURL(referenceObjectUrl);referenceObjectUrl=null;referenceTexture?.dispose();referenceMaterial?.dispose();referenceTexture=referenceMaterial=null;status.textContent='Reference removed.'};
document.querySelector('#referenceOpacity').oninput=e=>{document.querySelector('#referenceOpacityVal').textContent=e.target.value+'%';if(referenceMaterial)referenceMaterial.opacity=+e.target.value/100};
for(const id of ['referenceScale','referenceRotation','referenceOffsetX','referenceOffsetY'])document.querySelector('#'+id).oninput=e=>{const suffix=id==='referenceRotation'?'°':'%';document.querySelector('#'+id+'Val').textContent=e.target.value+suffix;applyReferenceTransform()};

const cameraKey=n=>`triangleHillV4Camera${n}`;
const saveCamera=n=>{localStorage.setItem(cameraKey(n),JSON.stringify({position:camera.position.toArray(),target:controls.target.toArray()}));status.textContent=`Camera bookmark ${n} saved.`};
const loadCamera=n=>{const raw=localStorage.getItem(cameraKey(n));if(!raw){status.textContent=`Camera bookmark ${n} is empty.`;return}const d=JSON.parse(raw);camera.position.fromArray(d.position);controls.target.fromArray(d.target);controls.update();status.textContent=`Camera bookmark ${n} loaded.`};
for(const n of [1,2]){document.querySelector(`#saveCamera${n}`).onclick=()=>saveCamera(n);document.querySelector(`#loadCamera${n}`).onclick=()=>loadCamera(n);document.querySelector(`#clearCamera${n}`).onclick=()=>{localStorage.removeItem(cameraKey(n));status.textContent=`Camera bookmark ${n} cleared.`}}

let filmPreview=false;
const setFilmPreview=enabled=>{
  filmPreview=enabled;
  document.body.classList.toggle('film-preview',enabled);
  battlefield.setEnabled(!enabled&&mode==='battlefield');
  surfaceEditor.setEnabled(!enabled&&mode==='surface');
  controls.enableDamping=true;
  scene.fog.density=enabled?.000085:.000055;
  renderer.toneMapping=enabled?THREE.ACESFilmicToneMapping:THREE.NoToneMapping;
  renderer.toneMappingExposure=enabled?1.15:1;
  document.querySelector('#filmPreview').textContent=enabled?'Exit Film Preview':'Film Preview';
  if(!enabled)status.textContent='Editor mode restored.';
};
document.querySelector('#filmPreview').onclick=()=>setFilmPreview(!filmPreview);
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&filmPreview)setFilmPreview(false)});

status.textContent='Version 0.6.1 ready — Natural Mountain Geomorphology Refinement Pass 0001 active.';
console.log('Triangle Hill Studio v0.5.9 loaded.');


// ---- Version 4.1 guided help and workflow ----
const welcome=document.querySelector('#welcome');
const contextHelp=document.querySelector('#contextHelp');
const helpContent=document.querySelector('#helpContent');
let activeHelpTab='current';
const HELP={
  battlefield:{title:'Battlefield Editor',purpose:'Create and edit military features while preserving the terrain.',steps:['Choose a battlefield tool.','Move the yellow placement marker over the terrain.','Click to place a point feature, or click several points for a trench.','Finish a trench with Enter, double-click, or Finish Trench.','Use Select / Move to reposition a feature.'],tip:'Lock historical layers before editing so they cannot move accidentally.'},
  analysis:{title:'Terrain Analysis',purpose:'Inspect the terrain numerically and measure battlefield geometry.',steps:['Choose Probe Terrain for one-point analysis.','Click a terrain point to read elevation, slope, aspect, and map coordinates.','Choose Measure A → B.','Click point A, then point B to calculate distance, elevation difference, slope angle, and bearing.','Use Clear analysis before the next check.'],tip:'Use Master elevation to distinguish canonical DEM height from procedural display detail.'},
  probe:{title:'Terrain Probe',purpose:'Read precise terrain values at a clicked location.',steps:['Switch to Analysis mode.','Choose Probe Terrain.','Click anywhere on the terrain.','Read the result panel.'],tip:'Aspect is clockwise from north: 90° east, 180° south, 270° west.'},
  measure:{title:'Measure A → B',purpose:'Measure battlefield geometry between two terrain points.',steps:['Choose Measure A → B.','Click point A.','Click point B.','Read horizontal distance, elevation difference, slope, and bearing.'],tip:'Bearing is measured clockwise from north.'},
  surface:{title:'Surface Editor',purpose:'Paint environmental objects directly on the terrain.',steps:['Choose Trees, Shrubs, Grass, Rocks, Craters, Debris, or Eraser.','The red dot marks the exact cursor position.','The yellow ring shows the brush radius.','Set Density to 1 for exact single-object placement.','Use slope and elevation filters to control valid placement.'],tip:'Paint broad terrain categories first, then refine individual objects with Select / Move.'},
  select:{title:'Select / Move',purpose:'Select an existing battlefield object and drag it across the terrain.',steps:['Click a visible, unlocked feature.','Drag it to the new location.','Release to commit the move.','Use Delete selected to remove it.'],tip:'If selection fails, confirm the layer is visible and unlocked.'},
  trench:{title:'Draw Trench',purpose:'Create an editable trench polyline that follows the terrain.',steps:['Click the first trench point.','Continue clicking along the desired route.','Use short segments around sharp turns.','Press Enter or double-click to finish.'],tip:'Trace the trench at high zoom for historically accurate bends.'},
  tunnel:{title:'Tunnel Entrance',purpose:'Place a tunnel entrance point on a protected slope.',steps:['Choose Tunnel Entrance.','Position the marker on the desired slope.','Click once to place.','Switch to Select / Move for adjustment.'],tip:'Use reference opacity and top-down view to compare entrance positions with the source map.'},
  bunker:{title:'Bunker',purpose:'Place a bunker marker on the terrain.',steps:['Choose Bunker.','Click the intended position.','Use Select / Move to refine it.'],tip:'Place bunkers slightly below a crest when representing reverse-slope defense.'},
  defensivePosition:{title:'Defense Position',purpose:'Mark a fighting or defensive position.',steps:['Choose Defense Position.','Click once on the terrain.','Move it later with Select / Move.'],tip:'Use separate points for distinct positions instead of one oversized marker.'},
  observationPost:{title:'Observation Post',purpose:'Mark a terrain observation position.',steps:['Choose Observation Post.','Place it on a location with useful sight lines.','Check the top-down and perspective views.'],tip:'Observation posts need not be on the absolute summit; concealment matters.'},
  surfaceSelect:{title:'Surface Select / Move',purpose:'Move or delete an individual painted surface object.',steps:['Click an object.','Drag it to a new terrain location.','Use Delete selected when needed.'],tip:'Lock a surface layer when its layout is complete.'},
  tree:{title:'Tree Brush',purpose:'Paint trees across valid terrain.',steps:['Set brush radius and density.','Set scale range.','Set slope and elevation limits.','Hold left mouse and paint.'],tip:'Use lower density near ridgelines and exposed fighting positions.'},
  shrub:{title:'Shrub Brush',purpose:'Paint low vegetation.',steps:['Adjust radius, density, and scale.','Paint on lower slopes and sheltered areas.'],tip:'Shrubs can visually break repetitive tree spacing.'},
  grass:{title:'Grass Brush',purpose:'Paint grass markers over open terrain.',steps:['Use a broad brush.','Keep density moderate.','Paint exposed slopes and clearings.'],tip:'Avoid uniform coverage; leave rocky and heavily shelled areas sparse.'},
  rock:{title:'Rock Brush',purpose:'Paint rocks and exposed terrain detail.',steps:['Set minimum slope higher for cliff-like areas.','Paint along ridges, cuts, and steep slopes.'],tip:'Mix several scales to avoid repeated patterns.'},
  crater:{title:'Crater Brush',purpose:'Add shell craters.',steps:['Use a modest density.','Paint concentrated zones rather than the entire map.'],tip:'Match crater density to the battlefield date represented by the scene.'},
  debris:{title:'Debris / Logs Brush',purpose:'Add fallen logs and battlefield debris.',steps:['Use low density.','Paint selectively around damaged positions.'],tip:'Debris is most convincing when clustered near trenches and bunkers.'},
  erase:{title:'Surface Eraser',purpose:'Remove painted surface objects inside the brush.',steps:['Choose Eraser.','Choose whether to erase every type.','Paint over unwanted objects.'],tip:'Reduce brush radius for precise cleanup.'}
};
const workflowHTML=()=>`<h3>Official Reconstruction Workflow</h3><ol class="workflow-list"><li>Inspect the master terrain and contour map.</li><li>Adjust vertical exaggeration and visual detail.</li><li>Load and align a historical map or aerial image.</li><li>Lock reference layers after alignment.</li><li>Trace ridges, attack routes, trenches, and positions.</li><li>Place tunnels, bunkers, defense positions, and observation posts.</li><li>Paint rocks, vegetation, craters, and debris.</li><li>Save camera bookmarks for important film viewpoints.</li><li>Check the scene in Film Preview.</li><li>Export the complete project and GeoJSON layers.</li></ol>`;
const shortcutsHTML=()=>`<h3>Keyboard and Mouse</h3><ul><li><b>Left drag:</b> orbit camera, except during placement or dragging.</li><li><b>Right drag:</b> pan camera.</li><li><b>Mouse wheel:</b> zoom.</li><li><b>Enter:</b> finish trench.</li><li><b>Escape:</b> cancel trench or exit Film Preview.</li><li><b>Delete:</b> delete the selected object.</li><li><b>Ctrl+Z:</b> undo battlefield edit.</li><li><b>Ctrl+Y:</b> redo battlefield edit.</li><li><b>F1:</b> open the complete manual.</li></ul>`;
const currentToolKey=()=>mode==='surface'?(document.querySelector('.surface-tool.active')?.dataset.surfaceTool||'surface'):mode==='analysis'?(document.querySelector('.analysis-tool.active')?.dataset.analysisTool||'analysis'):(document.querySelector('#battlefieldPanel .tool.active')?.dataset.tool||'battlefield');
const renderHelp=()=>{document.querySelectorAll('[data-help-tab]').forEach(b=>b.classList.toggle('active',b.dataset.helpTab===activeHelpTab));if(activeHelpTab==='workflow'){helpContent.innerHTML=workflowHTML();return}if(activeHelpTab==='shortcuts'){helpContent.innerHTML=shortcutsHTML();return}const d=HELP[currentToolKey()]||HELP[mode];helpContent.innerHTML=`<h3>${d.title}</h3><p>${d.purpose}</p><h3>How to use</h3><ol>${d.steps.map(x=>`<li>${x}</li>`).join('')}</ol><h3>Tip</h3><p>${d.tip}</p>`};
document.querySelectorAll('[data-help-tab]').forEach(b=>b.onclick=()=>{activeHelpTab=b.dataset.helpTab;renderHelp()});
const openWelcome=()=>welcome.hidden=false;
const closeWelcome=()=>{welcome.hidden=true;localStorage.setItem('triangleHillV41Welcomed','1')};
document.querySelector('#startEditor').onclick=closeWelcome;
document.querySelector('#openSample').onclick=closeWelcome;
document.querySelector('#welcomeQuickStart').onclick=()=>{closeWelcome();activeHelpTab='workflow';renderHelp()};
document.querySelector('#welcomeManual').onclick=()=>{closeWelcome();document.querySelector('#helpModal').hidden=false};
document.querySelector('#quickStartBtn').onclick=()=>{activeHelpTab='workflow';renderHelp();contextHelp.classList.remove('closed');document.body.classList.remove('help-closed')};
const toggleContext=()=>{const closed=contextHelp.classList.toggle('closed');document.body.classList.toggle('help-closed',closed);document.querySelector('#toggleContextHelp').textContent=closed?'Show Help Panel':'Hide Help Panel'};
document.querySelector('#toggleContextHelp').onclick=toggleContext;
document.querySelector('#contextToggle').onclick=toggleContext;
document.querySelectorAll('.mode,.tool').forEach(b=>b.addEventListener('click',()=>setTimeout(renderHelp,0)));
window.addEventListener('keydown',e=>{if(e.key==='F1'){e.preventDefault();document.querySelector('#helpModal').hidden=false}});
if(localStorage.getItem('triangleHillV41Welcomed'))welcome.hidden=true;
renderHelp();
status.textContent='Geological Reconstruction 0002 ready — full battlefield; canonical DEM preserved.';
console.log('Triangle Hill Geological Reconstruction 0002 loaded.');
