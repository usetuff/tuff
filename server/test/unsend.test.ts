import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { v7 as uuidv7 } from 'uuid'
import { app } from '../src/http/routes.js'
import { issueApiToken } from '../src/auth/flows.js'
import { closeRealtime } from '../src/realtime.js'
import { addPerson, asTableOwner, bearerFor, closeDb, makeOwner, makeProject, stamp } from './helpers.js'

/*
 * A message taken back as it is sent — `docs/specs/message-edit.md`.
 * What it is for is that nobody has it: not the room, not an inbox. What it
 * must not be is a way to take back somebody else's, or one long said.
 */

after(async () => {
  await closeRealtime()
  await closeDb()
})

async function call(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await r.text()
  return { status: r.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> }
}
const codeOf = (b: Record<string, unknown>) => (b.error as { code?: string } | undefined)?.code
const words = (...content: unknown[]) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
const owner = asTableOwner

async function room() {
  const boss = await makeOwner()
  const ws = boss.workspaceId
  const project = await makeProject(boss.ctx, ws, `Unsend ${stamp()}`)
  const other = await addPerson(boss.ctx, ws, 'member', [project])
  const [b, o] = [await bearerFor(boss.ctx.actorId, ws), await bearerFor(other.actorId, ws)]
  const made = await call('POST', `/api/projects/${project}/conversations`, b, { name: `room-${stamp()}` })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.id as string
  const say = async (token: string, body: unknown, more: object = {}) => {
    const m = uuidv7()
    const r = await call('POST', `/api/conversations/${id}/messages`, token, { id: m, body, ...more })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return m
  }
  const calling = words({ type: 'mention', attrs: { id: other.actorId, label: 'Other' } }, { type: 'text', text: ' look' })
  const notes = async () => [
    ...(await owner()<{ id: string }[]>`
      select id from notification where actor_id = ${other.actorId} and object_id = ${id} and deleted_at is null`),
  ]
  const listed = async (m: string) =>
    ((await call('GET', `/api/conversations/${id}/messages`, o)).body.messages as { id: string }[]).some((x) => x.id === m)
  return { boss, ws, project, other, b, o, id, say, calling, notes, listed }
}

test('taken back at once, the message is gone for everybody and so is the note it made', async () => {
  const { b, o, say, calling, notes, listed } = await room()
  const first = await say(b, calling)
  const second = await say(b, calling)
  assert.equal((await notes()).length, 2)
  assert.equal((await call('POST', `/api/messages/${second}/unsend`, b)).status, 200)
  assert.equal(await listed(second), false)
  assert.equal(await listed(first), true)
  assert.equal((await notes()).length, 1, 'only its own note went')
  assert.equal((await call('POST', `/api/messages/${second}/unsend`, b)).status, 404, 'once')
  assert.equal((await call('GET', `/api/messages/${second}`, o)).status, 404)
})

test('a note about something earlier that the message only moved up stays', async () => {
  const { b, o, say, notes } = await room()
  const head = await say(o, words({ type: 'text', text: 'A question' }))
  await say(b, words({ type: 'text', text: 'One answer' }), { parent_id: head })
  assert.equal((await notes()).length, 1)
  /* Said long enough ago that the note is plainly the earlier answer's. */
  await owner()`update notification set id = ${uuidv7().replace(/^.{8}/, '01900000')} where id = ${(await notes())[0]!.id}`
  const again = await say(b, words({ type: 'text', text: 'A second' }), { parent_id: head })
  assert.equal((await notes()).length, 1)
  assert.equal((await call('POST', `/api/messages/${again}/unsend`, b)).status, 200)
  assert.equal((await notes()).length, 1)
})

test('what it carried is loose again and goes with the words sent once more; Delete still takes it', async () => {
  const { boss, project, b, id, say } = await room()
  const [file] = [uuidv7()]
  await owner()`
    insert into file (id, workspace_id, project_id, author_id, name, storage_key, content_type, uploaded_at, conversation_id)
    values (${file}, ${boss.workspaceId}, ${project}, ${boss.ctx.actorId}, 'plan.pdf', ${`k-${file}`}, 'application/pdf', now(), ${id})`
  const body = { type: 'doc', content: [{ type: 'attachment', attrs: { fileId: file, name: 'plan.pdf', kind: 'file' } }] }
  const at = async () =>
    (
      await owner()<
        { origin_id: string | null; gone: boolean }[]
      >`select origin_id, deleted_at is not null as gone from file where id = ${file}`
    )[0]!
  const first = await say(b, body)
  assert.deepEqual({ ...(await at()) }, { origin_id: first, gone: false })
  assert.equal((await call('POST', `/api/messages/${first}/unsend`, b)).status, 200)
  assert.deepEqual({ ...(await at()) }, { origin_id: null, gone: false })
  const second = await say(b, body)
  assert.deepEqual({ ...(await at()) }, { origin_id: second, gone: false })
  assert.equal((await call('DELETE', `/api/messages/${second}`, b)).status, 200)
  assert.equal((await at()).gone, true)
})

test('nobody else’s, not through a token, not from another workspace, and not after its moment', async () => {
  const { boss, ws, b, o, say, calling, notes, listed } = await room()
  const m = await say(b, calling)
  assert.equal((await call('POST', `/api/messages/${m}/unsend`, o)).status, 403)
  /* The owner may delete anybody's here, and unsend nobody's. */
  const theirs = await say(o, words({ type: 'text', text: 'Theirs' }))
  assert.equal((await call('POST', `/api/messages/${theirs}/unsend`, b)).status, 403)
  const token = await issueApiToken(boss.ctx.actorId, ws, 'Unsend')
  assert.equal((await call('POST', `/api/messages/${m}/unsend`, token)).status, 403)
  const stranger = await makeOwner()
  const s = await bearerFor(stranger.ctx.actorId, stranger.workspaceId)
  assert.equal((await call('POST', `/api/messages/${m}/unsend`, s)).status, 404)
  await owner()`update message set created_at = now() - interval '21 seconds' where id = ${m}`
  const late = await call('POST', `/api/messages/${m}/unsend`, b)
  assert.deepEqual([late.status, codeOf(late.body)], [409, 'too_late'])
  assert.equal(await listed(m), true)
  assert.equal((await notes()).length, 1)
})
