/* Every test here writes into a temp HOME and hands install a fake `exec`:
   launchctl and systemctl are never run. */
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { main, TOKEN_HINT } from '../src/main.js'
import { command, LABEL, plistPath, UNIT, unitPath } from '../src/service.js'
import { configPath } from '../src/settings.js'
import { tmp } from './helpers.js'

function setup(platform) {
  const home = tmp()
  const dir = tmp()
  const out = []
  const ran = []
  const exec = (cmd, args) => ran.push([cmd, ...args])
  const deps = { service: { platform, exec, uid: 501, node: '/usr/local/bin/node', script: '/opt/tuff/bin/runner.js' } }
  const go = (args) => main(args, { env: { HOME: home }, log: (l) => out.push(l), cwd: dir, deps })
  return { home, dir, out, ran, go, deps }
}

test('install on macOS writes a launchd agent and a settings file only this user can read', async () => {
  const { home, dir, ran, go } = setup('darwin')
  assert.equal(await go(['install', '--token', 'tuff_secret', '--cli', 'codex', '--max', '2']), 0)
  const p = plistPath(home)
  assert.equal(p, join(home, 'Library', 'LaunchAgents', 'com.usetuff.runner.plist'))
  const plist = readFileSync(p, 'utf8')
  assert.match(plist, new RegExp(`<string>${LABEL}</string>`))
  assert.match(
    plist,
    /<string>\/usr\/local\/bin\/node<\/string>\s*<string>\/opt\/tuff\/bin\/runner\.js<\/string>\s*<string>--config<\/string>/,
  )
  assert.match(plist, /<key>RunAtLoad<\/key>\s*<true\/>/)
  assert.ok(!plist.includes('tuff_secret'), 'the token is not in the plist')

  const settings = JSON.parse(readFileSync(configPath(home), 'utf8'))
  assert.deepEqual(settings, { server: 'https://usetuff.com', token: 'tuff_secret', cli: 'codex', dir, max: 2 })
  assert.equal(statSync(configPath(home)).mode & 0o777, 0o600)
  assert.deepEqual(ran, [
    ['launchctl', 'bootout', `gui/501/${LABEL}`],
    ['launchctl', 'bootstrap', 'gui/501', p],
  ])
})

test('install keeps what the settings file already says, trusted included, and never writes it from a flag', async () => {
  const { home, go } = setup('darwin')
  await go(['install', '--token', 'a'])
  const { writeFileSync } = await import('node:fs')
  writeFileSync(configPath(home), JSON.stringify({ token: 'a', preset: 'trusted', send_output: true }))
  await go(['install', '--token', 'b'])
  const s = JSON.parse(readFileSync(configPath(home), 'utf8'))
  assert.equal(s.preset, 'trusted')
  assert.equal(s.send_output, true)
  assert.equal(s.token, 'b')
})

test('install with --preset careful over a trusted file writes careful, and says so', async () => {
  const { home, out, go } = setup('darwin')
  mkdirSync(join(home, '.config', 'tuff'), { recursive: true })
  writeFileSync(configPath(home), JSON.stringify({ token: 'a', preset: 'trusted', send_output: true }))
  assert.equal(await go(['install', '--preset', 'careful']), 0)
  const s = JSON.parse(readFileSync(configPath(home), 'utf8'))
  assert.equal(s.preset, 'careful')
  assert.equal(s.send_output, true, 'the rest of the file is kept')
  assert.ok(
    out.some((l) => /"preset": "trusted"/.test(l) && /careful now/.test(l)),
    out.join('\n'),
  )
  /* Careful does not stop what is sent: said, with the file to change. */
  assert.ok(
    out.some((l) => l.startsWith('send_output stays on') && l.includes(configPath(home))),
    out.join('\n'),
  )
  assert.ok(!out.some((l) => /run with no questions/.test(l)))
})

test('install with --preset careful over a preset it cannot read rewrites it, and says so', async () => {
  const { home, out, go } = setup('darwin')
  mkdirSync(join(home, '.config', 'tuff'), { recursive: true })
  writeFileSync(configPath(home), JSON.stringify({ token: 'a', preset: 'Trusted' }))
  assert.equal(await go(['install', '--preset', 'careful']), 0)
  assert.equal(JSON.parse(readFileSync(configPath(home), 'utf8')).preset, 'careful')
  assert.ok(
    out.some((l) => /"preset": "Trusted"/.test(l) && /careful now/.test(l)),
    out.join('\n'),
  )
  assert.ok(!out.some((l) => /send_output/.test(l)), 'nothing is sent, so nothing is said of it')
})

test('install with no preset flag over a trusted file keeps trusted; --preset trusted is refused and changes nothing', async () => {
  const { home, out, go } = setup('darwin')
  mkdirSync(join(home, '.config', 'tuff'), { recursive: true })
  writeFileSync(configPath(home), JSON.stringify({ token: 'a', preset: 'trusted' }))
  assert.equal(await go(['install']), 0)
  assert.equal(JSON.parse(readFileSync(configPath(home), 'utf8')).preset, 'trusted')
  assert.ok(!out.some((l) => /says careful now/.test(l)))
  assert.ok(out.includes('The settings file says "preset": "trusted": the service will run with no questions.'), out.join('\n'))

  writeFileSync(configPath(home), JSON.stringify({ token: 'a' }))
  assert.notEqual(await go(['install', '--preset', 'trusted']), 0)
  assert.equal(JSON.parse(readFileSync(configPath(home), 'utf8')).preset, undefined)
})

test('install keeps every CLI path given, Grok Build and Cursor included', async () => {
  const { home, go } = setup('darwin')
  const paths = {
    claude_path: '/opt/cli/claude',
    codex_path: '/opt/cli/codex',
    agy_path: '/opt/cli/agy',
    grok_path: '/opt/cli/grok',
    cursor_path: '/opt/cli/cursor-agent',
  }
  const flags = Object.entries(paths).flatMap(([k, v]) => [`--${k.replace('_', '-')}`, v])
  assert.equal(await go(['install', '--token', 't', ...flags]), 0)
  const s = JSON.parse(readFileSync(configPath(home), 'utf8'))
  for (const [k, v] of Object.entries(paths)) assert.equal(s[k], v, k)
})

test('install writes the settings as a new 600 file renamed into place, and replaces a link there rather than writing through it', async () => {
  const { home, out, go } = setup('darwin')
  const elsewhere = join(tmp(), 'victim.json')
  writeFileSync(elsewhere, '{"keep": true}\n', { mode: 0o644 })
  mkdirSync(join(home, '.config', 'tuff'), { recursive: true })
  symlinkSync(elsewhere, configPath(home))
  assert.equal(await go(['install']), 78, 'no token yet')
  out.length = 0
  const env = { HOME: home, TUFF_TOKEN: 'tuff_from_env' }
  assert.equal(await main(['install'], { env, log: (l) => out.push(l), cwd: home, deps: setup('darwin').deps }), 0)
  assert.ok(!lstatSync(configPath(home)).isSymbolicLink(), 'the link is replaced')
  assert.equal(readFileSync(elsewhere, 'utf8'), '{"keep": true}\n', 'and what it pointed at is untouched')
  assert.equal(statSync(configPath(home)).mode & 0o777, 0o600)
  assert.equal(JSON.parse(readFileSync(configPath(home), 'utf8')).token, 'tuff_from_env')
  assert.deepEqual(
    readdirSync(join(home, '.config', 'tuff')).filter((n) => n.endsWith('.tmp')),
    [],
    'no temporary file is left',
  )
  assert.ok(!out.some((l) => l === TOKEN_HINT), 'a token from the environment needs no hint')
})

test('a token given with --token still works, with one line saying where it is better kept', async () => {
  const { out, go } = setup('darwin')
  assert.equal(await go(['install', '--token', 'tuff_secret']), 0)
  assert.equal(out.filter((l) => l === TOKEN_HINT).length, 1)
  assert.match(TOKEN_HINT, /TUFF_TOKEN/)
  assert.match(TOKEN_HINT, /install/)
})

test('install on Linux writes a systemd user unit', async () => {
  const { home, ran, go } = setup('linux')
  assert.equal(await go(['install', '--token', 'tuff_secret']), 0)
  const p = unitPath(home)
  assert.equal(p, join(home, '.config', 'systemd', 'user', 'tuff-runner.service'))
  const unit = readFileSync(p, 'utf8')
  assert.match(unit, /^ExecStart="\/usr\/local\/bin\/node" "\/opt\/tuff\/bin\/runner\.js" "--config" ".*runner\.json"$/m)
  assert.match(unit, /^WantedBy=default\.target$/m)
  assert.match(unit, /^RestartPreventExitStatus=78$/m)
  assert.ok(!unit.includes('tuff_secret'))
  assert.deepEqual(ran, [
    ['systemctl', '--user', 'daemon-reload'],
    ['systemctl', '--user', 'enable', '--now', UNIT],
  ])
})

test('uninstall takes it away', async () => {
  const mac = setup('darwin')
  await mac.go(['install', '--token', 't'])
  assert.equal(await mac.go(['uninstall']), 0)
  assert.ok(!existsSync(plistPath(mac.home)))
  const linux = setup('linux')
  await linux.go(['install', '--token', 't'])
  assert.equal(await linux.go(['uninstall']), 0)
  assert.ok(!existsSync(unitPath(linux.home)))
})

test('Windows is said not to be supported yet', async () => {
  const { out, ran, go } = setup('win32')
  assert.equal(await go(['install', '--token', 't']), 1)
  assert.match(out.join('\n'), /macOS and Linux for now/)
  assert.deepEqual(ran, [])
})

test('started through npx, the service asks npx for the same version rather than a cache path', () => {
  const node = process.execPath
  const args = command({
    node,
    script: '/Users/x/.npm/_npx/abc/node_modules/@usetuff/runner/bin/runner.js',
    version: '0.1.0',
    config: '/c.json',
  })
  const npxBeside = existsSync(join(node, '..', 'npx'))
  if (npxBeside) assert.deepEqual(args.slice(1), ['-y', '@usetuff/runner@0.1.0', '--config', '/c.json'])
  assert.deepEqual(command({ node, script: '/opt/r/bin/runner.js', version: '0.1.0', config: '/c.json' }), [
    node,
    '/opt/r/bin/runner.js',
    '--config',
    '/c.json',
  ])
})
