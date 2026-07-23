import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';

const ASSET_ROOT='./public/assets/r001/';
const app=document.querySelector('#app'), status=document.querySelector('#status'), metrics=document.querySelector('#metrics');
let catalog={assets:[]}, selected=null, scan=null, scanMaterial=null, originalMaps=null;
const planned=[
{id:'R-001',name:'Dry Fractured Granite Outcrop',category:'rock',subtype:'large bedrock scan',status:'pending-acquisition',triangleHillSuitability:'pending',license:'TBD',source:'TBD'},
{id:'R-002',name:'Fractured Granite Cliff',category:'rock',subtype:'cliff section',status:'pending-acquisition',triangleHillSuitability:'pending',license:'TBD',source:'TBD'},
{id:'S-001',name:'Angular Granite Scree',category:'ground',subtype:'talus deposit',status:'pending-acquisition',triangleHillSuitability:'pending',license:'TBD',source:'TBD'},
{id:'V-001',name:'Late-Autumn Dry Grass',category:'vegetation',subtype:'grass clump',status:'pending-acquisition',triangleHillSuitability:'pending',license:'TBD',source:'TBD'}];

const scene=new THREE.Scene(); scene.background=new THREE.Color(0xb9c0bc); scene.fog=new THREE.FogExp2(0xb9c0bc,.006);
const camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.05,250); camera.position.set(10.8,4,12.4);
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'}); renderer.setSize(innerWidth,innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=.92; app.appendChild(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement); controls.target.set(0,.22,-.2); controls.enableDamping=true; controls.minDistance=1.2; controls.maxDistance=70; controls.maxPolarAngle=Math.PI*.485;
const placementRoot=new THREE.Group(),world=new THREE.Group(),scanGroup=new THREE.Group(),substrateGroup=new THREE.Group(); scene.add(placementRoot); placementRoot.add(world); world.add(substrateGroup,scanGroup);
function terrainHeight(x,z){return -.012*z+.004*x+Math.sin(x*.30)*Math.cos(z*.27)*.018}
const substrateGeo=new THREE.PlaneGeometry(18,18,96,96); substrateGeo.rotateX(-Math.PI/2); const sp=substrateGeo.attributes.position; for(let i=0;i<sp.count;i++)sp.setY(i,terrainHeight(sp.getX(i),sp.getZ(i))-.075); substrateGeo.computeVertexNormals();
const tl=new THREE.TextureLoader(); const st=tl.load('./public/materials/soil_albedo.jpg'); st.colorSpace=THREE.SRGBColorSpace; st.wrapS=st.wrapT=THREE.RepeatWrapping; st.repeat.set(7,7); const sr=tl.load('./public/materials/soil_roughness.png'); sr.wrapS=sr.wrapT=THREE.RepeatWrapping; sr.repeat.copy(st.repeat);
const substrate=new THREE.Mesh(substrateGeo,new THREE.MeshStandardMaterial({map:st,roughnessMap:sr,color:0x4f493d,roughness:1})); substrate.receiveShadow=true; substrateGroup.add(substrate);
const grid=new THREE.GridHelper(16,16,0x304940,0x77817c); grid.position.y=.015; grid.visible=false; world.add(grid);
const hemi=new THREE.HemisphereLight(0xeaf0ed,0x443e36,1.45); scene.add(hemi); const sun=new THREE.DirectionalLight(0xfff0d7,2); sun.position.set(-10,14,8); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-12;sun.shadow.camera.right=12;sun.shadow.camera.top=12;sun.shadow.camera.bottom=-12;sun.shadow.camera.near=.5;sun.shadow.camera.far=55;scene.add(sun);
function componentArray(type,buffer,offset,count){if(type===5126)return new Float32Array(buffer,offset,count);if(type===5125)return new Uint32Array(buffer,offset,count);if(type===5123)return new Uint16Array(buffer,offset,count);throw new Error('Unsupported component '+type)}
const itemSize=t=>({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[t];
async function loadScan(){const started=performance.now();status.textContent='Loading G-001 photogrammetry…';const gltf=await fetch(ASSET_ROOT+'coast_land_rocks_04_1k.gltf').then(r=>r.json());const binary=await fetch(ASSET_ROOT+gltf.buffers[0].uri).then(r=>r.arrayBuffer());const p=gltf.meshes[0].primitives[0],g=new THREE.BufferGeometry();const attr=i=>{const a=gltf.accessors[i],v=gltf.bufferViews[a.bufferView],s=itemSize(a.type),o=(v.byteOffset||0)+(a.byteOffset||0);return new THREE.BufferAttribute(componentArray(a.componentType,binary,o,a.count*s),s,a.normalized||false)};g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));g.setAttribute('uv',attr(p.attributes.TEXCOORD_0));g.setAttribute('uv1',g.getAttribute('uv'));g.setIndex(attr(p.indices));g.computeBoundingBox();g.computeBoundingSphere();const ms=gltf.materials[p.material],uri=i=>ASSET_ROOT+gltf.images[gltf.textures[i].source].uri,loader=new THREE.TextureLoader();const albedo=loader.load(uri(ms.pbrMetallicRoughness.baseColorTexture.index));albedo.colorSpace=THREE.SRGBColorSpace;const normal=loader.load(uri(ms.normalTexture.index)),arm=loader.load(uri(ms.pbrMetallicRoughness.metallicRoughnessTexture.index));originalMaps={albedo,normal,arm};scanMaterial=new THREE.MeshStandardMaterial({map:albedo,normalMap:normal,normalScale:new THREE.Vector2(.42,.42),roughnessMap:arm,aoMap:arm,aoMapIntensity:.48,roughness:1,side:THREE.FrontSide});scan=new THREE.Mesh(g,scanMaterial);scan.castShadow=scan.receiveShadow=true;scan.rotation.y=THREE.MathUtils.degToRad(-8);const b=g.boundingBox,w=b.max.x-b.min.x,h=b.max.y-b.min.y,d=b.max.z-b.min.z;scan.position.y=terrainHeight(0,0)-b.min.y-.018;scanGroup.add(scan);metrics.innerHTML=`Size: <b>${w.toFixed(2)} × ${h.toFixed(2)} × ${d.toFixed(2)} m</b><br>Vertices: <b>${g.attributes.position.count.toLocaleString()}</b><br>Triangles: <b>${(g.index.count/3).toLocaleString()}</b><br>Load: <b>${(performance.now()-started).toFixed(0)} ms</b><br>LOD: <b>none (review source)</b>`;status.textContent='G-001 loaded. Select catalog records or run acceptance review.'}
async function loadCatalog(){catalog=await fetch('./public/assets/catalog/assets.json').then(r=>r.json());catalog.assets=[...catalog.assets,...planned];renderList();selectAsset('G-001')}
function badge(a){if(a.status==='technology-reference')return '<span class="tag tech">TECH REF</span><span class="tag reject">REJECTED</span>';return '<span class="tag pending">PENDING</span>'}
function renderList(){const q=document.querySelector('#search').value.toLowerCase(),f=document.querySelector('.chip.active').dataset.filter;const list=catalog.assets.filter(a=>(f==='all'||a.category===f)&&(`${a.id} ${a.name} ${a.subtype}`.toLowerCase().includes(q)));document.querySelector('#assetList').innerHTML=list.map(a=>`<div class="asset-card ${selected?.id===a.id?'active':''} ${a.status==='pending-acquisition'?'placeholder':''}" data-id="${a.id}"><div class="thumb">${a.category==='rock'?'🪨':a.category==='vegetation'?'🌾':'◫'}</div><div><div class="asset-name">${a.id} · ${a.name}</div><div class="meta">${a.subtype}<br>${badge(a)}</div></div></div>`).join('')||'<div class="pad meta">No matching assets.</div>';document.querySelectorAll('.asset-card').forEach(c=>c.onclick=()=>selectAsset(c.dataset.id))}
function selectAsset(id){selected=catalog.assets.find(a=>a.id===id);renderList();const pending=selected.status==='pending-acquisition';document.querySelector('#record').innerHTML=`<b>${selected.id}: ${selected.name}</b><br>Category: ${selected.category} / ${selected.subtype}<br>Source: ${selected.source}<br>License: ${selected.license}<br>Status: ${selected.status}`;document.querySelector('#warning').textContent=pending?'Asset has not been acquired. This catalog record reserves its production role; no placeholder geometry is substituted.':selected.rejectionReason;document.querySelector('#viewportLabel').textContent=pending?`${selected.id} · Catalog placeholder (G-001 remains in viewport)`: `${selected.id} · Production review viewport`;scanGroup.visible=!pending;substrateGroup.visible=!pending;grid.visible=false;status.textContent=pending?`${selected.id} is pending acquisition. No fake asset loaded.`:`${selected.id} selected for review.`}
function materialMode(mode){if(!scanMaterial)return;document.querySelectorAll('[data-material]').forEach(b=>b.classList.toggle('active',b.dataset.material===mode));scanMaterial.map=originalMaps.albedo;scanMaterial.normalMap=originalMaps.normal;scanMaterial.roughnessMap=originalMaps.arm;scanMaterial.aoMap=originalMaps.arm;scanMaterial.color.setHex(0xffffff);if(mode==='source'){scanMaterial.normalScale.set(.82,.82);scanMaterial.aoMapIntensity=.72;renderer.toneMappingExposure=1.02}else if(mode==='dry'){scanMaterial.normalScale.set(.42,.42);scanMaterial.aoMapIntensity=.48;scanMaterial.color.setRGB(.88,.84,.76);renderer.toneMappingExposure=.92}else{scanMaterial.map=scanMaterial.normalMap=scanMaterial.roughnessMap=scanMaterial.aoMap=null;scanMaterial.color.setHex(0x7d7465);renderer.toneMappingExposure=1}scanMaterial.needsUpdate=true}
function placement(){const sl=+document.querySelector('#slope').value,as=+document.querySelector('#aspect').value;placementRoot.rotation.order='YXZ';placementRoot.rotation.y=THREE.MathUtils.degToRad(as);placementRoot.rotation.x=THREE.MathUtils.degToRad(sl);document.querySelector('#slopeVal').textContent=sl+'°';document.querySelector('#aspectVal').textContent=as+'°'}
function lighting(){const a=THREE.MathUtils.degToRad(+document.querySelector('#sunAngle').value),c=+document.querySelector('#cloud').value/100;sun.position.set(Math.sin(a)*17,9+Math.cos(a)*8,8);sun.intensity=THREE.MathUtils.lerp(2.8,.95,c);hemi.intensity=THREE.MathUtils.lerp(.95,1.75,c)}
const views={overview:[[10.8,4,12.4],[0,.25,-.2]],eye:[[7.4,1.65,8.2],[0,.3,-.5]],detail:[[3.8,1.25,4.1],[.2,.24,-.3]],drone:[[12,15,14],[0,0,-.2]],top:[[.01,19,.01],[0,0,0]]};function view(n){document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===n));camera.position.fromArray(views[n][0]);controls.target.fromArray(views[n][1]);controls.update()}
const reviewIds=['reviewTechnical','reviewPerformance','reviewGeological','reviewHistorical'];function review(){const r=Object.fromEntries(reviewIds.map(id=>[id.replace('review','').toLowerCase(),document.querySelector('#'+id).checked]));localStorage.setItem(`triangleHill.${selected?.id||'G-001'}.review`,JSON.stringify(r));const ok=Object.values(r).every(Boolean);const d=document.querySelector('#decision');d.textContent='Decision: '+(ok?'APPROVED':'NOT APPROVED');d.className='decision '+(ok?'yes':'no');return r}reviewIds.forEach(id=>document.querySelector('#'+id).onchange=review);
document.querySelector('#exportReview').onclick=()=>{const payload={asset:selected,timestamp:new Date().toISOString(),review:review()};download(`${selected.id}-review.json`,JSON.stringify(payload,null,2),'application/json')};document.querySelector('#resetReview').onclick=()=>{reviewIds.forEach((id,i)=>document.querySelector('#'+id).checked=i===0);review()};
function download(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
document.querySelector('#exportCatalog').onclick=()=>download('triangle-hill-asset-catalog-v0.3.json',JSON.stringify(catalog,null,2),'application/json');document.querySelector('#capture').onclick=()=>{renderer.render(scene,camera);const a=document.createElement('a');a.href=renderer.domElement.toDataURL('image/png');a.download=`${selected?.id||'viewport'}-preview.png`;a.click()};
document.querySelector('#search').oninput=renderList;document.querySelectorAll('.chip').forEach(c=>c.onclick=()=>{document.querySelectorAll('.chip').forEach(x=>x.classList.remove('active'));c.classList.add('active');renderList()});document.querySelector('#toggleScan').onclick=e=>{scanGroup.visible=!scanGroup.visible;e.target.classList.toggle('active',scanGroup.visible)};document.querySelector('#toggleSoil').onclick=e=>{substrateGroup.visible=!substrateGroup.visible;e.target.classList.toggle('active',substrateGroup.visible)};document.querySelector('#toggleGrid').onclick=e=>{grid.visible=!grid.visible;e.target.classList.toggle('active',grid.visible)};document.querySelectorAll('[data-material]').forEach(b=>b.onclick=()=>materialMode(b.dataset.material));['slope','aspect'].forEach(id=>document.querySelector('#'+id).oninput=placement);['sunAngle','cloud'].forEach(id=>document.querySelector('#'+id).oninput=e=>{document.querySelector('#'+id+'Val').textContent=e.target.value+(id==='sunAngle'?'°':'%');lighting()});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view));document.querySelector('#resetCamera').onclick=()=>view('overview');
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});placement();lighting();view('overview');review();Promise.all([loadCatalog(),loadScan()]).catch(e=>{console.error(e);status.textContent='Studio load failed: '+e.message;status.style.background='#6d2020dd'});renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});

// Triangle Hill Studio v0.4 — local glTF asset-folder import.
// This intentionally supports uncompressed glTF 2.0 packages with external BIN and image files,
// matching common Poly Haven 1K glTF downloads. Imported files remain local to the browser session.
const importedBlobUrls=[];
function revokeImportedUrls(){ while(importedBlobUrls.length) URL.revokeObjectURL(importedBlobUrls.pop()); }
function basename(path){ return String(path||'').replace(/\\/g,'/').split('/').pop(); }
function resolveImportedFile(filesByName, uri){
  const clean=decodeURIComponent(String(uri||'').split('?')[0].split('#')[0]);
  return filesByName.get(clean) || filesByName.get(basename(clean));
}
function arrayForAccessor(componentType, buffer, offset, count){
  const map={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
  const C=map[componentType]; if(!C) throw new Error(`Unsupported glTF component type ${componentType}`);
  return new C(buffer,offset,count);
}
async function textureFromLocalFile(file, color=false){
  if(!file) return null;
  const url=URL.createObjectURL(file); importedBlobUrls.push(url);
  const tex=await new THREE.TextureLoader().loadAsync(url);
  if(color) tex.colorSpace=THREE.SRGBColorSpace;
  tex.flipY=false;
  return tex;
}
async function importLocalGltf(fileList){
  const files=[...fileList];
  const gltfFile=files.find(f=>f.name.toLowerCase().endsWith('.gltf'));
  if(!gltfFile) throw new Error('No .gltf file found in the selected folder.');
  const byName=new Map();
  for(const f of files){ byName.set(f.webkitRelativePath||f.name,f); byName.set(f.name,f); }
  const json=JSON.parse(await gltfFile.text());
  if(!json.asset || !String(json.asset.version).startsWith('2')) throw new Error('Only glTF 2.0 assets are supported.');
  if(json.extensionsRequired?.some(x=>/draco|meshopt|basisu/i.test(x))) throw new Error('Compressed glTF packages are not supported yet. Export an uncompressed glTF package.');
  const buffers=[];
  for(const b of json.buffers||[]){
    const f=resolveImportedFile(byName,b.uri); if(!f) throw new Error(`Missing buffer file: ${b.uri}`);
    buffers.push(await f.arrayBuffer());
  }
  const importedRoot=new THREE.Group();
  let vertices=0, triangles=0, meshCount=0;
  const makeAttr=(accessorIndex)=>{
    const a=json.accessors[accessorIndex],v=json.bufferViews[a.bufferView];
    if(a.sparse) throw new Error('Sparse glTF accessors are not supported yet.');
    const size=itemSize(a.type), offset=(v.byteOffset||0)+(a.byteOffset||0);
    const arr=arrayForAccessor(a.componentType,buffers[v.buffer],offset,a.count*size);
    return new THREE.BufferAttribute(arr,size,a.normalized||false);
  };
  const materials=[];
  for(const m of json.materials||[{}]){
    const pbr=m.pbrMetallicRoughness||{};
    const imageFileForTexture=(ti)=>{
      if(ti===undefined) return null;
      const tex=json.textures?.[ti], image=json.images?.[tex?.source];
      return image?.uri ? resolveImportedFile(byName,image.uri) : null;
    };
    const mat=new THREE.MeshStandardMaterial({
      color:new THREE.Color().fromArray(pbr.baseColorFactor||[1,1,1]),
      roughness:pbr.roughnessFactor??1,
      metalness:pbr.metallicFactor??0,
      side:m.doubleSided?THREE.DoubleSide:THREE.FrontSide
    });
    mat.map=await textureFromLocalFile(imageFileForTexture(pbr.baseColorTexture?.index),true);
    mat.normalMap=await textureFromLocalFile(imageFileForTexture(m.normalTexture?.index));
    const mr=await textureFromLocalFile(imageFileForTexture(pbr.metallicRoughnessTexture?.index));
    mat.roughnessMap=mr; mat.metalnessMap=mr;
    mat.aoMap=await textureFromLocalFile(imageFileForTexture(m.occlusionTexture?.index));
    mat.needsUpdate=true; materials.push(mat);
  }
  const nodeObjects=(json.nodes||[]).map(()=>new THREE.Group());
  for(let ni=0;ni<(json.nodes||[]).length;ni++){
    const n=json.nodes[ni],o=nodeObjects[ni]; o.name=n.name||`node_${ni}`;
    if(n.matrix) o.matrix.fromArray(n.matrix),o.matrix.decompose(o.position,o.quaternion,o.scale);
    else { if(n.translation)o.position.fromArray(n.translation); if(n.rotation)o.quaternion.fromArray(n.rotation); if(n.scale)o.scale.fromArray(n.scale); }
    if(n.mesh!==undefined){
      for(const prim of json.meshes[n.mesh].primitives||[]){
        if(prim.mode!==undefined && prim.mode!==4) continue;
        const g=new THREE.BufferGeometry();
        if(prim.attributes.POSITION===undefined) continue;
        g.setAttribute('position',makeAttr(prim.attributes.POSITION));
        if(prim.attributes.NORMAL!==undefined) g.setAttribute('normal',makeAttr(prim.attributes.NORMAL)); else g.computeVertexNormals();
        if(prim.attributes.TEXCOORD_0!==undefined){ const uv=makeAttr(prim.attributes.TEXCOORD_0); g.setAttribute('uv',uv); g.setAttribute('uv1',uv); }
        if(prim.indices!==undefined) g.setIndex(makeAttr(prim.indices));
        g.computeBoundingBox(); g.computeBoundingSphere();
        const mesh=new THREE.Mesh(g,materials[prim.material||0]||materials[0]); mesh.castShadow=mesh.receiveShadow=true;
        o.add(mesh); meshCount++; vertices+=g.attributes.position.count; triangles+=g.index?g.index.count/3:g.attributes.position.count/3;
      }
    }
  }
  for(let ni=0;ni<(json.nodes||[]).length;ni++) for(const ci of json.nodes[ni].children||[]) nodeObjects[ni].add(nodeObjects[ci]);
  const sceneDef=json.scenes?.[json.scene||0];
  if(sceneDef) for(const ni of sceneDef.nodes||[]) importedRoot.add(nodeObjects[ni]); else nodeObjects.forEach((o,i)=>{if(!(json.nodes||[]).some(n=>(n.children||[]).includes(i))) importedRoot.add(o)});
  importedRoot.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(importedRoot),size=new THREE.Vector3(); box.getSize(size);
  importedRoot.position.sub(new THREE.Vector3((box.min.x+box.max.x)/2,box.min.y,(box.min.z+box.max.z)/2));
  scanGroup.clear(); scanGroup.add(importedRoot); scan=importedRoot; substrateGroup.visible=true; scanGroup.visible=true;
  const id=`I-${String(catalog.assets.filter(a=>a.status==='session-import').length+1).padStart(3,'0')}`;
  const record={id,name:(json.asset.generator||gltfFile.name.replace(/\.gltf$/i,'')),category:'rock',subtype:'locally imported glTF',status:'session-import',triangleHillSuitability:'unreviewed',license:'User supplied — verify license',source:gltfFile.webkitRelativePath||gltfFile.name,metrics:{width:size.x,height:size.y,depth:size.z,vertices,triangles,meshes:meshCount}};
  catalog.assets.push(record); selected=record; renderList(); selectAsset(id);
  metrics.innerHTML=`Size: <b>${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m</b><br>Meshes: <b>${meshCount}</b><br>Vertices: <b>${vertices.toLocaleString()}</b><br>Triangles: <b>${Math.round(triangles).toLocaleString()}</b><br>Source: <b>local session import</b>`;
  document.querySelector('#warning').textContent='Imported successfully. License, geology, scale and historical suitability still require review.';
  document.querySelector('#viewportLabel').textContent=`${id} · Local imported asset`;
  status.textContent=`${id} imported from ${files.length} local files. Nothing was uploaded.`;
  view('overview');
}
const importButton=document.querySelector('#importAsset'), assetFiles=document.querySelector('#assetFiles');
if(importButton&&assetFiles){
  importButton.onclick=()=>assetFiles.click();
  assetFiles.onchange=async()=>{
    if(!assetFiles.files.length) return;
    try{ status.textContent='Importing local glTF package…'; revokeImportedUrls(); await importLocalGltf(assetFiles.files); }
    catch(e){ console.error(e); status.textContent='Import failed: '+e.message; status.style.background='#6d2020dd'; }
    finally{ assetFiles.value=''; }
  };
}
