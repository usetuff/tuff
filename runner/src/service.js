/**
 * As a service: a launchd agent on macOS or a systemd user unit on Linux,
 * started at sign-in with the settings file. The token goes in that file
 * (readable by this user alone), never in the service's command line,
 * where any process on the machine could read it.
 */
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PATH_KEYS, readFile } from './settings.js'

export const LABEL = 'com.usetuff.runner'
export const UNIT = 'tuff-runner.service'

export const plistPath = (home) => join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)
export const unitPath = (home) => join(home, '.config', 'systemd', 'user', UNIT)
export const logPath = (home) => join(home, 'Library', 'Logs', 'tuff-runner.log')

/** Exit code that means "fix the settings": the service is not restarted for it. */
export const EX_CONFIG = 78

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const quoteUnit = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%')}"`

/**
 * What the service runs. Started through `npx`, this file sits in npx's
 * cache, which is cleared now and then, so the service asks npx for this
 * same version again; installed any other way, it runs this file.
 */
export function command({
  node = process.execPath,
  script = fileURLToPath(new URL('../bin/runner.js', import.meta.url)),
  version,
  config,
}) {
  const npx = join(dirname(node), 'npx')
  const fromNpx = script.includes(`${sep}_npx${sep}`) && existsSync(npx)
  const args = fromNpx ? [npx, '-y', `@usetuff/runner@${version}`] : [node, script]
  return [...args, '--config', config]
}

/* A service starts with almost nothing on its PATH; node's own folder is
   what `npx`'s first line needs, and the rest is where the CLIs usually
   are. The runner still asks the login shell for anything not found. */
const servicePath = (node, home) =>
  [dirname(node), join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':')

export function plist({ args, home, node }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${xml(a)}</string>`).join('\n')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${xml(servicePath(node, home))}</string>
  </dict>
  <key>WorkingDirectory</key>
  <string>${xml(home)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>60</integer>
  <key>StandardOutPath</key>
  <string>${xml(logPath(home))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(logPath(home))}</string>
</dict>
</plist>
`
}

export function unit({ args, home, node }) {
  return `[Unit]
Description=Tuff runner — takes your Tuff agent's work and runs it here
After=network-online.target

[Service]
ExecStart=${args.map(quoteUnit).join(' ')}
WorkingDirectory=${home}
Environment=${quoteUnit(`PATH=${servicePath(node, home)}`)}
Restart=on-failure
RestartSec=10
RestartPreventExitStatus=${EX_CONFIG}

[Install]
WantedBy=default.target
`
}

/**
 * A file only this user can read, holding the token from its first byte:
 * written as a new file beside it — created, never opened if it is there,
 * mode 600 — and renamed over the old one. Writing the old file in place
 * would leave the token readable for as long as its old mode lasted, and
 * would write through a link at that path to wherever it points; a rename
 * replaces the link itself.
 */
export function writePrivate(file, text) {
  const temp = join(dirname(file), `.${basename(file)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    writeFileSync(temp, text, { mode: 0o600, flag: 'wx' })
    renameSync(temp, file)
  } catch (e) {
    rmSync(temp, { force: true })
    throw e
  }
}

/**
 * Write the settings given on the command line into the settings file
 * (over what it had), then the service, then load it. `exec` runs
 * launchctl or systemctl and is passed in, so a test never touches the
 * machine's own services.
 */
export function install({
  settings,
  home,
  platform = process.platform,
  version,
  node = process.execPath,
  script,
  uid = process.getuid?.(),
  exec = run,
  log,
}) {
  if (platform !== 'darwin' && platform !== 'linux') {
    log('Running as a service is for macOS and Linux for now. On Windows, start it in a terminal: npx -y @usetuff/runner')
    return 1
  }
  const file = settings.file
  const kept = readFile(file)
  const next = { ...kept, server: settings.server, token: settings.token, cli: settings.cli, dir: settings.dir, max: settings.max }
  /* Every CLI's path given, from the list the settings check: a list of
     its own here dropped Grok's and Cursor's. */
  for (const k of PATH_KEYS) if (settings[k]) next[k] = settings[k]
  /* `--preset careful` over a file that says another preset: careful is
     what the run here used, and the service, started with the file alone,
     would have gone back to trusted. Only careful is ever written — trusted
     is the file's alone, and a preset that came out trusted came from the
     file, so it is there already. A file with no preset is careful
     already, and is left as it was written. */
  if (settings.preset === 'careful' && kept.preset !== undefined && kept.preset !== 'careful') {
    next.preset = 'careful'
    log(`The settings file said "preset": ${JSON.stringify(kept.preset)}. It says careful now, as asked.`)
    /* Careful narrows what the agent may do, not what leaves the machine. */
    if (kept.send_output === true) log(`send_output stays on; take it out of ${file} to stop sending tool output.`)
  }
  /* Install is the moment somebody should hear it: from here the service
     runs it at every sign-in, with nobody watching a terminal. */
  if (settings.preset === 'trusted') log(`The settings file says "preset": "trusted": the service will run with no questions.`)
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  writePrivate(file, `${JSON.stringify(next, null, 2)}\n`)

  const args = command({ node, script, version, config: file })
  if (platform === 'darwin') {
    const p = plistPath(home)
    mkdirSync(dirname(p), { recursive: true })
    mkdirSync(dirname(logPath(home)), { recursive: true })
    writeFileSync(p, plist({ args, home, node }))
    log(`Wrote ${p}`)
    try {
      exec('launchctl', ['bootout', `gui/${uid}/${LABEL}`], { quiet: true })
    } catch {}
    exec('launchctl', ['bootstrap', `gui/${uid}`, p])
    log(`It starts now and at every sign-in. Its log: ${logPath(home)}`)
  } else {
    const p = unitPath(home)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, unit({ args, home, node }))
    log(`Wrote ${p}`)
    exec('systemctl', ['--user', 'daemon-reload'])
    exec('systemctl', ['--user', 'enable', '--now', UNIT])
    log(`It starts now and at every sign-in. Its log: journalctl --user -u ${UNIT}`)
  }
  log(`Settings are in ${file}.`)
  return 0
}

export function uninstall({ home, platform = process.platform, uid = process.getuid?.(), exec = run, log }) {
  if (platform === 'darwin') {
    const p = plistPath(home)
    try {
      exec('launchctl', ['bootout', `gui/${uid}/${LABEL}`], { quiet: true })
    } catch {}
    if (existsSync(p)) rmSync(p)
    log(`Removed ${p}`)
    return 0
  }
  if (platform === 'linux') {
    const p = unitPath(home)
    try {
      exec('systemctl', ['--user', 'disable', '--now', UNIT], { quiet: true })
    } catch {}
    if (existsSync(p)) rmSync(p)
    try {
      exec('systemctl', ['--user', 'daemon-reload'], { quiet: true })
    } catch {}
    log(`Removed ${p}`)
    return 0
  }
  log('There is no service to remove on this system.')
  return 1
}

function run(cmd, args, { quiet = false } = {}) {
  execFileSync(cmd, args, { stdio: quiet ? 'ignore' : 'inherit' })
}
