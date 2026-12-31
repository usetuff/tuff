import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CUT_NOTE, DETAIL_MAX, KEPT_MAX, reader, SEARCHED, TOO_OLD } from '../src/stream.js'
import { mask } from '../src/mask.js'

const feed = (cli, lines, opts) => {
  const r = reader(cli, opts)
  for (const l of lines) r.line(JSON.stringify(l))
  return r
}
const sent = (r) => r.steps.take(100, true).map((s) => [s.kind, s.title, s.detail])

const msg = (id, text) => ({ type: 'item.completed', item: { id, type: 'agent_message', text } })

test('Codex: a message followed by more work is its first line; the turn’s last message goes whole', () => {
  const r = feed('codex', [
    msg('m1', 'Looking at it.\nThe .env says X.'),
    { type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'ls' } },
    { type: 'item.completed', item: { id: 'c1', type: 'command_execution', aggregated_output: 'a\nb' } },
    msg('m2', 'Fixed it.\nThe form posts again.'),
    { type: 'turn.completed', usage: {} },
  ])
  assert.deepEqual(sent(r), [
    ['text', 'Looking at it.', undefined],
    ['tool', 'Shell', undefined],
    ['text', 'Fixed it.', 'Fixed it.\nThe form posts again.'],
  ])
})

test('a held message keeps the steps after it waiting, so the order stays', () => {
  const r = feed('claude', [{ type: 'assistant', message: { content: [{ type: 'text', text: 'One.\nTwo.' }] } }])
  assert.deepEqual(r.steps.take(50), [], 'not yet known whether it is the last')
  r.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Read', input: {} }] } }))
  assert.deepEqual(
    r.steps.take(50).map((s) => [s.title, s.detail]),
    [
      ['One.', undefined],
      ['Read', undefined],
    ],
  )
})

test('with send_output every thought and text goes whole', () => {
  const r = feed(
    'claude',
    [
      { type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'Hmm.\nMore.' }] } },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Step.\nDetail.' }] } },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Done.\nAll.' }] } },
    ],
    { sendOutput: true },
  )
  assert.deepEqual(sent(r), [
    ['thought', 'Hmm.', 'Hmm.\nMore.'],
    ['text', 'Step.', 'Step.\nDetail.'],
    ['text', 'Done.', 'Done.\nAll.'],
  ])
})

test('a failed result’s answer is not sent whole', () => {
  const r = feed('claude', [
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Trying.\nmore' }] } },
    { type: 'result', subtype: 'error_during_execution', is_error: true, result: 'Broke.' },
  ])
  assert.deepEqual(sent(r)[0], ['text', 'Trying.', undefined])
})

/* Antigravity's stream as agy 1.5.18 wrote it for a run that called a denied
   server, then the agent's own, then answered. */
const CONV = '5f61085c-7272-4ce7-94dc-b8d6a08ded2c'
const up = (step_update) => ({ event: 'step_update', step_update: { conversation_id: CONV, ...step_update } })
const AGY_LINES = [
  { event: 'init', conversation_id: CONV, init: { cwd: '/w', tools: ['call_mcp_tool', 'run_command'], permission_mode: 'request-review' } },
  up({ step_index: 0, state: 'DONE', step_type: 'user_input' }),
  up({ step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Reading the task.\nThe .env ' }),
  up({ step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'says X.', usage: { input_tokens: 10 } }),
  up({
    step_index: 2,
    state: 'ACTIVE',
    step_type: 'tool',
    tool_name: 'run_command',
    tool_info: { name: 'run_command', parameters: { CommandLine: 'cat .env' } },
  }),
  up({
    step_index: 2,
    state: 'DONE',
    step_type: 'tool',
    tool_name: 'run_command',
    tool_info: { name: 'run_command', parameters: { CommandLine: 'cat .env' }, output: 'SECRET_KEY=abc' },
  }),
  up({
    step_index: 3,
    state: 'ACTIVE',
    step_type: 'tool',
    tool_name: 'call_mcp_tool',
    tool_info: { name: 'call_mcp_tool', parameters: { Arguments: {}, ServerName: 'personal', ToolName: 'comment' } },
  }),
  up({
    step_index: 3,
    state: 'ERROR',
    step_type: 'tool',
    tool_name: 'call_mcp_tool',
    tool_info: {
      name: 'call_mcp_tool',
      parameters: { ServerName: 'personal', ToolName: 'comment' },
      error: { type: 'TOOL_ERROR', message: 'Permission denied for mcp(personal/comment).' },
    },
  }),
  up({
    step_index: 4,
    state: 'DONE',
    step_type: 'tool',
    tool_name: 'call_mcp_tool',
    tool_info: { name: 'call_mcp_tool', parameters: { ServerName: 'tuff_agent', ToolName: 'comment' }, output: 'ok' },
  }),
  up({ step_index: 5, state: 'DONE', step_type: 'agent_response', usage: { input_tokens: 5 } }),
  up({ step_index: 6, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Fixed the login.\n' }),
  up({ step_index: 6, state: 'DONE', step_type: 'agent_response', text_delta: 'The form posts again.' }),
  {
    event: 'result',
    result: {
      conversation_id: CONV,
      status: 'SUCCESS',
      response: 'Fixed the login.\nThe form posts again.',
      num_turns: 1,
      usage: { input_tokens: 20012, output_tokens: 605, thinking_tokens: 343, cache_read_tokens: 33996, total_tokens: 20617 },
    },
  },
]

test('Antigravity: deltas make one text, its tools are steps by name — an MCP call by its server and tool — and the last text goes whole', () => {
  const r = feed('agy', AGY_LINES)
  assert.deepEqual(sent(r), [
    ['text', 'Reading the task.', undefined],
    ['tool', 'run_command', undefined],
    ['tool', 'mcp__personal__comment', undefined],
    ['tool', 'mcp__tuff_agent__comment', undefined],
    ['text', 'Fixed the login.', 'Fixed the login.\nThe form posts again.'],
  ])
  assert.equal(r.seen.session, CONV)
  assert.equal(r.seen.result, true)
  assert.equal(r.seen.isError, false)
  assert.deepEqual(r.seen.tokens, { input: 20012, output: 605, cache_read: 33996 })
  assert.equal(r.seen.model, null, 'agy says no model')
})

test('Antigravity with send_output: a tool’s output or error is its detail; without a text step the response is the answer; a failed result is an error', () => {
  const r = feed('agy', AGY_LINES, { sendOutput: true })
  const steps = r.steps.take(100, true)
  assert.equal(steps[1].detail, 'SECRET_KEY=•••')
  assert.match(steps[2].detail, /Permission denied/)
  const bare = feed('agy', [
    { event: 'result', result: { conversation_id: CONV, status: 'SUCCESS', response: 'Done.\nAll of it.', usage: {} } },
  ])
  assert.deepEqual(sent(bare), [['text', 'Done.', 'Done.\nAll of it.']])
  const failed = feed('agy', [
    up({ step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'Partial.' }),
    { event: 'result', result: { status: 'ERROR', error: { message: 'quota exhausted' }, finished_reason: 'error' } },
  ])
  assert.equal(failed.seen.isError, true)
  assert.deepEqual(sent(failed), [
    ['text', 'Partial.', undefined],
    ['error', 'quota exhausted', undefined],
  ])
})

test('too old is read from the result, an error event and standard error — not from what the model or a tool said', () => {
  const said = feed('claude', [
    { type: 'assistant', message: { content: [{ type: 'text', text: TOO_OLD }] }, error: TOO_OLD },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: TOO_OLD }] } },
    { type: 'result', subtype: 'success', is_error: false, result: TOO_OLD },
  ])
  assert.equal(said.seen.errorCode, null)
  assert.equal(feed('claude', [{ type: 'result', is_error: true, result: `API Error: 400 ${TOO_OLD}` }]).seen.errorCode, TOO_OLD)
  assert.equal(feed('claude', [{ type: 'error', error: { type: TOO_OLD } }]).seen.errorCode, TOO_OLD)
  const r = reader('claude')
  r.stderr(`{"error":{"type":"${TOO_OLD}"}}`)
  assert.equal(r.seen.errorCode, TOO_OLD)
})

/* Full steps — the settings file's `send_output`, or the Mac app's
 *Show full steps*. */
const AGENT_TOKEN = 'tuff_agent_own_token'
const thinking = (s) => ({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: s }] } })
const toolUse = (id, name = 'Bash', description) => ({
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id, name, input: description ? { description } : {} }] },
})
const toolResult = (id, content, extra = {}) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
  ...extra,
})

test('full steps on: a thought’s whole text and a tool’s result reach the detail, masked, the first line still the title', () => {
  const r = feed(
    'claude',
    [
      thinking(`Reading the config.\nIt has OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwx and ${AGENT_TOKEN}.`),
      toolUse('t1', 'Bash', 'Show the config'),
      toolResult('t1', [{ type: 'text', text: `token=${AGENT_TOKEN}\nport 80` }]),
    ],
    { sendOutput: true, secrets: [AGENT_TOKEN] },
  )
  assert.deepEqual(sent(r), [
    ['thought', 'Reading the config.', 'Reading the config.\nIt has OPENAI_API_KEY=••• and •••.'],
    ['tool', 'Bash — Show the config', 'token=•••\nport 80'],
  ])
})

test('full steps off: as before — a thought is its first line, a tool has no output, and nothing waits', () => {
  const r = feed(
    'claude',
    [thinking('Reading the config.\nIt has a key.'), toolUse('t1', 'Bash', 'Show the config'), toolResult('t1', 'SECRET')],
    { sendOutput: false },
  )
  assert.deepEqual(sent(r), [
    ['thought', 'Reading the config.', undefined],
    ['tool', 'Bash — Show the config', undefined],
  ])
  const waiting = feed('claude', [toolUse('t2')])
  assert.equal(waiting.steps.take(50).length, 1, 'a tool’s step goes at once without full steps')
})

test('a long tool result and a long thought are cut to what the server keeps, with a line saying so', () => {
  const r = feed('claude', [thinking(`First.\n${'y'.repeat(9000)}`), toolUse('t1'), toolResult('t1', 'x'.repeat(50_000))], {
    sendOutput: true,
  })
  const [thought, tool] = r.steps.take(100, true)
  for (const s of [thought, tool]) {
    assert.equal(s.detail.length, DETAIL_MAX)
    assert.ok(s.detail.endsWith(CUT_NOTE))
  }
  assert.equal(thought.title, 'First.')
  /* Exactly at the cap: whole, and no line. */
  const fits = feed('claude', [toolUse('t1'), toolResult('t1', 'z'.repeat(DETAIL_MAX))], { sendOutput: true })
  assert.equal(fits.steps.take(10, true)[0].detail, 'z'.repeat(DETAIL_MAX))
})

test('the agent’s own token is masked by its value, even cut in half at the end of a long output', () => {
  const token = `zz${'Q'.repeat(30)}`
  const out = `${'a'.repeat(SEARCHED - 10)}${token}`
  const r = feed('claude', [toolUse('t1'), toolResult('t1', out), toolUse('t2', 'Bash', `Use ${token}`)], {
    sendOutput: true,
    secrets: [token],
  })
  const steps = r.steps.take(10, true)
  assert.ok(!JSON.stringify(steps).includes(token.slice(0, 8)), 'not even its start')
  assert.equal(steps[1].title, 'Bash — Use •••')
  /* The start of one at the end of a text that was cut is masked; not in a text that ended there. */
  assert.equal(mask(`key ${token.slice(0, 12)}`, [token], { cut: true }), 'key •••')
  assert.equal(mask(`key ${token.slice(0, 12)}`, [token]), `key ${token.slice(0, 12)}`)
  assert.equal(mask(`a ${token} b ${token}`, [token]), 'a ••• b •••')
  /* Too short to be one, and not a string: masks nothing. */
  const short = feed('claude', [thinking('a b c')], { sendOutput: true, secrets: ['a', null, 7] })
  assert.equal(short.steps.take(10, true)[0].title, 'a b c')
})

test('an edit’s result is its diff, when Claude Code says it, without the file’s path', () => {
  const r = feed(
    'claude',
    [
      toolUse('t1', 'Edit'),
      toolResult('t1', 'The file /Users/me/work/a.js has been updated.', {
        tool_use_result: {
          filePath: '/Users/me/work/a.js',
          structuredPatch: [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ['-const a = 1', '+const a = 2'] }],
        },
      }),
    ],
    { sendOutput: true },
  )
  assert.deepEqual(sent(r), [['tool', 'Edit', '@@ -3,1 +3,1 @@\n-const a = 1\n+const a = 2']])
})

test('turned off while a run goes, what follows is sent as without, and a step waiting for its output still goes', () => {
  let on = true
  const r = reader('claude', { sendOutput: () => on })
  const line = (o) => r.line(JSON.stringify(o))
  line(thinking('One.\nwhole'))
  line(toolUse('t1'))
  assert.equal(r.steps.take(50).length, 1, 'the tool waits for its output')
  on = false
  line(toolResult('t1', 'printed'))
  line(thinking('Two.\nhidden'))
  assert.deepEqual(
    r.steps.take(50).map((s) => [s.title, s.detail]),
    [
      ['Bash', undefined],
      ['Two.', undefined],
    ],
  )
  /* Only true is on. */
  for (const v of ['true', 1, {}, () => 'true']) {
    const x = feed('claude', [thinking('T.\nmore')], { sendOutput: v })
    assert.equal(x.steps.take(10, true)[0].detail, undefined, String(v))
  }
})

test('Codex with full steps: a command’s output and a reasoning’s whole text are details', () => {
  const codex = feed(
    'codex',
    [
      { type: 'item.completed', item: { id: 'r1', type: 'reasoning', text: 'Plan.\nRead the file first.' } },
      { type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'ls' } },
      { type: 'item.completed', item: { id: 'c1', type: 'command_execution', aggregated_output: 'a.js\nb.js' } },
    ],
    { sendOutput: true },
  )
  assert.deepEqual(sent(codex), [
    ['thought', 'Plan.', 'Plan.\nRead the file first.'],
    ['tool', 'Shell', 'a.js\nb.js'],
  ])
})

test('Antigravity’s text deltas are held to what is searched and sent, however many come', () => {
  const r = reader('agy')
  const delta = 'x'.repeat(1000)
  r.line(JSON.stringify(up({ step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Answer.\n' })))
  for (let i = 0; i < 200; i++)
    r.line(JSON.stringify(up({ step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: delta })))
  r.line(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', usage: {} } }))
  const [answer] = r.steps.take(10, true)
  assert.equal(answer.title, 'Answer.')
  assert.equal(answer.detail.length, DETAIL_MAX)
  assert.ok(answer.detail.endsWith(CUT_NOTE))
})

test('a step that waits for an output never sent keeps at most what the server keeps behind it', () => {
  const r = reader('claude', { sendOutput: true })
  r.line(JSON.stringify(toolUse('never')))
  for (let i = 0; i < KEPT_MAX + 50; i++) r.line(JSON.stringify(thinking(`T${i}.`)))
  assert.equal(r.steps.pending, KEPT_MAX)
})

/* What a `cat .env` prints, read as a tool's result with full steps on:
   each kind of secret the review found going through, one test each. */
const TOKEN = `tuff_${'k'.repeat(24)}`
const shown = (output, input = {}) => {
  const r = reader('claude', { sendOutput: () => true, secrets: [TOKEN] })
  r.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input }] } }))
  r.line(JSON.stringify(toolResult('t1', output)))
  return r.steps.take(10, true)[0].detail
}

test('masked: the password in a URL, the user and the host kept', () => {
  assert.equal(
    shown('DATABASE_URL=postgres://app:hunter2pass@db.internal:5432/prod'),
    'DATABASE_URL=postgres://app:•••@db.internal:5432/prod',
  )
  assert.equal(shown('url: postgres://app:hunter2pass@db.internal:5432/prod'), 'url: postgres://app:•••@db.internal:5432/prod')
  assert.equal(shown('git remote: https://bot:ghtokenvalue99@git.example.com/x.git'), 'git remote: https://bot:•••@git.example.com/x.git')
  assert.equal(shown('see https://example.com/a:b@c'), 'see https://example.com/a:b@c', 'a colon in the path is no password')
})

test('masked: a named secret written with a colon, as YAML and headers write it', () => {
  assert.equal(shown('password: hunter2yaml'), 'password: •••')
  assert.equal(shown("db:\n  password: 'two words'\n  host: db"), "db:\n  password: '•••'\n  host: db")
  assert.equal(shown("{'secret': abc123xyz, 'n': 1}"), "{'secret': •••, 'n': 1}")
  assert.equal(shown('api_token: zzz123 # rotated'), 'api_token: ••• # rotated')
})

test('masked: the shorter names — PASS, PWD, CREDENTIAL, AUTH, PRIVATE — as words of a name', () => {
  assert.equal(shown('DB_PASS=plainpass'), 'DB_PASS=•••')
  assert.equal(shown('MYSQL_PWD=abc123'), 'MYSQL_PWD=•••')
  assert.equal(shown('GOOGLE_CREDENTIALS=blobvalue'), 'GOOGLE_CREDENTIALS=•••')
  assert.equal(shown('auth=opaque-value'), 'auth=•••')
  assert.equal(shown('PRIVATE_SIGNING=xyz987'), 'PRIVATE_SIGNING=•••')
  assert.equal(shown('git log --author=anna'), 'git log --author=anna', 'author is no secret')
  assert.equal(shown('COMPASS=north'), 'COMPASS=north')
})

test('masked: Basic auth, as Bearer is', () => {
  assert.equal(shown('Authorization: Basic dXNlcjpwYXNz'), 'Authorization: Basic •••')
  assert.equal(shown('-H "authorization: basic YWxhZGRpbjpvcGVuc2VzYW1l"'), '-H "authorization: basic •••"')
  assert.equal(shown('Basic auth with Basic dXNlcjpodW50ZXIy'), 'Basic auth with Basic •••')
  assert.equal(shown('Basic instructions follow.'), 'Basic instructions follow.')
})

test('masked: x-api-key and api-key headers', () => {
  assert.equal(shown('x-api-key: abc.def.123'), 'x-api-key: •••')
  assert.equal(shown('curl -H "api-key: Zm9vYmFy" https://x'), 'curl -H "api-key: •••" https://x')
  assert.equal(shown('X-Api-Key:raw'), 'X-Api-Key:•••')
})

test('masked: keys by the prefixes added — Stripe, webhook secrets, Google, npm, Hugging Face, Slack apps, SendGrid', () => {
  const keys = [
    `sk_live_${'a1'.repeat(12)}`,
    `rk_test_${'b2'.repeat(12)}`,
    `whsec_${'c3'.repeat(16)}`,
    `AIza${'D'.repeat(35)}`,
    `npm_${'e'.repeat(36)}`,
    `hf_${'f'.repeat(34)}`,
    `xapp-1-A0${'1'.repeat(10)}-${'2'.repeat(12)}-${'ab'.repeat(16)}`,
    `SG.${'g'.repeat(22)}.${'h'.repeat(43)}`,
  ]
  for (const k of keys) assert.equal(shown(`here ${k} there`), 'here ••• there', k)
  for (const w of ['sk_live_short', 'hf_hub', 'npm_install', 'SG.x.y', 'AIzaShort']) assert.equal(shown(`a ${w} b`), `a ${w} b`, w)
})

test('a secrets file read or edited sends no detail: the step stays and says so', () => {
  const read = (file_path, name = 'Read') => {
    const r = reader('claude', { sendOutput: () => true, secrets: [TOKEN] })
    r.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name, input: { file_path } }] } }))
    r.line(JSON.stringify(toolResult('t1', 'something=else\nplain line')))
    return r.steps.take(10, true).map((s) => [s.title, s.detail])
  }
  for (const p of [
    '/app/.env',
    '/app/.env.local',
    '/app/.env.production',
    '/k/server.pem',
    '/k/tls.key',
    '/Users/a/.ssh/id_rsa',
    '/Users/a/.ssh/id_ed25519',
    '/Users/a/.ssh/id_work',
    '/Users/a/.npmrc',
    '/Users/a/.netrc',
    '/Users/a/.pgpass',
    '/Users/a/.aws/credentials',
    '/g/credentials.json',
    '/infra/prod.tfvars',
    'C:\\app\\.env',
  ])
    assert.deepEqual(read(p), [['Read', 'Not sent: a secrets file']], p)
  assert.deepEqual(read('/app/.env', 'Edit'), [['Edit', 'Not sent: a secrets file']])
  for (const p of [
    '/app/.env.example',
    '/app/.env.sample',
    '/app/src/env.ts',
    '/Users/a/.ssh/id_rsa.pub',
    '/Users/a/.ssh/config',
    '/a/key.ts',
    '/a/README.md',
  ])
    assert.deepEqual(read(p), [['Read', 'something=else\nplain line']], p)
  /* With full steps off it is as before: no detail at all. */
  const off = reader('claude', { sendOutput: false })
  off.line(
    JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/app/.env' } }] },
    }),
  )
  off.line(JSON.stringify(toolResult('t1', 'X=1')))
  assert.deepEqual(
    off.steps.take(10, true).map((s) => s.detail),
    [undefined],
  )
  /* Antigravity: a path among the tool's parameters. */
  const agy = reader('agy', { sendOutput: true })
  agy.line(
    JSON.stringify(
      up({
        step_index: 2,
        state: 'DONE',
        step_type: 'tool',
        tool_name: 'view_file',
        tool_info: { parameters: { AbsolutePath: '/app/.env' }, output: 'A=1' },
      }),
    ),
  )
  assert.deepEqual(
    agy.steps.take(10, true).map((s) => [s.title, s.detail]),
    [['view_file', 'Not sent: a secrets file']],
  )
})

test('control characters go before the mask: a secret split by colour codes is masked, not glued back together', () => {
  const key = `sk-ant-${'x'.repeat(20)}`
  assert.equal(shown(`key \x1b[31m${key.slice(0, 10)}\x1b[0m${key.slice(10)} end`), 'key ••• end')
  assert.equal(shown(`DB_PASS=\x1b[1mhun\x00ter2\x1b[22m\nnext`), 'DB_PASS=•••\nnext')
  assert.equal(shown(`${TOKEN.slice(0, 8)}\x1b[2K${TOKEN.slice(8)}`), '•••', 'the agent’s own token too')
  assert.equal(shown('\x1b]8;;https://x.test\x07link\x1b]8;;\x07 and \ttab'), 'link and \ttab')
})

test('prose is not masked: a word with a secret’s name in it, or a colon before a sentence', () => {
  for (const s of [
    'passwordless login works now',
    'the auth flow redirects twice',
    'The key: it opens the door to the rest.',
    'Tokens used: 1200 in, 300 out',
    'private=true',
    '"max_tokens": 4096',
    'function check(password: string) {',
    'password: string;',
    'Bypass the cache with --no-cache.',
  ])
    assert.equal(shown(s), s, s)
})

test('a tool step says its name, what it did and the file inside the run’s folders — never one outside them, nor a command’s text', () => {
  const dirs = ['/work/site']
  const use = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
  const r = feed(
    'claude',
    [
      use('a', 'Bash', { command: 'rm -rf / && cat .env', description: 'Run the tests' }),
      use('b', 'Edit', { file_path: '/work/site/src/auth.ts' }),
      use('c', 'Read', { file_path: '/Users/yuri/.ssh/config' }),
      use('d', 'Write', { file_path: '/work/site/../other/x.ts' }),
      use('e', 'mcp__tuff__edit_doc', { file_path: '/work/site/doc.md' }),
      use('f', 'Grep', { pattern: 'x' }),
    ],
    { dirs },
  )
  const steps = r.steps.take(100, true).map(({ title, tool, act, path }) => ({ title, tool, act, path }))
  assert.deepEqual(steps, [
    { title: 'Bash — Run the tests', tool: 'Bash', act: 'command', path: undefined },
    { title: 'Edit', tool: 'Edit', act: 'edit', path: 'src/auth.ts' },
    { title: 'Read', tool: 'Read', act: 'read', path: undefined },
    { title: 'Write', tool: 'Write', act: 'edit', path: undefined },
    { title: 'mcp__tuff__edit_doc', tool: 'mcp__tuff__edit_doc', act: undefined, path: undefined },
    { title: 'Grep', tool: 'Grep', act: undefined, path: undefined },
  ])
  assert.ok(!JSON.stringify(steps).includes('rm -rf'), 'a command’s text stays on the machine')
})

test('Codex: a command is a command; one file changed is named relative to the folder, several are counted', () => {
  const r = feed(
    'codex',
    [
      { type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'pnpm test' } },
      { type: 'item.completed', item: { id: 'f1', type: 'file_change', changes: [{ path: 'src/app.tsx', kind: 'update' }] } },
      { type: 'item.completed', item: { id: 'f2', type: 'file_change', changes: [{ path: 'a.ts' }, { path: 'b.ts' }] } },
    ],
    { dirs: ['/work/site'] },
  )
  assert.deepEqual(
    r.steps.take(100, true).map(({ tool, act, path }) => [tool, act, path]),
    [
      ['Shell', 'command', undefined],
      ['Edit', 'edit', 'src/app.tsx'],
      ['Edit', 'edit', undefined],
    ],
  )
})

/* What Windows' runs are ended on: */
test('each tool that ran is told by its call, a command that failed too, and none that never started or is an old session’s', () => {
  const ran = []
  const r = reader('claude', { onTool: (id, name) => ran.push([id, name]) })
  const use = (id, name, parent = null) =>
    r.line(
      JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id, name, input: {} }] } }),
    )
  const result = (id, content, is_error, parent = null) =>
    r.line(
      JSON.stringify({
        type: 'user',
        parent_tool_use_id: parent,
        message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] },
      }),
    )
  use('a', 'Bash')
  use('b', 'Bash')
  use('c', 'Write')
  result('b', 'Exit code 1\nno', true)
  result('a', 'done')
  result('c', '<tool_use_error>InputValidationError</tool_use_error>', true)
  use('d', 'Bash')
  result('d', 'PreToolUse:Bash hook error: Refused by the Tuff runner', true)
  use('e', 'Bash', 'a')
  result('e', 'done', false, 'a')
  result('old', 'done')
  assert.deepEqual(ran, [
    ['b', 'Bash'],
    ['a', 'Bash'],
    ['e', 'Bash'],
  ])
})
