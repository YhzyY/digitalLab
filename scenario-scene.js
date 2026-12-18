'use strict';

globalThis.createScenarioScene=function(scene){
  const T=THREE,root=new T.Group();
  scene.add(root);
  const {sites}=cityScenarios;
  const fire=sites.A.station,bank=sites.B.station,camera=sites.C.station;
  const sensors={},links={},badges={};
  const marks=[];
  function box(parent,color,x,y,z,w,h,d,opacity=1){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshLambertMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}));
    mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  const [fx,fy,fz]=fire.anchor,roof=citySurveyMap.buildingAt(fx,fz);
  const response=createFireScene(root,fire,roof);
  const building=box(root,0xeb272d,fx,fy+.14,fz,roof.w+.12,.28,roof.d+.12,.7);
  const [cx,cy,cz]=camera.anchor;
  const road=box(root,0xc83134,cx-3,cy+.12,cz,15,.12,7,.8);
  const [bx,by,bz]=bank.anchor;
  const water=box(root,0x1456a7,bx,by+.15,bz,2.3,.08,6,.85);
  for(const s of cityInspection.stations){
    const id=s.id;
    const g=new T.Group();root.add(g);g.position.fromArray(s.position);
    sensors[id]=g;
    if(s.kind==='alarm')box(g,0xf6f1da,0,0,0,1.2,.4,1.2);
    if(s.kind==='level'){box(g,0xe4dfbd,0,-.5,0,.25,1.7,.3);box(g,0x297287,0,.05,0,.65,.45,.6);}
    if(s.kind==='camera'){box(g,0x758685,0,-3,0,.24,6,.24);box(g,0x243a43,.45,0,0,1.5,.55,.6);}
    badges[id]=box(g,0x69ffe0,0,.6,0,.45,.35,.45);
    const geometry=new T.BufferGeometry().setFromPoints([new T.Vector3(...s.position),new T.Vector3(...s.anchor)]);
    const line=new T.Line(geometry,new T.LineDashedMaterial({color:0x085a79,dashSize:.7,gapSize:.45,depthTest:false}));
    line.computeLineDistances();line.renderOrder=3;root.add(line);links[id]=line;
  }
  // These selection volumes also let students click the actual model surface.
  // Nearby buildings participate in hit testing so a hidden target cannot win a click.
  const targets=[],coverage=new Map(),guidePoints=new Map(),map=citySurveyMap;
  const proxyBox=new T.BoxGeometry(1,1,1),proxyMaterial=new T.MeshBasicMaterial({side:T.DoubleSide});
  function hitVolume(geometry,position,scale,id){
    const mesh=new T.Mesh(geometry,proxyMaterial);
    mesh.position.fromArray(position);mesh.scale.fromArray(scale);mesh.updateMatrixWorld();
    mesh.userData.pick=id;targets.push(mesh);
  }
  function blueOverlay(geometry){
    return new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x168dff,transparent:true,depthWrite:false,depthTest:false,side:T.DoubleSide}));
  }
  function buildingGrid(b){
    const size=new T.Vector3(b.w+.18,b.h+.26,b.d+.18);
    const surface=new T.Mesh(new T.BoxGeometry(size.x,size.y,size.z),new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{strength:{value:1},size:{value:size}},
      vertexShader:`uniform vec3 size; varying vec2 grid;
        void main(){
          vec3 cells=max(vec3(2.),floor(size/2.9+.5));
          vec3 coord=(position/size+.5)*cells;
          grid=abs(normal.y)>.5?coord.xz:(abs(normal.x)>.5?coord.zy:coord.xy);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`uniform float strength;varying vec2 grid;
        void main(){
          vec2 edge=abs(fract(grid+.5)-.5)/max(fwidth(grid),vec2(.0001));
          float d=min(edge.x,edge.y);
          float line=1.-smoothstep(.25,1.25,d);
          float glow=1.-smoothstep(.5,2.5,d);
          gl_FragColor=vec4(mix(vec3(.018,.29,.94),vec3(.28,.76,1.),line),strength*(.07+.20*glow+.70*line));
        }`,
    }));
    surface.position.set(b.x,map.buildingBase+b.h/2,b.z);
    return surface;
  }
  const roadwayHalf=5.3,approach=18;
  function junctionEdge(x,z){
    // Trace the perimeter of the four carriageways, including the rising bridge approach.
    const path=(h,r)=>[[-h,-r],[h,-r],[h,-h],[r,-h],[r,h],[h,h],[h,r],[-h,r],[-h,h],[-r,h],[-r,-h],[-h,-h]];
    const inner=path(roadwayHalf-.25,approach-.25),outer=path(roadwayHalf+.25,approach+.25);
    const vertices=[],indices=[];
    for(let i=0;i<outer.length;i++){
      const j=(i+1)%outer.length;
      for(let k=0;k<4;k++){
        for(const loop of [inner,outer]){
          const px=x+T.MathUtils.lerp(loop[i][0],loop[j][0],k/4),pz=z+T.MathUtils.lerp(loop[i][1],loop[j][1],k/4);
          vertices.push(px,map.surveySurface(px,pz).elevation+.10,pz);
        }
        const a=vertices.length/3-2,b=(a+2)%(outer.length*8);
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);
    return blueOverlay(geometry);
  }
  for(const b of map.buildingFootprints){
    const station=cityInspection.stations.find(s=>s.kind==='alarm'&&s.anchor[0]===b.x&&s.anchor[2]===b.z);
    hitVolume(proxyBox,[b.x,map.buildingBase+b.h/2,b.z],[b.w,b.h,b.d],station?'site-'+station.id:null);
    if(station){
      coverage.set(station.id,buildingGrid(b));
      // Point at a roof surface away from the detector pin.
      const dx=b.w>b.d?-b.w*.32:0,dz=b.w>b.d?0:b.d*.32;
      guidePoints.set(station.id,[b.x+dx,station.anchor[1],b.z+dz]);
    }
  }
  for(const s of cityInspection.stations){
    const [x,y,z]=s.anchor,id='site-'+s.id;
    if(s.kind==='camera'){
      coverage.set(s.id,junctionEdge(x,z));
      hitVolume(proxyBox,[x,y+.17,z],[approach*2,.4,roadwayHalf*2],id);
      hitVolume(proxyBox,[x,y+.17,z],[roadwayHalf*2,.4,approach*2],id);
    }else if(s.kind==='level'){
      const radius=8;
      const ring=blueOverlay(new T.RingGeometry(radius-.27,radius+.27,96));
      ring.rotation.x=-Math.PI/2;ring.position.set(x,s.position[1]+.12,z);coverage.set(s.id,ring);
      const shoreZ=z+4,shoreX=map.leftBank(shoreZ)-2;
      guidePoints.set(s.id,[shoreX,map.groundElevation(shoreX,shoreZ),shoreZ]);
      hitVolume(new T.CylinderGeometry(radius,radius,.55,48),[x,y,z],[1,1,1],id);
    }
    const overlay=coverage.get(s.id);
    overlay.visible=false;overlay.renderOrder=4;root.add(overlay);
    for(const part of sensors[s.id].children){part.userData.pick='sensor-'+s.id;targets.push(part);}
  }
  function pickStation(raycaster,bounds){
    const hit=raycaster.intersectObjects(targets,false).find(({point:p})=>!bounds||
      p.x>=bounds.minX&&p.x<=bounds.maxX&&p.z>=bounds.minZ&&p.z<=bounds.maxZ);
    return hit?.object.userData.pick;
  }
  const corners=[-1.85,1.85].flatMap(x=>[0,1.59].flatMap(y=>[-.93,.93].map(z=>new T.Vector3(x,y,z))));
  const projected=new T.Vector3();
  function drawDetections(context,camera,width,height,cars){
    context.save();context.lineWidth=2;context.font='bold 11px sans-serif';
    for(const car of cars){
      if(Math.abs(car.z-cz)>8||car.x<cx-10||car.x>cx+76)continue;
      const xs=[],ys=[];
      for(const corner of corners){
        projected.set(car.x+corner.x*car.dx-corner.z*car.dz,car.renderY+corner.y,
          car.z+corner.x*car.dz+corner.z*car.dx).project(camera);
        if(projected.z< -1 || projected.z>1)continue;
        xs.push((projected.x+1)*width/2);ys.push((1-projected.y)*height/2);
      }
      const left=Math.min(...xs),top=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
      if(!xs.length||right<0||left>width||bottom<0||top>height)continue;
      context.strokeStyle='#6cff8a';context.strokeRect(left,top,right-left,bottom-top);
      const caption=car.plate+' · '+Math.round(car.speed*3.6)+' km/h';
      const x=Math.max(0,Math.min(width-context.measureText(caption).width-7,left)),y=Math.max(14,top);
      context.fillStyle='#153323';context.fillRect(x,y-14,context.measureText(caption).width+6,14);
      context.fillStyle='#b0ffba';context.fillText(caption,x+3,y-3);
    }
    context.restore();
  }
  const trafficIncident=createTrafficIncident(root,camera,junctionEdge(cx,cz));
  let floodIncident;
  let incidentMoving=false,incidentTraffic=null;
  function update(state,time,pulse){
    root.visible=!!state&&state.number!==11;
    marks.length=0;
    const incident=state?.number===17?state.fireIncident:null;
    incidentMoving=response.update(incident,Date.now());
    incidentTraffic=trafficIncident.update(state,Date.now());
    incidentMoving=incidentMoving||Boolean(incidentTraffic?.moving);
    if(state?.number===19&&!floodIncident)floodIncident=createFloodIncident(root,bank);
    if(floodIncident)incidentMoving=floodIncident.update(state,Date.now())||incidentMoving;
    if(!state)return marks;
    const {number,tasks,fireEvent=cityScenarios.fireEvent,floodEvent=cityScenarios.floodEvent}=state;
    if(number===11)return cityInspection.markers(tasks[11]);
    const has=(n,key)=>number>=n&&tasks[n]?.includes(key);
    const rerun=has(20,'rerun')&&state.retest?cityScenarios.replay(state.retest.id,state.retest.missing):null;
    const alarm=number===20&&has(17,'alarm')&&rerun?.id!=='A';
    road.visible=number===20&&has(18,'congestion')&&(rerun?.id!=='C'||rerun.after==='拥堵');
    water.visible=(has(19,'level')||number===20&&has(19,'cordon'))&&rerun?.id!=='B';
    building.visible=alarm;
    building.material.opacity=.7+.23*Math.sin(time*2);
    const onlineStage=number>=13&&number<=19;
    const focus=state.stationFocus;
    const analyzing=number===15&&focus?.mode==='analysis';
    for(const [index,s] of cityInspection.stations.entries()){
      const id=s.id;
      const focused=focus?.id===id&&state.showFocus;
      const online=onlineStage&&(number>13||(state.onlineCount==null?has(13,'stream'):index<state.onlineCount));
      const joining=number===13&&index===state.onlineCount-1;
      const guide=focused&&state.showGuide;
      const overlay=coverage.get(id);
      overlay.visible=Boolean(number===12&&focused&&focus.mode!=='select'&&has(12,id));
      if(overlay.visible){
        const strength=.42+.58*pulse;
        if(overlay.material.isShaderMaterial)overlay.material.uniforms.strength.value=strength;
        else overlay.material.opacity=strength;
      }
      for(const part of sensors[id].children){
        part.material.emissive.setHex(online?0xffb216:focused?0x24735b:0x000000);
        part.material.emissiveIntensity=focused ? .65+1.15*pulse : online?1:0;
      }
      sensors[id].visible=true;links[id].visible=!onlineStage&&has(12,id)&&(!focus||overlay.visible);
      badges[id].visible=onlineStage ? online : !has(13,'stream')||Math.sin(time*4)>0;
      const pickSensor=number===12||onlineStage;
      marks.push({point:s.kind==='alarm'?s.anchor:s.position,text:s.device+' · '+s.place,
        id:pickSensor?'sensor-'+id:null,icon:s.kind,focused,online,joining,streamStation:onlineStage?id:null,step:number});
      const pickSite=number===12||number===15&&s===camera;
      let result='';
      if(rerun?.station===id)result='复验 · '+rerun.after;
      else if(s===fire&&incident&&['detail','notify','respond','treat'].includes(incident.phase))result='疑似火情';
      else if(s===fire&&alarm)result=fireEvent.time+' 火警候选';
      else if(s===camera&&(road.visible||incidentTraffic?.queue.length&&['detail','notify','respond','treat'].includes(state.trafficPhase))){
        result=number===18&&state.trafficCase?.stage!=='evidence'?'疑似拥堵':'拥堵';
      }
      else if(s===bank&&water.visible)result=floodEvent.time+' 重度积水';
      if(s===bank&&has(19,'unknown')&&rerun?.station!==id)result+=' / '+floodEvent.offline+' 未知';
      if(pickSite||result||(onlineStage&&focused)||(analyzing&&s===bank))marks.push({point:guide?(guidePoints.get(id)||s.anchor):s.anchor,
        text:guide?'点击「'+s.place+'」完成关联':s.place+(result?' · '+result:''),
        id:pickSite?'site-'+id:null,guide,step:number,
        liftRatio:number===18 && s===camera ? .22 : 0});
    }
    return marks;
  }
  return {update,drawDetections,pickStation,get incidentTraffic(){return incidentTraffic;},get incidentMoving(){return incidentMoving;}};
};
