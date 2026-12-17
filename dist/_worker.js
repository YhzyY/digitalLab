// report-data.js
'use strict';

globalThis.cityReportData = (() => {
  const title = '数字孪生城市多源数据融合与智能态势感知虚拟仿真实验';
  const purpose = '构建城市数字孪生模型，关联居民楼、路口与河岸等真实观测对象，实现多源数据融合，并完成火情应急响应、交通拥堵监控与河岸水位异常预警等典型场景应用';
  const sections = [
    {key:'principle', title:'二、实验原理', words:300, tips:['说明三维坐标如何把设备与居民楼、路口或河岸监测点联系起来。','结合一个观测值，解释异常值处理、时间对齐和多源融合如何影响研判。']},
    {key:'procedure', title:'三、实验步骤', words:500, tips:['按实际顺序记录设备登记、观测接入、清洗与视频分析，以及生成融合记录的过程。','选择一次事件处置，写明地点、观测值和操作结果。可在相应段落插入截图。']},
    {key:'reflection', title:'四、实验心得', words:200, tips:['选择一次火情、拥堵或水位异常研判，说明哪条观测支持了你的判断。','记录遇到的问题、解决办法，以及你会如何验证结论。']},
  ];
  const imageBudget = 1150000;
  const maxText = 12000;
  const requestLimit = 1600000;

  function read(value) {
    const result = {};
    let imageSize = 0;
    for (const {key} of sections) {
      const blocks = value == null ? [{text:''}] : value[key];
      if (!Array.isArray(blocks) || !blocks.length || blocks.length > 65 || blocks.length % 2 !== 1)
        throw new Error('报告章节格式有误。');
      let length = 0;
      result[key] = blocks.map((block, index) => {
        if (index % 2 === 0) {
          if (typeof block?.text !== 'string') throw new Error('报告正文格式有误。');
          length += block.text.length;
          if (length > maxText)
            throw new Error('每个章节最多可填写 12000 字。');
          return {text:block.text};
        }
        const image = block?.image;
        if (typeof image !== 'string') throw new Error('报告截图格式有误。');
        imageSize += image.length;
        if (imageSize > imageBudget)
          throw new Error('报告截图空间已满，请缩小截图或移除部分图片。');
        if (!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image))
          throw new Error('报告截图格式有误。');
        return {image};
      });
    }
    return result;
  }

  return {title, purpose, sections, read, requestLimit};
})();

;
// scope.js
'use strict';

// Image columns increase eastwards (+X); image rows increase southwards (+Z).
globalThis.citySurveyMap = (() => {
  const extent = {minX: -175, maxX: 164, minZ: -120, maxZ: 120};
  const orthophoto = 'assets/survey-ortho-photo.jpg';
  const roadsX = [-167, -88, -8, 73, 155];
  const roadsZ = [-110, -39, 39, 110];
  const leftBank = z => 22 + 6.1 * Math.sin(z * .041) + 1.45 * Math.sin(z * .078);
  const rightBank = z => 56 + 5.1 * Math.sin(z * .04 + .64) + 1.55 * Math.sin(z * .073);
  const bridgeDeckElevation = x => .30 + 2.35 * Math.max(0, Math.min(1, (x - 1) / 19, (71 - x) / 13));
  const bridgePiers = z => [26,42,56].flatMap(x => [-4.3,4.3].map(offset => ({
    x, z:z+offset, y:.02, height:5.1, radius:.85,
  })));
  function bankProfile(z) {
    const crest = 1.75 - 1.43 * Math.max(0, 1 - ((z - 4) / 34) ** 2);
    const left = leftBank(z), right = rightBank(z);
    return [[10, .04], [left - 3, 1.5], [left + 1, -1.8], [right - 1, -1.8],
      [right + 3, crest], [65.5, .10], [72, .04]];
  }
  // Teaching bathymetry: depth tapers from the centre to the shoreline.
  const lake = { x: -46, z: 1, rx: 15.1, rz: 11, level: .565, maxDepth: 1.5 };
  const shoreShape = angle => 1 + .07 * Math.cos(3 * angle) + .055 * Math.sin(2 * angle);
  const lakeDistance = (x,z) => {
    const dx=(x-lake.x)/lake.rx, dz=(z-lake.z)/lake.rz;
    return Math.hypot(dx,dz)/shoreShape(Math.atan2(dz,dx));
  };
  const parcels = roadsX.slice(0, -1).flatMap((west, i) =>
    roadsZ.slice(0, -1).map((north, j) => ({
      i, j, park: i === 1 && j === 1,
      x: (west + roadsX[i + 1]) / 2, z: (north + roadsZ[j + 1]) / 2,
      w: roadsX[i + 1] - west - 16, d: roadsZ[j + 1] - north - 16,
    }))
  ).filter(({i}) => i !== 2);

  // Floor counts from the existing teaching block, ordered north then south.
  const parcelFloors = {
    '0:0':[11,13,6,4,4,4], '0:1':[5,4,4,4,4,4], '0:2':[4,3,4,4,3,5],
    '1:0':[12,5,6,4,4,6], '1:2':[4,4,4,5,3,6],
    '3:0':[5,3,4,6,3,5], '3:1':[6,3,6,4,4,4], '3:2':[5,4,4,5,3,4],
  };
  const buildingBase = .48;
  const buildingHeight = floors => floors * 2.5 + .55;
  function buildingsForSide({i,j,x,z,w,d},side) {
    const rear = j === 0 && side === -1 && i !== 3;
    const streetZ = z + side * (d / 2 - 8);
    const rearZ = z + side * (d / 2 - 9);
    const row = rear ? [
      {x:x-12,z:rearZ,w:9,d:10,tower:true},
      {x:x+(i===0?9:11),z:rearZ,w:i===0?10:20,d:i===0?10:9,tower:i===0},
    ] : [
      {x:x-10,z:streetZ,w:w*.48,d:9.1},
      {x:x+w*.27,z:streetZ,w:w*.21,d:8.8},
    ];
    row.push({x:x+side*(w/2-7),z,w:Math.max(14,d-36),d:8.8,turned:true});
    return row.map((building,index) => ({...building,floors:parcelFloors[i+':'+j][(side===-1?0:3)+index]}));
  }
  const buildingFootprints = parcels.filter(parcel=>!parcel.park).flatMap(parcel =>
    [-1,1].flatMap(side=>buildingsForSide(parcel,side).map(({x,z,w,d,turned,floors}) =>
      ({x,z,w:turned?d:w,d:turned?w:d,h:buildingHeight(floors)}))));
  function buildingAt(x,z) {
    return buildingFootprints.find(b=>Math.abs(x-b.x)<=b.w/2 && Math.abs(z-b.z)<=b.d/2);
  }

  function groundElevation(x, z) {
    const vertical = roadsX.some(road => Math.abs(x - road) <= 5.3);
    const horizontal = (x <= 1 || x >= 71) && roadsZ.some(road => Math.abs(z - road) <= 5.3);
    const roadSurface = vertical && horizontal ? .352 : horizontal ? .34 : vertical ? .31 : -Infinity;
    const profile = bankProfile(z);
    // Use the highest surface where the narrow return slope overlaps the crest.
    if (x >= profile[0][0] && x < 72) {
      let height = -Infinity;
      for (let i = 1; i < profile.length; i++) {
        const [a, low] = profile[i - 1], [b, high] = profile[i];
        if (x < Math.min(a, b) || x > Math.max(a, b)) continue;
        height = Math.max(height, a === b ? Math.max(low, high) : low + (high - low) * (x - a) / (b - a));
      }
      if (Number.isFinite(height)) return Math.max(height, roadSurface);
    }
    const lakeRadius=lakeDistance(x,z);
    if (lakeRadius<=1) return lake.level-lake.maxDepth*(1-lakeRadius**2);
    if (Math.abs(x + 48) <= 30 && Math.abs(z) <= 29.5) return .505;
    if (Math.abs(x + 48) <= 31.5 && Math.abs(z) <= 31) return .405;
    for (const parcel of parcels) {
      if (parcel.park) continue;
      const dx = Math.abs(x - parcel.x), dz = Math.abs(z - parcel.z);
      if (dx <= parcel.w / 2 - 1 && dz <= parcel.d / 2 - 1) return .44;
      if (dx <= parcel.w / 2 && dz <= parcel.d / 2) return .31;
    }
    if (Number.isFinite(roadSurface)) return roadSurface;
    if (roadsX.some(road => Math.abs(x - road) <= 7.5)) return .22;
    if (roadsZ.some(road => Math.abs(z - road) <= 7.2 && (x <= 1 || x >= 71))) return .26;
    return .04;
  }
  function surveySurface(x,z) {
    const roof=buildingAt(x,z);
    if (roof) return {surface:'屋顶',elevation:buildingBase+roof.h};
    const bridge=roadsZ.find(road=>Math.abs(road-z)<=6.59);
    if (x>=1 && x<=71 && bridge!==undefined) {
      const offset=Math.abs(bridge-z);
      const deckOffset=offset<=5.325 ? .025 : offset>=5.41 ? .15 : -.10;
      return {surface:'桥面',elevation:bridgeDeckElevation(x)+deckOffset};
    }
    if (lakeDistance(x,z)<=1) return {surface:'湖床',elevation:groundElevation(x,z)};
    const surface=x>=leftBank(z) && x<=rightBank(z) ? '河床' : '地面';
    return {surface,elevation:groundElevation(x,z)};
  }
  const required = {minX: -98, maxX: 75, minZ: -40, maxZ: 48};
  const presets = {
    river: {minX: -100, maxX: 112, minZ: -48, maxZ: 64},
    block: {...extent},
  };
  function valid(bounds) {
    return !!bounds && Object.keys(extent).every(key => Number.isFinite(bounds[key])) &&
      bounds.minX >= extent.minX && bounds.maxX <= extent.maxX &&
      bounds.minZ >= extent.minZ && bounds.maxZ <= extent.maxZ &&
      bounds.minX <= required.minX && bounds.maxX >= required.maxX &&
      bounds.minZ <= required.minZ && bounds.maxZ >= required.maxZ;
  }
  function imageCrop(bounds, pixelWidth, pixelHeight) {
    const area = valid(bounds) ? bounds : extent;
    const sx = pixelWidth / (extent.maxX - extent.minX);
    const sy = pixelHeight / (extent.maxZ - extent.minZ);
    const x = (area.minX - extent.minX) * sx;
    const y = (area.minZ - extent.minZ) * sy;
    return {x, y, width:(area.maxX - area.minX) * sx, height:(area.maxZ - area.minZ) * sy};
  }
  return {extent, orthophoto, presets, required, roadsX, roadsZ, leftBank, rightBank, bridgeDeckElevation, bridgePiers, bankProfile, parcels,
    buildingBase, buildingHeight, buildingsForSide, buildingFootprints, buildingAt, lake, shoreShape, lakeDistance,
    groundElevation, surveySurface, imageCrop, valid};
})();

;
// registry-data.js
'use strict';

// Stable object identities refer to the same geometry in the survey and reconstruction.
globalThis.cityRegistry = (() => {
  function objects(bounds) {
    const map=citySurveyMap;
    return [
      ...map.buildingFootprints.map((b,index)=>({...b,id:'B-'+String(index+1).padStart(2,'0'),kind:'building',y:map.buildingBase})),
      ...map.roadsZ.map((z,index)=>({id:'BR-'+String(index+1).padStart(2,'0'),kind:'bridge',x:36,z,w:70,d:12.9,y:0,h:3.8})),
    ].filter(b=>b.x+b.w/2>bounds.minX && b.x-b.w/2<bounds.maxX && b.z+b.d/2>bounds.minZ && b.z-b.d/2<bounds.maxZ);
  }
  const usages=['教学','住宅','办公','商业'];
  const speeds=[20,30,40,50,60];
  function normalize(records,bounds) {
    if (!Array.isArray(records)||!bounds) return [];
    const available=new Map(objects(bounds).map(item=>[item.id,item]));
    const result=new Map();
    for (const record of records.slice(0,128)) {
      if (!record || typeof record!=='object') continue;
      const object=available.get(record.id);
      const name=typeof record.name==='string'?record.name.trim().slice(0,40):'';
      if (!object || record.kind!==object.kind || !name) continue;
      if (object.kind==='building') {
        if (!usages.includes(record.usage)||!Number.isInteger(record.floors)||record.floors<1||record.floors>30) continue;
        result.set(object.id,{id:object.id,kind:object.kind,name,usage:record.usage,floors:record.floors});
      } else if (speeds.includes(record.speed)) result.set(object.id,{id:object.id,kind:object.kind,name,speed:record.speed});
    }
    return [...result.values()];
  }
  return {objects,normalize,usages,speeds};
})();

;
// inspection.js
'use strict';

globalThis.cityInspection=(()=>{
  const map=citySurveyMap;
  const buildings=cityRegistry.objects(map.extent);
  function residence(id,objectId,place,room,device,hotspot){
    const roof=buildings.find(b=>b.id===objectId);
    return {id,kind:'alarm',place,room,device,hotspot,
      anchor:[roof.x,roof.y+roof.h,roof.z],position:[roof.x,roof.y+2.8,roof.z]};
  }
  function junction(id,xi,zi,place,room,device,hotspot){
    const x=map.roadsX[xi],z=map.roadsZ[zi];
    return {id,kind:'camera',place,room,device,hotspot,
      anchor:[x,map.groundElevation(x,z),z],position:[x-5,map.groundElevation(x-5,z-5)+6,z-5]};
  }
  const bankX=map.leftBank(4)-2;
  // Photo hit boxes are measured in percentages of the uncropped image.
  const stations=[
    residence('residence-north','B-39','东岸居民楼','一层楼梯间顶棚','烟感/温感探测器 01',[32.8,19.5,9.4,11]),
    residence('residence-south','B-25','公园南侧居民楼','一层电梯厅顶棚','烟感/温感探测器 02',[60.6,17.2,9.3,11.4]),
    junction('junction-west',1,1,'公园西北路口','西北角立杆','监控摄像头 01',[30.1,20.4,13.4,11]),
    junction('junction-east',2,2,'公园东南路口','西北角横臂','监控摄像头 02',[54.9,25,13,12.5]),
    {id:'river-bank',kind:'level',place:'河道西岸',room:'沿岸监测支架',device:'水位传感器 01',
      anchor:[bankX,map.groundElevation(bankX,4),4],position:[bankX,map.groundElevation(bankX,4)+1.4,4],hotspot:[58.4,31.6,7.3,18.4]},
  ];
  const criteria=stations.flatMap(s=>['found-'+s.id,'logged-'+s.id]);
  function viewBounds(bounds,includeCoverage=false){
    // Small manual survey areas can exclude both residential blocks. Include the
    // adjoining buildings in this inspection view without editing the survey.
    const b={...bounds};
    for(const s of stations){
      const [x,,z]=s.anchor;
      const footprint=includeCoverage&&s.kind==='alarm'?map.buildingAt(x,z):null;
      const margin=includeCoverage?(s.kind==='camera'?21:11):6;
      const dx=Math.max(margin,(footprint?.w||0)/2+1),dz=Math.max(margin,(footprint?.d||0)/2+1);
      b.minX=Math.min(b.minX,x-dx);b.maxX=Math.max(b.maxX,x+dx);
      b.minZ=Math.min(b.minZ,z-dz);b.maxZ=Math.max(b.maxZ,z+dz);
    }
    return b;
  }
  // Rectangles use percentages of the displayed photo so resizing preserves the answer.
  function matchesSelection(station,box){
    const [x,y,w,h]=station.hotspot;
    const overlapW=Math.max(0,Math.min(x+w,box.x+box.w)-Math.max(x,box.x));
    const overlapH=Math.max(0,Math.min(y+h,box.y+box.h)-Math.max(y,box.y));
    const area=overlapW*overlapH;
    return area>=w*h*.5&&area>=box.w*box.h*.28;
  }
  function markers(marks){
    const completed=new Set(marks);
    return stations.map(s=>{
      const found=completed.has('found-'+s.id);
      return {point:found&&s.kind!=='alarm'?s.position:s.anchor,step:11,
        id:(found?'device-':'inspect-')+s.id,
        text:found?s.device+' · '+s.place:s.place,icon:found?s.kind:null};
    });
  }
  function rows(marks){
    const completed=new Set(marks);
    const rows=[];
    for(const key of completed){
      const s=stations.find(site=>key==='logged-'+site.id);
      if(s&&completed.has('found-'+s.id))rows.push(s);
    }
    return rows;
  }
  return {stations,criteria,viewBounds,markers,rows,matchesSelection};
})();

;
// scenarios.js
'use strict';

globalThis.cityScenarios = (function forStartTime(time,legacyFlood=false) {
  const stations=cityInspection.stations;
  const stationById=Object.fromEntries(stations.map(s=>[s.id,s]));
  const sites={
    A:{station:stationById['residence-north'],scene:'建筑火警研判'},
    B:{station:stationById['river-bank'],scene:'河岸积水评估'},
    C:{station:stationById['junction-east'],scene:'交通拥堵判定'},
  };
  const validTime=value=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value);
  const baseTime=validTime(time)?time:'08:00:00';
  const [hour,minute,second]=baseTime.split(':').map(Number);
  function atMinute(offset){
    const total=(hour*3600+(minute+offset)*60+second+86400)%86400;
    return [Math.floor(total/3600),Math.floor(total/60)%60,total%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  const windows=[0,1,2].map(atMinute);
  const bankGround=100; // Centimetres above this station's local gauge zero.
  const floodReadings=[95,102,108,115,130].map((level,i)=>({time:atMinute(i*10),level}));
  const floodEvent=legacyFlood?{time:atMinute(4),level:115,offline:atMinute(5)}:floodReadings.at(-1);
  function forAttempt(draft){
    return forStartTime(draft.streamTime,Boolean(draft.answers?.[18]&&draft.tasks?.[19]?.includes('unknown')));
  }
  const fireReadings=[[25,0],[25,0],[39,14],[56,46],[70,82]].map(([temperature,smokeIndex],i)=>({
    station:sites.A.station.id,time:atMinute(i+2),temperature,smokeIndex,
  }));
  const lastFire=fireReadings.at(-1);
  const fireEvent={time:lastFire.time,temperature:lastFire.temperature,smoke:lastFire.smokeIndex>0};
  const firePhases=[
    {id:'notify',label:'通知消防中',duration:1800},
    {id:'respond',label:'消防已出警',duration:5200},
    {id:'treat',label:'消防处理中',duration:4500},
    {id:'control',label:'火情已控制',duration:2200},
    {id:'cleanup',label:'后续清理中',duration:4600},
  ];
  const trafficPhases=[
    {id:'notify',label:'通知交警中',duration:1800},
    {id:'respond',label:'交警已出警',duration:4800},
    {id:'treat',label:'交警处理中',duration:4200},
    {id:'control',label:'拥堵已缓解',duration:4200},
    {id:'cleanup',label:'后续清理中',duration:4400},
  ];
  const floodPhases=[
    {id:'cordon',label:'警戒线布置中',duration:11000},
    {id:'advisory',label:'已通知市民勿靠近河岸',duration:3500},
  ];
  const floodResponse=elapsed=>responseAt(floodPhases,elapsed);
  const fireResponse=elapsed=>responseAt(firePhases,elapsed);
  const trafficResponse=elapsed=>responseAt(trafficPhases,elapsed);
  function responseAt(phases,elapsed){
    let offset=Math.max(0,elapsed);
    for(const phase of phases){
      if(offset<phase.duration)return {...phase,progress:offset/phase.duration,remaining:phase.duration-offset};
      offset-=phase.duration;
    }
    return {id:'finished',label:'',progress:1,remaining:0};
  }
  const validDispatch=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000000;
  function normalizeTrafficCase(value){
    if(!['detail','replay','evidence'].includes(value?.stage))return null;
    const dispatchedAt=value.stage==='evidence'&&validDispatch(value.dispatchedAt)?value.dispatchedAt:undefined;
    return {stage:value.stage,...(dispatchedAt?{dispatchedAt}:{})};
  }
  const collisionVehicles=[
    {plate:'鄂A·J601',maneuver:'直行车辆',photo:'collision-straight.jpg',distance:30,seconds:4},
    {plate:'鄂A·J602',maneuver:'转弯车辆',photo:'collision-turn.jpg',distance:12,seconds:4},
  ].map(v=>({...v,meanSpeed:v.distance/v.seconds*3.6}));
  const camera=sites.C.station;
  const raw=[];
  for(const [i,minute] of windows.entries()){
    for(const station of stations){
      const add=(field,value,unit,ms)=>raw.push({id:station.id+'-'+field+'-'+i,station:station.id,field,value,unit,time:minute+'.'+ms});
      if(station.kind==='alarm'){
        add('温度',station===sites.A.station?(i===1?999:25):24,' ℃','815');
        add('烟感',false,'','815');
      }else if(station.kind==='level')add('水尺读数',95,' cm','540');
      else add('视频帧','F0'+(i+1),'','270');
    }
  }
  raw.push({...raw.find(row=>row.station===camera.id&&row.field==='视频帧')});
  const seen=new Set(),lastTemp=new Map();
  const sampleReview=raw.map(original=>{
    if(seen.has(original.id))return {original,accepted:null,reason:'重复记录'};
    seen.add(original.id);
    if(original.field==='温度'){
      if(original.value>150){
        const fillFrom=lastTemp.get(original.station);
        return {original,accepted:{...original,value:fillFrom.value},reason:'温度异常',fillFrom};
      }
      lastTemp.set(original.station,original);
    }
    return {original,accepted:original,reason:''};
  });
  function clean(dedup,align){
    return sampleReview.flatMap(({original,accepted})=>{
      const row=dedup?accepted:original;
      return row?[{...row,time:align?row.time.slice(0,8):row.time}]:[];
    });
  }
  const readings=clean(true,true);
  // The simulated detector attaches vehicle features to the cleaned frame IDs.
  const vehicles=readings.filter(r=>r.station===camera.id&&r.field==='视频帧').map((r,i)=>({
    station:r.station,frame:r.value,time:r.time,plate:['鄂A·X101','鄂A·X102','鄂A·X103'][i],speed:[40,25,15][i],
  }));
  function speedWindows(){return vehicles.map(({station,time,speed})=>({station,time,speed}));}
  function depthAtBank(level){return Number.isFinite(level)?Math.max(0,level-bankGround):null;}
  function readingText(row){
    if(row.field==='烟感')return row.value?'检出烟雾':'未检出烟雾';
    return row.value+row.unit;
  }
  const fusionSources=[
    {id:'space',name:'模型空间位置',origin:'第 11–12 步',summary:stations.length+' 处安装坐标与观测地点'},
    {id:'readings',name:'实时观测读数',origin:'第 13–14 步',summary:readings.length+' 条清洗后的读数与视频帧'},
    {id:'video',name:'视频分析结果',origin:'第 15 步',summary:camera.place+' · '+vehicles.length+' 帧车牌与车速'},
  ];
  function normalizeFusionJournal(entries){
    const accepted=[],actions=new Set(),allowed=fusionSources.map(s=>s.id);
    for(const entry of Array.isArray(entries)?entries:[]){
      const {action,at,batchTime}=entry||{};
      if(actions.has(action)||!validTime(batchTime)||!Number.isSafeInteger(at)||at<0||at>8640000000000000)continue;
      if(action==='refresh'&&actions.has('packages')){
        if(accepted.at(-1).batchTime!==batchTime)accepted.push({action,at,batchTime});
        continue;
      }
      if(action==='packages'?accepted.length!==allowed.length:!allowed.includes(action))continue;
      actions.add(action);accepted.push({action,at,batchTime});
    }
    return accepted;
  }
  function fusionRecords(){
    const records=new Map();
    for(const row of readings){
      const station=stationById[row.station],key=row.station+' '+row.time;
      if(!records.has(key))records.set(key,{station:station.id,object:station.place,device:station.device,
        room:station.room,position:[...station.position],time:row.time,observations:[]});
      const record=records.get(key),review=sampleReview.filter(entry=>entry.original.id===row.id);
      const sources=review.map(({original,reason})=>({...original,reason}));
      record.observations.push({...row,sources,...(review[0].fillFrom?{fillFrom:review[0].fillFrom}:{})});
      if(row.field==='水尺读数'){record.ground=bankGround;record.depth=depthAtBank(row.value);}
      if(row.field==='视频帧'){
        const vehicle=vehicles.find(v=>v.station===row.station&&v.time===row.time&&v.frame===row.value);
        if(vehicle)record.vehicle=vehicle;
      }
    }
    return [...records.values()];
  }
  const positionText=r=>'('+r.position.map(v=>v.toFixed(2)).join(', ')+') m';
  function sourceDiary(r){
    const rawNotes=[],cleanNotes=[];
    for(const row of r.observations){
      const first=row.sources[0];
      rawNotes.push(first.time+' 收到'+first.field+' '+readingText(first)+(row.sources.length>1?'（共 '+row.sources.length+' 条）':''));
      if(row.fillFrom)cleanNotes.push('剔除 '+readingText(first)+'，用本设备 '+row.fillFrom.time+' 的有效读数 '+readingText(row.fillFrom)+' 补缺。');
      if(row.sources.length>1)cleanNotes.push('帧号 '+row.value+' 重复上报，保留首条，去除 '+(row.sources.length-1)+' 条副本。');
    }
    const diary=[
      {step:11,title:'登记设备',detail:r.device+' 安装在'+r.room+'，模型坐标为 '+positionText(r)+'。'},
      {step:12,title:'关联地点',detail:'将'+r.device+' 关联到'+r.object+'。'},
      {step:13,title:'采集原始观测',detail:rawNotes.join('。')+'。'},
      {step:14,title:'清洗与对齐',detail:cleanNotes.join('')+'将采样时间对齐到 '+r.time+'。'},
    ];
    if(r.vehicle)diary.push({step:15,title:'识别视频帧',detail:'从本站 '+r.vehicle.frame+' 帧提取车牌 '+r.vehicle.plate+'、车速 '+r.vehicle.speed+' km/h。'});
    diary.push({step:16,title:'合并记录',detail:r.object+'在 '+r.time+' 的设备观测已关联模型坐标。'+
      (r.vehicle?'视频特征按同一设备、时刻和帧号匹配。':r.depth!==undefined?'以岸面刻度 '+r.ground+' cm 为基准，得到积水深度 '+r.depth+' cm。':'')});
    return diary;
  }
  function fusionResult(journal){
    return {batchTime:baseTime,records:fusionRecords().map(r=>({...r,diary:sourceDiary(r)})),journal:normalizeFusionJournal(journal)};
  }
  function trafficDraft(value){
    if(!Array.isArray(value?.times))return null;
    const times=[atMinute(-1),...windows].filter(t=>value.times.includes(t));
    return {times,status:['拥堵','畅通'].includes(value.status)?value.status:''};
  }
  function packages(){
    const latest=(station,field)=>readings.findLast(r=>r.station===station.id&&r.field===field);
    const sources=stations.filter(s=>s.kind==='alarm').map(s=>({
      station:s.id,object:s.place,device:s.device,time:latest(s,'温度').time,
      temperature:latest(s,'温度').value,smoke:latest(s,'烟感').value,
    }));
    const bank=sites.B.station,level=latest(bank,'水尺读数');
    return {
      A:{object:sites.A.station.place,sources},
      B:{object:bank.place,station:bank.id,device:bank.device,position:[...bank.position],time:level.time,
        level:level.value,ground:bankGround,depth:depthAtBank(level.value)},
      C:{object:camera.place,station:camera.id,device:camera.device,windows:speedWindows()},
    };
  }
  const fields={
    A:[['temperature',sites.A.station.place+' · 温度'],['smoke',sites.A.station.place+' · 同一探测器的烟感信号']],
    B:[['depth',sites.B.station.place+' · '+floodEvent.time+' 水尺读数']],
    C:vehicles.map((v,i)=>['speed'+i,windows[i]+' · '+v.speed+' km/h']),
  };
  function judge(id,observations){
    if(id==='C'){
      const valid=observations.filter(Number.isFinite);
      if(!valid.length)return {value:null,status:'未知'};
      const mean=valid.reduce((a,b)=>a+b,0)/valid.length;
      return {value:Math.trunc(mean*10)/10,status:mean<30?'拥堵':'畅通'};
    }
    if(observations.includes(null))return {value:null,status:'未知'};
    if(id==='A')return {value:observations[0],status:observations[0]>60&&observations[1]?'火警候选':'正常'};
    return {value:observations[0],status:observations[0]>10?'重度积水':observations[0]>0?'轻度积水':'正常'};
  }
  function replay(id,missing){
    if(!Object.hasOwn(fields,id))return null;
    const index=fields[id].findIndex(([key])=>key===missing);
    if(index<0)return null;
    const station=sites[id].station;
    const input=id==='C'?speedWindows().map(w=>w.speed):id==='A'?[fireEvent.temperature,fireEvent.smoke]:[floodEvent.level];
    const altered=input.map((v,i)=>i===index?null:v);
    const evaluate=values=>judge(id,id==='B'?[depthAtBank(values[0])]:values);
    const before=evaluate(input),after=evaluate(altered);
    return {id,missing,station:station.id,object:station.place,device:station.device,input,altered,before:before.status,after:after.status,beforeValue:before.value,afterValue:after.value};
  }
  function validateReport(report){
    if(!report)return false;
    const run=replay(report.id,report.missing);
    if(!run||run.before!==report.before||run.after!==report.after||typeof report.analysis!=='string')return false;
    const text=report.analysis.trim();
    if(text.length>1200||!/缺|丢失|掉线|离线|断开|不足|移除|剔除|去掉/.test(text))return false;
    if(run.id==='C')return /平均|均速|均值/.test(text)&&/阈值|30/.test(text)&&
      (run.after==='畅通'?/升高|提高|上升|升至|超过|高于|32.5/.test(text):/低于|小于|未达|仍.*拥堵|20|27.5/.test(text));
    return (run.id==='B'?/水位|水深/.test(text):/温度|温感|烟雾|烟感/.test(text))&&/未知|无法|不能|不足以|不完整/.test(text);
  }
  const steps=[
    ['登记物联网设备','工程师跑到现场，找出哪里有摄像头、哪里有温度计、红绿灯，测量出它们离地多高、朝向哪里，然后把坐标录进电脑。','五处设备已辨识并登记'],
    ['关联设备与空间观测对象','在系统后台配置逻辑规则，指定哪个设备负责监测哪一栋楼、哪一条路或哪一个区域。','五台设备已关联到各自的监测位置'],
    ['接入实时观测数据流','打通软硬件接口，将真实物理传感器采集的实时数据（温度、车流等）源源不断地传输到三维模型中。','五台设备的观测已接入'],
    ['数据清洗与时空对齐','对收集到的海量原始数据清洗，剔除重复、乱码和异常的错误数据，并把不同设备上传数据的“时间戳”调整一致。','观测已去重、补缺并按秒对齐'],
    ['AI视频解构与特征提取','利用AI计算机视觉技术，把监控视频里出现的车辆、行人等画面，自动抠取并转化为具体的文字/数字信息。','视频特征已提取'],
    ['多源数据融合','将模型空间位置、实时数字读数、视频分析结果等所有数据合为一体，并像记日记一样记录数据处理的每一步来源。','空间位置、设备观测与视频特征已融合'],
    ['火警触发研判','选择建筑区域和时间窗，配置联合触发规则，研判后查看事件依据。','火警候选事件已核验'],
    ['交通拥堵特征诊断','在时序分析工具中选取最近三个已完成窗口，计算均速并按教学阈值提交判断。','公园东南路口已标记为拥堵'],
    ['积水观测与分级评定','关联传感器与河岸监测点，依据水位判定等级，同时处理离线观测。',legacyFlood?'河道西岸两个时刻的积水等级已记录':'已查看河岸水位并完成沿岸警戒'],
    ['实验报告','','实验报告已保存'],
  ];
  const criteria=[
    cityInspection.criteria,stations.map(s=>s.id),['stream'],['clean','align'],['detect'],['packages'],
    ['region','window','alarm','trace'],['windows','average','congestion'],legacyFlood?['match','level','unknown']:['gauge','dispatch','cordon'],['written'],
  ];
  const rubric={
    17:[['region','定位报警设备与楼栋',1],['window','查阅最近五分钟观测',1],['alarm','发送警情并完成模拟处置',1],['trace','查看温感与烟感触发记录',1]],
    18:[['windows','三个历史窗口',1],['average','平均车速',2],['congestion','拥堵标记',1]],
    19:legacyFlood?[['match','水位与河岸监测点匹配',1],['level','积水等级',2],['unknown','缺测输出未知',1]]:[['gauge','查看五次水尺读数与岸面刻度',1],['dispatch','通知道路部门应急响应',1],['cordon','完成警戒线布设与市民告知',2]],
    20:[['written','保存实验报告',10]],
  };
  function evidence(number,marks){
    switch(number){
      case 11:return cityInspection.rows(marks).map(s=>[s.device,s.place+' · '+s.room+' · XYZ ('+s.position.map(v=>v.toFixed(2)).join(', ')+') m']);
      case 12:return stations.map(s=>[s.device,s.place]);
      case 13:return stations.map(s=>{
        const sample=raw.filter(r=>r.station===s.id&&r.time.startsWith(windows[0]));
        const state=s.kind==='camera'?'视频流已连接，点击查看':sample.map(r=>r.field+' '+readingText(r)).join(' · ');
        return [s.place+' · '+s.device,state];
      });
      case 14:return [[sites.A.station.place+' · 温度','999 ℃ → 25 ℃，沿用同一设备前次有效值'],
        [camera.place+' · 重复视频帧',raw.length+' 条 → '+readings.length+' 条'],['五台设备采样时间','统一到秒，保留来源']];
      case 15:return vehicles.map(v=>[camera.place+' · '+v.time+' · '+v.frame,v.plate+' · '+v.speed+' km/h']);
      case 16:return [...fusionSources.map(s=>[s.name,s.summary]),['融合记录',fusionRecords().length+' 条，按地点和采样时刻关联']];
      case 17:return [[sites.A.station.place,sites.A.station.device+' · '+sites.A.station.room],
        ['触发规则','最近5分钟 · 同一探测器温度 > 60 ℃ 且检出烟雾'],
        ...fireReadings.map(r=>[r.time,r.temperature+' ℃ · 烟雾指数 '+r.smokeIndex]),
        [fireEvent.time,'疑似火情']];
      case 18:return [[camera.place,camera.device+' · '+windows.join('、')],['三窗车速',vehicles.map(v=>v.speed).join('、')+' km/h'],
        ['平均车速',judge('C',vehicles.map(v=>v.speed)).value+' km/h（截取一位小数）'],['教学规则','平均车速 < 30 km/h · 拥堵']];
      case 19:if(!legacyFlood)return [[sites.B.station.place,sites.B.station.device+' · 岸面刻度 '+bankGround+' cm'],
        ...floodReadings.map(r=>[r.time,'水尺 '+r.level+' cm · 积水深度 '+depthAtBank(r.level)+' cm']),
        ...(marks.includes('cordon')?[['应急响应','警戒线已布置，已通知市民勿靠近河岸']]:[])];
        return [[sites.B.station.place,sites.B.station.device+' · 岸面刻度 '+bankGround+' cm'],
        [floodEvent.time,'水尺 '+floodEvent.level+' cm · 积水深度 '+depthAtBank(floodEvent.level)+' cm · 重度积水'],
        [floodEvent.offline,'同一传感器离线 · 水尺 -- · 未知']];
      default:return [];
    }
  }
  const weights=[6,4,4,4,3,5,4,3,4,4,5,4,3,15,5,5,4,4,4,10];
  return {forStartTime,forAttempt,legacyFlood,floodReadings,floodPhases,floodResponse,validTime,baseTime,atMinute,sites,stationById,fireEvent,floodEvent,bankGround,depthAtBank,readingText,vehicles,fields,windows,speedWindows,trafficDraft,steps,criteria,weights,rubric,evidence,clean,sampleReview,packages,replay,judge,validateReport,
    fusionSources,normalizeFusionJournal,fusionRecords,sourceDiary,positionText,fusionResult,fireReadings,firePhases,fireResponse,validDispatch,trafficResponse,trafficPhases,collisionVehicles,normalizeTrafficCase};
})();

;
// experiment.js
'use strict';

globalThis.cityExperiment = (() => {
  const purposes = [
    ['traffic', '交通运行监测'],
    ['water', '河流水位与积水监测'],
    ['facilities', '城市空间与设施管理'],
  ];
  const purposeQuiz = {
    id:'purpose', title:'判断系统用途', multiple:true,
    prompt:'根据测绘站提供的路口视频、水位观测和设施台账，这套数字孪生系统能直接支持哪些工作？',
    options:[purposes[0],purposes[1],['certainty','百分之百准确地预知下个月每一起交通事故的时间和地点'],purposes[2]],
    correct:purposes.map(([id])=>id),
    explanation:'路口视频、水位观测和设施台账分别支持交通监测、积水分析和设施管理。数字孪生可以预测事故风险，但驾驶人的临时决定等因素存在不确定性，无法准确预知未来的每一起事故。',
    read(value) {
      return this.options.map(([id])=>id).filter(id=>Array.isArray(value) && value.includes(id));
    },
    applied(value) {
      const selected=this.read(value);
      const valid=selected.filter(id=>this.correct.includes(id));
      return valid.length || !selected.length ? valid : [...this.correct];
    },
    grade(value,practicalDone) {
      const selected=this.read(value);
      const valid=selected.filter(id=>this.correct.includes(id));
      const theory=selected.length!==valid.length || !valid.length?0:valid.length===this.correct.length?2:1;
      const practice=practicalDone?4:0;
      return {selected,theory,practice,score:theory+practice,correct:this.correct,
        scoringModel:'系统用途全对得 2 分，仅漏选得 1 分，错选得 0 分。完成测区划定得 4 分。'};
    }
  };
  const modules = [
    { id: 'city-twin', name: '数字孪生城市搭建环节', icon: '城', start: 1, end: 10, description: '从调查范围和测量控制开始，采集影像、核验模型，交付可查询的滨水街区。' },
    { id: 'data-fusion', name: '多源数据融合环节', icon: '融', start: 11, end: 16, description: '部署设备并关联空间对象，将温度、水位和视频观测清洗为三套业务数据集。' },
    { id: 'situation-awareness', name: '智能态势感知数据处理环节', icon: '势', start: 17, end: 20, description: '研判建筑火警、交通拥堵和道路积水，撰写实验报告。' },
  ];
  const materials = [
    ['cad', 'CAD 总平面图'],
    ['traffic', '交通网络图'],
    ['dem', '数字高程模型'],
  ];
  function importedMaterials(marks, applied) {
    if (!Array.isArray(marks)) return [];
    const legacy = applied && marks.includes('sources');
    return materials.filter(([id]) => legacy || marks.includes(id)).map(([id]) => id);
  }
  // Used by both the station and the iLab scorer. Store option IDs only.
  const referenceQuiz = (() => {
    const questions = [
      {
        id:'plane', title:'确认平面坐标框架',
        prompt:'要将三张图与我国现行国家基础地理数据叠加，建立平面坐标时应采用哪个大地坐标系？',
        options:[
          ['beijing54','1954年北京坐标系'],
          ['xian80','1980西安坐标系'],
          ['cgcs2000','CGCS2000（2000国家大地坐标系）'],
          ['wgs84','WGS 84（1984世界大地坐标系）']
        ],
        correct:'cgcs2000',
        explanation:'CGCS2000 以地球质量中心为原点，是我国现行的国家大地坐标系。三张图采用同一基准后，还要核对投影和分带，才能让同一座桥在图上对齐。'
      },
      {
        id:'height', title:'确认高程框架',
        prompt:'要把河流水位、桥面和道路的高程统一到我国现行国家高程基准，应选用哪一项？',
        options:[
          ['yellow56','1956年黄海高程系'],
          ['national85','1985国家高程基准'],
          ['ellipsoid','GNSS 椭球高（大地高）'],
          ['gauge','本地水尺零点']
        ],
        correct:'national85',
        explanation:'1985国家高程基准采用青岛验潮站多年验潮资料确定的平均海水面作为零高程面。比较水位与路面高程时，要先把水尺读数换算到这个基准。'
      }
    ];
    function read(value, saved) {
      const answers={};
      for(const {id,options} of questions){
        const selected=saved?.[id] ?? value?.[id];
        if(!options.some(([key])=>key===selected))break;
        answers[id]=selected;
      }
      return answers;
    }
    function grade(value, practicalDone) {
      const answers=read(value);
      const items=questions.map(({id,title,options,correct})=>({
        id,title,selected:answers[id] || null,
        choice:options.find(([key])=>key===answers[id])?.[1] || null,
        answer:options.find(([key])=>key===correct)[1],
        score:answers[id]===correct?1:0,
      }));
      const theory=items.reduce((sum,item)=>sum+item.score,0);
      const practice=practicalDone?2:0;
      return {items,theory,practice,score:theory+practice,complete:items.every(item=>item.selected),
        scoringModel:'平面坐标框架和高程框架各 1 分，按首次提交计分。完成三图选点、坐标转换与核对得 2 分。'};
    }
    return {questions,read,grade};
  })();
  const referenceInputs = [
    ...referenceQuiz.questions.map(({id,title})=>[id,title]),
    ...materials,
  ];
  const referenceTasks = [...referenceInputs, ['converted', '坐标转换完成'], ['verified', '核对无误']];
  function alignLakeReference() {
    const {x, z, level} = citySurveyMap.lake;
    const target = [x, -z, level];
    // Teaching samples reproduce the horizontal and vertical offsets of the exercise.
    const aligned = [[0,0,0], [3,4,0], [3,4,.8]].map(offset => {
      const source = target.map((value, i) => value + offset[i]);
      const translation = source.map((value, i) => target[i] - value);
      return source.map((value, i) => value + translation[i]);
    });
    return {target, aligned};
  }
  const surveyKinds = { control: '控制点', check: '检查点' };
  const surveyLimit = 3;
  // The known reference is the antenna at B, 2 m above the surveyed west-bank
  // mark. Coordinates are already on the course grid (east, north, normal height).
  const rtkBase=Object.freeze({X:-14,Y:-6,H:5});
  const poleHeight=2;
  const cm=value=>Number(value.toFixed(2)) || 0;
  function groundHeight(elevation) {
    return elevation+(bankCrest-citySurveyMap.bankProfile(4)[4][1]);
  }
  // Simulate the local baseline after GNSS processing and height conversion.
  // The physical pole and the height entered in the rover are distinct inputs.
  function simulateBaseline({x,z},enteredHeight=poleHeight) {
    const {elevation}=citySurveyMap.surveySurface(x,z);
    return {
      dX:cm(cm(x)-rtkBase.X),dY:cm(cm(-z)-rtkBase.Y),
      dH:cm(cm(groundHeight(elevation))+poleHeight-rtkBase.H),poleHeight:enteredHeight
    };
  }
  function reduceBaseline({dX,dY,dH,poleHeight}) {
    return {X:cm(rtkBase.X+dX),Y:cm(rtkBase.Y+dY),H:cm(rtkBase.H+dH-poleHeight)};
  }
  function surveyPointsInBounds(points, bounds) {
    if (!Array.isArray(points) || !bounds) return [];
    const accepted = [];
    const counts = { control: 0, check: 0 };
    for (const item of points.slice(0, surveyLimit * 2)) {
      if (!item || !Object.hasOwn(surveyKinds, item.kind)) continue;
      const {kind, x, z} = item;
      if (!Number.isFinite(x) || !Number.isFinite(z) || x < bounds.minX || x > bounds.maxX ||
          z < bounds.minZ || z > bounds.maxZ || counts[kind] >= surveyLimit ||
          accepted.some(point => Math.hypot(point.x - x, point.z - z) < 1)) continue;
      // Earlier local and iLab records predate per-point RTK acquisition.
      const recorded = item.rtk === true && ['student','team'].includes(item.measuredBy);
      accepted.push({kind,x,z,...(typeof item.rtk==='boolean'?{rtk:item.rtk}:{}),
        // Reconstruct the deterministic fix from the validated pin on restore.
        ...(recorded?{measuredBy:item.measuredBy,observation:simulateBaseline(item)}:{})});
      counts[kind]++;
    }
    return accepted;
  }
  // One rover occupation teaches the sequence. The rest of the crew supplies
  // the remaining simulated observations at the student's own pin coordinates.
  function completeSurvey(points, studentIndex, fix) {
    if (points.length!==surveyLimit*2 || (!points[studentIndex] && !points.some(p=>p.rtk))) return points;
    return points.map((point,i)=>point.rtk ? point : {
      ...point, rtk:true, measuredBy:i===studentIndex?'student':'team',
      observation:i===studentIndex && fix ? fix : simulateBaseline(point)
    });
  }
  function surveyRows(points) {
    const counts = { control: 0, check: 0 };
    return points.map(({kind,x,z,measuredBy,observation}) => {
      const {surface,elevation}=citySurveyMap.surveySurface(x,z);
      const coordinates=observation ? reduceBaseline(observation) : {X:x,Y:-z,H:groundHeight(elevation)};
      return {kind,x,z,name:surveyKinds[kind]+ ++counts[kind],...coordinates,surface,elevation,
        ...(measuredBy?{measuredBy}:{})};
    });
  }
  const flightParameters = [
    {id:'height', label:'飞行高度', unit:'m', min:60, max:140, best:100},
    {id:'forward', label:'航向重叠率', unit:'%', min:60, max:90, best:80},
    {id:'side', label:'旁向重叠率', unit:'%', min:30, max:80, best:60},
  ];
  function normalizeFlightSettings(settings) {
    return Object.fromEntries(flightParameters.map(({id,min,max,best}) => {
      const value = settings?.[id];
      return [id, Number.isFinite(value) ? Math.min(max,Math.max(min,Math.round(value))) : best];
    }));
  }
  function planSurveyFlight(bounds, choice, settings) {
    const {height,forward,side} = normalizeFlightSettings(settings);
    const {minX,maxX,minZ,maxZ} = bounds;
    const width = maxX-minX, depth = maxZ-minZ;
    const passes = [], footprints = [];
    for (const northSouth of (choice === 'oblique' ? [false,true] : [false])) {
      const along = northSouth ? depth : width, across = northSouth ? width : depth;
      const length = along*.34*height/100, breadth = across*.43*height/100;
      const begin = along*.04 + length/2, end = along-begin;
      const spacing = length*(1-forward/100);
      const count = Math.ceil((end-begin)/spacing)+1;
      const separation = breadth*(1-side/100);
      const locate = (a,b) => northSouth ? [minX+b,minZ+a] : [minX+a,minZ+b];
      for (const i of [0,1]) {
        const cross = across/2 + (i-.5)*separation;
        const pass = [locate(begin,cross),locate(end,cross)];
        if (i === 1) pass.reverse();
        passes.push(pass);
        for (let exposure=0; exposure<count; exposure++) {
          const [x,z] = locate(Math.min(end,begin+spacing*exposure),cross);
          const w = northSouth ? breadth : length, d = northSouth ? length : breadth;
          footprints.push({x:x-w/2,z:z-d/2,w,d});
        }
      }
    }
    return {passes,footprints};
  }
  // Reference landmarks on the same registered aerial image used to select the survey extent.
  const coverageSites = {
    bank: [.552,.524],
    corner: [.783,.600],
    glare: [.598456,.59318],
  };
  function coverageCasesForBounds(bounds) {
    const crop = citySurveyMap.imageCrop(bounds,1,1);
    return Object.keys(coverageSites).filter(id => {
      const [x,y] = coverageSites[id];
      return x >= crop.x && x <= crop.x+crop.width && y >= crop.y && y <= crop.y+crop.height;
    });
  }
  function alignmentControls(points,bounds,fieldChoice) {
    if (fieldChoice === 'field') return surveyRows(points).filter(point=>point.kind==='control');
    const width=bounds.maxX-bounds.minX, depth=bounds.maxZ-bounds.minZ;
    return surveyRows([[.20,.24],[.76,.32],[.48,.74]].map(([u,v]) =>
      ({kind:'control',x:bounds.minX+u*width,z:bounds.minZ+v*depth})));
  }
  function controlsCanLocate(points,bounds) {
    if (points.length!==3) return false;
    const [a,b,c]=points;
    const area=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x));
    const base=Math.max(Math.hypot(b.x-a.x,b.z-a.z),Math.hypot(c.x-a.x,c.z-a.z),Math.hypot(c.x-b.x,c.z-b.z));
    return base>0 && area/base >= Math.min(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ)*.035;
  }
  const steps = [
    ['划定范围和用途', '选择调查范围', '确定项目的边界在哪，以及建出来的模型是给谁用的（是做宏观城市规划，还是微观的交通仿真）。', [['river', '滨水片区 · 岸线与低洼路段'], ['block', '街区片区 · 路口与沿街建筑'], ['manual', '手动圈选区域']]],
    ['收集现有资料', '建立资料清单', '寻找测区内已有的、可复用的基础地理数据，避免重复劳动。', [['base', '导入三份基础资料'], ['full', '基础资料加历史汛情记录']]],
    ['统一坐标与高程', '设置参考系', '确认平面和高程框架，在三张资料图上选择同一处湖泊，再转换并核对。', [['transform', '以景观湖为公共点转换并核对'], ['local', '保留原始坐标以检查偏移']]],
    ['布设控制点与检查点', '安排测量点位', '在图台上分散布设 3 个控制点和 3 个检查点。派出外业人员，用 GNSS RTK 流动站测量一个点，其余点位由外业组模拟测量。控制点参与空中三角测量，检查点单独留作精度检验。', [['field', '外业测量 3 个控制点和 3 个检查点'], ['spread', '两端布控并留出独立检查点'], ['cluster', '集中布控并留出远端检查点']]],
    ['设计航线并采集', '选择航摄方案', '在工程范围内排布航带，操作无人机（或无人机集群）按照规划航线对测区进行拍照', [['grid', '平行航带 · 垂直摄影'], ['oblique', '交叉航带 · 增加倾斜摄影']]],
    ['检查覆盖情况并补采', '检查航片缺口', '检查测区内的待核查区域，判断航片问题，选择补拍方式，再根据局部影像验收。', [['all', '核查并补采测区内的区域'], ['bank', '加拍岸脚和护岸衔接处'], ['corner', '绕拍楼角和立面遮挡区']]],
    ['对齐照片并生成点云', '照片拼接与控制点定位', '观察多角度照片如何形成立体点云，再用外业控制点将点云定位到测区。', [['anchored', '自动拼接并关联三个外业控制点'], ['control', '匹配特征并引入控制点'], ['position', '匹配特征并仅用机载初值定位']]],
    ['生成三维和地图成果', '选择核对成果', '在点云骨架的基础上，构建三角网（把点连成面），再把照片的颜色“贴”上去（纹理映射），生成三维模型。', [['surface', '查看纹理网格和建筑立面'], ['ortho', '查看正射地图和岸线轮廓']]],
    ['检查模型精度', '量测检查点', '点选三维模型中第 4 步布设的三个检查点，比较模型坐标与实测坐标，再生成质检报告。', [['plane', '核验平面与高程精度'], ['height', '检查高程误差 · 限差 0.20 m']]],
    ['城市对象建档', '单体化与属性挂接', '将三维模型划分为独立对象，再为一栋楼和一座桥填写数字身份证，让物理空间成为带有身份信息的数字资产。', [['transport', '单体化并建立楼栋与桥梁档案'], ['water', '核对河段与低洼区档案']]],
    ...cityScenarios.steps.map(([title,description],i)=>[title,'实验操作',description,[['scenario'+(i===3?15:i===4?14:i+11),title]]]),
  ].map(([title, label, description, options], index) => ({
    number: index + 1, title, label, description, options,
  }));

  const times = ['08:00', '08:01', '08:02'];
  // Each entry is one minute of a synthetic field exercise. Road depths are
  // separately observed on the low road, independent of the river gauge.
  const samples = [
    { forward: 24, reverse: 7, duplicate: 0, speed: 42, cameraForward: 23, cameraReverse: 6, riverLevel: 2.1, roadDepth: 0 },
    { forward: 36, reverse: 10, duplicate: 8, speed: 32, cameraForward: 34, cameraReverse: 9, riverLevel: 2.8, roadDepth: 0 },
    { forward: 42, reverse: 8, duplicate: 0, speed: 19, cameraForward: 40, cameraReverse: 8, riverLevel: 3.4, roadDepth: 18 },
  ];
  const bankCrest = 3.1;
  function evidence(answers, minute) {
    const row = samples[minute];
    const both = answers[13] === 'both';
    const rawCount = row.forward + (both ? row.reverse : 0) + row.duplicate;
    const detectorCount = rawCount - (answers[14] === 'raw' ? 0 : row.duplicate);
    const videoCount = row.cameraForward + (both ? row.cameraReverse : 0);
    const lowQuality = minute === 1;
    const useVideo = lowQuality && answers[15] === 'quality';
    const early = answers[18] === 'early';
    return {
      ...row, route: answers[11] === 'b' ? 'b' : 'a', bankCrest, rawCount, detectorCount, videoCount, lowQuality,
      trafficCount: useVideo ? videoCount : detectorCount,
      source: useVideo ? 'C-01' : 'D-01',
      trafficStatus: row.speed < (early ? 35 : 30) ? '低速' : '正常',
      waterStatus: row.roadDepth >= (early ? 10 : 15) ? '积水提示' : '正常',
      overflow: row.riverLevel > bankCrest,
    };
  }

  const checkpointLimits={plane:.30,height:.20};
  function qualityChecks(answers,surveyPoints=[],bounds=citySurveyMap.presets[answers[0]]||citySurveyMap.extent) {
    const gain = (answers[3] === 'cluster' ? 3 : 1) * (answers[6] === 'position' ? 4 : 1);
    const raw = answers[2] === 'local';
    const observed=surveyRows(surveyPoints).filter(point=>point.kind==='check');
    // Earlier versions did not store manually placed checkpoints.
    const references=answers[3]==='field'||observed.length ? observed : surveyRows([[.23,.65],[.54,.27],[.79,.73]].map(([u,v])=>({
      kind:'check',x:bounds.minX+u*(bounds.maxX-bounds.minX),z:bounds.minZ+v*(bounds.maxZ-bounds.minZ),
    })));
    const offsets=[[.018,.011,.035],[-.024,.014,-.027],[.012,-.017,.019]];
    return references.map((field,i)=>{
      const [dx,dy,dh]=offsets[i];
      const delta=[dx*gain+(raw?3:0),dy*gain+(raw?4:0),dh*gain+(raw?.8:0)];
      const model=Object.fromEntries(['X','Y','H'].map((axis,j)=>[axis,Number((Number(field[axis].toFixed(2))+delta[j]).toFixed(3))]));
      return {field,model,delta,plane:Math.hypot(delta[0],delta[1]),height:Math.abs(delta[2])};
    });
  }

  function checkAccuracy(answers,surveyPoints) {
    const checks=qualityChecks(answers,surveyPoints);
    const points=checks.map(({delta})=>delta);
    const names=checks.map(({field})=>field.name);
    const rms = values => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
    return {points,names,plane:rms(checks.map(row=>row.plane)),height:rms(checks.map(row=>row.height)),
      passed:checks.length===surveyLimit&&checks.every(row=>row.plane<=checkpointLimits.plane&&row.height<=checkpointLimits.height)};
  }

  function result(number, answers, minute = 0, surveyPoints) {
    const choice = answers[number - 1];
    const entry = (headline, detail) => ({ headline, detail });
    if (!choice) return entry('等待操作', '完成本步操作后可查看结果。');
    const accuracy = checkAccuracy(answers,surveyPoints);
    const scope = answers[0] === 'manual' ? '手动圈选区域' : answers[0] === 'block' ? '完整街区' : '滨水测区';
    switch (number) {
      case 1: return entry(scope + '已划定', choice === 'river' ? '调查以岸线、低洼路段和邻近交叉口为重点。' : '调查以路口、沿街建筑和相邻滨水边缘为重点。');
      case 2: return choice === 'full' ? entry('基础与历史资料已登记', '已将底图、路网及高程资料纳入' + scope + '，并保留历史汛情对照记录。') : entry('三份基础资料已登记', '已将 CAD 总平面图、交通网络图和数字高程模型纳入' + scope + '工程资料清单。');
      case 3: return choice === 'transform' ? entry('坐标转换已完成', '教学场景已记录坐标与高程统一结果。') : entry('平面错位 5.00 m', '原始资料还存在 0.80 m 高程偏差，检查点验算将保留这项误差。');
      case 4: if (choice === 'field') return entry('已生成外业测量记录表', '已测量 3 个控制点和 3 个检查点。检查点单独留作核验。');
        return entry(choice === 'spread' ? '控制点分布于测区两端' : '控制点集中于一侧', '两处独立检查点均不参与解算。' + (choice === 'spread' ? '两端均有邻近控制点。' : '远端检查点位于控制点包围范围之外。'));
      case 5: return choice === 'grid' ? entry('平行航带已采集', '垂直影像可用于地面拼接，转角立面需要额外视角。') : entry('交叉航带已采集', '垂直与倾斜影像共同覆盖街区，可比对同一建筑的多个立面。');
      case 6: if (choice === 'all') return entry('测区内待核查区域已补采并验收', '已核对所选测区内的补拍影像。');
        return entry(choice === 'bank' ? '岸脚补采完成' : '建筑转角补采完成', choice === 'bank' ? '增加岸脚斜向影像，建筑转角仍需检查原航带覆盖。' : '增加楼角侧向影像，岸脚仍需检查原航带覆盖。');
      case 7: if (choice === 'anchored') return entry('模型已落地', '已用三个外业控制点完成定位。独立检查点用于第 9 步精度核验。');
        return entry(choice === 'control' ? '控制点已参与定位' : '已按机载初值定位', '独立检查点平面均方根误差为 ' + accuracy.plane.toFixed(2) + ' m，可在精度检查时对照限差。');
      case 8: return entry(choice === 'surface' ? '已打开三维纹理网格' : '已打开正射底图', '网格和底图共享工程参考系；本次补采集中在' + (answers[5] === 'all' ? '已划定测区内发现覆盖或影像质量问题的位置。' : answers[5] === 'corner' ? '建筑转角。' : '护岸岸脚。'));
      case 9: {
        const detail='平面 RMSE '+(accuracy.plane*100).toFixed(1)+' cm，高程 RMSE '+(accuracy.height*100).toFixed(1)+' cm。';
        return entry(accuracy.passed?'质检合格，符合1:500精度规范':'质检需复核',detail);
      }
      case 10: return choice === 'transport' ? entry('已核对道路与建筑档案', '道路断面记录通行方向，建筑记录轮廓与高度，设备可沿对象编号关联。') : entry('已核对河段与低洼区档案', '河段记录岸顶高程 3.10 m，低洼路段单独记录路面积水深度。');
      default: {
        const lesson=cityScenarios.steps[number-11];
        return lesson ? entry(lesson[2],lesson[1]) : entry('等待操作','');
      }
    }
  }

  function visual(answers, minute = 0, surveyPoints) {
    return { stage: answers.length, answers: [...answers], minute, draft: false, draftStep: null, accuracy: checkAccuracy(answers,surveyPoints), ...evidence(answers, minute) };
  }

  function previewVisual(applied, candidate, minute = 0, surveyPoints) {
    const changedIndex = candidate.findIndex((answer, index) => applied[index] !== answer);
    return { ...visual(candidate, minute, surveyPoints), draft: true, draftStep: changedIndex === -1 ? candidate.length : changedIndex + 1 };
  }

  function migrateProgress(draft) {
    if (!draft || !Array.isArray(draft.answers) || draft.stepVersion === 2) return draft;
    const renumber = values => Object.fromEntries(Object.entries(values || {})
      .filter(([number]) => Number(number) !== 11)
      .map(([number, value]) => [Number(number) > 11 ? Number(number)-1 : number, value]));
    return {
      ...draft, stepVersion: 2,
      answers: [...(draft.answers || []).slice(0,10), ...(draft.answers || []).slice(11)],
      choices: renumber(draft.choices), tasks: renumber(draft.tasks),
      active: Object.fromEntries(Object.entries(draft.active || {})
        .map(([module, number]) => [module, number > 11 ? number-1 : number])),
    };
  }

  // Keep the existing activity IDs with their meaning when moving video to 15.
  function reorderObservations(draft){
    if(!draft?.answers)return draft;
    const videoFirst=draft.answers[13]==='scenario14'||draft.choices?.[14]==='scenario14'||
      draft.tasks?.[14]?.some(id=>id==='detect'||id==='smoke')||draft.tasks?.[15]?.some(id=>id==='clean'||id==='align');
    if(!videoFirst)return draft;
    const swap=n=>n===14?15:n===15?14:n;
    const swapKeys=values=>Object.fromEntries(Object.entries(values||{}).map(([key,value])=>[swap(Number(key)),value]));
    const answers=draft.answers.slice();
    if(answers.length>=15)[answers[13],answers[14]]=[answers[14],answers[13]];
    else if(answers.length===14)answers.length=13;
    const active={...draft.active};
    if(active['data-fusion']>=14)active['data-fusion']=Math.min(swap(active['data-fusion']),answers.length+1);
    return {...draft,answers,active,choices:swapKeys(draft.choices),tasks:swapKeys(draft.tasks)};
  }

  function resumeStationProgress(draft){
    if(!Array.isArray(draft?.answers))return draft;
    // A result from the previous map cannot attest to inspecting or linking the current stations.
    const oldMarks=n=>draft.tasks?.[n]?.some(id=>['A','B','C'].includes(id));
    if(draft.answers.length>=10&&oldMarks(11)&&!cityInspection.criteria.every(id=>draft.tasks[11].includes(id))){
      return resetStepProgress(draft,11);
    }
    if(draft.answers.length>=11&&(oldMarks(12)||(draft.answers.length>=12&&
      !cityInspection.stations.every(s=>draft.tasks?.[12]?.includes(s.id))))){
      return resetStepProgress(draft,12);
    }
    return draft;
  }

  function migrateProgressEntry(entry) {
    if (!Array.isArray(entry?.draft?.answers) || entry.draft.stepVersion === 2) return entry;
    return {
      ...entry, draft: migrateProgress(entry.draft),
      action: entry.action?.step === 11 ? undefined : entry.action ?
        {...entry.action, step: entry.action.step > 11 ? entry.action.step-1 : entry.action.step} : undefined,
      ...(entry.resetStep > 11 ? {resetStep:entry.resetStep-1} : {}),
    };
  }

  function streamPose(value) {
    const keys=['azimuth','elevation','zoom','shiftY','x','y','z'];
    if(!value||!keys.every(key=>Number.isFinite(value[key]))||value.zoom<=0)return undefined;
    const pose={...Object.fromEntries(keys.map(key=>[key,value[key]])),street:value.street===true};
    if(typeof value.playing==='boolean')pose.playing=value.playing;
    if(cityInspection.stations.some(s=>s.id===value.stationId))pose.stationId=value.stationId;
    return pose;
  }
  function resetStepProgress(draft, number) {
    if (!Number.isInteger(number) || number < 1 || number > steps.length ||
        number > draft.answers.length + 1) {
      throw new RangeError('无法重置尚未开放的实验步骤。');
    }
    const keepEarlier = values => Object.fromEntries(
      Object.entries(values || {}).filter(([step]) => Number(step) < number)
    );
    const next = {
      ...draft,
      answers: draft.answers.slice(0, number - 1),
      tasks: keepEarlier(draft.tasks),
      choices: keepEarlier(draft.choices),
      knowledge: keepEarlier(draft.knowledge),
      active: Object.fromEntries(Object.entries(draft.active || {}).filter(([, step]) => step < number)),
    };
    const module = modules.find(item => number >= item.start && number <= item.end);
    next.active[module.id] = number;
    if (number === 1) {
      delete next.purposeAnswer;
      next.bounds = null;
      next.pendingBounds = null;
      next.purposes = [];
    }
    if (number <= 4) next.surveyPoints = [];
    if (number <= 3) delete next.referenceAnswers;
    if (number <= 10) delete next.objectAssets;
    if (number <= 5) {
      delete next.flightSettings;
      delete next.appliedFlightSettings;
    }
    if(number<=19)delete next.floodDispatchAt;
    if(number<=18){delete next.trafficDraft;delete next.trafficCase;}
    if(number<=17)delete next.fireDispatchAt;
    if(number<=16){delete next.fusionJournal;delete next.fusionPose;}
    delete next.retest;
    delete next.report;
    delete next.writtenReport;
    if (number <= 13) { next.minute = 0;delete next.streamTime;delete next.streamPose; }
    return next;
  }

  return { migrateProgress, reorderObservations, resumeStationProgress, migrateProgressEntry, resetStepProgress, streamPose, modules, steps, times, purposes, purposeQuiz, materials, importedMaterials, referenceQuiz, referenceInputs, referenceTasks, alignLakeReference, surveyKinds, surveyLimit, rtkBase, poleHeight, simulateBaseline, reduceBaseline, surveyPointsInBounds, completeSurvey, surveyRows, flightParameters, normalizeFlightSettings, planSurveyFlight, coverageSites, coverageCasesForBounds, alignmentControls, controlsCanLocate, qualityChecks, checkpointLimits, result, visual, previewVisual };
})();

;
// survey-work.js
'use strict';

globalThis.surveyWork = (() => {
  const requirements = {
    1: [['bounds', '落定测区边界']],
    2: cityExperiment.materials,
    3: cityExperiment.referenceTasks,
    4: [['control', '获取外业测量坐标']],
    5: [['capture', '完成航带采集']],
    6: [['bank', '核验滨河步道'], ['corner', '核验建筑转角'], ['glare', '核验桥台护岸']],
    7: [['stitched', '自动拼接照片'], ['gcp1', '关联控制点1'], ['gcp2', '关联控制点2'], ['gcp3', '关联控制点3']],
    8: [['products', '完成三角网与纹理映射'], ['refined', '完成 AI 修模']],
    9: [['check1', '量测检查点1'], ['check2', '量测检查点2'], ['check3', '量测检查点3'], ['residuals', '生成质检报告']],
    10: [['segmented', '完成模型单体化'], ['building', '挂接楼栋属性'], ['bridge', '挂接桥梁属性'], ['registry', '完成城市对象建档']],
  };

  function element(tag, parent, label, className) {
    const el = document.createElement(tag);
    if (label !== undefined) el.textContent = label;
    if (className) el.className = className;
    parent.append(el);
    return el;
  }

  function action(parent, label, fn) {
    const button = element('button', parent, label);
    button.type = 'button';
    button.addEventListener('click', fn);
    return button;
  }


  function plan(parent, label) {
    const node = element('div', parent, '', 'sw-plan');
    node.setAttribute('aria-label', label);
    node.setAttribute('role', 'group');
    const canvas = element('canvas', node);
    canvas.width = 640;
    canvas.height = 300;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    return {node, ctx};
  }

  function terrain(ctx) {
    ctx.fillStyle = '#e0e8d8';
    ctx.fillRect(0, 0, 640, 300);
    ctx.fillStyle = '#a4cbd2';
    ctx.beginPath(); ctx.moveTo(485, 0); ctx.lineTo(553, 160); ctx.lineTo(534, 300); ctx.lineTo(640, 300); ctx.lineTo(640, 0); ctx.fill();
    ctx.fillStyle = '#b2bfb3';
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        ctx.fillRect(22 + i * 76, 10 + j * 106, 48, 58);
      }
    }
    ctx.fillStyle = '#f8f5ea';
    ctx.fillRect(0, 79, 512, 21);
    ctx.fillRect(241, 0, 18, 300);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#486051';
    ctx.fillText('临江大道', 46, 95);
    ctx.fillText('河段', 564, 150);
  }

  function extent(ui) {
    ui.hint('在主画面的航拍底图上圈定范围，再应用测区。后续的道路、建筑、河道和设备均按所选边界显示。');
  }

  // Keep one cropped canvas for both the controller and its enlarged view.
  function showFlightImage(ui,bounds,summary) {
    const preview=element('figure',ui.map,undefined,'flight-preview');
    const city=ui.map.querySelector('.interactive-city');
    if(city)city.hidden=true;
    const feedback=element('p',preview,'正在加载测区航拍图…');
    feedback.setAttribute('role','status');
    const inspect=action(ui.status,'检查图像',()=>{
      const dialog=document.createElement('dialog');
      dialog.className='device-dialog source-dialog flight-image-dialog';
      dialog.setAttribute('aria-label','检查采集图像');
      action(dialog,'关闭 ×',()=>dialog.close()).className='dialog-close';
      document.body.append(dialog);
      dialog.append(preview);
      dialog.addEventListener('close',()=>{
        if(ui.map.isConnected)ui.map.append(preview);
        dialog.remove();
      },{once:true});
      dialog.showModal();
    });
    inspect.className='flight-inspect';
    inspect.setAttribute('aria-haspopup','dialog');
    inspect.disabled=true;
    const image=new Image();
    image.onload=()=>{
      if(!preview.isConnected)return;
      const {x,y,width,height}=citySurveyMap.imageCrop(bounds,image.naturalWidth,image.naturalHeight);
      const canvas=document.createElement('canvas');
      canvas.width=Math.round(width);
      canvas.height=Math.round(height);
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label','第 1 步所选测区的连续航拍影像');
      canvas.getContext('2d').drawImage(image,x,y,width,height,0,0,canvas.width,canvas.height);
      preview.replaceChildren(canvas);
      const size=[bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ].map(value=>Number(value.toFixed(1)));
      element('figcaption',preview,'测区航拍影像 · '+size.join(' × ')+' m','flight-image-size');
      inspect.disabled=false;
    };
    image.onerror=()=>{
      if(!preview.isConnected)return;
      feedback.textContent='暂时无法加载航拍图。';
      action(feedback,'重新加载',()=>{feedback.textContent='正在加载测区航拍图…';image.src=ui.photoUrl(0);});
    };
    image.src=ui.photoUrl(0);
    return ()=>{
      preview.remove();
      if(city)city.hidden=false;
      summary.textContent='蓝框表示照片图幅，颜色越深，影像重叠越多。';
    };
  }

  function flight(ui) {
    const {flightParameters, normalizeFlightSettings} = cityExperiment;
    const form = element('div',ui.main,undefined,'flight-parameters');
    const inputs = flightParameters.map(({id,label,unit,min,max,best}) => {
      const row = element('div',form,undefined,'flight-parameter');
      const caption = element('label',row,label);
      caption.htmlFor = 'flight-' + id;
      const value = element('output',caption);
      const scale = element('div',row,undefined,'flight-range');
      const input = element('input',scale);
      Object.assign(input,{id:caption.htmlFor, type:'range', min, max, value:ui.flightSettings[id], disabled:ui.locked});
      value.setAttribute('for',input.id);
      const track = element('div',scale,undefined,'flight-best-track');
      const bestLabel = element('span',track,undefined,'flight-best');
      bestLabel.id = input.id + '-best';
      bestLabel.style.left = (best-min)/(max-min)*100 + '%';
      element('span',bestLabel,'最佳' + label + ' · ' + best + unit);
      input.setAttribute('aria-describedby',bestLabel.id);
      const refresh = () => {
        value.textContent = '（' + input.value + unit + '）';
        input.setAttribute('aria-valuetext',input.value + unit);
      };
      input.addEventListener('input',refresh);
      refresh();
      return [id,input];
    });
    const bounds = ui.visual.bounds || citySurveyMap.extent;
    const readSettings = () => normalizeFlightSettings(Object.fromEntries(inputs.map(([id,input])=>[id,input.valueAsNumber])));
    function draw() {
      const plan = cityExperiment.planSurveyFlight(bounds,ui.chosen,readSettings());
      ui.paintFlight(plan.footprints);
      return plan;
    }
    let leavePreview;
    for (const [,input] of inputs) {
      input.addEventListener('input',() => {
        leavePreview?.();
        leavePreview=null;
        ui.updateFlightSettings(readSettings());
        draw();
        if (ui.chosen) ui.say('参数已调整，请按新参数飞行采集。');
      });
      input.addEventListener('change',ui.saveFlightSettings);
    }
    const captured=ui.completed.has('capture');
    const summary=ui.hint(captured?'查看航拍成果，点平板右上角的 × 进入下一步。':'蓝框表示照片图幅，颜色越深，影像重叠越多。');
    const {passes,footprints}=draw();
    if(captured) {
      ui.say('已采集 '+passes.length+' 条航带、'+footprints.length+' 幅模拟影像。 ');
      leavePreview=showFlightImage(ui,bounds,summary);
    }
  }

  function registry(ui) {
    const water=ui.chosen==='water';
    const fixtures=water ? [
      ['RV-01','河岸断面 · 岸顶高程 3.10 m','river'],['L-01','低洼路面 · 积水深度以 cm 记录','low'],
    ] : [
      ['R-A','临江大道 · 通行方向与道路断面','road'],['B-01','沿街楼体 · 轮廓与屋顶高程','building'],
    ];
    ui.hint('依据原始测绘记录为两个待入库对象确定类别，检查编号和字段后写入对象索引。');
    const options=[['road','道路断面'],['building','建筑'],['river','河段'],['low','低洼路段']];
    const controls=fixtures.map(([id,name])=>{
      const row=element('div',ui.main,'','sw-file');
      element('strong',row,id);element('span',row,name);
      return appendChoice(row,'类别',options);
    });
    action(ui.main,'写入对象索引',()=>{
      const invalid=fixtures.findIndex((obj,i)=>controls[i].value!==obj[2]);
      if(invalid>=0) return ui.say('请复核 '+fixtures[invalid][0]+' 的业务字段和要素类。');
      ui.finish('已归档 '+fixtures.map(obj=>obj[0]).join('、')+'，后续设备关联可按编号定位。');
    });
  }

  const exercises=[extent,null,null,null,flight,null,null,null,null,registry];
  function open(number,kit) {
    const [id,label]=requirements[number][0];
    const main=element('section',kit.body,'','sw-work');
    const status=element('p',main,kit.completed.has(id)?'已记录 · '+label:'','sw-status');
    status.setAttribute('role','status');
    const ui={...kit,main,status,
      hint:msg=>element('p',main,msg,'sw-hint'),
      say:msg=>{status.textContent=msg;},
      finish:msg=>{kit.signal?.({kind:id,label,progress:1});kit.record(id);status.textContent=msg;status.dataset.done='true';},
    };
    exercises[number-1](ui);
    (kit.statusHost || main).append(status);
  }
  return {requirements,open};
})();

;
// monitoring-work.js
'use strict';

globalThis.monitoringWork=(()=>{
  const model=cityScenarios,sites=model.sites;
  const stations=cityInspection.stations,fireSite=sites.A.station,bank=sites.B.station,camera=sites.C.station;
  const requirements=Object.fromEntries(model.criteria.map((row,index)=>[index+11,row.map(key=>[key,key])]));
  function el(parent,tag,text,cls){
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    parent.append(node);return node;
  }
  function button(parent,label,fn){
    const b=el(parent,'button',label);b.type='button';b.onclick=fn;return b;
  }
  function check(parent,label,checked=false){
    const wrap=el(parent,'label',undefined,'obs-check'),input=el(wrap,'input');
    input.type='checkbox';input.checked=checked;wrap.append(label);return input;
  }
  function table(parent,headers,rows){
    const t=el(parent,'table',undefined,'obs-table'),tr=el(el(t,'thead'),'tr');
    headers.forEach(h=>el(tr,'th',h));
    const body=el(t,'tbody');
    rows.forEach(row=>{const r=el(body,'tr');row.forEach(v=>el(r,'td',String(v)));});
    return t;
  }
  function modal(kit,title,full=false,closeLabel='关闭'){
    const dialog=el(kit.body,'dialog',undefined,'obs-dialog'+(full?' obs-full':''));
    dialog.setAttribute('aria-label',title);
    const header=el(dialog,'header');el(header,'h2',title);
    button(header,closeLabel,()=>dialog.close());
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();return dialog;
  }
  function inspectLocations(ui){
    const inventory=cityInspection;
    const prompt=el(ui.main,'p','点击图中的地点标签，用鼠标框选出该地点照片中的物联网设备','inspection-prompt');
    const heading=el(ui.main,'div',undefined,'inspection-heading');
    el(heading,'h3','设备台账');
    const count=el(heading,'output');
    const ledger=table(ui.main,['设备名称','安装位置'],[]);
    const body=ledger.tBodies[0];
    function refresh(selected,animate=false){
      const rows=inventory.rows(ui.completed);
      prompt.hidden=rows.length===inventory.stations.length;
      count.textContent=rows.length+' / '+inventory.stations.length;
      body.replaceChildren();
      if(!rows.length){
        const empty=el(el(body,'tr'),'td','在现场照片中框选设备，点击“完成”后，这里将显示设备名称和安装位置。');
        empty.colSpan=2;empty.className='inspection-empty';
      }
      for(const station of rows){
        const tr=el(body,'tr');
        tr.dataset.station=station.id;
        if(animate){
          tr.classList.add('inspection-refresh');
          tr.style.animationDelay=(body.rows.length-1)*75+'ms';
        }
        tr.classList.toggle('inspection-current',station.id===selected);
        el(tr,'th',station.device).scope='row';
        const pos=el(tr,'td',station.place+' · '+station.room);
        el(pos,'small','XYZ ('+station.position.map(n=>n.toFixed(2)).join(', ')+') m');
      }
    }
    function inspect(station){
      const d=modal(ui,station.place+' · 现场照片',false,'完成');
      d.classList.add('inspection-dialog');
      const name=station.device.split(' ')[0];
      const hint=el(d.querySelector('h2'),'span','用鼠标在照片中框选出'+name+'。','inspection-instruction');
      hint.setAttribute('role','status');
      const photo=el(d,'div',undefined,'inspection-photo');
      photo.tabIndex=0;photo.setAttribute('role','group');
      photo.setAttribute('aria-label','框选'+name+'。方向键移动光标，空格开始框选，回车确认。');
      const img=el(photo,'img');img.alt=station.place+'的模拟现场照片';img.draggable=false;
      const outline=el(photo,'span',undefined,'inspection-outline');outline.hidden=true;
      const cursor=el(photo,'i',undefined,'inspection-cursor');cursor.hidden=true;
      const feedback=el(d,'output','','inspection-feedback');
      feedback.setAttribute('role','status');
      let start=null,pointer=null,identified=false;
      let keyboard={x:50,y:50};
      const clamp=n=>Math.max(0,Math.min(100,n));
      function position(e){
        const r=img.getBoundingClientRect();
        return {x:clamp((e.clientX-r.left)*100/r.width),y:clamp((e.clientY-r.top)*100/r.height)};
      }
      function draw(end){
        const box={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};
        Object.assign(outline.style,{left:box.x+'%',top:box.y+'%',width:box.w+'%',height:box.h+'%'});
        outline.hidden=false;
        return box;
      }
      function finish(end){
        identified=inventory.matchesSelection(station,draw(end));
        start=null;
        if(identified){
          hint.textContent='识别成功！已获取该设备坐标';
          cursor.hidden=true;feedback.textContent='';
          d.querySelector('header button').focus({preventScroll:true});
        }else feedback.textContent='请贴近设备轮廓重新框选。';
      }
      photo.onpointerdown=e=>{
        if(identified||!img.naturalWidth||!e.isPrimary||e.button!==0||pointer!==null)return;
        e.preventDefault();cursor.hidden=true;feedback.textContent='';
        start=position(e);pointer=e.pointerId;photo.setPointerCapture(pointer);draw(start);
      };
      photo.onpointermove=e=>{if(start&&e.pointerId===pointer)draw(position(e));};
      photo.onpointerup=e=>{
        if(!start||e.pointerId!==pointer)return;
        pointer=null;finish(position(e));
      };
      photo.onlostpointercapture=photo.onpointercancel=e=>{
        if(e.pointerId===pointer){pointer=null;start=null;outline.hidden=true;}
      };
      photo.onkeydown=e=>{
        if(identified||pointer!==null||!img.naturalWidth)return;
        const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if(delta){
          e.preventDefault();
          keyboard={x:clamp(keyboard.x+delta[0]),y:clamp(keyboard.y+delta[1])};
          cursor.hidden=false;cursor.style.left=keyboard.x+'%';cursor.style.top=keyboard.y+'%';
          if(start)draw(keyboard);
        }else if(e.key===' '||e.key==='Enter'){
          e.preventDefault();feedback.textContent='';
          if(start)finish(keyboard);else{start={...keyboard};draw(keyboard);}
        }
      };
      img.onerror=()=>{feedback.textContent='现场照片加载失败，请关闭后重新打开。';};
      img.src='assets/inspection/'+station.id+'.jpg';
      d.addEventListener('close',()=>{
        if(!identified||ui.locked||!ui.main.isConnected)return;
        ui.record('found-'+station.id,{persist:false});
        ui.record('logged-'+station.id);
        refresh(station.id,true);
        ui.say('已登记 · '+station.device+' · '+station.place);
        requestAnimationFrame(()=>ui.map.querySelector('[data-device="device-'+station.id+'"]')?.focus({preventScroll:true}));
      },{once:true});
    }
    refresh();
    ui.pick(target=>{
      const station=inventory.stations.find(s=>target==='inspect-'+s.id||target==='device-'+s.id);
      if(!station)return;
      if(!ui.completed.has('found-'+station.id)){
        if(!ui.locked)inspect(station);
        return;
      }
      const key='logged-'+station.id;
      const known=ui.completed.has(key);
      if(!known&&!ui.locked)ui.record(key);
      refresh(station.id,!known);
      ui.say((known?'已选中':'已登记')+' · '+station.device+' · '+station.place);
    });
  }
  function bindDevices(ui){
    let selected='';
    el(ui.main,'p',ui.done||ui.locked?'点击已关联的设备或地图上的观测对象，查看它们的位置与观测范围。':'选择一台设备，再点击地图上它负责观测的楼栋、路口或河岸。');
    const list=table(ui.main,['设备','观测对象'],[]),rows=new Map();
    function refresh(){
      for(const [id,{select,object}] of rows){
        const linked=ui.completed.has(id);
        select.setAttribute('aria-pressed',String(selected===id));
        object.classList.toggle('association-pending',!linked);
        object.textContent=linked?model.stationById[id].place:(selected===id?'等待点选地点':'待关联');
      }
    }
    function choose(id,mode=ui.completed.has(id)?'review':'select'){
      selected=id;refresh();ui.focusStation(id,mode);
      const s=model.stationById[id];
      ui.say(ui.completed.has(id)?s.device+'已关联至'+s.place+'。':'已选 '+s.device+'，安装位置为'+s.place+' · '+s.room+'。请点选对应地点。');
    }
    for(const s of stations){
      const row=el(list.tBodies[0],'tr');
      rows.set(s.id,{select:button(el(row,'td'),s.device,()=>choose(s.id)),object:el(row,'td')});
    }
    refresh();
    ui.pick(target=>{
      if(target.startsWith('sensor-'))return choose(target.slice(7));
      if(!target.startsWith('site-'))return;
      const id=target.slice(5);
      if(selected&&!ui.completed.has(selected)&&!ui.done&&!ui.locked){
        if(selected!==id)return ui.say('这处地点与设备台账不符，请点击'+model.stationById[selected].place+'完成关联。');
        ui.record(id);choose(id,'matched');return;
      }
      if(ui.completed.has(id))return choose(id);
      ui.say('请先选择要关联的设备。');
    });
  }
  function stream(ui){
    const readings=ui.model.evidence(13);
    const startLabel='开始接入数据',emptyTime='--：--：--';
    let connected=ui.completed.has('stream')||ui.done;
    let lastTime=connected?(ui.streamTime||ui.model.baseTime):emptyTime;
    const start=button(ui.main,startLabel,receive);
    start.disabled=ui.locked;
    const monitor=el(ui.main,'section');
    const heading=el(monitor,'h3'),clock=el(heading,'span',lastTime);
    heading.append(' · 数据流监控');
    const ledger=table(monitor,['地点和设备','实时数据'],[]);
    ledger.classList.add('stream-monitor');
    const values=readings.map(([label],i)=>{
      const row=el(ledger.tBodies[0],'tr');row.dataset.streamRow=stations[i].id;
      el(row,'td',label);
      return el(el(row,'td'),'span','--','stream-value');
    });
    function showReading(i){
      const station=stations[i],value=values[i],reading=readings[i][1];
      if(station.kind!=='camera'){value.textContent=reading;return;}
      value.replaceChildren();
      const link=button(value,reading,()=>{
        const title=station.place+' · '+station.device;
        const dialog=modal(ui,title),video=el(dialog,'video',undefined,'stream-footage');
        video.setAttribute('aria-label',title+'模拟实时画面');
        video.loop=video.muted=video.playsInline=video.controls=video.autoplay=true;
        video.src='assets/monitoring/'+station.id+'.mp4';
        dialog.addEventListener('close',()=>video.pause(),{once:true});
        video.play().catch(()=>{});
      });
      link.className='stream-preview';link.setAttribute('aria-label',station.place+' · '+reading);
    }
    if(connected)values.forEach((_,i)=>showReading(i));

    async function receive(){
      if(start.disabled)return;
      start.disabled=true;
      const time=new Date().toTimeString().slice(0,8);
      clock.textContent=time;ui.say('');
      for(const value of values)value.textContent='--';
      ui.showStreamOverview();
      const ns='http://www.w3.org/2000/svg';
      const beam=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path'),head=document.createElementNS(ns,'circle');
      beam.classList.add('stream-beam');
      beam.setAttribute('aria-hidden','true');beam.style.display='none';
      path.setAttribute('pathLength','1');head.setAttribute('r','3.8');
      beam.append(path,head);ui.main.append(beam);
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      for(const [i,station] of stations.entries()){
        start.textContent='正在接入（'+(i+1)+'/'+stations.length+'）';
        ui.setOnlineCount(i+1);
        const delivered=await transfer(i,station.id);
        if(!ui.main.isConnected)return;
        if(!delivered){
          beam.remove();clock.textContent=lastTime;
          values.forEach((v,i)=>{if(connected)showReading(i);else v.textContent='--';});
          ui.setOnlineCount(null);start.textContent=startLabel;start.disabled=false;
          ui.say('未能定位设备图标，请待场景载入后重新接入。');
          return;
        }
      }
      beam.remove();ui.finishStream(time);ui.setOnlineCount(null);
      connected=true;lastTime=time;
      start.textContent='接入完成（'+stations.length+'/'+stations.length+'）';
      ui.say('设备均已在线，实施数据已更新。');
      setTimeout(()=>{start.textContent=startLabel;start.disabled=false;},1000);

      function transfer(i,id){
        return new Promise(resolve=>{
          let onlineAt,arrivedAt,missingSince;
          function draw(now){
            if(!ui.main.isConnected){resolve(false);return;}
            const source=ui.map.querySelector('[data-stream-station="'+id+'"][data-stream-online]')?.getBoundingClientRect();
            if(!source?.width){
              beam.style.display='none';
              if(missingSince===undefined){missingSince=now;ui.showStreamOverview();}
              if(now-missingSince>3000){resolve(false);return;}
            }else{
              missingSince=undefined;
              onlineAt??=now;
              const elapsed=now-onlineAt;
              // Three 600 ms pulses finish before the packet leaves the icon.
              const progress=reduced?Number(elapsed>=350):Math.max(0,Math.min(1,(elapsed-1800)/1250));
              if(progress>0&&arrivedAt===undefined){
                const target=values[i].getBoundingClientRect();
                const x=source.left+source.width/2,y=source.top+source.height/2;
                const endX=target.left+target.width/2,endY=target.top+target.height/2;
                const dx=endX-x,dy=endY-y;
                const lift=Math.min(100,Math.max(35,Math.hypot(dx,dy)*.14));
                path.setAttribute('d',`M ${x} ${y} C ${x+dx*.34} ${y-lift}, ${endX-dx*.28} ${endY-lift*.6}, ${endX} ${endY}`);
                path.style.strokeDashoffset=1-progress;
                const point=path.getPointAtLength(path.getTotalLength()*progress);
                head.setAttribute('cx',point.x);head.setAttribute('cy',point.y);
                beam.style.display='';
                if(progress===1){showReading(i);arrivedAt=now;}
              }
              if(arrivedAt!==undefined&&now-arrivedAt>=(reduced?100:320)){
                beam.style.display='none';resolve(true);return;
              }
            }
            requestAnimationFrame(draw);
          }
          requestAnimationFrame(draw);
        });
      }
    }
  }
  function video(ui){
    const model=ui.model;
    const detected=()=>ui.completed.has('detect')||ui.done;
    el(ui.main,'p','打开'+camera.place+'的'+camera.device+'。视频打开 1 秒后，系统自动检测车辆并将车牌号和实时车速写入观测表。');
    button(ui.main,'打开'+camera.place+'摄像头',open);
    const readings=table(ui.main,['观测时间 / 帧号','车牌号','实时车速'],model.vehicles.map(v=>[v.time+' · '+v.frame,'--','--']));
    function read(){
      if(!detected())return;
      model.vehicles.forEach((v,i)=>{
        const cells=readings.tBodies[0].rows[i].cells;
        cells[1].textContent=v.plate;cells[2].textContent=v.speed+' km/h';
      });
    }
    let request=0;
    function open(){
      const current=++request;
      ui.map.scrollIntoView({block:'nearest'});
      ui.focusStation(camera.id,'analysis',atTarget=>requestAnimationFrame(()=>{
        setTimeout(()=>{
          if(current===request&&ui.main.isConnected&&atTarget()&&!ui.body.querySelector('dialog[open]'))showVideo();
        },1000);
      }));
    }
    function showVideo(){
      const d=modal(ui,camera.place+' · '+camera.device+' · 目标检测',false,'完成');
      d.classList.add('video-analysis');
      const screen=el(d,'canvas',undefined,'obs-video');
      screen.dataset.detect='false';
      screen.width=480;screen.height=270;
      screen.setAttribute('aria-label',camera.place+'模拟监控画面，目标检测框显示车牌和车速');
      ui.attachCamera(screen);
      const feed=el(d,'output');
      let tick=0,clock;
      const transmit=()=>{
        if(!d.open||!d.isConnected){clearInterval(clock);return;}
        const sample=model.vehicles[tick++%model.vehicles.length];
        feed.textContent=sample.time+'  '+sample.plate+'  '+sample.speed+' km/h';
        readings.querySelectorAll('tbody tr').forEach((r,i)=>r.classList.toggle('obs-valid',i===(tick-1)%model.vehicles.length));
      };
      const startDetection=setTimeout(()=>{
        if(!d.open||!d.isConnected)return;
        ui.record('detect');
        screen.dataset.detect='true';
        read();transmit();
        clock=setInterval(transmit,1200);
      },1000);
      d.addEventListener('close',()=>{
        clearTimeout(startDetection);
        clearInterval(clock);
        if(ui.main.isConnected)ui.attachCamera(null);
      },{once:true});
    }
    ui.pick(id=>{if(id==='site-'+camera.id)open();});
    read();
  }
  function cleaning(ui){
    const model=ui.model;
    const panel=ui.main;
    const dedup=check(panel,'去重与补缺 · 剔除异常值',ui.completed.has('clean'));
    const align=check(panel,'时间戳对齐 · 秒级同步',ui.completed.has('align'));
    dedup.disabled=align.disabled=ui.done||ui.locked;
    el(panel,'small','按设备和记录编号去重，只用同一设备的有效温度补缺。视频帧在下一步提取特征。');
    const columns=['采样时间','来源','观测值'];
    const out=el(panel,'div',undefined,'obs-clean-rows');
    const samples=table(out,columns,[]).tBodies[0];
    const archive=el(panel,'section',undefined,'obs-exceptions');
    el(archive,'h3','异常数据表');
    const rejected=table(archive,['原始采样时间','来源','异常观测'],[]).tBodies[0];
    let candidates=[],sequence=0,flight;

    function fill(row,sample){
      row.replaceChildren();
      el(row,'td',sample.time);el(row,'td',model.stationById[sample.station].place);
      el(row,'td',sample.field+' · '+model.readingText(sample));
      row.dataset.time=sample.time;
    }
    function explain(row,entry){
      row.className='obs-invalid';
      row.cells[0].textContent=entry.original.time;
      const action=entry.accepted?'已补为 '+model.readingText(entry.accepted):'已保留首条记录';
      el(row.cells[2],'small',entry.reason+' · '+action);
    }
    function updateTimes(){
      for(const row of samples.rows){
        row.cells[0].textContent=align.checked?row.dataset.time.slice(0,8):row.dataset.time;
        row.classList.toggle('obs-valid',align.checked&&ui.completed.has('clean'));
      }
    }
    function status(){
      ui.say(!ui.completed.has('clean')?'核对原始记录的温度、批次与采样时刻。':
        '异常原始记录已移入异常数据表。'+(align.checked?'有效观测已按秒对齐。':''));
    }
    function draw(cleaned){
      samples.replaceChildren();rejected.replaceChildren();archive.hidden=!cleaned;candidates=[];
      for(const entry of model.sampleReview){
        const sample=cleaned?entry.accepted:entry.original;
        if(sample){
          const row=el(samples,'tr');fill(row,sample);
          if(!cleaned&&entry.reason)candidates.push({row,entry});
        }
        if(cleaned&&entry.reason){
          const row=el(rejected,'tr');fill(row,entry.original);explain(row,entry);
        }
      }
      updateTimes();status();
    }
    async function transfer(run){
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const scroll={block:'nearest',behavior:reduced?'instant':'smooth'};
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,reduced?0:ms));
      const active=()=>sequence===run&&panel.isConnected;
      for(const {row} of candidates)row.classList.add('obs-invalid');
      ui.say('已标出 '+candidates.length+' 条异常记录，正在逐条移入异常数据表。');
      for(const {row,entry} of candidates){
        row.scrollIntoView(scroll);
        await wait(1200);
        if(!active())return;
        archive.hidden=false;
        archive.scrollIntoView(scroll);
        await wait(650);
        if(!active())return;

        // Keep the source slot until the original row has landed in the lower table.
        const from=row.getBoundingClientRect(),slot=row.cloneNode(true);
        slot.style.visibility='hidden';row.replaceWith(slot);rejected.append(row);
        const to=row.getBoundingClientRect();
        if(!reduced){
          flight=row.animate([
            {transform:'translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px)'},
            {transform:'translate(0,0)'}
          ],{duration:1450,easing:'cubic-bezier(.42,0,.22,1)'});
          await flight.finished.catch(()=>{});
          if(!active())return;
          flight=null;
        }
        explain(row,entry);
        if(entry.accepted){
          fill(slot,entry.accepted);slot.className='';slot.style.visibility='';
          updateTimes();
        }else slot.remove();
      }
      ui.record('clean');updateTimes();status();
    }
    dedup.onchange=()=>{
      const run=++sequence;
      flight?.cancel();flight=null;
      if(dedup.checked)void transfer(run);
      else{ui.record('clean',{selected:false});draw(false);}
    };
    align.onchange=()=>{
      ui.record('align',{selected:align.checked});updateTimes();
      if(!dedup.checked||ui.completed.has('clean'))status();
    };
    draw(dedup.checked);
  }
  function fusion(ui){
    const model=ui.model,work=el(ui.main,'div',undefined,'fusion-work');
    const ready=()=>ui.done||ui.completed.has('packages');
    const intake=el(work,'section'),head=el(intake,'div',undefined,'fusion-heading');
    el(head,'h3','汇入数据来源');
    const count=el(head,'span');
    const imports=new Map();
    for(const source of model.fusionSources){
      const row=el(intake,'div',undefined,'fusion-source'),label=el(row,'div');
      el(label,'strong',source.name);el(label,'small',source.origin+' · '+source.summary);
      const add=button(row,'汇入',()=>{
        ui.logFusion(source.id);updateIntake();drawHistory();
        ui.say('已汇入'+source.name+'。');
        ([...imports.values()].find(b=>!b.disabled)||merge).focus();
      });
      add.setAttribute('aria-label','汇入'+source.name);
      imports.set(source.id,add);
    }
    const merge=button(intake,'按地点和时间融合',()=>{
      ui.logFusion('packages');updateIntake();drawHistory();showRecords();
      resultsTitle.focus();ui.say('融合完成，可以按地点和采样时刻追溯记录。');
    });
    merge.className='fusion-merge';
    const history=el(work,'details',undefined,'fusion-history');
    history.open=!ready();
    el(history,'summary','本步操作日记');
    const historyList=el(history,'ol');
    function drawHistory(){
      const journal=ui.fusionJournal();
      history.hidden=!journal.length;
      historyList.replaceChildren();
      for(const entry of journal){
        const source=model.fusionSources.find(s=>s.id===entry.action);
        const li=el(historyList,'li');
        const stamp=el(li,'time',new Date(entry.at).toLocaleTimeString('zh-CN',{hour12:false}));
        stamp.dateTime=new Date(entry.at).toISOString();stamp.title=new Date(entry.at).toLocaleString('zh-CN');
        li.append(source?'汇入'+source.name:entry.action==='refresh'?'随重新接入更新融合记录':'按地点和采样时刻完成融合');
        if(entry.action==='refresh')li.append('（接入时间 '+entry.batchTime+'）');
      }
    }
    function updateIntake(){
      const journal=ui.fusionJournal();
      let added=0;
      for(const [id,b] of imports){
        const present=ready()||journal.some(entry=>entry.action===id);
        if(present)added++;
        b.textContent=present?'已汇入':'汇入';b.disabled=present||ui.locked;
      }
      count.textContent=added+' / '+imports.size;
      merge.disabled=ready()||ui.locked||added!==imports.size;
      intake.hidden=ready();
    }
    let resultsTitle;
    function showRecords(){
      const records=model.fusionRecords(),panel=el(work,'section',undefined,'fusion-results');
      const heading=el(panel,'div',undefined,'fusion-heading');
      resultsTitle=el(heading,'h3','融合记录');resultsTitle.tabIndex=-1;
      el(heading,'span',stations.length+' 处地点 · '+records.length+' 条记录');
      const selectors=el(panel,'div',undefined,'fusion-filters');
      const place=appendChoice(selectors,'观测地点',stations.map(s=>[s.id,s.place]));
      const time=appendChoice(selectors,'采样时刻',model.windows.map(t=>[t,t]));
      place.value=ui.focusedStation()||camera.id;time.value=model.windows[0];
      const card=el(panel,'dl',undefined,'fusion-card');
      el(panel,'h3','来源日记');
      const diary=el(panel,'ol',undefined,'fusion-diary');
      function display(){
        const r=records.find(r=>r.station===place.value&&r.time===time.value);
        card.replaceChildren();diary.replaceChildren();
        function field(label,value){
          el(card,'dt',label);el(card,'dd',value);
        }
        field('设备',r.device);field('安装位置',r.room);field('坐标 XYZ',model.positionText(r));
        for(const row of r.observations)field(row.field,model.readingText(row));
        if(r.vehicle){field('识别车牌',r.vehicle.plate);field('实时车速',r.vehicle.speed+' km/h');}
        else if(model.stationById[r.station].kind==='camera')field('视频分析','此机位仅接入视频帧');
        if(r.ground!==undefined){field('岸面刻度',r.ground+' cm');field('积水深度',r.depth+' cm');}
        for(const entry of model.sourceDiary(r)){
          const item=el(diary,'li');
          el(item,'small','第 '+entry.step+' 步');
          el(item,'strong',entry.title);el(item,'p',entry.detail);
        }
      }
      place.onchange=()=>{display();ui.focusStation(place.value,'locate');};
      time.onchange=display;
      ui.pick(id=>{
        if(id.startsWith('sensor-')&&model.stationById[id.slice(7)]){place.value=id.slice(7);display();}
      });
      display();
      history.open=false;work.append(history);
    }
    updateIntake();drawHistory();
    if(ready())showRecords();
  }
  function fire(ui){
    const {model,main}=ui;
    const inspect=button(main,'疑似出现火情，请查看详情',()=>{
      inspect.disabled=true;
      ui.focusStation(fireSite.id,'locate');
      const pending=['region','window','trace'].filter(id=>!ui.completed.has(id));
      pending.forEach((id,i)=>ui.record(id,{persist:i===pending.length-1}));
      sync();
      heading.focus({preventScroll:true});
    });
    inspect.className='fire-action';
    const detail=el(main,'section',undefined,'fire-detail');
    detail.hidden=true;
    const heading=el(detail,'h3',fireSite.place+' · 最近 5 分钟');
    heading.tabIndex=-1;
    el(detail,'small',fireSite.device+' · '+fireSite.room+' · 每分钟采样一次');
    const t=table(detail,['采样时刻','温度','烟雾指数'],model.fireReadings.map(r=>[r.time,r.temperature+' ℃',r.smokeIndex]));
    for(const row of Array.from(t.tBodies[0].rows).slice(-2))row.classList.add('fire-trigger');
    el(detail,'p','烟雾指数为 0–100 的仿真相对值。最近一次温度超过 60 ℃，同一设备检出烟雾，触发疑似火情。');
    const send=button(detail,'联系消防并发送详情',()=>{
      if(send.disabled)return;
      send.disabled=true;ui.dispatchFire();sync();
      ui.map.scrollIntoView({block:'nearest'});
    });
    send.className='fire-action';
    const status=el(ui.map,'output',undefined,'fire-dispatch-status');
    status.setAttribute('aria-live','polite');
    el(detail,'small','模拟调度 · 发送楼栋位置、设备编号和五条观测记录。');
    function sync(){
      if(!main.isConnected)return;
      const start=ui.dispatchTime();
      const reviewed=ui.completed.has('trace')||Boolean(start)||ui.done;
      inspect.hidden=reviewed;
      inspect.disabled=reviewed||ui.locked;
      detail.hidden=!reviewed;
      send.disabled=Boolean(start)||ui.locked;
      if(!start){
        ui.showFirePhase(reviewed?'detail':'alert');
        status.hidden=true;
        return;
      }
      const state=model.fireResponse(Date.now()-start);
      ui.showFirePhase(state.id);
      status.hidden=!state.label;status.textContent=state.label;
      if(state.id==='finished'){
        if(!ui.completed.has('alarm'))ui.record('alarm');
      }else setTimeout(sync,state.remaining+1);
    }
    sync();
    const startedAt=ui.dispatchTime();
    if(ui.completed.has('trace')&&(!startedAt||model.fireResponse(Date.now()-startedAt).id!=='finished')){
      ui.focusStation(fireSite.id,'locate');
    }
    if(!inspect.disabled){
      inspect.hidden=true;
      setTimeout(()=>{if(main.isConnected&&!inspect.disabled)inspect.hidden=false;},500);
    }
  }
  function traffic(ui){
    const {model,main}=ui;
    const folder='assets/monitoring/';
    const inspect=button(main,'公园东南路口出现交通拥堵，查看详情',()=>{
      ui.saveTrafficCase({stage:'detail'});
      ui.focusStation(camera.id,'locate');
      sync();review.focus({preventScroll:true});
    });
    inspect.className='fire-action';
    const detail=el(main,'section',undefined,'traffic-detail');
    el(detail,'h3',camera.place+' · '+camera.device);
    const review=button(detail,'调取摄像头近5分钟画面',()=>{
      ui.saveTrafficCase({stage:'replay'});
      sync();
      video.focus({preventScroll:true});
      video.play().catch(()=>{});
    });
    review.className='stream-preview';
    const footage=el(detail,'section');
    el(footage,'small',model.atMinute(-3)+' — '+model.atMinute(2)+' · 近五分钟事故片段（仿真回放）');
    const video=el(footage,'video',undefined,'stream-footage');
    video.controls=true;video.muted=true;video.playsInline=true;
    video.setAttribute('aria-label','红色直行车闯红灯，与侧向驶入的蓝色转弯车碰撞');
    const evidence=el(footage,'section');
    el(evidence,'h3','事故车辆抓拍');
    const photos=el(evidence,'div',undefined,'collision-photos');
    for(const car of model.collisionVehicles){
      const card=el(photos,'figure'),img=el(card,'img');
      img.src=folder+car.photo;img.alt=car.maneuver+'的事故前监控抓拍';
      const caption=el(card,'figcaption');
      el(caption,'strong',car.plate);
      el(caption,'span',car.maneuver+' · 平均 '+car.meanSpeed.toFixed(1)+' km/h');
    }
    el(evidence,'small','单车均速按碰撞前 4 秒的轨迹计算。');
    const speeds=model.speedWindows().map(r=>r.speed);
    el(evidence,'p','路口最近三个时间窗为 '+speeds.join('、')+' km/h，平均 '+model.judge('C',speeds).value+' km/h，低于教学拥堵阈值 30 km/h。');
    const send=button(evidence,'联系交警并发送详情',()=>{
      if(send.disabled)return;
      ui.saveTrafficCase({stage:'evidence',dispatchedAt:Date.now()});
      sync();ui.map.scrollIntoView({block:'nearest'});
    });
    send.className='fire-action';
    const status=el(ui.map,'output',undefined,'fire-dispatch-status');
    status.setAttribute('aria-live','polite');
    function revealEvidence(){
      if(!main.isConnected||ui.trafficCase()?.stage!=='replay')return;
      ui.saveTrafficCase({stage:'evidence'});sync();
    }
    video.ontimeupdate=()=>{if(video.currentTime>=5)revealEvidence();};
    video.onended=revealEvidence;
    video.onerror=()=>{
      if(!main.isConnected)return;
      ui.say('视频加载失败。已展示事故抓拍：红色直行车越过红灯停止线，与侧向转弯的蓝车碰撞。');
      revealEvidence();
    };
    let timer;
    function sync(){
      if(!main.isConnected)return;
      clearTimeout(timer);
      const incident=ui.trafficCase();
      inspect.hidden=Boolean(incident);
      inspect.disabled=Boolean(incident)||ui.locked||ui.done;
      detail.hidden=!incident;
      footage.hidden=!incident||incident.stage==='detail';
      review.hidden=!footage.hidden;
      evidence.hidden=incident?.stage!=='evidence';
      if(!footage.hidden&&!ui.completed.has('windows'))ui.record('windows');
      if(!evidence.hidden&&!ui.completed.has('average'))ui.record('average');
      if(!footage.hidden&&!video.hasAttribute('src'))video.src=folder+'junction-east-collision.mp4';
      const state=incident?.dispatchedAt?model.trafficResponse(Date.now()-incident.dispatchedAt):null;
      ui.showTrafficPhase(state?.id||(incident?'detail':'alert'));
      status.hidden=!state?.label;status.textContent=state?.label||'';
      send.disabled=Boolean(state)||ui.locked||ui.done;
      if(state?.id==='finished'){
        if(!ui.completed.has('congestion'))ui.record('congestion');
      }else if(state)timer=setTimeout(sync,state.remaining+1);
    }
    sync();
    if(ui.trafficCase()&&!ui.done)ui.focusStation(camera.id,'locate');
  }
  function gaugeChart(parent,model){
    function svg(tag,attrs,text){
      const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
      if(text!==undefined)node.textContent=text;
      return node;
    }
    const readings=model.floodReadings;
    const chart=svg('svg',{viewBox:'0 0 384 208',class:'gauge-chart',role:'img'});
    chart.setAttribute('aria-label','河道西岸水位曲线，岸面刻度 '+model.bankGround+' 厘米。'+
      readings.map(r=>r.time+'，'+r.level+' 厘米').join('。'));
    parent.append(chart);
    const x=i=>43+77*i,y=value=>155-(value-90)*2.8;
    chart.append(svg('text',{x:8,y:18},'水位（cm）'));
    for(const level of [90,100,110,120,130]){
      const baseline=level===model.bankGround;
      chart.append(svg('line',{x1:40,x2:360,y1:y(level),y2:y(level),class:baseline?'gauge-threshold':'gauge-grid'}),
        svg('text',{x:32,y:y(level)+4,'text-anchor':'end'},level));
    }
    chart.append(svg('text',{x:358,y:y(model.bankGround)-6,'text-anchor':'end',class:'gauge-threshold-label'},'岸面 100 cm'));
    chart.append(svg('polyline',{points:readings.map((r,i)=>x(i)+','+y(r.level)).join(' '),class:'gauge-trend'}));
    readings.forEach((r,i)=>{
      chart.append(svg('circle',{cx:x(i),cy:y(r.level),r:4,class:'gauge-point'}),
        svg('text',{x:x(i),y:y(r.level)-9,'text-anchor':'middle',class:'gauge-value'},r.level),
        svg('text',{x:x(i),y:178,'text-anchor':'middle'},r.time.slice(0,5)));
    });
    chart.append(svg('text',{x:195,y:199,'text-anchor':'middle'},'时间（每 10 分钟）'));
  }
  function flood(ui){
    const inspect=button(ui.main,'河道西岸水位异常，查看详情',()=>{
      ui.record('gauge');ui.focusStation(bank.id,'locate');sync();heading.focus({preventScroll:true});
    });
    inspect.className='fire-action';
    const detail=el(ui.main,'section',undefined,'flood-detail');
    const heading=el(detail,'h3',bank.place+' · 水位过程线');heading.tabIndex=-1;
    el(detail,'small',bank.device+' · '+bank.room);
    gaugeChart(detail,ui.model);
    const send=button(detail,'通知道路部门应急响应',()=>{
      if(send.disabled)return;
      ui.dispatchFlood();sync();ui.map.scrollIntoView({block:'nearest'});
    });
    send.className='fire-action';
    const status=el(ui.map,'output',undefined,'fire-dispatch-status');
    status.setAttribute('aria-live','polite');
    function sync(){
      if(!ui.main.isConnected)return;
      const start=ui.floodDispatchTime();
      const reviewed=ui.completed.has('gauge')||Boolean(start);
      inspect.hidden=reviewed;detail.hidden=!reviewed;
      const state=start?ui.model.floodResponse(Date.now()-start):null;
      ui.showFloodPhase(state?.id||(reviewed?'detail':'alert'));
      send.disabled=Boolean(start)||ui.locked||ui.done;
      status.hidden=!state?.label;status.textContent=state?.label||'';
      if(start&&!ui.completed.has('dispatch'))ui.record('dispatch');
      if(state?.id==='finished'){
        if(!ui.completed.has('cordon'))ui.record('cordon');
      }else if(state)setTimeout(sync,state.remaining+1);
    }
    sync();
    if(ui.completed.has('gauge')&&!ui.done)ui.focusStation(bank.id,'locate');
  }
  const operations=[inspectLocations,bindDevices,stream,cleaning,video,fusion,fire,traffic,flood];
  function open(number,kit){
    const main=el(kit.body,'section',undefined,'obs-work');
    const msg=el(main,'p','','obs-status');msg.setAttribute('role','status');
    const ui={...kit,number,main,say:text=>{msg.textContent=text;}};
    if(number===11&&!(kit.locked&&kit.completed.has('A')))inspectLocations(ui);
    else if(number===12)bindDevices(ui);
    else if(number===13)stream(ui);
    else if(number===14)cleaning(ui);
    else if(number===15)video(ui);
    else if(number===16)fusion(ui);
    else if(number===17&&((!kit.locked&&!kit.done)||kit.dispatchTime()))fire(ui);
    else if(number===18&&((!kit.locked&&!kit.done)||kit.trafficCase()))traffic(ui);
    else if(number===19&&!ui.model.legacyFlood)flood(ui);
    else if(kit.done||kit.locked){
      el(main,'strong',number===11?'原设备部署记录':ui.model.steps[number-11][2]);
      table(main,['观测项','操作记录'],ui.model.evidence(number,[...kit.completed]));
    }else operations[number-11](ui);
    main.append(msg);
  }
  return {requirements,open};
})();

;
// fieldwork.js
'use strict';

globalThis.cityFieldwork={
  requirements:{...surveyWork.requirements,...monitoringWork.requirements},
};

// The browser previews the same rubric the server applies to committed records.
// Steps 1 and 3 keep their existing multi-select and paired datum questions.
globalThis.cityAssessment = (() => {
  const bank = {};
  function question(step, id, points, phase, title, prompt, choices, correct, explanation) {
    const options=choices.map((text,i)=>['ABCD'[i],text]);
    bank[step]={step,id,points,phase,title,prompt,options,correct,explanation};
  }
  question(2,'terrain',1,'brief','沿河步道的低点',
    '组长问：“先帮我找找，哪段步道可能先积水。柜子里有三张图，想比较地面高低，你会先翻哪张？”',
    ['CAD 总平面图，比较建筑的占地面积','交通网络图，比较道路节点的度数','数字高程模型，比较沿线地面高程','交通网络图，比较各段道路的限速'],'C',
    '数字高程模型（DEM）记录地表高程。沿步道取样能找出低点，判断是否积水还需核对水位基准、排水和连通条件。');
  question(4,'pole',2,'brief','杆高差了十厘米',
    '组长问：“流动站天线高程已经算好。杆子实际高 2.00 m，手簿却填成 1.90 m。杆子竖直，其他条件不变，解算出的地面高程会怎样？”',
    ['偏低 0.10 m','偏高 0.10 m','仅平面坐标偏移 0.10 m','固定解会自动消除杆高误差'],'B',
    '地面高程要从天线参考点高程中减去杆高。少减了 0.10 m，地面就会被抬高 0.10 m。固定解也无法纠正输入错误。');
  question(5,'gsd',1,'launch','桥面细节能看清吗',
    '同一台相机垂直摄影，地面平坦。若相对航高从 100 m 降至 80 m，原来 5 cm/像素的地面采样距离（GSD）约变成多少？',
    ['6.25 cm/像素','5 cm/像素','3.2 cm/像素','4 cm/像素'],'D',
    '同一焦距和像元尺寸下，GSD 与相对航高成正比。5 × 80 ÷ 100 = 4 cm/像素。分辨率提高，但单幅覆盖范围也变小了。');
  question(6,'occlusion',1,'review','蓝框盖住了，岸脚就拍到了吗',
    '航片图幅覆盖了整段河岸，但相邻影像里同一段岸脚都被树冠挡住。要补出这段岸脚的三维形状，哪组影像最有用？',
    ['从岸脚可见的不同机位补拍有重叠的倾斜影像','原机位重复拍摄，增大数码变焦','只提高同一张航片的锐度','重复导入遮挡区的垂直影像，增加相片数量'],'A',
    '图幅覆盖表示拍到了这片区域。三维重建还要求同一点在不同视角下可见并能匹配，遮挡需要通过改变视线解决。');
  question(7,'gcp',2,'brief','三个点该怎么连',
    '组长问：“两座桥的栏杆几乎一样。给点云找控制点时，怎样才能把模型稳稳地放回街区？”',
    ['把三个点都放在同一段笔直栏杆上','把独立检查点也用来拟合，使误差更小','匹配分散、不共线的同名实测点，保留独立检查点','按两个图层的点号顺序直接配对'],'C',
    '同名点指向同一个实物位置。分散的约束能稳定确定空间变换，独立检查点则用来发现错配和残余误差。');
  question(8,'surface',1,'brief','桥面为什么透光',
    '组长问：“点云里的点都有颜色，但从桥面点的缝隙仍能看到河水。哪项操作能先让这些点形成连续表面？”',
    ['将点云整体平移到河面上','按几何邻接关系构建三角网','为每个点增加一个建筑编号','只给点云叠加更高清的照片'],'B',
    '三角网用面片表达几何表面，纹理映射再将照片贴到面片上。外观修复不能代替几何精度检查。');
  question(9,'residual',2,'brief','检查点偏了多远',
    '组长递来一组试算读数。同一检查点的模型坐标减去实测坐标，ΔX 为 3 cm，ΔY 为 −4 cm，ΔH 为 12 cm。这个点的平面位置误差是多少？',
    ['5 cm','7 cm','12 cm','13 cm'],'A',
    '平面误差取两个水平分量的平方和再开方，√(3² + 4²) = 5 cm。12 cm 是高程差，13 cm 则是三维距离。');
  question(10,'identity',1,'brief','桥改名以后',
    '组长问：“临江桥明年可能换名字，也可能重铺桥面。要让历次巡检记录还能找到同一座桥，用什么做关联键最稳妥？”',
    ['桥的当前名称','桥面纹理文件名','每次重建后网格的排列序号','建档时分配并持续维护的唯一对象编号'],'D',
    '单体化让桥梁能被独立选取。稳定的对象编号可以跨名称和模型版本关联属性、观测与维修记录。');
  question(11,'inventory',1,'review','同一栋楼的两台探测器',
    '同一楼层有两台同型号探测器，采样字段也相同。要让值班员从告警追到具体设备，台账中应保留哪组信息？',
    ['型号、出厂批次、报警颜色','设备唯一编号、安装位置、测量量及单位','楼层编号、当前温度、上传频率','设备照片、信号强度、今日最大值'],'B',
    '型号和某次读数都可能相同。唯一编号用于追踪设备，安装位置用于现场核查，测量量和单位说明读数含义。');
  question(12,'association',2,'review','摄像头拍的是哪条路',
    '摄像头装在楼外，离楼墙只有 2 m，镜头却对准路口。要把车速归入正确的道路对象，应先核对什么？',
    ['镜头视场、监测方向与道路对象的空间关系','摄像头到最近建筑中心的直线距离','台账中位置最靠前的道路编号','与其他摄像头相近的采样频率'],'A',
    '安装点描述设备在哪里，观测对象描述它在监测什么。结合视场与路段方向确认后，才能用设备和路段的编号建立关联。');
  question(13,'eventTime',1,'review','晚到的观测',
    '一条水位记录在 08:00:00 采集，网络延迟让它到 08:00:09 才入库。摄像头与水位计时钟已同步，回看同一时刻的现场应怎样配对？',
    ['按入库时间找 08:00:09 的画面','把两个时间取平均再配对','按采集时间找 08:00:00 的画面，另存到达时间','只要两个数据包相邻到达就配对'],'C',
    '采集时刻描述事件发生的时间。到达时刻可用于估计链路延迟，直接用它配对会把迟到的数据放错时间窗。');
  question(14,'cleaning',3,'review','交班前复核清洗记录',
    '温度通道用 999 ℃ 表示缺测，同时出现一对设备编号、帧号和采样时刻完全相同的视频记录。按本次实验的清洗规则，哪份日志可以签字？',
    ['把 999 ℃ 改成 0 ℃，两帧都保留','删除该秒内所有设备的温度和视频记录','用另一栋楼的温度替换 999 ℃，视频按秒只留一帧','标记缺测，用同设备前次有效值补算并留痕，重复帧只计一次'],'D',
    '异常占位值要与真实的零度区分开。补算值需要保留来源。同一时刻可能有多个有效视频帧，去重还要核对来源和帧号。');
  question(15,'tracking',1,'brief','一辆车经过十二帧',
    '组长问：“同一辆车连续出现在 12 帧里。我想知道有多少辆车通过停止线，你会怎么数？”',
    ['累计每一帧的检测框数','跨帧关联成轨迹，按指定方向的过线事件去重计数','只数最后一帧还在画面里的车','相同颜色的检测框只算一辆车'],'B',
    '目标检测给出单帧位置，跟踪把不同帧中的同一目标连起来。按轨迹和方向统计过线事件能避免把驻留车辆反复计数。');
  question(16,'fusion',2,'review','合并后凭什么相信这条记录',
    '融合表中两台设备的采样秒数完全相同，位置却分属两个路口。为了让结果可追溯，应该怎样组织记录？',
    ['仅按采样秒数连接，产生所有组合','按生成文件的顺序逐行拼接','先核对空间对象与采样窗口，再保留来源设备和原记录编号','先对两个路口求平均，再把结果填回每个路口'],'C',
    '相同的采样时刻不代表同一地点。先确认对象，再做时间对齐，保留来源编号，值班员才能查回具体证据。');
  question(17,'fireEvidence',1,'review','能把两处报警拼起来吗',
    '复盘另一组模拟读数。五分钟内甲楼探测器测到 70 ℃ 但未检出烟雾，乙楼探测器检出烟雾但只有 25 ℃。按站内“同一探测器高温且有烟”规则，能确认哪栋楼满足条件？',
    ['两栋都未同时满足，应分别保留异常并核查','甲楼满足，可用乙楼的烟雾补齐','乙楼满足，可用甲楼的高温补齐','同一时间窗足以认定两栋都满足'],'A',
    '联合条件必须在规定的观测对象和时间范围内成立。跨楼拼接会产生误报。这里检验的是课程仿真规则。');
  question(18,'trafficGap',2,'review','少了一条车速记录',
    '三个时段的样本车速依次为 40、25、15 km/h。若最后一条丢失，按本实验“仅对有效样本求算术平均，低于 30 km/h 判为拥堵”的规则，复算后该怎么记录？',
    ['平均 21.7 km/h，判为拥堵','平均 26.7 km/h，结论不变','平均 32.5 km/h，足以认定拥堵已消除','平均 32.5 km/h，未触发阈值，注明缺测可能改变判断'],'D',
    '仅剩两个有效样本，(40 + 25) ÷ 2 = 32.5。原三条均值约 26.7，丢失低速样本会改变判定，不能据此断定现场已恢复。');
  question(19,'bankDepth',2,'review','怎么回答步道上的居民',
    '西岸水尺读数 130 cm，该处岸面在同一零点上方 100 cm。假定水已漫上步道且水面连通，按本次演练积水深度超过 10 cm 为重度，应该报什么？',
    ['水深 130 cm，重度','水深 30 cm，重度','水深 10 cm，轻度','河水上涨了 35 cm，因此积水深 35 cm'],'B',
    '先把水位和岸面换到同一基准，130 − 100 = 30 cm。水位涨幅与路面积水深度是两个量，这一处的结果也不能代表整条步道。');
  const expectedSeconds=[90,90,150,240,100,180,150,90,120,180,210,120,90,240,120,120,150,150,150,600];
  const actions=[
    '划定测区','查阅三份资料','统一三图基准','布点与 RTK 量测','设置航线并采集',
    '核查覆盖并完成补拍','匹配控制点并平差','建网、贴图与修模','量测三个检查点并生成报告','完成楼栋和桥梁建档',
    '定位并登记五台设备','核对设备与观测对象','接通观测数据流','清洗与时间对齐各 6 分，共',
    '复核视频特征','按对象和时间融合数据','核查报警、处置并回看记录','核对三窗车速并处置','复核水位并完成警戒和告知'
  ];
  function read(values, through=19) {
    const valid={};
    for (const q of Object.values(bank)) {
      const answer=values?.[q.step];
      if (q.step<=through && q.options.some(([id])=>id===answer)) valid[q.step]=answer;
    }
    return valid;
  }
  function mark(n,selected) {
    const q=bank[n];
    if (!q) return null;
    const get=key=>q.options.find(([id])=>key===id)?.[1];
    if (!get(selected)) return null;
    const score=selected===q.correct?q.points:0;
    const practice=cityScenarios.weights[n-1]-q.points;
    return {id:q.id,title:q.title,selected,choice:get(selected),correct:q.correct,answer:get(q.correct),
      theory:score,theoryMax:q.points,practice,score:practice+score,
      scoringModel:actions[n-1]+' '+practice+' 分。「'+q.title+'」首次答对得 '+q.points+' 分，答错得 0 分。'};
  }
  function reportParts(value) {
    return cityReportData.sections.map(({key,title},i)=>{
      const text=(value?.[key]||[]).map(block=>block.text || '').join('').replace(/\s/g,'');
      const chars=Array.from(text).length;
      return {section:title,chars,score:chars?[3,4,3][i]:0};
    });
  }
  function preview(draft) {
    // Missing items on already-committed steps predate the new assessment.
    const rows=cityExperiment.steps.map(({number:n,title},i)=>{
      const max=cityScenarios.weights[i];
      let grade=mark(n,draft.knowledge?.[n]);
      if(n===1 && draft.purposeAnswer?.length)grade=cityExperiment.purposeQuiz.grade(draft.purposeAnswer,true);
      if(n===3 && draft.referenceAnswers?.plane)grade=cityExperiment.referenceQuiz.grade(draft.referenceAnswers,true);
      const report=n===20?reportParts(draft.writtenReport).reduce((a,p)=>a+p.score,0):0;
      const points=grade?.score??(n===20?report:max);
      return {number:n,title,points,max,theory:grade?.theory??0,practice:points-(grade?.theory??0)-report,report,
        questions:grade?(n===3?2:1):0};
    });
    const sum=k=>rows.reduce((a,row)=>a+row[k],0);
    return {rows,score:sum('points'),theory:sum('theory'),practice:sum('practice'),report:sum('report'),questions:sum('questions')};
  }
  return {bank,read,mark,reportParts,preview,expectedSeconds};
})();

;
// scripts/ilab-core.js
'use strict';

function createIlabCore({ createHash, randomUUID }) {
  const { modules, steps, times, result, importedMaterials, surveyPointsInBounds, surveyRows, surveyLimit, normalizeFlightSettings, coverageCasesForBounds, alignmentControls, controlsCanLocate } = globalThis.cityExperiment;
  const { requirements } = globalThis.cityFieldwork;
  const curriculumVersion = 'v2.5';
  const priorReportRubric = [['perturb','案例与缺测条件',2],['rerun','记录前后输出',2],['report','数据与规则分析',3],['report','可复现的复验记录',3]];

  class LabError extends Error {
    constructor(message, status = 400, code = null) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  function createClient({ base, appid, secret, fetch: send = fetch }) {
    const sign = value => createHash('md5').update(value + appid + secret, 'utf8').digest('hex').toUpperCase();

    async function request(path, fields, options = {}) {
      const url = new URL('/open/api/v2/' + path, base);
      url.search = new URLSearchParams(fields);
      let response;
      try {
        response = await send(url, { method: 'GET', ...options, redirect: 'manual', signal: AbortSignal.timeout(12000) });
      } catch (error) {
        if (error.name === 'TimeoutError') throw new LabError('连接实验空间超时，请从课程页面重新进入。', 504);
        throw new LabError('暂时无法连接实验空间，请稍后重试。', 502);
      }
      if (response.status >= 300 && response.status < 400) {
        throw new LabError('实验空间接口返回重定向（HTTP ' + response.status + '），请联系课程管理员。', 502);
      }
      const object = await response.json().catch(() => null);
      if (!response.ok || !object || typeof object !== 'object') {
        throw new LabError('实验空间没有返回有效的接口响应。', 502);
      }
      if (path === 'data_get' && Array.isArray(object.data) && (object.code == null || object.code === 0)) return object;
      if (object.code !== 0) {
        const code = Number.isInteger(object.code) ? object.code : null;
        if (path === 'token') {
          const messages = { 1: '换票参数不完整。', 2: '课程签名校验失败，请联系课程管理员核对正式平台配置。', 3: '入场票据已过期，请从实验空间重新进入。', 4: '入场票据无效，请从实验空间重新进入。' };
          if (messages[code]) throw new LabError(messages[code], [3, 4].includes(code) ? 401 : 502, code);
        }
        if (path === 'data_upload') {
          const messages={
            2:'回传凭证已过期，请重新从实验空间进入。',3:'实验编号与登录凭证不匹配。',4:'登录账号与实验空间凭证不匹配。',
            5:'回传凭证无效，请从实验空间重新进入。',6:'实验空间未通过成绩字段或 AI 过程数据校验。',
            8:'请核对实验时间及是否已有同一记录。',11:'请核对步骤字段、得分和计时。',14:'实验步骤数量不足。',
            15:'该实验编号已有回传记录，正在核对。',17:'实验空间暂未开放本课程的回传接口。',18:'令牌已达调用上限，请从实验空间重新进入。'
          };
          if(messages[code])throw new LabError('实验空间返回码 '+code+'。'+messages[code],502,code);
        }
        throw new LabError('实验空间接口未成功' + (code === null ? '。' : '，返回码 ' + code + '。'), 502, code);
      }
      if(path==='data_get')throw new LabError('实验空间没有返回可核对的成绩列表。',502);
      if(['data_upload','attachment_upload'].includes(path) &&
          !(typeof object.id==='string' && object.id.trim() || Number.isSafeInteger(object.id) && object.id>0)){
        throw new LabError('实验空间未返回有效回执，请重试以核对结果。',502);
      }
      return object;
    }

    function credentials(object, exchange) {
      if (typeof object.access_token !== 'string' || !object.access_token ||
          !Number.isSafeInteger(object.expires_time) ||
          (exchange && (typeof object.un !== 'string' || !object.un))) {
        throw new LabError('实验空间未返回完整的身份凭证。', 502);
      }
      if (exchange) object.dis = typeof object.dis === 'string' ? object.dis.trim() : '';
      return object;
    }

    return {
      appid,
      async exchange(ticket) {
        return credentials(await request('token', { ticket, appid, signature: sign(ticket) }), true);
      },
      async refresh(original) {
        return credentials(await request('token/refresh', { access_token: original, appid, signature: sign(original) }), false);
      },
      upload(token, payload) {
        return request('data_upload', { access_token: token }, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
      },
      query(token, originId) {
        return request('data_get', { access_token: token, appid, signature: sign(token), originId });
      },
      attach(token, originId, filename, bytes) {
        return request('attachment_upload', { access_token: token, appid, originId, filename, title: '虚拟仿真实验报告' }, {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes,
        });
      },
    };
  }

  function createAttempt() {
    return {
      curriculumVersion,
      originId: 'sim_' + randomUUID().replaceAll('-', ''),
      createdAt: Date.now(),
      draft: { stepVersion: 2, answers: [], choices: {}, active: {}, minute: 0, tasks: {}, bounds: null, pendingBounds: null, purposes: [], surveyPoints: [] },
      records: [],
      submission: null,
      report: null,
    };
  }

  function currentAttempt(attempts) {
    const prior=attempts.at(-1);
    if (prior?.curriculumVersion !== curriculumVersion) {
      const next=createAttempt();
      if(prior?.curriculumVersion==='v2.2'&&!prior.submission){
        const old=cityExperiment.migrateProgress(prior.draft);
        next.draft=old.answers.length>=10?cityExperiment.resetStepProgress(old,11):{...old};
        next.records=prior.records.slice(0,next.draft.answers.length);
      }
      if(['v2.3','v2.4'].includes(prior?.curriculumVersion)){
        const ordered=cityExperiment.reorderObservations(cityExperiment.migrateProgress(prior.draft));
        next.createdAt=prior.createdAt;
        next.draft=cityExperiment.resumeStationProgress(structuredClone(ordered));
        next.records=prior.records.slice(0,next.draft.answers.length);
        if(prior.curriculumVersion==='v2.3'&&next.records.length>=15)[next.records[13],next.records[14]]=[next.records[14],next.records[13]];
      }
      attempts.push(next);
    }
    const attempt = attempts.at(-1);
    if (attempt.draft.stepVersion !== 2) {
      attempt.draft = globalThis.cityExperiment.migrateProgress(attempt.draft);
      attempt.records = [...attempt.records.slice(0,10), ...attempt.records.slice(11)];
    }
    return attempt;
  }

  function checkedBounds(value) {
    if (value == null) return null;
    if (!globalThis.citySurveyMap.valid(value)) throw new LabError('测区边界无效，请在航拍底图上重新圈定。');
    const { minX, maxX, minZ, maxZ } = value;
    return { minX, maxX, minZ, maxZ };
  }

  function saveProgress(attempt, entry = {}, now = Date.now()) {
    const { draft, action, resetStep } = globalThis.cityExperiment.migrateProgressEntry(entry);
    if (attempt.submission) throw new LabError('提交已登记，实验记录已冻结。', 409);
    if (resetStep !== undefined) {
      let next;
      try { next = globalThis.cityExperiment.resetStepProgress(attempt.draft, resetStep); }
      catch (error) { throw new LabError(error.message); }
      attempt.draft = next;
      attempt.records = attempt.records.slice(0, resetStep - 1);
      return;
    }
    if (!draft || !Array.isArray(draft.answers) || draft.answers.length > steps.length ||
        !draft.answers.every((answer, i) => steps[i].options.some(([id]) => id === answer))) {
      throw new LabError('实验步骤数据不正确。');
    }
    const report=draft.report && cityScenarios.validateReport(draft.report) ? {
      id:draft.report.id, missing:draft.report.missing, before:draft.report.before, after:draft.report.after, analysis:draft.report.analysis.trim(),
    } : null;
    const previous = attempt.draft.answers;
    const answers = [...draft.answers];
    const minute = Number.isInteger(draft.minute) && draft.minute >= 0 && draft.minute < times.length ? draft.minute : 0;
    // Older records used the selected preset without storing its coordinates.
    const oldBounds = checkedBounds(attempt.draft.bounds ?? globalThis.citySurveyMap.presets[previous[0]]);
    const bounds = checkedBounds(draft.bounds === undefined ? oldBounds : draft.bounds);
    const pendingBounds = checkedBounds(draft.pendingBounds);
    const selectedPurposes = draft.purposes ?? attempt.draft.purposes;
    const selectedIds = globalThis.cityExperiment.purposes
      .filter(([id]) => Array.isArray(selectedPurposes) && selectedPurposes.includes(id))
      .map(([id]) => id);
    const purposeQuiz=cityExperiment.purposeQuiz;
    const savedPurpose=purposeQuiz.read(attempt.draft.purposeAnswer);
    const purposeAnswer=savedPurpose.length?savedPurpose:previous[0]?[]
      :purposeQuiz.read(draft.purposeAnswer ?? (action?.step===1 ? selectedIds : []));
    const purposes=purposeAnswer.length?purposeQuiz.applied(purposeAnswer):selectedIds;
    if (action?.step === 1 && (!purposes.length || (!previous[0] && !purposeAnswer.length))) {
      throw new LabError('请至少勾选一个系统用途。');
    }
    const geometryChanged = JSON.stringify(bounds) !== JSON.stringify(oldBounds);
    if ((geometryChanged && action?.step !== 1) || (answers.length && !bounds)) {
      throw new LabError('请在第一步圈定测区并应用范围。');
    }
    const appliedBefore = normalizeFlightSettings(attempt.draft.appliedFlightSettings);
    const flightDraft = normalizeFlightSettings(draft.flightSettings ?? attempt.draft.flightSettings ?? appliedBefore);
    const flightChanged = action?.step === 5 && Object.keys(appliedBefore).some(id => flightDraft[id] !== appliedBefore[id]);
    const changed = action && action.step <= previous.length &&
      (answers[action.step - 1] !== previous[action.step - 1] || geometryChanged || flightChanged);
    const lastAccessible = changed ? action.step : Math.min(answers.length + 1, steps.length);
    // Only the next unlocked step may contribute a new answer. Ignore any
    // scores, future answers or replacements supplied by the client.
    const knowledge=cityAssessment.read(attempt.draft.knowledge,lastAccessible);
    const current=previous.length+1;
    if (current<=lastAccessible && cityAssessment.bank[current] && !knowledge[current]) {
      const selected=cityAssessment.read(draft.knowledge,current)[current];
      if (selected) knowledge[current]=selected;
    }
    // Preserve the first recorded choice for each question. Committed legacy
    // steps have no quiz and keep their original scoring model.
    const quiz=cityExperiment.referenceQuiz;
    const referenceAnswers=lastAccessible>=3 && previous.length>=2
      ? quiz.read(previous[2]?undefined:draft.referenceAnswers,attempt.draft.referenceAnswers)
      : {};
    let writtenReport;
    if(lastAccessible===20 && (draft.writtenReport ?? attempt.draft.writtenReport)){
      try { writtenReport=cityReportData.read(draft.writtenReport ?? attempt.draft.writtenReport); }
      catch(error){ throw new LabError(error.message); }
    }
    // A queued save from the former retest page can still carry its original evidence.
    const reportMarks = draft.tasks?.[20];
    const priorReport = report && Array.isArray(reportMarks) && ['perturb','rerun','report'].every(id=>reportMarks.includes(id));
    if (action?.step===20 && !priorReport) checkReport(writtenReport);
    const surveyPoints = lastAccessible >= 4 ? surveyPointsInBounds(draft.surveyPoints ?? attempt.draft.surveyPoints, bounds) : [];
    if (action?.step === 4 && answers[3] === 'field' && surveyPoints.length !== surveyLimit * 2) {
      throw new LabError('请先布设 3 个控制点和 3 个检查点。');
    }
    if (action?.step === 4 && answers[3] === 'field' &&
        surveyPoints.some(point=>typeof point.rtk==='boolean') && !surveyPoints.every(point=>point.rtk)) {
      throw new LabError('请先完成一个点位的 RTK 实操，并接收外业组的其余点位记录。');
    }
    if (action?.step === 7 && answers[6] === 'anchored' &&
        !controlsCanLocate(alignmentControls(surveyPoints,bounds,answers[3]),bounds)) {
      throw new LabError('控制点缺失或过于接近同一直线，请重新布设。');
    }
    const choices = {}, tasks = {}, active = {};
    for (const step of steps) {
      if (step.number > lastAccessible) break;
      const value = draft.choices?.[step.number];
      if (step.options.some(([id]) => id === value)) choices[step.number] = value;
      const marks = draft.tasks?.[step.number];
      const legacyCoverage = step.number === 6 && ['bank','corner'].includes(answers[5]);
      const legacyInventory=step.number===11 && previous.length>=11 && action?.step!==11 && Array.isArray(marks) && ['A','B','C'].every(id=>marks.includes(id)) && !marks.some(id=>cityInspection.criteria.includes(id));
      const legacyFlood=step.number===19&&previous.length>=19&&attempt.records[18]?.tasks?.includes('unknown');
      const expected = step.number===20 && priorReport ? ['perturb','rerun','report'] : legacyFlood ? ['match','level','unknown'] : legacyInventory ? ['A','B','C'] : step.number === 6
        ? (legacyCoverage ? ['supplement'] : coverageCasesForBounds(bounds))
        : step.number === 7 && ['control','position'].includes(answers[6]) ? ['matching']
        : (requirements[step.number] || []).map(([id]) => id);
      const completed = step.number===20 && !priorReport && writtenReport && action?.step===20 ? ['written'] : step.number === 2 ? importedMaterials(marks, previous[1])
        : step.number===11 && Array.isArray(marks) ? [...new Set(marks)].filter(id=>expected.includes(id) && (!id.startsWith('logged-')||marks.includes(id.replace('logged-','found-'))))
        : Array.isArray(marks) ? expected.filter(id => marks.includes(id)) : [];
      if (step.number === action?.step && completed.length !== expected.length) {
        throw new LabError('请先完成第 ' + step.number + ' 步的训练任务。');
      }
      if (completed.length) tasks[step.number] = completed;
    }
    // An older student may already have completed video before reaching cleaning.
    // Preserve those saved operations until the new step 15 becomes available.
    if(lastAccessible===14 && attempt.draft.tasks?.[15] && !changed){
      tasks[15]=attempt.draft.tasks[15];
    }
    for (const module of modules) {
      const value = draft.active?.[module.id];
      if (Number.isInteger(value) && value >= module.start && value <= Math.min(module.end, lastAccessible)) {
        active[module.id] = value;
      }
    }
    if (action) {
      const index = action.step - 1;
      if (!Number.isInteger(action.step) || index < 0 || index > previous.length || !answers[index] ||
          answers.slice(0, index).some((answer, i) => answer !== previous[i]) ||
          (changed && answers.length !== action.step) ||
          (!changed && answers.length !== Math.max(previous.length, action.step)) ||
          answers.slice(index + 1).some((answer, i) => answer !== previous[index + 1 + i])) {
        throw new LabError('请按实验步骤依次操作。');
      }
      const old = attempt.records[index];
      if (!old && cityAssessment.bank[action.step] && !knowledge[action.step]) {
        throw new LabError('请先提交第 '+action.step+' 步的知识题。');
      }
      if (action.step===3 && !old && !quiz.grade(referenceAnswers,false).complete) {
        throw new LabError('请先回答平面坐标框架和高程框架两道题。');
      }
      const bound = old?.endTime ?? attempt.records[index - 1]?.endTime ?? attempt.createdAt;
      // Retain the actual end of queued work within the server-observed window.
      const ended=Number.isSafeInteger(action.endedAt) && action.endedAt>bound && action.endedAt<=now
        ? action.endedAt : now;
      const started=Number.isSafeInteger(action.startedAt) && action.startedAt<ended
        ? Math.max(bound,action.startedAt) : bound;
      const elapsed = Math.max(1, Math.floor((ended - started) / 1000));
      attempt.records.length = answers.length;
      attempt.records[index] = {
        ...(action.step===20 && priorReport ? {report} : {}),
        ...(action.step===1 && purposeAnswer.length ? {purposeAnswer:[...purposeAnswer]} : {}),
        ...(action.step===3 && referenceAnswers.plane ? {referenceAnswers:{...referenceAnswers}} : {}),
        ...(knowledge[action.step]?{knowledgeAnswer:knowledge[action.step]}:{}),
        startTime: old?.startTime ?? started, endTime: ended, minute, tasks: tasks[action.step] || [],
        timeUsed: (old?.timeUsed ?? 0) + elapsed, repeatCount: (old?.repeatCount ?? 0) + 1,
      };
    } else if (previous.length !== answers.length || answers.some((answer, index) => answer !== previous[index])) {
      throw new LabError('步骤变更需要对应的操作记录。');
    }
    const streamTime=lastAccessible>=13&&cityScenarios.validTime(draft.streamTime)?draft.streamTime:undefined;
    const streamPose=lastAccessible>=13&&cityExperiment.streamPose(draft.streamPose);
    const fusionPose=lastAccessible>=16&&cityExperiment.streamPose(draft.fusionPose);
    const fusionJournal=lastAccessible>=16?cityScenarios.normalizeFusionJournal(draft.fusionJournal):[];
    const trafficCase=lastAccessible>=18&&cityScenarios.normalizeTrafficCase(draft.trafficCase);
    const trafficDraft=lastAccessible>=18&&cityScenarios.forStartTime(streamTime).trafficDraft(draft.trafficDraft);
    attempt.draft = { stepVersion: 2, answers, choices, active, minute, tasks, bounds, pendingBounds, purposes, surveyPoints,
      knowledge,
      ...(purposeAnswer.length?{purposeAnswer}:{}),
      ...(referenceAnswers.plane?{referenceAnswers}:{}),
      ...(streamTime?{streamTime}:{}),
      ...(streamPose?{streamPose}:{}),
      ...(fusionPose?{fusionPose}:{}),...(fusionJournal.length?{fusionJournal}:{}),
      ...(lastAccessible>=17&&cityScenarios.validDispatch(draft.fireDispatchAt)?{fireDispatchAt:draft.fireDispatchAt}:{}),
      ...(lastAccessible>=19&&cityScenarios.validDispatch(draft.floodDispatchAt)?{floodDispatchAt:draft.floodDispatchAt}:{}),
      ...(trafficDraft?{trafficDraft}:{}),...(trafficCase?{trafficCase}:{}),
      ...(writtenReport?{writtenReport}:{}),
      ...(lastAccessible>=20&&report?{report}:{}),
      ...(lastAccessible>=20&&cityScenarios.replay(draft.retest?.id,draft.retest?.missing)?{retest:{id:draft.retest.id,missing:draft.retest.missing}}:{}),
      ...(lastAccessible >= 10 ? {objectAssets:globalThis.cityRegistry.normalize(draft.objectAssets ?? attempt.draft.objectAssets,bounds)} : {}),
      ...(lastAccessible >= 5 ? {flightSettings:flightDraft} : {}),
      ...(answers[4] ? {appliedFlightSettings:action?.step === 5 ? flightDraft : appliedBefore} : {}),
    };
  }

  function checkReport(report) {
    const missing=cityAssessment.reportParts(report).find(part=>!part.chars);
    if(missing)throw new LabError('请先填写报告中的“'+missing.section.slice(2)+'”，或先保存草稿。');
  }

  function buildResult(attempt, username, appid, title = '数字孪生城市多源数据融合与智能态势感知虚拟仿真实验') {
    const { draft, records } = attempt;
    const observations=cityScenarios.forAttempt(draft);
    if (draft.answers.length !== steps.length || records.length !== steps.length || steps.some((_, index) => !records[index])) {
      throw new LabError('请完成全部 ' + steps.length + ' 步后再提交。');
    }
    if(typeof title!=='string' || !title.trim() || title.length>100) throw new LabError('实验名称须为 1 至 100 个字符。');
    if (!records[19].report) checkReport(draft.writtenReport);
    const scoredSteps = steps.map(({ number, title, options }, index) => {
      const answer = draft.answers[index];
      const { minute, tasks, report, purposeAnswer, referenceAnswers, knowledgeAnswer,
        startTime:measuredStart, endTime:measuredEnd, repeatCount } = records[index];
      if(![measuredStart,measuredEnd].every(t=>Number.isSafeInteger(t)&&String(t).length===13) ||
          measuredStart>measuredEnd || !Number.isSafeInteger(repeatCount) || repeatCount<1){
        throw new LabError('第 '+number+' 步的时间或操作记录异常，请核对。');
      }
      // The platform expects a nonzero whole-second interval. For a quick
      // confirmation use the last second, bounded by login and submission.
      const timeUsed=Math.max(1,Math.floor((measuredEnd-measuredStart)/1000));
      const startTime=Math.min(measuredStart,Math.max(attempt.createdAt ?? measuredStart,measuredEnd-1000));
      const endTime=startTime+timeUsed*1000;
      if(endTime>Date.now())throw new LabError('操作时间尚不足一秒，请稍后再提交。');
      const quiz=number===1 && purposeAnswer ? cityExperiment.purposeQuiz.grade(purposeAnswer,true)
        :number===3 && referenceAnswers ? cityExperiment.referenceQuiz.grade(referenceAnswers,true)
        :cityAssessment.mark(number,knowledgeAnswer);
      const evidence = result(number, draft.answers.slice(0, number), minute, draft.surveyPoints);
      const maxScore = cityScenarios.weights[index];
      const rubric=number===20 && tasks.includes('rerun') ? priorReportRubric : observations.rubric[number];
      const parts=number===20 && draft.writtenReport && !report ? cityAssessment.reportParts(draft.writtenReport) : null;
      const score=parts ? parts.reduce((sum,p)=>sum+p.score,0) :
        quiz?.score ?? (rubric?rubric.reduce((sum,[id,,points])=>sum+(tasks.includes(id)?points:0),0):maxScore);
      const evaluation=parts?'报告正文已填写 '+parts.filter(part=>part.chars).length+' / 3 节'
        :quiz?'知识判断 '+quiz.theory+' / '+(maxScore-quiz.practice)+' 分，实操 '+quiz.practice+' 分'+
          (quiz.theory+quiz.practice<maxScore?'，建议复习'+(quiz.title||title):'，回答正确'):'已完成';
      return {
        seq:number,title,startTime,endTime,timeUsed,repeatCount,expectTime:cityAssessment.expectedSeconds[index],maxScore,score,evaluation,
        remarks:modules.find(m=>number>=m.start && number<=m.end).name,
        scoringModel:parts?'按报告正文完整性计分，实验原理 3 分、实验步骤 4 分、实验心得 3 分。空白章节不得分。'
          :quiz?.scoringModel ?? (rubric?rubric.map(([,label,points])=>label+' '+points+' 分').join('、'):'完成该步训练任务并应用参数计 ' + maxScore + ' 分'),
        ext_data: { choice: options.find(([id]) => id === answer)[1], window: times[minute],
          ...(quiz?{[number===1?'purposeQuiz':number===3?'referenceQuiz':'knowledgeQuiz']:quiz}:{}),
          ...(parts?{reportSections:parts}:{}),
          tasks, evidence, ...(number === 4 && answer === 'field' ? { surveyMeasurements: surveyRows(draft.surveyPoints ?? []) } : {}),
          ...(number === 5 && draft.appliedFlightSettings ? { flightSettings:draft.appliedFlightSettings } : {}),
          ...(number>=11&&number<=19 ? {observations:observations.evidence(number,tasks)}:{}),
          ...(number===13&&draft.streamTime?{streamTime:draft.streamTime}:{}),
          ...(number===20 && report ? {report:{...observations.replay(report.id,report.missing),...report}}:{}),
          ...(number===16 ? {datasets:observations.packages(),fusion:observations.fusionResult(draft.fusionJournal)}:{}),
          ...(number===19&&draft.floodDispatchAt?{floodDispatchAt:draft.floodDispatchAt,readings:observations.floodReadings}:{}),
          ...(number===18&&draft.trafficCase?.dispatchedAt?{trafficCase:draft.trafficCase,collisionVehicles:observations.collisionVehicles}:{}),
          ...(number===17&&draft.fireDispatchAt?{fireDispatchAt:draft.fireDispatchAt,fireReadings:observations.fireReadings}:{}),
          ...(number === 10 ? {objectAssets:draft.objectAssets||[]} : {}),
          ...(number === 1 ? { bounds: draft.bounds ?? globalThis.citySurveyMap.presets[answer], purposes: draft.purposes || [] } : {}) },
      };
    });
    const knowledgeScore=scoredSteps.reduce((sum,{ext_data:e})=>sum+((e.knowledgeQuiz||e.purposeQuiz||e.referenceQuiz)?.theory??0),0);
    const score=scoredSteps.reduce((sum, step) => sum + step.score, 0);
    const reportScore=scoredSteps.at(-1).score;
    const startTime=Math.min(...scoredSteps.map(step=>step.startTime));
    const endTime=Math.max(...scoredSteps.map(step=>step.endTime));
    const timeUsed=Math.max(1,Math.floor((endTime-startTime)/1000));
    return {
      username, title, status:1, score,
      startTime, endTime, timeUsed, appid, originId: attempt.originId, steps: scoredSteps,
      ext_data:{knowledgeScore,practiceScore:score-reportScore-knowledgeScore,reportScore},
      ai_data: { ai_call_count: 0, ai_models_used: [], ai_usage_scenarios: [] },
    };
  }

  function summary(attempt) {
    const { draft, originId, submission, report } = attempt;
    return {
      draft, originId, curriculumVersion: attempt.curriculumVersion, revision: attempt.revision || 0,
      submission: submission ? { status: submission.status, receipt: submission.receipt, score:submission.payload?.score } : null,
      report: report ? { receipt: report.receipt } : null,
    };
  }

  function productionClient(secret) {
    if (!secret?.trim()) throw new LabError('课程服务缺少 ILAB_SECRET，请联系课程管理员。', 503);
    return createClient({ base: 'https://www.ilab-x.com', appid: '110582', secret:secret.trim() });
  }

  function progressOperation(attempt, data) {
    if (typeof data?.operationId !== 'string' || !/^[a-f0-9-]{36}$/.test(data.operationId)) {
      throw new LabError('缺少有效的保存操作编号。');
    }
    if (data.operationId === attempt.lastOperation) return false;
    if (data?.revision !== (attempt.revision || 0)) throw new LabError('另一页面已保存进度，请刷新后继续。', 409);
    saveProgress(attempt, data);
    attempt.revision = (attempt.revision || 0) + 1;
    attempt.lastOperation = data.operationId;
    return true;
  }

  function courseOperations(client, title, persist) {
    async function refresh(student) {
      const credentials = student.credentials;
      if (credentials.count >= 2) throw new LabError('凭证已过期，请从实验空间重新进入。', 401);
      let response;
      try { response = await client.refresh(credentials.original); }
      catch (error) {
        if ([3, 4, 5].includes(error.code)) throw new LabError('凭证已过期，请从实验空间重新进入。', 401, error.code);
        throw error;
      }
      credentials.current = response.access_token;
      credentials.expiresAt = response.expires_time;
      credentials.count++;
      await persist();
    }

    async function withToken(student, expiryCode, invoke) {
      const credentials = student.credentials;
      let renewed = false;
      if (credentials.expiresAt <= Date.now()) {
        await refresh(student);
        renewed = true;
      }
      try { return await invoke(credentials.current); }
      catch (error) {
        if (renewed || error.code !== expiryCode) throw error;
        await refresh(student);
        return invoke(credentials.current);
      }
    }

    function lookup(student, attempt) {
      return withToken(student, 3, async token => {
        const { data } = await client.query(token, attempt.originId);
        return data.find(row => row.originId === attempt.originId && row.username === student.username) || null;
      });
    }

    async function markSubmitted(attempt, receipt) {
      attempt.submission.status = 'complete';
      attempt.submission.receipt = receipt || attempt.originId;
      await persist();
    }

    async function reconcile(student, attempt) {
      const existing = await lookup(student, attempt);
      if (!existing || Number(existing.status) !== 1) return false;
      if (Number(existing.score) !== attempt.submission.payload.score ||
          existing.steps?.length !== attempt.submission.payload.steps.length) {
        throw new LabError('实验空间已有同编号记录，内容与本站提交不符，请核对。', 409);
      }
      await markSubmitted(attempt, existing.id);
      return true;
    }

    async function submit(student, attempt, revision) {
      if (attempt.submission?.status === 'complete') return;
      if (!attempt.submission) {
        if(revision!=null && revision!==String(attempt.revision||0)){
          throw new LabError('成绩核对后记录已变更，请刷新并重新核对。',409);
        }
        attempt.submission = { status: 'ready', payload: buildResult(attempt, student.username, client.appid, title) };
        await persist();
      }
      if (attempt.submission.status === 'sending' && await reconcile(student, attempt)) return;
      attempt.submission.status = 'sending';
      await persist();
      try {
        const reply = await withToken(student, 2, token => client.upload(token, attempt.submission.payload));
        await markSubmitted(attempt, reply.id);
      } catch (error) {
        if (error.code === 15 || error.code === 8) {
          if (await reconcile(student, attempt)) return;
        } else if (error.code != null) {
          attempt.submission.status = 'ready';
          await persist();
        }
        throw error;
      }
    }

    async function uploadReport(student, attempt, filename, readPdf) {
      if (attempt.submission?.status !== 'complete') throw new LabError('请先回传成绩，再上传实验报告。', 409);
      if (attempt.report) return;
      if (!filename || filename.length > 150 || /[\\/\u0000-\u001f]/.test(filename) || !/\.pdf$/i.test(filename)) {
        throw new LabError('请选择 PDF 实验报告。');
      }
      const bytes = await readPdf();
      if (bytes.length>5*1024*1024 || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new LabError('请选择不超过 5 MiB 的 PDF 实验报告。');
      try {
        const uploaded = await withToken(student, 3, token => client.attach(token, attempt.originId, filename, bytes));
        attempt.report = { receipt: uploaded.id || attempt.originId };
      } catch (error) {
        if (error.code !== 6 || !(await lookup(student, attempt))?.attachment) throw error;
        attempt.report = { receipt: attempt.originId };
      }
      await persist();
    }

    return { lookup, submit, uploadReport };
  }
  return { curriculumVersion, LabError, createClient, productionClient, createAttempt, currentAttempt, saveProgress, buildResult, summary, progressOperation, courseOperations };
}

if (typeof module !== 'undefined') module.exports = createIlabCore;

;
// cloudflare/worker.mjs
// The build prepends the shared course scripts and createIlabCore to this module.
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const { curriculumVersion, LabError, productionClient, createAttempt, currentAttempt, summary, progressOperation, courseOperations } =
  createIlabCore({ createHash, randomUUID });
const responseHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const sessionSeconds = 7 * 24 * 3600;
const operations = new Set(['session', 'progress', 'submit', 'report', 'result', 'restart']);
const json = (value, status = 200) => Response.json(value, { status, headers: responseHeaders });
const message = (text, status) => new Response(text, { status, headers: { ...responseHeaders, 'Content-Type': 'text/plain; charset=utf-8' } });
const digest = token => createHash('sha256').update(token).digest('hex');

async function enter(db, client, ticket) {
  const auth = await client.exchange(ticket);
  const key = client.appid + ':' + auth.un;
  const credentials = JSON.stringify({dis: auth.dis, original: auth.access_token, current: auth.access_token, expiresAt: auth.expires_time, count: 0});
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO ilab_students(student_key,username,credentials,attempt) VALUES(?,?,?,?)
      ON CONFLICT(student_key) DO UPDATE SET credentials=CASE
        WHEN json_extract(ilab_students.credentials,'$.original') = json_extract(excluded.credentials,'$.original')
        THEN json_set(ilab_students.credentials,'$.dis',json_extract(excluded.credentials,'$.dis'))
        ELSE excluded.credentials END`)
      .bind(key, auth.un, credentials, JSON.stringify(createAttempt())),
    db.prepare('DELETE FROM ilab_sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO ilab_sessions(digest,student_key,expires_at) VALUES(?,?,?)')
      .bind(digest(token), key, now + sessionSeconds * 1000),
  ]);
  return new Response(null, { status: 303, headers: { ...responseHeaders, Location: '/?entry=ilab',
    'Set-Cookie': 'city_ilab=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + sessionSeconds } });
}

async function readBody(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) throw new LabError('请求内容超过大小限制。', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new LabError('请求内容为空。');
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new LabError('请求内容超过大小限制。', 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function handleApi(request, url, op, db, client, title) {
  if (!operations.has(op)) throw new LabError('找不到实验接口。', 404);
  const read = op === 'result' || op === 'session';
  if (request.method !== (read ? 'GET' : 'POST')) throw new LabError('请求方式不受支持。', 405);
  if (!read && request.headers.get('Origin') !== url.origin) throw new LabError('请求来源不正确。', 403);
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)city_ilab=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && await db.prepare(`SELECT s.student_key,s.attempt,json_extract(s.credentials,'$.dis') AS dis FROM ilab_sessions c
    JOIN ilab_students s USING(student_key) WHERE c.digest=? AND c.expires_at>?`).bind(digest(token), Date.now()).first();
  if (!session) {
    if (op === 'session') return json({connected:false, attempt:null});
    throw new LabError('请从实验空间重新进入。', 401);
  }

  const previous = JSON.parse(session.attempt);
  if (op === 'session' && previous.curriculumVersion === curriculumVersion && previous.draft.stepVersion === 2) {
    return json({ connected:true, dis:session.dis || '', attempt:summary(previous) });
  }

  // Each request can reach a different isolate. Fence writes and upstream submissions by student.
  const key = session.student_key;
  const lease = randomUUID();
  const leaseMs = 120000;
  const now = Date.now();
  const row = await db.prepare(`UPDATE ilab_students SET lease=?,lease_until=? WHERE student_key=?
    AND lease_until<=? RETURNING username,credentials,attempt`).bind(lease, now + leaseMs, key, now).first();
  if (!row) throw new LabError('实验记录正在保存，请稍后重试。', 409);
  let attempt = JSON.parse(row.attempt);
  const student = {username:row.username, credentials:JSON.parse(row.credentials)};
  let credentialSnapshot = row.credentials;
  async function persist(archive) {
    const statements = [];
    if (archive) {
      statements.push(db.prepare(`INSERT OR IGNORE INTO ilab_history(origin_id,student_key,attempt)
        SELECT ?,student_key,? FROM ilab_students WHERE student_key=? AND lease=?`)
        .bind(archive.originId, JSON.stringify(archive), key, lease));
    }
    // A fresh login can rotate the credentials while an existing request is awaiting iLab.
    const next = JSON.stringify(student.credentials);
    statements.push(db.prepare(`UPDATE ilab_students SET attempt=?,lease_until=?,
      credentials=CASE WHEN credentials=? THEN ? ELSE credentials END WHERE student_key=? AND lease=?`)
      .bind(JSON.stringify(attempt), Date.now() + leaseMs, credentialSnapshot, next, key, lease));
    const changes = await db.batch(statements);
    if (!changes.at(-1).meta.changes) throw new LabError('实验记录已更新，请刷新。', 409);
    credentialSnapshot = next;
  }
  try {
    const prior = attempt;
    const priorVersion = prior.draft.stepVersion;
    attempt = currentAttempt([prior]);
    if (attempt !== prior || priorVersion !== attempt.draft.stepVersion) await persist(attempt !== prior ? prior : null);
    if (op === 'session') return json({connected:true, dis:session.dis || '', attempt:summary(attempt)});
    if (url.searchParams.get('originId') !== attempt.originId) throw new LabError('实验记录已变更，请刷新。', 409);
    const service = courseOperations(client, title, persist);
    switch (op) {
      case 'progress': {
        const bytes = await readBody(request, globalThis.cityReportData.requestLimit);
        let data;
        try { data = JSON.parse(new TextDecoder().decode(bytes)); }
        catch { throw new LabError('请求格式不正确。'); }
        if (progressOperation(attempt, data)) await persist();
        break;
      }
      case 'submit': await service.submit(student,attempt,url.searchParams.get('revision')); break;
      case 'report':
        await service.uploadReport(student, attempt, url.searchParams.get('filename'), () => readBody(request, 5 * 1024 * 1024));
        break;
      case 'result': {
        const found = await service.lookup(student, attempt);
        return json({found:Boolean(found), status:found?.status, score:found?.score, steps:found?.steps?.length,
          attachment:Boolean(found?.attachment), originId:attempt.originId});
      }
      case 'restart': {
        if (attempt.submission && attempt.submission.status !== 'complete') throw new LabError('请先确认成绩回传结果。', 409);
        const old = attempt;
        attempt = createAttempt();
        await persist(old);
        break;
      }
    }
    return json({attempt:summary(attempt)});
  } catch (error) {
    // A lost acknowledgement can leave a frozen submission awaiting reconciliation.
    if(error instanceof LabError && attempt.submission && ['submit','report'].includes(op) &&
        url.searchParams.get('originId')===attempt.originId){
      return json({error:error.message,code:error.code,attempt:summary(attempt)},error.status);
    }
    throw error;
  } finally {
    await db.prepare('UPDATE ilab_students SET lease=NULL,lease_until=0 WHERE student_key=? AND lease=?').bind(key, lease).run();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.toLowerCase().startsWith('/_worker.js')) return message('找不到资源。', 404);
    const entry = (url.pathname === '/entry' || url.pathname === '/') && url.searchParams.has('ticket');
    const api = url.pathname.startsWith('/api/');
    try {
      if (url.pathname === '/entry' && !entry) {
        return new Response(null, {status:302, headers:{ ...responseHeaders, Location:'/' + url.search }});
      }
      if (!entry && !api) return await env.ASSETS.fetch(request);
      if (!env.DB) throw new LabError('课程数据库尚未绑定，请联系课程管理员。', 503);
      const client = productionClient(env.ILAB_SECRET);
      if (entry) {
        if (request.method !== 'GET') throw new LabError('入口仅支持 GET。', 405);
        const tickets = url.searchParams.getAll('ticket');
        if (tickets.length !== 1 || !tickets[0] || tickets[0].length > 4096) throw new LabError('请从实验空间点击“我要做实验”进入。');
        return await enter(env.DB, client, tickets[0]);
      }
      return await handleApi(request, url, url.pathname.replace(/^\/api\/ilab\//, ''), env.DB, client, env.ILAB_TITLE);
    } catch (error) {
      const known = error instanceof LabError;
      const status = known ? error.status : 500;
      const text = known ? error.message : '实验服务暂时不可用，请联系课程管理员检查数据库和服务配置。';
      return api ? json({error:text, code:known ? error.code : null}, status) : message(text, status);
    }
  },
};
