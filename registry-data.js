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
  // A second building cannot stand in for the bridge, or vice versa.
  const complete=assets=>['building','bridge'].every(kind=>assets.some(asset=>asset.kind===kind));
  return {objects,normalize,complete,usages,speeds};
})();
