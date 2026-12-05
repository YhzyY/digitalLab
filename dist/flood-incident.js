'use strict';

globalThis.createFloodIncident=function(parent,station){
  const T=THREE,map=citySurveyMap;
  const root=new T.Group();root.name='river-flood-response';parent.add(root);
  const rings=new T.Group();root.add(rings);
  for(let i=0;i<2;i++){
    const ring=new T.Mesh(new T.RingGeometry(3.7,4.15,72),new T.MeshBasicMaterial({
      color:0xec3837,side:T.DoubleSide,transparent:true,depthTest:false,depthWrite:false,
    }));
    ring.rotation.x=-Math.PI/2;ring.position.fromArray(station.anchor);ring.position.y+=.24;
    ring.renderOrder=5;rings.add(ring);
  }

  // The banks widen between bridges. Under a bridge the channel stays below the deck.
  const vertices=[],uv=[],colors=[],indices=[];
  for(let z=map.extent.minZ;z<=map.extent.maxZ;z++){
    const bridgeDistance=Math.min(...map.roadsZ.map(road=>Math.abs(road-z)));
    const widen=T.MathUtils.smoothstep(bridgeDistance,6.7,11);
    const west=map.leftBank(z),east=map.rightBank(z);
    const dryWest=2.2+1.1*Math.sin(z*.18),dryEast=64.8-.4*Math.cos(z*.23);
    const outsideWest=T.MathUtils.lerp(west-1,dryWest,widen);
    const outsideEast=T.MathUtils.lerp(east+1,dryEast,widen);
    const row=[[outsideWest,.1],[T.MathUtils.lerp(outsideWest,west,.23),.55],[west,1],[east,1],
      [T.MathUtils.lerp(outsideEast,east,.23),.55],[outsideEast,.1]];
    const base=vertices.length/3;
    row.forEach(([x,depth],i)=>{
      const level=T.MathUtils.lerp(.53,1.88,widen);
      const h=(i===0||i===row.length-1)?T.MathUtils.lerp(level,map.groundElevation(x,z)+.06,widen):level;
      vertices.push(x,h,z);uv.push(x,z);
      const tint=new T.Color(0x83c9dc).lerp(new T.Color(0x226d9a),depth);
      colors.push(tint.r,tint.g,tint.b);
      if(base&&i){const k=base+i;indices.push(k-7,k-1,k,k-7,k,k-6);}
    });
  }
  const surface=new T.BufferGeometry();
  surface.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  surface.setAttribute('color',new T.Float32BufferAttribute(colors,3));surface.setIndex(indices);
  const water=new T.Mesh(surface,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.73,depthWrite:false,side:T.DoubleSide}));
  water.name='overbank-water';water.renderOrder=2;root.add(water);
  // The water texture moves independently of the shoreline, leaving the submerged ground visible.
  const waveSize=128,rgba=new Uint8Array(waveSize*waveSize*4);
  for(let i=0;i<waveSize*waveSize;i++){
    const u=i%waveSize*2*Math.PI/waveSize,v=Math.floor(i/waveSize)*2*Math.PI/waveSize;
    const crest=Math.max(0,Math.cos(6*v+1.3*Math.sin(2*u+v)+.65*Math.sin(3*u-v)));
    const shade=191+61*crest**6*(.58+.42*Math.cos(u+2*v));
    rgba.set([shade,shade,shade,255],i*4);
  }
  const waves=new T.DataTexture(rgba,waveSize,waveSize);
  waves.wrapS=waves.wrapT=T.RepeatWrapping;waves.repeat.set(.12,.15);waves.generateMipmaps=true;
  waves.minFilter=T.LinearMipmapLinearFilter;waves.magFilter=T.LinearFilter;waves.needsUpdate=true;water.material.map=waves;

  const operation=new T.Group();operation.name='bank-cordons';root.add(operation);
  // Stop at the edge of each bridge approach, leaving the carriageway open.
  const gap=7.6,spans=[];let from=map.extent.minZ;
  for(const z of map.roadsZ){spans.push([from,z-gap]);from=z+gap;}
  spans.push([from,map.extent.maxZ]);
  const lanes=[];
  for(const [low,high] of spans){
    const mid=(low+high)/2;
    for(const [x,drySide] of [[map.roadsX[2]+7.9,-1],[map.roadsX[3]-7.9,1]]){
      for(const end of [low,high])lanes.push({x,drySide,mid,end});
    }
  }
  const tapeMaterial=new T.MeshBasicMaterial({color:0xffd42d,side:T.DoubleSide});
  if(typeof document!=='undefined'){
    const tile=document.createElement('canvas');tile.width=512;tile.height=64;
    const ctx=tile.getContext('2d');ctx.fillStyle='#ffda27';ctx.fillRect(0,0,512,64);
    ctx.fillStyle='#181b18';
    for(let x=-48;x<185;x+=41){
      ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+21,0);ctx.lineTo(x+53,64);ctx.lineTo(x+32,64);ctx.fill();
    }
    ctx.font='900 52px sans-serif';ctx.fillText('CAUTION',242,52);
    const tapeMap=new T.CanvasTexture(tile);tapeMap.wrapS=T.RepeatWrapping;tapeMap.colorSpace=T.SRGBColorSpace;
    tapeMaterial.map=tapeMap;tapeMaterial.color.setHex(0xffffff);
  }
  const ground=(x,z)=>map.groundElevation(x,z)+.1;
  const posts=[],postSpacing=5;
  for(const lane of lanes){
    const {x,mid,end}=lane,dist=Math.abs(end-mid),height=ground(x,mid)+1.3;
    const tape=new T.Mesh(new T.PlaneGeometry(1,1),tapeMaterial);
    tape.rotation.y=-Math.sign(end-mid)*Math.PI/2;
    tape.position.set(x,height,mid);tape.scale.y=.60;
    lane.tape=tape;operation.add(tape);
    const count=Math.ceil(dist/postSpacing);
    for(let i=end>mid?0:1;i<=count;i++){
      const fraction=i/count,z=T.MathUtils.lerp(mid,end,fraction);
      posts.push({x,z,fraction});
    }
  }
  posts.sort((a,b)=>a.fraction-b.fraction);
  const dummy=new T.Object3D();
  const stakes=new T.InstancedMesh(new T.CylinderGeometry(.08,.11,1.56,8),
    new T.MeshLambertMaterial({color:0x574c34}),posts.length);
  posts.forEach(({x,z},i)=>{dummy.position.set(x,ground(x,z)+.78,z);dummy.updateMatrix();stakes.setMatrixAt(i,dummy.matrix);});
  stakes.frustumCulled=false;operation.add(stakes);

  // One pair of workers unrolls each long section, from its centre toward the bridgeheads.
  const crews=lanes.filter(l=>Math.abs(l.end-l.mid)>3);
  const crew=new T.Group();crew.name='road-crew';operation.add(crew);
  const uniform=0xffc522,navy=0x364756,skin=0xce9972;
  const parts=[
    [0,1.13,0,.53,.67,.33,uniform],[0,1.10,0,.55,.09,.35,0xe9f2cf],
    [0,1.65,0,.32,.31,.32,skin],[0,1.85,0,.44,.15,.43,uniform],
    ...[-1,1].flatMap(side=>[[side*.15,.46,0,.19,.82,.23,navy,side],
      [side*.32,1.16,.10,.14,.44,.17,uniform,-side],[side*.32,.95,.14,.14,.16,.14,skin,-side]]),
  ];
  const bodies=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshLambertMaterial(),crews.length*parts.length);
  bodies.frustumCulled=false;crew.add(bodies);
  for(let i=0;i<bodies.count;i++)bodies.setColorAt(i,new T.Color(parts[i%parts.length][6]));
  function deploy(phase){
    const setting=phase.id==='cordon',leaving=phase.id==='advisory';
    const progress=setting?T.MathUtils.smoothstep(phase.progress,.05,.98):1;
    for(const {mid,end,tape} of lanes){
      const length=Math.abs(end-mid)*progress;
      tape.visible=length>.01;
      tape.position.z=(mid+T.MathUtils.lerp(mid,end,progress))/2;tape.scale.x=length;
      const tex=tape.geometry.attributes.uv;
      tex.setX(1,length/4);tex.setX(3,length/4);tex.needsUpdate=true;
    }
    stakes.count=posts.filter(p=>p.fraction<=progress).length;
    crew.visible=setting||leaving;
    if(!crew.visible)return;
    for(const [i,{x,mid,end,drySide}] of crews.entries()){
      const outward=leaving?phase.progress:0,dir=Math.sign(end-mid);
      const px=x+drySide*(.55+outward*1.3);
      const z=T.MathUtils.lerp(mid,end,progress)-dir*outward*3.5;
      const walk=Math.sin((setting?phase.progress*58:outward*15)+i);
      for(const [j,[dx,dy,dz,w,h,d,,stride=0]] of parts.entries()){
        dummy.position.set(px+dx,ground(px,z)+dy,z+dir*(dz+.10*stride*walk));
        dummy.rotation.set(.24*stride*walk,0,0);dummy.scale.set(w,h,d);dummy.updateMatrix();
        bodies.setMatrixAt(i*parts.length+j,dummy.matrix);
      }
    }
    bodies.instanceMatrix.needsUpdate=true;
  }
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let lastDeployment;
  function update(state,now){
    root.visible=state?.number===19&&Boolean(state.floodPhase);
    if(!root.visible)return false;
    const phase=state.floodDispatchAt?cityScenarios.floodResponse(now-state.floodDispatchAt):{id:state.floodPhase};
    rings.visible=['alert','detail'].includes(phase.id);
    water.visible=phase.id!=='alert';
    for(let i=0;i<rings.children.length;i++){
      const p=reduced?.45:(now/1700+i*.5)%1;
      rings.children[i].scale.setScalar(.75+p*1.3);rings.children[i].material.opacity=1-p*.8;
    }
    waves.offset.y=reduced?0:(now%24000)/24000;
    operation.visible=Boolean(state.floodDispatchAt);
    if(operation.visible&&(phase.id!=='finished'||lastDeployment!=='finished'))deploy(phase);
    lastDeployment=phase.id;
    return !reduced||phase.id==='cordon'||phase.id==='advisory';
  }
  return {update};
};
