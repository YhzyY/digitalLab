'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
require('./ilab.cjs');
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../assets/vendor/three.r186.min.js'),'utf8'));
require('../traffic.js');
require('../fire-scene.js');
require('../traffic-incident.js');
require('../flood-incident.js');
require('../scenario-scene.js');
require('../city-simulation.js');

test('switching tasks keeps the drone and traffic live and lets static scenes rest',()=>{
  const scene=new THREE.Scene(),sim=createCitySimulation(scene);
  const view={useRefinedModel:true,answers:[]};
  const preview=sim.update(view,0,true);
  assert.equal(preview.count,48);
  assert.notEqual(sim.update(view,.1,true).first,preview.first);
  const flight={cadBasemap:true,stage:5,answers:[]};
  const start=sim.update(flight,0,false);
  assert.equal(start.count,0);
  assert.ok(start.animated);
  assert.notDeepEqual(sim.update(flight,.1,false).dronePosition,start.dronePosition);
  const step=number=>sim.update({...view,scenario:{number,tasks:{}}},.1,false);
  assert.equal(step(11).animated,false);
  assert.equal(scene.getObjectByName('drone').visible,false);
  assert.equal(step(16).count,80);
  assert.equal(step(16).animated,true);
  assert.equal(step(14).animated,false);
});

function sceneTraffic(){
  const scene=new THREE.Scene(),simulation=createCitySimulation(scene);
  const view={...cityExperiment.visual([],0),stage:15,useRefinedModel:true,scenario:{number:15,tasks:{}}};
  const group=scene.getObjectByName('traffic'),body=group.children[0],matrix=new THREE.Matrix4();
  function frame(dt){
    simulation.update(view,dt,false);
    return Array.from({length:body.count},(_,i)=>{
      body.getMatrixAt(i,matrix);
      const m=matrix.elements,len=Math.hypot(m[0],m[2]);
      return {x:m[12],z:m[14],dx:m[0]/len,dz:m[2]/len};
    });
  }
  return {frame,scene,simulation,view};
}

function overlap(a,b){
  const x=b.x-a.x,z=b.z-a.z;
  if(Math.abs(x)>4.5||Math.abs(z)>4.5)return false;
  const radius=(car,u,v)=>1.83*Math.abs(car.dx*u+car.dz*v)+.94*Math.abs(car.dx*v-car.dz*u);
  return [[a.dx,a.dz],[-a.dz,a.dx],[b.dx,b.dz],[-b.dz,b.dx]].every(([u,v])=>
    Math.abs(x*u+z*v)<radius(a,u,v)+radius(b,u,v));
}

test('all rendered cars keep a clear footprint at spawn, while following and through junctions',()=>{
  const {frame}=sceneTraffic();
  const frames=Number(process.env.TRAFFIC_TEST_FRAMES)||750;
  for(let tick=0;tick<frames;tick++){
    const cars=frame(tick===0?0:tick%2?.1:.04);
    assert.equal(cars.length,80);
    for(let i=0;i<cars.length;i++)for(let j=0;j<i;j++)
      assert.ok(!overlap(cars[i],cars[j]),'car '+i+' overlaps '+j+' at frame '+tick);
  }
});

test('straight road travel follows the right-hand marked lane centers in both axes',()=>{
  const {frame}=sceneTraffic(),{roadsX,roadsZ}=citySurveyMap;
  const nearest=(v,roads)=>roads.reduce((best,p)=>Math.abs(v-p)<Math.abs(v-best)?p:best);
  const directions=new Set();
  for(let tick=0;tick<30;tick++){
    for(const car of frame(.1)){
      const x=car.x-nearest(car.x,roadsX),z=car.z-nearest(car.z,roadsZ);
      if(Math.abs(x)<11 && Math.abs(z)<11)continue;
      const horizontal=Math.abs(x)>Math.abs(z),signed=horizontal?z*car.dx:-x*car.dz;
      assert.ok(Math.min(Math.abs(signed-1.325),Math.abs(signed-3.975))<.12,'offset '+signed);
      directions.add(horizontal?'X'+Math.sign(car.dx):'Z'+Math.sign(car.dz));
    }
  }
  assert.equal(directions.size,4);
});

test('the intersection drill holds its queue, admits the patrol and releases the lanes in order',()=>{
  const scene=new THREE.Scene(),site=cityScenarios.sites.C.station;
  const outline=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial());
  const incident=createTrafficIncident(scene,site,outline);
  const start=50000,view={number:18,trafficPhase:'alert'};
  assert.equal(incident.update(view,start).queue.length,0);
  assert.ok(outline.visible);
  view.trafficPhase='detail';
  const queue=incident.update(view,start).queue;
  const stopped=queue.map(c=>c.x);
  assert.equal(stopped.length,18);
  const observed=cityScenarios.stoppedLanes.flatMap(lane=>lane.vehicles);
  assert.equal(new Set(observed.map(car=>car.plate)).size,18);
  assert.deepEqual(queue.map(car=>car.plate),observed.map(car=>car.plate));
  assert.ok(observed.every(car=>car.speed===0));
  assert.deepEqual(incident.update(view,start+1000).queue.map(c=>c.x),stopped);
  const patrol=scene.getObjectByName('traffic-police');
  assert.equal(patrol.visible,false);
  view.trafficCase={stage:'evidence',dispatchedAt:start};
  const times=Object.fromEntries(cityScenarios.trafficPhases.map((phase,i,phases)=>
    [phase.id,start+phases.slice(0,i).reduce((n,p)=>n+p.duration,0)]));
  function at(phase,ms=0){view.trafficPhase=phase;return incident.update(view,times[phase]+ms);}
  at('respond');const entry=patrol.position.x;
  at('treat');const parked=patrol.position.x;
  assert.ok(patrol.visible&&parked<entry);
  assert.deepEqual(at('treat',3000).queue.map(c=>c.x),stopped);
  assert.equal(patrol.position.x,parked);
  const departing=at('control',2000).queue;
  assert.ok(departing[0].x>stopped[0]);
  assert.equal(outline.visible,false);
  assert.equal(patrol.position.x,parked);
  at('cleanup',2800);assert.ok(patrol.position.x<parked);
  assert.equal(at('cleanup',5000),null);
  assert.equal(scene.getObjectByName('junction-incident').visible,false);
  assert.deepEqual(cityScenarios.trafficPhases.map(p=>p.label),
    ['通知交警中','交警已出警','交警处理中','拥堵已缓解','后续清理中']);
});

test('river flooding surrounds the monitored banks and leaves tape on both roads after the crew exits',()=>{
  const scene=new THREE.Scene(),map=citySurveyMap,station=cityScenarios.sites.B.station;
  const drill=createFloodIncident(scene,station),view={number:19,floodPhase:'alert'};
  const root=scene.getObjectByName('river-flood-response'),water=scene.getObjectByName('overbank-water');
  const cordons=scene.getObjectByName('bank-cordons'),crew=scene.getObjectByName('road-crew');
  drill.update(view,100);assert.ok(root.visible&&!water.visible&&!cordons.visible);
  view.floodPhase='detail';drill.update(view,100);assert.ok(water.visible&&!cordons.visible);
  const surface=water.geometry.attributes.position;
  for(const z of [-75,0,75]){
    const row=(z-map.extent.minZ)*6;
    assert.ok(surface.getX(row)<map.leftBank(z)-7);
    assert.ok(surface.getX(row+5)>map.rightBank(z)+5);
  }
  view.floodDispatchAt=1000;
  drill.update(view,3500);assert.ok(crew.visible);
  const tape=cordons.children.filter(m=>m.isMesh&&!m.isInstancedMesh);
  const initialLengths=tape.map(m=>m.scale.x);
  drill.update(view,10000);
  assert.ok(tape.every((m,i)=>m.scale.x>initialLengths[i]));
  drill.update(view,18000);
  assert.ok(cordons.visible&&water.visible&&!crew.visible);
  for(const m of tape){
    assert.ok(map.roadsZ.every(z=>Math.abs(m.position.z-z)-m.scale.x/2>=7.59));
  }
  assert.equal(new Set(tape.map(m=>m.position.x)).size,2);
  drill.update({number:20},19000);assert.equal(root.visible,false);
});
