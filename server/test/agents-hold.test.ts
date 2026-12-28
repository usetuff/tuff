import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import type { WSContext } from 'hono/ws'
import * as Y from 'yjs'
import { AgentsHeld, Me, RunList, can, DEFAULT_SETTINGS } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { HOLD } from '../src/http/agentsHold.js'
import { RUNNER } from '../src/http/runner.js'
import { closeRealtime, subscribe, type Event } from '../src/realtime.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { authenticate } from '../src/auth/context.js'
import { scheduleDue } from '../src/schedule.js'
import { deliverDue } from '../src/webhooks.js'
import { heard, join, leave } from '../src/coedit.js'
import { FRAGMENT, toElement } from '../src/yjson.js'
import { addManager, addPerson, asTableOwner, closeDb, held, inWorkspace, makeOwner, makeProject, theClock, uuidv7 } from './helpers.js'

/*
 * Every agent in a workspace stopped by one press, and turned back on,
 * migration 536. Each refusal below is
 * a way somebody could press it, or write past it: a member, a manager, an
 * agent, a token, another workspace; a write that began before the press; a
 * document's socket. The workspace's own domain is in
 * `cloud/agents-hold-host.test.ts`.
 */

RUNNER.wait = 100
RUNNER.poll = 30
HOLD.every = 10

const owner = asTableOwner
after(async () => {
  await closeRealtime()
  await closeDb()
})

type Json = Record<string, unknown>
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Json }
}
let n = 0
/** An MCP tool's answer: its text, and whether it was refused. */
async function tool(token: string, name: string, args: Json) {
  const r = await app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }),
  })
  const out = (await r.json()) as { result?: { content: { text: string }[]; isError?: boolean } }
  return { refused: out.result?.isError === true, text: out.result?.content.map((c) => c.text).join('\n') ?? '' }
}
const codeOf = (b: Json) => (b.error as { code?: string } | undefined)?.code
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
const words = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.7.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false, others: [] }],
  running: [] as string[],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }
const SESSION = '0b7f0b5e-2a4c-4d1e-9a51-7a1c2d3e4f50'
const HOOK = 'https://93.184.215.14/tuff'

const stop = (token: string, body: unknown = { stop: true }) => send('POST', '/api/workspace/agents/stop', token, body)
const start = (token: string, body: unknown = { start: true }) => send('POST', '/api/workspace/agents/start', token, body)
const heldAt = async (ws: string) =>
  (
    await owner()<{ at: Date | null; by: string | null }[]>`
    select agents_held_at as at, agents_held_by as by from workspace where id = ${ws}`
  )[0]!
const runsOf = (agent: string) => owner()<{ id: string; state: string; asked: boolean; stopped_by: string | null; object_id: string }[]>`
  select id, state, stop_asked_at is not null as asked, stopped_by, object_id from agent_run where agent_id = ${agent} order by queued_at, id`
const lines = (ws: string, action: string) => owner()<{ actor_id: string; project_id: string | null; origin: string }[]>`
  select actor_id, project_id, origin from activity_event where workspace_id = ${ws} and action = ${action} order by at, id`

/** An owner in a session of their own, a member, a project's manager, and agents on demand. */
async function setUp() {
  const boss = await makeOwner()
  await owner()`update actor set name = 'Boss' where id = ${boss.ctx.actorId}`
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Site')
  const session = async (id: string) => (await startSession(id, boss.workspaceId, {}, null)).access_token
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], ['task.create', 'edit.any'])
  const lead = await addManager(boss.ctx, boss.workspaceId, [project])
  const bossT = await session(boss.ctx.actorId)
  const agent = async (name: string, reach: 'runner' | 'mcp' | 'webhook' = 'runner') => {
    const made = await send('POST', '/api/agents', bossT, {
      name,
      project_ids: [project],
      reach,
      ...(reach === 'webhook' ? { url: HOOK } : {}),
    })
    assert.equal(made.status, 201, JSON.stringify(made.body))
    return { id: made.body.agent_id as string, token: made.body.token as string }
  }
  const task = async (title: string, agentId?: string, more: Json = {}) => {
    const t = await send('POST', `/api/projects/${project}/tasks`, bossT, {
      title,
      ...(agentId ? { assignee_ids: [agentId] } : {}),
      ...more,
    })
    assert.equal(t.status, 201, JSON.stringify(t.body))
    return t.body.id as string
  }
  const working = async (a: { id: string; token: string }, title: string) => {
    const id = await task(title, a.id)
    const run = (await send('POST', '/api/runner/claim', a.token, CLAIM)).body.run as { id: string }
    assert.ok(run?.id, 'the run was taken')
    return { task: id, run: run.id }
  }
  return {
    boss,
    ws: boss.workspaceId,
    project,
    bossT,
    bob,
    bobT: await session(bob.actorId),
    lead,
    leadT: await session(lead.actorId),
    agent,
    task,
    working,
  }
}

/* ------------------------------------------------------------------- who */

test('the right is the owner’s, in person and nowhere else', () => {
  const boss = { role: 'owner' as const, settings: DEFAULT_SETTINGS, plan: 'team' as const }
  assert.equal(can('agents.hold', boss), true)
  assert.equal(can('agents.hold', { ...boss, role: 'member' }), false)
  assert.equal(can('agents.hold', { ...boss, viaMcp: true }), false)
  assert.equal(can('agents.hold', { ...boss, viaTool: true }), false)
  assert.equal(can('agents.hold', { ...boss, agent: true }), false)
  assert.equal(can('agents.hold', { ...boss, onAHost: true }), false)
})

test('a member, a project’s manager, an agent, a token and another workspace neither stop agents nor turn them on; nothing is written', async () => {
  const s = await setUp()
  const a = await s.agent('Runner')
  const script = await issueApiToken(s.boss.ctx.actorId, s.ws, 'script')
  const narrow = await issueApiToken(s.boss.ctx.actorId, s.ws, 'narrow', [s.project])
  const refused = { member: s.bobT, manager: s.leadT, agent: a.token, 'the owner’s token': script, 'a token for one project': narrow }
  for (const [who, token] of Object.entries(refused)) {
    const no = await stop(token)
    assert.equal(no.status, 403, `${who}: ${JSON.stringify(no.body)}`)
    assert.equal((await heldAt(s.ws)).at, null, who)
  }
  /* Nor does the button show: it is not among what they may do. */
  for (const token of [s.bobT, s.leadT, script, a.token])
    assert.equal(((await send('GET', '/api/me', token)).body.can as string[]).includes('agents.hold'), false)
  assert.equal(((await send('GET', '/api/me', s.bossT)).body.can as string[]).includes('agents.hold'), true)

  /* Somebody else's owner stops their own and nothing here. */
  const other = await makeOwner()
  const otherT = (await startSession(other.ctx.actorId, other.workspaceId, {}, null)).access_token
  assert.equal((await stop(otherT)).status, 200)
  assert.equal((await heldAt(s.ws)).at, null)
  assert.ok((await heldAt(other.workspaceId)).at)

  assert.equal((await stop(s.bossT)).status, 200)
  for (const [who, token] of Object.entries(refused)) {
    const no = await start(token)
    assert.ok(no.status === 403 || no.status === 423, `${who}: ${no.status}`)
    assert.ok((await heldAt(s.ws)).at, who)
  }
  assert.equal((await start(otherT)).status, 200)
  assert.ok((await heldAt(s.ws)).at, 'another workspace’s press turns on its own')
  assert.equal((await lines(s.ws, 'agents.hold')).length, 1)
  assert.equal((await lines(s.ws, 'agents.release')).length, 0)
})

test('the database refuses the press by itself: a member, an agent, and the columns written round it', async () => {
  const s = await setUp()
  const a = await s.agent('Runner')
  const as = (id: string, tool = false) =>
    inWorkspace(id, s.ws, async (tx) => {
      if (tool) await tx`select set_config('app.via_tool', 'on', true)`
      return {
        hold: (await tx`select * from agents_hold(true)`).length,
        quiet: (await tx<{ q: boolean }[]>`select agents_hold_quiet() as q`)[0]!.q,
        stop: (await tx`select * from agents_hold_stop()`).length,
        waiting: (await tx`select * from agents_hold_waiting()`).length,
      }
    })
  await s.task('Waits', a.id)
  for (const id of [s.bob.actorId, s.lead.actorId, a.id]) assert.deepEqual(await as(id), { hold: 0, quiet: false, stop: 0, waiting: 0 })
  assert.equal((await heldAt(s.ws)).at, null)
  /* The application's own update of the row, as the owner. */
  await assert.rejects(
    inWorkspace(s.boss.ctx.actorId, s.ws, (tx) => tx`update workspace set agents_held_at = now() where id = ${s.ws}`),
    /permission denied/,
  )
})

test('only the press does it: a body that does not say so, or says more, is refused', async () => {
  const s = await setUp()
  for (const body of [undefined, {}, { stop: false }, { stop: 'true' }, { start: true }, { stop: true, more: 1 }])
    assert.equal((await send('POST', '/api/workspace/agents/stop', s.bossT, body)).status, 400, JSON.stringify(body))
  assert.equal((await send('GET', '/api/workspace/agents/stop', s.bossT)).status, 404)
  assert.equal((await heldAt(s.ws)).at, null)
  assert.equal((await stop(s.bossT)).status, 200)
  for (const body of [undefined, {}, { start: false }, { stop: true }])
    assert.equal((await send('POST', '/api/workspace/agents/start', s.bossT, body)).status, 400)
  assert.ok((await heldAt(s.ws)).at)
})

/* ------------------------------------------------------- the runs, and back */

test('two agents at work are told to stop, nothing is taken meanwhile, and on again what waited is taken with nobody left stopped', async () => {
  const s = await setUp()
  const [one, two] = [await s.agent('One'), await s.agent('Two')]
  const [w1, w2] = [await s.working(one, 'First'), await s.working(two, 'Second')]
  const waits = await s.task('Third', one.id)

  const pressed = await stop(s.bossT)
  assert.equal(pressed.status, 200, JSON.stringify(pressed.body))
  const said = AgentsHeld.parse(pressed.body)
  assert.equal(said.stopped, 2)
  assert.deepEqual([said.agents_hold?.by_id, said.agents_hold?.by_name], [s.boss.ctx.actorId, 'Boss'])

  /* Each runner hears it as its Stop, and ends its run with its session. */
  for (const [a, w] of [
    [one, w1],
    [two, w2],
  ] as const) {
    const [r] = await runsOf(a.id)
    assert.deepEqual([r!.state, r!.asked, r!.stopped_by], ['running', true, s.boss.ctx.actorId])
    const hello = await send('POST', '/api/runner/hello', a.token, { ...HELLO, running: [w.run] })
    assert.equal(hello.status, 200, JSON.stringify(hello.body))
    assert.deepEqual(hello.body.stop, [w.run])
    const steps = await send('POST', `/api/runner/runs/${w.run}/steps`, a.token, { steps: [{ kind: 'text', title: 'Stopping' }] })
    assert.notEqual(steps.status, 423, 'a run’s steps are not refused')
    const end = await send('POST', `/api/runner/runs/${w.run}/finish`, a.token, {
      outcome: 'stopped',
      session_id: SESSION,
      tokens: { input: 1200, output: 300 },
      cost_usd: 0.12,
    })
    assert.equal(end.status, 200, JSON.stringify(end.body))
  }
  const [ended] = await owner()<{ state: string; session_id: string; tokens_input: string }[]>`
    select state, session_id, tokens_input::text from agent_run where id = ${w1.run}`
  assert.deepEqual({ ...ended }, { state: 'stopped', session_id: SESSION, tokens_input: '1200' })
  assert.equal((await owner()`select 1 from agent_stop where agent_id in (${one.id}, ${two.id})`).length, 0, 'nobody is stopped on a task')

  /* The one that waited says why, and is not taken; nor is one given now. */
  const later = await s.task('Fourth', two.id)
  for (const [a, t] of [
    [one, waits],
    [two, later],
  ] as const) {
    const none = await send('POST', '/api/runner/claim', a.token, CLAIM)
    assert.equal(none.body.run ?? null, null, JSON.stringify(none.body))
    const read = RunList.parse((await send('GET', `/api/tasks/${t}/runs`, s.bobT)).body)
    assert.deepEqual([read.runs[0]!.state, read.runs[0]!.held], ['queued', 'agents'])
  }

  const on = await start(s.bossT)
  assert.equal(on.status, 200, JSON.stringify(on.body))
  assert.deepEqual([on.body.agents_hold, on.body.stopped], [null, 0])
  assert.equal(RunList.parse((await send('GET', `/api/tasks/${waits}/runs`, s.bobT)).body).runs[0]!.held ?? null, null)
  assert.ok((await send('POST', '/api/runner/claim', one.token, CLAIM)).body.run)
  assert.ok((await send('POST', '/api/runner/claim', two.token, CLAIM)).body.run)
  /* What was stopped waits for somebody, and a mention is enough: no Stop to lift. */
  assert.equal((await runsOf(one.id)).filter((r) => r.object_id === w1.task).length, 1)
})

test('a claim already waiting is told as agents are turned on, and takes the run', async () => {
  const s = await setUp()
  const a = await s.agent('Runner')
  assert.equal((await stop(s.bossT)).status, 200)
  await s.task('Waits', a.id)
  /* The word by itself: a claim also looks once more as it gives up, so
     taking the run alone would not show that it was told. */
  const heard: string[] = []
  const off = await subscribe(`runner:${a.id}`, (e) => void heard.push(e.kind))
  RUNNER.wait = 5000
  RUNNER.poll = 60_000
  try {
    const asked = send('POST', '/api/runner/claim', a.token, CLAIM)
    await pause(200)
    heard.length = 0
    assert.equal((await start(s.bossT)).status, 200)
    for (let i = 0; i < 100 && heard.length === 0; i++) await pause(20)
    assert.deepEqual(heard, ['run.queued'])
    assert.ok((await asked).body.run)
  } finally {
    off()
    RUNNER.wait = 100
    RUNNER.poll = 30
  }
})

test('pressed twice changes nothing the second time, and says since when', async () => {
  const s = await setUp()
  await s.agent('Runner')
  const first = await stop(s.bossT)
  const again = await stop(s.bossT)
  assert.deepEqual([again.status, again.body.agents_hold, again.body.stopped], [200, first.body.agents_hold, 0])
  assert.equal((await start(s.bossT)).status, 200)
  assert.equal((await start(s.bossT)).status, 200)
  for (const kind of ['agents.hold', 'agents.release', 'project.agents.hold', 'project.agents.release'])
    assert.equal((await lines(s.ws, kind)).length, 1, kind)
})

/* --------------------------------------------------------------- schedules */

test('a schedule whose time comes meanwhile starts nothing, goes on to its next time, and is not made up after', async () => {
  await using _clock = await theClock()
  const s = await setUp()
  const a = await s.agent('Auditor')
  assert.equal((await send('POST', '/api/runner/hello', a.token, HELLO)).status, 200)
  const id = await s.task('Audit', a.id, {
    repeat: { every: 'week', weekdays: [1, 2, 3, 4, 5, 6, 7] },
    repeat_at: { time: '09:00', zone: 'UTC', wait: 60 },
  })
  const first = (await send('POST', '/api/runner/claim', a.token, CLAIM)).body.run as { id: string }
  assert.equal((await send('POST', `/api/runner/runs/${first.id}/finish`, a.token, { outcome: 'done' })).status, 200)
  const due = () => owner()`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = null where id = ${id}`
  const next = async () => (await owner()<{ at: Date | null }[]>`select repeat_run_at as at from task where id = ${id}`)[0]!.at

  await due()
  assert.equal((await stop(s.bossT)).status, 200)
  await scheduleDue()
  assert.equal((await runsOf(a.id)).length, 1, 'nothing was made')
  assert.ok((await next())! > new Date(), 'it goes on to its next time')
  assert.equal((await owner()`select 1 from notification where actor_id = ${a.id} and kind = 'scheduled'`).length, 0)

  assert.equal((await start(s.bossT)).status, 200)
  await scheduleDue()
  assert.equal((await runsOf(a.id)).length, 1, 'the missed time is not made up')
  await due()
  await scheduleDue()
  assert.equal((await runsOf(a.id)).length, 2, 'and the next one runs')
})

/* ------------------------------------------------------------- webhook wakes */

test('a webhook agent’s wakes wait in the queue untried and go out after; a Stop still goes', async () => {
  const s = await setUp()
  const a = await s.agent('Grok', 'webhook')
  assert.equal((await stop(s.bossT)).status, 200)
  const id = await s.task('Fix the login', a.id)
  const sent: string[] = []
  const pass = () =>
    deliverDue(
      10,
      async (_url, init) => {
        sent.push((JSON.parse(init.body) as { event?: string; type?: string }).event ?? '')
        return { status: 200 }
      },
      s.ws,
    )
  const queued = () => owner()<{ event: string; attempts: number; sent: boolean }[]>`
    select d.event, d.attempts, d.delivered_at is not null as sent from webhook_delivery d
    join webhook w on w.id = d.webhook_id where w.agent_id = ${a.id} order by d.created_at, d.id`
  await pass()
  assert.equal(sent.length, 0)
  assert.deepEqual(
    (await queued()).map((q) => [q.event, q.attempts, q.sent]),
    [['agent.assigned', 0, false]],
  )
  assert.equal((await start(s.bossT)).status, 200)
  await pass()
  assert.equal(sent.length, 1)
  assert.deepEqual(
    (await queued()).map((q) => [q.event, q.sent]),
    [['agent.assigned', true]],
  )

  assert.equal((await stop(s.bossT)).status, 200)
  assert.equal((await send('POST', `/api/agents/${a.id}/stop`, s.bossT, { task_id: id })).status, 200)
  await pass()
  assert.equal(sent.length, 2, 'agent.stopped is not a wake')
})

/* ----------------------------------------------------------------- writing */

test('an agent through MCP and through REST, and a person’s own token, are refused every write and can read; a person writes as ever', async () => {
  const s = await setUp()
  const a = await s.agent('Claude', 'mcp')
  const script = await issueApiToken(s.boss.ctx.actorId, s.ws, 'script')
  const id = await s.task('Fix the header', a.id)
  const count = async () => (await owner()<{ n: number }[]>`select count(*)::int as n from task where workspace_id = ${s.ws}`)[0]!.n
  assert.equal((await stop(s.bossT)).status, 200)
  const before = await count()
  const tries: [string, string, unknown][] = [
    ['POST', `/api/projects/${s.project}/tasks`, { title: 'Made round it' }],
    ['PATCH', `/api/tasks/${id}`, { title: 'Changed' }],
    ['POST', `/api/tasks/${id}/comments`, { body: words('Hello') }],
    ['PUT', '/api/me/status', { doing: 'Working' }],
    ['POST', `/api/tasks/${id}/spend`, { session: 'x', client: 'claude', tokens: 1200 }],
    ['POST', '/api/inbox/read', {}],
  ]

  for (const token of [a.token, script]) {
    const made = await tool(token, 'create_task', { project_id: s.project, title: 'Made by a tool' })
    assert.equal(made.refused, true)
    assert.match(made.text, /agents_held/)
    assert.match(made.text, /You can still read/)
    const read = await tool(token, 'read_project', { project_id: s.project })
    assert.equal(read.refused, false, read.text)

    for (const [method, path, body] of tries) {
      const no = await send(method, path, token, body)
      assert.equal(no.status, 423, `${method} ${path}: ${no.status} ${JSON.stringify(no.body)}`)
      assert.equal(codeOf(no.body), 'agents_held')
    }
    assert.equal((await send('GET', `/api/tasks/${id}`, token)).status, 200)
  }
  const form = new FormData()
  form.set('file', new File(['x'], 'x.txt', { type: 'text/plain' }))
  const up = await app.request(`/api/projects/${s.project}/uploads`, {
    method: 'POST',
    headers: { authorization: `Bearer ${a.token}` },
    body: form,
  })
  assert.equal(up.status, 423)
  assert.equal(await count(), before)
  const [t] = await owner()<{ title: string }[]>`select title from task where id = ${id}`
  assert.equal(t!.title, 'Fix the header')

  /* People go on. */
  assert.equal((await send('PATCH', `/api/tasks/${id}`, s.bobT, { title: 'By a person' })).status, 200)
  assert.equal((await start(s.bossT)).status, 200)
  /* Each of them is a write that is taken once agents are on. */
  for (const [method, path, body] of tries) {
    const yes = await send(method, path, a.token, body)
    assert.ok(yes.status < 300, `${method} ${path}: ${yes.status} ${JSON.stringify(yes.body)}`)
  }
  assert.equal((await tool(a.token, 'create_task', { project_id: s.project, title: 'After' })).refused, false)
})

test('the transaction refuses it even past the gate, and another workspace’s agents are not touched', async () => {
  const s = await setUp()
  const other = await setUp()
  const theirs = await other.agent('Elsewhere', 'mcp')
  assert.equal((await stop(s.bossT)).status, 200)
  await assert.rejects(
    inWorkspace(s.boss.ctx.actorId, s.ws, (tx) => tx`select agents_may_write(${s.ws})`),
    /agents_held/,
  )
  assert.equal((await tool(theirs.token, 'create_task', { project_id: other.project, title: 'Goes on' })).refused, false)
  assert.equal((await heldAt(other.ws)).at, null)
})

test('an agent’s seat in a document is refused while they are stopped, and nothing it typed is kept', async () => {
  const s = await setUp()
  const a = await s.agent('Writer', 'mcp')
  const made = await send('POST', `/api/projects/${s.project}/files`, s.bossT, { name: 'Brief', body: words('First') })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const file = made.body.id as string
  const kept = async () =>
    (await owner()<{ n: number }[]>`select count(*)::int as n from file_yjs where file_id = ${file} and actor_id = ${a.id}`)[0]!.n
  const typed = async () => {
    const said: { t: string; u?: string }[] = []
    let closed: number | null = null
    const ws = {
      send: (f: string) => said.push(JSON.parse(f)),
      close: (code: number) => {
        closed = code
      },
      readyState: 1,
    } as unknown as WSContext
    const ctx = (await authenticate(`Bearer ${a.token}`))!
    const seat = await join(ctx, file, ws)
    assert.ok(seat)
    const d = new Y.Doc()
    d.clientID = 2 ** 28 + 7
    Y.applyUpdate(d, new Uint8Array(Buffer.from(said.find((f) => f.u)?.u ?? '', 'base64')))
    let u = ''
    d.on('update', (x: Uint8Array) => {
      u = Buffer.from(x).toString('base64')
    })
    const f = d.getXmlFragment(FRAGMENT)
    f.insert(f.length, [toElement({ type: 'paragraph', content: [{ type: 'text', text: 'Mine' }] })])
    heard(seat, JSON.stringify({ t: 'u', u }))
    await seat.queue
    /* Counted before it leaves: leaving folds the rows into the body. */
    const rows = await kept()
    await leave(seat)
    const [f1] = await owner()<{ body: unknown }[]>`select body from file where id = ${file}`
    return { closed, rows, said: JSON.stringify(f1!.body).includes('Mine') }
  }
  assert.equal((await stop(s.bossT)).status, 200)
  assert.deepEqual(await typed(), { closed: 1011, rows: 0, said: false }, 'refused, and its socket closed')
  assert.equal((await start(s.bossT)).status, 200)
  assert.deepEqual(await typed(), { closed: null, rows: 1, said: true }, 'and taken once they are on')
})

/* ---------------------------------------------------------------- the race */

test('a write that began before the press lands before the press answers, and one that began after is refused', async () => {
  const s = await setUp()
  const a = await s.agent('Racer', 'mcp')
  const id = await s.task('Before', a.id)
  await using row = await held((tx) => tx`select 1 from task where id = ${id} for update`)
  /* The agent's change is under way: past the question, waiting on the row. */
  let wrote: number | null = null
  const writing = send('PATCH', `/api/tasks/${id}`, a.token, { title: 'Under way' }).then((r) => {
    wrote = r.status
    return r
  })
  await row.waitedOnBy(1)
  let answered = false
  const pressing = stop(s.bossT).then((r) => {
    answered = true
    return r
  })
  /* The flag is up at once, for everybody, though the press has not answered. */
  for (let i = 0; i < 200 && !(await heldAt(s.ws)).at; i++) await pause(10)
  assert.ok((await heldAt(s.ws)).at)
  const late = await send('PATCH', `/api/tasks/${id}`, a.token, { title: 'Too late' })
  assert.equal(late.status, 423)
  await pause(200)
  assert.deepEqual([wrote, answered], [null, false], 'the press waits for the write under way')
  await row.commit()
  const [w, p] = await Promise.all([writing, pressing])
  assert.equal(w.status, 200, JSON.stringify(w.body))
  assert.equal(p.status, 200, JSON.stringify(p.body))
  const [t] = await owner()<{ title: string }[]>`select title from task where id = ${id}`
  assert.equal(t!.title, 'Under way')
})

test('a crowd of writes racing the press: what is there when it answers is all there ever is', async () => {
  const s = await setUp()
  const agents = [await s.agent('A', 'mcp'), await s.agent('B', 'mcp')]
  const count = async () => (await owner()<{ n: number }[]>`select count(*)::int as n from task where workspace_id = ${s.ws}`)[0]!.n
  let going = true
  const seen = new Set<number>()
  const writers = agents.flatMap((a) =>
    Array.from({ length: 4 }, async () => {
      while (going) seen.add((await send('POST', `/api/projects/${s.project}/tasks`, a.token, { title: 'More' })).status)
    }),
  )
  await pause(300)
  const p = await stop(s.bossT)
  const atAnswer = await count()
  assert.equal(p.status, 200, JSON.stringify(p.body))
  await pause(300)
  going = false
  await Promise.all(writers)
  assert.equal(await count(), atAnswer, 'nothing landed after the answer')
  assert.ok(atAnswer > 0 && seen.has(201) && seen.has(423), [...seen].join())
})

test('a write that outlasts the wait: agents are stopped all the same, the answer says so, and the press again waits for it', async () => {
  const s = await setUp()
  const [a, busy] = [await s.agent('Slow', 'mcp'), await s.agent('Busy')]
  const w = await s.working(busy, 'At work')
  const id = await s.task('Slow one', a.id)
  await using row = await held((tx) => tx`select 1 from task where id = ${id} for update`)
  const writing = send('PATCH', `/api/tasks/${id}`, a.token, { title: 'Slow' })
  await row.waitedOnBy(1)
  const was = HOLD.wait
  HOLD.wait = 100
  try {
    const p = await stop(s.bossT)
    assert.equal(p.status, 503)
    assert.equal(codeOf(p.body), 'busy')
    assert.equal((await runsOf(busy.id)).find((r) => r.id === w.run)!.asked, true, 'its run is told to stop')
    assert.ok((await heldAt(s.ws)).at)
  } finally {
    HOLD.wait = was
  }
  await row.commit()
  await writing
  assert.equal((await stop(s.bossT)).status, 200)
  assert.equal((await lines(s.ws, 'agents.hold')).length, 1)
})

test('the flag alone stops a run: its runner hears it at its next hello and with its next steps, however the press broke off', async () => {
  const s = await setUp()
  const a = await s.agent('Runner')
  const w = await s.working(a, 'At work')
  const hello = () => send('POST', '/api/runner/hello', a.token, { ...HELLO, running: [w.run] })
  assert.deepEqual((await hello()).body.stop, [])
  await owner()`update workspace set agents_held_at = now(), agents_held_by = ${s.boss.ctx.actorId} where id = ${s.ws}`
  assert.deepEqual((await hello()).body.stop, [w.run])
  const steps = await send('POST', `/api/runner/runs/${w.run}/steps`, a.token, { steps: [{ seq: 0, kind: 'tool', title: 'Reading' }] })
  assert.deepEqual([steps.status, steps.body.stop], [200, true])
  assert.equal((await start(s.bossT)).status, 200)
  assert.deepEqual((await hello()).body.stop, [], 'and on again it is let go on')
})

test('one agent’s slow write keeps no other at work, and turned on while it is waited for, the answer says so', async () => {
  const s = await setUp()
  const [slow, busy] = [await s.agent('Slow', 'mcp'), await s.agent('Busy')]
  const w = await s.working(busy, 'At work')
  const id = await s.task('Slow one', slow.id)
  await using row = await held((tx) => tx`select 1 from task where id = ${id} for update`)
  const writing = send('PATCH', `/api/tasks/${id}`, slow.token, { title: 'Slow' })
  await row.waitedOnBy(1)
  const pressed = stop(s.bossT)
  const asked = async () => (await runsOf(busy.id)).find((r) => r.id === w.run)!.asked
  for (let i = 0; i < 100 && !(await asked()); i++) await pause(20)
  assert.equal(await asked(), true, 'told while the write is still going')
  assert.equal((await start(s.bossT)).status, 200)
  await row.commit()
  await writing
  const p = await pressed
  assert.deepEqual([p.status, p.body.agents_hold, (await heldAt(s.ws)).at], [200, null, null])
  assert.equal(p.body.stopped, 1)
})

test('what agents say they are doing is taken away only while they are stopped', async () => {
  const s = await setUp()
  const a = await s.agent('Sayer', 'mcp')
  const id = await s.task('Said', a.id)
  assert.equal((await send('PUT', '/api/me/status', a.token, { task_id: id, doing: 'Reading' })).status, 200)
  const hush = () => inWorkspace(s.boss.ctx.actorId, s.ws, (tx) => tx`select * from agents_hold_hush()`)
  assert.equal((await hush()).length, 0)
  assert.equal((await owner()`select 1 from agent_doing where agent_id = ${a.id}`).length, 1)
  assert.equal((await stop(s.bossT)).status, 200)
  assert.equal((await owner()`select 1 from agent_doing where agent_id = ${a.id}`).length, 0)
})

test('all the work given meanwhile waits, past what may wait for an agent at other times', async () => {
  const s = await setUp()
  const a = await s.agent('Popular')
  assert.equal((await stop(s.bossT)).status, 200)
  for (let i = 0; i < 33; i++) await s.task(`Task ${i}`, a.id)
  assert.equal((await runsOf(a.id)).filter((r) => r.state === 'queued').length, 33)
  assert.equal((await start(s.bossT)).status, 200)
  await s.task('One more', a.id)
  assert.equal((await runsOf(a.id)).length, 33, 'the limit holds again')
})

/* --------------------------------------------------------------- the hooks */

test('an agent’s own CLI hooks: its run ends, the hook hears Stop, no run opens and no step is kept, and what it spent counts', async () => {
  const s = await setUp()
  const a = await s.agent('Claude Code', 'mcp')
  const id = await s.task('Hooked', a.id)
  const said = (more: Json = {}) => ({
    session: 's-hold',
    cli: 'claude',
    cli_version: '2.1.332',
    machine: 'Boss-MacBook',
    model: 'claude-opus-4-6',
    steps: [],
    ...more,
  })
  const hook = (more: Json) => send('POST', '/api/hooks/steps', a.token, said(more))
  assert.equal((await hook({ bind: id, steps: [{ seq: 0, kind: 'tool', title: 'Reading' }] })).status, 200)
  const [run] = await runsOf(a.id)
  assert.equal(run?.state, 'running')

  assert.equal((await stop(s.bossT)).status, 200)
  const [ended] = await runsOf(a.id)
  assert.deepEqual([ended!.state, ended!.stopped_by], ['stopped', s.boss.ctx.actorId])
  const asked = await send('GET', '/api/hooks/stop?session=s-hold', a.token)
  assert.deepEqual([asked.body.stop, asked.body.all, asked.body.by_name], [true, true, 'Boss'])

  const more = await hook({
    bind: id,
    steps: [{ seq: 1, kind: 'tool', title: 'Going on' }],
    usage: { input: 500, output: 20, cost_usd: 0.01 },
  })
  assert.equal(more.status, 200, JSON.stringify(more.body))
  assert.equal(more.body.stop, true)
  assert.equal((await runsOf(a.id)).filter((r) => r.state === 'running').length, 0)
  assert.equal(
    (await owner()`select 1 from agent_run_step x join agent_run r on r.id = x.run_id where r.agent_id = ${a.id} and x.title = 'Going on'`)
      .length,
    0,
  )

  assert.equal((await start(s.bossT)).status, 200)
  assert.equal((await send('GET', '/api/hooks/stop?session=s-hold', a.token)).body.stop, false, 'no Stop is left on it')
})

/* -------------------------------------------------- the people, and the record */

test('everybody in the workspace hears it with who and when, nobody outside does, and /api/me says it', async () => {
  const s = await setUp()
  const other = await makeOwner()
  /* Asked in and not here yet: nothing of the workspace is theirs to hear. */
  await owner()`
    insert into membership (id, workspace_id, actor_id, role) values (${uuidv7()}, ${s.ws}, ${other.ctx.actorId}, 'member')`
  const got: { who: string; e: Event }[] = []
  const offs = await Promise.all(
    [
      ['boss', s.boss.ctx.actorId],
      ['bob', s.bob.actorId],
      ['other', other.ctx.actorId],
    ].map(([who, id]) => subscribe(`actor:${id}`, (e) => void (e.kind === 'agents.hold' && got.push({ who: who!, e })))),
  )
  try {
    const p = await stop(s.bossT)
    for (let i = 0; i < 100 && got.length < 2; i++) await pause(20)
    assert.deepEqual(got.map((g) => g.who).sort(), ['bob', 'boss'])
    for (const g of got) assert.deepEqual(g.e.payload, { workspace_id: s.ws, agents_hold: p.body.agents_hold })
    const me = Me.parse((await send('GET', '/api/me', s.bobT)).body)
    assert.deepEqual(me.agents_hold, p.body.agents_hold)
    got.length = 0
    assert.equal((await start(s.bossT)).status, 200)
    for (let i = 0; i < 100 && got.length < 2; i++) await pause(20)
    assert.deepEqual(
      got.map((g) => (g.e.payload as Json).agents_hold),
      [null, null],
    )
    assert.equal(Me.parse((await send('GET', '/api/me', s.bobT)).body).agents_hold, null)
  } finally {
    for (const off of offs) off()
  }
})

test('a line each way in the audit log and in the Activity of a project an agent is on, with who; none in a project without one', async () => {
  const s = await setUp()
  await s.agent('Runner')
  const bare = await makeProject(s.boss.ctx, s.ws, 'No agents')
  assert.equal((await stop(s.bossT)).status, 200)
  assert.equal((await start(s.bossT)).status, 200)

  const audit = (await send('GET', '/api/audit?type=integrations', s.bossT)).body.events as { kind: string; actor_name: string }[]
  assert.deepEqual(
    audit.filter((e) => e.kind.startsWith('agents.')).map((e) => [e.kind, e.actor_name]),
    [
      ['agents.release', 'Boss'],
      ['agents.hold', 'Boss'],
    ],
  )
  assert.equal(audit.filter((e) => e.kind.startsWith('project.agents.')).length, 0)

  const feed = async (path: string) =>
    ((await send('GET', path, s.bobT)).body.events as { action: string; actor_name: string }[])
      .filter((e) => e.action.includes('agents.'))
      .map((e) => [e.action, e.actor_name])
  assert.deepEqual(await feed(`/api/activity?project=${s.project}`), [
    ['project.agents.release', 'Boss'],
    ['project.agents.hold', 'Boss'],
  ])
  assert.deepEqual(await feed('/api/activity'), [], 'none in a feed across projects')
  assert.deepEqual(
    (await lines(s.ws, 'project.agents.hold')).map((l) => l.project_id),
    [s.project],
  )
  assert.notEqual(bare, s.project)
})
