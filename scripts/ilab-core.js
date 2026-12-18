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
    const coverage=cityAssessment.coverage;
    const coverageAnswers=lastAccessible>=6 && current>=6
      ? coverage.read(bounds,current===6?draft.coverageAnswers:undefined,attempt.draft.coverageAnswers)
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
    const objectAssets=lastAccessible>=10 ? cityRegistry.normalize(draft.objectAssets ?? attempt.draft.objectAssets,bounds) : [];
    if (action?.step===10 && !cityRegistry.complete(objectAssets)) {
      throw new LabError('请在第 10 步填写并挂接一栋楼和一座桥的数字身份证。');
    }
    const cleaningAnswers=lastAccessible>=14 && previous.length>=13
      ? cityAssessment.cleaning.read(current===14?draft.cleaningAnswers:undefined,attempt.draft.cleaningAnswers) : {};
    const inspectionBoxes=lastAccessible>=11 && previous.length>=10 ?
      cityInspection.readBoxes(draft.inspectionBoxes,attempt.draft.inspectionBoxes) : {};
    const surveyed=id=>inspectionBoxes[id] || attempt.draft.tasks?.[11]?.includes('found-'+id);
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
        : step.number===11 && Array.isArray(marks) ? [...new Set(marks)].filter(id=>expected.includes(id) &&
          (legacyInventory || (surveyed(id.slice(id.indexOf('-')+1)) && (!id.startsWith('logged-') || marks.includes(id.replace('logged-','found-'))))))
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
      if (action.step===6 && !old && !coverage.grade(bounds,coverageAnswers,tasks[6]).complete) {
        throw new LabError('请先完成第 6 步测区内各处的问题判断、补拍和验收。');
      }
      if (action.step===14 && !old && !cityAssessment.cleaning.grade(cleaningAnswers).complete) {
        throw new LabError('请在第 14 步完成温度补缺、视频帧去重和时间对齐。');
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
        ...(action.step===6 && Object.keys(coverageAnswers).length ? {coverageAnswers} : {}),
        ...(action.step===10 ? {objectAssets} : {}),
        ...(action.step===11 ? {inspectionBoxes} : {}),
        ...(action.step===14 && Object.keys(cleaningAnswers).length ? {cleaningAnswers} : {}),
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
      ...(Object.keys(coverageAnswers).length?{coverageAnswers}:{}),
      ...(streamTime?{streamTime}:{}),
      ...(streamPose?{streamPose}:{}),
      ...(fusionPose?{fusionPose}:{}),...(fusionJournal.length?{fusionJournal}:{}),
      ...(lastAccessible>=17&&cityScenarios.validDispatch(draft.fireDispatchAt)?{fireDispatchAt:draft.fireDispatchAt}:{}),
      ...(lastAccessible>=19&&cityScenarios.validDispatch(draft.floodDispatchAt)?{floodDispatchAt:draft.floodDispatchAt}:{}),
      ...(trafficDraft?{trafficDraft}:{}),...(trafficCase?{trafficCase}:{}),
      ...(writtenReport?{writtenReport}:{}),
      ...(lastAccessible>=20&&report?{report}:{}),
      ...(lastAccessible>=20&&cityScenarios.replay(draft.retest?.id,draft.retest?.missing)?{retest:{id:draft.retest.id,missing:draft.retest.missing}}:{}),
      ...(lastAccessible >= 10 ? {objectAssets} : {}),
      ...(lastAccessible >= 11 ? {inspectionBoxes} : {}),
      ...(Object.keys(cleaningAnswers).length ? {cleaningAnswers} : {}),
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
        :number===6 && records[index].coverageAnswers ? cityAssessment.coverage.grade(draft.bounds,records[index].coverageAnswers,tasks)
        :number===14 && records[index].cleaningAnswers ? cityAssessment.cleaning.grade(records[index].cleaningAnswers)
        :cityAssessment.mark(number,knowledgeAnswer,number===10 ? {bounds:draft.bounds,objectAssets:records[index].objectAssets??draft.objectAssets} : undefined);
      const evidence = result(number, draft.answers.slice(0, number), minute, draft.surveyPoints);
      const maxScore = cityScenarios.weights[index];
      const rubric=number===20 && tasks.includes('rerun') ? priorReportRubric : observations.rubric[number];
      const parts=number===20 && draft.writtenReport && !report ? cityAssessment.reportParts(draft.writtenReport) : null;
      const inspection=number===11 && !quiz && !tasks.includes('A') ? cityInspection.grade(tasks) : null;
      const score=parts ? parts.reduce((sum,p)=>sum+p.score,0) :
        quiz?.score ?? inspection?.score ?? (rubric?rubric.reduce((sum,[id,,points])=>sum+(tasks.includes(id)?points:0),0):maxScore);
      const evaluation=parts?'报告正文已填写 '+parts.filter(part=>part.chars).length+' / 3 节'
        :inspection?'正确框选 '+inspection.score+' / '+cityInspection.stations.length+' 台设备，实操 '+inspection.score+' 分'
        :quiz?.id==='coverage'?'首次判断正确 '+quiz.problems+' / '+quiz.items.length+'，补拍方式正确 '+quiz.methods+' / '+quiz.items.length+'，已完成验收'
        :quiz?.id==='cleaning'?quiz.items.map(item=>item.name+' '+item.score+' / 5 分').join('，')
        :quiz?.id==='identity'?'对象编号判断 '+quiz.theory+' / '+quiz.theoryMax+' 分，楼栋和桥梁建档 '+quiz.practice+' / '+cityAssessment.registryPoints+' 分'
        :quiz?'知识判断 '+quiz.theory+' / '+(maxScore-quiz.practice)+' 分，实操 '+quiz.practice+' 分'+
          (quiz.theory+quiz.practice<maxScore?'，建议复习'+(quiz.title||title):'，回答正确'):'已完成';
      return {
        seq:number,title,startTime,endTime,timeUsed,repeatCount,expectTime:cityAssessment.expectedSeconds[index],maxScore,score,evaluation,
        remarks:modules.find(m=>number>=m.start && number<=m.end).name,
        scoringModel:parts?'按报告正文完整性计分，实验原理 3 分、实验步骤 4 分、实验心得 3 分。空白章节不得分。'
          :quiz?.scoringModel ?? inspection?.scoringModel ?? (rubric?rubric.map(([,label,points])=>label+' '+points+' 分').join('、'):'完成该步训练任务并应用参数计 ' + maxScore + ' 分'),
        ext_data: { choice: options.find(([id]) => id === answer)[1], window: times[minute],
          ...(quiz?{[number===1?'purposeQuiz':number===3?'referenceQuiz':'knowledgeQuiz']:quiz}:{}),
          ...(parts?{reportSections:parts}:{}),
          ...(inspection?{inspection:{stationIds:inspection.ids,boxes:records[index].inspectionBoxes,score:inspection.score}}:{}),
          tasks, evidence, ...(number === 4 && answer === 'field' ? { surveyMeasurements: surveyRows(draft.surveyPoints ?? []) } : {}),
          ...(number === 5 && draft.appliedFlightSettings ? { flightSettings:draft.appliedFlightSettings } : {}),
          ...(number>=11&&number<=19 ? {observations:observations.evidence(number,tasks)}:{}),
          ...(number===13&&draft.streamTime?{streamTime:draft.streamTime}:{}),
          ...(number===20 && report ? {report:{...observations.replay(report.id,report.missing),...report}}:{}),
          ...(number===16 ? {datasets:observations.packages(),fusion:observations.fusionResult(draft.fusionJournal)}:{}),
          ...(number===19&&draft.floodDispatchAt?{floodDispatchAt:draft.floodDispatchAt,readings:observations.floodReadings}:{}),
          ...(number===18&&draft.trafficCase?.dispatchedAt?{trafficCase:draft.trafficCase,collisionVehicles:observations.collisionVehicles}:{}),
          ...(number===17&&draft.fireDispatchAt?{fireDispatchAt:draft.fireDispatchAt,fireReadings:observations.fireReadings}:{}),
          ...(number === 10 ? {objectAssets:records[index].objectAssets??draft.objectAssets??[]} : {}),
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
