// The build prepends the shared course scripts and createIlabCore to this module.
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const { curriculumVersion, LabError, productionClient, createAttempt, currentAttempt, summary, progressOperation, courseOperations } =
  createIlabCore({ createHash, randomUUID });
const responseHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const sessionSeconds = 7 * 24 * 3600;
const operations = new Set(['session', 'progress', 'submit', 'report', 'result', 'restart']);
const json = (value, status = 200) => Response.json(value, { status, headers: responseHeaders });
const message = (text, status) => new Response(text, { status, headers: { ...responseHeaders, 'Content-Type': 'text/plain; charset=utf-8' } });
const digest = token => createHash('sha256').update(token).digest('hex');

async function enter(db, client, ticket) {
  const auth = await client.exchange(ticket);
  const key = client.appid + ':' + auth.un;
  const credentials = JSON.stringify({dis: auth.dis, original: auth.access_token, current: auth.access_token, expiresAt: auth.expires_time, count: 0});
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO ilab_students(student_key,username,credentials,attempt) VALUES(?,?,?,?)
      ON CONFLICT(student_key) DO UPDATE SET credentials=CASE
        WHEN json_extract(ilab_students.credentials,'$.original') = json_extract(excluded.credentials,'$.original')
        THEN json_set(ilab_students.credentials,'$.dis',json_extract(excluded.credentials,'$.dis'))
        ELSE excluded.credentials END`)
      .bind(key, auth.un, credentials, JSON.stringify(createAttempt())),
    db.prepare('DELETE FROM ilab_sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO ilab_sessions(digest,student_key,expires_at) VALUES(?,?,?)')
      .bind(digest(token), key, now + sessionSeconds * 1000),
  ]);
  return new Response(null, { status: 303, headers: { ...responseHeaders, Location: '/?entry=ilab',
    'Set-Cookie': 'city_ilab=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + sessionSeconds } });
}

async function readBody(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) throw new LabError('请求内容超过大小限制。', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new LabError('请求内容为空。');
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new LabError('请求内容超过大小限制。', 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function handleApi(request, url, op, db, client, title) {
  if (!operations.has(op)) throw new LabError('找不到实验接口。', 404);
  const read = op === 'result' || op === 'session';
  if (request.method !== (read ? 'GET' : 'POST')) throw new LabError('请求方式不受支持。', 405);
  if (!read && request.headers.get('Origin') !== url.origin) throw new LabError('请求来源不正确。', 403);
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)city_ilab=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && await db.prepare(`SELECT s.student_key,s.attempt,json_extract(s.credentials,'$.dis') AS dis FROM ilab_sessions c
    JOIN ilab_students s USING(student_key) WHERE c.digest=? AND c.expires_at>?`).bind(digest(token), Date.now()).first();
  if (!session) {
    if (op === 'session') return json({connected:false, attempt:null});
    throw new LabError('请从实验空间重新进入。', 401);
  }

  const previous = JSON.parse(session.attempt);
  if (op === 'session' && previous.curriculumVersion === curriculumVersion && previous.draft.stepVersion === 2) {
    return json({ connected:true, dis:session.dis || '', attempt:summary(previous) });
  }

  // Each request can reach a different isolate. Fence writes and upstream submissions by student.
  const key = session.student_key;
  const lease = randomUUID();
  const leaseMs = 120000;
  const now = Date.now();
  const row = await db.prepare(`UPDATE ilab_students SET lease=?,lease_until=? WHERE student_key=?
    AND lease_until<=? RETURNING username,credentials,attempt`).bind(lease, now + leaseMs, key, now).first();
  if (!row) throw new LabError('实验记录正在保存，请稍后重试。', 409);
  let attempt = JSON.parse(row.attempt);
  const student = {username:row.username, credentials:JSON.parse(row.credentials)};
  let credentialSnapshot = row.credentials;
  async function persist(archive) {
    const statements = [];
    if (archive) {
      statements.push(db.prepare(`INSERT OR IGNORE INTO ilab_history(origin_id,student_key,attempt)
        SELECT ?,student_key,? FROM ilab_students WHERE student_key=? AND lease=?`)
        .bind(archive.originId, JSON.stringify(archive), key, lease));
    }
    // A fresh login can rotate the credentials while an existing request is awaiting iLab.
    const next = JSON.stringify(student.credentials);
    statements.push(db.prepare(`UPDATE ilab_students SET attempt=?,lease_until=?,
      credentials=CASE WHEN credentials=? THEN ? ELSE credentials END WHERE student_key=? AND lease=?`)
      .bind(JSON.stringify(attempt), Date.now() + leaseMs, credentialSnapshot, next, key, lease));
    const changes = await db.batch(statements);
    if (!changes.at(-1).meta.changes) throw new LabError('实验记录已更新，请刷新。', 409);
    credentialSnapshot = next;
  }
  try {
    const prior = attempt;
    const priorVersion = prior.draft.stepVersion;
    attempt = currentAttempt([prior]);
    if (attempt !== prior || priorVersion !== attempt.draft.stepVersion) await persist(attempt !== prior ? prior : null);
    if (op === 'session') return json({connected:true, dis:session.dis || '', attempt:summary(attempt)});
    if (url.searchParams.get('originId') !== attempt.originId) throw new LabError('实验记录已变更，请刷新。', 409);
    const service = courseOperations(client, title, persist);
    switch (op) {
      case 'progress': {
        const bytes = await readBody(request, globalThis.cityReportData.requestLimit);
        let data;
        try { data = JSON.parse(new TextDecoder().decode(bytes)); }
        catch { throw new LabError('请求格式不正确。'); }
        if (progressOperation(attempt, data)) await persist();
        break;
      }
      case 'submit': await service.submit(student,attempt,url.searchParams.get('revision')); break;
      case 'report':
        await service.uploadReport(student, attempt, url.searchParams.get('filename'), () => readBody(request, 5 * 1024 * 1024));
        break;
      case 'result': {
        const found = await service.lookup(student, attempt);
        return json({found:Boolean(found), status:found?.status, score:found?.score, steps:found?.steps?.length,
          attachment:Boolean(found?.attachment), originId:attempt.originId});
      }
      case 'restart': {
        if (attempt.submission && attempt.submission.status !== 'complete') throw new LabError('请先确认成绩回传结果。', 409);
        const old = attempt;
        attempt = createAttempt();
        await persist(old);
        break;
      }
    }
    return json({attempt:summary(attempt)});
  } catch (error) {
    // A lost acknowledgement can leave a frozen submission awaiting reconciliation.
    if(error instanceof LabError && attempt.submission && ['submit','report'].includes(op) &&
        url.searchParams.get('originId')===attempt.originId){
      return json({error:error.message,code:error.code,attempt:summary(attempt)},error.status);
    }
    throw error;
  } finally {
    await db.prepare('UPDATE ilab_students SET lease=NULL,lease_until=0 WHERE student_key=? AND lease=?').bind(key, lease).run();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.toLowerCase().startsWith('/_worker.js')) return message('找不到资源。', 404);
    const entry = (url.pathname === '/entry' || url.pathname === '/') && url.searchParams.has('ticket');
    const api = url.pathname.startsWith('/api/');
    try {
      if (url.pathname === '/entry' && !entry) {
        return new Response(null, {status:302, headers:{ ...responseHeaders, Location:'/' + url.search }});
      }
      if (!entry && !api) return await env.ASSETS.fetch(request);
      if (!env.DB) throw new LabError('课程数据库尚未绑定，请联系课程管理员。', 503);
      const client = productionClient(env.ILAB_SECRET);
      if (entry) {
        if (request.method !== 'GET') throw new LabError('入口仅支持 GET。', 405);
        const tickets = url.searchParams.getAll('ticket');
        if (tickets.length !== 1 || !tickets[0] || tickets[0].length > 4096) throw new LabError('请从实验空间点击“我要做实验”进入。');
        return await enter(env.DB, client, tickets[0]);
      }
      return await handleApi(request, url, url.pathname.replace(/^\/api\/ilab\//, ''), env.DB, client, env.ILAB_TITLE);
    } catch (error) {
      const known = error instanceof LabError;
      const status = known ? error.status : 500;
      const text = known ? error.message : '实验服务暂时不可用，请联系课程管理员检查数据库和服务配置。';
      return api ? json({error:text, code:known ? error.code : null}, status) : message(text, status);
    }
  },
};
