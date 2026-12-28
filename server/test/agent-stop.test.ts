import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { DELIVERY_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, deliverDue, sign } from '../src/webhooks.js'
import { scheduleDue } from '../src/schedule.js'
import { withActor } from '../src/db.js'
import { addPerson, bearerFor, closeDb, makeOwner, makeProject, theClock } from './helpers.js'

/*
 * Stop for an agent without a runner — the rest of,
 * A person presses
 * Stop on a webhook or MCP agent's work; the agent reads it in the answer
 * to `set_status`, in `my_tasks` and on the task, and its webhook is sent
 * `agent.stopped`. Only a person, in person: never an agent, never a token.
 */
const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
after(async () => {
  await owner.end()
  await closeRealtime()
  await closeDb()
})
async function send(method: string, path: string, token: string | null, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}
const HOOK = 'https://93.184.215.14/tuff'
const naming = (id: string, label: string, t = ' please look') => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { id, label } },
        { type: 'text', text: t },
      ],
    },
  ],
})
const doc = (t: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })

async function setUp(name: string) {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, name)
  await owner`update actor set name = 'Boss' where id = ${boss.ctx.actorId}`
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], ['task.create', 'edit.any'])
  const bobT = await bearerFor(bob.actorId, boss.workspaceId)
  const made = await send('POST', '/api/agents', boss.token, { name: 'Grok', project_ids: [project], reach: 'webhook', url: HOOK })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string, secret: made.body.secret as string }
  return { boss, project, bob, bobT, agent }
}
const deliveries = (agent: string) =>
  owner<{ id: string; event: string; payload: Record<string, unknown>; delivered_at: Date | null; last_error: string | null }[]>`
    select d.id, d.event, d.payload, d.delivered_at, d.last_error from webhook_delivery d
    join webhook w on w.id = d.webhook_id where w.agent_id = ${agent} order by d.created_at, d.id`

test('a person stops a webhook agent on a task: its status goes, the agent reads it three ways, and its webhook is sent agent.stopped, signed', async () => {
  const { boss, project, bobT, agent } = await setUp('StopTask')
  const t = await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Fix the login', assignee_ids: [agent.id] })
  assert.equal(t.status, 201, JSON.stringify(t.body))
  const task = t.body.id as string
  // Given the task: a wake is queued and not sent yet.
  assert.deepEqual(
    (await deliveries(agent.id)).map((d) => [d.event, d.delivered_at]),
    [['agent.assigned', null]],
  )
  assert.equal((await send('PUT', '/api/me/status', agent.token, { task_id: task, doing: 'reading the code' })).status, 200)

  // Its connector may stop it; Bob, on the project but not its connector, may not.
  type Working = { agent_id: string; can_stop?: boolean }
  const asBoss = (await send('GET', `/api/tasks/${task}`, boss.token)).body
  assert.equal((asBoss.working as Working[])[0]!.can_stop, true)
  assert.deepEqual(asBoss.stops, [])
  const asBob = (await send('GET', `/api/tasks/${task}`, bobT)).body
  assert.equal((asBob.working as Working[])[0]!.can_stop, false)
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, bobT, { task_id: task })).status, 403)
  // Never the agent itself, nor any token — even its connector's own.
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, agent.token, { task_id: task })).status, 403)
  const tool = (await send('POST', '/api/tokens', boss.token, { name: 'Script' })).body.token as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, tool, { task_id: task })).status, 403)
  // Neither, nor both, of the two things it can name.
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, {})).status, 400)
  assert.equal(
    (await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task, conversation_id: crypto.randomUUID() })).status,
    400,
  )
  // A task nobody can see is not there.
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: crypto.randomUUID() })).status, 404)
  const [none] = await owner`select 1 from agent_stop where agent_id = ${agent.id}`
  assert.equal(none, undefined, 'nothing refused wrote a stop')

  const stopped = await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task })
  assert.deepEqual(stopped, { status: 200, body: { ok: true } })

  // The line goes for everybody.
  assert.deepEqual((await send('GET', `/api/tasks/${task}`, boss.token)).body.working, [])
  const [line] = await owner<{ action: string; meta: { agent_id: string } }[]>`
    select action, meta from activity_event where object_id = ${task} and action = 'agent.work_stopped'`
  assert.equal(line?.meta.agent_id, agent.id)

  // The agent reads it: set_status keeps nothing and says so.
  const said = await send('PUT', '/api/me/status', agent.token, { task_id: task, doing: 'still at it' })
  assert.equal(said.status, 200)
  assert.equal(said.body.status, null)
  assert.equal((said.body.stopped as { by_name: string }).by_name, 'Boss')
  const [kept] = await owner`select 1 from agent_doing where agent_id = ${agent.id}`
  assert.equal(kept, undefined)
  // A status about something else is kept as ever, with no `stopped`.
  const elsewhere = await send('PUT', '/api/me/status', agent.token, { doing: 'tidying up' })
  assert.equal(elsewhere.body.stopped, undefined)
  assert.equal((elsewhere.body.status as { doing: string }).doing, 'tidying up')
  // my_tasks and the task say it too; a person's own reads carry no `stopped`.
  const mine = (await send('GET', '/api/my/tasks', agent.token)).body.tasks as { id: string; stopped?: { by_name: string } }[]
  assert.equal(mine.find((r) => r.id === task)?.stopped?.by_name, 'Boss')
  const read = (await send('GET', `/api/tasks/${task}`, agent.token)).body
  assert.equal((read.stopped as { by_name: string }).by_name, 'Boss')
  const theirs = (await send('GET', `/api/tasks/${task}`, boss.token)).body
  assert.equal(theirs.stopped, undefined)
  assert.deepEqual(
    (theirs.stops as { agent_id: string; agent_name: string; by_name: string }[]).map((s) => [s.agent_id, s.agent_name, s.by_name]),
    [[agent.id, 'Grok', 'Boss']],
  )

  // The wake not sent yet is settled as not sent, and agent.stopped is queued.
  const queued = await deliveries(agent.id)
  assert.equal(queued[0]!.event, 'agent.assigned')
  assert.notEqual(queued[0]!.delivered_at, null)
  assert.match(queued[0]!.last_error ?? '', /stopped/)
  assert.equal(queued[1]!.event, 'agent.stopped')
  assert.equal(queued[1]!.delivered_at, null)
  const p = queued[1]!.payload
  assert.equal(p.agent_id, agent.id)
  assert.equal(p.object_type, 'task')
  assert.equal(p.object_id, task)
  assert.equal(p.by_name, 'Boss')
  assert.equal(p.title, 'Fix the login')
  assert.match(String(p.handle), /^[A-Z0-9]+-\d+$/)
  assert.match(String(p.path), /\/tasks\/\d+$/)

  // Sent signed, as every delivery; one that timed out is sent again.
  const sent: { headers: Record<string, string>; body: string }[] = []
  await deliverDue(
    10,
    async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    },
    boss.workspaceId,
  )
  const [still] = (await deliveries(agent.id)).filter((d) => d.event === 'agent.stopped')
  assert.equal(still!.delivered_at, null, 'a stop that timed out is not settled')
  await owner`update webhook_delivery set deliver_after = now() where id = ${still!.id}`
  await deliverDue(
    10,
    async (_url, init) => {
      sent.push({ headers: init.headers, body: init.body })
      return { status: 200 }
    },
    boss.workspaceId,
  )
  assert.equal(sent.length, 1)
  const h = sent[0]!.headers
  assert.equal(JSON.parse(sent[0]!.body).event, 'agent.stopped')
  assert.equal(h[SIGNATURE_HEADER], sign(agent.secret, h[TIMESTAMP_HEADER]!, h[DELIVERY_HEADER]!, sent[0]!.body))
})

test('a stop holds against another agent’s hand-off and lets go on a person’s own mention', async () => {
  const { boss, project, agent } = await setUp('StopHolds')
  const other = await send('POST', '/api/agents', boss.token, { name: 'Helper', project_ids: [project], reach: 'mcp' })
  assert.equal(other.status, 201, JSON.stringify(other.body))
  const helperT = other.body.token as string
  const task = (await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Ship it', assignee_ids: [agent.id] })).body
    .id as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task })).status, 200)
  const before = (await deliveries(agent.id)).length

  // Another agent of the same person names it: nothing is sent, the stop holds.
  assert.equal((await send('POST', `/api/tasks/${task}/comments`, helperT, { body: naming(agent.id, 'Grok', ' go on') })).status, 201)
  assert.equal((await deliveries(agent.id)).length, before, 'an agent’s hand-off is not sent while the stop holds')
  const [held] = await owner`select 1 from agent_stop where agent_id = ${agent.id} and object_id = ${task}`
  assert.ok(held)

  // Its person names it: woken again, and the stop goes.
  assert.equal((await send('POST', `/api/tasks/${task}/comments`, boss.token, { body: naming(agent.id, 'Grok', ' carry on') })).status, 201)
  const after = await deliveries(agent.id)
  assert.equal(after.length, before + 1)
  assert.equal(after[after.length - 1]!.event, 'agent.mentioned')
  const [gone] = await owner`select 1 from agent_stop where agent_id = ${agent.id}`
  assert.equal(gone, undefined)
  const mine = (await send('GET', '/api/my/tasks', agent.token)).body.tasks as { id: string; stopped?: unknown }[]
  assert.equal(mine.find((r) => r.id === task)?.stopped, undefined)
  assert.equal((await send('PUT', '/api/me/status', agent.token, { task_id: task, doing: 'back at it' })).body.stopped, undefined)
})

test('in a room: the working agent says whether the reader may stop it, and Stop lets its wake go', async () => {
  const { boss, agent } = await setUp('StopRoom')
  const dm = (await send('POST', '/api/conversations/direct', boss.token, { actor_ids: [agent.id] })).body.id as string
  await send('POST', `/api/conversations/${dm}/messages`, boss.token, { body: doc('Review the triage?') })
  await deliverDue(10, async () => ({ status: 200 }), boss.workspaceId)
  type InRoom = { agent_id: string; can_stop?: boolean }
  const working = async () => (await send('GET', `/api/conversations/${dm}/working`, boss.token)).body.working as InRoom[]
  assert.deepEqual(
    (await working()).map((w) => [w.agent_id, w.can_stop]),
    [[agent.id, true]],
  )
  // The agent reading its own room is never offered it.
  const seen = (await send('GET', `/api/conversations/${dm}/working`, agent.token)).body.working as InRoom[]
  assert.equal(seen[0]!.can_stop, false)

  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { conversation_id: dm })).status, 200)
  assert.deepEqual(await working(), [])
  const said = await send('PUT', '/api/me/status', agent.token, { conversation_id: dm, doing: 'reading' })
  assert.equal(said.body.status, null)
  assert.ok(said.body.stopped)
  const [stop] = (await deliveries(agent.id)).filter((d) => d.event === 'agent.stopped')
  assert.equal(stop!.payload.object_type, 'conversation')
  assert.equal(stop!.payload.object_id, dm)
})

test('an agent reached by runner is 409 here, and no agent stops a run', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'StopRunner')
  const made = await send('POST', '/api/agents', boss.token, { name: 'Runner', project_ids: [project], reach: 'runner' })
  const runnerAgent = made.body.agent_id as string
  const helper = await send('POST', '/api/agents', boss.token, { name: 'Helper', project_ids: [project], reach: 'mcp' })
  const helperT = helper.body.token as string
  const task = (await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Run it', assignee_ids: [runnerAgent] })).body
    .id as string
  assert.equal((await send('POST', `/api/agents/${runnerAgent}/stop`, boss.token, { task_id: task })).status, 409)

  // A run of it, queued: another agent of the same person may give it work, and may not stop it.
  const [run] = await owner<{ id: string }[]>`select id from agent_run where agent_id = ${runnerAgent} and object_id = ${task}`
  assert.ok(run)
  const runs = (await send('GET', `/api/tasks/${task}/runs`, helperT)).body.runs as { can_stop: boolean }[]
  assert.equal(runs[0]!.can_stop, false)
  assert.equal((await send('POST', `/api/runs/${run.id}/stop`, helperT)).status, 403)
  const tool = (await send('POST', '/api/tokens', boss.token, { name: 'Script' })).body.token as string
  assert.equal((await send('POST', `/api/runs/${run.id}/stop`, tool)).status, 403)
  const [still] = await owner<{ state: string }[]>`select state from agent_run where id = ${run.id}`
  assert.equal(still!.state, 'queued')
  // Its person, in person, may.
  assert.equal((await send('POST', `/api/runs/${run.id}/stop`, boss.token)).status, 200)
})

/* ------------------------------------------------ the review (migration 399) */

test('a stop is let go only by a person’s own press: the clock and a person’s token are held, Run now lets it go', async () => {
  await using _clock = await theClock()
  const { boss, project, agent } = await setUp('StopClock')
  const made = await send('POST', `/api/projects/${project}/tasks`, boss.token, {
    title: 'Audit the code',
    assignee_ids: [agent.id],
    repeat: { every: 'week', weekdays: [1, 2, 3, 4, 5] },
    repeat_at: { time: '09:00', zone: 'UTC' },
  })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const task = made.body.id as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task })).status, 200)
  const before = (await deliveries(agent.id)).length
  const holds = async () => (await owner`select 1 from agent_stop where agent_id = ${agent.id} and object_id = ${task}`).length === 1

  // The task's time comes: woken as whoever set it, chain 0 — and held.
  await owner`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = null where id = ${task}`
  await scheduleDue()
  const [ran] = await owner<{ repeat_ran_at: Date | null }[]>`select repeat_ran_at from task where id = ${task}`
  assert.ok(ran!.repeat_ran_at, 'the clock did wake it')
  assert.equal((await deliveries(agent.id)).length, before, 'the clock’s wake is not sent while the stop holds')
  assert.ok(await holds(), 'and does not let the stop go')
  const [note] = await owner<{ read_at: Date | null }[]>`
    select read_at from notification where actor_id = ${agent.id} and object_id = ${task} order by created_at desc limit 1`
  assert.ok(note!.read_at, 'its note is read, so a person’s mention after it is a note of its own')

  // The person’s own token names it: chain 0 too, through a token — held.
  const tool = (await send('POST', '/api/tokens', boss.token, { name: 'Script' })).body.token as string
  assert.equal((await send('POST', `/api/tasks/${task}/comments`, tool, { body: naming(agent.id, 'Grok', ' go on') })).status, 201)
  assert.equal((await deliveries(agent.id)).length, before, 'a token’s mention is not sent while the stop holds')
  assert.ok(await holds())

  // The person presses Run now, in person: woken, and the stop goes.
  await owner`update task set repeat_ran_at = null where id = ${task}`
  const now = await send('POST', `/api/tasks/${task}/run`, boss.token)
  assert.equal(now.status, 200, JSON.stringify(now.body))
  const after = await deliveries(agent.id)
  assert.equal(after.length, before + 1)
  assert.equal(after[after.length - 1]!.event, 'agent.assigned')
  assert.equal(await holds(), false)
})

test('an agent not on the thing’s project, or not in the room, is not there to stop: nothing is written or sent', async () => {
  const { boss, project, agent } = await setUp('StopThere')
  const other = await makeProject(boss.ctx, boss.workspaceId, 'StopNotThere')
  const task = (await send('POST', `/api/projects/${other}/tasks`, boss.token, { title: 'Elsewhere' })).body.id as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task })).status, 404)
  // A direct conversation the agent is not in.
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], ['task.create'])
  const dm = (await send('POST', '/api/conversations/direct', boss.token, { actor_ids: [bob.actorId] })).body.id as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { conversation_id: dm })).status, 404)
  // The rows say the same, asked directly.
  const asked = await withActor(boss.ctx.actorId, boss.workspaceId, (tx) => tx`select * from agent_stop_work(${agent.id}, 'task', ${task})`)
  assert.equal(asked.length, 0)
  assert.equal((await owner`select 1 from agent_stop where agent_id = ${agent.id}`).length, 0)
  assert.equal((await deliveries(agent.id)).filter((d) => d.event === 'agent.stopped').length, 0)
})

test('pressed again while it holds, Stop sends and logs nothing more, and the first press stands', async () => {
  const { boss, project, agent } = await setUp('StopTwice')
  const other = await send('POST', '/api/agents', boss.token, { name: 'Second', project_ids: [project], reach: 'mcp' })
  assert.equal(other.status, 201)
  const task = (await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Twice', assignee_ids: [agent.id] })).body
    .id as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task })).status, 200)
  const [first] = await owner<{ at: Date }[]>`select at from agent_stop where agent_id = ${agent.id} and object_id = ${task}`
  assert.deepEqual(await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task }), { status: 200, body: { ok: true } })
  assert.equal((await deliveries(agent.id)).filter((d) => d.event === 'agent.stopped').length, 1)
  const lines = await owner`select 1 from activity_event where object_id = ${task} and action = 'agent.work_stopped'`
  assert.equal(lines.length, 1)
  const [still] = await owner<{ at: Date }[]>`select at from agent_stop where agent_id = ${agent.id} and object_id = ${task}`
  assert.equal(still!.at.getTime(), first!.at.getTime())
})

test('a change of reach takes the agent’s stops away, so a runner’s hand-offs are not held by one left over', async () => {
  const { boss, project, agent } = await setUp('StopReach')
  const helper = await send('POST', '/api/agents', boss.token, { name: 'Helper', project_ids: [project], reach: 'mcp' })
  const helperT = helper.body.token as string
  const task = (await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Reach', assignee_ids: [agent.id] })).body
    .id as string
  assert.equal((await send('POST', `/api/agents/${agent.id}/stop`, boss.token, { task_id: task })).status, 200)
  const moved = await send('PUT', `/api/agents/${agent.id}/reach`, boss.token, { reach: 'runner' })
  assert.equal(moved.status, 200, JSON.stringify(moved.body))
  assert.equal((await owner`select 1 from agent_stop where agent_id = ${agent.id}`).length, 0)
  // Another agent hands it the task: a run is queued, as for any runner agent.
  assert.equal((await send('POST', `/api/tasks/${task}/comments`, helperT, { body: naming(agent.id, 'Grok', ' go on') })).status, 201)
  const runs = await owner`select 1 from agent_run where agent_id = ${agent.id} and object_id = ${task} and state = 'queued'`
  assert.equal(runs.length, 1)
})

test('a tool acting for a person stops nothing, at the rows: neither an agent’s work nor a run', async () => {
  const { boss, project, agent } = await setUp('StopTool')
  const task = (await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Tool', assignee_ids: [agent.id] })).body
    .id as string
  const asTool = <T>(fn: (tx: Parameters<Parameters<typeof withActor>[2]>[0]) => Promise<T>) =>
    withActor(boss.ctx.actorId, boss.workspaceId, async (tx) => {
      await tx`select set_config('app.via_tool', 'on', true)`
      return fn(tx)
    })
  assert.equal((await asTool((tx) => tx`select * from agent_stop_work(${agent.id}, 'task', ${task})`)).length, 0)
  assert.equal((await owner`select 1 from agent_stop where agent_id = ${agent.id}`).length, 0)

  const runner = (await send('POST', '/api/agents', boss.token, { name: 'Runner', project_ids: [project], reach: 'runner' })).body
    .agent_id as string
  const t2 = (await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Run', assignee_ids: [runner] })).body.id as string
  const [run] = await owner<{ id: string }[]>`select id from agent_run where agent_id = ${runner} and object_id = ${t2}`
  assert.equal((await asTool((tx) => tx`select * from agent_run_stop(${run!.id})`)).length, 0)
  const [still] = await owner<{ state: string }[]>`select state from agent_run where id = ${run!.id}`
  assert.equal(still!.state, 'queued')
})
