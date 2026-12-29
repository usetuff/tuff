import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { importWork } from '../src/importWork.js'
import { commentsOf, inStore, msOf, pace, taskOf } from '../src/clickup.js'
import { estimateOf } from '../src/clickupWork.js'
import { namesOf } from '../src/http/clickupImport.js'
import { issueAccessToken } from '../src/auth/tokens.js'
import { issueApiToken } from '../src/auth/flows.js'
import { aloneFrom, addPerson, bearerFor, closeDb, makeOwner } from './helpers.js'

/*
 * ClickUp. Nothing here talks to
 * ClickUp: its API and its attachment store are answered below, as its
 * reference (developer.clickup.com, API v2) says they answer. Nothing else
 * is reached at all: any other address is a network error, so a test that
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

const TOKEN = 'pk_4242_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345'
const WS = '111'
const STORE = `https://t${WS}.p.clickup-attachments.com`
const L1 = '901'
const L2 = '902'
const ms = (iso: string) => String(Date.parse(iso))

let anaEmail = 'ana@else.example'
const ana = () => ({ id: 1, username: 'Ana', email: anaEmail, color: '#000', initials: 'A', profilePicture: null })
const ben = { id: 2, username: 'Ben', email: 'ben@else.example', color: '#000', initials: 'B', profilePicture: null }
const stranger = { id: 3, username: 'Stranger', email: null, color: '#000', initials: 'S', profilePicture: null }

const task = (o: Record<string, unknown>) => ({
  custom_id: null,
  custom_item_id: 0,
  name: 'A task',
  text_content: '',
  markdown_description: '',
  status: { status: 'to do', type: 'open', orderindex: 1, color: '#ccc' },
  date_created: ms('2026-10-01T09:00:00Z'),
  date_closed: null,
  date_done: null,
  archived: false,
  creator: null,
  assignees: [],
  tags: [],
  parent: null,
  top_level_parent: null,
  priority: null,
  due_date: null,
  start_date: null,
  time_estimate: null,
  checklists: [],
  list: { id: L1, name: 'Website', access: true },
  team_id: WS,
  url: 'https://app.clickup.com/t/x',
  ...o,
})

const TASKS_L1 = () => [
  task({
    id: 'abc3',
    custom_id: 'DEV-3',
    name: 'Parent work',
    markdown_description:
      'The **plan**, [here](https://docs.example/plan) and [not here](javascript:alert(1)).\n\n' + `![pic](${STORE}/t${WS}/u4/pic.png)`,
    status: { status: 'in progress', type: 'custom', orderindex: 2 },
    priority: { id: '2', priority: 'high', color: '#f00' },
    start_date: ms('2026-10-01T00:00:00Z'),
    due_date: ms('2026-12-01T00:00:00Z'),
    time_estimate: 9_000_000,
    assignees: [ana(), ben],
    creator: stranger,
    tags: [{ name: 'ui', tag_fg: '#fff', tag_bg: '#000' }],
    checklists: [
      {
        id: 'cl1',
        name: 'Checklist',
        items: [
          { id: 'c1', name: 'Write copy', resolved: true, parent: null, children: [] },
          { id: 'c2', name: 'Review', resolved: false, parent: null, children: [] },
        ],
      },
    ],
  }),
  task({
    id: 'abc5',
    custom_id: 'DEV-5',
    name: 'Closed work',
    status: { status: 'closed', type: 'closed', orderindex: 4 },
    date_created: ms('2026-10-02T09:00:00Z'),
    date_closed: ms('2026-10-06T09:00:00Z'),
    priority: { id: '1', priority: 'urgent' },
  }),
  task({
    id: 'abc7',
    custom_id: 'DEV-7',
    name: 'A part',
    parent: 'abc3',
    top_level_parent: 'abc3',
    status: { status: 'complete', type: 'done', orderindex: 3 },
    date_done: ms('2026-10-05T10:00:00Z'),
    checklists: [{ id: 'cl2', name: 'Checklist', items: [{ id: 'c3', name: 'Ticked', resolved: true }] }],
  }),
  task({ id: 'abc8', custom_id: 'DEV-8', name: 'A part of a part', parent: 'abc7', top_level_parent: 'abc3', assignees: [ben] }),
  // Added to this list from another: it comes once, from its home list.
  task({ id: 'away1', custom_id: 'OPS-1', name: 'Lives elsewhere', list: { id: '777', name: 'Elsewhere' } }),
  task({ id: 'arch1', custom_id: 'DEV-9', name: 'Archived', archived: true }),
]
/* A list of one task with twenty-five checklist items: written in requests of ten. */
const L3 = '903'
const TASKS_L3 = () => [
  task({
    id: 'big1',
    name: 'Launch',
    list: { id: L3, name: 'Launch' },
    checklists: [
      {
        id: 'cl9',
        name: 'Steps',
        items: Array.from({ length: 25 }, (_, n) => ({ id: `k${n + 1}`, name: `Step ${n + 1}`, resolved: n < 3 })),
      },
    ],
  }),
]
const TASKS_L2 = () => [task({ id: 'z1', name: 'Plain', list: { id: L2, name: 'Website' }, assignees: [2] })]

type Asked = { url: string; auth: string | null; redirect: string | undefined }
const asked: Asked[] = []
/* What a test changes about ClickUp's answers. */
let clickup: {
  token?: string
  /** A 429 once, with these headers. */
  limit?: Record<string, string> | undefined
  /** One answer with few requests left in the minute. */
  low?: Record<string, string> | undefined
  failures?: number
  redirectList?: boolean
  shapeless?: boolean
  /** Every page of a list the first, `last_page` false. */
  stuck?: boolean
  /** A task whose comments and files ClickUp no longer gives. */
  gone?: string
  /** The workspaces answered with a body too large to read. */
  huge?: boolean
  /** Paths refused with a 401 about that thing, not the token. */
  deny?: RegExp
  /** `/team` answered this many times more, then refused: the token revoked. */
  teamOk?: number
  /** A task whose comments answer "wait an hour", once. */
  laterOn?: string | undefined
} = {}

/* What happened, in order: a low answer's body read, a wait. */
const events: string[] = []

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

const comment = (id: number, text: string, at: string, user: unknown, replies = 0) => ({
  id: String(id),
  comment: [{ text }],
  comment_text: text,
  user,
  resolved: false,
  assignee: null,
  reactions: [],
  date: ms(at),
  reply_count: String(replies),
})
/* Thirty comments on DEV-5, so they come in two pages of ClickUp's twenty-five. */
const MANY = Array.from({ length: 30 }, (_, n) =>
  comment(601 + n, `Note ${n + 1}`, `2026-10-03T${String(n % 24).padStart(2, '0')}:00:00Z`, ben),
).sort((a, b) => Number(b.date) - Number(a.date) || Number(b.id) - Number(a.id))

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input))
  const auth = new Headers(init?.headers).get('authorization')
  asked.push({ url: url.href, auth, redirect: init?.redirect })
  if (url.origin === STORE) {
    if (url.pathname.endsWith('/big.bin')) {
      return new Response(new Uint8Array(16), { status: 200, headers: { 'content-length': String(11 * 1024 * 1024) } })
    }
    if (url.pathname.endsWith('/moved.png')) return new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } })
    return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    })
  }
  if (url.hostname !== 'api.clickup.com') throw new TypeError('fetch failed: nothing outside is reached in this test')
  if (auth !== (clickup.token ?? TOKEN)) return json({ err: 'Token invalid', ECODE: 'OAUTH_025' }, 401)
  if (clickup.limit) {
    const headers = clickup.limit
    clickup.limit = undefined
    return json({ err: 'Rate limit reached', ECODE: 'APP_002' }, 429, headers)
  }
  if (clickup.failures) {
    clickup.failures -= 1
    return json({ err: 'boom' }, 500)
  }
  const low = clickup.low
  clickup.low = undefined
  const path = url.pathname.replace('/api/v2', '')
  /* A low answer's body says when it is read: before any wait, or the
     request's timeout runs through the wait. */
  const ok = (body: unknown) =>
    low
      ? new Response(
          new ReadableStream({
            pull(c) {
              events.push('read')
              c.enqueue(new TextEncoder().encode(JSON.stringify(body)))
              c.close()
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json', ...low } },
        )
      : json(body)
  if (clickup.deny?.test(path)) return json({ err: 'Team not authorized', ECODE: 'OAUTH_027' }, 401)
  if (path === '/team' && clickup.teamOk !== undefined) {
    if (clickup.teamOk <= 0) return json({ err: 'Token invalid', ECODE: 'OAUTH_025' }, 401)
    clickup.teamOk -= 1
  }
  if (path === '/team') {
    if (clickup.huge) return new Response(`{"teams":[${'"x",'.repeat(7_000_000)}"x"]}`, { status: 200 })
    return ok({ teams: [{ id: WS, name: 'Acme', members: [{ user: ana() }, { user: ben }, { user: stranger }] }] })
  }
  if (path === `/team/${WS}/space`) return ok({ spaces: [{ id: '21', name: 'Engineering', private: false }] })
  if (path === '/space/21/folder')
    return ok({ folders: [{ id: '31', name: 'Product', lists: [{ id: L1, name: 'Website', task_count: 6 }] }] })
  if (path === '/space/21/list') return ok({ lists: [{ id: L2, name: 'Website', task_count: 1 }] })
  if (path === '/space/21') return ok({ id: '21', name: 'Engineering' })
  if (path === `/list/${L1}`) {
    return ok({
      id: L1,
      name: 'Website',
      task_count: 6,
      folder: { id: '31', name: 'Product', hidden: false, access: true },
      space: { id: '21', access: true },
      statuses: [
        { status: 'to do', type: 'open', orderindex: 1, color: '#ccc' },
        { status: 'backlog', type: 'open', orderindex: 0, color: '#ccc' },
        { status: 'in progress', type: 'custom', orderindex: 2, color: '#ccc' },
        { status: 'complete', type: 'done', orderindex: 3, color: '#ccc' },
        { status: 'closed', type: 'closed', orderindex: 4, color: '#ccc' },
      ],
    })
  }
  if (path === `/list/${L2}`) {
    return ok({
      id: L2,
      name: 'Website',
      task_count: 1,
      // A list outside any folder sits in a hidden one.
      folder: { id: '32', name: 'hidden', hidden: true, access: true },
      space: { id: '21', access: true },
      statuses: [
        { status: 'open', type: 'open', orderindex: 0 },
        // Longer than a state's id may be.
        { status: `waiting on ${'x'.repeat(150)}`, type: 'custom', orderindex: 1 },
        { status: 'complete', type: 'closed', orderindex: 2 },
      ],
    })
  }
  if (path === `/list/${L3}`) {
    return ok({ id: L3, name: 'Launch', folder: { id: '33', name: 'hidden', hidden: true }, space: { id: '21' }, statuses: [] })
  }
  const list = /^\/list\/([0-9]+)\/task$/.exec(path)
  if (list) {
    if (clickup.redirectList) return new Response(null, { status: 302, headers: { location: 'https://evil.example/steal' } })
    if (clickup.shapeless) return ok({ detail: 'Something else entirely.' })
    const all = list[1] === L1 ? TASKS_L1() : list[1] === L2 ? TASKS_L2() : list[1] === L3 ? TASKS_L3() : []
    if (clickup.stuck) return ok({ tasks: all, last_page: false })
    const page = Number(url.searchParams.get('page'))
    return ok({ tasks: page === 0 ? all : [], last_page: true })
  }
  const gone = /^\/task\/([a-z0-9]+)/.exec(path)
  if (gone && gone[1] === clickup.gone) return json({ err: 'Task not found', ECODE: 'ITEM_013' }, 404)
  const comments = /^\/task\/([a-z0-9]+)\/comment$/.exec(path)
  if (comments && comments[1] === clickup.laterOn) {
    clickup.laterOn = undefined
    return json({ err: 'Rate limit reached' }, 429, { 'retry-after': '3600' })
  }
  if (comments?.[1] === 'long1') {
    // Endless pages of long comments: reading stops at what a task keeps.
    const before = Number(url.searchParams.get('start_id') ?? 100_000)
    return ok({
      comments: Array.from({ length: 25 }, (_, n) =>
        comment(before - 1 - n, 'w'.repeat(100_000), `2026-10-0${1 + (n % 9)}T00:00:00Z`, ben),
      ),
    })
  }
  if (comments) {
    if (comments[1] === 'abc3') {
      return ok({
        comments: [
          comment(502, 'Seen, [see](data:text/html,x).', '2026-10-02T11:00:00Z', ana(), 1),
          comment(501, 'First!', '2026-10-02T10:00:00Z', stranger),
        ],
      })
    }
    if (comments[1] === 'abc5') {
      const startId = url.searchParams.get('start_id')
      const from = startId ? MANY.findIndex((c) => c.id === startId) + 1 : 0
      return ok({ comments: MANY.slice(from, from + 25) })
    }
    return ok({ comments: [] })
  }
  if (path === '/comment/502/reply') return ok({ comments: [comment(503, 'A reply', '2026-10-02T12:00:00Z', ben)] })
  const one = /^\/task\/([a-z0-9]+)$/.exec(path)
  if (one) {
    const attachments =
      one[1] === 'abc3'
        ? [
            { id: 'u1.pdf', title: 'brief.pdf', url: `${STORE}/t${WS}/u1/brief.pdf`, size: 8, extension: 'pdf' },
            // Another ClickUp workspace's store, somewhere else, and a big one.
            { id: 'u2.png', title: 'away.png', url: `https://t999.p.clickup-attachments.com/t999/u2/away.png`, size: 8 },
            { id: 'u3.png', title: 'elsewhere.png', url: 'https://evil.example/x.png', size: 8 },
            { id: 'u5.bin', title: 'big.bin', url: `${STORE}/t${WS}/u3/big.bin`, size: 100 },
            // The picture in the words, attached as well: put once.
            { id: 'u4.png', title: 'pic.png', url: `${STORE}/t${WS}/u4/pic.png`, size: 8 },
          ]
        : []
    return ok({ id: one[1], attachments })
  }
  return json({ err: 'not here' }, 404)
}) as typeof fetch

const slept: number[] = []
pace.sleep = async (ms: number) => {
  events.push('sleep')
  slept.push(ms)
}

const call = (path: string, token: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

async function turns(id: string, n: number) {
  for (let i = 0; i < n; i++) {
    await owner`update linear_import set claimed_at = null where id = ${id}`
    await importWork().catch(() => {})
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

const start = async (token: string, body: Record<string, unknown>) =>
  ((await (await call('/import/clickup', token, { token: TOKEN, ...body })).json()) as { id: string }).id

test('ClickUp lists come across with their custom numbers, statuses, people, tags, parts, checklists, comments and files', async () => {
  const me = await makeOwner()
  // Ana is here by her email; Ben is paired by hand on Who's who.
  const colleague = await makeOwner()
  anaEmail = (await owner<{ email: string }[]>`select email::text from app_user where actor_id = ${colleague.ctx.actorId}`)[0]!.email
  await owner`insert into membership (id, workspace_id, actor_id, role, joined_at) values (gen_random_uuid(), ${me.workspaceId}, ${colleague.ctx.actorId}, 'member', now())`
  const benHere = await joined(me, 'Benjamin')

  const listed = await call('/import/clickup/lists', me.token, { token: TOKEN })
  assert.equal(listed.status, 200)
  const { teams } = (await listed.json()) as { teams: { id: string; name: string; issues: number; space: string; folder: string | null }[] }
  assert.deepEqual(
    teams.map((t) => [t.id, t.name, t.issues, t.space, t.folder]),
    [
      [L1, 'Website', 6, 'Engineering', 'Product'],
      [L2, 'Website', 1, 'Engineering', null],
    ],
  )
  const who = (await (await call('/import/clickup/people', me.token, { token: TOKEN, teams: [L1, L2] })).json()) as {
    people: { key: string; name: string; tasks: number }[]
    matched: Record<string, string>
    several: boolean
  }
  assert.deepEqual(who.matched, { '1': colleague.ctx.actorId })
  assert.equal(who.several, true)
  // Ben is on two tasks by his object and one by his id alone.
  assert.deepEqual(
    who.people.map((p) => [p.name, p.tasks]),
    [
      ['Ben', 3],
      ['Ana', 1],
    ],
  )

  // A list the token cannot see is not brought, whatever the request named;
  // the start asks each chosen list by its id, not every space again.
  asked.length = 0
  const started = await call('/import/clickup', me.token, {
    token: TOKEN,
    teams: [L1, L2, '999999'],
    people: { '2': benHere },
    options: {},
  })
  assert.equal(started.status, 202)
  const { id } = (await started.json()) as { id: string }
  const paths = asked.map((a) => new URL(a.url).pathname)
  assert.ok(paths.includes(`/api/v2/list/${L1}`) && paths.includes('/api/v2/list/999999'))
  assert.ok(!paths.some((x) => x.includes('/folder')))
  asked.length = 0
  assert.equal(await turns(id, 12), 'done')

  const projects = await owner<{ id: string; name: string; key: string; several_assignees: boolean; imported_from: string }[]>`
    select id, name, key, several_assignees, imported_from from project where import_id = ${id} order by name`
  // Two chosen lists share a name: each is named under its folder, or its space.
  assert.deepEqual(
    projects.map((p) => [p.name, p.imported_from]),
    [
      ['Engineering › Website', `clickup:${L2}`],
      ['Product › Website', `clickup:${L1}`],
    ],
  )
  const project = projects.find((p) => p.imported_from === `clickup:${L1}`)!
  const plain = projects.find((p) => p.imported_from === `clickup:${L2}`)!
  // Every task in the list has a custom id of one prefix: its key, and its numbers.
  assert.equal(project.key, 'DEV')
  assert.equal(project.several_assignees, true)
  const lists = await owner<{ name: string; icon: string; finishes: boolean }[]>`
    select name, icon, finishes from task_list where project_id = ${project.id} and deleted_at is null order by sort_key`
  assert.deepEqual(
    lists.map((l) => [l.name, l.icon, l.finishes]),
    [
      ['Backlog', 'backlog', false],
      ['To do', 'open', false],
      ['In progress', 'started', false],
      ['Complete', 'done', true],
      ['Closed', 'done', true],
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
      list: string | null
      completed_at: Date | null
      author_id: string
    }[]
  >`
    select t.id, t.number, t.title, t.body, t.priority::text, t.parent_id, t.assignee_ids, t.starts_on::text, t.due_on::text,
           l.name as list, t.completed_at, t.author_id
    from task t left join task_list l on l.id = t.list_id
    where t.project_id = ${project.id} order by t.number`
  // DEV-3, 5, 7 and 8; the archived one and the one living elsewhere stay; the
  // checklist's two items are parts numbered after the highest ClickUp kept.
  assert.deepEqual(
    tasks.map((t) => [t.number, t.title]),
    [
      [3, 'Parent work'],
      [5, 'Closed work'],
      [7, 'A part'],
      [8, 'A part of a part'],
      [9, 'Write copy'],
      [10, 'Review'],
    ],
  )
  const [top, closed, part, deeper, copy, review] = tasks
  assert.equal(top!.priority, 'high')
  assert.equal(closed!.priority, 'urgent')
  assert.equal(top!.list, 'In progress')
  assert.equal(closed!.list, 'Closed')
  assert.ok(closed!.completed_at)
  assert.equal(top!.starts_on, '2026-10-01')
  assert.equal(top!.due_on, '2026-12-01')
  // Ana by her email, Ben by the owner's pairing; the importer is the author.
  assert.deepEqual(top!.assignee_ids.sort(), [colleague.ctx.actorId, benHere].sort())
  assert.equal(top!.author_id, me.ctx.actorId)
  // A part of a part is a part of the top of its chain; a checklist's items are parts, ticked as they were.
  assert.equal(part!.parent_id, top!.id)
  assert.equal(deeper!.parent_id, top!.id)
  assert.equal(copy!.parent_id, top!.id)
  assert.ok(copy!.completed_at)
  assert.equal(review!.completed_at, null)
  assert.match(JSON.stringify(part!.body), /✓ Ticked/)
  const body = JSON.stringify(top!.body)
  assert.match(body, /Created in ClickUp by Stranger/)
  assert.match(body, /Estimate: 2h 30m/)
  assert.match(body, /https:\/\/docs\.example\/plan/)
  assert.doesNotMatch(body, /javascript:/)
  // Kept numbers need no link back; numbered here, the first line says where from.
  assert.doesNotMatch(body, /Imported from ClickUp/)
  // The picture in the words (attached as well, put once) and brief.pdf are files of the
  // project; another workspace's store, another host and the big one are named.
  assert.equal((body.match(/"type":"attachment"/g) ?? []).length, 3)
  assert.match(body, /Attached in ClickUp: away\.png, elsewhere\.png, big\.bin\./)
  const kept = await owner<{ name: string }[]>`
    select name from file where project_id = ${project.id} and storage_key is not null order by name`
  assert.deepEqual(
    kept.map((f) => f.name),
    ['brief.png', 'pic.png'],
  )
  const labels = await owner<{ name: string }[]>`
    select l.name::text from task_label tl join label l on l.id = tl.label_id where tl.task_id = ${top!.id}`
  assert.deepEqual(
    labels.map((l) => l.name),
    ['ui'],
  )
  // Comments oldest first, a reply after what it answers, each the importer's row under ClickUp's name.
  const comments = await owner<{ said_as: string; author_id: string; body: unknown }[]>`
    select said_as, author_id, body from comment where object_id = ${top!.id} order by created_at`
  assert.deepEqual(
    comments.map((c) => [c.said_as, c.author_id]),
    [
      ['Stranger', me.ctx.actorId],
      ['Ana', me.ctx.actorId],
      ['Ben', me.ctx.actorId],
    ],
  )
  assert.doesNotMatch(JSON.stringify(comments[1]!.body), /data:/)
  // Thirty comments, paged twenty-five at a time, all of them.
  const [{ n: many } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from comment where object_id = ${closed!.id}`
  assert.equal(many, 30)

  // A list without custom ids is numbered here, and says where each came from.
  const [z1] = await owner<{ number: number; body: unknown; assignee_ids: string[] }[]>`
    select number, body, assignee_ids from task where project_id = ${plain.id}`
  assert.equal(z1!.number, 1)
  assert.match(JSON.stringify(z1!.body), /Imported from ClickUp: /)
  assert.match(JSON.stringify(z1!.body), /"href":"https:\/\/app\.clickup\.com\/t\/z1"/)
  // Named by its id alone, paired by the owner.
  assert.deepEqual(z1!.assignee_ids, [benHere])

  // The token went to ClickUp's API and nowhere else, never followed a
  // redirect; the store was asked with none, and nothing else was asked.
  assert.ok(asked.filter((a) => a.url.startsWith('https://api.clickup.com/')).every((a) => a.auth === TOKEN && a.redirect === 'manual'))
  assert.ok(asked.filter((a) => a.url.startsWith(STORE)).every((a) => a.auth === null && a.redirect === 'manual'))
  assert.ok(!asked.some((a) => a.url.includes('evil.example') || a.url.includes('t999')))
  // The big one said before a byte was kept, by its length.
  const [row] = await owner<{ key_enc: string | null; report: Record<string, number> }[]>`
    select key_enc, report from linear_import where id = ${id}`
  assert.equal(row!.key_enc, null)
  assert.equal(row!.report.projects, 2)
  assert.equal(row!.report.tasks, 7)
  assert.equal(row!.report.comments, 33)
  assert.equal(row!.report.files, 2)
  assert.equal(row!.report.files_withheld, 2)
  assert.equal(row!.report.files_big, 1)
  assert.equal(row!.report.several, 1)

  // Again: an import gone on with takes up its projects and brings nothing twice.
  const again = await start(me.token, { teams: [L1, L2], people: { '2': benHere } })
  assert.equal(await turns(again, 12), 'done')
  const [{ n: after } = { n: -1 }] = await owner<
    { n: number }[]
  >`select count(*)::int as n from task where project_id in ${owner([project.id, plain.id])}`
  assert.equal(after, 7)
  const [{ n: files } = { n: -1 }] = await owner<{ n: number }[]>`
    select count(*)::int as n from file where project_id = ${project.id} and storage_key is not null`
  assert.equal(files, 2)
})

test('Bring attachments off asks ClickUp for no task and fetches no file', async () => {
  const me = await makeOwner()
  asked.length = 0
  const id = await start(me.token, { teams: [L1], options: { attachments: false } })
  assert.equal(await turns(id, 12), 'done')
  assert.ok(!asked.some((a) => /\/api\/v2\/task\/[a-z0-9]+$/.test(new URL(a.url).pathname)))
  assert.ok(!asked.some((a) => a.url.startsWith(STORE)))
  const [row] = await owner<{ report: Record<string, number> }[]>`select report from linear_import where id = ${id}`
  assert.equal(row!.report.files ?? 0, 0)
  assert.equal(row!.report.files_named, 1)
})

/* The token is somebody's whole ClickUp account. */
test('the token is never answered back, logged, or readable by the application', async () => {
  const me = await makeOwner()
  const said: string[] = []
  const keep = { log: console.log, error: console.error, warn: console.warn, info: console.info }
  for (const k of ['log', 'error', 'warn', 'info'] as const) console[k] = (...a: unknown[]) => void said.push(a.map(String).join(' '))
  try {
    const id = await start(me.token, { teams: [L2], options: { attachments: false } })
    const listed = await (await call('/import', me.token)).text()
    assert.ok(listed.includes(id) && listed.includes('"source":"clickup"'))
    assert.ok(!listed.includes('key_enc') && !listed.includes(TOKEN))
    // The apps' old door decodes three sources, and is never answered a fourth.
    const old = await (await call('/import/linear', me.token)).text()
    assert.ok(!old.includes(id) && !old.includes('clickup'))
    const [line] = await owner<{ meta: unknown }[]>`
      select meta from activity_event where action = 'import.start' and meta->>'import_id' = ${id}`
    assert.ok(!JSON.stringify(line!.meta).includes(TOKEN))
    assert.equal(await turns(id, 12), 'done')
    const [end] = await owner<{ meta: unknown }[]>`
      select meta from activity_event where action = 'import.end' and meta->>'import_id' = ${id}`
    assert.ok(end, 'the end is in the audit log')
  } finally {
    Object.assign(console, keep)
  }
  assert.ok(!said.some((s) => s.includes(TOKEN)))
  const [sealed] = await owner<{ n: number }[]>`select count(*)::int as n from linear_import where key_enc like ${'%' + TOKEN + '%'}`
  assert.equal(sealed!.n, 0)
})

test('only the owner starts one, by hand, never through a token; a token and list ids are held to their shapes', async () => {
  const me = await makeOwner()
  const member = await addPerson(me.ctx, me.workspaceId, 'member')
  const body = { token: TOKEN, teams: [L1] }
  assert.equal((await call('/import/clickup/lists', await bearerFor(member.actorId, me.workspaceId), body)).status, 403)
  assert.equal((await call('/import/clickup', await issueApiToken(me.ctx.actorId, me.workspaceId, 'agent'), body)).status, 403)
  assert.equal((await call('/import/clickup', await bearerFor(me.ctx.actorId, me.workspaceId), body)).status, 403)
  const imp = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: crypto.randomUUID() })
  assert.equal((await call('/import/clickup/people', imp, body)).status, 403)
  for (const token of [
    'lin_api_0123456789abcdef0123',
    'pk_42_short',
    'pk_x_ABCDEFGHIJKLMNOPQRSTUV',
    `pk_42_${'A'.repeat(20)}\nX-Evil: 1`,
  ]) {
    assert.equal((await call('/import/clickup/lists', me.token, { token })).status, 400, token)
  }
  // A token ClickUp does not take is said, and nothing starts.
  const wrong = await call('/import/clickup/lists', me.token, { token: 'pk_1_WRONGWRONGWRONGWRONGWRONG' })
  assert.equal(wrong.status, 400)
  assert.equal(((await wrong.json()) as { error: { message: string } }).error.message, 'ClickUp didn’t accept that token.')
  // Ids from the request are ClickUp's shape or nothing.
  for (const teams of [['../../team'], ['901/../x'], [], Array.from({ length: 51 }, (_, n) => String(n + 1))]) {
    assert.equal((await call('/import/clickup', me.token, { ...body, teams })).status, 400, JSON.stringify(teams).slice(0, 40))
  }
})

test('Who’s who names only people who have joined here, never an agent, somebody elsewhere, or a namesake', async () => {
  const me = await makeOwner()
  const elsewhere = await makeOwner()
  const agent = await joined(me, 'Robot')
  await owner`insert into agent (actor_id, workspace_id, created_by, reach) values (${agent}, ${me.workspaceId}, ${me.ctx.actorId}, 'mcp')`
  for (const who of [elsewhere.ctx.actorId, agent]) {
    const r = await call('/import/clickup', me.token, { token: TOKEN, teams: [L1], people: { '1': who } })
    assert.equal(r.status, 400, who)
  }
  // An email of somebody in another workspace is no one here, and a member called Ben is not ClickUp's Ben.
  await joined(me, 'Ben')
  anaEmail = (await owner<{ email: string }[]>`select email::text from app_user where actor_id = ${elsewhere.ctx.actorId}`)[0]!.email
  const who = (await (await call('/import/clickup/people', me.token, { token: TOKEN, teams: [L1] })).json()) as {
    matched: Record<string, string>
  }
  assert.deepEqual(who.matched, {})
  const id = await start(me.token, { teams: [L1], options: { attachments: false } })
  assert.equal(await turns(id, 12), 'done')
  const [top] = await owner<{ assignee_ids: string[]; body: unknown }[]>`
    select t.assignee_ids, t.body from task t join project p on p.id = t.project_id where p.import_id = ${id} and t.number = 3`
  assert.deepEqual(top!.assignee_ids, [])
  assert.match(JSON.stringify(top!.body), /Assigned in ClickUp to Ana, Ben/)
})

test('a 401 from ClickUp ends the import and drops the token', async () => {
  const me = await makeOwner()
  const id = await start(me.token, { teams: [L2] })
  clickup = { token: 'pk_1_REVOKEDREVOKEDREVOKED00' }
  try {
    assert.equal(await turns(id, 12), 'failed')
  } finally {
    clickup = {}
  }
  const [row] = await owner<{ error: string; key_enc: string | null }[]>`select error, key_enc from linear_import where id = ${id}`
  assert.deepEqual(row, { error: 'ClickUp stopped accepting the key.', key_enc: null })
})

test('the minute’s limit is waited out in place, a long wait handed back, and three failures end it', async () => {
  const me = await makeOwner()
  const id = await start(me.token, { teams: [L2] })
  slept.length = 0
  events.length = 0
  // Refused until the minute turns, said as a moment in seconds; then, asked again, low on what is left.
  const now = Math.floor(Date.now() / 1000)
  clickup = {
    limit: { 'x-ratelimit-limit': '100', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(now + 8) },
    low: { 'x-ratelimit-remaining': '2', 'x-ratelimit-reset': String(now + 20) },
  }
  assert.equal(await turns(id, 12), 'done')
  assert.equal(slept.length, 2)
  // The low answer was read whole before the wait, which came before the next request.
  assert.deepEqual(events.slice(0, 3), ['sleep', 'read', 'sleep'])
  assert.ok(slept[0]! > 5_000 && slept[0]! <= 9_000, String(slept[0]))
  assert.ok(slept[1]! > 15_000 && slept[1]! <= 21_000, String(slept[1]))

  const second = await start(me.token, { teams: [L2] })
  clickup = { limit: { 'retry-after': '3600' } }
  await owner`update linear_import set claimed_at = null where id = ${second}`
  await importWork()
  let [row] = await owner<{ state: string; key_enc: string | null }[]>`select state, key_enc from linear_import where id = ${second}`
  // Handed back: still running, the token kept, taken up when the wait is over.
  assert.equal(row!.state, 'running')
  assert.ok(row!.key_enc)
  clickup = { failures: 50 }
  try {
    assert.equal(await turns(second, 4), 'failed')
  } finally {
    clickup = {}
  }
  ;[row] = await owner<{ state: string; key_enc: string | null; error: string }[]>`
    select state, key_enc, error from linear_import where id = ${second}`
  assert.deepEqual(row, { state: 'failed', key_enc: null, error: 'The import stopped after repeated errors.' })
})

test('a redirect from ClickUp’s API is never followed, with the token or without', async () => {
  const me = await makeOwner()
  const id = await start(me.token, { teams: [L1] })
  clickup = { redirectList: true }
  asked.length = 0
  try {
    assert.equal(await turns(id, 4), 'failed')
  } finally {
    clickup = {}
  }
  assert.ok(!asked.some((a) => a.url.includes('evil.example')))
})

test('a list in a shape not known, or one that gives the same page again, stops the import rather than ending it done', async () => {
  for (const odd of [{ shapeless: true }, { stuck: true }]) {
    const me = await makeOwner()
    const id = await start(me.token, { teams: [L1] })
    clickup = odd
    try {
      assert.equal(await turns(id, 6), 'failed', JSON.stringify(odd))
    } finally {
      clickup = {}
    }
    const [row] = await owner<{ error: string; report: Record<string, number> }[]>`select error, report from linear_import where id = ${id}`
    assert.equal(row!.error, 'The import stopped after repeated errors.')
    assert.equal(row!.report.tasks ?? 0, 0)
  }
})

test('one task gone from ClickUp part-way is brought without what ClickUp no longer gives, and counted', async () => {
  const me = await makeOwner()
  clickup = { gone: 'abc3' }
  try {
    const id = await start(me.token, { teams: [L1] })
    assert.equal(await turns(id, 12), 'done')
    const [row] = await owner<{ report: Record<string, number> }[]>`select report from linear_import where id = ${id}`
    assert.equal(row!.report.tasks, 6)
    assert.equal(row!.report.items_partial, 1)
    // DEV-5's thirty came; DEV-3's did not.
    assert.equal(row!.report.comments, 30)
  } finally {
    clickup = {}
  }
})

test('an answer too large to read is refused, not read', async () => {
  const me = await makeOwner()
  clickup = { huge: true }
  try {
    const r = await call('/import/clickup/lists', me.token, { token: TOKEN })
    assert.equal(r.status, 502)
    assert.equal(((await r.json()) as { error: { message: string } }).error.message, 'Couldn’t reach ClickUp. Try again.')
  } finally {
    clickup = {}
  }
})

test('an import’s token writes only into its own workspace’s import, never another’s', async () => {
  const me = await makeOwner()
  const other = await makeOwner()
  const mine = await start(me.token, { teams: [L2] })
  const theirs = await start(other.token, { teams: [L2] })
  const as = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: mine })
  const made = (await (
    await call('/import/linear/project', as, { team: { id: L2, key: '', name: 'Website' }, states: [], cycles: [] })
  ).json()) as { project_id: string }
  const page = {
    project_id: made.project_id,
    issues: [
      {
        title: 'Planted',
        body: '',
        priority: 0,
        dueDate: null,
        createdAt: '2026-10-01T00:00:00Z',
        completedAt: null,
        state: null,
        assignee: null,
        creator: null,
        labels: [],
        cycle: null,
        parent: null,
        comments: [],
      },
    ],
  }
  // The other workspace's import token, its own or naming this import.
  const theirsAs = await issueAccessToken({ sub: other.ctx.actorId, workspace_id: other.workspaceId, via: 'import', imp: theirs })
  const crossed = await issueAccessToken({ sub: other.ctx.actorId, workspace_id: other.workspaceId, via: 'import', imp: mine })
  const borrowed = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: theirs })
  for (const t of [theirsAs, crossed, borrowed]) {
    assert.equal((await call('/import/linear/issues', t, page)).status, 403)
  }
  const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from task where project_id = ${made.project_id}`
  assert.equal(n, 0)
  await owner`update linear_import set state = 'failed', key_enc = null where id in ${owner([mine, theirs])}`
})

test('files only from this ClickUp workspace’s store, by https, and never by a redirect', async () => {
  const good = `${STORE}/t${WS}/u1/brief.pdf`
  assert.ok(inStore(good, WS))
  for (const url of [
    `https://t999.p.clickup-attachments.com/t999/u1/x.png`,
    `https://t${WS}.p.clickup-attachments.com/t999/u1/x.png`,
    `http://t${WS}.p.clickup-attachments.com/t${WS}/u1/x.png`,
    `https://t${WS}.p.clickup-attachments.com:8443/t${WS}/u1/x.png`,
    `https://user:pw@t${WS}.p.clickup-attachments.com/t${WS}/u1/x.png`,
    `https://t${WS}.p.clickup-attachments.com.evil.example/t${WS}/u1/x.png`,
    `https://evil.example/t${WS}/u1/x.png`,
    'https://169.254.169.254/latest/meta-data/',
    'https://127.0.0.1/x',
    'file:///etc/passwd',
    'javascript:alert(1)',
  ]) {
    assert.equal(inStore(url, WS), null, url)
  }
  assert.equal(inStore(good, null), null)
  assert.equal(inStore(good, '../1'), null)
  // A redirect from the store is not followed: the file is named instead.
  const { fromStore } = await import('../src/clickup.js')
  asked.length = 0
  assert.equal(await fromStore(`${STORE}/t${WS}/u9/moved.png`, WS), 'withheld')
  assert.equal(asked.length, 1)
  assert.equal(asked[0]!.redirect, 'manual')
  assert.equal(await fromStore(`${STORE}/t${WS}/u3/big.bin`, WS), 'big')
})

test('ClickUp’s shapes are held: ids, times, estimates and names', () => {
  // Not a task: an id that would go into a path as something else.
  assert.equal(taskOf({ id: '../x' }), null)
  assert.equal(taskOf({ id: 'abc/def' }), null)
  const t = taskOf({
    id: 'abc1',
    parent: '../../team',
    top_level_parent: 'abc1',
    assignees: [{ id: '../1' }, 7, '8', { id: 9, username: 'x'.repeat(500) }],
    priority: { id: '9', priority: 'whatever' },
    date_created: 'yesterday',
    due_date: '99999999999999999',
    tags: [{ name: 'a' }, 'b', null],
  })!
  assert.equal(t.parent, null)
  assert.deepEqual(
    t.assignees.map((a) => (typeof a === 'string' ? a : a.id)),
    ['7', '8', '9'],
  )
  assert.equal((t.assignees[2] as { name: string }).name.length, 200)
  assert.equal(t.priority, 0)
  assert.equal(t.created, null)
  assert.equal(t.due, null)
  assert.deepEqual(t.tags, ['a'])
  assert.equal(msOf('1759276800000'), '2025-10-01T00:00:00.000Z')
  assert.equal(estimateOf(9_000_000), '2h 30m')
  assert.equal(estimateOf(2_700_000), '45m')
  assert.equal(estimateOf(7_200_000), '2h')
  assert.deepEqual(
    namesOf([
      { id: '1', key: '', name: 'Backlog', issues: 1, workspace: 'A', space: 'S', folder: 'F' },
      { id: '2', key: '', name: 'backlog', issues: 1, workspace: 'A', space: 'T', folder: null },
      { id: '3', key: '', name: 'Bugs', issues: 1, workspace: 'A', space: 'T', folder: null },
    ]).map((l) => l.name),
    ['F › Backlog', 'T › backlog', 'Bugs'],
  )
})

/* Review of 4 December: a page taken up again after a wait part-way through it is not "the same page again". */
test('a long wait part-way through a page is taken up again, and every task comes once', async () => {
  const me = await makeOwner()
  const id = await start(me.token, { teams: [L1] })
  // DEV-3 is written, then DEV-5's comments say wait an hour.
  clickup = { laterOn: 'abc5' }
  try {
    assert.equal(await turns(id, 12), 'done')
  } finally {
    clickup = {}
  }
  const tasks = await owner<{ number: number }[]>`
    select t.number from task t join project p on p.id = t.project_id where p.import_id = ${id} order by t.number`
  assert.deepEqual(
    tasks.map((t) => t.number),
    [3, 5, 7, 8, 9, 10],
  )
  const [row] = await owner<{ report: Record<string, number> }[]>`select report from linear_import where id = ${id}`
  assert.equal(row!.report.tasks, 6)
})

test('a task taken up again part-way through its checklist brings the rest of its items, once', async () => {
  const me = await makeOwner()
  const id = await start(me.token, { teams: [L3] })
  // The second request of the task's items is answered "busy": the turn waits.
  const send = app.request.bind(app)
  let pages = 0
  app.request = ((input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith('/api/import/linear/issues') && ++pages === 2) {
      return new Response(JSON.stringify({ error: { code: 'busy' } }), { status: 503, headers: { 'retry-after': '5' } })
    }
    return send(input as string, init)
  }) as typeof app.request
  try {
    assert.equal(await turns(id, 12), 'done')
  } finally {
    app.request = send
  }
  assert.ok(pages >= 3, String(pages))
  const parts = await owner<{ title: string; done: boolean }[]>`
    select t.title, t.completed_at is not null as done from task t join project p on p.id = t.project_id
    where p.import_id = ${id} and t.parent_id is not null order by t.number`
  assert.equal(parts.length, 25)
  assert.equal(new Set(parts.map((x) => x.title)).size, 25)
  assert.equal(parts.filter((x) => x.done).length, 3)
})

test('a 401 about one task is that task coming without its comments; a 401 the token gets everywhere ends it', async () => {
  const me = await makeOwner()
  const one = await start(me.token, { teams: [L1] })
  clickup = { deny: /^\/task\/abc3\/comment$/ }
  try {
    assert.equal(await turns(one, 12), 'done')
  } finally {
    clickup = {}
  }
  const [row] = await owner<{ report: Record<string, number> }[]>`select report from linear_import where id = ${one}`
  assert.equal(row!.report.items_partial, 1)
  assert.equal(row!.report.comments, 30)

  // Another workspace, so nothing of the list is there yet and DEV-3's comments are asked.
  const other = await makeOwner()
  const two = await start(other.token, { teams: [L1] })
  // The token is taken back after the first turn's people are read.
  clickup = { deny: /^\/task\/abc3\/comment$/, teamOk: 1 }
  try {
    assert.equal(await turns(two, 12), 'failed')
  } finally {
    clickup = {}
  }
  const [ended] = await owner<{ error: string; key_enc: string | null }[]>`select error, key_enc from linear_import where id = ${two}`
  assert.deepEqual(ended, { error: 'ClickUp stopped accepting the key.', key_enc: null })
})

test('a task’s comments stop being read at what a task keeps', async () => {
  asked.length = 0
  const got = await commentsOf(TOKEN, 'long1')
  assert.equal(got.length, 25)
  assert.equal(asked.filter((a) => a.url.includes('/task/long1/comment')).length, 1)
})
