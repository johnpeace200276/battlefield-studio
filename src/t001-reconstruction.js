import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';

const app=document.querySelector('#app');
const status=document.querySelector('#status');
const diag=document.querySelector('#diag');
const mapCanvas=document.querySelector('#demMap');
const mapCtx=mapCanvas.getContext('2d');
const scene=new THREE.Scene();
scene.background=new THREE.Color(0xb2bbb8);
scene.fog=new THREE.FogExp2(0xb2bbb8,0.0038);
const camera=new THREE.PerspectiveCamera(46,innerWidth/innerHeight,0.1,1800);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1;
app.appendChild(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true; controls.minDistance=4; controls.maxDistance=900; controls.maxPolarAngle=Math.PI*.495;
const hemi=new THREE.HemisphereLight(0xd7e0df,0x30291f,1.25); scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffe1bb,3.2); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); scene.add(sun);
const terrainGroup=new THREE.Group(); scene.add(terrainGroup);
let grid=null, terrainMesh=null, meta=null, heights=null, n=0, hillshade=null;
let verticalScale=2, cropSize=300, centerMapX=356, centerMapY=150;

function setStatus(text,error=false){status.textContent=text;status.classList.toggle('error',error)}
function bilinear(data,size,x,z){
  const x0=Math.max(0,Math.min(size-1,Math.floor(x))), z0=Math.max(0,Math.min(size-1,Math.floor(z)));
  const x1=Math.min(size-1,x0+1), z1=Math.min(size-1,z0+1), tx=x-x0, tz=z-z0;
  const a=data[z0*size+x0]*(1-tx)+data[z0*size+x1]*tx;
  const b=data[z1*size+x0]*(1-tx)+data[z1*size+x1]*tx;
  return a*(1-tz)+b*tz;
}
function colorFor(slope,elev01,noise){
  const soil=new THREE.Color(0x65543b), grass=new THREE.Color(0x6f704d), granite=new THREE.Color(0x77736a), pale=new THREE.Color(0x91866f);
  const c=soil.clone();
  const grassAmt=THREE.MathUtils.clamp((1-slope/31)*.42,0,.42);
  const rockAmt=THREE.MathUtils.smoothstep(slope,18,35)*.76 + THREE.MathUtils.smoothstep(elev01,.68,.94)*.18;
  c.lerp(grass,grassAmt).lerp(granite,THREE.MathUtils.clamp(rockAmt,0,.88)).lerp(pale,Math.max(0,noise)*.07);
  c.offsetHSL(0,0,(noise-.5)*.045); return c;
}
function mapToGrid(mx,my){
  const sw=meta.sourceMapPixels?.[0]||600, sh=meta.sourceMapPixels?.[1]||516;
  return [(mx/(sw-1))*(n-1),(my/(sh-1))*(n-1)];
}
function clampCenter(){
  const sw=meta.sourceMapPixels[0], sh=meta.sourceMapPixels[1];
  const halfPxX=(cropSize/meta.worldWidthMeters)*sw/2;
  const halfPxY=(cropSize/meta.worldDepthMeters)*sh/2;
  centerMapX=THREE.MathUtils.clamp(centerMapX,halfPxX,sw-1-halfPxX);
  centerMapY=THREE.MathUtils.clamp(centerMapY,halfPxY,sh-1-halfPxY);
}
function drawMap(){
  if(!meta)return;
  const w=mapCanvas.width,h=mapCanvas.height;
  mapCtx.clearRect(0,0,w,h);
  if(hillshade) mapCtx.drawImage(hillshade,0,0,w,h); else {mapCtx.fillStyle='#4b514b';mapCtx.fillRect(0,0,w,h)}
  const sw=meta.sourceMapPixels[0], sh=meta.sourceMapPixels[1];
  for(const lm of meta.landmarks||[]){
    const x=lm.mapPixel[0]/sw*w,y=lm.mapPixel[1]/sh*h;
    mapCtx.fillStyle=lm.id==='triangle-hill'?'#ffdf63':'#d9e5dd'; mapCtx.beginPath(); mapCtx.arc(x,y,3,0,Math.PI*2); mapCtx.fill();
  }
  const cx=centerMapX/sw*w, cy=centerMapY/sh*h;
  const bw=cropSize/meta.worldWidthMeters*w, bh=cropSize/meta.worldDepthMeters*h;
  mapCtx.fillStyle='rgba(255,204,70,.14)'; mapCtx.fillRect(cx-bw/2,cy-bh/2,bw,bh);
  mapCtx.strokeStyle='#ffcc46'; mapCtx.lineWidth=2; mapCtx.strokeRect(cx-bw/2,cy-bh/2,bw,bh);
  mapCtx.strokeStyle='#fff';mapCtx.lineWidth=1;mapCtx.beginPath();mapCtx.moveTo(cx-6,cy);mapCtx.lineTo(cx+6,cy);mapCtx.moveTo(cx,cy-6);mapCtx.lineTo(cx,cy+6);mapCtx.stroke();
}
function clearTerrain(){
  if(terrainMesh){terrainGroup.remove(terrainMesh);terrainMesh.geometry.dispose();terrainMesh.material.dispose();terrainMesh=null}
  if(grid){scene.remove(grid);grid.geometry.dispose();grid.material.dispose();grid=null}
}
function buildTerrain(){
  clearTerrain(); clampCenter(); drawMap();
  const [centerX,centerZ]=mapToGrid(centerMapX,centerMapY);
  const cellX=meta.worldWidthMeters/(n-1), cellZ=meta.worldDepthMeters/(n-1);
  const segments=Math.min(192,Math.max(96,Math.round(cropSize/1.5)));
  const g=new THREE.PlaneGeometry(cropSize,cropSize,segments,segments); g.rotateX(-Math.PI/2);
  const pos=g.attributes.position, sampled=new Float32Array(pos.count); let min=Infinity,max=-Infinity;
  for(let i=0;i<pos.count;i++){
    const gx=centerX+pos.getX(i)/cellX, gz=centerZ+pos.getZ(i)/cellZ;
    const value=bilinear(heights,n,gx,gz); sampled[i]=value; min=Math.min(min,value); max=Math.max(max,value);
  }
  const colors=new Float32Array(pos.count*3), color=new THREE.Color();
  for(let i=0;i<pos.count;i++) pos.setY(i,(sampled[i]-min)*verticalScale);
  pos.needsUpdate=true; g.computeVertexNormals();
  const normal=g.attributes.normal;
  for(let i=0;i<pos.count;i++){
    const slope=THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(normal.getY(i),-1,1)));
    const e=(sampled[i]-min)/Math.max(.001,max-min);
    const noise=.5+.5*Math.sin(pos.getX(i)*.09+Math.sin(pos.getZ(i)*.07))*Math.cos(pos.getZ(i)*.08);
    color.copy(colorFor(slope,e,noise)); colors[i*3]=color.r; colors[i*3+1]=color.g; colors[i*3+2]=color.b;
  }
  g.setAttribute('color',new THREE.BufferAttribute(colors,3)); g.computeBoundingBox(); g.computeBoundingSphere();
  terrainMesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:0}));
  terrainMesh.userData={sampledHeights:sampled,minimumHeight:min,maximumHeight:max}; terrainMesh.receiveShadow=true; terrainMesh.castShadow=true; terrainGroup.add(terrainMesh);
  grid=new THREE.GridHelper(cropSize,Math.round(cropSize/10),0xe7d894,0xb5ab80); grid.position.y=.08; grid.visible=document.querySelector('#grid').classList.contains('active'); scene.add(grid);
  const triangle=meta.landmarks.find(x=>x.id==='triangle-hill');
  const dx=(centerMapX-triangle.mapPixel[0])/meta.sourceMapPixels[0]*meta.worldWidthMeters;
  const dz=(centerMapY-triangle.mapPixel[1])/meta.sourceMapPixels[1]*meta.worldDepthMeters;
  document.querySelector('#coord').textContent=`Center offset: ${dx>=0?'+':''}${dx.toFixed(0)} m east, ${dz>=0?'+':''}${dz.toFixed(0)} m south`;
  diag.innerHTML=`<span class="ok">DEM loaded</span><br>Crop: ${cropSize} × ${cropSize} m<br>Centre pixel: ${centerMapX.toFixed(1)}, ${centerMapY.toFixed(1)}<br>Vertices: ${pos.count.toLocaleString()}<br>Elevation: ${min.toFixed(1)}–${max.toFixed(1)} m<br>Relief span: ${(max-min).toFixed(1)} m<br>Canonical samples changed: 0`;
  setStatus(`T-001 crop updated — ${cropSize} m area, ${(max-min).toFixed(1)} m relief.`); setView('overview');
}
function rebuildVertical(){
  if(!terrainMesh)return; const p=terrainMesh.geometry.attributes.position, sampled=terrainMesh.userData.sampledHeights, minimum=terrainMesh.userData.minimumHeight;
  for(let i=0;i<p.count;i++)p.setY(i,(sampled[i]-minimum)*verticalScale);
  p.needsUpdate=true; terrainMesh.geometry.computeVertexNormals(); terrainMesh.geometry.computeBoundingBox(); terrainMesh.geometry.computeBoundingSphere(); setView('overview');
}
function setView(name){
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  const relief=terrainMesh?.geometry?.boundingBox?.max.y||20, d=cropSize;
  const targetY=Math.max(2,relief*.34);
  const presets={overview:[[d*.72,Math.max(d*.34,relief*.9),d*.72],[0,targetY,0]],eye:[[d*.38,Math.max(7,relief*.22),d*.38],[0,targetY*.55,0]],drone:[[0,Math.max(45,relief*1.2),d*.55],[0,targetY*.45,0]],top:[[0,Math.max(d*1.1,relief*2.2),.01],[0,0,0]]};
  const [p,t]=presets[name]||presets.overview; camera.position.set(...p); controls.target.set(...t); controls.update();
}
function updateLighting(){
  const az=THREE.MathUtils.degToRad(+document.querySelector('#sun').value), cloud=+document.querySelector('#cloud').value/100;
  sun.position.set(Math.sin(az)*cropSize*1.4,Math.max(100,cropSize*.8),Math.cos(az)*cropSize*1.4); sun.intensity=3.5-cloud*1.65; hemi.intensity=1.05+cloud*.75; renderer.toneMappingExposure=.95+cloud*.18;
  const extent=cropSize*.8; Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:1,far:cropSize*4}); sun.shadow.camera.updateProjectionMatrix();
}
async function initialize(){
  const [mr,hr]=await Promise.all([fetch('./public/data/terrain-meta.json',{cache:'no-store'}),fetch('./public/data/elevation-512-f32le.bin',{cache:'no-store'})]);
  if(!mr.ok)throw new Error(`terrain-meta.json returned ${mr.status}`); if(!hr.ok)throw new Error(`elevation binary returned ${hr.status}`);
  meta=await mr.json(); heights=new Float32Array(await hr.arrayBuffer()); n=Number(meta.gridSize);
  if(heights.length!==n*n)throw new Error(`DEM count mismatch: expected ${n*n}, got ${heights.length}`);
  hillshade=new Image(); hillshade.onload=drawMap; hillshade.src='./public/textures/hillshade.png';
  buildTerrain();
}

document.querySelector('#sun').oninput=e=>{document.querySelector('#sunV').textContent=e.target.value+'°';updateLighting()};
document.querySelector('#cloud').oninput=e=>{document.querySelector('#cloudV').textContent=e.target.value+'%';updateLighting()};
document.querySelector('#vertical').oninput=e=>{verticalScale=+e.target.value/100;document.querySelector('#verticalV').textContent=verticalScale.toFixed(2)+'×';rebuildVertical()};
document.querySelector('#cropSize').oninput=e=>{cropSize=+e.target.value;document.querySelector('#cropSizeV').textContent=cropSize+' m'};
document.querySelector('#cropSize').onchange=()=>{buildTerrain();updateLighting()};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{const [x,y]=b.dataset.preset.split(',').map(Number);centerMapX=x;centerMapY=y;buildTerrain();updateLighting()});
document.querySelector('#reset').onclick=()=>setView('overview');
document.querySelector('#grid').onclick=e=>{if(grid)grid.visible=!grid.visible;e.target.classList.toggle('active',grid?.visible)};
let dragging=false;
function chooseFromMap(e){
  const r=mapCanvas.getBoundingClientRect(); const x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
  centerMapX=x*meta.sourceMapPixels[0]; centerMapY=y*meta.sourceMapPixels[1]; clampCenter(); drawMap();
}
mapCanvas.addEventListener('pointerdown',e=>{dragging=true;mapCanvas.setPointerCapture(e.pointerId);chooseFromMap(e)});
mapCanvas.addEventListener('pointermove',e=>{if(dragging)chooseFromMap(e)});
mapCanvas.addEventListener('pointerup',e=>{dragging=false;chooseFromMap(e);buildTerrain();updateLighting()});
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
updateLighting();
try{await initialize()}catch(error){console.error(error);setStatus('Reconstruction failed: '+error.message,true);diag.textContent=error.stack||error.message}
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
