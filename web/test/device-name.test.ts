import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deviceOf } from '../src/ui/account/sessions.js'

/* `docs/specs/new-sign-in.md`: the list of devices calls the app what the
   letter calls it, and never calls a phone a Mac. */
test('the Tuff apps are named with the device they are on', () => {
  assert.equal(deviceOf('Tuff/202612041 CFNetwork/3860.300.31 Darwin/25.2.0'), 'Tuff on iPhone/iPad')
  assert.equal(deviceOf('Tuff/1.6 (iPhone)'), 'Tuff on iPhone')
  assert.equal(deviceOf('Tuff/1.6 (iPad)'), 'Tuff on iPad')
  assert.equal(
    deviceOf(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Tuff/0.1.19 Chrome/142.0.0.0 Electron/39.2.0 Safari/537.36',
    ),
    'Tuff on Mac',
  )
  assert.equal(deviceOf('okhttp/4.12.0'), 'Tuff on Android')
  assert.equal(
    deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1'),
    'Safari on iPhone',
  )
})
