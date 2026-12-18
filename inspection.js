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
    if (!box || ![box.x,box.y,box.w,box.h].every(Number.isFinite) ||
        box.x<0 || box.y<0 || box.w<=0 || box.h<=0 || box.x+box.w>100 || box.y+box.h>100) return false;
    const [x,y,w,h]=station.hotspot;
    const overlapW=Math.max(0,Math.min(x+w,box.x+box.w)-Math.max(x,box.x));
    const overlapH=Math.max(0,Math.min(y+h,box.y+box.h)-Math.max(y,box.y));
    const area=overlapW*overlapH;
    return area>=w*h*.5&&area>=box.w*box.h*.28;
  }
  function readBoxes(boxes,previous){
    const valid={};
    for(const station of stations){
      const box=previous?.[station.id]??boxes?.[station.id];
      if(!matchesSelection(station,box))continue;
      const {x,y,w,h}=box;
      valid[station.id]={x,y,w,h};
    }
    return valid;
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
  function grade(marks){
    const ids=rows(marks).map(station=>station.id);
    return {ids,score:ids.length,scoringModel:'在现场照片中准确框出设备，每台 1 分。同一设备只计一次，共 5 分。'};
  }
  return {stations,criteria,viewBounds,markers,rows,matchesSelection,readBoxes,grade};
})();
