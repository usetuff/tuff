import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_HANDOVER_MOST, AgentDisconnected, AgentHandover } from '@tracker/shared-schema'
import { HANDOVER } from '../src/http/agentHandover.js'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { sql } from '../src/db.js'
import { SETTLE } from '../src/notify.js'
import { closeRealtime } from '../src/realtime.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { scheduleDue } from '../src/schedule.js'
import { addPerson, asTableOwner, closeDb, held, inWorkspace, makeOwner, makeProject, severalOn, theClock, uuidv7 } from './helpers.js'

/*
 * An agent disconnected, and its open tasks left to somebody by the same
 * press, migration 539. Every
 * task goes by the rule of an ordinary change of assignee made by the one
 * pressing. The refusals are the ways to give work past that rule: to
 * somebody of another workspace, to an agent that takes none from them,
 * as an agent, with a token, on a project they are not on. The workspace's
 * own domain is in `cloud/agent-handover-host.test.ts`.
 */

RUNNER.wait = 100
RUNNER.poll = 30
/* How slow this machine is today is not what these ask: a minute, but where
   a test is about running out of time. */
HANDOVER.deadline = 60_000
/* And slots of its own: the locks are the whole database's, and another file
   at this one's moment is not what refuses a handover here. */
HANDOVER.slots = [6361, 6362, 6363, 6364]
/** With the deadline as short as this. */
async function within<T>(ms: number, work: () => Promise<T>): Promise<T> {
  HANDOVER.deadline = ms
  try {
    return await work()
  } finally {
    HANDOVER.deadline = 60_000
  }
}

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
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Json }
}
const codeOf = (b: Json) => (b.error as { code?: string } | undefined)?.code
const WEEKDAYS = { every: 'week', weekdays: [1, 2, 3, 4, 5] }
const NINE = { repeat: WEEKDAYS, repeat_at: { time: '09:00', zone: 'UTC' } }

const on = async (task: string) => (await owner()<{ who: string[] }[]>`select assignee_ids as who from task where id = ${task}`)[0]!.who
const runsOf = async (agent: string) => [
  ...(await owner()<{ object_id: string; by_id: string | null; scheduled_for: Date | null }[]>`
    select object_id, by_id, scheduled_for from agent_run where agent_id = ${agent} order by queued_at, id`),
]
const notesOf = async (actor: string) => [
  ...(await owner()<{ object_id: string; reason: string; what: string; kind: string }[]>`
    select object_id, reason, what, kind from notification where actor_id = ${actor} and deleted_at is null order by created_at, id`),
]
const lines = (ws: string, action: string) => owner()<{ project_id: string | null; object_id: string | null; meta: Json }[]>`
  select project_id, object_id, meta from activity_event where workspace_id = ${ws} and action = ${action} order by at, id`
const said = async (ws: string) =>
  (await owner()<{ n: number }[]>`select count(*)::int as n from activity_event where workspace_id = ${ws}`)[0]!.n
/** So many open tasks of an agent's, given it by whoever connected it: a hundred one request at a time is most of a minute. */
const several = (ws: string, project: string, by: string, agent: string, n: number) =>
  owner().begin(async (tx) => {
    await tx`select set_config('app.actor_id', ${by}, true)`
    await tx`
      insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids)
      select gen_random_uuid(), ${ws}, ${project}, ${by}, 'Task ' || i, 'a' || lpad(i::text, 4, '0'), array[${agent}]::uuid[]
      from generate_series(1, ${n}::int) i`
  })
/** Two tasks written by the one asking, the first with the lower id and written last: in the table's order the other comes first. */
async function crossed(ws: string, by: string, low: { project: string; who: string[] }, high: { project: string; who: string[] }) {
  const ids = [uuidv7(), uuidv7()].sort() as [string, string]
  await owner().begin(async (tx) => {
    await tx`select set_config('app.actor_id', ${by}, true)`
    for (const [i, t] of [[1, high] as const, [0, low] as const])
      await tx`
        insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids)
        values (${ids[i]!}, ${ws}, ${t.project}, ${by}, ${`Task ${i}`}, ${`a${i}`}, ${t.who}::uuid[])`
  })
  return ids
}
const holds = async (actor: string) =>
  (
    await owner()<{ n: number }[]>`
      select count(*)::int as n from task where assignee_ids @> array[${actor}]::uuid[] and completed_at is null and deleted_at is null`
  )[0]!.n
const gone = async (agent: string) =>
  (await owner()<{ gone: boolean }[]>`select deleted_at is not null as gone from agent where actor_id = ${agent}`)[0]!.gone

/** An owner in a session of their own, a project, and agents of theirs on demand. */
async function setUp() {
  const boss = await makeOwner()
  const ws = boss.workspaceId
  await owner()`update actor set name = 'Dana' where id = ${boss.ctx.actorId}`
  const session = async (id: string) => (await startSession(id, ws, {}, null)).access_token
  const bossT = await session(boss.ctx.actorId)
  const site = await makeProject(boss.ctx, ws, 'Site')
  const agent = async (name: string, token = bossT, projects = [site]) => {
    const made = await send('POST', '/api/agents', token, { name, project_ids: projects, reach: 'runner' })
    assert.equal(made.status, 201, JSON.stringify(made.body))
    return { id: made.body.agent_id as string, token: made.body.token as string }
  }
  const task = async (title: string, who: string[], more: Json = {}, project = site, token = bossT) => {
    const t = await send('POST', `/api/projects/${project}/tasks`, token, { title, assignee_ids: who, ...more })
    assert.equal(t.status, 201, JSON.stringify(t.body))
    return t.body.id as string
  }
  return { boss, ws, me: boss.ctx.actorId, bossT, site, session, agent, task }
}
const drop = (token: string, agent: string, body?: unknown) => send('DELETE', `/api/agents/${agent}`, token, body)
const count = async (token: string, agent: string) => {
  const r = await send('GET', `/api/agents/${agent}/handover`, token)
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return AgentHandover.strict().parse(r.body)
}

/* ---------------------------------------------------------- handed over */

test('an agent’s open tasks go to another agent by the press that disconnects it, and a schedule wakes the new one', async () => {
  await using _clock = await theClock()
  const { ws, me, bossT, site, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const three = [await task('One', [old.id]), await task('Two', [old.id]), await task('Three', [old.id])]
  const timed = await task('Audit', [old.id], NINE)
  const done = await task('Finished', [old.id])
  assert.equal((await send('PATCH', `/api/tasks/${done}`, bossT, { completed: true })).status, 200)
  assert.deepEqual(await count(bossT, old.id), { tasks: 4, scheduled: 1 })
  const runAt = (await owner()<{ at: Date }[]>`select repeat_run_at as at from task where id = ${timed}`)[0]!.at

  const r = await drop(bossT, old.id, { hand_to: next.id })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.deepEqual(AgentDisconnected.strict().parse(r.body), { ok: true, handed: 4, not_handed: 0 })
  assert.equal(await gone(old.id), true)
  for (const id of [...three, timed]) assert.deepEqual(await on(id), [next.id])
  assert.deepEqual(await on(done), [old.id], 'a finished one keeps who did it')

  /* It is set going on each, as the one pressing, and nothing else is. */
  const woken = await runsOf(next.id)
  assert.deepEqual(new Set(woken.map((x) => x.object_id)), new Set([...three, timed]))
  assert.equal(woken.length, 4)
  assert.ok(woken.every((x) => x.by_id === me && x.scheduled_for === null))

  /* The schedule is as it was, and is the presser's; its time wakes the new agent. */
  const [row] = await owner()<{ by: string; at: Date }[]>`select repeat_by as by, repeat_run_at as at from task where id = ${timed}`
  assert.equal(row!.by, me)
  assert.equal(row!.at.getTime(), runAt.getTime())
  /* What it was given is worked first: a time that comes while the task is
     still queued for the agent adds no second run, whoever is on it. */
  await owner()`update agent_run set state = 'stopped' where agent_id = ${next.id}`
  await owner()`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = null where id = ${timed}`
  await scheduleDue()
  const fired = (await runsOf(next.id)).filter((x) => x.scheduled_for)
  assert.deepEqual(
    fired.map((x) => [x.object_id, x.by_id]),
    [[timed, me]],
  )

  /* One line in the project, and each task's own history says it. */
  const feed = async (q: string) =>
    (await send('GET', `/api/activity?${q}`, bossT)).body.events as { action: string; object_id: string | null; meta: Json }[]
  for (const q of [`project=${site}`, `project=${site}&in=tasks`, '']) {
    const told = (await feed(q)).filter((e) => e.action === 'task.handover' || 'handover' in e.meta)
    assert.deepEqual(
      told.map((e) => [e.action, e.object_id, e.meta]),
      [['task.handover', null, { tasks: 4, taken_off: 'Claude', given_to: 'Helper' }]],
      q,
    )
  }
  const own = (await feed(`object=${three[0]}`)).filter((e) => e.action === 'task.update')
  assert.deepEqual(
    own.map((e) => e.meta),
    [{ given_to: 'Helper', given_ids: [next.id], handover: old.id }],
  )
  const [audit] = await lines(ws, 'agent.disconnect')
  assert.deepEqual(audit!.meta, { agent_id: old.id, handed_to: next.id, handed: 4, not_handed: 0 })
})

test('a person is told once, follows every task, and a schedule left with them stays and wakes nobody', async () => {
  await using _clock = await theClock()
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const old = await agent('Claude')
  const later = await task('Later', [old.id], { due_on: '2027-03-01' })
  const soon = await task('Soon', [old.id], { due_on: '2027-01-10' })
  const timed = await task('Audit', [old.id], NINE)
  const before = await notesOf(sam.actorId)

  assert.deepEqual((await drop(bossT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: 3, not_handed: 0 })
  for (const id of [later, soon, timed]) assert.deepEqual(await on(id), [sam.actorId])
  assert.deepEqual(
    (await notesOf(sam.actorId)).slice(before.length).map((n) => [n.object_id, n.reason, n.kind, n.what]),
    [[soon, 'assigned', 'gave', 'Dana gave you this and 2 more tasks']],
  )
  const follows = await owner()<{ id: string }[]>`
    select object_id as id from subscription where actor_id = ${sam.actorId} and object_type = 'task' and deleted_at is null`
  assert.deepEqual(new Set(follows.map((f) => f.id)), new Set([later, soon, timed]))

  const runs = async () => (await owner()<{ n: number }[]>`select count(*)::int as n from agent_run where object_id = ${timed}`)[0]!.n
  const had = await runs()
  await owner()`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = null where id = ${timed}`
  await scheduleDue()
  assert.equal(await runs(), had)
  const [row] = await owner()<{ timed: boolean }[]>`select repeat_at is not null as timed from task where id = ${timed}`
  assert.equal(row!.timed, true)
})

test('one task is said as one, and taking them yourself tells you nothing', async () => {
  const { boss, ws, me, site, bossT, agent, task } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const [a, b] = [await agent('Claude'), await agent('Codex')]
  await task('Only', [a.id])
  const mine = await task('Mine', [b.id])
  await drop(bossT, a.id, { hand_to: sam.actorId })
  assert.deepEqual(
    (await notesOf(sam.actorId)).map((n) => n.what),
    ['Dana gave it to you'],
  )
  assert.equal((await drop(bossT, b.id, { hand_to: me })).body.handed, 1)
  assert.deepEqual(await on(mine), [me])
  assert.deepEqual(await notesOf(me), [])
})

/* ----------------------------------------------------- not handed over */

test('a task on a project the new one is not on is nobody’s, and the answer counts it', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const other = await makeProject(boss.ctx, ws, 'Other')
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const old = await agent('Claude', bossT, [site, other])
  const here = await task('Here', [old.id])
  const there = await task('There', [old.id], {}, other)
  assert.deepEqual(await count(bossT, old.id), { tasks: 2, scheduled: 0 })
  assert.deepEqual((await drop(bossT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: 1, not_handed: 1 })
  assert.deepEqual(await on(here), [sam.actorId])
  assert.deepEqual(await on(there), [])
  assert.deepEqual(
    (await lines(ws, 'task.handover')).map((l) => [l.project_id, l.meta.tasks]),
    [[site, 1]],
    'and a project where nothing was handed over has no line of it',
  )
  assert.equal((await notesOf(sam.actorId)).filter((n) => n.object_id === there).length, 0)
})

test('without a choice it is as it always was: nobody’s, nobody told, nothing in a project', async () => {
  for (const body of [undefined, '', {}, { hand_to: null }]) {
    const { boss, ws, site, me, bossT, agent, task } = await setUp()
    const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
    const [old, next] = [await agent('Claude'), await agent('Helper')]
    const plain = await task('One', [old.id])
    const timed = await task('Audit', [old.id], NINE)
    const said = async () =>
      (await owner()<{ n: number }[]>`select count(*)::int as n from activity_event where workspace_id = ${ws}`)[0]!.n
    const had = await said()
    const r = await drop(bossT, old.id, body)
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.deepEqual(r.body, { ok: true })
    assert.equal(await gone(old.id), true)
    for (const id of [plain, timed]) assert.deepEqual(await on(id), [])
    const [row] = await owner()<{ by: string; runs: boolean }[]>`
      select repeat_by as by, repeat_run_at is not null as runs from task where id = ${timed}`
    assert.deepEqual({ ...row }, { by: me, runs: true })
    assert.equal(await said(), had + 1, 'the disconnecting itself, in the record')
    assert.deepEqual((await lines(ws, 'agent.disconnect'))[0]!.meta, { agent_id: old.id })
    assert.deepEqual(await notesOf(sam.actorId), [])
    assert.deepEqual(await runsOf(next.id), [])
  }
})

test('work the one pressing cannot see or cannot change is neither counted nor handed over', async () => {
  const { boss, ws, site, bossT, session, agent, task } = await setUp()
  const hidden = await makeProject(boss.ctx, ws, 'Hidden')
  const read = await makeProject(boss.ctx, ws, 'Read')
  const away = await makeProject(boss.ctx, ws, 'Away')
  assert.equal((await send('PATCH', '/api/workspace', bossT, { edit_others_content: 'own_only' })).status, 200)
  /* Yuri may change anybody's task on Site and only his own on Read. */
  const yuri = await addPerson(boss.ctx, ws, 'member', [site, away], ['task.create', 'edit.any'])
  await owner()`
    insert into project_member (id, workspace_id, project_id, actor_id, added_by, rights)
    values (${uuidv7()}, ${ws}, ${read}, ${yuri.actorId}, ${boss.ctx.actorId}, array['task.create'])`
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, bossT, { may_connect_agents: true })).status, 200)
  const yuriT = await session(yuri.actorId)
  const old = await agent('Claude', yuriT, [site, read, away])
  const sam = await addPerson(boss.ctx, ws, 'member', [site, read, away, hidden], [])
  const seen = await task('Seen', [old.id], {}, site, yuriT)
  const his = await task('His own', [old.id], {}, read, yuriT)
  const archived = await task('Archived', [old.id], {}, away, yuriT)
  const [theirs, unseen] = [await task('Somebody’s', [], {}, read), await task('Unseen', [], {}, hidden)]
  /* As they stand after a place was taken away from under them. */
  await owner().begin(async (tx) => {
    await tx`select set_config('app.actor_id', ${yuri.actorId}, true)`
    await tx`update task set assignee_ids = array[${old.id}]::uuid[] where id in (${theirs}, ${unseen})`
  })
  await owner()`update project set archived_at = now() where id = ${away}`

  assert.deepEqual(await count(yuriT, old.id), { tasks: 2, scheduled: 0 })
  assert.deepEqual((await drop(yuriT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: 2, not_handed: 0 })
  assert.deepEqual(await on(seen), [sam.actorId])
  assert.deepEqual(await on(his), [sam.actorId])
  for (const id of [theirs, unseen, archived]) assert.deepEqual(await on(id), [], 'nobody’s, as without a choice')
})

test('the owner ends somebody else’s agent: what they see goes, and to an agent only if it takes work from the owner', async () => {
  const { boss, ws, site, bossT, session, agent, task } = await setUp()
  const yuri = await addPerson(boss.ctx, ws, 'member', [site], ['task.create', 'edit.any'])
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, bossT, { may_connect_agents: true })).status, 200)
  const yuriT = await session(yuri.actorId)
  const [old, own] = [await agent('Claude', yuriT), await agent('Yuri’s other', yuriT)]
  const one = await task('One', [old.id], {}, site, yuriT)

  /* Yuri's other agent takes work from Yuri alone: refused whole, by name. */
  const no = await drop(bossT, old.id, { hand_to: own.id })
  assert.equal(no.status, 403, JSON.stringify(no.body))
  assert.equal(codeOf(no.body), 'agent_takes_work_from_connector')
  assert.equal(await gone(old.id), false)
  assert.deepEqual(await on(one), [old.id])
  assert.deepEqual(await runsOf(own.id), [])

  assert.equal((await send('PATCH', `/api/agents/${own.id}`, yuriT, { takes_work_from: 'project' })).status, 200)
  assert.deepEqual((await drop(bossT, old.id, { hand_to: own.id })).body, { ok: true, handed: 1, not_handed: 0 })
  assert.deepEqual(await on(one), [own.id])
})

test('several on a task: the new one stands where the agent stood, once, and a project kept to one takes no second', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const kept = await makeProject(boss.ctx, ws, 'One each')
  await severalOn(site)
  await severalOn(kept)
  const sam = await addPerson(boss.ctx, ws, 'member', [site, kept], [])
  const [old, next] = [await agent('Claude', bossT, [site, kept]), await agent('Helper', bossT, [site, kept])]
  const first = await task('First', [old.id, sam.actorId])
  const both = await task('Both', [sam.actorId, old.id, next.id])
  const pair = await task('Pair', [old.id, sam.actorId], {}, kept)
  await severalOn(kept, false)
  const had = (await runsOf(next.id)).length
  assert.deepEqual((await drop(bossT, old.id, { hand_to: next.id })).body, { ok: true, handed: 2, not_handed: 1 })
  assert.deepEqual(await on(first), [next.id, sam.actorId])
  assert.deepEqual(await on(both), [sam.actorId, next.id])
  assert.deepEqual(await on(pair), [sam.actorId], 'the others stay')
  assert.deepEqual(
    (await runsOf(next.id)).slice(had).map((x) => x.object_id),
    [first],
    'one already on it is not set going again',
  )
})

test('an agent takes no more scheduled tasks than it may have', async () => {
  const { bossT, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  /* Twenty at most, `task_schedule_room`. */
  for (let i = 0; i < 19; i++) await task(`Its own ${i}`, [next.id], NINE)
  const timed = [await task('A', [old.id], NINE), await task('B', [old.id], NINE)]
  const plain = await task('C', [old.id])
  assert.deepEqual((await drop(bossT, old.id, { hand_to: next.id })).body, { ok: true, handed: 2, not_handed: 1 })
  assert.deepEqual(await on(plain), [next.id])
  assert.deepEqual([...(await on(timed[0]!)), ...(await on(timed[1]!))], [next.id])
})

test('a scheduled task that somebody else’s agent stays on is left when that agent takes no work from the one pressing', async () => {
  const { boss, ws, site, bossT, session, agent, task } = await setUp()
  await severalOn(site)
  const yuri = await addPerson(boss.ctx, ws, 'member', [site], ['task.create', 'edit.any'])
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, bossT, { may_connect_agents: true })).status, 200)
  const yuriT = await session(yuri.actorId)
  const own = await agent('Yuri’s', yuriT)
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  for (const a of [old, next]) assert.equal((await send('PATCH', `/api/agents/${a.id}`, bossT, { takes_work_from: 'project' })).status, 200)
  const both = [old.id, own.id]
  const [timed, other] = [await task('Timed', both, NINE, site, yuriT), await task('Also', both, NINE, site, yuriT)]
  const plain = await task('Plain', both, {}, site, yuriT)
  /* As it is for one task, by the same person. */
  const one = await send('PATCH', `/api/tasks/${other}`, bossT, { assignee_ids: [next.id, own.id] })
  assert.equal(codeOf(one.body), 'agent_takes_work_from_connector')

  assert.deepEqual((await drop(bossT, old.id, { hand_to: next.id })).body, { ok: true, handed: 1, not_handed: 2 })
  assert.deepEqual(await on(plain), [next.id, own.id])
  for (const id of [timed, other]) assert.deepEqual(await on(id), [own.id])
})

/* --------------------------------------------------------------- refused */

test('somebody it cannot be left to is refused before anything is written', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const stranger = await makeOwner()
  const theirs = await send(
    'POST',
    '/api/agents',
    (await startSession(stranger.ctx.actorId, stranger.workspaceId, {}, null)).access_token,
    {
      name: 'Theirs',
      project_ids: [await makeProject(stranger.ctx, stranger.workspaceId, 'Theirs')],
      reach: 'mcp',
    },
  )
  const left = await addPerson(boss.ctx, ws, 'member', [site], [])
  await owner()`update membership set deleted_at = now() where actor_id = ${left.actorId}`
  const invited = await addPerson(boss.ctx, ws, 'member', [site], [])
  await owner()`update membership set joined_at = null where actor_id = ${invited.actorId}`
  const [old, ended, stopped] = [await agent('Claude'), await agent('Ended'), await agent('Stopped')]
  assert.equal((await drop(bossT, ended.id)).status, 200)
  await owner()`update agent set stopped_at = now() where actor_id = ${stopped.id}`
  const one = await task('One', [old.id])
  const said = async () => (await owner()<{ n: number }[]>`select count(*)::int as n from activity_event where workspace_id = ${ws}`)[0]!.n
  const had = await said()

  const nobody: [string, unknown][] = [
    ['another workspace’s person', { hand_to: stranger.ctx.actorId }],
    ['another workspace’s agent', { hand_to: theirs.body.agent_id }],
    ['nobody at all', { hand_to: uuidv7() }],
    ['the agent itself', { hand_to: old.id }],
    ['the agent itself, in capitals', { hand_to: old.id.toUpperCase() }],
    ['an agent already disconnected', { hand_to: ended.id }],
    ['an agent stopped for good', { hand_to: stopped.id }],
    ['somebody who left', { hand_to: left.actorId }],
    ['somebody who has not joined', { hand_to: invited.actorId }],
    ['not an id', { hand_to: 'everyone' }],
    ['several', { hand_to: [boss.ctx.actorId] }],
    ['a word it does not know', { hand_to: boss.ctx.actorId, force: true }],
    ['another shape', [boss.ctx.actorId]],
  ]
  for (const [who, body] of nobody) {
    const r = await drop(bossT, old.id, body)
    assert.equal(r.status, 400, `${who}: ${JSON.stringify(r.body)}`)
    assert.deepEqual(r.body.error, { code: 'invalid', message: 'Choose someone in this workspace.' }, who)
  }
  assert.equal((await drop(bossT, old.id, '{"hand_to":')).status, 400)
  assert.equal(await gone(old.id), false)
  assert.deepEqual(await on(one), [old.id])
  assert.equal(await said(), had)
})

test('nobody hands an agent’s tasks over who could not disconnect it: a member, a token, the agent, another workspace', async () => {
  const { boss, ws, site, bossT, session, agent, task } = await setUp()
  const old = await agent('Claude')
  const one = await task('One', [old.id])
  const lead = await addPerson(boss.ctx, ws, 'member', [site], ['task.create', 'edit.any', 'manage'])
  const stranger = await makeOwner()
  const tries: [string, string, number][] = [
    ['somebody who runs the project', await session(lead.actorId), 404],
    ['the owner’s own token', await issueApiToken(boss.ctx.actorId, ws, 'script'), 403],
    ['the agent itself', old.token, 403],
    ['another workspace’s owner', (await startSession(stranger.ctx.actorId, stranger.workspaceId, {}, null)).access_token, 404],
  ]
  for (const [who, token, status] of tries) {
    assert.equal((await send('GET', `/api/agents/${old.id}/handover`, token)).status, status, who)
    assert.equal((await drop(token, old.id, { hand_to: lead.actorId })).status, status, who)
  }
  assert.equal((await send('GET', `/api/agents/${uuidv7()}/handover`, bossT)).status, 404)
  assert.equal((await send('GET', '/api/agents/nothing/handover', bossT)).status, 404)
  assert.equal(await gone(old.id), false)
  assert.deepEqual(await on(one), [old.id])

  /* And the hold asks it again, whatever path forgot to. */
  const hold = (actor: string) =>
    inWorkspace(
      actor,
      ws,
      async (tx) => (await tx<{ ok: boolean }[]>`select agent_handover_hold(${old.id}, ${lead.actorId}, true) as ok`)[0]!.ok,
    )
  assert.equal(await hold(lead.actorId), false)
  assert.equal(await hold(boss.ctx.actorId), true)
})

test('whoever takes over leaving at the same moment is waited for, and no task is left on them', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const one = await task('One', [old.id])
  {
    await using leaving = await held((tx) => tx`update agent set deleted_at = now() where actor_id = ${next.id}`)
    const press = drop(bossT, old.id, { hand_to: next.id })
    await leaving.waitedOnBy(1)
    await leaving.commit()
    assert.equal((await press).status, 400)
  }
  assert.equal(await gone(old.id), false)
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  {
    await using leaving = await held((tx) => tx`update membership set deleted_at = now() where actor_id = ${sam.actorId}`)
    const press = drop(bossT, old.id, { hand_to: sam.actorId })
    await leaving.waitedOnBy(1)
    await leaving.commit()
    assert.equal((await press).status, 400)
  }
  assert.equal(await gone(old.id), false)
  assert.deepEqual(await on(one), [old.id])
})

test('what changed while the tasks were waited for is asked again: nobody is given a task on a project they were just taken off', async () => {
  const at = await setUp()
  const { boss, ws, site, bossT, agent, task } = at
  const other = await makeProject(boss.ctx, ws, 'Other')
  const sam = await addPerson(boss.ctx, ws, 'member', [site, other], [])
  const offProject = (tx: { (s: TemplateStringsArray, ...v: unknown[]): Promise<unknown> }, project: string, who: string) =>
    tx`update project_member set deleted_at = now() where project_id = ${project} and actor_id = ${who}`

  /* A person, and an agent, who stay on one of the two projects. */
  for (const next of [sam.actorId, (await agent('Helper', bossT, [site, other])).id]) {
    const old = await agent('Claude', bossT, [site, other])
    const [kept, taken] = [await task('One', [old.id]), await task('Two', [old.id], {}, other)]
    await using leaving = await held(async (tx) => {
      await tx`select 1 from task where id = ${taken} for update`
      await offProject(tx as never, other, next)
    })
    const press = drop(bossT, old.id, { hand_to: next })
    await leaving.waitedOnBy(1)
    await leaving.commit()
    assert.deepEqual((await press).body, { ok: true, handed: 1, not_handed: 1 })
    assert.deepEqual([await on(kept), await on(taken)], [[next], []])
  }

  /* Whoever presses, taken off a project meanwhile: its tasks were in the
     number they were shown, and are said to have been left. One finished
     meanwhile was not left by this. */
  const yuri = await another(at)
  const theirs = await yuri.agent('Codex')
  const [seen, done] = [await task('Three', [theirs.id], {}, site, yuri.token), await task('Four', [theirs.id], {}, site, yuri.token)]
  await using leaving = await held(async (tx) => {
    await tx`update task set completed_at = now() where id = ${done}`
    await tx`select 1 from task where id = ${seen} for update`
  })
  const press = drop(yuri.token, theirs.id, { hand_to: yuri.id })
  await leaving.waitedOnBy(1)
  await leaving.commit()
  assert.deepEqual((await press).body, { ok: true, handed: 1, not_handed: 0 })
  assert.deepEqual([await on(seen), await on(done)], [[yuri.id], [theirs.id]])

  const last = await yuri.agent('Gemini')
  const five = await task('Five', [last.id], {}, site, yuri.token)
  await using off = await held(async (tx) => {
    await tx`select 1 from task where id = ${five} for update`
    await offProject(tx as never, site, yuri.id)
  })
  const again = drop(yuri.token, last.id, { hand_to: boss.ctx.actorId })
  await off.waitedOnBy(1)
  await off.commit()
  assert.deepEqual((await again).body, { ok: true, handed: 0, not_handed: 1 })
  assert.deepEqual(await on(five), [])
})

test('an agent disconnected by somebody else a moment before is not there to hand over from', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const old = await agent('Claude')
  const one = await task('One', [old.id])
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  await using ending = await held((tx) => tx`update agent set deleted_at = now() where actor_id = ${old.id}`)
  const press = drop(bossT, old.id, { hand_to: sam.actorId })
  await ending.waitedOnBy(1)
  await ending.commit()
  assert.equal((await press).status, 404)
  assert.deepEqual(await on(one), [old.id])
  assert.deepEqual(await notesOf(sam.actorId), [])
})

test('two agents handed to each other at once: one goes, and the other keeps every task', async () => {
  const { bossT, agent, task } = await setUp()
  const [a, b] = [await agent('Claude'), await agent('Codex')]
  const [one, two] = [await task('One', [a.id]), await task('Two', [b.id])]
  const both = await Promise.all([drop(bossT, a.id, { hand_to: b.id }), drop(bossT, b.id, { hand_to: a.id })])
  /* The other is refused while the first is going, or finds it gone. */
  const [first, other] = both[0]!.status === 200 ? [both[0]!, both[1]!] : [both[1]!, both[0]!]
  assert.equal(first.status, 200, JSON.stringify(both))
  assert.ok(other.status === 409 || other.status === 400, JSON.stringify(both))
  const [went, stays] = first === both[0] ? [a.id, b.id] : [b.id, a.id]
  assert.equal((await drop(bossT, stays, { hand_to: went })).status, 400, 'pressed again, there is nobody there to take them')
  assert.equal(await gone(stays), false)
  assert.deepEqual(await on(one), [stays])
  assert.deepEqual(await on(two), [stays])
})

/* ------------------------------------------- what one press may take */

test('one press gives a hundred tasks at most: past it nothing is written, and with nobody chosen the agent goes as ever', async () => {
  const { boss, ws, me, site, bossT, agent } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const old = await agent('Claude')
  await several(ws, site, me, old.id, AGENT_HANDOVER_MOST + 1)
  assert.deepEqual(await count(bossT, old.id), { tasks: AGENT_HANDOVER_MOST + 1, scheduled: 0 })
  const had = await said(ws)
  const r = await drop(bossT, old.id, { hand_to: sam.actorId })
  assert.equal(r.status, 409, JSON.stringify(r.body))
  assert.deepEqual(r.body.error, {
    code: 'too_many',
    message: `You can give up to ${AGENT_HANDOVER_MOST} tasks at once. Give some away on the board first.`,
  })
  assert.equal(await gone(old.id), false)
  assert.deepEqual([await holds(old.id), await holds(sam.actorId)], [AGENT_HANDOVER_MOST + 1, 0])
  assert.equal(await said(ws), had)
  /* Said before it takes a place: with every one of them taken it is still the answer. */
  const places = HANDOVER.slots
  HANDOVER.slots = []
  try {
    assert.equal(codeOf((await drop(bossT, old.id, { hand_to: sam.actorId })).body), 'too_many')
  } finally {
    HANDOVER.slots = places
  }

  /* One fewer is all of them. */
  await owner()`update task set completed_at = now() where id = (select id from task where assignee_ids @> array[${old.id}]::uuid[] limit 1)`
  assert.deepEqual((await drop(bossT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: AGENT_HANDOVER_MOST, not_handed: 0 })
  assert.equal(await holds(sam.actorId), AGENT_HANDOVER_MOST)

  const other = await agent('Codex')
  await several(ws, site, me, other.id, AGENT_HANDOVER_MOST + 1)
  assert.deepEqual((await drop(bossT, other.id)).body, { ok: true })
  assert.equal(await holds(other.id), 0)
})

/** Somebody the owner lets connect agents, with one of their own. */
async function another(at: Awaited<ReturnType<typeof setUp>>) {
  const yuri = await addPerson(at.boss.ctx, at.ws, 'member', [at.site], ['task.create', 'edit.any'])
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, at.bossT, { may_connect_agents: true })).status, 200)
  const token = await at.session(yuri.actorId)
  return { id: yuri.actorId, token, agent: (name: string) => at.agent(name, token) }
}

test('one handover at a time in a workspace, one for each person, and so many on the server: another is refused at once', async () => {
  const at = await setUp()
  const yuri = await another(at)
  const [a, b, c, next] = [await at.agent('Claude'), await yuri.agent('Codex'), await at.agent('Idle'), await yuri.agent('Helper')]
  assert.equal((await send('PATCH', `/api/agents/${next.id}`, yuri.token, { takes_work_from: 'project' })).status, 200)
  const [one, two] = [await at.task('One', [a.id]), await at.task('Two', [b.id], {}, at.site, yuri.token)]
  /* The same person, owner of another workspace; and somebody else, of a third. */
  const mine = await setUp()
  await owner()`update membership set role = 'member' where workspace_id = ${mine.ws}`
  await owner()`
    insert into membership (id, workspace_id, actor_id, role, joined_at)
    values (${uuidv7()}, ${mine.ws}, ${at.me}, 'owner', now())`
  const mineT = (await startSession(at.me, mine.ws, {}, null)).access_token
  const [d, e] = [await mine.agent('Claude', mineT), await mine.agent('Helper', mineT)]
  const three = await mine.task('Three', [d.id], {}, mine.site, mineT)
  const there = await setUp()
  const [x, y, z] = [await there.agent('Claude'), await there.agent('Helper'), await there.agent('Codex')]
  const four = await there.task('Four', [x.id])

  await using slow = await held((tx) => tx`select 1 from task where id = ${one} for update`)
  const first = drop(at.bossT, a.id, { hand_to: next.id })
  await slow.waitedOnBy(1)
  const refused = async (r: Awaited<ReturnType<typeof drop>>, agent: string, task: string) => {
    assert.equal(r.status, 409, JSON.stringify(r.body))
    assert.deepEqual(r.body.error, { code: 'busy', message: 'Another agent’s tasks are being given away. Try again in a moment.' })
    assert.equal(await gone(agent), false)
    assert.deepEqual(await on(task), [agent])
  }
  await refused(await drop(yuri.token, b.id, { hand_to: next.id }), b.id, two)
  await refused(await drop(mineT, d.id, { hand_to: e.id }), d.id, three)
  /* An agent that hands nothing over waits for none of it. */
  assert.equal((await drop(at.bossT, c.id)).status, 200)
  /* Somebody else's elsewhere goes while there is a slot, and not without one. */
  assert.equal((await drop(there.bossT, x.id, { hand_to: y.id })).status, 200)
  const slots = HANDOVER.slots
  HANDOVER.slots = slots.slice(0, 1)
  try {
    await refused(await drop(there.bossT, y.id, { hand_to: z.id }), y.id, four)
  } finally {
    HANDOVER.slots = slots
  }

  await slow.commit()
  assert.equal((await first).status, 200)
  assert.equal((await drop(yuri.token, b.id, { hand_to: next.id })).status, 200)
  assert.deepEqual([await on(one), await on(two)], [[next.id], [next.id]])
  /* And what was refused for want of a slot is not, once it is free. */
  HANDOVER.slots = slots.slice(0, 1)
  try {
    assert.equal((await drop(there.bossT, y.id, { hand_to: z.id })).status, 200)
  } finally {
    HANDOVER.slots = slots
  }
})

test('past its deadline a handover is taken back whole, and the answer says nothing was changed', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const tasks = [await task('One', [old.id]), await task('Two', [old.id])].sort()
  const had = await said(ws)
  const refused = async (r: Awaited<ReturnType<typeof drop>>) => {
    assert.equal(r.status, 503, JSON.stringify(r.body))
    assert.deepEqual(r.body.error, {
      code: 'slow',
      message: 'That took too long, so nothing was changed. Try again, or give some tasks away on the board first.',
    })
    assert.equal(await gone(old.id), false)
    for (const id of tasks) assert.deepEqual(await on(id), [old.id])
    assert.equal(await said(ws), had)
    assert.deepEqual([await notesOf(sam.actorId), await runsOf(next.id)], [[], []])
  }
  /* No time at all. */
  await refused(await within(0, () => drop(bossT, old.id, { hand_to: sam.actorId })))
  /* A task somebody else is changing. */
  {
    await using _busy = await held((tx) => tx`select 1 from task where id = ${tasks[1]!} for update`)
    await refused(await within(200, () => drop(bossT, old.id, { hand_to: sam.actorId })))
  }
  /* Every task written, and the agent's queue somebody else's. */
  {
    await using busy = await held((tx) => tx`select pg_advisory_xact_lock(hashtext('agent_run:' || ${next.id}))`)
    const press = within(1000, () => drop(bossT, old.id, { hand_to: next.id }))
    await busy.waitedOnBy(1)
    await refused(await press)
  }
  assert.deepEqual((await drop(bossT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: 2, not_handed: 0 })
})

const later = (ms: number) => new Promise((done) => setTimeout(done, ms))

test('the time is the handover’s, and not each wait’s: tasks let go one by one, or one wait after another, do not stretch it', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const old = await agent('Claude')
  const ids: string[] = []
  for (let i = 0; i < 8; i++) ids.push(await task(`Task ${i}`, [old.id]))
  ids.sort()
  /* Eight tasks held, the next let go before the wait for it would be long:
     no one wait is as long as the time there is, and all of them are three
     times as long. */
  const each = await Promise.all(ids.map((id) => held((tx) => tx`select 1 from task where id = ${id} for update`)))
  try {
    let answered = false
    const press = within(500, () => drop(bossT, old.id, { hand_to: sam.actorId })).finally(() => {
      answered = true
    })
    let letGo = 0
    for (const h of each) {
      await later(200)
      if (answered) break
      await h.commit()
      letGo++
    }
    const r = await press
    assert.deepEqual([r.status, codeOf(r.body)], [503, 'slow'], JSON.stringify(r.body))
    assert.ok(letGo < ids.length, 'it answered with some of them still held')
  } finally {
    for (const h of each) await h[Symbol.asyncDispose]()
  }
  assert.equal(await gone(old.id), false)

  /* The agent held first, and then a task: the second wait has what the
     first one left, and is given up with the task still held. */
  await using row = await held((tx) => tx`select 1 from agent where actor_id = ${old.id} for update`)
  await using last = await held((tx) => tx`select 1 from task where id = ${ids[7]!} for update`)
  let answered = false
  const press = within(1000, () => drop(bossT, old.id, { hand_to: sam.actorId })).finally(() => {
    answered = true
  })
  await row.waitedOnBy(1)
  await later(700)
  await row.commit()
  await later(800)
  const inTime = answered
  await last.commit()
  const r = await press
  assert.deepEqual([r.status, codeOf(r.body), inTime], [503, 'slow', true], JSON.stringify(r.body))
  assert.deepEqual([await gone(old.id), await holds(old.id)], [false, 8])
})

test('the time a handover had stays with it: every connection goes back to the pool with its own', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const one = await task('One', [old.id])
  /* All of them at once, so each connection answers for itself. */
  const limits = async () => {
    const rows = await Promise.all(
      Array.from({ length: sql.options.max }, async () => {
        const [r] = await sql<{ pid: number; said: string }[]>`
          select pg_backend_pid() as pid, current_setting('statement_timeout') as said, pg_sleep(0.1)`
        return r!
      }),
    )
    assert.ok(new Set(rows.map((r) => r.pid)).size > 1)
    return [...new Set(rows.map((r) => r.said))]
  }
  const own = await limits()
  assert.equal(own.length, 1)
  {
    await using _busy = await held((tx) => tx`select 1 from task where id = ${one} for update`)
    assert.equal((await within(200, () => drop(bossT, old.id, { hand_to: next.id }))).status, 503)
  }
  assert.deepEqual(await limits(), own, 'given up')
  assert.equal((await drop(bossT, old.id, { hand_to: next.id })).status, 200)
  assert.equal((await drop(bossT, next.id, { hand_to: sam.actorId })).status, 200)
  assert.deepEqual(await limits(), own, 'done')
})

/* ------------------------------------------- two that take the same rows */

test('two agents on the same tasks, one handed over and one disconnected: they take the tasks in one order', async () => {
  const { ws, me, site, bossT, agent } = await setUp()
  await severalOn(site)
  const [old, other, next] = [await agent('Claude'), await agent('Codex'), await agent('Helper')]
  const [low, high] = await crossed(ws, me, { project: site, who: [old.id, other.id] }, { project: site, who: [old.id, other.id] })
  await using first = await held((tx) => tx`select 1 from task where id = ${low} for update`)
  const press = drop(bossT, old.id, { hand_to: next.id })
  await first.waitedOnBy(1)
  const plain = drop(bossT, other.id)
  await first.waitedOnBy(2)
  await first.commit()
  assert.deepEqual([(await press).status, (await plain).status], [200, 200])
  assert.deepEqual([await on(low), await on(high)], [[next.id], [next.id]])
})

test('a task the handover only takes the agent off is held with the ones it gives', async () => {
  const { boss, ws, me, site, bossT, agent } = await setUp()
  const put = await makeProject(boss.ctx, ws, 'Put away')
  for (const p of [site, put]) await severalOn(p)
  const [old, other] = [await agent('Claude', bossT, [site, put]), await agent('Codex', bossT, [site, put])]
  const next = await agent('Helper')
  const [low, high] = await crossed(ws, me, { project: put, who: [old.id, other.id] }, { project: site, who: [old.id, other.id] })
  await owner()`update project set archived_at = now() where id = ${put}`
  await using first = await held((tx) => tx`select 1 from task where id = ${low} for update`)
  const plain = drop(bossT, other.id)
  await first.waitedOnBy(1)
  const press = drop(bossT, old.id, { hand_to: next.id })
  await first.waitedOnBy(2)
  await first.commit()
  assert.deepEqual([(await press).status, (await plain).status], [200, 200])
  assert.deepEqual((await press).body, { ok: true, handed: 1, not_handed: 0 })
  assert.deepEqual([await on(low), await on(high)], [[], [next.id]])
})

test('somebody removed while an agent on their tasks is handed over: theirs and their agents’ tasks are taken in one order', async () => {
  const at = await setUp()
  const { ws, me, site, bossT, agent } = at
  await severalOn(site)
  const yuri = await another(at)
  const [old, next, own] = [await agent('Claude'), await agent('Helper'), await yuri.agent('Codex')]
  assert.equal((await send('PATCH', `/api/agents/${own.id}`, yuri.token, { takes_work_from: 'project' })).status, 200)
  const [low, high] = await crossed(ws, me, { project: site, who: [old.id, own.id] }, { project: site, who: [old.id, yuri.id] })
  await using first = await held((tx) => tx`select 1 from task where id = ${low} for update`)
  const press = drop(bossT, old.id, { hand_to: next.id })
  await first.waitedOnBy(1)
  const removed = send('DELETE', `/api/people/${yuri.id}`, bossT)
  await first.waitedOnBy(2)
  await first.commit()
  assert.deepEqual([(await press).status, (await removed).status], [200, 200])
  assert.deepEqual([await on(low), await on(high)], [[next.id], [next.id]])
})

test('somebody removed as their agent is disconnected: the agent is taken before the tasks by both', async () => {
  const at = await setUp()
  const { ws, me, site, bossT } = at
  await severalOn(site)
  const yuri = await another(at)
  const own = await yuri.agent('Codex')
  assert.equal((await send('PATCH', `/api/agents/${own.id}`, yuri.token, { takes_work_from: 'project' })).status, 200)
  const [low, high] = await crossed(ws, me, { project: site, who: [yuri.id, own.id] }, { project: site, who: [own.id] })
  await using first = await held((tx) => tx`select 1 from task where id = ${low} for update`)
  const removed = send('DELETE', `/api/people/${yuri.id}`, bossT)
  await first.waitedOnBy(1)
  const plain = drop(bossT, own.id)
  await first.waitedOnBy(2)
  await first.commit()
  assert.deepEqual([(await removed).status, (await plain).status], [200, 200])
  assert.deepEqual([await on(low), await on(high)], [[], []])
})

test('an account put out as an agent it connected is handed over: the two cross with nothing', async () => {
  const at = await setUp()
  const yuri = await another(at)
  const [old, next] = [await yuri.agent('Claude'), await at.agent('Helper')]
  const one = await at.task('One', [old.id], {}, at.site, yuri.token)
  await using first = await held((tx) => tx`select 1 from agent where actor_id = ${old.id} for update`)
  const out = owner()`select put_out(${yuri.id}, false)`.execute()
  await first.waitedOnBy(1)
  const press = drop(at.bossT, old.id, { hand_to: next.id })
  await first.waitedOnBy(2)
  await first.commit()
  await out
  assert.deepEqual((await press).body, { ok: true, handed: 1, not_handed: 0 })
  assert.deepEqual(await on(one), [next.id])
  const [m] = await owner()<
    { joined_at: Date | null }[]
  >`select joined_at from membership where workspace_id = ${at.ws} and actor_id = ${yuri.id}`
  assert.equal(m!.joined_at, null)
})

test('the agent taking over is told once every task is written, so another scheduled task given to it meanwhile crosses with nothing', async () => {
  await using _clock = await theClock()
  const { ws, bossT, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const [plain, timed] = [await task('Plain', [old.id]), await task('Audit', [old.id], NINE)]
  /* What putting the agent on a task with a time takes, in its order: the
     room under the caps (`task_schedule_room`), then the agent's queue. */
  await using other = await held((tx) => tx`select pg_advisory_xact_lock(hashtext('task_schedule:' || ${ws}))`)
  const press = drop(bossT, old.id, { hand_to: next.id })
  await other.waitedOnBy(1)
  await other.and((tx) => tx`select pg_advisory_xact_lock(hashtext('agent_run:' || ${next.id}))`)
  await other.commit()
  assert.deepEqual((await press).body, { ok: true, handed: 2, not_handed: 0 })
  assert.deepEqual(new Set((await runsOf(next.id)).map((x) => x.object_id)), new Set([plain, timed]))
})

test('whoever connected an agent removed as it is disconnected: the two cross with nothing, whoever takes over', async () => {
  for (const taker of ['the one removed', 'another agent of theirs'] as const) {
    const { boss, ws, site, bossT, session, agent, task } = await setUp()
    const yuri = await addPerson(boss.ctx, ws, 'member', [site], ['task.create', 'edit.any'])
    assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, bossT, { may_connect_agents: true })).status, 200)
    const yuriT = await session(yuri.actorId)
    const [old, own] = [await agent('Claude', yuriT), await agent('Codex', yuriT)]
    assert.equal((await send('PATCH', `/api/agents/${own.id}`, yuriT, { takes_work_from: 'project' })).status, 200)
    const one = await task('One', [old.id], {}, site, yuriT)
    /* As `workspace_member_end` goes: their membership, then their agents one by one. */
    await using leaving = await held(async (tx) => {
      await tx`select 1 from membership where workspace_id = ${ws} and actor_id = ${yuri.actorId} for update`
      if (taker !== 'the one removed') await tx`select agent_end(${own.id}, ${ws})`
    })
    const press = drop(bossT, old.id, { hand_to: taker === 'the one removed' ? yuri.actorId : own.id })
    await leaving.waitedOnBy(1)
    await leaving.and((tx) => tx`select workspace_member_end(${ws}, ${yuri.actorId})`)
    await leaving.commit()
    assert.equal((await press).status, 404, taker)
    assert.equal(await gone(old.id), true)
    assert.deepEqual(await on(one), [])
  }
})

test('how much of it waits for the agent is as when a person gives the tasks: twenty runs, all while agents are stopped, a call each by webhook', async () => {
  const most = 22
  const made = async () => {
    const at = await setUp()
    const [old, next] = [await at.agent('Claude'), await at.agent('Helper')]
    await several(at.ws, at.site, at.me, old.id, most)
    return { ...at, old, next }
  }
  const plain = await made()
  assert.equal((await drop(plain.bossT, plain.old.id, { hand_to: plain.next.id })).body.handed, most)
  assert.equal(await holds(plain.next.id), most)
  assert.equal((await runsOf(plain.next.id)).length, 20)

  const stopped = await made()
  assert.equal((await send('POST', '/api/workspace/agents/stop', stopped.bossT, { stop: true })).status, 200)
  assert.equal((await drop(stopped.bossT, stopped.old.id, { hand_to: stopped.next.id })).body.handed, most)
  assert.equal((await runsOf(stopped.next.id)).length, most)

  const hook = await made()
  const id = uuidv7()
  await inWorkspace(hook.me, hook.ws, async (tx) => {
    const [r] = await tx<{ ok: boolean }[]>`
      select agent_connect(${id}, 'Hook', ${[hook.site]}::uuid[], 'webhook', array['task.create', 'edit.any'],
                           'https://hook.test/in', 'whsec') as ok`
    assert.equal(r!.ok, true)
  })
  assert.equal((await drop(hook.bossT, hook.old.id, { hand_to: id })).body.handed, most)
  const [calls] = await owner()<{ n: number }[]>`
    select count(*)::int as n from webhook_delivery d join webhook w on w.id = d.webhook_id
    where w.agent_id = ${id} and d.event = 'agent.assigned'`
  assert.equal(calls!.n, most)
})

test('GitHub and the workspace’s webhooks hear of every task given, and not of the line for the feed', async () => {
  const { ws, me, site, bossT, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const three = [await task('One', [old.id]), await task('Two', [old.id]), await task('Three', [old.id])]
  const hook = uuidv7()
  await inWorkspace(me, ws, async (tx) => {
    const install = uuidv7()
    const n = Math.floor(Math.random() * 1e9)
    await tx`
      insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
      values (${install}, ${ws}, ${n}, 'acme', 'Organization', ${me})`
    await tx`
      insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, issues, linked_by)
      values (${uuidv7()}, ${ws}, ${site}, ${install}, ${n}, 'acme/site', true, true, ${me})`
    await tx`
      insert into webhook (id, workspace_id, url, events, secret_enc, created_by)
      values (${hook}, ${ws}, 'https://hook.test/in', '{}', 'x', ${me})`
  })
  /* The queue is the whole server's, and another file sends what is in it.
     A project's waits while an earlier one of it is on its way, as this is. */
  const first = uuidv7()
  await owner()`
    insert into github_out (id, workspace_id, project_id, kind, object_id, actor_id, created_at, claimed_at, tries)
    values (${first}, ${ws}, ${site}, 'task', ${three[0]!}, ${me}, now() - interval '1 minute', now(), 1)`
  assert.equal((await drop(bossT, old.id, { hand_to: next.id })).body.handed, 3)
  const owed = await owner()<
    { object_id: string; kind: string }[]
  >`with gone as (delete from github_out where project_id = ${site} returning id, object_id, kind)
    select object_id, kind from gone where id <> ${first} order by id`
  assert.deepEqual(
    owed.map((o) => [o.object_id, o.kind]),
    [...three].sort().map((id) => [id, 'task']),
  )
  const calls = await owner()<{ event: string; payload: Json }[]>`
    select event, payload from webhook_delivery where webhook_id = ${hook} order by event, payload->>'object_id'`
  assert.deepEqual(
    calls.map((c) => [c.event, c.payload.object_id]),
    [['agent.disconnect', null], ...[...three].sort().map((id) => ['task.update', id])],
  )
  assert.deepEqual(calls[1]!.payload, {
    project_id: site,
    object_type: 'task',
    object_id: [...three].sort()[0],
    actor_id: me,
    origin: 'web',
    given_to: 'Helper',
    given_ids: [next.id],
    handover: old.id,
  })
})

/* Asked of each task given, with all of them held (`follow_for`): reading the
   whole table for it made the hold as long as the server is large. */
test('what somebody stopped following is found by its index, and not by reading everything followed', async () => {
  const plan = await owner().begin(async (tx) => {
    await tx`set local enable_seqscan = off`
    const rows = await tx<{ 'QUERY PLAN': unknown }[]>`
      explain (format json)
      update subscription set deleted_at = null, updated_at = now()
      where object_type = 'task' and object_id = ${uuidv7()} and actor_id = ${uuidv7()} and deleted_at is not null`
    return JSON.stringify(rows[0]!['QUERY PLAN'])
  })
  assert.match(plan, /subscription_taken_off/)
})

test('of the tasks given to an agent the ones still being written wait, each its own minute, and the others wake it now', async () => {
  const { ws, me, bossT, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const [quiet, fresh, fresher] = [await task('Quiet', [old.id]), await task('Fresh', [old.id]), await task('Fresher', [old.id])]
  /* As the tables' owner, past the trigger that stamps a change. */
  const ago = async (id: string, seconds: number) =>
    owner().begin(async (tx) => {
      await tx`set local session_replication_role = replica`
      await tx`update task set updated_at = now() - make_interval(secs => ${seconds}) where id = ${id}`
    })
  await ago(quiet, 3600)
  await ago(fresh, 50)
  await ago(fresher, 5)
  SETTLE.quiet = 60
  try {
    assert.equal((await drop(bossT, old.id, { hand_to: next.id })).body.handed, 3)
  } finally {
    SETTLE.quiet = 0
  }
  assert.deepEqual(
    (await runsOf(next.id)).map((r) => r.object_id),
    [quiet],
  )
  const waits = await owner()<{ task_id: string; by_id: string; reason: string }[]>`
    select task_id, by_id, reason from agent_wake_wait where workspace_id = ${ws} and agent_id = ${next.id} order by due_at`
  assert.deepEqual(
    [...waits],
    [fresh, fresher].map((id) => ({ task_id: id, by_id: me, reason: 'assigned' })),
  )
})

/* ---------------------------------------------- at the same moment */

test('a task being given to an agent as it is disconnected is nobody’s, whichever is written first, and neither waits', async () => {
  const { ws, me, site, bossT, agent, task } = await setUp()
  const old = await agent('Claude')
  /* Written and not yet committed: the disconnect cannot see it and does not wait; the commit finds the agent gone. */
  const id = uuidv7()
  await using giving = await held(async (tx) => {
    await tx`select set_config('app.actor_id', ${me}, true)`
    await tx`
      insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids)
      values (${id}, ${ws}, ${site}, ${me}, 'Meanwhile', 'a0', ${[old.id]}::uuid[])`
  })
  assert.equal((await drop(bossT, old.id)).status, 200)
  await giving.commit()
  assert.deepEqual(await on(id), [])

  /* Being disconnected and not yet committed: the task is written without it, and nobody waits. */
  const next = await agent('Codex')
  const mine = await task('Mine', [me])
  await using leaving = await held(async (tx) => {
    await tx`select agent_end(${next.id}, ${ws})`
  })
  const made = await task('Too late', [next.id])
  assert.deepEqual(await on(made), [])
  assert.equal((await send('PATCH', `/api/tasks/${mine}`, bossT, { assignee_ids: [next.id] })).status, 200)
  assert.deepEqual(await on(mine), [])
  await leaving.commit()
  /* And one gone already is refused, as before. */
  assert.equal((await send('PATCH', `/api/tasks/${mine}`, bossT, { assignee_ids: [next.id] })).status, 400)
})

test('somebody whose leaving did not happen keeps the tasks they are given after it', async () => {
  const { ws, bossT, agent, task } = await setUp()
  const kept = await agent('Claude')
  await assert.rejects(
    owner().begin(async (tx) => {
      await tx`select agent_end(${kept.id}, ${ws})`
      throw new Error('taken back')
    }),
  )
  assert.deepEqual(await on(await task('After', [kept.id])), [kept.id])
  assert.equal((await drop(bossT, kept.id)).status, 200)
})

test('tasks made for an agent all through its disconnecting: none is left on it, and nothing fails', async () => {
  const { bossT, site, agent } = await setUp()
  for (let round = 0; round < 10; round++) {
    const old = await agent(`Claude ${round}`)
    const spare = await send('POST', `/api/projects/${site}/tasks`, bossT, { title: 'Spare' })
    const press = new Promise((r) => setTimeout(r, round * 3)).then(() => drop(bossT, old.id))
    const made = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        i % 2
          ? send('POST', `/api/projects/${site}/tasks`, bossT, { title: `T${i}`, assignee_ids: [old.id] })
          : send('PATCH', `/api/tasks/${spare.body.id as string}`, bossT, { assignee_ids: [old.id] }),
      ),
    )
    assert.equal((await press).status, 200)
    for (const m of made) assert.ok([200, 201, 400].includes(m.status), `${m.status} ${JSON.stringify(m.body)}`)
    assert.equal(await holds(old.id), 0, `round ${round}`)
  }
})

test('an agent disconnected as its list is taken away, or starts finishing work, or its tasks are finished: a hundred times, no 500', async () => {
  const { boss, ws, me, bossT, agent } = await setUp()
  let site = ''
  const lists = async () => {
    const r = await send('POST', `/api/projects/${site}/lists`, bossT, { name: `L${uuidv7()}` })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  for (let round = 0; round < 100; round++) {
    /* A project holds fifty lists. */
    if (round % 40 === 0) site = await makeProject(boss.ctx, ws, `Site ${round}`)
    const [old, list] = [await agent(`Claude ${round}`, bossT, [site]), await lists()]
    /* Written with the later id first, so a table's order is not the ids'. */
    const ids = Array.from({ length: 12 }, () => uuidv7())
      .sort()
      .reverse()
    await owner().begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${me}, true)`
      for (const [i, id] of ids.entries())
        await tx`
          insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids, list_id, parent_id)
          values (${id}, ${ws}, ${site}, ${me}, ${`T${i}`}, ${`a${i}`}, ${[old.id]}::uuid[], ${list}, ${i > 5 ? ids[0]! : null})`
    })
    const other =
      round % 3 === 0
        ? [send('DELETE', `/api/lists/${list}?into=nowhere`, bossT)]
        : round % 3 === 1
          ? [send('PATCH', `/api/lists/${list}`, bossT, { finishes: true })]
          : ids.slice(0, 6).map((id) => send('PATCH', `/api/tasks/${id}`, bossT, { completed: true }))
    const all = await Promise.all([drop(bossT, old.id), ...other])
    for (const r of all) assert.equal(r.status, 200, `round ${round}: ${JSON.stringify(r.body)}`)
    assert.equal(await holds(old.id), 0, `round ${round}`)
  }
})

test('a finished task opened and given in one change is judged as the open one it becomes', async () => {
  const { ws, me, bossT, site, agent, task } = await setUp()
  const old = await agent('Claude')
  const made = await send('POST', `/api/projects/${site}/lists`, bossT, { name: `Done ${uuidv7()}` })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.equal((await send('PATCH', `/api/lists/${made.body.id as string}`, bossT, { finishes: true })).status, 200)
  const [first, second] = [await task('First', [], { list_id: made.body.id }), await task('Second', [], { list_id: made.body.id })]
  const opening = await send('POST', `/api/projects/${site}/lists`, bossT, { name: `Open ${uuidv7()}` })
  const open = opening.body.id as string
  /* Written first, and committed after the agent has gone. */
  await using giving = await held(async (tx) => {
    await tx`select set_config('app.actor_id', ${me}, true)`
    await tx`update task set list_id = ${open}, assignee_ids = array[${old.id}]::uuid[] where id = ${first}`
  })
  assert.equal((await drop(bossT, old.id)).status, 200)
  await giving.commit()
  assert.deepEqual(await on(first), [])
  /* Written after. */
  const next = await agent('Codex')
  await using leaving = await held((tx) => tx`select agent_end(${next.id}, ${ws})`)
  const r = await send('PATCH', `/api/tasks/${second}`, bossT, { list_id: open, assignee_ids: [next.id] })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.deepEqual(await on(second), [])
  /* And nothing says it was given: not the answer, the feed, nor a note. */
  assert.deepEqual(r.body.waking ?? [], [])
  const third = await task('Third', [next.id], { list_id: open })
  const about = (await lines(ws, 'task.update'))
    .concat(await lines(ws, 'task.create'))
    .filter((l) => [second, third].includes(l.object_id!))
  assert.deepEqual(await on(third), [])
  assert.ok(about.length >= 2)
  for (const l of about) assert.ok(!('given_ids' in l.meta) && !('given_to' in l.meta), JSON.stringify(l.meta))
  assert.deepEqual(
    (await notesOf(next.id)).filter((n) => [second, third].includes(n.object_id)),
    [],
  )
  await leaving.commit()
})

test('a task given to an agent while its handover works is not lost when the handover is taken back', async () => {
  const { me, bossT, agent, task } = await setUp()
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const one = await task('One', [old.id])
  /* A task of the agent's held by somebody, so the handover waits past its time; and another being given. */
  await using busy = await held((tx) => tx`select 1 from task where id = ${one} for update`)
  const two = await task('Two', [])
  await using giving = await held(async (tx) => {
    await tx`select set_config('app.actor_id', ${me}, true)`
    await tx`update task set assignee_ids = array[${old.id}]::uuid[] where id = ${two}`
  })
  const usual = HANDOVER.deadline
  HANDOVER.deadline = 1500
  try {
    const press = drop(bossT, old.id, { hand_to: next.id })
    await busy.waitedOnBy(1)
    const meanwhile = await task('Meanwhile', [old.id])
    const r = await press
    assert.deepEqual([r.status, codeOf(r.body)], [503, 'slow'])
    assert.deepEqual(await on(meanwhile), [old.id])
    await giving.commit()
    await busy.commit()
    assert.equal(await holds(old.id), 3)
  } finally {
    HANDOVER.deadline = usual
  }
})

test('people making tasks that call in the one who takes over, all through handovers: nobody gets a 500', async () => {
  const { bossT, site, agent, task } = await setUp()
  const next = await agent('Helper')
  const calling = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { id: next.id, label: 'Helper' } }] }],
  }
  const said: number[] = []
  for (let round = 0; round < 8; round++) {
    const old = await agent(`Claude ${round}`)
    for (const t of ['a', 'b', 'c']) await task(t, [old.id])
    let going = true
    const making = [
      { title: 'For Claude, naming Helper', assignee_ids: [old.id], body: calling },
      { title: 'For Claude', assignee_ids: [old.id] },
      { title: 'Naming Helper', body: calling },
    ].map(async (body) => {
      while (going) said.push((await send('POST', `/api/projects/${site}/tasks`, bossT, body)).status)
    })
    await new Promise((r) => setTimeout(r, 20))
    const press = await drop(bossT, old.id, { hand_to: next.id })
    going = false
    await Promise.all(making)
    assert.equal(press.status, 200, `round ${round}: ${JSON.stringify(press.body)}`)
    assert.equal(await holds(old.id), 0, `round ${round}`)
  }
  assert.deepEqual(
    [...new Set(said)].filter((x) => x !== 201 && x !== 400),
    [],
    `${said.length} made`,
  )
})

test('a copy, the next of a series and a message made a task, as the agent on them leaves: nobody is told', async () => {
  const { ws, boss, site, bossT, agent, task } = await setUp()
  const old = await agent('Claude')
  const first = await task('Copied', [old.id])
  const weekly = await task('Weekly', [old.id], { due_on: '2030-01-07', repeat: { every: 'week' } })
  const list = await send('GET', `/api/projects/${site}/lists`, bossT)
  const lists = ((list.body.lists ?? list.body) as { id: string }[]).map((l) => l.id)
  await owner()`update task_list set agent_id = ${old.id} where id = any(${lists}::uuid[])`
  const room = { id: uuidv7() }
  await owner()`insert into conversation (id, workspace_id, project_id, name) values (${room.id}, ${ws}, ${site}, 'Team')`
  const message = uuidv7()
  await owner()`insert into message (id, workspace_id, conversation_id, author_id, body)
    values (${message}, ${ws}, ${room.id}, ${boss.ctx.actorId}, ${owner().json({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Do it' }] }] })})`
  const had = new Set((await notesOf(old.id)).map((n) => n.object_id))
  await using leaving = await held((tx) => tx`select pg_advisory_xact_lock(54200, hashtext(${ws}::text || ${old.id}::text))`)
  const copy = await send('POST', `/api/tasks/${first}/copy`, bossT, { project_id: site })
  assert.equal(copy.status, 201, JSON.stringify(copy.body))
  const said = await send('POST', `/api/messages/${message}/promote`, bossT, { to: 'task', title: 'Said' })
  assert.ok(said.status < 300, JSON.stringify(said.body))
  assert.equal((await send('PATCH', `/api/tasks/${weekly}`, bossT, { completed: true })).status, 200)
  const made = await owner()<{ id: string; assignee_ids: string[] }[]>`
    select id, assignee_ids from task where project_id = ${site} and id not in (${first}, ${weekly})`
  assert.equal(made.length, 3)
  assert.deepEqual(
    made.flatMap((t) => t.assignee_ids),
    [],
  )
  assert.deepEqual(
    (await notesOf(old.id)).filter((n) => !had.has(n.object_id)),
    [],
  )
  assert.deepEqual(
    (await runsOf(old.id)).filter((x) => made.some((t) => t.id === x.object_id)),
    [],
  )
  await leaving.commit()
})

test('a finished or deleted task of somebody gone is nobody’s once it is open again', async () => {
  const { bossT, agent, task } = await setUp()
  const old = await agent('Claude')
  const [done, away] = [await task('Done', [old.id]), await task('Away', [old.id])]
  assert.equal((await send('PATCH', `/api/tasks/${done}`, bossT, { completed: true })).status, 200)
  assert.equal((await send('DELETE', `/api/tasks/${away}`, bossT)).status, 200)
  assert.equal((await drop(bossT, old.id)).status, 200)
  assert.deepEqual(await on(done), [old.id], 'who did it is kept')
  assert.equal((await send('PATCH', `/api/tasks/${done}`, bossT, { completed: false })).status, 200)
  assert.equal((await send('POST', `/api/tasks/${away}/restore`, bossT)).status, 200)
  assert.deepEqual([await on(done), await on(away)], [[], []])
})

test('an agent with work queued, given more all through its disconnecting: forty times, no 500 and nothing left on it', async () => {
  const { bossT, agent, task } = await setUp()
  for (let round = 0; round < 40; round++) {
    const old = await agent(`Claude ${round}`)
    const tasks = await Promise.all(Array.from({ length: 5 }, (_, i) => task(`T${i}`, [])))
    /* Quiet for over a minute, so being given one queues its run at once; and a run of each waits already. */
    await owner()`update task set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour' where id = any(${tasks}::uuid[])`
    await owner()`
      insert into agent_run (id, workspace_id, agent_id, object_type, object_id, project_id, reason, state)
      select gen_random_uuid(), t.workspace_id, ${old.id}, 'task', t.id, t.project_id, 'mentioned', 'queued'
      from task t where t.id = any(${tasks}::uuid[])`
    const all = await Promise.all([
      ...tasks.map((id) => send('PATCH', `/api/tasks/${id}`, bossT, { assignee_ids: [old.id] })),
      new Promise((r) => setTimeout(r, round % 12)).then(() => drop(bossT, old.id)),
    ])
    assert.equal(all.at(-1)!.status, 200, `round ${round}: ${JSON.stringify(all.at(-1)!.body)}`)
    for (const r of all) assert.ok([200, 400].includes(r.status), `round ${round}: ${JSON.stringify(r.body)}`)
    assert.equal(await holds(old.id), 0, `round ${round}`)
  }
})
