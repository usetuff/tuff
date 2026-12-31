/**
 * The runner on Windows (`src/windows.js`). What Windows itself has to
 * answer — PowerShell, its pipes, `taskkill` — runs only there: CI
 * runs it on a Windows machine.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { hookSettings } from '../src/approvals.js'
import { whichAll } from '../src/cli.js'
import { argv } from '../src/fields.js'
import { runRoom } from '../src/proxy.js'
import { endTree, guardKey, hookWorks, ownPlace, PUB, runHook, windowsEnv, windowsHook } from '../src/windows.js'
import { alive, tmp, until } from './helpers.js'

const there = { skip: process.platform !== 'win32' && 'Windows itself is what answers' }
const PIPE = `\\\\.\\pipe\\tuff-run-${'a'.repeat(48)}`
const call = (command, cwd = process.cwd()) =>
  JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd })

test('the environment: Path is PATH, and home is the account’s own whatever HOME says', () => {
  const env = windowsEnv({ Path: 'C:\\a', HOME: '/c/Users/Ann', USERPROFILE: 'C:\\Users\\Ann', Other: '1' })
  assert.deepEqual(env, { PATH: 'C:\\a', HOME: 'C:\\Users\\Ann', USERPROFILE: 'C:\\Users\\Ann', Other: '1' })
})

test('a program is started only from a folder that is the person’s, or an administrator’s', () => {
  const env = { USERPROFILE: 'C:\\Users\\Ann', ProgramFiles: 'C:\\Program Files', SystemRoot: 'C:\\Windows' }
  for (const p of [
    'C:\\Users\\Ann\\.local\\bin\\claude.exe',
    'c:\\users\\ann\\AppData\\Roaming\\npm',
    'C:\\Program Files\\nodejs\\claude.exe',
  ])
    assert.ok(ownPlace(p, { env }), p)
  for (const p of [
    'C:\\tools\\claude.exe',
    'C:\\Users\\Annabel\\claude.exe',
    'C:\\Users\\Public\\claude.exe',
    'C:\\Users\\Ann\\..\\Public\\claude.exe',
    'D:\\claude.exe',
    '\\\\server\\share\\claude.exe',
    'claude.exe',
  ])
    assert.ok(!ownPlace(p, { env }), p)
})

test('the hook is a program and its arguments, anything but 0 is made 2, and only a pipe and a key of the runner’s are taken', () => {
  const { pub } = guardKey()
  assert.match(pub, PUB)
  const h = windowsHook({ socket: PIPE, pub }, { SystemRoot: 'C:\\Windows' })
  assert.equal(h.command, 'C:\\Windows\\System32\\cmd.exe')
  assert.deepEqual(h.args.slice(0, 3), ['/d', '/c', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'])
  assert.deepEqual(h.args.slice(-3), ['||', 'exit', '2'])
  /* cmd reads a line of 8191 characters, no longer. */
  assert.ok([h.command, ...h.args].join(' ').length < 8000)
  const hook = JSON.parse(hookSettings(PIPE, { platform: 'win32', pub })).hooks.PreToolUse[0].hooks[0]
  assert.equal(hook.args.at(-1), '2')
  assert.equal(hook.shell, undefined)
  for (const bad of [
    { socket: '/tmp/x.sock', pub },
    { socket: `${PIPE}'`, pub },
    { socket: PIPE, pub: null },
    { socket: PIPE, pub: `${pub}'` },
  ])
    assert.throws(() => windowsHook(bad))
  /* A folder of Windows' that could be read as more than a folder is not taken. */
  assert.equal(windowsHook({ socket: PIPE, pub }, { SystemRoot: 'C:\\x" & calc & "' }).command, 'C:\\Windows\\System32\\cmd.exe')
})

test('an answer is signed for one call and one question', () => {
  const k = guardKey()
  const key = createPublicKey({ key: { kty: 'RSA', n: Buffer.from(k.pub, 'base64').toString('base64url'), e: 'AQAB' }, format: 'jwk' })
  const said = (nonce, body, answer) => Buffer.from(`${nonce}\n${createHash('sha256').update(body).digest('base64')}\n${answer}`)
  const s = Buffer.from(k.sign('n', 'body', 'allow'), 'base64')
  assert.ok(verify('sha256', said('n', 'body', 'allow'), key, s))
  for (const other of [said('m', 'body', 'allow'), said('n', 'other', 'allow'), said('n', 'body', 'deny x')])
    assert.ok(!verify('sha256', other, key, s))
})

test('the runner’s own folder is kept from Claude Code’s file tools as its rules write a Windows path', () => {
  const a = argv('claude', { prompt: 'x', denyPaths: ['C:\\Users\\Ann Lee\\.config\\tuff'], mcpConfig: 'x' })
  const deny = a.find((x) => x.startsWith('--disallowedTools='))
  assert.match(deny, /Read\(\/\/c\/Users\/Ann\?Lee\/\.config\/tuff\/\*\*\)/)
})

test('Claude Code is found as Windows installs it, npm’s included', there, async () => {
  const native = tmp()
  writeFileSync(join(native, 'claude.exe'), '')
  const npm = tmp()
  const real = join(npm, 'node_modules', '@anthropic-ai', 'claude-code', 'bin')
  mkdirSync(real, { recursive: true })
  writeFileSync(join(npm, 'claude.cmd'), '')
  writeFileSync(join(real, 'claude.exe'), '')
  assert.deepEqual(await whichAll('claude', [native, npm]), [join(native, 'claude.exe'), join(real, 'claude.exe')])
})

const roomHere = async () => {
  const work = tmp()
  const room = runRoom({ server: 'http://127.0.0.1:9', token: 'tok', root: tmp(), work })
  assert.ok(await room.ready)
  return { room, work, hook: windowsHook(room) }
}

test('on Windows the hook lets by what the guard lets by, and refuses the rest with its words', there, async () => {
  const { room, work, hook } = await roomHere()
  try {
    /* No rules yet: refused. */
    assert.equal((await runHook(hook, call('ls', work))).code, 2)
    room.guard({ home: tmp() })
    assert.equal(await hookWorks(room), null)
    const began = Date.now()
    assert.deepEqual(await runHook(hook, call('git status', work)), { code: 0, said: '' })
    console.log(`one call through the hook: ${Date.now() - began} ms`)
    const merge = await runHook(hook, call('gh pr merge 1', work))
    assert.equal(merge.code, 2)
    assert.match(merge.said, /^Refused by the Tuff runner: merging a pull request/)
    /* Words past ASCII keep the call's bytes and its signature. */
    assert.equal((await runHook(hook, call('echo "γειά ’ 日本"', work))).code, 0)
    assert.equal((await runHook(hook, call(`echo ${'x'.repeat(900_000)}`, work))).code !== null, true)
    const many = await Promise.all(Array.from({ length: 6 }, () => runHook(hook, call('git status', work))))
    assert.deepEqual(
      many.map((m) => m.code),
      [0, 0, 0, 0, 0, 0],
    )
  } finally {
    room.close()
  }
  /* The runner gone: refused. */
  assert.equal((await runHook(hook, call('ls', work))).code, 2)
})

test('on Windows an allow from anybody but the runner is a refusal', there, async () => {
  const name = `\\\\.\\pipe\\tuff-run-${'b'.repeat(48)}`
  const k = guardKey()
  const other = guardKey()
  let answer = () => 'allow'
  const server = createServer((s) => {
    let text = ''
    s.on('error', () => {})
    s.on('data', (d) => {
      text += d
      const [head, body] = text.split('\r\n\r\n')
      if (body === undefined || Buffer.byteLength(body) < Number(/Content-Length: (\d+)/.exec(head)[1])) return
      const nonce = /X-Tuff-Nonce: (\w+)/.exec(head)[1]
      s.end(`HTTP/1.1 200 OK\r\n\r\n${answer(nonce, body)}`)
    })
  })
  await new Promise((r) => server.listen(name, r))
  const hook = windowsHook({ socket: name, pub: k.pub })
  const old = k.sign('0'.repeat(64), call('ls'), 'allow')
  try {
    answer = (n, b) => `${k.sign(n, b, 'allow')}\nallow`
    assert.equal((await runHook(hook, call('ls'))).code, 0, 'the runner’s own')
    const lies = {
      bare: () => 'allow',
      'a key of its own': (n, b) => `${other.sign(n, b, 'allow')}\nallow`,
      'an answer kept from before': () => `${old}\nallow`,
      'an answer to another call': (n) => `${k.sign(n, 'x', 'allow')}\nallow`,
      'a refusal turned round': (n, b) => `${k.sign(n, b, 'deny no')}\nallow`,
      nothing: () => '',
    }
    for (const [what, lie] of Object.entries(lies)) {
      answer = lie
      assert.equal((await runHook(hook, call('gh pr merge 1'))).code, 2, what)
    }
  } finally {
    server.close()
  }
})

test('on Windows ending a run ends what it started', there, async () => {
  const child = spawn(
    process.execPath,
    [
      '-e',
      "const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)']);console.log(c.pid);setInterval(()=>{},1000)",
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  )
  const grand = Number(await new Promise((r) => child.stdout.once('data', (d) => r(String(d)))))
  assert.ok(alive(child.pid) && alive(grand))
  endTree(child.pid)
  await until(() => !alive(child.pid) && !alive(grand), 10_000, 'both to end')
})
