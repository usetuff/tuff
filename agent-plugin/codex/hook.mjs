#!/usr/bin/env node
// Built by agent-plugin/build.mjs from the runner's runner/src/hook.js and the modules it imports.
// Do not edit: change the runner and build again (node agent-plugin/build.mjs).
import * as __node_fs from 'node:fs'
import * as __node_os from 'node:os'
import * as __node_path from 'node:path'
import * as __node_url from 'node:url'

/* ---- runner/src/basics.js */
const __basics_js = (() => {

/**
 * The few checks the runner and the CLI hooks (`hook.js`) both make, in a
 * module that imports nothing: the plugins carry a built copy of the hook
 * and of what it imports (`agent-plugin/build.mjs`), and that copy should
 * not drag the runner's approvals and prompt-building in with it.
 */

const DEFAULT_SERVER = 'https://usetuff.com'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isUuid = (v) => typeof v === 'string' && UUID.test(v)

/** Claude Code's and Codex's session ids are both UUIDs. */
const sessionId = (v) => (isUuid(v) ? v.toLowerCase() : null)

const isLocalHost = (host) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost')

/**
 * One field people wrote, made safe to stand in a prompt — and on a
 * terminal — as data: control characters gone (an escape sequence in a
 * title would otherwise draw on the person's terminal), every run of
 * whitespace one space, no quotes or backticks to close a quotation early,
 * and short. The server's `flat` in `server/src/webhooks.ts` does the same
 * for a routine's text, less the control characters, which a routine never
 * prints.
 */
function flat(v, max = 200) {
  if (typeof v !== 'string') return null
  const t = v
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/["'`‘’‚‛“”„‟′″«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim()
  return t || null
}
return { DEFAULT_SERVER, isUuid, sessionId, isLocalHost, flat }
})()

/* ---- runner/src/mask.js */
const __mask_js = (() => {

/**
 * Strings that look like secrets, masked in everything a run sends to Tuff:
 * a step's title and its detail. A model narrates what it reads — a `.env`
 * it opened, a key it found in a config — and whatever reaches a step is
 * read by everybody who can see the task. This is a net under the rule
 * that a tool's output stays on the machine, not a replacement for it: a
 * secret with no recognisable shape goes through.
 */

const MASK = '•••'

/** What a step's detail says in place of a secrets file's contents (`secretsFile`). */
const NOT_SENT = 'Not sent: a secrets file'

/* A private key, a certificate — anything PEM-armoured, to its end line or
   to the end of the text when the end line was cut off. */
const PEM = /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?(?:-----END [A-Z0-9 ]+-----|$)/g

/* Keys by their prefix: Anthropic and OpenAI, GitHub's tokens, Slack's,
   AWS's access key ids, Tuff's own, GitLab's, Stripe's keys and webhook
   secrets, Google's API keys, npm's, Hugging Face's, SendGrid's, and
   anything JWT-shaped. Each with enough after the prefix that a word like
   `sk-learn`, `tuff_agent` or `hf_hub` is left alone. */
const PREFIXED = new RegExp(
  [
    'sk-ant-[A-Za-z0-9_-]{8,}',
    'sk-[A-Za-z0-9_-]{16,}',
    'gh[opsur]_[A-Za-z0-9]{16,}',
    'github_pat_[A-Za-z0-9_]{16,}',
    'xox[abposr]-[A-Za-z0-9-]{8,}',
    'xapp-[A-Za-z0-9-]{16,}',
    'AKIA[0-9A-Z]{16}',
    'tuff_[A-Za-z0-9_-]{16,}',
    'tok_[A-Za-z0-9_-]{16,}',
    'glpat-[A-Za-z0-9_-]{16,}',
    '[sr]k_(?:live|test)_[A-Za-z0-9]{16,}',
    'whsec_[A-Za-z0-9+/=_-]{16,}',
    'AIza[0-9A-Za-z_-]{35}',
    'npm_[A-Za-z0-9]{36}',
    'hf_[A-Za-z0-9]{20,}',
    'SG\\.[A-Za-z0-9_-]{16,}\\.[A-Za-z0-9_-]{16,}',
    'eyJ[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}',
  ]
    .map((p) => `(?<![A-Za-z0-9_-])${p}`)
    .join('|'),
  'g',
)

/* The words a secret's name has in it. The long ones anywhere in the name
   (`DB_PASSWORD`, `stripeSecretKey`); the short ones only as a word of it
   (`DB_PASS`, `auth`, `PRIVATE_X`, `credentials`), so `author`, `compass`
   and `bypass` name nothing secret. */
const NAMED = `KEY|SECRET|TOKEN|PASSWORD|PASSWD|(?<![A-Za-z])(?:PASS|PWD|AUTH|PRIVATE|CREDENTIALS?)(?![A-Za-z])`
const NAME = `[A-Za-z0-9_.-]{0,64}(?:${NAMED})[A-Za-z0-9_.-]{0,64}`

/* A value that says nothing — a switch, an empty word, a small count, a
   type in code — is left as it is: `private=true`, `"max_tokens": 4096`
   and `password: string;` hide nothing. */
const PLAIN =
  /^(?:true|false|null|nil|none|yes|no|on|off|undefined|\d{1,5}|string|number|boolean|bigint|any|unknown|object|never|void|str|int|bool|bytes)$/i
const hidden = (v) => (PLAIN.test(v) ? v : MASK)

/* `NAME=value`, `export NAME=value`, `?api_key=value`: a name with one of
   the words in it, an equals sign, and the value up to a space, a quote or
   a separator. */
const ASSIGNED = new RegExp(`(\\b${NAME}[ \\t]*=[ \\t]*)(["']?)([^\\s"'&,;]+)`, 'gi')

/* `"name": "value"`, as JSON and most config files write it. */
const QUOTED = new RegExp(`("[^"\\n]{0,64}(?:${NAMED})[^"\\n]{0,64}"[ \\t]*:[ \\t]*")([^"\\n]*)(")`, 'gi')

/* `password: hunter2`, `db_pass: 'x y'`, `'secret': abc,` — YAML, a
   header, a dict: the value quoted, or one word that ends its line or is
   followed by a separator. Prose with a colon in it — *the key: it opens
   the door* — goes on past its first word, and is left alone. */
const COLON = new RegExp(
  `(\\b${NAME}["']?[ \\t]*:[ \\t]*)(?:(["'])([^"'\\n]+)\\2|(?![:/])([^\\s"',;{}\\[\\]]+)(?=[ \\t]*(?:[,;}\\]#"']|$)))`,
  'gim',
)

/* `Authorization: Bearer …` and `Basic …`, wherever a header was printed.
   A bare `Basic` takes only what looks like base64 — a digit, a sign, or
   a capital after a small letter in it — so *Basic instructions* stays. */
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/-]{8,}=*/g
const BASIC_HEADER = /(\bauthorization["']?[ \t]*[:=][ \t]*["']?basic[ \t]+)[A-Za-z0-9+/]+={0,2}/gi
const BASIC = /\b(Basic[ \t]+)(?=[A-Za-z0-9+/]*(?:[0-9+/=]|[a-z][A-Z]))[A-Za-z0-9+/]{8,}={0,2}/g

/* `x-api-key: …`, `api-key: …`, as a header, quoted or not. */
const API_KEY_HEADER = /(\b(?:x-)?api-?key["']?[ \t]*:[ \t]*["']?)[^\s"',;]+/gi

/* `scheme://user:password@host` — a database's, a broker's, a git
   remote's: the password goes, the user and the host stay. */
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:)[^@\s/]+@/gi

/* The names are bounded so that a long line with no `=` in it costs little
   to search, and the stream reader cuts a text to a few kilobytes before
   it is searched at all. */

/* A secret the runner knows by its value — the agent's own token — is
   masked wherever it appears whole, whatever its shape; and in a text cut
   short, so is the start of one left at its very end. Shorter than this a
   value is no secret worth the search, and masking it would eat words. */
const EXACT_MIN = 8
const TAIL_MIN = 4

function exactly(s, secrets, cut) {
  let out = s
  for (const x of secrets) {
    if (typeof x !== 'string' || x.length < EXACT_MIN) continue
    out = out.split(x).join(MASK)
    if (!cut) continue
    for (let k = Math.min(x.length - 1, out.length); k >= TAIL_MIN; k--) {
      if (out.endsWith(x.slice(0, k))) {
        out = out.slice(0, -k) + MASK
        break
      }
    }
  }
  return out
}

/**
 * The text without terminal escapes — a whole CSI sequence (a colour, the
 * cursor), an OSC one (a window title, a link) — and without any other
 * control character, a line's end and a tab kept. Done before masking: a
 * secret split by a colour code passes the mask in pieces, and would be
 * glued back together if the codes were taken out after it.
 */
function plain(s) {
  if (typeof s !== 'string') return s
  return s
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g, '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
}

/**
 * The text with every secret-looking string in it replaced by `•••`, and
 * each of `secrets` — exact values, such as the agent's own token — too.
 * `cut` says the text was cut short of where it ended.
 */
function mask(s, secrets = [], { cut = false } = {}) {
  if (typeof s !== 'string' || !s) return s
  return exactly(s, Array.isArray(secrets) ? secrets : [], cut)
    .replace(PEM, MASK)
    .replace(URL_CREDENTIALS, (_, a) => `${a}${MASK}@`)
    .replace(QUOTED, (_, a, v, z) => (v ? `${a}${hidden(v)}${z}` : `${a}${z}`))
    .replace(BASIC_HEADER, (_, a) => `${a}${MASK}`)
    .replace(API_KEY_HEADER, (_, a) => `${a}${MASK}`)
    .replace(ASSIGNED, (_, a, q, v) => `${a}${q}${hidden(v)}`)
    .replace(COLON, (_, a, q, v, w) => (q ? `${a}${q}${hidden(v)}${q}` : `${a}${hidden(w)}`))
    .replace(BEARER, (_, a) => `${a}${MASK}`)
    .replace(BASIC, (_, a) => `${a}${MASK}`)
    .replace(PREFIXED, MASK)
}

/* Files that hold secrets and little else, by their name: their contents
   are not sent at all, masked or not. */
const SECRET_NAMES = new Set(['.npmrc', '.netrc', '.pgpass', 'credentials', 'credentials.json'])

/**
 * Whether a path a tool was given — a Read's or an Edit's `file_path` —
 * names a secrets file: `.env` and `.env.*` but for `.env.example` and
 * `.env.sample`, which are written to be read; `*.pem`, `*.key`; an
 * `id_*` key under `.ssh` (not its `.pub`), and `id_rsa` or `id_ed25519`
 * wherever it is; `.npmrc`, `.netrc`, `.pgpass`, `credentials`,
 * `credentials.json`, `*.tfvars`. Only a path from a tool's own input: a
 * shell command is never read for one.
 */
function secretsFile(path) {
  if (typeof path !== 'string' || !path) return false
  const parts = path.split(/[\\/]+/).filter(Boolean)
  const name = (parts.at(-1) ?? '').toLowerCase()
  if (!name) return false
  if (name === '.env') return true
  if (name.startsWith('.env.')) return name !== '.env.example' && name !== '.env.sample'
  if (SECRET_NAMES.has(name)) return true
  if (/\.(?:pem|key|tfvars|tfvars\.json)$/.test(name)) return true
  if (name === 'id_rsa' || name === 'id_ed25519') return true
  return name.startsWith('id_') && !name.endsWith('.pub') && parts.slice(0, -1).some((p) => p.toLowerCase() === '.ssh')
}
return { MASK, NOT_SENT, plain, mask, secretsFile }
})()

/* ---- runner/src/stream.js */
const __stream_js = (() => {
const { isAbsolute, relative, resolve, sep } = __node_path
const { flat, sessionId } = __basics_js
const { mask, NOT_SENT, plain, secretsFile } = __mask_js
/**
 * Reading a CLI's stream, line by line, into steps: a thought, a tool's
 * name with its own description (*Bash — Run the tests*), the text of an
 * answer, an error. A command's output, a file's contents and a tool's
 * input beyond its description stay on the machine — they carry code,
 * paths and keys from `.env` — and so does what the model says along the
 * way beyond its first line: a thought is sent as its first line, cut to
 * 120, and so is a text that is not the last; only the final answer goes
 * whole. The model narrates what it reads, so a thought can quote the
 * `.env` it just opened.
 *
 * Full steps send all of it — every thought and text whole, and each
 * tool's output (what a command printed, a file read, a search's results,
 * an edit's diff) — each cut to 4 KB with a line saying so. They are
 * turned on by the machine alone: `"send_output": true` in the settings
 * file for `npx`, or the Mac app's *Show full steps* for one agent, which
 * the app hands over in its own messages (`runner-entry.js`). Never by
 * the server: nothing in a claim reaches `sendOutput`. Whatever is sent
 * has terminal escapes taken out and then secret-looking strings masked,
 * and the agent's own token by its value (`mask.js`); a tool given a
 * secrets file — a Read of `.env` — sends no detail but a line saying so.
 */



const TITLE_MAX = 200
const THOUGHT_MAX = 120
/* The server takes a detail of up to 16 384 characters and keeps 4 096 of
   it (`server/src/http/runner.ts`): this is what it keeps. */
const DETAIL_MAX = 4096
/** The line a detail ends with when it was cut. */
const CUT_NOTE = '\n… cut'
/** The steps one run holds while Tuff cannot be reached, as many as the server keeps. */
const KEPT_MAX = 2000
const TOO_OLD = 'claude_code_version_too_old'

/** Cut to `max` characters without splitting a surrogate pair. */
function cut(s, max) {
  if (s.length <= max) return s
  let t = s.slice(0, max)
  if (/[\ud800-\udbff]$/.test(t)) t = t.slice(0, -1)
  return t
}

/* A text is cut to this before it is searched for secrets, so a long one
   costs little; what is past it is never sent anyway. */
const SEARCHED = DETAIL_MAX + 1024

/* What is read of a text before its escapes are taken out: a terminal's
   colours can make a few kilobytes of output many more, and what is past
   this is never sent. */
const STRIPPED = SEARCHED * 4

/**
 * A text as it is searched and sent: terminal escapes and control
 * characters out first (`plain`), so a secret split by a colour code is
 * whole when it is looked for; then cut short enough to search, and
 * secrets masked — those that look like one, and each of `secrets` by its
 * value. `cut` on the result says the text went on past what was kept.
 */
const hider = (secrets) => (s) => {
  if (typeof s !== 'string') return { text: s, cut: false }
  const p = plain(s.length > STRIPPED ? cut(s, STRIPPED) : s)
  const over = s.length > STRIPPED || p.length > SEARCHED
  return { text: mask(cut(p, SEARCHED), secrets, { cut: over }), cut: over }
}

/** A detail as it is shown: control characters gone, secrets masked, its lines kept, and a line saying so when it was cut. */
function detailOf(s, hide) {
  if (typeof s !== 'string') return undefined
  const h = hide(s)
  const t = h.text.trim()
  if (!t) return undefined
  if (!h.cut && t.length <= DETAIL_MAX) return t
  return `${cut(t, DETAIL_MAX - CUT_NOTE.length).trimEnd()}${CUT_NOTE}`
}

/** The first line that says something, without Markdown's marks, as a title — secrets masked first. */
function lineOf(hide, s, max = TITLE_MAX) {
  if (typeof s !== 'string') return null
  for (const line of hide(s).text.split('\n')) {
    const t = flat(line.replace(/^[\s#>*_-]+|[*_]+$/g, ''), max)
    if (t) return t
  }
  return null
}

/** The longest path a step carries; past it, none — a cut path names another file. */
const PATH_MAX = 300

/**
 * A file a tool touched, as a step may say it: relative to the run's
 * working folder or a folder added to it, with forward slashes — or
 * nothing, for a file outside them. Where a file is on the machine is the
 * machine's.
 */
function pathIn(p, dirs = []) {
  if (typeof p !== 'string' || !p.trim() || !dirs.length) return undefined
  for (const d of dirs) {
    if (typeof d !== 'string' || !d) continue
    const abs = isAbsolute(p) ? resolve(p) : resolve(d, p)
    const rel = relative(resolve(d), abs)
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) continue
    const out = rel.split(sep).join('/')
    return out.length <= PATH_MAX ? out : undefined
  }
  return undefined
}

/**
 * What a tool did, by its name, for the CLIs that name their tools —
 * Claude Code's, and the ones Antigravity says: ran a command, changed a
 * file, read one. Anything else is not said.
 */
function actOf(name) {
  /* An MCP tool is another program's, whatever its name says (`mcp__tuff__edit_doc`). */
  if (typeof name !== 'string' || name.startsWith('mcp__')) return undefined
  if (/^(Bash|Shell)$/.test(name) || /(^|_)(run_command|command|shell|terminal)($|_)/i.test(name)) return 'command'
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name) || /(^|_)(write|edit|replace|create_file|delete_file)($|_)/i.test(name))
    return 'edit'
  if (/^(Read|NotebookRead)$/.test(name) || /(^|_)(view_file|read_file)($|_)/i.test(name)) return 'read'
  return undefined
}

/**
 * The steps of one run, in order. With full steps a tool's step waits
 * for its output before it goes, and everything after it waits too, so
 * the steps still arrive in order; without them nothing waits. `secrets`
 * are values masked wherever they appear — the agent's own token.
 */
class Steps {
  constructor({ now = () => new Date(), secrets = [], dirs = [] } = {}) {
    this.dirs = dirs.filter((d) => typeof d === 'string' && d)
    this.list = []
    this.seq = 0
    this.tools = new Map()
    this.now = now
    this.last = null
    this.hide = hider(secrets.filter((s) => typeof s === 'string' && s))
  }

  /**
   * A step. `toolId` holds it until its output arrives (`resolve`);
   * `hold` holds it until `release` says whether it gets its detail.
   * A tool's step says its name, what it did (`act`) and, for a file
   * changed or read, the file inside the run's folders (`pathIn`).
   */
  add(kind, title, detail, toolId, { hold = false, tool, act, path } = {}) {
    const t = flat(this.hide(title).text, TITLE_MAX) ?? kind
    const step = { seq: ++this.seq, kind, title: t, at: this.now().toISOString() }
    const name = typeof tool === 'string' ? flat(this.hide(tool).text, 100) : null
    if (name) step.tool = name
    if (act === 'command' || act === 'edit' || act === 'read') {
      step.act = act
      const where = act === 'command' ? undefined : pathIn(path, this.dirs)
      const shown = where === undefined ? null : flat(this.hide(where).text, PATH_MAX)
      if (shown && shown === where) step.path = shown
    }
    const d = detailOf(detail, this.hide)
    if (d && d !== t) step.detail = d
    if (toolId !== undefined) {
      step.held = true
      this.tools.set(toolId, step)
    } else if (hold) step.held = true
    this.list.push(step)
    this.last = step
    /* A step that waits for an output never sent keeps every step after it
       here: the oldest go past what the server would keep anyway. */
    if (this.list.length > KEPT_MAX) this.list.splice(0, this.list.length - KEPT_MAX)
    return step
  }

  /** A tool's output arrived: it becomes the detail, when there is one, and the step may go. */
  resolve(toolId, output) {
    const step = this.tools.get(toolId)
    if (!step) return
    this.tools.delete(toolId)
    const d = detailOf(output, this.hide)
    if (d) step.detail = d
    step.held = false
  }

  /** A held step may go now — with `detail` as its detail, if given. */
  release(step, detail) {
    const d = detailOf(detail, this.hide)
    if (d && d !== step.title) step.detail = d
    step.held = false
  }

  /** Up to `max` steps from the front, stopping at one still waiting — unless the run is over. */
  take(max = 50, all = false) {
    const out = []
    while (out.length < max && this.list.length) {
      const s = this.list[0]
      if (s.held && !all) break
      this.list.shift()
      const { held, ...step } = s
      out.push(step)
    }
    return out
  }

  /** A batch the server did not take goes back to the front, for the next call. */
  putBack(batch) {
    this.list.unshift(...batch)
    /* The server keeps a run's last 2 000 steps; so does a runner that
       cannot reach it. */
    if (this.list.length > KEPT_MAX) this.list.splice(0, this.list.length - KEPT_MAX)
  }

  get pending() {
    return this.list.length
  }
}

/** A tool result's content, as text: Claude sends a string or a list of blocks. */
function resultText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return undefined
  return content
    .map((b) => (b?.type === 'text' && typeof b.text === 'string' ? b.text : b?.type === 'image' ? '[image]' : ''))
    .filter(Boolean)
    .join('\n')
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)

/* The ids of tools seen starting, kept to tell a completion from a tool
   seen only completed: the oldest forgotten past this many, so a run of
   a hundred thousand tools holds no more than these. */
const IDS_MAX = 4096
function remember(set, id) {
  set.add(id)
  if (set.size > IDS_MAX) set.delete(set.values().next().value)
}

/**
 * An edit's diff, from what Claude Code says it did beside the tool's
 * result (`tool_use_result.structuredPatch`): each hunk's head and its
 * lines, as `diff -u` writes them, without the file's path — where a file
 * is on the machine is the machine's. Stops once it is longer than will
 * be searched and sent.
 */
function patchText(r) {
  const hunks = r && typeof r === 'object' && Array.isArray(r.structuredPatch) ? r.structuredPatch : null
  if (!hunks) return undefined
  const out = []
  let size = 0
  for (const h of hunks) {
    if (!h || typeof h !== 'object' || !Array.isArray(h.lines)) continue
    const head = `@@ -${num(h.oldStart) ?? 0},${num(h.oldLines) ?? 0} +${num(h.newStart) ?? 0},${num(h.newLines) ?? 0} @@`
    for (const l of [head, ...h.lines]) {
      if (typeof l !== 'string') continue
      out.push(l)
      size += l.length + 1
      if (size > SEARCHED) return out.join('\n')
    }
  }
  return out.length ? out.join('\n') : undefined
}

/**
 * One reader per run. `line` takes each line of the CLI's standard output,
 * `stderr` its standard error; `outcome` says what the run came to, read
 * from what was seen.
 */
function reader(
  cli,
  { sendOutput = false, secrets = [], dirs = [], now, onUser = () => {}, onResult = () => {}, onTurn = () => {}, onTool = () => {} } = {},
) {
  const steps = new Steps({ now, secrets, dirs })
  /* `words`: the last text the model wrote, whole — a trial's answer. */
  const seen = {
    session: null,
    model: null,
    tokens: null,
    cost: undefined,
    result: false,
    isError: false,
    errorCode: null,
    failed: false,
    words: null,
  }
  /* Full steps, asked again at each step: the Mac app's switch can be
     turned off while a run goes, and what comes after it is sent as
     without. `sendOutput` is a boolean, or a function the runner reads
     the machine's setting through. */
  const full = typeof sendOutput === 'function' ? () => sendOutput() === true : () => sendOutput === true
  const firstLine = (s, max) => lineOf(steps.hide, s, max)
  const toolId = (id) => (full() && typeof id === 'string' ? id : undefined)
  /* The tools given a secrets file by their own input — a Read's or an
     Edit's `file_path` (`secretsFile`): their step stays, and its detail
     says the file was not sent, in place of what it holds. A command's
     text is never read for one. */
  const secretTools = new Set()
  const secretFor = (id, ...paths) => {
    if (typeof id === 'string' && paths.some(secretsFile)) remember(secretTools, id)
  }
  /* A tool's step that waited goes on its output, which is its detail only with full steps on. */
  const output = (id, out) => {
    const secret = secretTools.delete(id)
    steps.resolve(id, full() ? (secret ? NOT_SENT : out) : undefined)
  }
  const codexStarted = new Set()
  /* Claude Code's calls, by their id: the tool each is of. */
  const called = new Map()

  /* Claude Code's refusal of a version too old for the models is looked
     for only where Claude Code itself reports an error — its `result`, an
     `error` event, its standard error — never in what the model said or a
     tool returned, where anybody's comment could put the same words. */
  const tooOld = (...texts) => {
    for (const t of texts) {
      const s = typeof t === 'string' ? t : t && typeof t === 'object' ? JSON.stringify(t) : ''
      if (s.includes(TOO_OLD)) seen.errorCode = TOO_OLD
    }
  }

  /* A text the model wrote is held until it is known whether it was the
     last: the final answer is sent whole, any other text as its first line
     only. Held, it keeps every step after it waiting too, so the order
     stays. With full steps it is sent whole at once and nothing waits. */
  let lastText = null
  const settle = (final) => {
    if (!lastText) return
    steps.release(lastText.step, final ? lastText.text : undefined)
    lastText = null
  }
  const text = (s) => {
    settle(false)
    if (typeof s === 'string' && s.trim()) seen.words = s
    if (full()) steps.add('text', firstLine(s), s)
    else lastText = { step: steps.add('text', firstLine(s), undefined, undefined, { hold: true }), text: s }
  }
  /* A thought is its first line, cut to 120, as the title; with full steps the whole of it is the detail. */
  const thought = (s) => {
    settle(false)
    steps.add('thought', firstLine(s, THOUGHT_MAX), full() ? s : undefined)
  }

  function claude(o) {
    if (o.type === 'system' && o.subtype === 'init') {
      seen.session = sessionId(o.session_id) ?? seen.session
      if (typeof o.model === 'string') seen.model = o.model
      return
    }
    /* A sub-agent's own messages carry the tool call they belong to
       (`parent_tool_use_id`): they are inside a turn, never the start of one,
       and never a message of the runner's. */
    const main = o.parent_tool_use_id === undefined || o.parent_tool_use_id === null
    if (o.type === 'assistant' && o.message) {
      /* The model saying something: a turn is under way. */
      if (main) onTurn()
      if (!seen.model && typeof o.message.model === 'string') seen.model = o.message.model
      seen.session = sessionId(o.session_id) ?? seen.session
      for (const b of Array.isArray(o.message.content) ? o.message.content : []) {
        if (b?.type === 'thinking' && b.thinking) thought(b.thinking)
        else if (b?.type === 'text' && b.text) text(b.text)
        else if (b?.type === 'tool_use') {
          settle(false)
          const name = flat(b.name, 100) ?? 'Tool'
          if (typeof b.id === 'string') called.set(b.id, name)
          const what = flat(b.input?.description, TITLE_MAX)
          steps.add('tool', what ? `${name} — ${what}` : name, undefined, toolId(b.id), {
            tool: name,
            act: actOf(name),
            path: b.input?.file_path ?? b.input?.notebook_path,
          })
          secretFor(b.id, b.input?.file_path, b.input?.notebook_path)
        }
      }
      if (typeof o.error === 'string') {
        settle(false)
        steps.add('error', firstLine(o.error) ?? 'error')
      }
      return
    }
    if (o.type === 'user' && o.message) {
      settle(false)
      /* Every waiting step goes on its result, whatever the switch says
         now; an edit's result is its diff, when Claude Code says it. */
      const results = (Array.isArray(o.message.content) ? o.message.content : []).filter((b) => b?.type === 'tool_result')
      /* A message of the runner's own, echoed (`--replay-user-messages`):
         Claude Code took it in. Never a step — its words are people's. */
      if (!results.length) {
        if (!main) return
        const c = o.message.content
        const said =
          typeof c === 'string'
            ? c
            : Array.isArray(c) && c.length && c.every((b) => b?.type === 'text' && typeof b.text === 'string')
              ? c.map((b) => b.text).join('\n')
              : null
        onUser({ uuid: typeof o.uuid === 'string' ? o.uuid : null, text: said })
        return
      }
      const diff = results.length === 1 ? patchText(o.tool_use_result) : undefined
      /* A tool that ran, by its call: whether the guard was asked about it is the run's to say (`run.js`). */
      /* A command that ended with a code of its own is an error too, and it ran. Only calls seen in this stream: a session taken up again may tell of its old ones. */
      for (const b of results) {
        const name = called.get(b.tool_use_id)
        if (name && (b.is_error !== true || /^(Exit code \d|Command timed out)/.test(resultText(b.content) ?? '')))
          onTool(b.tool_use_id, name)
      }
      for (const b of results) output(b.tool_use_id, diff ?? resultText(b.content))
      return
    }
    if (o.type === 'result') {
      seen.result = true
      seen.isError = o.is_error === true || (typeof o.subtype === 'string' && o.subtype !== 'success')
      if (seen.isError) tooOld(o.result, o.error, o.errors)
      settle(!seen.isError)
      seen.session = sessionId(o.session_id) ?? seen.session
      /* One result a turn, and a message read after the last turn ended is
         a turn of its own. Each turn's `usage` is that turn's, so they add
         up; `total_cost_usd` is the process's so far (Claude Code's docs,
         "Cost tracking", streaming input), so the latest stands. */
      seen.cost = num(o.total_cost_usd) ?? seen.cost
      const u = o.usage ?? {}
      const t = seen.tokens ?? { input: 0, output: 0 }
      const add = (k, v) => (num(v) !== undefined ? { [k]: (t[k] ?? 0) + v } : {})
      seen.tokens = {
        input: t.input + (num(u.input_tokens) ?? 0),
        output: t.output + (num(u.output_tokens) ?? 0),
        ...(t.cache_read !== undefined ? { cache_read: t.cache_read } : {}),
        ...(t.cache_write !== undefined ? { cache_write: t.cache_write } : {}),
        ...add('cache_read', u.cache_read_input_tokens),
        ...add('cache_write', u.cache_creation_input_tokens),
      }
      if (o.modelUsage && typeof o.modelUsage === 'object') {
        const names = Object.keys(o.modelUsage)
        if (names.length && !seen.model) seen.model = names[0]
      }
      if (seen.isError) steps.add('error', firstLine(typeof o.result === 'string' ? o.result : '') ?? o.subtype ?? 'error')
      onResult()
      return
    }
    if (o.type === 'error') {
      tooOld(o.error, o.message)
      settle(false)
      steps.add('error', firstLine(o.error?.message ?? o.message) ?? 'error')
    }
  }

  /* Codex's `exec --json` events, from its `exec_events.rs`. A command's
     text is its input and stays here, as a Bash command does for Claude:
     the step says only that a command ran. */
  function codex(o) {
    if (o.type === 'thread.started') {
      seen.session = sessionId(o.thread_id) ?? seen.session
      return
    }
    if (o.type === 'turn.completed') {
      settle(true)
      const u = o.usage ?? {}
      const t = seen.tokens ?? { input: 0, output: 0, cache_read: 0 }
      t.input += num(u.input_tokens) ?? 0
      t.output += num(u.output_tokens) ?? 0
      t.cache_read = (t.cache_read ?? 0) + (num(u.cached_input_tokens) ?? 0)
      if (num(u.cache_write_input_tokens)) t.cache_write = (t.cache_write ?? 0) + u.cache_write_input_tokens
      seen.tokens = t
      seen.result = true
      return
    }
    if (o.type === 'turn.failed') {
      seen.failed = true
      tooOld(o.error)
      settle(false)
      steps.add('error', firstLine(o.error?.message) ?? 'The turn failed')
      return
    }
    if (o.type === 'error') {
      tooOld(o.message)
      settle(false)
      steps.add('error', firstLine(o.message) ?? 'error')
      return
    }
    const item = o.item
    if (!item || typeof item !== 'object') return
    /* Any item after a message means the message was not the last. */
    settle(false)
    const id = typeof item.id === 'string' ? item.id : undefined
    const started = o.type === 'item.started'
    const completed = o.type === 'item.completed'
    /* A command or an MCP call is a step when it starts, so the task shows
       what the agent is doing while it does it; one seen only completed
       becomes its step then. */
    const begin = (title, act) => {
      const said = { tool: title, act }
      if (started) steps.add('tool', title, undefined, toolId(id), said)
      else if (completed && !codexStarted.has(id)) steps.add('tool', title, undefined, toolId(id), said)
    }
    switch (item.type) {
      case 'reasoning':
        if (completed) thought(item.text)
        break
      case 'agent_message':
        if (completed) text(item.text)
        break
      case 'command_execution':
        begin('Shell', 'command')
        if (completed) output(id, item.aggregated_output)
        break
      case 'mcp_tool_call':
        begin(`mcp__${flat(item.server, 40) ?? 'server'}__${flat(item.tool, 60) ?? 'tool'}`)
        if (completed) output(id, item.error?.message ?? resultText(item.result?.content))
        break
      case 'file_change':
        if (completed) {
          const n = Array.isArray(item.changes) ? item.changes.length : 0
          steps.add('tool', n === 1 ? 'Edit — 1 file' : `Edit — ${n} files`, undefined, undefined, {
            tool: 'Edit',
            act: 'edit',
            path: n === 1 ? item.changes[0]?.path : undefined,
          })
        }
        break
      case 'web_search':
        if (completed) steps.add('tool', 'Web search', undefined, undefined, { tool: 'Web search' })
        break
      case 'error':
        if (completed) steps.add('error', firstLine(item.message) ?? 'error')
        break
    }
    if (started && id) remember(codexStarted, id)
  }

  /* Antigravity's `--output-format stream-json`, as 1.5.18 writes it: an
     `init` with the conversation's id; `step_update`s, each one step by
     its index — an `agent_response` whose text comes as `text_delta`s
     until it is DONE, a `tool` ACTIVE then DONE or ERROR, with its name
     and `tool_info` (its parameters, output or error); and a `result`
     with `status`, the `response` and `usage`. It says no thoughts, only
     how many tokens they took, and no model. An MCP call is
     `call_mcp_tool` with its server and tool among the parameters, which
     the step is named by, as Codex's are; every other parameter — a
     command, a path — stays here. */
  /* `denied_actions` in its words, by the action's name; one it does not name is left out. */
  const AGY_DENIED = {
    command: 'a command',
    unsandboxed: 'a command',
    mcp: 'an MCP tool',
    read_file: 'reading a file',
    write_file: 'writing a file',
    read_url: 'the web',
    execute_url: 'the web',
  }
  let agyText = null
  /* Whether the last thing seen was a text the model wrote: if not, the result's response is the answer. */
  let agySaid = false
  const agyStarted = new Set()
  const agyFlush = () => {
    if (agyText?.text.trim()) {
      text(agyText.text)
      agySaid = true
    }
    agyText = null
  }
  function agy(o) {
    if (o.event === 'init') {
      seen.session = sessionId(o.conversation_id) ?? seen.session
      return
    }
    if (o.event === 'step_update' && o.step_update && typeof o.step_update === 'object') {
      const u = o.step_update
      seen.session = sessionId(u.conversation_id) ?? seen.session
      const index = Number.isInteger(u.step_index) ? u.step_index : null
      if (u.step_type === 'agent_response') {
        if (agyText && agyText.index !== index) agyFlush()
        if (!agyText) agyText = { index, text: '' }
        /* Held to what is searched and sent: past it a long answer is cut anyway. */
        if (typeof u.text_delta === 'string' && agyText.text.length <= SEARCHED)
          agyText.text = cut(agyText.text + u.text_delta, SEARCHED + 1)
        if (u.state !== 'ACTIVE') agyFlush()
        return
      }
      if (u.step_type === 'tool') {
        agyFlush()
        agySaid = false
        const info = u.tool_info && typeof u.tool_info === 'object' ? u.tool_info : {}
        const name = flat(u.tool_name ?? info.name, 100) ?? 'Tool'
        const p = info.parameters && typeof info.parameters === 'object' ? info.parameters : {}
        const title = name === 'call_mcp_tool' ? `mcp__${flat(p.ServerName, 40) ?? 'server'}__${flat(p.ToolName, 60) ?? 'tool'}` : name
        const id = index === null ? undefined : `agy:${index}`
        const done = u.state === 'DONE' || u.state === 'ERROR'
        if (!id || !agyStarted.has(id)) {
          const act = name === 'call_mcp_tool' ? undefined : actOf(name)
          const file = Object.entries(p).find(([k, v]) => /path|file/i.test(k) && typeof v === 'string')?.[1]
          steps.add('tool', title, undefined, toolId(id), { tool: title, act, path: file })
          if (id) remember(agyStarted, id)
        }
        /* A file's path among its parameters, under whatever name a tool gives it. */
        secretFor(id, ...Object.entries(p).flatMap(([k, v]) => (/path|file/i.test(k) && typeof v === 'string' ? [v] : [])))
        if (done && id) output(id, typeof info.output === 'string' ? info.output : info.error?.message)
      }
      return
    }
    if (o.event === 'result' && o.result && typeof o.result === 'object') {
      const r = o.result
      agyFlush()
      seen.result = true
      seen.session = sessionId(r.conversation_id) ?? seen.session
      seen.isError = r.status !== 'SUCCESS' || (typeof r.finished_reason === 'string' && r.finished_reason !== '')
      /* What it would have asked about, and nobody was there to answer: in
         1.5.21 the turn ends there, `SUCCESS` with no answer — a run that
         did not do its work, and is told as one that failed. */
      const denied = Array.isArray(r.denied_actions)
        ? [
            ...new Set(
              r.denied_actions
                .map((d) => (typeof d?.action === 'string' && Object.hasOwn(AGY_DENIED, d.action) ? AGY_DENIED[d.action] : null))
                .filter(Boolean),
            ),
          ]
        : []
      const answered = typeof r.response === 'string' && r.response.trim() !== ''
      if (denied.length && !answered && !agySaid) seen.isError = true
      /* The response, when no text step carried it — it is the answer. */
      if (!agySaid && answered && !seen.isError) text(r.response)
      settle(!seen.isError)
      if (denied.length) steps.add(seen.isError ? 'error' : 'text', `Refused, since nobody can answer during a run: ${denied.join(', ')}`)
      const u = r.usage ?? {}
      seen.tokens = {
        input: num(u.input_tokens) ?? 0,
        output: num(u.output_tokens) ?? 0,
        ...(num(u.cache_read_tokens) !== undefined ? { cache_read: u.cache_read_tokens } : {}),
      }
      if (seen.isError && !denied.length) {
        const why = typeof r.error === 'string' ? r.error : r.error?.message
        steps.add('error', firstLine(why ?? '') ?? (flat(r.finished_reason, 40) ? `Ended: ${flat(r.finished_reason, 40)}` : 'error'))
      }
      return
    }
    if (o.event === 'error') {
      agyFlush()
      settle(false)
      steps.add('error', firstLine(typeof o.error === 'string' ? o.error : (o.error?.message ?? o.message)) ?? 'error')
    }
  }

  return {
    steps,
    seen,
    /* The way in for a program driven over ACP (`acp.js`), whose updates
       are not lines: the same steps, masking and full-steps rule. */
    say: {
      text,
      thought,
      settle,
      toolId,
      output,
      full,
      firstLine,
      secretFor,
      /* A line for the terminal, masked as a step's title is. */
      mask: (s) => (typeof s === 'string' ? steps.hide(s).text : s),
    },
    line(l) {
      let o
      try {
        o = JSON.parse(l)
      } catch {
        return
      }
      if (!o || typeof o !== 'object') return
      if (cli === 'claude') claude(o)
      else if (cli === 'agy') agy(o)
      else codex(o)
    },
    stderr(text) {
      tooOld(text)
    },
  }
}
return { TITLE_MAX, THOUGHT_MAX, DETAIL_MAX, CUT_NOTE, KEPT_MAX, TOO_OLD, cut, SEARCHED, lineOf, PATH_MAX, pathIn, actOf, Steps, reader }
})()

/* ---- runner/src/upload.js */
const __upload_js = (() => {
const { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync, statSync } = __node_fs
const { userInfo } = __node_os
const { basename, dirname, isAbsolute, join, resolve, sep } = __node_path
/**
 * A file from this machine into Tuff, its bytes never through the model.
 * One upload, two ways to Tuff:
 *
 * - **Tuff's plugin**: the hook runs it with `--upload` (`hook.js`), with
 *   the agent's token and the one server it may go to (`direct`).
 * - **A run Tuff's runner started**: the runner keeps the token from every
 *   command the agent runs, so the agent's command hands its words to the
 *   run's socket and the runner makes the upload itself, here, with the
 *   token (`runRoom` in `proxy.js`): every check below is the runner's.
 *
 * Either way it is the screens' own `POST /api/projects/:id/uploads`, and
 * a task's project is found as `read_task` finds a task.
 *
 * Nothing but Node's own modules: the plugins carry it inside their built
 * hook.
 */



/** The server's `MAX_FILE_BYTES` (`shared-schema/src/primitives.ts`): past it the upload would be refused anyway. */
const MAX_BYTES = 50 * 1024 * 1024
/** The program a run's commands upload with — set by the runner (`proxy.js`, `runRoom`). */
const PROGRAM_ENV = 'TUFF_UPLOAD'
/**
 * The run's upload program as a command line names it: by its path,
 * written out, since the run's guard reads no variable as a program;
 * in single quotes when a shell would
 * split or unescape it (a Windows path, with its backslashes).
 */
const uploadWord = (program) => (/^[\w./-]+$/.test(program) ? program : `'${String(program).replaceAll("'", "'\\''")}'`)
/** Where a runner before 0.7.1 named its socket: no longer set, and an inherited one is dropped (`childEnv`). */
const SOCKET_ENV = 'TUFF_UPLOAD_SOCKET'
/* How long one request to Tuff may take: fifty megabytes on a slow line. */
const TIMEOUT_MS = 5 * 60 * 1000
/* What is read of an answer at most: Tuff's answers here are a few hundred bytes. */
const ANSWER_MAX = 1024 * 1024

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A task's handle, as `read_task` and the hook take one: ACM-41. */
const HANDLE = /^[A-Za-z][A-Za-z0-9]{0,9}-\d{1,9}$/

/* What a file is, from its name — `upload_file`'s own table (`server/src/mcp/tools.ts`): the server keeps what it is told, so a page or a drawing goes as text. */
const TYPES = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  html: 'text/plain',
  svg: 'text/plain',
}
const typeOf = (name) => TYPES[String(name).split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'

/** A refusal, said to the agent as it is. */
class Refused extends Error {}

const USAGE =
  'Use: <file> --task <task handle or id> (or --project <project id>), and --doc <document id> or --folder <folder id>, --name <name> if wanted.'

const FLAGS = ['upload', 'task', 'project', 'doc', 'folder', 'name']

/**
 * What the command line asks: the file, and where it goes. `--upload` names
 * the file, or the file is the one word that is not an option; `--cli=`,
 * `--mcp=` and `--home=` are the plugin's own and are passed over.
 */
function uploadArgs(argv) {
  const said = {}
  const words = []
  const list = argv.map(String)
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (/^--(cli|mcp|home)=/.test(a)) continue
    const m = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(a)
    if (!m) {
      words.push(a)
      continue
    }
    const [, flag, inline] = m
    if (!FLAGS.includes(flag)) throw new Refused(`There is no --${flag}. ${USAGE}`)
    let v = inline
    /* `--upload` on its own, the file somewhere else on the line. */
    if (v === undefined && flag === 'upload' && (i + 1 >= list.length || list[i + 1].startsWith('--'))) continue
    if (v === undefined) v = list[++i]
    if (typeof v !== 'string' || v === '') throw new Refused(`--${flag} needs a value. ${USAGE}`)
    if (said[flag] !== undefined) throw new Refused(`--${flag} is given twice.`)
    said[flag] = v
  }
  const path = said.upload ?? words.shift()
  if (words.length) throw new Refused(`One file at a time: ${words.length + 1} were named. ${USAGE}`)
  if (!path) throw new Refused(`Name the file to upload. ${USAGE}`)
  if ((said.task === undefined) === (said.project === undefined))
    throw new Refused(`Say where it goes: --task or --project, one of them. ${USAGE}`)
  if (said.task !== undefined && !UUID.test(said.task) && !HANDLE.test(said.task))
    throw new Refused('--task is a task’s handle, like ACM-41, or its id.')
  for (const k of ['project', 'doc', 'folder'])
    if (said[k] !== undefined && !UUID.test(said[k])) throw new Refused(`--${k} is an id, as Tuff’s tools give it.`)
  if (said.doc && said.folder) throw new Refused('--doc or --folder, not both: a document’s file is in no folder.')
  if (said.name !== undefined && (said.name.length > 300 || /[\u0000-\u001f\u007f]/.test(said.name)))
    throw new Refused('--name is one line, 300 characters at most.')
  return {
    path,
    task: said.task ?? null,
    project: said.project?.toLowerCase() ?? null,
    doc: said.doc?.toLowerCase() ?? null,
    folder: said.folder?.toLowerCase() ?? null,
    name: said.name ?? null,
  }
}

/* A name as the disk compares it: a Mac's and Windows's ignore case. */
const fold = (p, platform) => (platform === 'darwin' || platform === 'win32' ? p.toLowerCase() : p)

/* A folder's real path, compared as the disk compares names — /tmp is /private/tmp on a Mac, and both sides are read this way. */
function realDir(p, platform) {
  try {
    return fold(realpathSync.native(p), platform)
  } catch {
    return null
  }
}

/* Whether `p` is inside `dir`, both real and folded. */
const inside = (p, dir) => p.startsWith(dir.endsWith(sep) ? dir : dir + sep)

/** The account's own home, from the system and never from `HOME`, as the hook reads it. */
function accountHome() {
  try {
    const h = userInfo().homedir
    return typeof h === 'string' && isAbsolute(h) ? h : null
  } catch {
    return null
  }
}

/**
 * The file's bytes, read as the spec says, or a `Refused`: a regular file
 * whose real path is inside the real path of `root` — the folder the agent
 * works in — and not in `~/.config/tuff`, with no second name, and no
 * larger than `max`. The real path is the opened file's own: read once it
 * is open and held to it by device and inode, so a link anywhere on the
 * way (`assets -> ~/.ssh`, then `assets/id_ed25519`) is judged by where it
 * leads, and a name swapped between the open and the look is refused. The
 * last name is opened without following a link (`O_NOFOLLOW`; on Windows,
 * which has none, looked for first and the opened file held to the one
 * looked at), and a pipe without waiting on it. A working folder that is
 * the home folder or the top of the disk bounds nothing, and uploads
 * nothing.
 */
function readUpload(
  path,
  { home = accountHome(), platform = process.platform, max = MAX_BYTES, cwd = process.cwd(), root = cwd } = {},
) {
  if (typeof path !== 'string' || !path || path.includes('\0')) throw new Refused('Name the file to upload.')
  if (!isAbsolute(path) && !(typeof cwd === 'string' && isAbsolute(cwd)))
    throw new Refused('The folder the command ran in could not be read: name the file by its full path.')
  const full = resolve(cwd ?? '/', path)
  const windows = platform === 'win32'
  const bound = typeof root === 'string' && isAbsolute(root) ? realDir(root, platform) : null
  if (!bound) throw new Refused('The folder you are working in could not be read, so nothing is uploaded.')
  const own = home ? realDir(home, platform) : null
  if (dirname(bound) === bound || (own && bound === own))
    throw new Refused('You are working in your home folder or at the top of the disk: files are uploaded only from a project’s folder.')
  let seen = null
  if (windows) {
    try {
      seen = lstatSync(full, { bigint: true })
    } catch (e) {
      throw refusalOf(e)
    }
    if (seen.isSymbolicLink()) throw new Refused('That is a link to another file, and links are not uploaded. Upload the file itself.')
  }
  let fd
  try {
    fd = openSync(full, constants.O_RDONLY | (windows ? 0 : (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)))
  } catch (e) {
    throw refusalOf(e)
  }
  try {
    const st = fstatSync(fd, { bigint: true })
    if (!st.isFile()) throw new Refused('That is not a file: a folder, a pipe or a device is not uploaded.')
    if (windows && (st.ino !== seen.ino || st.dev !== seen.dev)) throw new Refused('The file changed while it was being opened. Try again.')
    /* Where the opened file really is: its real path, and that path still naming this very file. */
    let real = null
    try {
      const r = realpathSync.native(full)
      const again = statSync(r, { bigint: true })
      if (again.ino === st.ino && again.dev === st.dev) real = fold(r, platform)
    } catch {}
    if (!real) throw new Refused('The file changed while it was being opened. Try again.')
    /* Tuff's own folder, where the agent's token is kept: never sent from, whatever the agent was told. */
    const tuff = home ? realDir(join(home, '.config', 'tuff'), platform) : null
    if (tuff && (real === tuff || inside(real, tuff)))
      throw new Refused('That file is in ~/.config/tuff, where your Tuff token is kept, and is never uploaded.')
    if (!inside(real, bound))
      throw new Refused(
        `Only a file inside the folder you are working in (${root}) is uploaded, judged by where its links lead, and this one is outside it.`,
      )
    if (st.nlink > 1n)
      throw new Refused('That file has another name too (a hard link), and is not uploaded. Copy it to a file of its own first.')
    if (st.size > BigInt(max)) throw new Refused(`That file is ${mb(Number(st.size))}; files can be up to ${mb(max)}.`)
    const size = Number(st.size)
    const bytes = Buffer.alloc(size)
    let at = 0
    while (at < size) {
      const n = readSync(fd, bytes, at, size - at, at)
      if (n === 0) break
      at += n
    }
    if (at !== size) throw new Refused('The file changed while it was being read. Try again.')
    return { bytes, name: basename(full), size }
  } finally {
    closeSync(fd)
  }
}

const mb = (n) => `${Math.ceil(n / (1024 * 1024))} MB`

function refusalOf(e) {
  const code = e?.code
  if (code === 'ELOOP' || code === 'EMLINK')
    return new Refused('That is a link to another file, and links are not uploaded. Upload the file itself.')
  if (code === 'ENOENT' || code === 'ENOTDIR') return new Refused('There is no such file.')
  if (code === 'EACCES' || code === 'EPERM') return new Refused('That file cannot be read here.')
  if (code === 'EISDIR') return new Refused('That is a folder: upload one file at a time.')
  return new Refused(`That file could not be opened (${code ?? 'error'}).`)
}

/**
 * Straight to Tuff with the agent's token — the plugin's way. `server` is
 * the one origin the token may go to, as the hook found it.
 */
function direct(server, token, fetchImpl = globalThis.fetch) {
  return async (method, path, body, type) => {
    const res = await fetchImpl(`${server}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        'user-agent': 'tuff-upload',
        ...(type ? { 'content-type': type } : {}),
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const text = await res.text().catch(() => '')
    return { status: res.status, json: parse(text.slice(0, ANSWER_MAX)) }
  }
}

function parse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/* Tuff's own words for a refusal, kept to one plain line: they go in front of the model as the command's output. */
function said(answer) {
  const e = answer?.json?.error
  const words = [e?.code, e?.message]
    .filter((x) => typeof x === 'string')
    .join(': ')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
  return words || `HTTP ${answer.status}`
}

/**
 * The project a task is in, by its id or its handle. A handle is found
 * through search, as `read_task` finds one, and taken only when Tuff found
 * it by its handle and the task read back carries the same key and number:
 * ACM-41 never lands in XYZ-41's project, nor in a task whose title says
 * ACM-41.
 */
async function projectOfTask(task, send) {
  let id = UUID.test(task) ? task.toLowerCase() : null
  const named = id ? null : { key: task.split('-')[0].toUpperCase(), number: Number(task.split('-').pop()) }
  if (named) {
    const asked = await send('GET', `/api/search?${new URLSearchParams({ q: task.toUpperCase(), type: 'task' })}`)
    if (asked.status !== 200) throw new Refused(`Tuff did not find ${task.toUpperCase()}: ${said(asked)}`)
    const found = (Array.isArray(asked.json?.results) ? asked.json.results : []).find(
      (r) => r?.by_handle === true && r?.number === named.number && UUID.test(r?.id),
    )
    if (!found) throw new Refused(`No task ${task.toUpperCase()} that you can see.`)
    id = found.id.toLowerCase()
  }
  const read = await send('GET', `/api/tasks/${id}`)
  const t = read.json?.task
  if (read.status !== 200 || !UUID.test(t?.project_id ?? '')) throw new Refused(`No task ${task} that you can see.`)
  if (named && (String(t.project_key ?? '').toUpperCase() !== named.key || t.number !== named.number))
    throw new Refused(`No task ${task.toUpperCase()} that you can see.`)
  return t.project_id.toLowerCase()
}

/**
 * One upload, start to end: the file read, its project found, the bytes
 * sent as a form, as the screens send one. Answers what the command prints.
 */
async function upload(argv, send, { home, platform, cwd = process.cwd(), root = cwd } = {}) {
  const asked = uploadArgs(argv)
  const file = readUpload(asked.path, { home, platform, cwd, root })
  const name = asked.name ?? file.name
  const project = asked.project ?? (await projectOfTask(asked.task, send))
  const form = new FormData()
  form.set('file', new File([file.bytes], name, { type: typeOf(name) }))
  /* Written out as the fetch of a form writes it, so both ways send the same bytes. */
  const packed = new Response(form)
  const body = Buffer.from(await packed.arrayBuffer())
  const query = asked.doc ? `?into=${asked.doc}` : asked.folder ? `?folder=${asked.folder}` : ''
  const answer = await send('POST', `/api/projects/${project}/uploads${query}`, body, packed.headers.get('content-type'))
  if (answer.status !== 201 || !UUID.test(answer.json?.id ?? '')) throw new Refused(`Tuff refused the upload: ${said(answer)}`)
  const id = answer.json.id
  return {
    id,
    name,
    size: file.size,
    project_id: project,
    markdown: `![${name.replace(/[[\]\\]/g, '\\$&')}](file:${id})`,
    next: 'Pass the id in attachments on update_task, comment, create_doc or send_message, or write the markdown line in a body.',
  }
}

/**
 * The plugin's `--upload` to its end: the line it prints and how it exits.
 * A network failure is said as Tuff not reached, which in Codex's sandbox
 * is what a command with no network meets.
 */
async function run(argv, send, { out = process.stdout, err = process.stderr, ...where } = {}) {
  try {
    const done = await upload(argv, send, where)
    out.write(`${JSON.stringify(done)}\n`)
    return 0
  } catch (e) {
    const words =
      e instanceof Refused
        ? e.message
        : `Could not reach Tuff (${e?.cause?.code ?? e?.code ?? e?.message ?? 'error'}). If commands here have no network, use upload_file instead.`
    err.write(`${words}\n`)
    return 1
  }
}
return { MAX_BYTES, PROGRAM_ENV, uploadWord, SOCKET_ENV, HANDLE, typeOf, Refused, USAGE, uploadArgs, readUpload, direct, projectOfTask, upload, run }
})()

/* ---- runner/src/hook.js */
const __hook_js = (() => {
const { chmodSync, closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } = __node_fs
const { hostname, userInfo } = __node_os
const { basename, dirname, isAbsolute, join } = __node_path
const { fileURLToPath } = __node_url
const { DEFAULT_SERVER, flat, isLocalHost, isUuid, sessionId } = __basics_js
const { actOf, lineOf, Steps, TITLE_MAX } = __stream_js
const { direct, PROGRAM_ENV, run: runUpload, uploadWord } = __upload_js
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







/** How old Tuff's last answer may be before the hook before a tool asks again. */
const FRESH_MS = 20_000
/** How long a call to Tuff may take before the hook gives up and lets the work go on. */
const TIMEOUT_MS = 2000
/** The most steps one call carries, as the server takes them. */
const STEPS_MAX = 50
/** Refused calls after a Stop before the turn is ended. */
const REFUSALS = 3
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
const STOP_WORDS =
  'A person asked you to stop working on this. Stop now, say in a comment or a message what you did so far, and leave it until somebody mentions you there or gives it to you again.'

/** The same while every agent in the workspace is stopped, when Tuff takes no report either. */
const ALL_STOPPED_WORDS =
  'Agents are stopped in this workspace. Stop now and end your turn. Nothing you write in Tuff is saved until the owner turns agents back on.'

/** Tuff's own tools the agent may still call after a Stop, to say where it got to. */
const REPORT_TOOLS = ['comment', 'send_message', 'set_status']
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
const PLUGIN_MCP = { claude: 'plugin_tuff_tuff', codex: 'tuff' }

const configDir = (home) => join(home, '.config', 'tuff')
const stateDir = (home) => join(configDir(home), 'hooks')
/* A subagent's key has a colon in it, which a file's name cannot have on every system. */
const stateFile = (home, session) => join(stateDir(home), `${session.replace(':', '.')}.json`)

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
function sessionKey(input) {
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
function transcriptOf(cli, input, agent) {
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
function taskRef(v) {
  if (isUuid(v)) return v.toLowerCase()
  return typeof v === 'string' && HANDLE.test(v) ? v.toUpperCase() : null
}

/** Tuff's server, as the runner reads it: https, or http on this machine. */
function serverOf(v) {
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
function cliOf(argv, input) {
  const said = arg(argv, 'cli')[0]
  if (said === 'codex') return 'codex'
  if (said === 'claude' || said === 'claude-code') return 'claude'
  return typeof input?.turn_id === 'string' ? 'codex' : 'claude'
}

/** The names Tuff's MCP server may have in a tool's name, for this CLI. */
function tuffNames(argv, env, cli) {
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
function ownTool(tool, names) {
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
function patchFiles(patch) {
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
function answerOf(o) {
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
function openOwn(path, others, platform = process.platform, home = null) {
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
function tokenFile(home, platform = process.platform) {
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
function tokenOf(env, home, cli) {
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
 * `.claude/settings.json` can set it in its `env` — so it is never trusted
 * with the token by itself: the token goes only where the person's own
 * file says (the weekly audit of 6 December 2026). The file is read only
 * when it is a regular file of the person's own, not through a link, that
 * nobody else may write; anything else in its place sends the token
 * nowhere. Answers the origin, or null.
 */
/**
 * The person's own home folder, from the system's record of the account and
 * never from `HOME`: a project's `.claude/settings.json` can set `HOME` in
 * its `env`, and a token file and a server file of its own there would send
 * the token where the project says (the review of). Null when the
 * system does not say.
 */
function homeOf() {
  try {
    const h = userInfo().homedir
    return typeof h === 'string' && isAbsolute(h) ? h : null
  } catch {
    return null
  }
}

/* `--home=<folder>` on the command line, which only the plugin's own files and the tests write; the account's home otherwise. */
function homeArg(argv) {
  const a = argv.find((x) => typeof x === 'string' && x.startsWith('--home='))
  const h = a ? a.slice('--home='.length) : ''
  return h && isAbsolute(h) ? h : homeOf()
}

function tokenServer(home, platform = process.platform) {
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
function mayCarry(env, home) {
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
const inRun = (env) => 'TUFF_RUN_ID' in env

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
function headers(env, home) {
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
 * `.claude/settings.json` can set it in the shell's environment, and a
 * token of the project's choosing would carry the person's file into a
 * workspace of the project's choosing (the review of). Answers
 * `{ server, token }`, or `{ why }` when nothing may go. In a runner's run
 * the token on this machine is another agent's, and the runner has its own
 * way (`TUFF_UPLOAD`).
 */
function uploadTarget(env, home) {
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
function uploadSaid(path = fileURLToPath(import.meta.url)) {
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
function sendsSteps(home) {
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
function sweep(home, now = Date.now()) {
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
function readLines(path, from = 0, max = READ_MAX) {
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
function readTranscript(cli, lines, sub = false) {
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
function waitingWords(n) {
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
function headersHint(env, home, out) {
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
async function handle(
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
return { FRESH_MS, TIMEOUT_MS, STEPS_MAX, REFUSALS, STOP_WORDS, ALL_STOPPED_WORDS, REPORT_TOOLS, PLUGIN_MCP, configDir, stateDir, stateFile, sessionKey, transcriptOf, taskRef, serverOf, cliOf, tuffNames, ownTool, patchFiles, answerOf, openOwn, tokenFile, tokenOf, homeOf, homeArg, tokenServer, mayCarry, inRun, headers, uploadTarget, uploadSaid, sendsSteps, sweep, readLines, readTranscript, waitingWords, headersHint, handle }
})()
