'use strict';

function createRegistryScene({scene,bounds,trees,request,onPick}) {
  const T=THREE, map=citySurveyMap, objects=cityRegistry.objects(bounds);
  const group=new T.Group();
  group.name='city-object-registry';
  scene.add(group);
  const inside=p=>p.x>=bounds.minX&&p.x<=bounds.maxX&&p.z>=bounds.minZ&&p.z<=bounds.maxZ;
  const positions=[], outlines=new Map(), proxies=[];
  const unitBox=new T.BoxGeometry(1,1,1);
  const proxyMaterial=new T.MeshBasicMaterial({side:T.DoubleSide});
  const raycaster=new T.Raycaster();
  let enabled=false, started=null, callback, disposed=false, hovered=null;

  // Clip line segments to the selected survey boundary, including partially visible objects.
  function segment(a,b,target=positions) {
    let near=0, far=1;
    for (const [axis,min,max] of [[0,bounds.minX,bounds.maxX],[2,bounds.minZ,bounds.maxZ]]) {
      const delta=b[axis]-a[axis];
      if (Math.abs(delta)<1e-9) { if (a[axis]<min||a[axis]>max) return; }
      else {
        const first=(min-a[axis])/delta, second=(max-a[axis])/delta;
        near=Math.max(near,Math.min(first,second));
        far=Math.min(far,Math.max(first,second));
      }
    }
    if (near>far) return;
    target.push(...a.map((v,i)=>v+(b[i]-v)*near),...a.map((v,i)=>v+(b[i]-v)*far));
  }
  function path(points,target=positions,closed=false) {
    for (let i=1;i<points.length;i++) segment(points[i-1],points[i],target);
    if (closed) segment(points.at(-1),points[0],target);
  }
  function box(x,y,z,w,h,d,target) {
    const bottom=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+a*w/2,y,z+b*d/2]);
    const top=bottom.map(([x,,z])=>[x,y+h,z]);
    path(bottom,target,true);path(top,target,true);
    bottom.forEach((a,i)=>segment(a,top[i],target));
  }
  for (const object of objects) {
    const lines=[];
    if (object.kind==='building') box(object.x,object.y,object.z,object.w,object.h,object.d,lines);
    else {
      for (const offset of [-6.45,6.45]) {
        for (const height of [0,1.15]) path([1,10,20,29,39,49,58,64,71].map(x=>[x,map.bridgeDeckElevation(x)+height,object.z+offset]),lines);
      }
      for (const {x,y,z,height,radius} of map.bridgePiers(object.z)) box(x,y-height/2,z,radius*2,height,radius*2,lines);
      for (const x of [1,71]) segment([x,.3,object.z-6.45],[x,.3,object.z+6.45],lines);
    }
    outlines.set(object.id,lines);
    positions.push(...lines);
    const proxy=new T.Mesh(unitBox,proxyMaterial);
    proxy.position.set(object.x,object.y+object.h/2,object.z);
    proxy.scale.set(object.w,object.h,object.d);
    proxy.updateMatrixWorld();
    proxy.userData.object=object;
    proxies.push(proxy);
  }
  for (const {x,z,parts} of trees) {
    if (!inside({x,z})) continue;
    const stem=parts[0].matrix.elements;
    segment([x,.56,z],[x,stem[13]*2-.56,z]);
    for (const {matrix} of parts.slice(1)) {
      for (const plane of ['xy','xz','yz']) {
        const ring=Array.from({length:17},(_,i)=>{
          const a=i/16*Math.PI*2, u=Math.cos(a),v=Math.sin(a);
          return new T.Vector3(plane==='yz'?0:u,plane==='xz'?0:plane==='yz'?u:v,plane==='xy'?0:v).applyMatrix4(matrix).toArray();
        });
        path(ring);
      }
    }
  }
  const {lake,shoreShape,groundElevation}=map;
  path(Array.from({length:81},(_,i)=>{
    const a=i/80*Math.PI*2, r=shoreShape(a),x=lake.x+Math.cos(a)*lake.rx*r,z=lake.z+Math.sin(a)*lake.rz*r;
    return [x,groundElevation(x,z)+.15,z];
  }));
  for (const bank of [map.leftBank,map.rightBank]) path(Array.from({length:121},(_,i)=>{
    const z=map.extent.minZ+i*2,x=bank(z);
    return [x,groundElevation(x,z)+.2,z];
  }));
  for (const x of map.roadsX) for (const side of [-1,1]) path([[x+side*5.3,.66,map.extent.minZ],[x+side*5.3,.66,map.extent.maxZ]]);
  for (const z of map.roadsZ) for (const side of [-1,1]) {
    path([[map.extent.minX,.66,z+side*5.3],[1,.66,z+side*5.3]]);
    path([[71,.66,z+side*5.3],[map.extent.maxX,.66,z+side*5.3]]);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const uniforms={front:{value:bounds.minX},alpha:{value:0},clock:{value:0}};
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:'varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`varying vec3 p; uniform float front,alpha,clock;
      void main(){ if(p.x>front) discard;
        float readout=pow(max(0.0,sin(p.y*2.8+p.z*1.7-clock*5.0)),12.0);
        float head=exp(-abs(p.x-front)*0.3);
        gl_FragColor=vec4(mix(vec3(1.0,.65,.08),vec3(1.0,.95,.62),max(head,readout)),alpha); }`,
  });
  const scan=new T.LineSegments(geometry,material);
  scan.visible=false;
  group.add(scan);
  const highlightGeometry=new T.BufferGeometry();
  const highlightMaterial=new T.LineBasicMaterial({color:'#ffcb42',transparent:true,depthTest:false,depthWrite:false});
  const highlight=new T.LineSegments(highlightGeometry,highlightMaterial);
  highlight.renderOrder=30;
  highlight.visible=false;
  group.add(highlight);
  const sparkleMaterial=new T.PointsMaterial({color:'#ffe8a0',size:3,sizeAttenuation:false,transparent:true,opacity:.9,depthTest:false,depthWrite:false});
  const sparkle=new T.Points(highlightGeometry,sparkleMaterial);
  sparkle.renderOrder=31;
  sparkle.visible=false;
  group.add(sparkle);
  function focus(object) {
    if (hovered===object?.id) return;
    hovered=object?.id||null;
    highlight.visible=sparkle.visible=enabled&&!!object;
    if (object) {
      highlightGeometry.setAttribute('position',new T.Float32BufferAttribute(outlines.get(object.id),3));
      highlightGeometry.computeBoundingSphere();
    }
    request();
  }
  function hit(camera,x,y) {
    if (!enabled) return null;
    raycaster.setFromCamera(new T.Vector2(x*2-1,1-y*2),camera);
    return raycaster.intersectObjects(proxies,false).find(({point})=>inside(point))?.object.userData.object||null;
  }
  return {
    objects,
    start(complete) {
      enabled=false; focus(null); callback=complete;
      started=performance.now();scan.visible=true;request();
    },
    enable() { enabled=true; },
    hover(camera,x,y) { const object=hit(camera,x,y);focus(object);return !!object; },
    pick(camera,x,y) { const object=hit(camera,x,y);if(object){focus(object);onPick(object);} },
    select(object) { focus(object);if(enabled)onPick(object); },
    clearHover() { focus(null); },
    update(time) {
      if (started===null||disposed) return false;
      const p=matchMedia('(prefers-reduced-motion: reduce)').matches?1:Math.min(1,(time-started)/3600);
      uniforms.clock.value=time/1000;
      uniforms.front.value=bounds.minX+(bounds.maxX-bounds.minX)*Math.min(1,p/.7);
      uniforms.alpha.value=Math.min(1,p/.05)*(1-Math.max(0,(p-.82)/.18));
      if (p>=1) { started=null;scan.visible=false;enabled=true;callback?.();return false; }
      return true;
    },
    dispose() {
      disposed=true;scene.remove(group);
      [geometry,highlightGeometry,unitBox].forEach(item=>item.dispose());
      [material,highlightMaterial,sparkleMaterial,proxyMaterial].forEach(item=>item.dispose());
    },
  };
}
