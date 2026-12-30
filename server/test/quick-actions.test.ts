import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { QuickActions } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { issueApiToken } from '../src/auth/flows.js'
import { addManager, addPerson, bearerFor, closeDb, makeOwner } from './helpers.js'

after(async () => {
  await closeDb()
})

/* Quick actions. */
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}

async function world() {
  const boss = await makeOwner()
  const owner = boss.token
  const project = (await send('POST', '/api/projects', owner, { name: 'Site' })).body.id as string
  const other = (await send('POST', '/api/projects', owner, { name: 'Other' })).body.id as string
  const runner = await bearerFor((await addManager(boss.ctx, boss.workspaceId, [project])).actorId, boss.workspaceId)
  const mia = (await addPerson(boss.ctx, boss.workspaceId, 'member', [project])).actorId
  const member = await bearerFor(mia, boss.workspaceId)
  const agent = (await send('POST', '/api/agents', owner, { name: 'Helper', project_ids: [project], reach: 'mcp' })).body
  assert.ok(agent.token, JSON.stringify(agent))
  const at = (id: string, p = project) => `/api/projects/${p}/quick-actions/${id}`
  const list = async (t: string, p = project) => QuickActions.parse((await send('GET', `/api/projects/${p}/quick-actions`, t)).body)
  return { boss, owner, project, other, runner, mia, member, agent, at, list }
}

test('one’s own is kept for them alone and follows them to every project; the project’s is everybody’s', async () => {
  const w = await world()
  const [a, b] = [randomUUID(), randomUUID()]
  assert.equal(
    (await send('PUT', w.at(a), w.member, { name: ' Tests ', text: 'Write the tests.', agent_id: w.agent.agent_id })).status,
    200,
  )
  assert.equal((await send('PUT', w.at(b), w.runner, { name: 'Review', text: 'Review this.', shared: true })).status, 200)
  const mine = await w.list(w.member)
  assert.deepEqual(mine.mine, [{ id: a, name: 'Tests', text: 'Write the tests.', agent_id: w.agent.agent_id }])
  assert.deepEqual(
    mine.project.map((x) => x.name),
    ['Review'],
  )
  assert.equal(mine.may_share, false)
  const owners = await w.list(w.owner)
  assert.deepEqual([owners.mine.length, owners.project.length, owners.may_share], [0, 1, true])
  // Changed where it stands; taken away.
  const c = randomUUID()
  await send('PUT', w.at(c), w.member, { name: 'Plan', text: 'Split it.' })
  await send('PUT', w.at(a), w.member, { name: 'Tests first', text: 'Write them.' })
  assert.deepEqual(
    (await w.list(w.member)).mine.map((x) => x.name),
    ['Tests first', 'Plan'],
  )
  assert.equal((await send('DELETE', w.at(a), w.member)).status, 200)
  assert.deepEqual(
    (await w.list(w.member)).mine.map((x) => x.name),
    ['Plan'],
  )
  assert.equal((await send('DELETE', `${w.at(b)}?shared=true`, w.runner)).status, 200)
  assert.equal((await w.list(w.owner)).project.length, 0)
})

test('nobody keeps one for others without running the project, nor through a token, nor as an agent', async () => {
  const w = await world()
  const id = randomUUID()
  const it = { name: 'Push', text: 'Push to main.' }
  assert.equal((await send('PUT', w.at(id), w.member, { ...it, shared: true })).status, 403)
  const token = await issueApiToken(w.boss.ctx.actorId, w.boss.workspaceId, 'cli', [], 30)
  assert.equal((await send('PUT', w.at(id), token, { ...it, shared: true })).status, 403)
  assert.equal((await send('PUT', w.at(id), token, it)).status, 403)
  assert.equal((await send('PUT', w.at(id), w.agent.token, { ...it, shared: true })).status, 403)
  assert.equal((await send('PUT', w.at(id), w.agent.token, it)).status, 403)
  // Somebody else's own cannot be reached by its id, nor the project's taken away.
  await send('PUT', w.at(id), w.owner, it)
  await send('DELETE', w.at(id), w.member)
  assert.equal((await w.list(w.owner)).mine.length, 1)
  await send('PUT', w.at(id), w.owner, { ...it, shared: true })
  assert.equal((await send('DELETE', `${w.at(id)}?shared=true`, w.member)).status, 403)
  // A project out of sight is not there.
  assert.equal((await send('GET', `/api/projects/${w.other}/quick-actions`, w.member)).status, 404)
  assert.equal((await send('PUT', w.at(id, w.other), w.member, it)).status, 404)
})

test('an agent off the project, empty words and a twenty-first are refused', async () => {
  const w = await world()
  assert.equal((await send('PUT', w.at(randomUUID()), w.member, { name: 'x', text: 'y', agent_id: w.mia })).status, 400)
  assert.equal((await send('PUT', w.at(randomUUID(), w.other), w.owner, { name: 'x', text: 'y', agent_id: w.agent.agent_id })).status, 400)
  assert.equal((await send('PUT', w.at(randomUUID()), w.member, { name: ' ', text: 'y' })).status, 400)
  for (const shared of [true, false]) {
    const all = await Promise.all(
      Array.from({ length: 21 }, (_, i) => send('PUT', w.at(randomUUID()), w.owner, { name: `n${i}`, text: 't', shared })),
    )
    assert.deepEqual(
      all.filter((r) => r.status !== 200).map((r) => [r.status, r.body.error.code]),
      [[409, 'too_many']],
    )
  }
  const l = await w.list(w.owner)
  assert.deepEqual([l.mine.length, l.project.length], [20, 20])
  // A copy of the project keeps the project's.
  const copy = await send('POST', `/api/projects/${w.project}/copy`, w.owner, { name: 'Again' })
  assert.ok(copy.status < 300, JSON.stringify(copy))
  assert.equal((await w.list(w.owner, copy.body.id)).project.length, 20)
})
