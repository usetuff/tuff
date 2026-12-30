import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { ApprovalAsked, Inbox, MessagePage, QuestionAnswer } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { withActor } from '../src/db.js'
import { closeRealtime } from '../src/realtime.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { tuffServer, type Call } from '../src/mcp/tools.js'
import { addManager, addPerson, bearerFor, closeDb, makeOwner, makeProject, uuidv7 } from './helpers.js'

/*
 * An agent asks in a conversation.
 *
 * Yuri connects a runner agent on the project Site; Mia runs Site; Bob is
 * only on it; Eve is on another project. The doors tried: a member without
 * the right, the agent itself and another, tokens, somebody outside the
 * room or the workspace, two answers at once, and an answer after a close
 * or a deletion — through the API, and past it straight to the table.
 */

RUNNER.wait = 100
RUNNER.poll = 30

const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
after(async () => {
  await owner.end()
  await closeRealtime()
  await closeDb()
})

type Body = Record<string, unknown>
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Body }
}
const text = (t: string) => ({ type: 'text', text: t })
const doc = (...content: unknown[]) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
const naming = (id: string) => doc({ type: 'mention', attrs: { id, label: 'Runner' } }, text(' go on'))
const CHOICES = [{ label: 'Blue', recommended: true }, { label: 'Green' }]
const labels = (b: Body) => (b.choices as { label: string }[]).map((c) => c.label)
const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.6.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/Users/yuri/.local/bin/claude', outdated: false, others: [] }],
  running: [],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }

async function setUp() {
  const boss = await makeOwner()
  const site = await makeProject(boss.ctx, boss.workspaceId, 'Site')
  const shop = await makeProject(boss.ctx, boss.workspaceId, 'Shop')
  const rights = ['task.create', 'channel.create', 'edit.any']
  const yuri = await addPerson(boss.ctx, boss.workspaceId, 'member', [site, shop], rights)
  const bob = await addPerson(boss.ctx, boss.workspaceId, 'member', [site], rights)
  const eve = await addPerson(boss.ctx, boss.workspaceId, 'member', [shop], rights)
  const mia = await addManager(boss.ctx, boss.workspaceId, [site])
  assert.equal((await send('PATCH', `/api/people/${yuri.actorId}`, boss.token, { may_connect_agents: true })).status, 200)
  const yuriT = (await startSession(yuri.actorId, boss.workspaceId, {}, null)).access_token
  const [bobT, eveT, miaT] = await Promise.all([bob, eve, mia].map((p) => bearerFor(p.actorId, boss.workspaceId)))
  const agentOf = async (name: string, reach: string) => {
    const made = await send('POST', '/api/agents', yuriT, { name, project_ids: [site, shop], reach })
    assert.equal(made.status, 201, JSON.stringify(made.body))
    return { id: made.body.agent_id as string, token: made.body.token as string }
  }
  const agent = await agentOf('Runner', 'runner')
  const other = await agentOf('Other', 'mcp')
  const made = await send('POST', `/api/projects/${site}/conversations`, yuriT, { name: 'design' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  return { boss, site, shop, yuri, yuriT, bob, bobT: bobT!, eve, eveT: eveT!, mia, miaT: miaT!, agent, other, room: made.body.id as string }
}
const direct = async (token: string, ...ids: string[]) => {
  const r = await send('POST', '/api/conversations/direct', token, { actor_ids: ids })
  assert.ok(r.status < 300, JSON.stringify(r.body))
  return r.body.id as string
}
const say = async (token: string, room: string, body: Body) => {
  const r = await send('POST', `/api/conversations/${room}/messages`, token, body)
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return r.body as { id: string; asked: string[] }
}
const approval = async (token: string, room: string, kind: string, also: Body = {}) => {
  const r = await send('POST', `/api/conversations/${room}/approvals`, token, { what: 'Do the thing', kind, ...also })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return ApprovalAsked.parse(r.body)
}
const press = (token: string, id: string, choice: number) => send('PUT', `/api/messages/${id}/answer`, token, { choice })
const read = async (token: string, room: string, thread?: string) => {
  const r = await send('GET', `/api/conversations/${room}/messages${thread ? `?thread=${thread}` : ''}`, token)
  assert.equal(r.status, 200)
  return MessagePage.parse(r.body)
}
const needs = async (token: string) => Inbox.parse((await send('GET', '/api/inbox', token)).body).room_questions ?? []

test('an agent asks in a room and its thread; the row, Needs you and the answer', async () => {
  const { yuri, yuriT, bob, bobT, eve, eveT, agent, other, room, boss } = await setUp()

  // A person asks nothing with choices, nor does their token.
  const q = { body: doc(text('Which colour?')), choices: CHOICES }
  assert.equal((await send('POST', `/api/conversations/${room}/messages`, yuriT, q)).status, 403)
  const yuriApi = await issueApiToken(yuri.actorId, boss.workspaceId, 'cli', [], 30, null)
  assert.equal((await send('POST', `/api/conversations/${room}/messages`, yuriApi, q)).status, 403)
  for (const bad of [
    { ...q, choices: [{ label: 'One' }] },
    { ...q, choices: CHOICES.map((c) => ({ ...c, recommended: true })) },
    { body: q.body, to: [bob.actorId] },
    { ...q, agent_delivery: 'now' },
  ])
    assert.equal((await send('POST', `/api/conversations/${room}/messages`, agent.token, bad)).status, 400)
  // Nobody who can see the room: Eve is on another project.
  const nobody = await send('POST', `/api/conversations/${room}/messages`, agent.token, { ...q, to: [eve.actorId, other.id] })
  assert.equal(nobody.status, 409)
  assert.equal((nobody.body.error as Body).code, 'nobody_to_ask')

  // Words only from somebody it takes work from — as made, whoever connected it.
  const early = await say(agent.token, room, { ...q, to: [bob.actorId] })
  const refused = await send('PUT', `/api/messages/${early.id}/answer`, bobT, { text: 'Red' })
  assert.deepEqual([refused.status, (refused.body.error as Body).code], [403, 'not_taking'])
  assert.equal((await press(bobT, early.id, 0)).status, 200)
  assert.equal((await send('PATCH', `/api/agents/${agent.id}`, yuriT, { takes_work_from: 'project' })).status, 200)

  // Bob called it, so Bob is asked and not the whole room.
  const called = await say(bobT, room, { body: naming(agent.id) })
  const asked = await say(agent.token, room, q)
  assert.deepEqual(asked.asked, [bob.actorId])
  const inThread = await say(agent.token, room, { ...q, body: doc(text('And here?')), parent_id: called.id, to: [yuri.actorId] })
  assert.deepEqual(inThread.asked, [yuri.actorId])

  // The room's row is the room's, the thread's the thread's; anybody there may answer.
  const page = await read(yuriT, room)
  assert.deepEqual(
    page.waiting!.map((w) => w.id),
    [asked.id],
  )
  assert.equal(page.waiting![0]!.said, 'Which colour?')
  const drawn = page.messages.find((m) => m.id === asked.id)!
  assert.deepEqual([drawn.can_answer, drawn.answered_at, drawn.approval], [true, null, null])
  assert.equal('choices' in page.messages.find((m) => m.id === called.id)!, false, 'any other message says nothing of it')
  assert.deepEqual(
    (await read(yuriT, room, called.id)).waiting!.map((w) => w.id),
    [inThread.id],
  )
  assert.deepEqual((await read(agent.token, room)).waiting, [])

  const mine = await needs(bobT)
  assert.equal(mine.length, 1)
  assert.deepEqual([mine[0]!.id, mine[0]!.conversation_id, mine[0]!.can_answer], [asked.id, room, true])
  assert.deepEqual(
    (await needs(yuriT)).map((x) => [x.id, x.parent_id]),
    [[inThread.id, called.id]],
  )
  const note = (await send('GET', '/api/inbox', bobT)).body.notifications as Body[]
  const told = note.find((n) => n.reason === 'asked')!
  assert.deepEqual([told.said_id, told.kind], [asked.id, 'asked'])

  // The agent answers nobody's, its own included; nor another agent, a token, or somebody who cannot see the room.
  assert.equal((await press(agent.token, asked.id, 0)).status, 403)
  assert.equal((await press(other.token, asked.id, 0)).status, 403)
  assert.equal((await press(yuriApi, asked.id, 0)).status, 403)
  assert.equal((await press(eveT, asked.id, 0)).status, 404)
  assert.equal((await send('GET', `/api/messages/${asked.id}/answer`, eveT)).status, 404)
  assert.equal((await press(bobT, asked.id, 2)).status, 400)
  assert.equal((await press(bobT, called.id, 0)).status, 409, 'not a question')
  assert.equal((await send('PUT', `/api/messages/${asked.id}/answer`, bobT, { choice: 0, text: 'both' })).status, 400)

  // Two at once: one stands, and the other is told which.
  const both = await Promise.all([press(bobT, asked.id, 0), press(yuriT, asked.id, 1)])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  const won = both.find((r) => r.status === 200)!.body
  const lost = both.find((r) => r.status === 409)!.body
  assert.equal(lost.answer, won.answer)
  assert.equal(QuestionAnswer.parse((await send('GET', `/api/messages/${asked.id}/answer`, agent.token)).body).answer, won.answer)
  assert.deepEqual((await read(yuriT, room)).waiting, [])
  assert.deepEqual(await needs(bobT), [])

  // In words, from somebody it takes work from.
  const words = await send('PUT', `/api/messages/${inThread.id}/answer`, yuriT, { text: ' Red\u202e ' })
  assert.equal(words.status, 200, JSON.stringify(words.body))
  assert.deepEqual([words.body.answer, words.body.answer_text], [null, 'Red'])
  const heard = ((await send('GET', '/api/inbox?unread=1', agent.token)).body.notifications as Body[]).filter((n) => n.kind === 'answered')
  assert.deepEqual([heard[0]!.said, heard[0]!.said_id, heard[0]!.said_thread], ['Red', inThread.id, called.id])
})

test('a direct chat: its people are asked, and an answer is told to the agent alone', async () => {
  const { yuri, yuriT, bob, bobT, agent, boss } = await setUp()
  const group = await direct(yuriT, bob.actorId, agent.id)
  const q = await say(agent.token, group, { body: doc(text('Ship it?')), choices: CHOICES })
  assert.deepEqual([...q.asked].sort(), [yuri.actorId, bob.actorId].sort())
  const before = await owner`select id from notification where object_id = ${group} and actor_id = ${yuri.actorId}`
  assert.equal((await press(bobT, q.id, 1)).status, 200)
  const after = await owner`select id from notification where object_id = ${group} and actor_id = ${yuri.actorId}`
  assert.equal(after.length, before.length)

  // An approval there: whoever connected the agent, and the owner only if they are in it.
  const push = await approval(agent.token, group, 'mail.send')
  assert.deepEqual(push.asked, [yuri.actorId])
  const seen = (await read(bobT, group)).messages.find((m) => m.id === push.id)!
  assert.deepEqual(labels(seen as Body), ['Approve', 'Deny'], 'nothing standing outside a project')
  assert.equal(seen.can_answer, false)
  assert.deepEqual((await read(bobT, group)).waiting, [])
  assert.equal((await press(bobT, push.id!, 0)).status, 403)
  assert.equal((await press(boss.token, push.id!, 0)).status, 404, 'the owner is not in it')
  assert.equal((await read(yuriT, group)).waiting!.length, 1)
  assert.equal((await press(yuriT, push.id!, 0)).status, 200)

  const withOwner = await direct(yuriT, boss.ctx.actorId, bob.actorId, agent.id)
  const second = await approval(agent.token, withOwner, 'git.push')
  assert.deepEqual([...second.asked].sort(), [yuri.actorId, boss.ctx.actorId].sort())
  assert.equal((await press(boss.token, second.id!, 0)).status, 200)
})

test('an approval in a project’s room: only its connector or whoever runs the project, in person', async () => {
  const { boss, site, yuri, yuriT, bobT, eveT, mia, miaT, agent, other, room } = await setUp()
  const far = await setUp()
  assert.equal((await send('POST', `/api/conversations/${room}/approvals`, yuriT, { what: 'x', kind: 'git.push' })).status, 403)
  assert.equal((await send('POST', `/api/conversations/${room}/approvals`, agent.token, { what: 'x', kind: 'Push it' })).status, 400)
  assert.equal((await send('POST', `/api/conversations/${room}/approvals`, far.agent.token, { what: 'x', kind: 'git.push' })).status, 404)
  assert.equal(
    (await send('POST', `/api/conversations/${room}/approvals`, agent.token, { what: 'x', kind: 'git.push', parent_id: uuidv7() })).status,
    404,
  )

  const q = await approval(agent.token, room, 'git.push', { ref: 'abc1234' })
  assert.deepEqual([...q.asked].sort(), [yuri.actorId, mia.actorId].sort())
  const yuriApi = await issueApiToken(yuri.actorId, boss.workspaceId, 'cli', [], 30, null)
  for (const [who, token, status] of [
    ['a member without the right', bobT, 403],
    ['the agent itself', agent.token, 403],
    ['another agent', other.token, 403],
    ['its connector’s token', yuriApi, 403],
    ['somebody off the project', eveT, 404],
    ['another workspace’s owner', far.boss.token, 404],
    ['another workspace’s connector', far.yuriT, 404],
  ] as const) {
    assert.equal((await press(token, q.id!, 0)).status, status, who)
  }
  assert.equal((await send('PUT', `/api/messages/${q.id}/answer`, yuriT, { text: 'yes' })).status, 400, 'never in words')

  // Bob reads the question with no buttons, and no row over his line.
  const his = await read(bobT, room)
  const line = his.messages.find((m) => m.id === q.id)!
  assert.deepEqual([line.can_answer, line.approval!.ref, his.waiting], [false, 'abc1234', []])
  assert.equal((await read(miaT, room)).waiting!.length, 1)

  // Past the API, straight at the row, as whoever the session says they are.
  const straight = (actor: string, also: string, set: string) =>
    owner.begin(async (tx) => {
      await tx.unsafe('set local role tracker_app')
      await tx`select set_config('app.actor_id', ${actor}, true), set_config('app.workspace_id', ${boss.workspaceId}, true)`
      if (also) await tx.unsafe(also)
      const r = await tx.unsafe(`update message set ${set} where id = '${q.id}' returning id`)
      if (!r.length) throw new Error('no row')
    })
  const answered = (by: string) => `answer = 0, answered_by = '${by}', answered_at = now()`
  await assert.rejects(straight(agent.id, '', answered(agent.id)), 'the agent')
  await assert.rejects(straight(agent.id, '', answered(yuri.actorId)), 'the agent as somebody else')
  const [bobId] = await owner<
    { id: string }[]
  >`select actor_id as id from project_member where project_id = ${site} and actor_id <> all(${[yuri.actorId, mia.actorId, agent.id, other.id, boss.ctx.actorId]}::uuid[])`
  await assert.rejects(straight(bobId!.id, '', answered(bobId!.id)), 'a member without the right')
  await assert.rejects(
    straight(yuri.actorId, "select set_config('app.via_tool', 'on', true)", `approval_what = 'Something else'`),
    'its words',
  )
  await assert.rejects(straight(agent.id, '', `choices = '[{"label":"Approve"},{"label":"Approve"}]'`), 'its choices')
  await assert.rejects(straight(agent.id, '', `body = '{"type":"doc"}'`), 'its body')
  // Nor written answered, nor asked by a person, nor made of a message already there.
  const born = (author: string, cols: string, vals: string) =>
    owner.unsafe(
      `insert into message (id, workspace_id, conversation_id, author_id, body, choices, asked, approval_kind, approval_what${cols})
       values (gen_random_uuid(), '${boss.workspaceId}', '${room}', '${author}', '{"type":"doc"}', approval_choices('git.push'), array['${yuri.actorId}']::uuid[], 'git.push', 'x'${vals})`,
    )
  await assert.rejects(born(agent.id, ', answer, answered_at', ', 0, now()'))
  await assert.rejects(born(yuri.actorId, '', ''))
  const plain = await say(agent.token, room, { body: doc(text('hello')) })
  await assert.rejects(
    owner`update message set choices = approval_choices('git.push'), asked = array[${yuri.actorId}]::uuid[] where id = ${plain.id}`,
  )

  assert.equal((await press(miaT, q.id!, 0)).status, 200)
  const said = QuestionAnswer.parse((await send('GET', `/api/messages/${q.id}/answer`, agent.token)).body)
  assert.deepEqual([said.approved, said.approval!.kind], [true, 'git.push'])
  assert.equal((await press(yuriT, q.id!, 1)).status, 409)
  await assert.rejects(straight(yuri.actorId, '', `answer = 1`), 'answered once')
})

test('Approve always, asked again, closed, edited, deleted, forwarded', async () => {
  const { bob, bobT, yuri, yuriT, miaT, agent, other, room, shop } = await setUp()
  const mail = await approval(agent.token, room, 'mail.send')
  assert.deepEqual(labels((await send('GET', `/api/messages/${mail.id}/answer`, agent.token)).body), ['Approve', 'Approve always', 'Deny'])
  assert.equal((await press(yuriT, mail.id!, 1)).status, 200)
  const again = await approval(agent.token, room, 'mail.send')
  assert.deepEqual([again.approved, again.standing], [true, true])
  assert.equal((await approval(other.token, room, 'mail.send')).approved, null, 'another agent’s is its own')
  const shopRoom = (await send('POST', `/api/projects/${shop}/conversations`, yuriT, { name: 'orders' })).body.id as string
  assert.equal((await approval(agent.token, shopRoom, 'mail.send')).approved, null, 'and another project’s')

  // Asked again: the older one is folded, and answers no more.
  const first = await approval(agent.token, room, 'git.push')
  const second = await approval(agent.token, room, 'git.push')
  assert.deepEqual(second.replaced, [first.id])
  const late = await press(yuriT, first.id!, 0)
  assert.deepEqual([late.status, (late.body.error as Body).code, late.body.closed_why], [409, 'closed', 'replaced'])

  // What was asked for approval keeps its words; an ordinary question's may be put right.
  assert.equal((await send('PATCH', `/api/messages/${second.id}`, agent.token, { body: doc(text('Delete everything')) })).status, 409)
  const q = await say(agent.token, room, { body: doc(text('Wich?')), choices: CHOICES, to: [bob.actorId] })
  assert.equal((await send('PATCH', `/api/messages/${q.id}`, agent.token, { body: doc(text('Which?')) })).status, 200)
  assert.equal((await read(bobT, room)).messages.find((m) => m.id === q.id)!.choices!.length, 2)

  // Closed by whoever asked, and nobody else.
  assert.equal((await send('PUT', `/api/messages/${q.id}/closed`, other.token, {})).status, 403)
  assert.equal((await send('PUT', `/api/messages/${q.id}/closed`, yuriT, {})).status, 403)
  assert.equal((await send('PUT', `/api/messages/${q.id}/closed`, agent.token, {})).status, 200)
  assert.equal((await send('PUT', `/api/messages/${q.id}/closed`, agent.token, {})).status, 409)
  assert.equal((await press(bobT, q.id, 0)).status, 409)
  assert.deepEqual(await needs(bobT), [])

  // Forwarded: its words, and nothing to press.
  const there = await direct(yuriT, bob.actorId)
  const sent = await send('POST', `/api/messages/${second.id}/forward`, yuriT, { conversation_id: there })
  assert.equal(sent.status, 201, JSON.stringify(sent.body))
  const copy = (await read(yuriT, there)).messages.find((m) => m.id === sent.body.id)!
  assert.ok(copy.forwarded)
  assert.equal('choices' in copy || 'approval' in copy || 'can_answer' in copy, false)
  assert.equal((await press(yuriT, copy.id, 0)).status, 409)
  assert.equal(JSON.stringify(copy).includes('Approve'), false)

  // Deleted: gone from the row and Needs you, with an answer under it or not, and never answered.
  await say(yuriT, room, { body: doc(text('why?')), parent_id: second.id })
  assert.ok((await needs(yuriT)).some((n) => n.id === second.id))
  assert.equal((await send('DELETE', `/api/messages/${second.id}`, miaT)).status, 200)
  assert.equal((await press(yuriT, second.id!, 0)).status, 404)
  const gone = (await read(yuriT, room)).messages.find((m) => m.id === second.id)!
  assert.equal(gone.deleted, true)
  assert.equal('choices' in gone, false)
  assert.ok(!(await needs(yuriT)).some((n) => n.id === second.id))
  await assert.rejects(
    owner.begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${yuri.actorId}, true)`
      await tx`update message set answer = 0, answered_by = ${yuri.actorId}, answered_at = now() where id = ${second.id}`
    }),
  )
})

test('a run started from a conversation takes what was approved there, once, and no other run does', async () => {
  const { yuriT, miaT, agent, other, room, site } = await setUp()
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  type Run = { id: string; object_id: string; object_type: string; reason: string; allowed?: string[] }
  const take = async (): Promise<Run> => {
    const r = await send('POST', '/api/runner/claim', agent.token, CLAIM)
    assert.equal(r.status, 200, 'a run to take')
    return (r.body as { run: Run }).run
  }
  const finish = async (run: Run) =>
    assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  const runs = async (n: number) => {
    const all: Run[] = []
    for (let i = 0; i < n; i++) {
      const run = await take()
      await finish(run)
      all.push(run)
    }
    return all
  }

  await say(yuriT, room, { body: naming(agent.id) })
  const first = await take()
  assert.deepEqual([first.object_id, first.allowed], [room, []])
  // It asks from the run, in the thread it was called in, and ends its turn.
  const push = await approval(agent.token, room, 'git.push', { ref: 'abc1234' })
  const theirs = await approval(other.token, room, 'branch.delete')
  const denied = await approval(agent.token, room, 'github.merge')
  await finish(first)
  assert.equal((await press(yuriT, theirs.id!, 0)).status, 200)
  assert.equal((await press(miaT, denied.id!, 1)).status, 200)
  assert.deepEqual(
    (await runs(1)).map((r) => [r.reason, r.allowed]),
    [['answered', []]],
    'a denial opens nothing, nor another agent’s',
  )

  // A run on a task takes nothing approved in the room.
  assert.equal((await press(miaT, push.id!, 0)).status, 200)
  const task = await send('POST', `/api/projects/${site}/tasks`, yuriT, { title: 'Ship', assignee_ids: [agent.id] })
  assert.equal(task.status, 201)
  const two = await runs(2)
  assert.deepEqual(two.find((r) => r.object_type === 'task')!.allowed, [])
  assert.deepEqual(two.find((r) => r.object_id === room)!.allowed, ['git.push'])
  await say(yuriT, room, { body: naming(agent.id) })
  assert.deepEqual((await runs(1))[0]!.allowed, [], 'one press is one run')
  await assert.rejects(owner`update message set approval_used_by = null, approval_used_at = null where id = ${push.id}`)

  // Approved, then deleted before a run came: nothing is left to take.
  const lost = await approval(agent.token, room, 'git.push')
  assert.equal((await press(miaT, lost.id!, 0)).status, 200)
  assert.equal((await send('DELETE', `/api/messages/${lost.id}`, miaT)).status, 200)
  assert.deepEqual((await runs(1))[0]!.allowed, [])
})

test('the MCP tools ask on a task or in a conversation, and need not be told which on the way back', async () => {
  const { yuriT, agent, room, site } = await setUp()
  const call: Call = async (path, init) => {
    const r = await app.request(path, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${agent.token}` } })
    const said = (await r.json().catch(() => ({}))) as { error?: { code: string; message?: string } }
    if (!r.ok) throw new Error(`${said.error?.code}: ${said.error?.message ?? 'refused'}`)
    return said
  }
  const [near, far] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1' })
  await Promise.all([tuffServer(call, 'https://tuff.test').connect(near), client.connect(far)])
  const use = async (name: string, args: Body) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
    return { error: r.isError === true, text: r.content.map((c) => c.text).join('\n') }
  }
  const choices = CHOICES
  assert.equal((await use('ask', { question: 'Where?', choices })).error, true)
  assert.equal((await use('ask', { question: 'Where?', choices, task: 'ACM-1', conversation_id: room })).error, true)
  const asked = await use('ask', { question: 'Which **colour**?', choices, conversation_id: room })
  assert.equal(asked.error, false, asked.text)
  const { id, url } = JSON.parse(asked.text) as { id: string; url: string }
  assert.match(url, new RegExp(`/chat/${room}/${id}$`))
  assert.equal(JSON.parse((await use('get_answer', { question_id: id })).text).answered, false)
  assert.equal((await press(yuriT, id, 1)).status, 200)
  assert.match((await use('get_answer', { question_id: id })).text, /Green/)
  const mentions = (await use('my_mentions', {})).text
  assert.match(mentions, /Green/)
  assert.ok(mentions.includes(id), 'which question it answers')

  const ok = JSON.parse((await use('ask_approval', { what: 'Push', kind: 'git.push', conversation_id: room, thread_id: id })).text) as Body
  assert.equal(ok.approved, null)
  assert.match(ok.url as string, new RegExp(`/chat/${room}/${id}/${ok.question_id}$`))
  assert.equal(JSON.parse((await use('close_question', { question_id: ok.question_id })).text).closed, true)

  const task = await send('POST', `/api/projects/${site}/tasks`, yuriT, { title: 'Ship' })
  const onTask = JSON.parse((await use('ask', { task: task.body.id, question: 'And here?', choices })).text) as { id: string }
  assert.equal(JSON.parse((await use('get_answer', { question_id: onTask.id })).text).answered, false)
  await client.close()
})

type Given = { kind: string; what: string; ref: string | null; thread_id: string | null; link: string }
type Taken = { id: string; object_id: string; reason: string; by_name: string; allowed: string[]; approved: Given[] }
/** The next run, taken; null when none waits. */
const taken = async (agent: { token: string }): Promise<Taken | null> => {
  const r = await send('POST', '/api/runner/claim', agent.token, CLAIM)
  return r.status === 204 ? null : (r.body as { run: Taken }).run
}
/** The next run, taken and done. */
const ran = async (agent: { token: string }): Promise<Taken | null> => {
  const run = await taken(agent)
  if (run) assert.equal((await send('POST', `/api/runner/runs/${run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  return run
}

test('an approval given in one thread is not spent by a run of another, and starts one of its own', async () => {
  const { yuriT, bobT, miaT, bob, mia, agent, room } = await setUp()
  await owner`update actor set name = case id when ${bob.actorId} then 'Bob' else 'Mia' end where id in (${bob.actorId}, ${mia.actorId})`
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  assert.equal((await send('PATCH', `/api/agents/${agent.id}`, yuriT, { takes_work_from: 'project' })).status, 200)
  const a = (await say(yuriT, room, { body: doc(text('The release')) })).id
  const b = (await say(yuriT, room, { body: doc(text('The colours')) })).id

  await say(miaT, room, { body: naming(agent.id), parent_id: a })
  assert.ok(await ran(agent))
  const push = await approval(agent.token, room, 'git.push', { parent_id: a, what: 'Push the fix', ref: 'fix/typo' })

  // Bob's call in B waits first; Mia approves what was asked in A.
  await say(bobT, room, { body: naming(agent.id), parent_id: b })
  assert.equal((await press(miaT, push.id!, 0)).status, 200)
  const his = await ran(agent)
  assert.deepEqual([his!.reason, his!.allowed, his!.approved], ['mentioned', [], []], 'Bob’s run in B is given nothing of A’s')
  const hers = await ran(agent)
  assert.ok(hers, 'and the approval starts a run of its own')
  assert.deepEqual([his!.by_name, hers.by_name, hers.reason, hers.allowed], ['Bob', 'Mia', 'answered', ['git.push']])
  assert.deepEqual(
    hers.approved.map(({ link, ...g }) => g),
    [{ kind: 'git.push', what: 'Push the fix', ref: 'fix/typo', thread_id: a }],
  )
  assert.ok(hers.approved[0]!.link.endsWith(`/${push.id}`))
  assert.equal(await ran(agent), null)

  // The room's own line is a place like a thread: neither takes the other's.
  const line = await approval(agent.token, room, 'git.push', { ref: 'main' })
  const inB = await approval(agent.token, room, 'git.push', { parent_id: b })
  const inA = await approval(agent.token, room, 'git.push', { parent_id: a })
  assert.deepEqual([inB.replaced, inA.replaced], [[], []], 'asked again in another thread replaces nothing')
  await say(bobT, room, { body: naming(agent.id) })
  for (const q of [inB, inA, line]) assert.equal((await press(miaT, q.id!, 0)).status, 200)
  const three = [await ran(agent), await ran(agent), await ran(agent)]
  assert.deepEqual(
    three.map((r) => r?.approved.map((g) => g.thread_id)),
    [[null], [b], [a]],
  )
  assert.equal(await ran(agent), null)

  // The other way about: the run is A's, and Bob's call folds into it.
  const again = await approval(agent.token, room, 'git.push', { parent_id: a })
  assert.equal((await press(miaT, again.id!, 0)).status, 200)
  await say(bobT, room, { body: naming(agent.id), parent_id: b })
  const one = await ran(agent)
  assert.deepEqual([one!.reason, one!.by_name, one!.approved.map((g) => g.thread_id)], ['answered', 'Mia', [a]])
  assert.equal(await ran(agent), null)
})

test('an answer that waited behind another thread’s run is not lost with it, nor outlives itself', async () => {
  const { yuriT, bobT, miaT, bob, agent, room } = await setUp()
  assert.equal((await send('POST', '/api/runner/hello', agent.token, HELLO)).status, 200)
  assert.equal((await send('PATCH', `/api/agents/${agent.id}`, yuriT, { takes_work_from: 'project' })).status, 200)
  const a = (await say(yuriT, room, { body: doc(text('The release')) })).id
  const b = (await say(yuriT, room, { body: doc(text('The colours')) })).id
  const waits = async () => {
    await say(bobT, room, { body: naming(agent.id), parent_id: b })
    const [r] = await owner<{ id: string }[]>`select id from agent_run where agent_id = ${agent.id} and state = 'queued'`
    return r!.id
  }

  // Bob's run is stopped before it is taken: Mia's approval still has its own.
  const push = await approval(agent.token, room, 'git.push', { parent_id: a })
  const his = await waits()
  assert.equal((await press(miaT, push.id!, 0)).status, 200)
  assert.equal((await send('POST', `/api/runs/${his}/stop`, yuriT, {})).status, 200)
  assert.deepEqual((await ran(agent))?.allowed, ['git.push'])
  assert.equal(await ran(agent), null)

  // A question that is no approval is owed a run the same way.
  const q = await say(agent.token, room, { body: doc(text('Which?')), choices: CHOICES, to: [bob.actorId], parent_id: a })
  await waits()
  assert.equal((await press(bobT, q.id, 0)).status, 200)
  assert.deepEqual([(await ran(agent))?.reason, (await ran(agent))?.reason], ['mentioned', 'answered'])
  assert.equal(await ran(agent), null)

  // Deleted while it waited: nothing to start for.
  const lost = await approval(agent.token, room, 'git.push', { parent_id: a })
  await waits()
  assert.equal((await press(miaT, lost.id!, 0)).status, 200)
  assert.equal((await send('DELETE', `/api/messages/${lost.id}`, miaT)).status, 200)
  assert.deepEqual((await ran(agent))?.allowed, [])
  assert.equal(await ran(agent), null)

  // Given on the workspace's own domain: the run it starts is held, and may do none of it.
  const held = await approval(agent.token, room, 'git.push', { parent_id: a })
  const before = await waits()
  assert.equal((await press(miaT, held.id!, 0)).status, 200)
  const [owes] = await owner<{ owed: unknown }[]>`select owed from agent_run where id = ${before}`
  assert.deepEqual(owes!.owed, [{ id: held.id, held: false }])
  await owner`update agent_run set owed = ${owner.json([{ id: held.id!, held: true }])} where id = ${before}`
  assert.equal((await ran(agent))?.reason, 'mentioned')
  const kept = await ran(agent)
  assert.deepEqual([kept?.reason, kept?.allowed, kept?.approved], ['answered', [], []])
  assert.equal((await send('DELETE', `/api/messages/${held.id}`, miaT)).status, 200)

  // The agent stopped while it waited: nothing starts for it.
  const off = await approval(agent.token, room, 'git.push', { parent_id: a })
  await waits()
  assert.equal((await press(miaT, off.id!, 0)).status, 200)
  await owner`update agent set stopped_at = now() where actor_id = ${agent.id}`
  assert.equal((await owner`select 1 from agent_run where agent_id = ${agent.id} and state = 'queued'`).length, 0)
  // Past the endpoint: a run of another thread cannot mark it used.
  await owner`update agent set stopped_at = null where actor_id = ${agent.id}`
  await waits()
  const run = await taken(agent)
  await assert.rejects(
    owner.begin(async (tx) => {
      await tx`select set_config('app.actor_id', ${agent.id}, true)`
      await tx`update message set approval_used_by = ${run!.id}, approval_used_at = now() where id = ${off.id}`
    }),
    /used once/,
  )
})

/** What an agent wrote to look like something else, and what is kept of it. */
const DRESSED: [string, string][] = [
  ['Fix \u202etypo\u2066\nand more', 'Fix typo and more'],
  ['Push\u2028the fix\r\n\t now\u200b\u0000', 'Push the fix now'],
  ['Pu\u00adsh\u061c the\u2060 fix\u{e0041}\u{e007f}', 'Push the fix'],
]
const NOTHING = ['\u202e\u2066\n', '\u200b \u200b', `${'x'.repeat(200)}\ny`]

test('what is asked in a room is kept on one line, with nothing hidden in it', async () => {
  const { yuriT, agent, room } = await setUp()
  for (const what of NOTHING)
    assert.equal((await send('POST', `/api/conversations/${room}/approvals`, agent.token, { what, kind: 'git.push' })).status, 400)
  for (const [wrote, kept] of DRESSED) {
    const q = await approval(agent.token, room, 'git.push', { what: wrote })
    const page = await read(yuriT, room)
    assert.equal(page.waiting!.find((w) => w.id === q.id)!.approval!.what, kept)
    assert.ok(JSON.stringify(page.messages.find((m) => m.id === q.id)!.body).includes(`"${kept}"`))
  }
})

/** A run its runner never had, handed back as a claim cut off hands it (`agent_run_put_back`). */
const putBack = (agent: { id: string }, workspace: string, run: Taken) =>
  withActor(
    agent.id,
    workspace,
    async (tx) => (await tx<{ became: string | null }[]>`select agent_run_put_back(${run.id}) as became`)[0]!.became,
  )

/** Two threads in a room, an agent that hears everybody on the project, and its runner. */
async function twoThreads() {
  const s = await setUp()
  assert.equal((await send('POST', '/api/runner/hello', s.agent.token, HELLO)).status, 200)
  assert.equal((await send('PATCH', `/api/agents/${s.agent.id}`, s.yuriT, { takes_work_from: 'project' })).status, 200)
  const a = (await say(s.yuriT, s.room, { body: doc(text('The release')) })).id
  const b = (await say(s.yuriT, s.room, { body: doc(text('The colours')) })).id
  return { ...s, a, b }
}
type Waiting = { id: string; allowed: string[]; messages: { text: string }[] }

test('another thread’s words do not reach a run that holds an approval, going or waiting', async () => {
  const { bobT, miaT, agent, room, a, b } = await twoThreads()
  const words = (t: string) => doc({ type: 'mention', attrs: { id: agent.id, label: 'Runner' } }, text(` ${t}`))
  const listens = (run: { id: string }) =>
    send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [run.id], listening: [run.id] })

  const push = await approval(agent.token, room, 'git.push', { parent_id: a })
  assert.equal((await press(miaT, push.id!, 0)).status, 200)
  const going = (await taken(agent))!
  assert.deepEqual(going.allowed, ['git.push'])
  assert.equal((await listens(going)).status, 200)
  await say(bobT, room, { body: words('from B'), parent_id: b })
  assert.deepEqual((await listens(going)).body.messages ?? [], [], 'not handed to the run going in A')
  const modes = await owner`select h.mode from agent_run_message h where h.run_id = ${going.id}`
  assert.equal(modes.length, 0)
  // Its own thread's still reach it.
  await say(miaT, room, { body: words('from A'), parent_id: a })
  const second = await approval(agent.token, room, 'git.push', { parent_id: a })
  assert.equal((await press(miaT, second.id!, 0)).status, 200)
  assert.equal((await send('POST', `/api/runner/runs/${going.id}/finish`, agent.token, { outcome: 'done' })).status, 200)

  // Bob's words are carried by a run of B, and the second approval by one of A, whichever waited first.
  const both = [await ran(agent), await ran(agent)] as unknown as Waiting[]
  assert.equal(await ran(agent), null)
  const his = both.find((r) => r?.messages.some((m) => m.text.includes('from B')))
  const hers = both.find((r) => r?.allowed.length)
  assert.deepEqual([his?.allowed, hers?.allowed], [[], ['git.push']])
  assert.ok(!hers!.messages.some((m) => m.text.includes('from B')))

  // The other order: an approved run of A waits already, and Bob writes behind the one going.
  await say(miaT, room, { body: words('go on'), parent_id: a })
  const plain = (await taken(agent))!
  assert.equal((await listens(plain)).status, 200)
  const third = await approval(agent.token, room, 'git.push', { parent_id: a })
  assert.equal((await press(miaT, third.id!, 0)).status, 200)
  await say(bobT, room, { body: words('B again'), parent_id: b })
  assert.equal((await send('POST', `/api/runner/runs/${plain.id}/finish`, agent.token, { outcome: 'done' })).status, 200)
  const [first, then] = [await ran(agent), await ran(agent)] as unknown as Waiting[]
  assert.deepEqual([first!.allowed, first!.messages.length], [['git.push'], 0])
  assert.deepEqual([then?.allowed, then?.messages.length], [[], 1], 'his words are not lost: a run of B carries them')
  assert.equal(await ran(agent), null)
})

test('an approval taken by a run that never started is given back; one that started keeps it', async () => {
  const { boss, bobT, miaT, yuriT, agent, room, site, a, b } = await twoThreads()
  const used = async (id: string, table: 'message' | 'comment' = 'message') =>
    (await owner<{ used: boolean }[]>`select approval_used_at is not null as used from ${owner(table)} where id = ${id}`)[0]!.used
  const given = async () => {
    const q = await approval(agent.token, room, 'git.push', { parent_id: a })
    assert.equal((await press(miaT, q.id!, 0)).status, 200)
    const run = (await taken(agent))!
    assert.deepEqual(run.allowed, ['git.push'])
    return { q: q.id!, run }
  }

  // Bob's call in B waits behind it, so it cannot go back in the queue: it ends, and the approval has a run after his.
  const one = await given()
  await say(bobT, room, { body: naming(agent.id), parent_id: b })
  assert.equal(await putBack(agent, boss.workspaceId, one.run), 'failed')
  assert.equal(await used(one.q), false)
  assert.deepEqual((await ran(agent))?.allowed, [])
  assert.deepEqual((await ran(agent))?.allowed, ['git.push'])
  assert.equal(await ran(agent), null)

  // Back in the queue it is the same run, and keeps what it took.
  const two = await given()
  assert.equal(await putBack(agent, boss.workspaceId, two.run), 'queued')
  assert.equal(await used(two.q), true)
  assert.deepEqual((await ran(agent))?.allowed, ['git.push'])

  // A runner said it has it: it started, whatever became of it.
  const three = await given()
  assert.equal((await send('POST', '/api/runner/hello', agent.token, { ...HELLO, running: [three.run.id] })).status, 200)
  await say(bobT, room, { body: naming(agent.id), parent_id: b })
  assert.equal(await putBack(agent, boss.workspaceId, three.run), null)
  await owner`update agent_run set state = 'failed', finished_at = now(), error_code = 'runner_lost' where id = ${three.run.id}`
  assert.equal(await used(three.q), true)
  assert.deepEqual((await ran(agent))?.allowed, [])
  // Nor by hand, past the function: an approval used stays used.
  const unuse = (id: string) =>
    withActor(agent.id, boss.workspaceId, (tx) => tx`update message set approval_used_by = null, approval_used_at = null where id = ${id}`)
  await assert.rejects(unuse(three.q), /used once/)
  const four = await given()
  await assert.rejects(unuse(four.q), /used once/, 'nor while its run is going')
  assert.equal((await send('POST', `/api/runner/runs/${four.run.id}/finish`, agent.token, { outcome: 'done' })).status, 200)

  // On a task the same.
  const t = (await send('POST', `/api/projects/${site}/tasks`, yuriT, { title: 'Ship', assignee_ids: [agent.id] })).body.id as string
  assert.ok(await ran(agent))
  const q = (await send('POST', `/api/tasks/${t}/approvals`, agent.token, { what: 'Push', kind: 'git.push' })).body.id as string
  assert.equal((await send('PUT', `/api/comments/${q}/answer`, yuriT, { choice: 0 })).status, 200)
  const run = (await taken(agent))!
  assert.deepEqual(run.allowed, ['git.push'])
  assert.equal((await send('POST', `/api/tasks/${t}/comments`, yuriT, { body: naming(agent.id) })).status, 201)
  assert.equal(await putBack(agent, boss.workspaceId, run), 'failed')
  assert.equal(await used(q, 'comment'), false)
  assert.deepEqual((await ran(agent))?.allowed, ['git.push'])
})
