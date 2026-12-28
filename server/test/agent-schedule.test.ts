import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { closeRealtime } from '../src/realtime.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import {
  SCHEDULE_FAULTS,
  latestMissed,
  missedRuns,
  scheduleDue,
  schedulePass,
  runNowUntil,
  withoutNewAgentsIfTimed,
} from '../src/schedule.js'
import { SCHEDULE_FAILURES_MOST } from '@tracker/shared-schema'
import { withActor } from '../src/db.js'
import { addPerson, closeDb, makeOwner, makeProject, severalOn, theClock } from './helpers.js'

/*
 * A time on a task's repeat wakes the agents on it by itself, as whoever
 * set it. Every refusal below is
 * a door somebody could try: an agent, a token, a person the agent does
 * not take work from, a setter who can no longer read the task.
 */

RUNNER.wait = 100
RUNNER.poll = 30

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
const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.5.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false }],
  running: [],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }
const WEEKDAYS = { every: 'week', weekdays: [1, 2, 3, 4, 5] }
const naming = (id: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { id, label: 'Auditor' } },
        { type: 'text', text: ' look' },
      ],
    },
  ],
})

const taskRow = (id: string) =>
  owner<
    {
      repeat: unknown
      repeat_at: Record<string, unknown> | null
      repeat_by: string | null
      repeat_run_at: Date | null
      repeat_ran_at: Date | null
      completed_at: Date | null
    }[]
  >`
    select repeat, repeat_at, repeat_by, repeat_run_at, repeat_ran_at, completed_at from task where id = ${id}`.then((r) => r[0]!)
const runsOn = (task: string) =>
  owner<
    {
      id: string
      state: string
      by_id: string | null
      scheduled_for: Date | null
      run_now: boolean
      expires_at: Date | null
      error_code: string | null
    }[]
  >`
    select id, state, by_id, scheduled_for, run_now, expires_at, error_code from agent_run where object_id = ${task} order by queued_at, id`
/* The time has come: its next run put a minute back. */
const due = (task: string) => owner`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = null where id = ${task}`

async function setUp() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Audits')
  const rights = ['task.create', 'channel.create', 'edit.any']
  const yuri = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], rights)
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, boss.token, { may_connect_agents: true })).status, 200)
  const yuriT = (await startSession(yuri.actorId, boss.workspaceId, {}, null)).access_token
  /* Yuri's agent, on his Mac, taking work from him alone — the default. */
  const made = await send('POST', '/api/agents', yuriT, { name: 'Auditor', project_ids: [project], reach: 'runner' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  return { boss, project, yuri, yuriT, agent }
}

/** A task given to the agent, its first wake taken and finished, so what is queued after is the schedule's. */
async function givenTask(token: string, project: string, agent: { id: string; token: string }, extra: Record<string, unknown> = {}) {
  const made = await send('POST', `/api/projects/${project}/tasks`, token, {
    title: 'Audit the code for security',
    assignee_ids: [agent.id],
    repeat: WEEKDAYS,
    ...extra,
  })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body))
  const run = claimed.body.run as { id: string }
  assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  return made.body.id as string
}

test('a time is set by a person the agent takes work from, and is theirs; nobody else, no agent and no token sets one', async () => {
  const { boss, project, yuri, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent)

  // The owner may edit the task, but Yuri's agent takes work from Yuri alone.
  const refused = await send('PATCH', `/api/tasks/${id}`, boss.token, { repeat_at: { time: '09:00' } })
  assert.equal(refused.status, 403, JSON.stringify(refused.body))
  assert.equal((refused.body.error as { code: string }).code, 'agent_takes_work_from_connector')

  // The agent itself, and a token of Yuri's own, never: a person's press.
  assert.equal((await send('PATCH', `/api/tasks/${id}`, agent.token, { repeat_at: { time: '09:00' } })).status, 403)
  const yuriTool = await issueApiToken(yuri.actorId, boss.workspaceId, 'script')
  assert.equal((await send('PATCH', `/api/tasks/${id}`, yuriTool, { repeat_at: { time: '09:00' } })).status, 403)
  assert.equal((await taskRow(id)).repeat_at, null)

  // Yuri sets it, in the zone his clock reads: his, with its next run worked out.
  const set = await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: { time: '09:00', zone: 'Europe/Paris', wait: 60 } })
  assert.equal(set.status, 200, JSON.stringify(set.body))
  const row = await taskRow(id)
  assert.deepEqual(row.repeat_at, { time: '09:00', zone: 'Europe/Paris', wait: 60 })
  assert.equal(row.repeat_by, yuri.actorId)
  assert.ok(row.repeat_run_at && row.repeat_run_at.getTime() > Date.now())
  const answered = set.body.task as { repeat_at: unknown; repeat_by: string; repeat_run_at: string }
  assert.equal(answered.repeat_by, yuri.actorId)
  assert.ok(answered.repeat_run_at)

  // The owner changing the days is changing the schedule, which Yuri's agent takes from Yuri alone;
  // taking the time off is the owner's to do.
  assert.equal((await send('PATCH', `/api/tasks/${id}`, boss.token, { repeat: { every: 'day' } })).status, 403)
  assert.equal((await taskRow(id)).repeat_by, yuri.actorId)
  assert.equal((await send('PATCH', `/api/tasks/${id}`, boss.token, { repeat_at: null })).status, 200)
  const off = await taskRow(id)
  assert.equal(off.repeat_at, null)
  assert.equal(off.repeat_by, null)
  assert.equal(off.repeat_run_at, null)

  // A time needs days: no rule, a rule counted from done, a part.
  const bare = await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'No rule', repeat_at: { time: '09:00' } })
  assert.equal(bare.status, 400)
  const fromDone = await send('PATCH', `/api/tasks/${id}`, yuriT, {
    repeat: { every: 'day', from: 'done' },
    repeat_at: { time: '09:00' },
  })
  assert.equal(fromDone.status, 400)
  assert.equal((await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: { time: '9am' } })).status, 400)
  assert.equal((await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: { time: '09:00', hours: 5 } })).status, 400)

  // And the row refuses an agent's write, whatever path forgot to ask.
  await assert.rejects(
    owner.begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${agent.id}, true)`
      await tx`update task set repeat_at = '{"time":"09:00","zone":"UTC"}'::jsonb where id = ${id}`
    }),
    /a person's to set/,
  )
})

test('when the time comes the agent is woken as whoever set it: a fresh run that waits until its time is up', async () => {
  await using _clock = await theClock()
  const { project, yuri, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC', wait: 60 } })
  const before = await taskRow(id)
  assert.equal(before.repeat_by, yuri.actorId)

  await due(id)
  await scheduleDue()
  const runs = await runsOn(id)
  const woke = runs[runs.length - 1]!
  assert.equal(runs.length, 2, 'one more run, on the same task')
  assert.equal(woke.state, 'queued')
  assert.equal(woke.by_id, yuri.actorId)
  assert.ok(woke.scheduled_for, 'said as scheduled')
  assert.equal(woke.run_now, false)
  assert.ok(woke.expires_at && woke.expires_at.getTime() - woke.scheduled_for!.getTime() <= 60 * 60_000 + 1000)
  const after1 = await taskRow(id)
  assert.ok(after1.repeat_run_at && after1.repeat_run_at.getTime() > Date.now(), 'the next one is ahead')
  assert.ok(after1.repeat_ran_at, 'and it says when it last woke anybody')

  // The runner takes it fresh, told it is a scheduled run.
  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body))
  const run = claimed.body.run as { id: string; scheduled_for: string | null; session_id: string | null }
  assert.equal(run.id, woke.id)
  assert.ok(run.scheduled_for)
  assert.equal(run.session_id, null)
  const read = await send('GET', `/api/tasks/${id}/runs`, yuriT)
  const listed = (read.body.runs as { id: string; scheduled_for: string | null; run_now: boolean }[]).find((r) => r.id === woke.id)!
  assert.ok(listed.scheduled_for)

  // The agent finishing the task itself does not stop it, and makes no copy.
  const done = await send('PATCH', `/api/tasks/${id}`, agent.token, { completed: true })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.equal(done.body.next, null)
  const finished = await taskRow(id)
  assert.ok(finished.completed_at)
  assert.ok(finished.repeat && finished.repeat_at, 'it keeps its rule and its time')
  await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })
  await due(id)
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 3, 'woken again, done or not')
})

test('a run its runner never took in time is missed, and the claim does not take it late', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC', wait: 15 } })
  await due(id)
  await scheduleDue()
  const [, woke] = await runsOn(id)
  await owner`update agent_run set expires_at = now() - interval '1 second' where id = ${woke!.id}`
  assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 204)
  assert.ok((await missedRuns()) >= 1)
  const [, missed] = await runsOn(id)
  assert.equal(missed!.state, 'failed')
  assert.equal(missed!.error_code, 'missed')
})

test('a time skipped within fifteen minutes of the last wake, and nothing from a setter who can no longer read the task', async () => {
  await using _clock = await theClock()
  const { boss, project, yuri, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  await owner`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = now() - interval '5 minutes' where id = ${id}`
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 1, 'too soon after the last')
  assert.ok((await taskRow(id)).repeat_run_at!.getTime() > Date.now(), 'and it goes on')

  // Yuri taken off the project: he gives nobody work there any more, and it waits.
  await owner`update project_member set deleted_at = now() where project_id = ${project} and actor_id = ${yuri.actorId}`
  await due(id)
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 1)
  const paused = await taskRow(id)
  assert.ok(paused.repeat_at, 'the time is kept')
  assert.equal(paused.repeat_run_at, null, 'and waits for somebody to set it again')
  void boss
})

test('Run now wakes the agent at once, as the person pressing, and not twice in fifteen minutes', async () => {
  const { boss, project, yuriT, agent } = await setUp()
  const plain = await givenTask(yuriT, project, agent)
  assert.equal((await send('POST', `/api/tasks/${plain}/run`, yuriT)).status, 400, 'only a task with a time')

  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  assert.equal((await send('POST', `/api/tasks/${id}/run`, agent.token)).status, 403, 'never an agent')
  const notHis = await send('POST', `/api/tasks/${id}/run`, boss.token)
  assert.equal(notHis.status, 403, 'nor somebody the agent does not take work from')

  const now = await send('POST', `/api/tasks/${id}/run`, yuriT)
  assert.equal(now.status, 200, JSON.stringify(now.body))
  assert.ok(now.body.next_run_at)
  const woke = (await runsOn(id)).at(-1)!
  assert.equal(woke.state, 'queued')
  assert.equal(woke.run_now, true)
  assert.ok(woke.scheduled_for)
  const again = await send('POST', `/api/tasks/${id}/run`, yuriT)
  assert.equal(again.status, 429)
  assert.equal((again.body.error as { code: string }).code, 'too_soon')
})

test('a webhook agent is sent agent.assigned with the moment it was for', async () => {
  await using _clock = await theClock()
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Hooks')
  const made = await send('POST', '/api/agents', boss.token, { name: 'Hooked', project_ids: [project], reach: 'webhook', url: HOOK })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = made.body.agent_id as string
  const t = await send('POST', `/api/projects/${project}/tasks`, boss.token, {
    title: 'Morning summary',
    assignee_ids: [agent],
    repeat: WEEKDAYS,
    repeat_at: { time: '09:00', zone: 'UTC' },
  })
  assert.equal(t.status, 201, JSON.stringify(t.body))
  const id = t.body.id as string
  await due(id)
  await scheduleDue()
  const sent = await owner<{ event: string; scheduled_for: string | null; chain: string }[]>`
    select d.event, d.payload->>'scheduled_for' as scheduled_for, d.payload->>'chain' as chain
    from webhook_delivery d join webhook w on w.id = d.webhook_id
    where w.agent_id = ${agent} and d.payload->>'object_id' = ${id} order by d.created_at`
  assert.deepEqual(
    sent.map((d) => [d.event, d.scheduled_for !== null, d.chain]),
    [
      ['agent.assigned', false, '0'],
      ['agent.assigned', true, '0'],
    ],
  )
  // Deleting it stops it, with no next one made.
  const gone = await send('DELETE', `/api/tasks/${id}`, boss.token)
  assert.equal(gone.status, 200)
  assert.equal(gone.body.next, undefined)
})

/* ------------------------------------------- what the security review found */

test('a run its runner missed does not swallow the next time: the next one is queued, the old one missed', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  await due(id)
  await scheduleDue()
  const [, first] = await runsOn(id)
  assert.equal(first!.state, 'queued')

  // A full wait goes by with the runner off; the next time comes.
  await owner`update agent_run set expires_at = now() - interval '1 second' where id = ${first!.id}`
  await owner`update task set repeat_run_at = now() - interval '1 second', repeat_ran_at = now() - interval '20 minutes' where id = ${id}`
  await schedulePass()
  let runs = await runsOn(id)
  assert.equal(runs.filter((r) => r.state === 'queued').length, 1, 'exactly one queued')
  assert.notEqual(runs.find((r) => r.state === 'queued')!.id, first!.id)
  assert.equal(runs.find((r) => r.id === first!.id)!.error_code, 'missed')

  // And the wake itself ends a run past its wait, whichever comes round first.
  const second = runs.find((r) => r.state === 'queued')!
  await owner`update agent_run set expires_at = now() - interval '1 second' where id = ${second.id}`
  await owner`update task set repeat_run_at = now() - interval '1 second', repeat_ran_at = now() - interval '20 minutes' where id = ${id}`
  await scheduleDue()
  runs = await runsOn(id)
  assert.equal(runs.filter((r) => r.state === 'queued').length, 1)
  assert.equal(runs.find((r) => r.id === second.id)!.error_code, 'missed')
})

test('a person’s wake folded into a scheduled run takes its deadline off', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC', wait: 15 } })
  await due(id)
  await scheduleDue()
  const [, woke] = await runsOn(id)
  assert.ok(woke!.expires_at)
  assert.equal((await send('POST', `/api/tasks/${id}/comments`, yuriT, { body: naming(agent.id) })).status, 201)
  const [, after] = await runsOn(id)
  assert.equal(after!.id, woke!.id, 'folded into the same run')
  assert.equal(after!.expires_at, null)
  assert.equal(after!.scheduled_for, null, 'and it runs as the mention it now is')
  assert.equal(after!.run_now, false)
  await owner`update agent_run set expires_at = null where id = ${woke!.id}`
  assert.equal(
    await missedRuns()
      .then(() => runsOn(id))
      .then((r) => r[1]!.state),
    'queued',
  )
})

test('an agent cannot widen a schedule after the press — its days, or another agent on it — and a person who does becomes its setter', async () => {
  const { boss, project, yuri, yuriT, agent } = await setUp()
  /* Bob may edit the task and give the second agent work; Yuri's agent takes work from Yuri. */
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], ['task.create', 'channel.create', 'edit.any'])
  const bobT = (await startSession(bob.actorId, boss.workspaceId, {}, null)).access_token
  /* Several people on a task here. */
  await severalOn(project)
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' }, repeat: { every: 'month', day: 1 } })
  assert.equal((await taskRow(id)).repeat_by, yuri.actorId)

  // The agent, through its token, makes it hourly: refused, and the row says no too.
  const hourly = await send('PATCH', `/api/tasks/${id}`, agent.token, { repeat: { every: 'day' } })
  assert.equal(hourly.status, 403, JSON.stringify(hourly.body))
  assert.deepEqual((await taskRow(id)).repeat, { every: 'month', day: 1 })
  await assert.rejects(
    owner.begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${agent.id}, true)`
      await tx`update task set repeat = '{"every":"day"}'::jsonb where id = ${id}`
    }),
    /a person's to set/,
  )

  // The agent puts a second agent of Yuri's on it: refused.
  const other = await send('POST', '/api/agents', yuriT, { name: 'Helper', project_ids: [project], reach: 'runner' })
  assert.equal(other.status, 201)
  const helper = other.body.agent_id as string
  const added = await send('PATCH', `/api/tasks/${id}`, agent.token, { assignee_ids: [agent.id, helper] })
  assert.equal(added.status, 403, JSON.stringify(added.body))

  // Bob, a person who may edit it, changing the days: refused while the agent does not take work from him …
  assert.equal((await send('PATCH', `/api/tasks/${id}`, bobT, { repeat: { every: 'day' } })).status, 403)
  // … and Yuri changing them is a new setting, his.
  const yuriDays = await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat: { every: 'week', weekdays: [1] } })
  assert.equal(yuriDays.status, 200, JSON.stringify(yuriDays.body))
  assert.equal((await taskRow(id)).repeat_by, yuri.actorId)

  // An agent Bob may give work: Bob changing the days of a task with it is allowed, and makes it his.
  const bobs = await send('POST', '/api/agents', boss.token, { name: 'Everyone’s', project_ids: [project], reach: 'runner' })
  const everyone = bobs.body.agent_id as string
  assert.equal((await send('PATCH', `/api/agents/${everyone}`, boss.token, { takes_work_from: 'project' })).status, 200)
  const t2 = await send('POST', `/api/projects/${project}/tasks`, bobT, {
    title: 'Errors',
    assignee_ids: [everyone],
    repeat: { every: 'day' },
    repeat_at: { time: '08:00', zone: 'UTC' },
  })
  assert.equal(t2.status, 201, JSON.stringify(t2.body))
  const t2id = t2.body.id as string
  const yuriOn = await send('PATCH', `/api/tasks/${t2id}`, yuriT, { repeat: { every: 'week', weekdays: [2] } })
  assert.equal(yuriOn.status, 200, JSON.stringify(yuriOn.body))
  assert.equal((await taskRow(t2id)).repeat_by, yuri.actorId, 'the editor is now its setter')
})

test('a wake and its mark are one: a worker that dies before writing the next time does not wake the task again in the gap', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  await due(id)
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 2)
  assert.ok((await taskRow(id)).repeat_ran_at, 'marked with the wake')
  const taken = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }
  assert.equal((await send('POST', `/api/runner/runs/${taken.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  // As if the next time had never been written and the lease ran out.
  await owner`update task set repeat_run_at = now() - interval '1 second' where id = ${id}`
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 2, 'not woken twice inside fifteen minutes')
  assert.ok((await taskRow(id)).repeat_run_at!.getTime() > Date.now(), 'and it goes on')
})

test('the caps: twenty tasks with a time for one agent', async () => {
  const { project, yuriT, agent } = await setUp()
  const make = () =>
    send('POST', `/api/projects/${project}/tasks`, yuriT, {
      title: 'Again',
      assignee_ids: [agent.id],
      repeat: { every: 'day' },
      repeat_at: { time: '09:00', zone: 'UTC' },
    })
  const made: string[] = []
  for (let i = 0; i < 20; i++) {
    const r = await make()
    assert.equal(r.status, 201)
    made.push(r.body.id as string)
  }
  const over = await make()
  assert.equal(over.status, 422, JSON.stringify(over.body))
  assert.equal((over.body.error as { code: string }).code, 'schedule_cap')

  // Deleted, another made in its place, and put back: it comes back paused, not over the cap.
  assert.equal((await send('DELETE', `/api/tasks/${made[0]}`, yuriT)).status, 200)
  assert.equal((await make()).status, 201)
  assert.equal((await send('POST', `/api/tasks/${made[0]}/restore`, yuriT)).status, 200)
  const back = await taskRow(made[0]!)
  assert.ok(back.repeat_at)
  assert.equal(back.repeat_run_at, null)
})

test('a failed wake is tried again gently, for the time it was for, and then left for the next', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  await due(id)
  const was = (await owner<{ at: Date }[]>`select repeat_run_at as at from task where id = ${id}`)[0]!.at
  const tries = () =>
    owner<{ run_at: Date; retry_for: Date | null; tries: number }[]>`
      select repeat_run_at as run_at, repeat_retry_for as retry_for, repeat_tries as tries from task where id = ${id}`.then((r) => r[0]!)
  SCHEDULE_FAULTS.wake = (t) => t === id
  try {
    await scheduleDue()
    let r = await tries()
    assert.equal(r.tries, 1)
    assert.equal(r.retry_for?.getTime(), was.getTime(), 'the time it was for kept')
    assert.ok(r.run_at.getTime() > Date.now() + 30_000 && r.run_at.getTime() <= Date.now() + 61_000, 'a minute on')
    await owner`update task set repeat_run_at = now() - interval '1 second' where id = ${id}`
    await scheduleDue()
    r = await tries()
    assert.equal(r.tries, 2)
    assert.ok(r.run_at.getTime() > Date.now() + 90_000, 'two minutes on')
    assert.equal((await runsOn(id)).length, 1, 'nobody woken while it fails')
  } finally {
    SCHEDULE_FAULTS.wake = null
  }
  // It answers again: the wake is for the time it was due at, and the retry forgotten.
  await owner`update task set repeat_run_at = now() - interval '1 second' where id = ${id}`
  await scheduleDue()
  const woke = (await runsOn(id)).at(-1)!
  assert.equal(woke.scheduled_for?.getTime(), was.getTime())
  const after = await tries()
  assert.equal(after.tries, 0)
  assert.equal(after.retry_for, null)

  // At the last try, it gives up and goes on to the next time.
  await owner`update task set repeat_run_at = now() - interval '1 second', repeat_ran_at = null, repeat_tries = 8 where id = ${id}`
  SCHEDULE_FAULTS.wake = (t) => t === id
  try {
    await scheduleDue()
  } finally {
    SCHEDULE_FAULTS.wake = null
  }
  const gave = await tries()
  assert.equal(gave.tries, 0)
  assert.equal(gave.retry_for, null, 'the next time, not a retry')
})

test('the latest missed time is found from not far back, however long the task was away', () => {
  const now = Date.parse('2026-12-04T10:20:00Z')
  const yearAgo = new Date('2025-12-04T10:00:00Z')
  const m = latestMissed({ every: 'day' }, { time: '00:00', zone: 'UTC', hours: 1 }, yearAgo, now)
  assert.equal(m?.at.toISOString(), '2026-12-04T10:00:00.000Z')
  assert.equal(m?.following?.toISOString(), '2026-12-04T11:00:00.000Z')
  // A weekly one a year away, last due on a Monday: the latest Monday.
  const weekly = latestMissed({ every: 'week', weekdays: [1] }, { time: '09:00', zone: 'UTC' }, new Date('2025-12-01T09:00:00Z'), now)
  assert.equal(weekly?.at.toISOString(), '2026-11-30T09:00:00.000Z')
})

test('every two weeks keeps its phase after a long absence: no time is found in the week it skips', () => {
  const fortnight = { every: 'week', interval: 2, weekdays: [1] }
  // Due Monday 23 November, archived over it, back at 09:30 on Monday 30 November — an off week.
  const back = latestMissed(
    fortnight,
    { time: '09:00', zone: 'UTC', wait: 60 },
    new Date('2026-11-23T09:00:00Z'),
    Date.parse('2026-11-30T09:30:00Z'),
  )
  assert.equal(back?.at.toISOString(), '2026-11-23T09:00:00.000Z', 'the on-week Monday, outside its wait — nothing runs')
  assert.equal(back?.following?.toISOString(), '2026-12-07T09:00:00.000Z')
  // No wait, and a gap longer than a period and four days: the latest on-week Monday.
  const long = latestMissed(fortnight, { time: '09:00', zone: 'UTC' }, new Date('2026-09-28T09:00:00Z'), Date.parse('2026-12-04T10:20:00Z'))
  assert.equal(long?.at.toISOString(), '2026-11-23T09:00:00.000Z')
  assert.equal(long?.following?.toISOString(), '2026-12-07T09:00:00.000Z')
})

test('GitHub putting an agent on a task with a time leaves the agent out and keeps the rest', async () => {
  const { boss, project, yuri, yuriT, agent } = await setUp()
  await severalOn(project)
  const timed = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  const plain = await givenTask(yuriT, project, agent)
  const other = await send('POST', '/api/agents', yuriT, { name: 'Second', project_ids: [project], reach: 'runner' })
  const second = other.body.agent_id as string
  const wanted = [agent.id, second, yuri.actorId]
  const onTimed = await withActor(yuri.actorId, boss.workspaceId, (tx) => withoutNewAgentsIfTimed(tx, timed, wanted))
  assert.deepEqual(onTimed, [agent.id, yuri.actorId])
  const onPlain = await withActor(yuri.actorId, boss.workspaceId, (tx) => withoutNewAgentsIfTimed(tx, plain, wanted))
  assert.deepEqual(onPlain, wanted)
})

test('a paused schedule stays paused when the days change or the task comes back', async () => {
  await using _clock = await theClock()
  const { project, yuri, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  // Yuri taken off the project, and back: the schedule paused in between stays paused.
  await owner`update project_member set deleted_at = now() where project_id = ${project} and actor_id = ${yuri.actorId}`
  await due(id)
  await scheduleDue()
  assert.equal((await taskRow(id)).repeat_run_at, null)
  await owner`update project_member set deleted_at = null where project_id = ${project} and actor_id = ${yuri.actorId}`
  assert.equal((await send('DELETE', `/api/tasks/${id}`, yuriT)).status, 200)
  assert.equal((await send('POST', `/api/tasks/${id}/restore`, yuriT)).status, 200)
  assert.equal((await taskRow(id)).repeat_run_at, null, 'restoring does not restart it')
  // Setting the time again does.
  assert.equal((await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: { time: '10:00', zone: 'UTC' } })).status, 200)
  assert.ok((await taskRow(id)).repeat_run_at)
})

/* "Five failures in a row". */
const failing = (task: string) =>
  owner<{ repeat_run_at: Date | null; repeat_stopped_at: Date | null; repeat_by: string | null }[]>`
    select repeat_run_at, repeat_stopped_at, repeat_by from task where id = ${task}`.then((r) => r[0]!)
const stopNotes = (task: string) =>
  owner<{ actor_id: string; reason: string; what: string }[]>`
    select actor_id, reason::text as reason, what from notification where object_id = ${task} and kind = 'schedule_stopped'`

/** The time comes `n` times, and each run it wakes ends this way. Each of them a day after the last. */
async function runs(task: string, agent: { token: string }, ends: readonly ('failed' | 'done' | 'missed' | 'runner_lost')[]) {
  for (const end of ends) {
    await owner`update agent_run set queued_at = queued_at - interval '1 day', scheduled_for = scheduled_for - interval '1 day',
      started_at = started_at - interval '1 day', finished_at = finished_at - interval '1 minute' where object_id = ${task}`
    await due(task)
    const { woke } = await schedulePass()
    assert.ok(woke >= 1, 'the time woke its agent')
    if (end === 'missed') {
      await owner`update agent_run set expires_at = now() - interval '1 second' where object_id = ${task} and state = 'queued'`
      await missedRuns()
      continue
    }
    const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
    assert.equal(claimed.status, 200, JSON.stringify(claimed.body))
    const run = (claimed.body.run as { id: string }).id
    if (end === 'runner_lost')
      await owner`update agent_run set state = 'failed', finished_at = now(), error_code = 'runner_lost' where id = ${run}`
    else
      assert.equal(
        (
          await send('POST', `/api/runner/runs/${run}/finish`, agent.token, {
            outcome: end,
            ...(end === 'failed' ? { error_code: 'cli_not_started' } : {}),
          })
        ).status,
        200,
      )
  }
}

test('five failed runs in a row stop the schedule, tell who set it once, and the same time set again starts it', async () => {
  await using _clock = await theClock()
  const [most] = await owner<{ n: number }[]>`select task_schedule_failures_most() as n`
  assert.equal(most!.n, SCHEDULE_FAILURES_MOST)
  const { boss, project, yuri, yuriT, agent } = await setUp()
  const at = { time: '09:00', zone: 'UTC' }
  const id = await givenTask(yuriT, project, agent, { repeat_at: at })
  await owner`update task set repeat_set_at = now() - interval '30 days' where id = ${id}`

  await runs(id, agent, ['failed', 'failed', 'failed', 'failed'])
  await schedulePass()
  assert.ok((await failing(id)).repeat_run_at, 'four are not five')
  assert.equal((await stopNotes(id)).length, 0)

  await runs(id, agent, ['failed'])
  await schedulePass()
  const stopped = await failing(id)
  assert.equal(stopped.repeat_run_at, null)
  assert.ok(stopped.repeat_stopped_at)
  const [note, ...more] = await stopNotes(id)
  assert.equal(more.length, 0)
  assert.equal(note!.actor_id, yuri.actorId)
  assert.match(note!.what, /stopped after 5 failed runs in a row/)

  // No sixth, and nothing said twice.
  const before = (await runsOn(id)).length
  await schedulePass()
  await schedulePass()
  assert.equal((await runsOn(id)).length, before)
  assert.equal((await stopNotes(id)).length, 1)

  // The task says why, and the inbox has the note.
  const read = (await send('GET', `/api/tasks/${id}`, yuriT)).body.task as { repeat_run_at: unknown; repeat_stopped_at: unknown }
  assert.equal(read.repeat_run_at, null)
  assert.ok(read.repeat_stopped_at)
  const inbox = (await send('GET', '/api/inbox', yuriT)).body.notifications as { object_id: string; kind: string }[]
  assert.ok(inbox.some((n) => n.object_id === id && n.kind === 'schedule_stopped'))

  // The agent and a tool cannot start it again; the person can, with the time it had.
  assert.notEqual((await send('PATCH', `/api/tasks/${id}`, agent.token, { repeat_at: at })).status, 200)
  assert.equal((await failing(id)).repeat_run_at, null)
  const again = await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: at })
  assert.equal(again.status, 200, JSON.stringify(again.body))
  const going = await failing(id)
  assert.ok(going.repeat_run_at)
  assert.equal(going.repeat_stopped_at, null)
  assert.equal(going.repeat_by, yuri.actorId)
  // What failed before it was set again is not counted.
  await schedulePass()
  assert.ok((await failing(id)).repeat_run_at)
  void boss
})

test('a run that ends well starts the count again, and a run its runner missed or left is neither', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent, { repeat_at: { time: '09:00', zone: 'UTC' } })
  await owner`update task set repeat_set_at = now() - interval '60 days' where id = ${id}`

  await runs(id, agent, ['failed', 'failed', 'failed', 'failed', 'done', 'failed', 'failed', 'failed', 'failed'])
  await schedulePass()
  assert.ok((await failing(id)).repeat_run_at, 'the good run broke the row')

  await runs(id, agent, ['missed', 'missed', 'runner_lost', 'missed', 'missed', 'missed'])
  await schedulePass()
  assert.ok((await failing(id)).repeat_run_at, 'a runner that was away is not a failure')
  assert.equal((await stopNotes(id)).length, 0)

  // And not a break either: the fifth failure is the fifth.
  await runs(id, agent, ['failed'])
  await schedulePass()
  assert.equal((await failing(id)).repeat_run_at, null)
  assert.equal((await stopNotes(id)).length, 1)
})

test('Run now waits at least fifteen minutes, or its wait, and a day on a paused schedule', () => {
  const now = new Date('2026-12-04T08:59:00Z')
  const next = new Date('2026-12-04T09:00:00Z')
  assert.equal(runNowUntil({ time: '09:00', zone: 'UTC' }, now, next).toISOString(), '2026-12-04T09:14:00.000Z')
  assert.equal(runNowUntil({ time: '09:00', zone: 'UTC', wait: 60 }, now, next).toISOString(), '2026-12-04T09:59:00.000Z')
  assert.equal(runNowUntil({ time: '09:00', zone: 'UTC' }, now, null).toISOString(), '2026-12-05T08:59:00.000Z')
  assert.equal(runNowUntil({ time: '09:00', zone: 'UTC' }, now, new Date('2026-12-05T09:00:00Z')).toISOString(), '2026-12-05T09:00:00.000Z')
})

test('a time is a session’s: a person’s token, GitHub or an import cannot set one', async () => {
  const { boss, project, yuri, yuriT, agent } = await setUp()
  const id = await givenTask(yuriT, project, agent)
  const token = await issueApiToken(yuri.actorId, boss.workspaceId, 'script')
  assert.equal((await send('PATCH', `/api/tasks/${id}`, token, { repeat_at: { time: '09:00', zone: 'UTC' } })).status, 403)
  // The row refuses a tool too.
  await assert.rejects(
    owner.begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${yuri.actorId}, true), set_config('app.via_tool', 'on', true)`
      await tx`update task set repeat_at = '{"time":"09:00","zone":"UTC"}'::jsonb where id = ${id}`
    }),
    /a person's to set/,
  )
})

/* `HH:MM` in UTC some minutes from now, and the moment it names, to its minute. */
const inMinutes = (n: number) => {
  const at = new Date(Math.floor((Date.now() + n * 60_000) / 60_000) * 60_000)
  return { time: at.toISOString().slice(11, 16), at }
}

test('saving a time wakes nobody, and the next run said is the one that runs — never one the gap after a wake would skip', async () => {
  await using _clock = await theClock()
  const { project, yuriT, agent } = await setUp()
  const daily = { repeat: { every: 'day' } }

  // A time a few minutes ahead: that is its next run, and saving it wakes nobody.
  const soon = inMinutes(5)
  const id = await givenTask(yuriT, project, agent, { ...daily, repeat_at: { time: soon.time, zone: 'UTC' } })
  assert.equal((await taskRow(id)).repeat_run_at?.getTime(), soon.at.getTime())
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 1, 'only the assignment: setting the time ran nothing')

  // Woken by its time, then taken off and set again for a few minutes on, as the tester did:
  // inside fifteen minutes of that wake it would be skipped, so the next run is tomorrow's.
  await due(id)
  await scheduleDue()
  assert.equal((await runsOn(id)).length, 2)
  assert.ok((await taskRow(id)).repeat_ran_at)
  assert.equal((await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: null })).status, 200)
  const again = inMinutes(5)
  const set = await send('PATCH', `/api/tasks/${id}`, yuriT, { repeat_at: { time: again.time, zone: 'UTC' } })
  assert.equal(set.status, 200, JSON.stringify(set.body))
  const row = await taskRow(id)
  assert.equal(row.repeat_run_at?.getTime(), again.at.getTime() + 86_400_000, 'tomorrow at that time, as the block says')
  assert.equal((set.body.task as { repeat_run_at: string }).repeat_run_at, row.repeat_run_at!.toISOString())

  // And Run now with the next run moments away: the one after it is said, and is the next.
  const other = await givenTask(yuriT, project, agent, { ...daily, repeat_at: { time: inMinutes(5).time, zone: 'UTC' } })
  const before = (await taskRow(other)).repeat_run_at!
  const ran = await send('POST', `/api/tasks/${other}/run`, yuriT)
  assert.equal(ran.status, 200, JSON.stringify(ran.body))
  const after = await taskRow(other)
  assert.equal(after.repeat_run_at?.getTime(), before.getTime() + 86_400_000)
  assert.equal(ran.body.next_run_at, after.repeat_run_at!.toISOString())
})

test('the project’s members say whether Tuff can start each agent: a runner’s or a webhook’s can, one through MCP alone comes for its work', async () => {
  const { project, yuriT, agent } = await setUp()
  const mcp = await send('POST', '/api/agents', yuriT, { name: 'Checker', project_ids: [project], reach: 'mcp' })
  assert.equal(mcp.status, 201, JSON.stringify(mcp.body))
  const hook = await send('POST', '/api/agents', yuriT, { name: 'Hooked', project_ids: [project], reach: 'webhook', url: HOOK })
  assert.equal(hook.status, 201, JSON.stringify(hook.body))
  const listed = await send('GET', `/api/projects/${project}/members`, yuriT)
  assert.equal(listed.status, 200)
  const said = new Map(
    (listed.body.members as { actor_id: string; wakeable?: boolean; agent?: boolean }[]).map((m) => [m.actor_id, m.wakeable]),
  )
  assert.equal(said.get(agent.id), true, 'by runner')
  assert.equal(said.get(hook.body.agent_id as string), true, 'by webhook')
  assert.equal(said.get(mcp.body.agent_id as string), false, 'through MCP alone')
  const people = (listed.body.members as { agent?: boolean; wakeable?: boolean }[]).filter((m) => !m.agent)
  assert.ok(people.length > 0 && people.every((m) => m.wakeable === undefined), 'a person carries none')
})
