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
 * carries it (`commandOf`): `Monitor` as `Bash`, `PowerShell` where it is
 * plain (`pwsh.js`), an MCP server's tool with a `command` too, and a tool of Claude Code's this file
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
import { homedir } from 'node:os'
import { dirname, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { allowedKinds, GUARDED, guardsPath, namesGuarded, refusal, refused, SHELL_TOOLS, tellsABot, WRITES } from './approvals.js'
import { plainPwsh } from './pwsh.js'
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

/** What the agent is told of a PowerShell line that is not plain (`pwsh.js`). */
export const PWSH_UNREAD =
  'Refused by the Tuff runner: a command the guard cannot read. It reads PowerShell only as plain commands: no blocks, brackets, backticks, aliases or lines run as code. Write it as a plain command, or run it with Bash.'

/* The fields a tool gives a command in. */
const CARRIES = ['command', 'cmd', 'commands']
/* Claude Code's own tools whose `command` is a skill's or a slash command's name. The commands it then calls are hooked, each on its own; the ones written into the skill's text (`!`) never are, and are off in a run (`hookSettings`). */
const NAMES_ONE = new Set(['Skill', 'SlashCommand'])
/* A PowerShell line that is not plain: refused in its own words. */
const NOT_PLAIN = Symbol('not plain')
const quoted = (w) => `'${w.replaceAll("'", `'\\''`)}'`
/* Programs that run another, or push: with words nobody can read, never a tool's own word. */
const PROGRAMS =
  /^(git(-[\w-]+)?|gh|hub|glab|tea|jj|(ba|z|k|mk|c|tc|da|a|ya|fi|s)?sh|busybox|nu|elvish|cmd|powershell\w*|pwsh[\w-]*|wsl|env|exec|eval|sudo|doas|su|nohup|timeout|nice|setsid|stdbuf|parallel|xargs|find|fd|time|gtime|gtimeout|watch|script|unbuffer|flock|ionice|chrt|taskset|strace|ltrace|arch|caffeinate|runuser|chroot|unshare|nsenter|systemd-run|entr|command|builtin|source|trap|at|batch|crontab|direnv|mise|asdf|ts-node|zx|just|tmux|node|nodejs|tsx|deno|bunx?|python[\w.]*|pip\w*|pipx|uvx?|poetry|ruby|perl|php|lua\w*|java|dotnet|osascript|awk|gawk|sed|vim?|npx|npm|pnpx?|pnpm|yarn|corepack|make|gmake|cargo|go|docker|podman|kubectl|nix\w*|brew|curl|wget)$/i
const strings = (v) => Array.isArray(v) && v.every((w) => typeof w === 'string')

/*
 * The command a call carries: its text, null when it carries none,
 * undefined when it carries one nobody here can read. An MCP server's may
 * be one line, a program's words (`["git", "push"]`), a program with its
 * `args` beside it, or several lines; read each way a server could run it.
 */
function commandOf(call, trial, repo) {
  const input = call.tool_input && typeof call.tool_input === 'object' ? call.tool_input : {}
  if (SHELL_TOOLS.includes(call.tool_name)) {
    if (typeof input.command === 'string') return call.tool_name === 'PowerShell' ? (plainPwsh(input.command) ?? NOT_PLAIN) : input.command
    /* A watch over a websocket runs nothing. */
    return call.tool_name === 'Monitor' && input.command === undefined && input.ws && typeof input.ws === 'object' ? null : undefined
  }
  const mcp = call.tool_name.startsWith('mcp__')
  const lines = mcp ? byName(call.tool_name, input, repo, trial) : []
  if (!carried(input, mcp && !trial, lines, 0)) return undefined
  return lines.length ? lines.join('\n') : null
}

/* The lines an input carries, added to `lines`; false for one in a shape nobody reads. */
function carried(input, lax, lines, depth) {
  if (depth > 4) return false
  /* The program's words given beside it: a string, or strings, or a shape nobody reads. */
  const beside = ['args', 'arguments', 'argv'].map((k) => input[k]).filter((v) => v !== undefined && v !== null)
  for (const key of CARRIES) {
    const v = input[key]
    if (v === undefined || v === null || v === '') continue
    if (key === 'commands' && Array.isArray(v)) {
      for (const one of v) {
        if (typeof one === 'string') lines.push(one)
        else if (!one || typeof one !== 'object' || Array.isArray(one)) return false
        /* Steps of its own — `{ type: 'click' }` — with a command in one judged as one. */
        if (one && typeof one === 'object' && !carried(one, lax, lines, depth + 1)) return false
      }
      /* Or one program's words: `["git", "push"]`. */
      if (v.length > 1 && strings(v)) lines.push(v.map(quoted).join(' '))
      if (beside.length && v.some((one) => typeof one === 'string')) return false
      continue
    }
    if (typeof v !== 'string' && !strings(v)) return false
    if (v.length === 0) continue
    if (!beside.every((a) => typeof a === 'string' || strings(a))) {
      /* A tool's own word with what it takes, `navigate` and `{ url }`: no program, and a command inside is judged as one. */
      if (!lax || typeof v !== 'string' || !/^[\w-]+$/.test(v) || PROGRAMS.test(v)) return false
      const inside = beside.flat()
      /* Words among them are a program's. */
      if (inside.some((x) => typeof x === 'string')) return false
      if (!inside.every((x) => !x || typeof x !== 'object' || (!Array.isArray(x) && carried(x, lax, lines, depth + 1)))) return false
      continue
    }
    /* One word alone — `view`, `undo` — is an MCP tool's own word for what it does, and no command that pushes or merges. A trial takes none. */
    if (lax && typeof v === 'string' && !beside.length && /^[\w-]+$/.test(v)) continue
    const words = [v].flat()
    for (const a of beside.length ? beside : [[]]) {
      /* As a program and its words, and as the line a shell would be handed. */
      if (typeof a !== 'string') lines.push([...words, ...a].map(quoted).join(' '))
      else lines.push(`${words.map(quoted).join(' ')} ${a}`)
      if (typeof v === 'string' || /\s/.test(words[0])) lines.push([...words, ...(typeof a === 'string' ? [a] : a.map(quoted))].join(' '))
    }
    /* A line among a program's words is read as one too: `["bash", "-c", "…"]`. */
    if (Array.isArray(v)) lines.push(...words.filter((w) => /\s/.test(w)))
  }
  return true
}

/*
 * What an MCP server's tool does by its name, as the command it stands
 * for, so it asks for the approval that command does: GitHub's and
 * GitLab's own names for merging, deleting a branch and pushing. Merging a
 * pull request is nothing else; a branch and a file may be a database's or
 * a phone's, so those are git's when the server is named for one or the
 * call names a repository. Anything else a code host's server does is read
 * by `onHost`, as `gh`'s own words are.
 */
function byName(tool, input, own, trial = false) {
  const cut = tool.lastIndexOf('__')
  const plain = (s) =>
    s
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .replaceAll('-', '_')
      .toLowerCase()
  const name = plain(tool.slice(cut + 2))
  const server = plain(tool.slice(5, Math.max(5, cut)))
  const { given, twice } = fieldsOf(input)
  const has = (k) => given.has(k)
  const project = has('projectid')
  const repos = ['repo', 'repository', 'reponame', 'repofullname', 'repositoryfullname'].filter(has).map((k) => given.get(k))
  const hub = /git_?(hub|lab|ea)|forgejo|bitbucket|(^|_)(gh|glab)(_|$)/.test(`${server}_${name.startsWith('github_') ? 'github' : ''}`)
  const repository = (has('owner') && repos.length > 0) || repos.some((r) => /\w\/\w/.test(String(r)))
  /* Supabase's and Neon's branches are a database's, with an id. */
  const database = !hub && !repository && (has('branchid') || /supabase|neon/.test(server))
  const git = hub || repository || (project && !database)
  const does = name.replace(/^github_/, '')
  if (/^(merge_pull_request|enable_(pull_request_)?auto_merge|merge_merge_request|accept_merge_request|merge_pr)$/.test(does))
    return ['gh pr merge 1']
  if (does === 'update_pull_request_branch' || does === 'git_push' || (server === 'git' && does === 'push')) return ['git push origin HEAD']
  if (/^delete_(branch|ref)$/.test(does) && git && !database) {
    /* In this run's repository only when nothing in the call says another: half a name, or a number, is another. */
    const owner = has('owner') ? `${given.get('owner')}/` : ''
    const said = repos.map((r) => (String(r).includes('/') ? String(r) : `${owner}${r}`).toLowerCase())
    if (twice || (owner && !repos.every((r) => !String(r).includes('/') || String(r).toLowerCase().startsWith(owner.toLowerCase()))))
      said.push('another')
    const elsewhere = project || (owner && !repos.length) || said.some((r) => r !== String(own ?? '').toLowerCase())
    const where = elsewhere ? 'another/repository' : (own ?? '')
    const branches = ['branch', 'branchname', 'ref', 'refname', 'name'].filter(has).map((k) => given.get(k))
    if (!branches.length || !strings(branches)) return ['git push origin --delete "$branch"']
    return branches.map((b) => `gh api -X DELETE ${quoted(`repos/${where}/git/refs/heads/${b.replace(/^(refs\/)?heads\//i, '')}`)}`)
  }
  if (does === 'push_files' && git) return ['git push origin HEAD']
  /* A file written through the API is a commit on the branch. */
  if (/^(create_or_update_file|create_file|update_file|delete_file)$/.test(does) && (hub || repository || (project && has('branch'))))
    return ['git push origin HEAD']
  if (hub && does === 'push') return ['git push origin HEAD']
  /* By a number only a code host gives; Tuff's own tools name a project and none of these. */
  const numbered = ['mergerequestiid', 'mriid', 'issueiid', 'pullnumber', 'pullrequestnumber', 'pullrequestid', 'prnumber'].some(has)
  if (!hub && !repository && !numbered) return []
  /* A branch made through the API is a push, as `gh api …/git/refs` is. */
  if (does === 'create_branch') return ['git push origin HEAD']
  /* A name nobody here knows writes on a server named for a code host, and wherever an owner and a repository are named. */
  const says = onHost(does, given, twice, hub || (has('owner') && repos.length > 0))
  if (says === 'read') return []
  /* What it says, let by without a press; a trial run writes nothing, a comment included. */
  if (says === 'talk') return trial ? ['gh pr comment 1'] : []
  return ['gh pr edit 1']
}

/*
 * A call's fields by their bare names, the empty ones left out: a server
 * written in Go takes `Event` for `event`, so two spellings of one are said
 * (`twice`) and neither is believed.
 */
function fieldsOf(input) {
  const given = new Map()
  let twice = false
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length)) continue
    const bare = k.replace(/[^A-Za-z0-9]/g, '').toLowerCase()
    if (given.has(bare)) twice = true
    given.set(bare, v)
  }
  return { given, twice }
}

/* A name that only reads. `get_or_create_…` does both. */
const HOST_READS =
  /^(get|list|search|read|fetch|download|view|show|find|compare)(_|$)|_(read|get|list)$|^(whoami|me|status|enable_toolset)$/
/* One that writes, on a server that is not named for a code host. */
const HOST_WRITES =
  /approve|vote|(^|_)review(_|$)|label|workflow|pipeline|dispatch|auto_?merge|(^|_)(comment|note|reply)|^(update|edit|close)_(pull_request|merge_request|pr|issue|ref)|(issue|pull_request|merge_request|label)_write$/
/* Fields whose words are a place or a title, which no bot is told by. */
const NOT_SAID = new Set(['owner', 'repo', 'repository', 'path', 'title', 'head', 'base', 'branch', 'ref', 'sha', 'commitid'])
/*
 * What talk is made of, by bare names: where it goes and what it says. One
 * called anything else — `labels`, `state`, `merge_when_pipeline_succeeds`
 * — is not known and makes the call a write, as an unknown field of
 * `gh api` does.
 */
const TALK_FIELDS = new Set(
  (
    'owner repo repository reponame reposlug workspace projectid number index iid pullnumber pullrequestnumber pullrequestid prnumber ' +
    'issuenumber issueid issueiid mergerequestiid mriid commentid noteid discussionid threadid reviewid inreplyto inreplytoid commitid ' +
    'path line startline side startside subjecttype position body note content comment message text description title comments event ' +
    'method reaction emoji head base sourcebranch targetbranch draft maintainercanmodify assignee assignees assigneeids reviewers ' +
    'reviewerids milestone type'
  ).split(' '),
)
const COMMENT_FIELDS = new Set(['path', 'line', 'startline', 'side', 'startside', 'position', 'body', 'subjecttype'])
/* Everything a call says, at any depth; null past what anybody reads. */
function saidIn(v, out = [], depth = 0) {
  if (depth > 6 || out.length > 2000) return null
  if (typeof v === 'string') out.push(v)
  else if (v && typeof v === 'object')
    for (const [k, one] of v instanceof Map ? v : Object.entries(v))
      if (!NOT_SAID.has(k.toLowerCase().replace(/[_-]/g, '')) && saidIn(one, out, depth + 1) === null) return null
  return out
}

/**
 * What a tool of a code host's server does: `read`, `talk` — what a run may
 * do through `gh` without a press, its words read — or `write`, which asks
 * for the approval `gh`'s own would (`github.write`). Approving a review, a
 * comment that orders a bot, a label, a workflow run and a pull request
 * edited each let a pull request merge by itself, and each went through
 * here while the same through `gh` was refused (2). A name nobody
 * here knows is a write where `strict` — a code host's own server, or a
 * call that names an owner and a repository — and elsewhere only one that
 * says so.
 */
function onHost(does, given, twice, strict) {
  if (HOST_READS.test(does) && !/_(or|and)_/.test(does)) return 'read'
  const said = saidIn(given)
  const comments = given.get('comments') ?? []
  const known =
    !twice &&
    [...given.keys()].every((k) => TALK_FIELDS.has(k)) &&
    Array.isArray(comments) &&
    comments.every((one) => {
      const its = fieldsOf(one && typeof one === 'object' ? one : { nothing: true })
      return !its.twice && [...its.given.keys()].every((k) => COMMENT_FIELDS.has(k))
    })
  const quiet = known && said !== null && !said.some((w) => tellsABot(w))
  const method = String(given.get('method') ?? '').toLowerCase()
  /* A review that comments or asks for changes, or one still being written. */
  if (/^(create_(and_submit_|pending_)?pull_request_review|submit_pending_pull_request_review|pull_request_review_write)$/.test(does)) {
    const kind = /^(comment|request_changes)$/i.test(String(given.get('event') ?? ''))
    const sends = /submit/.test(does) || /submit/.test(method)
    return quiet && /^(|create|submit_pending)$/.test(method) && (kind || (!given.has('event') && !sends)) ? 'talk' : 'write'
  }
  /* A comment, or a reply to one, new: never one edited, which can turn what somebody read into an order. */
  if (/^(add|create|reply)_(\w+_)?(comment|note|reply)(_to_\w+)?$/.test(does) || /^(add|create)_(\w+_)?reaction$/.test(does))
    return quiet ? 'talk' : 'write'
  /* A pull request or an issue opened, with no label on it (`TALK_FIELDS`): a label can merge. */
  if (/^create_(pull_request|merge_request|issue)$/.test(does) || (does === 'issue_write' && method === 'create'))
    return quiet ? 'talk' : 'write'
  return strict || HOST_WRITES.test(does) ? 'write' : 'read'
}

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
  const command = writes || NAMES_ONE.has(call.tool_name) ? null : commandOf(call, trial === true, repo)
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
    /* From home, or from the folder the call is made in: read whole, as the file it is. */
    const at = typeof call.cwd === 'string' && isAbsolute(call.cwd) ? call.cwd : null
    const whole = /^~[\\/]/.test(path) ? (mine ?? homedir()) + path.slice(1) : at && !isAbsolute(path) ? `${at}/${path}` : path
    /* And one that is longer than that once whole: `./` a thousand times over names the same file. */
    if (whole.length > 4096) return Promise.resolve({ deny: GUARDED })
    return thread({ path: whole, guarded: dirs, home: mine }, clock).then((said) => {
      if (said.guarded === true) return { deny: GUARDED }
      if (said.guarded === false) return { allow: true }
      return { deny: refusal(Array.isArray(said.kinds) && said.kinds.length ? said.kinds : ['command.unread']) }
    })
  }
  if (command === null) return Promise.resolve({ allow: true })
  /* A tool of Claude Code's own that is new here: what it does with a command is not known, so it runs none. */
  if (!SHELL_TOOLS.includes(call.tool_name) && !call.tool_name.startsWith('mcp__')) return Promise.resolve({ deny: UNKNOWN_TOOL })
  if (command === undefined) return Promise.resolve({ deny: UNREADABLE })
  if (command === NOT_PLAIN) return Promise.resolve({ deny: PWSH_UNREAD })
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
