/** How a project is doing, said by an announcement, migration 554. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { addPerson, closeDb, makeOwner } from './helpers.js'
import { startSession } from '../src/auth/flows.js'

after(async () => {
  await closeRealtime()
  await closeDb()
})

type Body = Record<string, any>
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Body }
}

test('the last published announcement with a status is what the project says', async () => {
  const boss = await makeOwner()
  const site = (await send('POST', '/api/projects', boss.token, { name: 'Site' })).body.id as string
  const says = async () => ((await send('GET', '/api/projects', boss.token)).body.projects as Body[]).find((p) => p.id === site)?.health
  const post = async (title: string, more: Body = {}) => {
    const r = await send('POST', `/api/projects/${site}/posts`, boss.token, { title, ...more })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  assert.equal(await says(), null)
  const first = await post('Going well', { health: 'on_track' })
  const second = await post('The supplier is late', { health: 'at_risk' })
  await post('Lunch on Friday')
  assert.equal((await says())?.value, 'at_risk')
  assert.equal((await says())?.post_id, second)

  /* A draft says nothing until it is published. */
  const draft = await post('We will miss it', { health: 'off_track', audience: 'author' })
  assert.equal((await says())?.value, 'at_risk')
  assert.equal((await send('PUT', `/api/posts/${draft}/audience`, boss.token, { audience: 'project' })).status, 200)
  assert.equal((await says())?.value, 'off_track')

  /* Taken off, and deleted: the one before it stands again. */
  assert.equal((await send('PATCH', `/api/posts/${draft}`, boss.token, { title: 'We may miss it' })).status, 200)
  assert.equal((await says())?.value, 'off_track')
  assert.equal((await send('PATCH', `/api/posts/${draft}`, boss.token, { health: null })).status, 200)
  assert.equal((await says())?.value, 'at_risk')
  assert.equal((await send('DELETE', `/api/posts/${second}`, boss.token)).status, 200)
  assert.equal((await says())?.post_id, first)

  assert.equal((await send('POST', `/api/projects/${site}/posts`, boss.token, { title: 'x', health: 'great' })).status, 400)
  const list = (await send('GET', `/api/projects/${site}/posts`, boss.token)).body.posts as Body[]
  assert.equal(list.find((p) => p.id === first)?.health, 'on_track')
  assert.equal((await send('GET', `/api/posts/${first}`, boss.token)).body.post.health, 'on_track')

  /* Said in the report too, once the project has a task to be counted by. */
  await send('POST', `/api/projects/${site}/tasks`, boss.token, { title: 'One' })
  const report = (await send('GET', '/api/overview', boss.token)).body.dashboard.projects as Body[]
  assert.equal(report.find((p) => p.id === site)?.health, 'on_track')
})

test('somebody off the project neither says how it is doing nor reads it', async () => {
  const boss = await makeOwner()
  const site = (await send('POST', '/api/projects', boss.token, { name: 'Site' })).body.id as string
  const id = (await send('POST', `/api/projects/${site}/posts`, boss.token, { title: 'Well', health: 'on_track' })).body.id as string
  const who = await addPerson(boss.ctx, boss.workspaceId, 'member')
  const t = (await startSession(who.actorId, boss.workspaceId, {}, null)).access_token
  assert.equal((await send('PATCH', `/api/posts/${id}`, t, { health: 'off_track' })).status, 404)
  assert.equal(((await send('GET', '/api/projects', t)).body.projects as Body[]).length, 0)
})
