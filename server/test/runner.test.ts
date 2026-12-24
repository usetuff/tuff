import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { CLAIMS_OPEN_MOST, RUNNER } from '../src/http/runner.js'
import { withActor as asActor } from '../src/db.js'
import { closeRealtime, subscribe } from '../src/realtime.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { addPerson, asWorker, bearerFor, closeDb, makeOwner, makeProject } from './helpers.js'

/*
 * The runner.
 *
 * Yuri connects an agent reached by runner. A wake that would have been a
 * webhook delivery is a run queued for it; its runner, with the agent's own
 * token and nothing else, says hello, takes the run, says its steps and how
 * it ended. Whoever can see the task reads its runs; whoever may give the
 * agent work stops one. Every refusal below is a door somebody could try.
 */

/* A claim waits a tenth of a second here, not twenty-five. */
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
const naming = (id: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { id, label: 'Runner' } },
        { type: 'text', text: ' look' },
      ],
    },
  ],
})
const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.1.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/Users/yuri/.local/bin/claude', outdated: false, others: ['/usr/local/bin/claude'] }],
  running: [],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }
type Run = { id: string; state: string; reason: string; can_stop?: boolean; stop_asked?: boolean; error_code?: string | null }
const runsOf = (agent: string) =>
  owner<{ id: string; state: string; reason: string; object_id: string; chain: number | null; error_code: string | null }[]>`
    select id, state, reason, object_id, chain, error_code from agent_run where agent_id = ${agent} order by queued_at, id`

async function setUp() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Site')
  const rights = ['task.create', 'channel.create', 'edit.any']
  const yuri = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], rights)
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], rights)
  const stranger = await addPerson(boss.ctx, boss.workspaceId, 'member', [], rights)
  await owner`update actor set name = 'Yuri' where id = ${yuri.actorId}`
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, boss.token, { may_connect_agents: true })).status, 200)
  const yuriT = (await startSession(yuri.actorId, boss.workspaceId, {}, null)).access_token
  const bobT = await bearerFor(bob.actorId, boss.workspaceId)
  const strangerT = await bearerFor(stranger.actorId, boss.workspaceId)
  const made = await send('POST', '/api/agents', yuriT, { name: 'Runner', project_ids: [project], reach: 'runner' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  return { boss, project, yuri, yuriT, bob, bobT, stranger, strangerT, agent }
}
const task = async (token: string, project: string, title: string, assignee_ids: string[] = []) => {
  const r = await send('POST', `/api/projects/${project}/tasks`, token, { title, assignee_ids })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return r.body.id as string
}

test('a wake of a runner agent is a run, not a delivery; its runner says hello, takes it, says its steps and finishes it', async () => {
  const { project, yuriT, bobT, agent } = await setUp()

  // Reached by runner, and never heard from yet.
  let listed = (await send('GET', '/api/agents', yuriT)).body.agents as { actor_id: string; reach: string; runner?: unknown }[]
  assert.equal(listed.find((a) => a.actor_id === agent.id)!.reach, 'runner')
  assert.equal(listed.find((a) => a.actor_id === agent.id)!.runner, null)

  // Hello: on air, with the CLI it found; where it lives only to whoever manages the agent.
  const hi = await send('POST', '/api/runner/hello', agent.token, HELLO)
  assert.equal(hi.status, 200, JSON.stringify(hi.body))
  assert.deepEqual(hi.body.stop, [])
  listed = (await send('GET', '/api/agents', yuriT)).body.agents as typeof listed
  const seen = listed.find((a) => a.actor_id === agent.id)!.runner as {
    on_air: boolean
    machine: string
    clis: { name: string; path?: string }[]
  }
  assert.equal(seen.on_air, true)
  assert.equal(seen.machine, 'MacBook-Pro')
  assert.equal(seen.clis[0]!.path, '/Users/yuri/.local/bin/claude')
  const toBob = ((await send('GET', '/api/agents', bobT)).body.agents as typeof listed).find((a) => a.actor_id === agent.id)!.runner as {
    clis: { path?: string }[]
  }
  assert.equal(toBob.clis[0]!.path, undefined)

  // Nothing queued: the long poll answers 204 when its wait is up.
  assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 204)

  // Given a task by its connector: a run, and no webhook delivery.
  const t = await task(yuriT, project, 'Fix the build', [agent.id])
  const [queued] = await runsOf(agent.id)
  assert.equal(queued!.state, 'queued')
  assert.equal(queued!.reason, 'assigned')
  assert.equal(queued!.chain, 0)
  const [d] = await owner<{ n: number }[]>`
    select count(*)::int as n from webhook_delivery d join webhook w on w.id = d.webhook_id where w.agent_id = ${agent.id}`
  assert.equal(d!.n, 0)

  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body))
  const run = claimed.body.run as Record<string, unknown>
  assert.equal(run.id, queued!.id)
  assert.equal(run.reason, 'assigned')
  assert.equal(run.object_type, 'task')
  assert.equal(run.object_id, t)
  assert.match(String(run.handle), /^[A-Z0-9]+-\d+$/)
  assert.equal(run.title, 'Fix the build')
  assert.equal(run.by_name, 'Yuri')
  assert.match(String(run.link), /^https?:\/\/[^/]+\/.+\/tasks\/\d+$/)
  assert.ok(String(run.link).endsWith(String(run.path)))
  assert.equal(run.session_id, null)
  const [taken] = await owner<{ state: string; machine: string; cli: string; cli_version: string }[]>`
    select state, machine, cli, cli_version from agent_run where id = ${queued!.id}`
  assert.deepEqual({ ...taken }, { state: 'running', machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' })

  // Steps: in order, a seq said again ignored, a title cut to 200 and a detail to 4 096.
  const long = 'x'.repeat(300)
  const said = await send('POST', `/api/runner/runs/${queued!.id}/steps`, agent.token, {
    steps: [
      { seq: 0, kind: 'thought', title: 'Reading the task' },
      { seq: 1, kind: 'tool', title: long, detail: 'y'.repeat(5000) },
    ],
  })
  assert.equal(said.status, 200, JSON.stringify(said.body))
  assert.deepEqual(said.body, { ok: true, stop: false })
  await send('POST', `/api/runner/runs/${queued!.id}/steps`, agent.token, {
    steps: [
      { seq: 1, kind: 'text', title: 'again' },
      { seq: 2, kind: 'text', title: 'Done' },
    ],
  })
  const read = await send('GET', `/api/runs/${queued!.id}`, yuriT)
  assert.equal(read.status, 200, JSON.stringify(read.body))
  const steps = read.body.steps as { seq: number; kind: string; title: string; detail: string | null }[]
  assert.deepEqual(
    steps.map((s) => [s.seq, s.kind]),
    [
      [0, 'thought'],
      [1, 'tool'],
      [2, 'text'],
    ],
  )
  assert.equal(steps[1]!.title.length, 200)
  assert.equal(steps[1]!.detail!.length, 4096)
  assert.equal((await send('GET', `/api/runs/${queued!.id}?after=1`, yuriT)).body.steps instanceof Array, true)
  assert.equal(((await send('GET', `/api/runs/${queued!.id}?after=1`, yuriT)).body.steps as unknown[]).length, 1)

  // Finished once, with its spend on the task as one line keyed by the run.
  const fin = {
    outcome: 'done',
    session_id: '0b7f0b5e-2a4c-4d1e-9a51-7a1c2d3e4f50',
    model: 'claude-opus-5-5',
    tokens: { input: 1000, output: 200, cache_read: 5000 },
    cost_usd: 0.12,
  }
  assert.equal((await send('POST', `/api/runner/runs/${queued!.id}/finish`, agent.token, fin)).status, 200)
  assert.equal((await send('POST', `/api/runner/runs/${queued!.id}/finish`, agent.token, fin)).status, 409)
  assert.equal(
    (await send('POST', `/api/runner/runs/${queued!.id}/steps`, agent.token, { steps: [{ seq: 3, kind: 'text', title: 'late' }] })).status,
    409,
  )
  /* Keyed by the run in a column of its own, with no session a client's
     report could land on — migration 402. */
  const spend = await owner<{ client: string; tokens: string; session: string | null; run_id: string; actor_id: string }[]>`
    select client, tokens::text, session, run_id, actor_id from task_spend where task_id = ${t} and deleted_at is null`
  assert.deepEqual(
    spend.map((s) => ({ ...s })),
    [{ client: 'Claude Code', tokens: '6200', session: null, run_id: queued!.id, actor_id: agent.id }],
  )

  // The task's read carries it, and its runs list it.
  const opened = await send('GET', `/api/tasks/${t}`, yuriT)
  const runs = opened.body.runs as (Run & { tokens: { input: number }; steps_count: number; step: { title: string } })[]
  assert.equal(runs.length, 1)
  assert.equal(runs[0]!.state, 'done')
  assert.equal(runs[0]!.tokens.input, 1000)
  assert.equal(runs[0]!.steps_count, 3)
  assert.equal(runs[0]!.step.title, 'Done')
  // Its session, to continue it in a terminal.
  assert.equal((runs[0] as unknown as { session_id: string | null }).session_id, fin.session_id)
  assert.equal(((await send('GET', `/api/tasks/${t}/runs`, yuriT)).body.runs as Run[]).length, 1)
  assert.equal(((await send('GET', `/api/agents/${agent.id}/runs`, yuriT)).body.runs as Run[]).length, 1)

  // The next comment continues the same session.
  assert.equal((await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })).status, 201)
  const next = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal((next.body.run as Record<string, unknown>).session_id, fin.session_id)
  assert.equal((next.body.run as Record<string, unknown>).reason, 'mentioned')
})

/*
 * On the way out the runner says goodbye — `POST /api/runner/bye`,
 * migration 347. The page read it on air for ninety seconds after a
 * runner was stopped, and its dot stayed green for five minutes.
 */
type Listed = { actor_id: string; runner?: { on_air: boolean; last_seen: string } | null }
const onAir = async (token: string, agent: string) =>
  ((await send('GET', '/api/agents', token)).body.agents as Listed[]).find((a) => a.actor_id === agent)!.runner?.on_air
const presence = async (token: string, agent: string) =>
  ((await send('GET', '/api/people', token)).body.people as { actor_id: string; presence: string }[]).find((p) => p.actor_id === agent)
    ?.presence
const seenAt = async (agent: string) => (await owner<{ seen_at: Date | null }[]>`select seen_at from actor where id = ${agent}`)[0]!.seen_at
async function eventually(what: string, ok: () => Promise<boolean>) {
  for (let i = 0; i < 50; i++) {
    if (await ok()) return
    await new Promise((r) => setTimeout(r, 20))
  }
  assert.fail(what)
}

test('a goodbye takes the runner off air and the agent away at once; a hello after it is on air again', async () => {
  const { project, yuriT, boss, agent } = await setUp()
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  assert.equal(await onAir(yuriT, agent.id), true)
  await eventually('its hello made it here', async () => (await presence(boss.token, agent.id)) === 'here')

  // Another runner agent's goodbye is its own: this one stays on air.
  const other = await send('POST', '/api/agents', yuriT, { name: 'Other runner', project_ids: [project], reach: 'runner' })
  assert.equal((await send('POST', '/api/runner/bye', other.body.token as string, {})).status, 200)
  assert.equal(await onAir(yuriT, agent.id), true)
  assert.equal(await presence(boss.token, agent.id), 'here')

  const bye = await send('POST', '/api/runner/bye', agent.token, {})
  assert.equal(bye.status, 200, JSON.stringify(bye.body))
  assert.deepEqual(bye.body, { ok: true })
  assert.equal(await onAir(yuriT, agent.id), false)
  assert.equal(await presence(boss.token, agent.id), 'away')
  const [row] = await owner<
    { left_at: Date | null; hello_at: Date }[]
  >`select left_at, hello_at from agent_runner where agent_id = ${agent.id}`
  assert.ok(row!.left_at && row!.left_at >= row!.hello_at)
  const listed = ((await send('GET', '/api/agents', yuriT)).body.agents as Listed[]).find((a) => a.actor_id === agent.id)!
  // Last seen when it said goodbye.
  assert.ok(Math.abs(new Date(listed.runner!.last_seen).getTime() - row!.left_at.getTime()) < 1)
  // The goodbye itself did not count as being here, a moment later either.
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(await presence(boss.token, agent.id), 'away')

  // Started again: on air, and here, at once.
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  assert.equal(await onAir(yuriT, agent.id), true)
  await eventually('a hello after the goodbye made it here again', async () => (await presence(boss.token, agent.id)) === 'here')
})

/*
 * A CLI that is there and will not start — Antigravity's
 * self-update cut off halfway — is said by the runner as broken, and read
 * back as such to everybody who reads the agent, so its page says it is
 * installed but does not start rather than how to install it. A hello
 * without the flag, an older runner's, says nothing of it.
 */
test('a CLI the runner says will not start is read back as broken; one that starts says nothing of it', async () => {
  const { yuriT, bobT, agent } = await setUp()
  const broken = { name: 'agy', version: null, path: '/Users/yuri/.local/bin/agy', outdated: true, broken: true, others: [] }
  const hi = await send('POST', '/api/runner/hello', agent.token, { ...HELLO, clis: [...HELLO.clis, broken] })
  assert.equal(hi.status, 200, JSON.stringify(hi.body))
  for (const token of [yuriT, bobT]) {
    const runner = ((await send('GET', '/api/agents', token)).body.agents as Listed[]).find((a) => a.actor_id === agent.id)!
      .runner as unknown as {
      clis: { name: string; version: string | null; outdated: boolean; broken?: boolean }[]
    }
    assert.deepEqual(
      runner.clis.map((c) => [c.name, c.version, c.outdated, c.broken]),
      [
        ['claude', '2.1.332', false, undefined],
        ['agy', null, true, true],
      ],
    )
  }
  // Not a string, not anything else: refused like any field of the hello.
  assert.equal((await send('POST', '/api/runner/hello', agent.token, { ...HELLO, clis: [{ ...broken, broken: 'yes' }] })).status, 400)
})

test('a goodbye stamps nothing: an agent never seen stays never seen', async () => {
  const { project, yuriT } = await setUp()
  const fresh = await send('POST', '/api/agents', yuriT, { name: 'Fresh runner', project_ids: [project], reach: 'runner' })
  const id = fresh.body.agent_id as string
  await owner`update actor set seen_at = null where id = ${id}`
  // Before any hello: nothing to take off air, and nothing written.
  assert.equal((await send('POST', '/api/runner/bye', fresh.body.token as string, {})).status, 200)
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(await seenAt(id), null)
  const [n] = await owner<{ n: number }[]>`select count(*)::int as n from agent_runner where agent_id = ${id}`
  assert.equal(n!.n, 0)
})

test('a second wake folds into the queued run; one while it runs waits behind it', async () => {
  const { project, yuriT, agent } = await setUp()
  const t = await task(yuriT, project, 'Deploy', [agent.id])
  await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })
  await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })
  assert.equal((await runsOf(agent.id)).length, 1, 'folded into the one queued')

  const first = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }
  await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })
  await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['running', 'queued'],
  )
  // Behind the running one: not taken until it ends.
  assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 204)
  // Another task's run is taken meanwhile.
  const other = await task(yuriT, project, 'Other', [agent.id])
  const meanwhile = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { object_id: string }
  assert.equal(meanwhile.object_id, other)
  await send('POST', `/api/runner/runs/${first.id}/finish`, agent.token, { outcome: 'done', session_id: 'sess-1' })
  const behind = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { object_id: string; session_id: string }
  assert.equal(behind.object_id, t)
  assert.equal(behind.session_id, 'sess-1')
  // Not a UUID: the runner's own is resumed with it, a screen is never handed it.
  const listed = (await send('GET', `/api/tasks/${t}/runs`, yuriT)).body.runs as { id: string; session_id: string | null }[]
  assert.equal(listed.find((r) => r.id === first.id)!.session_id, null)
})

test('two claims racing for one run: one takes it, the other is told there is nothing', async () => {
  const { project, yuriT, agent } = await setUp()
  await task(yuriT, project, 'Race', [agent.id])
  const [a, b] = await Promise.all([
    send('POST', '/api/runner/claim', agent.token, { ...CLAIM, machine: 'one' }),
    send('POST', '/api/runner/claim', agent.token, { ...CLAIM, machine: 'two' }),
  ])
  assert.deepEqual([a.status, b.status].sort(), [200, 204])
  const [r] = await runsOf(agent.id)
  assert.equal(r!.state, 'running')
  const [m] = await owner<{ machine: string }[]>`select machine from agent_run where id = ${r!.id}`
  assert.equal(m!.machine, a.status === 200 ? 'one' : 'two')
})

test('every runner endpoint refuses a person, a person’s token, a session and an agent reached another way', async () => {
  const { boss, project, yuri, yuriT, bobT, agent } = await setUp()
  const t = await task(yuriT, project, 'Guarded', [agent.id])
  const run = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  const personsToken = await issueApiToken(yuri.actorId, boss.workspaceId, 'cli', [], 30, null)
  const hook = await send('POST', '/api/agents', yuriT, { name: 'Hook', project_ids: [project], reach: 'webhook', url: HOOK })
  const mcp = await send('POST', '/api/agents', yuriT, { name: 'Mcp', project_ids: [project], reach: 'mcp' })
  const doors: [string, string, unknown][] = [
    ['POST', '/api/runner/hello', HELLO],
    ['POST', '/api/runner/claim', CLAIM],
    ['POST', `/api/runner/runs/${run}/steps`, { steps: [{ seq: 9, kind: 'text', title: 'forged' }] }],
    ['POST', `/api/runner/runs/${run}/finish`, { outcome: 'done' }],
    ['POST', '/api/runner/bye', {}],
  ]
  for (const [who, token] of [
    ['its connector’s session', yuriT],
    ['another person’s session', bobT],
    ['the owner’s session', boss.token],
    ['its connector’s own token', personsToken],
    ['an agent reached by webhook', hook.body.token as string],
    ['an agent reached through MCP', mcp.body.token as string],
  ] as const) {
    for (const [method, path, body] of doors) {
      const r = await send(method, path, token, body)
      assert.equal(r.status, 403, `${who} on ${path}: ${r.status} ${JSON.stringify(r.body)}`)
    }
  }
  // Nothing they sent arrived.
  const [s] = await owner<{ n: number }[]>`select count(*)::int as n from agent_run_step where run_id = ${run}`
  assert.equal(s!.n, 0)
  assert.equal((await runsOf(agent.id))[0]!.state, 'running')
  assert.equal(t.length > 0, true)

  // Another runner agent's token, forging this agent's run: not there.
  const other = await send('POST', '/api/agents', yuriT, { name: 'Other runner', project_ids: [project], reach: 'runner' })
  const otherT = other.body.token as string
  assert.equal((await send('POST', `/api/runner/runs/${run}/steps`, otherT, doors[2]![2])).status, 404)
  assert.equal((await send('POST', `/api/runner/runs/${run}/finish`, otherT, doors[3]![2])).status, 404)
  // Nor does its claim take this agent's runs.
  await task(yuriT, project, 'For the first', [agent.id])
  assert.equal((await send('POST', '/api/runner/claim', otherT, CLAIM)).status, 204)
  assert.equal((await runsOf(agent.id)).filter((r) => r.state === 'queued').length, 1)
  // A run id that is no run at all.
  assert.equal((await send('POST', '/api/runner/runs/not-a-run/finish', agent.token, { outcome: 'done' })).status, 404)
  assert.equal((await runsOf(agent.id))[0]!.state, 'running')
})

test('Stop: refused to somebody who may not give the agent work, the run untouched; its connector stops a queued run and a running one', async () => {
  const { project, yuriT, bobT, agent } = await setUp()
  const t = await task(yuriT, project, 'Stoppable', [agent.id])
  const [queued] = await runsOf(agent.id)

  // Bob is on the project and sees the run; the agent takes work only from Yuri.
  const seen = (await send('GET', `/api/tasks/${t}/runs`, bobT)).body.runs as Run[]
  assert.equal(seen[0]!.can_stop, false)
  const refused = await send('POST', `/api/runs/${queued!.id}/stop`, bobT)
  assert.equal(refused.status, 403, JSON.stringify(refused.body))
  const [still] = await owner<{ state: string; stopped_by: string | null; stop_asked_at: Date | null }[]>`
    select state, stopped_by, stop_asked_at from agent_run where id = ${queued!.id}`
  assert.deepEqual({ ...still }, { state: 'queued', stopped_by: null, stop_asked_at: null })
  // Nor through the database's own door.
  const yuriRow = (await runsOf(agent.id))[0]!
  assert.equal(yuriRow.state, 'queued')

  // Yuri stops it while queued: ended, said who, and the feed says it.
  assert.equal(((await send('GET', `/api/tasks/${t}/runs`, yuriT)).body.runs as Run[])[0]!.can_stop, true)
  const stopped = await send('POST', `/api/runs/${queued!.id}/stop`, yuriT)
  assert.deepEqual(stopped.body, { ok: true, state: 'stopped' })
  const [line] = await owner<{ action: string }[]>`
    select action from activity_event where object_id = ${t} and action = 'agent.run_stopped'`
  assert.equal(line!.action, 'agent.run_stopped')
  assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 204, 'nothing left to take')
  assert.equal((await send('POST', `/api/runs/${queued!.id}/stop`, yuriT)).status, 409)

  // A running one: marked, heard in the hello and in the next steps, finished as stopped by the runner.
  await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })
  const run = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  assert.equal((await send('POST', `/api/runs/${run}/stop`, bobT)).status, 403)
  assert.deepEqual((await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run] })).body.stop, [])
  assert.deepEqual((await send('POST', `/api/runs/${run}/stop`, yuriT)).body, { ok: true, state: 'running' })
  assert.deepEqual((await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run] })).body.stop, [run])
  assert.deepEqual(
    (await send('POST', `/api/runner/runs/${run}/steps`, agent.token, { steps: [{ seq: 0, kind: 'text', title: 'x' }] })).body,
    { ok: true, stop: true },
  )
  assert.equal((await send('POST', `/api/runner/runs/${run}/finish`, agent.token, { outcome: 'stopped' })).status, 200)
  const [ended] = await owner<{ state: string; stopped_by: string }[]>`select state, stopped_by from agent_run where id = ${run}`
  assert.equal(ended!.state, 'stopped')
})

test('a reader not on the project reads no runs, no steps and stops nothing: 404', async () => {
  const { project, yuriT, bobT, strangerT, agent } = await setUp()
  const t = await task(yuriT, project, 'Private', [agent.id])
  const [r] = await runsOf(agent.id)
  for (const [method, path] of [
    ['GET', `/api/tasks/${t}/runs`],
    ['GET', `/api/runs/${r!.id}`],
    ['POST', `/api/runs/${r!.id}/stop`],
  ] as const) {
    const got = await send(method, path, strangerT)
    assert.equal(got.status, 404, `${path}: ${got.status}`)
  }
  // The agent's page lists nothing it cannot see.
  const theirs = await send('GET', `/api/agents/${agent.id}/runs`, strangerT)
  if (theirs.status === 200) assert.equal((theirs.body.runs as Run[]).length, 0)
  else assert.equal(theirs.status, 403)
  // Somebody on the project reads it.
  assert.equal((await send('GET', `/api/runs/${r!.id}`, bobT)).status, 200)
  assert.equal((await runsOf(agent.id))[0]!.state, 'queued')
})

test('no run is queued for a wake the gates refuse: Only me, and the chain at three', async () => {
  const { project, yuriT, bobT, agent } = await setUp()
  const t = await task(yuriT, project, 'Gate')
  // Bob may not give it work: neither his assignment nor his mention reaches it.
  assert.equal((await send('PATCH', `/api/tasks/${t}`, bobT, { assignee_ids: [agent.id] })).status, 403)
  assert.equal((await send('POST', `/api/tasks/${t}/comments`, bobT, { body: naming(agent.id) })).status, 201)
  assert.equal((await runsOf(agent.id)).length, 0)

  // Two runner agents of the owner, waking each other on two tasks: the third hop is not queued.
  const boss = await makeOwner()
  const p = await makeProject(boss.ctx, boss.workspaceId, 'Loop')
  const a = await send('POST', '/api/agents', boss.token, { name: 'A', project_ids: [p], reach: 'runner' })
  const b = await send('POST', '/api/agents', boss.token, { name: 'B', project_ids: [p], reach: 'runner' })
  const [aId, aT, bId, bT] = [a.body.agent_id as string, a.body.token as string, b.body.agent_id as string, b.body.token as string]
  const x = await task(boss.token, p, 'X')
  const y = await task(boss.token, p, 'Y')
  for (let i = 0; i < 4; i++) {
    assert.equal((await send('POST', `/api/tasks/${y}/comments`, aT, { body: naming(bId) })).status, 201)
    assert.equal((await send('POST', `/api/tasks/${x}/comments`, bT, { body: naming(aId) })).status, 201)
    // Each runner takes and finishes what it was given, so nothing is folded out of sight.
    for (const tok of [aT, bT]) {
      const got = await send('POST', '/api/runner/claim', tok, CLAIM)
      if (got.status === 200) await send('POST', `/api/runner/runs/${(got.body.run as { id: string }).id}/finish`, tok, { outcome: 'done' })
    }
  }
  assert.deepEqual(
    (await runsOf(bId)).map((r) => r.chain),
    [1],
    'B woken once',
  )
  const toA = await runsOf(aId)
  assert.ok(toA.length >= 1 && toA.every((r) => r.chain === 2), JSON.stringify(toA))
})

test('the worker closes a run whose runner went quiet, and clears steps after thirty days; a reach changed ends what was waiting', async () => {
  const { project, yuriT, agent } = await setUp()
  await send('POST', '/api/runner/hello', agent.token, HELLO)
  const t = await task(yuriT, project, 'Lost', [agent.id])
  const run = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  await send('POST', `/api/runner/runs/${run}/steps`, agent.token, { steps: [{ seq: 0, kind: 'text', title: 'working' }] })

  // Heard from a minute ago: not lost.
  await asWorker((tx) => tx`select * from agent_runs_lost()`)
  assert.equal((await runsOf(agent.id))[0]!.state, 'running')
  // Nothing for six minutes: lost.
  await owner`update agent_runner set hello_at = now() - interval '6 minutes' where agent_id = ${agent.id}`
  await owner`update agent_run set started_at = now() - interval '6 minutes' where id = ${run}`
  await asWorker((tx) => tx`select * from agent_runs_lost()`)
  const [lost] = await runsOf(agent.id)
  assert.deepEqual([lost!.state, lost!.error_code], ['failed', 'runner_lost'])
  // Its runner, still at it, is told to stop in the next hello.
  assert.deepEqual((await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run] })).body.stop, [run])

  // Steps older than thirty days go; the run stays.
  await owner`update agent_run_step set at = now() - interval '31 days' where run_id = ${run}`
  await asWorker((tx) => tx`select agent_run_steps_clear()`)
  const [s] = await owner<{ n: number }[]>`select count(*)::int as n from agent_run_step where run_id = ${run}`
  assert.equal(s!.n, 0)
  assert.equal((await runsOf(agent.id)).length, 1)

  // Turned to MCP: what was queued is ended, and its token is no runner's any more.
  await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })
  assert.equal((await runsOf(agent.id)).at(-1)!.state, 'queued')
  assert.equal((await send('PUT', `/api/agents/${agent.id}/reach`, yuriT, { reach: 'mcp' })).status, 200)
  const last = (await runsOf(agent.id)).at(-1)!
  assert.deepEqual([last.state, last.error_code], ['failed', 'reach_changed'])
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 403)
  // And back: a runner again.
  assert.equal((await send('PUT', `/api/agents/${agent.id}/reach`, yuriT, { reach: 'runner' })).status, 200)
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
})

/* ------------------------------------------- the review's findings, held */

test('a runner agent gets at most twenty runs waiting and thirty queued an hour; past either nothing is queued', async () => {
  const { project, yuriT, agent } = await setUp()
  // Twenty waiting at once: the twenty-first wake queues nothing.
  for (let i = 0; i < 21; i++) await task(yuriT, project, `Waiting ${i}`, [agent.id])
  let runs = await runsOf(agent.id)
  assert.equal(runs.length, 20)
  assert.ok(runs.every((r) => r.state === 'queued'))

  // Ended, they wait no more, and still count for the hour: ten more, and the thirty-first is not queued.
  await owner`update agent_run set state = 'running' where agent_id = ${agent.id}`
  await owner`update agent_run set state = 'done' where agent_id = ${agent.id}`
  for (let i = 0; i < 11; i++) await task(yuriT, project, `This hour ${i}`, [agent.id])
  runs = await runsOf(agent.id)
  assert.equal(runs.length, 30)
  assert.equal(runs.filter((r) => r.state === 'queued').length, 10)

  // The hour is an hour: runs queued before it count no more.
  await owner`update agent_run set queued_at = now() - interval '2 hours' where agent_id = ${agent.id} and state = 'done'`
  await task(yuriT, project, 'Later', [agent.id])
  assert.equal((await runsOf(agent.id)).length, 31)
})

async function claimRaw(token: string) {
  const r = await app.request('/api/runner/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(CLAIM),
  })
  return { status: r.status, retry: r.headers.get('retry-after') }
}

test('an agent holds at most eight claims open: the ninth is 429 with Retry-After, and a claim ended frees its place', async () => {
  const { agent } = await setUp()
  const was = RUNNER.wait
  RUNNER.wait = 1500
  try {
    const all = await Promise.all(Array.from({ length: CLAIMS_OPEN_MOST + 2 }, () => claimRaw(agent.token)))
    assert.equal(all.filter((a) => a.status === 204).length, CLAIMS_OPEN_MOST, JSON.stringify(all))
    const refused = all.filter((a) => a.status === 429)
    assert.equal(refused.length, 2)
    assert.ok(
      refused.every((r) => Number(r.retry) >= 1),
      JSON.stringify(refused),
    )
  } finally {
    RUNNER.wait = was
  }
  assert.equal((await claimRaw(agent.token)).status, 204)
})

test('a step past 800 characters of title or 16 384 of detail is refused; one dated 1970 is dated when its run was taken', async () => {
  const { project, yuriT, agent } = await setUp()
  await task(yuriT, project, 'Big', [agent.id])
  const run = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  for (const step of [
    { seq: 0, kind: 'text', title: 'x'.repeat(801) },
    { seq: 0, kind: 'tool', title: 'Bash', detail: 'y'.repeat(16_385) },
  ]) {
    assert.equal((await send('POST', `/api/runner/runs/${run}/steps`, agent.token, { steps: [step] })).status, 400)
  }
  const count = async () => (await owner<{ n: number }[]>`select count(*)::int as n from agent_run_step where run_id = ${run}`)[0]!.n
  assert.equal(await count(), 0)
  // At the edge: taken, and cut to what is kept.
  const edge = await send('POST', `/api/runner/runs/${run}/steps`, agent.token, {
    steps: [{ seq: 0, kind: 'tool', title: 'x'.repeat(800), detail: 'y'.repeat(16_384) }],
  })
  assert.equal(edge.status, 200, JSON.stringify(edge.body))

  // Backdated to 1970: dated when the run was taken, so the clear-out does not take it at once; the future is now.
  await send('POST', `/api/runner/runs/${run}/steps`, agent.token, {
    steps: [
      { seq: 1, kind: 'text', title: 'old', at: '1970-01-01T00:00:00Z' },
      { seq: 2, kind: 'text', title: 'later', at: '2999-01-01T00:00:00Z' },
    ],
  })
  const [r] = await owner<{ started_at: Date }[]>`select started_at from agent_run where id = ${run}`
  const steps = await owner<{ seq: number; at: Date }[]>`select seq, at from agent_run_step where run_id = ${run} order by seq`
  assert.equal(steps[1]!.at.getTime(), r!.started_at.getTime())
  assert.ok(steps[2]!.at.getTime() <= Date.now() + 1000)
  await asWorker((tx) => tx`select agent_run_steps_clear()`)
  assert.equal(await count(), 3)
})

test('an agent stopped ends what was queued and running for it, and its runner is refused', async () => {
  const { project, yuriT, agent } = await setUp()
  await task(yuriT, project, 'One', [agent.id])
  const running = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  await task(yuriT, project, 'Two', [agent.id])
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['running', 'queued'],
  )

  // Its connector's account changed hands (migration 317): stopped.
  await owner`update agent set stopped_at = now() where actor_id = ${agent.id}`
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => [r.state, r.error_code]),
    [
      ['failed', 'disconnected'],
      ['failed', 'disconnected'],
    ],
  )
  // Its token, not revoked here, is no runner's.
  for (const [path, body] of [
    ['/api/runner/hello', HELLO],
    ['/api/runner/claim', CLAIM],
    [`/api/runner/runs/${running}/steps`, { steps: [{ seq: 0, kind: 'text', title: 'still here' }] }],
    [`/api/runner/runs/${running}/finish`, { outcome: 'done' }],
    ['/api/runner/bye', {}],
  ] as const) {
    const got = await send('POST', path, agent.token, body)
    assert.equal(got.status, 403, `${path}: ${got.status} ${JSON.stringify(got.body)}`)
  }
})

test('the agent writes only what the API writes: no other thing, no state backwards, its own times, nothing on a finished run', async () => {
  const { boss, project, yuriT, agent } = await setUp()
  await task(yuriT, project, 'Mine', [agent.id])
  const elsewhere = await task(yuriT, project, 'Elsewhere')
  const run = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  const asAgent = <T>(fn: Parameters<typeof asActor<T>>[2]) => asActor(agent.id, boss.workspaceId, fn)

  // Columns the API never writes are not the agent's to write.
  await assert.rejects(
    asAgent((tx) => tx`update agent_run set object_id = ${elsewhere} where id = ${run}`),
    /permission denied/,
  )
  await assert.rejects(
    asAgent((tx) => tx`update agent_run set project_id = null where id = ${run}`),
    /permission denied/,
  )
  await assert.rejects(
    asAgent((tx) => tx`update agent_run set stopped_by = ${agent.id} where id = ${run}`),
    /permission denied/,
  )
  // A state moves forward only.
  await assert.rejects(
    asAgent((tx) => tx`update agent_run set state = 'queued' where id = ${run}`),
    /cannot become/,
  )
  // Its times are the database's.
  await asAgent((tx) => tx`update agent_run set started_at = '1970-01-01T00:00:00Z' where id = ${run}`)
  const [r] = await owner<{ started_at: Date; state: string }[]>`select started_at, state from agent_run where id = ${run}`
  assert.ok(r!.started_at.getFullYear() > 2000)
  assert.equal(r!.state, 'running')

  // Finished, a run is no longer the agent's to change, nor its steps to trim.
  await send('POST', `/api/runner/runs/${run}/steps`, agent.token, { steps: [{ seq: 0, kind: 'text', title: 'did it' }] })
  assert.equal((await send('POST', `/api/runner/runs/${run}/finish`, agent.token, { outcome: 'done' })).status, 200)
  await assert.rejects(
    asAgent((tx) => tx`update agent_run set tokens_input = 1, state = 'running' where id = ${run}`),
    /finished run is not changed/,
  )
  await assert.rejects(
    asAgent((tx) => tx`update agent_run set tokens_input = 1 where id = ${run}`),
    /finished run is not changed/,
  )
  const trimmed = await asAgent((tx) => tx`delete from agent_run_step where run_id = ${run}`)
  assert.equal(trimmed.count, 0)
  const [after] = await owner<{ state: string; tokens_input: string | null }[]>`select state, tokens_input from agent_run where id = ${run}`
  assert.deepEqual({ ...after }, { state: 'done', tokens_input: null })
})

test('two runs on one resumed session each count once: the task’s spend adds them up', async () => {
  const { project, yuriT, agent } = await setUp()
  const t = await task(yuriT, project, 'Twice', [agent.id])
  const first = ((await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }).id
  const session = 'b2c1e6f0-3c4d-4e5f-8a9b-0c1d2e3f4a5b'
  const fin = { outcome: 'done', session_id: session, model: 'claude-opus-5-5' }
  const once = await send('POST', `/api/runner/runs/${first}/finish`, agent.token, {
    ...fin,
    tokens: { input: 100, output: 10 },
    cost_usd: 0.01,
  })
  assert.equal(once.status, 200)
  assert.equal((await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })).status, 201)
  const second = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string; session_id: string }
  assert.equal(second.session_id, session, 'the same session, resumed')
  const again = await send('POST', `/api/runner/runs/${second.id}/finish`, agent.token, {
    ...fin,
    tokens: { input: 50, output: 5 },
    cost_usd: 0.02,
  })
  assert.equal(again.status, 200)
  const spend = (await send('GET', `/api/tasks/${t}`, yuriT)).body.spend as { tokens: number; cost_usd: number }[]
  assert.equal(spend.length, 2)
  assert.equal(
    spend.reduce((n, s) => n + s.tokens, 0),
    165,
  )
  assert.equal(Math.round(spend.reduce((n, s) => n + s.cost_usd, 0) * 100), 3)
})

/*
 * The Mac app asks `GET /api/me` with a token before it keeps it as a
 * runner's: whose it
 * is, in which workspace, and whether it is a runner's — `agent.run` in its
 * `can`, and nowhere else. Read, so asking writes nothing: no hello.
 */
test('GET /api/me says agent.run for a runner agent’s own token and for nobody else’s, and writes nothing', async () => {
  const { boss, project, yuri, yuriT, agent } = await setUp()
  const me = await send('GET', '/api/me', agent.token)
  assert.equal(me.status, 200)
  assert.equal((me.body.actor as { id: string; name: string }).id, agent.id)
  assert.equal((me.body.actor as { name: string }).name, 'Runner')
  assert.equal(typeof (me.body.workspace as { name: string }).name, 'string')
  assert.equal(me.body.via_mcp, true)
  assert.ok((me.body.can as string[]).includes('agent.run'))
  const [p] = await owner<{ n: number }[]>`select count(*)::int as n from agent_runner where agent_id = ${agent.id}`
  assert.equal(p!.n, 0)
  // Whom it takes work from, for the Mac app's warning: a count, never who.
  assert.deepEqual(me.body.works_for, { takes_from: 'connector', people: 0 })
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [project], ['task.create'])
  assert.equal((await send('PATCH', `/api/agents/${agent.id}`, yuriT, { takes_work_from: 'people', people: [bob.actorId] })).status, 200)
  assert.deepEqual((await send('GET', '/api/me', agent.token)).body.works_for, { takes_from: 'people', people: 1 })
  assert.equal((await send('PATCH', `/api/agents/${agent.id}`, yuriT, { takes_work_from: 'project' })).status, 200)
  assert.deepEqual((await send('GET', '/api/me', agent.token)).body.works_for, { takes_from: 'project', people: 0 })

  const personsToken = await issueApiToken(yuri.actorId, boss.workspaceId, 'cli', [], 30, null)
  const mcp = await send('POST', '/api/agents', yuriT, { name: 'Mcp', project_ids: [project], reach: 'mcp' })
  for (const [who, token] of [
    ['its connector’s session', yuriT],
    ['its connector’s own token', personsToken],
    ['an agent reached through MCP', mcp.body.token as string],
  ] as const) {
    const r = await send('GET', '/api/me', token)
    assert.equal(r.status, 200, who)
    assert.equal((r.body.can as string[]).includes('agent.run'), false, who)
    assert.equal(r.body.works_for, undefined, who)
  }
  // Its reach changed, it is no runner's any more.
  assert.equal((await send('PUT', `/api/agents/${agent.id}/reach`, yuriT, { reach: 'mcp' })).status, 200)
  const after = await send('GET', '/api/me', agent.token)
  assert.equal((after.body.can as string[]).includes('agent.run'), false)
  assert.equal(after.body.works_for, undefined)
})

/*
 * In a room. Somebody wrote to a
 * runner agent and nothing said it had taken the message; the room reads
 * its open runs and hears them change on its own topic.
 */
const words = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
type RoomRun = Run & { object_type: string; thread_id?: string | null; message_id?: string | null; step?: { title: string } | null }

test('a run is counted as its thing is seen: a draft’s run for its author alone, a run on a room’s file for whoever is in the room (migration 452)', async () => {
  const { boss, project, yuri, yuriT, bob, agent } = await setUp()
  // A draft of the owner's, which Bob on the project does not see.
  const made = await send('POST', `/api/projects/${project}/posts`, boss.token, {
    title: 'Next quarter',
    body: words('Not yet.'),
    audience: 'author',
  })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const draft = made.body.id as string
  // A file in Yuri's direct room with the agent, which has no project: Bob is not in that room.
  const dm = await send('POST', '/api/conversations/direct', yuriT, { actor_ids: [agent.id] })
  assert.ok(dm.status === 200 || dm.status === 201, JSON.stringify(dm.body))
  const room = dm.body.id as string
  const roomFile = crypto.randomUUID()
  await owner`insert into file (id, workspace_id, project_id, conversation_id, author_id, name, storage_key, size_bytes)
              values (${roomFile}, ${boss.workspaceId}, null, ${room}, ${yuri.actorId}, 'log.txt', ${`k/${roomFile}`}, 10)`
  const runOn = async (type: 'post' | 'file', id: string, projectId: string | null) => {
    const run = crypto.randomUUID()
    await owner`insert into agent_run (id, workspace_id, agent_id, project_id, object_type, object_id, reason)
                values (${run}, ${boss.workspaceId}, ${agent.id}, ${projectId}, ${type}, ${id}, 'mentioned')`
    await owner`insert into agent_run_step (run_id, workspace_id, seq, kind, title)
                select ${run}, ${boss.workspaceId}, n, 'tool', 'Step ' || n from generate_series(0, 3) n`
    return run
  }
  const draftRun = await runOn('post', draft, project)
  const fileRun = await runOn('file', roomFile, null)
  const counted = async (who: string, run: string) =>
    (await asActor(who, boss.workspaceId, (tx) => tx<{ n: number | null }[]>`select agent_run_steps_count(${run}) as n`))[0]!.n
  const sees = async (who: string, run: string) =>
    (await asActor(who, boss.workspaceId, (tx) => tx<{ id: string }[]>`select id from agent_run where id = ${run}`)).length === 1

  // As `ar_read` has it: the count answers exactly where the run is read.
  assert.equal(await sees(boss.ctx.actorId, draftRun), true)
  assert.equal(await counted(boss.ctx.actorId, draftRun), 4)
  assert.equal(await sees(bob.actorId, draftRun), false)
  assert.equal(await counted(bob.actorId, draftRun), null, 'a draft’s run is not counted for a member who is not its author')
  assert.equal(await sees(yuri.actorId, fileRun), true)
  assert.equal(await counted(yuri.actorId, fileRun), 4, 'a run on a room’s file is counted for somebody in the room')
  assert.equal(await sees(bob.actorId, fileRun), false)
  assert.equal(await counted(bob.actorId, fileRun), null)
})

test('a room reads its runs: open ones by state, on the line that woke them, live on its topic; one who cannot open it, or from another workspace, gets 404', async () => {
  const { boss, project, yuri, yuriT, bob, bobT, strangerT, agent } = await setUp()
  const dm = await send('POST', '/api/conversations/direct', yuriT, { actor_ids: [agent.id] })
  assert.ok(dm.status === 200 || dm.status === 201, JSON.stringify(dm.body))
  const room = dm.body.id as string
  const said: Record<string, unknown>[] = []
  const off = await subscribe(`conversation:${room}`, (e) => {
    if (e.kind === 'agent.working') said.push(e.payload as Record<string, unknown>)
  })
  const settle = () => new Promise((r) => setTimeout(r, 300))
  const openIn = async (id: string, token: string) =>
    (await send('GET', `/api/conversations/${id}/runs?state=open`, token)).body.runs as RoomRun[]
  try {
    const msg = await send('POST', `/api/conversations/${room}/messages`, yuriT, { body: words('Look at the build?') })
    assert.equal(msg.status, 201, JSON.stringify(msg.body))
    const [queued] = await runsOf(agent.id)
    assert.equal(queued!.state, 'queued')
    assert.equal(queued!.object_id, room)

    // Queued: listed open, on the room's own line, with the message that woke it; its connector may stop it.
    let runs = await openIn(room, yuriT)
    assert.equal(runs.length, 1)
    assert.equal(runs[0]!.id, queued!.id)
    assert.equal(runs[0]!.object_type, 'conversation')
    assert.equal(runs[0]!.thread_id, null)
    assert.equal(runs[0]!.message_id, msg.body.id)
    assert.equal(runs[0]!.can_stop, true)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id && s.conversation_id === room && s.agent_id === agent.id),
      'queued is said on the room',
    )

    // Taken and a step said: heard on the room, listed running with its step.
    await send('POST', '/api/runner/hello', agent.token, HELLO)
    assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 200)
    said.length = 0
    const step = await send('POST', `/api/runner/runs/${queued!.id}/steps`, agent.token, {
      steps: [{ seq: 0, kind: 'thought', title: 'Reading the room' }],
    })
    assert.equal(step.status, 200)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id),
      'a step is said on the room',
    )
    runs = await openIn(room, yuriT)
    assert.equal(runs[0]!.state, 'running')
    assert.equal(runs[0]!.step?.title, 'Reading the room')
    /* Its steps counted once for the run, by a definer that answers only
       about a run the caller can see (migration 452): two more said, three
       counted; asked by somebody outside the conversation, nothing. */
    await send('POST', `/api/runner/runs/${queued!.id}/steps`, agent.token, {
      steps: [
        { seq: 1, kind: 'tool', title: 'Reading the log' },
        { seq: 2, kind: 'tool', title: 'Reading the diff' },
      ],
    })
    assert.equal(((await openIn(room, yuriT))[0] as RoomRun & { steps_count: number }).steps_count, 3)
    const counted = (who: string) =>
      asActor(who, boss.workspaceId, (tx) => tx<{ n: number | null }[]>`select agent_run_steps_count(${queued!.id}) as n`)
    assert.equal((await counted(yuri.actorId))[0]!.n, 3)
    assert.equal((await counted(bob.actorId))[0]!.n, null, 'a run the caller cannot see is not counted for them')

    // Finished: no longer open, still among the room's runs; the finish is said.
    said.length = 0
    assert.equal((await send('POST', `/api/runner/runs/${queued!.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id),
      'the finish is said on the room',
    )
    assert.deepEqual(await openIn(room, yuriT), [])
    const all = (await send('GET', `/api/conversations/${room}/runs`, yuriT)).body.runs as RoomRun[]
    assert.equal(all.length, 1)
    assert.equal(all[0]!.state, 'done')

    // Not theirs to open: on the project but not in the conversation, on no project, another workspace.
    const elsewhere = await makeOwner()
    for (const t of [bobT, strangerT, elsewhere.token]) {
      assert.equal((await send('GET', `/api/conversations/${room}/runs?state=open`, t)).status, 404)
      assert.equal((await send('GET', `/api/conversations/${room}/runs`, t)).status, 404)
    }
    // A state it does not know, and an id that is none.
    assert.equal((await send('GET', `/api/conversations/${room}/runs?state=done`, yuriT)).status, 400)
    assert.equal((await send('GET', '/api/conversations/nope/runs', yuriT)).status, 404)
  } finally {
    await off()
  }

  // In a project's channel, named in a thread: the run says the thread, to whoever can open the channel.
  const made = await send('POST', `/api/projects/${project}/conversations`, yuriT, { name: `runs-${Date.now()}` })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const channel = made.body.id as string
  const head = await send('POST', `/api/conversations/${channel}/messages`, bobT, { body: words('The deploy failed') })
  assert.equal(head.status, 201)
  const reply = await send('POST', `/api/conversations/${channel}/messages`, yuriT, { body: naming(agent.id), parent_id: head.body.id })
  assert.equal(reply.status, 201, JSON.stringify(reply.body))
  const inThread = await openIn(channel, bobT)
  assert.equal(inThread.length, 1)
  assert.equal(inThread[0]!.thread_id, head.body.id)
  assert.equal(inThread[0]!.message_id, reply.body.id)
  assert.equal((await send('GET', `/api/conversations/${channel}/runs?state=open`, strangerT)).status, 404)
})

test('a run’s steps are said on its room at most once a while, the last held back said when the time is up; its changes of state every time', async () => {
  const { yuriT, agent } = await setUp()
  const dm = await send('POST', '/api/conversations/direct', yuriT, { actor_ids: [agent.id] })
  const room = dm.body.id as string
  const said: string[] = []
  const off = await subscribe(`conversation:${room}`, (e) => {
    if (e.kind === 'agent.working') said.push((e.payload as { run_id: string }).run_id)
  })
  const settle = (ms = 300) => new Promise((r) => setTimeout(r, ms))
  const was = RUNNER.roomEvery
  let seq = 0
  const step = async (id: string) =>
    assert.equal(
      (await send('POST', `/api/runner/runs/${id}/steps`, agent.token, { steps: [{ seq: seq++, kind: 'thought', title: `Step ${seq}` }] }))
        .status,
      200,
    )
  try {
    assert.equal((await send('POST', `/api/conversations/${room}/messages`, yuriT, { body: words('Look?') })).status, 201)
    const [run] = await runsOf(agent.id)
    await send('POST', '/api/runner/hello', agent.token, HELLO)
    await settle()
    said.length = 0
    // Taken: a change of state, said.
    assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 200)
    await settle()
    assert.deepEqual(said, [run!.id], 'taken is said')

    // A minute between words: five steps in a row are one word.
    RUNNER.roomEvery = 60_000
    said.length = 0
    for (let i = 0; i < 5; i++) await step(run!.id)
    await settle()
    assert.deepEqual(said, [run!.id], 'the first step is said, the rest held back')

    // A stop asked is a change of state, said whatever the steps are held to.
    said.length = 0
    assert.equal((await send('POST', `/api/runs/${run!.id}/stop`, yuriT)).status, 200)
    await settle()
    assert.deepEqual(said, [run!.id], 'stop is said')

    // A shorter while: the step held back is said once it is up, and only once.
    RUNNER.roomEvery = 1000
    said.length = 0
    await step(run!.id)
    await step(run!.id)
    await step(run!.id)
    await settle(100)
    assert.deepEqual(said, [run!.id], 'one word at once')
    await settle(1400)
    assert.deepEqual(said, [run!.id, run!.id], 'and the last held back when the while is up')

    // Finished: said at once, and nothing held back is said after it.
    RUNNER.roomEvery = 60_000
    await step(run!.id)
    await step(run!.id)
    said.length = 0
    assert.equal((await send('POST', `/api/runner/runs/${run!.id}/finish`, agent.token, { outcome: 'stopped' })).status, 200)
    RUNNER.roomEvery = 200
    await settle(500)
    assert.deepEqual(said, [run!.id], 'the finish, and nothing after it')
  } finally {
    RUNNER.roomEvery = was
    await off()
  }
})

test('a run read with ?steps=0 is the run alone, its answer the same shape with no steps', async () => {
  const { project, yuriT, agent } = await setUp()
  await send('POST', '/api/runner/hello', agent.token, HELLO)
  await task(yuriT, project, 'Read me', [agent.id])
  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  const id = (claimed.body.run as { id: string }).id
  const steps = Array.from({ length: 3 }, (_, i) => ({ seq: i, kind: 'tool', title: `T${i}`, detail: 'x'.repeat(4000) }))
  assert.equal((await send('POST', `/api/runner/runs/${id}/steps`, agent.token, { steps })).status, 200)
  assert.equal(
    (await send('POST', `/api/runner/runs/${id}/finish`, agent.token, { outcome: 'failed', error_code: 'cli_exit' })).status,
    200,
  )

  const whole = await send('GET', `/api/runs/${id}`, yuriT)
  assert.equal(whole.status, 200)
  assert.equal((whole.body.steps as unknown[]).length, 3)
  const alone = await send('GET', `/api/runs/${id}?steps=0`, yuriT)
  assert.equal(alone.status, 200)
  assert.deepEqual(alone.body.steps, [])
  assert.deepEqual(alone.body.run, whole.body.run, 'the same run')
  assert.equal((alone.body.run as { state: string }).state, 'failed')
  assert.deepEqual(Object.keys(alone.body).sort(), ['run', 'steps'])
  // With them, said outright; anything else is refused.
  assert.equal(((await send('GET', `/api/runs/${id}?steps=1`, yuriT)).body.steps as unknown[]).length, 3)
  for (const v of ['2', 'no', '']) assert.equal((await send('GET', `/api/runs/${id}?steps=${v}`, yuriT)).status, 400, v)
})

type OpenRun = {
  run_id: string
  task_id: string
  agent_id: string
  agent_name: string
  state: string
  step_title: string | null
  started_at: string | null
}

test('a project reads its runs under way: queued, running with its step, gone when finished, each change said on its project; 404 for one not on it or from another workspace; found by their own index', async () => {
  const { boss, project, yuriT, bobT, strangerT, agent } = await setUp()
  const said: Record<string, unknown>[] = []
  const off = await subscribe(`project:${project}`, (e) => {
    if (e.kind === 'agent.run') said.push(e.payload as Record<string, unknown>)
  })
  const settle = () => new Promise((r) => setTimeout(r, 300))
  const going = async (token: string) => (await send('GET', `/api/projects/${project}/runs?state=open`, token)).body.runs as OpenRun[]
  try {
    // A task with nobody at it, and one given to the agent: one run, queued, said on the project.
    await task(yuriT, project, 'Nobody at it')
    const t = await task(yuriT, project, 'Board me', [agent.id])
    const [queued] = await runsOf(agent.id)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id && s.task_id === t && s.agent_id === agent.id),
      'queued is said on the project',
    )
    let runs = await going(bobT)
    assert.equal(runs.length, 1)
    assert.deepEqual(
      { ...runs[0]!, queued_at: undefined },
      {
        run_id: queued!.id,
        task_id: t,
        agent_id: agent.id,
        agent_name: 'Runner',
        state: 'queued',
        step_title: null,
        started_at: null,
        queued_at: undefined,
      },
    )

    // Taken and a step said: each heard on the project; listed running with the step.
    said.length = 0
    await send('POST', '/api/runner/hello', agent.token, HELLO)
    assert.equal((await send('POST', '/api/runner/claim', agent.token, CLAIM)).status, 200)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id),
      'taken is said on the project',
    )
    said.length = 0
    const steps = await send('POST', `/api/runner/runs/${queued!.id}/steps`, agent.token, {
      steps: [
        { seq: 0, kind: 'thought', title: 'Reading the task' },
        { seq: 1, kind: 'tool', title: 'Editing `src/auth.ts`' },
      ],
    })
    assert.equal(steps.status, 200)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id && s.task_id === t),
      'a step is said on the project',
    )
    runs = await going(yuriT)
    assert.equal(runs.length, 1)
    assert.equal(runs[0]!.state, 'running')
    assert.equal(runs[0]!.step_title, 'Editing `src/auth.ts`')
    assert.ok(runs[0]!.started_at)

    // Finished: said, and no longer under way.
    said.length = 0
    assert.equal((await send('POST', `/api/runner/runs/${queued!.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === queued!.id),
      'the finish is said on the project',
    )
    assert.deepEqual(await going(yuriT), [])

    // Stopped while queued: said too.
    const t2 = await task(yuriT, project, 'Stop me', [agent.id])
    const waiting = (await going(yuriT)).find((r) => r.task_id === t2)!
    said.length = 0
    assert.equal((await send('POST', `/api/runs/${waiting.run_id}/stop`, yuriT)).status, 200)
    await settle()
    assert.ok(
      said.some((s) => s.run_id === waiting.run_id),
      'Stop is said on the project',
    )
    assert.deepEqual(await going(yuriT), [])
  } finally {
    await off()
  }

  // Not theirs to see: not on the project, another workspace — 404, as the project would be.
  const elsewhere = await makeOwner()
  for (const tok of [strangerT, elsewhere.token]) {
    assert.equal((await send('GET', `/api/projects/${project}/runs?state=open`, tok)).status, 404)
  }
  // The owner, on no project, sees it as the project.
  assert.equal((await send('GET', `/api/projects/${project}/runs?state=open`, boss.token)).status, 200)
  // A state it does not know, none, a cursor that is not one, and an id that is none.
  assert.equal((await send('GET', `/api/projects/${project}/runs?state=done`, yuriT)).status, 400)
  assert.equal((await send('GET', `/api/projects/${project}/runs`, yuriT)).status, 400)
  assert.equal((await send('GET', `/api/projects/${project}/runs?state=open&cursor=nope`, yuriT)).status, 400)
  assert.equal((await send('GET', '/api/projects/nope/runs?state=open', yuriT)).status, 404)

  // The open runs are found by the index that holds only them.
  const [ix] = await owner<{ indexdef: string }[]>`
    select indexdef from pg_indexes where tablename = 'agent_run' and indexname = 'agent_run_going_in_project'`
  assert.match(ix!.indexdef, /\(project_id, queued_at DESC, id DESC\) WHERE/)
  const plan = await owner.begin(async (tx) => {
    await tx`set local enable_seqscan = off`
    const rows = await tx<{ 'QUERY PLAN': unknown }[]>`
      explain (format json)
      select r.id from agent_run r
      where r.project_id = ${project} and r.state in ('queued', 'running') and r.object_type = 'task'
      order by r.queued_at desc, r.id desc limit 100`
    return JSON.stringify(rows[0]!['QUERY PLAN'])
  })
  assert.match(plan, /agent_run_going_in_project/)
})

/*
 * A message while it works. A second
 * message in a room where the agent is already working is handed to the
 * run under way when its runner says the CLI takes one, rather than
 * queued behind it; the runner hears it in a hello and says it gave it to
 * the CLI. A run that ends before that sends it back to the queue.
 */
type Handed = { id: string; run_id: string; by_name: string; text: string; link: string | null }
type WithHanded = RoomRun & { handed?: { message_id: string; thread_id: string | null; taken: boolean } | null }
const handedOf = (run: string) =>
  owner<{ id: string; message_id: string; taken: boolean; fell_back: boolean; by_id: string; chain: number | null }[]>`
    select id, message_id, taken_at is not null as taken, fell_back_at is not null as fell_back, by_id, chain
    from agent_run_message where run_id = ${run} and mode = 'now' order by handed_at, id`

test('a message to an agent at work in the room reaches its run: no second run, the runner hears it and says it took it', async () => {
  const { yuri, yuriT, agent } = await setUp()
  const room = (await send('POST', '/api/conversations/direct', yuriT, { actor_ids: [agent.id] })).body.id as string
  const say = async (text: string) => {
    const m = await send('POST', `/api/conversations/${room}/messages`, yuriT, { body: words(text) })
    assert.equal(m.status, 201, JSON.stringify(m.body))
    return m.body.id as string
  }
  await say('Run the full check')
  await send('POST', '/api/runner/hello', agent.token, HELLO)
  const run = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }

  // Not said to listen yet: a message waits behind it, as before.
  await say('Before it listens')
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['running', 'queued'],
  )
  await owner`delete from agent_run where agent_id = ${agent.id} and state = 'queued'`

  // Its runner says the CLI takes messages: the next one is handed to the run, and no run is queued.
  const said = await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id] })
  assert.equal(said.status, 200, JSON.stringify(said.body))
  assert.deepEqual(said.body.messages, [])
  const asked = await say('Which model are you on?')
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['running'],
    'no second run',
  )
  const [h] = await handedOf(run.id)
  assert.equal(h!.message_id, asked)
  assert.equal(h!.by_id, yuri.actorId)
  assert.equal(h!.chain, 0)
  assert.equal(h!.taken, false)

  // The room says the run has it, on the room's own line.
  let open = (await send('GET', `/api/conversations/${room}/runs?state=open`, yuriT)).body.runs as WithHanded[]
  assert.equal(open.length, 1)
  assert.deepEqual(open[0]!.handed, { message_id: asked, thread_id: null, taken: false })

  // The runner hears it in the next hello: who, the words, where it opens.
  const heard = await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id] })
  const messages = heard.body.messages as Handed[]
  assert.equal(messages.length, 1)
  assert.equal(messages[0]!.id, h!.id)
  assert.equal(messages[0]!.run_id, run.id)
  assert.equal(messages[0]!.by_name, 'Yuri')
  assert.equal(messages[0]!.text, 'Which model are you on?')
  assert.ok(messages[0]!.link!.endsWith(`/chat/${room}/${asked}`), messages[0]!.link!)

  // Another agent's runner cannot say it took it.
  const boss = await makeOwner()
  const p = await makeProject(boss.ctx, boss.workspaceId, 'Other')
  const otherT = (await send('POST', '/api/agents', boss.token, { name: 'Other', project_ids: [p], reach: 'runner' })).body.token as string
  assert.equal((await send('POST', '/api/runner/hello', otherT, { ...HELLO, took: [h!.id] })).status, 200)
  assert.equal((await handedOf(run.id))[0]!.taken, false)

  // It says it gave it to the CLI: taken, no longer handed out, and the room says so.
  const took = await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id], took: [h!.id] })
  assert.deepEqual(took.body.messages, [])
  assert.equal((await handedOf(run.id))[0]!.taken, true)
  open = (await send('GET', `/api/conversations/${room}/runs?state=open`, yuriT)).body.runs as WithHanded[]
  assert.equal(open[0]!.handed!.taken, true)

  // Its answer in the room ends the line's hand-off.
  const reply = await send('POST', `/api/conversations/${room}/messages`, agent.token, { body: words('Opus.') })
  assert.equal(reply.status, 201, JSON.stringify(reply.body))
  open = (await send('GET', `/api/conversations/${room}/runs?state=open`, yuriT)).body.runs as WithHanded[]
  assert.equal(open[0]!.handed, null)

  // Finished: what it took stays taken, nothing goes back to the queue.
  assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['done'],
  )
  assert.equal((await handedOf(run.id))[0]!.fell_back, false)

  // A runner that stops listening hands nothing more: the next message is a run.
  await say('Again')
  const next = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }
  await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [next.id], listening: [next.id] })
  await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [next.id], listening: [] })
  await say('Not listening now')
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['done', 'running', 'queued'],
  )
  assert.equal((await handedOf(next.id)).length, 0)
})

test('a message handed to a run that ends before its CLI had it goes back to the queue; one the finish says it took does not', async () => {
  const { yuriT, agent } = await setUp()
  const room = (await send('POST', '/api/conversations/direct', yuriT, { actor_ids: [agent.id] })).body.id as string
  const say = (text: string) => send('POST', `/api/conversations/${room}/messages`, yuriT, { body: words(text) })
  await say('Start')
  const run = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }
  await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id] })
  await say('First')
  await say('Second')
  const handed = await handedOf(run.id)
  assert.equal(handed.length, 2)

  // The finish says the CLI took the first; the second it never had.
  const done = await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done', took: [handed[0]!.id] })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.deepEqual(
    (await handedOf(run.id)).map((h) => [h.taken, h.fell_back]),
    [
      [true, false],
      [false, true],
    ],
  )
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => [r.state, r.reason, r.object_id]),
    [
      ['done', 'mentioned', room],
      ['queued', 'mentioned', room],
    ],
    'nothing is lost: one run queued for what it never had',
  )

  // Stopped with one waiting: the same.
  const again = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }
  await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [again.id], listening: [again.id] })
  await say('Third')
  assert.equal((await handedOf(again.id)).length, 1)
  await send('POST', `/api/runner/runs/${again.id}/finish`, agent.token, { outcome: 'stopped' })
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['done', 'stopped', 'queued'],
  )

  // Ended by a reach changed, with one waiting: nothing is queued for a runner that is gone.
  const third = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string }
  await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [third.id], listening: [third.id] })
  await say('Fourth')
  assert.equal((await handedOf(third.id)).length, 1)
  assert.equal((await send('PUT', `/api/agents/${agent.id}/reach`, yuriT, { reach: 'mcp' })).status, 200)
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['done', 'stopped', 'failed'],
  )
})

test('a message is handed only in the run’s own room, and only from somebody the agent takes work from', async () => {
  const { project, yuriT, bobT, agent } = await setUp()
  const channel = (await send('POST', `/api/projects/${project}/conversations`, yuriT, { name: `work-${Date.now()}` })).body.id as string
  assert.equal((await send('POST', `/api/conversations/${channel}/messages`, yuriT, { body: naming(agent.id) })).status, 201)
  const run = (await send('POST', '/api/runner/claim', agent.token, CLAIM)).body.run as { id: string; object_id: string }
  assert.equal(run.object_id, channel)
  await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id] })

  // Bob may not give it work: his mention hands nothing and queues nothing.
  assert.equal((await send('POST', `/api/conversations/${channel}/messages`, bobT, { body: naming(agent.id) })).status, 201)
  assert.equal((await handedOf(run.id)).length, 0)
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => r.state),
    ['running'],
  )
  const told = await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id] })
  assert.deepEqual(told.body.messages, [])

  // A line in the channel that does not name it is not for it.
  assert.equal((await send('POST', `/api/conversations/${channel}/messages`, yuriT, { body: words('lunch?') })).status, 201)
  assert.equal((await handedOf(run.id)).length, 0)

  // Named in a thread of the same channel: handed, said on that thread.
  const head = await send('POST', `/api/conversations/${channel}/messages`, bobT, { body: words('The deploy failed') })
  const inThread = await send('POST', `/api/conversations/${channel}/messages`, yuriT, { body: naming(agent.id), parent_id: head.body.id })
  const [h] = await handedOf(run.id)
  assert.equal(h!.message_id, inThread.body.id)
  const open = (await send('GET', `/api/conversations/${channel}/runs?state=open`, yuriT)).body.runs as WithHanded[]
  assert.equal(open[0]!.handed!.thread_id, head.body.id)

  // Named in another room: a run of its own there, not this one's.
  const dm = (await send('POST', '/api/conversations/direct', yuriT, { actor_ids: [agent.id] })).body.id as string
  assert.equal((await send('POST', `/api/conversations/${dm}/messages`, yuriT, { body: words('Elsewhere') })).status, 201)
  assert.equal((await handedOf(run.id)).length, 1)
  assert.deepEqual(
    (await runsOf(agent.id)).map((r) => [r.state, r.object_id]),
    [
      ['running', channel],
      ['queued', dm],
    ],
  )

  // Stop pressed: nothing more is handed to it.
  assert.equal((await send('POST', `/api/runs/${run.id}/stop`, yuriT)).status, 200)
  assert.equal((await send('POST', `/api/conversations/${channel}/messages`, yuriT, { body: naming(agent.id) })).status, 201)
  assert.equal((await handedOf(run.id)).length, 1)
})

/* A direct conversation of Yuri's with the agent, its run taken and listening. */
async function listeningInDm(s: Awaited<ReturnType<typeof setUp>>) {
  const room = (await send('POST', '/api/conversations/direct', s.yuriT, { actor_ids: [s.agent.id] })).body.id as string
  const say = async (text: string) => {
    const m = await send('POST', `/api/conversations/${room}/messages`, s.yuriT, { body: words(text) })
    assert.equal(m.status, 201, JSON.stringify(m.body))
    return m.body.id as string
  }
  await say('Start')
  const run = (await send('POST', '/api/runner/claim', s.agent.token, CLAIM)).body.run as { id: string }
  await send('POST', '/api/runner/hello', s.agent.token, { ...HELLO, running: [run.id], listening: [run.id] })
  return { room, say, run }
}
const listens = async (run: string) =>
  (await owner<{ listening: boolean }[]>`select listening from agent_run where id = ${run}`)[0]!.listening

test('another runner on the same token neither turns this one’s run off nor says it took its messages; nor does another agent here', async () => {
  const s = await setUp()
  const { run, say } = await listeningInDm(s)
  // A second runner on the same token, running nothing: this one's run still listens.
  assert.equal((await send('POST', '/api/runner/hello', s.agent.token, { ...HELLO, running: [], listening: [] })).status, 200)
  assert.equal(await listens(run.id), true)
  await say('Handed')
  const [h] = await handedOf(run.id)
  assert.ok(h)
  // Another agent of the same workspace, reached by runner: says it took it, and nothing changes.
  const other = await send('POST', '/api/agents', s.yuriT, { name: 'Neighbour', project_ids: [s.project], reach: 'runner' })
  assert.equal(other.status, 201)
  const otherT = other.body.token as string
  assert.equal((await send('POST', '/api/runner/hello', otherT, { ...HELLO, took: [h!.id] })).status, 200)
  assert.equal((await handedOf(run.id))[0]!.taken, false)
  // Nor through its finish of a run of its own.
  const ownRoom = (await send('POST', '/api/conversations/direct', s.yuriT, { actor_ids: [other.body.agent_id as string] })).body
    .id as string
  await send('POST', `/api/conversations/${ownRoom}/messages`, s.yuriT, { body: words('Yours') })
  const ownRun = (await send('POST', '/api/runner/claim', otherT, CLAIM)).body.run as { id: string }
  assert.equal((await send('POST', `/api/runner/runs/${ownRun.id}/finish`, otherT, { outcome: 'done', took: [h!.id] })).status, 200)
  assert.equal((await handedOf(run.id))[0]!.taken, false)
  // The runner that runs it says it no longer listens: off.
  await send('POST', '/api/runner/hello', s.agent.token, { ...HELLO, running: [run.id], listening: [] })
  assert.equal(await listens(run.id), false)
})

test('at most twenty messages are handed to one run; the next waits behind it', async () => {
  const s = await setUp()
  const { run, say } = await listeningInDm(s)
  await Promise.all(Array.from({ length: 21 }, (_, i) => say(`Message ${i}`)))
  assert.equal((await handedOf(run.id)).length, 20)
  assert.deepEqual(
    (await runsOf(s.agent.id)).map((r) => r.state),
    ['running', 'queued'],
  )
})

test('a note that is not about the message being written queues a run as before: no message said, or one from another room or by somebody else', async () => {
  const s = await setUp()
  const { room, run } = await listeningInDm(s)
  const elsewhere = (await send('POST', '/api/conversations/direct', s.yuriT, { actor_ids: [s.bob.actorId] })).body.id as string
  const there = (await send('POST', `/api/conversations/${elsewhere}/messages`, s.yuriT, { body: words('Not here') })).body.id as string
  const reply = (await send('POST', `/api/conversations/${room}/messages`, s.agent.token, { body: words('Mine') })).body.id as string
  const [ws] = await owner<{ workspace_id: string }[]>`select workspace_id from conversation where id = ${room}`
  /* A mention note written by hand, as the application would, with what `app.said_message` says. */
  const note = (said: string | null) =>
    owner.begin(async (tx) => {
      await tx`select set_config('app.agent_chain', '0', true)`
      if (said) await tx`select set_config('app.said_message', ${said}, true)`
      await tx`
        insert into notification (id, workspace_id, actor_id, reason, object_type, object_id, by_id)
        values (gen_random_uuid(), ${ws!.workspace_id}, ${s.agent.id}, 'mentioned', 'conversation', ${room}, ${s.yuri.actorId})`
    })
  for (const said of [null, there, reply, 'not-a-uuid']) {
    await note(said)
    assert.equal((await handedOf(run.id)).length, 0, String(said))
    assert.deepEqual(
      (await runsOf(s.agent.id)).map((r) => r.state),
      ['running', 'queued'],
      String(said),
    )
    await owner`delete from agent_run where agent_id = ${s.agent.id} and state = 'queued'`
  }
})

test('an agent’s hand-off to an agent at work reaches it while the chain allows, and the third in a row reaches nothing', async () => {
  const boss = await makeOwner()
  const p = await makeProject(boss.ctx, boss.workspaceId, 'Relay')
  const made = async (name: string) => {
    const r = await send('POST', '/api/agents', boss.token, { name, project_ids: [p], reach: 'runner' })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return { id: r.body.agent_id as string, token: r.body.token as string }
  }
  const a = await made('Ada')
  const b = await made('Bea')
  const channel = (await send('POST', `/api/projects/${p}/conversations`, boss.token, { name: `relay-${Date.now()}` })).body.id as string
  const post = async (token: string, who: string) =>
    assert.equal((await send('POST', `/api/conversations/${channel}/messages`, token, { body: naming(who) })).status, 201)
  const takeAndListen = async (g: { token: string }) => {
    const r = (await send('POST', '/api/runner/claim', g.token, CLAIM)).body.run as { id: string }
    await send('POST', '/api/runner/hello', g.token, { ...HELLO, running: [r.id], listening: [r.id] })
    return r
  }
  await post(boss.token, a.id)
  const runA = await takeAndListen(a)
  await post(a.token, b.id)
  const runB = await takeAndListen(b)
  // Bea back to Ada: the second in a row, handed to Ada's run with its count.
  await post(b.token, a.id)
  const toA = await handedOf(runA.id)
  assert.equal(toA.length, 1)
  assert.equal(toA[0]!.chain, 2)
  // Ada to Bea again: the third, which the chain stops — no note, so nothing handed and nothing queued.
  await post(a.token, b.id)
  assert.equal((await handedOf(runB.id)).length, 0)
  assert.deepEqual(
    (await runsOf(b.id)).map((r) => r.state),
    ['running'],
  )
})

test('a message sent back to the queue is asked again: from somebody no longer in the workspace, nothing is queued', async () => {
  const s = await setUp()
  assert.equal((await send('PATCH', `/api/agents/${s.agent.id}`, s.yuriT, { takes_work_from: 'project' })).status, 200)
  const channel = (await send('POST', `/api/projects/${s.project}/conversations`, s.yuriT, { name: `back-${Date.now()}` })).body
    .id as string
  assert.equal((await send('POST', `/api/conversations/${channel}/messages`, s.yuriT, { body: naming(s.agent.id) })).status, 201)
  const run = (await send('POST', '/api/runner/claim', s.agent.token, CLAIM)).body.run as { id: string }
  await send('POST', '/api/runner/hello', s.agent.token, { ...HELLO, running: [run.id], listening: [run.id] })
  // Bob, whom it takes work from now, names it: handed.
  assert.equal((await send('POST', `/api/conversations/${channel}/messages`, s.bobT, { body: naming(s.agent.id) })).status, 201)
  assert.equal((await handedOf(run.id)).length, 1)
  // Bob is put out of the workspace, and the run ends before its CLI had his message.
  assert.equal((await send('DELETE', `/api/people/${s.bob.actorId}`, s.boss.token)).status, 200)
  assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, s.agent.token, { outcome: 'done' })).status, 200)
  assert.deepEqual(
    (await handedOf(run.id)).map((h) => [h.taken, h.fell_back]),
    [[false, true]],
  )
  assert.deepEqual(
    (await runsOf(s.agent.id)).map((r) => r.state),
    ['done'],
    'nothing queued for a message from somebody who is gone',
  )
})

test('a step says its tool, what it did and its file — a path kept only when relative and whole — read as the task; the run says it was unblocked', async () => {
  const { project, yuriT, bobT, strangerT, agent } = await setUp()
  const t = await task(yuriT, project, 'Open the run window', [agent.id])
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  assert.equal(claimed.status, 200)
  const id = (claimed.body.run as { id: string }).id

  const said = await send('POST', `/api/runner/runs/${id}/steps`, agent.token, {
    steps: [
      { seq: 1, kind: 'tool', title: 'Bash — Run the tests', tool: 'Bash', act: 'command' },
      { seq: 2, kind: 'tool', title: 'Edit', tool: 'Edit', act: 'edit', path: './src\\auth.ts' },
      { seq: 3, kind: 'tool', title: 'Read', tool: 'Read', act: 'read', path: '/Users/yuri/.ssh/config' },
      { seq: 4, kind: 'tool', title: 'Write', tool: 'Write', act: 'edit', path: 'src/../../etc/passwd' },
      { seq: 5, kind: 'tool', title: 'Write', tool: 'Write', act: 'edit', path: `src/${'a'.repeat(400)}.ts` },
      { seq: 6, kind: 'tool', title: 'Read', tool: 'Read', act: 'read', path: 'C:/Users/yuri/x.ts' },
      { seq: 7, kind: 'tool', title: 'Read', tool: 'Read', act: 'read', path: '~/notes.md' },
      { seq: 8, kind: 'text', title: 'Done.' },
    ],
  })
  assert.equal(said.status, 200, JSON.stringify(said.body))
  // Past what is kept by far: refused, as a long title is.
  const long = await send('POST', `/api/runner/runs/${id}/steps`, agent.token, {
    steps: [{ seq: 9, kind: 'tool', title: 'x', tool: 'T'.repeat(401) }],
  })
  assert.equal(long.status, 400)
  const odd = await send('POST', `/api/runner/runs/${id}/steps`, agent.token, {
    steps: [{ seq: 9, kind: 'tool', title: 'x', act: 'delete-everything' }],
  })
  assert.equal(odd.status, 400)

  // Whoever can see the task reads them; somebody off the project does not.
  const read = await send('GET', `/api/runs/${id}`, bobT)
  assert.equal(read.status, 200)
  const steps = read.body.steps as { seq: number; tool: string | null; act: string | null; path: string | null }[]
  assert.deepEqual(
    steps.map((s) => [s.seq, s.tool, s.act, s.path]),
    [
      [1, 'Bash', 'command', null],
      [2, 'Edit', 'edit', 'src/auth.ts'],
      [3, 'Read', 'read', null],
      [4, 'Write', 'edit', null],
      [5, 'Write', 'edit', null],
      [6, 'Read', 'read', null],
      [7, 'Read', 'read', null],
      [8, null, null, null],
    ],
  )
  assert.equal((await send('GET', `/api/runs/${id}`, strangerT)).status, 404)
  // The database holds the floor under the server's check.
  await assert.rejects(owner`update agent_run_step set path = '/etc/passwd' where run_id = ${id} and seq = 2`, /check/)
  // And the agent cannot say why its own run started.
  await assert.rejects(
    asActor(
      agent.id,
      (await owner<{ workspace_id: string }[]>`select workspace_id from agent_run where id = ${id}`)[0]!.workspace_id,
      (tx) => tx`update agent_run set why = 'passed' where id = ${id}`,
    ),
    /permission/,
  )
  assert.equal((await send('POST', `/api/runner/runs/${id}/finish`, agent.token, { outcome: 'done' })).status, 200)

  // Its last blocker finished: a run of its own, that says so.
  const blocker = await task(yuriT, project, 'Agree the copy')
  assert.ok((await send('POST', `/api/tasks/${t}/blocked-by`, yuriT, { task_id: blocker })).status < 300)
  assert.equal((await send('PATCH', `/api/tasks/${blocker}`, yuriT, { completed: true })).status, 200)
  const runs = (await send('GET', `/api/tasks/${t}/runs`, yuriT)).body.runs as { id: string; why: string | null; state: string }[]
  assert.equal(runs.length, 2, JSON.stringify(runs))
  assert.equal(runs[0]!.state, 'queued')
  assert.equal(runs[0]!.why, 'unblocked')
  assert.equal(runs[1]!.why, null)
})

test('a comment an agent writes during its run says which run; nobody else’s does, and not once the steps are cleared (migration 533)', async () => {
  const { project, yuriT, bobT, agent } = await setUp()
  await send('POST', '/api/runner/hello', agent.token, HELLO)
  const t = await task(yuriT, project, 'Fix the build', [agent.id])
  const other = await task(yuriT, project, 'Another')
  const say = async (token: string, on: string, more: Record<string, unknown> = {}) => {
    const r = await send('POST', `/api/tasks/${on}/comments`, token, { body: { type: 'doc', content: [] }, ...more })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  const runsSaid = async (token: string, on = t) =>
    new Map(
      ((await send('GET', `/api/tasks/${on}`, token)).body.comments as { id: string; run_id: string | null }[]).map((c) => [
        c.id,
        c.run_id,
      ]),
    )

  const before = await say(agent.token, t)
  const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  const run = (claimed.body.run as { id: string }).id
  await send('POST', `/api/runner/runs/${run}/steps`, agent.token, { steps: [{ seq: 1, kind: 'text', title: 'Looking' }] })
  /* What the request says of a run is nothing. */
  const during = await say(agent.token, t, { run_id: before })
  const asked = await say(agent.token, t, { choices: [{ label: 'Yes' }, { label: 'No' }] })
  const person = await say(bobT, t, { run_id: run })
  const elsewhere = await say(agent.token, other)
  assert.equal((await send('POST', `/api/runner/runs/${run}/finish`, agent.token, { outcome: 'done' })).status, 200)
  const after = await say(agent.token, t)

  const said = await runsSaid(bobT)
  assert.equal(said.get(before), null, 'no run was going')
  assert.equal(said.get(during), run)
  assert.equal(said.get(asked), run, 'a question too')
  assert.equal(said.get(person), null)
  assert.equal(said.get(after), null, 'the run had ended')
  assert.equal((await runsSaid(bobT, other)).get(elsewhere), null, 'the run is another task’s')
  /* And a task says whether an agent made it. */
  const theirs = await task(agent.token, project, 'Planned')
  const byAgent = async (id: string) => ((await send('GET', `/api/tasks/${id}`, bobT)).body.task as { author_agent: boolean }).author_agent
  assert.deepEqual([await byAgent(theirs), await byAgent(t)], [true, false])

  /* Written once: not even the owner of the row moves it. */
  await owner`update comment set run_id = null where id = ${during}`
  assert.equal((await runsSaid(bobT)).get(during), run)

  await owner`delete from agent_run_step where run_id = ${run}`
  assert.equal((await runsSaid(bobT)).get(during), null, 'nothing left to open')
})
