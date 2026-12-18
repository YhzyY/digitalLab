'use strict';

// Positions are in the same road coordinates as the survey and the normal traffic lanes.
globalThis.createTrafficIncident=function(parent,station,outline){
  const T=THREE,[cx,,cz]=station.anchor;
  const group=new T.Group();group.name='junction-incident';parent.add(group);
  outline.material.color.setHex(0xff3029);outline.renderOrder=5;group.add(outline);
  function sedan(name,paint,police=false){
    const car=new T.Group();car.name=name;group.add(car);
    function part(color,x,y,z,w,h,d){
      const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshLambertMaterial({color}));
      m.position.set(x,y,z);car.add(m);return m;
    }
    part(paint,0,.64,0,3.9,.78,1.75);
    part(0x516674,-.15,1.19,0,2.18,.60,1.49);
    part(paint,-.18,1.52,0,1.55,.09,1.45);
    for(const side of [-1,1]){
      for(const axle of [-1.13,1.13]){
        const wheel=new T.Mesh(new T.CylinderGeometry(.35,.35,.17,12),new T.MeshLambertMaterial({color:0x273039}));
        wheel.rotation.x=Math.PI/2;wheel.position.set(axle,.35,side*.84);car.add(wheel);
      }
      part(0xffedbf,1.96,.69,side*.56,.04,.20,.45);
      if(police)part(0x244b85,0,.77,side*.882,3.72,.24,.03);
    }
    return {car,part};
  }
  const straight=sedan('collision-straight',0xb83c32).car;
  const turning=sedan('collision-turn',0x2778a0).car;
  const patrol=sedan('traffic-police',0xf6f4eb,true);
  const lamps=[0xf84136,0x438bff].map((color,i)=>{
    const lamp=patrol.part(color,0,1.69,i?.39:-.39,.32,.18,.72);
    lamp.material.emissive.setHex(color);return lamp;
  });
  function place(car,x,z,angle){
    car.position.set(cx+x,citySurveyMap.surveySurface(cx+x,cz+z).elevation+.24,cz+z);
    car.rotation.y=-angle;
  }
  place(straight,-2.2,1.32,0);place(turning,.55,.22,1.04);
  const queue=cityScenarios.stoppedLanes.flatMap(({direction,offset,vehicles})=>
    vehicles.map(({plate},rank)=>({plate,rank,dx:direction,dz:0,z:cz+offset,initialX:cx-direction*(8.3+5.35*rank)})));
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function update(state,now){
    const phase=state?.trafficPhase;
    group.visible=state?.number===18&&Boolean(phase)&&phase!=='finished';
    if(!group.visible)return null;
    const timing=state.trafficCase?.dispatchedAt?cityScenarios.trafficResponse(now-state.trafficCase.dispatchedAt):{id:phase,progress:0};
    const {id,progress}=timing;
    if(id==='finished'){group.visible=false;return null;}
    const moving=id==='control'||id==='cleanup';
    outline.visible=!moving;
    outline.material.opacity=reduced?.9:.65+.35*Math.cos(now/260);
    straight.visible=turning.visible=!moving&&id!=='alert';
    patrol.car.visible=['respond','treat','control','cleanup'].includes(id);
    if(patrol.car.visible){
      const eased=progress*progress*(3-2*progress);
      const x=id==='respond'?2+31*(1-eased):id==='cleanup'?2-43*eased:2;
      place(patrol.car,x,-3.975,Math.PI);
      lamps.forEach((lamp,i)=>{lamp.material.emissiveIntensity=reduced?.7:.7+.6*Math.sin(now/240+i*Math.PI);});
    }
    if(id==='alert')return {queue:[],moving:!reduced};
    const elapsed=id==='control'?progress*timing.duration:id==='cleanup'?cityScenarios.trafficPhases[3].duration+progress*timing.duration:0;
    for(const car of queue){
      const seconds=Math.max(0,elapsed/1000-car.rank*.32);
      const travel=seconds<2?1.6*seconds*seconds:6.4*(seconds-1);
      car.x=car.initialX+car.dx*travel;
    }
    return {queue,moving:true};
  }
  return {update};
};
