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
  // A single stopped-queue snapshot, separate from the three earlier speed windows.
  const stoppedLanes=[
    [1,1.325,['K528','S936','P167','Q803','B562','T428']],
    [1,3.975,['E973','R519','L392','H678','V259','C847']],
    [-1,-1.325,['U526','K913','M365','F108','D769','W402']],
  ].map(([direction,offset,plates])=>({direction,offset,vehicles:plates.map(code=>({plate:'鄂A·'+code,speed:0}))}));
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
    fusionSources,normalizeFusionJournal,fusionRecords,sourceDiary,positionText,fusionResult,fireReadings,firePhases,fireResponse,validDispatch,trafficResponse,trafficPhases,stoppedLanes,collisionVehicles,normalizeTrafficCase};
})();
