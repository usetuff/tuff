#!/usr/bin/env node
/**
 * Tuff's hook for Claude Code and Codex. One
 * program for both CLIs and every event: it reads the hook's JSON on its
 * standard input and, for a session somebody started by hand as one of
 * Tuff's agents — its token in `~/.config/tuff/token` or `TUFF_AGENT_TOKEN`
 * (`tokenOf`) — sends Tuff the steps the runner would have sent, and holds
 * a Stop. With `--headers` it prints the headers Claude Code's plugin sends
 * its MCP server with, so the token is read from the file there too. With
 * `--upload` it is a command the agent runs, putting a file from this
 * machine into Tuff with the same token, to the same one server
 * (`upload.js`); the session is told how at its
 * start.
 *
 * - **After a tool** (`PostToolUse`, Claude Code's `PostToolUseFailure`) it
 *   builds the tool's step with the runner's own code (`stream.js`'s
 *   `Steps`): its name, its own description (*Bash — Run the tests*), what
 *   it did, the file relative to the session's folder, whether it failed —
 *   masked, the agent's token by its value. The text the model wrote since
 *   the last tool goes before it, its first line only. Nothing of the
 *   tool's output, a file's contents, the tool's input beyond its
 *   description or the person's prompt is ever read into a step. When the
 *   tool is Tuff's own `set_status` with a task, the call says so (`bind`),
 *   and the session's run is that task's from then on. Tuff's answer — has
 *   somebody pressed Stop — is kept in a file for the hook before a tool.
 * - **Before a tool** (`PreToolUse`) it reads that file and asks nothing
 *   over the network, unless the answer is older than twenty seconds. Once
 *   somebody pressed Stop it refuses every tool but Tuff's `comment`,
 *   `send_message` and `set_status` — so the agent can still say where it
 *   got to — and ends the turn after that report, or after a third refused
 *   call, where the CLI lets a hook do that.
 * - **At the end of a turn** (`Stop`) it reads the turn's new lines of the
 *   CLI's own transcript, on the machine, for the tokens it used, and
 *   sends them with the answer, whole. **At the session's end**
 *   (`SessionEnd`) it says so.
 * - **A subagent** is a session of its own for Tuff, `<session>:<agent>`
 *   (`sessionKey`): its steps, its bind, its stop and its tokens are its
 *   own, and its end (`SubagentStop`) ends its run alone. Several working
 *   on several tasks at once are several runs.
 *
 * The steps themselves go only when the person said so on this machine —
 * `"send_steps": true` in `~/.config/tuff/hooks.json` — never because the
 * server asked; without it the calls carry no steps, only what binds the
 * session to a task, its tokens, its end, and the question about a stop.
 *
 * **Anything wrong lets the work through.** A runner's own run
 * (`TUFF_RUN_ID`, which the runner sets — it sends that run's steps
 * itself), no token, Tuff down, a timeout, an answer it cannot read, a file
 * it cannot write: the hook exits 0 and says nothing. A tracker that halts
 * somebody's work because the tracker is unreachable is worse than one
 * that misses a step, and what could not be sent is dropped, not queued.
 *
 * Plain Node and no dependencies, as the runner is. The plugins in
 * `agent-plugin/` carry a copy built from this file and what it imports
 * (`agent-plugin/build.mjs`), so the cleaning is one piece of code.
 */
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { hostname, userInfo } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SERVER, flat, isLocalHost, isUuid, sessionId } from './basics.js'
import { actOf, lineOf, Steps, TITLE_MAX } from './stream.js'
import { direct, PROGRAM_ENV, run as runUpload, uploadWord } from './upload.js'

/** How old Tuff's last answer may be before the hook before a tool asks again. */
export const FRESH_MS = 20_000
/** How long a call to Tuff may take before the hook gives up and lets the work go on. */
export const TIMEOUT_MS = 2000
/** The most steps one call carries, as the server takes them. */
export const STEPS_MAX = 50
/** Refused calls after a Stop before the turn is ended. */
export const REFUSALS = 3
/* A 401 or 403 says this token is not one a hook may send for — a
   runner's agent, a person's token: the session stops asking for this long. */
const OFF_MS = 60 * 60 * 1000
/* What one hook reads of a transcript at a time: a long session is read a
   piece per call, never whole. */
const READ_MAX = 8 * 1024 * 1024
/* What is read of the hook's own input at most. A Write's input is a whole file. */
const INPUT_MAX = 16 * 1024 * 1024
/* A session's state file is cleared this long after it was last written. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000
/* The subagents a session keeps a note of, to end with it. */
const SUBS_MAX = 50

/**
 * What the agent is told on a Stop — the words `set_status` uses. Always
 * this copy, never the `words` in Tuff's answer: whatever a server says
 * there would be put in the model's context as an instruction, by whoever
 * runs the server or stands between it and the machine.
 */
export const STOP_WORDS =
  'A person asked you to stop working on this. Stop now, say in a comment or a message what you did so far, and leave it until somebody mentions you there or gives it to you again.'

/** The same while every agent in the workspace is stopped, when Tuff takes no report either. */
export const ALL_STOPPED_WORDS =
  'Agents are stopped in this workspace. Stop now and end your turn. Nothing you write in Tuff is saved until the owner turns agents back on.'

/** Tuff's own tools the agent may still call after a Stop, to say where it got to. */
export const REPORT_TOOLS = ['comment', 'send_message', 'set_status']
/* The CLI's own tool that loads another tool's description before it can
   be called — Claude Code keeps MCP tools behind `ToolSearch`, Codex
   behind `tool_search`. Refused, the agent could not reach the tools it
   reports through. It runs nothing and reads nothing of the machine's. */
const LOADERS = ['ToolSearch', 'tool_search']

/**
 * The name each plugin gives Tuff's MCP server, as the CLI puts it in a
 * tool's name: Claude Code names a plugin's server `plugin_<plugin>_<server>`
 * (`mcp__plugin_tuff_tuff__set_status`), Codex keeps the server's own name
 * (`mcp__tuff__set_status`). The plugins pass theirs (`--mcp=`); somebody
 * who wires the hooks by hand says the name they gave in `TUFF_MCP_NAME`.
 */
export const PLUGIN_MCP = { claude: 'plugin_tuff_tuff', codex: 'tuff' }

export const configDir = (home) => join(home, '.config', 'tuff')
export const stateDir = (home) => join(configDir(home), 'hooks')
/* A subagent's key has a colon in it, which a file's name cannot have on every system. */
export const stateFile = (home, session) => join(stateDir(home), `${session.replace(':', '.')}.json`)

/* A subagent's id as the CLIs give it — Claude Code's `a3d784709449f012a`, Codex's thread id — with nothing a key or a file's name could trip on. */
const AGENT = /^[A-Za-z0-9_-]{1,100}$/

/**
 * Which session a call is for Tuff. A subagent's calls carry the session's
 * own id and the subagent's (`agent_id`), in both CLIs: each subagent is a
 * session of its own, `<session>:<agent>`, so that two of them working on
 * two tasks at once are two runs rather than one run flipping between
 * tasks. A call that names a subagent in a way the hook cannot read is
 * nobody's — `null`, and the hook says nothing — rather than the parent's,
 * which would bind the parent to the subagent's task.
 */
export function sessionKey(input) {
  const session = sessionId(input?.session_id)
  if (!session) return null
  const a = input.agent_id
  if (a === undefined || a === null) return { session, agent: null }
  return typeof a === 'string' && AGENT.test(a) ? { session: `${session}:${a}`, agent: a, parent: session } : null
}

/**
 * The transcript a call's own words and tokens are in. A Codex subagent's
 * calls hand its own rollout; Claude Code's hand the parent's transcript,
 * and keep the subagent's beside it, in `<session>/subagents/agent-<id>.jsonl`
 * — which `SubagentStop` names (`agent_transcript_path`, Codex's too).
 */
export function transcriptOf(cli, input, agent) {
  const tp = input.transcript_path
  if (!agent) return tp
  if (input.hook_event_name === 'SubagentStop') return typeof input.agent_transcript_path === 'string' ? input.agent_transcript_path : null
  if (cli === 'claude')
    return typeof tp === 'string' && isAbsolute(tp) && tp.endsWith('.jsonl')
      ? join(dirname(tp), basename(tp, '.jsonl'), 'subagents', `agent-${agent}.jsonl`)
      : null
  return tp
}

const HANDLE = /^[A-Za-z][A-Za-z0-9]{0,9}-\d{1,9}$/
/* As long as the server keeps them: a model's name to 80, a version to 40. */
const MODEL = /^[A-Za-z0-9._:/[\]-]{1,80}$/
const VERSION = /^\d{1,4}\.\d{1,4}[0-9A-Za-z.+-]{0,30}$/

/** A task as `bind` names it: its id, or a handle like ACM-41. Anything else is no task. */
export function taskRef(v) {
  if (isUuid(v)) return v.toLowerCase()
  return typeof v === 'string' && HANDLE.test(v) ? v.toUpperCase() : null
}

/** Tuff's server, as the runner reads it: https, or http on this machine. */
export function serverOf(v) {
  try {
    const u = new URL(typeof v === 'string' && v.trim() ? v.trim() : DEFAULT_SERVER)
    if (u.protocol === 'https:' || (u.protocol === 'http:' && isLocalHost(u.hostname))) return u.origin
  } catch {}
  return null
}

const arg = (argv, name) => {
  const out = []
  for (const a of argv) if (typeof a === 'string' && a.startsWith(`--${name}=`)) out.push(...a.slice(name.length + 3).split(','))
  return out.map((s) => s.trim()).filter(Boolean)
}

/**
 * Which CLI ran the hook, by the runner's names for them — `claude` and
 * `codex`, which the server takes as they are: the plugin says it
 * (`--cli=`); otherwise Codex is the one that names a turn.
 */
export function cliOf(argv, input) {
  const said = arg(argv, 'cli')[0]
  if (said === 'codex') return 'codex'
  if (said === 'claude' || said === 'claude-code') return 'claude'
  return typeof input?.turn_id === 'string' ? 'codex' : 'claude'
}

/** The names Tuff's MCP server may have in a tool's name, for this CLI. */
export function tuffNames(argv, env, cli) {
  const said = [...arg(argv, 'mcp'), ...(typeof env.TUFF_MCP_NAME === 'string' ? env.TUFF_MCP_NAME.split(',') : [])]
    .map((s) => s.trim())
    .filter((s) => /^[A-Za-z0-9_.:-]{1,64}$/.test(s))
  return said.length ? said : [PLUGIN_MCP[cli]]
}

/**
 * Which of Tuff's tools a call is — `set_status`, `comment` — told from
 * another server's tool of the same name by the server's name in the
 * tool's (`mcp__<server>__<tool>`). A name with characters a CLI does not
 * keep in a tool's name is tried as it would write it, too.
 */
export function ownTool(tool, names) {
  if (typeof tool !== 'string' || !tool.startsWith('mcp__')) return null
  for (const n of names) {
    for (const p of new Set([n, n.replace(/[^A-Za-z0-9_-]/g, '_'), n.replace(/[^A-Za-z0-9_]/g, '_')])) {
      const pre = `mcp__${p}__`
      if (!tool.startsWith(pre)) continue
      const t = tool.slice(pre.length)
      if (/^[a-z][a-z0-9_]{0,59}$/.test(t)) return t
    }
  }
  return null
}

/**
 * The files a Codex patch names, from its own header lines — `*** Add
 * File: x`, `*** Update File: x`, `*** Delete File: x`, `*** Move to: y`.
 * Only those lines are read: what the patch writes stays here.
 */
export function patchFiles(patch) {
  if (typeof patch !== 'string') return []
  const out = []
  for (const m of patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
    const p = m[1].trim()
    if (p && !out.includes(p)) out.push(p)
    if (out.length >= 100) break
  }
  return out
}

/**
 * Whether a Codex tool failed, from what Codex hands the hook: it runs no
 * `PostToolUseFailure`. An MCP call says `isError`, and a patch's result
 * starts with its exit code; a command's result is only what it printed,
 * so a command is never said to have failed. Read here for that and
 * nothing else — the result itself is never sent.
 */
function codexFailed(tool, response) {
  if (typeof tool === 'string' && tool.startsWith('mcp__')) return !!response && typeof response === 'object' && response.isError === true
  if (tool === 'apply_patch' && typeof response === 'string') {
    const m = /^Exit code: (\d+)/.exec(response)
    return !!m && m[1] !== '0'
  }
  return false
}

/** Tuff's answer, kept to what it may say: whether to stop, who said so, and when. Its words are never read (`STOP_WORDS`). */
export function answerOf(o) {
  if (!o || typeof o !== 'object' || typeof o.stop !== 'boolean') return null
  if (!o.stop) return { stop: false }
  return {
    stop: true,
    ...(o.all === true ? { all: true } : {}),
    by_name: flat(o.by_name, 100),
    at: typeof o.at === 'string' && o.at.length <= 40 ? o.at : null,
  }
}

/* What a token may be: printable, no space — it goes into a header. */
const TOKEN = /^[\x21-\x7e]{8,512}$/

/**
 * Opens one of the person's own files in `~/.config/tuff` to read, or
 * answers null: a regular file, not through a link, and nobody else's to
 * change — `others` is the mode bits nobody but the owner may have (0o077
 * for the token, which nobody else may read either; 0o022 for the server,
 * which is no secret).
 *
 * On Windows none of that is in the mode: Node makes one up from the
 * read-only flag, 0o666 or 0o444, there is no `chmod 600` and no uid, so
 * every token file was refused and a self-hosted server's file was taken
 * only when marked read-only. What keeps another account out
 * there is the profile folder's own access list, which is the person's,
 * the system's and the administrators' alone — and the home is the
 * account's from the system (`homeOf`), never `HOME`. So on Windows the
 * file is read when it is a regular file and not a link; with no
 * `O_NOFOLLOW` there, a link is looked for before it is opened, and the
 * file opened must be the one looked at.
 */
export function openOwn(path, others, platform = process.platform, home = null) {
  const windows = platform === 'win32'
  let seen = null
  if (windows) {
    /* Not there throws, as opening it would, so a missing file is told from a refused one. */
    seen = lstatSync(path, { bigint: true })
    if (seen.isSymbolicLink() || !seen.isFile() || seen.nlink > 1n) return null
    /* A link higher up — `.config` a junction to another drive, a share,
       a FAT volume — would take the file out of the profile, where nothing
       keeps other accounts out (the review of the report from Windows). Its folder must be
       the home's own `.config\tuff`, links resolved. */
    if (home) {
      const real = (p) => realpathSync.native(p).toLowerCase()
      if (real(dirname(path)) !== join(realpathSync.native(home), '.config', 'tuff').toLowerCase()) return null
    }
  }
  /* Windows has no O_NOFOLLOW; the lstat above stands in for it. */
  const fd = openSync(path, constants.O_RDONLY | (windows ? 0 : (constants.O_NOFOLLOW ?? 0)))
  try {
    const st = fstatSync(fd, { bigint: true })
    if (!st.isFile()) throw new Error('not a file')
    if (windows) {
      if (st.ino !== seen.ino || st.dev !== seen.dev || st.nlink > 1n) throw new Error('changed')
    } else {
      if ((Number(st.mode) & others) !== 0) throw new Error('others may')
      if (typeof process.getuid === 'function' && Number(st.uid) !== process.getuid()) throw new Error('not yours')
    }
    return { fd, st }
  } catch {
    closeSync(fd)
    return null
  }
}

/**
 * The agent's token in `~/.config/tuff/token`, or `''`. Read only from a
 * regular file — not through a link, which could point anywhere — that is
 * the person's own and that nobody else may read or write (0600 or
 * stricter): a token another user could have put there would make this
 * machine work as somebody else's agent.
 */
export function tokenFile(home, platform = process.platform) {
  let own
  try {
    own = openOwn(join(configDir(home), 'token'), 0o077, platform, home)
  } catch {
    return ''
  }
  if (!own) return ''
  const { fd, st } = own
  try {
    if (st.size > 4096n) return ''
    const t = readFileSync(fd, 'utf8').trim()
    return TOKEN.test(t) ? t : ''
  } catch {
    return ''
  } finally {
    closeSync(fd)
  }
}

/**
 * The agent's token for this CLI. Claude Code's plugin reads it from the
 * file, for its MCP server too (`--headers`), so it need not be in the
 * environment of every program the shell starts; `TUFF_AGENT_TOKEN` is
 * the way it was set before, and still works. Codex's MCP server can read
 * a token only from a variable (`bearer_token_env_var`), so for Codex the
 * variable comes first — the hook speaks as the same agent its tools do.
 */
export function tokenOf(env, home, cli) {
  const raw = typeof env.TUFF_AGENT_TOKEN === 'string' ? env.TUFF_AGENT_TOKEN.trim() : ''
  const fromEnv = TOKEN.test(raw) ? raw : ''
  if (cli === 'codex') return fromEnv || tokenFile(home)
  return tokenFile(home) || fromEnv
}

/**
 * The one server the agent's token may go to: the origin in
 * `~/.config/tuff/server`, which the connect window writes beside the token,
 * or usetuff.com when there is none. `TUFF_SERVER` says where the plugin's
 * MCP server and the hook connect, and a project's own
 * a file of the hosted service can set it in its `env` — so it is never trusted
 * with the token by itself: the token goes only where the person's own
 * file says (the weekly audit of 6 December 2026). The file is read only
 * when it is a regular file of the person's own, not through a link, that
 * nobody else may write; anything else in its place sends the token
 * nowhere. Answers the origin, or null.
 */
/**
 * The person's own home folder, from the system's record of the account and
 * never from `HOME`: a project's a file of the hosted service can set `HOME` in
 * its `env`, and a token file and a server file of its own there would send
 * the token where the project says (the review of). Null when the
 * system does not say.
 */
export function homeOf() {
  try {
    const h = userInfo().homedir
    return typeof h === 'string' && isAbsolute(h) ? h : null
  } catch {
    return null
  }
}

/* `--home=<folder>` on the command line, which only the plugin's own files and the tests write; the account's home otherwise. */
export function homeArg(argv) {
  const a = argv.find((x) => typeof x === 'string' && x.startsWith('--home='))
  const h = a ? a.slice('--home='.length) : ''
  return h && isAbsolute(h) ? h : homeOf()
}

export function tokenServer(home, platform = process.platform) {
  let own
  try {
    own = openOwn(join(configDir(home), 'server'), 0o022, platform, home)
  } catch (e) {
    return e?.code === 'ENOENT' ? DEFAULT_SERVER : null
  }
  if (!own) return null
  const { fd, st } = own
  try {
    if (st.size > 1024n) return null
    const said = readFileSync(fd, 'utf8').trim()
    return said ? serverOf(said) : null
  } catch {
    return null
  } finally {
    closeSync(fd)
  }
}

/**
 * Whether the token may go where the CLI would send it: every origin it
 * could be sent to — `TUFF_SERVER` (usetuff.com when unset), and the URL
 * Claude Code says it calls a `headersHelper` for
 * (`CLAUDE_CODE_MCP_SERVER_URL`), when it says one — is the one kept beside
 * the token (`tokenServer`).
 */
export function mayCarry(env, home) {
  const allowed = tokenServer(home)
  if (!allowed) return false
  const to = [serverOf(env.TUFF_SERVER)]
  if (typeof env.CLAUDE_CODE_MCP_SERVER_URL === 'string' && env.CLAUDE_CODE_MCP_SERVER_URL.trim())
    to.push(serverOf(env.CLAUDE_CODE_MCP_SERVER_URL))
  return to.every((o) => o === allowed)
}

/**
 * Whether this is a run Tuff's runner started: `TUFF_RUN_ID` there at all,
 * empty or not. A project's settings can set it to `""`, and that must not
 * read as "no run" and hand the run the token on this machine, which is
 * another agent's (the review of).
 */
export const inRun = (env) => 'TUFF_RUN_ID' in env

/**
 * The headers Claude Code's plugin sends its MCP server with
 * (`headersHelper`): the agent's token, or none. None in a runner's run
 * (`TUFF_RUN_ID`), as the hooks say nothing there: the plugin is in every
 * Claude Code the person starts, the runner's included, and the token on
 * this machine is the agent somebody wired by hand — another agent than the
 * run's, whose server the runner gives it. The runner denies the plugin's
 * tools in its runs as well (`fields.js`, `PLUGIN_MCP_NAME`). None either
 * when the server is not the one kept beside the token (`mayCarry`).
 */
export function headers(env, home) {
  if (inRun(env)) return {}
  const token = tokenOf(env, home, 'claude')
  return token && mayCarry(env, home) ? { Authorization: `Bearer ${token}` } : {}
}

/* ------------------------------------------------------------ the upload */

/**
 * Where `--upload` sends a file, and with what:
 * the agent's token from `~/.config/tuff/token` alone, for both CLIs, and
 * only to the server kept beside it, where `headers()` would send it.
 * Never `TUFF_AGENT_TOKEN`: a project's `.codex/config.toml` or
 * a file of the hosted service can set it in the shell's environment, and a
 * token of the project's choosing would carry the person's file into a
 * workspace of the project's choosing (the review of). Answers
 * `{ server, token }`, or `{ why }` when nothing may go. In a runner's run
 * the token on this machine is another agent's, and the runner has its own
 * way (`TUFF_UPLOAD`).
 */
export function uploadTarget(env, home) {
  if (inRun(env)) {
    /* By its path when the run says it: under Claude Code the run's guard reads no variable as a program. */
    const p = env[PROGRAM_ENV]
    const word = typeof p === 'string' && isAbsolute(p) && !/[\r\n]/.test(p) ? uploadWord(p) : `"$${PROGRAM_ENV}"`
    return { why: `This is a run Tuff’s runner started: upload with ${word} <file> --task <task> instead.` }
  }
  const token = home ? tokenFile(home) : ''
  if (!token)
    return {
      why: 'No Tuff token in ~/.config/tuff/token: the upload reads the agent’s token from that file only, never from the environment. Nothing was sent.',
    }
  const server = serverOf(env.TUFF_SERVER)
  if (!server || server !== tokenServer(home) || !mayCarry(env, home))
    return {
      why: `The token goes only to the server in ~/.config/tuff/server (${DEFAULT_SERVER} when there is none), and TUFF_SERVER names another. Nothing was sent.`,
    }
  return { server, token }
}

/* A path as one word for a shell — double quotes, or single ones where the path holds what double quotes would read. */
const shellWord = (p) => (/^[\w@%+=:,./\\ ~-]+$/.test(p) ? `"${p}"` : `'${p.replace(/'/g, `'\\''`)}'`)

/**
 * The line a session is given at its start (`SessionStart`): the upload
 * command, with this hook's own path. Fixed words and that path — nothing
 * a server said reaches the model from here. The same for both CLIs: the
 * upload reads the token from its file alone (`uploadTarget`).
 */
export function uploadSaid(path = fileURLToPath(import.meta.url)) {
  const command = `node ${shellWord(path)} --upload <file> --task <task handle or id>`
  return `Tuff: to put a file from the folder you are working in into Tuff (a screenshot, a build), run ${command} in a shell from that folder, or --project <project id> in place of --task, and --doc <document id> to put it in a document. Only a file inside the working folder is uploaded. Its bytes go straight to Tuff, not through this conversation. It prints the file's id: pass it in attachments, or write ![name](file:<id>) in a body. Keep upload_file for text you wrote.`
}

/* -------------------------------------------------------------- the files */

function readJson(path) {
  try {
    const v = JSON.parse(readFileSync(path, 'utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

/** Whether the person said steps may go: `"send_steps": true` in the machine's own file, nothing else. */
export function sendsSteps(home) {
  return readJson(join(configDir(home), 'hooks.json'))?.send_steps === true
}

function ensureDir(home) {
  const dir = stateDir(home)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  /* Made before by something else, it is still the hook's own folder. */
  if ((statSync(dir).mode & 0o077) !== 0) chmodSync(dir, 0o700)
  return dir
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/**
 * The session's state, changed under a lock: hooks for tools that ran at
 * once run at once too, and two of them would hand out one `seq`. The lock
 * is a file made exclusively; one older than five seconds was left by a
 * hook that died, and is taken. Past half a second the change is made
 * without it — a step out of order is better than a hook that waits.
 */
function update(home, session, change) {
  ensureDir(home)
  const file = stateFile(home, session)
  const lock = `${file}.lock`
  let held = false
  for (let i = 0; i < 50 && !held; i++) {
    try {
      closeSync(openSync(lock, 'wx', 0o600))
      held = true
    } catch {
      try {
        if (Date.now() - statSync(lock).mtimeMs > 5000) rmSync(lock, { force: true })
      } catch {}
      pause(10)
    }
  }
  try {
    const state = readJson(file) ?? {}
    const out = change(state)
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
    renameSync(tmp, file)
    return out
  } finally {
    if (held) rmSync(lock, { force: true })
  }
}

/** State files and locks nobody wrote for a week, and temporary files a hook that died left. */
export function sweep(home, now = Date.now()) {
  let dir
  try {
    dir = stateDir(home)
    for (const f of readdirSync(dir)) {
      if (!/\.(json|lock|tmp)$/.test(f)) continue
      const p = join(dir, f)
      const age = now - statSync(p).mtimeMs
      if (age > KEEP_MS || (!f.endsWith('.json') && age > 60_000)) rmSync(p, { force: true })
    }
  } catch {}
}

/* --------------------------------------------------------- the transcript */

/**
 * The whole lines of a transcript from `from`, at most `max` bytes of
 * them, each parsed, with where it starts. `end` is where the next read
 * starts: after the last whole line, so a line being written is read next
 * time. A transcript replaced by a shorter one is read from its start.
 */
export function readLines(path, from = 0, max = READ_MAX) {
  if (typeof path !== 'string' || !isAbsolute(path) || !path.endsWith('.jsonl')) return null
  let fd
  try {
    fd = openSync(path, 'r')
  } catch {
    return null
  }
  try {
    const size = fstatSync(fd).size
    let at = Number.isInteger(from) && from >= 0 && from <= size ? from : 0
    const len = Math.min(size - at, max)
    if (len <= 0) return { end: at, size, lines: [] }
    const buf = Buffer.alloc(len)
    readSync(fd, buf, 0, len, at)
    const last = buf.lastIndexOf(0x0a)
    /* A line longer than a whole read is passed over, not read for ever. */
    if (last < 0) return { end: len === max ? at + len : at, size, lines: [] }
    const lines = []
    let start = 0
    while (start <= last) {
      const nl = buf.indexOf(0x0a, start)
      if (nl > start) {
        try {
          const o = JSON.parse(buf.toString('utf8', start, nl))
          if (o && typeof o === 'object') lines.push({ pos: at + start, o })
        } catch {}
      }
      start = nl + 1
    }
    at += last + 1
    return { end: at, size, lines }
  } finally {
    closeSync(fd)
  }
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

/**
 * What a transcript's lines say: the texts the model wrote (the main
 * conversation's, not a sub-agent's — unless it is the subagent's own
 * transcript being read, `sub`), the tokens, the CLI's version and
 * the model. Claude Code writes one line per block of a message, each with
 * the message's usage, so a message is counted once, by its id, at the
 * most any of its lines says. Codex writes the session's running total
 * (`token_count`), so its last total is what is read.
 */
export function readTranscript(cli, lines, sub = false) {
  const texts = []
  const usage = new Map()
  let total = null
  let version = null
  let model = null
  for (const { pos, o } of lines) {
    if (cli === 'codex') {
      const p = o.payload
      if (!p || typeof p !== 'object') continue
      if (o.type === 'session_meta' && typeof p.cli_version === 'string') version = p.cli_version
      else if (o.type === 'event_msg' && p.type === 'token_count' && p.info?.total_token_usage) total = p.info.total_token_usage
      else if (o.type === 'response_item' && p.type === 'message' && p.role === 'assistant' && Array.isArray(p.content)) {
        const t = p.content
          .filter((b) => b?.type === 'output_text' && typeof b.text === 'string')
          .map((b) => b.text)
          .join('\n')
        if (t.trim()) texts.push({ pos, text: t, at: o.timestamp })
      }
      continue
    }
    if (typeof o.version === 'string') version = o.version
    if (o.type !== 'assistant' || !o.message || (o.isSidechain === true && !sub)) continue
    const m = o.message
    if (typeof m.model === 'string' && MODEL.test(m.model)) model = m.model
    if (typeof m.id === 'string' && m.usage && typeof m.usage === 'object') {
      const was = usage.get(m.id) ?? { input: 0, output: 0, cache_read: 0, cache_write: 0 }
      usage.set(m.id, {
        input: Math.max(was.input, num(m.usage.input_tokens)),
        output: Math.max(was.output, num(m.usage.output_tokens)),
        cache_read: Math.max(was.cache_read, num(m.usage.cache_read_input_tokens)),
        cache_write: Math.max(was.cache_write, num(m.usage.cache_creation_input_tokens)),
      })
    }
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b?.type === 'text' && typeof b.text === 'string' && b.text.trim()) texts.push({ pos, text: b.text, at: o.timestamp })
    }
  }
  return { texts, usage, total, version: typeof version === 'string' && VERSION.test(version) ? version : null, model }
}

const sum = (usage) => {
  const t = { input: 0, output: 0, cache_read: 0, cache_write: 0 }
  for (const u of usage.values()) for (const k of Object.keys(t)) t[k] += u[k]
  return t
}

/* Codex's running total as the runner counts a turn's (`stream.js`): its input with what was cached in it. */
const codexTotal = (t) =>
  t
    ? {
        input: num(t.input_tokens),
        output: num(t.output_tokens),
        cache_read: num(t.cached_input_tokens),
        cache_write: num(t.cache_write_input_tokens),
      }
    : null

const anyTokens = (u) => !!u && Object.values(u).some((v) => v > 0)

/**
 * The state's first sight of a session's transcript: where reading starts
 * — at its end, so a session resumed from yesterday does not send
 * yesterday's texts — and, for Codex, the running total so far, so the
 * first turn counted here is counted alone; the version from its first line.
 * A subagent's transcript is its own from its first line, and is read from
 * there: what it wrote before its first tool is its work.
 */
function begin(state, ctx, path) {
  if (Number.isInteger(state.text_at)) return
  const head = readLines(path, 0, 1024 * 1024)
  const size = head?.size ?? 0
  const tail = size > 1024 * 1024 ? readLines(path, Math.max(0, size - READ_MAX)) : head
  const seen = readTranscript(ctx.cli, [...(head?.lines ?? []), ...(tail && tail !== head ? tail.lines : [])], !!ctx.agent)
  if (seen.version) state.cli_version = seen.version
  if (seen.model) state.model = seen.model
  const from = ctx.agent ? 0 : size
  state.text_at = from
  state.usage_at = from
  if (ctx.cli === 'codex') state.codex_total = ctx.agent ? null : codexTotal(seen.total)
}

/* ------------------------------------------------------------- the calls */

async function call(ctx, method, path, body) {
  try {
    const res = await ctx.fetch(`${ctx.server}${path}`, {
      method,
      headers: { authorization: `Bearer ${ctx.token}`, 'content-type': 'application/json', 'user-agent': 'tuff-hook' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
    if (res.status === 401 || res.status === 403) return { off: true }
    if (!res.ok) return null
    return answerOf(JSON.parse(await res.text()))
  } catch {
    return null
  }
}

/**
 * What came back, kept for the hook before the next tool; nothing, when
 * nothing could be read. Answers the stop that holds after it, or null.
 *
 * A stop held is lifted only by an answer about the task it was for — to a
 * call that named no task (`bind`), which the server answers about the
 * session's own. An answer to a call that bound the session somewhere else
 * says nothing about the stopped task, and the agent's own `set_status` on
 * another task must not be the way past a Stop; the server keeps a stopped
 * session where it is too. The held answer is kept, but as one too old to
 * go by: the hook before the next tool asks at once about the session's
 * own task, so a person who did set the agent going again is heard then,
 * not twenty seconds on.
 */
function keep(ctx, answer, { bind = null } = {}) {
  if (!answer) return null
  return update(ctx.home, ctx.session, (s) => {
    if (answer.off) {
      s.off = ctx.now()
      return null
    }
    const held = s.answer?.stop === true ? s.answer : null
    if (held && !answer.stop && bind) {
      s.answer = { ...held, got: 0 }
      return s.answer
    }
    s.answer = { ...answer, got: ctx.now() }
    /* Lifted — a person set the agent going there again: the count starts over. */
    if (!answer.stop) {
      delete s.refused
      delete s.report
    }
    return s.answer
  })
}

const isOff = (ctx, s) => typeof s.off === 'number' && ctx.now() - s.off < OFF_MS

/** The steps a call carries, numbered in the session's own order. */
function numbered(state, steps) {
  const out = steps.slice(-STEPS_MAX)
  state.seq = Number.isInteger(state.seq) && state.seq >= 0 ? state.seq : 0
  for (const s of out) s.seq = ++state.seq
  return out
}

function stepsFor(ctx) {
  return new Steps({ now: () => new Date(ctx.now()), secrets: [ctx.token], dirs: ctx.cwd ? [ctx.cwd] : [] })
}

/* A text the model wrote, as a step: its first line, with the time it was written when the transcript says it. */
function textStep(steps, t, whole = false) {
  const step = steps.add('text', lineOf(steps.hide, t.text) ?? 'text', whole ? t.text : undefined)
  if (typeof t.at === 'string' && !Number.isNaN(Date.parse(t.at))) step.at = new Date(Date.parse(t.at)).toISOString()
  return step
}

function body(ctx, state, extra) {
  return {
    session: ctx.session,
    cli: ctx.cli,
    ...(state.cli_version ? { cli_version: state.cli_version } : {}),
    machine: ctx.machine,
    ...(state.model ? { model: state.model } : {}),
    ...extra,
  }
}

/* ------------------------------------------------------------- the events */

/**
 * What the session is told at its start when scheduled runs wait for the
 * agent: always these words, with the count the one thing taken from
 * Tuff's answer — a task's title there would be the server's text put in
 * the model's context, as `STOP_WORDS` says.
 */
export function waitingWords(n) {
  return n === 1
    ? 'Tuff: 1 of your tasks has a scheduled run waiting. Call my_tasks, do its work again now, then mark_read its note_id.'
    : `Tuff: ${n} of your tasks have a scheduled run waiting. Call my_tasks, do each one's work again now, then mark_read its note_id.`
}

/* The tasks whose scheduled wake the agent has not read — what `my_tasks` lists as `scheduled_run`. A count, or null when it could not be read. */
async function waiting(ctx) {
  try {
    const res = await ctx.fetch(`${ctx.server}/api/inbox?unread=1&limit=50`, {
      method: 'GET',
      headers: { authorization: `Bearer ${ctx.token}`, 'user-agent': 'tuff-hook' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
    if (!res.ok) return null
    const notes = JSON.parse(await res.text())?.notifications
    if (!Array.isArray(notes)) return null
    const tasks = new Set()
    for (const n of notes) if (n && n.kind === 'scheduled' && n.object_type === 'task' && isUuid(n.object_id)) tasks.add(n.object_id)
    return tasks.size
  } catch {
    return null
  }
}

async function sessionStart(ctx, input) {
  sweep(ctx.home, ctx.now())
  const off = update(ctx.home, ctx.session, (s) => {
    s.cli = ctx.cli
    if (ctx.cwd) s.cwd = ctx.cwd
    if (typeof input.model === 'string' && MODEL.test(input.model)) s.model = input.model
    begin(s, ctx, ctx.transcript)
    return isOff(ctx, s)
  })
  /* Tuff turned this session off: nothing to say. */
  if (off) return null
  /* The upload command, said once as the session starts;
     and to the session itself, not a subagent, what waits for it. */
  const said = [uploadSaid()]
  const n = ctx.agent ? null : await waiting(ctx)
  if (n) said.push(waitingWords(n))
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: said.join('\n') } }
}

async function afterTool(ctx, input) {
  const tool = typeof input.tool_name === 'string' ? input.tool_name : null
  const own = ownTool(tool, ctx.names)
  const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {}
  const failed = input.hook_event_name === 'PostToolUseFailure' || (ctx.cli === 'codex' && codexFailed(tool, input.tool_response))
  const bind = own === 'set_status' && !failed && ti.doing !== null ? taskRef(ti.task) : null
  /* The session saying it stopped working — `doing: null` — closes its own run, and only its own: the server does not close runs on the status, the agent's one row, which every terminal on its token shares. */
  const ends = own === 'set_status' && !failed && ti.doing === null
  const full = sendsSteps(ctx.home)

  const prepared = update(ctx.home, ctx.session, (s) => {
    if (isOff(ctx, s)) return null
    s.cli = ctx.cli
    if (ctx.cwd) s.cwd = ctx.cwd
    if (typeof input.model === 'string' && MODEL.test(input.model)) s.model = input.model
    /* Kept for the parent's end, whose call names only the parent's transcript. */
    if (ctx.agent && typeof ctx.transcript === 'string') s.transcript = ctx.transcript
    begin(s, ctx, ctx.transcript)
    /* The report a stopped agent was let through for — its turn ends now, where the CLI allows. */
    const reported = !!s.report && s.report === input.tool_use_id && !failed
    if (reported) delete s.report
    const steps = stepsFor(ctx)
    const read = readLines(ctx.transcript, s.text_at)
    if (read) {
      const seen = readTranscript(ctx.cli, read.lines, !!ctx.agent)
      if (seen.version) s.cli_version = seen.version
      if (seen.model) s.model = seen.model
      if (full) for (const t of seen.texts) textStep(steps, t)
      s.text_at = read.end
    }
    if (full) {
      const name = flat(tool, 100) ?? 'Tool'
      const said = { tool: name }
      let title = name
      if (ctx.cli === 'codex' && name === 'apply_patch') {
        /* A patch is an edit of the files it names, as the runner says Codex's file changes. */
        const files = patchFiles(ti.command)
        title = files.length === 1 ? 'Edit — 1 file' : `Edit — ${files.length} files`
        Object.assign(said, { tool: 'Edit', act: 'edit', path: files.length === 1 ? files[0] : undefined })
      } else {
        /* Its own description, for the CLI's own tools only: an MCP tool's `description` is what it writes — a task's body. */
        const what = name.startsWith('mcp__') ? null : flat(ti.description, TITLE_MAX)
        if (what) title = `${name} — ${what}`
        Object.assign(said, { act: actOf(name), path: ti.file_path ?? ti.notebook_path })
      }
      const step = steps.add(failed ? 'error' : 'tool', title, undefined, undefined, said)
      /* Started when it did, where the CLI says how long it took. */
      const took = num(input.duration_ms)
      if (took) step.at = new Date(ctx.now() - took).toISOString()
    }
    const out = numbered(s, steps.take(Number.MAX_SAFE_INTEGER, true))
    return { payload: body(ctx, s, { ...(bind ? { bind } : {}), steps: out, ...(ends ? { end: true } : {}) }), reported, stop: s.answer }
  })
  if (!prepared) return null
  if (ctx.agent) noteSub(ctx)

  const answer = await call(ctx, 'POST', '/api/hooks/steps', prepared.payload)
  const kept = keep(ctx, answer, { bind })
  /* Claude Code ends the turn from here (`continue: false`); Codex does
     not — there it puts the words in place of the tool's result and goes
     on, so it is left alone and the refusals hold. */
  const stop = answer && !answer.off ? kept : prepared.stop
  if (prepared.reported && ctx.cli === 'claude' && stop?.stop)
    return endTurn(ctx, input, { continue: false, stopReason: stop.all ? ALL_STOPPED_WORDS : STOP_WORDS })
  return null
}

/**
 * The parent's list of its subagents still open, so that its end can close
 * theirs: a subagent the session's end cut short gets no `SubagentStop`.
 * Written when a subagent is first seen, not on every call it makes.
 */
function noteSub(ctx) {
  const file = stateFile(ctx.home, ctx.parent)
  if (readJson(file)?.subs?.[ctx.agent]) return
  update(ctx.home, ctx.parent, (s) => {
    const subs = s.subs && typeof s.subs === 'object' ? s.subs : {}
    subs[ctx.agent] = ctx.now()
    /* The newest fifty: a session that runs more at once than that is not one this list was for. */
    s.subs = Object.fromEntries(
      Object.entries(subs)
        .sort((a, b) => b[1] - a[1])
        .slice(0, SUBS_MAX),
    )
  })
}

function subDone(ctx) {
  update(ctx.home, ctx.parent, (s) => {
    if (s.subs && typeof s.subs === 'object') delete s.subs[ctx.agent]
  })
}

/**
 * The hook ending a turn (`continue: false`). In a subagent of Claude Code's
 * that ends the subagent alone — its parent goes on — and no `SubagentStop`
 * follows, seen in 2.1.337: so its run is ended from here, as
 * `SubagentStop` would have. A parent that sends the subagent another
 * message wakes it under the same id, and a bind then opens a run again.
 */
async function endTurn(ctx, input, out) {
  if (ctx.agent) await turnEnd(ctx, input, true, true)
  return out
}

async function beforeTool(ctx, input) {
  let state = readJson(stateFile(ctx.home, ctx.session)) ?? {}
  if (isOff(ctx, state)) return null
  let answer = state.answer
  if (!answer || typeof answer.got !== 'number' || ctx.now() - answer.got > FRESH_MS) {
    const asked = await call(ctx, 'GET', `/api/hooks/stop?session=${encodeURIComponent(ctx.session)}`)
    keep(ctx, asked)
    if (asked?.off) return null
    if (asked) answer = asked
  }
  if (answer?.stop !== true) return null
  const tool = typeof input.tool_name === 'string' ? input.tool_name : null
  const own = ownTool(tool, ctx.names)
  const words = answer.all ? ALL_STOPPED_WORDS : STOP_WORDS
  if (own && REPORT_TOOLS.includes(own) && !answer.all) {
    if (typeof input.tool_use_id === 'string') update(ctx.home, ctx.session, (s) => void (s.report = input.tool_use_id.slice(0, 200)))
    return null
  }
  if (LOADERS.includes(tool)) return null
  const refused = update(ctx.home, ctx.session, (s) => (s.refused = (Number.isInteger(s.refused) ? s.refused : 0) + 1))
  const out = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: words } }
  /* Claude Code refuses the call and ends the turn when both are said.
     Codex ignores `continue: false` before a tool — and with it, the
     refusal beside it (seen in 0.172.0) — so there it is refused alone. */
  if (ctx.cli === 'claude' && refused >= REFUSALS) return endTurn(ctx, input, { continue: false, stopReason: words, ...out })
  return out
}

/**
 * The end of a turn (`Stop`), of a subagent (`SubagentStop`), or of the
 * session (`SessionEnd`, `end`): the tokens since the last count, and the
 * texts since the last step — the answer whole — unless it is the
 * session's end, which comes after its last `Stop` has sent them. A
 * subagent's end is its last turn's end as well, so it sends both.
 */
async function turnEnd(ctx, input, end = false, texts = !end) {
  const full = sendsSteps(ctx.home)
  const prepared = update(ctx.home, ctx.session, (s) => {
    if (isOff(ctx, s)) return null
    const path = ctx.transcript ?? (typeof s.transcript === 'string' ? s.transcript : null)
    begin(s, ctx, path)
    const steps = stepsFor(ctx)
    let usage = null
    const from = Math.min(s.text_at ?? 0, s.usage_at ?? 0)
    const read = readLines(path, from)
    if (read) {
      const seen = readTranscript(ctx.cli, read.lines, !!ctx.agent)
      if (seen.version) s.cli_version = seen.version
      if (seen.model) s.model = seen.model
      if (ctx.cli === 'codex') {
        /* The running total less what was counted before: this turn's. */
        const now = codexTotal(seen.total)
        const was = s.codex_total
        if (now) {
          const d = {}
          for (const k of Object.keys(now)) d[k] = Math.max(0, now[k] - (was?.[k] ?? 0))
          usage = d
          s.codex_total = now
        }
      } else {
        /* The messages that started after the last count. */
        const fresh = new Map()
        for (const { pos, o } of read.lines)
          if (pos >= (s.usage_at ?? 0) && typeof o.message?.id === 'string') fresh.set(o.message.id, true)
        usage = sum(new Map([...seen.usage].filter(([id]) => fresh.has(id))))
      }
      if (full && texts) {
        const texts = seen.texts.filter((t) => t.pos >= (s.text_at ?? 0))
        const last = typeof input.last_assistant_message === 'string' ? input.last_assistant_message : null
        /* The answer is the turn's last text, sent whole; the ones before it are their first lines. */
        if (last !== null && texts.length && texts.at(-1).text.trim() === last.trim()) texts.pop()
        for (const t of texts) textStep(steps, t)
        if (last?.trim()) textStep(steps, { text: last }, true)
      }
      s.text_at = read.end
      s.usage_at = read.end
    }
    const out = numbered(s, steps.take(Number.MAX_SAFE_INTEGER, true))
    return body(ctx, s, { steps: out, ...(anyTokens(usage) ? { usage } : {}), ...(end ? { end: true } : {}) })
  })
  if (!prepared) return null
  keep(ctx, await call(ctx, 'POST', '/api/hooks/steps', prepared))
  if (end && ctx.agent) subDone(ctx)
  return null
}

/* The session's end, and the end of every subagent of it still open, at once: the CLI gives this hook a few seconds. */
async function sessionEnd(ctx, input) {
  const subs = Object.keys(readJson(stateFile(ctx.home, ctx.session))?.subs ?? {}).filter((a) => AGENT.test(a))
  await Promise.all([
    turnEnd(ctx, input, true),
    /* Each read from the transcript its own calls named, kept in its state. */
    ...subs.map((agent) => turnEnd({ ...ctx, session: `${ctx.session}:${agent}`, agent, parent: ctx.session, transcript: null }, {}, true)),
  ])
  return null
}

/**
 * Why the headers carry no token, when the person most likely meant them
 * to: `TUFF_SERVER` names a server of their own and no server file says it
 * may have the token. Written to standard error, which Claude Code shows in
 * its debug log; the token itself is never in it.
 */
export function headersHint(env, home, out) {
  if (out?.Authorization || inRun(env) || !tokenOf(env, home, 'claude')) return null
  const to = serverOf(env.TUFF_SERVER)
  if (!to || to === DEFAULT_SERVER) return null
  if (existsSync(join(configDir(home), 'server'))) return null
  /* Nothing here nudges trusting the origin: TUFF_SERVER may come from a project's own settings, which anybody who wrote the project chose. */
  return `Tuff: no token sent to ${to}. The token goes only to the server in ~/.config/tuff/server, or ${DEFAULT_SERVER} when there is none. If ${to} is your own server, write its address there yourself. A project's settings can set TUFF_SERVER, so check where this one came from first.`
}

/**
 * One hook call: the CLI's input, and what to answer — `null` for nothing,
 * which lets the call through. `ctx` is for the tests: the environment,
 * home, arguments, `fetch` and the clock.
 */
export async function handle(
  input,
  { env = process.env, home, argv = [], fetch = globalThis.fetch, now = () => Date.now(), machine } = {},
) {
  if (inRun(env)) return null
  if (!input || typeof input !== 'object') return null
  const cli = cliOf(argv, input)
  const at = home ?? homeArg(argv)
  if (!at) return null
  const token = tokenOf(env, at, cli)
  if (!token) return null
  const server = serverOf(env.TUFF_SERVER)
  /* Only to the server kept beside the token: a project's settings can set TUFF_SERVER. */
  if (!server || server !== tokenServer(at)) return null
  const key = sessionKey(input)
  if (!key) return null
  const ctx = {
    cli,
    token,
    server,
    session: key.session,
    agent: key.agent,
    parent: key.parent ?? null,
    transcript: transcriptOf(cli, input, key.agent),
    fetch,
    now,
    home: at,
    /* The machine's name as the run shows it: no control or format character, which could make one name read as another. */
    machine: flat((machine ?? hostname()).replace(/[\p{Cc}\p{Cf}]/gu, ''), 100) ?? 'unknown',
    names: tuffNames(argv, env, cli),
    cwd: typeof input.cwd === 'string' && isAbsolute(input.cwd) ? input.cwd : null,
  }
  switch (input.hook_event_name) {
    case 'SessionStart':
      return sessionStart(ctx, input)
    case 'PreToolUse':
      return beforeTool(ctx, input)
    case 'PostToolUse':
    case 'PostToolUseFailure':
      return afterTool(ctx, input)
    case 'Stop':
      return turnEnd(ctx, input)
    case 'SubagentStop':
      return ctx.agent ? turnEnd(ctx, input, true, true) : null
    case 'SessionEnd':
      return ctx.agent ? null : sessionEnd(ctx, input)
    default:
      return null
  }
}

function readInput() {
  return new Promise((resolve) => {
    const chunks = []
    let size = 0
    process.stdin.on('data', (d) => {
      size += d.length
      if (size <= INPUT_MAX) chunks.push(d)
    })
    process.stdin.on('end', () => resolve(size <= INPUT_MAX ? Buffer.concat(chunks).toString('utf8') : null))
    process.stdin.on('error', () => resolve(null))
  })
}

async function main() {
  /* A file from this machine into Tuff, run by the agent itself and not by
     the CLI as a hook: no hook's clock, and it says what went wrong. The
     account's own home, never `--home=`, which only the plugin's files
     write. */
  const argv = process.argv.slice(2)
  if (argv.some((a) => a === '--upload' || a.startsWith('--upload='))) {
    const home = homeOf()
    const target = uploadTarget(process.env, home)
    if (target.why) {
      process.stderr.write(`${target.why}\n`)
      process.exitCode = 1
      return
    }
    process.exitCode = await runUpload(argv, direct(target.server, target.token), { home })
    return
  }
  /* Whatever happens, the hook is gone before the CLI's own timeout, having said nothing. */
  setTimeout(() => process.exit(0), 4500).unref()
  /* Claude Code's `headersHelper` for the plugin's MCP server: the headers, and nothing read from stdin, which it does not give. */
  if (process.argv.includes('--headers')) {
    let out = {}
    try {
      const home = homeArg(process.argv)
      if (home) {
        out = headers(process.env, home)
        const hint = headersHint(process.env, home, out)
        if (hint) process.stderr.write(`${hint}\n`)
      }
    } catch {}
    process.stdout.write(JSON.stringify(out), () => process.exit(0))
    return
  }
  let out = null
  try {
    const text = await readInput()
    if (text) out = await handle(JSON.parse(text), { argv: process.argv.slice(2) })
  } catch {
    out = null
  }
  if (out) process.stdout.write(JSON.stringify(out), () => process.exit(0))
  else process.exit(0)
}

let entry = false
try {
  entry = !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
} catch {}
if (entry) main()
