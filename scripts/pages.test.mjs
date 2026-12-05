import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import build from './build-pages.cjs';

const source = build.workerSource();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const site = 'https://digitalcity-ideal.pages.dev';
const secret = 'fixture-only-secret';
const signature = value => createHash('md5').update(value + '110582' + secret).digest('hex').toUpperCase();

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
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  const env = { DB:binding(db), ILAB_SECRET:secret, ASSETS:{fetch:() => new Response('static')} };
  let submitted, uploads = 0, attached = false, refreshes = 0;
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
    assert.equal(params.get('filename'),'实验.pdf');
    assert.equal(new TextDecoder().decode(opts.body),'%PDF-fixture');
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
  draft.purposes = ['traffic'];
  draft.answers = ['block'];
  draft.bounds = citySurveyMap.presets.block;
  draft.tasks[1]=['bounds'];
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
  // Seed completed steps to exercise the real scorer and the upstream submit/report contracts.
  // Step-by-step evidence validation is covered by ilab.test.cjs.
  const stored = JSON.parse(db.prepare('SELECT attempt FROM ilab_students WHERE username=?').get('alice').attempt);
  const now = Date.now();
  for (const step of cityExperiment.steps) {
    stored.draft.answers[step.number-1] = step.options[0][0];
    stored.records[step.number-1] = {startTime:now-20000,endTime:now,minute:0,tasks:[],timeUsed:1,repeatCount:1};
  }
  db.prepare('UPDATE ilab_students SET attempt=? WHERE username=?').run(JSON.stringify(stored),'alice');
  const screenshot='data:image/jpeg;base64,'+readFileSync(new URL('../assets/inspection/river-bank.jpg',import.meta.url)).toString('base64');
  const writtenReport={principle:[{text:'空间定位'}],procedure:[{text:'读取水尺'},{image:screenshot},{text:'核对岸面刻度'}],reflection:[{text:'检查采样时间'}]};
  const savedReport=JSON.stringify({operationId:randomUUID(),revision:stored.revision,draft:{...stored.draft,writtenReport}});
  assert.ok(savedReport.length>64*1024);
  assert.equal((await post('progress',savedReport)).status,200);
  assert.deepEqual((await session(alice)).attempt.draft.writtenReport,writtenReport);
  assert.equal((await post('submit')).status,502);
  assert.equal((await post('submit')).status,200);
  assert.equal(uploads,1);
  assert.equal(refreshes,1);
  assert.equal(submitted.appid,'110582');
  assert.equal(submitted.username,'alice');
  assert.equal(submitted.steps.length,20);
  assert.equal(submitted.originId,originId);
  assert.equal((await session(alice)).attempt.submission.receipt,'result-id');
  assert.equal((await post('report','%PDF-fixture',alice,'&filename='+encodeURIComponent('实验.pdf'))).status,200);
  const checked = await (await get('/api/ilab/result?originId='+originId,alice)).json();
  assert.equal(checked.attachment,true);
  assert.equal(checked.found,true);
  assert.equal((await post('restart')).status,200);
  assert.notEqual((await session(alice)).attempt.originId,originId);
  assert.equal(db.prepare('SELECT origin_id FROM ilab_history').get().origin_id,originId);
});
