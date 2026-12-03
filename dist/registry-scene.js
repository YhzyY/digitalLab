'use strict';

function createRegistryScene({scene,bounds,trees,layer,request,onPick}) {
  const T=THREE, map=citySurveyMap, objects=cityRegistry.objects(bounds);
  const group=new T.Group();
  group.name='city-object-registry';
  scene.add(group);
  const inside=p=>p.x>=bounds.minX&&p.x<=bounds.maxX&&p.z>=bounds.minZ&&p.z<=bounds.maxZ;
  const positions=[], outlines=new Map(), proxies=[];
  const unitBox=new T.BoxGeometry(1,1,1);
  const proxyMaterial=new T.MeshBasicMaterial({side:T.DoubleSide});
  const raycaster=new T.Raycaster();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let enabled=false, started=null, callback, disposed=false, hovered=null, selected=null;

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
  const treesStart=positions.length;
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
  const treesEnd=positions.length;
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
  // Expand each segment into a screen-space ribbon. WebGL native lines can be limited to one pixel.
  const ribbons=new T.InstancedBufferGeometry();
  ribbons.setAttribute('position',new T.Float32BufferAttribute([0,-1,0, 1,-1,0, 1,1,0, 0,1,0],3));
  ribbons.setIndex([0,1,2,0,2,3]);
  const segments=new T.InstancedInterleavedBuffer(new Float32Array(positions),6,1);
  ribbons.setAttribute('endpointA',new T.InterleavedBufferAttribute(segments,3,0));
  ribbons.setAttribute('endpointB',new T.InterleavedBufferAttribute(segments,3,3));
  ribbons.instanceCount=positions.length/6;
  ribbons.setAttribute('radius',new T.InstancedBufferAttribute(Float32Array.from(
    {length:ribbons.instanceCount},(_,i)=>i*6>=treesStart && i*6<treesEnd ? 2.1 : 5.2),1));
  const uniforms={front:{value:bounds.minX},alpha:{value:0},clock:{value:0},viewport:{value:new T.Vector2(1,1)}};
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,depthTest:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute vec3 endpointA,endpointB;
      attribute float radius; uniform vec2 viewport; varying vec3 world; varying float edge;
      void main(){
        vec4 a=projectionMatrix*modelViewMatrix*vec4(endpointA,1.0);
        vec4 b=projectionMatrix*modelViewMatrix*vec4(endpointB,1.0);
        vec2 delta=(b.xy/b.w-a.xy/a.w)*viewport;
        vec2 normal=vec2(-delta.y,delta.x)/max(length(delta),0.001);
        vec4 clip=mix(a,b,position.x);
        clip.xy+=normal*position.y*radius*2.0/viewport*clip.w;
        gl_Position=clip; world=mix(endpointA,endpointB,position.x); edge=position.y;
      }`,
    fragmentShader:`varying vec3 world; varying float edge; uniform float front,alpha,clock;
      void main(){
        if(world.x>front) discard;
        float halo=1.0-smoothstep(.20,1.0,abs(edge));
        float core=1.0-smoothstep(.10,.45,abs(edge));
        float head=exp(-abs(world.x-front)*.16);
        float bit=smoothstep(.72,.98,sin(world.z*.78+world.y*1.9-clock*3.5));
        vec3 gold=mix(vec3(1.,.51,.035),vec3(1.,.92,.47),core);
        gold=mix(gold,vec3(1.,.99,.82),core*max(head,bit)*.85);
        gl_FragColor=vec4(gold,alpha*halo*(.38+.62*core));
      }`});
  const scan=new T.Mesh(ribbons,material);
  scan.frustumCulled=false;scan.renderOrder=30;scan.visible=false;group.add(scan);

  const curtainGeometry=new T.PlaneGeometry(bounds.maxZ-bounds.minZ,22);
  const curtainMaterial=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,depthTest:false,
    side:T.DoubleSide,forceSinglePass:true,
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`varying vec2 v; uniform float alpha,clock;
      void main(){
        float bars=step(.8,fract(v.x*48.0))*step(.64,fract(v.y*5.0-clock*.65+sin(floor(v.x*48.0))));
        float base=exp(-v.y*65.0);
        gl_FragColor=vec4(1.,.75+.20*base,.15+.45*base,
          alpha*(base*.86+(1.0-v.y)*(.10+.36*bars)));
      }`});
  const curtain=new T.Mesh(curtainGeometry,curtainMaterial);
  curtain.rotation.y=Math.PI/2;curtain.position.set(bounds.minX,9,(bounds.minZ+bounds.maxZ)/2);
  curtain.visible=false;curtain.renderOrder=31;group.add(curtain);

  // The guide pulses on a separate canvas so an idle textured model need not render every frame.
  const guide=document.createElement('canvas');
  guide.className='registry-guide';guide.setAttribute('aria-hidden','true');layer.prepend(guide);
  const hoverOutline=guide.cloneNode();guide.after(hoverOutline);
  const vector=new T.Vector3();
  const buildings=objects.filter(object=>object.kind==='building');
  const phases=[buildings,...objects.filter(object=>object.kind==='bridge').map(bridge=>[bridge])].filter(list=>list.length);
  let phase=0, timer, pulse, dirty=true, lastView='';
  function showPhase() {
    clearTimeout(timer);
    dirty=true;
    pulse?.cancel();
    if (!reduced) {
      pulse=guide.animate([{opacity:.20},{opacity:1,offset:.4},{opacity:.90,offset:.58},{opacity:.20}],
        {duration:1450,iterations:selected?Infinity:1,easing:'ease-in-out',fill:'both'});
      if (!selected && phases.length) timer=setTimeout(()=>{
        phase=(phase+1)%phases.length;showPhase();
      },1450);
    }
    request();
  }
  function paintGuide(camera,width,height) {
    if (!enabled) return;
    const matrix=camera.matrixWorld.elements.join(',')+camera.projectionMatrix.elements.join(',');
    const ratio=Math.min(devicePixelRatio||1,1.5);
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if (guide.width!==w || guide.height!==h) {
      for (const canvas of [guide,hoverOutline]) {canvas.width=w;canvas.height=h;}
      dirty=true;
    }
    if (!dirty && lastView===matrix) return;
    lastView=matrix;dirty=false;
    const targets=selected?[selected]:reduced?objects:(phases[phase]||[]);
    function drawEdges(canvas,list,hoverOnly=false) {
      const ctx=canvas.getContext('2d');
      ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
      if (!list.length) return;
      const edges=new Path2D(), roofs=new Path2D();
      function vertex(path,x,y,z,first) {
        vector.set(x,y,z).project(camera);
        const px=(1+vector.x)*width/2,py=(1-vector.y)*height/2;
        if (first) path.moveTo(px,py);else path.lineTo(px,py);
      }
      for (const object of list) {
        const lines=outlines.get(object.id);
        for (let i=0;i<lines.length;i+=3) vertex(edges,lines[i],lines[i+1],lines[i+2],i%6===0);
        const west=Math.max(bounds.minX,object.x-object.w/2),east=Math.min(bounds.maxX,object.x+object.w/2);
        const north=Math.max(bounds.minZ,object.z-object.d/2),south=Math.min(bounds.maxZ,object.z+object.d/2);
        const xs=object.kind==='bridge'?[west,...[20,58].filter(x=>x>west&&x<east),east]:[west,east];
        const rim=[...xs.map(x=>[x,north]),...xs.reverse().map(x=>[x,south])];
        rim.forEach(([x,z],i)=>vertex(roofs,x,object.kind==='bridge'?map.bridgeDeckElevation(x)+.15:object.y+object.h,z,i===0));
        roofs.closePath();
      }
      ctx.fillStyle=hoverOnly?'#ffe79e40':'#ffbf3968';ctx.fill(roofs);
      ctx.lineJoin=ctx.lineCap='round';
      for (const [width,color] of [[7,'#fdac193f'],[3.3,'#ffbd31d9'],[1.4,'#fff1ad']]) {
        ctx.lineWidth=hoverOnly?width*.65:width;ctx.strokeStyle=color;ctx.stroke(edges);
      }
    }
    drawEdges(guide,targets);
    drawEdges(hoverOutline,!selected && hovered && !targets.includes(hovered)?[hovered]:[],true);
  }
  function select(object) {
    if (!enabled||!object) return;
    selected=object;showPhase();onPick(object);
  }
  function hit(camera,x,y) {
    if (!enabled) return null;
    raycaster.setFromCamera(new T.Vector2(x*2-1,1-y*2),camera);
    return raycaster.intersectObjects(proxies,false).find(({point})=>inside(point))?.object.userData.object||null;
  }
  return {
    objects,
    start(complete) {
      enabled=false;callback=complete;
      started=performance.now();scan.visible=curtain.visible=true;request();
    },
    enable() { enabled=true;showPhase(); },
    hover(camera,x,y) {
      const object=hit(camera,x,y);
      if (!selected && hovered!==object) {hovered=object;dirty=true;request();}
      return !!object;
    },
    pick(camera,x,y) { select(hit(camera,x,y)); },
    select,
    clearHover() { if (hovered) {hovered=null;dirty=true;request();} },
    update(time,camera,width,height) {
      if (disposed) return false;
      paintGuide(camera,width,height);
      if (started===null) return false;
      const progress=reduced?1:Math.min(1,Math.max(0,time-started)/4100);
      uniforms.viewport.value.set(width,height);
      uniforms.clock.value=time/1000;
      uniforms.front.value=bounds.minX+(bounds.maxX-bounds.minX)*Math.min(1,progress/.76);
      uniforms.alpha.value=Math.min(1,progress/.04)*(1-Math.max(0,(progress-.84)/.16));
      curtain.position.x=uniforms.front.value;curtain.visible=progress<.76;
      if (progress>=1) {
        started=null;scan.visible=curtain.visible=false;
        enabled=true;showPhase();callback?.();
        return false;
      }
      return true;
    },
    dispose() {
      disposed=true;clearTimeout(timer);pulse?.cancel();guide.remove();hoverOutline.remove();scene.remove(group);
      [ribbons,curtainGeometry,unitBox].forEach(item=>item.dispose());
      [material,curtainMaterial,proxyMaterial].forEach(item=>item.dispose());
    },
  };
}
