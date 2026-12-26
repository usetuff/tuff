/** Tuff Solo with its trial ended: it reads and exports, and writes nothing. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Action, can, DEFAULT_SETTINGS, READ_ONLY_MAY } from '@tracker/shared-schema'

process.env.SOLO = '1'
process.env.TRY_LOCALHOST = '1'
process.env.APP_URL = 'http://127.0.0.1:4567'
const { app } = await import('../src/http/routes.js')
const { closeRealtime } = await import('../src/realtime.js')
const { authenticate, allow } = await import('../src/auth/context.js')
const { closeDb, makeOwner, makeProject } = await import('./helpers.js')

after(async () => {
  delete process.env.SOLO_OVER
  await closeRealtime()
  await closeDb()
})
const send = async (method: string, path: string, token: string, body?: unknown) => {
  const r = await app.request(`http://127.0.0.1:4567${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      origin: 'http://127.0.0.1:4567',
      host: '127.0.0.1:4567',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as { id?: string; can?: string[]; error?: { code?: string } } }
}

test('the function: the reading list and the export, for nobody but its owner', () => {
  const owner = { role: 'owner' as const, settings: DEFAULT_SETTINGS, instanceOwner: true, runsProject: true, onProject: true, solo: true }
  for (const action of Action.options)
    assert.equal(
      can(action, { ...owner, readOnly: true, soloOver: true }),
      can(action, owner) && (READ_ONLY_MAY.includes(action) || action === 'workspace.export'),
      action,
    )
  assert.equal(can('workspace.export', { ...owner, role: 'member', readOnly: true, soloOver: true }), false)
  assert.equal(can('workspace.export', { ...owner, readOnly: true }), false)
})

test('told so while it runs, it refuses every change, still reads and exports, and takes changes again', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Mine')
  const made = await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Before' })
  assert.equal(made.status, 201)
  const id = made.body.id!

  process.env.SOLO_OVER = '1'
  for (const [method, path, body] of [
    ['POST', `/api/projects/${project}/tasks`, { title: 'After' }],
    ['PATCH', `/api/tasks/${id}`, { title: 'Changed' }],
    ['DELETE', `/api/tasks/${id}`, undefined],
    ['POST', '/api/projects', { name: 'Another' }],
    ['PATCH', '/api/me', { name: 'Other' }],
  ] as const) {
    const r = await send(method, path, boss.token, body)
    assert.deepEqual([r.status, r.body.error?.code], [403, 'trial_over'], `${method} ${path}`)
  }
  assert.equal((await send('GET', `/api/tasks/${id}`, boss.token)).status, 200)
  const me = await send('GET', '/api/me', boss.token)
  assert.ok(me.body.can?.includes('workspace.export'))
  assert.ok(!me.body.can?.includes('project.create'))
  // Past the gate: refused for its password, not for the trial.
  assert.notEqual((await send('POST', '/api/workspace/export', boss.token, { password: 'not it' })).body.error?.code, 'trial_over')
  const ctx = (await authenticate(`Bearer ${boss.token}`))!
  assert.deepEqual([allow(ctx, 'workspace.export'), allow(ctx, 'write'), ctx.readOnly], [true, false, true])

  process.env.SOLO_OVER = ''
  assert.equal((await send('PATCH', `/api/tasks/${id}`, boss.token, { title: 'Changed' })).status, 200)
})
