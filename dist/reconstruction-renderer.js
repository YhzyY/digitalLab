'use strict';

let surveyTextureBundle;
function loadReconstructionPhoto(url) {
  const image=new Image();
  if (location.protocol==='file:'&&!globalThis.citySurveyTextures) {
    surveyTextureBundle??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='assets/survey-textures.js';
      script.onload=()=>resolve();
      script.onerror=()=>{surveyTextureBundle=null;reject(new Error('无法加载本地航拍纹理'));};
      document.head.append(script);
    });
  }
  image.ready=Promise.resolve(surveyTextureBundle).then(()=>{
    image.src=globalThis.citySurveyTextures?.[url]||url;
    return image.decode();
  });
  return image;
}

// Product meshes and source pixels stay on the GPU while the student moves the camera.
function createReconstructionRenderer({group,bounds,photo,terrain,facade,concrete,dots,scanFraction,travelFraction,featherFraction,softwareRenderer=false}) {
  const T=THREE, width=bounds.maxX-bounds.minX;
  const textures=new Map(), layers=[], materials=[], geometries=[];
  const uniforms={
    textureFront:{value:bounds.minX}, feather:{value:width*featherFraction},
    refinementFront:{value:bounds.minX-1}, waveFront:{value:bounds.minX},
    waveWidth:{value:width*.007}, waveActive:{value:0},
    mappingProgress:{value:0}, travel:{value:travelFraction},
    handoff:{value:scanFraction*featherFraction/travelFraction},
  };
  const vertexDeclarations='varying vec3 surveyPosition;\n';
  const fragmentDeclarations=`
    varying vec3 surveyPosition;
    uniform float textureFront, feather, refinementFront, waveFront, waveWidth, waveActive;
  `;
  function texture(source,repeats=1) {
    if (!source) return null;
    if (textures.has(source)) return textures.get(source);
    const map=new T.CanvasTexture(source);
    map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.y=repeats;
    map.anisotropy=softwareRenderer?1:4;
    textures.set(source,map);
    return map;
  }

  function addLayer(surfaces,{refined=false,refinedTerrain,refinedFacade,canopyTiles={},lowDetail=false}={}) {
    const buckets=new Map();
    const color=new T.Color();
    for (const surface of surfaces) {
      const id=surface.materialIndex, {position,uv,normal,shade}=surface.geometry.attributes;
      const crown=canopyTiles[id], leaf=id==='leaf', cement=id==='concrete'||id==='pier';
      const walls=typeof id==='number'&&id>=0;
      const source=walls?(refined?refinedFacade:facade):cement?concrete:
        crown||(id===-2?(refined?refinedTerrain:terrain):photo);
      const tint=typeof id==='string'&&!leaf&&!cement&&!crown?id:null;
      if (!buckets.has(id)) buckets.set(id,{position:[],uv:[],color:[],source,tint,walls,crown:!!crown,
        mode:refined?'introduced':walls||leaf||id===-2?'replaced':'fixed'});
      const bucket=buckets.get(id);
      for (let i=0;i<position.count;i++) {
        bucket.position.push(position.getX(i),position.getY(i),position.getZ(i));
        bucket.uv.push(uv.getX(i),uv.getY(i));
        const brightness=crown?shade.getX(i):(tint||leaf||cement)?
          .72+.28*Math.max(0,.72*normal.getY(i)-.4*normal.getX(i)+.35*normal.getZ(i)):
          walls&&id>0?.84:1;
        color.set(tint||'#ffffff').multiplyScalar(brightness);
        bucket.color.push(color.r,color.g,color.b);
      }
    }
    for (const data of buckets.values()) {
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(data.position,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));
      geometry.setAttribute('color',new T.Float32BufferAttribute(data.color,3));
      geometry.computeBoundingSphere();
      const material=new T.MeshBasicMaterial({map:data.tint?null:texture(data.source,refined&&data.walls?2:1),
        vertexColors:true,transparent:true,forceSinglePass:true,depthWrite:true,side:T.DoubleSide,toneMapped:false});
      material.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,uniforms);
        shader.vertexShader=vertexDeclarations+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nsurveyPosition = position;');
        const refineCut=data.mode==='introduced'?'if (surveyPosition.x > refinementFront) discard;':
          data.mode==='replaced'?'if (surveyPosition.x <= refinementFront) discard;':'';
        shader.fragmentShader=fragmentDeclarations+shader.fragmentShader.replace('#include <opaque_fragment>',`
          ${refineCut}
          float coverage = 1.0 - smoothstep(textureFront - feather, textureFront, surveyPosition.x);
          if (coverage < 0.002) discard;
          diffuseColor.a *= coverage;
          float glow = exp(-pow((surveyPosition.x - waveFront) / waveWidth, 2.0)) * waveActive;
          outgoingLight = mix(outgoingLight, vec3(0.22, 0.95, 0.71), glow * 0.75);
          #include <opaque_fragment>
        `);
      };
      material.customProgramCacheKey=()=>data.mode;
      const mesh=new T.Mesh(geometry,material);
      mesh.visible=false;
      mesh.name='reconstruction-'+data.mode;
      mesh.userData.refinementMode=data.mode;
      mesh.userData.crown=data.crown;
      mesh.userData.lowDetail=lowDetail;
      group.add(mesh);
      layers.push(mesh);
      geometries.push(geometry);
      materials.push(material);
    }
  }

  const dotGeometry=new T.BufferGeometry();
  const positions=[],colors=[],timing=[];
  const color=new T.Color();
  for (const {x,y,z,tint,start,delay} of dots) {
    positions.push(x,y,z);
    color.set(tint||'#59735b');
    colors.push(color.r,color.g,color.b);
    timing.push(start,delay);
  }
  dotGeometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  dotGeometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  dotGeometry.setAttribute('release',new T.Float32BufferAttribute(timing,2));
  const dotMaterial=new T.PointsMaterial({size:2.6,sizeAttenuation:false,vertexColors:true,
    transparent:true,depthWrite:false,toneMapped:false});
  dotMaterial.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=`attribute vec2 release; uniform float mappingProgress, travel, handoff;
      varying float visibility;\n`+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float age = (mappingProgress - release.x) / travel;
        float flight = clamp((age - release.y) / (1.0 - release.y), 0.0, 1.0);
        transformed.y = mix(0.18, position.y, smoothstep(0.0, 1.0, flight));
        visibility = step(release.y, age) * (1.0 - smoothstep(1.0, 1.0 + handoff, age));
      `);
    shader.fragmentShader='varying float visibility;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if (visibility < 0.002) discard;
      diffuseColor.a *= visibility;
      #include <opaque_fragment>
    `);
  };
  const pointCloud=new T.Points(dotGeometry,dotMaterial);
  pointCloud.name='reconstruction-color-transfer';
  pointCloud.frustumCulled=false;
  pointCloud.visible=false;
  group.add(pointCloud);
  geometries.push(dotGeometry);
  materials.push(dotMaterial);

  return {
    addLayer,
    update({active,mapping,progress,front,refining,reduced,lowDetail=false}) {
      layers.forEach(mesh=>{
        const mode=mesh.userData.refinementMode;
        mesh.visible=active&&(mode!=='introduced'||front!==null)&&(mode!=='replaced'||front!==Infinity)&&
          (!mesh.userData.crown||mesh.userData.lowDetail===lowDetail);
      });
      pointCloud.visible=mapping&&!reduced;
      uniforms.mappingProgress.value=progress;
      uniforms.textureFront.value=mapping?
        bounds.minX+width*Math.max(0,(progress-travelFraction)/scanFraction):bounds.maxX+width;
      uniforms.refinementFront.value=front===null?bounds.minX-1:Number.isFinite(front)?front:bounds.maxX+1;
      uniforms.waveFront.value=front||0;
      uniforms.waveActive.value=refining&&!reduced?1:0;
    },
    dispose() {
      [...layers,pointCloud].forEach(mesh=>group.remove(mesh));
      materials.forEach(material=>material.dispose());
      geometries.forEach(geometry=>geometry.dispose());
      textures.forEach(map=>map.dispose());
    },
  };
}
