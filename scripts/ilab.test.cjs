'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHash } = require('node:crypto');
const { createClient, buildResult, createAttempt, currentAttempt, saveProgress, courseOperations } = require('./ilab.cjs');

const correctKnowledge=Object.fromEntries(Object.values(cityAssessment.bank).map(q=>[q.step,q.correct]));
const correctCoverage={bank:{problem:['shade'],method:['bank']},corner:{problem:['occlusion'],method:['corner']},glare:{problem:['glare'],method:['glare']}};
const correctCleaning={temperature:['previous'],duplicate:['first'],time:['second']};
const correctedCleaning={temperature:['zero','previous'],duplicate:['both','first'],time:['arrival','second']};
const correctFrames={plane:'cgcs2000',height:'national85'};
function draftWithQuiz(attempt) {
  return {...structuredClone(attempt.draft),knowledge:{...correctKnowledge},referenceAnswers:{...correctFrames},coverageAnswers:structuredClone(correctCoverage),
    purposeAnswer:['traffic','water','facilities']};
}

const fieldPoints = [
  {kind:'control',x:-92,z:-38}, {kind:'control',x:-80,z:30}, {kind:'control',x:80,z:60},
  {kind:'check',x:-98,z:58}, {kind:'check',x:90,z:-28}, {kind:'check',x:105,z:0},
];

const secret = 'test-secret';
test('object identities persist valid properties only on geometry inside the selected survey area', () => {
  const {objects,normalize}=globalThis.cityRegistry;
  const bounds=globalThis.citySurveyMap.presets.river;
  const available=objects(bounds),building=available.find(object=>object.kind==='building'),bridge=available.find(object=>object.kind==='bridge');
  const records=[{id:building.id,kind:'building',name:' 教学主楼 ',usage:'教学',floors:6},
    {id:bridge.id,kind:'bridge',name:'景观桥',speed:30}];
  const valid=normalize(records,bounds);
  assert.equal(valid.length,2);
  assert.equal(valid[0].name,'教学主楼');
  assert.deepEqual(normalize([{...records[0],floors:0},{...records[1],kind:'building'},{...records[1],speed:999}],bounds),[]);
  const outside=objects(globalThis.citySurveyMap.extent).find(object=>!available.some(item=>item.id===object.id));
  assert.deepEqual(normalize([{...records[0],id:outside.id}],bounds),[]);
  const draft={answers:Array(10).fill('test'),tasks:{},choices:{},active:{},objectAssets:valid};
  assert.equal(globalThis.cityExperiment.resetStepProgress(draft,10).objectAssets,undefined);
  assert.deepEqual(globalThis.cityExperiment.resetStepProgress(draft,11).objectAssets,valid);
});

test('registry saves a partial identity, requires both task types, and restores complete property records', () => {
  const attempt=createAttempt(),draft=draftWithQuiz(attempt);
  draft.purposes=['traffic'];draft.bounds={...globalThis.citySurveyMap.presets.block};draft.surveyPoints=fieldPoints;
  for (const step of globalThis.cityExperiment.steps.slice(0,9)) {
    draft.answers.push(step.number===1?'block':step.options[0][0]);
    draft.tasks[step.number]=globalThis.cityFieldwork.requirements[step.number].map(([id])=>id);
    saveProgress(attempt,{draft,action:{step:step.number}});
  }
  draft.objectAssets=[{id:'B-01',kind:'building',name:'教学主楼',usage:'教学',floors:6}];
  draft.tasks[10]=['segmented','building'];
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.objectAssets,draft.objectAssets);
  assert.equal(cityAssessment.preview(attempt.draft).rows[9].practice,0);
  draft.answers.push('transport');
  assert.throws(()=>saveProgress(attempt,{draft,action:{step:10}}),/第 10 步/);
  draft.tasks[10].push('bridge','registry');
  draft.objectAssets.push({...draft.objectAssets[0],id:'B-02'},{id:'BR-01',kind:'bridge',name:'',speed:30});
  assert.throws(()=>saveProgress(attempt,{draft,action:{step:10}}),/一栋楼和一座桥/);
  assert.equal(cityAssessment.preview(draft).rows[9].practice,0);
  draft.objectAssets.pop();
  draft.objectAssets.push({id:'BR-01',kind:'bridge',name:'景观桥',speed:30});
  const withBoth=cityAssessment.preview(draft).rows[9];
  assert.deepEqual([withBoth.theory,withBoth.practice,withBoth.points],[1,3,4]);
  assert.equal(cityAssessment.mark(10,'A',draft).score,3);
  saveProgress(attempt,{draft,action:{step:10}});
  assert.deepEqual(attempt.draft.objectAssets,draft.objectAssets);
  const sensor=cityInspection.stations[0], [x,y,w,h]=sensor.hotspot;
  draft.tasks[11]=[...cityInspection.criteria];
  draft.inspectionBoxes={[sensor.id]:{x,y,w,h}};
  saveProgress(attempt,{draft});
  assert.equal(cityAssessment.preview(attempt.draft).rows[10].practice,1);
  const invalid={...draft,answers:[...draft.answers,cityExperiment.steps[10].options[0][0]]};
  assert.throws(()=>saveProgress(attempt,{draft:invalid,action:{step:11}}),/第 11 步/);
  saveProgress(attempt,{resetStep:11});
  assert.equal(attempt.draft.inspectionBoxes,undefined);
  assert.deepEqual(attempt.draft.objectAssets,draft.objectAssets);
  saveProgress(attempt,{resetStep:10});
  assert.equal(attempt.draft.objectAssets,undefined);
  assert.equal(attempt.draft.answers.length,9);
});
test('a two-round rover fix agrees with the field ledger and a short pole entry raises H',()=>{
  const {simulateOccupation,reduceBaseline,evaluateRounds}=cityExperiment;
  const point={x:-96,z:-40};
  const {plane,height,fix}=simulateOccupation(point,2);
  assert.deepEqual([plane,height],[.010,.016]);
  assert.deepEqual(reduceBaseline(fix),{X:-96,Y:40,H:3.12});
  assert.deepEqual(reduceBaseline(simulateOccupation(point,1.90).fix),{X:-96,Y:40,H:3.22});
  const origin={dX:0,dY:0,dH:0};
  assert.ok(evaluateRounds([origin,{dX:.012,dY:.016,dH:.03}],2).fix);
  assert.equal(evaluateRounds([origin,{dX:.020,dY:.004,dH:0}],2).fix,null);
  assert.equal(evaluateRounds([origin,{...origin,dH:.031}],2).fix,null);
});

test('photo hits and cleaning decisions earn points only once and permit corrections',()=>{
  const device=cityInspection.stations[0].id;
  const marks=['found-'+device,'logged-'+device];
  assert.equal(cityInspection.grade([...marks,...marks]).score,1);
  assert.equal(cityInspection.grade([marks[1]]).score,0);
  assert.deepEqual(cityInspection.readBoxes({[device]:{x:0,y:0,w:100,h:100}}),{});
  const {grade,read}=cityAssessment.cleaning;
  const initial=read({temperature:['zero'],duplicate:['both'],time:['fake']});
  assert.equal(grade(initial).score,0);
  const revised=read(correctCleaning,initial);
  assert.equal(grade(revised).score,13);
  assert.deepEqual(read(correctedCleaning,revised),revised);
  assert.equal(grade(correctCleaning).score,15);
  assert.equal(grade(correctedCleaning).score,12);
  assert.equal(grade({time:['second']}).complete,false);
});

const digest = value => createHash('md5').update(value, 'utf8').digest('hex').toUpperCase();

test('encodes the query and signs the original ticket and tokens', async () => {
  const seen = [];
  const client = createClient({
    base: 'http://ilab.test', appid: '10000', secret,
    fetch: async (url, options) => {
      seen.push({ url: new URL(url), ...options });
      const body = seen.length === 1 ? { code: 0, un: 'test1', access_token: 'ORIG+/=', expires_time: Date.now() + 5000 }
        : seen.length === 2 ? { code: 0, access_token: 'NEW+/=', expires_time: Date.now() + 5000 }
          : seen.length === 3 ? { code: 0, id: '101' }
            : seen.length === 4 ? { meta: { total: '1' }, data: [{ originId: 'sample_1' }] } : { code: 0, id: '102' };
      return Response.json(body);
    },
  });
  assert.equal((await client.exchange('ticket+/=')).un, 'test1');
  assert.equal((await client.refresh('ORIG+/=')).access_token, 'NEW+/=');
  await client.upload('NEW+/=', { originId: 'sample_1' });
  assert.equal((await client.query('NEW+/=', 'sample_1')).data.length, 1);
  await client.attach('NEW+/=', 'sample_1', '实验.pdf', Buffer.from('%PDF-example'));
  const [entry, refresh, upload, query, report] = seen;
  for (const [call, path] of [[entry,'token'],[refresh,'token/refresh'],[upload,'data_upload'],[query,'data_get'],[report,'attachment_upload']]) {
    assert.equal(call.url.pathname, '/open/api/v2/' + path);
  }
  assert.equal(entry.url.searchParams.get('ticket'), 'ticket+/=');
  assert.equal(entry.url.searchParams.get('signature'), digest('ticket+/=10000' + secret));
  assert.equal(refresh.url.searchParams.get('signature'), digest('ORIG+/=10000' + secret));
  assert.equal(upload.method, 'POST');
  assert.equal(upload.url.searchParams.get('access_token'), 'NEW+/=');
  assert.equal(query.url.searchParams.get('originId'), 'sample_1');
  assert.equal(query.url.searchParams.get('signature'), digest('NEW+/=10000' + secret));
  assert.equal(report.url.searchParams.get('filename'), '实验.pdf');
  assert.deepEqual(report.body, Buffer.from('%PDF-example'));
});

test('a success code requires a receipt and duplicate submissions must match the frozen result',async()=>{
  const attempt=createAttempt();
  const student={username:'alice',credentials:{current:'example',expiresAt:Date.now()+60000}};
  const payload={username:student.username,originId:attempt.originId,score:97,status:1,steps:[{seq:1}]};
  attempt.submission={status:'ready',payload};
  let existing=null,uploads=0;
  const client=createClient({base:'https://ilab.test',appid:'10000',secret,fetch:async url=>{
    if(url.pathname.endsWith('/data_get'))return Response.json({data:existing?[existing]:[]});
    uploads++;
    return Response.json({code:uploads===1?0:15});
  }});
  const service=courseOperations(client,undefined,async()=>{});
  await assert.rejects(service.submit(student,attempt),/回执/);
  assert.equal(attempt.submission.status,'sending');
  existing={...payload,username:'another'};
  await assert.rejects(service.submit(student,attempt),/返回码 15/);
  existing={...payload,score:98};
  await assert.rejects(service.submit(student,attempt),/内容与本站提交不符/);
  existing={...payload,id:'verified'};
  await service.submit(student,attempt);
  assert.equal(uploads,2);
  assert.equal(attempt.submission.receipt,'verified');
  assert.equal(attempt.submission.status,'complete');
});

test('a returning student starts the current curriculum once and keeps the previous attempt', () => {
  for (const submission of [null, { status: 'sending', payload: { steps: [] } }, { status: 'complete', receipt: 'stored' }]) {
    const legacy = { originId: 'old', draft: { answers: ['core'] }, records: [{ repeatCount: 1 }], submission };
    const historical = structuredClone(legacy);
    const attempts = [legacy];
    const fresh = currentAttempt(attempts);
    assert.equal(fresh.curriculumVersion, 'v2.5');
    assert.deepEqual(fresh.draft.tasks, {});
    assert.deepEqual(attempts[0], historical);
    assert.notEqual(fresh.originId, legacy.originId);
    assert.equal(currentAttempt(attempts), fresh);
    assert.equal(attempts.length, 2);
  }
});

test('builds a full result with task evidence, actual operations and exactly 100 points', () => {
  const { steps, times } = globalThis.cityExperiment;
  const attempt = createAttempt();
  attempt.createdAt-=300000;
  assert.equal(steps.length, 20);
  assert.throws(() => buildResult(attempt, 'test1', '10000'), new RegExp(steps.length + ' 步'));
  const draft = draftWithQuiz(attempt);
  draft.purposes = [...draft.purposeAnswer];
  for (const step of steps) {
    if(step.number===10)draft.objectAssets=[{id:'B-39',kind:'building',name:'东岸居民楼',usage:'住宅',floors:5},
      {id:'BR-03',kind:'bridge',name:'临江桥',speed:30}];
    if(step.number===11)draft.inspectionBoxes=Object.fromEntries(cityInspection.stations.map(({id,hotspot:[x,y,w,h]})=>[id,{x,y,w,h}]));
    if(step.number===14)draft.cleaningAnswers=correctCleaning;
    if(step.number===13){
      draft.streamTime='14:58:37';
      draft.streamPose={azimuth:.56,elevation:.74,zoom:1.6,x:3,y:4,z:5,shiftY:0,street:false};
    }
    if(step.number===16){
      draft.fusionPose={...draft.streamPose,zoom:2.8,stationId:'junction-east',playing:false};
      draft.fusionJournal=['space','readings','video','packages'].map((action,i)=>({action,at:1000+i,batchTime:draft.streamTime}));
    }
    if(step.number===17)draft.fireDispatchAt=Date.now()-20000;
    if(step.number===20){
      draft.writtenReport={principle:[{text:'空间对象与观测设备关联'}],procedure:[{text:'逐点核对读数'}],reflection:[{text:'对齐采样时间'}]};
      saveProgress(attempt,{draft});
      assert.deepEqual(attempt.draft.writtenReport,draft.writtenReport);
      assert.equal(cityExperiment.resetStepProgress(attempt.draft,20).writtenReport,undefined);
      const invalid=structuredClone(draft);
      invalid.writtenReport.procedure=[{text:'记录'},{image:'https://example.invalid/image'},{text:''}];
      assert.throws(()=>saveProgress(attempt,{draft:invalid}),/截图|报告/);
    }
    if(step.number===20){
      const empty=structuredClone(draft);
      empty.writtenReport=cityReportData.read();
      empty.answers.push(step.options[0][0]);
      const firstSave=structuredClone(attempt);
      assert.throws(()=>saveProgress(firstSave,{draft:empty,action:{step:20}}),/实验原理/);
      saveProgress(firstSave,{draft:{...empty,answers:empty.answers.slice(0,-1)}});
      assert.equal(firstSave.draft.answers.length,19);
      assert.equal(firstSave.records.length,19);
      assert.deepEqual(firstSave.draft.writtenReport,empty.writtenReport);
      const legacy=structuredClone(empty);
      delete legacy.writtenReport;
      legacy.tasks[20]=['perturb','rerun','report'];
      legacy.report={id:'C',missing:'speed2',before:'拥堵',after:'畅通',analysis:'缺少低速样本，平均车速升高到32.5，高于30的阈值。'};
      const oldAttempt=structuredClone(attempt);
      saveProgress(oldAttempt,{draft:legacy,action:{step:20}});
      const oldStep=buildResult(oldAttempt,'test1','10000').steps[19];
      assert.equal(oldStep.score,10);
      assert.deepEqual(oldStep.ext_data.report.altered,[40,25,null]);
    }
    draft.minute = step.number % times.length;
    draft.tasks[step.number] = (globalThis.cityFieldwork.requirements[step.number] || []).map(([id]) => id);
    draft.answers.push(step.options[0][0]);
    if (step.number === 4) draft.surveyPoints = fieldPoints;
    if (step.number === 1) draft.bounds = globalThis.citySurveyMap.presets[draft.answers[0]];
    if (step.number===14) {
      const pending=structuredClone(attempt);
      const choices={temperature:['zero'],time:['second']};
      saveProgress(pending,{draft:{...draft,answers:draft.answers.slice(0,-1),cleaningAnswers:choices}});
      assert.throws(()=>saveProgress(pending,{draft:{...draft,cleaningAnswers:choices},action:{step:14}}),/第 14 步/);
      saveProgress(pending,{draft,action:{step:14}});
      assert.equal(cityAssessment.preview(pending.draft).rows[13].points,14);
      assert.deepEqual(pending.records[13].cleaningAnswers.temperature,['zero','previous']);
      saveProgress(pending,{resetStep:14});
      assert.equal(pending.draft.cleaningAnswers,undefined);
      assert.deepEqual(pending.draft.inspectionBoxes,draft.inspectionBoxes);
    }
    const endedAt=attempt.createdAt+step.number*12000;
    saveProgress(attempt, { draft, action: { step: step.number, startedAt: endedAt - 10453, endedAt } });
    assert.equal(attempt.records.at(-1).endTime,endedAt);
  }
  // Preview a different option after completion. The result uses the submitted
  // step actions, while the student's unfinished review remains a draft.
  const workInProgress = structuredClone(draft);
  const review = steps.find(step => step.options.length > 1 && draft.tasks[step.number].length);
  workInProgress.choices[review.number] = review.options[1][0];
  workInProgress.tasks[review.number] = [];
  saveProgress(attempt, { draft: workInProgress });
  const payload = buildResult(attempt, 'test1', '10000');
  assert.equal(payload.status, 1);
  assert.equal(payload.score, 100);
  assert.deepEqual(payload.ext_data,{knowledgeScore:29,practiceScore:61,reportScore:10});
  assert.equal(cityAssessment.preview(attempt.draft).questions,20+2*cityExperiment.coverageCasesForBounds(draft.bounds).length);
  assert.equal(cityAssessment.preview(attempt.draft).score,payload.score);
  assert.equal(payload.steps[5].ext_data.knowledgeQuiz.score,5);
  assert.equal(payload.steps[9].ext_data.knowledgeQuiz.practice,3);
  assert.deepEqual(payload.steps[9].ext_data.objectAssets,draft.objectAssets);
  assert.equal(payload.steps[10].ext_data.knowledgeQuiz,undefined);
  assert.equal(payload.steps[10].ext_data.inspection.score,5);
  assert.deepEqual(payload.steps[10].ext_data.inspection.boxes,draft.inspectionBoxes);
  const corrected=structuredClone(attempt);
  const correctedCoverage=structuredClone(correctCoverage);
  correctedCoverage.bank.problem.unshift('gap');
  correctedCoverage.glare.method.unshift('same');
  corrected.records[5].coverageAnswers=corrected.draft.coverageAnswers=correctedCoverage;
  const evidence=buildResult(corrected,'test1','10000');
  assert.equal(evidence.score,98);
  assert.equal(evidence.steps[5].score,3);
  assert.equal(evidence.steps[5].ext_data.knowledgeQuiz.items[0].problemCorrect,false);
  assert.equal(evidence.steps[5].ext_data.knowledgeQuiz.items.at(-1).methodCorrect,false);
  assert.deepEqual(evidence.ext_data,{knowledgeScore:28,practiceScore:60,reportScore:10});
  assert.equal(cityAssessment.preview(corrected.draft).score,evidence.score);
  const oldCoverage=structuredClone(attempt);
  delete oldCoverage.records[5].coverageAnswers;
  delete oldCoverage.draft.coverageAnswers;
  oldCoverage.records[5].knowledgeAnswer=oldCoverage.draft.knowledge[6]='B';
  assert.equal(buildResult(oldCoverage,'test1','10000').score,99);
  assert.equal(cityAssessment.preview(oldCoverage.draft).score,99);
  assert.equal(payload.steps[19].ext_data.reportSections.length,3);
  assert.doesNotMatch(JSON.stringify(payload),/逐点核对读数/);
  const missed=structuredClone(attempt);
  missed.records[13].cleaningAnswers=missed.draft.cleaningAnswers=correctedCleaning;
  missed.draft.score=100;
  const regraded=buildResult(missed,'test1','10000');
  assert.equal(regraded.score,97);
  assert.deepEqual(regraded.ext_data,{knowledgeScore:26,practiceScore:61,reportScore:10});
  assert.deepEqual(regraded.steps[13].ext_data.knowledgeQuiz.items.map(item=>item.first),['zero','both','arrival']);
  assert.equal(regraded.steps[13].ext_data.knowledgeQuiz.practice,12);
  assert.equal(regraded.steps[13].score,12);
  const preview=cityAssessment.preview(missed.draft);
  assert.deepEqual(preview.rows.map(row=>row.points),regraded.steps.map(step=>step.score));
  missed.draft.writtenReport.reflection=[{text:'  \n '}];
  assert.throws(()=>buildResult(missed,'test1','10000'),/实验心得/);
  assert.equal(payload.steps.length, steps.length);
  assert.equal(payload.steps[0].ext_data.purposeQuiz.theory,2);
  assert.equal(payload.steps[2].ext_data.referenceQuiz.theory,2);
  const partial=structuredClone(attempt);
  partial.records[0].purposeAnswer=['traffic'];
  partial.records[2].referenceAnswers={plane:'wgs84',height:'national85'};
  const marked=buildResult(partial,'test1','10000');
  assert.equal(marked.score,98);
  assert.equal(marked.steps[0].score,5);
  assert.equal(marked.steps[2].score,3);
  assert.deepEqual(marked.steps[2].ext_data.referenceQuiz.items.map(q=>q.score),[0,1]);
  delete partial.records[0].purposeAnswer;
  delete partial.records[2].referenceAnswers;
  assert.equal(buildResult(partial,'test1','10000').score,100);
  assert.equal(payload.steps[12].ext_data.streamTime,'14:58:37');
  assert.equal(payload.steps[15].ext_data.datasets.C.windows[2].time,'15:00:37');
  assert.deepEqual(attempt.draft.streamPose,draft.streamPose);
  assert.deepEqual(attempt.draft.fusionPose,draft.fusionPose);
  assert.equal(payload.steps[16].ext_data.fireDispatchAt,draft.fireDispatchAt);
  assert.equal(payload.steps[16].ext_data.fireReadings.length,5);
  assert.equal(cityExperiment.resetStepProgress(attempt.draft,17).fireDispatchAt,undefined);
  assert.equal(cityExperiment.resetStepProgress(attempt.draft,18).fireDispatchAt,draft.fireDispatchAt);
  assert.deepEqual(payload.steps[15].ext_data.fusion.journal,draft.fusionJournal);
  assert.equal(payload.steps[15].ext_data.fusion.records.length,15);
  assert.deepEqual(cityExperiment.resetStepProgress(attempt.draft,17).fusionPose,draft.fusionPose);
  assert.equal(cityExperiment.resetStepProgress(attempt.draft,16).fusionJournal,undefined);
  assert.equal(cityExperiment.resetStepProgress(attempt.draft,16).fusionPose,undefined);
  assert.deepEqual(payload.steps.slice(16).map(step=>step.score),[4,4,4,10]);
  assert.deepEqual(payload.steps[19].ext_data.tasks,['written']);
  assert.equal(payload.steps[19].ext_data.report,undefined);
  assert.equal(payload.steps.reduce((sum, step) => sum + step.score, 0), 100);
  assert.equal(payload.steps.reduce((sum, step) => sum + step.maxScore, 0), 100);
  for (const step of payload.steps) {
    assert.ok(step.startTime < step.endTime && step.timeUsed === 10 && step.expectTime >= 1);
    assert.equal(step.endTime-step.startTime,step.timeUsed*1000);
    assert.deepEqual(step.ext_data.tasks, draft.tasks[step.seq]);
    assert.equal(step.ext_data.window, times[step.seq % times.length]);
  }
  assert.deepEqual(payload.ai_data, { ai_call_count: 0, ai_models_used: [], ai_usage_scenarios: [] });
  assert.match(payload.originId, /^sim_[a-f0-9]{32}$/);
});

test('partial tasks survive a save and incomplete work cannot create a scored record', () => {
  const { steps } = globalThis.cityExperiment;
  const { requirements } = globalThis.cityFieldwork;
  const attempt = createAttempt();
  const draft = {...structuredClone(attempt.draft),knowledge:{...correctKnowledge}};
  draft.purposes = ['traffic'];
  const target = steps.find(step => requirements[step.number]?.length >= 2);
  assert.ok(target);
  for (const step of steps.slice(0, target.number - 1)) {
    draft.tasks[step.number] = (requirements[step.number] || []).map(([id]) => id);
    draft.answers.push(step.options[0][0]);
    if (step.number === 4) draft.surveyPoints = fieldPoints;
    if (step.number === 1) draft.bounds = globalThis.citySurveyMap.presets[draft.answers[0]];
    saveProgress(attempt, { draft, action: { step: step.number } });
  }
  const first = requirements[target.number][0][0];
  draft.tasks[target.number] = [first, first, 'unknown'];
  saveProgress(attempt, { draft });
  assert.deepEqual(attempt.draft.tasks[target.number], [first]);
  const saved = structuredClone(attempt);
  draft.answers.push(target.options[0][0]);
  assert.throws(() => saveProgress(attempt, { draft, action: { step: target.number } }), /训练任务/);
  assert.deepEqual(attempt, saved);
});

test('changing an earlier answer discards later tasks, choices, records and active steps', () => {
  const { steps, modules } = globalThis.cityExperiment;
  const attempt = createAttempt();
  const draft = {...structuredClone(attempt.draft),knowledge:{...correctKnowledge}};
  draft.purposes = ['traffic'];
  const editable = steps.find(step => step.options.length > 1);
  for (const step of steps.slice(0, editable.number + 1)) {
    const choice = step.options[0][0];
    draft.answers.push(choice);
    if (step.number === 4) draft.surveyPoints = fieldPoints;
    if (step.number === 1) draft.bounds = globalThis.citySurveyMap.presets[choice];
    draft.choices[step.number] = choice;
    draft.tasks[step.number] = (globalThis.cityFieldwork.requirements[step.number] || []).map(([id]) => id);
    saveProgress(attempt, { draft, action: { step: step.number } });
  }
  const later = editable.number + 1;
  const module = modules.find(module => module.start <= later && later <= module.end);
  draft.active[module.id] = later;
  draft.answers.length = editable.number;
  draft.choices[editable.number] = draft.answers[editable.number - 1] = editable.options[1][0];
  saveProgress(attempt, { draft, action: { step: editable.number } });
  assert.equal(attempt.records.length, editable.number);
  assert.equal(attempt.draft.tasks[later], undefined);
  assert.equal(attempt.draft.choices[later], undefined);
  assert.equal(attempt.draft.active[module.id], undefined);
  assert.equal(attempt.records.at(-1).repeatCount, 2);
});

test('saves photo selections separately and invalidates later work after a same-purpose boundary change', () => {
  const { presets } = globalThis.citySurveyMap;
  const attempt = createAttempt();
  const draft = {...structuredClone(attempt.draft),knowledge:{...correctKnowledge}};
  draft.purposes = ['traffic'];
  draft.pendingBounds = { ...presets.river };
  draft.tasks[1] = ['bounds'];
  saveProgress(attempt, { draft });
  assert.deepEqual(attempt.draft.pendingBounds, presets.river);
  assert.equal(attempt.draft.bounds, null);

  draft.bounds = draft.pendingBounds;
  draft.pendingBounds = null;
  draft.answers = ['river'];
  saveProgress(attempt, { draft, action: { step: 1 } });
  draft.answers.push('base');
  draft.tasks[2] = ['cad', 'traffic', 'dem'];
  saveProgress(attempt, { draft, action: { step: 2 } });

  draft.pendingBounds = { ...presets.block };
  saveProgress(attempt, { draft });
  assert.deepEqual(attempt.draft.bounds, presets.river);
  const changed = { ...draft, bounds: draft.pendingBounds, pendingBounds: null };
  assert.throws(() => saveProgress(attempt, { draft: changed }), /第一步/);
  assert.throws(() => saveProgress(attempt, { draft: changed, action: { step: 1 } }), /依次操作/);
  assert.throws(() => saveProgress(attempt, { draft: { ...draft, pendingBounds: { ...presets.river, minX: -1e6 } } }), /边界无效/);
  changed.answers = ['river'];
  saveProgress(attempt, { draft: changed, action: { step: 1 } });
  assert.equal(attempt.records.length, 1);
  assert.equal(attempt.draft.tasks[2], undefined);
  assert.deepEqual(attempt.draft.bounds, presets.block);
});


test('step one requires at least one valid purpose before applying', () => {
  const attempt = createAttempt();
  const draft = {
    ...structuredClone(attempt.draft),
    answers: ['river'],
    tasks: { 1: ['bounds'] },
    bounds: { ...globalThis.citySurveyMap.presets.river },
  };
  saveProgress(attempt, { draft: { ...draft, answers: [], bounds: null } });
  for (const purposes of [[], ['unknown']]) {
    assert.throws(() => saveProgress(attempt, {
      draft: { ...draft, purposes }, action: { step: 1 },
    }), /至少勾选一个系统用途/);
    assert.equal(attempt.draft.answers.length, 0);
    assert.equal(attempt.records.length, 0);
  }
  saveProgress(attempt, {
    draft: { ...draft, purposes: ['traffic'] }, action: { step: 1 },
  });
  assert.deepEqual(attempt.draft.purposes, ['traffic']);
  assert.deepEqual(attempt.draft.answers, ['river']);
});

test('step two saves partial imports and requires all three before applying', () => {
  const attempt = createAttempt();
  const draft = {...structuredClone(attempt.draft),knowledge:{...correctKnowledge}};
  draft.answers = ['block'];
  draft.bounds = { ...globalThis.citySurveyMap.presets.block };
  draft.purposes = ['traffic'];
  draft.tasks[1] = ['bounds'];
  saveProgress(attempt, { draft, action: { step: 1 } });
  draft.tasks[2] = ['cad'];
  saveProgress(attempt, { draft });
  assert.deepEqual(attempt.draft.tasks[2], ['cad']);
  draft.answers.push('base');
  assert.throws(() => saveProgress(attempt, { draft, action: { step: 2 } }), /第 2 步/);
  draft.tasks[2] = ['cad', 'traffic', 'dem'];
  saveProgress(attempt, { draft, action: { step: 2 } });
  assert.deepEqual(attempt.records[1].tasks, ['cad', 'traffic', 'dem']);
});

test('knowledge answers are explicit, locked to first submission and cleared by a targeted reset',()=>{
  const attempt=createAttempt();
  const draft=draftWithQuiz(attempt);
  draft.answers=['block'];
  draft.bounds=citySurveyMap.presets.block;
  draft.tasks[1]=['bounds'];
  saveProgress(attempt,{draft,action:{step:1}});
  assert.deepEqual(attempt.draft.knowledge,{});
  draft.tasks[2]=['cad','traffic','dem'];
  draft.knowledge[2]='invalid';
  const commit=()=>saveProgress(attempt,{draft:{...draft,answers:['block','base']},action:{step:2}});
  assert.throws(commit,/知识题/);
  draft.knowledge[2]='A';
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.knowledge,{2:'A'});
  draft.knowledge[2]=correctKnowledge[2];
  saveProgress(attempt,{draft});
  commit();
  assert.equal(attempt.records[1].knowledgeAnswer,'A');
  assert.equal(cityAssessment.mark(2,attempt.records[1].knowledgeAnswer).theory,0);
  saveProgress(attempt,{resetStep:2});
  assert.deepEqual(attempt.draft.knowledge,{});
  assert.deepEqual(attempt.records[0].purposeAnswer,draft.purposeAnswer);
  commit();
  assert.equal(attempt.records[1].knowledgeAnswer,correctKnowledge[2]);
});

test('field elevations follow the same roof, bridge and ground surfaces used by the model', () => {
  const {surveyRows,alignmentControls}=globalThis.cityExperiment;
  const {bridgeDeckElevation,groundElevation,extent}=globalThis.citySurveyMap;
  const points=[
    {kind:'control',x:-137.5,z:-55},
    {kind:'control',x:42,z:-39},
    {kind:'control',x:-8,z:12},
    {kind:'check',x:-139.5,z:-93},
  ];
  const rows=surveyRows(points);
  assert.deepEqual(rows.map(row=>row.surface),['屋顶','桥面','地面','屋顶']);
  assert.ok(rows[0].H>13 && rows[0].H<17);
  assert.ok(rows[3].H>30 && rows[3].H<35);
  assert.equal(rows[1].elevation,bridgeDeckElevation(42)+.025);
  assert.equal(rows[2].elevation,groundElevation(-8,12));
  assert.equal(groundElevation(42,-39),-1.8);
  assert.deepEqual(alignmentControls(points,extent,'field'),rows.slice(0,3));
});

test('survey points in the CAD river record riverbed elevations, with bridge and bank handled separately', () => {
  const {surveyRows}=globalThis.cityExperiment;
  const {leftBank,rightBank,groundElevation}=globalThis.citySurveyMap;
  const z=1.23;
  const rows=surveyRows([
    {kind:'control',x:35.50,z},
    {kind:'control',x:35.50,z:39},
    {kind:'check',x:leftBank(z)+.1,z},
    {kind:'check',x:rightBank(z)+.1,z},
  ]);
  assert.deepEqual(rows.map(row=>row.surface),['河床','桥面','河床','地面']);
  assert.equal(groundElevation(35.50,z),-1.8);
  assert.equal(rows[0].H.toFixed(2),'0.98');
  assert.equal(rows[2].elevation,groundElevation(rows[2].x,z));
  assert.ok(rows[1].H>rows[0].H);
});

test('field surveying records the lakebed while coordinate conversion uses the visible lake reference', () => {
  const {surveyRows,alignLakeReference}=globalThis.cityExperiment;
  const {lake,groundElevation}=globalThis.citySurveyMap;
  const rows=surveyRows([
    {kind:'control',x:lake.x,z:lake.z},
    {kind:'check',x:lake.x+lake.rx*.8,z:lake.z},
    {kind:'check',x:lake.x+lake.rx*1.2,z:lake.z},
  ]);
  assert.deepEqual(rows.map(row=>row.surface),['湖床','湖床','地面']);
  assert.equal(rows[0].elevation,groundElevation(lake.x,lake.z));
  assert.ok(rows[0].elevation<rows[1].elevation && rows[1].elevation<lake.level);
  assert.equal(alignLakeReference().target[2],lake.level);
});

test('street-block DEM follows ground surfaces and keeps bridge decks out of river elevations', () => {
  const { groundElevation } = globalThis.citySurveyMap;
  assert.equal(groundElevation(-175, -120), .04);
  assert.equal(groundElevation(-48, 39), .34);
  assert.equal(groundElevation(39, 39), -1.8);
  assert.equal(groundElevation(39, 4), -1.8);
  assert.ok(Math.abs(groundElevation(63.1047, 4) - .32) < .02);
  assert.equal(groundElevation(-46, 1), globalThis.citySurveyMap.lake.level-1.5);
});

test('step three cannot complete until all three lake selections and verification are recorded', () => {
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  draft.bounds = { ...globalThis.citySurveyMap.presets.block };
  draft.purposes = ['traffic'];
  for (const answer of ['block', 'base']) {
    draft.answers.push(answer);
    const step = draft.answers.length;
    draft.tasks[step] = globalThis.cityFieldwork.requirements[step].map(([id]) => id);
    saveProgress(attempt, { draft, action: { step } });
  }
  draft.tasks[3] = ['plane', 'height', 'cad', 'traffic', 'dem', 'converted'];
  saveProgress(attempt, { draft });
  assert.deepEqual(attempt.draft.tasks[3], draft.tasks[3]);
  draft.answers.push('transform');
  assert.throws(() => saveProgress(attempt, { draft, action: { step: 3 } }), /第 3 步/);
  draft.tasks[3].push('verified');
  saveProgress(attempt, { draft, action: { step: 3 } });
  assert.deepEqual(attempt.records[2].tasks, draft.tasks[3]);
});

test('field survey requires and persists three control points and three check points', () => {
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  draft.bounds = { ...globalThis.citySurveyMap.presets.block };
  draft.purposes = ['traffic'];
  for (const answer of ['block', 'base', 'transform']) {
    draft.answers.push(answer);
    const step = draft.answers.length;
    draft.tasks[step] = globalThis.cityFieldwork.requirements[step].map(([id]) => id);
    saveProgress(attempt, { draft, action: { step } });
  }
  draft.surveyPoints = fieldPoints.slice(0,5);
  saveProgress(attempt, { draft });
  assert.deepEqual(attempt.draft.surveyPoints, fieldPoints.slice(0,5));
  draft.answers.push('field');
  draft.tasks[4] = ['control'];
  assert.throws(() => saveProgress(attempt, { draft, action: { step:4 } }), /3 个控制点/);
  draft.surveyPoints = fieldPoints;
  saveProgress(attempt, { draft, action: { step:4 } });
  assert.deepEqual(attempt.draft.surveyPoints, fieldPoints);
});

test('flight defaults use the marked values and draft changes preserve the recorded configuration', () => {
  const {normalizeFlightSettings, steps} = globalThis.cityExperiment;
  assert.deepEqual(normalizeFlightSettings(), {height:100, forward:80, side:60});
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  draft.purposes = ['traffic'];
  draft.bounds = globalThis.citySurveyMap.presets.block;
  draft.surveyPoints = fieldPoints;
  for (const step of steps.slice(0,5)) {
    draft.answers.push(step.number === 1 ? 'block' : step.options[0][0]);
    draft.tasks[step.number] = globalThis.cityFieldwork.requirements[step.number].map(([id]) => id);
    saveProgress(attempt, {draft, action:{step:step.number}});
  }
  draft.flightSettings = {height:120, forward:75, side:65};
  saveProgress(attempt, {draft});
  assert.deepEqual(attempt.draft.flightSettings, draft.flightSettings);
  assert.deepEqual(attempt.draft.appliedFlightSettings, {height:100, forward:80, side:60});
  saveProgress(attempt, {draft, action:{step:5}});
  assert.deepEqual(attempt.draft.appliedFlightSettings, draft.flightSettings);
});

test('cross flight uses two orthogonal pairs and changes spacing with side overlap', () => {
  const {planSurveyFlight} = globalThis.cityExperiment;
  const bounds = globalThis.citySurveyMap.presets.block;
  const flight = planSurveyFlight(bounds,'oblique',{height:100, forward:80, side:60});
  const [first,second,third,fourth] = flight.passes;
  assert.equal(first[0][1],first[1][1]);
  assert.equal(second[0][1],second[1][1]);
  assert.equal(third[0][0],third[1][0]);
  assert.equal(fourth[0][0],fourth[1][0]);
  assert.ok(flight.passes.every(pass => pass.flat().every(Number.isFinite)));
  const tighter = planSurveyFlight(bounds,'oblique',{height:100, forward:80, side:70});
  assert.ok(Math.abs(tighter.passes[0][0][1]-tighter.passes[1][0][1]) < Math.abs(first[0][1]-second[0][1]));
  assert.ok(flight.footprints.length > 0);
});

test('forward overlap controls the spacing of adjacent image footprints', () => {
  const {planSurveyFlight} = globalThis.cityExperiment;
  const bounds = globalThis.citySurveyMap.presets.block;
  const flight = planSurveyFlight(bounds,'grid',{height:100, forward:80, side:60});
  const [first,second] = flight.footprints;
  assert.ok(Math.abs((second.x-first.x)/first.w-.2)<1e-9);
  const more = planSurveyFlight(bounds,'grid',{height:100, forward:90, side:60});
  assert.deepEqual(more.passes,flight.passes);
  assert.ok(more.footprints.length > flight.footprints.length);
});

test('coverage review cannot be applied until the three supplemental images are verified', () => {
  const {steps} = globalThis.cityExperiment;
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  draft.purposes = ['traffic'];
  draft.bounds = globalThis.citySurveyMap.presets.block;
  draft.surveyPoints = fieldPoints;
  for (const step of steps.slice(0,5)) {
    draft.answers.push(step.number === 1 ? 'block' : step.options[0][0]);
    draft.tasks[step.number] = globalThis.cityFieldwork.requirements[step.number].map(([id]) => id);
    saveProgress(attempt, {draft, action:{step:step.number}});
  }
  assert.equal(cityAssessment.bank[6],undefined);
  assert.equal(attempt.draft.coverageAnswers,undefined);
  draft.coverageAnswers={bank:{problem:['gap'],method:['bank']},glare:{problem:['bad']}};
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.coverageAnswers,{bank:{problem:['gap'],method:[]}});
  draft.coverageAnswers=structuredClone(correctCoverage);
  draft.coverageAnswers.bank.method=['same'];
  draft.tasks[6] = ['bank','corner'];
  saveProgress(attempt, {draft});
  assert.deepEqual(attempt.draft.tasks[6], ['bank','corner']);
  draft.answers.push('all');
  assert.throws(() => saveProgress(attempt, {draft, action:{step:6}}), /第 6 步/);
  draft.tasks[6].push('glare');
  draft.knowledge[6]='A';
  assert.throws(() => saveProgress(attempt, {draft, action:{step:6}}), /问题判断/);
  draft.coverageAnswers=structuredClone(correctCoverage);
  saveProgress(attempt, {draft, action:{step:6}});
  assert.equal(attempt.draft.answers[5],'all');
  assert.deepEqual(attempt.records[5].coverageAnswers.bank,{problem:['gap','shade'],method:['same','bank']});
  assert.equal(attempt.records[5].knowledgeAnswer,undefined);
  assert.equal(cityAssessment.preview(attempt.draft).rows[5].points,3);
  assert.deepEqual(cityExperiment.resetStepProgress(attempt.draft,7).coverageAnswers,attempt.records[5].coverageAnswers);
  saveProgress(attempt,{resetStep:6});
  assert.equal(attempt.draft.coverageAnswers,undefined);
  assert.equal(attempt.draft.answers.length,5);
});

test('flight image crop keeps the complete selected survey extent in image coordinates', () => {
  const {extent, presets, imageCrop} = globalThis.citySurveyMap;
  assert.deepEqual(imageCrop(extent,3390,2400), {x:0,y:0,width:3390,height:2400});
  assert.deepEqual(imageCrop(presets.river,3390,2400), {x:750,y:720,width:2120,height:1120});
  assert.deepEqual(imageCrop({minX:-110,maxX:94,minZ:-59,maxZ:82},3390,2400),
    {x:650,y:610,width:2040,height:1410});
});

test('coverage review only requires cases inside the saved manual survey boundary', () => {
  const {steps} = globalThis.cityExperiment;
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  draft.purposes = ['traffic'];
  draft.bounds = { ...globalThis.citySurveyMap.required };
  draft.surveyPoints = [
    {kind:'control',x:-80,z:-30},{kind:'control',x:-40,z:-10},{kind:'control',x:65,z:30},
    {kind:'check',x:-60,z:30},{kind:'check',x:66,z:-20},{kind:'check',x:72,z:40},
  ];
  for (const step of steps.slice(0,5)) {
    draft.answers.push(step.number === 1 ? 'manual' : step.options[0][0]);
    draft.tasks[step.number] = globalThis.cityFieldwork.requirements[step.number].map(([id]) => id);
    saveProgress(attempt, {draft, action:{step:step.number}});
  }
  draft.answers.push('all');
  draft.tasks[6] = ['bank','glare'];
  saveProgress(attempt, {draft, action:{step:6}});
  assert.deepEqual(attempt.records[5].tasks,['bank','glare']);
  assert.deepEqual(Object.keys(attempt.records[5].coverageAnswers),['bank','glare']);
  const {grade}=cityAssessment.coverage;
  assert.equal(grade(draft.bounds,correctCoverage,draft.tasks[6]).score,5);
  const missed={bank:{problem:['gap','shade'],method:['bank']},glare:{problem:['shade','glare'],method:['glare']}};
  assert.equal(grade(draft.bounds,missed,draft.tasks[6]).score,3);
  for(const id of ['bank','glare'])missed[id].method.unshift('same');
  assert.equal(grade(draft.bounds,missed,draft.tasks[6]).score,1);
  assert.equal(grade(draft.bounds,missed,[]).complete,false);
});

test('photo alignment requires three registered control points after the photo matching stage', () => {
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  const {steps, controlsCanLocate} = globalThis.cityExperiment;
  const {presets} = globalThis.citySurveyMap;
  const {requirements} = globalThis.cityFieldwork;
  draft.bounds = presets.block;
  draft.purposes = ['traffic'];
  draft.surveyPoints = fieldPoints;
  assert.equal(controlsCanLocate(fieldPoints.filter(point=>point.kind==='control'),draft.bounds),true);
  assert.equal(controlsCanLocate([{x:0,z:0},{x:20,z:20},{x:40,z:40}],draft.bounds),false);
  for (const step of steps.slice(0,6)) {
    draft.answers.push(step.number===1 ? 'block' : step.options[0][0]);
    draft.tasks[step.number] = requirements[step.number].map(([id])=>id);
    saveProgress(attempt,{draft,action:{step:step.number}});
  }
  draft.tasks[7] = ['stitched','gcp1','gcp2'];
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.tasks[7],draft.tasks[7]);
  draft.answers.push('anchored');
  assert.throws(()=>saveProgress(attempt,{draft,action:{step:7}}),/第 7 步/);
  draft.tasks[7].push('gcp3');
  saveProgress(attempt,{draft,action:{step:7}});
  assert.equal(attempt.records[6].tasks.length,4);
});

test('model generation saves finished textures before requiring AI refinement', () => {
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  const {steps} = globalThis.cityExperiment;
  const {requirements} = globalThis.cityFieldwork;
  draft.bounds = globalThis.citySurveyMap.presets.block;
  draft.purposes = ['traffic'];
  draft.surveyPoints = fieldPoints;
  for (const step of steps.slice(0,7)) {
    draft.answers.push(step.number === 1 ? 'block' : step.options[0][0]);
    draft.tasks[step.number] = requirements[step.number].map(([id]) => id);
    saveProgress(attempt, {draft, action:{step:step.number}});
  }
  draft.tasks[8] = ['products'];
  saveProgress(attempt, {draft});
  assert.deepEqual(attempt.draft.tasks[8], ['products']);
  draft.answers.push('surface');
  assert.throws(() => saveProgress(attempt, {draft, action:{step:8}}), /第 8 步/);
  draft.tasks[8].push('refined');
  saveProgress(attempt, {draft, action:{step:8}});
  assert.deepEqual(attempt.records[7].tasks, ['products','refined']);
});

test('quality review uses the measured checkpoints and requires the completed report', () => {
  const attempt = createAttempt();
  const draft = draftWithQuiz(attempt);
  const {steps,qualityChecks,surveyRows} = globalThis.cityExperiment;
  const {requirements} = globalThis.cityFieldwork;
  draft.bounds = globalThis.citySurveyMap.presets.block;
  draft.purposes = ['traffic'];
  draft.surveyPoints = fieldPoints;
  for (const step of steps.slice(0,8)) {
    draft.answers.push(step.number === 1 ? 'block' : step.options[0][0]);
    draft.tasks[step.number] = requirements[step.number].map(([id]) => id);
    saveProgress(attempt, {draft, action:{step:step.number}});
  }
  const checks = qualityChecks(draft.answers,fieldPoints,draft.bounds);
  assert.deepEqual(checks.map(({field})=>field),surveyRows(fieldPoints).filter(point=>point.kind==='check'));
  assert.ok(checks.every(({plane,height})=>plane>0&&plane<.05&&height>0&&height<.05));
  draft.tasks[9] = ['check2'];
  saveProgress(attempt, {draft});
  assert.deepEqual(attempt.draft.tasks[9], ['check2']);
  draft.tasks[9].push('check1','check3');
  draft.answers.push('plane');
  assert.throws(() => saveProgress(attempt, {draft, action:{step:9}}), /第 9 步/);
  draft.tasks[9].push('residuals');
  saveProgress(attempt, {draft, action:{step:9}});
  assert.deepEqual(attempt.records[8].tasks, ['check1','check2','check3','residuals']);
});

test('resetting any accessible step removes its suffix and preserves earlier records and data', () => {
  const { steps, modules, normalizeFlightSettings } = globalThis.cityExperiment;
  const draft = {
    ...createAttempt().draft,
    answers: steps.map(step => step.options[0][0]),
    choices: Object.fromEntries(steps.map(step => [step.number, step.options[0][0]])),
    tasks: Object.fromEntries(steps.map(step => [step.number, ['example-task']])),
    active: Object.fromEntries(modules.map(module => [module.id, module.end])),
    bounds: { ...globalThis.citySurveyMap.presets.river },
    pendingBounds: { ...globalThis.citySurveyMap.presets.block },
    purposes: ['traffic', 'water'],
    surveyPoints: fieldPoints,
    flightSettings: normalizeFlightSettings(),
    appliedFlightSettings: normalizeFlightSettings(),
    minute: 2,
  };
  const records = steps.map(step => ({ step: step.number, timeUsed: 12, repeatCount: 1 }));
  for (let number = 1; number <= steps.length; number++) {
    const attempt = { ...createAttempt(), draft: structuredClone(draft), records: structuredClone(records) };
    saveProgress(attempt, { resetStep: number });
    assert.deepEqual(attempt.draft.answers, draft.answers.slice(0, number - 1));
    assert.deepEqual(attempt.records, records.slice(0, number - 1));
    for (let earlier = 1; earlier < number; earlier++) {
      assert.deepEqual(attempt.draft.tasks[earlier], draft.tasks[earlier]);
      assert.equal(attempt.draft.choices[earlier], draft.choices[earlier]);
    }
    assert.ok(Object.keys(attempt.draft.tasks).every(key => Number(key) < number));
    assert.ok(Object.keys(attempt.draft.choices).every(key => Number(key) < number));
    assert.deepEqual(attempt.draft.bounds, number === 1 ? null : draft.bounds);
    assert.deepEqual(attempt.draft.pendingBounds, number === 1 ? null : draft.pendingBounds);
    assert.deepEqual(attempt.draft.purposes, number === 1 ? [] : draft.purposes);
    assert.deepEqual(attempt.draft.surveyPoints, number <= 4 ? [] : draft.surveyPoints);
    assert.deepEqual(attempt.draft.appliedFlightSettings, number <= 5 ? undefined : draft.appliedFlightSettings);
    assert.deepEqual(attempt.draft.flightSettings, number <= 5 ? undefined : draft.flightSettings);
    const current = modules.find(module => number >= module.start && number <= module.end);
    assert.equal(attempt.draft.active[current.id], number);
    assert.ok(Object.values(attempt.draft.active).every(value => value <= number));
    saveProgress(attempt, { resetStep: number });
    assert.equal(attempt.records.length, number - 1);
  }
});

test('step reset validates its boundary before mutating the attempt', () => {
  const attempt = createAttempt();
  const original = structuredClone(attempt);
  for (const resetStep of [0, -1, 2, 22, 1.5, '1', null]) {
    assert.throws(() => saveProgress(attempt, { resetStep }), /尚未开放/);
    assert.deepEqual(attempt, original);
  }
});

test('removing assembly migrates legacy progress and pending operations exactly once', () => {
  const { steps, migrateProgress, migrateProgressEntry } = globalThis.cityExperiment;
  const answers = steps.map(step => step.options[0][0]);
  const legacyAnswers = [...answers.slice(0,10), 'operations', ...answers.slice(10)];
  const old = {
    answers: legacyAnswers,
    choices: Object.fromEntries(legacyAnswers.map((value,index)=>[index+1,value])),
    tasks: Object.fromEntries(legacyAnswers.map((_,index)=>[index+1,['old-'+(index+1)]])),
    active: {'city-twin':11,'data-fusion':17,'situation-awareness':21},
    bounds: globalThis.citySurveyMap.presets.river,
  };
  const migrated = migrateProgress(old);
  assert.deepEqual(migrated.answers, answers);
  assert.equal(migrated.choices[11], legacyAnswers[11]);
  assert.deepEqual(migrated.tasks[11], ['old-12']);
  assert.equal(migrated.tasks[21], undefined);
  assert.equal(migrated.active['data-fusion'],16);
  assert.equal(migrated.active['situation-awareness'],20);
  assert.deepEqual(migrateProgress(migrated), migrated);
  assert.equal(old.answers.length,21);
  for (let completed=0; completed<=21; completed++) {
    const partial = migrateProgress({...old,answers:legacyAnswers.slice(0,completed)});
    assert.deepEqual(partial.answers, answers.slice(0,completed>10?completed-1:completed));
  }
  const entry=migrateProgressEntry({draft:old,action:{step:12,startedAt:123},resetStep:20});
  assert.equal(entry.action.step,11);
  assert.equal(entry.resetStep,19);
  assert.equal(entry.action.startedAt,123);
  assert.deepEqual(migrateProgressEntry(entry),entry);
  assert.equal(migrateProgressEntry({draft:old,action:{step:11}}).action,undefined);
  const attempt={...createAttempt(),draft:old,records:legacyAnswers.map((_,index)=>({source:index+1}))};
  assert.equal(currentAttempt([attempt]),attempt);
  assert.deepEqual(attempt.draft.answers,answers);
  assert.deepEqual(attempt.records[10],{source:12});
  assert.equal(attempt.records.length,20);
});
test('partial RTK occupations survive saves, cannot finish early and clear on reset', () => {
  const attempt=createAttempt(),draft=draftWithQuiz(attempt);
  draft.bounds={...citySurveyMap.presets.block};
  draft.purposes=['water'];
  for(const answer of ['block','base','transform']){
    const step=draft.answers.push(answer);
    draft.tasks[step]=cityFieldwork.requirements[step].map(([id])=>id);
    saveProgress(attempt,{draft,action:{step}});
  }
  draft.surveyPoints=fieldPoints.map((p,i)=>({...p,rtk:i===0}));
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.surveyPoints,draft.surveyPoints);
  draft.answers.push('field');
  draft.tasks[4]=['control'];
  assert.throws(()=>saveProgress(attempt,{draft,action:{step:4}}),/RTK/);
  for(const point of draft.surveyPoints) point.rtk=true;
  saveProgress(attempt,{draft,action:{step:4}});
  assert.equal(attempt.draft.answers.length,4);
  assert.deepEqual(attempt.draft.surveyPoints,draft.surveyPoints);
  saveProgress(attempt,{resetStep:4});
  assert.equal(attempt.draft.answers.length,3);
  assert.deepEqual(attempt.draft.surveyPoints,[]);
});
test('purpose and datum scores use the first submitted answers and reset only from the requested step', () => {
  const attempt=createAttempt();
  const draft={...structuredClone(attempt.draft),knowledge:{...correctKnowledge}};
  draft.purposeAnswer=['water','certainty'];
  draft.referenceAnswers=correctFrames;
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.purposes,['water']);
  assert.equal(attempt.draft.referenceAnswers,undefined);
  draft.bounds={...citySurveyMap.presets.block};
  draft.purposeAnswer=['traffic','water','facilities'];
  for(const answer of ['block','base']){
    const step=draft.answers.push(answer);
    draft.tasks[step]=cityFieldwork.requirements[step].map(([id])=>id);
    saveProgress(attempt,{draft,action:{step}});
  }
  assert.deepEqual(attempt.records[0].purposeAnswer,['water','certainty']);
  assert.equal(cityExperiment.purposeQuiz.grade(attempt.records[0].purposeAnswer,true).score,4);
  assert.equal(attempt.draft.referenceAnswers,undefined);
  draft.referenceAnswers={plane:'wgs84',height:'unknown'};
  saveProgress(attempt,{draft});
  assert.deepEqual(attempt.draft.referenceAnswers,{plane:'wgs84'});
  draft.answers.push('transform');
  draft.tasks[3]=cityFieldwork.requirements[3].map(([id])=>id);
  assert.throws(()=>saveProgress(attempt,{draft,action:{step:3}}),/两道题/);
  draft.referenceAnswers={...correctFrames};
  saveProgress(attempt,{draft,action:{step:3}});
  assert.deepEqual(attempt.records[2].referenceAnswers,{plane:'wgs84',height:'national85'});
  saveProgress(attempt,{resetStep:3});
  assert.equal(attempt.draft.referenceAnswers,undefined);
  assert.deepEqual(attempt.draft.purposeAnswer,['water','certainty']);
  saveProgress(attempt,{resetStep:1});
  assert.equal(attempt.draft.purposeAnswer,undefined);
  assert.deepEqual(attempt.draft.purposes,[]);
});
test('one RTK observation supplies the same pole-tip coordinates to field, desk, saved draft and downstream checks',()=>{
  const {simulateBaseline,reduceBaseline,surveyRows,completeSurvey,alignmentControls,qualityChecks}=cityExperiment;
  const bounds={...citySurveyMap.presets.block};
  const attempt=createAttempt(), draft=draftWithQuiz(attempt);
  draft.bounds=bounds;
  draft.purposes=['water'];
  const pins=fieldPoints.map(p=>({...p,rtk:false}));
  pins.unshift(pins.splice(3,1)[0]); // A student can plant a blue pin first.
  const fix=simulateBaseline(pins[0],2);
  const ground=reduceBaseline(fix);
  assert.equal(ground.X,pins[0].x);
  assert.equal(ground.Y,-pins[0].z);
  assert.equal(ground.H,Number(surveyRows(pins)[0].H.toFixed(2)));
  assert.equal(reduceBaseline({...fix,poleHeight:1}).H,Number((ground.H+1).toFixed(2)));
  assert.equal(completeSurvey(pins),pins);
  const measured=completeSurvey(pins,0,fix);
  assert.equal(measured[0].observation,fix);
  assert.ok(pins.every(p=>!p.rtk));
  for(const answer of ['block','base','transform','field']){
    const step=draft.answers.push(answer);
    if(step===4)draft.surveyPoints=measured;
    draft.tasks[step]=cityFieldwork.requirements[step].map(([id])=>id);
    saveProgress(attempt,{draft,action:{step}});
  }
  const kept=attempt.draft.surveyPoints;
  assert.deepEqual(kept,measured);
  const rows=surveyRows(kept);
  assert.deepEqual(rows.map(r=>r.measuredBy),['student',...Array(5).fill('team')]);
  assert.equal(rows[0].name,'检查点1');
  for(const axis of ['X','Y','H'])assert.equal(rows[0][axis],ground[axis]);
  assert.deepEqual(qualityChecks(draft.answers,kept,bounds)[0].field,rows[0]);
  assert.deepEqual(alignmentControls(kept,bounds,'field'),rows.filter(r=>r.kind==='control'));
  const previous=completeSurvey(pins.map((p,i)=>i===2?{...p,rtk:true}:p));
  assert.equal(previous[2].measuredBy,undefined);
  assert.equal(previous.filter(p=>p.measuredBy==='team').length,5);
});
