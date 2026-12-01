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
