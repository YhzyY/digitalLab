'use strict';

function createAlignmentScene({scene, bounds, controls, request}) {
  const T = THREE;
  const {minX,maxX,minZ,maxZ} = bounds;
  const {extent,orthophoto,imageCrop,roadsX,roadsZ,leftBank,rightBank,groundElevation,lake,shoreShape,lakeDistance,
    bridgeDeckElevation,buildingBase,buildingFootprints:buildings,buildingAt} = citySurveyMap;
  const width=maxX-minX, depth=maxZ-minZ;
  const centre=new T.Vector3((minX+maxX)/2,0,(minZ+maxZ)/2);
  const group=new T.Group();
  scene.add(group);
  const photoScene=new T.Scene();
  const planeY=.18;
  const bridgeHeight=bridgeDeckElevation;
  const bridgeAt=z=>roadsZ.some(road=>Math.abs(road-z)<=6.45);
  const inBounds=(x,z)=>x>=minX && x<=maxX && z>=minZ && z<=maxZ;
  const textures=new Set();
  let disposed=false;

  function loadPhoto(url) {
    const image=new Image();
    image.src=url;
    return image;
  }
  const photo=loadPhoto(orthophoto);
  const atlas=loadPhoto('assets/facade-atlas.webp');
  const photosReady=photo.decode().then(()=>true,()=>false);
  const facadesReady=atlas.decode().then(()=>{
    const tile=document.createElement('canvas');
    tile.width=tile.height=384;
    const size=atlas.naturalWidth/2;
    tile.getContext('2d').drawImage(atlas,0,0,size,size,0,0,384,384);
    return tile;
  },()=>null);
  const basemap=document.createElement('div');
  basemap.className='alignment-basemap';
  const crop=imageCrop(bounds,1,1);
  photo.alt='';
  Object.assign(photo.style,{width:width/crop.width+'px',height:depth/crop.height+'px',
    left:-width*crop.x/crop.width+'px',top:-depth*crop.y/crop.height+'px'});
  Object.assign(basemap.style,{width:width+'px',height:depth+'px'});
  basemap.append(photo);
  const aerialMaterial=new T.MeshBasicMaterial();
  function photoPlane(area, elevation, columns=1, rows=1) {
    const {minX:left,maxX:right,minZ:north,maxZ:south}=area;
    const geometry=new T.PlaneGeometry(right-left,south-north,columns,rows);
    geometry.rotateX(-Math.PI/2);
    geometry.translate((left+right)/2,0,(north+south)/2);
    const {position,uv}=geometry.attributes;
    for (let i=0;i<position.count;i++) {
      const x=position.getX(i), z=position.getZ(i);
      position.setY(i,elevation(x,z));
      uv.setXY(i,(x-extent.minX)/(extent.maxX-extent.minX),1-(z-extent.minZ)/(extent.maxZ-extent.minZ));
    }
    photoScene.add(new T.Mesh(geometry,aerialMaterial));
  }
  // The photos use the same registered orthophoto as the interactive reference plane.
  photoPlane(extent,()=>planeY,38,27);
  const facadeMaterials=[
    new T.MeshBasicMaterial({color:'#d3d1ca',toneMapped:false}),
    new T.MeshBasicMaterial({color:'#a7aba8',toneMapped:false}),
  ];
  // Only the photo cameras see the textured buildings. Stage 7's main viewport uses points.
  for (const {x,z,w,d,h} of buildings) {
    const walls=new T.BoxGeometry(w,h,d,Math.ceil(w/6),Math.ceil(h/5),Math.ceil(d/6));
    const sides=walls.groups.slice();
    walls.clearGroups();
    for (const side of [0,1,4,5]) walls.addGroup(sides[side].start,sides[side].count,side<2?1:0);
    const uv=walls.attributes.uv;
    const indices=walls.index.array;
    for (const {start,count,materialIndex} of walls.groups) {
      const across=Math.max(1,(materialIndex?d:w)/6);
      const vertices=new Set(indices.subarray(start,start+count));
      for (const index of vertices) uv.setXY(index,uv.getX(index)*across,uv.getY(index)*h/5);
    }
    const building=new T.Mesh(walls,facadeMaterials);
    building.position.set(x,buildingBase+h/2,z);
    photoScene.add(building);
    photoPlane({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2},()=>h+buildingBase,Math.ceil(w/6),Math.ceil(d/6));
  }
  for (const z of roadsZ) {
    photoPlane({minX:1,maxX:71,minZ:z-6.45,maxZ:z+6.45},x=>bridgeHeight(x)+.075,22,2);
  }
  photoScene.updateMatrixWorld(true);

  const sections=controls.map(()=>({positions:[],colors:[],features:[]}));
  function closest(x,z) {
    let nearest=0, distance=Infinity;
    controls.forEach((point,index)=>{
      const next=(x-point.x)**2+(z-point.z)**2;
      if (next<distance) { nearest=index; distance=next; }
    });
    return nearest;
  }
  const edge=new T.Color('#83c9ef'), corner=new T.Color('#e7f1ff'), bank=new T.Color('#55c7d2');
  const water=new T.Color('#4a98aa'), road=new T.Color('#879ea9'), ground=new T.Color('#6e9d85');
  const facade=new T.Color('#a3bed8'), parkEdge=new T.Color('#9ad6be'), rail=new T.Color('#f4d79a');
  function sample(x,y,z,c,section,kind) {
    if (!sections.length || !inBounds(x,z)) return;
    const {positions,colors,features}=sections[section ?? closest(x,z)];
    positions.push(x-centre.x,y,z-centre.z);
    colors.push(c.r,c.g,c.b);
    if (kind) features.push({position:new T.Vector3(x,y,z),kind});
  }
  function contour(a,b,color,owner,kind,spacing=1.35) {
    const count=Math.max(1,Math.ceil(Math.hypot(...a.map((value,i)=>b[i]-value))/spacing));
    for (let i=0;i<count;i++) {
      const [x,y,z]=a.map((value,j)=>T.MathUtils.lerp(value,b[j],i/count));
      sample(x,y,z,color,owner,kind);
    }
  }
  for (let row=minZ+1.8;row<maxZ;row+=3.4) for (let column=minX+1.4;column<maxX;column+=3.4) {
    const x=column+Math.sin(row*3.12+column*1.94)*1.15;
    const z=row+Math.sin(column*5.14-row*1.25)*1.18;
    const river=x>leftBank(z) && x<rightBank(z);
    const pond=lakeDistance(x,z)<=1;
    const bridge=x>=1 && x<=71 && bridgeAt(z);
    const onRoad=bridgeAt(z)||roadsX.some(road=>Math.abs(road-x)<=5.3);
    const y=bridge ? bridgeHeight(x)+.23 : river ? .27 : (pond ? lake.level : groundElevation(x,z))+.29;
    sample(x,y,z,onRoad?road:river||pond?water:ground);
  }
  for (let z=minZ;z<=maxZ;z+=1.6) {
    for (const x of [leftBank(z),rightBank(z)]) {
      if (!bridgeAt(z)) {
        sample(x,.53,z,bank,undefined,'bank');
        sample(x,.32,z,water);
      }
    }
    for (const x of roadsX) for (const offset of [-5.3,5.3]) {
      sample(x+offset,.62,z,road,undefined,'road');
    }
  }
  for (const z of roadsZ) {
    for (let x=minX;x<=maxX;x+=1.4) {
      const bridge=x>=1 && x<=71;
      for (const offset of [-6.45,6.45]) {
        const y=bridge ? bridgeHeight(x) : .34;
        sample(x,y+.24,z+offset,bridge?rail:road,undefined,bridge?'bridge':'road');
        if (bridge) sample(x,y+1.12,z+offset,rail,undefined,'bridge');
      }
    }
    for (const x of [leftBank(z),rightBank(z),(leftBank(z)+rightBank(z))/2]) {
      contour([x,.27,z-6.1],[x,bridgeHeight(x),z-6.1],rail,undefined,'bridge',.7);
      contour([x,.27,z+6.1],[x,bridgeHeight(x),z+6.1],rail,undefined,'bridge',.7);
    }
  }
  const lakeOwner=closest(lake.x,lake.z);
  for (let i=0;i<112;i++) {
    const angle=i*Math.PI/56, r=shoreShape(angle);
    const x=r*lake.rx*Math.cos(angle), z=r*lake.rz*Math.sin(angle);
    sample(lake.x+x,lake.level+.29,lake.z+z,bank,lakeOwner,'lake');
    sample(lake.x+1.13*x,1.18,lake.z+1.13*z,parkEdge,lakeOwner,'lake');
  }
  for (const {x,z,w,d,h} of buildings) {
    const owner=closest(x,z), top=buildingBase+h;
    const corners=[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];
    for (const [i,[a,c]] of corners.entries()) {
      const [b,d]=corners[(i+1)%4];
      contour([a,top,c],[b,top,d],edge,owner,'building');
      contour([a,.55,c],[a,top,c],corner,owner,'building',1.08);
      for (let y=2.6;y<top;y+=2.5) contour([a,y,c],[b,y,d],facade,owner,null,2.1);
    }
    for (let xx=x-w/2+.9;xx<x+w/2;xx+=2.2) for (let zz=z-d/2+.9;zz<z+d/2;zz+=2.3) {
      sample(xx,top,zz,facade,owner);
    }
  }
  const lifted=centre.clone().add(new T.Vector3(0,Math.min(55,depth*.39),0));
  const tilt=new T.Quaternion().setFromEuler(new T.Euler(.27,-.23,.15));
  const initialScale=1.12;
  const cloud=new T.Group();
  cloud.position.copy(lifted);
  cloud.quaternion.copy(tilt);
  cloud.scale.setScalar(initialScale);
  cloud.name='alignment-sparse-cloud';
  group.add(cloud);
  const dot=document.createElement('canvas');
  dot.width=dot.height=32;
  const ctx=dot.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.beginPath();
  ctx.arc(16,16,14,0,Math.PI*2);
  ctx.fill();
  const dotTexture=new T.CanvasTexture(dot);
  textures.add(dotTexture);
  for (const section of sections) {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(section.positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(section.colors,3));
    const material=new T.PointsMaterial({vertexColors:true,map:dotTexture,alphaTest:.12,size:2.5,sizeAttenuation:false});
    section.mesh=new T.Points(geometry,material);
    cloud.add(section.mesh);
  }

  // Survey H includes the datum offset. Scene geometry uses local surface elevations.
  const groundPoints=controls.map(({x,z,elevation})=>new T.Vector3(x,elevation,z));
  const mastGeometry=new T.BufferGeometry().setFromPoints(groundPoints.flatMap(point=>[
    new T.Vector3(point.x,planeY,point.z),point,
  ]));
  const masts=new T.LineSegments(mastGeometry,new T.LineBasicMaterial({color:0x2cf0d6,depthTest:false}));
  const poleHeads=new T.Points(new T.BufferGeometry().setFromPoints(groundPoints),
    new T.PointsMaterial({color:0x20d2b8,size:8,sizeAttenuation:false,depthTest:false}));
  const linked=new Set();
  const tetherGeometry=new T.CylinderGeometry(.4,.4,1,8);
  const tetherMaterial=new T.MeshBasicMaterial({color:'#20d3b3',depthTest:false,transparent:true,opacity:.94});
  const tethers=groundPoints.map(()=>{
    const line=new T.Mesh(tetherGeometry,tetherMaterial);
    line.renderOrder=11;
    group.add(line);
    return line;
  });
  const up=new T.Vector3(0,1,0), delta=new T.Vector3();
  group.add(masts,poleHeads);
  const localPoints=groundPoints.map(point=>point.clone().sub(centre));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const baseRoundDuration=reduced?850:4150;
  const mergeStart=baseRoundDuration*.46;
  const mergeSpeed=reduced?1:.74;
  const roundDuration=mergeStart+(baseRoundDuration-mergeStart)/mergeSpeed;
  let state='photos', started=0, completed, solution, frame=null;
  let joiningElapsed=0, lastJoiningFrame=null;
  const smooth=t=>t*t*(3-2*t);
  const clamp01=t=>T.MathUtils.clamp(t,0,1);
  function transformed(point) {
    return point.multiplyScalar(cloud.scale.x).applyQuaternion(cloud.quaternion).add(cloud.position);
  }
  function worldPoint(index) {
    return transformed(localPoints[index].clone());
  }
  function basis([a,b,c]) {
    const u=b.clone().sub(a).normalize();
    const n=u.clone().cross(c.clone().sub(a)).normalize();
    return new T.Matrix4().makeBasis(u,n.clone().cross(u),n);
  }
  function solve() {
    const measured=localPoints.map((_,i)=>worldPoint(i));
    const rotation=new T.Quaternion().setFromRotationMatrix(basis(groundPoints).multiply(basis(measured).transpose()));
    const scale=groundPoints[0].distanceTo(groundPoints[1])/measured[0].distanceTo(measured[1]);
    const move=groundPoints[0].clone().sub(measured[0].clone().multiplyScalar(scale).applyQuaternion(rotation));
    solution={
      position:lifted.clone().multiplyScalar(scale).applyQuaternion(rotation).add(move),
      rotation:rotation.multiply(tilt.clone()),
      scale:initialScale*scale,
    };
  }

  function framePhoto(canvas,camera,facade) {
    const {width:w,height:h}=canvas;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#dbe6e5';
    ctx.fillRect(0,0,w,h);
    const pattern=facade && ctx.createPattern(facade,'repeat');
    const transform=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const triangles=[];
    const vector=new T.Vector4();
    for (const mesh of photoScene.children) {
      const projection=transform.clone().multiply(mesh.matrixWorld);
      const {geometry}=mesh, {position,uv}=geometry.attributes;
      const walls=Array.isArray(mesh.material);
      const sourceWidth=walls ? (facade?.width||1) : photo.naturalWidth;
      const sourceHeight=walls ? (facade?.height||1) : photo.naturalHeight;
      const vertices=Array.from({length:position.count},(_,index)=>{
        vector.set(position.getX(index),position.getY(index),position.getZ(index),1).applyMatrix4(projection);
        if (vector.w<1) return null;
        return {x:(1+vector.x/vector.w)*w/2,y:(1-vector.y/vector.w)*h/2,depth:vector.w,
          u:uv.getX(index)*sourceWidth,v:(1-uv.getY(index))*sourceHeight};
      });
      const index=geometry.index.array;
      const groups=walls?geometry.groups:[{start:0,count:index.length}];
      for (const {start,count,materialIndex} of groups) for (let i=start;i<start+count;i+=3) {
        const a=vertices[index[i]], b=vertices[index[i+1]], c=vertices[index[i+2]];
        if (!a || !b || !c || Math.max(a.x,b.x,c.x)<0 || Math.min(a.x,b.x,c.x)>w ||
            Math.max(a.y,b.y,c.y)<0 || Math.min(a.y,b.y,c.y)>h) continue;
        if ((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y)>=-.01) continue;
        triangles.push({a,b,c,walls,materialIndex,depth:(a.depth+b.depth+c.depth)/3});
      }
    }
    // Subdivide each face so affine texture sampling preserves the camera perspective.
    // Drawing through Canvas 2D also works when a browser cannot upload JPEGs to WebGL.
    triangles.sort((a,b)=>b.depth-a.depth);
    for (const {a,b,c,walls,materialIndex} of triangles) {
      const u=b.u-a.u,v=b.v-a.v,s=c.u-a.u,t=c.v-a.v, determinant=u*t-s*v;
      if (!determinant) continue;
      const x=b.x-a.x,y=b.y-a.y,xx=c.x-a.x,yy=c.y-a.y;
      const ax=(x*t-xx*v)/determinant, ay=(y*t-yy*v)/determinant;
      const bx=(xx*u-x*s)/determinant, by=(yy*u-y*s)/determinant;
      ctx.save();
      ctx.beginPath();
      const cx=(a.x+b.x+c.x)/3, cy=(a.y+b.y+c.y)/3;
      for (const {x,y} of [a,b,c]) {
        const d=Math.hypot(x-cx,y-cy)||1;
        ctx.lineTo(x+.9*(x-cx)/d,y+.9*(y-cy)/d);
      }
      ctx.closePath();
      if (walls && !pattern) {
        ctx.fillStyle=materialIndex?'#aaa9a0':'#d0cbbf';
        ctx.fill();
      } else {
        ctx.clip();
        ctx.setTransform(ax,ay,bx,by,a.x-ax*a.u-bx*a.v,a.y-ay*a.u-by*a.v);
        if (walls) {
          ctx.fillStyle=pattern;
          ctx.globalAlpha=materialIndex?.88:1;
          const left=Math.min(a.u,b.u,c.u), top=Math.min(a.v,b.v,c.v);
          ctx.fillRect(left-60,top-60,Math.max(a.u,b.u,c.u)-left+120,Math.max(a.v,b.v,c.v)-top+120);
        } else ctx.drawImage(photo,0,0);
      }
      ctx.restore();
    }
  }

  const viewProjection=new T.Matrix4(), origin=new T.Vector4();
  function projectBasemap(camera,w,h) {
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const m=viewProjection.elements;
    origin.set(minX,planeY,minZ,1).applyMatrix4(viewProjection);
    const scale=origin.w+m[3]*width/2+m[11]*depth/2;
    const column=(x,y,z)=>[w*(x+z)/2/scale,h*(z-y)/2/scale,0,z/scale];
    basemap.style.transform='matrix3d('+[
      ...column(m[0],m[1],m[3]),...column(m[8],m[9],m[11]),0,0,1,0,
      ...column(origin.x,origin.y,origin.w),
    ].join(',')+')';
  }

  async function captureControlViews() {
    const [ready,facade]=await Promise.all([photosReady,facadesReady]);
    if (!ready || disposed) return null;
    const w=416,h=264;
    const camera=new T.PerspectiveCamera(38,w/h,.25,340);
    const angles=[
      {name:'垂直俯拍',offset:[0,1.08,0]},
      {name:'西南斜拍',offset:[-.46,.92,.50]},
      {name:'东北斜拍',offset:[.46,.92,-.50]},
    ];
    const ray=new T.Raycaster();
    const meshes=photoScene.children;
    const palette={building:'#ffe29a',bridge:'#ffd078',lake:'#7dffe9',bank:'#66f2ff',road:'#c6e5ff'};
    function project(position) {
      const p=position.clone().project(camera);
      return {u:(p.x+1)/2,v:(1-p.y)/2};
    }
    return controls.map(({x,z,name,surface,elevation},index)=>{
      const building=buildingAt(x,z);
      const kind=surface==='桥面' ? '桥梁' : building ? '楼栋'
        : lakeDistance(x,z)<1.4 ? '景观湖' : x>leftBank(z)-6 && x<rightBank(z)+6 ? '河道与岸线' : '街道与周边';
      // Use one shared neighbourhood and matching 3D points for all three cameras.
      const radius=building ? 55 : 65;
      const spanZ=radius*.24, spanX=spanZ*w/h;
      const focusX=T.MathUtils.clamp(x,extent.minX+spanX,extent.maxX-spanX);
      const focusZ=T.MathUtils.clamp(z,extent.minZ+spanZ,extent.maxZ-spanZ);
      const distance=point=>Math.hypot(point.x-x,point.z-z);
      const near=sections[index].features.filter(({position})=>distance(position)<radius*.49);
      const features=near.filter((_,i)=>i%Math.max(1,Math.ceil(near.length/145))===0);
      const views=angles.map(({name:angle,offset})=>{
        camera.position.set(focusX+offset[0]*radius,offset[1]*radius,focusZ+offset[2]*radius);
        camera.up.set(0,offset[2]===0?0:1,offset[2]===0?-1:0);
        camera.lookAt(focusX,building ? building.h*.32 : .7,focusZ);
        camera.updateMatrixWorld();
        const canvas=document.createElement('canvas');
        canvas.width=w; canvas.height=h;
        framePhoto(canvas,camera,facade);
        const matches=features.flatMap(({position,kind})=>{
          const {u,v}=project(position);
          if (u<.04 || u>.96 || v<.05 || v>.95) return [];
          const direction=position.clone().sub(camera.position);
          ray.far=Math.max(0,direction.length()-.40);
          ray.set(camera.position,direction.normalize());
          if (ray.intersectObjects(meshes,false).length) return [];
          return [{u,v,position,color:palette[kind]}];
        });
        const anchor=project(new T.Vector3(x,elevation,z));
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label',name+'附近的'+kind+'，'+angle);
        return {name:angle,canvas,matches,anchor};
      });
      const counts=new Map();
      for (const {matches} of views) for (const {position} of matches) {
        counts.set(position,(counts.get(position)||0)+1);
      }
      for (const view of views) view.matches=view.matches.filter(({position})=>counts.get(position)>=2);
      return {name,kind,views};
    });
  }

  function update(time) {
    let progress=1, imageBrightness=state==='located'?.68:1;
    frame=null;
    if (state==='joining') {
      // Keep a dropped frame from jumping over the visible flight or the opening of a round.
      if (lastJoiningFrame!==null) joiningElapsed+=T.MathUtils.clamp(time-lastJoiningFrame,0,125);
      lastJoiningFrame=time;
      const elapsed=joiningElapsed;
      const index=Math.min(sections.length-1,Math.floor(elapsed/roundDuration));
      const roundTime=elapsed-index*roundDuration;
      // Keep the photo entrance and matching cadence, then slow the formation together with the flying points.
      const effectiveTime=Math.min(roundTime,mergeStart)+Math.max(0,roundTime-mergeStart)*mergeSpeed;
      progress=clamp01(effectiveTime/baseRoundDuration);
      frame={index,progress,reduced};
      if (elapsed>=sections.length*roundDuration) {
        state='unlocated';
        frame=null;
        queueMicrotask(completed);
      }
    }
    for (const [index,{mesh}] of sections.entries()) {
      const amount=frame ? index<frame.index?1:index===frame.index?smooth(clamp01((progress-.46)/.48)):0 : state==='photos'?0:1;
      mesh.visible=amount>0;
      // Reveal the outline at a common height first, then separate roofs and banks vertically.
      mesh.scale.y=.08+.92*amount;
      mesh.material.opacity=amount;
      mesh.material.transparent=amount<1;
      mesh.material.depthWrite=amount>=1;
    }
    const showControls=['unlocated','landing','located'].includes(state);
    masts.visible=poleHeads.visible=showControls;
    if (state==='landing') {
      const t=Math.min(1,(time-started)/(reduced?220:2750));
      const progress=smooth(t);
      imageBrightness=T.MathUtils.lerp(1,.68,progress);
      cloud.position.copy(lifted).lerp(solution.position,progress);
      cloud.quaternion.copy(tilt).slerp(solution.rotation,progress);
      cloud.scale.setScalar(T.MathUtils.lerp(initialScale,solution.scale,progress));
      if (t===1) {
        state='located';
        queueMicrotask(completed);
      }
    }
    basemap.style.filter=imageBrightness===1?'':'brightness('+imageBrightness+')';
    for (const [i,line] of tethers.entries()) {
      line.visible=showControls && linked.has(i) && state!=='located';
      if (!line.visible) continue;
      const end=worldPoint(i), anchor=groundPoints[i];
      delta.copy(end).sub(anchor);
      const length=delta.length();
      line.visible=length>.025;
      if (!line.visible) continue;
      line.position.copy(anchor).lerp(end,.5);
      line.quaternion.setFromUnitVectors(up,delta.normalize());
      line.scale.y=length;
    }
    return state==='joining'||state==='landing';
  }
  return {
    update, worldPoint, captureControlViews, basemap, projectBasemap,
    controlPoint: index=>groundPoints[index],
    located: ()=>state==='located',
    tetherLengths: ()=>tethers.filter(line=>line.visible).map(line=>line.scale.y),
    cloudVisible: ()=>sections.some(({mesh})=>mesh.visible),
    sequence: ()=>frame,
    featurePoint(position,index) {
      const point=position.clone().sub(centre);
      point.y*=sections[index].mesh.scale.y;
      return transformed(point);
    },
    setLinked(indices) { linked.clear(); for (const index of indices) linked.add(index); request(); },
    begin(callback) {
      state='joining';
      joiningElapsed=0;
      lastJoiningFrame=null;
      completed=callback;
      request();
    },
    land(callback) { solve(); state='landing'; started=performance.now(); completed=callback; request(); },
    restore(located) {
      state=located?'located':'unlocated';
      if (located) {cloud.position.copy(centre);cloud.quaternion.identity();cloud.scale.setScalar(1);}
      request();
    },
    dispose() {
      disposed=true;
      basemap.remove();
      scene.remove(group);
      const geometries=new Set(), materials=new Set([...facadeMaterials,aerialMaterial,tetherMaterial]);
      for (const container of [group,photoScene]) container.traverse(o=>{
        if (o.geometry) geometries.add(o.geometry);
        if (o.material) (Array.isArray(o.material)?o.material:[o.material]).forEach(material=>materials.add(material));
      });
      geometries.forEach(item=>item.dispose());
      materials.forEach(item=>item.dispose());
      textures.forEach(item=>item.dispose());
    },
  };
}
