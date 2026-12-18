import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import build from './build-pages.cjs';

const source = build.workerSource();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const site = 'https://digitalcity-ideal.pages.dev';
const secret = 'fixture-only-secret';
const signature = value => createHash('md5').update(value + '110582' + secret).digest('hex').toUpperCase();

test('the Pages build loads the scene bundles and keeps the iLab entry and API routes', t => {
  const dir=mkdtempSync(join(tmpdir(),'city-pages-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  build.buildPages(dir);
  const read=file=>readFileSync(join(dir,file),'utf8');
  const html=read('index.html');
  const scripts=Array.from(html.matchAll(/<script src="([^"]+)"/g),m=>m[1]);
  assert.equal(scripts.length,2);
  assert.match(scripts[0],/^assets\/vendor\/three\./);
  assert.match(scripts[1],/^lab\.[a-f0-9]{12}\.js$/);
  for (const name of scripts) new Script(read(name),{filename:name});
  const styles=Array.from(html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g),m=>m[1]);
  assert.equal(styles.length,1);
  assert.match(read(styles[0]),/\.interactive-city/);
  assert.ok(existsSync(join(dir,'assets/station/studio.webp')));
  assert.ok(!existsSync(join(dir,'assets/survey-textures.js')));
  assert.equal(read('_worker.js'),source);
  const routes=JSON.parse(read('_routes.json'));
  for(const route of ['/','/entry','/api/*'])assert.ok(routes.include.includes(route));
});

// Run the same prepared statements and atomic batches as the D1 binding.
function binding(db) {
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      first: () => db.prepare(sql).get(...args),
      run: () => ({ meta:{ changes:db.prepare(sql).run(...args).changes } }),
    };
  }
  return { prepare, batch(statements) {
    db.exec('BEGIN');
    try {
      const result = statements.map(statement => statement.run());
      db.exec('COMMIT');
      return result;
    } catch (err) { db.exec('ROLLBACK'); throw err; }
  }};
}

test('production entry, private progress, resume, refresh, submit reconciliation, report and restart', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  const env = { DB:binding(db), ILAB_SECRET:secret, ASSETS:{fetch:() => new Response('static')} };
  let submitted, uploads = 0, attached = false, refreshes = 0, attachments = 0;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    // Workers using the project's compatibility date reject 'error' before issuing a request.
    if (opts.redirect === 'error') throw new TypeError('Invalid redirect value');
    assert.equal(opts.redirect, 'manual');
    assert.equal(url.origin, 'https://www.ilab-x.com');
    const path = url.pathname.slice('/open/api/v2/'.length);
    const params = url.searchParams;
    assert.ok(!url.href.includes(secret));
    if (path === 'token') {
      const ticket = params.get('ticket');
      assert.equal(params.get('appid'), '110582');
      assert.equal(params.get('signature'), signature(ticket));
      if (ticket === 'expired') return Response.json({code:3});
      if (ticket === 'moved') return Response.redirect('https://example.invalid/', 302);
      return Response.json({code:0, un:ticket.startsWith('B')?'bob':'alice', dis:ticket.startsWith('B')?'王同学':ticket==='A-second'?'李晓':' 李明 ', access_token:'original+/=', expires_time:Date.now()-1});
    }
    if (path === 'token/refresh') {
      assert.equal(params.get('signature'), signature('original+/='));
      assert.equal(params.get('access_token'), 'original+/=');
      refreshes++;
      return Response.json({code:0, access_token:'new+/=', expires_time:Date.now()+86400000});
    }
    assert.equal(params.get('access_token'), 'new+/=');
    if (path === 'data_upload') {
      assert.equal(opts.method, 'POST');
      assert.equal(opts.headers['Content-Type'],'application/json');
      submitted = JSON.parse(opts.body);
      uploads++;
      // Platform stored the result, but the transport lost the acknowledgement.
      throw Error('lost reply');
    }
    if (path === 'data_get') {
      assert.equal(params.get('signature'), signature('new+/='));
      return Response.json({data:submitted ? [{...submitted, id:'result-id', attachment:attached?'pdf':''}] : []});
    }
    assert.equal(path,'attachment_upload');
    assert.equal(params.get('originId'),submitted.originId);
    assert.equal(params.get('appid'),submitted.appid);
    assert.equal(params.get('filename'),'实验.pdf');
    assert.equal(new TextDecoder().decode(opts.body),'%PDF-fixture');
    if(++attachments===1)return Response.json({code:10});
    attached = true;
    return Response.json({code:0,id:'pdf-id'});
  });
  const get = (path, cookie, settings = {}) => worker.fetch(new Request(site + path, {headers:cookie?{Cookie:cookie}:{}, ...settings}),env);
  const entry = async (ticket, path = '/') => {
    const response = await get(path + '?' + new URLSearchParams({ticket,token:'legacy'}));
    assert.equal(response.status,303);
    assert.equal(response.headers.get('Location'),'/?entry=ilab');
    assert.match(response.headers.get('Set-Cookie'), /HttpOnly; Secure/);
    return response.headers.get('Set-Cookie').split(';')[0];
  };
  const session = async cookie => (await get('/api/ilab/session',cookie)).json();
  assert.equal((await get('/entry')).headers.get('Location'),'/');
  assert.equal(await (await worker.fetch(new Request(site+'/'),{ASSETS:env.ASSETS})).text(),'static');
  assert.deepEqual(await session(null),{connected:false,attempt:null});
  assert.equal(await (await get('/assets/a.js')).text(),'static');
  assert.equal((await get('/?ticket=expired')).status,401);
  const moved = await get('/?ticket=moved');
  assert.equal(moved.status,502);
  assert.match(await moved.text(), /重定向.*302/);
  assert.equal((await get('/entry?ticket=a&ticket=b')).status,400);
  assert.equal((await get('/api/ilab/unknown')).status,404);
  const missingSecret = await worker.fetch(new Request(site+'/?ticket=A'),{DB:env.DB});
  assert.equal(missingSecret.status,503);
  assert.match(await missingSecret.text(), /ILAB_SECRET/);
  assert.equal((await get('/_worker.js')).status,404);
  const missing = await worker.fetch(new Request(site+'/api/ilab/session'),{});
  assert.equal(missing.status,503);
  const alice = await entry('A+/=');
  const first = await session(alice);
  assert.equal(first.connected,true);
  assert.equal(first.dis,'李明');
  assert.doesNotMatch(JSON.stringify(first),/credentials|original\+|access_token/);
  const originId = first.attempt.originId;
  const post = (op, body, cookie=alice, extra='') => get('/api/ilab/'+op+'?originId='+originId+extra,null,{
    method:'POST', headers:{Cookie:cookie,Origin:site}, body});
  const draft = first.attempt.draft;
  draft.purposes = [...cityExperiment.purposeQuiz.correct];
  draft.purposeAnswer = [...draft.purposes];
  draft.answers = ['block'];
  draft.bounds = citySurveyMap.presets.block;
  draft.tasks[1]=['bounds'];
  t.mock.timers.tick(4300);
  const data = JSON.stringify({operationId:randomUUID(),revision:0,draft,action:{step:1}});
  assert.equal((await post('progress',data)).status,200);
  assert.equal((await post('progress',data)).status,200);
  assert.equal((await post('progress',JSON.stringify({...JSON.parse(data),operationId:randomUUID()}))).status,409);
  const returning = await session(await entry('A-second','/entry'));
  assert.equal(returning.dis,'李晓');
  assert.equal(returning.attempt.originId,originId);
  assert.deepEqual(returning.attempt.draft.answers,['block']);
  assert.equal(returning.attempt.revision,1);
  const bob = await entry('B');
  assert.equal((await session(bob)).dis,'王同学');
  assert.notEqual((await session(bob)).attempt.originId,originId);
  assert.equal((await post('progress',data,bob)).status,409);
  assert.equal((await post('submit')).status,400);
  // Work through the normal progress API. All three data-cleaning choices need correction.
  let stored=returning.attempt;
  for (const {number:n,options} of cityExperiment.steps.slice(1,19)) {
    t.mock.timers.tick(6500);
    const work=stored.draft;
    const question=cityAssessment.bank[n];
    if(question)work.knowledge[n]=question.correct;
    if(n===14)work.cleaningAnswers={temperature:['zero','previous'],duplicate:['both','first'],time:['arrival','second']};
    if(n===6)work.coverageAnswers={bank:{problem:['shade'],method:['bank']},corner:{problem:['occlusion'],method:['corner']},glare:{problem:['glare'],method:['glare']}};
    if(n===10)work.objectAssets=[{id:'B-39',kind:'building',name:'东岸居民楼',usage:'住宅',floors:5},
      {id:'BR-03',kind:'bridge',name:'临江桥',speed:30}];
    if(n===11)work.inspectionBoxes=Object.fromEntries(cityInspection.stations.map(({id,hotspot:[x,y,w,h]})=>[id,{x,y,w,h}]));
    if(n===3)work.referenceAnswers={plane:'cgcs2000',height:'national85'};
    if(n===4)work.surveyPoints=[['control',-112,-70],['control',70,-48],['control',45,85],
      ['check',70,35],['check',-115,29],['check',-112,-60]].map(([kind,x,z])=>({kind,x,z}));
    work.answers.push(options[0][0]);
    work.tasks[n]=cityFieldwork.requirements[n].map(([id])=>id);
    const reply=await post('progress',JSON.stringify({operationId:randomUUID(),revision:stored.revision,draft:work,action:{step:n}}));
    const saved=await reply.json();
    assert.equal(reply.status,200,'step '+n+' '+saved.error);
    stored=saved.attempt;
  }
  const screenshot='data:image/jpeg;base64,'+readFileSync(new URL('../assets/inspection/river-bank.jpg',import.meta.url)).toString('base64');
  const writtenReport={principle:[{text:'空间定位'}],procedure:[{text:'读取水尺'},{image:screenshot},{text:'核对岸面刻度'}],reflection:[{text:'检查采样时间'}]};
  const savedReport=JSON.stringify({operationId:randomUUID(),revision:stored.revision,draft:{...stored.draft,writtenReport}});
  assert.ok(savedReport.length>64*1024);
  assert.equal((await post('progress',savedReport)).status,200);
  assert.deepEqual((await session(alice)).attempt.draft.writtenReport,writtenReport);
  const final=(await session(alice)).attempt;
  assert.equal(final.draft.answers.length,19);
  assert.equal((await post('submit')).status,400);
  final.draft.answers.push(cityExperiment.steps[19].options[0][0]);
  final.draft.tasks[20]=['written'];
  t.mock.timers.tick(60000);
  const committed=await post('progress',JSON.stringify({operationId:randomUUID(),revision:final.revision,
    draft:final.draft,action:{step:20}}));
  assert.equal(committed.status,200);
  assert.equal((await post('submit',null,alice,'&revision='+final.revision)).status,409);
  assert.equal(uploads,0);
  const revision='&revision='+(final.revision+1);
  const uncertain=await post('submit',null,alice,revision);
  assert.equal(uncertain.status,502);
  assert.equal((await uncertain.json()).attempt.submission.status,'sending');
  const accepted=await post('submit',null,alice,revision);
  assert.equal(accepted.status,200);
  assert.equal((await accepted.json()).attempt.submission.score,97);
  assert.equal(uploads,1);
  assert.equal(refreshes,1);
  assert.equal(submitted.appid,'110582');
  assert.equal(submitted.username,'alice');
  assert.equal(submitted.steps.length,20);
  assert.equal(submitted.status,1);
  assert.equal(submitted.score,97);
  assert.equal(submitted.steps[9].score,4);
  assert.equal(submitted.steps[10].score,5);
  assert.equal(submitted.steps[10].ext_data.inspection.stationIds.length,5);
  assert.equal(submitted.steps[13].score,12);
  assert.deepEqual(submitted.ext_data,{knowledgeScore:26,practiceScore:61,reportScore:10});
  assert.equal(JSON.stringify(submitted).includes('data:image/jpeg'),false);
  assert.ok(submitted.steps.every((s,i)=>s.seq===i+1 && s.remarks && s.evaluation.length<=200 &&
    s.endTime-s.startTime===s.timeUsed*1000 &&
    s.scoringModel.length<=200 && s.startTime>=submitted.startTime && s.endTime<=submitted.endTime));
  assert.equal(submitted.originId,originId);
  assert.equal((await session(alice)).attempt.submission.receipt,'result-id');
  const attach=()=>post('report','%PDF-fixture',alice,'&filename='+encodeURIComponent('实验.pdf'));
  assert.equal((await attach()).status,502);
  assert.equal((await session(alice)).attempt.report,null);
  assert.equal((await attach()).status,200);
  assert.equal((await attach()).status,200);
  assert.equal(attachments,2);
  assert.equal(uploads,1);
  const checked = await (await get('/api/ilab/result?originId='+originId,alice)).json();
  assert.equal(checked.attachment,true);
  assert.equal(checked.found,true);
  assert.equal((await post('restart')).status,200);
  assert.notEqual((await session(alice)).attempt.originId,originId);
  assert.equal(db.prepare('SELECT origin_id FROM ilab_history').get().origin_id,originId);
});
