import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { issueApiToken } from '../src/auth/flows.js'
import { applyEdits, EDITS_MOST, EditRefused, keepSaid, type Node, unmarked, WORDS_MOST } from '../src/mcp/edits.js'
import { markdown } from '../src/prompt.js'
import { fromMarkdown } from '../src/mcp/markdown.js'
import * as Y from 'yjs'
import { writeBody } from '../src/coedit.js'
import { bodyOf, FRAGMENT, mergeInto, stateFrom, toElement } from '../src/yjson.js'
import { addPerson, asTableOwner, bearerFor, closeDb, makeOwner, uuidv7 } from './helpers.js'

after(async () => {
  await closeDb()
})

/*
 * Reads in Markdown and point edits.
 * An agent reads a body as the Markdown it writes, changes a few words of
 * it in place without the rest going through Markdown, and a body read and
 * written back unchanged is the body it was.
 */
type J = Record<string, unknown>
type Result = { content: { type: string; text: string }[]; isError?: boolean }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const p = (...content: Node[]): Node => ({ type: 'paragraph', content })
const t = (text: string, ...marks: string[]): Node =>
  marks.length ? { type: 'text', text, marks: marks.map((type) => ({ type })) } : { type: 'text', text }
const doc = (...content: Node[]): Node => ({ type: 'doc', content })
const refusal = (f: () => unknown) => {
  try {
    f()
  } catch (e) {
    assert.ok(e instanceof EditRefused, String(e))
    return e.message
  }
  assert.fail('should be refused')
}

/* ------------------------------------------------------------ the edits */

test('an edit replaces its words and nothing else: marks, mentions and chips around it stay', () => {
  const chip = { type: 'taskref', attrs: { id: 't1', projectId: 'p1', number: 41, key: 'ACM', title: 'Menu' } }
  const mention = { type: 'mention', attrs: { id: 'a1', label: 'Sam' } }
  const body = doc(p(t('Ask '), mention, t(' about the '), t('blue', 'bold'), t(' button, see '), chip, t(' now.')))
  const { body: out, replaced } = applyEdits(body, [{ old: 'blue', new: 'green' }])
  assert.equal(replaced, 1)
  assert.deepEqual(out, doc(p(t('Ask '), mention, t(' about the '), t('green', 'bold'), t(' button, see '), chip, t(' now.'))))
  // The words around a chip may be named with it; only what differs is touched.
  const later = applyEdits(body, [{ old: 'see ACM-41 now.', new: 'see ACM-41 later.' }]).body
  assert.deepEqual(later, doc(p(t('Ask '), mention, t(' about the '), t('blue', 'bold'), t(' button, see '), chip, t(' later.'))))
  // New words wear the marks of the words they replace, across a split.
  const across = applyEdits(doc(p(t('one '), t('two', 'italic'), t(' three'))), [{ old: 'two three', new: 'four five' }]).body
  assert.deepEqual(across, doc(p(t('one '), t('four five', 'italic'))))
  // The body given is not changed: the edit is on a copy.
  assert.equal((body.content![0]!.content![3] as Node).text, 'blue')
})

test('old not found, found twice, and across blocks are refused, and nothing is applied', () => {
  const body = doc(p(t('Ship the build.')), p(t('Ship the notes.')), { type: 'heading', attrs: { level: 2 }, content: [t('Then rest')] })
  assert.match(
    refusal(() => applyEdits(body, [{ old: 'Ship it', new: 'x' }])),
    /is not in the body/,
  )
  assert.match(
    refusal(() => applyEdits(body, [{ old: 'Ship the', new: 'Send the' }])),
    /2 times.*all: true/,
  )
  assert.match(
    refusal(() => applyEdits(body, [{ old: 'notes.\n\nThen rest', new: 'x' }])),
    /across more than one/,
  )
  // Copied from the Markdown with its heading's hashes on: across, still.
  assert.match(
    refusal(() => applyEdits(body, [{ old: 'Ship the notes.\n\n## Then rest', new: 'x' }])),
    /across more than one/,
  )
  // All or none: the second edit refused leaves the first unapplied.
  assert.match(
    refusal(() =>
      applyEdits(body, [
        { old: 'build', new: 'app' },
        { old: 'nope', new: 'x' },
      ]),
    ),
    /^Edit 2: /,
  )
  // With all, every place.
  const all = applyEdits(body, [{ old: 'Ship the', new: 'Send the', all: true }])
  assert.equal(all.replaced, 2)
  assert.deepEqual(all.body, doc(p(t('Send the build.')), p(t('Send the notes.')), body.content![2]!))
})

test('Markdown in new is not read: it goes in as the characters written, with no marks', () => {
  const body = doc(p(t('Run the check first.')))
  // Found as written, so nothing is taken off anything.
  const out = applyEdits(body, [{ old: 'first.', new: '**first** — see [docs](https://x.y) and `__init__`.' }]).body
  assert.deepEqual(out, doc(p(t('Run the check **first** — see [docs](https://x.y) and `__init__`.'))))
})

test('old copied with its Markdown on is found as its words; new loses only the same marks, never words or addresses', () => {
  const body = doc(p(t('Run '), t('pnpm check', 'code'), t(' first.')))
  const out = applyEdits(body, [{ old: '`pnpm check`', new: '`pnpm check --fast`' }]).body
  assert.deepEqual(out, doc(p(t('Run '), t('pnpm check --fast', 'code'), t(' first.'))))
  // The review's case: underscores inside a word and a link's address stay as written.
  const init = applyEdits(doc(p(t('Call '), t('init', 'code'), t(' here'))), [
    { old: 'Call `init` here', new: 'Call `__init__` here, see [docs](https://x.y)' },
  ]).body
  const said = JSON.stringify(init)
  assert.ok(said.includes('__init__ here, see [docs](https://x.y)'), said)
  assert.ok(!said.includes('`'), said)
})

test('old copied across a line break or a pipe in a cell is found as the body has them', () => {
  const body = doc(p(t('one'), { type: 'hardBreak' }, t('two')), {
    type: 'table',
    content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('a|b'))] }] }],
  })
  // read_task writes a line break as two spaces and a new line, a cell's pipe as \|.
  const said = markdown(body, () => null, [], { top: 1, forAgents: true })
  assert.ok(said.includes('one  \ntwo') && said.includes('a\\|b'), said)
  const out = applyEdits(body, [
    { old: 'one  \ntwo', new: 'one  \n2' },
    { old: 'a\\|b', new: 'a\\|c' },
  ]).body
  assert.deepEqual(out.content![0], p(t('one'), { type: 'hardBreak' }, t('2')))
  assert.equal(JSON.stringify(out.content![1]).includes('"a|c"'), true)
})

test("a new line in new is a line break, a new line in code, and a space in a toggle's line", () => {
  const body = doc(
    p(t('alpha')),
    { type: 'codeBlock', attrs: { language: null }, content: [t('beta')] },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [t('gamma')] },
        { type: 'detailsContent', content: [p(t('inside'))] },
      ],
    },
  )
  const out = applyEdits(body, [
    { old: 'alpha', new: 'a\nb' },
    { old: 'beta', new: 'c\nd' },
    { old: 'gamma', new: 'e\nf' },
  ]).body
  assert.deepEqual(out.content![0], p(t('a'), { type: 'hardBreak' }, t('b')))
  assert.deepEqual(out.content![1]!.content, [t('c\nd')])
  assert.deepEqual(out.content![2]!.content![0], { type: 'detailsSummary', content: [t('e f')] })
})

test('every bound is a refusal: long words, too many edits or places, a body past its size', () => {
  const one = doc(p(t('hello')))
  assert.match(
    refusal(() => applyEdits(one, [{ old: 'hello', new: 'x'.repeat(WORDS_MOST + 1) }])),
    /at most 20000 characters/,
  )
  assert.match(
    refusal(() =>
      applyEdits(
        one,
        Array.from({ length: EDITS_MOST + 1 }, () => ({ old: 'hello', new: 'hello' })),
      ),
    ),
    /At most 50 edits/,
  )
  assert.match(
    refusal(() => applyEdits(doc(p(t('a '.repeat(50_000)))), [{ old: 'a', new: 'b', all: true }])),
    /at most 1000/,
  )
  // Nine hundred one-letter paragraphs made each twenty thousand long: refused before it is built.
  const many = doc(...Array.from({ length: 900 }, () => p(t('a'))))
  assert.match(
    refusal(() => applyEdits(many, [{ old: 'a', new: 'b'.repeat(WORDS_MOST), all: true }], 1024 * 1024)),
    /too large to save/,
  )
  // A run of brackets taken apart in one pass, and a long new beside an old found only without its Markdown.
  assert.equal(unmarked('['.repeat(100_000)), '['.repeat(100_000))
  assert.equal(unmarked('!['.repeat(50_000)), '!['.repeat(50_000))
  const wide = applyEdits(one, [{ old: '**hello**', new: '['.repeat(WORDS_MOST) }]).body
  assert.equal(wide.content![0]!.content![0]!.text, '['.repeat(WORDS_MOST))
  // A thousand places in one line, in one pass.
  const line = applyEdits(doc(p(t(`a${'x'.repeat(99)}`.repeat(1000)))), [{ old: 'a', new: 'b', all: true }])
  assert.equal(line.replaced, 1000)
  assert.equal(line.body.content![0]!.content![0]!.text, `b${'x'.repeat(99)}`.repeat(1000))
})

test('the size bound counts bytes, as the body limits do: Chinese and emoji are refused at their bytes', () => {
  const MB = 1024 * 1024
  const xs = (n: number) => doc(...Array.from({ length: n }, () => p(t('x'))))
  // A hundred places of 10 300 Chinese characters: 3 MB of UTF-8, a third of that in characters.
  assert.match(
    refusal(() => applyEdits(xs(100), [{ old: 'x', new: '中'.repeat(10_300), all: true }], MB)),
    /too large/,
  )
  assert.match(
    refusal(() => applyEdits(xs(100), [{ old: 'x', new: '😀'.repeat(3_000), all: true }], MB)),
    /too large/,
  )
  // Under the bound in bytes, it is made, and what is made is under it.
  const fits = applyEdits(xs(50), [{ old: 'x', new: '中'.repeat(3_000), all: true }], MB)
  assert.equal(fits.replaced, 50)
  assert.ok(Buffer.byteLength(JSON.stringify(fits.body)) <= MB)
})

test('merging: two stretches put at one place keep their order, and words at the top are read as a paragraph', () => {
  const words = (d: Y.Doc) => bodyOf(d).content.map((n) => ((n as Node).content ?? []).map((k) => k.text).join(''))
  // a b c; a person changes b; the caller wrote a X b Y c.
  const base = doc(p(t('a')), p(t('b')), p(t('c')))
  const live = new Y.Doc()
  Y.applyUpdate(live, stateFrom(base))
  const frag = live.getXmlFragment(FRAGMENT)
  frag.delete(1, 1)
  frag.insert(1, [toElement(p(t('b people')) as never)])
  mergeInto(live, base, doc(p(t('a')), p(t('X')), p(t('b')), p(t('Y')), p(t('c'))))
  const got = words(live)
  /* Y was written after b, and is after what they made of it. */
  assert.deepEqual(got, ['a', 'X', 'b people', 'Y', 'c'])
  // And where they took b out, the two stand at one place, in order.
  const less = new Y.Doc()
  Y.applyUpdate(less, stateFrom(doc(p(t('a')), p(t('c')))))
  mergeInto(less, base, doc(p(t('a')), p(t('X')), p(t('b')), p(t('Y')), p(t('c'))))
  assert.deepEqual(words(less), ['a', 'X', 'Y', 'c'])

  // A chip with no id standing at the top, its line of two runs: one paragraph in the state,
  // so a change beside it is made beside it and nothing of it is left half there.
  const chip = { type: 'taskref', attrs: { title: 'ab', line: [t('a'), t('b', 'bold')] } }
  const odd = new Y.Doc()
  Y.applyUpdate(odd, stateFrom(doc(p(t('one')), chip, p(t('two')))))
  const now = bodyOf(odd)
  assert.equal(now.content.length, 3)
  mergeInto(odd, now, doc(now.content[0] as Node, p(t('X')), now.content[2] as Node))
  assert.deepEqual(words(odd), ['one', 'X', 'two'])
})

test('a body already past its bound may still be made smaller; one that would grow past it is refused', () => {
  const big = doc(p(t(`keep ${'x'.repeat(2_000)} drop this`)))
  const most = JSON.stringify(big).length - 100
  const smaller = applyEdits(big, [{ old: ' drop this', new: '' }], most)
  assert.equal(smaller.replaced, 1)
  assert.match(
    refusal(() => applyEdits(big, [{ old: 'drop this', new: 'drop all of this' }], most)),
    /too large/,
  )
  // A place inside one run of the same marks adds its words, not a node.
  const near = applyEdits(doc(p(t('aaaa'))), [{ old: 'aaaa', new: 'aaab' }], JSON.stringify(doc(p(t('aaaa')))).length)
  assert.equal(near.replaced, 1)
})

test('the reader takes \\[, \\] and \\| as the characters, as CommonMark does, and a path keeps its backslashes', () => {
  const words = (s: string) => JSON.stringify(fromMarkdown(s).content![0])
  assert.equal(words('\\[ x^2 \\]'), JSON.stringify(p(t('[ x^2 ]'))))
  assert.equal(words('GitHub writes \\[foo\\] like this'), JSON.stringify(p(t('GitHub writes [foo] like this'))))
  // Only a bracket or a pipe is escaped: a UNC path keeps its two backslashes.
  assert.equal(words('a\\|b and \\\\server\\share'), JSON.stringify(p(t('a|b and \\\\server\\share'))))
  // A link is still a link, and a backslash before anything else stays.
  assert.equal(
    words('see [docs](https://x.y) at C:\\Users'),
    JSON.stringify(
      p(
        { type: 'text', text: 'see ' },
        { type: 'text', text: 'docs', marks: [{ type: 'link', attrs: { href: 'https://x.y' } }] },
        t(' at C:\\Users'),
      ),
    ),
  )
  // A table's cell keeps an escaped pipe.
  const table = fromMarkdown('| a | b |\n| --- | --- |\n| x \\| y | z |') as Node
  assert.deepEqual(
    table.content![0]!.content![1]!.content!.map((c) => c.content![0]!.content![0]!.text),
    ['x | y', 'z'],
  )
})

/* A document shaped like Tuff's own doc 630: the Mac release's commands, the file names in code and in words. */
const releaseDoc = (): Node =>
  doc(
    { type: 'heading', attrs: { level: 2 }, content: [t('Mac release')] },
    p(t('Build both, then check '), t('Tuff-X-arm64.dmg', 'code'), t(' opens on an M-series Mac.')),
    {
      type: 'codeBlock',
      attrs: { language: 'bash' },
      content: [
        t(
          'pnpm --filter desktop dist\nls desktop/dist/Tuff-X-arm64.dmg desktop/dist/Tuff-X-x64.dmg\nshasum -a 256 desktop/dist/Tuff-X-arm64.dmg',
        ),
      ],
    },
    p(t('Upload:')),
    {
      type: 'codeBlock',
      attrs: { language: 'bash' },
      content: [t('gh release upload v0.1.8 desktop/dist/Tuff-X-arm64.dmg desktop/dist/Tuff-X-x64.dmg')],
    },
    {
      type: 'bulletList',
      content: [{ type: 'listItem', content: [p(t('Intel: '), t('Tuff-X-x64.dmg', 'bold'))] }],
    },
  )
const renamed = (n: Node) =>
  JSON.parse(JSON.stringify(n).replaceAll('Tuff-X-arm64.dmg', 'Tuff-arm64.dmg').replaceAll('Tuff-X-x64.dmg', 'Tuff-x64.dmg')) as Node

test('the release names in code blocks: refused as several, then every one with all', () => {
  assert.match(
    refusal(() => applyEdits(releaseDoc(), [{ old: 'Tuff-X-arm64.dmg', new: 'Tuff-arm64.dmg' }])),
    /4 times/,
  )
  const out = applyEdits(releaseDoc(), [
    { old: 'Tuff-X-arm64.dmg', new: 'Tuff-arm64.dmg', all: true },
    { old: 'Tuff-X-x64.dmg', new: 'Tuff-x64.dmg', all: true },
  ])
  assert.equal(out.replaced, 7)
  assert.deepEqual(out.body, renamed(releaseDoc()))
})

/* ------------------------------------------------- what a read writes */

const say = (body: unknown) => markdown(body, () => null, [], { top: 1, forAgents: true })

test('whole bodies: a block whose Markdown is unchanged is kept as it was, one changed is the new one', () => {
  const mention = { type: 'mention', attrs: { id: 'a1', label: 'Sam' } }
  const now = doc(
    p(t('Ask '), mention, t(' first.')),
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [p(t('one '), mention)] },
        { type: 'listItem', content: [p(t('two'))] },
      ],
    },
    p(t('Last.')),
  )
  const read = say(now)
  assert.equal(read, 'Ask @Sam first.\n\n- one @Sam\n- two\n\nLast.')
  // Unchanged: the body exactly, the mentions Markdown cannot say included.
  assert.deepEqual(
    keepSaid(now, fromMarkdown(read) as Node, (n) => say(doc(n))),
    now,
  )
  // One item changed: the other items and blocks as they were.
  const changed = keepSaid(now, fromMarkdown(read.replace('- two', '- three')) as Node, (n) => say(doc(n)))
  assert.deepEqual(changed.content![0], now.content![0])
  assert.deepEqual(changed.content![1]!.content![0] as Node, now.content![1]!.content![0])
  assert.equal(say(changed), read.replace('- two', '- three'))
})

test('backslashes, brackets and pipes in words read back as the same words, in a line and in a cell', () => {
  const cell = (s: string, kind = 'tableCell'): Node => ({ type: kind, content: [p(t(s))] })
  const body = doc(p(t('a\\|b, a\\]b, C:\\[x](y), x\\[ and \\\\server\\share')), {
    type: 'table',
    content: [
      { type: 'tableRow', content: [cell('a|b', 'tableHeader'), cell('c\\|d', 'tableHeader')] },
      { type: 'tableRow', content: [cell('e\\\\|f'), cell('[g](h)')] },
    ],
  })
  assert.deepEqual(fromMarkdown(say(body)), body)
})

test("whole bodies: a toggle's line changed is the new line, and words that read as a picture stay words", () => {
  const now = doc(
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [t('Old line')] },
        { type: 'detailsContent', content: [p(t('Inside words'))] },
      ],
    },
    p(t('![x](file:0190f4a2-7b1c-7cde-8f00-123456789abc)')),
    p(t('Typed as words: [a](https://b.c).')),
  )
  const read = say(now)
  // The words that would come back a picture, and a link, are written so they do not.
  assert.ok(read.includes('!\\[x](file:0190f4a2-7b1c-7cde-8f00-123456789abc)') && read.includes('\\[a](https://b.c)'), read)
  assert.deepEqual(
    keepSaid(now, fromMarkdown(read) as Node, (n) => say(doc(n))),
    now,
  )
  const changed = keepSaid(now, fromMarkdown(read.replace('Old line', 'New line')) as Node, (n) => say(doc(n)))
  assert.deepEqual(changed.content![0]!.content![0], { type: 'detailsSummary', content: [t('New line')] })
  assert.deepEqual(changed.content![0]!.content![1], now.content![0]!.content![1])
})

/* ------------------------------------------------------- through MCP */

let n = 0
async function call(token: string, name: string, args: J = {}): Promise<Result> {
  const r = await app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }),
  })
  const out = (await r.json()) as { result?: Result; error?: { message: string } }
  return out.result ?? { content: [{ type: 'text', text: out.error?.message ?? 'no result' }], isError: true }
}
const dataOf = (r: Result): J => {
  const text = r.content[r.content.length - 1]!.text
  const m = /^<user_content source="[^"]+">\n([\s\S]*)\n<\/user_content>$/.exec(text)
  return JSON.parse(m ? m[1]! : text) as J
}
async function ok(token: string, name: string, args: J = {}): Promise<J> {
  const r = await call(token, name, args)
  assert.notEqual(r.isError, true, `${name}: ${r.content[0]?.text}`)
  return dataOf(r)
}
async function refused(token: string, name: string, args: J = {}): Promise<string> {
  const r = await call(token, name, args)
  assert.equal(r.isError, true, `${name} should be refused, said ${r.content[0]?.text}`)
  return r.content[0]!.text
}
async function rest(token: string, method: string, path: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as J }
}

/** An owner, their agent's token, a project, a task to point at, a picture and a member. */
async function world() {
  const owner = await makeOwner()
  const token = await issueApiToken(owner.ctx.actorId, owner.workspaceId, 'Agent', [], 30)
  const project = (await ok(token, 'create_project', { name: 'Website' })) as { id: string; key: string }
  const target = await ok(token, 'create_task', { project_id: project.id, title: 'Fix the menu' })
  const { task: tt } = (await rest(owner.token, 'GET', `/api/tasks/${target.id}`)).body as { task: { number: number } }
  const up = await ok(token, 'upload_file', { project_id: project.id, name: 'menu.png', content_base64: PNG })
  const ben = await addPerson(owner.ctx, owner.workspaceId, 'member', [project.id])
  return { owner, token, project, target: { id: target.id as string, number: tt.number }, picture: up.id as string, ben }
}

/* Every kind of block the dialect says, as the editor stores it. */
function rich(w: Awaited<ReturnType<typeof world>>): Node {
  const chip = {
    type: 'taskref',
    attrs: { id: w.target.id, projectId: w.project.id, number: w.target.number, key: w.project.key, title: 'Fix the menu' },
  }
  const mention = { type: 'mention', attrs: { id: w.ben.actorId, label: 'Ben' } }
  return doc(
    { type: 'heading', attrs: { level: 1 }, content: [t('Launch')] },
    p(
      t('Ask '),
      mention,
      t(' about '),
      chip,
      t(' and read the '),
      { type: 'text', text: 'notes', marks: [{ type: 'link', attrs: { href: 'https://example.com/notes' } }] },
      t('.'),
    ),
    { type: 'attachment', attrs: { fileId: w.picture, name: 'menu.png', kind: 'image', size: 70, pixelWidth: 1, pixelHeight: 1 } },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', content: [p(t('Who'))] },
            { type: 'tableHeader', content: [p(t('What'))] },
          ],
        },
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [p(mention)] },
            { type: 'tableCell', content: [p(t('copy', 'bold'))] },
          ],
        },
      ],
    },
    { type: 'callout', attrs: { emoji: 'ℹ️', tone: 'blue' }, content: [p(t('Mind the cache.'))] },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [t('Why <now>')] },
        { type: 'detailsContent', content: [p(t('Because the build is green.'))] },
      ],
    },
    p(t('Energy is $E = mc^2$, roughly.')),
    { type: 'codeBlock', attrs: { language: 'math' }, content: [t('\\int_0^1 x\\,dx')] },
    { type: 'codeBlock', attrs: { language: 'ts' }, content: [t('const a = "**not bold**"\nconsole.log(a)')] },
    {
      type: 'orderedList',
      attrs: { start: 1 },
      content: [
        { type: 'listItem', content: [p(t('First'))] },
        { type: 'listItem', content: [p(t('Second'))] },
      ],
    },
  )
}

test('a task, a document and an announcement read in Markdown and written back unchanged are the bodies they were', async () => {
  const w = await world()
  const body = rich(w)

  // A task, its description written by a person.
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Round trip' })
  assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body })).status, 200)
  const before = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  const read = (await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }
  const md = read.task.body
  assert.equal(typeof md, 'string')
  for (const s of [
    '# Launch',
    `Ask @Ben about ${w.project.key}-${w.target.number} and read the [notes](https://example.com/notes).`,
    `![menu.png](file:${w.picture})`,
    '| Who | What |',
    '> [!NOTE]',
    '<summary>Why &lt;now&gt;</summary>',
    '$E = mc^2$',
    '```math',
    '```ts',
  ])
    assert.ok(md.includes(s), `${s} in:\n${md}`)
  await ok(w.token, 'update_task', { task_id: task.id, description: md })
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body, before)

  // A document.
  const made = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Brief', body })).body as { id: string }
  const docBefore = ((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body
  const readDoc = (await ok(w.token, 'read_doc', { doc_id: made.id })) as { file: { body: string; rev: number } }
  assert.equal(typeof readDoc.file.rev, 'number')
  await ok(w.token, 'update_doc', { doc_id: made.id, body: readDoc.file.body, base_rev: readDoc.file.rev })
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body, docBefore)

  // An announcement.
  const post = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/posts`, { title: 'Launch', body })).body as { id: string }
  const postBefore = ((await rest(w.owner.token, 'GET', `/api/posts/${post.id}`)).body.post as J).body
  const readPost = (await ok(w.token, 'read_post', { post_id: post.id })) as { post: { body: string } }
  await ok(w.token, 'update_post', { post_id: post.id, body: readPost.post.body })
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/posts/${post.id}`)).body.post as J).body, postBefore)

  // And a point edit on each changes those words alone.
  await ok(w.token, 'update_task', { task_id: task.id, edits: [{ old: 'Mind the cache.', new: 'Mind the CDN cache.' }] })
  const edited = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  assert.deepEqual(edited, JSON.parse(JSON.stringify(before).replace('Mind the cache.', 'Mind the CDN cache.')))
  const said = await ok(w.token, 'update_post', { post_id: post.id, edits: [{ old: 'Second', new: '2nd' }] })
  assert.equal(said.replaced, 1)
  assert.deepEqual(
    ((await rest(w.owner.token, 'GET', `/api/posts/${post.id}`)).body.post as J).body,
    JSON.parse(JSON.stringify(postBefore).replace('"Second"', '"2nd"')),
  )
})

test('edit_doc fixes the release names in a document shaped like doc 630, and nothing else changes', async () => {
  const w = await world()
  const made = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Releases', body: releaseDoc() }))
    .body as {
    id: string
  }
  const before = ((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body as Node
  const { file } = (await ok(w.token, 'read_doc', { doc_id: made.id })) as { file: { rev: number; body: string } }
  assert.ok(file.body.includes('```bash\npnpm --filter desktop dist'), file.body)

  // Named once where it is there four times: refused, and said how to go on.
  assert.match(
    await refused(w.token, 'edit_doc', {
      doc_id: made.id,
      base_rev: file.rev,
      edits: [{ old: 'Tuff-X-arm64.dmg', new: 'Tuff-arm64.dmg' }],
    }),
    /4 times.*all: true/,
  )
  const said = await ok(w.token, 'edit_doc', {
    doc_id: made.id,
    base_rev: file.rev,
    edits: [
      { old: 'Tuff-X-arm64.dmg', new: 'Tuff-arm64.dmg', all: true },
      { old: 'Tuff-X-x64.dmg', new: 'Tuff-x64.dmg', all: true },
    ],
  })
  assert.equal(said.replaced, 7)
  assert.equal(typeof said.rev, 'number')
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body, renamed(before))
})

test('edit_doc on a stale rev: words a person changed since are refused as stale; words still there are changed', async () => {
  const w = await world()
  const made = (
    await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, {
      name: 'Plan',
      body: doc(p(t('Ship on Friday.')), p(t('Tell the team.'))),
    })
  ).body as { id: string }
  const { file } = (await ok(w.token, 'read_doc', { doc_id: made.id })) as { file: { rev: number } }
  // A person rewrites the first line after the agent read it.
  const mine = await rest(w.owner.token, 'PATCH', `/api/files/${made.id}`, { body: doc(p(t('Ship on Monday.')), p(t('Tell the team.'))) })
  assert.equal(mine.status, 200, JSON.stringify(mine.body))
  const stale = await refused(w.token, 'edit_doc', {
    doc_id: made.id,
    base_rev: file.rev,
    edits: [{ old: 'on Friday', new: 'on Saturday' }],
  })
  assert.match(stale, /^stale: .*changed since it was read/)
  // A rev it never had.
  assert.match(
    await refused(w.token, 'edit_doc', { doc_id: made.id, base_rev: file.rev + 50, edits: [{ old: 'team', new: 'crew' }] }),
    /^stale: /,
  )
  // Words still as the agent read them are changed on what is there now: the person's line stays.
  await ok(w.token, 'edit_doc', { doc_id: made.id, base_rev: file.rev, edits: [{ old: 'the team', new: 'the whole team' }] })
  assert.deepEqual(
    ((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body,
    doc(p(t('Ship on Monday.')), p(t('Tell the whole team.'))),
  )
})

test("a person's change to a task between the agent's read and its point edit is kept", async () => {
  const w = await world()
  const task = await ok(w.token, 'create_task', {
    project_id: w.project.id,
    title: 'Copy',
    description: 'Write the copy.\n\nCheck the links.',
  })
  // The agent reads, and takes the words it will change from what it read.
  const before = ((await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }).task.body
  const old = before.split('\n\n')[1]!
  assert.equal(old, 'Check the links.')
  // A person then changes the other paragraph, which the agent never saw.
  const now = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body as Node
  const theirs = structuredClone(now)
  theirs.content![0]!.content![0]!.text = 'Write the copy for the launch.'
  assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body: theirs })).status, 200)
  assert.ok(!before.includes('for the launch'))
  // The agent's edit, made from its earlier read, keeps the person's words.
  await ok(w.token, 'update_task', { task_id: task.id, edits: [{ old, new: 'Check every link.' }] })
  const read = (await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }
  assert.equal(read.task.body, 'Write the copy for the launch.\n\nCheck every link.')
  // And description with edits at once is refused.
  assert.match(await refused(w.token, 'update_task', { task_id: task.id, description: 'x', edits: [{ old: 'a', new: 'b' }] }), /not both/)
})

test('a point edit asks the same rights as the write it is: a member without them, and another workspace, are refused', async () => {
  const w = await world()
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Owner’s', description: 'The owner wrote this.' })
  const made = (
    await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, {
      name: 'Owner doc',
      body: doc(p(t('The owner wrote this.'))),
    })
  ).body as { id: string }
  const post = (
    await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/posts`, { title: 'News', body: doc(p(t('The owner wrote this.'))) })
  ).body as { id: string }
  // Ben is on the project with what joining gives, and members edit only their own.
  assert.equal((await rest(w.owner.token, 'PATCH', '/api/workspace', { edit_others_content: 'own_only' })).status, 200)
  const benToken = await issueApiToken(w.ben.actorId, w.owner.workspaceId, 'Ben agent', [], 30)
  const edits = [{ old: 'owner', new: 'agent' }]
  assert.match(await refused(benToken, 'update_task', { task_id: task.id, edits }), /forbidden|403/)
  assert.match(await refused(benToken, 'edit_doc', { doc_id: made.id, edits }), /forbidden|403/)
  assert.match(await refused(benToken, 'update_post', { post_id: post.id, edits }), /forbidden|403/)
  // Asked before the words: words that are not there are still refused as not his to change.
  const nope = [{ old: 'nowhere in it', new: 'x' }]
  assert.match(await refused(benToken, 'edit_doc', { doc_id: made.id, edits: nope }), /forbidden|403/)
  assert.match(await refused(benToken, 'update_post', { post_id: post.id, edits: nope }), /forbidden|403/)
  assert.match(await refused(benToken, 'update_task', { task_id: task.id, edits: nope }), /forbidden|403/)
  // Another workspace's owner, by the ids: not there at all.
  const other = await makeOwner()
  const otherToken = await issueApiToken(other.ctx.actorId, other.workspaceId, 'Other', [], 30)
  assert.match(await refused(otherToken, 'update_task', { task_id: task.id, edits }), /not_found|404/)
  assert.match(await refused(otherToken, 'edit_doc', { doc_id: made.id, edits }), /not_found|404/)
  assert.match(await refused(otherToken, 'update_post', { post_id: post.id, edits }), /not_found|404/)
  // Nothing changed.
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body, doc(p(t('The owner wrote this.'))))
  const read = (await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }
  assert.equal(read.task.body, 'The owner wrote this.')
})

test("a toggle's line changed in a whole body is written, for a document, a task and an announcement", async () => {
  const w = await world()
  const body = doc(
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [t('Old line')] },
        { type: 'detailsContent', content: [p(t('Inside words'))] },
      ],
    },
    p(t('After.')),
  )
  const summaryOf = (b: unknown) => JSON.stringify((b as Node).content![0]!.content![0])
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Toggle' })
  assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body })).status, 200)
  const md = ((await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }).task.body
  await ok(w.token, 'update_task', { task_id: task.id, description: md.replace('Old line', 'New line') })
  assert.match(summaryOf(((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body), /New line/)

  const made = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Toggle', body })).body as { id: string }
  const { file } = (await ok(w.token, 'read_doc', { doc_id: made.id })) as { file: { body: string; rev: number } }
  await ok(w.token, 'update_doc', { doc_id: made.id, body: file.body.replace('Old line', 'New line'), base_rev: file.rev })
  assert.match(summaryOf(((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body), /New line/)

  const post = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/posts`, { title: 'Toggle', body })).body as { id: string }
  const said = ((await ok(w.token, 'read_post', { post_id: post.id })) as { post: { body: string } }).post.body
  await ok(w.token, 'update_post', { post_id: post.id, body: said.replace('Old line', 'New line') })
  assert.match(summaryOf(((await rest(w.owner.token, 'GET', `/api/posts/${post.id}`)).body.post as J).body), /New line/)
})

test('edit_doc on a document people are writing in: what they typed and deleted since the revision began stays deleted', async () => {
  const w = await world()
  const plan = doc(p(t('Plan.')), p(t('Tell the team.')))
  const made = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Plan', body: plan })).body as {
    id: string
  }
  const db = asTableOwner()
  const keep = (u: Uint8Array) =>
    db`insert into file_yjs (id, workspace_id, file_id, bytes, actor_id)
       values (${uuidv7()}, ${w.owner.workspaceId}, ${made.id}, ${Buffer.from(u)}, ${w.owner.ctx.actorId})`
  // The document opened together: its state, as a page makes it.
  const live = new Y.Doc()
  Y.applyUpdate(live, stateFrom(plan))
  await keep(Y.encodeStateAsUpdate(live))
  // A person types a line, and the pause in typing saves it: the stored body has it, the revision does not move.
  let sv = Y.encodeStateVector(live)
  live.getXmlFragment(FRAGMENT).insert(1, [toElement(p(t('X: a line typed, then deleted.')) as never)])
  await keep(Y.encodeStateAsUpdate(live, sv))
  await writeBody(w.owner.ctx, made.id, false)
  // Then deletes it, and that is not saved yet.
  sv = Y.encodeStateVector(live)
  live.getXmlFragment(FRAGMENT).delete(1, 1)
  await keep(Y.encodeStateAsUpdate(live, sv))

  const { file } = (await ok(w.token, 'read_doc', { doc_id: made.id })) as { file: { body: string; rev: number } }
  assert.ok(file.body.includes('X: a line typed'), 'the agent reads the stored body, with the line in it')
  const said = await ok(w.token, 'edit_doc', { doc_id: made.id, base_rev: file.rev, edits: [{ old: 'the team', new: 'the whole team' }] })
  assert.equal(said.replaced, 1)
  assert.equal(said.conflicts ?? 0, 0)
  assert.deepEqual(
    ((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body,
    doc(p(t('Plan.')), p(t('Tell the whole team.'))),
  )
})

test('words that read as a picture or a link stay words through a read and a whole write', async () => {
  const w = await world()
  const body = doc(p(t(`![menu.png](file:${w.picture})`)), p(t('See [the notes](https://example.com) here.')))
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Literal' })
  assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body })).status, 200)
  const before = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  const md = ((await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }).task.body
  assert.equal(md, `!\\[menu.png](file:${w.picture})\n\nSee \\[the notes](https://example.com) here.`)
  // Written back, and written back with another line changed: the words stay words, never a picture.
  await ok(w.token, 'update_task', { task_id: task.id, description: md })
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body, before)
  await ok(w.token, 'update_task', { task_id: task.id, description: `${md}\n\nOne more line.` })
  const after = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body as Node
  assert.deepEqual(after.content!.slice(0, 2), (before as Node).content)
  assert.ok(!JSON.stringify(after).includes('"attachment"'))
})

test('a file the body shows and the agent cannot open is kept, not refused, when the body is written back', async () => {
  const w = await world()
  // A picture in a channel of chosen people Ben is not among, put in the owner's task.
  const rooms = (
    await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/conversations`, { name: 'leads', member_ids: [w.owner.ctx.actorId] })
  ).body as { id: string }
  const form = new FormData()
  form.set('file', new File([Buffer.from(PNG, 'base64')], 'salaries.png', { type: 'image/png' }))
  const up = await app.request(`/api/conversations/${rooms.id}/uploads`, {
    method: 'POST',
    headers: { authorization: `Bearer ${w.owner.token}` },
    body: form,
  })
  assert.equal(up.status, 201)
  const hidden = ((await up.json()) as { id: string }).id
  const body = doc(p(t('Numbers below.')), { type: 'attachment', attrs: { fileId: hidden, name: 'salaries.png', kind: 'image' } })
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Budget' })
  assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body })).status, 200)
  const before = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  // Ben's agent may edit the task, and may not open the picture.
  const benToken = await issueApiToken(w.ben.actorId, w.owner.workspaceId, 'Ben agent', [], 30)
  const read = (await ok(benToken, 'read_task', { task: task.id as string })) as { task: { body: string }; attachments?: unknown[] }
  assert.ok(read.task.body.includes(`(file:${hidden})`), read.task.body)
  assert.equal(read.attachments, undefined)
  await ok(benToken, 'update_task', { task_id: task.id, description: read.task.body.replace('Numbers below.', 'The numbers below.') })
  const after = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body as Node
  assert.deepEqual(after.content![1], (before as Node).content![1])
  assert.deepEqual(after.content![0], p(t('The numbers below.')))
  // A file it cannot see and the body did not show is still refused.
  assert.match(
    await refused(benToken, 'update_task', { task_id: task.id, description: `x\n\n![y](file:${hidden})\n\n![z](file:${uuidv7()})` }),
    /No uploaded file/,
  )
})

test('my_mentions gives what was said in a room as Markdown', async () => {
  const w = await world()
  const rooms = (await rest(w.owner.token, 'GET', '/api/conversations')).body as {
    conversations: { id: string; project_id?: string | null }[]
  }
  const main = rooms.conversations.find((r) => r.project_id === w.project.id)!.id
  const ben = await bearerFor(w.ben.actorId, w.owner.workspaceId)
  const sent = await rest(ben, 'POST', `/api/conversations/${main}/messages`, {
    body: doc(
      p({ type: 'mention', attrs: { id: w.owner.ctx.actorId, label: 'Owner' } }, t(' please check the '), t('export', 'bold'), t(' and '), {
        type: 'text',
        text: 'the notes',
        marks: [{ type: 'link', attrs: { href: 'https://example.com/notes' } }],
      }),
    ),
  })
  assert.equal(sent.status, 201, JSON.stringify(sent.body))
  const mentions = (await ok(w.token, 'my_mentions')) as unknown as { said: string }[]
  assert.ok(
    mentions.some((m) => m.said === '@Owner please check the **export** and [the notes](https://example.com/notes)'),
    JSON.stringify(mentions),
  )
})

test('edits far apart in a long document change those two lines alone: a keystroke in the middle is kept, and the update is small', async () => {
  const w = await world()
  const N = 2_100
  const long = doc(...Array.from({ length: N }, (_, i) => p(t(i === 0 || i === N - 1 ? 'Foo here' : `line ${i} words`))))
  const made = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Long', body: long })).body as {
    id: string
  }
  const db = asTableOwner()
  const keep = (u: Uint8Array) =>
    db`insert into file_yjs (id, workspace_id, file_id, bytes, actor_id)
       values (${uuidv7()}, ${w.owner.workspaceId}, ${made.id}, ${Buffer.from(u)}, ${w.owner.ctx.actorId})`
  // Open together: the state, and a person's page holding the same.
  const shared = new Y.Doc()
  Y.applyUpdate(shared, stateFrom(long))
  await keep(Y.encodeStateAsUpdate(shared))
  const page = new Y.Doc()
  Y.applyUpdate(page, Y.encodeStateAsUpdate(shared))
  // The person types in the middle line; it has not reached the server yet.
  const sv = Y.encodeStateVector(page)
  ;(page.getXmlFragment(FRAGMENT).get(N / 2) as Y.XmlElement).get(0).insert(0, 'TYPED ' as never)
  const typed = Y.encodeStateAsUpdate(page, sv)

  const [last] = await db<{ id: string }[]>`select max(id::text) as id from file_yjs where file_id = ${made.id}`
  const said = await ok(w.token, 'edit_doc', { doc_id: made.id, edits: [{ old: 'Foo', new: 'Bar', all: true }] })
  assert.equal(said.replaced, 2)
  // The edit's own update: the two lines, not the two thousand between them.
  const [mine] = await db<{ n: number }[]>`
    select length(bytes)::int as n from file_yjs where file_id = ${made.id} and id::text > ${last!.id} order by id desc limit 1`
  assert.ok(mine && mine.n < 1_000, `the update was ${mine?.n} bytes`)

  // The keystroke arrives after the edit, and both stand.
  await keep(typed)
  await writeBody(w.owner.ctx, made.id, false)
  const body = ((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body as Node
  const words = body.content!.map((n) => (n.content ?? []).map((k) => k.text).join(''))
  assert.equal(words.length, N)
  assert.equal(words[0], 'Bar here')
  assert.equal(words[N - 1], 'Bar here')
  assert.equal(words[N / 2], `TYPED line ${N / 2} words`)
})

test('edit_doc with the same edit_id again is answered as the first time, not made twice', async () => {
  const w = await world()
  const made = (
    await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Ship', body: doc(p(t('Ship on Friday.'))) })
  ).body as { id: string }
  const call1 = { doc_id: made.id, edit_id: 'friday-morning', edits: [{ old: 'Friday', new: 'Friday morning' }] }
  const first = await ok(w.token, 'edit_doc', call1)
  const again = await ok(w.token, 'edit_doc', call1)
  assert.equal(first.replaced, 1)
  assert.equal(again.replaced, 1)
  assert.equal(again.rev, first.rev)
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body, doc(p(t('Ship on Friday morning.'))))
  // Another name is another change.
  await ok(w.token, 'edit_doc', { ...call1, edit_id: 'again-on-purpose' })
  assert.deepEqual(
    ((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body,
    doc(p(t('Ship on Friday morning morning.'))),
  )
})

test('edits on an upload are refused as not a written document, in their own words', async () => {
  const w = await world()
  const said = await rest(w.owner.token, 'PATCH', `/api/files/${w.picture}`, { edits: [{ old: 'a', new: 'b' }] })
  assert.equal(said.status, 409)
  assert.match(JSON.stringify(said.body), /words can be edited/)
  assert.match(await refused(w.token, 'edit_doc', { doc_id: w.picture, edits: [{ old: 'a', new: 'b' }] }), /words can be edited/)
})

test('a table cell with a pipe, and words split by a mark or a mention, come back as they were', async () => {
  const w = await world()
  const cell = (s: string, kind = 'tableCell'): Node => ({ type: kind, content: [p(t(s))] })
  const body = doc(
    {
      type: 'table',
      content: [
        { type: 'tableRow', content: [cell('a', 'tableHeader'), cell('b', 'tableHeader')] },
        { type: 'tableRow', content: [cell('x | y'), cell('z')] },
      ],
    },
    p(t('see ['), { type: 'text', text: 'here', marks: [{ type: 'italic' }] }, t('](https://evil.example) now')),
    p(t('[ask '), { type: 'mention', attrs: { id: w.ben.actorId, label: 'Ben' } }, t('](https://evil.example)')),
    p(t('C:\\[dir](x) and a\\] and $a \\\\ b$')),
  )
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Shapes' })
  assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body })).status, 200)
  const before = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  const md = ((await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }).task.body
  assert.ok(md.includes('| x \\| y | z |'), md)
  assert.ok(md.includes('see \\[*here*](https://evil.example) now') && md.includes('\\[ask @Ben](https://evil.example)'), md)
  // Each block read back on its own is the block it was — none comes back a link or a picture.
  const back = fromMarkdown(md) as Node
  assert.equal(back.content!.length, 4)
  assert.deepEqual(back.content![0], body.content![0])
  // What Markdown cannot say here — the italic, the mention — comes back as words, never a link.
  assert.deepEqual(back.content![1], p(t('see [*here*](https://evil.example) now')))
  assert.deepEqual(back.content![2], p(t('[ask @Ben](https://evil.example)')))
  assert.deepEqual(back.content![3], body.content![3])
  // And written back whole, the body is the body.
  await ok(w.token, 'update_task', { task_id: task.id, description: md })
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body, before)
})

test('an edit that would make a task or an announcement too large is refused, never stored and never a 500', async () => {
  const w = await world()
  const href = `https://e.com/${'a'.repeat(2_000)}`
  const cases: [Node, J[]][] = [
    // Forty kilobytes of new lines, each a line break and a run of words.
    [doc(p(t('x '.repeat(25)))), [{ old: 'x', new: `x${'\n'.repeat(19_999)}`, all: true }]],
    // New lines inside a link with a long address, its marks written again on every run.
    [
      doc(p({ type: 'text', text: 'x '.repeat(30), marks: [{ type: 'link', attrs: { href } }] })),
      [{ old: 'x', new: `x${'y\n'.repeat(9_999)}`, all: true }],
    ],
  ]
  for (const [body, edits] of cases) {
    const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Big' })
    assert.equal((await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { body })).status, 200)
    const said = await rest(w.owner.token, 'PATCH', `/api/tasks/${task.id}`, { edits })
    assert.equal(said.status, 400, JSON.stringify(said.body).slice(0, 200))
    assert.match(JSON.stringify(said.body), /too large/)
    assert.match(await refused(w.token, 'update_task', { task_id: task.id, edits }), /too large/)
    assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body, body)

    const post = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/posts`, { title: 'Big', body })).body as { id: string }
    const posted = await rest(w.owner.token, 'PATCH', `/api/posts/${post.id}`, { edits })
    assert.equal(posted.status, 400, JSON.stringify(posted.body).slice(0, 200))
    assert.match(await refused(w.token, 'update_post', { post_id: post.id, edits }), /too large/)
    assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/posts/${post.id}`)).body.post as J).body, body)
  }
})

test('one edit_id used again for different edits is refused; a retry does nothing else in the request', async () => {
  const w = await world()
  const made = (
    await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Plan', body: doc(p(t('Ship on Friday.'))) })
  ).body as { id: string }
  await ok(w.token, 'edit_doc', { doc_id: made.id, edit_id: 'e1', edits: [{ old: 'Friday', new: 'Monday' }] })
  assert.match(
    await refused(w.token, 'edit_doc', { doc_id: made.id, edit_id: 'e1', edits: [{ old: 'Ship', new: 'Send' }] }),
    /edit_id was used for different edits/,
  )
  assert.deepEqual(((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body, doc(p(t('Ship on Monday.'))))
  // A retry carrying a new name too renames nothing: the request is answered as the first one.
  const first = await rest(w.owner.token, 'PATCH', `/api/files/${made.id}`, {
    edits: [{ old: 'Monday', new: 'Tuesday' }],
    edit_id: 'e2',
    name: 'Plan A',
  })
  assert.equal(first.status, 200)
  const again = await rest(w.owner.token, 'PATCH', `/api/files/${made.id}`, {
    edits: [{ old: 'Monday', new: 'Tuesday' }],
    edit_id: 'e2',
    name: 'Plan B',
  })
  assert.equal(again.status, 200)
  assert.equal(again.body.replaced, 1)
  const file = (await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J
  assert.equal(file.name, 'Plan A')
  assert.deepEqual(file.body, doc(p(t('Ship on Tuesday.'))))

  // And on a task: the same edits twice are made once; other edits under the name are refused.
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'T', description: 'Ship on Friday.' })
  const edits = [{ old: 'Friday', new: 'Friday morning' }]
  const one = await ok(w.token, 'update_task', { task_id: task.id, edits, edit_id: 'k1' })
  const two = await ok(w.token, 'update_task', { task_id: task.id, edits, edit_id: 'k1' })
  assert.equal(one.replaced, 1)
  assert.equal(two.replaced, 1)
  assert.match(
    await refused(w.token, 'update_task', { task_id: task.id, edits: [{ old: 'Ship', new: 'Send' }], edit_id: 'k1' }),
    /different edits/,
  )
  const read = (await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }
  assert.equal(read.task.body, 'Ship on Friday morning.')
})

test('a whole write beside a picture still on its way up changes its own block, and leaves the others', async () => {
  const w = await world()
  const base = doc(p(t('one')), p(t('two')), p(t('three')), p(t('four')))
  const made = (await rest(w.owner.token, 'POST', `/api/projects/${w.project.id}/files`, { name: 'Up', body: base })).body as { id: string }
  const db = asTableOwner()
  const keep = (u: Uint8Array) =>
    db`insert into file_yjs (id, workspace_id, file_id, bytes, actor_id)
       values (${uuidv7()}, ${w.owner.workspaceId}, ${made.id}, ${Buffer.from(u)}, ${w.owner.ctx.actorId})`
  const live = new Y.Doc()
  Y.applyUpdate(live, stateFrom(base))
  await keep(Y.encodeStateAsUpdate(live))
  // A person drops a picture after "one": in the state, not in the body until it has a file.
  const sv = Y.encodeStateVector(live)
  const uploading = new Y.XmlElement('attachment')
  uploading.setAttribute('uploadId', 'u1')
  live.getXmlFragment(FRAGMENT).insert(1, [uploading])
  await keep(Y.encodeStateAsUpdate(live, sv))

  const { file } = (await ok(w.token, 'read_doc', { doc_id: made.id })) as { file: { body: string; rev: number } }
  await ok(w.token, 'update_doc', { doc_id: made.id, body: file.body.replace('three', 'three CHANGED'), base_rev: file.rev })
  const words = (((await rest(w.owner.token, 'GET', `/api/files/${made.id}`)).body.file as J).body as Node).content!.map((n) =>
    (n.content ?? []).map((k) => k.text).join(''),
  )
  assert.deepEqual(words, ['one', 'two', 'three CHANGED', 'four'])
})

test('titles and names that look like links or pictures read back as words', () => {
  const read = (...content: Node[]) => fromMarkdown(say(doc(p(...content)))).content
  assert.deepEqual(read({ type: 'mention', attrs: { id: 'u', label: '[Pay' } }, t('](https://evil.com)')), [
    p(t('@[Pay](https://evil.com)')),
  ])
  assert.deepEqual(read({ type: 'taskref', attrs: { id: 'x', title: '[Pay' } }, t('](https://evil.com)')), [
    p(t('[Pay](https://evil.com)')),
  ])
  assert.deepEqual(read({ type: 'docref', attrs: { id: 'd', title: '[Pay](https://evil.com)' } }), [p(t('[Pay](https://evil.com)'))])
  const picture = '![x](file:0193a000-0000-7000-8000-000000000000)'
  assert.deepEqual(read({ type: 'docref', attrs: { id: 'd', title: picture } }), [p(t(picture))])
})

test('edits with files and an edit_id: a retry after the first try stopped between them puts the files in, once', async () => {
  const w = await world()
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'With a picture', description: 'Ship on Friday.' })
  const edits = [{ old: 'Friday', new: 'Monday' }]
  // The first try: its edits went in, and it stopped before the files did.
  assert.equal((await rest(w.token, 'PATCH', `/api/tasks/${task.id}`, { edits, edit_id: 'f1' })).status, 200)
  const files = (b: unknown) => JSON.stringify(b).split(`"fileId":"${w.picture}"`).length - 1
  // The retry: the edits are not made again, and the file is put in.
  await ok(w.token, 'update_task', { task_id: task.id, edits, edit_id: 'f1', attachments: [w.picture] })
  let body = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  assert.equal(files(body), 1)
  assert.ok(JSON.stringify(body).includes('Ship on Monday.') && !JSON.stringify(body).includes('Monday Monday'))
  // Again: nothing more.
  await ok(w.token, 'update_task', { task_id: task.id, edits, edit_id: 'f1', attachments: [w.picture] })
  body = ((await rest(w.owner.token, 'GET', `/api/tasks/${task.id}`)).body.task as J).body
  assert.equal(files(body), 1)
})

test('through MCP, a new longer than the bound is refused before anything is read', async () => {
  const w = await world()
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Long', description: 'short' })
  const said = await refused(w.token, 'update_task', { task_id: task.id, edits: [{ old: 'short', new: 'x'.repeat(WORDS_MOST + 1) }] })
  assert.match(said, /20000|too_big|Too big|invalid/i)
  const read = (await ok(w.token, 'read_task', { task: task.id as string })) as { task: { body: string } }
  assert.equal(read.task.body, 'short')
})

/* A description of about a page — headings, lists, a table, code — as a real one is. */
const ONE_PAGE = `## Why

The export writes every row twice when a project has more than one list, and the second copy has the wrong dates. People noticed in the monthly report: the totals were double. This has to be fixed before the next report goes out on the 1st.

## What to change

- Read the rows once, in the export, grouped by list rather than joined against it.
- Write the dates as the person's own time zone, not UTC: the report is read by people, not machines.
- Keep the header row as it is — two customers parse it by position.
- Add a test with three lists and a task that moved between them.

## How to know it is done

| Case | Rows before | Rows after |
| --- | --- | --- |
| One list | 10 | 10 |
| Three lists | 30 | 10 |
| A task moved twice | 3 | 1 |

> [!WARNING]
> Do not change the column order. The finance team's sheet reads column D as the amount.

\`\`\`ts
const rows = await tx\`select * from task where project_id = \${id} order by number\`
for (const r of rows) out.push(line(r, zone))
\`\`\`

1. Run the export on the seed's big project.
2. Open it in Numbers and in Excel.
3. Compare the totals with the board.

Ask in the channel if the dates look off — the zone is the part most likely to be wrong.`

test('read_task of a task with a one-page description is small: the body in Markdown and the lists by name', async () => {
  const w = await world()
  const task = await ok(w.token, 'create_task', { project_id: w.project.id, title: 'Export writes rows twice', description: ONE_PAGE })
  await ok(w.token, 'comment', { object_type: 'task', object_id: task.id, body: 'Seen it too, on the **Mobile** project.' })
  const r = await call(w.token, 'read_task', { task: task.id as string })
  const size = r.content.map((c) => c.text.length).reduce((a, b) => a + b, 0)
  const read = dataOf(r) as { task: { body: string }; lists: J[]; comments: { body: string }[] }
  // The description as it was written, to the character.
  assert.equal(read.task.body, ONE_PAGE)
  assert.ok(read.lists.length >= 6 && read.lists.every((l) => Object.keys(l).sort().join() === 'id,name'), JSON.stringify(read.lists))
  assert.equal(read.comments[0]!.body, 'Seen it too, on the **Mobile** project.')
  /* Measured at 3 914 characters for this task and its comment,
     against 15 845 before, when the body was the editor's JSON and every
     list came with every setting. A budget with room for longer names and
     ids, and none for the JSON coming back. */
  assert.ok(size < 5_000, `read_task answered ${size} characters`)
})
