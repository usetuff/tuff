import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_HANDOVER_MOST, AgentDisconnected, AgentHandover } from '@tracker/shared-schema'
import { HANDOVER } from '../src/http/agentHandover.js'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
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
    inWorkspace(actor, ws, async (tx) => (await tx<{ ok: boolean }[]>`select agent_handover_hold(${old.id}, ${lead.actorId}) as ok`)[0]!.ok)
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

  /* One fewer is all of them. */
  await owner()`update task set completed_at = now() where id = (select id from task where assignee_ids @> array[${old.id}]::uuid[] limit 1)`
  assert.deepEqual((await drop(bossT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: AGENT_HANDOVER_MOST, not_handed: 0 })
  assert.equal(await holds(sam.actorId), AGENT_HANDOVER_MOST)

  const other = await agent('Codex')
  await several(ws, site, me, other.id, AGENT_HANDOVER_MOST + 1)
  assert.deepEqual((await drop(bossT, other.id)).body, { ok: true })
  assert.equal(await holds(other.id), 0)
})

test('one handover at a time in a workspace: another is refused at once, and nothing else waits for it', async () => {
  const { bossT, agent, task } = await setUp()
  const [a, b, c, next] = [await agent('Claude'), await agent('Codex'), await agent('Idle'), await agent('Helper')]
  const [one, two] = [await task('One', [a.id]), await task('Two', [b.id])]
  await using slow = await held((tx) => tx`select 1 from task where id = ${one} for update`)
  const first = drop(bossT, a.id, { hand_to: next.id })
  await slow.waitedOnBy(1)
  const second = await drop(bossT, b.id, { hand_to: next.id })
  assert.equal(second.status, 409, JSON.stringify(second.body))
  assert.deepEqual(second.body.error, { code: 'busy', message: 'Another agent’s tasks are being given away. Try again in a moment.' })
  assert.equal(await gone(b.id), false)
  assert.deepEqual(await on(two), [b.id])
  /* An agent that hands nothing over, and another workspace's handover. */
  assert.equal((await drop(bossT, c.id)).status, 200)
  const there = await setUp()
  const [x, y] = [await there.agent('Claude'), await there.agent('Helper')]
  await there.task('Three', [x.id])
  assert.equal((await drop(there.bossT, x.id, { hand_to: y.id })).status, 200)

  await slow.commit()
  assert.equal((await first).status, 200)
  assert.equal((await drop(bossT, b.id, { hand_to: next.id })).status, 200)
  assert.deepEqual([await on(one), await on(two)], [[next.id], [next.id]])
})

test('past its deadline a handover is taken back whole, and the answer says nothing was changed', async () => {
  const { boss, ws, site, bossT, agent, task } = await setUp()
  const sam = await addPerson(boss.ctx, ws, 'member', [site], [])
  const [old, next] = [await agent('Claude'), await agent('Helper')]
  const tasks = [await task('One', [old.id]), await task('Two', [old.id])]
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
  /* The clock is looked at with a task already written. */
  for (const to of [sam.actorId, next.id]) await refused(await within(0, () => drop(bossT, old.id, { hand_to: to })))
  /* And one kept waiting by somebody else's work gives up as well. */
  {
    await using _busy = await held((tx) => tx`select 1 from task where id = ${tasks[1]!} for update`)
    await refused(await within(200, () => drop(bossT, old.id, { hand_to: sam.actorId })))
  }
  assert.deepEqual((await drop(bossT, old.id, { hand_to: sam.actorId })).body, { ok: true, handed: 2, not_handed: 0 })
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
