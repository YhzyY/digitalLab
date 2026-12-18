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
  const textures=new Map(), layers=[];
  let finished=false;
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

  function addMesh(geometry,source,mode,{matrices,repeats=1,lowDetail=false,planes}={}) {
    const material=new T.MeshBasicMaterial({map:texture(source,repeats),vertexColors:!matrices,
      transparent:true,forceSinglePass:true,depthWrite:true,side:T.DoubleSide,toneMapped:false});
    if (planes) material.clippingPlanes=planes;
    material.onBeforeCompile=shader=>{
      // Share crown geometry. For a rotation and scale, the inverse transpose
      // is the instance matrix divided column-wise by the squared scale.
      if (matrices) {
        shader.vertexShader='varying float treeLight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          mat3 im = mat3(instanceMatrix);
          vec3 n = normalize(im * (position / vec3(dot(im[0],im[0]), dot(im[1],im[1]), dot(im[2],im[2]))));
          treeLight = 0.63 + 0.37 * max(0.0, dot(n, vec3(-0.44,0.83,0.34)));
        `);
        shader.fragmentShader='varying float treeLight;\n'+shader.fragmentShader.replace(
          '#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb *= treeLight;');
      }
      if (finished) return;
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=vertexDeclarations+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsurveyPosition = '+(matrices?'(instanceMatrix * vec4(position,1.0)).xyz':'position')+';');
      const refineCut=mode==='introduced'?'if (surveyPosition.x > refinementFront) discard;':
        mode==='replaced'?'if (surveyPosition.x <= refinementFront) discard;':'';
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
    material.customProgramCacheKey=()=>(matrices?'tree-':'')+(finished?'final':mode);
    const mesh=matrices?new T.InstancedMesh(geometry,material,matrices.length):new T.Mesh(geometry,material);
    matrices?.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    mesh.visible=false;
    mesh.name='reconstruction-'+mode;
    mesh.userData={refinementMode:mode,crown:!!matrices,lowDetail};
    group.add(mesh);
    layers.push(mesh);
  }

  function addLayer(surfaces,{refined=false,refinedTerrain,refinedFacade}={}) {
    const buckets=new Map();
    for(const {geometry,materialIndex:id} of surfaces) {
      if(!buckets.has(id)) buckets.set(id,{pieces:[],count:0});
      const bucket=buckets.get(id);
      bucket.pieces.push(geometry.attributes);
      bucket.count+=geometry.attributes.position.count;
    }
    for(const [id,{pieces,count}] of buckets) {
      const leaf=id==='leaf',cement=id==='concrete'||id==='pier',walls=typeof id==='number'&&id>=0;
      const tint=typeof id==='string'&&!leaf&&!cement?id:null;
      const source=tint?null:walls?(refined?refinedFacade:facade):cement?concrete:id===-2?(refined?refinedTerrain:terrain):photo;
      const mode=refined?'introduced':walls||leaf||id===-2?'replaced':'fixed';
      const xyz=new Float32Array(count*3),uv=new Float32Array(count*2),rgb=new Float32Array(count*3);
      const color=new T.Color(tint||'#ffffff');
      let offset=0;
      if (!tint&&!leaf&&!cement) rgb.fill(walls&&id>0?.84:1);
      for(const part of pieces) {
        xyz.set(part.position.array,offset*3);
        uv.set(part.uv.array,offset*2);
        if (tint||leaf||cement) {
          const n=part.normal.array;
          for(let i=0,j=offset*3;i<n.length;i+=3,j+=3) {
            const light=.72+.28*Math.max(0,.72*n[i+1]-.4*n[i]+.35*n[i+2]);
            rgb[j]=color.r*light;
            rgb[j+1]=color.g*light;
            rgb[j+2]=color.b*light;
          }
        }
        offset+=part.position.count;
      }
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(xyz,3));
      geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
      geometry.setAttribute('color',new T.BufferAttribute(rgb,3));
      addMesh(geometry,source,mode,{repeats:refined&&walls?2:1});
    }
  }

  function addCanopies(geometry,tiles,instances,planes,lowDetail=false) {
    for (const [id,matrices] of instances) {
      addMesh(geometry,tiles[id],'introduced',{matrices,planes,lowDetail});
    }
  }

  function makeTransferCloud(dots) {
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
    return pointCloud;
  }
  let pointCloud=dots?.length?makeTransferCloud(dots):null;
  function release(mesh) {
    mesh.removeFromParent();
    mesh.dispose?.();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  function finish() {
    finished=true;
    if (pointCloud) { release(pointCloud); pointCloud=null; }
    for (let i=layers.length-1;i>=0;i--) {
      const mesh=layers[i];
      if (mesh.userData.refinementMode==='replaced') {
        release(mesh);
        layers.splice(i,1);
      } else mesh.material.needsUpdate=true;
    }
    for (const [source,map] of textures) {
      if (!layers.some(mesh=>mesh.material.map===map)) {map.dispose();textures.delete(source);}
    }
  }

  return {
    addLayer, addCanopies,
    update({active,mapping,progress,front,refining,reduced,lowDetail=false}) {
      if (front===Infinity&&!finished) finish();
      layers.forEach(mesh=>{
        const mode=mesh.userData.refinementMode;
        mesh.visible=active&&(mode!=='introduced'||front!==null)&&(mode!=='replaced'||front!==Infinity)&&
          (!mesh.userData.crown||mesh.userData.lowDetail===lowDetail);
      });
      if(pointCloud) pointCloud.visible=mapping&&!reduced;
      uniforms.mappingProgress.value=progress;
      uniforms.textureFront.value=mapping?
        bounds.minX+width*Math.max(0,(progress-travelFraction)/scanFraction):bounds.maxX+width;
      uniforms.refinementFront.value=front===null?bounds.minX-1:Number.isFinite(front)?front:bounds.maxX+1;
      uniforms.waveFront.value=front||0;
      uniforms.waveActive.value=refining&&!reduced?1:0;
    },
    dispose() {
      layers.forEach(release);
      if (pointCloud) release(pointCloud);
      textures.forEach(map=>map.dispose());
    },
  };
}
