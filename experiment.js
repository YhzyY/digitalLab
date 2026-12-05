'use strict';

globalThis.cityExperiment = (() => {
  const purposes = [
    ['traffic', '交通运行监测'],
    ['water', '河流水位与积水监测'],
    ['facilities', '城市空间与设施管理'],
  ];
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
  const referenceInputs = [
    ['plane', '平面坐标框架：CGCS2000（2000国家大地坐标系）'],
    ['height', '高程框架：1985国家高程基准'],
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
      accepted.push({kind,x,z});
      counts[kind]++;
    }
    return accepted;
  }
  function surveyRows(points) {
    const counts = { control: 0, check: 0 };
    const datumOffset=bankCrest-citySurveyMap.bankProfile(4)[4][1];
    return points.map(({kind,x,z}) => {
      const {surface,elevation}=citySurveyMap.surveySurface(x,z);
      return {kind,x,z,name:surveyKinds[kind]+ ++counts[kind],X:x,Y:-z,H:elevation+datumOffset,surface,elevation};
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
    ['布设控制点与检查点', '安排测量点位', '在街区图上布设 3 个控制点和 3 个检查点，再派出外业人员获取真实三维空间坐标数据。', [['field', '外业测量 3 个控制点和 3 个检查点'], ['spread', '两端布控并留出独立检查点'], ['cluster', '集中布控并留出远端检查点']]],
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
      active: Object.fromEntries(Object.entries(draft.active || {}).filter(([, step]) => step < number)),
    };
    const module = modules.find(item => number >= item.start && number <= item.end);
    next.active[module.id] = number;
    if (number === 1) {
      next.bounds = null;
      next.pendingBounds = null;
      next.purposes = [];
    }
    if (number <= 4) next.surveyPoints = [];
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

  return { migrateProgress, reorderObservations, resumeStationProgress, migrateProgressEntry, resetStepProgress, streamPose, modules, steps, times, purposes, materials, importedMaterials, referenceInputs, referenceTasks, alignLakeReference, surveyKinds, surveyLimit, surveyPointsInBounds, surveyRows, flightParameters, normalizeFlightSettings, planSurveyFlight, coverageSites, coverageCasesForBounds, alignmentControls, controlsCanLocate, qualityChecks, checkpointLimits, result, visual, previewVisual };
})();
