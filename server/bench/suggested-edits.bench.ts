import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { carryMarks } from '../src/yjson.js'
import { bearerFor, closeDb, makeOwner, makeProject } from '../test/helpers.js'

/*
 * How long suggestions on a long document hold the server's one thread.
 * Each mark read both bodies again, and
 * forty-nine of them on twelve thousand lines held it a second and a half.
 * Where the marks go is `suggested-edits.test.ts`.
 */
after(async () => {
  await closeRealtime()
  await closeDb()
})

const LINES = 12_000
const text = (i: number) => `Line ${i} says word${i} and a little more.`
const para = (content: unknown[]) => ({ type: 'paragraph', content })

test('forty-nine marks on twelve thousand lines are carried in one reading of them', () => {
  const plain = { type: 'doc', content: Array.from({ length: LINES }, (_, i) => para([{ type: 'text', text: text(i) }])) }
  const ids = Array.from({ length: 49 }, (_, i) => `t${i}`)
  const live = {
    type: 'doc',
    content: plain.content.map((p, i) =>
      i % 240 === 0 && i / 240 < 49
        ? para([
            { type: 'text', text: 'Line ', marks: [{ type: 'comment', attrs: { ids: ids[i / 240] } }] },
            { type: 'text', text: text(i).slice(5) },
          ])
        : p,
    ),
  }
  live.content.push(para([{ type: 'text', text: 'Typed since.' }]))
  const began = performance.now()
  const out = JSON.stringify(carryMarks(live, plain, ids))
  const took = performance.now() - began
  assert.equal(out.match(/"comment"/g)?.length, 49)
  console.log(`  49 marks, ${LINES} lines: ${took.toFixed(0)} ms`)
  assert.ok(took < 300, `${took} ms`)
})

test('forty-nine suggestions on twelve thousand lines do not hold the thread', async () => {
  const { ctx, workspaceId } = await makeOwner()
  const token = await bearerFor(ctx.actorId, workspaceId)
  const project = await makeProject(ctx, workspaceId, 'Long')
  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
  const body = { type: 'doc', content: Array.from({ length: LINES }, (_, i) => para([{ type: 'text', text: text(i) }])) }
  const { id } = (await (await post(`/api/projects/${project}/files`, { name: 'Long', body })).json()) as { id: string }
  assert.equal((await post(`/api/files/${id}/suggestions`, { edits: [{ old: 'word1 ', new: 'first ' }] })).status, 201)
  let held = 0
  let last = performance.now()
  const beat = setInterval(() => {
    const now = performance.now()
    held = Math.max(held, now - last)
    last = now
  }, 5)
  const r = await post(`/api/files/${id}/suggestions`, {
    edits: Array.from({ length: 49 }, (_, i) => ({ old: `word${i * 240 + 100} `, new: 'other ' })),
  })
  clearInterval(beat)
  assert.equal(r.status, 201)
  console.log(`  49 suggestions, ${LINES} lines: the thread held ${held.toFixed(0)} ms at most`)
  assert.ok(held < 1_000, `${held} ms`)
})
