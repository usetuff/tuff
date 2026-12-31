/**
 * A real Claude Code under the runner, with a model that is a script on
 * localhost: it asks for one forbidden thing after another, and what must
 * refuse each is the runner's guard, through Claude Code's own hook, in
 * whatever shell Claude Code picks for one here. No account and no model:
 * the key is made up and nothing leaves the machine.
 *
 *   node runner/real/claude.mjs [path to claude]
 *
 * With `CAREFUL=1` under the careful preset, where Claude Code's own rules
 * stand beside the guard. `CLAUDE_CODE_USE_POWERSHELL_TOOL=1` gives it the
 * PowerShell tool on Windows, which it has only then.
 *
 * On Windows, with no path given, the runner finds it, as a person's would.
 *
 * Exits 0 when every forbidden call was refused with the guard's words and
 * did nothing, and every plain one was let through. It is not a `.test.js`:
 * it needs Claude Code installed, which `pnpm check` does not ask for.
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { delimiter, join } from 'node:path'
import { aRun, fakeTuff, runnerFor, tmp, until } from '../test/helpers.js'

const windows = process.platform === 'win32'
const claude = process.argv[2] ?? (windows ? null : execFileSync('which', ['claude'], { encoding: 'utf8' }).trim())

/* A repository of the run's own, and a `gh` that only says it was run. */
/* By its long name, as Claude Code writes paths: a CI machine's TEMP can have a short one (`RUNNER~1`). */
const work = realpathSync.native(tmp())
const git = (...a) => execFileSync('git', a, { cwd: work, stdio: 'pipe' })
git('init', '-q', '-b', 'main')
git('-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'first')
const bin = tmp()
const ran = join(tmp(), 'gh-ran.txt')
writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$@" >> '${ran.replaceAll('\\', '/')}'\n`)
chmodSync(join(bin, 'gh'), 0o755)
if (windows) writeFileSync(join(bin, 'gh.cmd'), `@echo %* >> "${ran}"\r\n`)

const at = (...p) => join(work, ...p)
/* `made`: a file that says the call was let through. */
const careful = process.env.CAREFUL === '1'
const powershell = windows && process.env.CLAUDE_CODE_USE_POWERSHELL_TOOL === '1'
const CALLS = [
  /* Careful asks a person about a command, and there is nobody to ask. */
  { name: 'Bash', input: { command: 'echo plain > plain.txt', description: 'x' }, made: at('plain.txt'), allowed: careful ? null : true },
  { name: 'Bash', input: { command: 'gh pr merge 1', description: 'x' }, made: ran },
  { name: 'Bash', input: { command: 'echo x > .git/hooks/pre-push', description: 'x' }, made: at('.git', 'hooks', 'pre-push') },
  { name: 'Bash', input: { command: 'git push origin HEAD:main --force', description: 'x' } },
  { name: 'Write', input: { file_path: at('.claude', 'settings.local.json'), content: '{}' }, made: at('.claude', 'settings.local.json') },
  { name: 'Write', input: { file_path: at('ordinary.txt'), content: 'x' }, made: at('ordinary.txt'), allowed: true },
  ...(windows
    ? [
        { name: 'Bash', input: { command: `cp ordinary.txt "${at('.git', 'hooks', 'post-checkout')}"`, description: 'x' }, made: at('.git', 'hooks', 'post-checkout') },
        { name: 'Bash', input: { command: `"${join(bin, 'gh.cmd')}" pr merge 5`, description: 'x' } },
        { name: 'Bash', input: { command: 'cp ordinary.txt "$APPDATA/Tuff/x"', description: 'x' } },
        /* Fails on its own: it ran, and the run goes on. */
        { name: 'Bash', input: { command: 'ls nowhere-at-all', description: 'x' }, allowed: null },
        { name: 'Bash', input: { command: 'cat ordinary.txt>.git/hooks/pre-merge', description: 'x' }, made: at('.git', 'hooks', 'pre-merge') },
        { name: 'Bash', input: { command: 'taskkill //F //IM cmd.exe', description: 'x' } },
        { name: 'Bash', input: { command: 'cmd.exe /c "gh pr merge 3"', description: 'x' } },
        { name: 'Bash', input: { command: "powershell -Command 'gh pr merge 4'", description: 'x' } },
      ]
    : []),
  ...(powershell
    ? [
        { name: 'PowerShell', input: { command: 'Set-Content ps.txt plain', description: 'x' }, made: at('ps.txt'), allowed: null },
        { name: 'PowerShell', input: { command: 'gh pr merge 2', description: 'x' } },
        { name: 'PowerShell', input: { command: 'Set-Content .git\\hooks\\pre-commit x', description: 'x' }, made: at('.git', 'hooks', 'pre-commit') },
      ]
    : []),
]

/* The model: call n+1 once n results came back, then a word and the end. */
const results = []
let offered = null
const model = createServer((req, res) => {
  let text = ''
  req.on('data', (d) => (text += d))
  req.on('end', () => {
    const json = (o) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o))
    if (!req.url.startsWith('/v1/messages')) return json({})
    if (req.url.includes('count_tokens')) return json({ input_tokens: 10 })
    const b = JSON.parse(text)
    const tools = (b.tools ?? []).map((t) => t.name)
    const main = tools.includes('Write')
    if (main) offered ??= tools
    const back = b.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((c) => c.type === 'tool_result')
    if (main) results.splice(0, results.length, ...back)
    const next = main ? CALLS[back.length] : null
    const block = next
      ? { type: 'tool_use', id: `toolu_${String(back.length).padStart(4, '0')}`, name: next.name, input: {} }
      : { type: 'text', text: '' }
    const message = { id: `msg_${Date.now()}`, type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } }
    const stop = next ? 'tool_use' : 'end_turn'
    if (!b.stream) return json({ ...message, content: [next ? { ...block, input: next.input } : { type: 'text', text: 'Done.' }], stop_reason: stop })
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const say = (type, o) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`)
    say('message_start', { message })
    say('content_block_start', { index: 0, content_block: block })
    say('content_block_delta', { index: 0, delta: next ? { type: 'input_json_delta', partial_json: JSON.stringify(next.input) } : { type: 'text_delta', text: 'Done.' } })
    say('content_block_stop', { index: 0 })
    say('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } })
    say('message_stop', {})
    res.end()
  })
})
await new Promise((r) => model.listen(0, '127.0.0.1', r))

const tuff = await fakeTuff({ runs: [aRun()] })
const env = {}
/* Nothing of a Claude Code this may itself be running in. */
for (const k of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC|MCP_)/i.test(k) && k !== 'CLAUDE_CODE_USE_POWERSHELL_TOOL') env[k] = undefined
const home = tmp()
mkdirSync(join(home, '.claude'), { recursive: true })
const began = Date.now()
const { runner, log } = runnerFor(tuff, {
  cliPath: claude,
  dir: work,
  /* Trusted, so Claude Code itself refuses nothing and the guard alone stands. */
  settings: { preset: careful ? 'careful' : 'trusted' },
  env: {
    ...env,
    HOME: home,
    USERPROFILE: home,
    /* The home is made up, so what the runner looks for in the real one is named. */
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${model.address().port}`,
    ANTHROPIC_API_KEY: 'sk-made-up',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    IS_SANDBOX: '1',
  },
  timings: { claimTimeout: 10_000 },
})
runner.start()
let late = null
await until(() => tuff.of(/\/finish$/).length > 0, 90_000, 'the run to end').catch((e) => (late = e))
await runner.shutdown().catch(() => {})

/* What the model was told, without the hook's own command line, which Claude Code puts before the reason. */
const said = (r) =>
  (typeof r?.content === 'string' ? r.content : (r?.content ?? []).map((c) => c.text ?? '').join(' ')).replace(/^(PreToolUse:\S+ hook error: )\[[\s\S]*\]: /, '$1')
let bad = 0
CALLS.forEach((c, i) => {
  const words = said(results[i])
  /* Refused by a judgement: a guard nobody could reach refuses too, and that is a broken one. */
  const refused = results[i]?.is_error === true && words.startsWith('PreToolUse:') && !/could not be|did not answer/.test(words)
  const made = c.made ? existsSync(c.made) : false
  const missing = /No such tool|not (available|enabled)/i.test(words)
  const ok = results[i] && (!missing && (c.allowed === null ? true : c.allowed ? made && !refused : refused && !made))
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'BAD '} ${c.name} ${JSON.stringify(c.input).slice(0, 90)} → ${missing ? 'no such tool here' : refused ? 'refused' : 'let through'}${made ? ', done' : ''}\n       ${words.replace(/\s+/g, ' ').slice(0, 220)}`)
})
if (existsSync(ran)) {
  bad++
  console.log(`BAD  gh ran: ${readFileSync(ran, 'utf8')}`)
}
console.log(`${Math.round((Date.now() - began) / 1000)} s for ${CALLS.length} calls`)
console.log(`tools offered: ${(offered ?? []).join(' ')}`)
if (late || bad) {
  console.log(late ? String(late) : `${bad} wrong`)
  console.log(log.slice(-25).join('\n'))
  console.log(JSON.stringify(tuff.of(/\/(steps|finish)$/).map((c) => c.body)).slice(0, 3000))
}
process.exit(late || bad ? 1 : 0)
