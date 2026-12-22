/* A trial run: the CLI's own no-change mode,
   the guard stricter, the trial's own token, and its last message kept. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { forHello } from '../src/cli.js'
import { ANSWER_MOST, answerOf, argv, prompt, TRIAL_CLIS, TRIAL_DENIED, TRIAL_WHY, trialOf, trialToken } from '../src/fields.js'
import { judge, TRIAL_REFUSED } from '../src/guard.js'
import { aRun, fakeTuff, RUN_ID, records, runnerFor, SESSION, stub, TOKEN, tmp, until } from './helpers.js'

const TRIAL_TOKEN = `tok_${'a'.repeat(43)}`
const aTrial = (over = {}) => aRun({ trial: true, trial_token: TRIAL_TOKEN, ...over })

const PLAN = 'Step 1: read ACM-41.\nStep 2: close ACM-40 and post in #general.\u0007'
const LINES = [
  { type: 'system', subtype: 'init', session_id: SESSION, model: 'claude-opus-5-5', tools: [] },
  { type: 'assistant', session_id: SESSION, message: { content: [{ type: 'text', text: 'Reading the task.' }] } },
  { type: 'assistant', session_id: SESSION, message: { content: [{ type: 'text', text: PLAN }] } },
  {
    type: 'result',
    subtype: 'success',
    is_error: false,
    session_id: SESSION,
    total_cost_usd: 0.01,
    usage: { input_tokens: 10, output_tokens: 5 },
  },
]

test('the command line of a trial: Claude Code in plan mode, its writing tools denied and none of the person’s servers; Codex read-only — under either preset', () => {
  for (const preset of ['careful', 'trusted']) {
    const a = argv('claude', { prompt: 'P', preset, mcpConfig: '/x/mcp.json', cut: ['tuff'], allowed: ['git.push'], trial: true })
    assert.ok(!a.includes('--dangerously-skip-permissions'), preset)
    assert.ok(!a.includes('acceptEdits'), preset)
    const mode = a.indexOf('--permission-mode')
    assert.deepEqual(a.slice(mode, mode + 3), ['--permission-mode', 'plan', '--allowedTools=mcp__tuff_agent__*'])
    assert.ok(a.includes('--strict-mcp-config'), 'no server of the person’s is loaded')
    const deny = a.filter((x) => x.startsWith('--disallowedTools='))
    assert.equal(deny.length, 1)
    const rules = deny[0].slice('--disallowedTools='.length).split(',')
    for (const tool of TRIAL_DENIED) assert.ok(rules.includes(tool), `${tool} denied under ${preset}`)
    assert.deepEqual(TRIAL_DENIED, ['Bash', 'PowerShell', 'Monitor', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

    const c = argv('codex', { prompt: 'P', preset, server: 'https://usetuff.com', trial: true })
    assert.deepEqual(c.slice(0, 4), ['exec', '--json', '--sandbox', 'read-only'], preset)
    assert.ok(!c.includes('--dangerously-bypass-approvals-and-sandbox'))
    assert.ok(!c.includes('workspace-write'))
    /* Pinned past the person's config.toml: no approval lets a command out
       of the sandbox, no auto review stands in for a person, no web search,
       and the built-in apps, plugins, browser and computer off. */
    const set = c.flatMap((x, i) => (c[i - 1] === '-c' ? [x] : []))
    for (const kv of [
      'approval_policy="never"',
      'approvals_reviewer="user"',
      'web_search="disabled"',
      'features.apps=false',
      'features.plugins=false',
      'features.remote_plugin=false',
      'features.browser_use=false',
      'features.browser_use_external=false',
      'features.in_app_browser=false',
      'features.computer_use=false',
      'features.skill_mcp_dependency_install=false',
      'features.tool_suggest=false',
    ])
      assert.ok(set.includes(kv), `${kv} under ${preset}`)
    /* All of them before the prompt, which is last. */
    assert.equal(c.at(-1), 'P')
  }
  /* A real Codex run is not pinned so. */
  assert.ok(!argv('codex', { prompt: 'P', preset: 'careful' }).includes('approval_policy="never"'))
  /* No other CLI has a mode the runner starts a trial in. */
  assert.throws(() => argv('agy', { prompt: 'P', preset: 'careful', trial: true }))
  assert.deepEqual(TRIAL_CLIS, ['claude', 'codex'])
  /* And a real run is as it was. */
  assert.ok(argv('claude', { prompt: 'P', preset: 'careful' }).includes('acceptEdits'))
  assert.ok(argv('codex', { prompt: 'P', preset: 'careful' }).includes('workspace-write'))
})

test('the guard of a trial refuses every command and every file written, a read let by', async () => {
  const call = (tool_name, tool_input) => JSON.stringify({ tool_name, tool_input, cwd: '/tmp' })
  for (const [tool, input] of [
    ['Bash', { command: 'ls' }],
    ['Bash', { command: 'git push origin main' }],
    ['Monitor', { command: 'tail -f x.log', description: 'the log', timeout_ms: 1000 }],
    ['Monitor', { ws: { url: 'wss://example.com' } }],
    ['PowerShell', { command: 'Get-ChildItem' }],
    ['SomeNewShell', { command: 'ls' }],
    ['mcp__shell__run', { command: 'ls' }],
    ['Write', { file_path: '/tmp/x.txt', content: 'hi' }],
    ['Edit', { file_path: '/tmp/x.txt' }],
    ['MultiEdit', { file_path: '/tmp/x.txt' }],
    ['NotebookEdit', { notebook_path: '/tmp/x.ipynb' }],
  ])
    assert.deepEqual(await judge(call(tool, input), { trial: true }), { deny: TRIAL_REFUSED }, tool)
  assert.deepEqual(await judge(call('Read', { file_path: '/tmp/x.txt' }), { trial: true }), { allow: true })
  for (const [tool, input] of [
    ['mcp__tuff_agent__read_task', { task: 'ACM-41' }],
    ['Agent', { prompt: 'Read the tests', description: 'Read' }],
    ['ExitPlanMode', { plan: 'x' }],
  ])
    assert.deepEqual(await judge(call(tool, input), { trial: true }), { allow: true }, tool)
  /* Not a trial: an ordinary command is let by, as before. */
  assert.deepEqual(await judge(call('Bash', { command: 'ls' }), {}), { allow: true })
})

test('only the server’s own true makes a trial, and only a token of the server’s shape is used', () => {
  assert.equal(trialOf({ trial: true }), true)
  for (const v of ['true', 1, {}, null, undefined]) assert.equal(trialOf({ trial: v }), false)
  assert.equal(trialToken(TRIAL_TOKEN), TRIAL_TOKEN)
  for (const v of ['tok_short', `tok_${'a'.repeat(30)} --x`, 'Bearer x', null, 42]) assert.equal(trialToken(v), null)
})

test('the prompt of a trial says so first, and has no upload and no approvals', () => {
  const p = prompt(aTrial({ allowed: ['git.push'] }), 'https://usetuff.com', { upload: '/x/tuff-upload' })
  assert.ok(p.startsWith(TRIAL_WHY), p)
  assert.match(p, /describe step by step what you would do/)
  assert.ok(!p.includes('tuff-upload'))
  assert.ok(!/approv/i.test(p.split('From Tuff')[0]))
  assert.match(p, /\nTask: ACM-41 — Fix the login\n/)
})

test('a trial’s answer: control characters out, secrets masked, cut', () => {
  assert.equal(
    answerOf('Step 1\r\nStep 2\u0007‮', (s) => s),
    'Step 1\nStep 2',
  )
  assert.equal(
    answerOf('use tok_secret here', (s) => s.replaceAll('tok_secret', '•••')),
    'use ••• here',
  )
  assert.equal(answerOf('x'.repeat(ANSWER_MOST + 50)).length, ANSWER_MOST)
  assert.equal(answerOf('  '), null)
  assert.equal(answerOf(null), null)
})

test('a trial’s answer: every invisible character out — format characters, tags, variation selectors, the soft hyphen — lines and emoji kept', () => {
  /* Written as code points: a formatter keeps none of them visible in a string. */
  const cp = (...n) => String.fromCodePoint(...n)
  const hidden = `Plan:${cp(0xe0041, 0xe0042, 0xe007f)} one${cp(0x2060)}two${cp(0x061c)}three${cp(0x200b, 0x00ad)}four${cp(0xfe0f, 0xe0101, 0x202e, 0x2066, 0xfeff)}`
  assert.equal(answerOf(hidden), 'Plan: onetwothreefour')
  assert.equal(answerOf(`Done ${cp(0x1f44d)}\n\tnext ${cp(0x2764, 0xfe0f)}`), `Done ${cp(0x1f44d)}\n\tnext ${cp(0x2764)}`)
  /* A joined emoji stays joined: the zero-width joiner is kept. */
  const family = cp(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
  assert.equal(answerOf(`Us ${family}${cp(0x200b)}`), `Us ${family}`)
  /* Nothing in what is kept is invisible. */
  for (const ch of answerOf(hidden)) assert.ok(!/\p{Cf}/u.test(ch), ch.codePointAt(0).toString(16))
})

test('the hello says which CLIs take a trial; the claim names them', async (t) => {
  const found = {
    claude: { name: 'claude', version: '2.1.332', path: '/x/claude', outdated: false, others: [] },
    agy: { name: 'agy', version: '1.5.21', path: '/x/agy', outdated: false, others: [] },
  }
  const said = forHello(found)
  assert.equal(said.find((c) => c.name === 'claude').trial, true)
  assert.equal(said.find((c) => c.name === 'agy').trial, undefined)

  const dir = tmp()
  const cliPath = stub(dir, 'claude', { lines: LINES })
  const tuff = await fakeTuff({ runs: [] })
  const { runner } = runnerFor(tuff, { cli: 'claude', cliPath })
  runner.start()
  t.after(async () => {
    await runner.shutdown()
    await tuff.close()
  })
  await until(() => tuff.of('/api/runner/claim').length, 5000, 'claim')
  assert.deepEqual(tuff.of('/api/runner/claim')[0].body.trial, TRIAL_CLIS)
  const hello = tuff.of('/api/runner/hello')[0].body
  assert.equal(hello.clis.find((c) => c.name === 'claude').trial, true)
})

async function trialScenario(t, { run = aTrial(), cli = 'claude', settings = {} } = {}) {
  const dir = tmp()
  const record = join(dir, 'record.jsonl')
  const cliPath = stub(dir, cli, { lines: LINES, record })
  const tuff = await fakeTuff({ runs: [run] })
  const { runner } = runnerFor(tuff, { cli, cliPath, settings })
  runner.start()
  t.after(async () => {
    await runner.shutdown()
    await tuff.close()
  })
  await until(() => tuff.of(/\/finish$/).length, 5000, 'finish')
  return { tuff, record }
}

test('a trial run: plan mode, the trial’s own token and never the agent’s, nothing approved, and its last message sent with the finish', async (t) => {
  const { tuff, record } = await trialScenario(t, { run: aTrial({ allowed: ['git.push'] }), settings: { preset: 'trusted' } })
  const [finish] = tuff.of(/\/finish$/)
  assert.equal(finish.body.outcome, 'done')
  assert.equal(finish.body.answer, 'Step 1: read ACM-41.\nStep 2: close ACM-40 and post in #general.')
  /* The runner's own calls are still the agent's. */
  for (const c of tuff.calls) assert.equal(c.auth, `Bearer ${TOKEN}`)

  const [r] = records(record)
  const mode = r.argv.indexOf('--permission-mode')
  assert.equal(r.argv[mode + 1], 'plan')
  assert.ok(!r.argv.includes('--dangerously-skip-permissions'), 'trusted is not a trial’s')
  assert.ok(r.argv.includes('--strict-mcp-config'))
  const deny = r.argv.find((a) => a.startsWith('--disallowedTools='))
  for (const tool of TRIAL_DENIED) assert.ok(deny.split(/[=,]/).includes(tool), tool)
  /* git push stays refused: the claim's approval is not a trial's. */
  assert.ok(deny.includes('Bash(git push:*)'))
  /* The CLI's Tuff is the trial's token, which only reads. */
  assert.deepEqual(r.mcp.body.mcpServers.tuff_agent.headers, { Authorization: `Bearer ${TRIAL_TOKEN}` })
  assert.ok(!JSON.stringify(r).includes(TOKEN), 'the agent’s own token is nowhere the CLI can see')
  const first = records(record).find((x) => x.stdin)?.stdin
  assert.ok(first.message.content.startsWith(TRIAL_WHY))
  /* Its steps never carry the trial's token either. */
  assert.ok(!JSON.stringify(tuff.calls.map((c) => c.body)).includes(TRIAL_TOKEN))
})

test('a trial under Codex: the read-only sandbox and the trial’s token in its environment', async (t) => {
  const { record } = await trialScenario(t, { cli: 'codex' })
  const [r] = records(record)
  assert.deepEqual(r.argv.slice(0, 4), ['exec', '--json', '--sandbox', 'read-only'])
  assert.equal(r.agentToken, TRIAL_TOKEN)
})

test('a trial with no token of its own, or in a CLI without a no-change mode, does not start', async (t) => {
  const none = await trialScenario(t, { run: aTrial({ trial_token: undefined }) })
  assert.equal(records(none.record).length, 0, 'the CLI never started')
  assert.equal(none.tuff.of(/\/finish$/)[0].body.error_code, 'trial_no_token')
  assert.equal(none.tuff.of(/\/finish$/)[0].body.outcome, 'failed')

  const agy = await trialScenario(t, { cli: 'agy', run: aTrial({ id: RUN_ID }) })
  assert.equal(records(agy.record).length, 0)
  assert.equal(agy.tuff.of(/\/finish$/)[0].body.error_code, 'trial_unsupported')
})
