import { test } from 'node:test'
import assert from 'node:assert/strict'

/* The list of somebody's threads, `/chat/threads`. */
;(globalThis as { location?: unknown }).location = new URL('https://usetuff.test/')
const { format, known, parse } = await import('../src/data/route.js')

const ROOM = '0190a000-0000-7000-8000-000000000002'
known({ workspace: 'acme', projects: [] })

test('the threads are a place in Chat, read and written back', () => {
  assert.deepEqual(parse('/acme/chat/threads'), { view: 'chat', threads: true })
  assert.equal(format({ view: 'chat', threads: true }), '/acme/chat/threads')
})

test('the word is never a room, and a room is never the word', () => {
  assert.deepEqual(parse(`/acme/chat/threads/${ROOM}`), { view: 'chat', threads: true })
  assert.deepEqual(parse(`/acme/chat/${ROOM}`), { view: 'chat', roomId: ROOM })
  assert.deepEqual(parse('/acme/chat/thread'), { view: 'chat' })
})
