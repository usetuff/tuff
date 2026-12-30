import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { closeDb, uuidv7, makeOwner, addPerson, makeProject, bearerFor, asTableOwner, stamp } from './helpers.js'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { edition } from '../src/edition.js'
import { issueApiToken } from '../src/auth/flows.js'

/*
 * A message forwarded to another room:
 * what arrives, whose it is afterwards, and what a reader who may not open
 * the room it came from is told about that room, which is nothing.
 */

after(async () => {
  await closeRealtime()
  await closeDb()
})

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
type Any = Record<string, any>

async function call(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: Any; text: string }> {
  const r = await app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : {}, text }
}

async function upload(token: string, room: string, name: string): Promise<string> {
  const form = new FormData()
  form.set('file', new File([Buffer.from(PNG, 'base64')], name, { type: 'image/png' }))
  const r = await app.request(`/api/conversations/${room}/uploads`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  })
  assert.equal(r.status, 201)
  return ((await r.json()) as { id: string }).id
}

const para = (...content: unknown[]) => ({ type: 'paragraph', content })
const text = (t: string) => ({ type: 'text', text: t })
const doc = (...content: unknown[]) => ({ type: 'doc', content })
const words = (t: string) => doc(para(text(t)))

async function say(token: string, room: string, body: unknown, more: object = {}): Promise<string> {
  const r = await call(token, 'POST', `/conversations/${room}/messages`, { body, ...more })
  assert.equal(r.status, 201, r.text)
  return r.body.id
}
const forward = (token: string, id: string, to: string, more: object = {}) =>
  call(token, 'POST', `/messages/${id}/forward`, { conversation_id: to, ...more })
const last = async (token: string, room: string): Promise<Any> => {
  const r = await call(token, 'GET', `/conversations/${room}/messages`)
  assert.equal(r.status, 200, r.text)
  return r.body.messages.at(-1)
}

/**
 * An owner and Lee in a closed channel with a name worth hiding, and a
 * general one Kim reads too, who is not in the first.
 */
async function setUp() {
  const { ctx, workspaceId, token } = await makeOwner()
  const p = await makeProject(ctx, workspaceId, 'Acme')
  const lee = await addPerson(ctx, workspaceId, 'member', [p])
  const kim = await addPerson(ctx, workspaceId, 'member', [p])
  const secret = `layoffs-${stamp().slice(-6)}`
  const closed = await call(token, 'POST', `/projects/${p}/conversations`, { name: secret, member_ids: [lee.actorId] })
  assert.equal(closed.status, 201, closed.text)
  const open = await call(token, 'POST', `/projects/${p}/conversations`, { name: `all-${stamp().slice(-6)}` })
  assert.equal(open.status, 201, open.text)
  const asLee = await bearerFor(lee.actorId, workspaceId)
  const asKim = await bearerFor(kim.actorId, workspaceId)
  assert.equal((await call(asKim, 'GET', `/conversations/${closed.body.id}`)).status === 200, false, 'Kim is not in it')
  return { ctx, workspaceId, token, p, lee, kim, asLee, asKim, secret, closed: closed.body.id as string, open: open.body.id as string }
}

test('what is forwarded says who said it, when, and where to whoever may go there', async () => {
  const s = await setUp()
  const id = await say(s.asLee, s.closed, words('the price is forty'))
  const [was] = await asTableOwner()<{ created_at: Date }[]>`select created_at from message where id = ${id}`
  const sent = uuidv7()
  const r = await forward(s.token, id, s.open, { id: sent, note: words('worth a look') })
  assert.equal(r.status, 201, r.text)
  assert.deepEqual(r.body, { id: sent, conversation_id: s.open })

  const mine = await last(s.token, s.open)
  assert.equal(mine.id, sent)
  assert.equal(mine.author_id, s.ctx.actorId)
  assert.deepEqual(mine.body, words('worth a look'))
  assert.equal(mine.forwarded.author_id, s.lee.actorId)
  assert.deepEqual(mine.forwarded.body, words('the price is forty'))
  assert.equal(new Date(mine.forwarded.at).getTime(), was!.created_at.getTime())
  assert.deepEqual(
    { id: mine.forwarded.from.message_id, room: mine.forwarded.from.conversation_id, name: mine.forwarded.from.name },
    { id, room: s.closed, name: s.secret },
  )
  assert.equal(
    (await call(s.token, 'POST', `/messages/${id}/forward`, { conversation_id: s.open, id: sent })).status,
    409,
    'that id is taken',
  )

  // By itself, as the room answers it.
  const one = await call(s.token, 'GET', `/messages/${sent}`)
  assert.equal(one.body.message.forwarded.from.message_id, id)
})

test('a reader who is not in the room is told nothing of it, in any answer', async () => {
  const s = await setUp()
  const word = `forty${stamp().slice(-6)}`
  const id = await say(s.asLee, s.closed, words(word))
  const root = await say(s.token, s.open, words('root'))
  const r = await forward(s.token, id, s.open, {
    note: doc(para(text('see '), { type: 'mention', attrs: { id: s.kim.actorId, label: 'Kim' } })),
  })
  assert.equal(r.status, 201, r.text)
  await say(s.asKim, s.open, words('thanks'), { parent_id: r.body.id })
  await say(s.token, s.open, words('and'), { parent_id: r.body.id })

  const kims = [
    await call(s.asKim, 'GET', `/conversations/${s.open}/messages`),
    await call(s.asKim, 'GET', `/conversations/${s.open}/messages?thread=${r.body.id}`),
    await call(s.asKim, 'GET', `/conversations/${s.open}/messages?q=${word}`),
    await call(s.asKim, 'GET', `/messages/${r.body.id}`),
    await call(s.asKim, 'GET', '/threads'),
    await call(s.asKim, 'GET', '/inbox'),
    await call(s.asKim, 'GET', `/search?type=message&q=${word}`),
    await call(s.asKim, 'GET', '/me/export'),
  ]
  for (const [i, k] of kims.entries()) {
    assert.equal(k.status, 200, `${i}: ${k.text}`)
    assert.ok(!k.text.includes(s.secret), `answer ${i} names the room`)
    assert.ok(!k.text.includes(s.closed), `answer ${i} has the room's id`)
    assert.ok(!k.text.includes(id), `answer ${i} has the original's id`)
  }
  assert.equal(kims[3]!.body.message.forwarded.from, null)
  assert.equal(kims[3]!.body.message.forwarded.author_name.length > 0, true)
  assert.ok(kims[2]!.text.includes(word), 'and it is found by its words')
  assert.ok(kims[5]!.text.includes(r.body.id), 'named in the note')
  assert.equal((await call(s.asKim, 'GET', `/messages/${id}`)).status, 404, 'the link answers as any does')

  // Nor does the row: whatever reads it later finds no name there.
  const [row] = await asTableOwner()<{ all: string }[]>`select to_jsonb(m)::text as all from message m where id = ${r.body.id}`
  assert.ok(!row!.all.includes(s.secret) && !row!.all.includes(s.closed))
  assert.ok(root)
})

test('two people talking are said to nobody else', async () => {
  const s = await setUp()
  const dm = await call(s.token, 'POST', '/conversations/direct', { actor_ids: [s.lee.actorId] })
  const id = await say(s.token, dm.body.id, words('between us'))
  assert.equal((await forward(s.asKim, id, s.open)).status, 404, 'Kim cannot forward what Kim cannot read')
  const r = await forward(s.token, id, s.open)
  assert.equal(r.status, 201, r.text)
  const kims = await call(s.asKim, 'GET', `/messages/${r.body.id}`)
  assert.equal(kims.body.message.forwarded.from, null)
  assert.ok(!kims.text.includes(s.lee.actorId) && !kims.text.includes(dm.body.id))
  const lees = await call(s.asLee, 'GET', `/messages/${r.body.id}`)
  assert.deepEqual(
    { channel: lees.body.message.forwarded.from.channel, name: lees.body.message.forwarded.from.name },
    { channel: false, name: null },
  )
})

test('its files open for the new room, and the original’s rights are not wider', async () => {
  const s = await setUp()
  const file = await upload(s.asLee, s.closed, 'plan.png')
  const id = await say(
    s.asLee,
    s.closed,
    doc(para(text('here')), { type: 'attachment', attrs: { fileId: file, name: 'plan.png', kind: 'image' } }),
  )
  assert.equal((await call(s.asKim, 'GET', `/files/${file}/url`)).status, 404)
  const r = await forward(s.token, id, s.open)
  assert.equal(r.status, 201, r.text)
  const copy = (await call(s.asKim, 'GET', `/messages/${r.body.id}`)).body.message.forwarded.body.content[1].attrs.fileId
  assert.notEqual(copy, file)
  assert.equal((await call(s.asKim, 'GET', `/files/${copy}/url`)).status, 200)
  assert.equal((await call(s.asKim, 'GET', `/files/${file}/url`)).status, 404, 'the original stays where it was')

  const owner = asTableOwner()
  const [o] = await owner<Any[]>`select author_id, conversation_id, storage_key, origin_id from file where id = ${file}`
  const [n] = await owner<Any[]>`select author_id, conversation_id, storage_key, origin_id from file where id = ${copy}`
  assert.deepEqual(
    [o!.author_id, o!.conversation_id, o!.origin_id, n!.author_id, n!.conversation_id, n!.origin_id],
    [s.lee.actorId, s.closed, id, s.ctx.actorId, s.open, r.body.id],
  )
  assert.equal(o!.storage_key, n!.storage_key, 'one set of bytes')

  // The original gone, with its file: this one still opens, and says no room to anybody.
  assert.equal((await call(s.asLee, 'DELETE', `/messages/${id}`)).status, 200)
  assert.equal((await call(s.asKim, 'GET', `/files/${copy}/url`)).status, 200)
  const after = await call(s.token, 'GET', `/messages/${r.body.id}`)
  assert.equal(after.body.message.forwarded.from, null)
  assert.equal(after.body.message.forwarded.body.content[0].content[0].text, 'here')

  // And deleted, the forward takes its own copy with it.
  assert.equal((await call(s.token, 'DELETE', `/messages/${r.body.id}`)).status, 200)
  assert.equal((await call(s.asKim, 'GET', `/files/${copy}/url`)).status, 404)
  const [gone] = (await call(s.asKim, 'GET', `/conversations/${s.open}/messages`)).body.messages.filter((m: Any) => m.id === r.body.id)
  assert.ok(!gone || gone.forwarded === null)
})

test('nobody forwards with it a file they cannot open', async () => {
  const s = await setUp()
  const file = await upload(s.asLee, s.closed, 'pay.png')
  /* Kim, who may not open it, writes its id into a message of their own. */
  const planted = await say(
    s.asKim,
    s.open,
    doc(para(text('look')), { type: 'attachment', attrs: { fileId: file, name: 'pay.png', kind: 'image' } }),
  )
  const only = await say(s.asKim, s.open, doc({ type: 'attachment', attrs: { fileId: file, name: 'pay.png', kind: 'image' } }))
  const r = await forward(s.asKim, planted, s.open)
  assert.equal(r.status, 201, r.text)
  assert.deepEqual((await last(s.asKim, s.open)).forwarded.body, words('look'))
  assert.equal((await forward(s.asKim, only, s.open)).status, 400, 'nothing is left of it')
  const copies =
    await asTableOwner()`select 1 from file f join file o on o.storage_key = f.storage_key where o.id = ${file} and f.id <> ${file}`
  assert.equal(copies.length, 0)
})

test('neither an edit of the original nor of the note changes what was forwarded', async () => {
  const s = await setUp()
  const id = await say(s.asLee, s.closed, words('first words'))
  const r = await forward(s.token, id, s.open, { note: words('note') })
  assert.equal((await call(s.asLee, 'PATCH', `/messages/${id}`, { body: words('other words') })).status, 200)
  assert.equal((await call(s.token, 'PATCH', `/messages/${r.body.id}`, { body: words('new note') })).status, 200)
  const m = await last(s.asKim, s.open)
  assert.deepEqual([m.body, m.forwarded.body], [words('new note'), words('first words')])
  await assert.rejects(
    asTableOwner()`update message set forwarded = jsonb_set(forwarded, '{at}', '"2020-01-01T00:00:00Z"') where id = ${r.body.id}`,
    /not changed/,
  )
  assert.equal((await call(s.token, 'POST', `/messages/${r.body.id}/unsend`)).status, 409)
})

test('a forward passed on is the first message, without the note between', async () => {
  const s = await setUp()
  const id = await say(s.asLee, s.closed, words('the first'))
  const one = await forward(s.token, id, s.open, { note: words('for our eyes') })
  const dm = await call(s.asKim, 'POST', '/conversations/direct', { actor_ids: [s.lee.actorId] })
  const two = await forward(s.asKim, one.body.id, dm.body.id)
  assert.equal(two.status, 201, two.text)
  const lees = await call(s.asLee, 'GET', `/messages/${two.body.id}`)
  assert.ok(!lees.text.includes('for our eyes'))
  assert.equal(lees.body.message.forwarded.author_id, s.lee.actorId)
  assert.equal(lees.body.message.forwarded.from.message_id, id, 'Lee is in the room it was said in')
  const kims = await call(s.asKim, 'GET', `/messages/${two.body.id}`)
  assert.equal(kims.body.message.forwarded.from, null, 'and Kim, who passed it on, is not')
})

test('somebody named in it is not told again, and the task it names keeps its title to itself', async () => {
  const s = await setUp()
  const hidden = await makeProject(s.ctx, s.workspaceId, 'Hidden')
  const lists = await call(s.token, 'GET', `/projects/${hidden}/tasks`)
  assert.equal(lists.status, 200)
  const title = `Sell the company ${stamp().slice(-5)}`
  const task = await call(s.token, 'POST', `/projects/${hidden}/tasks`, { title })
  assert.equal(task.status, 201, task.text)
  const mine = await call(s.token, 'POST', '/conversations/direct', { actor_ids: [s.lee.actorId] })
  const id = await say(
    s.token,
    mine.body.id,
    doc(
      para(
        text('about '),
        { type: 'taskref', attrs: { id: task.body.id, title, number: 7, key: 'HID' } },
        { type: 'docref', attrs: { id: uuidv7(), title: 'A private title', number: 8 } },
        { type: 'mention', attrs: { id: s.kim.actorId, label: 'Kim' } },
      ),
    ),
  )
  const r = await forward(s.token, id, s.open)
  assert.equal(r.status, 201, r.text)
  const kims = await call(s.asKim, 'GET', `/messages/${r.body.id}`)
  assert.ok(!kims.text.includes(title) && !kims.text.includes('A private title') && !kims.text.includes(task.body.id), kims.text)
  assert.ok(kims.text.includes('HID-7'))
  const notes = await call(s.asKim, 'GET', '/inbox')
  assert.equal(notes.status, 200, notes.text)
  assert.ok(!notes.text.includes(r.body.id), 'Kim was named by the first message, not by this one')
})

test('who may not: another workspace, a room they are not in, a token, somebody removed', async () => {
  const s = await setUp()
  const other = await makeOwner()
  const theirs = await makeProject(other.ctx, other.workspaceId, 'Theirs')
  const away = await call(other.token, 'POST', `/projects/${theirs}/conversations`, { name: `away-${stamp().slice(-6)}` })
  const id = await say(s.asLee, s.closed, words('ours'))
  const said = await say(s.asKim, s.open, words('kim said'))

  assert.equal((await forward(other.token, id, away.body.id)).status, 404, 'a message of another workspace')
  assert.equal((await forward(s.token, id, away.body.id)).status, 404, 'a room of another workspace')
  assert.equal((await forward(s.asKim, id, s.open)).status, 404, 'out of a room they are not in')
  assert.equal((await forward(s.asKim, said, s.closed)).status, 404, 'into a room they are not in')
  assert.equal((await forward(s.asKim, uuidv7(), s.open)).status, 404)
  assert.equal((await forward(s.asKim, 'nonsense', s.open)).status, 404)

  const token = await issueApiToken(s.ctx.actorId, s.workspaceId, 'a tool')
  assert.equal((await forward(token, id, s.open)).status, 403, 'a token')
  assert.equal((await forward(token, uuidv7(), s.open)).status, 403, 'which learns nothing by asking')

  assert.equal((await call(s.asLee, 'DELETE', `/messages/${id}`)).status, 200)
  assert.equal((await forward(s.token, id, s.open)).status, 404, 'one deleted')

  assert.equal((await call(s.token, 'DELETE', `/people/${s.kim.actorId}`)).status, 200)
  assert.ok([401, 403, 404].includes((await forward(s.asKim, said, s.open)).status), 'somebody removed')
  const none = await asTableOwner()`select 1 from message where forwarded_from = any(${[id, said]}::uuid[])`
  assert.equal(none.length, 0)
})

const pic = (fileId: string, name = 'pay.png') => ({ type: 'attachment', attrs: { fileId, name, kind: 'image' } })
const copiesOf = (file: string) =>
  asTableOwner()`select f.conversation_id from file f join file o on o.storage_key = f.storage_key where o.id = ${file} and f.id <> ${file}`

test('a file somebody only named is not carried out to them by a colleague who may open it', async () => {
  const s = await setUp()
  const owner = asTableOwner()

  /* A closed channel's: Kim is not in it, and Lee is. */
  const closed = await upload(s.asLee, s.closed, 'closed.png')
  await say(s.asLee, s.closed, doc(pic(closed)))

  /* Another project's, which Lee is on. */
  const hidden = await makeProject(s.ctx, s.workspaceId, 'Hidden')
  await owner`insert into project_member (id, workspace_id, project_id, actor_id) values (gen_random_uuid(), ${s.workspaceId}, ${hidden}, ${s.lee.actorId})`
  const form = new FormData()
  form.set('file', new File([Buffer.from(PNG, 'base64')], 'other.png', { type: 'image/png' }))
  const up = await app.request(`/api/projects/${hidden}/uploads`, {
    method: 'POST',
    headers: { authorization: `Bearer ${s.asLee}` },
    body: form,
  })
  assert.equal(up.status, 201)
  const other = ((await up.json()) as { id: string }).id

  /* A picture in a document of Lee's that nobody else reads. */
  const draft = await call(s.asLee, 'POST', `/projects/${s.p}/files`, { name: 'Draft', body: words('mine'), audience: 'author' })
  assert.equal(draft.status, 201, draft.text)
  const into = new FormData()
  into.set('file', new File([Buffer.from(PNG, 'base64')], 'draft.png', { type: 'image/png' }))
  const held = await app.request(`/api/projects/${s.p}/uploads?into=${draft.body.id}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${s.asLee}` },
    body: into,
  })
  assert.equal(held.status, 201)
  const draftPic = ((await held.json()) as { id: string }).id

  const all = [closed, other, draftPic]
  for (const f of all) {
    assert.equal((await call(s.asLee, 'GET', `/files/${f}/url`)).status, 200, 'Lee opens it')
    assert.equal((await call(s.asKim, 'GET', `/files/${f}/url`)).status, 404, 'and Kim does not')
  }

  /* Kim plants the three, in the open channel and in a direct chat with Lee. */
  const dm = await call(s.asKim, 'POST', '/conversations/direct', { actor_ids: [s.lee.actorId] })
  for (const room of [s.open, dm.body.id]) {
    const planted = await say(s.asKim, room, doc(para(text('see these')), ...all.map((f) => pic(f))))
    const r = await forward(s.asLee, planted, s.open)
    assert.equal(r.status, 201, r.text)
    const got = await call(s.asKim, 'GET', `/messages/${r.body.id}`)
    assert.deepEqual(got.body.message.forwarded.body, words('see these'))
    /* And as a forward of a forward. */
    const again = await forward(s.asLee, r.body.id, dm.body.id)
    assert.equal(again.status, 201, again.text)
  }
  /* In the forwarder's note it is the forwarder's own words, and no copy either. */
  const plain = await say(s.asKim, s.open, words('plain'))
  assert.equal((await forward(s.asLee, plain, s.open, { note: doc(pic(closed)) })).status, 201)
  for (const f of all) assert.equal((await copiesOf(f)).length, 0, 'no copy of it anywhere')
})

test('a forward passed on brings its own copies of the files', async () => {
  const s = await setUp()
  const file = await upload(s.asLee, s.closed, 'plan.png')
  const id = await say(s.asLee, s.closed, doc(pic(file)))
  const one = await forward(s.token, id, s.open)
  assert.equal(one.status, 201, one.text)
  const dm = await call(s.asKim, 'POST', '/conversations/direct', { actor_ids: [s.lee.actorId] })
  const two = await forward(s.asKim, one.body.id, dm.body.id)
  assert.equal(two.status, 201, two.text)
  const copy = (await call(s.asKim, 'GET', `/messages/${two.body.id}`)).body.message.forwarded.body.content[0].attrs.fileId
  assert.equal((await call(s.asKim, 'GET', `/files/${copy}/url`)).status, 200)
  assert.deepEqual(new Set((await copiesOf(file)).map((f) => f.conversation_id)), new Set([s.open, dm.body.id]))
})

test('a quote in it does not say which room it was: its link and any other address of a chat are cut', async () => {
  const s = await setUp()
  const quotedId = await say(s.asLee, s.closed, words('the price is forty'))
  const tail = `/chat/${s.closed}/${quotedId}`
  const link = (t: string, href: string) => ({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href } }] })
  /* As `quoteOf` writes it, and the other ways an address is written. */
  const body = doc(
    {
      type: 'blockquote',
      content: [
        para(
          { type: 'text', text: 'Lee', marks: [{ type: 'bold' }] },
          text(' · '),
          link('View message', `https://usetuff.com/acme${tail}`),
        ),
        para(text('the price is forty')),
      ],
    },
    para(link('relative', `/acme${tail}`), link(' own domain', `https://work.acme.example/acme${tail}?beside=${s.closed}`)),
    para(link('beside', `https://usetuff.com/acme/my?beside=${s.closed}`), link(' encoded', `/acme%2Fchat%2F${s.closed}`)),
    para(link('project', `/acme/site/messages/${s.closed}/shared`), link(' kept', 'https://example.com/a?b=1')),
    para(text(`typed https://usetuff.com/acme${tail} and /acme${tail}, ok; room ${s.closed}`)),
    { type: 'preview', attrs: { url: `https://usetuff.com/acme${tail}`, title: s.secret } },
    { type: 'preview', attrs: { url: 'https://example.com/a', title: 'Kept' } },
  )
  const id = await say(s.token, s.closed, body)
  const r = await forward(s.token, id, s.open)
  assert.equal(r.status, 201, r.text)
  const kims = await call(s.asKim, 'GET', `/messages/${r.body.id}`)
  for (const no of [s.closed, quotedId, id, s.secret]) assert.ok(!kims.text.includes(no), `${no} in ${kims.text}`)
  for (const yes of [
    'View message',
    'the price is forty',
    'relative',
    'own domain',
    'beside',
    'encoded',
    'https://example.com/a?b=1',
    'Kept',
    'and ',
    'ok; room',
  ])
    assert.ok(kims.text.includes(yes), `${yes} kept`)
  const [row] = await asTableOwner()<Any[]>`select forwarded::text as f, forwarded_said as said from message where id = ${r.body.id}`
  assert.ok(!row!.f.includes(s.closed) && !row!.said.includes(s.closed), 'nor in the row')

  /* Within the room it says nothing the reader does not know, and stays. */
  const home = await forward(s.token, id, s.closed)
  assert.ok((await call(s.asLee, 'GET', `/messages/${home.body.id}`)).text.includes(tail))
})

test('a note is as long as a message may be, and no longer', async () => {
  const s = await setUp()
  const id = await say(s.asLee, s.open, words('short'))
  for (const kb of [130, 300, 600]) {
    const r = await forward(s.token, id, s.open, { note: words('x'.repeat(kb * 1024)) })
    assert.deepEqual([r.status, r.body.error?.code], [413, 'too_large'], `${kb} KB`)
  }
  assert.equal((await forward(s.token, id, s.open, { note: words('x'.repeat(100 * 1024)) })).status, 201)
})

test('a workspace out of storage is told so, and nothing is written', { skip: !edition.ceilings }, async () => {
  const s = await setUp()
  const file = await upload(s.asLee, s.closed, 'plan.png')
  const id = await say(s.asLee, s.closed, doc(para(text('here')), pic(file)))
  const bare = await say(s.asLee, s.closed, words('no files'))
  /* A file of a petabyte, which no plan has room for a second of. */
  await asTableOwner()`update file set size_bytes = 1000000000000000 where id = ${file}`
  const r = await forward(s.token, id, s.open)
  assert.deepEqual([r.status, r.body.error?.code], [413, 'limit'], r.text)
  assert.equal((await forward(s.token, bare, s.open)).status, 201, 'words weigh nothing')
  assert.equal((await copiesOf(file)).length, 0)
  assert.equal((await asTableOwner()`select 1 from message where forwarded_from = ${id}`).length, 0)
})

test('it is found by the words, the file and the link it forwards, old ones too, and shown among the room’s links', async () => {
  const s = await setUp()
  const file = await upload(s.asLee, s.closed, 'plan.png')
  const word = `quartz${stamp().slice(-6)}`
  const id = await say(s.asLee, s.closed, doc(para(text(`${word} https://example.com/${word}`)), pic(file)))
  const r = await forward(s.token, id, s.open, { note: words('look at this') })
  for (const q of [`q=${word}`, `q=look at this&has=file`, `q=look at this&has=link`]) {
    const found = await call(s.asKim, 'GET', `/search?type=message&${q.replace(/ /g, '%20')}`)
    assert.equal(found.status, 200, found.text)
    assert.ok(found.text.includes(r.body.id), `${q}: ${found.text.slice(0, 300)}`)
  }
  assert.ok((await call(s.asKim, 'GET', `/conversations/${s.open}/messages?q=${word}`)).text.includes(r.body.id))
  const links = await call(s.asKim, 'GET', `/conversations/${s.open}/shared?kind=links`)
  assert.deepEqual(
    links.body.items.map((l: Any) => [l.message_id, l.link.href ?? l.link.url]),
    [[r.body.id, `https://example.com/${word}`]],
  )
  const media = await call(s.asKim, 'GET', `/conversations/${s.open}/shared?kind=media`)
  assert.equal(media.body.items[0].message_id, r.body.id)

  /* Past the newest twenty thousand, where the index of words is asked and
     holds only what a message says itself. */
  await asTableOwner()`insert into message (id, workspace_id, conversation_id, author_id, body, created_at)
    select gen_random_uuid(), ${s.workspaceId}, ${s.open}, ${s.ctx.actorId}, ${asTableOwner().json(words('chatter') as never)}, now() + n * interval '1 millisecond'
    from generate_series(1, 20100) n`
  assert.ok((await call(s.asKim, 'GET', `/search?type=message&q=${word}`)).text.includes(r.body.id), 'in the workspace')
  assert.ok((await call(s.asKim, 'GET', `/conversations/${s.open}/messages?q=${word}`)).text.includes(r.body.id), 'in the room')
  assert.ok((await call(s.asKim, 'GET', `/search?type=message&q=${word}&has=file`)).text.includes(r.body.id), 'and narrowed')
  assert.ok(
    !(await call(s.asKim, 'GET', `/search?type=message&q=${word}&from=${s.lee.actorId}`)).text.includes(r.body.id),
    'it is not Lee’s message',
  )
})

test('a task made from it says whose words are whose', async () => {
  const s = await setUp()
  await asTableOwner()`update actor set name = 'Lee' where id = ${s.lee.actorId}`
  const file = await upload(s.asLee, s.closed, 'plan.png')
  const id = await say(s.asLee, s.closed, doc(para(text('the price is forty')), pic(file)))
  const r = await forward(s.token, id, s.open, { note: words('do this') })
  const made = await call(s.token, 'POST', `/messages/${r.body.id}/promote`, { to: 'task', title: 'Price' })
  assert.equal(made.status, 201, made.text)
  const [t] = await asTableOwner()<Any[]>`select body from task where title = 'Price' and workspace_id = ${s.workspaceId}`
  assert.deepEqual(
    t!.body.content.map((n: Any) => n.type),
    ['paragraph', 'blockquote', 'attachment'],
  )
  assert.deepEqual(t!.body.content[0], words('do this').content[0])
  assert.equal(t!.body.content[1].content[0].content[0].text, 'Lee')
  assert.deepEqual(t!.body.content[1].content[1], words('the price is forty').content[0])
})
