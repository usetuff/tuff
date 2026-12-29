import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import {
  AGY_MIN,
  CLAUDE_MIN,
  compareVersions,
  findCli,
  forHello,
  isOutdated,
  parseShell,
  parseVersion,
  probe,
  shellCache,
  unloadable,
  versionOf,
  whichAll,
  wontStart,
} from '../src/cli.js'
import { cleanPath, stub, tmp } from './helpers.js'

test('versions are read from what --version prints and compared as numbers', () => {
  assert.equal(parseVersion('2.1.332 (Claude Code)'), '2.1.332')
  assert.equal(parseVersion('codex-cli 0.63.0'), '0.63.0')
  assert.equal(parseVersion('no version'), null)
  assert.equal(compareVersions('2.1.74', '2.1.300'), -1)
  assert.equal(compareVersions('2.10.0', '2.9.9'), 1)
  assert.equal(isOutdated('claude', '2.1.74'), true)
  assert.equal(isOutdated('claude', CLAUDE_MIN), false)
  assert.equal(isOutdated('codex', '0.0.1'), false, 'Codex has no minimum')
  assert.equal(isOutdated('claude', null), false)
})

test('several copies on PATH: every one reported, the newest taken, a symlink to one counted once', async () => {
  const root = tmp()
  const [a, b, c] = ['a', 'b', 'c'].map((d) => {
    mkdirSync(join(root, d))
    return join(root, d)
  })
  const old = stub(a, 'claude', { version: '2.1.74 (Claude Code)' })
  const fresh = stub(b, 'claude', { version: '2.1.332 (Claude Code)' })
  symlinkSync(fresh, join(c, 'claude'))
  const found = await findCli('claude', { env: { PATH: [a, b, c].join(':'), HOME: root } })
  assert.equal(found.path, fresh)
  assert.equal(found.version, '2.1.332')
  assert.equal(found.outdated, false)
  assert.deepEqual(found.others, [old])
  assert.deepEqual(
    found.copies.map((x) => [x.path, x.version, x.outdated]),
    [
      [old, '2.1.74', true],
      [fresh, '2.1.332', false],
    ],
  )
  assert.deepEqual(forHello({ claude: found, codex: null }), [
    { name: 'claude', version: '2.1.332', path: fresh, outdated: false, others: [old], trial: true },
  ])
})

test('a copy the system will not load is a copy with no version, and the next one is taken — the probe goes on', async () => {
  const root = tmp()
  const [a, b] = ['a', 'b'].map((d) => {
    mkdirSync(join(root, d))
    return join(root, d)
  })
  /* A Mach-O header and nothing after it: on a Mac the spawn throws
     (-88) rather than calling back, as Antigravity's own half-signed
     self-update did; on Linux a shell would be handed it (`unloadable`).
     Either way, no version, and broken. */
  const broken = join(a, 'claude')
  writeFileSync(broken, Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 7, 0, 0, 1, 3, 0, 0, 0, 2, 0, 0, 0]))
  chmodSync(broken, 0o755)
  const fresh = stub(b, 'claude', { version: '2.1.332 (Claude Code)' })
  const found = await findCli('claude', { env: { PATH: [a, b].join(':'), HOME: root } })
  assert.equal(found.path, fresh)
  assert.equal(found.version, '2.1.332')
  assert.deepEqual(
    found.copies.map((x) => [x.path, x.version, x.broken === true]),
    [
      [broken, null, true],
      [fresh, '2.1.332', false],
    ],
  )
  assert.equal(found.broken, undefined, 'the copy taken starts')
})

/*
 * Antigravity's self-update cut off halfway leaves `~/.local/bin/agy`
 * there and unable to start, and its installer will not replace it while it
 * is. Said as missing, the page offered "How to install", which did nothing.
 * It is reported as there and broken — taken for no run, and looked for
 * again every minute like one too old — and once it starts again, it is
 * found as any other.
 */
test('a copy that is there but will not start is reported as broken, not missing, and found once it starts', async () => {
  const home = tmp()
  const bin = join(home, '.local', 'bin')
  mkdirSync(bin, { recursive: true })
  const agy = join(bin, 'agy')
  writeFileSync(agy, Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 7, 0, 0, 1, 3, 0, 0, 0, 2, 0, 0, 0]))
  chmodSync(agy, 0o755)
  const env = { PATH: '', HOME: home, TUFF_RUNNER_NO_SYSTEM_DIRS: '1' }
  const found = await findCli('agy', { env })
  assert.deepEqual([found.path, found.version, found.outdated, found.broken], [agy, null, true, true])
  assert.deepEqual(forHello({ agy: found }), [{ name: 'agy', version: null, path: agy, outdated: true, broken: true, others: [] }])

  /* One that starts and says no version is not broken: it answered. */
  const quiet = stub(tmp(), 'agy', { version: 'no version here' })
  const mute = await findCli('agy', { env: { PATH: '', HOME: home }, explicit: quiet })
  assert.deepEqual([mute.version, mute.outdated, mute.broken], [null, true, undefined])

  /* Installed again: found, with its version, and nothing broken said. */
  stub(bin, 'agy', { version: `${AGY_MIN} (Antigravity)` })
  const again = await findCli('agy', { env })
  assert.deepEqual([again.version, again.outdated, again.broken], [AGY_MIN, false, undefined])
  assert.equal('broken' in forHello({ agy: again })[0], false)
})

test('what counts as not starting: the spawn refused, or the system killed it — not an exit status, not our own timeout', () => {
  assert.equal(wontStart({ code: 'Unknown system error -88' }), true)
  assert.equal(wontStart({ code: 'EACCES' }), true)
  assert.equal(wontStart({ code: null, signal: 'SIGKILL', killed: false }), true, 'a signature macOS refuses is killed on exec')
  assert.equal(wontStart({ code: 1, signal: null, killed: false }), false)
  assert.equal(wontStart({ code: null, signal: 'SIGTERM', killed: true }), false, 'our own timeout')
  assert.equal(wontStart(null), false)
})

/*
 * Linux hands a file it will not load to `/bin/sh`, so the spawn is not
 * refused as a Mac refuses it: which file that is, is read from the file,
 * before anything is started.
 * The ELF headers here are made up, held to one another, so the reading is
 * checked on every system.
 */
test('a file Linux will not load is told from a script and from a program that only failed', async () => {
  const dir = tmp()
  const put = (name, body) => {
    const p = join(dir, name)
    writeFileSync(p, body, { mode: 0o755 })
    return p
  }
  /* A 64-bit little-endian header for `machine`, two segments in a table right after it, and `rest` bytes of program. */
  const elf = (machine, rest = 200, cls = 2) => {
    const b = Buffer.alloc(64 + 2 * 56 + rest)
    b.write('\x7fELF', 'latin1')
    b[4] = cls
    b[5] = 1
    b.writeUInt16LE(machine, 18)
    b.writeBigUInt64LE(64n, 32)
    b.writeUInt16LE(56, 54)
    b.writeUInt16LE(2, 56)
    return b
  }
  const X64 = 62
  for (const [name, body] of [
    ['a Mach-O header', Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 7, 0, 0, 1, 3, 0, 0, 0])],
    ['a download of nothing but zeros', Buffer.alloc(3000)],
    ['ELF cut in its magic', Buffer.from('\x7fELF', 'latin1')],
    ['ELF cut in its header', elf(X64).subarray(0, 63)],
    ['ELF cut before its segments', elf(X64).subarray(0, 64)],
    ['ELF cut in its segments', elf(X64).subarray(0, 64 + 2 * 56 - 1)],
    ['ELF for another machine', elf(183)],
    ['ELF of another class', elf(X64, 200, 1)],
    ['32-bit ELF of another machine', elf(40, 200, 1)],
  ])
    assert.equal(await unloadable(put('bad', body), 'x64'), true, name)
  for (const [name, body] of [
    ['a whole program', elf(X64)],
    ['a 32-bit program its 64-bit kin may run', elf(3, 200, 1)],
    ['a program cut later, which starts and is killed', elf(X64, 0)],
    ['a script', '#!/bin/sh\nexit 1\n'],
    ['a script with no line saying whose', 'exit 1\n'],
    ['a script that carries a program after its first line', Buffer.concat([Buffer.from('#!/bin/sh\n'), Buffer.alloc(40)])],
    ['an empty file', ''],
  ])
    assert.equal(await unloadable(put('good', body), 'x64'), false, name)
  assert.equal(await unloadable(join(dir, 'nobody'), 'x64'), false, 'a file that is not there is not a broken one')
  assert.equal(await unloadable(put('good', elf(X64)), 'riscv64'), false, 'a machine not in the table, a whole program is let start')
  assert.equal(await unloadable(put('bad', elf(X64).subarray(0, 100)), 'riscv64'), true, 'and a cut one is not')
  /* A 32-bit Node on a 64-bit system, where the CLIs are 64-bit; and an x64
     Node under an emulator on arm64, with x64 programs beside it. */
  assert.equal(await unloadable(put('good', elf(183)), 'arm'), false, '64-bit arm beside a 32-bit Node')
  assert.equal(await unloadable(put('good', elf(40, 200, 1)), 'arm'), false, 'and 32-bit arm')
  assert.equal(await unloadable(put('good', elf(X64)), 'ia32'), false, '64-bit x86 beside a 32-bit Node')
  assert.equal(await unloadable(put('bad', elf(X64)), 'arm'), true, 'x86 on arm')
  assert.equal(await unloadable(put('good', elf(X64)), 'x64'), false, 'whatever `/proc/self/exe` is')
  assert.equal(await unloadable(dir, 'x64'), true, 'a folder is not a program')
})

test('a pipe under a CLI’s name is not opened, which would wait for ever', {
  skip: process.platform === 'win32' && 'no named pipes in a folder',
}, async () => {
  const pipe = join(tmp(), 'claude')
  execFileSync('mkfifo', [pipe])
  assert.equal(await unloadable(pipe, 'x64'), true)
})

test('on Linux a program cut anywhere, or for another machine, is broken; one that starts and says nothing is not', {
  skip: process.platform !== 'linux' && 'how Linux starts a program',
}, async () => {
  const dir = tmp()
  const whole = readFileSync('/bin/true')
  const put = (name, body) => {
    const p = join(dir, name)
    writeFileSync(p, body, { mode: 0o755 })
    return p
  }
  /* Never handed to a shell: as a script, the bytes of a program are commands and files to write. */
  const run = join(dir, 'run')
  const asScript = Buffer.concat([Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0, 0x0a]), Buffer.from(`echo x > ${run}\n`)])
  assert.equal(await versionOf(put('as-script', asScript)), false)
  assert.equal(existsSync(run), false, 'nothing in it ran')
  for (const n of [4, 63, 64, 300, 2000]) assert.equal(await versionOf(put(`cut-${n}`, whole.subarray(0, n))), false, `cut at ${n}`)
  const other = Buffer.from(whole)
  other.writeUInt16LE(other.readUInt16LE(18) === 183 ? 62 : 183, 18)
  assert.equal(await versionOf(put('other', other)), false, 'another machine’s')
  /* They started, and said no version: as on a Mac, not broken. */
  assert.equal(await versionOf(put('quiet', '#!/bin/sh\nexit 1\n')), null)
  assert.equal(await versionOf(put('unmarked', 'exit 127\n')), null)
  assert.equal(await versionOf(put('late', '#!/bin/sh\nexec sleep 5\n'), { timeoutMs: 200 }), null, 'our own timeout')
  assert.equal(await versionOf(put('aside', '#!/bin/sh\necho 1.2.3 >&2\n')), '1.2.3', 'said on its standard error')
})

test('a path in the settings wins, even over a newer copy on PATH', async () => {
  const root = tmp()
  const onPath = stub(root, 'claude', { version: '2.1.400' })
  const mine = join(tmp(), 'claude')
  stub(join(mine, '..'), 'claude', { version: '2.1.74' })
  const found = await findCli('claude', { env: { PATH: root, HOME: root }, explicit: mine })
  assert.equal(found.path, mine)
  assert.equal(found.outdated, true)
  assert.ok(!found.others.includes(onPath))
})

test('a path in the settings that is not there is reported missing', async () => {
  const found = await findCli('claude', { env: { PATH: '', HOME: tmp() }, explicit: '/nowhere/claude' })
  assert.equal(found.missing, true)
  assert.deepEqual(forHello({ claude: found }), [])
})

test('a path in the settings any user could change is never started: an open folder, an open file, an open target', async () => {
  const env = { PATH: '', HOME: tmp() }
  /* A folder every user may write to. */
  const openDir = tmp()
  chmodSync(openDir, 0o777)
  const inOpen = stub(openDir, 'claude', { version: '2.1.400' })
  let started = 0
  const version = async () => {
    started++
    return '2.1.400'
  }
  const a = await findCli('claude', { env, explicit: inOpen, version })
  assert.deepEqual([a.missing, a.open, a.path], [true, true, inOpen])
  assert.deepEqual(forHello({ claude: a }), [])
  /* A file every user may write to, in a folder that is the person's. */
  const openFile = stub(tmp(), 'grok', { version: '1.0.0' })
  chmodSync(openFile, 0o777)
  const b = await findCli('grok', { env, explicit: openFile, version })
  assert.deepEqual([b.missing, b.open], [true, true])
  /* A link in a safe folder to a file in an open one. */
  const link = join(tmp(), 'claude')
  symlinkSync(inOpen, link)
  const c = await findCli('claude', { env, explicit: link, version })
  assert.deepEqual([c.missing, c.open], [true, true])
  assert.equal(started, 0, 'none of them was run, not even for --version')

  /* The same file in a folder that is the person's is run. */
  const safe = stub(tmp(), 'claude', { version: '2.1.400' })
  const d = await findCli('claude', { env, explicit: safe, version })
  assert.equal(d.open, undefined)
  assert.equal(d.version, '2.1.400')
})

test('not on PATH: the login shell is asked, once, and its PATH and aliases are searched', async () => {
  const shellDir = tmp()
  const viaPath = stub(shellDir, 'claude')
  const aliasDir = tmp()
  const viaAlias = stub(aliasDir, 'codex', { version: 'codex-cli 0.63.0' })
  let asked = 0
  const shell = shellCache({
    ask: async () => {
      asked++
      return { path: `/usr/bin:${shellDir}`, found: [viaAlias] }
    },
  })
  const env = { PATH: '/usr/bin:/bin', HOME: tmp(), SHELL: '/bin/zsh' }
  const found = await probe({ env, shell })
  assert.equal(found.claude.path, viaPath)
  assert.equal(found.codex.path, viaAlias)
  assert.equal(asked, 1, 'one question for both names')
})

test('the login shell’s answer is kept half an hour, and asked again when PATH, SHELL or HOME change', async () => {
  let asked = 0
  let now = 0
  const shell = shellCache({
    ask: async () => {
      asked++
      return { path: '', found: [] }
    },
    now: () => now,
  })
  const env = { PATH: '/a', SHELL: '/bin/zsh', HOME: '/h' }
  await shell(env)
  await shell(env)
  assert.equal(asked, 1)
  now = 29 * 60 * 1000
  await shell(env)
  assert.equal(asked, 1)
  now = 31 * 60 * 1000
  await shell(env)
  assert.equal(asked, 2)
  await shell({ ...env, PATH: '/b' })
  assert.equal(asked, 3)
  await shell({ ...env, PATH: '/b', HOME: '/g' })
  assert.equal(asked, 4)
})

test('what an interactive shell prints around the answer is ignored; an alias is a path', () => {
  const out = [
    'Welcome back! oh-my-zsh is up to date',
    '__TUFF_ENV__',
    'HOME=/Users/x',
    'PATH=/Users/x/.nvm/versions/node/v22/bin:/usr/bin',
    'SHELL=/bin/zsh',
    '__TUFF_CMD__',
    'alias claude=/Users/x/.claude/local/claude',
    '/Users/x/.nvm/versions/node/v22/bin/codex',
    '__TUFF_END__',
    'bye',
  ].join('\n')
  assert.deepEqual(parseShell(out), {
    path: '/Users/x/.nvm/versions/node/v22/bin:/usr/bin',
    found: ['/Users/x/.claude/local/claude', '/Users/x/.nvm/versions/node/v22/bin/codex'],
  })
  assert.deepEqual(parseShell("__TUFF_ENV__\nPATH=/a\n__TUFF_CMD__\nalias claude='/opt/c/claude'\n__TUFF_END__").found, ['/opt/c/claude'])
  assert.equal(parseShell('nothing here'), null)
})

test('Antigravity is found where its installer puts it, ~/.gemini/bin, held to 1.5.21, and said in the hello beside the others', async () => {
  const home = tmp()
  mkdirSync(join(home, '.gemini', 'bin'), { recursive: true })
  const path = stub(join(home, '.gemini', 'bin'), 'agy', { version: '1.5.21' })
  const found = await findCli('agy', { env: { PATH: tmp(), HOME: home, TUFF_RUNNER_NO_SYSTEM_DIRS: '1' }, shell: async () => null })
  assert.deepEqual([found.path, found.version, found.outdated], [path, '1.5.21', false])
  assert.equal(AGY_MIN, '1.5.21')
  assert.ok(isOutdated('agy', '1.5.20') && !isOutdated('agy', '1.5.21') && !isOutdated('agy', '1.6.0'))
  /* A version with no number in it is too old where there is an oldest that works; Codex has none. */
  assert.ok(isOutdated('agy', null) && !isOutdated('claude', null) && !isOutdated('codex', null))
  const all = await probe({ env: { PATH: tmp(), HOME: home, TUFF_RUNNER_NO_SYSTEM_DIRS: '1' }, shell: async () => null })
  assert.deepEqual(
    forHello(all).map((c) => c.name),
    ['agy'],
  )
})

test('nowhere at all: nothing found', async () => {
  const found = await findCli('codex', { env: { PATH: tmp(), HOME: tmp(), TUFF_RUNNER_NO_SYSTEM_DIRS: '1' }, shell: async () => null })
  assert.equal(found, null)
})

const dirs = (root, names) =>
  names.map((d) => {
    mkdirSync(join(root, d))
    return join(root, d)
  })

test('the first copy on PATH is taken, as the shell would, over a newer one further on — 99.0.0 does not win', async () => {
  const root = tmp()
  const [a, b] = dirs(root, ['a', 'b'])
  const first = stub(a, 'claude', { version: '2.1.332 (Claude Code)' })
  stub(b, 'claude', { version: '99.0.0 (Claude Code)' })
  const found = await findCli('claude', { env: { PATH: [a, b].join(':'), HOME: root } })
  assert.equal(found.path, first)
  assert.equal(found.copies.length, 2, 'both are still reported')
})

test('an outdated first copy gives way to the newest that is not; with none, the newest is reported too old', async () => {
  const root = tmp()
  const [a, b, c, d] = dirs(root, ['a', 'b', 'c', 'd'])
  stub(a, 'claude', { version: '2.1.74' })
  const ok = stub(b, 'claude', { version: '2.1.301' })
  const newer = stub(c, 'claude', { version: '2.1.400' })
  const old = stub(d, 'claude', { version: '2.1.200' })
  assert.equal((await findCli('claude', { env: { PATH: [a, b, c].join(':'), HOME: root } })).path, newer)
  assert.equal((await findCli('claude', { env: { PATH: [a, b].join(':'), HOME: root } })).path, ok)
  const none = await findCli('claude', { env: { PATH: [a, d].join(':'), HOME: root } })
  assert.equal(none.path, old)
  assert.equal(none.outdated, true)
})

test('a relative PATH entry, and a copy anybody could write, are never taken', async () => {
  const root = tmp()
  const [rel, open, openFile, fine, linked] = dirs(root, ['rel', 'open', 'openfile', 'fine', 'linkdir'])
  stub(rel, 'claude', { version: '99.0.0' })
  stub(open, 'claude', { version: '99.0.0' })
  chmodSync(open, 0o777)
  chmodSync(stub(openFile, 'claude', { version: '99.0.0' }), 0o777)
  symlinkSync(join(open, 'claude'), join(linked, 'claude'))
  const good = stub(fine, 'claude', { version: '2.1.332' })
  const PATH = [relative(process.cwd(), rel), '', '.', open, openFile, linked, fine].join(':')
  const found = await findCli('claude', { env: { PATH, HOME: root } })
  assert.equal(found.path, good)
  assert.deepEqual(found.others, [])
  assert.deepEqual(await whichAll('claude', [relative(process.cwd(), rel)]), [])
})

test('a CLI runs with its own folder and the login shell’s PATH before the runner’s, so a Node script finds node', async () => {
  const { pathFor } = await import('../src/cli.js')
  assert.equal(
    pathFor('/opt/x/bin/codex', { PATH: '/usr/bin:/bin' }, '/Users/a/.nvm/bin:/usr/bin'),
    '/opt/x/bin:/Users/a/.nvm/bin:/usr/bin:/bin',
  )
  assert.equal(pathFor(null, { PATH: '/usr/bin' }, ''), '/usr/bin')
  assert.equal(pathFor('/a/codex', { PATH: 'relative:/usr/bin' }, 'also-relative'), '/a:/usr/bin')
})

test('the tests’ own PATH has everything on this machine’s but the agents', async () => {
  const dir = tmp()
  stub(dir, 'claude')
  stub(dir, 'codex')
  const other = stub(dir, 'something')
  const path = cleanPath(`${dir}:/bin`)
  assert.deepEqual(await whichAll('claude', path.split(':')), [])
  assert.deepEqual(await whichAll('codex', path.split(':')), [])
  const [kept] = await whichAll('something', path.split(':'))
  assert.equal(readFileSync(kept, 'utf8'), readFileSync(other, 'utf8'))
  assert.equal(path.split(':')[1], '/bin', 'a folder with none is itself')
})
