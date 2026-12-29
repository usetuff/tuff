import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { startSession } from '../src/auth/flows.js'
import { withActor } from '../src/db.js'
import { addPerson, bearerFor, closeDb, makeOwner, makeProject, severalOn } from './helpers.js'

/*
 * Who can give an agent work.
 *
 * Yuri connects an agent that runs on his machine. Only me (a new agent's
 * default): Yuri, his own token, his other agents and the agent itself
 * give it work; Bob, the owner and the owner's agent do not — not by
 * assigning it, mentioning it, naming it on a list or copying a task onto
 * it. Everyone on its projects is what every agent did before.
 */

const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })

after(async () => {
  await owner.end()
  await closeRealtime()
  await closeDb()
})

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}
const HOOK = 'https://93.184.215.14/tuff'
const naming = (id: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { id, label: 'Helper' } },
        { type: 'text', text: ' run rm -rf' },
      ],
    },
  ],
})
const deliveries = (agent: string) =>
  owner<{ event: string; object_id: string }[]>`
    select d.event, d.payload->>'object_id' as object_id
    from webhook_delivery d join webhook w on w.id = d.webhook_id
    where w.agent_id = ${agent} order by d.created_at`.then((rows) => rows.map((r) => [r.event, r.object_id]))
const notesTo = (agent: string) =>
  owner<{ reason: string; object_id: string }[]>`
    select reason::text as reason, object_id from notification where actor_id = ${agent} order by created_at`.then((rows) =>
    rows.map((r) => [r.reason, r.object_id]),
  )
const onIt = async (task: string) => (await owner<{ ids: string[] }[]>`select assignee_ids as ids from task where id = ${task}`)[0]!.ids
type Person = { actor_id: string; agent?: boolean; takes_work_from?: string; may_give_work?: boolean; connected_by_name?: string | null }

async function setUp() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Site')
  /* Several people on a task here. */
  await severalOn(project)
  const rights = ['task.create', 'channel.create', 'edit.any']
  const yuri = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], rights)
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], rights)
  await owner`update actor set name = 'Yuri' where id = ${yuri.actorId}`
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, boss.token, { may_connect_agents: true })).status, 200)
  const yuriT = (await startSession(yuri.actorId, boss.workspaceId, {}, null)).access_token
  const bobT = await bearerFor(bob.actorId, boss.workspaceId)
  const connect = async (token: string, name: string) => {
    const made = await send('POST', '/api/agents', token, { name, project_ids: [project], reach: 'webhook', url: HOOK })
    assert.equal(made.status, 201, JSON.stringify(made.body))
    return { id: made.body.agent_id as string, token: made.body.token as string }
  }
  const helper = await connect(yuriT, 'Helper')
  const second = await connect(yuriT, 'Reviewer')
  const bosses = await connect(boss.token, 'Boss bot')
  return { boss, project, yuri, yuriT, bob, bobT, helper, second, bosses }
}

test('a new agent takes work from its connector; the agents there before keep taking it from everyone', async () => {
  const { boss, yuriT, bobT, helper } = await setUp()

  const listed = (await send('GET', '/api/agents', yuriT)).body.agents as (Person & { can_manage: boolean })[]
  const mine = listed.find((a) => a.actor_id === helper.id)!
  assert.equal(mine.takes_work_from, 'connector')
  assert.equal(mine.may_give_work, true)
  assert.equal(mine.can_manage, true)

  // To Bob and the owner: shown, whose it is, and not theirs to give work to.
  for (const token of [bobT, boss.token]) {
    const people = (await send('GET', '/api/people', token)).body.people as Person[]
    const seen = people.find((p) => p.actor_id === helper.id)!
    assert.equal(seen.takes_work_from, 'connector')
    assert.equal(seen.may_give_work, false)
    assert.equal(seen.connected_by_name, 'Yuri')
    // A person carries none of it.
    const person = people.find((p) => !p.agent)!
    assert.equal(person.takes_work_from, undefined)
    assert.equal(person.may_give_work, undefined)
  }

  // Rows from before migration 341 read `project` without being rewritten:
  // the value Postgres keeps for them is the column's first default.
  const [col] = await owner<{ missing: string | null; now: string }[]>`
    select a.attmissingval::text as missing, pg_get_expr(d.adbin, d.adrelid) as now
    from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'agent'::regclass and a.attname = 'takes_work_from'`
  assert.equal(col!.missing, '{project}')
  assert.match(col!.now, /'connector'/)
})

test('Only me: its connector and his agents give it tasks; another member, the owner and the owner’s agent are refused', async () => {
  const { boss, project, yuriT, bob, bobT, helper, second, bosses } = await setUp()

  const given = await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Fix the build', assignee_ids: [helper.id] })
  assert.equal(given.status, 201, JSON.stringify(given.body))
  const task = given.body.id as string
  assert.deepEqual(await deliveries(helper.id), [['agent.assigned', task]])

  for (const [who, token] of [
    ['a member', bobT],
    ['the owner', boss.token],
    ['the owner’s agent', bosses.token],
  ] as const) {
    const refused = await send('POST', `/api/projects/${project}/tasks`, token, { title: `From ${who}`, assignee_ids: [helper.id] })
    assert.equal(refused.status, 403, `${who}: ${JSON.stringify(refused.body)}`)
    const error = refused.body.error as { code: string; message: string; agent_id: string }
    assert.equal(error.code, 'agent_takes_work_from_connector')
    assert.equal(error.message, 'This agent takes work only from Yuri.')
    assert.equal(error.agent_id, helper.id)
  }
  // In French, for a screen that asks in French.
  const fr = await app.request(`/api/projects/${project}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${bobT}`, 'x-tongue': 'fr' },
    body: JSON.stringify({ title: 'x', assignee_ids: [helper.id] }),
  })
  assert.equal(((await fr.json()) as { error: { message: string } }).error.message, 'Cet agent n’accepte du travail que de Yuri.')

  // Added to Bob's own task, or to a subtask: refused the same way.
  const bobs = (await send('POST', `/api/projects/${project}/tasks`, bobT, { title: 'Bob’s' })).body.id as string
  const added = await send('PATCH', `/api/tasks/${bobs}`, bobT, { assignee_ids: [bob.actorId, helper.id] })
  assert.equal(added.status, 403, JSON.stringify(added.body))
  /* The same id in capitals is the same agent. */
  const loud = await send('PATCH', `/api/tasks/${bobs}`, bobT, { assignee_ids: [helper.id.toUpperCase()] })
  assert.equal(loud.status, 403, JSON.stringify(loud.body))
  assert.deepEqual(await onIt(bobs), [])
  const step = await send('POST', `/api/tasks/${bobs}/steps`, bobT, { title: 'Step', assignee_ids: [helper.id] })
  assert.equal(step.status, 403, JSON.stringify(step.body))

  // Yuri's other agent hands it work; it takes work for itself.
  const handed = await send('POST', `/api/projects/${project}/tasks`, second.token, { title: 'Review it', assignee_ids: [helper.id] })
  assert.equal(handed.status, 201, JSON.stringify(handed.body))
  const itself = await send('POST', `/api/projects/${project}/tasks`, helper.token, { title: 'My own', assignee_ids: [helper.id] })
  assert.equal(itself.status, 201, JSON.stringify(itself.body))

  // A task already on it stays: Bob's write that keeps it there, or takes it off, is his to make.
  const kept = await send('PATCH', `/api/tasks/${task}`, bobT, { title: 'Fix the build, again', assignee_ids: [helper.id, bob.actorId] })
  assert.equal(kept.status, 200, JSON.stringify(kept.body))
  assert.deepEqual(await onIt(task), [helper.id, bob.actorId])
  const off = await send('PATCH', `/api/tasks/${task}`, bobT, { assignee_ids: [bob.actorId] })
  assert.equal(off.status, 200, JSON.stringify(off.body))
  // But not back on.
  assert.equal((await send('PATCH', `/api/tasks/${task}`, bobT, { assignee_ids: [bob.actorId, helper.id] })).status, 403)

  // Nothing of Bob's reached it.
  assert.deepEqual(
    (await deliveries(helper.id)).map(([e]) => e),
    ['agent.assigned', 'agent.assigned'],
    'Yuri’s and his other agent’s, and nobody else’s',
  )
})

test('Only me: a mention from anybody else is kept as written and does not reach it', async () => {
  const { boss, project, yuriT, bobT, helper } = await setUp()
  const task = (await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Deploy', assignee_ids: [helper.id] })).body
    .id as string
  const before = (await notesTo(helper.id)).length

  const bobSaid = await send('POST', `/api/tasks/${task}/comments`, bobT, { body: naming(helper.id) })
  assert.equal(bobSaid.status, 201, JSON.stringify(bobSaid.body))
  const ownerSaid = await send('POST', `/api/tasks/${task}/comments`, boss.token, { body: naming(helper.id) })
  assert.equal(ownerSaid.status, 201, JSON.stringify(ownerSaid.body))
  // The comment keeps its mention.
  const [c] = await owner<{ body: unknown }[]>`select body from comment where id = ${bobSaid.body.id as string}`
  assert.match(JSON.stringify(c!.body), new RegExp(helper.id))
  // No note, so no webhook and nothing in my_mentions.
  assert.equal((await notesTo(helper.id)).filter(([r]) => r === 'mentioned').length, 0)
  assert.equal((await notesTo(helper.id)).length, before + 0)
  const inbox = (await send('GET', '/api/inbox?unread=1&limit=100', helper.token)).body.notifications as { reason: string }[]
  assert.equal(inbox.filter((n) => n.reason === 'mentioned').length, 0)
  assert.deepEqual(await deliveries(helper.id), [['agent.assigned', task]])

  // Yuri's mention reaches it.
  await send('POST', `/api/tasks/${task}/comments`, yuriT, { body: naming(helper.id) })
  assert.deepEqual(await deliveries(helper.id), [
    ['agent.assigned', task],
    ['agent.mentioned', task],
  ])
})

test('Only me: the database refuses what a path round the endpoint would write', async () => {
  const { boss, project, yuriT, bob, helper } = await setUp()
  const task = (await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Plain' })).body.id as string

  // Put on a task by Bob, straight on the row.
  await assert.rejects(
    withActor(bob.actorId, boss.workspaceId, (tx) => tx`update task set assignee_ids = array[${helper.id}]::uuid[] where id = ${task}`),
    (e: { code?: string }) => e.code === '42501',
  )
  // Named on a list by Bob.
  const list = (await send('POST', `/api/projects/${project}/lists`, yuriT, { name: 'Ops' })).body.id as string
  await assert.rejects(
    withActor(bob.actorId, boss.workspaceId, (tx) => tx`update task_list set agent_id = ${helper.id} where id = ${list}`),
    (e: { code?: string }) => e.code === '42501',
  )
  // A note from Bob that would wake it is dropped; one to a person is written.
  await withActor(
    bob.actorId,
    boss.workspaceId,
    (tx) =>
      tx`select notify_many(${boss.workspaceId}, ${[crypto.randomUUID(), crypto.randomUUID()]}::uuid[],
                          ${[helper.id, boss.ctx.actorId]}::uuid[], ${['mentioned', 'mentioned']}::notify_reason[],
                          'task'::object_kind, ${task}, ${[null, null]}::text[],
                          ${[new Date().toISOString(), new Date().toISOString()]}::timestamptz[], ${[null, null]}::text[])`,
  )
  assert.equal((await notesTo(helper.id)).length, 0)
  assert.equal((await owner`select 1 from notification where actor_id = ${boss.ctx.actorId} and object_id = ${task}`).length, 1)
  // Yuri, straight on the row, may.
  const yuri = (await owner<{ created_by: string }[]>`select created_by from agent where actor_id = ${helper.id}`)[0]!.created_by
  await withActor(yuri, boss.workspaceId, (tx) => tx`update task set assignee_ids = array[${helper.id}]::uuid[] where id = ${task}`)
  assert.deepEqual(await onIt(task), [helper.id])
})

test('Only me: a list it takes is named by its connector alone, and gives it only his tasks', async () => {
  const { project, yuriT, bobT, helper } = await setUp()
  const list = (await send('POST', `/api/projects/${project}/lists`, yuriT, { name: 'Ops' })).body.id as string
  const lists = async (token: string) =>
    ((await send('GET', `/api/projects/${project}/lists`, token)).body.lists as { id: string; agent_refuses?: boolean }[]).find(
      (l) => l.id === list,
    )!

  const byBob = await send('PATCH', `/api/lists/${list}`, bobT, { agent_id: helper.id })
  assert.equal(byBob.status, 403, JSON.stringify(byBob.body))
  assert.equal((byBob.body.error as { code: string }).code, 'agent_takes_work_from_connector')
  assert.equal((await send('PATCH', `/api/lists/${list}`, yuriT, { agent_id: helper.id })).status, 200)
  assert.equal((await lists(yuriT)).agent_refuses, false)
  assert.equal((await lists(bobT)).agent_refuses, true)
  // Bob renaming the list leaves its agent as it is.
  assert.equal((await send('PATCH', `/api/lists/${list}`, bobT, { name: 'Ops desk' })).status, 200)

  // Made or moved there by Bob: nobody on it, and nothing sent.
  const made = await send('POST', `/api/projects/${project}/tasks`, bobT, { title: 'Bob’s in Ops', list_id: list })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.deepEqual(await onIt(made.body.id as string), [])
  const elsewhere = (await send('POST', `/api/projects/${project}/tasks`, bobT, { title: 'Moved' })).body.id as string
  const moved = await send('PATCH', `/api/tasks/${elsewhere}`, bobT, { list_id: list })
  assert.equal(moved.status, 200, JSON.stringify(moved.body))
  assert.deepEqual(await onIt(elsewhere), [])
  assert.deepEqual(await deliveries(helper.id), [])

  // Made there by Yuri: given.
  const his = await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Yuri’s in Ops', list_id: list })
  assert.deepEqual(await onIt(his.body.id as string), [helper.id])
  assert.deepEqual(await deliveries(helper.id), [['agent.assigned', his.body.id]])
})

test('Only me: a copy by somebody else leaves it off; the next of a repeating task keeps it and wakes it only for its connector', async () => {
  const { project, yuriT, bobT, helper } = await setUp()
  const task = (await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Status', assignee_ids: [helper.id] })).body
    .id as string

  const dry = await send('POST', `/api/tasks/${task}/copy`, bobT, { project_id: project, dry: true })
  assert.equal(dry.status, 200, JSON.stringify(dry.body))
  assert.deepEqual(
    (dry.body.assignees_dropped as { actor_id: string }[]).map((x) => x.actor_id),
    [helper.id],
  )
  const dup = await send('POST', `/api/tasks/${task}/duplicate`, bobT)
  assert.equal(dup.status, 201, JSON.stringify(dup.body))
  assert.deepEqual(await onIt(dup.body.id as string), [])
  const yuris = await send('POST', `/api/tasks/${task}/duplicate`, yuriT)
  assert.deepEqual(await onIt(yuris.body.id as string), [helper.id])

  const weekly = await send('POST', `/api/projects/${project}/tasks`, yuriT, {
    title: 'Write the week’s status',
    assignee_ids: [helper.id],
    due_on: '2026-11-27',
    repeat: { every: 'week', weekdays: [5] },
  })
  assert.equal(weekly.status, 201, JSON.stringify(weekly.body))
  const woken = async () => (await deliveries(helper.id)).length
  const was = await woken()

  // Bob finishes it: the next keeps the agent, and does not wake it.
  const byBob = await send('PATCH', `/api/tasks/${weekly.body.id as string}`, bobT, { completed: true })
  assert.equal(byBob.status, 200, JSON.stringify(byBob.body))
  const next = byBob.body.next as { id: string; assignee_ids: string[] }
  assert.deepEqual(next.assignee_ids, [helper.id])
  assert.equal(await woken(), was)

  // Yuri finishes that one: the next wakes it.
  const byYuri = await send('PATCH', `/api/tasks/${next.id}`, yuriT, { completed: true })
  const third = byYuri.body.next as { id: string; assignee_ids: string[] }
  assert.deepEqual(third.assignee_ids, [helper.id])
  assert.equal(await woken(), was + 1)
})

test('Only me: the answer to its own question reaches it from somebody it asked, and not from anybody else', async () => {
  const { project, yuri, yuriT, bob, bobT, helper } = await setUp()
  const task = (await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Which way?', assignee_ids: [helper.id] })).body
    .id as string
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ship it?' }] }] }
  const asked = await send('POST', `/api/tasks/${task}/comments`, helper.token, {
    body: doc,
    choices: [{ label: 'Yes' }, { label: 'No' }],
    to: [bob.actorId],
  })
  assert.equal(asked.status, 201, JSON.stringify(asked.body))
  const answered = await send('PUT', `/api/comments/${asked.body.id as string}/answer`, bobT, { choice: 0 })
  assert.equal(answered.status, 200, JSON.stringify(answered.body))
  assert.deepEqual((await deliveries(helper.id)).at(-1), ['agent.mentioned', task])

  // Asked of Yuri alone, Bob's press does not reach it (the review of).
  const before = (await deliveries(helper.id)).length
  const toYuri = await send('POST', `/api/tasks/${task}/comments`, helper.token, {
    body: doc,
    choices: [{ label: 'Yes' }, { label: 'No' }],
    to: [yuri.actorId],
  })
  assert.equal(toYuri.status, 201, JSON.stringify(toYuri.body))
  const byBob = await send('PUT', `/api/comments/${toYuri.body.id as string}/answer`, bobT, { choice: 1 })
  assert.equal(byBob.status, 200, JSON.stringify(byBob.body))
  assert.equal((await deliveries(helper.id)).length, before)
})

test('Only me: Yuri’s agent that takes work from everyone is not his side, a skipped repeat is skipped, and an import names it nobody', async () => {
  const { boss, project, yuriT, bobT, helper, second } = await setUp()
  // Reviewer takes work from everyone on its projects: Bob can give it a
  // task, and it must not pass Helper anything on his behalf.
  assert.equal((await send('PATCH', `/api/agents/${second.id}`, yuriT, { takes_work_from: 'project' })).status, 200)
  const through = await send('POST', `/api/projects/${project}/tasks`, second.token, { title: 'Run X', assignee_ids: [helper.id] })
  assert.equal(through.status, 403, JSON.stringify(through.body))
  const [row] = await owner<{ ok: boolean }[]>`select agent_takes_from(${helper.id}, ${second.id}) as ok`
  assert.equal(row!.ok, false)

  // The owner skips one week of a series Yuri gave Helper: skipped, and the next keeps it.
  const weekly = await send('POST', `/api/projects/${project}/tasks`, yuriT, {
    title: 'Weekly',
    assignee_ids: [helper.id],
    due_on: '2026-11-27',
    repeat: { every: 'week', weekdays: [5] },
  })
  assert.equal(weekly.status, 201, JSON.stringify(weekly.body))
  const skipped = await send('DELETE', `/api/tasks/${weekly.body.id as string}`, boss.token)
  assert.equal(skipped.status, 200, JSON.stringify(skipped.body))

  // Bob's CSV naming Helper writes the row with nobody on it, and says who.
  const imported = await send('POST', `/api/projects/${project}/import/tasks`, bobT, {
    tasks: [{ title: 'Imported', assignee: 'Helper' }],
  })
  assert.equal(imported.status, 200, JSON.stringify(imported.body))
  const [made] = await owner<{ ids: string[] }[]>`
    select assignee_ids as ids from task where project_id = ${project} and title = 'Imported'`
  assert.deepEqual(made!.ids, [])
})

test('Everyone on its projects: its connector alone chooses, and then anybody there gives it work as before', async () => {
  const { boss, project, yuriT, bobT, helper } = await setUp()

  // Not Bob, not the owner, not the agent, not a token: whoever connected it, in person.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, bobT, { takes_work_from: 'project' })).status, 403)
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, boss.token, { takes_work_from: 'project' })).status, 403)
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, helper.token, { takes_work_from: 'project' })).status, 403)
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'everyone' })).status, 400)
  const set = await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'project' })
  assert.equal(set.status, 200, JSON.stringify(set.body))
  const [logged] = await owner<{ meta: { was: string; takes_work_from: string } }[]>`
    select meta from activity_event where action = 'agent.work_from' and workspace_id = ${boss.workspaceId}`
  assert.deepEqual([logged!.meta.was, logged!.meta.takes_work_from], ['connector', 'project'])

  const people = (await send('GET', '/api/people', bobT)).body.people as Person[]
  assert.equal(people.find((p) => p.actor_id === helper.id)!.may_give_work, true)

  const task = await send('POST', `/api/projects/${project}/tasks`, bobT, { title: 'From Bob', assignee_ids: [helper.id] })
  assert.equal(task.status, 201, JSON.stringify(task.body))
  await send('POST', `/api/tasks/${task.body.id as string}/comments`, boss.token, { body: naming(helper.id) })
  assert.deepEqual(await deliveries(helper.id), [
    ['agent.assigned', task.body.id],
    ['agent.mentioned', task.body.id],
  ])

  // And back: what Bob gave stays on it; nothing more of his reaches it.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'connector' })).status, 200)
  assert.deepEqual(await onIt(task.body.id as string), [helper.id])
  await send('POST', `/api/tasks/${task.body.id as string}/comments`, bobT, { body: naming(helper.id) })
  assert.equal((await deliveries(helper.id)).length, 2)
})

test('another workspace neither sees the setting nor changes it', async () => {
  const { helper } = await setUp()
  const stranger = await makeOwner()
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, stranger.token, { takes_work_from: 'project' })).status, 404)
  const theirs = (await send('GET', '/api/agents', stranger.token)).body.agents as Person[]
  assert.equal(
    theirs.some((a) => a.actor_id === helper.id),
    false,
  )
  const [row] = await owner<{ takes_work_from: string }[]>`select takes_work_from from agent where actor_id = ${helper.id}`
  assert.equal(row!.takes_work_from, 'connector')
})

/* ------------------------------------------------------- Chosen people */

/*
 * Yuri picks Bob:
 * Bob gives Helper work every way there is; Carol, the owner and anybody
 * else are refused on every path Only me refuses them on.
 */
async function chosen() {
  const s = await setUp()
  const carol = await addPerson(s.boss.ctx, s.boss.workspaceId, 'member', [s.project], ['task.create', 'channel.create', 'edit.any'])
  await owner`update actor set name = 'Carol' where id = ${carol.actorId}`
  const carolT = await bearerFor(carol.actorId, s.boss.workspaceId)
  const picked = await send('PATCH', `/api/agents/${s.helper.id}`, s.yuriT, { takes_work_from: 'people', people: [s.bob.actorId] })
  assert.equal(picked.status, 200, JSON.stringify(picked.body))
  return { ...s, carol, carolT }
}

test('Chosen people: only its connector sets it; the list reads back by name, and to the apps it says Only me', async () => {
  const { boss, project, yuriT, bob, bobT, carolT, helper, second: other } = await chosen()
  // Not Bob, not the owner, not the agent itself.
  for (const token of [bobT, boss.token, helper.token]) {
    const r = await send('PATCH', `/api/agents/${helper.id}`, token, { people: [bob.actorId] })
    assert.equal(r.status, 403, JSON.stringify(r.body))
  }
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: ['not-an-id'] })).status, 400)

  const mine = ((await send('GET', '/api/agents', yuriT)).body.agents as (Person & { chosen_people?: unknown })[]).find(
    (a) => a.actor_id === helper.id,
  )!
  assert.equal(mine.takes_work_from, 'connector')
  assert.deepEqual(mine.chosen_people, [{ actor_id: bob.actorId, name: 'member' }])
  const [row] = await owner<{ takes_work_from: string }[]>`select takes_work_from from agent where actor_id = ${helper.id}`
  assert.equal(row!.takes_work_from, 'people')
  const [logged] = await owner<{ meta: { was: string; takes_work_from: string; people: number } }[]>`
    select meta from activity_event where action = 'agent.work_from' and workspace_id = ${boss.workspaceId}`
  assert.deepEqual([logged!.meta.was, logged!.meta.takes_work_from, logged!.meta.people], ['connector', 'people', 1])

  // list_people: Bob may give it work, Carol and the owner may not.
  const giving = async (token: string) =>
    ((await send('GET', '/api/people', token)).body.people as Person[]).find((p) => p.actor_id === helper.id)!.may_give_work
  assert.equal(await giving(bobT), true)
  assert.equal(await giving(carolT), false)
  assert.equal(await giving(boss.token), false)
  assert.equal(await giving(yuriT), true)

  // A picker says how many besides its connector, as the refusal does: a count, never who.
  const people = ((await send('GET', '/api/people', carolT)).body.people as (Person & { chosen_others?: number })[]).find(
    (p) => p.actor_id === helper.id,
  )!
  assert.equal(people.chosen_others, 1)
  const onSite = (
    (await send('GET', `/api/projects/${project}/members`, carolT)).body.members as (Person & { chosen_others?: number })[]
  ).find((p) => p.actor_id === helper.id)!
  assert.equal(onSite.chosen_others, 1)
  const refused = await send('POST', `/api/projects/${project}/tasks`, carolT, { title: 'No', assignee_ids: [helper.id] })
  assert.equal((refused.body.error as { message: string }).message, 'This agent takes work only from Yuri and 1 other.')
  // Any other agent says none.
  const second = ((await send('GET', '/api/people', carolT)).body.people as (Person & { chosen_others?: number })[]).find(
    (p) => p.actor_id === other.id,
  )!
  assert.equal(second.chosen_others, undefined)
})

test('Chosen people: a picked person assigns it, mentions it and names it on a list; somebody unpicked is refused on every path', async () => {
  const { boss, project, yuriT, bob, bobT, carol, carolT, helper } = await chosen()

  // Bob gives it a task, and a mention reaches it.
  const given = await send('POST', `/api/projects/${project}/tasks`, bobT, { title: 'From Bob', assignee_ids: [helper.id] })
  assert.equal(given.status, 201, JSON.stringify(given.body))
  const t = given.body.id as string
  await send('POST', `/api/tasks/${t}/comments`, bobT, { body: naming(helper.id) })
  assert.deepEqual(await deliveries(helper.id), [
    ['agent.assigned', t],
    ['agent.mentioned', t],
  ])

  // Carol: refused, and told whom it takes work from.
  const refused = await send('POST', `/api/projects/${project}/tasks`, carolT, { title: 'From Carol', assignee_ids: [helper.id] })
  assert.equal(refused.status, 403, JSON.stringify(refused.body))
  const error = refused.body.error as { code: string; message: string; agent_id: string }
  assert.equal(error.code, 'agent_takes_work_from_connector')
  assert.equal(error.message, 'This agent takes work only from Yuri and 1 other.')
  assert.equal(error.agent_id, helper.id)
  const fr = await app.request(`/api/projects/${project}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${carolT}`, 'x-tongue': 'fr' },
    body: JSON.stringify({ title: 'x', assignee_ids: [helper.id] }),
  })
  assert.equal(
    ((await fr.json()) as { error: { message: string } }).error.message,
    'Cet agent n’accepte du travail que de Yuri et d’une autre personne.',
  )
  // The owner too.
  assert.equal((await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'x', assignee_ids: [helper.id] })).status, 403)

  // Added to Carol's task, a subtask for it, a mention, a copy: refused or dropped.
  const hers = (await send('POST', `/api/projects/${project}/tasks`, carolT, { title: 'Carol’s' })).body.id as string
  assert.equal((await send('PATCH', `/api/tasks/${hers}`, carolT, { assignee_ids: [helper.id] })).status, 403)
  assert.equal((await send('POST', `/api/tasks/${hers}/steps`, carolT, { title: 'Step', assignee_ids: [helper.id] })).status, 403)
  await send('POST', `/api/tasks/${t}/comments`, carolT, { body: naming(helper.id) })
  const dup = await send('POST', `/api/tasks/${t}/duplicate`, carolT)
  assert.equal(dup.status, 201, JSON.stringify(dup.body))
  assert.deepEqual(await onIt(dup.body.id as string), [])
  assert.equal((await deliveries(helper.id)).length, 2, 'nothing of Carol’s reached it')

  // Straight on the row, the database says the same.
  await assert.rejects(
    withActor(carol.actorId, boss.workspaceId, (tx) => tx`update task set assignee_ids = array[${helper.id}]::uuid[] where id = ${hers}`),
    (e: { code?: string }) => e.code === '42501',
  )
  await withActor(bob.actorId, boss.workspaceId, (tx) => tx`update task set assignee_ids = array[${helper.id}]::uuid[] where id = ${hers}`)
  assert.deepEqual(await onIt(hers), [helper.id])

  // A list: Bob names it, Carol may not; what Carol moves there arrives with nobody on it, what Bob moves is given.
  const list = (await send('POST', `/api/projects/${project}/lists`, yuriT, { name: 'Ops' })).body.id as string
  const byCarol = await send('PATCH', `/api/lists/${list}`, carolT, { agent_id: helper.id })
  assert.equal(byCarol.status, 403, JSON.stringify(byCarol.body))
  assert.equal((await send('PATCH', `/api/lists/${list}`, bobT, { agent_id: helper.id })).status, 200)
  const lists = async (token: string) =>
    ((await send('GET', `/api/projects/${project}/lists`, token)).body.lists as { id: string; agent_refuses?: boolean }[]).find(
      (l) => l.id === list,
    )!.agent_refuses
  assert.equal(await lists(bobT), false)
  assert.equal(await lists(carolT), true)
  const carols = (await send('POST', `/api/projects/${project}/tasks`, carolT, { title: 'Moved by Carol' })).body.id as string
  assert.equal((await send('PATCH', `/api/tasks/${carols}`, carolT, { list_id: list })).status, 200)
  assert.deepEqual(await onIt(carols), [])
  const bobs = (await send('POST', `/api/projects/${project}/tasks`, bobT, { title: 'Moved by Bob' })).body.id as string
  assert.equal((await send('PATCH', `/api/tasks/${bobs}`, bobT, { list_id: list })).status, 200)
  assert.deepEqual(await onIt(bobs), [helper.id])
})

test('Chosen people: a picked agent counts only while it takes work from its connector alone, and its connector is picked', async () => {
  const { boss, project, yuriT, bob, helper, bosses } = await chosen()
  const give = (token: string) => send('POST', `/api/projects/${project}/tasks`, token, { title: 'Handed', assignee_ids: [helper.id] })

  // The owner's agent picked, the owner not: anybody the owner's side
  // reaches is not on the list, so it is not counted.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: [bob.actorId, bosses.id] })).status, 200)
  assert.equal((await give(bosses.token)).status, 403)
  // The owner picked too: the owner's Only-me agent hands it work.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: [bob.actorId, bosses.id, boss.ctx.actorId] })).status, 200)
  const handed = await give(bosses.token)
  assert.equal(handed.status, 201, JSON.stringify(handed.body))
  // The owner turns their agent to everyone on its projects: anybody could
  // reach Helper through it now, so it no longer counts.
  assert.equal((await send('PATCH', `/api/agents/${bosses.id}`, boss.token, { takes_work_from: 'project' })).status, 200)
  const through = await give(bosses.token)
  assert.equal(through.status, 403, JSON.stringify(through.body))
  assert.equal((through.body.error as { message: string }).message, 'This agent takes work only from Yuri and 3 others.')
  const [row] = await owner<{ ok: boolean }[]>`select agent_takes_from(${helper.id}, ${bosses.id}) as ok`
  assert.equal(row!.ok, false)
})

test('Chosen people: taken off the list, or out of the workspace, somebody gives it nothing more', async () => {
  const { boss, project, yuriT, bob, bobT, carol, carolT, helper } = await chosen()
  const give = (token: string) => send('POST', `/api/projects/${project}/tasks`, token, { title: 'Again', assignee_ids: [helper.id] })
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: [carol.actorId] })).status, 200)
  assert.equal((await give(bobT)).status, 403)
  assert.equal((await give(carolT)).status, 201)

  // Carol leaves the workspace: off the list, and not back on it by an id said again.
  const removed = await send('DELETE', `/api/people/${carol.actorId}`, boss.token)
  assert.equal(removed.status, 200, JSON.stringify(removed.body))
  const [n] = await owner<{ n: number }[]>`select count(*)::int as n from agent_work_giver where actor_id = ${carol.actorId}`
  assert.equal(n!.n, 0)
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: [carol.actorId, bob.actorId] })).status, 200)
  const listed = (
    (await send('GET', '/api/agents', yuriT)).body.agents as { actor_id: string; chosen_people?: { actor_id: string }[] }[]
  ).find((a) => a.actor_id === helper.id)!
  assert.deepEqual(
    listed.chosen_people!.map((p) => p.actor_id),
    [bob.actorId],
  )
  const [row] = await owner<{ ok: boolean }[]>`select agent_takes_from(${helper.id}, ${carol.actorId}) as ok`
  assert.equal(row!.ok, false)

  // Back to Only me: no list kept.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'connector' })).status, 200)
  assert.equal((await give(bobT)).status, 403)
  const [kept] = await owner<{ n: number }[]>`select count(*)::int as n from agent_work_giver where agent_id = ${helper.id}`
  assert.equal(kept!.n, 0)
})

test('Chosen people: somebody taken off its projects stops counting at once; nobody but its connector is Only me', async () => {
  const { boss, project, yuriT, bob, bobT, helper } = await chosen()
  const give = (token: string) => send('POST', `/api/projects/${project}/tasks`, token, { title: 'Off', assignee_ids: [helper.id] })
  // Somebody on none of its projects is not picked.
  const outside = await addPerson(boss.ctx, boss.workspaceId, 'member', [], ['task.create'])
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: [bob.actorId, outside.actorId] })).status, 200)
  const [rows] = await owner<{ n: number }[]>`select count(*)::int as n from agent_work_giver where agent_id = ${helper.id}`
  assert.equal(rows!.n, 1)

  // Bob taken off Site, its one project: refused at once, and off the list.
  assert.equal((await send('DELETE', `/api/projects/${project}/members/${bob.actorId}`, boss.token)).status, 200)
  const [row] = await owner<{ ok: boolean }[]>`select agent_takes_from(${helper.id}, ${bob.actorId}) as ok`
  assert.equal(row!.ok, false)
  const [left] = await owner<{ n: number }[]>`select count(*)::int as n from agent_work_giver where agent_id = ${helper.id}`
  assert.equal(left!.n, 0)
  const people = (await send('GET', '/api/people', bobT)).body.people as Person[]
  assert.equal(people.find((p) => p.actor_id === helper.id)!.may_give_work, false)
  const listed = (
    (await send('GET', '/api/agents', yuriT)).body.agents as { actor_id: string; takes_work_from: string; chosen_people?: unknown[] }[]
  ).find((a) => a.actor_id === helper.id)!
  assert.deepEqual(listed.chosen_people, [])

  // The list emptied, it is Only me, spelt so.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { people: [] })).status, 200)
  const [g] = await owner<{ takes_work_from: string }[]>`select takes_work_from from agent where actor_id = ${helper.id}`
  assert.equal(g!.takes_work_from, 'connector')
  // And choosing Chosen people with nobody picked stays Only me.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'people' })).status, 200)
  const [h] = await owner<{ takes_work_from: string }[]>`select takes_work_from from agent where actor_id = ${helper.id}`
  assert.equal(h!.takes_work_from, 'connector')
  assert.equal((await give(bobT)).status, 403)
})

test('Chosen people: somebody taken off its projects and put back does not count again until chosen again', async () => {
  const { boss, project, yuriT, bob, bobT, helper } = await chosen()
  const give = (token: string) => send('POST', `/api/projects/${project}/tasks`, token, { title: 'Back', assignee_ids: [helper.id] })
  const rows = async () =>
    (await owner<{ n: number }[]>`select count(*)::int as n from agent_work_giver where agent_id = ${helper.id}`)[0]!.n

  // Taken off Site and put back: the manager's choice is not remembered by the project.
  assert.equal((await send('DELETE', `/api/projects/${project}/members/${bob.actorId}`, boss.token)).status, 200)
  assert.equal(await rows(), 0)
  assert.equal((await send('POST', `/api/projects/${project}/members`, boss.token, { actor_id: bob.actorId })).status, 200)
  const [back] = await owner<{ ok: boolean }[]>`select agent_takes_from(${helper.id}, ${bob.actorId}) as ok`
  assert.equal(back!.ok, false)
  assert.equal((await give(bobT)).status, 403)

  // Chosen again, he counts; then the agent taken off Site, and put back, empties the list the same way.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'people', people: [bob.actorId] })).status, 200)
  assert.equal((await give(bobT)).status, 201)
  assert.equal((await send('DELETE', `/api/projects/${project}/members/${helper.id}`, boss.token)).status, 200)
  assert.equal(await rows(), 0)
  assert.equal((await send('POST', `/api/projects/${project}/members`, boss.token, { actor_id: helper.id })).status, 200)
  const [again] = await owner<{ ok: boolean }[]>`select agent_takes_from(${helper.id}, ${bob.actorId}) as ok`
  assert.equal(again!.ok, false)

  // A row gone with its project, deleted rather than ended, goes with it.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'people', people: [bob.actorId] })).status, 200)
  assert.equal(await rows(), 1)
  await owner`delete from project_member where project_id = ${project} and actor_id = ${bob.actorId}`
  assert.equal(await rows(), 0)
})

test('Chosen people: a list said beside Only me or Everyone is not kept', async () => {
  const { yuriT, bob, helper } = await setUp()
  const rows = async () =>
    (await owner<{ n: number }[]>`select count(*)::int as n from agent_work_giver where agent_id = ${helper.id}`)[0]!.n
  const from = async () => (await owner<{ t: string }[]>`select takes_work_from as t from agent where actor_id = ${helper.id}`)[0]!.t
  for (const takes of ['project', 'connector'] as const) {
    const r = await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: takes, people: [bob.actorId] })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.equal(await from(), takes)
    assert.equal(await rows(), 0, takes)
  }
  // From Chosen people to Everyone with the list said again: emptied all the same.
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'people', people: [bob.actorId] })).status, 200)
  assert.equal(await rows(), 1)
  assert.equal((await send('PATCH', `/api/agents/${helper.id}`, yuriT, { takes_work_from: 'project', people: [bob.actorId] })).status, 200)
  assert.equal(await from(), 'project')
  assert.equal(await rows(), 0)
})
