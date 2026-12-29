import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { addPerson, asTableOwner, bearerFor, closeDb, makeOwner, makeProject, severalOn } from './helpers.js'

after(async () => {
  await closeDb()
})

/*
 * Two people changing one task at once — `docs/specs/task-screen.md`, "Two
 * people in one description". What each sends is what they changed; what
 * the other wrote meanwhile stays.
 */
type J = Record<string, unknown>
async function rest(token: string, method: string, path: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as J }
}
const p = (text: string): J => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) })
const doc = (...lines: string[]): J => ({ type: 'doc', content: lines.map(p) })
const linesOf = (body: unknown): string[] =>
  ((body as { content?: { content?: { text?: string }[] }[] } | null)?.content ?? []).map((b) =>
    (b.content ?? []).map((c) => c.text ?? '').join(''),
  )

async function world(body?: J) {
  const owner = await makeOwner()
  const project = await makeProject(owner.ctx, owner.workspaceId, 'Website')
  const made = await rest(owner.token, 'POST', `/api/projects/${project}/tasks`, { title: 'Fix the menu', ...(body ? { body } : {}) })
  assert.ok(made.status < 300, JSON.stringify(made.body))
  const id = ((made.body.task as { id: string } | undefined)?.id ?? made.body.id) as string
  const read = async () => (await rest(owner.token, 'GET', `/api/tasks/${id}`)).body.task as J & { body: J | null; updated_at: string }
  const wrote = async () =>
    asTableOwner()<{ n: number }[]>`select count(*)::int as n from activity_event where object_id = ${id} and action = 'task.update'`.then(
      (r) => r[0]!.n,
    )
  const patch = (sent: J) => rest(owner.token, 'PATCH', `/api/tasks/${id}`, sent)
  return { owner, project, id, read, wrote, patch }
}

test('two people in different paragraphs: both changes are there', async () => {
  const w = await world(doc('One', 'Two', 'Three'))
  const base = (await w.read()).body
  assert.equal((await w.patch({ body: doc('One, hers', 'Two', 'Three'), base_body: base })).status, 200)
  const his = await w.patch({ body: doc('One', 'Two', 'Three, his'), base_body: base })
  assert.equal(his.status, 200)
  assert.equal(his.body.conflicts, 0)
  assert.deepEqual(linesOf(his.body.body), ['One, hers', 'Two', 'Three, his'], 'the answer says what the description is now')
  assert.deepEqual(linesOf((await w.read()).body), ['One, hers', 'Two', 'Three, his'])
})

test('two people in one paragraph: the first stays, and the second is told', async () => {
  const w = await world(doc('Shared', 'Other'))
  const base = (await w.read()).body
  await w.patch({ body: doc('Shared, hers', 'Other'), base_body: base })
  const his = await w.patch({ body: doc('Shared, his', 'Other', 'And a new line'), base_body: base })
  assert.equal(his.status, 200)
  assert.equal(his.body.conflicts, 1)
  assert.deepEqual(linesOf(his.body.body), ['Shared, hers', 'Other', 'And a new line'], 'what is not in dispute goes in')
})

test('a description there was none of, and one emptied', async () => {
  const w = await world()
  for (const base_body of [null, {}, doc('')]) {
    const r = await w.patch({ body: doc('First'), base_body })
    assert.equal(r.status, 200)
    assert.deepEqual(linesOf((await w.read()).body).filter(Boolean), ['First'], JSON.stringify(base_body))
    await w.patch({ body: doc('') })
  }
  const two = await world()
  await two.patch({ body: doc('Hers'), base_body: null })
  await two.patch({ body: doc('His'), base_body: null })
  assert.deepEqual(linesOf((await two.read()).body).sort(), ['Hers', 'His'], 'two first lines written at once are both kept')
})

test('a save that changes nothing writes nothing: no line in the feed, the clock where it was', async () => {
  const w = await world(doc('One', 'Two'))
  const before = await w.read()
  const n = await w.wrote()
  const same = await w.patch({ body: before.body, base_body: before.body })
  assert.equal(same.status, 200)
  assert.equal(same.body.conflicts, 0)
  assert.deepEqual(same.body.body, before.body)
  assert.equal((await w.read()).updated_at, before.updated_at)
  assert.equal(await w.wrote(), n)
  await w.patch({ body: doc('One, hers', 'Two'), base_body: before.body })
  const after = await w.read()
  const lost = await w.patch({ body: doc('One, his', 'Two'), base_body: before.body })
  assert.equal(lost.body.conflicts, 1)
  assert.equal((await w.read()).updated_at, after.updated_at, 'nothing of it went in, so nothing is written')
  /* Sent beside something else, the something else is still done. */
  const both = await w.patch({ title: 'Renamed', body: after.body, base_body: after.body })
  assert.equal(both.status, 200)
  assert.equal((await w.read()).title, 'Renamed')
})

test('what is stored is what the editor wrote: no block is given a name of its own', async () => {
  const w = await world(doc('One', 'Two'))
  const base = (await w.read()).body
  await w.patch({ body: doc('One, hers', 'Two'), base_body: base })
  await w.patch({ body: doc('One', 'Two', 'Three'), base_body: base })
  assert.deepEqual((await w.read()).body, doc('One, hers', 'Two', 'Three'))
})

test('a base without a body, or beside a clock or edits, is refused', async () => {
  const w = await world(doc('One'))
  const { body, updated_at } = await w.read()
  for (const sent of [
    { base_body: body },
    { title: 'x', base_body: body },
    { body: doc('Two'), base_body: body, base_updated_at: updated_at },
    { edits: [{ old: 'One', new: 'Two' }], base_body: body },
    { body: doc('Two'), base_body: 'One' },
    { body: doc('Two'), base_body: [doc('One')] },
  ])
    assert.equal((await w.patch(sent)).status, 400, JSON.stringify(sent))
  assert.deepEqual(linesOf((await w.read()).body), ['One'])
})

test('a description stays under a page, however it is sent', async () => {
  const w = await world(doc('One'))
  const big = 'x'.repeat(700_000)
  const base = (await w.read()).body
  const fits = await w.patch({ body: doc('One', big), base_body: base })
  assert.equal(fits.status, 200, 'its base beside it does not count against it')
  const over = await w.patch({ body: doc('One', 'y'.repeat(700_000)), base_body: base })
  assert.equal(over.status, 413, 'two that fit alone do not fit together')
  assert.equal((await w.patch({ body: doc('z'.repeat(1_100_000)) })).status, 413)
  assert.equal((await w.patch({ body: doc('z'.repeat(1_100_000)), base_body: base })).status, 413)
  assert.deepEqual(linesOf((await w.read()).body), ['One', big])
})

test('a base gives nobody a right they did not have, and tells them nothing', async () => {
  const w = await world(doc('Secret plan'))
  const stranger = await makeOwner()
  const outsider = await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [])
  for (const token of [stranger.token, await bearerFor(outsider.actorId, w.owner.workspaceId)]) {
    const r = await rest(token, 'PATCH', `/api/tasks/${w.id}`, { body: doc('Mine'), base_body: doc('Guess') })
    assert.equal(r.status, 404)
    assert.ok(!JSON.stringify(r.body).includes('Secret'))
  }
  assert.deepEqual(linesOf((await w.read()).body), ['Secret plan'])
})

test('somebody named in a merged description is told once, by the one who named them', async () => {
  const w = await world(doc('One', 'Two'))
  const ben = await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [w.project])
  const base = (await w.read()).body
  await w.patch({ body: doc('One, hers', 'Two'), base_body: base })
  const named = {
    type: 'doc',
    content: [p('One'), { type: 'paragraph', content: [{ type: 'mention', attrs: { id: ben.actorId, label: 'Ben' } }] }],
  }
  const told = () =>
    asTableOwner()<{ n: number }[]>`
      select count(*)::int as n from notification where actor_id = ${ben.actorId} and object_id = ${w.id}`.then((r) => r[0]!.n)
  const r = await w.patch({ body: named, base_body: base })
  assert.equal(r.status, 200)
  assert.equal(await told(), 1)
  await w.patch({ body: doc('One, hers and more'), base_body: doc('One, hers') })
  assert.equal(await told(), 1)
})

test('labels and people put on from two screens at once are both there', async () => {
  const w = await world(doc('One'))
  await severalOn(w.project)
  const ben = await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [w.project])
  const label = async (name: string) =>
    (await rest(w.owner.token, 'POST', `/api/projects/${w.project}/labels`, { name })).body as { id?: string; label?: { id: string } }
  const [a, b] = [await label('Bug'), await label('Design')].map((l) => l.label?.id ?? l.id!)
  await w.patch({ labels_add: [a] })
  await w.patch({ labels_add: [b] })
  await w.patch({ assignee_ids_add: [w.owner.ctx.actorId] })
  await w.patch({ assignee_ids_add: [ben.actorId] })
  const now = await w.read()
  assert.deepEqual((now.labels as { id: string }[]).map((l) => l.id).sort(), [a, b].sort())
  assert.deepEqual([...(now.assignee_ids as string[])].sort(), [w.owner.ctx.actorId, ben.actorId].sort())
  await w.patch({ labels_remove: [a], assignee_ids_remove: [ben.actorId] })
  const then = await w.read()
  assert.deepEqual(
    (then.labels as { id: string }[]).map((l) => l.id),
    [b],
  )
  assert.deepEqual(then.assignee_ids, [w.owner.ctx.actorId])
})
