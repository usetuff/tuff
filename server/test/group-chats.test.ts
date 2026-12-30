/**
 * A group chat takes somebody in, is named and is left,
 * migration 550.
 */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { v7 as uuidv7 } from 'uuid'
import { ConversationList, MessagePage } from '@tracker/shared-schema'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { withActor } from '../src/db.js'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { addPerson, asTableOwner, closeDb, makeOwner, makeProject } from './helpers.js'

after(async () => {
  await closeRealtime()
  await closeDb()
})

type Body = Record<string, unknown>
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Body }
}
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

async function group() {
  const boss = await makeOwner()
  const ws = boss.workspaceId
  const person = async () => {
    const p = await addPerson(boss.ctx, ws, 'member', [])
    return { id: p.actorId, t: (await startSession(p.actorId, ws, {}, null)).access_token }
  }
  const [ann, bo, cy] = [await person(), await person(), await person()]
  const made = await send('POST', '/api/conversations/direct', ann.t, { actor_ids: [bo.id, boss.ctx.actorId] })
  assert.equal(made.status, 201)
  const id = made.body.id as string
  const say = async (t: string, text: string, room = id) => {
    const r = await send('POST', `/api/conversations/${room}/messages`, t, { body: doc(text) })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  const room = async (t: string, of = id) =>
    ConversationList.parse((await send('GET', '/api/conversations', t)).body).conversations.find((r) => r.id === of)
  const read = async (t: string, of = id) => {
    const r = await send('GET', `/api/conversations/${of}/messages`, t)
    return r.status === 200 ? MessagePage.parse(r.body).messages : []
  }
  const notices = async (t: string) =>
    (await read(t)).filter((m) => m.notice).map((m) => ({ by: m.author_id, ...m.notice!, people: m.notice!.people.map((p) => p.id) }))
  return { boss, ws, ann, bo, cy, id, say, room, read, notices, person }
}

test('somebody added reads what was said before, the chat says who added them, and it is new to them alone', async () => {
  const { ann, bo, cy, id, say, room, read, notices } = await group()
  await say(ann.t, 'From before')
  assert.equal(await room(cy.t), undefined)
  assert.deepEqual((await room(ann.t))?.can, ['people', 'rename', 'leave'])
  assert.equal((await room(ann.t))?.group, true)

  /* Somebody in it already is passed over; twice at once is once. */
  const both = await Promise.all([
    send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [cy.id, bo.id] }),
    send('POST', `/api/conversations/${id}/people`, bo.t, { actor_ids: [cy.id] }),
  ])
  assert.deepEqual(
    both.map((r) => r.status),
    [200, 200],
  )
  const said = await notices(cy.t)
  assert.equal(said.length, 1)
  assert.deepEqual([said[0]!.kind, said[0]!.people], ['added', [cy.id]])
  assert.ok((await read(cy.t)).some((m) => JSON.stringify(m.body).includes('From before')))
  assert.equal(Number((await room(cy.t))?.unread), 1, 'the line, and not what was said before')
  await say(cy.t, 'Hello')
})

test('a conversation of two takes nobody, and is not the group those two are left in', async () => {
  const { boss, ann, bo, cy, id, room } = await group()
  const pair = (await send('POST', '/api/conversations/direct', ann.t, { actor_ids: [bo.id] })).body.id as string
  const r = await send('POST', `/api/conversations/${pair}/people`, ann.t, { actor_ids: [cy.id] })
  assert.deepEqual([r.status, (r.body.error as { code: string }).code], [409, 'pair'])
  assert.equal(await room(cy.t, pair), undefined)
  assert.deepEqual((await room(ann.t, pair))?.can, ['people'])
  assert.equal((await send('PATCH', `/api/conversations/${pair}`, ann.t, { name: 'Ours' })).status, 403)
  assert.equal((await send('POST', `/api/conversations/${pair}/leave`, ann.t)).status, 400)

  assert.equal((await send('POST', `/api/conversations/${id}/leave`, boss.token)).status, 200)
  assert.equal((await send('POST', '/api/conversations/direct', bo.t, { actor_ids: [ann.id] })).body.id, pair)
  const left = await room(ann.t)
  assert.deepEqual([left?.group, left?.other_id ?? null, left?.can], [true, null, ['people', 'rename', 'leave']])
})

test('left, it is not theirs to read or write, those who stay are told, and the last one hides it', async () => {
  const { boss, ann, bo, id, say, room, read, notices } = await group()
  await say(bo.t, 'Mine stays')
  const out = await send('POST', `/api/conversations/${id}/leave`, bo.t)
  assert.deepEqual([out.status, out.body.left], [200, 'out'])
  assert.equal(await room(bo.t), undefined)
  assert.equal((await read(bo.t)).length, 0)
  assert.equal((await send('POST', `/api/conversations/${id}/messages`, bo.t, { body: doc('Back?') })).status, 404)
  assert.equal((await send('POST', `/api/conversations/${id}/people`, bo.t, { actor_ids: [bo.id] })).status, 404)
  assert.deepEqual(
    (await notices(ann.t)).map((n) => [n.kind, n.by]),
    [['left', bo.id]],
  )
  assert.ok(!(await room(ann.t))?.others?.includes(', '), 'whoever left is not among its people')

  /* Added again, they are back, with what was said without them. */
  await say(ann.t, 'Without Bo')
  assert.equal((await send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [bo.id] })).status, 200)
  assert.ok((await read(bo.t)).some((m) => JSON.stringify(m.body).includes('Without Bo')))

  for (const t of [bo.t, boss.token]) assert.equal((await send('POST', `/api/conversations/${id}/leave`, t)).status, 200)
  assert.equal((await send('POST', `/api/conversations/${id}/leave`, ann.t)).status, 400)
  assert.equal((await room(ann.t))?.others_gone, true)
  assert.equal((await send('POST', `/api/conversations/${id}/messages`, ann.t, { body: doc('Anybody?') })).status, 409)
})

test('a name, as it is written, and taken away again', async () => {
  const { ann, bo, id, room, notices } = await group()
  const r = await send('PATCH', `/api/conversations/${id}`, ann.t, { name: '  Launch   Day  ' })
  assert.deepEqual([r.status, r.body.name], [200, 'Launch Day'])
  assert.equal((await room(bo.t))?.name, 'Launch Day')
  /* The same again says nothing twice. */
  assert.equal((await send('PATCH', `/api/conversations/${id}`, bo.t, { name: 'Launch Day' })).status, 200)
  assert.equal((await send('PATCH', `/api/conversations/${id}`, bo.t, { name: ' ' })).body.name, null)
  assert.deepEqual(
    (await notices(ann.t)).map((n) => [n.kind, n.name ?? null]).sort(),
    [
      ['renamed', 'Launch Day'],
      ['renamed', null],
    ].sort(),
  )
})

test('nobody outside it, no token, no agent and nobody of another workspace changes a group; nobody takes a person out', async () => {
  const { boss, ws, ann, bo, cy, id, room, notices } = await group()
  const stranger = await group()
  const every = (t: string) => [
    send('POST', `/api/conversations/${id}/people`, t, { actor_ids: [cy.id] }),
    send('PATCH', `/api/conversations/${id}`, t, { name: 'Taken' }),
    send('POST', `/api/conversations/${id}/leave`, t),
    send('DELETE', `/api/conversations/${id}/people/${bo.id}`, t),
  ]
  for (const t of [cy.t, stranger.ann.t])
    assert.deepEqual(
      (await Promise.all(every(t))).map((r) => r.status),
      [404, 404, 404, 404],
    )
  const tool = await issueApiToken(ann.id, ws, 'tool')
  assert.deepEqual(
    (await Promise.all(every(tool))).map((r) => r.status),
    [403, 403, 403, 403],
  )
  /* Somebody of another workspace, or nobody, is not added; and nobody with them. */
  for (const who of [stranger.ann.id, uuidv7()])
    assert.equal((await send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [cy.id, who] })).status, 404)
  assert.equal(await room(cy.t), undefined)
  assert.equal((await send('DELETE', `/api/conversations/${id}/people/${bo.id}`, boss.token)).status, 403)
  assert.deepEqual(await notices(ann.t), [])

  /* An agent is taken out by a person, and does nothing to the group itself. */
  const site = await makeProject(boss.ctx, ws, 'Site')
  const connected = await send('POST', '/api/agents', boss.token, { name: 'Helper', project_ids: [site], reach: 'mcp' })
  assert.equal(connected.status, 201, JSON.stringify(connected.body))
  const agent = { actorId: connected.body.agent_id as string, token: connected.body.token as string }
  assert.equal((await send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [agent.actorId] })).status, 200)
  assert.deepEqual(
    (await Promise.all(every(agent.token))).map((r) => r.status),
    [403, 403, 403, 403],
  )
  assert.equal((await send('DELETE', `/api/conversations/${id}/people/${agent.actorId}`, bo.t)).status, 200)
  assert.deepEqual((await notices(ann.t)).map((n) => n.kind).sort(), ['added', 'removed'])

  /* Not a channel's way in. */
  const channel = (await send('POST', '/api/conversations/channels', boss.token, { name: 'few', member_ids: [ann.id] })).body.id as string
  assert.equal((await send('POST', `/api/conversations/${channel}/people`, ann.t, { actor_ids: [cy.id] })).status, 403)
})

test('the line about a group is nobody’s to write, change, delete or unsend', async () => {
  const { ws, ann, bo, cy, id, read } = await group()
  await send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [cy.id] })
  const line = (await read(ann.t)).find((m) => m.notice)!
  assert.equal((await send('PATCH', `/api/messages/${line.id}`, ann.t, { body: doc('Bo left') })).status, 403)
  assert.equal((await send('DELETE', `/api/messages/${line.id}`, ann.t)).status, 403)
  assert.equal((await send('POST', `/api/messages/${line.id}/unsend`, ann.t)).status, 403)

  const as = <T>(f: (tx: Parameters<Parameters<typeof withActor>[2]>[0]) => Promise<T>) => withActor(ann.id, ws, f)
  const lie = { kind: 'left', people: [] }
  await assert.rejects(
    as(
      (tx) => tx`insert into message (id, workspace_id, conversation_id, author_id, body, notice)
      values (${uuidv7()}, ${ws}, ${id}, ${ann.id}, ${tx.json(doc('x'))}, ${tx.json(lie)})`,
    ),
    /row-level security/,
  )
  const mine = (await send('POST', `/api/conversations/${id}/messages`, ann.t, { body: doc('Said') })).body.id as string
  await assert.rejects(
    as((tx) => tx`update message set notice = ${tx.json(lie)} where id = ${mine}`),
    /row-level security/,
  )
  /* And the function says only what is so. */
  await assert.rejects(
    as((tx) => tx`select room_notice(${uuidv7()}, ${id}, 'removed', ${[bo.id]}::uuid[])`),
    /not what the group says/,
  )
  await assert.rejects(
    as((tx) => tx`select room_notice(${uuidv7()}, ${id}, 'gone')`),
    /no such notice/,
  )
  const [n] = await asTableOwner()<
    { n: number }[]
  >`select count(*)::int as n from message where conversation_id = ${id} and notice is not null`
  assert.equal(n!.n, 1)
})

test('removed from the workspace, somebody is out of a group of any size, and does not come back to it by themselves', async () => {
  const { boss, ws, ann, bo, cy, id, say, room, read, person } = await group()
  assert.equal((await send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [cy.id] })).status, 200)
  for (const t of [cy.t, boss.token]) assert.equal((await send('POST', `/api/conversations/${id}/leave`, t)).status, 200)
  assert.equal((await send('DELETE', `/api/people/${bo.id}`, boss.token)).status, 200)
  const dee = await person()
  assert.equal((await send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [dee.id] })).status, 200)
  await say(ann.t, 'About Bo')
  assert.ok(!(await room(dee.t))?.others?.includes(', '))
  await asTableOwner()`update membership set deleted_at = null where actor_id = ${bo.id} and workspace_id = ${ws}`
  const back = (await startSession(bo.id, ws, {}, null)).access_token
  assert.equal((await read(back)).length, 0)
  assert.equal((await send('POST', `/api/conversations/${id}/people`, back, { actor_ids: [bo.id] })).status, 404)
})

test('a conversation of two with an agent that was removed says who it was with and takes no more', async () => {
  const { boss, ws, ann, room } = await group()
  const site = await makeProject(boss.ctx, ws, 'Site')
  const agent = (await send('POST', '/api/agents', boss.token, { name: 'Helper', project_ids: [site], reach: 'mcp' })).body
    .agent_id as string
  /* And a name its maker gave it is not kept: it is called by who it is with. */
  const pair = (await send('POST', '/api/conversations/direct', ann.t, { actor_ids: [agent], name: 'The CEO' })).body.id as string
  assert.equal((await room(ann.t, pair))?.name ?? null, null)
  assert.equal((await send('DELETE', `/api/agents/${agent}`, boss.token)).status, 200)
  const now = await room(ann.t, pair)
  assert.deepEqual([now?.others, now?.others_gone, now?.other_id], ['Helper', true, agent])
  assert.equal((await send('POST', `/api/conversations/${pair}/messages`, ann.t, { body: doc('Hello?') })).status, 409)
})

test('leaving while adding or renaming changes nothing after it, and never fails', async () => {
  for (let i = 0; i < 4; i++) {
    const { ann, cy, id, room, bo } = await group()
    const [out, add, name] = await Promise.all([
      send('POST', `/api/conversations/${id}/leave`, ann.t),
      send('POST', `/api/conversations/${id}/people`, ann.t, { actor_ids: [cy.id] }),
      send('PATCH', `/api/conversations/${id}`, ann.t, { name: 'Late' }),
    ])
    assert.equal(out.status, 200)
    assert.ok([200, 404].includes(add.status), String(add.status))
    assert.ok([200, 404].includes(name.status), String(name.status))
    assert.equal((await room(cy.t)) !== undefined, add.status === 200)
    assert.equal((await room(bo.t))?.name ?? null, name.status === 200 ? 'Late' : null)
  }
})

test('nobody left to read it, nothing is scheduled there; and saying one left is leaving', async () => {
  const { boss, ws, ann, bo, id, room } = await group()
  for (const t of [bo.t, boss.token]) await send('POST', `/api/conversations/${id}/leave`, t)
  const at = new Date(Date.now() + 86_400_000).toISOString()
  const later = await send('POST', `/api/conversations/${id}/scheduled-messages`, ann.t, { body: doc('Later'), at })
  assert.equal(later.status, 409, JSON.stringify(later.body))
  await withActor(ann.id, ws, (tx) => tx`select room_notice(${uuidv7()}, ${id}, 'left')`)
  assert.equal(await room(ann.t), undefined)
})
