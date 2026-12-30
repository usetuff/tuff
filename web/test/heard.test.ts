import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saidSince } from '../src/ui/chat/heard.jsx'

const m = (id: string, author_id: string, at: string, text: string) => ({
  id,
  author_id,
  author_name: author_id === 'me' ? 'Me' : 'Ana',
  created_at: at,
  body: { type: 'doc', content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] },
})

test('what others said since the last look is said aloud, and what was there or is mine is not', () => {
  const all = [
    m('1', 'ana', '2026-12-01T10:00', 'Old'),
    m('2', 'me', '2026-12-01T10:02', 'Mine'),
    m('3', 'ana', '2026-12-01T10:03', 'Ready?'),
  ]
  assert.equal(saidSince(all, '2026-12-01T10:00', 'me'), 'Ana: Ready?')
  assert.equal(saidSince(all, '2026-12-01T10:03', 'me'), '')
  assert.equal(saidSince([m('4', 'ana', '2026-12-02', '')], '2026-12-01', 'me'), 'Ana', 'a picture alone still says who')
})
