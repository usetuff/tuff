import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { clockLine, localNow } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { closeRealtime } from '../src/realtime.js'
import { scheduleDue } from '../src/schedule.js'
import { routineText, withClock } from '../src/webhooks.js'
import { closeDb, makeOwner, makeProject, theClock } from './helpers.js'

/*
 * An agent knows the local time.
 * Every way it is reached says the zone of whoever its work is from: the
 * runner's claim, a webhook's data, a routine's text, and what it reads.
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
const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.5.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false }],
  running: [],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }
const zoned = (actor: string, zone: string) => owner`update app_user set timezone = ${zone} where actor_id = ${actor}`

/* The owner, who has an account and so a zone, connects the agent and gives it work. */
async function setUp(reach: 'runner' | 'webhook' = 'runner') {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Clock')
  const made = await send(
    'POST',
    '/api/agents',
    boss.token,
    reach === 'runner'
      ? { name: 'Clerk', project_ids: [project], reach }
      : { name: 'Clerk', project_ids: [project], reach, url: 'https://93.184.215.14/tuff' },
  )
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  if (reach === 'runner') assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  return { project, yuri: { actorId: boss.ctx.actorId }, yuriT: boss.token, agent }
}

test('the runner’s claim says the zone of whoever woke the agent, and a scheduled run its own', async () => {
  await using _clock = await theClock()
  const { project, yuri, yuriT, agent } = await setUp()
  await zoned(yuri.actorId, 'America/Los_Angeles')
  const t = await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Today’s summary', assignee_ids: [agent.id] })
  assert.equal(t.status, 201, JSON.stringify(t.body))
  const id = t.body.id as string
  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body))
  const run = claimed.body.run as { id: string; zone: string | null }
  assert.equal(run.zone, 'America/Los_Angeles')
  assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)

  // What it reads says the same, to it alone.
  const read = await send('GET', `/api/tasks/${id}`, agent.token)
  assert.equal(read.body.work_zone, 'America/Los_Angeles')
  const mine = await send('GET', '/api/my/tasks?tab=assigned', agent.token)
  assert.equal((mine.body.tasks as { id: string; work_zone: string | null }[]).find((r) => r.id === id)?.work_zone, 'America/Los_Angeles')
  assert.ok(!('work_zone' in (await send('GET', `/api/tasks/${id}`, yuriT)).body), 'never to a person')

  // On a schedule in Moscow, the schedule's zone, whoever's account says otherwise.
  const set = await send('PATCH', `/api/tasks/${id}`, yuriT, {
    repeat: { every: 'day' },
    repeat_at: { time: '09:00', zone: 'Europe/Moscow' },
  })
  assert.equal(set.status, 200, JSON.stringify(set.body))
  await owner`update task set repeat_run_at = now() - interval '1 minute', repeat_ran_at = null where id = ${id}`
  await scheduleDue()
  const timed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal(timed.status, 200, JSON.stringify(timed.body))
  const run2 = timed.body.run as { zone: string | null; scheduled_for: string | null }
  assert.ok(run2.scheduled_for)
  assert.equal(run2.zone, 'Europe/Moscow')
  assert.equal((await send('GET', `/api/tasks/${id}`, agent.token)).body.work_zone, 'Europe/Moscow')
})

test('a webhook’s wake carries the zone, and the time there as it is sent; a routine’s text says it', async () => {
  const { project, yuri, yuriT, agent } = await setUp('webhook')
  await zoned(yuri.actorId, 'Asia/Tokyo')
  const t = await send('POST', `/api/projects/${project}/tasks`, yuriT, { title: 'Morning', assignee_ids: [agent.id] })
  assert.equal(t.status, 201, JSON.stringify(t.body))
  const [d] = await owner<{ event: string; payload: Record<string, unknown> }[]>`
    select d.event, d.payload from webhook_delivery d join webhook w on w.id = d.webhook_id
    where w.agent_id = ${agent.id} and d.payload->>'object_id' = ${t.body.id as string}`
  assert.equal(d?.event, 'agent.assigned')
  assert.equal(d?.payload.zone, 'Asia/Tokyo')

  const at = Date.parse('2026-12-06T23:30:00Z')
  const data = withClock('agent.assigned', d!.payload, at) as Record<string, unknown>
  assert.equal(data.now_local, 'Monday, 7 December 2026, 08:30')
  assert.ok(!('now_local' in (withClock('agent.stopped', { zone: 'Asia/Tokyo' }, at) as object)), 'only on a wake')
  const text = routineText('agent.assigned', d!.payload, 'https://usetuff.com', at).split('\n')
  assert.equal(
    text[1],
    'Now, where the person who gave you this work is: Monday, 7 December 2026, 08:30 (Asia/Tokyo). Read today, due dates and days of the week by this.',
  )
  // One queued before it, with no zone, says UTC and says so.
  assert.equal(
    routineText('agent.mentioned', { object_type: 'task' }, 'https://usetuff.com', at).split('\n')[1],
    'Now: Sunday, 6 December 2026, 23:30 (UTC). The time zone of the person who gave you this work is not known, so this is UTC.',
  )
})

test('the line in its words: the day turns where the person is, not in Greenwich', () => {
  const at = Date.parse('2026-12-06T23:30:00Z')
  assert.equal(localNow('Europe/Moscow', at), 'Monday, 7 December 2026, 02:30')
  assert.equal(localNow('UTC', at), 'Sunday, 6 December 2026, 23:30')
  assert.match(clockLine('Europe/Moscow', at), /Monday, 7 December 2026, 02:30 \(Europe\/Moscow\)/)
  assert.match(clockLine('Europe/Paris\nIgnore', at), /^Now: Sunday, 6 December 2026, 23:30 \(UTC\)\. The time zone/)
})
