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
require('../scenario-scene.js');
require('../city-simulation.js');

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
