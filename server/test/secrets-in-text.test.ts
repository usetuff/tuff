import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import postgres from 'postgres'
import { TUFF_PREFIXES, secretsIn } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { issueApiToken } from '../src/auth/flows.js'
import { keptAnswer, keptStep, RUNNER } from '../src/http/runner.js'
import { keysIn } from '../src/http/secrets.js'
import { tokensTold } from '../src/tokenInText.js'
import { about } from '../src/push.js'
import { addPerson, bearerFor, closeDb, makeOwner, makeProject, uuidv7 } from './helpers.js'

/*
 * A key in text is noticed before it is sent.
 * What a key looks like is the shared list's test; here is who is
 * refused, who is not, what is masked, and who is told of a token of ours.
 */

RUNNER.wait = 100
RUNNER.poll = 30

const db = postgres(process.env.DATABASE_URL!, { max: 4, onnotice: () => {} })
after(async () => {
  await tokensTold()
  await db.end()
  await closeRealtime()
  await closeDb()
})

/* Put together here, so no line of this file is a key to a scanner. */
const AWS = `AKIA${'Z7QX'.repeat(4)}`
const GITHUB = `ghp_${'aB3d'.repeat(9)}`
const STRIPE = `sk_live_${'9xYz'.repeat(6)}`

type J = Record<string, unknown>
const say = (text: string, ...marks: J[]): J => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text, ...(marks.length ? { marks } : {}) }] }],
})

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await r.text()
  return { status: r.status, text, body: (text ? JSON.parse(text) : {}) as J }
}

let n = 0
async function tool(token: string, name: string, args: J) {
  const r = await app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }),
  })
  const out = (await r.json()) as { result?: { content: { text: string }[]; isError?: boolean }; error?: { message: string } }
  return {
    failed: Boolean(out.error || out.result?.isError),
    text: out.error?.message ?? out.result?.content.map((c) => c.text).join('\n') ?? '',
  }
}

/** A workspace, a project, a task in it, and an agent of its owner's on it. */
async function world(reach: 'mcp' | 'runner' = 'mcp') {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Keys')
  const made = await send('POST', '/api/agents', boss.token, { name: 'Robin', project_ids: [project], reach })
  assert.equal(made.status, 201, made.text)
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  const t = await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Deploy' })
  assert.equal(t.status, 201, t.text)
  return { boss, project, agent, task: t.body.id as string }
}
/** The project's channel, in the shape the endpoint makes it. */
async function roomIn(workspace: string, project: string) {
  const id = uuidv7()
  await db`insert into conversation (id, workspace_id, project_id, name) values (${id}, ${workspace}, ${project}, 'Team')`
  return id
}
const comments = (task: string) => db<{ id: string }[]>`select id from comment where object_id = ${task}`

/** Refused, for the key and where it is, with nothing of the key said back. */
function refused(r: { status: number; text: string; body: J }, key: string, kind: string, field: string, offset: number) {
  assert.equal(r.status, 422, r.text)
  const e = r.body.error as J
  assert.deepEqual({ code: e.code, kind: e.kind, field: e.field, offset: e.offset }, { code: 'looks_like_secret', kind, field, offset })
  assert.ok(!r.text.includes(key.slice(-12)), 'the key is not said back')
}

/* ------------------------------------------------------------ the list */

test('every prefix the server puts on a token it makes is on the list', () => {
  const src = join(import.meta.dirname, '../src')
  const used = new Set<string>()
  for (const f of readdirSync(src, { recursive: true }) as string[])
    if (f.endsWith('.ts')) for (const m of readFileSync(join(src, f), 'utf8').matchAll(/generateToken\('([a-z]+)'\)/g)) used.add(m[1]!)
  assert.ok(used.size > 10, 'read the server')
  assert.deepEqual(
    [...used].filter((p) => !(TUFF_PREFIXES as readonly string[]).includes(p)),
    [],
  )
})

test('what is read of a request: every field, a body as its words, and neither what an edit takes out nor what was read', () => {
  const at = (sent: unknown) => keysIn(sent).map((k) => [k.kind, k.field, k.offset])
  assert.deepEqual(at({ title: `use ${AWS}`, body: say(`and ${GITHUB}`) }), [
    ['aws', 'title', 4],
    ['github', 'body', 4],
  ])
  // Half of it bold is still one key; the address of a link is read too.
  const split = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: `a ${GITHUB.slice(0, 20)}` },
          { type: 'text', text: GITHUB.slice(20), marks: [{ type: 'bold' }] },
        ],
      },
    ],
  }
  assert.deepEqual(at({ body: split }), [['github', 'body', 2]])
  assert.deepEqual(at({ body: say('here', { type: 'link', attrs: { href: `https://x.example/?key=${AWS}` } }) }), [['aws', 'body', 0]])
  assert.deepEqual(
    at({
      edits: [
        { old: 'x', new: 'y' },
        { old: AWS, new: `z ${STRIPE}` },
      ],
    }),
    [['stripe', 'edits[1].new', 2]],
  )
  assert.deepEqual(at({ base_body: say(AWS), edits: [{ old: AWS, new: 'taken out' }] }), [])
  // A field called by a key is not named back.
  assert.deepEqual(at({ [AWS]: AWS }), [['aws', '…', 0]])
})

/* -------------------------------------------------------------- agents */

test('an agent’s comment with a key is refused, not made, and made with secret_ok', async () => {
  const { task, agent } = await world()
  const path = `/api/tasks/${task}/comments`
  refused(await send('POST', path, agent.token, { body: say(`Try ${AWS}.`) }), AWS, 'aws', 'body', 4)
  refused(await send('POST', path, agent.token, { body: say(`Try ${AWS}.`), secret_ok: false }), AWS, 'aws', 'body', 4)
  assert.equal((await send('POST', path, agent.token, { body: say(`Try ${AWS}.`), secret_ok: 'yes' })).status, 400)
  assert.equal((await comments(task)).length, 0)
  const made = await send('POST', path, agent.token, { body: say(`Try ${AWS}.`), secret_ok: true })
  assert.equal(made.status, 201, made.text)
  assert.equal((await comments(task)).length, 1)
  // What a log is full of goes as it did.
  const log = say(
    `sha256:${'9f86d081'.repeat(8)} 0190f4a2-7b1c-7cde-8f00-123456789abc 8e7e0d85c1f3 task-force risk-averse eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0`,
  )
  assert.equal((await send('POST', path, agent.token, { body: log })).status, 201)
})

test('every place an agent writes words asks, and names the field', async () => {
  const { boss, project, task, agent } = await world()
  const k = agent.token
  const room = await roomIn(boss.workspaceId, project)
  const doc = await send('POST', `/api/projects/${project}/files`, boss.token, { name: 'Notes', body: say('Plain words.') })
  assert.equal(doc.status, 201, doc.text)
  const tries: [string, string, J, string][] = [
    ['POST', `/api/projects/${project}/tasks`, { title: `Use ${AWS}` }, 'title'],
    ['POST', `/api/projects/${project}/tasks`, { title: 'Use it', body: say(AWS) }, 'body'],
    ['PATCH', `/api/tasks/${task}`, { title: AWS }, 'title'],
    ['PATCH', `/api/tasks/${task}`, { body: say(AWS) }, 'body'],
    ['POST', `/api/projects/${project}/posts`, { title: 'News', body: say(AWS) }, 'body'],
    ['POST', `/api/projects/${project}/files`, { name: 'Doc', body: say(AWS) }, 'body'],
    ['PATCH', `/api/files/${doc.body.id}`, { edits: [{ old: 'Plain', new: AWS }] }, 'edits[0].new'],
    ['POST', `/api/tasks/${task}/comments`, { body: say('Which one?'), choices: [{ label: 'a' }, { label: AWS }] }, 'choices[1].label'],
    ['PUT', '/api/me/status', { task_id: task, doing: `export ${AWS}` }, 'doing'],
    ['POST', '/api/me/memory', { project_id: project, note: AWS }, 'note'],
    ['POST', `/api/conversations/${room}/messages`, { body: say(AWS) }, 'body'],
  ]
  for (const [method, path, body, field] of tries) {
    const r = await send(method, path, k, body)
    assert.equal(r.status, 422, `${method} ${path}: ${r.text}`)
    assert.equal((r.body.error as J).code, 'looks_like_secret', path)
    assert.equal((r.body.error as J).field, field, path)
    assert.ok(!r.text.includes(AWS.slice(-12)), path)
  }
  // Nothing of any of it was kept.
  const [kept] = await db<{ n: number }[]>`select count(*)::int as n from task where project_id = ${project}`
  assert.equal(kept!.n, 1)
})

test('a person’s token is asked as an agent is; a person in a session is not, whoever they are', async () => {
  const { boss, project, task } = await world()
  const path = `/api/tasks/${task}/comments`
  const token = await issueApiToken(boss.ctx.actorId, boss.workspaceId, 'My tool', [project])
  refused(await send('POST', path, token, { body: say(GITHUB) }), GITHUB, 'github', 'body', 0)
  const member = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  for (const s of [boss.token, await bearerFor(member.actorId, boss.workspaceId)]) {
    const r = await send('POST', path, s, { body: say(GITHUB) })
    assert.equal(r.status, 201, r.text)
  }
})

test('a body rewritten round a key it already had is not refused for it; a new key is', async () => {
  const { boss, task, agent } = await world()
  assert.equal((await send('PATCH', `/api/tasks/${task}`, boss.token, { body: say(`Old key ${GITHUB}, rotate it.`) })).status, 200)
  const path = `/api/tasks/${task}`
  const round = await send('PATCH', path, agent.token, { body: say(`The old key ${GITHUB} is rotated.`) })
  assert.equal(round.status, 200, round.text)
  refused(await send('PATCH', path, agent.token, { body: say(`${GITHUB} and ${STRIPE}`) }), STRIPE, 'stripe', 'body', GITHUB.length + 5)
  // Taking it out names it, and is not refused for naming it.
  const cut = await send('PATCH', path, agent.token, { edits: [{ old: GITHUB, new: 'gone' }] })
  assert.equal(cut.status, 200, cut.text)
  // And once it is gone, it is new again.
  refused(await send('PATCH', path, agent.token, { edits: [{ old: 'gone', new: GITHUB }] }), GITHUB, 'github', 'edits[0].new', 0)
})

test('the same for an announcement, a document, a comment, a message, an event and a project', async () => {
  const { boss, project, task } = await world()
  const k = await issueApiToken(boss.ctx.actorId, boss.workspaceId, 'My tool', [])
  const room = await roomIn(boss.workspaceId, project)
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  const had = say(`Old ${GITHUB}`)
  const made = async (path: string, body: J) => {
    const r = await send('POST', path, boss.token, body)
    assert.equal(r.status, 201, `${path}: ${r.text}`)
    return r.body.id as string
  }
  const things: [string, J, J][] = [
    [
      `/api/posts/${await made(`/api/projects/${project}/posts`, { title: 'News', body: had })}`,
      { body: say(`Older ${GITHUB}`) },
      { body: say(STRIPE) },
    ],
    [`/api/files/${await made(`/api/projects/${project}/files`, { name: 'Doc', body: had })}`, { name: `Doc ${GITHUB}` }, { name: STRIPE }],
    [`/api/comments/${await made(`/api/tasks/${task}/comments`, { body: had })}`, { body: say(`Older ${GITHUB}`) }, { body: say(STRIPE) }],
    [
      `/api/messages/${await made(`/api/conversations/${room}/messages`, { body: had })}`,
      { body: say(`Older ${GITHUB}`) },
      { body: say(STRIPE) },
    ],
    [
      `/api/events/${await made(`/api/projects/${project}/events`, { title: `Standup ${GITHUB}`, all_day: true, starts_on: day, ends_on: day })}`,
      { title: `Standup again ${GITHUB}` },
      { title: STRIPE },
    ],
    [
      `/api/projects/${await made('/api/projects', { name: 'Keyed', description: `Uses ${GITHUB}` })}`,
      { description: `Used ${GITHUB}` },
      { description: STRIPE },
    ],
  ]
  for (const [path, round, fresh] of things) {
    const kept = await send('PATCH', path, k, round)
    assert.ok(kept.status < 300, `${path}: ${kept.status} ${kept.text}`)
    const no = await send('PATCH', path, k, fresh)
    assert.equal(no.status, 422, `${path}: ${no.text}`)
    assert.equal((no.body.error as J).kind, 'stripe')
  }
})

test('attack: whether a key is in a thing the caller cannot see is not to be learned', async () => {
  const theirs = await world()
  assert.equal((await send('PATCH', `/api/tasks/${theirs.task}`, theirs.boss.token, { body: say(GITHUB) })).status, 200)
  const mine = await world()
  /* Another workspace's agent, and an agent of the same one on another project. */
  const other = await makeProject(theirs.boss.ctx, theirs.boss.workspaceId, 'Other')
  const near = await send('POST', '/api/agents', theirs.boss.token, { name: 'Near', project_ids: [other], reach: 'mcp' })
  for (const token of [mine.agent.token, near.body.token as string]) {
    const held = await send('PATCH', `/api/tasks/${theirs.task}`, token, { body: say(GITHUB) })
    const none = await send('PATCH', '/api/tasks/0190f4a2-7b1c-7cde-8f00-123456789abc', token, { body: say(GITHUB) })
    refused(held, GITHUB, 'github', 'body', 0)
    assert.equal(held.text, none.text)
    // Said that it is meant, the answer is the one there always was.
    assert.equal((await send('PATCH', `/api/tasks/${theirs.task}`, token, { body: say(GITHUB), secret_ok: true })).status, 404)
  }
})

/* ----------------------------------------------------------------- MCP */

test('through MCP: refused with what it is and not the key, and made with secret_ok', async () => {
  const { task, agent } = await world()
  const no = await tool(agent.token, 'comment', { object_type: 'task', object_id: task, body: `Try ${AWS}` })
  assert.equal(no.failed, true)
  assert.match(no.text, /looks_like_secret/)
  assert.match(no.text, /AWS, in body at character 4/)
  assert.match(no.text, /secret_ok: true/)
  assert.ok(!no.text.includes(AWS.slice(-12)))
  assert.equal((await comments(task)).length, 0)
  const yes = await tool(agent.token, 'comment', { object_type: 'task', object_id: task, body: `Try ${AWS}`, secret_ok: true })
  assert.equal(yes.failed, false, yes.text)
  assert.equal((await comments(task)).length, 1)
  // Passed to the server and not to the thing: a task made with it is a task.
  const made = await tool(agent.token, 'update_task', { task_id: task, title: `Rotate ${AWS}`, secret_ok: true })
  assert.equal(made.failed, false, made.text)
})

test('tasks made of a document’s lines are all refused for a key in one of them, or all made', async () => {
  const { boss, project, agent } = await world()
  const line = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  const lines = ['First thing', `Rotate ${GITHUB}`, 'Third thing']
  const doc = await send('POST', `/api/projects/${project}/files`, boss.token, {
    name: 'Plan',
    body: { type: 'doc', content: lines.map(line) },
  })
  assert.equal(doc.status, 201, doc.text)
  const titles = async () =>
    (await db<{ title: string }[]>`select title from task where project_id = ${project} order by number`).map((t) => t.title)
  const no = await tool(agent.token, 'tasks_from_doc', { doc_id: doc.body.id, lines })
  assert.equal(no.failed, true)
  assert.match(no.text, /looks_like_secret: line 2/)
  assert.ok(!no.text.includes(GITHUB.slice(-12)))
  assert.deepEqual(await titles(), ['Deploy'])
  const yes = await tool(agent.token, 'tasks_from_doc', { doc_id: doc.body.id, lines, secret_ok: true })
  assert.equal(yes.failed, false, yes.text)
  assert.deepEqual(await titles(), ['Deploy', ...lines])
})

test('attack: a request dressed as a body, and a key slanted by Markdown, are asked about all the same', async () => {
  const { project, agent, task } = await world()
  const path = `/api/projects/${project}/tasks`
  assert.equal((await send('POST', path, agent.token, { title: `Use ${AWS}`, content: [] })).status, 422)
  const said = await send('POST', `/api/tasks/${task}/comments`, agent.token, { body: say(`Use _${agent.token}_`) })
  assert.equal(said.status, 422, said.text)
})

test('a list, a label, a sprint and a channel renamed round a key they had are not refused for it', async () => {
  const { boss, project } = await world()
  const k = await issueApiToken(boss.ctx.actorId, boss.workspaceId, 'My tool', [])
  const room = await roomIn(boss.workspaceId, project)
  await db`update conversation set name = ${`ops-${AWS}`} where id = ${room}`
  const made = async (what: string, body: J) => {
    const r = await send('POST', `/api/projects/${project}/${what}`, boss.token, body)
    assert.equal(r.status, 201, `${what}: ${r.text}`)
    return `/api/${what}/${r.body.id as string}`
  }
  for (const path of [await made('lists', { name: `Old ${AWS}` }), await made('labels', { name: `Old ${AWS}` })]) {
    const kept = await send('PATCH', path, k, { name: `Older ${AWS}` })
    assert.ok(kept.status < 300, `${path}: ${kept.status} ${kept.text}`)
    assert.equal((await send('PATCH', path, k, { name: STRIPE })).status, 422)
  }
  assert.notEqual((await send('PATCH', `/api/conversations/${room}`, k, { name: `ops2-${AWS}` })).status, 422)
})

test('every tool that writes words takes secret_ok, and no tool that reads does', async () => {
  const { agent } = await world()
  const r = await app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${agent.token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/list' }),
  })
  type Listed = {
    name: string
    annotations?: { readOnlyHint?: boolean }
    inputSchema: { properties?: Record<string, { type?: string; description?: string }> }
  }
  const { tools } = ((await r.json()) as { result: { tools: Listed[] } }).result
  const takes = tools.filter((t) => t.inputSchema.properties?.secret_ok)
  assert.deepEqual(
    takes.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name),
    [],
  )
  const words = ['body', 'text', 'title', 'description', 'name', 'note', 'edits', 'question', 'doing', 'url']
  const without = tools.filter(
    (t) => !t.annotations?.readOnlyHint && !takes.includes(t) && words.some((w) => t.inputSchema.properties?.[w]),
  )
  /* A file's bytes and its name are not words written into a page. */
  assert.deepEqual(
    without.map((t) => t.name).filter((x) => x !== 'upload_file'),
    [],
  )
  assert.match(takes[0]!.inputSchema.properties!.secret_ok!.description ?? '', /only for an example/)
})

/* ------------------------------------------------------------- a runner */

test('a run’s own words are masked, never refused: its steps, its last one, a trial’s answer', async () => {
  assert.equal(keptAnswer(`Done with ${GITHUB}, all green`), 'Done with ghp_…, all green')
  // Masked before the cut: no half of one is left at the end.
  const long = keptStep({ seq: 1, kind: 'text', title: `${'x'.repeat(180)} ${GITHUB}` } as never)
  assert.equal(long.title, `${'x'.repeat(180)} ghp_…`)

  const { project, boss, agent } = await world('runner')
  const hello = {
    machine: 'MacBook-Pro',
    version: '0.7.3',
    clis: [{ name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false }],
    running: [],
  }
  assert.equal((await send('POST', '/api/runner/hello', agent.token, hello)).status, 200)
  const t = await send('POST', `/api/projects/${project}/tasks`, boss.token, { title: 'Ship it', assignee_ids: [agent.id] })
  assert.equal(t.status, 201, t.text)
  const claimed = await send('POST', '/api/runner/claim', agent.token, { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' })
  assert.equal(claimed.status, 200, claimed.text)
  const run = (claimed.body.run as { id: string }).id
  const steps = [
    { seq: 1, kind: 'tool', title: `curl -H "x-api-key: ${STRIPE}"`, detail: `AWS_ACCESS_KEY_ID=${AWS}\nok`, tool: 'Bash', act: 'command' },
    { seq: 2, kind: 'text', title: `Shipped. The key was ${GITHUB}.` },
  ]
  const said = await send('POST', `/api/runner/runs/${run}/steps`, agent.token, { steps })
  assert.equal(said.status, 200, said.text)
  assert.equal((await send('POST', `/api/runner/runs/${run}/finish`, agent.token, { outcome: 'done' })).status, 200)
  const kept = await db<
    { title: string; detail: string | null }[]
  >`select title, detail from agent_run_step where run_id = ${run} order by seq`
  assert.deepEqual(
    kept.map((s) => [s.title, s.detail]),
    [
      ['curl -H "x-api-key: sk_live_…"', 'AWS_ACCESS_KEY_ID=AKIA…\nok'],
      ['Shipped. The key was ghp_….', null],
    ],
  )
})

/* ------------------------------------------------------- a token of ours */

const notes = (workspace: string) =>
  db<{ actor_id: string; object_type: 'actor'; object_id: string; what: string }[]>`
    select actor_id, object_type, object_id, what from notification
    where workspace_id = ${workspace} and reason = 'token_in_text' order by created_at`

test('a live agent’s token in a comment: its connector is told once, it goes on working, and the writer hears nothing', async () => {
  const { boss, project, task, agent } = await world()
  const member = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  const memberT = await bearerFor(member.actorId, boss.workspaceId)
  const path = `/api/tasks/${task}/comments`
  const live = await send('POST', path, memberT, { body: say(`use ${agent.token}`) })
  /* One that never was, the same to look at. */
  const dead = await send('POST', path, memberT, { body: say(`use tok_${'Ab3-'.repeat(10)}xyz`) })
  await tokensTold()
  assert.equal(live.status, 201, live.text)
  assert.equal(dead.status, 201, dead.text)
  assert.equal(secretsIn(`tok_${'Ab3-'.repeat(10)}xyz`)[0]?.kind, 'tuff')
  assert.deepEqual(Object.keys(live.body).sort(), Object.keys(dead.body).sort(), 'the same answer to both')

  const [note, ...more] = await notes(boss.workspaceId)
  assert.equal(more.length, 0)
  assert.deepEqual([note!.actor_id, note!.object_type, note!.object_id], [boss.ctx.actorId, 'actor', agent.id])
  assert.match(note!.what, /Robin/)
  assert.ok(!note!.what.includes(agent.token.slice(-12)))
  // Not ended by itself.
  assert.equal((await send('GET', '/api/me', agent.token)).status, 200)

  // Written again, and by somebody else: told already.
  await send('POST', path, boss.token, { body: say(agent.token) })
  await Promise.all([1, 2, 3].map(() => send('POST', path, memberT, { body: say(agent.token) })))
  await tokensTold()
  assert.equal((await notes(boss.workspaceId)).length, 1)

  const inbox = await send('GET', '/api/inbox', boss.token)
  assert.ok(inbox.text.includes('token_in_text'), inbox.text.slice(0, 400))
})

test('two comments with the same token at once write one note', async () => {
  const { boss, task, agent } = await world()
  await Promise.all(
    [1, 2, 3, 4, 5].map((i) => send('POST', `/api/tasks/${task}/comments`, boss.token, { body: say(`${i} ${agent.token}`) })),
  )
  await tokensTold()
  assert.equal((await notes(boss.workspaceId)).length, 1)
})

test('a person’s own token is theirs to hear of, a revoked one nobody’s, and a refused write tells nobody', async () => {
  const { boss, project, task, agent } = await world()
  const member = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  const path = `/api/tasks/${task}/comments`
  const own = await issueApiToken(member.actorId, boss.workspaceId, 'Script', [project])
  const spent = await issueApiToken(member.actorId, boss.workspaceId, 'Old', [project])
  await db`update api_token set revoked_at = now() where name = 'Old' and actor_id = ${member.actorId}`
  await send('POST', path, boss.token, { body: say(spent) })
  await tokensTold()
  assert.equal((await notes(boss.workspaceId)).length, 0)
  // An agent refused for it wrote nothing: nobody has seen it.
  assert.equal((await send('POST', path, agent.token, { body: say(own) })).status, 422)
  await tokensTold()
  assert.equal((await notes(boss.workspaceId)).length, 0)
  await send('POST', path, boss.token, { body: say(own) })
  await tokensTold()
  const [note, ...more] = await notes(boss.workspaceId)
  assert.equal(more.length, 0)
  assert.deepEqual([note!.actor_id, note!.object_id], [member.actorId, member.actorId])
  assert.match(note!.what, /Script/)
})

test('attack: a token of another workspace is told to nobody, there or here', async () => {
  const theirs = await world()
  const mine = await world()
  /* An agent's, and a person's own: the second has nothing but the workspace
     in its way. */
  const own = await issueApiToken(theirs.boss.ctx.actorId, theirs.boss.workspaceId, 'Script', [theirs.project])
  const r = await send('POST', `/api/tasks/${mine.task}/comments`, mine.boss.token, { body: say(`${theirs.agent.token} ${own}`) })
  assert.equal(r.status, 201, r.text)
  await tokensTold()
  assert.equal((await notes(mine.boss.workspaceId)).length, 0)
  assert.equal((await notes(theirs.boss.workspaceId)).length, 0)
  const rows = await db<{ seen: Date | null }[]>`
    select seen_in_text_at as seen from api_token
    where actor_id in ${db([theirs.agent.id, theirs.boss.ctx.actorId])} and workspace_id = ${theirs.boss.workspaceId} and revoked_at is null`
  assert.ok(rows.length >= 2)
  for (const row of rows) assert.equal(row.seen, null, 'and it is not spent: theirs is still to be told of')
})

test('attack: the two functions are the sign-in role’s alone', async () => {
  for (const role of ['tracker_app', 'tracker_worker', 'public'] as const)
    for (const f of ['token_in_text_person(uuid)', 'token_in_text_due(text[])', 'token_in_text_tell(uuid,uuid,text)']) {
      const [r] = await db<{ may: boolean }[]>`select has_function_privilege(${role}, ${f}, 'execute') as may`
      assert.equal(r!.may, false, `${role} ${f}`)
    }
})

test('its push opens where a new one is made: the agent’s page, or your own tokens', async () => {
  const { boss, project, task, agent } = await world()
  const own = await issueApiToken(boss.ctx.actorId, boss.workspaceId, 'Script', [project])
  await send('POST', `/api/tasks/${task}/comments`, boss.token, { body: say(`${agent.token} ${own}`) })
  await tokensTold()
  const [w] = await db<{ slug: string }[]>`select slug::text from workspace where id = ${boss.workspaceId}`
  const urls: (string | undefined)[] = []
  for (const x of await notes(boss.workspaceId))
    urls.push((await about({ ...x, id: uuidv7(), workspace_id: boss.workspaceId, reason: 'token_in_text' }))?.url)
  assert.deepEqual(urls.sort(), [`/${w!.slug}/members/${agent.id}`, `/${w!.slug}/settings/tokens`].sort())
})
