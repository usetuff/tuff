import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apart, tight } from '../src/data/grammar.js'
import { TONGUE_CODES, type Tongue } from '../src/data/tongues.js'

/*
 * A line of the feed as it is read, whole, in the language of the page —
 * `docs/specs/languages.md`, "A line of the feed". The order and the marks
 * between its parts are each language's own data, so what is asserted is the
 * sentence and not the pieces.
 */

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')
const YEAR = new Date().getFullYear()

type Said = {
  action: string
  title?: string | null
  type?: string | null
  meta?: Record<string, unknown>
  alone?: boolean
  who?: string
}

/** The events said in one language, by a page that reads it: a page has one language for its whole life. */
function read(t: Tongue, events: Said[]): { text: string; pieces: { of: string; text: string }[]; parts: (string | null)[] }[] {
  const out = execFileSync(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
       globalThis.__TONGUE__ = ${JSON.stringify(t)}
       const { alsoSaid, lineOf, lineText, verb, verbAlone } = await import('./src/data/said.ts')
       const said = ${JSON.stringify(events)}.map(({ action, title = 'Fix the login', type = 'task', meta = {}, alone = false, who = 'Sam' }) => {
         const e = { id: '1', action, actor_id: '2', actor_name: who, origin: 'web', at: '2026-12-29T09:00:00Z',
           object_type: type, object_id: type ? '3' : null, object_title: title, object_number: 1, meta }
         return { text: lineText(e, { alone }), pieces: lineOf(e, { alone }), parts: [who, alone ? verbAlone(e) : verb(e), alone ? null : title, alsoSaid(e)] }
       })
       console.log(JSON.stringify(said))`,
    ],
    { cwd: WEB, encoding: 'utf8' },
  )
  return JSON.parse(out)
}

const EVENTS: Said[] = [
  { action: 'task.comment' },
  { action: 'task.update', meta: { moved_to: 'Done', moved_from: 'Todo' } },
  { action: 'task.update', meta: { given_to: 'Kim, Lee', given_ids: ['4', '5'] } },
  { action: 'task.update', meta: { due: `${YEAR}-10-05` } },
  { action: 'task.update', meta: { labelled: ['bug', 'design'] } },
  { action: 'task.update', meta: { moved_to: 'Done', priority: 'high' } },
  { action: 'conversation.create', type: 'conversation', title: 'design' },
  { action: 'project.update', type: null, title: null, meta: { tools: ['tasks', 'messages'] } },
  { action: 'project.create', type: null, title: null },
  { action: 'task.update', alone: true, meta: { moved_to: 'Done', moved_from: 'Todo' } },
]

const LINES: Partial<Record<Tongue, string[]>> = {
  en: [
    'Sam commented on Fix the login',
    'Sam moved Fix the login to Done, from Todo',
    'Sam assigned Fix the login to Kim, Lee',
    'Sam set the due date on Fix the login to 5 Oct',
    'Sam labelled Fix the login as bug, design',
    'Sam moved Fix the login to Done · as High',
    'Sam created the channel #design',
    'Sam changed the project’s tools to Tasks, Chat',
    'Sam created the project',
    'Sam moved it to Done, from Todo',
  ],
  fr: [
    'Sam a commenté Fix the login',
    'Sam a déplacé Fix the login de Todo vers Done',
    'Sam a attribué Fix the login à Kim, Lee',
    'Sam a fixé l’échéance de Fix the login au 5 oct.',
    'Sam a étiqueté Fix the login avec bug, design',
    'Sam a déplacé Fix the login vers Done · sur Haute',
    'Sam a créé le canal #design',
    'Sam a modifié les outils du projet (Tâches, Discussion)',
    'Sam a créé le projet',
    'Sam l’a déplacée de Todo vers Done',
  ],
  ja: [
    'Sam コメント： Fix the login',
    'Sam 移動： Fix the login Todo → Done',
    'Sam 担当者を割り当て： Fix the login → Kim、Lee',
    'Sam 期日を設定： Fix the login → 10月5日',
    'Sam ラベルを設定： Fix the login （bug、design）',
    'Sam 移動： Fix the login → Done · → 高',
    'Sam チャンネルを作成： #design',
    'Sam プロジェクトのツールを変更 → タスク、チャット',
    'Sam プロジェクトを作成',
    'Sam 移動 Todo → Done',
  ],
  ko: [
    'Sam 님이 Fix the login에 댓글을 남겼어요',
    'Sam 님이 Fix the login 작업을 “Todo”에서 “Done”(으)로 이동했어요',
    'Sam 님이 Fix the login 작업에 Kim, Lee 님을 담당자로 지정했어요',
    'Sam 님이 Fix the login 작업의 마감일을 10월 5일로 설정했어요',
    'Sam 님이 Fix the login 작업의 라벨을 bug, design(으)로 설정했어요',
    'Sam 님이 Fix the login 작업을 “Done”(으)로 이동했어요 · 우선순위를 “높음”으로 설정',
    'Sam 님이 #design 채널을 만들었어요',
    'Sam 님이 프로젝트 도구를 작업, 채팅으로 변경했어요',
    'Sam 님이 프로젝트를 만들었어요',
    'Sam 님이 이 작업을 “Todo”에서 “Done”(으)로 이동했어요',
  ],
  'zh-CN': [
    'Sam 评论了“Fix the login”',
    'Sam 将“Fix the login”从“Todo”移到了“Done”',
    'Sam 将“Fix the login”分配给了 Kim、Lee',
    'Sam 将“Fix the login”的截止日期设为 10月5日',
    'Sam 将“Fix the login”的标签设为 bug、design',
    'Sam 将“Fix the login”移到了“Done”，优先级设为“高”',
    'Sam 创建了频道 #design',
    'Sam 将项目的工具改为任务、聊天',
    'Sam 创建了项目',
    'Sam 将任务从“Todo”移到了“Done”',
  ],
  'zh-TW': [
    'Sam 在「Fix the login」留了言',
    'Sam 將「Fix the login」從「Todo」移到了「Done」',
    'Sam 將「Fix the login」指派給了 Kim、Lee',
    'Sam 將「Fix the login」的截止日期設為 10月5日',
    'Sam 將「Fix the login」的標籤設為 bug、design',
    'Sam 將「Fix the login」移到了「Done」，優先順序設為「高」',
    'Sam 建立了頻道 #design',
    'Sam 將專案的工具改為任務、聊天',
    'Sam 建立了專案',
    'Sam 將任務從「Todo」移到了「Done」',
  ],
}

for (const [t, lines] of Object.entries(LINES)) {
  test(`${t}: a line of the feed is a sentence of the language`, () => {
    assert.deepEqual(
      read(t as Tongue, EVENTS).map((l) => l.text),
      lines,
    )
  })
}

/* These put their verb after the thing, so their lines are put together
   inside it; every other language keeps the order it was written for. */
const OWN_ORDER: readonly Tongue[] = ['ko', 'zh-CN', 'zh-TW']

for (const t of TONGUE_CODES.filter((t) => !OWN_ORDER.includes(t))) {
  test(`${t}: who, what they did, to what and the rest, a space between them`, () => {
    for (const l of read(t, [...EVENTS.filter((e) => e.type !== 'conversation'), { action: 'task.comment', title: null }])) {
      assert.equal(l.text, l.parts.filter(Boolean).join(' '))
    }
  })
}

const KINDS: Record<string, string> = {
  task: 'task',
  post: 'post',
  file: 'file',
  event: 'event',
  conversation: 'conversation',
  agent: 'task',
}

/* Every wording with a place in it has to have somewhere to go when there is
   nothing to put there: an event from before names or details were kept. */
for (const t of OWN_ORDER) {
  test(`${t}: every action reads whole with a name and without one`, async () => {
    const { DONE, VERBS } = await import('../src/words/said.js')
    assert.ok(Object.keys(VERBS).length)
    const all = Object.keys(DONE).map((action): Said => ({ action, type: KINDS[action.split('.')[0]!] ?? null }))
    const updates = [
      { moved_to: 'Done' },
      { nested_under: 4 },
      { nested_from: 4 },
      { given_to: 'Kim' },
      { taken_off: 'Kim' },
      { due: `${YEAR}-10-05`, start: `${YEAR}-10-01` },
      { due: null },
      { start: `${YEAR}-10-05` },
      { start: null },
      { priority: 'high' },
      { priority: null },
      { renamed: 'Fix the login', was: 'Login' },
      { finished: true },
      { reopened: true },
      { starts: `${YEAR}-10-05` },
      { ends: `${YEAR}-10-05` },
      { wrote: true },
      { repeat: { every: 'day' } },
      { repeat: null },
      { reordered: true },
      { labelled: ['bug'] },
      { labelled: [] },
    ].map((meta): Said => ({ action: 'task.update', meta }))
    const named = [...all, ...updates].map((e) => ({ ...e, title: e.type === null ? null : 'Fix the login' }))
    const lines = read(t, [...named, ...named.map((e) => ({ ...e, title: null })), ...named.map((e) => ({ ...e, alone: true }))])
    lines.forEach((l, i) => {
      assert.doesNotMatch(l.text, /[{}|]|“”|「」| {2}|undefined|[:：，·]$/, l.text)
      const e = named[i]
      if (e?.title) assert.equal(l.pieces.filter((p) => p.of === 'what').length, 1, `the thing is named once: ${l.text}`)
      assert.equal(l.pieces[0]!.of, 'who')
    })
  })
}

test('a merge that kept no branch still says it was merged', () => {
  const merged: Said[] = [
    { action: 'task.merge', meta: { number: 12, base: 'main' } },
    { action: 'task.merge', meta: { number: 12 } },
  ]
  assert.deepEqual(
    read('zh-CN', merged).map((l) => l.text),
    ['Sam 将“Fix the login”的 pull request #12 合并到了 main', 'Sam 合并了“Fix the login”的 pull request，#12'],
  )
  assert.equal(read('en', merged)[1]!.text, 'Sam merged a pull request of Fix the login #12')
})

test('Chinese puts a space beside Latin text and none between its own words', () => {
  const [line] = read('zh-CN', [{ action: 'task.update', who: '李明', title: '修复 登录', meta: { given_to: '王芳' } }])
  /* A space somebody typed into a title is theirs and stays. */
  assert.equal(line!.text, '李明将“修复 登录”分配给了王芳')
  assert.equal(apart('Sam', '评论了'), true)
  assert.equal(apart('李明', '评论了'), false)
  assert.equal(apart('评论了', '“'), false)
  assert.equal(tight('将', 'Kim', '的 3 个任务'), '将 Kim 的 3 个任务')
})

test('things in a row are parted by the language’s own mark', () => {
  const parted = (t: Tongue) =>
    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        `globalThis.__TONGUE__ = ${JSON.stringify(t)}
         const { inList, SAYS } = await import('./src/data/words.ts')
         console.log(JSON.stringify([inList(['Ana', 'Bea', 'Cy']), SAYS.nothingIsNumber(5)]))`,
      ],
      { cwd: WEB, encoding: 'utf8' },
    )
  assert.deepEqual(JSON.parse(parted('en')), ['Ana, Bea, Cy', 'Nothing here has the number 5.'])
  assert.deepEqual(JSON.parse(parted('ko')), ['Ana, Bea, Cy', '5번 항목을 찾을 수 없어요.'])
  assert.deepEqual(JSON.parse(parted('zh-CN')), ['Ana、Bea、Cy', '找不到编号为 5 的内容。'])
  assert.deepEqual(JSON.parse(parted('zh-TW')), ['Ana、Bea、Cy', '找不到編號為 5 的內容。'])
  assert.deepEqual(JSON.parse(parted('ja')), ['Ana、Bea、Cy', '番号5のものは見つかりません。'])
})
