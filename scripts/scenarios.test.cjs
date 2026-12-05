'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../scripts/ilab.cjs');

test('the traffic report recalculates the valid observations in the three selected windows',()=>{
  const model=globalThis.cityScenarios;
  assert.ok(model);
  const run=model.replay('C','speed2');
  assert.equal(run.before,'拥堵');
  assert.equal(run.after,'畅通');
  assert.equal(run.beforeValue,26.6);
  assert.equal(run.afterValue,32.5);
  assert.equal(model.replay('C','speed0').after,'拥堵');
});

test('a missing fire or depth observation yields unknown and leaves the original case intact',()=>{
  const model=globalThis.cityScenarios;
  assert.ok(model);
  for(const [id,missing,before] of [['A','temperature','火警候选'],['A','smoke','火警候选'],['B','depth','重度积水']]){
    const run=model.replay(id,missing);
    assert.equal(run.before,before);
    assert.equal(run.after,'未知');
  }
});

test('rules clean duplicate batches and time offsets before packaging the three business inputs',()=>{
  const model=globalThis.cityScenarios;
  assert.equal(model.clean(false,false).filter(row=>row.field==='视频帧'&&row.station==='junction-east'&&row.value==='F01').length,2);
  assert.equal(model.clean(false,false).find(row=>row.field==='温度'&&row.station==='residence-north'&&row.time.startsWith('08:01')).value,999);
  const cleaned=model.clean(true,true);
  assert.equal(cleaned.length,21);
  assert.ok(cleaned.every(r=>r.field!=='车速'));
  assert.deepEqual(new Set(cleaned.map(r=>r.station)),new Set(cityInspection.stations.map(s=>s.id)));
  assert.equal(cleaned.find(row=>row.field==='温度'&&row.station==='residence-north'&&row.time.startsWith('08:01')).value,25);
  assert.deepEqual([...new Set(cleaned.map(row=>row.time))],['08:00:00','08:01:00','08:02:00']);
  assert.deepEqual(model.packages().C.windows.map(row=>row.speed),[40,25,15]);
});

test('the exception table retains the rejected readings and only the duplicate copy of a frame',()=>{
  const model=cityScenarios.forStartTime('23:59:47');
  const exceptions=model.sampleReview.filter(entry=>entry.reason);
  assert.equal(exceptions.length,2);
  const [temperature,duplicate]=exceptions;
  assert.equal(temperature.original.value,999);
  assert.equal(temperature.original.time,'00:00:47.815');
  assert.equal(temperature.accepted.value,25);
  assert.equal(duplicate.accepted,null);
  const copies=model.sampleReview.filter(entry=>entry.original.id===duplicate.original.id);
  assert.ok(copies[0].accepted);
  assert.deepEqual(copies[0].original,copies[1].original);
  assert.deepEqual(model.clean(true,false),model.sampleReview.map(entry=>entry.accepted).filter(Boolean));
});

test('fusion joins all five stations by aligned time and keeps original readings, fill source and frame evidence',()=>{
  const model=cityScenarios.forStartTime('23:59:47'),records=model.fusionRecords();
  assert.equal(records.length,15);
  assert.equal(new Set(records.map(r=>r.station+' '+r.time)).size,15);
  assert.equal(records.flatMap(r=>r.observations).length,21);
  assert.equal(records.flatMap(r=>r.observations.flatMap(o=>o.sources)).length,22);
  for(const r of records)assert.deepEqual(r.position,model.stationById[r.station].position);
  const repaired=records.find(r=>r.station==='residence-north'&&r.time==='00:00:47').observations[0];
  assert.equal(repaired.value,25);assert.equal(repaired.sources[0].value,999);
  assert.equal(repaired.fillFrom.time,'23:59:47.815');
  const frame=records.find(r=>r.station==='junction-east'&&r.time==='23:59:47');
  assert.equal(frame.observations[0].sources.length,2);
  assert.deepEqual(frame.vehicle,model.vehicles[0]);
  assert.ok(records.filter(r=>r.station==='junction-west').every(r=>!r.vehicle));
  assert.equal(records.find(r=>r.station==='river-bank').depth,0);
});

test('sampling, aligned frames and scenario evidence follow the acquisition clock across midnight',()=>{
  const model=cityScenarios.forStartTime('23:59:47');
  assert.equal(model.clean(false,false)[0].time,'23:59:47.815');
  assert.deepEqual(model.vehicles.map(v=>v.time),['23:59:47','00:00:47','00:01:47']);
  assert.deepEqual(model.packages().C.windows,model.speedWindows());
  assert.deepEqual(model.floodReadings.map(r=>r.time),['23:59:47','00:09:47','00:19:47','00:29:47','00:39:47']);
  assert.deepEqual(model.floodReadings.map(r=>r.level),[95,102,108,115,130]);
  assert.equal(model.floodEvent.time,'00:39:47');
  assert.deepEqual(model.trafficDraft({times:['00:00:47','08:01:00']}),{times:['00:00:47'],status:''});
  const answers=cityExperiment.steps.slice(0,13).map(step=>step.options[0][0]);
  assert.equal(cityExperiment.resetStepProgress({answers,streamTime:'23:59:47'},13).streamTime,undefined);
});

test('fusion receipts preserve the import order and distinguish new acquisition times from duplicate actions',()=>{
  const model=cityScenarios.forStartTime('09:30:00');
  const receipt=(action,at,batchTime=model.baseTime)=>({action,at,batchTime});
  const original=[receipt('video',100),receipt('space',110),receipt('readings',120),receipt('packages',130)];
  const refresh=receipt('refresh',140,'09:35:00');
  const journal=model.normalizeFusionJournal([receipt('packages',1),...original.slice(0,2),original[0],
    receipt('readings',115,'bad time'),...original.slice(2),refresh,refresh]);
  assert.deepEqual(journal,[...original,refresh]);
  const legacy=model.fusionResult();
  assert.equal(legacy.journal.length,0);
  assert.ok(legacy.records.every(r=>r.diary[0].step===11&&r.diary.at(-1).step===16));
});

test('report validation checks the scenario-specific outputs and supporting explanation',()=>{
  const {validateReport}=globalThis.cityScenarios;
  const report={id:'C',missing:'speed2',before:'拥堵',after:'畅通',analysis:'缺少一个低车速样本，平均车速升高到32.5，超过拥堵阈值。'};
  assert.equal(validateReport(report),true);
  assert.equal(validateReport({...report,missing:'speed0'}),false);
  assert.equal(validateReport({...report,analysis:'拥堵变为畅通。'}),false);
  assert.equal(validateReport({id:'A',missing:'smoke',before:'火警候选',after:'未知',analysis:'烟雾记录缺失，无法判断两个条件是否同时成立。'}),true);
  assert.equal(validateReport({id:'B',missing:'depth',before:'重度积水',after:'未知',analysis:'河岸水位缺失，无法与10cm阈值对比。'}),true);
});

test('case thresholds use full precision and preserve missing observations',()=>{
  const {judge}=globalThis.cityScenarios;
  assert.equal(judge('C',[30]).status,'畅通');
  assert.equal(judge('A',[60,true]).status,'正常');
  assert.equal(judge('A',[70,false]).status,'正常');
  assert.equal(judge('B',[10]).status,'轻度积水');
  assert.equal(judge('B',[null]).status,'未知');
});

test('upgrading an unfinished course preserves the first ten steps and the prior attempt',()=>{
  const {currentAttempt}=require('./ilab.cjs');
  const prior={curriculumVersion:'v2.2',createdAt:100,originId:'old',submission:null,
    draft:{stepVersion:2,answers:[...cityExperiment.steps.slice(0,10).map(s=>s.options[0][0]),'field','a'],tasks:{10:['registry'],11:['D-01']},choices:{},active:{},minute:0},
    records:Array.from({length:12},(_,i)=>({step:i+1}))};
  const attempts=[prior],next=currentAttempt(attempts);
  assert.equal(prior.draft.answers.length,12);
  assert.equal(next.draft.answers.length,10);
  assert.equal(next.records.length,10);
  assert.equal(next.draft.tasks[11],undefined);
  assert.equal(currentAttempt(attempts),next);
});

test('five inspection markers anchor to the reconstructed roofs, junctions and bank in every supported view',()=>{
  const inventory=globalThis.cityInspection;
  assert.ok(inventory,'step 11 must use its inspection inventory');
  const sites=inventory.stations;
  assert.equal(sites.length,5);
  assert.deepEqual(sites.map(s=>s.kind),['alarm','alarm','camera','camera','level']);
  for(const site of sites){
    const [x,y,z]=site.anchor;
    if(site.kind==='alarm')assert.equal(y,citySurveyMap.buildingBase+citySurveyMap.buildingAt(x,z).h);
    if(site.kind==='camera')assert.ok(citySurveyMap.roadsX.includes(x)&&citySurveyMap.roadsZ.includes(z));
    if(site.kind==='level')assert.ok(Math.abs(x-citySurveyMap.leftBank(z))<4);
    for(const area of [citySurveyMap.required,...Object.values(citySurveyMap.presets)]){
      const b=inventory.viewBounds(area);
      assert.ok(x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ);
    }
  }
});

test('identification replaces one marker, and registering its icon creates one inventory row',()=>{
  const inventory=globalThis.cityInspection;
  assert.ok(inventory);
  const [first,second]=inventory.stations;
  const found='found-'+first.id,logged='logged-'+first.id;
  assert.equal(inventory.markers([])[0].id,'inspect-'+first.id);
  assert.equal(inventory.markers([found])[0].id,'device-'+first.id);
  assert.equal(inventory.markers([found])[1].id,'inspect-'+second.id);
  assert.deepEqual(inventory.rows([found]),[]);
  assert.equal(inventory.rows([found,logged,logged]).length,1);
});

test('cleaning precedes video extraction with its tasks, evidence and assessment weight',()=>{
  const {cityScenarios:m,cityExperiment:e}=globalThis;
  assert.equal(e.steps[13].title,'数据清洗与时空对齐');
  assert.equal(e.steps[14].title,'AI视频解构与特征提取');
  assert.deepEqual(m.criteria.slice(3,5),[['clean','align'],['detect']]);
  assert.deepEqual(m.weights.slice(13,15),[15,5]);
  assert.match(JSON.stringify(m.evidence(14)),/999/);
  assert.deepEqual(m.evidence(15).map(([,reading])=>reading),m.vehicles.map(v=>v.plate+' · '+v.speed+' km/h'));
});

test('old video and cleaning evidence follows its activity and a half-finished pair resumes at cleaning',()=>{
  const old={answers:[...Array(13).fill('earlier'),'scenario14','scenario15'],tasks:{14:['detect','smoke'],15:['clean','align']},choices:{14:'scenario14',15:'scenario15'},active:{'data-fusion':14}};
  const reordered=cityExperiment.reorderObservations(old);
  assert.deepEqual(reordered.answers.slice(13),['scenario15','scenario14']);
  assert.deepEqual(reordered.tasks,{14:['clean','align'],15:['detect','smoke']});
  assert.deepEqual(cityExperiment.reorderObservations(reordered),reordered);
  const partial=cityExperiment.reorderObservations({...old,answers:old.answers.slice(0,14),tasks:{14:['detect','smoke'],15:['clean']}});
  assert.equal(partial.answers.length,13);
  assert.equal(partial.active['data-fusion'],14);
  assert.deepEqual(partial.tasks[15],['detect','smoke']);
});


test('the registered devices remain the sources of the monitoring, cases and replay',()=>{
  const m=cityScenarios,devices=cityInspection.stations;
  assert.deepEqual(m.criteria[1],devices.map(s=>s.id));
  assert.deepEqual(m.evidence(12),devices.map(s=>[s.device,s.place]));
  assert.equal(m.evidence(13).length,5);
  assert.equal(m.sites.A.station,devices[0]);
  assert.equal(m.sites.B.station,devices[4]);
  assert.equal(m.sites.C.station,devices[3]);
  for(const id of ['A','B','C']){
    const run=m.replay(id,m.fields[id][0][0]);
    assert.equal(run.station,m.sites[id].station.id);
    assert.equal(run.object,m.sites[id].station.place);
  }
  const draft=m.packages();
  assert.deepEqual(draft.A.sources.map(s=>s.station),devices.slice(0,2).map(s=>s.id));
  assert.equal(draft.B.depth,0);
  assert.equal(m.depthAtBank(115),15);
  assert.equal(m.depthAtBank(null),null);
  assert.equal(m.replay('B','depth').input[0],130);
  assert.equal(m.replay('B','depth').beforeValue,30);
  assert.equal(m.forStartTime(m.baseTime,true).replay('B','depth').beforeValue,15);
  assert.ok(draft.C.windows.every(w=>w.station===devices[3].id));
  const evidence=Array.from({length:10},(_,i)=>m.evidence(i+11,cityInspection.criteria));
  assert.doesNotMatch(JSON.stringify([evidence,m.steps,m.fields,draft]),/教学楼|隧道|中山路|L1|L2/);
});

test('the photo selection encloses the actual instrument, with room for an imprecise drag',()=>{
  for(const station of cityInspection.stations){
    const [x,y,w,h]=station.hotspot;
    assert.ok(cityInspection.matchesSelection(station,{x,y,w,h}));
    assert.ok(cityInspection.matchesSelection(station,{x:x-w*.15,y:y-h*.15,w:w*1.3,h:h*1.3}));
    for(const box of [{x,y,w:0,h:0},{x:0,y:0,w:100,h:100},{x:0,y:0,w:8,h:8}]){
      assert.equal(cityInspection.matchesSelection(station,box),false);
    }
  }
});

test('a new attempt resumes at the first changed activity and retains the old attempt as recorded',()=>{
  const {currentAttempt}=require('./ilab.cjs');
  const answers=cityExperiment.steps.slice(0,19).map(s=>s.options[0][0]);
  for(const [inventory,keep] of [[cityInspection.criteria,11],[['A','B','C'],10]]){
    const draft={stepVersion:2,answers,tasks:{11:inventory,12:['A','B','C']},active:{},choices:{}};
    const previous={curriculumVersion:'v2.4',draft,records:answers.map((_,i)=>({step:i+1})),createdAt:123};
    const history=[previous],copy=structuredClone(previous);
    const current=currentAttempt(history);
    assert.deepEqual(previous,copy);
    assert.deepEqual(current.draft.answers,answers.slice(0,keep));
    assert.equal(current.records.length,keep);
    assert.equal(current.draft.tasks[12],undefined);
    assert.equal(currentAttempt(history),current);
  }
});

test('the fire drill traces five consecutive minute readings and dispatch follows the visible response phases',()=>{
  const model=cityScenarios.forStartTime('23:57:28');
  const rows=model.fireReadings;
  assert.deepEqual(rows.map(r=>r.time),[2,3,4,5,6].map(model.atMinute));
  assert.ok(rows.slice(0,2).every(r=>r.temperature<30&&r.smokeIndex===0));
  for(let i=2;i<rows.length;i++){
    assert.ok(rows[i].temperature>rows[i-1].temperature);
    assert.ok(rows[i].smokeIndex>rows[i-1].smokeIndex);
  }
  assert.equal(rows.at(-1).temperature,model.fireEvent.temperature);
  assert.equal(rows.at(-1).time,model.fireEvent.time);
  assert.deepEqual(model.firePhases.map(phase=>phase.label),['通知消防中','消防已出警','消防处理中','火情已控制','后续清理中']);
  let time=0;
  for(const phase of model.firePhases){
    assert.equal(model.fireResponse(time).id,phase.id);
    time+=phase.duration;
  }
  assert.equal(model.fireResponse(time).id,'finished');
});
