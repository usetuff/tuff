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
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { flat, sessionId } from './basics.js'
import { mask, NOT_SENT, plain, secretsFile } from './mask.js'

export const TITLE_MAX = 200
export const THOUGHT_MAX = 120
/* The server takes a detail of up to 16 384 characters and keeps 4 096 of
   it (`server/src/http/runner.ts`): this is what it keeps. */
export const DETAIL_MAX = 4096
/** The line a detail ends with when it was cut. */
export const CUT_NOTE = '\n… cut'
/** The steps one run holds while Tuff cannot be reached, as many as the server keeps. */
export const KEPT_MAX = 2000
export const TOO_OLD = 'claude_code_version_too_old'

/** Cut to `max` characters without splitting a surrogate pair. */
export function cut(s, max) {
  if (s.length <= max) return s
  let t = s.slice(0, max)
  if (/[\ud800-\udbff]$/.test(t)) t = t.slice(0, -1)
  return t
}

/* A text is cut to this before it is searched for secrets, so a long one
   costs little; what is past it is never sent anyway. */
export const SEARCHED = DETAIL_MAX + 1024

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
export function lineOf(hide, s, max = TITLE_MAX) {
  if (typeof s !== 'string') return null
  for (const line of hide(s).text.split('\n')) {
    const t = flat(line.replace(/^[\s#>*_-]+|[*_]+$/g, ''), max)
    if (t) return t
  }
  return null
}

/** The longest path a step carries; past it, none — a cut path names another file. */
export const PATH_MAX = 300

/**
 * A file a tool touched, as a step may say it: relative to the run's
 * working folder or a folder added to it, with forward slashes — or
 * nothing, for a file outside them. Where a file is on the machine is the
 * machine's.
 */
export function pathIn(p, dirs = []) {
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
export function actOf(name) {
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
export class Steps {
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
export function reader(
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
