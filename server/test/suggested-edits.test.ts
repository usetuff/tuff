import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import * as Y from 'yjs'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { placesOf, type Node } from '../src/mcp/edits.js'
import { bodyOf, carryMarks, carryRich, FRAGMENT } from '../src/yjson.js'
import { addPerson, asTableOwner, bearerFor, closeDb, makeOwner, makeProject, uuidv7, withActor } from './helpers.js'

/*
 * An agent suggests edits to a document and a person accepts or declines
 * each.
 */
after(async () => {
  await closeRealtime()
  await closeDb()
})

type J = Record<string, any>
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = (...lines: string[]) => ({ type: 'doc', content: lines.map(para) })

async function send(method: string, path: string, token: string, body?: unknown): Promise<{ status: number; body: J }> {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as J }
}

async function mcp(token: string, name: string, args: unknown): Promise<{ text: string; isError: boolean }> {
  const r = await app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  const { result } = (await r.json()) as { result: { content: { text: string }[]; isError?: boolean } }
  return { text: result.content[0]!.text, isError: result.isError === true }
}
const json = (s: string) => JSON.parse(s.replace(/<\/?user_content[^>]*>/g, ''))

/** The owner in person, an agent of theirs on one project, and a document there. */
async function world(...lines: string[]) {
  const owner = await makeOwner()
  const project = await makeProject(owner.ctx, owner.workspaceId, 'Website')
  const made = await send('POST', '/api/agents', owner.token, { name: 'Editor', project_ids: [project], reach: 'mcp' })
  assert.ok(made.status < 300, JSON.stringify(made.body))
  const agent = made.body.token as string
  const file = await send('POST', `/api/projects/${project}/files`, owner.token, { name: 'Brief', body: doc(...lines) })
  assert.equal(file.status, 201)
  return { owner, project, agent, file: file.body.id as string }
}

const fileOf = async (token: string, id: string) => (await send('GET', `/api/files/${id}`, token)).body as { file: J; comments: J[] }
/** What the document says, a line a paragraph, its marks aside. */
const saysOf = (body: Node) => (body.content ?? []).map((b) => (b.content ?? []).map((t) => t.text ?? '').join(''))
const says = async (token: string, id: string) => saysOf((await fileOf(token, id)).file.body)
const decide = (token: string, id: string, decision: string) => send('PUT', `/api/comments/${id}/suggestion`, token, { decision })
const suggest = async (token: string, file: string, edits: unknown[], more: J = {}) => {
  const r = await send('POST', `/api/files/${file}/suggestions`, token, { edits, ...more })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return r.body.suggestions as { id: string; old: string; new: string }[]
}

test('an agent suggests three edits, a person accepts one and declines one, and the agent hears both', async () => {
  const w = await world('Ship on Friday to everyone.', 'The team is ready.', 'Call the client first.')
  const before = await fileOf(w.owner.token, w.file)
  const lines = saysOf(before.file.body)

  const read = json((await mcp(w.agent, 'read_doc', { doc_id: w.file })).text)
  const laid = await mcp(w.agent, 'edit_doc', {
    doc_id: w.file,
    base_rev: read.file.rev,
    suggest: true,
    why: 'Monday is a holiday.',
    edits: [
      { old: 'Ship on Friday to', new: 'Ship on Tuesday to' },
      { old: 'is ready', new: 'is nearly ready' },
      { old: 'Call the client first.', new: 'Email the client first.' },
    ],
  })
  assert.equal(laid.isError, false, laid.text)
  const { suggestions, changed } = json(laid.text)
  assert.equal(changed, false)
  /* Narrowed to what differs; words put in stand on the word beside them. */
  assert.deepEqual(
    suggestions.map((s: J) => [s.old, s.new]),
    [
      ['Friday', 'Tuesday'],
      ['is ', 'is nearly '],
      ['Call', 'Email'],
    ],
  )

  /* All three show; the document did not change. */
  const shown = await fileOf(w.owner.token, w.file)
  assert.deepEqual(saysOf(shown.file.body), lines)
  assert.equal(shown.file.version, before.file.version)
  assert.equal(shown.file.rev, before.file.rev)
  assert.equal(shown.file.updated_at, before.file.updated_at)
  assert.equal(shown.comments.length, 3)
  for (const c of shown.comments) {
    assert.equal(c.suggestion.state, 'open')
    assert.equal(c.suggestion.decided_by, null)
    assert.equal(c.on_deleted_text, false)
  }
  assert.deepEqual(shown.comments[0]!.body.content[0].content, [
    { type: 'text', text: 'Friday', marks: [{ type: 'strike' }] },
    { type: 'text', text: ' Tuesday' },
  ])

  const [friday, ready, client] = suggestions as { id: string }[]
  const yes = await decide(w.owner.token, friday!.id, 'accept')
  assert.equal(yes.status, 200, JSON.stringify(yes.body))
  assert.equal(yes.body.suggestion.state, 'accepted')
  assert.equal(yes.body.suggestion.decided_by, w.owner.ctx.actorId)
  assert.equal(yes.body.version, before.file.version + 1)
  const no = await decide(w.owner.token, ready!.id, 'decline')
  assert.equal(no.status, 200)
  assert.equal(no.body.suggestion.state, 'declined')

  /* Only the first place changed. */
  assert.deepEqual(await says(w.owner.token, w.file), ['Ship on Tuesday to everyone.', 'The team is ready.', 'Call the client first.'])
  const now = await fileOf(w.owner.token, w.file)
  assert.deepEqual(Object.fromEntries(now.comments.map((c) => [c.id, [c.suggestion.state, Boolean(c.resolved_at)]])), {
    [friday!.id]: ['accepted', true],
    [ready!.id]: ['declined', true],
    [client!.id]: ['open', false],
  })

  /* The history says the person, and not the agent. */
  const { versions } = (await send('GET', `/api/files/${w.file}/versions`, w.owner.token)).body
  assert.deepEqual(
    versions[0].contributors.map((x: J) => x.actor_id ?? x.id),
    [w.owner.ctx.actorId],
  )

  /* And the agent hears both, where it comes for what was said to it. */
  const heard = json((await mcp(w.agent, 'my_mentions', {})).text) as J[]
  assert.equal(heard.length, 2)
  assert.ok(heard.every((m) => m.file_id === w.file))
  assert.match(heard[0]!.what, /accepted your suggestion$/)
  assert.match(heard[1]!.what, /declined your suggestion$/)
})

test('words changed by hand: Accept says it is out of date and leaves the document alone', async () => {
  const w = await world('Ship on Friday to everyone.', 'Rest on Friday.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'on Friday to', new: 'on Tuesday to' }])
  const hand = await send('PATCH', `/api/files/${w.file}`, w.owner.token, {
    edits: [{ old: 'Friday to everyone', new: 'Thursday to everyone' }],
  })
  assert.equal(hand.status, 200)
  const before = await fileOf(w.owner.token, w.file)

  const r = await decide(w.owner.token, s!.id, 'accept')
  assert.equal(r.status, 409)
  assert.equal(r.body.error.code, 'suggestion_stale')
  assert.equal(r.body.suggestion.state, 'stale')
  const after = await fileOf(w.owner.token, w.file)
  /* "Friday" is still in the second line, and is not what was suggested. */
  assert.deepEqual(saysOf(after.file.body), ['Ship on Thursday to everyone.', 'Rest on Friday.'])
  assert.equal(after.file.version, before.file.version)
  assert.equal(after.file.rev, before.file.rev)
  assert.equal(after.comments[0]!.resolved_at, null)
  assert.match(json((await mcp(w.agent, 'my_mentions', {})).text)[0].what, /out of date/)
  /* Decided: pressing again says so, and it can be resolved as a comment. */
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).body.error.code, 'suggestion_decided')
  assert.equal((await send('PUT', `/api/comments/${s!.id}/resolved`, w.owner.token, { resolved: true })).status, 200)
})

test('a change somewhere else, and one accepted beside it, do not make a suggestion stale', async () => {
  const w = await world('One two three four.', 'Last line.')
  const [a, b] = await suggest(w.agent, w.file, [
    { old: 'two', new: 'TWO and more' },
    { old: 'four', new: '' },
  ])
  assert.equal((await send('PATCH', `/api/files/${w.file}`, w.owner.token, { edits: [{ old: 'One', new: 'Zero' }] })).status, 200)
  assert.equal((await decide(w.owner.token, a!.id, 'accept')).status, 200)
  assert.equal((await decide(w.owner.token, b!.id, 'accept')).status, 200)
  assert.deepEqual(await says(w.owner.token, w.file), ['Zero TWO and more three .', 'Last line.'])
})

test('Accept changes the marked place and not another that says the same', async () => {
  const w = await world('Friday or Friday.')
  const all = await suggest(w.agent, w.file, [{ old: 'Friday', new: 'Monday', all: true }])
  assert.equal(all.length, 2)
  assert.equal((await decide(w.owner.token, all[1]!.id, 'accept')).status, 200)
  assert.deepEqual(await says(w.owner.token, w.file), ['Friday or Monday.'])
})

test('sent again it is the same suggestion; the refusals say why, and lay nothing down', async () => {
  const w = await world('Ship the build.', 'Ship the notes.')
  const [one] = await suggest(w.agent, w.file, [{ old: 'build', new: 'app' }])
  const [again] = await suggest(w.agent, w.file, [{ old: 'the build', new: 'the app' }])
  assert.equal(again!.id, one!.id)
  const [other] = await suggest(w.agent, w.file, [{ old: 'build', new: 'site' }])
  assert.notEqual(other!.id, one!.id)

  const no = async (edits: unknown[], more: J = {}) => {
    const r = await send('POST', `/api/files/${w.file}/suggestions`, w.agent, { edits, ...more })
    return [r.status, r.body.error?.code]
  }
  assert.deepEqual(await no([{ old: 'Ship the', new: 'Send the' }]), [400, 'not_edited'])
  assert.deepEqual(
    await no([
      { old: 'notes', new: 'news' },
      { old: 'nowhere', new: 'x' },
    ]),
    [400, 'not_edited'],
  )
  assert.deepEqual(
    await no([
      { old: 'notes', new: 'news' },
      { old: 'the notes', new: 'a note' },
    ]),
    [400, 'not_edited'],
  )
  assert.deepEqual(await no([{ old: 'notes', new: 'notes' }]), [400, 'not_edited'])
  assert.deepEqual(await no([{ old: 'notes', new: 'x\u0000y' }]), [400, 'invalid'])
  assert.deepEqual(await no([{ old: 'notes', new: 'x', thread: one!.id }]), [400, 'invalid'])
  assert.deepEqual(await no([{ old: 'notes', new: 'news' }], { base_rev: 999 }), [409, 'stale'])
  assert.equal((await fileOf(w.owner.token, w.file)).comments.length, 2)

  /* A link has no words. */
  const link = await send('POST', `/api/projects/${w.project}/files`, w.owner.token, { name: 'Site', url: 'https://example.com' })
  assert.equal(
    (await send('POST', `/api/files/${link.body.id}/suggestions`, w.agent, { edits: [{ old: 'a', new: 'b' }] })).body.error.code,
    'not_document',
  )
})

test('its author takes it back; nobody edits it, resolves it, or decides it twice', async () => {
  const w = await world('Ship the build.')
  const [a, b] = [
    (await suggest(w.agent, w.file, [{ old: 'Ship', new: 'Send' }]))[0]!,
    (await suggest(w.agent, w.file, [{ old: 'build', new: 'app' }]))[0]!,
  ]
  assert.equal((await decide(w.owner.token, a.id, 'withdraw')).status, 403)
  assert.equal((await send('PUT', `/api/comments/${a.id}/resolved`, w.owner.token, { resolved: true })).body.error.code, 'suggestion_open')
  assert.equal(
    (await send('PATCH', `/api/comments/${a.id}`, w.agent, { body: doc('Something harmless') })).body.error.code,
    'suggestion_fixed',
  )

  const back = await mcp(w.agent, 'resolve_comment', { comment_id: a.id })
  assert.equal(back.isError, false, back.text)
  assert.equal(json(back.text).withdrawn, true)
  assert.equal((await decide(w.owner.token, a.id, 'accept')).body.error.code, 'suggestion_decided')
  assert.deepEqual(await says(w.owner.token, w.file), ['Ship the build.'])

  /* A comment that suggests nothing. */
  const plain = await send('POST', `/api/files/${w.file}/comments`, w.owner.token, { body: doc('Hm') })
  assert.equal((await decide(w.owner.token, plain.body.id, 'accept')).body.error.code, 'not_a_suggestion')
  assert.equal((await decide(w.owner.token, b.id, 'accept')).status, 200)
  assert.deepEqual(await says(w.owner.token, w.file), ['Ship the app.'])
})

test('what is suggested is text: no HTML, no Markdown, no mention', async () => {
  const w = await world('Ship the build.')
  const hostile = '<img src=x onerror=alert(1)> **bold** @everyone [x](javascript:alert(1))'
  const [s] = await suggest(w.agent, w.file, [{ old: 'build', new: hostile }], { why: '<script>alert(1)</script>' })
  assert.equal(s!.new, hostile)
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).status, 200)
  const { file } = await fileOf(w.owner.token, w.file)
  assert.deepEqual(saysOf(file.body), [`Ship the ${hostile}.`])
  const nodes = file.body.content[0].content as Node[]
  assert.ok(nodes.every((n) => n.type === 'text' && (n.marks ?? []).every((m) => m.type === 'comment')))
})

/* ------------------------------------------------------------- attacks */

test('ATTACK: another workspace, another project, no right to edit, an agent, a token', async () => {
  const w = await world('Ship on Friday.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'Friday', new: 'Monday' }])
  const edits = [{ old: 'Friday', new: 'Sunday' }]
  const untouched = async () => {
    assert.deepEqual(await says(w.owner.token, w.file), ['Ship on Friday.'])
    const { comments } = await fileOf(w.owner.token, w.file)
    assert.deepEqual(
      comments.map((c) => [c.id, c.suggestion.state]),
      [[s!.id, 'open']],
    )
  }

  /* Another company: neither the document nor the suggestion exists. */
  const stranger = await world('Their own.')
  for (const token of [stranger.owner.token, stranger.agent]) {
    assert.equal((await send('POST', `/api/files/${w.file}/suggestions`, token, { edits })).status, 404)
    for (const d of ['accept', 'decline', 'withdraw']) assert.equal((await decide(token, s!.id, d)).status, 404)
  }

  /* In the workspace, not on the project. */
  const outside = await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [])
  const outsideToken = await bearerFor(outside.actorId, w.owner.workspaceId)
  assert.equal((await send('POST', `/api/files/${w.file}/suggestions`, outsideToken, { edits })).status, 404)
  assert.equal((await decide(outsideToken, s!.id, 'accept')).status, 404)

  /* On the project and may comment, but the document is its author's alone to change. */
  const ben = await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [w.project])
  const benToken = await bearerFor(ben.actorId, w.owner.workspaceId)
  assert.equal((await send('PUT', `/api/files/${w.file}/editors`, w.owner.token, { editors: 'author' })).status, 200)
  for (const d of ['accept', 'decline', 'withdraw']) assert.equal((await decide(benToken, s!.id, d)).status, 403, d)
  /* An answer to a suggestion is not one, and neither is somebody else's word for it. */
  assert.equal((await send('PUT', `/api/comments/${s!.id}/suggestion`, w.owner.token, { decision: 'accepted' })).status, 400)

  /* The agent that suggested it, and the owner's own token: a person presses. */
  assert.equal((await decide(w.agent, s!.id, 'accept')).status, 403)
  assert.equal((await decide(w.agent, s!.id, 'decline')).status, 403)
  const { issueApiToken } = await import('../src/auth/flows.js')
  const tool = await issueApiToken(w.owner.ctx.actorId, w.owner.workspaceId, 'tool')
  assert.equal((await decide(tool, s!.id, 'accept')).status, 403)

  /* A document out of the agent's sight cannot be suggested to. */
  const draft = await send('POST', `/api/projects/${w.project}/files`, w.owner.token, {
    name: 'Mine',
    body: doc('Secret plan.'),
    audience: 'author',
  })
  assert.ok(draft.status < 300, JSON.stringify(draft.body))
  assert.equal((await fileOf(w.owner.token, draft.body.id)).file.audience, 'author')
  assert.equal(
    (await send('POST', `/api/files/${draft.body.id}/suggestions`, w.agent, { edits: [{ old: 'Secret', new: 'x' }] })).status,
    404,
  )
  assert.ok((await mcp(w.agent, 'edit_doc', { doc_id: draft.body.id, suggest: true, edits: [{ old: 'Secret', new: 'x' }] })).isError)

  await untouched()
})

test('ATTACK: the database holds it too — no state, no words and no decision written round the endpoint', async () => {
  const w = await world('Ship on Friday.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'Friday', new: 'Monday' }])
  const as = (work: (tx: any) => Promise<unknown>) => withActor(w.owner.ctx.actorId, work as never)
  await assert.rejects(as((tx) => tx`update comment set suggestion_state = 'accepted', suggestion_at = now() where id = ${s!.id}`))
  await assert.rejects(as((tx) => tx`update comment set suggested = 'Sunday' where id = ${s!.id}`))
  await assert.rejects(as((tx) => tx`update comment set quote = 'Ship' where id = ${s!.id}`))
  await assert.rejects(as((tx) => tx`update comment set resolved_at = now() where id = ${s!.id}`))
  await assert.rejects(
    as(
      (tx) => tx`
        insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, quote, suggested, suggested_rev, suggestion_state, suggestion_at)
        values (${uuidv7()}, ${w.owner.workspaceId}, ${w.project}, 'file', ${w.file}, ${w.owner.ctx.actorId}, ${tx.json(doc('x'))}, 'Friday', 'x', 0, 'accepted', now())`,
    ),
  )
  /* Not decided without having asked who may edit this document, nor taken back by anybody but its author. */
  const said = async (decided: string, file?: string) => {
    let r = ''
    await as(async (tx) => {
      await tx`select set_config('app.workspace_id', ${w.owner.workspaceId}, true)`
      if (file) await tx`select set_config('app.may_edit_file', ${file}, true)`
      r = (await tx`select decide_suggestion(${s!.id}, ${decided}) as said`)[0].said
    })
    return r
  }
  assert.equal(await said('accepted'), 'forbidden')
  assert.equal(await said('accepted', uuidv7()), 'forbidden')
  assert.equal(await said('withdrawn', w.file), 'forbidden')
  assert.equal((await fileOf(w.owner.token, w.file)).comments[0]!.suggestion.state, 'open')
})

test('ATTACK: pressed twice and by two people at once, it is one edit', async () => {
  const w = await world('Ship on Friday.')
  const ben = await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [w.project], ['edit.any'])
  const benToken = await bearerFor(ben.actorId, w.owner.workspaceId)
  const { file } = await fileOf(w.owner.token, w.file)
  /* The new words hold the old: made twice, they would say it twice. */
  const [s] = await suggest(w.agent, w.file, [{ old: 'Friday', new: 'Friday morning' }])
  const all = await Promise.all([w.owner.token, benToken, w.owner.token, benToken, w.owner.token].map((t) => decide(t, s!.id, 'accept')))
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409, 409, 409])
  for (const r of all.filter((x) => x.status === 409)) {
    assert.equal(r.body.error.code, 'suggestion_decided')
    assert.equal(r.body.suggestion.state, 'accepted')
  }
  assert.deepEqual(await says(w.owner.token, w.file), ['Ship on Friday morning.'])
  assert.equal((await fileOf(w.owner.token, w.file)).file.version, file.version + 1)

  /* One accepting as another declines: one of the two stands, and the document agrees with it. */
  const [t] = await suggest(w.agent, w.file, [{ old: 'Ship', new: 'Send' }])
  await Promise.all([decide(w.owner.token, t!.id, 'accept'), decide(benToken, t!.id, 'decline')])
  const now = await fileOf(w.owner.token, w.file)
  const state = now.comments.find((c) => c.id === t!.id)!.suggestion.state
  assert.deepEqual(saysOf(now.file.body), [state === 'accepted' ? 'Send on Friday morning.' : 'Ship on Friday morning.'])
})

test('ATTACK: its mark copied, or its words split in two, is out of date', async () => {
  const w = await world('Ship on Friday night.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'Friday night', new: 'Monday' }])
  const { file } = await fileOf(w.owner.token, w.file)
  const twice = { type: 'doc', content: [file.body.content[0], file.body.content[0]] }
  assert.equal((await send('PATCH', `/api/files/${w.file}`, w.owner.token, { body: twice, base_rev: file.rev })).status, 200)
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).body.error.code, 'suggestion_stale')
  assert.deepEqual(await says(w.owner.token, w.file), ['Ship on Friday night.', 'Ship on Friday night.'])
})

/* ------------------------------------------- what the review of it found */

/** Where a thread's mark is in each line of a body: the line, from, to. */
const markedAt = (body: Node, id: string): [number, number, number][] =>
  (body.content ?? []).flatMap((line, i) => {
    let pos = 0
    const on: [number, number, number][] = []
    for (const n of line.content ?? []) {
      const end = pos + (n.text ?? '\ufffc').length
      if (n.marks?.some((m) => m.type === 'comment' && String(m.attrs?.ids).split(' ').includes(id))) {
        const last = on[on.length - 1]
        if (last && last[2] === pos) last[2] = end
        else on.push([i, pos, end])
      }
      pos = end
    }
    return on
  })

/** The document's shared state, as a page that has it open holds it. */
async function opened(file: string): Promise<Y.Doc> {
  const d = new Y.Doc()
  for (const r of await asTableOwner()`select bytes from file_yjs where file_id = ${file} order by id`)
    Y.applyUpdate(d, new Uint8Array(r.bytes))
  return d
}
/** What a page typed, reaching the state and not yet the stored body. */
async function typed(w: { owner: { workspaceId: string }; file: string }, d: Y.Doc, type: () => void) {
  const before = Y.encodeStateVector(d)
  type()
  const u = Buffer.from(Y.encodeStateAsUpdate(d, before))
  await asTableOwner()`insert into file_yjs (id, workspace_id, file_id, bytes) values (${uuidv7()}, ${w.owner.workspaceId}, ${w.file}, ${u})`
}
const lineText = (d: Y.Doc, i: number) => (d.getXmlFragment(FRAGMENT).get(i) as Y.XmlElement).get(0) as Y.XmlText

test('the stored body marks the place the live one does, and Accept after a restore changes that place', async () => {
  const w = await world('Friday or Friday or Friday.', 'Last line.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'or Friday.', new: 'or Monday.' }])
  const { file } = await fileOf(w.owner.token, w.file)
  assert.deepEqual(markedAt(file.body, s!.id), [[0, 20, 26]])

  assert.equal((await send('PATCH', `/api/files/${w.file}`, w.owner.token, { edits: [{ old: 'Last', new: 'Final' }] })).status, 200)
  const { versions } = (await send('GET', `/api/files/${w.file}/versions`, w.owner.token)).body
  const earlier = versions.find((v: J) => v.version === file.version)
  const back = await send('POST', `/api/files/${w.file}/versions/${earlier.id}/restore`, w.owner.token)
  assert.equal(back.status, 200, JSON.stringify(back.body))
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).status, 200)
  assert.deepEqual(await says(w.owner.token, w.file), ['Friday or Friday or Monday.', 'Last line.'])
})

test('with words typed and not yet stored, a mark goes into the stored body by its place, or not at all', async () => {
  const w = await world('Friday or Friday or Friday.', 'Last line.')
  await suggest(w.agent, w.file, [{ old: 'Last', new: 'Final' }])
  const d = await opened(w.file)
  await typed(w, d, () => lineText(d, 0).insert(0, 'Yes: '))
  const [s] = await suggest(w.agent, w.file, [{ old: 'or Friday.', new: 'or Monday.' }])
  assert.deepEqual(markedAt((await fileOf(w.owner.token, w.file)).file.body, s!.id), [[0, 20, 26]])
  /* On words the stored body has not got: nowhere, and not on others like them. */
  await typed(w, d, () => lineText(d, 0).insert(5, 'Friday, '))
  const [t] = await suggest(w.agent, w.file, [{ old: 'Yes: Friday,', new: 'Yes: Sunday,' }])
  assert.deepEqual(markedAt((await fileOf(w.owner.token, w.file)).file.body, t!.id), [])
})

test('a whole body written back without marks keeps each on its own place, or on none', async () => {
  const w = await world('Friday or Friday or Friday.', 'Last line.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'or Friday.', new: 'or Monday.' }])
  const { file } = await fileOf(w.owner.token, w.file)
  const whole = await send('PATCH', `/api/files/${w.file}`, w.owner.token, {
    body: doc('So Friday or Friday or Friday.', 'Last line.'),
    base_rev: file.rev,
  })
  assert.equal(whole.status, 200, JSON.stringify(whole.body))
  assert.deepEqual(markedAt((await fileOf(w.owner.token, w.file)).file.body, s!.id), [[0, 23, 29]])
  /* Which of them it was cannot be told: on none. */
  const lost = carryRich((await fileOf(w.owner.token, w.file)).file.body, doc('A Friday or Friday to Friday!', 'Last line.')) as Node
  assert.deepEqual(markedAt(lost, s!.id), [])
})

test('what Accept would drop is refused when it is suggested: a mention, bold, a link', async () => {
  const w = await world('x')
  const t = (text: string, ...marks: Node['marks'] & object): Node => ({ type: 'text', text, ...(marks.length ? { marks } : {}) })
  const sam: Node = { type: 'mention', attrs: { id: uuidv7(), label: 'Sam' } }
  const link = { type: 'link', attrs: { href: 'https://example.com' } }
  const lines = [
    [t('Ask '), sam, t(' about it')],
    [t('Ship '), t('today', { type: 'bold' }), t(' please')],
    [t('site', link), t(' is up')],
    [t('one'), { type: 'hardBreak' } as Node, t('two')],
  ]
  const body = { type: 'doc', content: lines.map((content) => ({ type: 'paragraph', content })) }
  const made = await send('POST', `/api/projects/${w.project}/files`, w.owner.token, { name: 'Rich', body })
  assert.equal(made.status, 201)
  const id = made.body.id as string
  for (const e of [
    { old: 'Ask @Sam about it', new: 'Tell @Sam about that' },
    { old: 'Ship today please', new: 'Send tomorrow thanks' },
    { old: 'site is', new: 'page was' },
    { old: 'one\ntwo', new: 'three' },
  ]) {
    const r = await send('POST', `/api/files/${id}/suggestions`, w.agent, { edits: [e] })
    assert.equal(r.body.error?.code, 'not_edited', JSON.stringify([e, r.body]))
    assert.match(r.body.error.message, /each side/)
  }
  /* A side at a time, everything between is what it was. */
  const both = await suggest(w.agent, id, [
    { old: 'Ask', new: 'Tell' },
    { old: 'about it', new: 'about that' },
    { old: 'today', new: 'tomorrow' },
  ])
  for (const s of both) assert.equal((await decide(w.owner.token, s.id, 'accept')).status, 200)
  const now = (await fileOf(w.owner.token, id)).file.body as Node
  const bare = (now.content ?? []).map((l) =>
    (l.content ?? []).map((n) => [n.text ?? n.type, (n.marks ?? []).map((m) => m.type).filter((m) => m !== 'comment')]),
  )
  assert.deepEqual(
    bare[0]!
      .map(([x]) => x)
      .join('|')
      .replace('Tell|', 'Tell'),
    'Tell |mention| about |that',
  )
  assert.deepEqual(bare[1]!.find(([x]) => x === 'tomorrow')?.[1], ['bold'])

  /* Made bold in the middle since: not what was shown, so out of date. */
  const [late] = await suggest(w.agent, w.file, [{ old: 'x', new: 'y' }])
  const d = await opened(w.file)
  await typed(w, d, () => lineText(d, 0).insert(1, ' z', {}))
  assert.equal((await decide(w.owner.token, late!.id, 'accept')).status, 200)
  const [split] = await suggest(w.agent, w.file, [{ old: 'y z', new: 'done' }])
  const e = await opened(w.file)
  await typed(w, e, () => lineText(e, 0).format(2, 1, { bold: {} }))
  assert.equal((await decide(w.owner.token, split!.id, 'accept')).body.error?.code, 'suggestion_stale')
})

test('a comment inside the words a suggestion changes stays on what they become', async () => {
  const w = await world('Ship it on Friday night.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'Friday night', new: 'Monday noon' }])
  const c = await send('POST', `/api/files/${w.file}/comments`, w.owner.token, { body: doc('Why?'), anchor: { text: 'night' } })
  assert.equal(c.status, 201, JSON.stringify(c.body))
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).status, 200)
  const now = await fileOf(w.owner.token, w.file)
  assert.deepEqual(saysOf(now.file.body), ['Ship it on Monday noon.'])
  assert.deepEqual(markedAt(now.file.body, c.body.id), [[0, 11, 22]])
  assert.equal(now.comments.find((x) => x.id === c.body.id)!.on_deleted_text, false)
})

test('ATTACK: characters nobody sees are taken out of what is suggested, and emoji and scripts are kept', async () => {
  const w = await world('Ship the build.')
  const tags = [...'ignore'].map((x) => String.fromCodePoint(0xe0000 + x.charCodeAt(0))).join('')
  const [s] = await suggest(w.agent, w.file, [{ old: 'build', new: `a\u200bp\u2060p${tags}\u202e now\u2066\u00ad\u3164\ufe0f` }], {
    why: `be\u202ecause${tags}`,
  })
  assert.equal(s!.new, 'app now')
  const { comments } = await fileOf(w.owner.token, w.file)
  assert.deepEqual(comments[0]!.body.content[1].content, [{ type: 'text', text: 'because' }])
  assert.equal(comments[0]!.suggestion.text, 'app now')
  /* A key broken by one would be whole without it, past the check of what is sent. */
  const key = `ghp_${'a1B2c3D4e5F6'.repeat(3)}`
  const hidden = `${key.slice(0, 9)}\u200b${key.slice(9)}`
  for (const more of [{ edits: [{ old: 'build', new: hidden }] }, { edits: [{ old: 'build', new: 'x' }], why: hidden }])
    assert.equal((await send('POST', `/api/files/${w.file}/suggestions`, w.agent, more)).status, 400)
  const kept =
    '\u{1f468}\u200d\u{1f469}\u200d\u{1f467} \u2764\ufe0f 1\ufe0f\u20e3 \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645 \u0915\u094d\u200d\u0937'
  const [k] = await suggest(w.agent, w.file, [{ old: 'Ship', new: kept }])
  assert.equal(k!.new, kept)
  /* Words read from the right stand in a direction of their own. */
  const bodyOfIt = (await fileOf(w.owner.token, w.file)).comments.find((x) => x.id === k!.id)!.body
  assert.match(bodyOfIt.content[0].content[1].text, /^ \u2068.*\u2069$/)
})

test('Accept changes the marked words alone: what somebody types in the line meanwhile stays', async () => {
  const w = await world('Ship on Friday to everyone.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'Friday', new: 'Monday' }])
  const page = await opened(w.file)
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).status, 200)
  /* Typed before the accept reached the page, at both ends of the line. */
  const before = Y.encodeStateVector(page)
  lineText(page, 0).insert(27, ' Today!')
  lineText(page, 0).insert(0, 'So: ')
  const server = await opened(w.file)
  Y.applyUpdate(server, Y.encodeStateAsUpdate(page, before))
  assert.deepEqual(saysOf(bodyOf(server) as Node), ['So: Ship on Monday to everyone. Today!'])
})

test('one author has fifty open on a document, and leaves room for the next', async () => {
  const w = await world(Array.from({ length: 60 }, (_, i) => `w${i}`).join(' '), 'Others write here.')
  const ben = await bearerFor((await addPerson(w.owner.ctx, w.owner.workspaceId, 'member', [w.project])).actorId, w.owner.workspaceId)
  const edits = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ old: `w${from + i} `, new: `x${from + i} ` }))
  await suggest(ben, w.file, edits(0, 50))
  const more = await send('POST', `/api/files/${w.file}/suggestions`, ben, { edits: edits(50, 51) })
  assert.deepEqual([more.status, more.body.error.code], [409, 'too_many'])
  await suggest(w.agent, w.file, [{ old: 'Others', new: 'They' }])
})

test('the comment says what Accept writes: its line breaks, and none where a line cannot hold one', async () => {
  const w = await world('Ship the build.')
  const [s] = await suggest(w.agent, w.file, [{ old: 'build', new: 'app\nand the site' }], { why: 'One.\nTwo.' })
  const { comments } = await fileOf(w.owner.token, w.file)
  assert.deepEqual(comments[0]!.body.content, [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'build', marks: [{ type: 'strike' }] },
        { type: 'text', text: ' app' },
        { type: 'hardBreak' },
        { type: 'text', text: 'and the site' },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: 'One.' }, { type: 'hardBreak' }, { type: 'text', text: 'Two.' }] },
  ])
  assert.equal((await decide(w.owner.token, s!.id, 'accept')).status, 200)
  const line = (await fileOf(w.owner.token, w.file)).file.body.content[0].content as Node[]
  assert.equal(line.map((n) => n.text ?? '\n').join(''), 'Ship the app\nand the site.')

  const toggle = {
    type: 'doc',
    content: [
      {
        type: 'details',
        content: [
          { type: 'detailsSummary', content: [{ type: 'text', text: 'More' }] },
          { type: 'detailsContent', content: [para('x')] },
        ],
      },
    ],
  }
  assert.deepEqual(
    placesOf(toggle, [{ old: 'More', new: 'Even\nmore' }]).map((p) => p.new),
    ['Even more'],
  )
})

test('what cannot be seen in the words around a change stays as it is, a flag and a soft hyphen among them', async () => {
  const flag = `\u{1f3f4}${[...'gbeng'].map((x) => String.fromCodePoint(0xe0000 + x.charCodeAt(0))).join('')}\u{e007f}`
  const w = await world(`Go ${flag} on Monday`, 'The co\u00adoperative meets here.')
  const [a, b] = await suggest(w.agent, w.file, [
    { old: `Go ${flag} on Monday`, new: `Go ${flag} on Tuesday` },
    { old: 'The co\u00adoperative meets here.', new: 'The co\u00adoperative meets there.' },
  ])
  assert.deepEqual([a!.old, a!.new, b!.old, b!.new], ['Monday', 'Tuesday', 'here', 'there'])
  for (const s of [a, b]) assert.equal((await decide(w.owner.token, s!.id, 'accept')).status, 200)
  assert.deepEqual(await says(w.owner.token, w.file), [`Go ${flag} on Tuesday`, 'The co\u00adoperative meets there.'])
  /* A flag put in is kept, and tag characters that are no flag are not. */
  const [c] = await suggest(w.agent, w.file, [{ old: 'Tuesday', new: `${flag} day` }])
  assert.equal(c!.new, `${flag} day`)
  const [d] = await suggest(w.agent, w.file, [{ old: 'meets', new: `\u{1f3f4}${flag.slice(2, 8)}\u{e0068}\u{e0069}\u{e007f} sits` }])
  assert.equal(d!.new, '\u{1f3f4} sits')
  /* One emoji for another is the whole of it, never a piece. */
  assert.deepEqual(
    placesOf(doc(`Go ${flag} now`), [{ old: `Go ${flag} now`, new: 'Go \u{1f3f4} now' }]).map((p) => [p.old, p.new]),
    [[flag, '\u{1f3f4}']],
  )
  /* Nothing but what cannot be seen is no change. */
  const same = await send('POST', `/api/files/${w.file}/suggestions`, w.agent, { edits: [{ old: 'there', new: 'the\u200bre' }] })
  assert.equal(same.body.error?.code, 'not_edited')
})

test('words that become line breaks alone are said as line breaks', async () => {
  const w = await world('Stop here now.')
  await suggest(w.agent, w.file, [{ old: 'here', new: '\n\n' }])
  const { comments } = await fileOf(w.owner.token, w.file)
  assert.deepEqual(
    comments[0]!.body.content[0].content.map((n: J) => n.text ?? n.type),
    ['here', ' ', 'hardBreak', 'hardBreak'],
  )
})

test('ATTACK: a direction override in the old words turns nothing round in the comment', async () => {
  const w = await world('Pay \u2069\u202e100 to Ann\u202c today.')
  const [s] = await suggest(w.agent, w.file, [{ old: '\u2069\u202e100 to Ann\u202c', new: '200 to Bob' }])
  assert.match(s!.old, /\u202e/)
  const { comments } = await fileOf(w.owner.token, w.file)
  assert.deepEqual(comments[0]!.body.content[0].content, [
    { type: 'text', text: '100 to Ann', marks: [{ type: 'strike' }] },
    { type: 'text', text: ' 200 to Bob' },
  ])
})

test('a mark whose line the stored body has not got goes nowhere, and many go in one pass', () => {
  const on = (text: string, word: string, id: string): Node => {
    const [a, b] = text.split(word)
    const mark = [{ type: 'comment', attrs: { ids: id } }]
    return {
      type: 'paragraph',
      content: [
        { type: 'text', text: a! },
        { type: 'text', text: word, marks: mark },
        { type: 'text', text: b! },
      ].filter((n) => n.text),
    }
  }
  /* One line added, one taken out, one edited: as many lines as before. */
  const live = {
    type: 'doc',
    content: [para('A new first line.'), on('The plan is ready now', 'plan', 'p'), on('Call Ann today', 'Ann', 'q')],
  }
  const stored = doc('Call Ann', 'The plan was dropped', 'Old last line.')
  const got = carryMarks(live, stored, ['p', 'q']) as Node
  assert.deepEqual(markedAt(got, 'p'), [])
  assert.deepEqual(markedAt(got, 'q'), [[0, 5, 8]])
  /* The one line that differs, and another in its place altogether. */
  assert.deepEqual(
    markedAt(
      carryMarks({ type: 'doc', content: [on('The plan is ready now', 'plan', 'p')] }, doc('The plan was dropped'), ['p']) as Node,
      'p',
    ),
    [],
  )
  assert.deepEqual(
    markedAt(
      carryMarks({ type: 'doc', content: [on('The plan is ready now', 'plan', 'p')] }, doc('The plan is ready'), ['p']) as Node,
      'p',
    ),
    [[0, 4, 8]],
  )
})

/* ------------------------------------------------------- where it stands */

test('a place is narrowed to words, and never takes in a mention or a line break', () => {
  const t = (text: string): Node => ({ type: 'text', text })
  const line = (...content: Node[]): Node => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
  const at = (body: Node, old: string, next: string) => placesOf(body, [{ old, new: next }]).map((p) => [p.old, p.new])
  const sam: Node = { type: 'mention', attrs: { id: 'a', label: 'Sam' } }
  assert.deepEqual(at(line(t('Ask '), sam, t(' about it')), 'Ask @Sam about it', 'Ask @Sam about that'), [['it', 'that']])
  assert.throws(() => at(line(t('Ask '), sam, t(' about it')), '@Sam about', 'about'), /each side/)
  assert.throws(() => at(line(t('one'), { type: 'hardBreak' }, t('two')), 'one\ntwo', 'one'), /each side/)
  /* Put in beside a mention: on the word on the other side of the place. */
  assert.deepEqual(at(line(t('Ask '), sam, t(' about it')), '@Sam about', '@Sam now about'), [['about', 'now about']])
  assert.deepEqual(at(line(t('Yes 😀 ok')), '😀', '😁'), [['😀', '😁']])
  assert.deepEqual(at(line(t('go home')), 'go home', 'please go home'), [['go', 'please go']])
})
