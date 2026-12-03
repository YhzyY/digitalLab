'use strict';

// Distances are metres along closed, right-hand lane paths in the survey model.
globalThis.createStreetTraffic=function(maxCars,random){
  const {roadsX,roadsZ}=citySurveyMap;
  const halfLane=5.3/4;
  const junctions=roadsX.flatMap((x,i)=>roadsZ.map((z,j)=>({x,z,offset:i+j,owner:null})));
  const routes=[];
  function makeRoute(left,right,north,south,leftTurns){
    let points=[[left,north],[right,north],[right,south],[left,south]];
    if(leftTurns)points.reverse();
    points=points.map(([x,z])=>new THREE.Vector3(x,0,z));
    const path=new THREE.CurvePath(),lane=halfLane*(leftTurns?1:3),bend=7;
    const sides=points.map((point,i)=>{
      const next=points[(i+1)%4],dir=next.clone().sub(point).normalize();
      const off=new THREE.Vector3(-dir.z*lane,0,dir.x*lane);
      return {start:point.clone().add(off).addScaledVector(dir,bend),end:next.clone().add(off).addScaledVector(dir,-bend),off};
    });
    sides.forEach((side,i)=>{
      const j=(i+1)%4,corner=points[j].clone().add(side.off).add(sides[j].off);
      path.add(new THREE.LineCurve3(side.start,side.end));
      path.add(new THREE.QuadraticBezierCurve3(side.end,corner,sides[j].start));
    });
    const length=path.getLength(),size=Math.ceil(length/.5);
    const samples=Array.from({length:size},(_,i)=>path.getPoint(i/size));
    const zones=samples.map(p=>junctions.find(j=>Math.abs(p.x-j.x)<=10.9&&Math.abs(p.z-j.z)<=10.9));
    const gates=[];
    for(let i=0;i<size;i++){
      const junction=zones[i],previous=(i+size-1)%size;
      if(!junction||zones[previous]===junction)continue;
      let exit=i;
      while(zones[exit]===junction)exit=(exit+1)%size;
      gates.push({junction,entry:i*length/size,exit:exit*length/size,
        horizontal:Math.abs(samples[i].x-samples[previous].x)>Math.abs(samples[i].z-samples[previous].z)});
    }
    return {samples,length,gates};
  }
  for(let i=0;i<roadsX.length-1;i++)for(let j=0;j<roadsZ.length-1;j++)
    routes.push(makeRoute(roadsX[i],roadsX[i+1],roadsZ[j],roadsZ[j+1],(i+j)%2===0));
  routes.push(makeRoute(roadsX[0],roadsX.at(-1),roadsZ[1],roadsZ[2],false),
    makeRoute(roadsX[1],roadsX[3],roadsZ[0],roadsZ.at(-1),true));

  function locate(route,distance,out){
    const t=distance*route.samples.length/route.length,i=Math.floor(t);
    const a=route.samples[i],b=route.samples[(i+1)%route.samples.length];
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    out.x=a.x+dx*(t-i);out.z=a.z+dz*(t-i);
    out.dx=dx/len;out.dz=dz/len;
  }
  const ahead=(route,from,to)=>(to-from+route.length)%route.length;
  const fleet=[];
  for(let i=0;i<maxCars;i++){
    const route=routes[(i*9)%routes.length];
    const car={route,speed:0,rate:.86+random()*.22};
    const seed=random()*route.length;
    // Try evenly spread slots until this vehicle has clear space on a road segment.
    for(let slot=0;slot<route.samples.length;slot++){
      car.distance=(seed+slot*6.1)%route.length;
      locate(route,car.distance,car);
      if(junctions.some(j=>Math.abs(car.x-j.x)<12&&Math.abs(car.z-j.z)<12))continue;
      if(fleet.some(other=>Math.hypot(car.x-other.x,car.z-other.z)<7))continue;
      break;
    }
    car.next=route.gates.findIndex(g=>g.entry>car.distance);
    if(car.next<0)car.next=0;
    car.plate='鄂A·T'+String(i+1).padStart(3,'0');
    fleet.push(car);
  }
  // Give the three recorded camera tracks stable identities in the same fleet as the map.
  const [cx,,cz]=cityScenarios.sites.C.station.anchor;
  const byCamera=fleet.slice().sort((a,b)=>Math.hypot(a.x-cx-18,a.z-cz)-Math.hypot(b.x-cx-18,b.z-cz));
  cityScenarios.vehicles.forEach((sample,i)=>{byCamera[i].plate=sample.plate;byCamera[i].cruise=sample.speed;});

  const nextPose={};
  function step(dt,speed,phase){
    for(const car of fleet){
      const route=car.route,gate=route.gates[car.next];
      const open=gate.junction.owner===car;
      const distance=ahead(route,car.distance,gate.entry);
      let target=(car.cruise??speed*car.rate)/3.6,limit=Infinity;
      if(!open&&distance<22){
        const green=((phase+gate.junction.offset)%2===0)===gate.horizontal;
        if(!green||gate.junction.owner)limit=distance;
      }
      for(const other of fleet){
        if(other===car||Math.abs(other.x-car.x)>18||Math.abs(other.z-car.z)>18)continue;
        if(other.dx*car.dx+other.dz*car.dz<.9)continue;
        const dx=other.x-car.x,dz=other.z-car.z,along=dx*car.dx+dz*car.dz;
        if(along>0&&Math.abs(dx*car.dz-dz*car.dx)<1.45)limit=Math.min(limit,Math.max(0,along-5.1));
      }
      target=Math.min(target,limit*1.4);
      const velocity=car.speed+(target-car.speed)*Math.min(1,dt*(target<car.speed?4:1.3));
      // Stay just outside the gate while waiting. Wraparound is handled in route distance.
      const travel=Math.min(velocity*dt,Math.max(0,limit-.002));
      if(travel<=.00001){car.speed=0;continue;}
      const position=(car.distance+travel)%route.length;
      locate(route,position,nextPose);
      // Buffered body envelopes also guard merging or rotating vehicles. Each move sees
      // the positions already committed during this substep, including queued vehicles.
      if(fleet.some(other=>other!==car&&touchesCar(nextPose,other))){car.speed=0;continue;}
      if(!open&&travel>=distance)gate.junction.owner=car;
      if(open&&travel>=ahead(route,car.distance,gate.exit)){
        gate.junction.owner=null;car.next=(car.next+1)%route.gates.length;
      }
      Object.assign(car,nextPose);car.distance=position;car.speed=travel/dt;
    }
  }
  function touchesCar(a,b){
    const x=b.x-a.x,z=b.z-a.z;
    if(Math.abs(x)>5||Math.abs(z)>5)return false;
    const c=Math.abs(a.dx*b.dx+a.dz*b.dz),s=Math.abs(a.dx*b.dz-a.dz*b.dx);
    const along=2.04*(1+c)+1.05*s,across=1.05*(1+c)+2.04*s;
    return Math.abs(x*a.dx+z*a.dz)<along && Math.abs(x*a.dz-z*a.dx)<across &&
      Math.abs(x*b.dx+z*b.dz)<along && Math.abs(x*b.dz-z*b.dx)<across;
  }
  function advance(delta,speed,elapsed){
    const count=Math.ceil(delta/.05);
    for(let i=0;i<count;i++)step(delta/count,speed,Math.floor((elapsed-delta+(i+1)*delta/count)/7));
  }
  return {fleet,advance};
};
