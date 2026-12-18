'use strict';

const { modules, steps, times, result, visual, previewVisual, importedMaterials } = globalThis.cityExperiment;
const root = document.querySelector('#app');
let storageKey;
let session = { stepVersion: 2, answers: [], choices: {}, active: {}, tasks: {}, bounds: null, pendingBounds: null, purposes: [], surveyPoints: [], minute: 0 };
let saved = true;
let city;
let remote;
let studentName = '';
let pending = [];
let syncing;
let syncError = '';
let ilabMessage = '';
let stepClock;

function setChoiceOptions(select, options, savedValue = '') {
  select.required = true;
  const placeholder = new Option('请选择', '');
  placeholder.disabled = true;
  select.add(placeholder);
  for (const [value, label] of options) select.add(new Option(label, value));
  select.value = savedValue;
  if (select.selectedIndex === -1) select.value = '';
  return select;
}

function appendChoice(parent, label, options) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label + ' ';
  const select = document.createElement('select');
  wrapper.append(select);
  parent.append(wrapper);
  return setChoiceOptions(select, options);
}

async function ilabRequest(path, options) {
  const response = await fetch('/api/ilab/' + path, options);
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('实验接口未返回 JSON，请联系课程管理员检查 Pages 服务。');
  const data = await response.json();
  if (!response.ok) {
    if (data.attempt?.originId === remote?.originId && data.attempt?.submission) remote = data.attempt;
    throw new Error(data.error || '实验空间操作失败。');
  }
  return data;
}

function savePending() {
  try { localStorage.setItem(storageKey, JSON.stringify(pending)); }
  catch { /* 云端保存继续运行。 */ }
}

function syncLabel() {
  if (remote) return syncError || (pending.length ? '正在保存实验进度' : '实验进度已保存');
  return saved ? '本机自动保存' : '浏览器未能保存进度';
}

async function uploadPending() {
  syncError = '';
  while (pending.length) {
    const entry = pending[0];
    entry.revision ??= remote.revision;
    savePending();
    try {
      const { attempt } = await ilabRequest('progress?originId=' + remote.originId, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry),
      });
      remote = attempt;
    } catch (error) {
      syncError = error.message;
      break;
    }
    pending.shift();
    savePending();
  }
  const status = root.querySelector('[data-ilab-save]');
  if (status) {
    status.textContent = syncLabel();
    status.hidden = !syncError;
  }
  const retry = root.querySelector('#retry-save');
  if (retry) retry.hidden = !syncError;
  return !pending.length;
}

function flush() {
  syncing ??= uploadPending().finally(() => { syncing = undefined; });
  return syncing;
}

async function ilabAction(operation, file, handIn=false) {
  const originId=remote.originId;
  let finished=0;
  try {
    if (!await flush()) throw new Error(syncError || '请先保存进度。');
    if(remote.originId!==originId)return;
    const query = new URLSearchParams({originId});
    async function post(path,body) {
      const params=new URLSearchParams(query);
      if(path==='submit')params.set('revision',remote.revision);
      if(body) {
        if(body.size>5*1024*1024)throw new Error('报告超过 5 MiB，请压缩 PDF 后补传。');
        params.set('filename',body.name);
      }
      const {attempt}=await ilabRequest(path+'?'+params,{method:'POST',body});
      if(attempt?.originId!==originId || remote.originId!==originId)throw new Error('实验记录已变更，请刷新。');
      remote=attempt;
    }
    if (operation === 'result') {
      const reply = await ilabRequest(operation + '?' + query);
      ilabMessage = reply.found ? '实验空间'+(reply.status===1?'已完成':'未完成')+'，成绩 ' + reply.score + ' 分，步骤 ' + reply.steps + ' 条。'+(reply.attachment?'报告已接收。':'')
        : '实验空间暂未查到本次实验结果。';
    } else {
      if(operation==='submit')await post('submit');
      if (remote.submission?.status!=='complete')throw new Error('未确认成绩回执，请重试回传。');
      // Attach exactly the report whose grade was accepted. A failed attachment
      // can be retried independently without posting the completed result again.
      const draft=remote.draft;
      if(!remote.report && (file || draft.writtenReport)){
        const pdf=file || await writtenReportFile(draft.writtenReport,draft.report,cityScenarios.forAttempt(draft));
        await post('report',pdf);
      }
      ilabMessage='实验空间已接收成绩 '+remote.submission.score+' 分。'+(remote.report?'报告已上传。':'');
      if(handIn)finished=steps.length;
    }
  } catch (error) {
    // A broken browser connection can hide a successful server acknowledgement.
    // Check our own frozen record before offering a new submission.
    if(operation!=='result' && remote.originId===originId && !remote.report && !pending.length){
      try {
        const {attempt}=await ilabRequest('session');
        if(attempt?.originId===originId && attempt.submission)remote=attempt;
      } catch { /* Keep the original error and allow a later retry. */ }
    }
    if(operation!=='result' && remote.submission?.status==='complete' && remote.report){
      ilabMessage='实验空间已接收成绩 '+remote.submission.score+' 分。报告已上传。';
      if(handIn)finished=steps.length;
    } else {
      ilabMessage = (operation!=='result' && remote.submission?.status==='complete'?'成绩已回传，报告未上传。':'')+error.message;
    }
  }
  if(remote.originId===originId && root.dataset.step===String(steps.length))render('',{finished});
}

function restore(earlierKey) {
  try {
    const stored=localStorage.getItem(storageKey) ?? localStorage.getItem(earlierKey);
    const data=cityExperiment.resumeStationProgress(cityExperiment.reorderObservations(cityExperiment.migrateProgress(JSON.parse(stored||'null'))));
    if (!data || !Array.isArray(data.answers)) return;
    const answers = [];
    for (const [index, answer] of data.answers.entries()) {
      if (!steps[index]?.options.some(([id]) => id === answer)) break;
      answers.push(answer);
    }
    if(answers.length<data.answers.length&&answers.length>=10){
      const keep=values=>Object.fromEntries(Object.entries(values||{}).filter(([n])=>Number(n)<=answers.length));
      data.tasks=keep(data.tasks);data.choices=keep(data.choices);
      delete data.retest;delete data.report;delete data.writtenReport;
    }
    session = {
      stepVersion: 2, streamTime:cityScenarios.validTime(data.streamTime)?data.streamTime:undefined,streamPose:cityExperiment.streamPose(data.streamPose),
      fusionPose:cityExperiment.streamPose(data.fusionPose),fusionJournal:cityScenarios.normalizeFusionJournal(data.fusionJournal),
      fireDispatchAt:cityScenarios.validDispatch(data.fireDispatchAt)?data.fireDispatchAt:undefined,
      trafficCase:cityScenarios.normalizeTrafficCase(data.trafficCase),
      floodDispatchAt:cityScenarios.validDispatch(data.floodDispatchAt)?data.floodDispatchAt:undefined,
      trafficDraft:cityScenarios.forStartTime(data.streamTime).trafficDraft(data.trafficDraft), writtenReport:data.writtenReport, report:data.report || null, retest:data.retest || null, answers,
      purposes: cityExperiment.purposes.filter(([id]) => Array.isArray(data.purposes) && data.purposes.includes(id)).map(([id]) => id),
      tasks: data.tasks || {}, bounds: data.bounds || null, pendingBounds: data.pendingBounds || null,
      purposeAnswer:cityExperiment.purposeQuiz.read(data.purposeAnswer),
      referenceAnswers:cityExperiment.referenceQuiz.read(data.referenceAnswers),
      coverageAnswers:answers.length>=5 && data.coverageAnswers
        ? cityAssessment.coverage.read(data.bounds || citySurveyMap.presets[answers[0]],data.coverageAnswers) : undefined,
      cleaningAnswers:answers.length>=13 && data.cleaningAnswers ? cityAssessment.cleaning.read(data.cleaningAnswers):undefined,
      knowledge:cityAssessment.read(data.knowledge,answers.length+1),
      choices: data.choices && typeof data.choices === 'object' ? data.choices : {},
      active: data.active && typeof data.active === 'object' ? data.active : {},
      surveyPoints: cityExperiment.surveyPointsInBounds(data.surveyPoints, data.bounds),
      objectAssets:cityRegistry.normalize(data.objectAssets,data.bounds),
      inspectionBoxes:answers.length>=10?cityInspection.readBoxes(data.inspectionBoxes):undefined,
      flightSettings: data.flightSettings, appliedFlightSettings: data.appliedFlightSettings,
      minute: Number.isInteger(data.minute) && data.minute >= 0 && data.minute < times.length ? data.minute : 0,
    };
  } catch { saved = false; }
}
function save(action, resetStep) {
  if (remote) {
    if (remote.submission) return;
    // Stamp completion before queuing. Reconnecting later must not turn the
    // entire offline interval into time spent on the first unsent operation.
    pending.push({operationId:crypto.randomUUID(),draft:JSON.parse(JSON.stringify(session)),
      action:action && {...action,endedAt:Date.now()},resetStep});
    savePending();
    void flush();
    return;
  }
  try { localStorage.setItem(storageKey, JSON.stringify(session)); saved = true; }
  catch { saved = false; }
}
function setActive(module, number) {
  const streamPose=city?.scenePose(13);
  if(streamPose&&session.tasks[13]?.includes('stream'))session.streamPose=streamPose;
  const fusionPose=city?.scenePose(16);
  if(fusionPose&&session.answers[15]&&!remote?.submission)session.fusionPose=fusionPose;
  session.active[module.id] = number;
  save();
  render();
}
function countComplete(module) {
  return Math.max(0, Math.min(module.end, stationBoard.progressOf(session)) - module.start + 1);
}
function moduleLink(module) { return '#' + module.id; }

function visitTask(number) {
  const item = modules.find(m => number >= m.start && number <= m.end);
  if (!item || number > stationBoard.progressOf(session) + 1) return;
  if (location.hash === moduleLink(item)) return setActive(item, number);
  session.active[item.id] = number;
  save();
  location.hash = moduleLink(item);
}

function bindStepReset(number, blocked=false) {
  const button=root.querySelector('[data-use=reset]');
  button.disabled=blocked || Boolean(remote?.submission);
  const step=steps[number-1];
  button.title='重置当前步骤 · 第 '+number+' 步 '+step.title;
  const reset=()=>{
    if (button.disabled || remote?.submission) return;
    const question = `是否重置第 ${number} 步“${step.title}”？\n\n重置后，本步骤及后续步骤的实验记录和数据将清空，前序步骤的记录会保留。`;
    if (!confirm(question)) return;
    session=cityExperiment.resetStepProgress(session,number);
    stationStory.clear(storageKey);
    if (number<=8) city?.clearAlignment({discard:true});
    stepClock={step:number,startedAt:Date.now()};
    city?.setFlightFootprints([]);
    save(undefined,number);
    root.dataset.view='room';
    root.dataset.step='0';
    render('本步骤及后续实验记录已重置。');
    if (!root.querySelector('dialog[open], .station-talk')) root.querySelector('[data-use=reset]')?.focus();
  };
  button.addEventListener('click',reset);
  root.querySelector('#reset-step')?.addEventListener('click',reset);
}

function renderHome(lastStep) {
  stepClock = undefined;
  const progress=stationBoard.progressOf(session);
  stationGame.lobby(root, {modules, progress, remote:!!remote, countComplete, visitTask});
  const next=Math.min(steps.length,progress+1);
  bindStepReset(lastStep>0 && lastStep<=next ? lastStep : next);
  city ??= createCityView();
  city.root.hidden = false;
  const preview=root.querySelector('.hero-preview');
  preview.prepend(city.root);
  if (!city.root.dataset.modelReady) preview.querySelector('img').src='assets/city.webp';
  const bounds = citySurveyMap.extent;
  city.update({ stage: steps.length, answers: [], useRefinedModel: true }, null, 'preview');
  city.mountRefinedModel({ bounds, controls: cityExperiment.alignmentControls([], bounds) });
  root.querySelector('#restart')?.addEventListener('click', async () => {
    if (!confirm(remote ? '重新开始会创建新的实验记录。是否继续？' : '重新开始会清除本机的实验进度。是否继续？')) return;
    if (remote) {
      try {
        if (!await flush()) throw new Error(syncError);
        const { attempt } = await ilabRequest('restart?originId=' + remote.originId, { method: 'POST' });
        remote = attempt;
        history.replaceState({ilabOriginId:remote.originId}, '');
        storageKey = 'city-ilab:pending:' + attempt.originId;
        ilabMessage = '';
      } catch (error) { alert(error.message); return; }
    }
    city?.clearAlignment({discard:true});
    stationStory.clear(storageKey);
    session = { stepVersion: 2, answers: [], choices: {}, active: {}, tasks: {}, bounds: null, pendingBounds: null, purposes: [], surveyPoints: [], minute: 0 };
    save();
    location.hash = modules[0].id;
  });

}

function downloadResults() {
  const observations=cityScenarios.forAttempt(session);
  const assessment=cityAssessment.preview(session);
  const evidence = session.answers.map((answer, index) => ({
    step: index + 1,
    task: steps[index].title,
    setting: steps[index].options.find(([id]) => id === answer)?.[1],
    points:assessment.rows[index].points, maxScore:assessment.rows[index].max,
    quiz:assessment.rows[index].coverage || assessment.rows[index].cleaning || cityAssessment.mark(index+1,session.knowledge?.[index+1],session)||undefined,
    ...(index===0 && session.purposeAnswer?.length ? {purposeQuiz:cityExperiment.purposeQuiz.grade(session.purposeAnswer,true)} : {}),
    ...(index===2 && session.referenceAnswers?.plane ? {referenceQuiz:cityExperiment.referenceQuiz.grade(session.referenceAnswers,true)} : {}),
    ...(index<10 ? {windows:times.map((time,minute)=>({
      time,...result(index+1,session.answers.slice(0,index+1),minute,session.surveyPoints),
    }))} : {tasks:session.tasks[index+1],observations:observations.evidence(index+1,session.tasks[index+1])}),
  }));
  const data = JSON.stringify({ dataset: '滨水街区测绘实验', assessment, bounds: session.bounds, purposes: session.purposes || [], surveyMeasurements: cityExperiment.surveyRows(session.surveyPoints ?? []), flightSettings: session.appliedFlightSettings, objectAssets:session.objectAssets||[], inspectionBoxes:session.inspectionBoxes, streamTime:session.streamTime, datasets:session.answers.length>=16?observations.packages():undefined, fusion:session.answers.length>=16?observations.fusionResult(session.fusionJournal):undefined, ...(session.trafficCase?.dispatchedAt?{trafficResponse:{...session.trafficCase,vehicles:observations.collisionVehicles}}:{}), writtenReport:session.writtenReport, report:session.report?{...observations.replay(session.report.id,session.report.missing),...session.report}:undefined, evidence }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '孪生城市实验记录.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderTraining(module, message = '', cameraView, retainedResult, registrySelection, finished) {
  const previousStep=root.dataset.step;
  const progress = stationBoard.progressOf(session);
  const blocked = progress < module.start - 1;
  const active = session.active[module.id];
  const canView = number => Number.isInteger(number) && number >= module.start && number <= module.end && number <= progress + 1;
  const number = canView(active) ? active : Math.min(module.end, Math.max(module.start, progress + 1));
  if (!blocked && stepClock?.step !== number) stepClock = { step: number, startedAt: Date.now() };
  const step = steps[number - 1];
  const stage = blocked ? progress : Math.min(progress, number);
  const view = session.answers.slice(0, stage);
  const isSources = number === 2 && !blocked;
  const isReference = number === 3 && !blocked;
  const isFieldSurvey = number === 4 && !blocked;
  const isFlight = number === 5 && !blocked;
  const isCoverage = number === 6 && !blocked;
  const isAlignment = number === 7 && !blocked;
  const isReconstruction = number === 8 && !blocked;
  const isQuality = number === 9 && !blocked;
  const isRegistry = number === 10 && !blocked;
  const useRefinedModel = number > 10 && progress >= 8;
  const surveyBounds = session.bounds || citySurveyMap.presets[session.answers[0]] || citySurveyMap.extent;
  const displayBounds=number>=11&&!blocked?cityInspection.viewBounds(surveyBounds,number>=12&&number<=19):surveyBounds;
  let surveyPoints = cityExperiment.surveyPointsInBounds(session.surveyPoints, surveyBounds);
  const chosen = isSources ? (session.answers[1] || 'base')
    : isReference ? (session.answers[2] || 'transform')
    : isFieldSurvey ? (session.answers[3] || 'field')
    : isFlight ? (session.choices[5] || session.answers[4] || 'grid')
    : isCoverage ? (session.answers[5] || 'all')
    : isAlignment ? (session.answers[6] || 'anchored')
    : isReconstruction ? (session.answers[7] || 'surface')
    : isQuality ? (session.answers[8] || 'plane')
    : isRegistry ? 'transport'
    : number>=11 ? step.options[0][0]
    : session.choices[number] || session.answers[number - 1] || '';
  const done = stage === number;
  const scopePending = number === 1 && Boolean(session.pendingBounds);
  const {normalizeFlightSettings} = cityExperiment;
  const appliedFlight = normalizeFlightSettings(session.appliedFlightSettings);
  let flightSettings = normalizeFlightSettings(session.flightSettings || appliedFlight);
  const flightDirty = () => isFlight && Object.keys(appliedFlight).some(id => flightSettings[id] !== appliedFlight[id]);
  const isDirty = () => done && (chosen !== session.answers[number - 1] || scopePending || flightDirty());
  const scenario = number >= 11 && !blocked;
  const isReport = scenario && number === 20;
  const saveAndAdvance = scenario && number <= 19;
  let pickScenario=()=>{},stationFocus=null,fireIncident=null,trafficPhase=null,floodPhase=null;
  const initialPose=number===14?session.streamPose:number>=16&&number<=19?session.fusionPose:undefined;
  if(initialPose?.stationId)stationFocus={id:initialPose.stationId,mode:'locate'};
  let onlineCount=null;
  const observations=scenario?cityScenarios.forAttempt(session):null;
  const required = cityFieldwork.requirements[number].filter(([id]) =>
    !isCoverage || cityExperiment.coverageCasesForBounds(surveyBounds).includes(id)
  );
  const completed = new Set(isSources ? importedMaterials(session.tasks?.[number], done) : session.tasks?.[number] || []);
  const coverageAnswers=isCoverage && cityAssessment.coverage.read(surveyBounds,session.coverageAnswers);
  if(isCoverage && !done) {
    // An unfinished pre-update draft can have accepted photos but no decisions.
    for(const id of completed)if(cityAssessment.coverage.phase(id,coverageAnswers[id])!==2)completed.delete(id);
  }
  if(number===14 && !done) {
    const {items}=cityAssessment.cleaning.grade(session.cleaningAnswers);
    if(!items[0].complete || !items[1].complete)completed.delete('clean');
    if(!items[2].complete)completed.delete('align');
  }
  const showingFlightImage = isFlight && done && completed.has('capture') && !isDirty();
  // An unfinished attempt may contain selections from the earlier two-reading exercise.
  if(number===19&&!done)for(const id of ['match','level','unknown'])completed.delete(id);
  const tasksDone = () => required.every(([id]) => completed.has(id)) &&
    (number !== 1 || Boolean(session.purposes?.length && (done || session.purposeAnswer?.length)));
  let capturingFlight = false;
  const canApply = () => {
    if (scenario && done) return false;
    if (locked || showingFlightImage || capturingFlight || !chosen) return false;
    if (number === 17 && fireIncident?.phase !== 'finished') return false;
    if (number === 18 && trafficPhase !== 'finished') return false;
    if (number === 19 && floodPhase !== 'finished') return false;
    return isFlight || tasksDone();
  };
  const applyText = () => isPhoto ? '确认监测区域' : number===15 ? '保存并记录任务' : saveAndAdvance ? '保存并记录' : scenario ? (done?'已保存':'保存本步结果') : isFlight ? '确认航拍飞行参数' : isCoverage ? '保存补采结果' : isDirty() ? '重新应用并更新场景' : '应用并更新场景';
  const waitModule = modules.find(item => progress + 1 >= item.start && progress + 1 <= item.end);
  const isPhoto = number === 1 && !blocked;
  const locked = Boolean(remote?.submission);
  const delivered = remote?.submission?.status === 'complete';
  const hasDraft = () => !scenario && !isSources && !isReference && !isFieldSurvey && !isCoverage && !isAlignment && !isReconstruction && !isQuality && !isRegistry && !blocked && !locked &&
    (!done || isDirty()) && step.options.some(([id]) => id === chosen);
  const showingDraft = hasDraft();
  const stepIntro = `<h2 class="visually-hidden">${step.title}</h2>`;
  const game = stationGame.begin(root, {number, blocked, progress, step, locked, remote:!!remote, studentName,
    completion:isReport && done ? (remote
      ? delivered ? '实验成绩 '+remote.submission.score+' 分　'+(remote.report?'成绩和报告已回传':'成绩已回传，报告待补传') : '成绩待回传，请打开实验报告核对'
      : '交班完成　实验成绩 '+cityAssessment.preview(session).score+' 分') : '',
    saveWarning:syncError || (!saved ? syncLabel() : ''), visitTask});
  root.insertAdjacentHTML('beforeend', isSources
    ? `<main class="workspace archive" aria-label="${step.title}"><div id="city-mount"></div></main>`
    : `<main class="container workspace${isReport ? ' report-workspace' : ''}" aria-label="${step.title}">
    ${isReport ? `<section class="controls report-sheet" aria-label="撰写实验报告">${stepIntro}<div id="written-editor"></div></section>` : `<section class="map" aria-label="教学样例街区">
      <div class="map-head"><strong>教学样例街区</strong>${isReference ? '<div class="source-views" role="group" aria-label="资料视图"></div>' : ''}${showingDraft && !isFlight ? '<span class="draft-label">浅红色 · 尚未应用</span>' : ''}${scenario&&(number>16||session.tasks[16]?.includes('packages'))?'<strong class="obs-ready">● 任务就绪</strong>':''}<span data-testid="stage">场景阶段 ${stage} / ${steps.length}</span></div>
      <div id="city-mount"></div><p id="operation-feedback" role="status" hidden></p>
      ${scenario || isReference || isFieldSurvey || isCoverage || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<div class="timeline"><strong>观测时间</strong>${Math.max(stage, showingDraft ? number : 0) < 13 ?
        '<span class="time-hint">接入观测后可回放</span>' : `<div>${times.map((time, minute) =>
          `<button type="button" data-minute="${minute}" aria-pressed="${minute === session.minute}">${time}</button>`).join('')}</div>`}</div>`}
    </section>`}
    <section class="controls instrument${isReport ? ' report-guide' : ''}" aria-label="${isReport ? '实验报告撰写要求' : '训练操作'}">
      ${isReport ? '' : stepIntro}
      ${isReport && !done ? '' : blocked ? `<div class="control-group"><p>完成前序任务后，就可以进入${module.name}。</p>
        <a class="button" href="${moduleLink(waitModule)}">继续第 ${progress + 1} 步 →</a></div>` :
        `<div class="control-group">
          ${scenario || showingFlightImage || isPhoto || isReference || isFieldSurvey || isCoverage || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<label for="choice">${step.label}</label>
          <select id="choice"${locked ? ' disabled' : ''}></select>`}
          ${isReport ? '' : '<div id="workbench"></div>'}
          ${(saveAndAdvance && done) || showingFlightImage || isReport || isReference || isFieldSurvey || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<button class="button${isFlight ? ' flight-capture' : ''}" id="apply" type="button"${canApply() ? '' : ' disabled'}>
            ${isFlight ? '<span class="source-fill" aria-hidden="true"></span><span data-flight-label>' + applyText() + '</span>' : applyText()}</button>`}
          ${isFlight ? '<div id="flight-status"></div>' : ''}
          ${isReport || isReference || isFieldSurvey || isFlight || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<p class="notice" role="status">${message || (showingDraft && !isFlight ? '浅红色表示方案预览。完成本步操作后即可应用。' : '')}</p>`}
          ${done && !showingDraft && number === steps.length ? '<button type="button" class="button secondary" id="export">导出实验结果</button>' : ''}
          ${remote && done && !showingDraft && number === steps.length ? `<div class="control-group">
            ${delivered ? '<strong>成绩已回传实验空间</strong>' : locked?'<button type="button" class="button" id="ilab-submit">重试回传</button>':''}
            <button type="button" class="button secondary" id="ilab-result">查询回传结果</button>
            ${delivered && !remote.report ? '<button type="button" class="button" id="ilab-report">补传实验报告</button><details><summary>另选 PDF</summary><input type="file" id="ilab-pdf" aria-label="替换待上传的 PDF" accept=".pdf,application/pdf"></details>' : ''}
            ${remote.report ? '<p>PDF 实验报告已上传</p>' : ''}
            <p id="ilab-feedback" role="status"></p></div>` : ''}
        </div>`}
    </section>
  </main>`);
  const choiceSelect = root.querySelector('#choice');
  bindStepReset(number,blocked);
  if (choiceSelect) setChoiceOptions(choiceSelect, step.options, chosen);
  const mount = root.querySelector(isReport ? '#written-editor' : '#city-mount');
  const at = minute => {
    const aligning=isAlignment||isReconstruction||isQuality||isRegistry;
    return {
      ...(aligning ? visual(view.slice(0,6).concat(isAlignment?chosen:session.answers[6]),minute,surveyPoints)
        : hasDraft() ? previewVisual(view,[...view.slice(0,number-1),chosen],minute,surveyPoints) : visual(view,minute,surveyPoints)),
      scenario: scenario ? {number,tasks:session.tasks,retest:session.retest,stationFocus,onlineCount,initialPose,floodPhase,floodDispatchAt:session.floodDispatchAt,fireIncident,trafficPhase,trafficCase:session.trafficCase,fireEvent:observations.fireEvent,floodEvent:observations.floodEvent} : null,
      bounds: displayBounds,
      surveyPoints: isFlight || aligning ? [] : surveyPoints,
      aligning,
      useRefinedModel,
      cadBasemap: isFieldSurvey || isFlight,
      flightSettings: isFlight ? flightSettings : session.appliedFlightSettings,
    };
  };
  const road = null;
  function focusStation(id,mode,onArrival){
    stationFocus={id,mode};
    drawScene();
    city.focusStation(id,mode,onArrival);
  }
  function pickSceneTarget(id,...args){
    if(number>=13&&number<=19&&id.startsWith('sensor-')){
      focusStation(id.slice(7),'locate');
      if(number===16)pickScenario(id,...args);
    }else pickScenario(id,...args);
  }
  function drawScene() {
    if (!isReport && !isPhoto && !isReference && !isCoverage) city.update(at(session.minute), pickSceneTarget, 'training', road);
  }
  function setMinute(minute) {
    if (minute !== session.minute) {
      session.minute = minute;
      save();
    }
    drawScene();
    root.querySelectorAll('[data-minute]').forEach(button =>
      button.setAttribute('aria-pressed', String(Number(button.dataset.minute) === minute)));
  }
  function updateApplyState() {
    const button = root.querySelector('#apply');
    if (button) {
      button.disabled = !canApply();
      const close=root.querySelector('[data-use="close-tablet"]');
      if(close)close.disabled=capturingFlight;
      if (isFlight) {
        button.querySelector('[data-flight-label]').textContent = capturingFlight ? '飞行采集中…' : applyText();
      } else button.textContent = applyText();
    }
  }
  function signal(event) {
    if (!mount.isConnected) return;
    city?.setOperation?.({ ...event, step: number });
    const note = root.querySelector('#operation-feedback');
    note.hidden = !event.label;
    note.textContent = event.label || '';
  }
  function record(id, { selected = true, persist = true } = {}) {
    if (locked || !mount.isConnected || !required.some(([key]) => key === id) || completed.has(id) === selected) return;
    if (selected) completed.add(id);
    else completed.delete(id);
    session.tasks[number] = [...completed];
    if (number===11 && id.startsWith('logged-')) stationGame.prepare(number,session.tasks[11]);
    if (persist) save(done && number===11 && tasksDone() ? stepClock : undefined);
    updateApplyState();
    if(scenario){
      drawScene();
      if(number===16&&completed.has('packages')&&!root.querySelector('.obs-ready')){
        const lamp=document.createElement('strong');lamp.className='obs-ready';lamp.textContent='● 任务就绪';root.querySelector('.map-head').append(lamp);
      }
    }
  }
  function kit(body) {
    return { body, chosen, completed, record, signal, at, setMinute, visual: at(session.minute),
      paintFlight: footprints => city?.setFlightFootprints(footprints),
      flightSettings, showingFlightImage,
      statusHost: isFlight ? root.querySelector('#flight-status') : null,
      updateFlightSettings(settings) {
        flightSettings = session.flightSettings = settings;
        game.fieldGoal();
        record('capture', {selected:false, persist:false});
        updateApplyState();
        drawScene();
      },
      saveFlightSettings: () => save(),
      locked,
      photoUrl: () => citySurveyMap.orthophoto,
      done, map:mount,
      cleaningAnswers:session.cleaningAnswers,
      saveCleaning(answers){
        if(done||locked||!mount.isConnected)return;
        session.cleaningAnswers=answers;
        const {items}=cityAssessment.cleaning.grade(answers);
        if(items[0].complete && items[1].complete)record('clean',{persist:false});
        if(items[2].complete)record('align',{persist:false});
        save();
      },
      registerDevice(station,box){
        if(locked || !mount.isConnected || completed.has('logged-'+station.id))return;
        session.inspectionBoxes={...session.inspectionBoxes,[station.id]:box};
        record('found-'+station.id,{persist:false});
        record('logged-'+station.id);
      },
      trafficCase:()=>session.trafficCase,
      saveTrafficCase(value){
        if(locked||done||!mount.isConnected)return;
        session.trafficCase=observations.normalizeTrafficCase(value);save();
      },
      showTrafficPhase(phase){trafficPhase=phase;drawScene();updateApplyState();},
      pick:callback=>{pickScenario=callback;},
      focusStation,
      floodDispatchTime:()=>session.floodDispatchAt,
      dispatchFlood(){
        if(locked||done||session.floodDispatchAt||!mount.isConnected)return;
        session.floodDispatchAt=Date.now();save();
      },
      showFloodPhase(phase){floodPhase=phase;drawScene();updateApplyState();},
      dispatchTime:()=>session.fireDispatchAt,
      dispatchFire(){
        if(locked||session.fireDispatchAt||!mount.isConnected)return;
        session.fireDispatchAt=Date.now();save();
      },
      showFirePhase(phase){
        fireIncident={phase,startedAt:session.fireDispatchAt};
        mount.closest('.map').classList.toggle('fire-alert-frame',['alert','detail','notify','respond','treat'].includes(phase));
        drawScene();updateApplyState();
      },
      fusionJournal:()=>session.fusionJournal||[],
      logFusion(action){
        if(locked||done||!mount.isConnected)return;
        const previous=session.fusionJournal||[];
        const journal=observations.normalizeFusionJournal([...previous,{action,at:Date.now(),batchTime:observations.baseTime}]);
        if(journal.length===previous.length)return;
        session.fusionJournal=journal;
        if(action==='packages'){
          session.fusionPose=city.scenePose(16);
          record('packages',{persist:false});
        }
        save();
      },
      model:observations,
      streamTime:session.streamTime,
      finishStream(time){
        if(!locked){
          if(session.trafficDraft){
            const previous=cityScenarios.forStartTime(session.streamTime),next=cityScenarios.forStartTime(time);
            session.trafficDraft.times=[-1,0,1,2].filter(i=>session.trafficDraft.times.includes(previous.atMinute(i))).map(next.atMinute);
          }
          if(time!==session.streamTime&&session.fusionJournal?.length){
            if(session.tasks[16]?.includes('packages'))session.fusionJournal=observations.normalizeFusionJournal([
              ...session.fusionJournal,{action:'refresh',at:Date.now(),batchTime:time}]);
            else delete session.fusionJournal;
          }
          session.streamTime=time;
          session.streamPose=city.scenePose(13);
          record('stream',{persist:false});
          save();
        }
      },
      setOnlineCount(count){onlineCount=count;drawScene();updateApplyState();},
      showStreamOverview(){stationFocus=null;drawScene();city.showStreamOverview();},
      attachCamera: canvas => city?.attachCamera(canvas) };
  }
  const taskQuiz=!blocked && mountTaskQuiz({
    root,number,done,locked,knowledge:session.knowledge,
    saveChoice(choice) {
      session.knowledge={...session.knowledge,[number]:choice};
      save();
    }
  });
  let stepQuiz=['brief','dialogue'].includes(taskQuiz?.phase)?taskQuiz:undefined;
  if (isPhoto) {
    function resetScopeDraft() {
      session.pendingBounds = null;
      delete session.choices[1];
      completed.clear();
      session.tasks[1] = [];
      save();
      updateApplyState();
    }
    mountSurveyMap(mount, root.querySelector('#workbench'), {
      chosen, bounds: session.pendingBounds || session.bounds, appliedBounds: session.bounds, appliedChoice: session.answers[0], locked,
      onInvalid: resetScopeDraft,
      onEditing: resetScopeDraft,
      onSelect({choice, bounds}) {
        if (locked) return;
        session.pendingBounds = bounds;
        session.choices[1] = choice;
        session.active[module.id] = 1;
        session.tasks[1] = ['bounds'];
        save();
        render('测区已圈定。确认后，后续模型将按此边界生成。');
      }
    });
    stepQuiz=mountPurposeQuiz({
      root, body:root.querySelector('#workbench'), done, locked, answer:session.purposeAnswer,
      saveChoice(selected) {
        session.purposeAnswer=selected;
        session.purposes=cityExperiment.purposeQuiz.applied(selected);
        save();
        updateApplyState();
      }
    });
  } else if (!blocked && !isReport && !isSources && !isReference && !isFieldSurvey && !isCoverage && !showingFlightImage) {
    city ??= createCityView();
    city.root.hidden = false;
    mount.append(city.root);
    drawScene();
    if (useRefinedModel) {
      city.mountRefinedModel({
        bounds:displayBounds, controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
        retainedResult:Object.keys(displayBounds).every(key=>displayBounds[key]===surveyBounds[key])?retainedResult:null,
      });
    }
  }
  if (isReference) {
    stepQuiz=mountReferenceWork({
      root,answers:cityExperiment.referenceQuiz.read(session.referenceAnswers),
      saveChoice(id,answers) {
        if(done || locked || !mount.isConnected)return;
        session.referenceAnswers={...answers};
        record(id,{persist:false});
        save();
      },
      body: root.querySelector('#workbench'), toolbar: root.querySelector('.source-views'),
      mount, completed, done, locked, record,
      verify() {
        record('verified', { persist: false });
        applyStep();
      },
    });
  }
  let fieldSurvey;
  if (isFieldSurvey) {
    fieldSurvey=mountFieldSurvey({
      root, mount, body:root.querySelector('#workbench'), plan:stationGame.basePlan(), goal:game.fieldGoal,
      bounds:surveyBounds, points:surveyPoints, done:done && completed.has('control'), locked, saved:completed.has('control'),
      savePoints(points) {
        surveyPoints = session.surveyPoints = points;
        save();
      },
      finish() {
        record('control');
        reviewStep();
      },
    });
  }
  if (isCoverage) {
    mountCoverageReview({
      mount, body: root.querySelector('#workbench'), bounds: surveyBounds, completed, record,
      flightChoice: session.answers[4], flightSettings: appliedFlight,
      answers:coverageAnswers,
      saveAnswers(answers) {
        if(done || locked || !mount.isConnected)return;
        session.coverageAnswers=answers;
        save();
      },
      readOnly: done || locked,
    });
  }
  if (isAlignment) {
    const {alignmentControls}=cityExperiment;
    mountAlignmentWork({
      body:root.querySelector('#workbench'),city,bounds:surveyBounds,completed,done,locked,record,
      legacy:chosen!=='anchored',
      controls:alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
      finish: applyStep,
      reposition() {
        if (!confirm('重新布设控制点后需要按新点位重新拼接和连线。已保存的检查点和航片会保留。继续？')) return;
        session.surveyPoints=surveyPoints.filter(point=>point.kind==='check').map(p=>({...p,rtk:true}));
        session.tasks[4]=[];
        session.tasks[7]=[];
        setActive(module,4);
      },
    });
  } else if (isReconstruction) {
    mountReconstructionWork({
      body:root.querySelector('#workbench'),city,bounds:surveyBounds,cameraView,retainedResult,done,locked,
      controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
      textured:completed.has('products'),refined:completed.has('refined'),
      saveTexture() { record('products'); },
      finish() {
        record('products',{persist:false});
        record('refined',{persist:false});
        applyStep();
      },
    });
  } else if (isQuality) {
    mountQualityWork({
      mount,showGoal:()=>game.fieldGoal(null,'查看三处检查点的误差和质检结论'),
      body:root.querySelector('#workbench'),city,bounds:surveyBounds,cameraView,retainedResult,completed,done,locked,record,
      controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
      checks:cityExperiment.qualityChecks(session.answers,surveyPoints,surveyBounds),
      refined:session.tasks[8]?.includes('refined'),
      finish() {
        if (done) game.board();
        else applyStep();
      },
    });
  } else if (isRegistry) {
    mountRegistryWork({
      body:root.querySelector('#workbench'),city,bounds:surveyBounds,cameraView,retainedResult,completed,done,locked,record,
      controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
      refined:session.tasks[8]?.includes('refined'),records:session.objectAssets,
      initialSelection:registrySelection,
      saveRecords(records) { session.objectAssets=records;save(); },
      finish(id) {
        if (done) game.board();
        else applyStep(id);
      },
    });
  }
  if (!blocked && !isReport && !isSources) {
    updateApplyState();
    const body = root.querySelector('#workbench');
    if (scenario) monitoringWork.open(number, kit(body));
    else if (isFlight || (chosen && !locked && !isPhoto && !isReference && !isFieldSurvey && !isCoverage && !isAlignment && !isReconstruction && !isQuality && !isRegistry)) {
      surveyWork.open(number, kit(body));
    }
  }
  if (isReport) {
    mountWrittenReport({
      editor:mount, initial:session.writtenReport,locked,done,remote:!!remote,
      message, retest:()=>session.report, model:observations,
      assess:writtenReport=>cityAssessment.preview({...session,writtenReport}),
      async persist(report,handIn) {
        const finish = handIn && session.answers.length===19;
        const previousTasks=session.tasks[20];
        session.writtenReport=report;
        if(finish){
          session.tasks[20]=['written'];
          session.answers.push(chosen);
        }
        save(finish ? stepClock : undefined);
        if(remote ? !await flush() : !saved){
          if(finish&&!remote){
            session.answers.length=19;
            session.tasks[20]=previousTasks;
          }
          throw new Error(remote ? (syncError || '同步失败，请重试保存。') : '浏览器未能保存报告，可先导出 PDF 保留内容。');
        }
        const text=handIn||done?'实验报告已保存。':'草稿已保存，可继续填写。';
        if(handIn && mount.isConnected){
          if(remote)await ilabAction('submit',undefined,true);
          else render(text,{finished:number});
        }
        return text;
      }
    });
  }
  if (remote) {
    root.querySelector('[data-ilab-save]').textContent = syncLabel();
    const retry = root.querySelector('#retry-save');
    retry.hidden = !syncError;
    retry.addEventListener('click', () => void flush());
    const feedback = root.querySelector('#ilab-feedback');
    if (feedback) feedback.textContent = ilabMessage;
    function bindAction(id, action, getFile) {
      root.querySelector(id)?.addEventListener('click', event => {
        const file = getFile?.();
        if (getFile && !file && !remote.draft.writtenReport) {
          feedback.textContent = '请先选择 PDF 实验报告。';
          return;
        }
        root.querySelectorAll('.report-guide button').forEach(button=>button.disabled=true);
        feedback.textContent = '正在处理…';
        void ilabAction(action, file);
      });
    }
    bindAction('#ilab-submit', 'submit');
    bindAction('#ilab-result', 'result');
    bindAction('#ilab-report', 'report', () => root.querySelector('#ilab-pdf').files[0]);
  }
  choiceSelect?.addEventListener('change', event => {
    session.choices[number] = event.target.value;
    session.tasks[number] = [];
    session.active[module.id] = number;
    save();
    render();
    root.querySelector('#choice')?.focus();
  });
  function reviewStep() {
    taskQuiz.open(()=>{if(mount.isConnected) applyStep();});
  }
  async function applyStep(registrySelection,advanceOnClose=false) {
    if (!canApply() || !step.options.some(([id]) => id === chosen)) return;
    if (taskQuiz && taskQuiz.pending()) {
      return taskQuiz.open(()=> {
        if (mount.isConnected) void applyStep(registrySelection,advanceOnClose);
      });
    }
    if(saveAndAdvance){
      if(!mount.isConnected||location.hash!==moduleLink(module))return;
      const previousActive=session.active;
      session.active={...previousActive,[module.id]:number};
      if(!locked){
        session.answers[number-1]=chosen;
        if(number===13)session.streamPose=city.scenePose(13);
        if(number===16)session.fusionPose=city.scenePose(16);
        // Historical completions can have a different set of assessment criteria.
        save(tasksDone()?stepClock:undefined);
        if(!remote&&!saved){
          session.answers.length=progress;
          session.active=previousActive;
          render('浏览器未能保存本步结果，请启用本地存储后重试。',{keepReconstruction:true});
          return;
        }
      }
      if(advanceOnClose)return visitTask(number+1);
      render(undefined,{keepReconstruction:true,finished:number});
      return;
    }
    const resetLater = number < progress && isDirty();
    if (resetLater && !confirm('更改前序参数会清除后续计算结果。是否重新从这一步开始？')) return;
    if (isFlight) {
      const button = root.querySelector('#apply');
      capturingFlight = true;
      button.setAttribute('aria-busy','true');
      choiceSelect.disabled = true;
      root.querySelectorAll('.flight-parameters input').forEach(input => { input.disabled = true; });
      updateApplyState();
      await fillSourceProgress(button, 1350);
      if (!mount.isConnected) return;
    }
    if (resetLater) {
      if (number<=8) city?.clearAlignment({discard:true});
      session.answers.length = number - 1;
      session.knowledge = cityAssessment.read(session.knowledge,number);
      if(number<13){delete session.streamTime;delete session.streamPose;}
      if(number<16){delete session.fusionJournal;delete session.fusionPose;}
      if(number<17)delete session.fireDispatchAt;
      if(number<19)delete session.floodDispatchAt;
      if(number<18){delete session.trafficDraft;delete session.trafficCase;}
      delete session.retest;
      delete session.report;
      delete session.writtenReport;
      if (number < 4) session.surveyPoints = [];
      if (number < 3) delete session.referenceAnswers;
      if (number < 6) delete session.coverageAnswers;
      if (number < 10) delete session.objectAssets;
      if (number < 11) delete session.inspectionBoxes;
      if (number < 14) delete session.cleaningAnswers;
      if (number < 5) {
        delete session.flightSettings;
        delete session.appliedFlightSettings;
      }
      for (const store of [session.tasks, session.choices]) {
        for (const key of Object.keys(store)) if (Number(key) > number) delete store[key];
      }
      for (const id of Object.keys(session.active)) if (session.active[id] > number) delete session.active[id];
    }
    if (number === 1) {
      session.bounds = session.pendingBounds || session.bounds || { ...citySurveyMap.presets[chosen] };
      session.pendingBounds = null;
    }
    if (isFlight) {
      session.appliedFlightSettings = flightSettings;
      record('capture', {persist:false});
    }
    session.answers[number - 1] = chosen;
    session.active[module.id] = number;
    save(stepClock);
    stepClock = { step: number, startedAt: Date.now() };
    if(advanceOnClose && (saved || remote))return visitTask(number+1);
    render(isReference || isFieldSurvey || isFlight || isAlignment ? '' : isCoverage ? '测区内的补采结果已保存。' : isSources ? '三份资料已应用到本次工程。' : '已应用。查看三维场景中的变化。', {keepReconstruction:isReconstruction||isQuality||isRegistry,registrySelection:isRegistry?registrySelection:null,finished:!done || resetLater ? number : 0});
    root.querySelector(isFlight ? '[data-use="close-tablet"]' : isQuality ? '[data-quality-next]' : '#apply')
      ?.focus({preventScroll:isReconstruction||isQuality||isRegistry});
  }
  root.querySelector('#apply')?.addEventListener('click', applyStep);
  if (!blocked) stationGame.prepare(number,session.tasks[11]);
  game.mount({finished: saved ? finished : 0, city, surveyBounds, fieldSurvey, stepQuiz,
    surveyPoints,
    showModel(host,previous,signal) {
      const area=previous<11 ? surveyBounds : cityInspection.viewBounds(surveyBounds,previous>=12);
      // The report has no map of its own, including when opened from a saved attempt.
      if (isReport) {
        city ??= createCityView();
        city.update({stage:previous,answers:view.slice(0,previous),bounds:area,useRefinedModel:true},null);
        city.mountRefinedModel({bounds:area,controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3])});
      }
      const prior=previous>=11 ? {
        number:previous,tasks:session.tasks,
        floodPhase:previous===19?'finished':null,floodDispatchAt:session.floodDispatchAt,
        floodEvent:observations.floodEvent,fireEvent:observations.fireEvent,
      } : null;
      let marks=[];
      if (previous===7 || previous===9) {
        marks=surveyPoints.filter(p=>p.kind===(previous===7?'control':'check'))
          .map(({x,z,kind})=>({position:[x,citySurveyMap.surveySurface(x,z).elevation,z],kind}));
      } else if (previous===10) {
        const ids=new Set((session.objectAssets||[]).map(item=>item.id));
        marks=cityRegistry.objects(area).filter(item=>ids.has(item.id))
          .map(({x,y,z,h})=>({position:[x,y+h,z],kind:'registered'}));
      } else if (previous>=11) {
        marks=cityInspection.rows(new Set(session.tasks[11])).map(site=>({
          position:site.kind==='alarm'?site.anchor:site.position,
          kind:previous>=13?'online':'registered',
        }));
      }
      return city?.showOnDesk(host,previous,area,prior,marks,signal);
    },
    story: {
      intro:number===1 && !progress && !scopePending && !session.purposeAnswer?.length,
      resume:!previousStep,
      scope:session.answers[0],
      reposition:number===4 && session.answers[3]==='field' && !completed.has('control'),
      key:storageKey
    },
    leaveTablet(putAway) {
      if(capturingFlight || !mount.isConnected)return;
      if(isReport || (number===15 && taskQuiz?.pending()))return putAway();
      if(done && !isDirty() && (!isFlight || completed.has('capture')))return visitTask(number+1);
      // Closing may commit an already finished task, never trigger a capture
      // or bypass a required operation.
      if(!isFlight && !done && tasksDone() && canApply() && root.querySelector('#apply')){
        return applyStep(null,true);
      }
      return putAway();
    },
    resumeReview:(isSources || isFieldSurvey) && !locked && !done && tasksDone() ? reviewStep : null,
    collectMaterials() {
      if (!isSources || locked || done || !mount.isConnected) return;
      // Persist the returned folder separately from the graded step.
      if (!tasksDone()) {
        for (const [id] of cityExperiment.materials) record(id, {persist:false});
        save();
      }
      reviewStep();
    }
  });
  root.querySelector('#export')?.addEventListener('click', downloadResults);
  root.querySelectorAll('[data-minute]').forEach(button => {
    button.addEventListener('click', () => {
      setMinute(Number(button.dataset.minute));
      render();
      root.querySelector(`[data-minute="${button.dataset.minute}"]`)?.focus();
    });
  });
}

function render(message,{keepReconstruction=false,registrySelection,finished=0}={}) {
  const openRubric=root.querySelector('details[data-score-step][open]')?.dataset.scoreStep;
  const activeStep=()=>root.dataset.step;
  const previousStep=activeStep();
  const panelScroll=['.instrument','.report-sheet','#city-mount'].map(selector=>
    [selector,root.querySelector(selector)?.scrollTop || 0]);
  const cameraView=city?.locatedCameraView();
  const retainedResult=keepReconstruction?city?.finishedReconstruction():null;
  if (!retainedResult) city?.clearAlignment();
  city?.setSurveyPlacement('');
  city?.setFlightFootprints([]);
  city?.setOperation?.(null);
  city?.attachCamera(null);
  const module = modules.find(item => location.hash === moduleLink(item));
  if (module) renderTraining(module, message, cameraView, retainedResult,registrySelection,finished);
  else renderHome(Number(previousStep));
  if(openRubric){
    const rubric=root.querySelector('details[data-score-step]');
    if(rubric?.dataset.scoreStep===openRubric)rubric.open=true;
  }
  if(previousStep && previousStep===activeStep()){
    for(const [selector,top] of panelScroll){
      const panel=root.querySelector(selector);
      if(panel && top) panel.scrollTop=top;
    }
  }
}
function loading(message,fraction) {
  loader.querySelector('p').textContent=message;
  loader.style.setProperty('--ready',fraction);
}
async function start() {
  loader.dataset.started='true';
  const query = new URLSearchParams(location.search);
  const token = query.get('token');
  if (query.has('ticket')) {
    // A Pages entry should consume the ticket before serving HTML.
    if (location.protocol !== 'file:' && location.pathname !== '/entry') {
      location.replace('/entry' + location.search + location.hash);
    } else {
      openFailed('实验空间入口未能处理入场票据，请联系课程管理员检查入口服务。',false);
    }
    return;
  }
  const fromPlatform = query.get('entry') === 'ilab' || Boolean(history.state?.ilabOriginId);
  if (fromPlatform) {
    try {
      loading('正在连接实验空间，恢复实验进度',.2);
      const connected = await ilabRequest('session');
      if (!connected?.connected || !connected.attempt ||
          (history.state?.ilabOriginId && history.state.ilabOriginId !== connected.attempt.originId)) {
        openFailed('本次实验空间会话已失效，请从课程页面重新进入。',false);
        return;
      }
      remote = connected.attempt;
      studentName = typeof connected.dis === 'string' ? connected.dis.trim() : '';
      // Bind reloads to this history entry, never to other visits in the same browser.
      history.replaceState({ilabOriginId:remote.originId}, '', location.pathname + location.hash);
      storageKey = 'city-ilab:pending:' + remote.originId;
      try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
        if (!remote.submission && Array.isArray(stored)) pending = stored.map(cityExperiment.migrateProgressEntry);
      } catch { /* 以服务端记录恢复。 */ }
      session = cityExperiment.migrateProgress(pending.at(-1)?.draft || remote.draft);
      window.addEventListener('online', () => void flush());
    } catch (error) {
      openFailed(error.message);
      return;
    }
  } else {
    let identity = query.get('demo') === '1' ? 'demo' : '';
    if (token) {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      identity = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    }
    try {
      if (identity) sessionStorage.setItem('city-lab-identity', identity);
      else identity = sessionStorage.getItem('city-lab-identity');
    } catch { /* Some browsers disallow storage for local files. */ }
    storageKey = 'city-lab:stations-v1:' + (identity || 'demo');
    if (token) {
      try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* local file */ }
    }
    restore('city-lab:survey-v1:' + (identity || 'demo'));
  }
  window.addEventListener('hashchange', () => {
    if (remote) history.replaceState({ilabOriginId:remote.originId}, '');
    render();
    if (location.hash !== '#modules') window.scrollTo(0, 0);
  });
  const next=Math.min(steps.length,stationBoard.progressOf(session)+1);
  const home=!modules.some(item=>location.hash===moduleLink(item));
  const assets=stationGame.prepare(next,session.tasks[11]);
  loading('正在准备测绘工具和街区图纸',.4);
  if (home) root.inert=true;
  // Let the browser paint the loading scene before initializing WebGL.
  await new Promise(resolve=>requestAnimationFrame(resolve));
  if(next<=4) stationGame.basePlan();
  render();
  if (remote && pending.length) void flush();
  loading(home?'正在搭建三维街区':'正在恢复实验现场',.68);
  // A slow background image should never leave the application locked.
  const ready=home&&city?city.firstPreview:Promise.resolve();
  let timeout;
  await Promise.race([
    Promise.all([assets,ready]),
    new Promise(resolve=>{timeout=setTimeout(resolve,12000);}),
  ]);
  clearTimeout(timeout);
  loading('正在进入实验',1);
  await new Promise(resolve=>requestAnimationFrame(resolve));
  root.inert=false;
  clearTimeout(slowLoad);
  loader.remove();
}
start().catch(() => {
  openFailed('无法打开实验。请通过本地文件或 HTTPS 地址访问。');
});
