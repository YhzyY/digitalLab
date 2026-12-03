'use strict';

globalThis.createFireScene=function(parent,site,building){
  const T=THREE,[x,roofY,z]=site.anchor;
  const root=new T.Group();root.name='fire-response';root.visible=false;parent.add(root);
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const tint=new T.Mesh(new T.BoxGeometry(building.w+.16,building.h+.16,building.d+.16),
    new T.MeshBasicMaterial({color:0xff7167,transparent:true,opacity:.32,depthWrite:false}));
  tint.name='fire-building';tint.renderOrder=3;tint.position.set(x,roofY-building.h/2,z);root.add(tint);

  // Soft sprites face both the overview and street cameras. The plume fades as it rises.
  function particleMap(smoke){
    const size=64,rgba=new Uint8Array(size*size*4);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const h=j/(size-1),u=i/(size-1)*2-1,k=(j*size+i)*4;
      const edge=smoke ? 1-Math.hypot(u,(h-.5)*2)
        : 1-Math.abs(u+.14*Math.sin(h*7)-.15*h)/(.54*(1-h)**.73+.025);
      const texture=.83+.17*Math.sin(i*.37+j*.13)*Math.cos(j*.32-i*.15);
      const heat=Math.max(0,edge)*(1-h);
      const shade=37+Math.round(22*texture);
      rgba[k]=smoke?shade:255;rgba[k+1]=smoke?shade:Math.min(244,56+245*heat);
      rgba[k+2]=smoke?shade+2:Math.round(8+100*heat**2);
      const alpha=smoke?Math.max(0,edge)**.8:texture*Math.min(1,h*18,(1-h)*8)*Math.min(1,Math.max(0,edge)*4);
      rgba[k+3]=Math.round(255*alpha);
    }
    const map=new T.DataTexture(rgba,size,size);map.magFilter=map.minFilter=T.LinearFilter;
    map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;return map;
  }
  const source={x:x-building.w*.19,z:z+building.d*.28};
  function sprites(name,count,map){
    const group=new T.Group();group.name=name;root.add(group);
    for(let i=0;i<count;i++){
      const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}));
      sprite.renderOrder=name==='fire-flames'?5:4;
      group.add(sprite);
    }
    return group;
  }
  const smoke=sprites('fire-smoke',13,particleMap(true)),flames=sprites('fire-flames',9,particleMap(false));
  const truck=new T.Group();truck.name='fire-engine';root.add(truck);
  function block(color,px,py,pz,w,h,d){
    const piece=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshLambertMaterial({color}));
    piece.position.set(px,py,pz);truck.add(piece);return piece;
  }
  block(0x333b3e,0,.55,0,2.12,.34,6.4);
  block(0xbf2923,0,1.57,.94,2.12,1.75,4.28);
  block(0xd93529,0,1.56,-2.23,2.1,1.75,1.94);
  block(0x324e58,0,1.90,-3.22,1.88,.70,.06);
  for(const side of [-1,1]){
    block(0x42616b,side*1.064,1.92,-2.19,.04,.60,1.35);
    block(0xffe8cb,side*1.07,1.05,0,.045,.14,6.05);
    block(0xd0d3cc,side*1.07,1.67,1.05,.05,.89,3.63);
    for(const pz of [-2.12,1.70,2.47]){
      const tyre=new T.Mesh(new T.CylinderGeometry(.43,.43,.22,14),new T.MeshLambertMaterial({color:0x292e31}));
      tyre.rotation.z=Math.PI/2;tyre.position.set(side*1.00,.43,pz);truck.add(tyre);
    }
    block(0xf3e6be,side*.74,1.08,-3.24,.43,.23,.08);
    block(0xd1d6d4,side*.35,2.59,.7,.085,.12,4.7);
  }
  for(let pz=-1.5;pz<3;pz+=.42)block(0xbec5c5,0,2.59,pz,.77,.09,.07);
  const beacons=[block(0x356ed9,-.38,2.56,-2.28,.6,.17,.27),block(0xf04439,.38,2.56,-2.28,.6,.17,.27)];
  const frontage=citySurveyMap.roadsX.reduce((a,b)=>Math.abs(x-a)<Math.abs(x-b)?a:b);
  // The east curb lane faces north. Both ends of this approach stay inside the block.
  const laneX=frontage+5.3*.75;
  function update(incident,now){
    root.visible=Boolean(incident);
    if(!incident)return false;
    const state=incident.startedAt?cityScenarios.fireResponse(now-incident.startedAt):{id:incident.phase,progress:0};
    const burning=['detail','notify','respond','treat'].includes(state.id);
    tint.visible=smoke.visible=flames.visible=burning;
    const t=reduced?0:now/1000;
    if(burning){
      tint.material.opacity=.34+.15*Math.sin(t*3.3);
      flames.children.forEach((sprite,i)=>{
        const a=i*2.40,s=.5+.5*Math.sin(t*4+i*1.7),h=3.5+1.5*s+(i%3)*.65;
        sprite.position.set(source.x+1.45*Math.cos(a),roofY+h*.46,source.z+2.8*Math.sin(a));
        sprite.scale.set(2.4+.85*s,h,1);sprite.material.rotation=.09*Math.sin(t*3+i);
      });
      smoke.children.forEach((sprite,i)=>{
        const age=(t*.17+i/smoke.children.length)%1,r=2.9+age*6;
        sprite.position.set(source.x+age*4+.65*Math.sin(i*3.1+age*5),roofY+2.5+age*13,source.z+age*1.7+Math.cos(i*2.5));
        sprite.scale.set(r*1.18,r,1);sprite.material.opacity=.70*Math.sin(Math.PI*age)**.55;
      });
    }
    truck.visible=['respond','treat','control','cleanup'].includes(state.id);
    if(truck.visible){
      const p=state.progress,smooth=p*p*(3-2*p);
      const dz=state.id==='respond'?29*(1-smooth):state.id==='cleanup'?-29*smooth:0;
      truck.position.set(laneX,citySurveyMap.groundElevation(laneX,z+dz)+.29,z+dz);
      beacons.forEach((light,i)=>{light.material.emissive.setHex(i?0xfc3020:0x2869e6);light.material.emissiveIntensity=reduced?.65:.6+.5*Math.sin(t*5+i*Math.PI);});
    }
    return (!reduced&&burning)||truck.visible;
  }
  return {update};
};
