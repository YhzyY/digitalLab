'use strict';

function createAlignmentScene({scene, bounds, controls, trees, clipPlanes, request, reuseProduct=false, softwareRenderer=false}) {
  const T = THREE;
  const {minX,maxX,minZ,maxZ} = bounds;
  const {extent,orthophoto,imageCrop,roadsX,roadsZ,leftBank,rightBank,groundElevation,lake,shoreShape,lakeDistance,
    bridgeDeckElevation,bridgePiers,buildingBase,buildingFootprints:buildings,buildingAt} = citySurveyMap;
  const width=maxX-minX, depth=maxZ-minZ;
  const centre=new T.Vector3((minX+maxX)/2,0,(minZ+maxZ)/2);
  const group=new T.Group();
  scene.add(group);
  const photoScene=new T.Scene();
  const planeY=.18;
  const bridgeHeight=bridgeDeckElevation;
  const bridgeAt=z=>roadsZ.some(road=>Math.abs(road-z)<=6.45);
  const inBounds=(x,z)=>x>=minX && x<=maxX && z>=minZ && z<=maxZ;
  const visibleTrees=trees.filter(({x,z})=>inBounds(x,z));
  const isRiver=(x,z)=>x>=leftBank(z)&&x<=rightBank(z);
  function terrainHeight(x,z) {
    const y=groundElevation(x,z);
    return isRiver(x,z)||lakeDistance(x,z)<=1 ? y : y+.29;
  }
  const textures=new Set();
  let disposed=false;

  const photo=loadReconstructionPhoto(orthophoto);
  const atlas=loadReconstructionPhoto('assets/facade-atlas.webp');
  const photosReady=photo.ready.then(()=>true,()=>false);
  const facadesReady=atlas.ready.then(()=>{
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
  function photoPlane(area, elevation, columns=1, rows=1, container=photoScene) {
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
    const plane=new T.Mesh(geometry,aerialMaterial);
    container.add(plane);
    return plane;
  }
  // The photos use the same registered orthophoto as the interactive reference plane.
  const photoGround=photoPlane(extent,()=>planeY,38,27);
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

  // Older completed surveys may lack individual points. Keep their cloud
  // in one section without inventing any measured controls.
  const sections=Array.from({length:reuseProduct?0:Math.max(1,controls.length)},
    ()=>({positions:[],colors:[],features:[]}));
  if (sections.length) {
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
      const river=isRiver(x,z);
      const pond=lakeDistance(x,z)<=1;
      const bridge=x>=1 && x<=71 && bridgeAt(z);
      const onRoad=bridgeAt(z)||roadsX.some(road=>Math.abs(road-x)<=5.3);
      const y=bridge ? bridgeHeight(x)+.23 : terrainHeight(x,z);
      sample(x,y,z,onRoad?road:river||pond?water:ground);
      if (bridge&&river) sample(x,terrainHeight(x,z),z,water);
    }
    for (let z=minZ;z<=maxZ;z+=1.6) {
      for (const x of [leftBank(z),rightBank(z)]) {
        if (!bridgeAt(z)) {
          sample(x,groundElevation(x,z),bank,undefined,'bank');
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
        contour([x,groundElevation(x,z-6.1),z-6.1],[x,bridgeHeight(x),z-6.1],rail,undefined,'bridge',.7);
        contour([x,groundElevation(x,z+6.1),z+6.1],[x,bridgeHeight(x),z+6.1],rail,undefined,'bridge',.7);
      }
    }
    const lakeOwner=closest(lake.x,lake.z);
    for (let i=0;i<112;i++) {
      const angle=i*Math.PI/56, r=shoreShape(angle);
      const x=r*lake.rx*Math.cos(angle), z=r*lake.rz*Math.sin(angle);
      sample(lake.x+x,groundElevation(lake.x+x,lake.z+z),lake.z+z,bank,lakeOwner,'lake');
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
    const treeVertex=new T.Vector3(), treePoint=new T.Vector3(), treeColor=new T.Color();
    for (const {x,z,parts} of visibleTrees) {
      const owner=closest(x,z);
      for (const {geometry,matrix,tint} of parts) {
        const {position}=geometry.attributes, index=geometry.index;
        const count=index?.count??position.count;
        for (let i=0;i<count;i+=9) {
          treePoint.set(0,0,0);
          for (let j=0;j<3;j++) treePoint.add(treeVertex.fromBufferAttribute(position,index?index.getX(i+j):i+j));
          treePoint.multiplyScalar(1/3).applyMatrix4(matrix);
          treeColor.set(tint).multiplyScalar(.69+(i%7)*.068);
          sample(treePoint.x,treePoint.y,treePoint.z,treeColor,owner);
        }
      }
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
    delete section.positions;
    delete section.colors;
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

  let patches, concreteTile, productRenderer, refinedReady=false;
  let productFacade=null, productPhoto, terrainPhoto, transferDots, mappingProgress=0, refineFront=null;
  const scanFraction=.82, travelFraction=.12, featherFraction=.022;
  const meshFront={value:minX-1};
  let product='', lastPresentedProduct='', productElapsed=0, lastProductFrame=null, onProductComplete;
  let restoring=null, restoreRefinement=false;

  function prepareMesh(finished=false) {
    if (patches) return;
    const white=new T.MeshLambertMaterial({color:'#e2ebef',side:T.DoubleSide,clippingPlanes:clipPlanes,
      polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
    const wire=new T.MeshBasicMaterial({color:'#69818e',side:T.DoubleSide,wireframe:true,
      opacity:.57,transparent:true,depthWrite:false,clippingPlanes:clipPlanes});
    for (const material of [white,wire]) material.onBeforeCompile=shader=>{
      shader.uniforms.meshFront=meshFront;
      shader.vertexShader='varying float surveyX;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsurveyX = position.x;');
      shader.fragmentShader='varying float surveyX; uniform float meshFront;\n'+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (surveyX < meshFront) discard;');
    };
    const terrain=photoPlane(bounds,terrainHeight,Math.ceil(width/6),Math.ceil(depth/6),group);
    group.remove(terrain);
    const trunkGeometry=new T.CylinderGeometry(1,1,1,5);
    const crownGeometry=new T.IcosahedronGeometry(1,0);
    const pierGeometry=new T.CylinderGeometry(1,1,1,12,3);
    const bridgeBox=new T.BoxGeometry();
    const slabFaces=bridgeBox.groups.filter(({materialIndex})=>materialIndex!==2);
    const foliageTiles=[[485,627,14],[502,457,14],[454,533,12],[651,407,14],[531,408,15]];
    function concretePart(geometry,matrix,materialIndex='concrete',groups=[{start:0,count:geometry.index.count}]) {
      return {geometry,matrix,faces:groups.map(({start,count})=>({start,count,materialIndex}))};
    }
    const bridgeParts=roadsZ.filter(z=>z+7>=minZ&&z-7<=maxZ).flatMap(z=>{
      const parts=bridgePiers(z).map(({x,y,z,height,radius})=>concretePart(pierGeometry,
        new T.Matrix4().makeScale(radius,height,radius).setPosition(x,y,z),'pier'));
      // Carry the slab and parapets along the same elevation profile as the road deck.
      const edges=[1,10,20,29,39,49,58,64,71];
      for (let i=1;i<edges.length;i++) {
        const a=edges[i-1], b=edges[i], x=(a+b)/2;
        const span=(y,depth,dz,height)=>new T.Matrix4().set(
          b-a,0,0,x, bridgeHeight(b)-bridgeHeight(a),height,0,bridgeHeight(x)+y,
          0,0,depth,z+dz, 0,0,0,1);
        parts.push(concretePart(bridgeBox,span(-.19,12.9,0,.48),'concrete',slabFaces));
        for (const side of [-1,1]) parts.push(concretePart(bridgeBox,span(1.07,.25,side*6.45,.16)));
      }
      for (const side of [-1,1]) for (let x=1;x<=71;x+=2.8) {
        parts.push(concretePart(bridgeBox,new T.Matrix4().makeScale(.22,1.05,.24)
          .setPosition(x,bridgeHeight(x)+.56,z+side*6.45)));
      }
      return parts;
    });
    const sources=[
      ...[terrain,...photoScene.children.filter(node=>node!==photoGround)].map(node=>({
        geometry:node.geometry,matrix:node.matrixWorld,
        faces:Array.isArray(node.material)?node.geometry.groups:
          [{start:0,count:node.geometry.index.count,materialIndex:node===terrain?-2:-1}],
      })),
      ...bridgeParts,
      ...visibleTrees.flatMap(({parts},treeIndex)=>(finished?parts.slice(0,1):parts).map(({matrix,tint},i)=>{
        const geometry=i===1?crownGeometry:i?parts[i].geometry:trunkGeometry;
        const flower=['#ed95ae','#f9b9cc','#e0879a'].includes(tint);
        return {geometry,matrix,leaf: i ? foliageTiles[flower?4:treeIndex%4] : null,
          faces:[{start:0,count:geometry.index?.count??geometry.attributes.position.count,materialIndex:i?'leaf':tint}]};
      })),
    ];
    patches=collectMeshBuckets(sources).map(({geometry,delay,materialIndex})=>{
      const color={geometry,materialIndex};
      if (finished) return {color};
      const face=new T.Mesh(geometry,white), edges=new T.Mesh(geometry,wire);
      group.add(face,edges);
      face.visible=edges.visible=false;
      return {face,edges,color,delay,count:geometry.attributes.position.count};
    });
    for (const geometry of [terrain.geometry,trunkGeometry,crownGeometry,pierGeometry,bridgeBox]) geometry.dispose();
  }

  function collectMeshBuckets(sources) {
    const buckets=new Map();
    const vertex=new T.Vector3();
    for (const node of sources) {
      const {geometry}=node;
      const {position,uv}=geometry.attributes;
      const indices=geometry.index?.array;
      for (const {start,count,materialIndex} of node.faces) for (let i=start;i<start+count;i+=3) {
        const triangle=[i,i+1,i+2].map(offset=>indices?.[offset]??offset).map(index=>{
          let u=uv.getX(index), v=uv.getY(index);
          if (node.leaf) {
            const [left,top,size]=node.leaf;
            u=(left+u*size)/1490;
            v=1-(top+(1-v)*size)/1055;
          }
          vertex.fromBufferAttribute(position,index);
          return [...vertex.applyMatrix4(node.matrix).toArray(),u,v];
        });
        const x=triangle.map(p=>p[0]), z=triangle.map(p=>p[2]);
        if (Math.max(...x)<minX || Math.min(...x)>maxX || Math.max(...z)<minZ || Math.min(...z)>maxZ) continue;
        const u=clamp01((x[0]+x[1]+x[2]-3*minX)/(3*width));
        const v=clamp01((z[0]+z[1]+z[2]-3*minZ)/(3*depth));
        const column=Math.min(5,Math.floor(u*6)), row=Math.min(3,Math.floor(v*4));
        const key=[column,row,materialIndex].join(',');
        if (!buckets.has(key)) buckets.set(key,{xyz:[],uv:[],delay:(column/5*.67+row/3*.33)*.52,materialIndex});
        const bucket=buckets.get(key);
        let polygon=triangle;
        if (Math.min(...x)<minX||Math.max(...x)>maxX||Math.min(...z)<minZ||Math.max(...z)>maxZ)
        for (const [axis,edge,sign] of [[0,minX,1],[0,maxX,-1],[2,minZ,1],[2,maxZ,-1]]) {
          const next=[];
          for (let j=0;j<polygon.length;j++) {
            const a=polygon[j], b=polygon[(j+1)%polygon.length];
            const aInside=(a[axis]-edge)*sign>=0, bInside=(b[axis]-edge)*sign>=0;
            if (aInside) next.push(a);
            if (aInside!==bInside) {
              const t=(edge-a[axis])/(b[axis]-a[axis]);
              next.push(a.map((value,k)=>T.MathUtils.lerp(value,b[k],t)));
            }
          }
          polygon=next;
        }
        for (let j=1;j<polygon.length-1;j++) for (const [x,y,z,u,v] of [polygon[0],polygon[j],polygon[j+1]]) {
          bucket.xyz.push(x,y,z);
          bucket.uv.push(u,v);
        }
      }
    }
    return [...buckets.values()].filter(({xyz})=>xyz.length).map(({xyz,uv,delay,materialIndex})=>{
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      return {geometry,delay,materialIndex};
    });
  }

  function prepareRefinement() {
    if (refinedReady) return;
    const trim=new T.BoxGeometry();
    const roofDetails=buildings.flatMap(({x,z,w,d,h})=>{
      const y=h+buildingBase;
      const rail=.30, height=.29;
      const bands=[
        [x,z-d/2+rail/2,w,rail],[x,z+d/2-rail/2,w,rail],
        [x-w/2+rail/2,z,rail,d-rail*2],[x+w/2-rail/2,z,rail,d-rail*2],
      ];
      return bands.map(([x,z,w,d])=>({
        geometry:trim,matrix:new T.Matrix4().makeScale(w,height,d).setPosition(x,y+height*.48,z),
        faces:[{start:0,count:trim.index.count,materialIndex:'#b8b3a5'}],
      }));
    });
    const roof=collectMeshBuckets(roofDetails);
    trim.dispose();
    const tiles=Object.fromEntries([
      ['crown-0',[71,94,50]],['crown-1',[91,108,54]],['crown-2',[64,85,56]],['crown-bloom',[125,87,96]],
    ].map(([id,color])=>[id,makeCanopyTile(color)]));
    productRenderer.addLayer([
      ...patches.map(({color})=>color).filter(({materialIndex})=>materialIndex>=0||materialIndex===-2),
      ...roof,
    ],{refined:true,refinedTerrain:makeRefinedTerrain(),refinedFacade:makeRefinedFacade()});
    roof.forEach(({geometry})=>geometry.dispose());

    // Group the existing tree transforms by mesh and tile, retaining each tree's hue.
    const crowns=new Map(), branches=new Map();
    visibleTrees.forEach(({parts},tree)=>parts.slice(1).forEach(({matrix,tint},i)=>{
      const flowering=['#ed95ae','#f9b9cc','#e0879a'].includes(tint);
      const id=flowering?'crown-bloom':'crown-'+((tree+i)%3);
      const instances=i?branches:crowns;
      if (!instances.has(id)) instances.set(id,[]);
      instances.get(id).push(matrix);
    }));
    const planes=minX===extent.minX&&maxX===extent.maxX&&minZ===extent.minZ&&maxZ===extent.maxZ?null:clipPlanes;
    productRenderer.addCanopies(canopyGeometry(12,8),tiles,crowns,planes);
    productRenderer.addCanopies(canopyGeometry(8,5),tiles,branches,planes);
    if (softwareRenderer) productRenderer.addCanopies(canopyGeometry(6,4),tiles,crowns,planes,true);
    refinedReady=true;
  }

  function canopyGeometry(columns,rows) {
    const geometry=new T.SphereGeometry(1,columns,rows);
    const point=new T.Vector3(), position=geometry.attributes.position;
    for (let i=0;i<position.count;i++) {
      const {x,y,z}=point.fromBufferAttribute(position,i);
      const radius=1+.12*Math.sin(4*x+2*z)*Math.cos(6*y-2*x)+.055*Math.sin(10*z+3*y)*Math.cos(8*x);
      position.setXYZ(i,x*radius,y*radius,z*radius);
    }
    return geometry;
  }

  function makeCanopyTile(color) {
    const tile=document.createElement('canvas');
    const w=tile.width=144, h=tile.height=88;
    const ctx=tile.getContext('2d'), data=ctx.createImageData(w,h);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const u=2*Math.PI*x/w, v=y/h*2*Math.PI;
      const clusters=18*Math.sin(9*u+5*Math.cos(4*v))*Math.cos(5*v+2*Math.sin(6*u));
      const leaves=11*Math.cos(31*u+10*v+2*Math.sin(9*u))*Math.sin(13*v+9*u)+((x+17*y)*48271%23)-11;
      const light=clusters+leaves;
      data.data.set([color[0]+light*1.04,color[1]+light*1.13,color[2]+light*.63,255],(y*w+x)*4);
    }
    ctx.putImageData(data,0,0);
    return tile;
  }

  function makeRefinedTerrain() {
    const tile=document.createElement('canvas');
    const w=tile.width=terrainPhoto.width, h=tile.height=terrainPhoto.height;
    const ctx=tile.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(terrainPhoto,0,0);
    const sx=w/(extent.maxX-extent.minX), sz=h/(extent.maxZ-extent.minZ);
    ctx.setTransform(sx,0,0,sz,-extent.minX*sx,-extent.minZ*sz);
    // Small contact shadows anchor the new surfaces to the registered orthophoto.
    for (const {x,z,parts} of visibleTrees) {
      const radius=parts[1].matrix.elements[5]||2.3;
      const shade=ctx.createRadialGradient(x+.7,z+.6,.2,x+.7,z+.6,radius*1.16);
      shade.addColorStop(0,'#14201558');
      shade.addColorStop(1,'#14201500');
      ctx.fillStyle=shade;
      ctx.fillRect(x-radius*2,z-radius*2,radius*4,radius*4);
    }
    ctx.shadowColor='#25221c6b';
    ctx.shadowBlur=6;
    ctx.fillStyle='#322f2420';
    for (const {x,z,w,d} of buildings) ctx.fillRect(x-w/2+.7,z-d/2+.65,w,d);
    return tile;
  }

  function makeRefinedFacade() {
    const tile=document.createElement('canvas');
    tile.width=192;
    tile.height=84;
    const ctx=tile.getContext('2d');
    const render=ctx.createLinearGradient(0,0,0,84);
    render.addColorStop(0,'#a8a396');
    render.addColorStop(.25,'#c7c2b6');
    render.addColorStop(.88,'#beb8ac');
    render.addColorStop(1,'#a8a497');
    ctx.fillStyle=render;
    ctx.fillRect(0,0,192,84);
    const glass=ctx.createLinearGradient(0,19,0,64);
    glass.addColorStop(0,'#586266');
    glass.addColorStop(.4,'#818b8c');
    glass.addColorStop(.62,'#69777d');
    glass.addColorStop(1,'#505d63');
    for (const x of [21,113]) {
      ctx.fillStyle='#9b978f';
      ctx.fillRect(x-3,16,60,50);
      ctx.fillStyle='#d3d1c7';
      ctx.fillRect(x,18,55,46);
      ctx.fillStyle=glass;
      ctx.fillRect(x+3,21,49,40);
      ctx.fillStyle='#adb7b7';
      ctx.fillRect(x+26,21,2,40);
      ctx.fillStyle='#d4d0c5';
      ctx.fillRect(x-5,63,65,4);
      ctx.fillStyle='#aaa69d';
      ctx.fillRect(x-5,67,65,2);
    }
    ctx.fillStyle='#cec8ba';
    ctx.fillRect(0,5,192,3);
    ctx.fillStyle='#b2ada4';
    ctx.fillRect(0,81,192,2);
    return tile;
  }

  function prepareConcreteTile() {
    concreteTile=document.createElement('canvas');
    concreteTile.width=concreteTile.height=96;
    const ctx=concreteTile.getContext('2d');
    const data=ctx.createImageData(96,96);
    for (let i=0;i<96*96;i++) {
      const x=i%96, y=Math.floor(i/96);
      const variation=3*Math.sin(x*Math.PI/24)+3*Math.cos(y*Math.PI/48)+((i*48271%211)%13-6);
      const tone=181+variation-(y>78?14*(y-78)/17:0);
      data.data.set([tone+5,tone+3,tone,255],i*4);
    }
    ctx.putImageData(data,0,0);
  }

  function buildTrafficFreePhoto() {
    const horizontal=[
      [34,[225,827,857]],[55,[226,597,1384,1407]],
      [345,[559,1179,1219]],[368,[179,329,441,612]],
      [688,[795,917,1028,1162]],[710,[403,494,658]],
      [1000,[650,1177,1233,1290,1308]],[1022,[99,217,542,853,869,939,1053]],
    ];
    const vertical=[
      [24,[336,819]],[46,[481,586]],[373,[384,442]],
      [394,[115,324,931]],[720,[724]],[746,[580]],
      [1079,[643,674]],[1100,[199,490]],[1439,[279]],
    ];
    // Pixel masks for vehicles in the registered survey image. Donor patches stay in the same lane.
    const masks=[
      ...horizontal.flatMap(([y,line])=>line.map(x=>({x,y,w:24,h:13,axis:0}))),
      ...vertical.flatMap(([x,line])=>line.map(y=>({x,y,w:14,h:26,axis:1}))),
      {x:648,y:54,w:41,h:14,axis:0,donor:-106},{x:54,y:368,w:26,h:15,axis:0},
      {x:18,y:16,w:22,h:19,axis:1},{x:1080,y:678,w:17,h:29,axis:1},
      ...[[166,200],[166,527],[166,854],[1230,529]].map(([x,y])=>({x,y,w:34,h:21,axis:1})),
    ];
    const canvas=document.createElement('canvas');
    const w=canvas.width=photo.naturalWidth, h=canvas.height=photo.naturalHeight;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(photo,0,0);
    const crossings=[[74,347,418,698,769,1059,1126,1418],[76,321,391,662,737,976,1042]];
    for (const mask of masks) {
      const {x,y,w:mw,h:mh,axis}=mask;
      const left=x-mw/2, top=y-mh/2;
      const donors=[mask.donor,-27,27,-39,39,-52,52,-68,68,-85,85,-106,106].filter(Number.isFinite);
      const offset=donors.find(distance=>{
        const dx=x+(axis?0:distance), dy=y+(axis?distance:0);
        if (dx-mw/2<0||dy-mh/2<0||dx+mw/2>w||dy+mh/2>h) return false;
        if (crossings[axis].some(crossing=>Math.abs((axis?dy:dx)-crossing)<(axis?mh:mw)/2+5)) return false;
        return masks.every(other=>Math.abs(other.x-dx)>=(other.w+mw)/2 ||
          Math.abs(other.y-dy)>=(other.h+mh)/2);
      });
      if (offset===undefined) continue;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(left,top,mw,mh,2);
      ctx.clip();
      ctx.drawImage(photo,left+(axis?0:offset),top+(axis?offset:0),mw,mh,left,top,mw,mh);
      ctx.restore();
    }
    productPhoto=canvas;
    Object.assign(canvas.style,{width:photo.style.width,height:photo.style.height,left:photo.style.left,top:photo.style.top});
    canvas.hidden=true;
    basemap.append(canvas);
  }

  function buildTerrainPhoto() {
    const canvas=document.createElement('canvas');
    const w=canvas.width=photo.naturalWidth, h=canvas.height=photo.naturalHeight;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(productPhoto,0,0);
    const pixelX=x=>(x-extent.minX)*w/(extent.maxX-extent.minX);
    const pixelZ=z=>(z-extent.minZ)*h/(extent.maxZ-extent.minZ);
    const worldZ=y=>extent.minZ+y/h*(extent.maxZ-extent.minZ);
    // The deck occludes the river in the orthophoto. Only the terrain texture replaces those pixels.
    for (const bridge of roadsZ) {
      const first=Math.max(0,Math.floor(pixelZ(bridge-7.6)));
      const last=Math.min(h,Math.ceil(pixelZ(bridge+7.6)));
      for (let row=first;row<last;row++) {
        const z=worldZ(row+.5);
        const sampleZ=bridge+(bridge+18>extent.maxZ?-1:1)*(12+(row-first)*.085);
        const left=leftBank(z), right=rightBank(z);
        const refLeft=leftBank(sampleZ), refRight=rightBank(sampleZ);
        const inset=(refRight-refLeft)*.12;
        ctx.globalAlpha=clamp01((7.6-Math.abs(z-bridge))/.85);
        ctx.drawImage(productPhoto,pixelX(refLeft+inset),pixelZ(sampleZ),pixelX(refRight-inset)-pixelX(refLeft+inset),1,
          pixelX(left),row,pixelX(right)-pixelX(left),1);
      }
    }
    return canvas;
  }

  function prepareTransferDots() {
    const w=photo.naturalWidth,h=photo.naturalHeight;
    let colorSamples;
    try {
      colorSamples=[
        productPhoto.getContext('2d').getImageData(0,0,w,h).data,
        terrainPhoto.getContext('2d').getImageData(0,0,w,h).data,
      ];
    } catch { /* Draw the original source pixels directly when file-origin readback is restricted. */ }
    const columns=Array.from({length:Math.ceil(width/1.5)},()=>[]);
    for (const {color,count} of patches) {
      const xyz=color.geometry.attributes.position.array;
      const uv=color.geometry.attributes.uv;
      const floor=color.materialIndex===-2;
      const stride=count>450?18:9;
      for (let i=0;i<xyz.length;i+=stride) {
        const x=(xyz[i]+xyz[i+3]+xyz[i+6])/3;
        const y=(xyz[i+1]+xyz[i+4]+xyz[i+7])/3;
        const z=(xyz[i+2]+xyz[i+5]+xyz[i+8])/3;
        const index=i/3;
        const u=color.materialIndex==='leaf'?(uv.getX(index)+uv.getX(index+1)+uv.getX(index+2))/3:
          (x-extent.minX)/(extent.maxX-extent.minX);
        const v=color.materialIndex==='leaf'?1-(uv.getY(index)+uv.getY(index+1)+uv.getY(index+2))/3:
          (z-extent.minZ)/(extent.maxZ-extent.minZ);
        const sx=Math.min(w-1,Math.floor(clamp01(u)*w));
        const sy=Math.min(h-1,Math.floor(clamp01(v)*h));
        const pixels=colorSamples?.[Number(floor)], at=(sy*w+sx)*4;
        const tint=['concrete','pier'].includes(color.materialIndex)?'#bab8b2':
          pixels?'rgb('+pixels[at]+','+pixels[at+1]+','+pixels[at+2]+')':null;
        const seed=Math.sin(x*12.99+z*78.23+y*.619)*43758.5453;
        const column=Math.min(columns.length-1,Math.floor(clamp01((x-minX)/width)*columns.length));
        columns[column].push({x,y,z,sx,sy,floor,tint,order:seed-Math.floor(seed)});
      }
    }
    // Even release intervals make the visible count linear within every scan column.
    transferDots=columns.flatMap((dots,column)=>{
      const start=(column+.5)/columns.length*scanFraction;
      return dots.sort((a,b)=>a.order-b.order).map(({order,...dot},rank)=>({
        ...dot,start,delay:(rank+.5)/dots.length,
      }));
    });
  }

  async function loadProductTextures(restored=false) {
    const [ready,facade]=await Promise.all([photosReady,facadesReady]);
    if (!ready||disposed) return false;
    productFacade=facade;
    if (!productPhoto) buildTrafficFreePhoto();
    terrainPhoto??=buildTerrainPhoto();
    if (!concreteTile) prepareConcreteTile();
    if (!productRenderer) {
      if (!restored) prepareTransferDots();
      productRenderer=createReconstructionRenderer({group,bounds,photo:productPhoto,terrain:terrainPhoto,
        facade:productFacade,concrete:concreteTile,dots:transferDots,scanFraction,travelFraction,featherFraction,softwareRenderer});
      const surfaces=patches.map(({color})=>color);
      productRenderer.addLayer(restoreRefinement?surfaces.filter(({materialIndex:id})=>id===-1||typeof id==='string'):surfaces);
      transferDots=null;
    }
    return true;
  }

  function updateProduct(time) {
    if (!product||product==='loading') return false;
    const refining=product==='refining';
    const moving=refining||product==='growing-mesh'||product==='mapping-texture';
    if (!moving&&product===lastPresentedProduct) return false;
    lastPresentedProduct=product;
    if (moving && lastProductFrame!==null) productElapsed+=T.MathUtils.clamp(time-lastProductFrame,0,120);
    lastProductFrame=time;
    const growing=product==='growing-mesh', mapping=product==='mapping-texture';
    const progress=moving?clamp01(productElapsed/(reduced?100:growing?3000:refining?4000:6500)):1;
    if (refining) {
      refineFront=T.MathUtils.lerp(minX,maxX,progress);
      if (progress===1) {
        product='refined';
        refineFront=null;
        queueMicrotask(onProductComplete);
      }
      return progress<1;
    }
    const finished=product==='textured'||product==='refined';
    mappingProgress=mapping?progress:0;
    const attachedX=attachmentFront(progress);
    meshFront.value=mapping?attachedX-width*featherFraction:minX-1;
    for (const {face,edges,color,delay,count} of patches||[]) {
      if (!face) continue;
      const local=clamp01((progress-delay)/(1-delay));
      const vertices=growing?Math.floor(local*count/3)*3:count;
      face.geometry.setDrawRange(0,vertices);
      const {max}=color.geometry.boundingBox;
      face.visible=edges.visible=vertices>0&&!finished&&(!mapping||max.x>attachedX-width*featherFraction);
      face.material.transparent=mapping;
      face.material.depthWrite=!mapping;
      face.material.opacity=mapping?.52:1;
    }
    basemap.style.opacity=finished||mapping&&progress===1?'0':'1';
    const scanned=clamp01(progress/scanFraction)*100;
    basemap.style.clipPath=mapping?'inset(0 0 0 '+scanned+'%)':'';
    basemap.style.maskImage=mapping?'linear-gradient(90deg, transparent '+scanned+'%, black '+(scanned+featherFraction*100)+'%)':'';
    photo.hidden=mapping||finished;
    if (productPhoto) productPhoto.hidden=!photo.hidden;
    for (const {mesh} of sections) {
      mesh.visible=growing&&progress<1;
      mesh.material.opacity=1-smooth(progress);
      mesh.material.transparent=true;
      mesh.material.depthWrite=false;
    }
    if (moving&&progress===1) {
      product=growing?'mesh':'textured';
      queueMicrotask(onProductComplete);
    }
    return moving&&progress<1;
  }

  function attachmentFront(progress) {
    return minX+width*Math.max(0,(progress-travelFraction)/scanFraction);
  }

  function startProduct(kind,complete) {
    product=kind;
    onProductComplete=complete;
    productElapsed=0;
    lastProductFrame=null;
    request();
  }

  function projectProductColors(camera,width,height,lowDetail=false) {
    const mapping=product==='mapping-texture', refining=product==='refining', refined=product==='refined';
    productRenderer?.update({active:mapping||product==='textured'||refining||refined,mapping,
      progress:mappingProgress,front:refining?refineFront:refined?Infinity:null,refining,reduced,lowDetail});
  }

  // Only the matching exercise captures camera views on a 2D canvas.
  // Mesh mapping and refinement run exclusively in the WebGL renderer.
  function framePhoto(canvas,camera,facade) {
    const {width:w,height:h}=canvas;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#dbe6e5';
    ctx.fillRect(0,0,w,h);
    const pattern=facade&&ctx.createPattern(facade,'repeat');
    const transform=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const triangles=[];
    const vector=new T.Vector4();
    for (const mesh of photoScene.children) {
      const {geometry}=mesh, {position,uv}=geometry.attributes;
      const projection=transform.clone().multiply(mesh.matrixWorld);
      const walls=Array.isArray(mesh.material);
      const sourceWidth=walls?(facade?.width||1):photo.naturalWidth;
      const sourceHeight=walls?(facade?.height||1):photo.naturalHeight;
      const project=(wx,wy,wz,u,v)=>{
        vector.set(wx,wy,wz,1).applyMatrix4(projection);
        if (vector.w<1) return null;
        return {x:(1+vector.x/vector.w)*w/2,y:(1-vector.y/vector.w)*h/2,depth:vector.w,u,v};
      };
      const vertices=Array.from({length:position.count},(_,index)=>project(
        position.getX(index),position.getY(index),position.getZ(index),
        uv.getX(index)*sourceWidth,(1-uv.getY(index))*sourceHeight));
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
    triangles.sort((a,b)=>b.depth-a.depth);
    for (const {a,b,c,walls,materialIndex} of triangles) {
      const u=b.u-a.u,v=b.v-a.v,s=c.u-a.u,t=c.v-a.v, determinant=u*t-s*v;
      if (!determinant) continue;
      ctx.save();
      ctx.beginPath();
      const cx=(a.x+b.x+c.x)/3, cy=(a.y+b.y+c.y)/3;
      // A subpixel overlap prevents seams between adjacent photo triangles.
      for (const {x,y} of [a,b,c]) {
        const distance=Math.hypot(x-cx,y-cy)||1;
        ctx.lineTo(x+.9*(x-cx)/distance,y+.9*(y-cy)/distance);
      }
      ctx.closePath();
      if (walls && !pattern) {
        ctx.fillStyle=materialIndex?'#aaa9a0':'#d0cbbf';
        ctx.fill();
      } else {
        const x=b.x-a.x,y=b.y-a.y,xx=c.x-a.x,yy=c.y-a.y;
        const ax=(x*t-xx*v)/determinant, ay=(y*t-yy*v)/determinant;
        const bx=(xx*u-x*s)/determinant, by=(yy*u-y*s)/determinant;
        ctx.clip();
        ctx.setTransform(ax,ay,bx,by,a.x-ax*a.u-bx*a.v,a.y-ay*a.u-by*a.v);
        if (walls) {
          ctx.fillStyle=pattern;
          if (materialIndex>0) ctx.globalAlpha=.88;
          const left=Math.min(a.u,b.u,c.u), top=Math.min(a.v,b.v,c.v);
          const width=Math.max(a.u,b.u,c.u)-left+120, height=Math.max(a.v,b.v,c.v)-top+120;
          ctx.fillRect(left-60,top-60,width,height);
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
    const rounds=[];
    for (const [index,{x,z,name,surface,elevation}] of controls.entries()) {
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
      const views=[];
      for(const {name:angle,offset} of angles) {
        // Keep navigation and the loading animation responsive between camera captures.
        await new Promise(resolve=>setTimeout(resolve,0));
        if (disposed) return null;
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
        views.push({name:angle,canvas,matches,anchor});
      }
      const counts=new Map();
      for (const {matches} of views) for (const {position} of matches) {
        counts.set(position,(counts.get(position)||0)+1);
      }
      for (const view of views) view.matches=view.matches.filter(({position})=>counts.get(position)>=2);
      rounds.push({name,kind,views});
    }
    return rounds;
  }

  function update(time) {
    if (product==='refined' && lastPresentedProduct===product) return false;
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
      mesh.visible=amount>0&&!product;
      // Reveal the outline at a common height first, then separate roofs and banks vertically.
      mesh.scale.y=.08+.92*amount;
      mesh.material.opacity=amount;
      mesh.material.transparent=amount<1;
      mesh.material.depthWrite=amount>=1;
    }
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
    const showControls=state==='unlocated'||state==='landing';
    masts.visible=poleHeads.visible=showControls;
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
    const moving=updateProduct(time);
    if (product==='refined' && patches) {
      // The final GPU buffers no longer need the white mesh or the photo cameras.
      const materials=new Set();
      for (const {face,edges,color} of patches) {
        color.geometry.dispose();
        if (!face) continue;
        materials.add(face.material);
        materials.add(edges.material);
        group.remove(face,edges);
      }
      materials.forEach(material=>material.dispose());
      patches=null;
      photoScene.children.forEach(mesh=>mesh.geometry.dispose());
      photoScene.clear();
      terrainPhoto=null;
    }
    return moving||state==='joining'||state==='landing';
  }
  return {
    group, update, worldPoint, captureControlViews, basemap, projectBasemap,
    projectProductColors,
    controlPoint: index=>groundPoints[index],
    located: ()=>state==='located',
    modelKind: ()=>product||(sections.some(({mesh})=>mesh.visible)?'sparse':''),
    tetherLengths: ()=>tethers.filter(line=>line.visible).map(line=>line.scale.y),
    buildMesh(complete) {
      prepareMesh();
      startProduct('growing-mesh',complete);
    },
    async mapTexture(complete) {
      if (!await loadProductTextures() || disposed) return false;
      startProduct('mapping-texture',complete);
      return true;
    },
    refineProduct(complete) {
      prepareRefinement();
      startProduct('refining',complete);
    },
    restoringProduct: ()=>Boolean(restoring),
    restoreTextured(refined=false) {
      if (product==='refined'||(!refined&&product==='textured')) return Promise.resolve(true);
      restoreRefinement ||= refined;
      if (restoring) return restoring;
      prepareMesh(refined);
      product=refined?'loading':'mesh';
      request();
      restoring=loadProductTextures(true).then(ready=>{
        if (!ready||disposed) return false;
        if (restoreRefinement) prepareRefinement();
        product=restoreRefinement?'refined':'textured';
        request();
        return true;
      }).finally(()=>{
        restoring=null;
        restoreRefinement=false;
      });
      return restoring;
    },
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
    setVisible(visible) {
      if (visible) {if (!group.parent) scene.add(group);}
      else {group.removeFromParent();basemap.remove();}
    },
    dispose() {
      disposed=true;
      productRenderer?.dispose();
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
