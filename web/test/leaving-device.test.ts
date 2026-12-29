import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/*
 * What a browser keeps of somebody who has left it — `docs/specs/offline.md`,
 * "What goes when somebody leaves". Storage here is a map with the names of
 * what it holds as its own keys, as a browser's is.
 */
type World = { localStorage?: unknown; sessionStorage?: unknown; fetch?: unknown }
const world = globalThis as World
function storage(): Record<string, string> {
  return new Proxy({} as Record<string, string>, {
    get: (held, k: string) =>
      k === 'getItem'
        ? (n: string) => held[n] ?? null
        : k === 'setItem'
          ? (n: string, v: string) => void (held[n] = v)
          : k === 'removeItem'
            ? (n: string) => void delete held[n]
            : held[k],
  })
}
const session = (n: string) => ({ access_token: n, refresh_token: `r-${n}`, actor_id: 'me', workspace_id: 'w', expires_in: 900 })

/* One line for each kind of thing the web app writes. */
const THEIRS = [
  'tracker:numbers',
  'tracker:draft:room',
  'tracker:brand',
  'tracker.feedback.acme',
  'memory-scope',
  'memory-recent',
  'faces-on-screen',
  'docs-whose:me',
  'docs-source:me',
  'my-due:me',
  'tasks-mode:project',
  'tasks-look',
  'tasks-folds',
  'tasks-parts',
  'board-shut',
  'board-open',
  'calendar-scale:project',
  'timeline-names:project',
  'reactions-used',
  'emoji-recent',
  'something-nobody-listed',
]
const THE_BROWSERS = ['device', 'device-key', 'theme', 'tongue', 'chime', 'sidebar-width', 'tasks-shows:board', 'tuff:reports-shut-load']

async function fresh() {
  const kept = storage()
  world.localStorage = kept
  world.sessionStorage = storage()
  const api = await import('../src/data/api.js')
  const device = await import('../src/data/device.js')
  const memory = await import('../src/data/memory.js')
  const route = await import('../src/data/route.js')
  return { kept, api, device, memory, route }
}

test('the clear-out takes what is theirs and leaves how the window is set up', async () => {
  const { kept, api } = await fresh()
  for (const k of [...THEIRS, ...THE_BROWSERS]) kept[k] = 'x'
  await api.wipe()
  assert.deepEqual(Object.keys(kept).sort(), [...THE_BROWSERS].sort())
})

test('an answer that lands after it is not kept, and the next person’s is', async (t) => {
  const { kept, api, memory, route } = await fresh()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const rows = [{ id: 'one', number: 1, project_id: 'p', type: 'task' as const }]
  api.setSession(session('a'))
  route.numbered(rows)
  api.setSession(null)
  await api.wipe()

  /* The wait `keep` had begun, `/me` answering late, and a list after it. */
  memory.scopeTo('me:w')
  memory.remember('task:1', { title: 'Read by the last person' })
  route.numbered(rows)
  t.mock.timers.tick(5000)
  assert.deepEqual(Object.keys(kept), [])

  api.setSession(session('b'))
  route.numbered(rows)
  memory.scopeTo('them:w')
  t.mock.timers.tick(5000)
  assert.deepEqual(Object.keys(kept).sort(), ['memory-scope', 'session', 'tracker:numbers'])
})

test('leaving one workspace for another: the new session stays, and nothing of the old is kept after it', async (t) => {
  const { kept, api, memory, route } = await fresh()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  api.setSession(session('a'))
  /* The order `Leaving.tsx` does it in. */
  api.setSession({ ...session('b'), workspace_id: 'other' })
  await api.wipe()
  memory.scopeTo('me:w')
  route.numbered([{ id: 'one', number: 1, project_id: 'p', type: 'task' as const }])
  t.mock.timers.tick(5000)
  assert.deepEqual(Object.keys(kept), ['session'])
  assert.equal(api.stored()?.workspace_id, 'other')
})

/*
 * And the rule kept by what is written next: a file that writes to
 * `localStorage` by itself is one of these, which keep the browser's own
 * things or something from before anybody signed in. Anything about a person
 * goes through `keepHere`.
 */
test('only the browser’s own settings are written past keepHere', () => {
  const BY_THEMSELVES = [
    'cloud/data/appsumo.ts',
    'cloud/data/board.ts',
    'cloud/data/desktop.ts',
    'cloud/data/openInMac.ts',
    'cloud/data/plan.ts',
    'data/api.ts',
    'data/chime.ts',
    'data/device.ts',
    'data/emoji.ts',
    'data/gifs.ts',
    'data/theme.ts',
    'data/words.ts',
    'ui/PushOffer.tsx',
    'ui/Stats.tsx',
    'ui/chat/threadWidth.ts',
    'ui/kit/layout.tsx',
    'ui/project/fold.ts',
    'ui/reports/parts.tsx',
    'ui/taskDetail/triage.tsx',
    'ui/tasks/useTaskData.ts',
  ]
  const src = join(import.meta.dirname, '../src')
  const found = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && readFileSync(join(src, f), 'utf8').includes('localStorage.setItem('))
    .map((f) => f.replaceAll('\\', '/'))
  assert.deepEqual(found.sort(), BY_THEMSELVES.sort())
})
