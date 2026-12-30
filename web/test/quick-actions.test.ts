import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commentOf } from '../src/ui/QuickActions.jsx'

test('a kept request goes as a comment: the agent named once, a paragraph a line', () => {
  const p = (...content: unknown[]) => ({ type: 'paragraph', content })
  const t = (text: string) => ({ type: 'text', text })
  assert.deepEqual(commentOf('Review this.\n\n  Say what you ran. ', { actor_id: 'a1', name: 'Helper' }), {
    type: 'doc',
    content: [p({ type: 'mention', attrs: { id: 'a1', label: 'Helper' } }, t(' Review this.')), p(t('Say what you ran.'))],
  })
  assert.deepEqual(commentOf('Looks good.', null).content, [p(t('Looks good.'))])
})
