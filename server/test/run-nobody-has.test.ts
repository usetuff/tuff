import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { AddressInfo } from 'node:net'
import { serve } from '@hono/node-server'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { closeRealtime } from '../src/realtime.js'
import { startSession } from '../src/auth/flows.js'
import { addPerson, asWorker, closeDb, makeOwner, makeProject } from './helpers.js'

/*
 * A run nobody has. A claim cut off as
 * its run is taken leaves the run waiting, not running for good; and a run
 * that no hello names for five minutes, while hellos keep coming, is closed.
 * A live run — named, asked to pause, quiet for hours — is neither, and one
 * a runner was heard of on never goes back to the queue.
 */

RUNNER.wait = 100
RUNNER.poll = 30

const owner = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} })
after(async () => {
  await owner.end()
  await closeRealtime()
  await closeDb()
})

async function send(method: string, path: string, token: string, body?: unknown, env?: object) {
  const r = await app.request(
    path,
    {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}
const CLI = { name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false, trial: true }
const HELLO = { machine: 'MacBook-Pro', version: '0.7.3', clis: [CLI], running: [] as string[] }
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332', trial: ['claude'] }
const hello = (token: string, running: string[], more: object = {}) =>
  send('POST', '/api/runner/hello', token, { ...HELLO, running, ...more })
const claim = async (token: string, env?: object) => {
  const r = await send('POST', '/api/runner/claim', token, CLAIM, env)
  return r.status === 200 ? (r.body.run as { id: string; allowed: string[]; trial?: boolean; messages: { text: string }[] }) : null
}
const row = async (id: string) =>
  (
    await owner<
      {
        state: string
        error_code: string | null
        started_at: Date | null
        queued_at: Date
        heard_at: Date | null
        unnamed_since: Date | null
        machine: string | null
        xmin: string
      }[]
    >`select state, error_code, started_at, queued_at, heard_at, unnamed_since, machine, xmin::text from agent_run where id = ${id}`
  )[0]!
/** The hellos so far were this long ago, coming all the while. */
const later = (id: string, by: string) => owner`update agent_run set unnamed_since = unnamed_since - ${by}::interval where id = ${id}`
/** And here they stopped coming: the last of them was this long ago. */
const silent = (id: string, by: string) =>
  owner`update agent_run set unnamed_since = unnamed_since - ${by}::interval, unnamed_at = unnamed_at - ${by}::interval where id = ${id}`
const said = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

async function setUp() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Site')
  const yuri = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], ['task.create', 'channel.create', 'edit.any'])
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, boss.token, { may_connect_agents: true })).status, 200)
  const yuriT = (await startSession(yuri.actorId, boss.workspaceId, {}, null)).access_token
  const made = await send('POST', '/api/agents', yuriT, { name: 'Runner', project_ids: [project], reach: 'runner' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  const task = async (title: string, more: object = {}) => {
    const r = await send('POST', `/api/projects/${project}/tasks`, yuriT, { title, assignee_ids: [agent.id], ...more })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    const [q] = await owner<{ id: string }[]>`select id from agent_run where object_id = ${r.body.id as string}`
    return { id: r.body.id as string, run: q!.id }
  }
  return { boss, project, yuri, yuriT, agent, task }
}

/**
 * The app on a real socket. A claim's `cut` resolves once the server knows
 * its connection is gone, and `over` once its handler has ended. `answered`
 * runs with the answer made and not written.
 */
async function onASocket(answered?: (socket: { destroy(): void }) => void) {
  let cut = () => {}
  let over = () => {}
  const server = serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (req, env) => {
      req.signal.addEventListener('abort', () => cut())
      const res = await app.fetch(req, env)
      if (answered) answered((env as { incoming: { socket: { destroy(): void } } }).incoming.socket)
      over()
      return res
    },
  })
  await new Promise<void>((r) => (server.listening ? r() : server.once('listening', () => r())))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/runner/claim`
  return {
    close: () => new Promise((r) => server.close(r)),
    claim(token: string) {
      const c = new AbortController()
      const at = {
        cut: new Promise<void>((r) => {
          cut = r
        }),
        over: new Promise<void>((r) => {
          over = r
        }),
      }
      const answer = fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(CLAIM),
        signal: c.signal,
      }).then(
        (r) => r.status,
        () => 'cut off' as const,
      )
      return { ...at, answer, abort: () => c.abort() }
    },
  }
}
async function until(what: string, is: () => Promise<boolean>) {
  for (let i = 0; i < 400; i++) {
    if (await is()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  assert.fail(`never: ${what}`)
}
const waitsOnALock = (agent: string) => async () => {
  /* Somebody waits for the lock this agent's takes are held to. */
  const [r] = await owner<{ n: number }[]>`
    select count(*)::int as n from pg_locks l, hashtextextended(${`agent_claim:${agent}`}, 0) k
    where l.locktype = 'advisory' and not l.granted
      and l.classid::bigint = ((k >> 32) & 4294967295) and l.objid::bigint = (k & 4294967295)
      and l.database = (select oid from pg_database where datname = current_database())`
  return r!.n > 0
}

/* --------------------------------------------------------- a claim cut off */

test('a claim cut off while it waits takes nothing after: the run queued by then is not touched, and the next claim has it', async () => {
  const { agent, task } = await setUp()
  const t = await task('Queued as it is cut off')
  /* Out of the claim's sight until just before the abort, and shown to it
     without a word: only the abort wakes the claim. */
  await owner`update agent_run set expires_at = now() - interval '1 minute' where id = ${t.run}`
  const was = { ...RUNNER }
  Object.assign(RUNNER, { wait: 20_000, poll: 20_000 })
  const on = await onASocket()
  try {
    let c!: ReturnType<typeof on.claim>
    await owner.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`agent_claim:${agent.id}`}, 0))`
      c = on.claim(agent.token)
      await until('the first look waits', waitsOnALock(agent.id))
    })
    /* The lock again, behind that look: once it is ours, the claim has found nothing and waits. */
    await owner`select pg_advisory_xact_lock(hashtextextended(${`agent_claim:${agent.id}`}, 0))`
    await owner`update agent_run set expires_at = null where id = ${t.run}`
    const before = await row(t.run)
    c.abort()
    await c.over
    assert.equal(await c.answer, 'cut off')
    const now = await row(t.run)
    assert.equal(now.state, 'queued')
    assert.equal(now.xmin, before.xmin, 'never taken, not taken and put back')
  } finally {
    Object.assign(RUNNER, was)
    await on.close()
  }
  assert.equal((await claim(agent.token))?.id, t.run)
})

test('a claim cut off in the middle of its take puts the run back where it stood, and the next claim has it', async () => {
  const { agent, task } = await setUp()
  const t = await task('Taken for nobody')
  const queued = (await row(t.run)).queued_at.getTime()
  const on = await onASocket()
  try {
    let c!: ReturnType<typeof on.claim>
    await owner.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`agent_claim:${agent.id}`}, 0))`
      c = on.claim(agent.token)
      await until('the take waits', waitsOnALock(agent.id))
      c.abort()
      await c.cut
    })
    await c.over
    const now = await row(t.run)
    assert.deepEqual([now.state, now.started_at, now.machine, now.queued_at.getTime()], ['queued', null, null, queued])
  } finally {
    await on.close()
  }
  assert.equal((await claim(agent.token))?.id, t.run)
})

test('an answer whose connection drops before it is written puts the run back; one that went out whole does not', async () => {
  const { agent, task } = await setUp()
  const t = await task('Dropped on the way out')
  const on = await onASocket((socket) => socket.destroy())
  try {
    const c = on.claim(agent.token)
    assert.equal(await c.answer, 'cut off')
    await until('it is put back', async () => (await row(t.run)).state === 'queued')
  } finally {
    await on.close()
  }
  /* Handed over whole, then closed: the runner may have it, so it is left running. */
  const whole = Object.assign(new EventEmitter(), { writableFinished: false })
  assert.equal((await claim(agent.token, { outgoing: whole }))?.id, t.run)
  whole.writableFinished = true
  whole.emit('close')
  await new Promise((r) => setTimeout(r, 100))
  assert.equal((await row(t.run)).state, 'running')
})

test('a run put back is the same run: its approval is still its own, and a wake meanwhile is not lost', async () => {
  const { agent, yuriT, task } = await setUp()
  const t = await task('Merge it')
  const asked = await send('POST', `/api/tasks/${t.id}/approvals`, agent.token, { what: 'Merge #212', kind: 'github.merge' })
  assert.equal(asked.status, 201, JSON.stringify(asked.body))
  assert.equal((await send('PUT', `/api/comments/${asked.body.id}/answer`, yuriT, { choice: 0 })).status, 200)
  const first = await claim(agent.token)
  assert.deepEqual([first?.id, first?.allowed], [t.run, ['github.merge']])
  assert.deepEqual((await send('POST', `/api/runner/runs/${t.run}/back`, agent.token, {})).body, { became: 'queued' })
  const again = await claim(agent.token)
  assert.deepEqual([again?.id, again?.allowed], [t.run, ['github.merge']])
  /* Used by this run and no other. */
  assert.equal((await send('POST', `/api/runner/runs/${t.run}/finish`, agent.token, { outcome: 'done' })).status, 200)

  /* Another run queued on the same thing while it was taken: that one does the work, and has what waited for this one. */
  const u = await task('Woken twice')
  assert.equal((await claim(agent.token))?.id, u.run)
  await owner`insert into agent_run (id, workspace_id, agent_id, project_id, object_type, object_id, reason, by_id, chain, handle, title, path)
    select gen_random_uuid(), workspace_id, agent_id, project_id, object_type, object_id, 'mentioned', by_id, 0, handle, title, path
    from agent_run where id = ${u.run}`
  const c = await send('POST', `/api/tasks/${u.id}/comments`, yuriT, { body: said('And this') })
  assert.equal(c.status, 201)
  await owner`delete from agent_run_message where comment_id = ${c.body.id as string}`
  await owner`insert into agent_run_message (id, workspace_id, run_id, comment_id, by_id, chain, mode)
    select gen_random_uuid(), workspace_id, id, ${c.body.id as string}, by_id, 0, 'next' from agent_run where id = ${u.run}`
  /* And the same comment waits on the one behind already: it is there once. */
  await owner`insert into agent_run_message (id, workspace_id, run_id, comment_id, by_id, chain, mode)
    select gen_random_uuid(), workspace_id, id, ${c.body.id as string}, by_id, 0, 'next' from agent_run where object_id = ${u.id} and state = 'queued'`
  assert.deepEqual((await send('POST', `/api/runner/runs/${u.run}/back`, agent.token, {})).body, { became: 'failed' })
  assert.equal((await row(u.run)).error_code, 'runner_lost')
  const behind = await claim(agent.token)
  assert.ok(behind && behind.id !== u.run)
  assert.deepEqual(
    behind.messages.map((m) => m.text),
    ['And this'],
  )
  assert.deepEqual(behind.allowed, [])
})

test('back is for a run that never started: refused once a hello named it or a step came, and to anybody else', async () => {
  const { agent, yuriT, task } = await setUp()
  const a = await task('Named')
  const back = (run: string, token = agent.token) => send('POST', `/api/runner/runs/${run}/back`, token, {})
  assert.equal((await back(a.run)).status, 409, 'not taken yet')
  assert.equal((await claim(agent.token))?.id, a.run)
  assert.equal((await back(a.run, yuriT)).status, 403)
  const other = await setUp()
  assert.equal((await back(a.run, other.agent.token)).status, 404)
  await hello(agent.token, [a.run])
  assert.equal((await back(a.run)).status, 409)
  assert.equal((await row(a.run)).state, 'running')
  await send('POST', `/api/runner/runs/${a.run}/finish`, agent.token, { outcome: 'done' })
  assert.equal((await back(a.run)).status, 409)

  const b = await task('Stepped')
  assert.equal((await claim(agent.token))?.id, b.run)
  await send('POST', `/api/runner/runs/${b.run}/steps`, agent.token, { steps: [{ seq: 0, kind: 'text', title: 'working' }] })
  assert.equal((await back(b.run)).status, 409)
  await send('POST', `/api/runner/runs/${b.run}/finish`, agent.token, { outcome: 'done' })

  /* Stopped by a person between the two: it ends as they asked. */
  const c = await task('Stopped')
  assert.equal((await claim(agent.token))?.id, c.run)
  assert.equal((await send('POST', `/api/runs/${c.run}/stop`, yuriT)).status, 200)
  assert.deepEqual((await back(c.run)).body, { became: 'stopped' })
  /* And the database holds it, whoever asks: a run heard of never waits again. */
  const d = await task('Heard')
  assert.equal((await claim(agent.token))?.id, d.run)
  await hello(agent.token, [d.run])
  await assert.rejects(owner`update agent_run set state = 'queued' where id = ${d.run}`, /running cannot become queued/)
})

/* ------------------------------------------------------ a run nobody names */

test('a read-only agent’s runner gives a run back too', async () => {
  const { agent, task } = await setUp()
  await owner`update agent set read_only = true where actor_id = ${agent.id}`
  const t = await task('Read only')
  assert.equal((await claim(agent.token))?.id, t.run)
  const back = await send('POST', `/api/runner/runs/${t.run}/back`, agent.token, {})
  assert.deepEqual([back.status, back.body.became], [200, 'queued'], JSON.stringify(back.body))
  assert.equal((await row(t.run)).state, 'queued')
})

test('a run no hello names for five minutes is closed, and the agent takes its next one', async () => {
  const { agent, task } = await setUp()
  await owner`update agent set concurrency = 1 where actor_id = ${agent.id}`
  const t = await task('Lost with its claim')
  assert.equal((await claim(agent.token))?.id, t.run)
  const next = await task('Behind it')
  /* The runner started again: it says hello, and runs nothing. */
  await hello(agent.token, [])
  await asWorker((tx) => tx`select * from agent_runs_lost()`)
  await later(t.run, '4 minutes')
  await hello(agent.token, [])
  assert.equal((await row(t.run)).state, 'running', 'four minutes is not five')
  assert.equal(await claim(agent.token), null, 'and it holds the agent’s one place')
  await later(t.run, '2 minutes')
  await hello(agent.token, [])
  const now = await row(t.run)
  assert.deepEqual([now.state, now.error_code], ['failed', 'runner_lost'])
  assert.equal((await claim(agent.token))?.id, next.run)
})

test('a trial left between its two steps is closed the same way', async () => {
  const { agent, yuriT, task } = await setUp()
  await hello(agent.token, [])
  const t = await task('Every weekday', {
    repeat: { every: 'week', weekdays: [1, 2, 3, 4, 5] },
    repeat_at: { time: '09:00', zone: 'UTC' },
  })
  assert.equal((await claim(agent.token))?.id, t.run)
  await send('POST', `/api/runner/runs/${t.run}/finish`, agent.token, { outcome: 'done' })
  assert.equal((await send('POST', `/api/tasks/${t.id}/try`, yuriT)).status, 200)
  const trial = (await claim(agent.token))!
  assert.equal(trial.trial, true)
  await owner`delete from api_token where run_id = ${trial.id}`
  await hello(agent.token, [])
  await later(trial.id, '6 minutes')
  await hello(agent.token, [])
  assert.deepEqual([(await row(trial.id)).state, (await row(trial.id)).error_code], ['failed', 'runner_lost'])

  /* One whose token was made cannot be made another: given back, it ends rather than wait for a claim that would refuse it. */
  assert.equal((await send('POST', `/api/tasks/${t.id}/try`, yuriT)).status, 200)
  const second = (await claim(agent.token))!
  assert.deepEqual((await send('POST', `/api/runner/runs/${second.id}/back`, agent.token, {})).body, { became: 'failed' })

  /* Cut off in the middle of its take, before the token: it waits, and the next claim gets it with one. */
  assert.equal((await send('POST', `/api/tasks/${t.id}/try`, yuriT)).status, 200)
  const on = await onASocket()
  try {
    let c!: ReturnType<typeof on.claim>
    await owner.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`agent_claim:${agent.id}`}, 0))`
      c = on.claim(agent.token)
      await until('the take waits', waitsOnALock(agent.id))
      c.abort()
      await c.cut
    })
    await c.over
  } finally {
    await on.close()
  }
  const third = (await claim(agent.token)) as { id: string; trial_token?: string } | null
  assert.ok(third?.trial_token)
})

test('a live run is left alone: named and quiet for hours, asked to pause or to stop, named by one of two runners', async () => {
  const { agent, yuriT, task } = await setUp()
  await owner`update agent set concurrency = 3 where actor_id = ${agent.id}`
  const quiet = await task('Waiting for an answer')
  const paused = await task('Being paused')
  const stopped = await task('Being stopped')
  for (const t of [quiet, paused, stopped]) assert.equal((await claim(agent.token))?.id, t.run)
  const all = [quiet.run, paused.run, stopped.run]
  assert.equal((await send('POST', `/api/runs/${paused.run}/pause`, yuriT)).status, 200)
  assert.equal((await send('POST', `/api/runs/${stopped.run}/stop`, yuriT)).status, 200)
  /* Not a step in three hours, and every hello names them. */
  await owner`update agent_run set started_at = now() - interval '3 hours' where agent_id = ${agent.id}`
  await hello(agent.token, all)
  const said = await row(quiet.run)
  await hello(agent.token, all)
  assert.equal((await row(quiet.run)).xmin, said.xmin, 'a hello that names a run writes nothing on it but the first')

  /* A second runner on the same token names none of them, for an hour, between the first one's hellos. */
  for (let i = 0; i < 3; i++) {
    await hello(agent.token, [], { machine: 'Mac-mini' })
    for (const id of all) await later(id, '20 minutes')
    await hello(agent.token, all)
  }
  for (const id of all) assert.deepEqual([(await row(id)).state, (await row(id)).unnamed_since], ['running', null])

  /* A step is word of it too, from a runner whose hellos do not get through. */
  await hello(agent.token, [paused.run, stopped.run])
  await later(quiet.run, '6 minutes')
  assert.equal(
    (await send('POST', `/api/runner/runs/${quiet.run}/steps`, agent.token, { steps: [{ seq: 0, kind: 'text', title: 'still here' }] }))
      .status,
    200,
  )
  await hello(agent.token, [paused.run, stopped.run])
  assert.equal((await row(quiet.run)).state, 'running')
})

test('a gap in the hellos counts for nothing: after one, a hello that names nothing starts the count again', async () => {
  const { agent, task } = await setUp()
  const t = await task('Through an outage')
  assert.equal((await claim(agent.token))?.id, t.run)
  await hello(agent.token, [t.run])
  await hello(agent.token, [], { machine: 'Mac-mini' })
  await silent(t.run, '10 minutes')
  /* Back, and the other runner speaks first. */
  await hello(agent.token, [], { machine: 'Mac-mini' })
  assert.equal((await row(t.run)).state, 'running')
  assert.deepEqual((await hello(agent.token, [t.run])).body.stop, [])
  assert.equal((await row(t.run)).unnamed_since, null)
})

test('an old runner’s hello — no listening, no trial — holds its run; one that says nothing of runs closes none', async () => {
  const { agent, task } = await setUp()
  const t = await task('On 0.1.0')
  const OLD = {
    machine: 'MacBook-Pro',
    version: '0.1.0',
    clis: [{ name: 'claude', version: '2.1.332', path: '/x/claude', outdated: false, others: [] }],
  }
  const r = await send('POST', '/api/runner/claim', agent.token, { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' })
  assert.equal((r.body.run as { id: string }).id, t.run)
  for (let i = 0; i < 2; i++) {
    assert.equal((await send('POST', '/api/runner/hello', agent.token, { ...OLD, running: [t.run] })).status, 200)
    await later(t.run, '6 minutes')
  }
  assert.equal((await row(t.run)).state, 'running')
  await hello(agent.token, [])
  await later(t.run, '6 minutes')
  assert.equal((await send('POST', '/api/runner/hello', agent.token, OLD)).status, 200)
  assert.equal((await row(t.run)).state, 'running')
})
