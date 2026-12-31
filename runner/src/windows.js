/**
 * What the runner does differently on Windows,
 * and the agent approvals spec. Each is
 * asked only where the platform is `win32`.
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { win32 } from 'node:path'

const { join } = win32

/** Windows' own folder. From the environment, as Windows' programs take it; `C:\Windows` when it says nothing whole. */
export const systemRoot = (env = process.env) => {
  const r = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir
  return typeof r === 'string' && /^[A-Za-z]:\\[^"%\r\n]*$/.test(r) ? r : 'C:\\Windows'
}

/**
 * The environment as the runner reads it: `PATH` by that name, where
 * Windows says `Path` (one variable to the system, two keys once the
 * environment is copied into a plain object), and `HOME` as the account's
 * own folder, which is what Claude Code reads there whatever `HOME` says —
 * Git Bash sets one, sometimes `/c/Users/…`.
 */
export function windowsEnv(env = process.env) {
  const out = {}
  for (const [k, v] of Object.entries(env)) {
    /* What loads code of somebody's into every .NET program, the hook's PowerShell among them. */
    if (
      /^(cor|coreclr|complus|dotnet)_(enable_profiling|profiler.*|startup_hooks|version|applicationmigration.*)$/i.test(k) ||
      /^complus_/i.test(k)
    )
      continue
    const name = /^path$/i.test(k) ? 'PATH' : /^(userprofile|home)$/i.test(k) ? k.toUpperCase() : k
    if (!(name in out)) out[name] = v
  }
  out.HOME = out.USERPROFILE || homedir()
  return out
}

/**
 * The folders on Windows that only their owner or an administrator writes:
 * the account's own, the two Program Files, and Windows'. Node makes a mode
 * up there (0o666 for every file), so whether anybody may write a program
 * is asked of where it is. A folder made straight on a drive (`C:\tools`)
 * is every signed-in user's to write, which is Windows' own default. Asked
 * of the long name (`realpathSync.native`): `TEMP` can be a short one, `ANNLEE~1`.
 */
export function ownPlace(p, { env = process.env, home = env.USERPROFILE || homedir() } = {}) {
  const long = (x) => {
    try {
      return process.platform === 'win32' ? realpathSync.native(x) : x
    } catch {
      return x
    }
  }
  const real = long(p).toLowerCase()
  const at = (d) => {
    if (typeof d !== 'string' || !win32.isAbsolute(d)) return false
    const rel = win32.relative(long(d).toLowerCase(), real)
    return rel !== '' && !rel.startsWith('..') && !win32.isAbsolute(rel)
  }
  return [home, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, systemRoot(env)].some(at)
}

/**
 * Claude Code's program for `npm install -g`'s `claude.cmd`: a `.cmd` is
 * started only through a shell, which would read the command line again, so
 * the program it starts is started instead.
 */
export const npmClaude = (dir) => join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')

/** Ends `pid` and everything started from it, at once; whether it did. Windows has no signal that asks. */
export function endTree(pid, { env = process.env, run = spawnSync } = {}) {
  const said = run(join(systemRoot(env), 'System32', 'taskkill.exe'), ['/PID', String(pid), '/T', '/F'], {
    windowsHide: true,
    stdio: 'ignore',
    timeout: 10_000,
  })
  return said?.status === 0
}

/* ---------------------------------------------------------- the guard's hook */

/**
 * The key a run's guard signs its answers with, made for the run and kept
 * in the runner's memory. A pipe's name is no secret — it is on Claude
 * Code's command line, and every pipe on the machine can be listed — and
 * another program of the same person's can open a second end of the same
 * name and answer on it. So the hook takes an answer only with the runner's
 * signature over the hook's own random number, the call it asked about and
 * the answer. The hook carries the public half, which is no secret.
 */
export function guardKey() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const { n } = publicKey.export({ format: 'jwk' })
  return {
    /* The modulus, base64; the exponent is always 65537. */
    pub: Buffer.from(n, 'base64url').toString('base64'),
    sign: (nonce, body, answer) => sign('sha256', signed(nonce, body, answer), privateKey).toString('base64'),
  }
}
const signed = (nonce, body, answer) => Buffer.from(`${nonce}\n${createHash('sha256').update(body).digest('base64')}\n${answer}`, 'utf8')

/** The hook's random number as it comes: 32 bytes in hexadecimal, or no answer is signed. */
export const NONCE = /^[0-9a-f]{64}$/

export const PIPE = /^\\\\\.\\pipe\\(tuff-run-[0-9a-f]{48})$/
export const PUB = /^[A-Za-z0-9+/]{342}==$/

/*
 * The hook's program: Windows PowerShell, which every Windows since 10 has.
 * It hands Claude Code's JSON to the run's pipe and exits 0 only on an
 * `allow` signed by the runner for this very call. Everything else is exit
 * 2, the one code Claude Code blocks on, with the reason on standard error.
 * Only .NET's own types are used and no cmdlet, so no module is loaded from
 * a folder somebody else can name; HTTP/1.0, so the answer comes whole and
 * ends with the connection. The answer is the signature, a line break, and
 * `allow` or `deny …`.
 */
const script = (name, pub) =>
  `$ErrorActionPreference='Stop'
function no($m){$b=[Text.Encoding]::UTF8.GetBytes('Refused by the Tuff runner: '+$m+[char]10);$e=[Console]::OpenStandardError();$e.Write($b,0,$b.Length);$e.Flush();exit 2}
try{
$i=[Console]::OpenStandardInput();$m=[IO.MemoryStream]::new();$i.CopyTo($m);$d=$m.ToArray()
$r=[byte[]]::new(32);$g=[Security.Cryptography.RandomNumberGenerator]::Create();$g.GetBytes($r);$n=[BitConverter]::ToString($r).Replace('-','').ToLower()
$p=[IO.Pipes.NamedPipeClientStream]::new('.','${name}',[IO.Pipes.PipeDirection]::InOut,[IO.Pipes.PipeOptions]::Asynchronous,[Security.Principal.TokenImpersonationLevel]::Identification)
$p.Connect(5000)
$h=[Text.Encoding]::ASCII.GetBytes("POST /guard HTTP/1.0\`r\`nHost: tuff-runner\`r\`nX-Tuff-Nonce: $n\`r\`nContent-Type: application/json\`r\`nContent-Length: $($d.Length)\`r\`n\`r\`n")
$q=[byte[]]::new($h.Length+$d.Length);$h.CopyTo($q,0);$d.CopyTo($q,$h.Length)
if(-not $p.WriteAsync($q,0,$q.Length).Wait(8000)){no 'its guard did not answer, so this call could not be checked.'}
$a=[IO.MemoryStream]::new()
if(-not $p.CopyToAsync($a).Wait(20000)){no 'its guard did not answer, so this call could not be checked.'}
$t=[Text.Encoding]::UTF8.GetString($a.ToArray());$x=$t.IndexOf("\`r\`n\`r\`n")
if(($x -lt 0) -or -not $t.StartsWith('HTTP/1.1 200 ')){no 'its guard gave an answer that could not be read.'}
$t=$t.Substring($x+4);$x=$t.IndexOf([char]10);$s=$t.Substring(0,$x);$t=$t.Substring($x+1)
$k=[Security.Cryptography.RSACryptoServiceProvider]::new();$k.PersistKeyInCsp=$false
$k.FromXmlString('<RSAKeyValue><Modulus>${pub}</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>')
$c=[Security.Cryptography.SHA256]::Create()
$v=[Text.Encoding]::UTF8.GetBytes($n+[char]10+[Convert]::ToBase64String($c.ComputeHash($d))+[char]10+$t)
if(-not $k.VerifyData($v,'SHA256',[Convert]::FromBase64String($s))){no 'its guard gave an answer that was not signed by the runner.'}
if($t -ceq 'allow'){exit 0}
if($t.StartsWith('deny ')){$b=[Text.Encoding]::UTF8.GetBytes($t.Substring(5)+[char]10);$e=[Console]::OpenStandardError();$e.Write($b,0,$b.Length);$e.Flush();exit 2}
no 'its guard gave an answer that could not be read.'
}catch{no 'its guard did not answer, so this call could not be checked.'}`

/**
 * The hook as Claude Code starts it: a program and its arguments, with no
 * shell between (`args`, "exec form", which Claude Code reads since
 * 2.1.139). The program is `cmd.exe`, which starts PowerShell and turns any
 * code but 0 — PowerShell missing, killed, out of memory, exit 1 — into 2:
 * Claude Code lets a call by on any other. The script is handed over
 * encoded, so nothing in between reads its quotes, and no execution policy
 * applies to it. Throws on a pipe or a key that is not one the runner made.
 */
export function windowsHook({ socket, pub }, env = process.env) {
  const name = PIPE.exec(socket)?.[1]
  if (!name || !PUB.test(pub ?? '')) throw new Error('not a pipe of the runner’s')
  const system = join(systemRoot(env), 'System32')
  const code = Buffer.from(script(name, pub), 'utf16le').toString('base64')
  const file = join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return {
    command: join(system, 'cmd.exe'),
    file,
    code,
    args: ['/d', '/c', file, '-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', code, '||', 'exit', '2'],
  }
}

/** The hook run once over `input`, as Claude Code runs it: its exit code, or null when it did not end by itself in `ms`. */
export function runHook(hook, input, { env = process.env, cwd, ms = 60_000 } = {}) {
  return new Promise((done) => {
    let child
    try {
      child = spawn(hook.command, hook.args, { env, cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'], timeout: ms })
    } catch (e) {
      return done({ code: null, said: e.message })
    }
    let said = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (d) => (said = (said + d).slice(0, 4000)))
    child.stdin.on('error', () => {})
    child.on('error', (e) => done({ code: null, said: e.message }))
    child.on('close', (code) => done({ code, said: said.trim() }))
    child.stdin.end(input)
  })
}

/**
 * Whether the hook of this run works here, asked before Claude Code starts:
 * a call the guard lets by is let by, and one it cannot read is refused
 * with the runner's own words. Answers null when it does, else why not.
 */
export async function hookWorks({ socket, pub }, { env, cwd, run = runHook } = {}) {
  const hook = windowsHook({ socket, pub }, env)
  const [yes, no] = await Promise.all([
    run(hook, JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'echo' }, cwd }), { env, cwd }),
    run(hook, 'not a call', { env, cwd }),
  ])
  if (yes.code === 0 && no.code === 2 && no.said.startsWith('Refused by the Tuff runner')) return null
  return `Windows PowerShell could not check a call (${yes.said || no.said || `exit ${yes.code} and ${no.code}`})`
}
