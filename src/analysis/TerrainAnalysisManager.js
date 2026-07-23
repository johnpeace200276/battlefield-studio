import * as THREE from '../../vendor/three/three.module.js';

const clamp01=v=>Math.max(0,Math.min(1,v));
const smooth=(a,b,v)=>THREE.MathUtils.smoothstep(v,a,b);
const invSmooth=(a,b,v)=>1-THREE.MathUtils.smoothstep(v,a,b);

export class TerrainAnalysisManager {
  constructor({renderer,camera,controls,terrain,status,onResult}) {
    this.renderer=renderer; this.camera=camera; this.controls=controls; this.terrain=terrain; this.status=status; this.onResult=onResult;
    this.enabled=false; this.tool='probe'; this.raycaster=new THREE.Raycaster(); this.pointer=new THREE.Vector2();
    this.points=[]; this.group=new THREE.Group(); this.group.name='Terrain analysis'; terrain.scene.add(this.group);
    this.cursor=this.makeMarker(0xff3344,5); this.cursor.visible=false; this.group.add(this.cursor);
    this.overlay='none'; this.originalMaterial=null; this.overlayMaterial=null; this.metrics=null; this.displayRanges=new Map();
    this.onMove=e=>this.pointerMove(e); this.onClick=e=>this.click(e);
    renderer.domElement.addEventListener('pointermove',this.onMove);
    renderer.domElement.addEventListener('click',this.onClick);
  }
  makeMarker(color,radius=7){const g=new THREE.SphereGeometry(radius,16,10);const m=new THREE.MeshBasicMaterial({color,depthTest:false});const mesh=new THREE.Mesh(g,m);mesh.renderOrder=20;return mesh}
  setEnabled(v){this.enabled=!!v;this.cursor.visible=false;if(!this.enabled)this.setOverlay('none');if(this.enabled)this.status.textContent='Terrain Analysis active — choose a diagnostic overlay, Probe, or Measure.'}
  setTool(tool){this.tool=tool;this.clear();this.status.textContent=tool==='probe'?'Probe: click terrain for elevation, slope, aspect and map coordinates.':'Measure: click point A, then point B.'}
  terrainHit(e){const rect=this.renderer.domElement.getBoundingClientRect();this.pointer.x=((e.clientX-rect.left)/rect.width)*2-1;this.pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;this.raycaster.setFromCamera(this.pointer,this.camera);return this.terrain.raycast(this.raycaster)}
  pointerMove(e){if(!this.enabled)return;const hit=this.terrainHit(e);if(!hit){this.cursor.visible=false;return}this.cursor.visible=true;this.cursor.position.copy(hit.point).add(new THREE.Vector3(0,5,0));}
  click(e){if(!this.enabled||e.button!==0)return;const hit=this.terrainHit(e);if(!hit)return;e.preventDefault();e.stopPropagation();const p=hit.point.clone();if(this.tool==='probe')this.probe(p);else this.measure(p)}
  probe(p){this.clear(false);const marker=this.makeMarker(0x00e5ff,8);marker.position.copy(p).add(new THREE.Vector3(0,7,0));this.group.add(marker);const elevation=this.terrain.elevationAtWorld(p.x,p.z);const masterElevation=this.terrain.elevationAtWorld(p.x,p.z,true);const slope=this.terrain.slopeDegreesAtWorld(p.x,p.z);const aspect=this.terrain.aspectDegreesAtWorld(p.x,p.z);const map=this.terrain.mapPixelFromWorld(p.x,p.z);const result={kind:'probe',x:p.x,z:p.z,elevation,masterElevation,slope,aspect,aspectName:this.aspectName(aspect),mapX:map[0],mapY:map[1]};
    const metrics=this.buildMetrics();
    const r=Number(this.terrain.meta.gridSize), gx=Math.max(0,Math.min(r-1,Math.round((map[0]/Math.max(1,this.terrain.meta.sourceWidth-1))*(r-1)))), gz=Math.max(0,Math.min(r-1,Math.round((map[1]/Math.max(1,this.terrain.meta.sourceHeight-1))*(r-1)))), i=gz*r+gx;
    const geologyNames=['Massive granite','Fractured granite','Exposed bedrock','Talus','Thin soil','Deep soil'];
    result.basinId=Math.round(metrics.watershed[i]||0);result.ridgeDistance=metrics.ridgeDistance[i];result.valleyDistance=metrics.valleyDistance[i];result.geology=geologyNames[Math.max(0,Math.min(5,Math.round(metrics.geologyClass[i])-1))];result.confidence=metrics.geologyConfidence[i];result.mobility=metrics.mobility[i];result.military=metrics.militarySynthesis[i];result.landform=metrics.peak[i]>.55?'Peak/knob':metrics.saddle[i]>.55?'Saddle':metrics.ridge[i]>.2?'Ridge':metrics.drainage[i]>.35?'Valley/reentrant':'Slope';
    this.onResult?.(result);this.status.textContent=`Elevation ${elevation.toFixed(1)} m | ${result.landform} | basin ${result.basinId}`}
  measure(p){const marker=this.makeMarker(this.points.length?0xffcc00:0x00ff88,8);marker.position.copy(p).add(new THREE.Vector3(0,7,0));this.group.add(marker);this.points.push(p);if(this.points.length===1){this.status.textContent='Point A set. Click point B.';this.onResult?.({kind:'measure-start',point:p});return}const [a,b]=this.points;const geo=new THREE.BufferGeometry().setFromPoints([a.clone().add(new THREE.Vector3(0,8,0)),b.clone().add(new THREE.Vector3(0,8,0))]);const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xffcc00,depthTest:false}));line.renderOrder=20;this.group.add(line);const horizontal=Math.hypot(b.x-a.x,b.z-a.z);const ea=this.terrain.elevationAtWorld(a.x,a.z),eb=this.terrain.elevationAtWorld(b.x,b.z);const elevationDifference=eb-ea;const slopeAngle=THREE.MathUtils.radToDeg(Math.atan2(Math.abs(elevationDifference),horizontal||1));const surfaceDistance=Math.hypot(horizontal,elevationDifference);const bearing=(THREE.MathUtils.radToDeg(Math.atan2(b.x-a.x,-(b.z-a.z)))+360)%360;const result={kind:'measure',horizontal,surfaceDistance,elevationA:ea,elevationB:eb,elevationDifference,slopeAngle,bearing};this.onResult?.(result);this.status.textContent=`Distance ${horizontal.toFixed(1)} m | Δelev ${elevationDifference.toFixed(1)} m | bearing ${bearing.toFixed(1)}°`;this.points=[]}
  aspectName(deg){const names=['N','NE','E','SE','S','SW','W','NW'];return names[Math.round(deg/45)%8]}

  buildMetrics(){
    if(this.metrics)return this.metrics;
    this.displayRanges.clear();
    const {geometry,meta}=this.terrain;
    const pos=geometry.attributes.position;
    const n=pos.count;
    const r=Number(meta.gridSize);
    const stepX=meta.worldWidthMeters/(r-1);
    const stepZ=meta.worldDepthMeters/(r-1);
    const idx=(x,z)=>z*r+x;
    const inside=(x,z)=>x>=0&&z>=0&&x<r&&z<r;
    const clampCell=(x,z)=>idx(Math.max(0,Math.min(r-1,x)),Math.max(0,Math.min(r-1,z)));

    const raw=new Float32Array(n);
    for(let i=0;i<n;i++)raw[i]=this.terrain.elevationAtWorld(pos.getX(i),pos.getZ(i),true);

    // Gentle multi-pass smoothing suppresses interpolation speckle without changing the protected DEM.
    let smoothH=raw.slice();
    for(let pass=0;pass<2;pass++){
      const out=new Float32Array(n);
      for(let z=0;z<r;z++)for(let x=0;x<r;x++){
        let sum=0,w=0;
        for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
          const ww=(dx===0&&dz===0)?4:(dx===0||dz===0?2:1);
          sum+=smoothH[clampCell(x+dx,z+dz)]*ww; w+=ww;
        }
        out[idx(x,z)]=sum/w;
      }
      smoothH=out;
    }

    const slope=new Float32Array(n),aspect=new Float32Array(n),curvature=new Float32Array(n);
    const ridge=new Float32Array(n),drainage=new Float32Array(n),cliff=new Float32Array(n),scree=new Float32Array(n),vegetation=new Float32Array(n),defensive=new Float32Array(n),elevation=raw.slice();
    const ridgeDistance=new Float32Array(n),valleyDistance=new Float32Array(n),streamOrder=new Float32Array(n),geologyConfidence=new Float32Array(n),ridgeHierarchy=new Float32Array(n),watershed=new Float32Array(n),watershedBoundary=new Float32Array(n),peak=new Float32Array(n),saddle=new Float32Array(n),mobility=new Float32Array(n),militarySynthesis=new Float32Array(n);
    const massiveGranite=new Float32Array(n),fracturedGranite=new Float32Array(n),bedrock=new Float32Array(n),talus=new Float32Array(n),thinSoil=new Float32Array(n),deepSoil=new Float32Array(n),geologyClass=new Float32Array(n);
    const tpi=new Float32Array(n),tpiSmall=new Float32Array(n),tpiMedium=new Float32Array(n),tpiLarge=new Float32Array(n),rugged=new Float32Array(n),localRelief=new Float32Array(n),convexity=new Float32Array(n),concavity=new Float32Array(n),valleyHierarchy=new Float32Array(n),flowTo=new Int32Array(n),flowAccum=new Float32Array(n);
    flowTo.fill(-1); flowAccum.fill(1);
    let minCurv=Infinity,maxCurv=-Infinity;

    for(let z=0;z<r;z++)for(let x=0;x<r;x++){
      const i=idx(x,z),h=smoothH[i];
      const hL=smoothH[clampCell(x-1,z)],hR=smoothH[clampCell(x+1,z)],hD=smoothH[clampCell(x,z-1)],hU=smoothH[clampCell(x,z+1)];
      const dx=(hR-hL)/(2*stepX),dz=(hU-hD)/(2*stepZ);
      slope[i]=THREE.MathUtils.radToDeg(Math.atan(Math.hypot(dx,dz)));
      aspect[i]=(THREE.MathUtils.radToDeg(Math.atan2(-dx,dz))+360)%360;
      const c=(hL+hR-2*h)/(stepX*stepX)+(hD+hU-2*h)/(stepZ*stepZ);
      curvature[i]=c; minCurv=Math.min(minCurv,c); maxCurv=Math.max(maxCurv,c);

      const neighbourhood=(rad)=>{let sum=0,sum2=0,count=0,minV=Infinity,maxV=-Infinity;for(let dz2=-rad;dz2<=rad;dz2++)for(let dx2=-rad;dx2<=rad;dx2++){if(dx2*dx2+dz2*dz2>rad*rad)continue;const v=smoothH[clampCell(x+dx2,z+dz2)];sum+=v;sum2+=v*v;minV=Math.min(minV,v);maxV=Math.max(maxV,v);count++;}return [sum/count,Math.sqrt(Math.max(0,sum2/count-(sum/count)*(sum/count))),minV,maxV]};
      const [meanS,roughS]=neighbourhood(2),[meanM,roughM,minM,maxM]=neighbourhood(5),[meanL,roughL,minL,maxL]=neighbourhood(10);
      tpiSmall[i]=h-meanS;tpiMedium[i]=h-meanM;tpiLarge[i]=h-meanL;tpi[i]=.50*tpiSmall[i]+.32*tpiMedium[i]+.18*tpiLarge[i];// Multi-scale relative elevation: broad crests and knobs are high, valley floors remain low.
      // Unlike local range, this does not simply reproduce slope on a smooth inclined plane.
      const reliefS=Math.max(0,h-meanS),reliefM=Math.max(0,h-meanM),reliefL=Math.max(0,h-meanL);
      localRelief[i]=.18*reliefS+.34*reliefM+.48*reliefL;
      // True surface roughness proxy: high-frequency residual and scale disagreement.
      // A smooth but steep plane has almost no residual, while broken rock and gullied ground remain rough.
      rugged[i]=.52*Math.abs(h-meanS)+.30*Math.abs(meanS-meanM)+.18*Math.abs(meanM-meanL);

      let best=-1,bestDrop=0;
      for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++){
        if(!ox&&!oz)continue; const nx=x+ox,nz=z+oz;if(!inside(nx,nz))continue;
        const j=idx(nx,nz),dist=Math.hypot(ox*stepX,oz*stepZ),drop=(h-smoothH[j])/dist;
        if(drop>bestDrop){bestDrop=drop;best=j}
      }
      flowTo[i]=best;
    }

    // Fill single-cell and shallow interpolation pits, then rebuild D8 directions.
    const filledH=smoothH.slice();
    for(let pass=0;pass<12;pass++){
      let changed=0;
      for(let z=1;z<r-1;z++)for(let x=1;x<r-1;x++){
        const i=idx(x,z);let minN=Infinity;
        for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++)if(ox||oz)minN=Math.min(minN,filledH[idx(x+ox,z+oz)]);
        if(filledH[i]<minN){filledH[i]=minN+0.001;changed++;}
      }
      if(!changed)break;
    }
    flowTo.fill(-1);flowAccum.fill(1);
    for(let z=0;z<r;z++)for(let x=0;x<r;x++){
      const i=idx(x,z),h=filledH[i];let best=-1,bestDrop=0;
      for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++){
        if(!ox&&!oz)continue;const nx=x+ox,nz=z+oz;if(!inside(nx,nz))continue;
        const j=idx(nx,nz),dist=Math.hypot(ox*stepX,oz*stepZ),drop=(h-filledH[j])/dist;
        if(drop>bestDrop){bestDrop=drop;best=j}
      }
      flowTo[i]=best;
    }

    // D8 flow accumulation: high cells contribute to the steepest lower neighbour.
    const order=Array.from({length:n},(_,i)=>i).sort((a,b)=>filledH[b]-filledH[a]);
    for(const i of order){const j=flowTo[i];if(j>=0)flowAccum[j]+=flowAccum[i]}
    let maxFlow=1;for(const v of flowAccum)maxFlow=Math.max(maxFlow,v);
    const logMax=Math.log1p(maxFlow);
    const absCurv=Math.max(Math.abs(minCurv),Math.abs(maxCurv),1e-6);
    const emin=meta.elevationMinMeters,erange=Math.max(1,meta.elevationMaxMeters-emin);

    // Thin ridge crests using local non-maximum suppression over a topographic-position field.
    for(let z=0;z<r;z++)for(let x=0;x<r;x++){
      const i=idx(x,z),s=slope[i],c=curvature[i]/absCurv,e01=clamp01((raw[i]-emin)/erange);
      const ridgeScore=clamp01(.34*clamp01((tpiSmall[i]-.08)/1.8)+.38*clamp01((tpiMedium[i]-.22)/4.6)+.28*clamp01((tpiLarge[i]-.50)/10));
      // Direction-aware non-maximum suppression keeps connected one-cell crest lines instead of isolated dots.
      const gx=tpi[clampCell(x+1,z)]-tpi[clampCell(x-1,z)],gz=tpi[clampCell(x,z+1)]-tpi[clampCell(x,z-1)];
      const ax=Math.abs(gx),az=Math.abs(gz);let a1,a2;
      if(ax>az*2){a1=clampCell(x-1,z);a2=clampCell(x+1,z)}else if(az>ax*2){a1=clampCell(x,z-1);a2=clampCell(x,z+1)}else if(gx*gz>=0){a1=clampCell(x-1,z-1);a2=clampCell(x+1,z+1)}else{a1=clampCell(x-1,z+1);a2=clampCell(x+1,z-1)}
      const localMax=tpi[i]>=tpi[a1]-.015&&tpi[i]>=tpi[a2]-.015;
      ridge[i]=localMax?clamp01(ridgeScore*(.24+.76*smooth(2,21,s))*(.34+.66*e01)):0;

      const flowN=clamp01(Math.log1p(flowAccum[i])/logMax);
      drainage[i]=clamp01(smooth(.16,.66,flowN)*(.38+.62*smooth(.015,.24,-c))*(1-smooth(36,53,s)));
      streamOrder[i]=flowN>.80?1:flowN>.62?.75:flowN>.45?.50:flowN>.28?.25:0;
      const rockBreak=smooth(.8,4.5,rugged[i]);
      cliff[i]=clamp01(smooth(31,53,s)*(.50+.32*rockBreak+.18*smooth(.03,.30,c)));
    }

    // Gravity-derived scree: propagate cliff source downslope along the D8 network.
    let talusFlow=cliff.slice();
    for(let pass=0;pass<14;pass++){
      const next=talusFlow.slice();
      for(const i of order){
        const j=flowTo[i];
        if(j>=0){
          const carried=talusFlow[i]*0.88;
          next[j]=Math.max(next[j],carried);
          // Lateral diffusion creates depositional fans instead of one-cell drainage stripes.
          const jx=j%r,jz=Math.floor(j/r);
          for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++){
            if(!ox&&!oz)continue;const nx=jx+ox,nz=jz+oz;if(!inside(nx,nz))continue;
            next[idx(nx,nz)]=Math.max(next[idx(nx,nz)],carried*0.68);
          }
        }
      }
      talusFlow=next;
    }

    // Chamfer distance maps from ridge and valley skeletons (metres).
    const cellM=(stepX+stepZ)*.5,INF=1e9;
    ridgeDistance.fill(INF);valleyDistance.fill(INF);
    for(let i=0;i<n;i++){if(ridge[i]>.10)ridgeDistance[i]=0;if(drainage[i]>.24)valleyDistance[i]=0;}
    const relax=(arr,forward)=>{const z0=forward?0:r-1,z1=forward?r:-1,zd=forward?1:-1;const x0=forward?0:r-1,x1=forward?r:-1,xd=forward?1:-1;let changed=0;for(let z=z0;z!==z1;z+=zd)for(let x=x0;x!==x1;x+=xd){const i=idx(x,z),before=arr[i];for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++){if(!ox&&!oz)continue;const nx=x+ox,nz=z+oz;if(!inside(nx,nz))continue;arr[i]=Math.min(arr[i],arr[idx(nx,nz)]+Math.hypot(ox*stepX,oz*stepZ));}if(arr[i]<before-.001)changed++;}return changed};
    // Continue until the chamfer solution reaches the whole grid. Four passes left remote cells stale.
    for(let pass=0;pass<64;pass++){const changed=relax(ridgeDistance,true)+relax(ridgeDistance,false)+relax(valleyDistance,true)+relax(valleyDistance,false);if(!changed)break;}

    // Terrain topology: ridge hierarchy, watershed basins, peaks and saddles.
    for(let i=0;i<n;i++){ridgeHierarchy[i]=ridge[i]>.42?1:ridge[i]>.22?.72:ridge[i]>.09?.38:0;valleyHierarchy[i]=streamOrder[i]>.74?1:streamOrder[i]>.49?.72:streamOrder[i]>.24?.42:drainage[i]>.18?.20:0;}
    const outletLabel=new Int32Array(n);outletLabel.fill(-1);let nextBasin=1;
    const resolveBasin=(start)=>{let i=start;const path=[];const seen=new Set();while(i>=0&&outletLabel[i]<0&&!seen.has(i)){seen.add(i);path.push(i);i=flowTo[i]}let label;if(i>=0&&outletLabel[i]>0)label=outletLabel[i];else label=nextBasin++;for(const k of path)outletLabel[k]=label;return label};
    const basinCounts=new Map();for(let i=0;i<n;i++){const b=resolveBasin(i);watershed[i]=b;basinCounts.set(b,(basinCounts.get(b)||0)+1)}
    // Merge tiny basins repeatedly using neighbourhood-majority voting. This preserves basin IDs for probing,
    // but removes single-cell stripes and staircase noise from the diagnostic display.
    for(let pass=0;pass<8;pass++){
      const next=watershed.slice();
      for(let z=1;z<r-1;z++)for(let x=1;x<r-1;x++){
        const i=idx(x,z),votes=new Map();
        for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++){const b=Math.round(watershed[idx(x+ox,z+oz)]);votes.set(b,(votes.get(b)||0)+(ox===0&&oz===0?3:1));}
        let best=Math.round(watershed[i]),bv=-1;for(const [k,v] of votes)if(v>bv){best=k;bv=v}next[i]=best;
      }
      watershed.set(next);
    }
    for(let z=1;z<r-1;z++)for(let x=1;x<r-1;x++){
      const i=idx(x,z),b=Math.round(watershed[i]);let edge=0;
      for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++)if(ox||oz)if(Math.round(watershed[idx(x+ox,z+oz)])!==b)edge++;
      watershedBoundary[i]=clamp01(edge/3);
    }

    // Multi-scale summit/knob and saddle candidates, then non-maximum suppression to compact points.
    const peakRaw=new Float32Array(n),saddleRaw=new Float32Array(n);
    for(let z=3;z<r-3;z++)for(let x=3;x<r-3;x++){
      const i=idx(x,z),h=smoothH[i];let higher=0,lower=0;for(let oz=-3;oz<=3;oz++)for(let ox=-3;ox<=3;ox++){if(!ox&&!oz)continue;const v=smoothH[idx(x+ox,z+oz)];if(h>v+.28)lower++;if(h<v-.28)higher++;}
      const major=clamp01((tpiLarge[i]-1.2)/10),minor=clamp01((tpiMedium[i]-.45)/4),micro=clamp01((tpiSmall[i]-.10)/1.5);
      peakRaw[i]=clamp01((.42*major+.36*minor+.22*micro)*clamp01((lower-20)/18)*(1-smooth(34,48,slope[i])));
      const ns=tpiMedium[idx(x,z-3)]*tpiMedium[idx(x,z+3)]<0,ew=tpiMedium[idx(x-3,z)]*tpiMedium[idx(x+3,z)]<0;
      saddleRaw[i]=clamp01(clamp01((Math.min(higher,lower)-12)/14)*(ns||ew?1:.12)*clamp01(1-Math.abs(tpiMedium[i])/2.4)*smooth(1,18,slope[i])*(1-smooth(28,42,slope[i])));
    }
    const suppress=(src,dst,rad,threshold)=>{for(let z=rad;z<r-rad;z++)for(let x=rad;x<r-rad;x++){const i=idx(x,z),v=src[i];if(v<threshold)continue;let keep=true;for(let oz=-rad;oz<=rad&&keep;oz++)for(let ox=-rad;ox<=rad;ox++){if(!ox&&!oz)continue;if(src[idx(x+ox,z+oz)]>v){keep=false;break}}if(keep){dst[i]=v;for(let oz=-1;oz<=1;oz++)for(let ox=-1;ox<=1;ox++)dst[idx(x+ox,z+oz)]=Math.max(dst[idx(x+ox,z+oz)],v*.72);}}};
    suppress(peakRaw,peak,4,.28);suppress(saddleRaw,saddle,5,.30);

    for(let i=0;i<n;i++){
      const s=slope[i],e01=clamp01((raw[i]-emin)/erange);
      const north=Math.max(0,Math.cos(THREE.MathUtils.degToRad(aspect[i])));
      const ruggedN=smooth(.7,4.8,rugged[i]);
      const convex=clamp01(.5+curvature[i]/(2*absCurv));
      const concave=1-convex;convexity[i]=convex;concavity[i]=concave;
      const belowSource=clamp01(talusFlow[i]-cliff[i]*.28);
      const apronSlope=smooth(8,17,s)*(1-smooth(32,44,s));
      scree[i]=clamp01(belowSource*apronSlope*(.42+.40*concave+.18*smooth(.18,1.8,rugged[i])));

      // Geological material classification. These are mutually competing suitability fields,
      // derived from landform, ruggedness, slope and gravity rather than random placement.
      massiveGranite[i]=clamp01((.18+.34*invSmooth(0,55,ridgeDistance[i])+.24*ridge[i]+.24*convex)*smooth(10,29,s)*(1-ruggedN*.48)*(1-drainage[i]*.94));
      fracturedGranite[i]=clamp01((.10+.16*invSmooth(0,90,ridgeDistance[i])+.36*cliff[i]+.38*ruggedN)*smooth(12,38,s)*(1-scree[i]*.62));
      bedrock[i]=clamp01(smooth(20,42,s)*(.18+.28*convex+.18*e01+.22*invSmooth(0,95,ridgeDistance[i])+.14*ruggedN)*(1-scree[i]*.78));
      talus[i]=clamp01((.72*scree[i]+.28*belowSource)*(.46+.24*ruggedN+.30*concave)*(1-cliff[i]*.28));
      thinSoil[i]=clamp01((1-smooth(30,43,s))*(.20+.26*invSmooth(0,95,ridgeDistance[i])+.26*convex+.12*e01+.16*(1-ruggedN))*(1-drainage[i]*.60)*(1-bedrock[i]*.80));
      deepSoil[i]=clamp01((1-smooth(17,31,s))*(.16+.38*drainage[i]+.24*concave+.22*invSmooth(0,130,valleyDistance[i]))*(1-ridge[i]*.86)*(1-bedrock[i]*.92));

      // Winner-takes-most categorical class, encoded 1..6 for the composite geology overlay.
      const scores=[massiveGranite[i],fracturedGranite[i],bedrock[i],talus[i],thinSoil[i],deepSoil[i]];
      let winner=0,best=-1,second=-1;for(let k=0;k<scores.length;k++){const v=scores[k];if(v>best){second=best;best=v;winner=k}else if(v>second)second=v}
      geologyClass[i]=winner+1;geologyConfidence[i]=clamp01((best-second)/Math.max(.08,best));

      vegetation[i]=clamp01((1-smooth(23,43,s))*(.48+.28*north)*(1-ridge[i]*.55)*(1-bedrock[i]*.78)*(1-fracturedGranite[i]*.62)*(1-talus[i]*.72)*(.45+.55*Math.max(thinSoil[i],deepSoil[i])));
      const idealSlope=smooth(7,18,s)*(1-smooth(31,43,s));
      defensive[i]=clamp01(ridge[i]*.42+idealSlope*.18+smooth(.58,.88,e01)*.18+(1-drainage[i])*.10+(1-vegetation[i])*.05+ruggedN*.07);
      mobility[i]=clamp01((1-smooth(19,47,s))*(1-cliff[i])*(1-talus[i]*.75)*(.62+.38*(1-ruggedN)));
      const reverseSlope=clamp01((1-ridge[i])*(.55+.45*concave)*invSmooth(4,18,ridgeDistance[i]));
      militarySynthesis[i]=clamp01(.28*defensive[i]+.19*ridgeHierarchy[i]+.15*reverseSlope+.13*(1-drainage[i])+.12*mobility[i]+.08*(1-vegetation[i])+.05*ruggedN);
    }
    this.metrics={slope,aspect,curvature,ridge,drainage,cliff,scree,vegetation,defensive,elevation,massiveGranite,fracturedGranite,bedrock,talus,thinSoil,deepSoil,geologyClass,geologyConfidence,ridgeDistance,valleyDistance,streamOrder,ridgeHierarchy,valleyHierarchy,watershed,watershedBoundary,peak,saddle,mobility,militarySynthesis,localRelief,roughness:rugged,convexity,concavity,minCurv,maxCurv};
    return this.metrics;
  }
  percentile(values,p){
    const finite=[];for(const v of values)if(Number.isFinite(v))finite.push(v);
    if(!finite.length)return 0;finite.sort((a,b)=>a-b);
    const k=Math.max(0,Math.min(finite.length-1,Math.round((finite.length-1)*p)));return finite[k];
  }
  displayValue(mode,value,m){
    // Sparse probability overlays used to be nearly black because every layer shared a fixed 0..1 ramp.
    // Use robust per-layer percentiles for display only; analytical values remain untouched.
    const adaptive=new Set(['ridge','drainage','cliff','scree','vegetation','defensive','massiveGranite','fracturedGranite','bedrock','talus','thinSoil','deepSoil','peak','saddle','localRelief','roughness']);
    if(!adaptive.has(mode))return clamp01(value);
    let range=this.displayRanges.get(mode);
    if(!range){const arr=m[mode],lo=this.percentile(arr,mode==='peak'||mode==='saddle'?.965:.08),hi=this.percentile(arr,.995);range=[lo,Math.max(lo+1e-6,hi)];this.displayRanges.set(mode,range)}
    const [lo,hi]=range;return clamp01((value-lo)/(hi-lo));
  }
  ramp(t,stops){t=clamp01(t);for(let i=1;i<stops.length;i++){if(t<=stops[i][0]){const a=stops[i-1],b=stops[i],u=(t-a[0])/(b[0]-a[0]||1);return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]),u)}}return new THREE.Color(stops.at(-1)[1])}
  overlayColor(mode,i,m){
    if(mode==='slope')return this.ramp(m.slope[i]/55,[[0,0x153b65],[.25,0x2ca25f],[.5,0xfee08b],[.75,0xf46d43],[1,0x7f0000]]);
    if(mode==='aspect')return new THREE.Color().setHSL(m.aspect[i]/360,.72,.50);
    if(mode==='curvature'){const scale=Math.max(Math.abs(m.minCurv),Math.abs(m.maxCurv),1e-6);const signed=Math.sign(m.curvature[i])*Math.pow(Math.abs(m.curvature[i]/scale),.45);const t=clamp01(.5+signed*.5);return this.ramp(t,[[0,0x006d8f],[.45,0xd8eef2],[.5,0xf7f3e8],[.55,0xf6d6c7],[1,0xc51b45]])}
    if(mode==='localRelief')return this.ramp(this.displayValue(mode,m.localRelief[i],m),[[0,0x17222b],[.32,0x3d6f78],[.68,0xd0b56b],[1,0xf4efe1]]);
    if(mode==='roughness')return this.ramp(this.displayValue(mode,m.roughness[i],m),[[0,0x151b18],[.30,0x466b50],[.65,0xb19055],[1,0xf0d2a0]]);
    if(mode==='convexity')return this.ramp(m.convexity[i],[[0,0x164b6e],[.5,0xe8e3d4],[1,0xc84d3a]]);
    if(mode==='concavity')return this.ramp(m.concavity[i],[[0,0x6f2f2a],[.5,0xe8e3d4],[1,0x197c8c]]);
    if(mode==='valleyHierarchy'){const v=m.valleyHierarchy[i];return v>=.99?new THREE.Color(0xdff8ff):v>=.65?new THREE.Color(0x4fc3f7):v>=.35?new THREE.Color(0x1976a8):v>.08?new THREE.Color(0x24414e):new THREE.Color(0x111518)}
    if(mode==='ridgeDistance')return this.ramp(1-clamp01(m.ridgeDistance[i]/520),[[0,0x171d22],[.35,0x2a5f8a],[1,0xffe66d]]);
    if(mode==='valleyDistance')return this.ramp(1-clamp01(m.valleyDistance[i]/620),[[0,0x211b17],[.35,0x326b75],[1,0x66d9ff]]);
    if(mode==='streamOrder')return this.ramp(m.streamOrder[i],[[0,0x251c16],[.25,0x245b85],[.5,0x2f8fc6],[.75,0x69c8ec],[1,0xd9f5ff]]);
    if(mode==='geologyConfidence')return this.ramp(m.geologyConfidence[i],[[0,0x541f1f],[.5,0xd6a84b],[1,0x4fc46a]]);
    if(mode==='watershed'){const b=Math.round(m.watershed[i]),base=new THREE.Color().setHSL(((b*0.61803398875)%1),.34,.24);return base.lerp(new THREE.Color(0xbef7ff),m.watershedBoundary[i]);}
    if(mode==='ridgeHierarchy'){const v=m.ridgeHierarchy[i];return v>=.99?new THREE.Color(0xffffff):v>=.65?new THREE.Color(0xffb300):v>=.32?new THREE.Color(0x86c5da):new THREE.Color(0x111518)}
    if(mode==='peak')return this.ramp(this.displayValue(mode,m.peak[i],m),[[0,0x15191a],[.18,0x22251f],[.62,0xd8c85b],[1,0xfff176]]);
    if(mode==='saddle')return this.ramp(this.displayValue(mode,m.saddle[i],m),[[0,0x15191a],[.18,0x17262a],[.62,0x3da7bd],[1,0x7ce7ff]]);
    if(mode==='mobility')return this.ramp(m.mobility[i],[[0,0x4b1e1e],[.33,0xb85c38],[.66,0xd9c85f],[1,0x4fb06d]]);
    if(mode==='militarySynthesis')return this.ramp(m.militarySynthesis[i],[[0,0x16191e],[.25,0x34465f],[.5,0x9c7d3b],[.75,0xd05c45],[1,0xfff1a8]]);
    if(mode==='geologyClass'){
      const classes=[0x000000,0xb8b3a7,0x847b70,0x5e6468,0xb79a72,0x9a7b55,0x5f4a35];
      return new THREE.Color(classes[Math.max(1,Math.min(6,Math.round(m.geologyClass[i])))]);
    }
    const palettes={ridge:[0x101417,0xfff176],drainage:[0x111820,0x29b6f6],cliff:[0x15181b,0xff3d00],scree:[0x171512,0xffb74d],vegetation:[0x171a14,0x66e56f],defensive:[0x171318,0xff4fd8],massiveGranite:[0x161718,0xf2eee6],fracturedGranite:[0x171412,0xd7a27d],bedrock:[0x14181b,0xb0bec5],talus:[0x17140f,0xffc46b],thinSoil:[0x17120d,0xd99a4e],deepSoil:[0x140f0b,0x7b4a2e]};
    const v=this.displayValue(mode,m[mode][i],m);return this.ramp(v,[[0,palettes[mode][0]],[.12,palettes[mode][0]],[.55,new THREE.Color(palettes[mode][0]).lerp(new THREE.Color(palettes[mode][1]),.58).getHex()],[1,palettes[mode][1]]]);
  }
  setOverlay(mode='none'){
    this.overlay=mode;
    if(!this.terrain.mesh)return;
    if(mode==='none'){
      if(this.originalMaterial){this.terrain.mesh.material=this.originalMaterial;this.terrain.material.vertexColors=false;this.terrain.material.needsUpdate=true}
      this.status.textContent='Terrain analysis overlay cleared. Canonical DEM unchanged.'; return;
    }
    const m=this.buildMetrics(),geo=this.terrain.geometry,pos=geo.attributes.position; let colors=geo.getAttribute('color');
    if(!colors||colors.count!==pos.count){colors=new THREE.BufferAttribute(new Float32Array(pos.count*3),3);geo.setAttribute('color',colors)}
    for(let i=0;i<pos.count;i++){const c=this.overlayColor(mode,i,m);colors.setXYZ(i,c.r,c.g,c.b)} colors.needsUpdate=true;
    if(!this.originalMaterial)this.originalMaterial=this.terrain.mesh.material;
    if(!this.overlayMaterial)this.overlayMaterial=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
    this.terrain.mesh.material=this.overlayMaterial;
    const values=m[mode]; let mean=0,max=0;if(values){for(const v of values){mean+=v;max=Math.max(max,v)}mean/=values.length}
    let classStats=null;
    if(mode==='geologyClass'){
      const names=['Massive granite','Fractured granite','Exposed bedrock','Talus','Thin soil','Deep soil'];
      const counts=new Array(6).fill(0);for(const v of m.geologyClass)counts[Math.max(0,Math.min(5,Math.round(v)-1))]++;
      classStats=names.map((name,k)=>({name,percent:counts[k]*100/m.geologyClass.length}));
    }
    let topologyStats=null;if(mode==='watershed'){const ids=new Set(Array.from(m.watershed,v=>Math.round(v)));topologyStats={basins:ids.size}}else if(mode==='peak'||mode==='saddle'){let count=0;for(const v of m[mode])if(v>.55)count++;topologyStats={cells:count}}
    this.onResult?.({kind:'overlay',mode,mean,max,classStats,topologyStats,canonicalChanged:0});
    this.status.textContent=`${mode[0].toUpperCase()+mode.slice(1)} overlay active | canonical samples changed: 0`;
  }
  clear(removeCursor=true){for(const child of [...this.group.children]){if(child===this.cursor)continue;child.geometry?.dispose();child.material?.dispose();this.group.remove(child)}this.points=[];if(removeCursor)this.cursor.visible=false;this.onResult?.({kind:'clear'})}
}
