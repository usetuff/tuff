import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { importWork } from '../src/importWork.js'
import { pace, slugOf } from '../src/plane.js'
import { planeHtmlToMarkdown } from '../src/importText.js'
import { issueAccessToken } from '../src/auth/tokens.js'
import { issueApiToken } from '../src/auth/flows.js'
import { aloneFrom, addPerson, bearerFor, closeDb, makeOwner } from './helpers.js'

/*
 * Plane Cloud. Nothing here talks to
 * Plane: its API and its file store are answered below, as Plane's own code
 * answers them (`makeplane/plane`, `apps/api/plane/api`). Nothing else is
 * reached at all: any other address is a network error, so a test that
 * would send something outside fails rather than sends it.
 */
const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
const real = globalThis.fetch
const realSleep = pace.sleep
/* The claim takes any import in the database. */
const imported = await aloneFrom('imports')
after(async () => {
  await imported()
  globalThis.fetch = real
  pace.sleep = realSleep
  await owner.end()
  await closeDb()
})

const KEY = 'plane_api_0123456789abcdef0123456789abcdef'
const SLUG = 'acme'
const P = '0a000000-0000-4000-8000-000000000001'
const P2 = '0a000000-0000-4000-8000-000000000002'
const ID = (n: number) => `1b000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const ANA = '2c000000-0000-4000-8000-000000000001'
const BEN = '2c000000-0000-4000-8000-000000000002'
const STRANGER = '2c000000-0000-4000-8000-000000000003'
const S_BACKLOG = '3d000000-0000-4000-8000-000000000001'
const S_TODO = '3d000000-0000-4000-8000-000000000002'
const S_DOING = '3d000000-0000-4000-8000-000000000003'
const S_DONE = '3d000000-0000-4000-8000-000000000004'
const S_CANCEL = '3d000000-0000-4000-8000-000000000005'
const L_AREA = '4e000000-0000-4000-8000-000000000001'
const L_UI = '4e000000-0000-4000-8000-000000000002'
const CYCLE = '5f000000-0000-4000-8000-000000000001'
const MODULE = '6a000000-0000-4000-8000-000000000001'
const PIC = '7b000000-0000-4000-8000-000000000001'
const ATT_OK = '8c000000-0000-4000-8000-000000000001'
const ATT_AWAY = '8c000000-0000-4000-8000-000000000002'
const ATT_BIG = '8c000000-0000-4000-8000-000000000003'
const STORE = 'https://planefs-uploads.s3.amazonaws.com'

let anaEmail = 'ana@else.example'
const user = (id: string, first: string, email: string | null) => ({
  id,
  first_name: first,
  last_name: '',
  display_name: first.toLowerCase(),
  email,
  avatar: '',
  avatar_url: null,
})
const ITEMS = () => [
  {
    id: ID(3),
    sequence_id: 3,
    name: 'Parent work',
    description_html:
      '<p>The <strong>plan</strong>, <a href="https://docs.example/plan">here</a> and <a href="javascript:alert(1)">not here</a>.</p>' +
      `<image-component src="${PIC}"></image-component><p>Ask <mention-component entity_identifier="${BEN}" entity_name="user_mention"></mention-component>.</p>`,
    priority: 'high',
    start_date: '2026-10-01',
    target_date: '2026-12-01',
    created_at: '2026-10-01T10:00:00Z',
    completed_at: null,
    archived_at: null,
    is_draft: false,
    state: S_DOING,
    labels: [L_UI],
    assignees: [user(ANA, 'Ana', anaEmail), user(BEN, 'Ben', 'ben@else.example')],
    created_by: user(STRANGER, 'Stranger', 'stranger@else.example'),
    parent: null,
    estimate_point: { id: ID(900), value: '5' },
  },
  {
    id: ID(7),
    sequence_id: 7,
    name: 'A part',
    description_html: '',
    priority: 'none',
    start_date: null,
    target_date: null,
    created_at: '2026-10-03T10:00:00Z',
    completed_at: '2026-10-05T10:00:00Z',
    archived_at: null,
    is_draft: false,
    state: S_DONE,
    labels: [],
    assignees: [],
    created_by: null,
    parent: { id: ID(3), sequence_id: 3, project_id: P },
    estimate_point: null,
  },
]
const ITEMS_2 = () => [
  {
    id: ID(8),
    sequence_id: 8,
    name: 'A part of a part',
    description_html: '<ul data-type="taskList"><li data-checked="true"><p>Ticked</p></li></ul>',
    priority: 'urgent',
    start_date: null,
    target_date: null,
    created_at: '2026-10-04T10:00:00Z',
    completed_at: null,
    archived_at: null,
    is_draft: false,
    state: S_CANCEL,
    labels: [L_AREA],
    assignees: [user(BEN, 'Ben', 'ben@else.example')],
    created_by: null,
    parent: { id: ID(7), sequence_id: 7, project_id: P },
    estimate_point: null,
  },
]

type Asked = { url: string; key: string | null; redirect: string | undefined }
const asked: Asked[] = []
/* What a test changes about Plane's answers. */
let plane: {
  retry?: string | undefined
  redirectList?: boolean
  failures?: number
  key?: string
  /** A work item whose comments and attachments Plane no longer gives. */
  gone?: string
  /** The list answered in a shape that is not a page. */
  shapeless?: boolean
  /** The list's next page the one just read. */
  stuck?: boolean
  /** An attachment whose download is answered "wait an hour", once. */
  laterOn?: string | undefined
} = {}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const page = (results: unknown[], next: string | null = null) =>
  json({
    total_count: results.length,
    next_cursor: next ?? '100:1:0',
    prev_cursor: '100:-1:1',
    next_page_results: next !== null,
    prev_page_results: false,
    count: results.length,
    total_pages: 1,
    total_results: results.length,
    extra_stats: null,
    results,
  })

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input))
  const key = new Headers(init?.headers).get('x-api-key')
  asked.push({ url: url.href, key, redirect: init?.redirect })
  if (url.origin === STORE) {
    if (url.pathname.endsWith('/big.bin')) {
      return new Response(new Uint8Array(16), { status: 200, headers: { 'content-length': String(11 * 1024 * 1024) } })
    }
    // As S3 answers a picture: its bytes, named as nothing in particular.
    return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    })
  }
  if (url.hostname !== 'api.plane.so') throw new TypeError('fetch failed: nothing outside is reached in this test')
  if (key !== (plane.key ?? KEY)) return json({ detail: 'Authentication credentials were not provided or are invalid.' }, 401)
  if (plane.retry) {
    const retry = plane.retry
    plane.retry = undefined
    return json({ detail: 'Request was throttled.' }, 429, { 'retry-after': retry })
  }
  if (plane.failures) {
    plane.failures -= 1
    return json({ error: 'boom' }, 500)
  }
  const path = url.pathname.replace(`/api/v1/workspaces/${SLUG}`, '')
  if (!url.pathname.startsWith(`/api/v1/workspaces/${SLUG}/`)) return json({ error: 'Workspace not found' }, 404)
  if (path === '/projects/') {
    return page([
      { id: P, identifier: 'WEB', name: 'Website', archived_at: null },
      { id: P2, identifier: 'OPS', name: 'Ops', archived_at: null },
    ])
  }
  if (path === '/members/')
    return json([user(ANA, 'Ana', anaEmail), user(BEN, 'Ben', 'ben@else.example'), user(STRANGER, 'Stranger', null)])
  const work = new RegExp(`^/projects/(${P}|${P2})/work-items/$`).exec(path)
  if (work) {
    if (work[1] === P2) return page([])
    if (url.searchParams.get('per_page') === '1')
      return json({ total_results: 3, results: [], next_page_results: true, next_cursor: '1:1:0' })
    if (plane.redirectList) return new Response(null, { status: 302, headers: { location: 'https://evil.example/steal' } })
    if (plane.shapeless) return json({ detail: 'Something else entirely.' })
    const cursor = url.searchParams.get('cursor')
    const items = cursor === '100:1:0' ? ITEMS_2() : ITEMS()
    // People are ids unless asked to be expanded, as Plane's serializer answers.
    const expanded = (url.searchParams.get('expand') ?? '').split(',').includes('assignees')
    const shaped = items.map((i) => (expanded ? i : { ...i, assignees: i.assignees.map((a) => a.id) }))
    if (plane.stuck) return page(shaped, '100:0:0')
    return cursor === '100:1:0' ? page(shaped) : page(shaped, '100:1:0')
  }
  if (path === `/projects/${P}/states/`) {
    return page([
      { id: S_TODO, name: 'Todo', group: 'unstarted', sequence: 2 },
      { id: S_BACKLOG, name: 'Backlog', group: 'backlog', sequence: 1 },
      { id: S_DOING, name: 'In Progress', group: 'started', sequence: 3 },
      { id: S_DONE, name: 'Done', group: 'completed', sequence: 4 },
      { id: S_CANCEL, name: 'Cancelled', group: 'cancelled', sequence: 5 },
    ])
  }
  if (path === `/projects/${P2}/states/`) return page([])
  if (/\/labels\/$/.test(path)) {
    return page(
      path.includes(P)
        ? [
            { id: L_AREA, name: 'Area', parent: null },
            { id: L_UI, name: 'UI', parent: L_AREA },
          ]
        : [],
    )
  }
  if (path === `/projects/${P}/cycles/`) {
    return page([{ id: CYCLE, name: 'Sprint 4', start_date: '2026-10-01T00:00:00Z', end_date: '2026-10-14T00:00:00Z' }])
  }
  if (path === `/projects/${P}/cycles/${CYCLE}/cycle-issues/`) return page([{ id: ID(3) }])
  if (path === `/projects/${P}/modules/`) return page([{ id: MODULE, name: 'Checkout' }])
  if (path === `/projects/${P}/modules/${MODULE}/module-issues/`) return page([{ id: ID(3) }, { id: ID(8) }])
  if (/\/(cycles|modules)\/$/.test(path)) return page([])
  const gone = /^\/projects\/[^/]+\/work-items\/([^/]+)\//.exec(path)
  if (gone && gone[1] === plane.gone) return json({ error: 'The requested resource does not exist.' }, 404)
  const comments = /^\/projects\/[^/]+\/work-items\/([^/]+)\/comments\/$/.exec(path)
  if (comments) {
    // Newest first, whatever is asked: Plane's list ignores order_by.
    return comments[1] === ID(3)
      ? page([
          {
            id: ID(501),
            comment_html: `<p>Seen, <a href="data:text/html,x">see</a>.</p>`,
            created_at: '2026-10-02T11:00:00Z',
            actor: user(ANA, 'Ana', anaEmail),
          },
          { id: ID(500), comment_html: '<p>First!</p>', created_at: '2026-10-02T10:00:00Z', actor: user(STRANGER, 'Stranger', null) },
        ])
      : page([])
  }
  const files = /^\/projects\/[^/]+\/work-items\/([^/]+)\/attachments\/$/.exec(path)
  if (files) {
    return json(
      files[1] === ID(3)
        ? [
            { id: ATT_OK, attributes: { name: 'brief.pdf', type: 'application/pdf', size: 8 }, is_uploaded: true },
            { id: ATT_AWAY, attributes: { name: 'away.png', type: 'image/png', size: 8 }, is_uploaded: true },
            { id: ATT_BIG, attributes: { name: 'big.bin', type: 'application/octet-stream', size: 100 }, is_uploaded: true },
          ]
        : [],
    )
  }
  const one = /^\/projects\/[^/]+\/work-items\/[^/]+\/attachments\/([^/]+)\/$/.exec(path)
  if (one) {
    if (one[1] === plane.laterOn) {
      plane.laterOn = undefined
      return json({ detail: 'Request was throttled.' }, 429, { 'retry-after': '3600' })
    }
    const where =
      one[1] === ATT_OK
        ? `${STORE}/ws/brief.pdf?X-Amz-Signature=abc`
        : one[1] === ATT_BIG
          ? `${STORE}/ws/big.bin?X-Amz-Signature=abc`
          : 'https://evil.example/away.png'
    return new Response(null, { status: 302, headers: { location: where } })
  }
  if (path === `/assets/${PIC}/`)
    return json({ asset_id: PIC, asset_url: `${STORE}/ws/pic.png?X-Amz-Signature=abc`, asset_name: 'pic.png' })
  return json({ error: 'not here' }, 404)
}) as typeof fetch

const slept: number[] = []
pace.sleep = async (ms: number) => {
  slept.push(ms)
}

const call = (path: string, token: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

/* Turns of one import, its claim let go before each: a turn handed back a
   long wait keeps the claim for ten minutes. */
async function turns(id: string, n: number) {
  for (let i = 0; i < n; i++) {
    await owner`update linear_import set claimed_at = null where id = ${id}`
    await importWork().catch(() => {})
    const [r] = await owner<{ state: string }[]>`select state from linear_import where id = ${id}`
    if (r?.state !== 'running') return r?.state
  }
  return 'running'
}

async function untilDone(id: string) {
  for (let i = 0; i < 12; i++) {
    await importWork()
    const [r] = await owner<{ state: string }[]>`select state from linear_import where id = ${id}`
    if (r?.state !== 'running') return r?.state
  }
  return 'running'
}

async function joined(me: Awaited<ReturnType<typeof makeOwner>>, name: string) {
  const p = await addPerson(me.ctx, me.workspaceId, 'member')
  await owner`update actor set name = ${name} where id = ${p.actorId}`
  return p.actorId
}

test('a Plane project comes across with its numbers, states, people, labels, cycle, parts, comments and files', async () => {
  const me = await makeOwner()
  // Ana is here by her email; Ben is paired by hand on Who's who.
  const colleague = await makeOwner()
  anaEmail = (await owner<{ email: string }[]>`select email::text from app_user where actor_id = ${colleague.ctx.actorId}`)[0]!.email
  await owner`insert into membership (id, workspace_id, actor_id, role, joined_at) values (gen_random_uuid(), ${me.workspaceId}, ${colleague.ctx.actorId}, 'member', now())`
  const ben = await joined(me, 'Benjamin')

  const listed = await call('/import/plane/projects', me.token, { key: KEY, workspace: 'https://app.plane.so/acme/projects/' })
  assert.equal(listed.status, 200)
  const { teams } = (await listed.json()) as { teams: { id: string; key: string; issues: number }[] }
  assert.deepEqual(
    teams.map((t) => [t.key, t.issues]),
    [
      ['WEB', 3],
      ['OPS', 0],
    ],
  )
  const who = (await (await call('/import/plane/people', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as {
    people: { key: string; name: string; tasks: number }[]
    matched: Record<string, string>
  }
  assert.deepEqual(who.matched, { [ANA]: colleague.ctx.actorId })

  // A project the key cannot see is not brought, whatever the request named.
  const started = await call('/import/plane', me.token, {
    key: KEY,
    workspace: SLUG,
    teams: [P, '0a000000-0000-4000-8000-0000000000ff'],
    people: { [BEN]: ben },
    options: {},
  })
  assert.equal(started.status, 202)
  const { id } = (await started.json()) as { id: string }
  assert.equal(await untilDone(id), 'done')

  const [project] = await owner<{ id: string; key: string; several_assignees: boolean }[]>`
    select id, key, several_assignees from project where import_id = ${id}`
  assert.equal(project!.key, 'WEB')
  // A work item had two people on it in Plane, so a task may here.
  assert.equal(project!.several_assignees, true)
  const lists = await owner<{ name: string; icon: string; finishes: boolean }[]>`
    select name, icon, finishes from task_list where project_id = ${project!.id} and deleted_at is null order by sort_key`
  assert.deepEqual(
    lists.map((l) => [l.name, l.icon, l.finishes]),
    [
      ['Backlog', 'backlog', false],
      ['Todo', 'open', false],
      ['In Progress', 'started', false],
      ['Done', 'done', true],
      ['Cancelled', 'stopped', true],
    ],
  )
  const tasks = await owner<
    {
      id: string
      number: number
      title: string
      body: unknown
      priority: string | null
      parent_id: string | null
      assignee_ids: string[]
      starts_on: string | null
      due_on: string | null
      list: string
      cycle: string | null
      author_id: string
    }[]
  >`
    select t.id, t.number, t.title, t.body, t.priority::text, t.parent_id, t.assignee_ids, t.starts_on::text, t.due_on::text,
           l.name as list, c.name as cycle, t.author_id
    from task t left join task_list l on l.id = t.list_id left join cycle c on c.id = t.cycle_id
    where t.project_id = ${project!.id} order by t.number`
  // The numbers Plane showed, WEB-3, WEB-7, WEB-8.
  assert.deepEqual(
    tasks.map((t) => t.number),
    [3, 7, 8],
  )
  const [top, part, deeper] = tasks
  assert.equal(top!.priority, 'high')
  assert.equal(deeper!.priority, 'urgent')
  assert.equal(top!.list, 'In Progress')
  assert.equal(deeper!.list, 'Cancelled')
  assert.equal(top!.cycle, 'Sprint 4')
  assert.equal(top!.starts_on, '2026-10-01')
  assert.equal(top!.due_on, '2026-12-01')
  // Ana by her email, Ben by the owner's pairing; the importer is the author.
  assert.deepEqual(top!.assignee_ids.sort(), [colleague.ctx.actorId, ben].sort())
  assert.equal(top!.author_id, me.ctx.actorId)
  // A part of a part is a part of the top of its chain.
  assert.equal(part!.parent_id, top!.id)
  assert.equal(deeper!.parent_id, top!.id)
  const body = JSON.stringify(top!.body)
  assert.match(body, /Created in Plane by Stranger/)
  assert.match(body, /Estimate: 5/)
  assert.match(body, /@Ben/)
  assert.match(body, /https:\/\/docs\.example\/plan/)
  assert.doesNotMatch(body, /javascript:/)
  // The picture in the words and the attachment from Plane's store are files of
  // the project; the one Plane sent elsewhere is named, and so is the big one.
  assert.equal((body.match(/"type":"attachment"/g) ?? []).length, 2)
  assert.match(body, /Attached in Plane: away\.png, big\.bin\./)
  const kept = await owner<{ name: string }[]>`
    select name from file where project_id = ${project!.id} and storage_key is not null order by name`
  assert.deepEqual(kept.map((f) => f.name).sort(), ['Picture.png', 'brief.png'].sort())
  assert.match(JSON.stringify(deeper!.body), /✓ Ticked/)
  const labels = await owner<{ name: string }[]>`
    select l.name::text from task_label tl join label l on l.id = tl.label_id where tl.task_id = ${top!.id} order by l.name`
  assert.deepEqual(
    labels.map((l) => l.name),
    ['Area: UI', 'Module: Checkout'],
  )
  // Comments oldest first, each the importer's row under Plane's name for its writer.
  const comments = await owner<{ said_as: string; author_id: string; body: unknown }[]>`
    select said_as, author_id, body from comment where object_id = ${top!.id} order by created_at`
  assert.deepEqual(
    comments.map((c) => [c.said_as, c.author_id]),
    [
      ['Stranger', me.ctx.actorId],
      ['Ana', me.ctx.actorId],
    ],
  )
  assert.doesNotMatch(JSON.stringify(comments[1]!.body), /data:/)

  // The key went to Plane's API and nowhere else; the store was asked with none,
  // and never was anything asked of another host.
  assert.ok(asked.filter((a) => a.url.startsWith('https://api.plane.so/')).every((a) => a.key === KEY && a.redirect === 'manual'))
  assert.ok(asked.filter((a) => a.url.startsWith(STORE)).every((a) => a.key === null && a.redirect === 'manual'))
  assert.ok(!asked.some((a) => a.url.includes('evil.example')))
  // Big said before a byte was kept: its length was over ten megabytes.
  const [row] = await owner<{ key_enc: string | null; report: Record<string, number> }[]>`
    select key_enc, report from linear_import where id = ${id}`
  assert.equal(row!.key_enc, null)
  assert.equal(row!.report.tasks, 3)
  assert.equal(row!.report.comments, 2)
  assert.equal(row!.report.files, 2)
  assert.equal(row!.report.files_withheld, 1)
  assert.equal(row!.report.files_big, 1)
  assert.equal(row!.report.several, 1)

  // Again: a stopped import gone on with takes up its project and brings nothing twice.
  const again = (await (
    await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P], people: { [BEN]: ben } })
  ).json()) as { id: string }
  assert.equal(await untilDone(again.id), 'done')
  const after = await owner<{ n: number }[]>`select count(*)::int as n from task where project_id = ${project!.id}`
  assert.equal(after[0]!.n, 3)
  const files = await owner<
    { n: number }[]
  >`select count(*)::int as n from file where project_id = ${project!.id} and storage_key is not null`
  assert.equal(files[0]!.n, 2)
})

/* The key is somebody's whole Plane account. */
test('the key is never answered back, logged, or readable by the application', async () => {
  const me = await makeOwner()
  const said: string[] = []
  const keep = { log: console.log, error: console.error, warn: console.warn, info: console.info }
  for (const k of ['log', 'error', 'warn', 'info'] as const) console[k] = (...a: unknown[]) => void said.push(a.map(String).join(' '))
  try {
    const started = await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P2], options: { attachments: false } })
    const { id } = (await started.json()) as { id: string }
    // Listed with every source's, and never the key.
    const listed = await (await call('/import', me.token)).text()
    assert.ok(listed.includes(id) && listed.includes('"source":"plane"'))
    assert.ok(!listed.includes('key_enc') && !listed.includes(KEY))
    // The apps' old door decodes three sources, and is never answered a fourth.
    const old = await (await call('/import/linear', me.token)).text()
    assert.ok(!old.includes(id) && !old.includes('plane'))
    const [line] = await owner<
      { meta: unknown }[]
    >`select meta from activity_event where action = 'import.start' and meta->>'import_id' = ${id}`
    assert.ok(!JSON.stringify(line!.meta).includes(KEY))
    await untilDone(id)
  } finally {
    Object.assign(console, keep)
  }
  assert.ok(!said.some((s) => s.includes(KEY)))
})

test('only the owner starts one, by hand, never through a token; a key and a workspace are held to their shapes', async () => {
  const me = await makeOwner()
  const member = await addPerson(me.ctx, me.workspaceId, 'member')
  const body = { key: KEY, workspace: SLUG, teams: [P] }
  assert.equal((await call('/import/plane/projects', await bearerFor(member.actorId, me.workspaceId), body)).status, 403)
  assert.equal((await call('/import/plane', await issueApiToken(me.ctx.actorId, me.workspaceId, 'agent'), body)).status, 403)
  assert.equal((await call('/import/plane', await bearerFor(me.ctx.actorId, me.workspaceId), body)).status, 403)
  const imp = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: crypto.randomUUID() })
  assert.equal((await call('/import/plane/people', imp, body)).status, 403)
  assert.equal((await call('/import/plane/projects', me.token, { ...body, key: 'lin_api_0123456789abcdef0123' })).status, 400)
  // The workspace is a slug of Plane Cloud's, never somewhere our server goes.
  for (const workspace of ['../admin', 'http://127.0.0.1', 'https://plane.acme.com/acme', 'acme/../x', 'a'.repeat(49)]) {
    const r = await call('/import/plane/projects', me.token, { ...body, workspace })
    assert.equal(r.status, 400, workspace)
  }
  // A key Plane does not take is said, and nothing starts.
  const wrong = await call('/import/plane/projects', me.token, { ...body, key: 'plane_api_wrongwrongwrongwrongwrong' })
  assert.equal(wrong.status, 400)
  assert.equal(((await wrong.json()) as { error: { message: string } }).error.message, 'Plane didn’t accept that key.')
  // Ids from the request are Plane's shape or nothing.
  assert.equal((await call('/import/plane', me.token, { ...body, teams: ['../../x'] })).status, 400)
})

test('Who’s who names only people who have joined here, never an agent or somebody elsewhere', async () => {
  const me = await makeOwner()
  const elsewhere = await makeOwner()
  const agent = await joined(me, 'Robot')
  await owner`insert into agent (actor_id, workspace_id, created_by, reach) values (${agent}, ${me.workspaceId}, ${me.ctx.actorId}, 'mcp')`
  for (const who of [elsewhere.ctx.actorId, agent]) {
    const r = await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P], people: { [ANA]: who } })
    assert.equal(r.status, 400, who)
  }
  // An email of somebody in another workspace is no one here.
  anaEmail = (await owner<{ email: string }[]>`select email::text from app_user where actor_id = ${elsewhere.ctx.actorId}`)[0]!.email
  const who = (await (await call('/import/plane/people', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as {
    people: { key: string; name: string; tasks: number }[]
    matched: Record<string, string>
  }
  assert.deepEqual(who.matched, {})
  assert.deepEqual(
    who.people.map((p) => [p.name, p.tasks]),
    [
      ['Ben', 2],
      ['Ana', 1],
    ],
  )
})

test('a 401 from Plane ends the import and drops the key', async () => {
  const me = await makeOwner()
  const { id } = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P2] })).json()) as { id: string }
  plane = { key: 'plane_api_revokedrevokedrevoked0000' }
  try {
    assert.equal(await untilDone(id), 'failed')
  } finally {
    plane = {}
  }
  const [row] = await owner<{ error: string; key_enc: string | null }[]>`select error, key_enc from linear_import where id = ${id}`
  assert.deepEqual(row, { error: 'Plane stopped accepting the key.', key_enc: null })
})

test('a short 429 is waited out in place, a long one handed back, and three failures end it', async () => {
  const me = await makeOwner()
  const { id } = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P2] })).json()) as { id: string }
  slept.length = 0
  plane = { retry: '7' }
  assert.equal(await untilDone(id), 'done')
  assert.deepEqual(slept, [7000])

  const second = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P2] })).json()) as { id: string }
  plane = { retry: '3600' }
  await importWork()
  let [row] = await owner<{ state: string; key_enc: string | null }[]>`select state, key_enc from linear_import where id = ${second.id}`
  // Handed back: still running, the key kept, taken up when the wait is over.
  assert.equal(row!.state, 'running')
  assert.ok(row!.key_enc)
  await owner`update linear_import set claimed_at = null where id = ${second.id}`
  plane = { failures: 50 }
  try {
    for (let i = 0; i < 4; i++) {
      await importWork().catch(() => {})
      await owner`update linear_import set claimed_at = null where id = ${second.id}`
    }
  } finally {
    plane = {}
  }
  ;[row] = await owner<{ state: string; key_enc: string | null; error: string }[]>`
    select state, key_enc, error from linear_import where id = ${second.id}`
  assert.deepEqual(row, { state: 'failed', key_enc: null, error: 'The import stopped after repeated errors.' })
})

test('a redirect from Plane’s API is never followed, with the key or without', async () => {
  const me = await makeOwner()
  const { id } = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as { id: string }
  plane = { redirectList: true }
  asked.length = 0
  try {
    for (let i = 0; i < 4; i++) {
      await importWork().catch(() => {})
      await owner`update linear_import set claimed_at = null where id = ${id}`
    }
  } finally {
    plane = {}
  }
  assert.ok(!asked.some((a) => a.url.includes('evil.example')))
  const [row] = await owner<{ state: string }[]>`select state from linear_import where id = ${id}`
  assert.equal(row!.state, 'failed')
})

test('Plane’s HTML is read as words: web and mail links only, no picture from elsewhere, and in time linear in its length', () => {
  const { markdown, assets } = planeHtmlToMarkdown(
    '<p><a href="javascript:alert(1)">a</a> <a href="data:text/html,x">b</a> <a href="mailto:x@y.example">c</a> ' +
      '<img src="data:image/png;base64,AAAA"><img src="javascript:x"></p><image-component src="not-an-id"></image-component><script>x()</script>\u0000asset:0\u0000',
  )
  assert.doesNotMatch(markdown, /javascript:|data:/)
  assert.match(markdown, /\[c\]\(mailto:x@y\.example\)/)
  // Words that look like the marker are words, not a picture.
  assert.deepEqual(assets, [])
  assert.doesNotMatch(markdown, /\u0000/)
  // Deep and long input is read through, not walked again for each tag.
  planeHtmlToMarkdown('<ul><li>'.repeat(50_000))
  planeHtmlToMarkdown('<'.repeat(300_000))
  planeHtmlToMarkdown('<a href="'.repeat(40_000))
  planeHtmlToMarkdown('<table><tr><td>'.repeat(30_000))
  planeHtmlToMarkdown('&#'.repeat(100_000) + '&amp;'.repeat(50_000))
  assert.equal(slugOf('https://app.plane.so/Acme-Co/projects'), 'acme-co')
  assert.equal(slugOf('https://plane.acme.com/acme'), null)
})

/* Review of 2 December: a number a task made by hand holds, in a project
   taken up again, is said — and its parts never land under that task. */
test('a number taken by hand in a project taken up again is reported, and no part goes under the hand-made task', async () => {
  const me = await makeOwner()
  const first = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as { id: string }
  const as = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: first.id })
  const made = (await (
    await call('/import/linear/project', as, { team: { id: P, key: 'WEB', name: 'Website' }, states: [], cycles: [] })
  ).json()) as { project_id: string }
  // The first stopped before WEB-3; somebody then made task 3 by hand.
  await owner`update linear_import set state = 'failed', key_enc = null where id = ${first.id}`
  await owner`update project set task_seq = 2 where id = ${made.project_id}`
  const byHand = await call(`/projects/${made.project_id}/tasks`, me.token, { title: 'Made by hand' })
  assert.equal(byHand.status, 201)
  const [hand] = await owner<{ id: string; number: number }[]>`select id, number from task where project_id = ${made.project_id}`
  assert.equal(hand!.number, 3)

  const second = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as { id: string }
  assert.equal(await untilDone(second.id), 'done')
  const tasks = await owner<{ number: number; title: string; parent_id: string | null }[]>`
    select number, title, parent_id from task where project_id = ${made.project_id} order by number`
  // WEB-3 stayed behind, said; the hand-made 3 is as it was; WEB-7 and WEB-8 came, under nobody's task.
  assert.deepEqual(
    tasks.map((t) => [t.number, t.title]),
    [
      [3, 'Made by hand'],
      [7, 'A part'],
      [8, 'A part of a part'],
    ],
  )
  assert.ok(tasks.every((t) => t.parent_id !== hand!.id))
  const [row] = await owner<{ report: Record<string, number>; taken: number[] }[]>`
    select report, taken from linear_import where id = ${second.id}`
  assert.equal(row!.report.numbers_taken, 1)
  assert.deepEqual(row!.taken, [3])
})

test('one work item gone from Plane part-way is brought without what Plane no longer gives, and counted', async () => {
  const me = await makeOwner()
  plane = { gone: ID(3) }
  try {
    const { id } = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as { id: string }
    assert.equal(await untilDone(id), 'done')
    const [row] = await owner<{ report: Record<string, number> }[]>`select report from linear_import where id = ${id}`
    assert.equal(row!.report.tasks, 3)
    assert.equal(row!.report.items_partial, 1)
    assert.equal(row!.report.comments ?? 0, 0)
  } finally {
    plane = {}
  }
})

test('a list in a shape not known, or one that gives the same page again, stops the import rather than ending it done', async () => {
  for (const odd of [{ shapeless: true }, { stuck: true }]) {
    const me = await makeOwner()
    const { id } = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P] })).json()) as { id: string }
    plane = odd
    try {
      assert.equal(await turns(id, 6), 'failed', JSON.stringify(odd))
    } finally {
      plane = {}
    }
    const [row] = await owner<{ error: string }[]>`select error from linear_import where id = ${id}`
    assert.equal(row!.error, 'The import stopped after repeated errors.')
  }
})

test('what a run read once is kept for its next turns, and a wait part-way through an item uploads nothing twice', async () => {
  const me = await makeOwner()
  const { id } = (await (await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P, P2] })).json()) as {
    id: string
  }
  asked.length = 0
  // The picture and brief.pdf go up, then away.png's download says wait an hour.
  plane = { laterOn: ATT_AWAY }
  try {
    assert.equal(await turns(id, 8), 'done')
  } finally {
    plane = {}
  }
  const count = (re: RegExp) => asked.filter((a) => re.test(new URL(a.url).pathname)).length
  // Read once over three turns (the wait, the rest of WEB, then OPS).
  assert.equal(count(/\/members\/$/), 1)
  assert.equal(count(new RegExp(`/projects/${P}/states/$`)), 1)
  const [project] = await owner<{ id: string }[]>`select id from project where import_id = ${id} and imported_from = ${`plane:${P}`}`
  const files = await owner<
    { n: number }[]
  >`select count(*)::int as n from file where project_id = ${project!.id} and storage_key is not null`
  assert.equal(files[0]!.n, 2)
  const [row] = await owner<{ report: Record<string, number> }[]>`select report from linear_import where id = ${id}`
  assert.equal(row!.report.files, 2)
})

test('a file import past its half hour, not yet swept, neither holds the workspace nor is gone on with', async () => {
  const me = await makeOwner()
  const file = (await (
    await call('/import/file', me.token, {
      source: 'trello',
      teams: [{ id: 'board1', name: 'Board', issues: 1 }],
      fingerprint: 'a'.repeat(64),
    })
  ).json()) as { id: string }
  await owner`update linear_import set last_turn_at = now() - interval '31 minutes', created_at = now() - interval '31 minutes' where id = ${file.id}`
  assert.equal((await call(`/import/linear/${file.id}/resume`, me.token, { fingerprint: 'a'.repeat(64) })).status, 404)
  const started = await call('/import/plane', me.token, { key: KEY, workspace: SLUG, teams: [P2] })
  assert.equal(started.status, 202)
  await untilDone(((await started.json()) as { id: string }).id)
})
