'use strict';
// The measured city is built once by createAlignmentScene. Only survey tools,
// traffic and incident overlays belong to the live simulation.
globalThis.createCitySimulation = function createCitySimulation(scene) {
  const T=THREE, {roadsZ,leftBank,rightBank,parcels,bridgeDeckElevation:bridgeY}=citySurveyMap;
  const groups={}, dummy=new T.Object3D(), surveyTrees=[];
  const cube = new T.BoxGeometry(1, 1, 1);
  const foliage = new T.IcosahedronGeometry(1, 0);
  const crown = new T.IcosahedronGeometry(1, 1);
  const round = new T.CylinderGeometry(1, 1, 1, 12);
  const color = new T.Color();
  let seed = 789002;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function layer(id) {
    if (!groups[id]) {
      groups[id] = new T.Group();
      groups[id].name = id;
      scene.add(groups[id]);
    }
    return groups[id];
  }
  function transform(x,y,z,w,h,d,ry=0) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0, 'YXZ');
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    const matrix=dummy.matrix.clone();
    return matrix;
  }
  function tree(x, z, s = 1, flower = false) {
    const y = .56;
    const trunk = 3.1 * s;
    const parts=[];
    function place(geometry,tint,...args) {
      parts.push({geometry,tint,matrix:transform(...args)});
    }
    place(round, '#947457', x, y + trunk / 2, z, .32 * s, trunk, .32 * s);
    const palette = flower ? ['#ed95ae', '#f9b9cc', '#e0879a'] : ['#6caa46', '#8fbb44', '#5d9c42', '#a6c751', '#83aa45', '#538e49'];
    const tint = palette[Math.floor(random() * palette.length)];
    place(crown, tint, x, y + trunk + 1.25 * s, z, 2.12 * s, (2.5 + random()) * s, 2.04 * s, random() * 6);
    place(foliage, tint, x + 1.22 * s, y + trunk + .5 * s, z + .27 * s, 1.52 * s, 1.73 * s, 1.6 * s, random() * 6);
    place(foliage, palette[(Math.floor(random() * palette.length))], x - .98 * s, y + trunk + .6 * s, z - .64 * s, 1.43 * s, 1.87 * s, 1.48 * s, random() * 6);
    surveyTrees.push({x,z,parts});
  }
  for (let z = -115; z < 118; z += 4.4) {
    if (roadsZ.some(v => Math.abs(v - z) < 10))
      continue;
    tree(leftBank(z) - 7, z, .63 + random() * .3);
    if (Math.abs(z) > 35)
      tree(rightBank(z) + 5, z, .76 + random() * .28);
    if (random() > .35) {
      tree((leftBank(z) - 7) * .57 + 4.5, z + 1.6, .73 + random() * .35);
    }
    // Retain the survey's six shrub samples per bank station for reproducible tree positions.
    for (let j=0;j<6;j++) random();
  }
  for (const parcel of parcels) {
    const {i, j, park, x, z, w, d} = parcel;
    if (park) continue;
    if ((i+j)%2) tree(x+9,z,1.07);
    for (const side of [-1,1]) {
      // Keep the existing landscaping seed sequence after fixing the floor counts.
      const oldHeightDraws = j===0 && side===-1 && i!==3 ? 1 : 3;
      for (let k=0;k<oldHeightDraws;k++) random();
      for (let k = -2; k <= 2; k++) {
        tree(x + k * 8.2, z + side * 3.9, .57 + random() * .18, k === 1 && j === 2);
      }
      for (let k = -2; k <= 2; k++) {
        tree(x + side * (w / 2 - 1.8), z + k * d * .18, .62 + random() * .18);
      }
      for (let k = -2; k <= 2; k++) {
        tree(x + k * w * .19, z + side * (d / 2 - 1.5), .77 + random() * .28);
      }
    }
  }
  const px=-48;
  for (let k = 0; k < 162; k++) {
    const x = px + (random() - .5) * 58, z = (random() - .5) * 58, rad = Math.hypot((x - px) / 24, z / 23);
    if (rad < .77 || Math.abs(rad - 1) < .13 || Math.abs(x - px) < 1.5 || Math.abs(z) < 1.5)
      continue;
    tree(x, z, .64 + random() * .59, k % 7 === 0);
  }

  function makeFlightTools() {
    const border=new T.InstancedMesh(cube,new T.MeshLambertMaterial({color:'#279b8b',side:T.DoubleSide,flatShading:true}),4);
    for(const [index,side] of [-1,1].entries()) {
      border.setMatrixAt(index,transform(-5.5,.11,side*120,339,.09,1.15));
      border.setMatrixAt(index+2,transform(-5.5+side*169.5,.11,0,1.15,.09,240));
    }
    layer('boundary').add(border);
    const gorigin = [-146, .9, 88];
    for (const [end, tint] of [[[40, .9, 88], '#d67f70'], [[-146, 45, 88], '#438d68'], [[-146, .9, -66], '#4b8dc3']]) {
      const a = new T.Vector3(...gorigin), b = new T.Vector3(...end), delta = b.clone().sub(a);
      layer('axes').add(new T.ArrowHelper(delta.clone().normalize(), a, delta.length(), tint, 4, 2.2));
    }
    layer('flight-grid');
    layer('flight-oblique');
    const routeMaterials = {
      edge: new T.MeshBasicMaterial({color:'#244755',side:T.DoubleSide,toneMapped:false}),
      center: new T.MeshBasicMaterial({color:'#edab43',side:T.DoubleSide,toneMapped:false}),
      transfer: new T.MeshBasicMaterial({color:'#56727a',side:T.DoubleSide,toneMapped:false}),
    };
    let flightKey = '', flightSegments = [], flightLength = 0, flightDistance = 0;
    function layFlight(b, choice, settings) {
      const {height:plannedHeight,side} = cityExperiment.normalizeFlightSettings(settings);
      const key = JSON.stringify([b,choice,plannedHeight,side]);
      if (key === flightKey) return;
      flightKey = key;
      for (const id of ['flight-grid','flight-oblique']) {
        groups[id].children.forEach(line => line.geometry.dispose());
        groups[id].clear();
      }
      const id = 'flight-' + choice;
      const {passes} = cityExperiment.planSurveyFlight(b,choice,settings);
      // Compress displayed altitude so the CAD ground and drone share the same view.
      const height = plannedHeight * .45;
      flightSegments = [];
      flightLength = flightDistance = 0;
      function drawLine([a,b],width,material) {
        const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
        const line=new T.Mesh(new T.PlaneGeometry(length,width),material);
        line.rotation.set(-Math.PI/2,-Math.atan2(dz,dx),0,'YXZ');
        line.position.set((a[0]+b[0])/2,a[1],(a[2]+b[2])/2);
        layer(id).add(line);
      }
      function segment([x1,z1],[x2,z2], survey) {
        const length = Math.hypot(x2-x1,z2-z1);
        if (length < .05) return;
        const from = new T.Vector3(x1,height,z1), to = new T.Vector3(x2,height,z2);
        flightSegments.push({from,to,length,end:flightLength+=length});
        if (survey) {
          drawLine([from.toArray(),to.toArray()],3,routeMaterials.edge);
          drawLine([[x1,height+.06,z1],[x2,height+.06,z2]],1.1,routeMaterials.center);
        } else {
          for (let start=0; start<length; start+=8) {
            const a = from.clone().lerp(to,start/length);
            const b = from.clone().lerp(to,Math.min(start+4,length)/length);
            drawLine([a.toArray(),b.toArray()],.9,routeMaterials.transfer);
          }
        }
      }
      passes.forEach(([from,to],i) => {
        segment(from,to,true);
        const nextIndex = (i+1)%passes.length;
        const [next] = passes[nextIndex];
        const transferCorner = nextIndex >= 2 ? [to[0],next[1]] : [next[0],to[1]];
        segment(to,transferCorner,false);
        segment(transferCorner,next,false);
      });
    }
    const drone = new T.Group();
    layer('drone').add(drone);
    function mesh(parent, geometry, color, x, y, z, sx, sy, sz) {
      const o = new T.Mesh(geometry, new T.MeshLambertMaterial({ color }));
      o.position.set(x, y, z);
      o.scale.set(sx, sy, sz);
      parent.add(o);
      return o;
    }
    drone.scale.setScalar(1.35);
    mesh(drone, cube, '#173449', 0, 0, 0, 4, 1.6, 3.6);
    mesh(drone, cube, '#ff9d10', 0, 1.1, .3, 3.4, .75, 2.75);
    for (const v of [-1, 1]) {
      const arm = mesh(drone, cube, '#173449', 0, .08, 0, 9.4, .65, .78);
      arm.rotation.y = v * Math.PI / 4;
      for (const w of [-1, 1])
        mesh(drone, round, '#be4f16', w * 3.05, .55, w * v * 3.05, 2.7, .32, 2.7);
    }
    return {drone,layFlight,advance(dt) {
      flightDistance=(flightDistance+dt*42)%flightLength;
      const leg=flightSegments.find(item=>flightDistance<item.end)||flightSegments.at(-1);
      drone.position.copy(leg.from).lerp(leg.to,1-(leg.end-flightDistance)/leg.length);
      drone.rotation.y=Math.atan2(leg.to.x-leg.from.x,leg.to.z-leg.from.z);
      return drone.position.toArray();
    }};
  }

  // Keep the existing fleet independent of the number of objects in the city.
  seed=3514257343;
  const paints = ['#ec825c', '#64b5c4', '#d2bc7c', '#fff2da', '#4983ab', '#e397a4', '#507481', '#e3e1c7'];
  const maxCars=80, traffic=createStreetTraffic(maxCars,random);
  const cars=traffic.fleet;
  const carParts = [[cube, 0, .61, 0, 3.55, .82, 1.58, null], [cube, -.14, 1.15, 0, 1.84, .62, 1.39, '#536a7c'], [cube, -.12, 1.49, 0, 1.36, .085, 1.42, null],
    ...[-1.05, 1.05].flatMap(x => [-.81, .81].map(z => [round, x, .33, z, .34, .20, .34, '#46505a'])),
    ...[-.49, .49].map(z => [cube, 1.79, .67, z, .065, .21, .36, '#fff2c6'])];
  const carMeshes = carParts.map(([geo, ox, oy, oz, w, h, d, tint]) => {
    const m = new T.InstancedMesh(geo, new T.MeshLambertMaterial(), maxCars+18);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < m.count; i++)
      m.setColorAt(i, color.set(tint || paints[i % paints.length]));
    layer('traffic').add(m);
    return { m, ox, oy, oz, w, h, d, wheel: geo === round };
  });
  function drive(fleet,speed,delta) {
    traffic.advance(delta,speed,elapsed);
    let first = '';
    for (let i = 0; i < fleet.length; i++) {
      const car = fleet[i];
      const x = car.x, z = car.z, yaw = -Math.atan2(car.dz, car.dx), cs = Math.cos(yaw), sn = Math.sin(yaw);
      const onBridge=x>=1&&x<=71&&roadsZ.some(v=>Math.abs(z-v)<=5.3);
      const y=onBridge?bridgeY(x)+.08-groups.traffic.position.y:.35;
      car.renderY=y+groups.traffic.position.y;
      for (const { m, ox, oy, oz, w, h, d, wheel } of carMeshes) {
        dummy.position.set(x + ox * cs + oz * sn, y + oy, z - ox * sn + oz * cs);
        dummy.rotation.set(wheel ? Math.PI / 2 : 0, yaw, 0, 'YXZ');
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      }
      if (!i)
        first = [x, z].map(v => v.toFixed(3)).join(',');
    }
    for (const { m } of carMeshes) {
      m.count = fleet.length;
      m.instanceMatrix.needsUpdate = true;
    }
    return first;
  }
  const previewFleet=cars.slice(0,48);
  let elapsed=0, flight, scenarioScene, previous, active=[];
  function configure(v,preview) {
    active=[];
    if (v.cadBasemap) {
      flight??=makeFlightTools();
      const b=v.bounds||citySurveyMap.extent, w=b.maxX-b.minX,d=b.maxZ-b.minZ;
      const sx=w/339,sz=d/240;
      groups.boundary.scale.set((w-1.5)/339,1,(d-1.5)/240);
      groups.boundary.position.set((b.minX+b.maxX)/2+5.5*groups.boundary.scale.x,0,(b.minZ+b.maxZ)/2);
      const local=v.answers[2]==='local';
      groups.axes.scale.set(sx,1,sz);
      groups.axes.position.set(b.minX+175*sx+(local?3:0),local?.8:0,b.minZ+120*sz-(local?4:0));
      active.push('boundary','axes');
      if(v.stage===5) {
        const choice=v.answers[4]||'grid';
        flight.layFlight(b,choice,v.flightSettings);
        active.push('flight-'+choice,'drone');
      }
    }
    if(preview||v.scenario?.number>=15)active.push('traffic');
    groups.traffic.position.y=v.useRefinedModel?.29:0;
    for (const [id,group] of Object.entries(groups)) group.visible=active.includes(id);
    if (v.scenario && !scenarioScene) scenarioScene=createScenarioScene(scene);
    if (!v.scenario) scenarioScene?.update(null,elapsed,1);
  }
  const empty=[];
  return {
    surveyTrees,
    update(v,dt,preview,pulse=1) {
      // Camera pulses change every frame, the visible set changes only with the task.
      const key=preview?'home':v.scenario?.number??v;
      if(key!==previous){configure(v,preview);previous=key;}
      elapsed+=dt;
      const dronePosition=groups.drone?.visible?flight.advance(dt):null;
      const markers=v.scenario?scenarioScene.update(v.scenario,elapsed,pulse):empty;
      const queue=scenarioScene?.incidentTraffic?.queue;
      let fleet=preview?previewFleet:groups.traffic.visible?cars:empty;
      if(queue?.length){
        const [cx,,cz]=cityScenarios.sites.C.station.anchor;
        // Reserve the approaches for the stopped vehicles, their release and the patrol lane.
        fleet=fleet.filter(c=>Math.abs(c.x-cx)>68||Math.abs(c.z-cz)>10);
        fleet=fleet.concat(queue);
      }
      const first = fleet.length ? drive(fleet, preview ? 34 : (v.speed ?? 34), dt) : '';
      return {visible:active,markers,first,count:fleet.length,dronePosition,
        incidentMoving:scenarioScene?.incidentMoving,
        animated:!!(dronePosition||fleet.length||v.scenario?.number===12&&v.scenario.tasks[13]?.includes('stream'))};
    },
    drawDetections:(ctx,camera,w,h)=>scenarioScene.drawDetections(ctx,camera,w,h,cars),
    pickStation:(raycaster,bounds)=>scenarioScene?.pickStation(raycaster,bounds),
  };
};
