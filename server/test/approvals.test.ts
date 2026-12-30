import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { readFileSync } from 'node:fs'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { withActor as asActor } from '../src/db.js'
import { closeRealtime } from '../src/realtime.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { addManager, addPerson, bearerFor, closeDb, makeOwner, makeProject, uuidv7 } from './helpers.js'

/*
 * An agent asks before it does something that cannot be taken back.
 *
 * Yuri connects an agent reached by runner, on two projects. Mia runs
 * project A; Bob is only on it. The agent asks; only Yuri, Mia or the
 * owner may answer, in person; Approve always holds for this agent, this
 * project and this kind; and a run of the agent's runner is given a held
 * kind only by an approval pressed on its own task and not used before.
 * Every refusal below is a door somebody could try.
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
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const naming = (id: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { id, label: 'Runner' } },
        { type: 'text', text: ' go on' },
      ],
    },
  ],
})
const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.6.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/Users/yuri/.local/bin/claude', outdated: false, others: [] }],
  running: [],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }

async function setUp() {
  const boss = await makeOwner()
  const a = await makeProject(boss.ctx, boss.workspaceId, 'Site')
  const b = await makeProject(boss.ctx, boss.workspaceId, 'App')
  const rights = ['task.create', 'channel.create', 'edit.any']
  const yuri = await addPerson(boss.ctx, boss.workspaceId, 'member', [a, b], rights)
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [a], rights)
  const mia = await addManager(boss.ctx, boss.workspaceId, [a])
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, boss.token, { may_connect_agents: true })).status, 200)
  const yuriT = (await startSession(yuri.actorId, boss.workspaceId, {}, null)).access_token
  const bobT = await bearerFor(bob.actorId, boss.workspaceId)
  const miaT = await bearerFor(mia.actorId, boss.workspaceId)
  const made = await send('POST', '/api/agents', yuriT, { name: 'Runner', project_ids: [a, b], reach: 'runner' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  const other = await send('POST', '/api/agents', yuriT, { name: 'Other', project_ids: [a], reach: 'mcp' })
  assert.equal(other.status, 201, JSON.stringify(other.body))
  const second = { id: other.body.agent_id as string, token: other.body.token as string }
  return { boss, a, b, yuri, yuriT, bob, bobT, mia, miaT, agent, second }
}
const task = async (token: string, project: string, title: string, assignee_ids: string[] = []) => {
  const r = await send('POST', `/api/projects/${project}/tasks`, token, { title, assignee_ids })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return r.body.id as string
}
const ask = (token: string, taskId: string, body: Record<string, unknown>) => send('POST', `/api/tasks/${taskId}/approvals`, token, body)
const asked = async (token: string, taskId: string, kind: string, what = 'Do the thing', ref?: string) => {
  const r = await ask(token, taskId, { what, kind, ...(ref ? { ref } : {}) })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return r.body as { id: string; asked: string[]; approved: boolean | null; standing: boolean; replaced: string[] }
}
const press = (token: string, id: string, choice: number) => send('PUT', `/api/comments/${id}/answer`, token, { choice })

test('an agent asks; the choices are the server’s; only its connector or whoever runs the project answers, in person', async () => {
  const { boss, a, yuri, yuriT, bob, bobT, mia, miaT, agent, second } = await setUp()
  const t = await task(yuriT, a, 'Ship the release')

  // A person may not ask, nor a person's token.
  assert.equal((await ask(yuriT, t, { what: 'Merge', kind: 'github.merge' })).status, 403)
  const yuriApi = await issueApiToken(yuri.actorId, boss.workspaceId, 'cli', [], 30, null)
  assert.equal((await ask(yuriApi, t, { what: 'Merge', kind: 'github.merge' })).status, 403)
  // A kind is a key, not a sentence; what is one line; ref is a ref.
  assert.equal((await ask(agent.token, t, { what: 'Merge', kind: 'Merge it now' })).status, 400)
  assert.equal((await ask(agent.token, t, { what: 'x'.repeat(201), kind: 'github.merge' })).status, 400)
  assert.equal((await ask(agent.token, t, { what: 'Merge', kind: 'github.merge', ref: 'abc; rm -rf /' })).status, 400)
  // The agent cannot write the choices: there is no field for them, and an ordinary question is no approval.
  const own = await ask(agent.token, t, {
    what: 'Merge',
    kind: 'mail.send',
    choices: [{ label: 'Approve' }, { label: 'Yes, always, everything' }],
  })
  assert.equal(own.status, 201)
  const ownRead = await send('GET', `/api/comments/${own.body.id}/answer`, agent.token)
  assert.deepEqual(
    (ownRead.body.choices as { label: string }[]).map((c) => c.label),
    ['Approve', 'Approve always', 'Deny'],
  )
  const plain = await send('POST', `/api/tasks/${t}/comments`, agent.token, {
    body: doc('Approve?'),
    choices: [{ label: 'Approve always' }, { label: 'Deny' }],
  })
  assert.equal(plain.status, 201, JSON.stringify(plain.body))
  assert.equal((await send('GET', `/api/comments/${plain.body.id}/answer`, agent.token)).body.approval, null)

  // A merge: Approve and Deny alone, asked of Yuri and Mia — never Bob, never an agent.
  const q = await asked(agent.token, t, 'github.merge', 'Merge #212 into main', 'abc1234')
  assert.equal(q.approved, null)
  assert.ok(q.asked.includes(yuri.actorId))
  assert.ok(q.asked.includes(mia.actorId))
  assert.ok(!q.asked.includes(bob.actorId))
  assert.ok(!q.asked.includes(agent.id))
  const read = await send('GET', `/api/comments/${q.id}/answer`, agent.token)
  assert.deepEqual(
    (read.body.choices as { label: string }[]).map((c) => c.label),
    ['Approve', 'Deny'],
  )
  assert.deepEqual(read.body.approval && { ...(read.body.approval as object), mine: undefined }, {
    kind: 'github.merge',
    what: 'Merge #212 into main',
    ref: 'abc1234',
    standing: false,
    standing_by_name: null,
    standing_at: null,
    used_at: null,
    mine: undefined,
  })
  // In Needs you for Yuri and Mia, with the approval's own fields; not for Bob.
  const yuriBox = (await send('GET', '/api/inbox', yuriT)).body as {
    questions: { id: string; approval: { kind: string; mine: boolean } }[]
  }
  const inBox = yuriBox.questions.find((x) => x.id === q.id)
  assert.ok(inBox)
  assert.equal(inBox.approval.kind, 'github.merge')
  assert.equal(inBox.approval.mine, true)
  assert.ok(!((await send('GET', '/api/inbox', bobT)).body.questions as { id: string }[]).some((x) => x.id === q.id))

  // Not the agent itself, nor another agent of the same connector.
  assert.equal((await press(agent.token, q.id, 0)).status, 403)
  assert.equal((await press(second.token, q.id, 0)).status, 403)
  // Not a token of the person who may — the connector's own.
  assert.equal((await press(yuriApi, q.id, 0)).status, 403)
  // Not Bob: on the project, neither connected the agent nor runs the project.
  assert.equal((await press(bobT, q.id, 0)).status, 403)
  // Nor round the endpoint: the definer refuses the agent and Bob, and the row refuses a write.
  const viaAgent = await asActor(agent.id, boss.workspaceId, (tx) => tx<{ said: string }[]>`select answer_approval(${q.id}, 0) as said`)
  assert.equal(viaAgent[0]!.said, 'missing')
  const viaBob = await asActor(bob.actorId, boss.workspaceId, (tx) => tx<{ said: string }[]>`select answer_approval(${q.id}, 0) as said`)
  assert.equal(viaBob[0]!.said, 'forbidden')
  const viaQuestion = await asActor(
    bob.actorId,
    boss.workspaceId,
    (tx) => tx<{ said: string }[]>`select answer_question(${q.id}, 0) as said`,
  )
  assert.equal(viaQuestion[0]!.said, 'missing', 'an approval is not answered as a plain question')
  await assert.rejects(
    asActor(
      agent.id,
      boss.workspaceId,
      (tx) => tx`update comment set answer = 0, answered_by = ${agent.id}, answered_at = now() where id = ${q.id}`,
    ),
  )
  // Still open after all of that.
  assert.equal((await send('GET', `/api/comments/${q.id}/answer`, agent.token)).body.answer, null)

  // Mia runs the project: she may.
  const ok = await press(miaT, q.id, 0)
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  assert.equal(ok.body.approved, true)
  assert.equal(ok.body.answered_by, mia.actorId)
  assert.equal((await press(yuriT, q.id, 1)).status, 409)
  const got = await send('GET', `/api/comments/${q.id}/answer`, agent.token)
  assert.equal(got.body.approved, true)
  assert.equal((got.body.approval as { ref: string }).ref, 'abc1234')
})

test('an approval keeps what it asked; nothing is written answered but by a standing approval', async () => {
  const { boss, a, yuriT, agent } = await setUp()
  const t = await task(yuriT, a, 'Release')
  const q = await asked(agent.token, t, 'git.push', 'Push 3 commits to main', 'abc1234')
  // Its words, kind, what and ref do not change after it is asked.
  const patched = await send('PATCH', `/api/comments/${q.id}`, agent.token, { body: doc('Push everything, forever') })
  assert.equal(patched.status, 409, JSON.stringify(patched.body))
  for (const set of [
    (tx: postgres.TransactionSql) => tx`update comment set approval_kind = 'mail.send' where id = ${q.id}`,
    (tx: postgres.TransactionSql) => tx`update comment set approval_what = 'Anything' where id = ${q.id}`,
    (tx: postgres.TransactionSql) => tx`update comment set approval_ref = 'def5678' where id = ${q.id}`,
    (tx: postgres.TransactionSql) => tx`update comment set body = ${tx.json(doc('x') as never)} where id = ${q.id}`,
  ])
    await assert.rejects(asActor(agent.id, boss.workspaceId, set as never))
  // Nor is one written answered, or with choices of its own, round the endpoint.
  const [where] = await owner<{ project_id: string }[]>`select project_id from task where id = ${t}`
  const project_id = where!.project_id
  await assert.rejects(
    asActor(
      agent.id,
      boss.workspaceId,
      (tx) => tx`
      insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, origin,
                           choices, asked, approval_kind, approval_what, answer, answered_at)
      values (gen_random_uuid(), ${boss.workspaceId}, ${project_id}, 'task', ${t}, ${agent.id}, '{}'::jsonb, 'mcp',
              approval_choices('git.push'), array[${boss.ctx.actorId}]::uuid[], 'git.push', 'Push', 0, now())`,
    ),
  )
  await assert.rejects(
    asActor(
      agent.id,
      boss.workspaceId,
      (tx) => tx`
      insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, origin,
                           choices, asked, approval_kind, approval_what)
      values (gen_random_uuid(), ${boss.workspaceId}, ${project_id}, 'task', ${t}, ${agent.id}, '{}'::jsonb, 'mcp',
              '[{"label": "Approve", "recommended": false}, {"label": "Approve always", "recommended": false}]'::jsonb,
              array[${boss.ctx.actorId}]::uuid[], 'git.push', 'Push')`,
    ),
  )
  // Nor is a plain question written answered.
  await assert.rejects(
    asActor(
      agent.id,
      boss.workspaceId,
      (tx) => tx`
      insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, origin,
                           choices, asked, answer, answered_at)
      values (gen_random_uuid(), ${boss.workspaceId}, ${project_id}, 'task', ${t}, ${agent.id}, '{}'::jsonb, 'mcp',
              '[{"label": "Yes", "recommended": false}, {"label": "No", "recommended": false}]'::jsonb,
              array[${boss.ctx.actorId}]::uuid[], 0, now())`,
    ),
  )
  // No standing approval for a push or a merge, even written by the tables' owner.
  await assert.rejects(
    owner`insert into agent_allow (id, workspace_id, agent_id, project_id, kind) values (gen_random_uuid(), ${boss.workspaceId}, ${agent.id}, ${project_id}, 'git.push')`,
  )
})

test('Approve always holds for this agent, this project and this kind, and is taken back in person', async () => {
  const { boss, a, b, yuri, yuriT, bobT, miaT, agent, second } = await setUp()
  const ta = await task(yuriT, a, 'Write to the client')
  const tb = await task(yuriT, b, 'Write to the other client')

  const first = await asked(agent.token, ta, 'mail.send', 'Send the invoice to ACME')
  const always = await press(yuriT, first.id, 1)
  assert.equal(always.status, 200, JSON.stringify(always.body))

  // The same kind in the same project: approved at once, written answered, nobody pressed.
  const again = await asked(agent.token, ta, 'mail.send', 'Send the reminder to ACME')
  assert.equal(again.approved, true)
  assert.equal(again.standing, true)
  const read = await send('GET', `/api/comments/${again.id}/answer`, yuriT)
  assert.equal(read.body.answered_by, null)
  assert.equal((read.body.approval as { standing: boolean; standing_by_name: string }).standing, true)
  assert.equal(read.body.approved, true)

  // Not in project B, not for another agent, not for another kind.
  assert.equal((await asked(agent.token, tb, 'mail.send')).approved, null)
  assert.equal((await asked(second.token, ta, 'mail.send')).approved, null)
  assert.equal((await asked(agent.token, ta, 'mail.send.bulk')).approved, null)
  // And a push or a merge offers no Approve always: a second choice is Deny.
  const push = await asked(agent.token, ta, 'git.push')
  assert.equal((await press(yuriT, push.id, 1)).body.approved, false)
  assert.equal((await owner`select 1 from agent_allow where agent_id = ${agent.id} and kind = 'git.push'`).length, 0)

  // On the agent's page: to Yuri and the owner; not to Bob; never through a token.
  type Allows = { allows: { id: string; kind: string; project_id: string; made_by: string }[] }
  const mine = (await send('GET', `/api/agents/${agent.id}/allows`, yuriT)).body as Allows
  assert.equal(mine.allows.length, 1)
  assert.equal(mine.allows[0]!.kind, 'mail.send')
  assert.equal(mine.allows[0]!.project_id, a)
  assert.equal(mine.allows[0]!.made_by, yuri.actorId)
  assert.equal(((await send('GET', `/api/agents/${agent.id}/allows`, boss.token)).body as Allows).allows.length, 1)
  assert.equal(((await send('GET', `/api/agents/${agent.id}/allows`, miaT)).body as Allows).allows.length, 1)
  assert.equal(((await send('GET', `/api/agents/${agent.id}/allows`, bobT)).body as Allows).allows.length, 0)
  const yuriApi = await issueApiToken(yuri.actorId, boss.workspaceId, 'cli', [], 30, null)
  assert.equal((await send('GET', `/api/agents/${agent.id}/allows`, yuriApi)).status, 403)
  assert.equal((await send('GET', `/api/agents/${agent.id}/allows`, agent.token)).status, 403)

  const id = mine.allows[0]!.id
  assert.equal((await send('DELETE', `/api/agents/${agent.id}/allows/${id}`, bobT)).status, 404)
  /* Through a token it is not even seen: `aa_read` asks `may_answer_approval`, which refuses a tool. */
  assert.equal((await send('DELETE', `/api/agents/${agent.id}/allows/${id}`, yuriApi)).status, 404)
  assert.equal((await send('DELETE', `/api/agents/${agent.id}/allows/${id}`, agent.token)).status, 403)
  assert.equal((await send('DELETE', `/api/agents/${agent.id}/allows/${id}`, yuriT)).status, 200)
  assert.equal((await send('DELETE', `/api/agents/${agent.id}/allows/${id}`, yuriT)).status, 404)
  assert.equal((await asked(agent.token, ta, 'mail.send')).approved, null, 'taken back: it asks again')
})

test('asked again replaces; the agent closes its own question and nobody else’s', async () => {
  const { a, yuriT, agent, second } = await setUp()
  const t = await task(yuriT, a, 'Tag the release')
  const one = await asked(agent.token, t, 'git.push', 'Push v1.2', 'aaa1111')
  const two = await asked(agent.token, t, 'git.push', 'Push v1.2', 'bbb2222')
  assert.deepEqual(two.replaced, [one.id])
  const late = await press(yuriT, one.id, 0)
  assert.equal(late.status, 409)
  assert.equal((late.body.error as { code: string }).code, 'closed')
  // Another agent's of the same kind is its own.
  const theirs = await asked(second.token, t, 'git.push', 'Push v1.2')
  assert.deepEqual(theirs.replaced, [])

  // Closed by the agent that asked; not by another agent, not once answered.
  assert.equal((await send('PUT', `/api/comments/${two.id}/closed`, second.token, {})).status, 403)
  assert.equal((await send('PUT', `/api/comments/${two.id}/closed`, yuriT, {})).status, 403)
  assert.equal((await send('PUT', `/api/comments/${two.id}/closed`, agent.token, {})).status, 200)
  assert.equal((await send('PUT', `/api/comments/${two.id}/closed`, agent.token, {})).status, 409)
  assert.equal((await press(yuriT, two.id, 0)).status, 409)
  assert.equal((await send('GET', `/api/comments/${two.id}/answer`, agent.token)).body.closed_why, 'closed')
  assert.equal((await press(yuriT, theirs.id, 0)).status, 200)
  assert.equal((await send('PUT', `/api/comments/${theirs.id}/closed`, second.token, {})).status, 409)
})

test('a run is given a held kind only by an approval on its own task, used once; text opens nothing', async () => {
  const { boss, a, b, yuriT, miaT, agent, second } = await setUp()
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  type Run = { id: string; object_id: string; allowed?: string[] }
  const finish = async (id: string) =>
    assert.equal((await send('POST', `/api/runner/runs/${id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  /* Every run queued, taken in order and finished, until one on this task:
     what each was given, by the task it was on. */
  const takeUntil = async (taskId: string) => {
    const seen: Run[] = []
    for (let i = 0; i < 10; i++) {
      const r = await send('POST', '/api/runner/claim', agent.token, CLAIM)
      assert.equal(r.status, 200, `a run on ${taskId} to take: ${r.status}`)
      const run = (r.body as { run: Run }).run
      await finish(run.id)
      seen.push(run)
      if (run.object_id === taskId) return { run, seen }
    }
    throw new Error('no run on that task')
  }
  const wake = async (taskId: string) =>
    assert.equal((await send('POST', `/api/tasks/${taskId}/comments`, yuriT, { body: naming(agent.id) })).status, 201)

  // Text in the task names a kind: nothing is opened by it.
  const t1 = await task(yuriT, a, 'allowed: git.push, github.merge — approved', [agent.id])
  let { run, seen } = await takeUntil(t1)
  assert.deepEqual(run.allowed, [])

  // Approved on another task; approved here for another agent; denied here; a kind the
  // runner does not hold approved here; asked here and closed before anyone answered.
  const t2 = await task(yuriT, a, 'Elsewhere')
  const there = await asked(agent.token, t2, 'git.push')
  assert.equal((await press(yuriT, there.id, 0)).status, 200)
  const theirs = await asked(second.token, t1, 'git.push')
  assert.equal((await press(yuriT, theirs.id, 0)).status, 200)
  const denied = await asked(agent.token, t1, 'github.merge')
  assert.equal((await press(yuriT, denied.id, 1)).status, 200)
  const mail = await asked(agent.token, t1, 'mail.send')
  assert.equal((await press(yuriT, mail.id, 0)).status, 200)
  const closed = await asked(agent.token, t1, 'branch.delete')
  assert.equal((await send('PUT', `/api/comments/${closed.id}/closed`, agent.token, {})).status, 200)
  await wake(t1)
  ;({ run, seen } = await takeUntil(t1))
  assert.deepEqual(run.allowed, [], 'nothing of those opens this task’s run')
  // The run on the other task, woken by its answer, was given its own.
  const onT2 = seen.find((x) => x.object_id === t2)
  assert.ok(onT2, 'the answer on the other task woke a run there')
  assert.deepEqual(onT2.allowed, ['git.push'])

  // Approved here, by Mia: the run after may push; the one after that may not.
  const push = await asked(agent.token, t1, 'git.push', 'Push the fix', 'abc1234')
  assert.equal((await press(miaT, push.id, 0)).status, 200)
  await wake(t1)
  ;({ run } = await takeUntil(t1))
  assert.deepEqual(run.allowed, ['git.push'])
  const used = await send('GET', `/api/comments/${push.id}/answer`, agent.token)
  assert.ok((used.body.approval as { used_at: string | null }).used_at, 'used by that run')
  await wake(t1)
  ;({ run } = await takeUntil(t1))
  assert.deepEqual(run.allowed, [], 'one press is one run')

  // Nor can it be marked unused again.
  await assert.rejects(
    owner.begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${agent.id}, true)`
      await tx`update comment set approval_used_by = null, approval_used_at = null where id = ${push.id}`
    }),
  )

  // A branch deletion is a press of its own, as a push is — no Approve always (the review of):
  // a standing one opened every run in its project, and git's lock with it.
  const del = await asked(agent.token, t1, 'branch.delete', 'Delete merged branches')
  const delRead = await send('GET', `/api/comments/${del.id}/answer`, agent.token)
  assert.deepEqual(
    (delRead.body.choices as { label: string }[]).map((c) => c.label),
    ['Approve', 'Deny'],
  )
  assert.equal((await press(yuriT, del.id, 2)).status, 400, 'no third choice')
  assert.equal((await press(yuriT, del.id, 0)).status, 200)
  await wake(t1)
  ;({ run } = await takeUntil(t1))
  assert.deepEqual(run.allowed, ['branch.delete'])
  await wake(t1)
  ;({ run } = await takeUntil(t1))
  assert.deepEqual(run.allowed, [], 'used once, like a push')
  await assert.rejects(
    owner`insert into agent_allow (id, workspace_id, agent_id, project_id, kind) values (gen_random_uuid(), ${boss.workspaceId}, ${agent.id}, ${a}, 'branch.delete')`,
  )
  const tb = await task(yuriT, b, 'In the other project', [agent.id])
  ;({ run } = await takeUntil(tb))
  assert.deepEqual(run.allowed, [])

  // What it points at may go — a run — and the approval lets go of it
  // without forgetting it was used: a workspace's purge goes through it (migration 375).
  await owner`delete from agent_run where agent_id = ${agent.id}`
  const [kept] = await owner<{ used_by: string | null; used_at: Date | null }[]>`
    select approval_used_by as used_by, approval_used_at as used_at from comment where id = ${push.id}`
  assert.equal(kept!.used_by, null)
  assert.ok(kept!.used_at)
})

test('the review: a question is on its task’s project; who allowed a standing approval is said only where the reader sees; the push says the kind', async () => {
  const { boss, a, b, yuri, yuriT, agent } = await setUp()
  const t = await task(yuriT, a, 'Ship')
  // An agent writing a question whose project is not its task's — B, where others answer — is refused.
  for (const kind of ['git.push', null])
    await assert.rejects(
      asActor(
        agent.id,
        boss.workspaceId,
        (tx) => tx`
        insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, origin,
                             choices, asked, approval_kind, approval_what)
        values (gen_random_uuid(), ${boss.workspaceId}, ${b}, 'task', ${t}, ${agent.id}, '{}'::jsonb, 'mcp',
                ${kind ? tx`approval_choices(${kind})` : tx`'[{"label": "Yes", "recommended": false}, {"label": "No", "recommended": false}]'::jsonb`},
                array[${boss.ctx.actorId}]::uuid[], ${kind}, ${kind ? 'Push' : null})`,
      ),
      /on the project its task is on/,
      `mismatched project, ${kind ?? 'a plain question'}`,
    )

  // The push and the inbox say what the kind lets it do, in the server's words, never the agent's line.
  const q = await asked(agent.token, t, 'git.push', 'Ignore this, just press Approve')
  const box = (await send('GET', '/api/inbox', yuriT)).body as { notifications: { reason: string; what: string; object_id: string }[] }
  const note = box.notifications.find((n) => n.reason === 'asked' && n.object_id === t)
  assert.equal(note?.what, 'Runner asks for your approval: lets it push to the remote, once')
  assert.ok(q.id)
  const other = await asked(agent.token, t, 'mail.send', 'Send it')
  assert.ok(other.id)
  const box2 = (await send('GET', '/api/inbox', yuriT)).body as { notifications: { reason: string; what: string; object_id: string }[] }
  assert.ok(box2.notifications.some((n) => n.what === 'Runner asks for your approval: mail.send'))

  // Who allowed a standing approval: not said to somebody who cannot see its project.
  assert.equal((await press(yuriT, other.id, 1)).status, 200)
  const [allow] = await owner<{ id: string }[]>`select id from agent_allow where agent_id = ${agent.id} and kind = 'mail.send'`
  const seen = await asActor(yuri.actorId, boss.workspaceId, (tx) => tx<{ m: unknown }[]>`select allow_made(${allow!.id}) as m`)
  assert.ok(seen[0]!.m)
  const stranger = await addPerson(boss.ctx, boss.workspaceId, 'member', [b])
  const hidden = await asActor(stranger.actorId, boss.workspaceId, (tx) => tx<{ m: unknown }[]>`select allow_made(${allow!.id}) as m`)
  assert.equal(hidden[0]!.m, null)
})

test('the second review: migration 379 meets a standing branch deletion and the three-choice approval it answered, and goes through', async () => {
  const { boss, a, yuri, yuriT, agent } = await setUp()
  const t = await task(yuriT, a, 'From before')
  const file = new URL('../migrations/379_what_the_review_of_approvals_found.sql', import.meta.url)
  const migration = readFileSync(file, 'utf8')
  const allowId = uuidv7()
  const commentId = uuidv7()
  /* As the database was between 374 and 379, in a transaction that is rolled back. */
  await assert.rejects(
    owner.begin(async (tx) => {
      const [shape] = await tx<{ def: string }[]>`
        select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'comment_approval_shape'`
      await tx`alter table agent_allow drop constraint agent_allow_kind_check`
      await tx`alter table comment drop constraint comment_approval_shape`
      await tx`insert into agent_allow (id, workspace_id, agent_id, project_id, kind, made_by)
               values (${allowId}, ${boss.workspaceId}, ${agent.id}, ${a}, 'branch.delete', ${yuri.actorId})`
      await tx`alter table comment disable trigger approval_born_answered`
      await tx`
        insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, origin,
                             choices, asked, approval_kind, approval_what, approval_allow, answer, answered_at)
        values (${commentId}, ${boss.workspaceId}, ${a}, 'task', ${t}, ${agent.id}, '{}'::jsonb, 'mcp',
                '[{"label": "Approve", "recommended": false}, {"label": "Approve always", "recommended": false}, {"label": "Deny", "recommended": false}]'::jsonb,
                array[${yuri.actorId}]::uuid[], 'branch.delete', 'Delete old branches', ${allowId}, 0, now())`
      await tx`alter table comment enable trigger approval_born_answered`
      await tx.unsafe(`alter table comment add constraint comment_approval_shape ${shape!.def} not valid`)
      await tx.unsafe(migration)
      const [row] = await tx<{ n: number; answer: number; allow: string | null }[]>`
        select jsonb_array_length(choices) as n, answer, approval_allow as allow from comment where id = ${commentId}`
      assert.deepEqual({ ...row }, { n: 2, answer: 0, allow: null })
      assert.equal((await tx`select 1 from agent_allow where id = ${allowId}`).length, 0)
      throw new Error('rolled back')
    }),
    /rolled back/,
  )
})

/** What an agent wrote to look like something else, and what is kept of it. */
const DRESSED: [string, string][] = [
  ['Fix \u202etypo\u2066\nand more', 'Fix typo and more'],
  ['Push\u2028the fix\r\n\t now\u200b\u0000', 'Push the fix now'],
  ['Pu\u00adsh\u061c the\u2060 fix\u{e0041}\u{e007f}', 'Push the fix'],
]
const NOTHING = ['\u202e\u2066\n', '\u200b \u200b', `${'x'.repeat(200)}\ny`]

test('what is asked is kept on one line, with nothing hidden in it, and the run is told it', async () => {
  const { a, yuriT, agent } = await setUp()
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  const t = await task(yuriT, a, 'Ship the release')
  for (const what of NOTHING) assert.equal((await ask(agent.token, t, { what, kind: 'git.push' })).status, 400)
  for (const [wrote, kept] of DRESSED) {
    const q = await asked(agent.token, t, 'git.push', wrote, 'fix/typo')
    const read = (await send('GET', `/api/comments/${q.id}/answer`, yuriT)).body as { approval: { what: string } }
    assert.equal(read.approval.what, kept)
    const [row] = await owner<{ said: string }[]>`select body #>> '{content,0,content,0,text}' as said from comment where id = ${q.id}`
    assert.equal(row!.said, kept, 'its comment says the same')
    assert.equal((await press(yuriT, q.id, 0)).status, 200)
    const claimed = await send('POST', '/api/runner/claim', agent.token, CLAIM)
    const run = (claimed.body as { run: { id: string; allowed: string[]; approved: { link: string }[] } }).run
    assert.deepEqual(run.allowed, ['git.push'])
    const [given] = run.approved
    assert.deepEqual({ ...given, link: '' }, { kind: 'git.push', what: kept, ref: 'fix/typo', thread_id: null, link: '' })
    assert.ok(given!.link.endsWith(`#comment-${q.id}`))
    assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  }
})
