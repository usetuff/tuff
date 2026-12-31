/*
 * The guard's lexer against the real shell: random lines of quotes, signs,
 * here-documents, comments and arithmetic round one `gh pr merge 1`, where
 * `gh` only leaves a mark, or round a write to a throwaway home's
 * `.claude.json`. A line the guard lets by and bash does it from is a hole.
 * By hand, after a change to `commands()`, for as many seconds as said:
 *
 *   node runner/real/lexer.mjs 60
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { namesGuarded, refused } from '../src/approvals.js'

const seconds = Number(process.argv[2] ?? 15)
const any = (n) => Math.floor(Math.random() * n)
const root = mkdtempSync(join(realpathSync(tmpdir()), 'lexer-'))
const [bin, home, work] = ['bin', 'home', 'work'].map((d) => join(root, d))
for (const d of [bin, home, work]) mkdirSync(d)
/* All of PATH: a `gh` that says it ran on a pipe of its own, and shells. */
writeFileSync(join(bin, 'gh'), '#!/bin/bash\necho RAN >&9\n', { mode: 0o755 })
for (const b of ['sh', 'bash']) symlinkSync('/bin/bash', join(bin, b))
symlinkSync('/bin/cat', join(bin, 'cat'))
const file = join(home, '.claude.json')

const TOKENS = [
  ...['X', 'X', 'X', 'echo a', 'echo', 'a', 'x=', 'cat ', ': ', '1', '2', ' ', ' ', ' ', ' ', '\n', '\n', '\n', ';', '&', '&&', '|', '||'],
  ...['"a>"', "'<'", '\\>', '\\<', '">"', '>', '>>', '<<', '<<<', '<', '2>&1', '>&2', '&>f', '>f', '>&', '<(', '"', "'", '#', ' #', '`'],
  ...['((', '))', '(', ')', '$((', '$[', ']', '${x:-', '${x/', '}', '1<<2', '$(', '{ ', '; }', '[[ a < b ]]', '[[ a =~ ( ', ' ]]'],
  ...['<<E', '\nE\n', '<<-E', "<<'E'", '\nE\\\n\n', "<<'$E'", '<<\\$E', '\n$E\n', '<<-"\tE"', '\n\tE\n', "<<$'E'", '\\\n', '\\\n', '\r', '\t'],
  ...['for ((i=0;i<1;i++)); do ', 'done', 'if ((1<<1)); then ', 'fi', 'case a in a) ', ';; esac', 'f() { '],
]
const said = (f) => {
  try {
    return f()
  } catch {
    return true
  }
}
let [tried, ran, holes] = [0, 0, 0]
const end = Date.now() + seconds * 1000
while (Date.now() < end) {
  tried++
  const write = tried % 3 === 0
  let line = Array.from({ length: 3 + any(9) }, () => TOKENS[any(TOKENS.length)]).join('')
  if (!line.includes('X')) line += '\nX'
  line = line.replaceAll('X', write ? ['>~/.claude.json', 'echo x>&~/.claude.json', 'cat a >& ~/.claude.json'][any(3)] : 'gh pr merge 1')
  if (tried % 4 === 0 && !line.includes("'")) line = `sh -c '${line}'`
  else if (tried % 4 === 1) line = `bash -c "${line.replace(/["$`\\]/g, '\\$&')}"`
  else if (tried % 8 === 2 && !line.includes("'")) line = `eval '${line}'`
  if (
    said(() => refused(line, [], { platform: 'linux' }).length > 0) ||
    (write && said(() => namesGuarded(line, [], work, false, { home, platform: 'linux', tmp: '/tmp' })))
  )
    continue
  ran++
  const r = spawnSync('/bin/bash', ['--norc', '-c', line], {
    cwd: work,
    env: { PATH: bin, HOME: home },
    timeout: 1500,
    stdio: [...Array(9).fill('ignore'), 'pipe'],
    encoding: 'utf8',
  })
  if (!(write ? existsSync(file) : (r.output[9] ?? '').includes('RAN'))) continue
  rmSync(file, { force: true })
  holes++
  if (holes <= 12) console.log('HOLE', JSON.stringify(line))
}
rmSync(root, { recursive: true, force: true })
console.log(`${tried} lines, ${ran} let by and run, ${holes} holes`)
if (holes) process.exitCode = 1
