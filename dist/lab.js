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

async function ilabAction(operation, file) {
  try {
    if (!await flush()) throw new Error(syncError || '请先保存进度。');
    const parameters = new URLSearchParams({ originId: remote.originId });
    if (file) parameters.set('filename', file.name);
    const query = parameters.toString();
    if (operation === 'result') {
      const reply = await ilabRequest(operation + '?' + query);
      ilabMessage = reply.found ? '实验空间已查到记录，成绩 ' + reply.score + ' 分，步骤 ' + reply.steps + ' 条。'
        : '实验空间暂未查到本次实验结果。';
    } else {
      const { attempt } = await ilabRequest(operation + '?' + query, {
        method: 'POST', body: file,
      });
      remote = attempt;
      ilabMessage = operation === 'submit' ? '实验成绩已回传。' : 'PDF 实验报告已上传。';
    }
  } catch (error) {
    ilabMessage = error.message;
  }
  render();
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
      choices: data.choices && typeof data.choices === 'object' ? data.choices : {},
      active: data.active && typeof data.active === 'object' ? data.active : {},
      surveyPoints: cityExperiment.surveyPointsInBounds(data.surveyPoints, data.bounds),
      objectAssets:cityRegistry.normalize(data.objectAssets,data.bounds),
      flightSettings: data.flightSettings, appliedFlightSettings: data.appliedFlightSettings,
      minute: Number.isInteger(data.minute) && data.minute >= 0 && data.minute < times.length ? data.minute : 0,
    };
  } catch { saved = false; }
}
function save(action, resetStep) {
  if (remote) {
    if (remote.submission) return;
    pending.push({ operationId: crypto.randomUUID(), draft: JSON.parse(JSON.stringify(session)), action, resetStep });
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
  return Math.max(0, Math.min(module.end, session.answers.length) - module.start + 1);
}
function moduleLink(module) { return '#' + module.id; }

function revealCurrentStep() {
  const nav = root.querySelector('.step-nav');
  if (!nav || nav.scrollWidth <= nav.clientWidth) return;
  const track = nav.getBoundingClientRect();
  const step = nav.querySelector('[aria-current="step"]').getBoundingClientRect();
  if (step.left < track.left) nav.scrollLeft += step.left - track.left - 9;
  else if (step.right > track.right) nav.scrollLeft += step.right - track.right + 9;
}

function renderHome() {
  stepClock = undefined;
  root.innerHTML = `<header class="header"><div class="container topbar"><a href="#home" class="brand"><span>LAB</span>数字孪生城市实验室</a><a href="#modules">实验模块 ↓</a></div></header>
  <main class="container home">
    <section class="hero"><div class="hero-copy"><h1>数字孪生城市<br>虚拟仿真实验</h1>
    <p>构建城市数字孪生模型，关联居民楼、路口与河岸的现场观测，实现多源数据融合，并完成火情应急、交通拥堵监控与河岸水位异常预警等典型场景应用。</p><a class="button light" href="#modules">查看实验模块 ↓</a></div>
    <figure class="hero-preview"><img src="assets/city.webp" width="1360" height="870" alt="带建筑纹理、绿化和道路标线的教学街区俯视图"><figcaption>搭建完成后的样例街区</figcaption></figure></section>
    <section id="modules" class="modules"><div class="section-title"><h2>实验模块</h2><div class="module-actions"><p>共 ${steps.length} 步 · ${remote ? '已接入实验空间，可按学生账号恢复进度' : '本校实验 · 同一浏览器自动恢复进度'}</p>
    ${session.answers.length ? '<button type="button" id="restart">从空场景重做</button>' : ''}</div></div>
    <div class="cards">${modules.map(module => {
      const count = countComplete(module), total = module.end - module.start + 1;
      return `<article><div class="card-top"><span class="module-icon">${module.icon}</span><small>${count === total ? '已完成' : count ? count + ' / ' + total + ' 已完成' : '未开始'}</small></div>
      <h3>${module.name}</h3><p>${module.description}</p><a href="${moduleLink(module)}">进入实验 →</a></article>`;
    }).join('')}</div></section>
  </main>`;
  city ??= createCityView();
  city.root.hidden = false;
  root.querySelector('.hero-preview').prepend(city.root);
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
    session = { stepVersion: 2, answers: [], choices: {}, active: {}, tasks: {}, bounds: null, pendingBounds: null, purposes: [], surveyPoints: [], minute: 0 };
    save();
    location.hash = modules[0].id;
  });
  if (location.hash === '#modules') document.querySelector('#modules').scrollIntoView();
}

function downloadResults() {
  const observations=cityScenarios.forAttempt(session);
  const evidence = session.answers.map((answer, index) => ({
    step: index + 1,
    task: steps[index].title,
    setting: steps[index].options.find(([id]) => id === answer)?.[1],
    ...(index<10 ? {windows:times.map((time,minute)=>({
      time,...result(index+1,session.answers.slice(0,index+1),minute,session.surveyPoints),
    }))} : {tasks:session.tasks[index+1],observations:observations.evidence(index+1,session.tasks[index+1]),points:cityScenarios.weights[index]}),
  }));
  const data = JSON.stringify({ dataset: '滨水街区测绘实验', bounds: session.bounds, purposes: session.purposes || [], surveyMeasurements: cityExperiment.surveyRows(session.surveyPoints ?? []), flightSettings: session.appliedFlightSettings, objectAssets:session.objectAssets||[], streamTime:session.streamTime, datasets:session.answers.length>=16?observations.packages():undefined, fusion:session.answers.length>=16?observations.fusionResult(session.fusionJournal):undefined, ...(session.trafficCase?.dispatchedAt?{trafficResponse:{...session.trafficCase,vehicles:observations.collisionVehicles}}:{}), writtenReport:session.writtenReport, report:session.report?{...observations.replay(session.report.id,session.report.missing),...session.report}:undefined, evidence }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '孪生城市实验记录.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderTraining(module, message = '', cameraView, retainedResult, registrySelection) {
  const progress = session.answers.length;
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
  // An unfinished attempt may contain selections from the earlier two-reading exercise.
  if(number===19&&!done)for(const id of ['match','level','unknown'])completed.delete(id);
  const tasksDone = () => required.every(([id]) => completed.has(id)) &&
    (number !== 1 || Boolean(session.purposes?.length));
  let capturingFlight = false;
  const canApply = () => {
    if (scenario && done) return saveAndAdvance;
    if (locked || capturingFlight || !chosen) return false;
    if (number === 17 && fireIncident?.phase !== 'finished') return false;
    if (number === 18 && trafficPhase !== 'finished') return false;
    if (number === 19 && floodPhase !== 'finished') return false;
    return isFlight || tasksDone();
  };
  const applyText = () => saveAndAdvance ? '保存并进入下一步' : scenario ? (done?'已保存':'保存本步结果') : isFlight ? '开始飞行采集' : isCoverage ? '保存补采结果' : isDirty() ? '重新应用并更新场景' : '应用并更新场景';
  const nextNumber = number + 1;
  const nextModule = modules.find(item => nextNumber >= item.start && nextNumber <= item.end);
  const waitModule = modules.find(item => progress + 1 >= item.start && progress + 1 <= item.end);
  const currentSteps = steps.slice(module.start - 1, module.end);
  const isPhoto = number === 1 && !blocked;
  const locked = Boolean(remote?.submission);
  const delivered = remote?.submission?.status === 'complete';
  const hasDraft = () => !scenario && !isSources && !isReference && !isFieldSurvey && !isCoverage && !isAlignment && !isReconstruction && !isQuality && !isRegistry && !blocked && !locked &&
    (!done || isDirty()) && step.options.some(([id]) => id === chosen);
  const showingDraft = hasDraft();
  const stepIntro = `<div class="step-count">第 ${number} 步 · 共 ${steps.length} 步</div><h2>${step.title}</h2>${step.description ? `<p>${step.description}</p>` : ''}`;
  root.innerHTML = `<header class="header training"><div class="container topbar">
    <a href="#home">← 返回首页</a><h1>${module.name}</h1>
    <div class="step-actions">
    ${studentName ? '<span class="student-greeting"></span>' : ''}
    <button type="button" class="reset-step" id="reset-step"${locked || blocked ? ' disabled' : ''}>重置本步骤</button></div>
    <span class="save" role="status" data-ilab-save${syncError || !saved ? '' : ' hidden'}>${syncError || (!saved ? syncLabel() : '')}</span>
    ${remote ? '<button type="button" id="retry-save" hidden>重试保存</button>' : ''}</div></header>
  <main class="container workspace${isReport ? ' report-workspace' : ''}">
    <nav class="step-nav" aria-label="本模块步骤"><ol>${currentSteps.map(item => {
      const completed = item.number <= progress;
      return `<li><button type="button" data-step="${item.number}"${canView(item.number) ? '' : ' disabled'}${item.number === number ? ' aria-current="step"' : ''}
        ${completed ? `class="completed" aria-label="第 ${item.number} 步，${item.title}，已完成"` : ''}>
        <span class="step-badge"${completed ? ' aria-hidden="true"' : ''}>${completed ? '✓' : item.number}</span>
        <span>${item.title}</span></button></li>`;
    }).join('')}</ol></nav>
    ${isReport ? `<section class="controls report-sheet" aria-label="撰写实验报告">${stepIntro}<div id="written-editor"></div></section>` : `<section class="map" aria-label="教学样例街区">
      <div class="map-head"><strong>教学样例街区</strong>${isSources || isReference ? '<div class="source-views" role="group" aria-label="资料视图"></div>' : ''}${showingDraft && !isFlight ? '<span class="draft-label">浅红色 · 尚未应用</span>' : ''}${scenario&&(number>16||session.tasks[16]?.includes('packages'))?'<strong class="obs-ready">● 任务就绪</strong>':''}<span data-testid="stage">场景阶段 ${stage} / ${steps.length}</span></div>
      <div id="city-mount"></div><p id="operation-feedback" role="status" hidden></p>
      ${scenario || isReference || isFieldSurvey || isCoverage || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<div class="timeline"><strong>观测时间</strong>${Math.max(stage, showingDraft ? number : 0) < 13 ?
        '<span class="time-hint">接入观测后可回放</span>' : `<div>${times.map((time, minute) =>
          `<button type="button" data-minute="${minute}" aria-pressed="${minute === session.minute}">${time}</button>`).join('')}</div>`}</div>`}
    </section>`}
    <aside class="controls${isReport ? ' report-guide' : ''}" aria-label="${isReport ? '实验报告撰写要求' : '训练操作'}">
      ${isReport ? '<h2>实验报告撰写要求</h2><div id="written-guide"></div>' : stepIntro}
      ${isReport && !done ? '' : blocked ? `<div class="control-group"><p>请先完成前序搭建。当前场景显示你已完成的阶段。</p>
        <a class="button" href="${moduleLink(waitModule)}">继续第 ${progress + 1} 步 →</a></div>` :
        `<div class="control-group">
          ${scenario || isPhoto || isSources || isReference || isFieldSurvey || isCoverage || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<label for="choice">${step.label}</label>
          <select id="choice"${locked ? ' disabled' : ''}></select>`}
          ${isReport ? '' : '<div id="workbench"></div>'}
          ${isReport || isReference || isFieldSurvey || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<button class="button${isFlight ? ' flight-capture' : ''}" id="apply" type="button"${canApply() ? '' : ' disabled'}>
            ${isFlight ? '<span class="source-fill" aria-hidden="true"></span><span data-flight-label>' + applyText() + '</span>' : applyText()}</button>`}
          ${isFlight ? '<div id="flight-status"></div>' : ''}
          ${isReport || isReference || isFieldSurvey || isFlight || isAlignment || isReconstruction || isQuality || isRegistry ? '' : `<p class="notice" role="status">${message || (showingDraft && !isFlight ? '浅红色表示方案预览。完成本步操作后即可应用。' : '')}</p>`}
          ${done && nextModule && number<11 && (!isFieldSurvey || completed.has('control')) && (!isRegistry || ['building','bridge'].every(kind=>session.objectAssets?.some(asset=>asset.kind===kind))) && (!showingDraft || isFlight) ? `<button type="button" class="button secondary" id="next"${showingDraft ? ' hidden' : ''}>下一步 →</button>` : ''}
          ${done && !showingDraft && number === steps.length ? '<button type="button" class="button secondary" id="export">导出实验结果</button>' : ''}
          ${remote && done && !showingDraft && number === steps.length ? `<div class="control-group">
            ${delivered ? '<strong>成绩已回传实验空间</strong>' : '<button type="button" class="button" id="ilab-submit">' + (locked ? '重试回传' : '提交到实验空间') + '</button>'}
            <button type="button" class="button secondary" id="ilab-result">查询回传结果</button>
            ${delivered && !remote.report ? '<label for="ilab-pdf">实验报告（PDF，可选）</label><input type="file" id="ilab-pdf" accept=".pdf,application/pdf"><button type="button" class="button secondary" id="ilab-report">上传报告</button>' : ''}
            ${remote.report ? '<p>PDF 实验报告已上传</p>' : ''}
            <p id="ilab-feedback" role="status"></p></div>` : ''}
        </div>`}
    </aside>
  </main>`;
  const choiceSelect = root.querySelector('#choice');
  if (studentName) root.querySelector('.student-greeting').textContent = '你好，' + studentName;
  root.querySelector('#reset-step').addEventListener('click', () => {
    if (locked || blocked) return;
    const question = `是否重置 第${number}步 ${step.title}的实验？\n\n注意，一旦重置，本步骤及后续已完成的实验记录和数据将清空，本重置不影响前序步骤的实验内容。`;
    if (!confirm(question)) return;
    session = cityExperiment.resetStepProgress(session, number);
    if (number<=8) city?.clearAlignment({discard:true});
    stepClock = { step: number, startedAt: Date.now() };
    city?.setFlightFootprints([]);
    save(undefined, number);
    render('本步骤及后续实验记录已重置。');
    root.querySelector('#reset-step')?.focus();
  });
  if (choiceSelect) setChoiceOptions(choiceSelect, step.options, chosen);
  revealCurrentStep();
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
      if (isFlight) {
        button.querySelector('[data-flight-label]').textContent = capturingFlight ? '飞行采集中…' : applyText();
        button.toggleAttribute('data-imported', !capturingFlight && done && !isDirty() && completed.has('capture'));
      } else button.textContent = applyText();
    }
    const next = root.querySelector('#next');
    if (isFlight && next) next.hidden = capturingFlight || isDirty();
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
    if (persist) save(done && number===11 && tasksDone() ? stepClock : undefined);
    updateApplyState();
    if(scenario){
      drawScene();
      if(number===16&&completed.has('packages')&&!root.querySelector('.obs-ready')){
        const lamp=document.createElement('strong');lamp.className='obs-ready';lamp.textContent='● 任务就绪';root.querySelector('.map-head').append(lamp);
      }
    }
  }
  const photoUrl = i => i === 0 ? 'assets/survey-ortho-photo.jpg' : 'assets/survey-' + (i + 1) + '.jpg';
  function kit(body) {
    return { body, chosen, completed, record, signal, at, setMinute, visual: at(session.minute),
      paintFlight: footprints => city?.setFlightFootprints(footprints),
      flightSettings,
      statusHost: isFlight ? root.querySelector('#flight-status') : null,
      updateFlightSettings(settings) {
        flightSettings = session.flightSettings = settings;
        record('capture', {selected:false, persist:false});
        updateApplyState();
        drawScene();
      },
      saveFlightSettings: () => save(),
      locked,
      photoUrl,
      done, map:mount,
      trafficCase:()=>session.trafficCase,
      saveTrafficCase(value){
        if(locked||done||!mount.isConnected)return;
        session.trafficCase=observations.normalizeTrafficCase(value);save();
      },
      showTrafficPhase(phase){trafficPhase=phase;drawScene();updateApplyState();},
      pick:callback=>{pickScenario=callback;},
      focusStation,
      focusedStation:()=>stationFocus?.id,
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
  if (isPhoto) {
    function resetScopeDraft() {
      session.pendingBounds = null;
      delete session.choices[1];
      completed.clear();
      session.tasks[1] = [];
      save();
      updateApplyState();
      root.querySelector('#next')?.remove();
    }
    mountSurveyMap(mount, root.querySelector('#workbench'), {
      chosen, bounds: session.pendingBounds || session.bounds, appliedBounds: session.bounds, appliedChoice: session.answers[0], purposes: session.purposes || [], locked,
      onPurposesChange(purposes) {
        session.purposes = purposes;
        save();
        updateApplyState();
      },
      onInvalid: resetScopeDraft,
      onEditing: resetScopeDraft,
      onSelect({choice, bounds}) {
        if (locked) return;
        session.pendingBounds = bounds;
        session.choices[1] = choice;
        session.active[module.id] = 1;
        session.tasks[1] = ['bounds'];
        save();
        render('测区已圈定。应用后，后续模型将按此边界生成。');
      }
    });
  } else if (!isReport && !isReference && !isCoverage) {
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
  if (isSources) {
    mountSourceMaterials({
      body: root.querySelector('#workbench'), toolbar: root.querySelector('.source-views'),
      mount, cityRoot: city.root, completed, locked, record, drawScene,
    });
  }
  if (isReference) {
    mountReferenceWork({
      body: root.querySelector('#workbench'), toolbar: root.querySelector('.source-views'),
      mount, completed, done, locked, record,
      verify() {
        record('verified', { persist: false });
        applyStep();
      },
    });
  }
  if (isFieldSurvey) {
    mountFieldSurvey({
      body: root.querySelector('#workbench'), setPlacement: city.setSurveyPlacement, bounds: surveyBounds, points: surveyPoints, done:done && completed.has('control'), locked,
      savePoints(points) {
        surveyPoints = session.surveyPoints = points;
        save();
        drawScene();
      },
      finish() {
        record('control', {persist:false});
        applyStep();
      },
    });
  }
  if (isCoverage) {
    mountCoverageReview({
      mount, body: root.querySelector('#workbench'), bounds: surveyBounds, completed, record,
      flightChoice: session.answers[4], flightSettings: appliedFlight,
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
        session.surveyPoints=surveyPoints.filter(point=>point.kind==='check');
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
      body:root.querySelector('#workbench'),city,bounds:surveyBounds,cameraView,retainedResult,completed,done,locked,record,
      controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
      checks:cityExperiment.qualityChecks(session.answers,surveyPoints,surveyBounds),
      refined:session.tasks[8]?.includes('refined'),
      finish() {
        record('residuals',{persist:false});
        applyStep();
      },
    });
  } else if (isRegistry) {
    mountRegistryWork({
      body:root.querySelector('#workbench'),city,bounds:surveyBounds,cameraView,retainedResult,completed,done,locked,record,
      controls:cityExperiment.alignmentControls(surveyPoints,surveyBounds,session.answers[3]),
      refined:session.tasks[8]?.includes('refined'),records:session.objectAssets,
      initialSelection:registrySelection,
      saveRecords(records) { session.objectAssets=records;save(); },
      finish(id) { applyStep(id); },
    });
  }
  if (!blocked && !isReport) {
    updateApplyState();
    const body = root.querySelector('#workbench');
    if (scenario) monitoringWork.open(number, kit(body));
    else if (isFlight || (chosen && !locked && !isPhoto && !isSources && !isReference && !isFieldSurvey && !isCoverage && !isAlignment && !isReconstruction && !isQuality && !isRegistry)) {
      surveyWork.open(number, kit(body));
    }
  }
  if (isReport) {
    mountWrittenReport({
      editor:mount, guide:root.querySelector('#written-guide'), initial:session.writtenReport,
      locked, message, retest:()=>session.report, model:observations,
      async persist(report) {
        const finish = session.answers.length===19;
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
        const text='实验报告已保存。';
        if(!done && session.answers.length===20 && mount.isConnected)render(text);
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
        if (getFile && !file) {
          feedback.textContent = '请先选择 PDF 实验报告。';
          return;
        }
        event.currentTarget.disabled = true;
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
  async function applyStep(registrySelection) {
    if (!canApply() || !step.options.some(([id]) => id === chosen)) return;
    if(saveAndAdvance){
      if(!mount.isConnected||location.hash!==moduleLink(module))return;
      const previousActive=session.active;
      session.active={...previousActive,[module.id]:number,[nextModule.id]:nextNumber};
      if(!locked){
        if(!done)session.answers[number-1]=chosen;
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
      if(nextModule.id!==module.id)location.hash=moduleLink(nextModule);
      else render(undefined,{keepReconstruction:true});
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
      if(number<13){delete session.streamTime;delete session.streamPose;}
      if(number<16){delete session.fusionJournal;delete session.fusionPose;}
      if(number<17)delete session.fireDispatchAt;
      if(number<19)delete session.floodDispatchAt;
      if(number<18){delete session.trafficDraft;delete session.trafficCase;}
      delete session.retest;
      delete session.report;
      delete session.writtenReport;
      if (number < 4) session.surveyPoints = [];
      if (number < 10) delete session.objectAssets;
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
    render(isReference || isFieldSurvey || isFlight || isAlignment ? '' : isCoverage ? '测区内的补采结果已保存。' : isSources ? '三份资料已应用到本次工程。' : '已应用。查看三维场景中的变化。', {keepReconstruction:isReconstruction||isQuality||isRegistry,registrySelection:isRegistry?registrySelection:null});
    root.querySelector(isFlight ? '.flight-inspect' : isQuality ? '.quality-report-link' : isReference || isFieldSurvey || isAlignment || isReconstruction ? '#next' : '#apply')
      ?.focus({preventScroll:isReconstruction||isQuality||isRegistry});
  }
  root.querySelector('#apply')?.addEventListener('click', applyStep);
  root.querySelector('#next')?.addEventListener('click', () => {
    session.active[nextModule.id] = nextNumber;
    save();
    if (nextModule.id !== module.id) location.hash = nextModule.id;
    else render(undefined,{keepReconstruction:isReconstruction||isQuality||isRegistry});
  });
  root.querySelector('#export')?.addEventListener('click', downloadResults);
  root.querySelectorAll('[data-step]').forEach(button => {
    button.addEventListener('click', () => {
      setActive(module, Number(button.dataset.step));
      root.querySelector(`[data-step="${button.dataset.step}"]`)?.focus();
    });
  });
  root.querySelectorAll('[data-minute]').forEach(button => {
    button.addEventListener('click', () => {
      setMinute(Number(button.dataset.minute));
      render();
      root.querySelector(`[data-minute="${button.dataset.minute}"]`)?.focus();
    });
  });
}

function render(message,{keepReconstruction=false,registrySelection}={}) {
  const openRubric=root.querySelector('details[data-score-step][open]')?.dataset.scoreStep;
  const activeStep=()=>root.querySelector('.step-nav [aria-current="step"]')?.dataset.step;
  const previousStep=activeStep();
  const panelScroll=['.workspace > aside','.report-sheet','#city-mount'].map(selector=>
    [selector,root.querySelector(selector)?.scrollTop || 0]);
  const cameraView=city?.locatedCameraView();
  const retainedResult=keepReconstruction?city?.finishedReconstruction():null;
  if (!retainedResult) city?.clearAlignment();
  city?.setSurveyPlacement('');
  city?.setFlightFootprints([]);
  city?.setOperation?.(null);
  city?.attachCamera(null);
  const module = modules.find(item => location.hash === moduleLink(item));
  if (module) renderTraining(module, message, cameraView, retainedResult,registrySelection);
  else renderHome();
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
async function start() {
  const query = new URLSearchParams(location.search);
  const token = query.get('token');
  if (query.has('ticket')) {
    // A Pages entry should consume the ticket before serving HTML.
    if (location.protocol !== 'file:' && location.pathname !== '/entry') {
      location.replace('/entry' + location.search + location.hash);
    } else {
      root.textContent = '实验空间入口未能处理入场票据，请联系课程管理员检查入口服务。';
    }
    return;
  }
  const fromPlatform = query.get('entry') === 'ilab' || Boolean(history.state?.ilabOriginId);
  if (fromPlatform) {
    try {
      const connected = await ilabRequest('session');
      if (!connected?.connected || !connected.attempt ||
          (history.state?.ilabOriginId && history.state.ilabOriginId !== connected.attempt.originId)) {
        root.textContent = '本次实验空间会话已失效，请从课程页面重新进入。';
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
      root.textContent = error.message;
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
  window.addEventListener('resize', revealCurrentStep);
  render();
  if (remote && pending.length) void flush();
}
start().catch(() => {
  root.textContent = '无法打开实验。请通过本地文件或 HTTPS 地址访问。';
});
