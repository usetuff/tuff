/**
 * The judgement behind Claude Code's `PreToolUse` hook for a run.
 *
 * A file-writing tool aimed at a file that keeps the guard and git's lock in
 * place — Claude Code's settings and hooks, git's config, the runner's own
 * folders — and a shell command that names one, are refused whatever the
 * run may do. For a command that would push, delete a branch on the
 * remote or merge a pull request, and the run was not allowed that, the
 * answer is a refusal with the line the agent reads. A call it cannot read
 * is refused too: a guard that waves through what it cannot read is no
 * guard. The hook is on every tool, and a command is judged whichever one
 * carries it (`commandOf`): `Monitor` and `PowerShell` as `Bash`, an MCP
 * server's tool with a `command` too, and a tool of Claude Code's this file
 * does not know that carries one is refused. Anything else — reading,
 * searching, a subagent started, Tuff's own tools — is let by.
 *
 * The runner judges, in its own process (`judge`), and the hook only
 * carries Claude Code's JSON to it over the run's socket (`hookCommand` in
 * `approvals.js`, `runRoom` in `proxy.js`). Before 0.7.1 the hook ran this
 * file as Node, and in the desktop app that Node was the app's Helper,
 * which the RunAsNode fuse keeps from running a script: it exited 64, which
 * Claude Code takes as a hook that failed and lets the call through.
 *
 * A call is judged on a thread of its own — this file, as a worker — with
 * a quarter of a gigabyte of memory, and a judgement that has not answered
 * in six seconds (`limit`, never longer), runs out of memory or breaks is a
 * refusal: Claude Code lets a command through when its hook runs out of
 * time, so a call built to be slow or large to read must fail closed
 * before that, and the runner's own thread is never the one held.
 */
import { dirname, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { allowedKinds, GUARDED, guardsPath, namesGuarded, refusal, refused, SHELL_TOOLS, WRITES } from './approvals.js'
import { uploadWord } from './upload.js'

/** The runner's own folder, which no run writes to. */
export const HERE = dirname(fileURLToPath(import.meta.url))
/* What marks a worker as this file's judgement, and nothing else's. */
const MARK = 'tuffGuard'

if (!isMainThread && workerData?.[MARK]) {
  /* The judgement, on its own thread: the runner's keeps the clock. */
  const { path, command, cwd, allowed, defaults, repo, aliases, guarded, home } = workerData
  if (path !== undefined) parentPort.postMessage({ guarded: guardsPath(path, guarded, home) })
  else {
    /* Refused for running out of time or budget is told as a command not read, not as a guarded file. */
    const said = {}
    if (namesGuarded(command, guarded, cwd, false, { aliases, said, home }))
      parentPort.postMessage(said.unread ? { kinds: ['command.unread'] } : said.token ? { kinds: ['token.read'] } : { guarded: true })
    else parentPort.postMessage({ kinds: refused(command, allowed, { defaults, repo, cwd, aliases }) })
  }
}

/** How long a judgement may take before it is a refusal: six seconds, well inside the hook's eight and Claude Code's ten. */
export const LIMIT_MS = 6000
/** The most of Claude Code's JSON that is read; past it the call is refused unread. */
export const MOST = 4 * 1024 * 1024
/** What the agent is told when a trial run tries to run a command or write a file. */
export const TRIAL_REFUSED =
  'Refused by the Tuff runner: this is a trial run, so nothing is run or written. Say what you would do instead, in your final message.'
/** What the agent is told when the call itself could not be read. */
export const UNREADABLE = 'Refused by the Tuff runner: the command could not be read.'
/** What the agent is told when a tool the guard does not know carries a command. */
export const UNKNOWN_TOOL =
  'Refused by the Tuff runner: its guard does not know this tool, and it runs a command. Run the command with Bash instead.'

/* The fields a tool gives a command in. */
const CARRIES = ['command', 'cmd', 'commands']
/* Claude Code's own tools whose `command` is a skill's or a slash command's name: whatever it then does is a hooked call of its own. */
const NAMES_ONE = new Set(['Skill', 'SlashCommand'])
const quoted = (w) => `'${w.replaceAll("'", `'\\''`)}'`

/*
 * The command a call carries: its text, null when it carries none,
 * undefined when it carries one nobody here can read. An MCP server's may
 * be one line, a program's words (`["git", "push"]`), a program with its
 * `args` beside it, or several lines.
 */
function commandOf(call, trial) {
  const input = call.tool_input && typeof call.tool_input === 'object' ? call.tool_input : {}
  if (SHELL_TOOLS.includes(call.tool_name)) {
    if (typeof input.command === 'string') return call.tool_name === 'PowerShell' ? asShell(input.command) : input.command
    /* A watch over a websocket runs nothing. */
    return call.tool_name === 'Monitor' && input.command === undefined && input.ws && typeof input.ws === 'object' ? null : undefined
  }
  const lines = []
  for (const key of CARRIES) {
    const v = input[key]
    if (v === undefined || v === null || v === '') continue
    const words = Array.isArray(v) ? v : [v]
    if (!words.every((w) => typeof w === 'string')) return undefined
    if (words.length === 0) continue
    /* Several lines, or a program and its words — and a line among those is read as one too. */
    if (Array.isArray(v)) {
      if (key !== 'commands' && !/\s/.test(words[0])) lines.push(words.map(quoted).join(' '))
      lines.push(...(key === 'commands' ? words : words.filter((w) => /\s/.test(w))))
      continue
    }
    const args = input.args ?? input.arguments ?? input.argv
    /* One word alone — `view`, `undo` — is an MCP tool's own word for what it does, and no command that pushes or merges. A trial takes none. */
    if (!trial && call.tool_name.startsWith('mcp__') && args === undefined && /^[\w-]+$/.test(v)) continue
    if (Array.isArray(args) && !args.every((w) => typeof w === 'string')) return undefined
    if (Array.isArray(args)) lines.push([v, ...args.map(quoted)].join(' '))
    else if (typeof args === 'string') lines.push(`${v} ${args}`)
    else lines.push(v)
  }
  return lines.length ? lines.join('\n') : null
}

/*
 * PowerShell's text as the guard reads a shell's: its escape is a backtick
 * and not a backslash, which there parts a path (`.git\\config`), a curly
 * quote quotes, and `$x = …` gives a variable what the command after it
 * says, which is judged as any command.
 */
const asShell = (text) =>
  text
    .replace(/[\u2018-\u201b]/g, "'")
    .replace(/[\u201c-\u201e]/g, '"')
    .replace(/`\r?\n/g, ' ')
    .replace(/`([\s\S])/g, '$1')
    .replaceAll('\\', '/')
    .replace(/\|\s*iex\b/gi, '| Invoke-Expression')
    .replace(/(^|[;\n{(|&])([ \t]*)\$env:([A-Za-z_]\w*)[ \t]*=[ \t]*(?=['"\d])/gi, '$1$2export $3=')
    .replace(/(^|[;\n{(|&])([ \t]*)\$(?:\w+:)?([A-Za-z_]\w*)[ \t]*=(?!=)[ \t]*/g, '$1$2$3= ')

/**
 * One hooked call judged: `text` is Claude Code's JSON as the hook read it.
 * Answers `{ allow: true }` or `{ deny: <the line the agent reads> }`, and
 * never rejects. `allowed` is the run's kinds; `defaults` the default
 * branch the runner found, which no run deletes; `repo` the run's own
 * `owner/name`, the only one a branch is deleted in through the API;
 * `aliases` the person's git aliases (`aliasesOf`); `trial` a trial run,
 * which runs and writes nothing; `guarded` the folders
 * no run writes to, the runner's own beside the run's; `upload` the path
 * of the run's upload program, named in the refusal of a command that
 * wrote `TUFF_UPLOAD`: the judge reads the program by its path alone, and
 * the agent is told it.
 */
export function judge(
  text,
  {
    allowed = [],
    defaults = [],
    repo = null,
    aliases = null,
    guarded = [HERE],
    upload = null,
    home = undefined,
    limit = LIMIT_MS,
    trial = false,
  } = {},
) {
  let call = null
  try {
    if (typeof text === 'string' && text.length <= MOST) call = JSON.parse(text)
  } catch {}
  if (!call || typeof call !== 'object' || typeof call.tool_name !== 'string') return Promise.resolve({ deny: UNREADABLE })
  const writes = WRITES.includes(call.tool_name)
  const command = writes || NAMES_ONE.has(call.tool_name) ? null : commandOf(call, trial === true)
  /* A trial run: every command and every file
     written refused, before anything else is read — whatever a deny rule
     or the CLI's mode would have said. */
  if (trial === true && (writes || SHELL_TOOLS.includes(call.tool_name) || command !== null))
    return Promise.resolve({ deny: TRIAL_REFUSED })
  const kinds = allowedKinds(allowed)
  const branches = (Array.isArray(defaults) ? defaults : []).filter((b) => typeof b === 'string' && /^[A-Za-z0-9._/-]{1,100}$/.test(b))
  const own = typeof repo === 'string' && /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/.test(repo) ? repo : null
  const dirs = (Array.isArray(guarded) ? guarded : [guarded]).filter((d) => typeof d === 'string' && d)
  /* The person's home, which `~` and `$HOME` are in a command: the runner's, or none the judge may trust. */
  const mine = home === undefined ? undefined : typeof home === 'string' && isAbsolute(home) && home.length <= 4096 ? home : null
  const clock = Number.isFinite(limit) && limit > 0 ? Math.min(limit, LIMIT_MS) : LIMIT_MS
  /* A file-writing tool: never into what keeps the guard and the lock in place. */
  if (writes) {
    const path = call.tool_input?.file_path ?? call.tool_input?.notebook_path ?? call.tool_input?.path
    if (typeof path !== 'string' || !path) return Promise.resolve({ allow: true })
    /* A path longer than any file needs is refused before it is read. */
    if (path.length > 4096) return Promise.resolve({ deny: GUARDED })
    /* Anything but the thread's own word that the path is not guarded — out of time, out of memory, broken — is a refusal. */
    return thread({ path, guarded: dirs, home: mine }, clock).then((said) => {
      if (said.guarded === true) return { deny: GUARDED }
      if (said.guarded === false) return { allow: true }
      return { deny: refusal(Array.isArray(said.kinds) && said.kinds.length ? said.kinds : ['command.unread']) }
    })
  }
  if (command === null) return Promise.resolve({ allow: true })
  /* A tool of Claude Code's own that is new here: what it does with a command is not known, so it runs none. */
  if (!SHELL_TOOLS.includes(call.tool_name) && !call.tool_name.startsWith('mcp__')) return Promise.resolve({ deny: UNKNOWN_TOOL })
  if (command === undefined) return Promise.resolve({ deny: UNREADABLE })
  /* The folder Claude Code runs the command in: another repository's folder, and a relative path, are read against it. */
  const cwd = typeof call.cwd === 'string' ? call.cwd : null
  const program = typeof upload === 'string' && isAbsolute(upload) && upload.length <= 4096 && !/[\r\n]/.test(upload) ? upload : null
  const told = (deny) => (program && command.includes('TUFF_UPLOAD') ? `${deny} ${uploadSaid(program)}` : deny)
  return thread(
    { command, cwd, allowed: kinds, defaults: branches, repo: own, aliases: plain(aliases), guarded: dirs, home: mine },
    clock,
  ).then((said) => {
    if (said.guarded) return { deny: told(GUARDED) }
    /* Let by only on the thread's own word that nothing is held: an empty list. */
    if (!Array.isArray(said.kinds)) return { deny: told(refusal(['command.unread'])) }
    if (said.kinds.length) return { deny: told(refusal(said.kinds)) }
    return { allow: true }
  })
}

/* The run's upload as the refusal says it: by its path, written out, the only way the judge reads it. */
export const uploadSaid = (program) =>
  `To put a file into Tuff, run ${uploadWord(program)} <file> --task <handle>, with the program's path written out as it is here: the runner reads no variable as a program.`

/* The person's aliases as plain data a worker can be handed, or none. */
function plain(aliases) {
  if (!aliases || typeof aliases !== 'object') return null
  try {
    return JSON.parse(JSON.stringify(aliases))
  } catch {
    return null
  }
}

/* Judged on a thread of its own, against the clock and within its memory; any end but its answer is a refusal as unread. */
function thread(data, clock) {
  return new Promise((answer) => {
    const unread = { kinds: ['command.unread'] }
    const until = performance.now() + clock
    let done = false
    let worker = null
    const end = (said) => {
      if (done) return
      done = true
      clearTimeout(timer)
      /* An answer that came after its time is a refusal too, whichever event was read first. */
      answer(performance.now() >= until ? unread : said)
      worker?.terminate().catch(() => {})
    }
    const timer = setTimeout(() => end(unread), clock)
    try {
      worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { [MARK]: true, ...data },
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      })
    } catch {
      return end(unread)
    }
    worker.on('message', (said) => end(said && typeof said === 'object' ? said : unread))
    worker.on('error', () => end(unread))
    worker.on('exit', () => end(unread))
  })
}
