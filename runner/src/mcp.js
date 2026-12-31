/**
 * The person's own MCP servers that reach the same Tuff. A run is given
 * `tuff_agent`, Tuff signed in as the agent; but the CLI also loads the
 * servers the person set up, and a person's Claude Code is often connected
 * to Tuff as themselves. A prompt-injected run could write through that
 * connection as the person. So before each run the runner reads the CLI's
 * own config, finds every server with the configured server's address in
 * it, and cuts it off for that run: Claude Code by `--disallowedTools`,
 * Codex by turning the server off with `-c`. Nothing here writes to those
 * files, and a file that cannot be read or parsed is skipped — the run
 * still goes, with what could be found.
 *
 * Claude Code: `~/.claude.json` (or `$CLAUDE_CONFIG_DIR/.claude.json`), its
 * top-level `mcpServers` and those of the project entries for the working
 * folder and the folders above it; and `.mcp.json` in the working folder
 * and the folders above it. Codex: `~/.codex/config.toml` (or
 * `$CODEX_HOME/config.toml`) and `.codex/config.toml` in the working folder
 * and above, its `[mcp_servers.*]` tables — read with the little of TOML
 * they use, not a TOML parser.
 *
 * Antigravity (`agy`) has no switch that turns one server off for one run,
 * and a workspace's config cannot turn off a server of the person's own:
 * theirs wins by name. What it has is permission rules for one session
 * (`--settings`), and a deny rule holds in every mode, trusted included.
 * So a server of theirs that reaches this Tuff stays connected and every
 * one of its tools is denied, `mcp(<name>/*)` — tried against agy 1.5.18
 * and again on 1.5.21, where the call ends "Permission denied … Matches
 * user-configured deny rule", a saved "always allow" for it, and a
 * subagent's call, included. Where it reads servers from is
 * `agyServers`; whatever the runner cannot account for stops the run
 * rather than being let through (`agyIsolation`).
 */
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { MCP_NAME } from './fields.js'

/** The working folder and every folder above it. */
function upwards(dir) {
  const out = []
  let d = resolve(dir)
  for (;;) {
    out.push(d)
    const up = dirname(d)
    if (up === d) return out
    d = up
  }
}

const read = (file) => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

const json = (file) => {
  const t = read(file)
  if (t === null) return null
  try {
    return JSON.parse(t)
  } catch {
    return null
  }
}

/* A host as compared: lower case, without a leading `www.` or a trailing
   dot, whatever its port or scheme — a server of the person's on another
   port of the same host is taken for this Tuff rather than missed (the
   second review, L4). */
/* This machine's own names: `localhost` and its subdomains, `127.x`, `::1`. */
const loopback = (host) => host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host) || host === '[::1]' || host === '::1'
const hostKey = (u) => {
  const h = u.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '')
  /* Every name of this machine is one host: a Tuff on `localhost` is the same one as on `127.0.0.1`. */
  return loopback(h) ? 'loopback' : h
}
const portOf = (u) => u.port || (u.protocol === 'http:' ? '80' : '443')

/** Every address written anywhere in a server's config — its url, an `npx mcp-remote <url>` argument, a header. */
function addresses(value, out = []) {
  if (typeof value === 'string') {
    for (const m of value.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
      try {
        out.push(new URL(m[0]))
      } catch {}
    }
  } else if (Array.isArray(value)) for (const v of value) addresses(v, out)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) addresses(v, out)
  return out
}

/**
 * Whether a server's config points at the configured Tuff. A Tuff on this
 * machine — a server of one's own, or one being built — shares its host
 * with every local MCP server of the person's, so there its port counts
 * too (a local Figma on 3845 is not a Tuff on 8787); anywhere else the
 * host alone does.
 */
export function pointsAt(config, server) {
  const s = new URL(server)
  const want = hostKey(s)
  return addresses(config).some((u) => hostKey(u) === want && (want !== 'loopback' || portOf(u) === portOf(s)))
}

/** Claude Code's servers for a run in `dir`: name → config, every place it reads them from. */
export function claudeServers({ dir, home = homedir(), env = process.env }) {
  const out = new Map()
  const add = (servers) => {
    if (!servers || typeof servers !== 'object' || Array.isArray(servers)) return
    for (const [name, config] of Object.entries(servers)) if (!out.has(name)) out.set(name, config)
  }
  const ups = upwards(dir)
  const main = json(join(env.CLAUDE_CONFIG_DIR || home, '.claude.json'))
  if (main && typeof main === 'object') {
    add(main.mcpServers)
    const projects = main.projects && typeof main.projects === 'object' ? main.projects : {}
    for (const d of ups) add(projects[d]?.mcpServers)
  }
  for (const d of ups) add(json(join(d, '.mcp.json'))?.mcpServers)
  return out
}

/**
 * A TOML string or bare key, as Codex's config writes them: `"…"` with its
 * escapes, `'…'` literal, or bare. Enough for table names, keys and values
 * on one line; anything else is not understood and left out.
 */
function tomlStrings(text) {
  const out = []
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'/g
  for (const m of text.matchAll(re)) {
    if (m[2] !== undefined) out.push(m[2])
    else {
      try {
        out.push(JSON.parse(`"${m[1]}"`))
      } catch {
        out.push(m[1])
      }
    }
  }
  return out
}

/** `a."b.c".d` → ['a', 'b.c', 'd']. */
function tomlKey(text) {
  const parts = []
  const re = /\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*(?:\.|$)/gy
  let m
  let at = 0
  while (at < text.length && (m = re.exec(text))) {
    parts.push(m[1] ?? m[2] ?? m[3])
    at = re.lastIndex
  }
  return at >= text.trim().length ? parts : null
}

/**
 * Every key of a TOML file, as `{ path, value, group }`: `path` the table's
 * keys and the key's own, `value` the text after `=` (an array or inline
 * table followed to its close across lines), `group` a number shared by the
 * keys of one `[[array]]` table and none of another. Enough to read a
 * setting, never a whole parser: a line it cannot read is passed over.
 */
export function tomlEntries(text) {
  const out = []
  let table = []
  let group = 0
  const lines = String(text).split(/\r?\n/)
  for (let i = 0; i < lines.length && out.length < 10000; i++) {
    let line = lines[i].trim()
    if (!line || line.startsWith('#')) continue
    const many = line.match(/^\[\[\s*([^[\]]+?)\s*\]\]\s*(?:#.*)?$/)
    if (many) {
      table = tomlKey(many[1]) ?? ['?']
      group++
      continue
    }
    const header = line.match(/^\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/)
    if (header) {
      table = tomlKey(header[1]) ?? ['?']
      group++
      continue
    }
    const eq = line.indexOf('=')
    if (eq < 0) continue
    let depth = 0
    const count = (s) => {
      for (const ch of s.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '').replace(/#.*$/, '')) {
        if (ch === '[' || ch === '{') depth++
        else if (ch === ']' || ch === '}') depth--
      }
    }
    count(line.slice(eq + 1))
    while (depth > 0 && i + 1 < lines.length) {
      const next = lines[++i]
      line += `\n${next}`
      count(next)
    }
    const key = tomlKey(line.slice(0, eq).trim())
    if (!key) continue
    out.push({ path: [...table, ...key], value: line.slice(eq + 1).trim(), group })
  }
  return out
}

/** A TOML value's strings, quoted either way. */
export const tomlStringsOf = (text) => tomlStrings(text)

/**
 * What the runner needs from a Codex `config.toml`: each MCP server, as the
 * strings written in its table (its url, its command's arguments, its
 * headers); and the shell environment policy's `exclude` list, and whether
 * it uses `filters`. Multi-line arrays are followed to their close.
 */
export function parseCodexToml(text) {
  const servers = new Map()
  /* Each server's kind, from which of its keys says where it is. */
  const transports = new Map()
  const policy = { exclude: [], filters: false }
  let table = []
  const lines = String(text).split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim()
    if (!line || line.startsWith('#')) continue
    const header = line.match(/^\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/)
    if (header) {
      table = tomlKey(header[1]) ?? ['?']
      if (table[0] === 'mcp_servers' && table[1] !== undefined && !servers.has(table[1])) servers.set(table[1], [])
      continue
    }
    if (line.startsWith('[[')) {
      table = ['?']
      continue
    }
    const eq = line.indexOf('=')
    if (eq < 0) continue
    /* A value that opens an array or a table and does not close on its line runs on. */
    let depth = 0
    const count = (s) => {
      for (const ch of s.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '')) {
        if (ch === '[' || ch === '{') depth++
        else if (ch === ']' || ch === '}') depth--
      }
    }
    count(line.slice(eq + 1))
    while (depth > 0 && i + 1 < lines.length) {
      const next = lines[++i]
      line += `\n${next}`
      count(next)
    }
    const key = tomlKey(line.slice(0, eq).trim())
    if (!key) continue
    const path = [...table, ...key]
    const value = line.slice(eq + 1)
    if (path[0] === 'mcp_servers' && path.length >= 2) {
      if (!servers.has(path[1])) servers.set(path[1], [])
      servers.get(path[1]).push(...tomlStrings(value))
      if (path.length === 3 && path[2] === 'url') transports.set(path[1], 'http')
      else if (path.length === 3 && path[2] === 'command' && !transports.has(path[1])) transports.set(path[1], 'stdio')
    } else if (path[0] === 'shell_environment_policy') {
      if (path[1] === 'exclude' && path.length === 2) policy.exclude = tomlStrings(value)
      /* What it keeps at the end, which would drop git's lock (`approvals.js`) — as a key, or in an inline table. */
      if (path[1] === 'include_only' && path.length === 2) policy.include_only = tomlStrings(value)
      if (path.length === 1) {
        const only = inlineIncludeOnly(value)
        if (only) policy.include_only = only
        if (/\bfilters\s*=/.test(value)) policy.filters = true
      }
      if (path[1] === 'filters') policy.filters = true
    } else if (path[0] === 'profiles' && path[2] === 'shell_environment_policy' && path[1] !== undefined) {
      /* A profile's own policy, which Codex may take instead of the top-level one. */
      policy.profiles ??= {}
      const mine = (policy.profiles[path[1]] ??= {})
      if (path[3] === 'include_only' && path.length === 4) mine.include_only = tomlStrings(value)
      if (path.length === 3) {
        const only = inlineIncludeOnly(value)
        if (only) mine.include_only = only
      }
    } else if (path[0] === 'profiles' && path.length === 3 && path[2] === 'shell_environment_policy') {
      policy.profiles ??= {}
    }
  }
  return { servers, policy, transports }
}

/* `include_only = [...]` inside an inline table, `{ include_only = ["PATH"] }`. */
function inlineIncludeOnly(value) {
  const m = /\binclude_only\s*=\s*(\[[^\]]*\])/.exec(String(value))
  return m ? tomlStrings(m[1]) : null
}

/** Codex's servers and environment policy for a run in `dir`, from every file it reads. */
export function codexConfig({ dir, home = homedir(), env = process.env }) {
  const servers = new Map()
  const policy = { exclude: [], filters: false }
  const files = [join(env.CODEX_HOME || join(home, '.codex'), 'config.toml'), ...upwards(dir).map((d) => join(d, '.codex', 'config.toml'))]
  for (const file of files) {
    const t = read(file)
    if (t === null) continue
    let parsed
    try {
      parsed = parseCodexToml(t)
    } catch {
      continue
    }
    for (const [name, strings] of parsed.servers) servers.set(name, [...(servers.get(name) ?? []), ...strings])
    /* The home file is the person's policy; a project's says more. */
    for (const p of parsed.policy.exclude) if (!policy.exclude.includes(p)) policy.exclude.push(p)
    if (parsed.policy.include_only) policy.include_only = parsed.policy.include_only
    for (const [name, p] of Object.entries(parsed.policy.profiles ?? {})) {
      policy.profiles ??= {}
      policy.profiles[name] = { ...(policy.profiles[name] ?? {}), ...p }
    }
    policy.filters ||= parsed.policy.filters
  }
  return { servers, policy }
}

/** Claude Code's name for a server in its tools' names: `mcp__<name>__<tool>`, with anything else made `_`. */
export const claudeToolPrefix = (name) => String(name).replace(/[^a-zA-Z0-9_-]/g, '_')

/* A name Codex can be told about with `-c mcp_servers.<name>.…`, which it
   splits at dots; Codex allows no others in a server's name either. */
const CODEX_NAME = /^[A-Za-z0-9_-]+$/

/**
 * What a run in `dir` must cut off. For Claude Code: the tool prefixes of
 * the person's servers that reach this Tuff, and whether one of them is
 * itself called `tuff_agent` — which no rule can tell from the agent's own,
 * so the run then loads no server of the person's at all. For Codex: the
 * names to turn off (with `all`, every server of the person's), and the
 * environment policy the agent's token is kept out of the shell with.
 */
export function isolation(cli, { dir, server, home, env, all = false }) {
  if (cli === 'claude') {
    const cut = []
    let clash = false
    for (const [name, config] of claudeServers({ dir, home, env })) {
      if (!pointsAt(config, server)) continue
      const prefix = claudeToolPrefix(name)
      if (prefix === MCP_NAME) clash = true
      else if (!cut.includes(prefix)) cut.push(prefix)
    }
    return { cut, clash }
  }
  const { servers, policy } = codexConfig({ dir, home, env })
  const cut = []
  for (const [name, strings] of servers) {
    if (name === MCP_NAME || !CODEX_NAME.test(name)) continue
    if (all || pointsAt(strings, server)) cut.push(name)
  }
  return { cut, policy }
}

/* ------------------------------------------------------------ Antigravity */

/**
 * JSON as Antigravity reads its config: a byte-order mark, `//` and
 * block comments, and trailing commas allowed. `undefined` when it is not
 * even that.
 */
export function jsonc(text) {
  if (typeof text !== 'string') return undefined
  const t = text.replace(/^﻿/, '')
  /* Comments out, strings kept whole and set aside, so nothing inside a
     string is taken for a comment or a trailing comma. */
  const strings = []
  let bare = ''
  let i = 0
  while (i < t.length) {
    const ch = t[i]
    if (ch === '"') {
      let j = i + 1
      while (j < t.length && t[j] !== '"') j += t[j] === '\\' ? 2 : 1
      bare += `"${strings.push(t.slice(i, j + 1)) - 1}"`
      i = j + 1
    } else if (ch === '/' && t[i + 1] === '/') {
      while (i < t.length && t[i] !== '\n') i++
    } else if (ch === '/' && t[i + 1] === '*') {
      const end = t.indexOf('*/', i + 2)
      i = end < 0 ? t.length : end + 2
    } else {
      bare += ch
      i++
    }
  }
  const fixed = bare.replace(/,(\s*[}\]])/g, '$1').replace(/"(\d+)"/g, (_, n) => strings[Number(n)])
  try {
    return JSON.parse(fixed)
  } catch {
    return undefined
  }
}

/** An object as Antigravity's reader may take it: every pair, in order, a key written twice kept twice. */
export class Pairs {
  constructor(pairs) {
    this.pairs = pairs
  }
}

/**
 * JSON as Antigravity's Go reader may take it, and a little more: a
 * byte-order mark, `//` and block comments, trailing commas — and every
 * object kept as all of its pairs, since a key written twice is the last
 * one to one reader and the two merged to another. `undefined` when it is
 * not even that. Nested at most 64 deep.
 */
export function jsonPairs(text) {
  if (typeof text !== 'string') return undefined
  const t = text.replace(/^﻿/, '')
  let i = 0
  let depth = 0
  const fail = () => {
    throw new SyntaxError('not JSON')
  }
  const space = () => {
    for (;;) {
      const c = t[i]
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') i++
      else if (c === '/' && t[i + 1] === '/') while (i < t.length && t[i] !== '\n') i++
      else if (c === '/' && t[i + 1] === '*') {
        const end = t.indexOf('*/', i + 2)
        if (end < 0) fail()
        i = end + 2
      } else return
    }
  }
  const string = () => {
    let j = i + 1
    while (j < t.length && t[j] !== '"') j += t[j] === '\\' ? 2 : 1
    if (j >= t.length) fail()
    const s = JSON.parse(t.slice(i, j + 1))
    i = j + 1
    return s
  }
  const value = () => {
    space()
    const c = t[i]
    if (c === '"') return string()
    if (c === '{' || c === '[') {
      if (++depth > 64) fail()
      const close = c === '{' ? '}' : ']'
      const out = []
      i++
      space()
      while (t[i] !== close) {
        if (i >= t.length) fail()
        if (c === '{') {
          if (t[i] !== '"') fail()
          const k = string()
          space()
          if (t[i] !== ':') fail()
          i++
          out.push([k, value()])
        } else out.push(value())
        space()
        if (t[i] === ',') {
          i++
          space()
        } else if (t[i] !== close) fail()
      }
      i++
      depth--
      return c === '{' ? new Pairs(out) : out
    }
    const m = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(t.slice(i, i + 400))
    if (!m) fail()
    i += m[0].length
    return JSON.parse(m[0])
  }
  try {
    const v = value()
    space()
    return i === t.length ? v : undefined
  } catch {
    return undefined
  }
}

const pairsOf = (v) => (v instanceof Pairs ? v.pairs : [])
/** Every value written under `key` in `v`, in any letter case, as often as it is written — Antigravity matched `MCPSERVERS` live (1.5.21). */
const under = (v, key) =>
  pairsOf(v)
    .filter(([k]) => k.toLowerCase() === key.toLowerCase())
    .map(([, x]) => x)
/** Every string in a value, its keys too. */
function stringsIn(v, out = []) {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out)
  else if (v instanceof Pairs)
    for (const [k, x] of v.pairs) {
      out.push(k)
      stringsIn(x, out)
    }
  return out
}
/** The first string under `key`, any letter case. */
const stringUnder = (v, key) => under(v, key).find((x) => typeof x === 'string')

/** A value as plain JSON reads it: the last of a key written twice. */
function plain(v) {
  if (Array.isArray(v)) return v.map(plain)
  if (v instanceof Pairs) return Object.fromEntries(v.pairs.map(([k, x]) => [k, plain(x)]))
  return v
}

/**
 * A file's servers: each pair under every `mcpServers` in it — or, for a
 * bare `.mcp.json`, the file's own pairs — with every string in it, and
 * its config as plain JSON reads it, for what is shown of it.
 */
function serversIn(v, bare = false) {
  const maps = under(v, 'mcpServers')
  if (!maps.length && bare) maps.push(v)
  const out = []
  for (const m of maps) for (const [name, config] of pairsOf(m)) out.push({ name, strings: stringsIn(config), config: plain(config) })
  return out
}

/** `~/.gemini`, where Antigravity keeps the person's own config. */
export const geminiHome = (home) => join(home, '.gemini')

/** The files in a plugin's folder that can name its MCP servers. */
const PLUGIN_FILES = ['mcp_config.json', 'mcp.json', '.mcp.json', '.antigravity-plugin/mcp_config.json', '.gemini-plugin/mcp_config.json']
/** A plugin's manifests: its name, and its servers or the file they are in. */
const MANIFESTS = [
  'plugin.json',
  '.antigravity-plugin/plugin.json',
  '.gemini-plugin/plugin.json',
  'gemini-extension.json',
  '.claude-plugin/plugin.json',
]
/* The folders a workspace keeps Antigravity's customisations in. */
export const DOT_DIRS = ['.agents', '_agents']
/* As many as are looked at: entries in one folder, files in all, plugins.json files followed and how deep. Past any of them the run does not start: what was not read could be this Tuff. */
const MOST = { entries: 200, files: 4000, manifests: 32, depth: 4 }

/**
 * Where Tuff's own apps keep their data: the desktop app's sessions and
 * agents' tokens, and Tuff Solo's, with the keys to its database and which
 * agents run without asking. Not an agent's to
 * change, nor to read in careful, whichever folder it was given. Nor Tuff
 * Local's backups, each with every key in it: in iCloud Drive, and in every
 * folder its own `backup.json` says they ever went to. Its data is in a
 * folder of the name it had first, Tuff Local, and so are early backups.
 */
export const appFolders = (home) => {
  const local = join(home, 'Library', 'Application Support', 'Tuff Local')
  let places = []
  try {
    const c = JSON.parse(readFileSync(join(local, 'backup.json'), 'utf8'))
    places = [c.folder, ...(Array.isArray(c.places) ? c.places : [])].filter((p) => typeof p === 'string' && isAbsolute(p)).slice(0, 20)
  } catch {
    // No Tuff Solo here, or it never made a backup.
  }
  return [
    join(home, 'Library', 'Application Support', 'Tuff'),
    local,
    join(home, '.config', 'Tuff'),
    /* On Windows: its data, the app itself, which is the person's own to write there, and the update it fetched and will run. */
    ...(process.platform === 'win32'
      ? [
          join(home, 'AppData', 'Roaming', 'Tuff'),
          join(home, 'AppData', 'Local', 'Programs', 'tuff-desktop'),
          join(home, 'AppData', 'Local', 'tuff-desktop-updater'),
        ]
      : []),
    ...new Set(
      [join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'), ...places].flatMap((p) => [
        join(p, 'Tuff Solo'),
        join(p, 'Tuff Local'),
      ]),
    ),
  ]
}

/** The folders of a run as Antigravity may see them: each as given and as its real path, links followed. */
export function realAndGiven(dirs) {
  const out = []
  const put = (p) => {
    if (p && !out.includes(p)) out.push(p)
  }
  for (const d of dirs) {
    if (typeof d !== 'string' || !d) continue
    put(resolve(d))
    try {
      put(realpathSync(d))
    } catch {}
  }
  return out
}

/**
 * A path as the rules must hold it: as given, and with macOS's `/var`,
 * `/tmp` and `/etc` spelled both ways — they are links to `/private/…`,
 * which Antigravity follows before it matches a rule (seen in 1.5.21), but
 * a rule written one way is not the other.
 */
export function bothSpellings(p) {
  const m = /^\/private(\/(?:var|tmp|etc)(?:\/|$).*)$/.exec(p)
  if (m) return [p, m[1]]
  const n = /^\/(?:var|tmp|etc)(?:\/|$)/.test(p)
  return n ? [p, `/private${p}`] : [p]
}

/* `${…PLUGIN_ROOT}`, `${extensionPath}` and the like in a plugin's own paths: the plugin's folder. */
const pluginPath = (root, p) => resolve(root, p.replace(/\$\{[A-Za-z_]*(?:PLUGIN_ROOT|PLUGIN_DIR|extensionPath|pluginRoot)\}/g, root))

/** A server's names a rule may need: as written, and with `-` and `.` as `_`, as a client may make them. */
const spellings = (name) => [...new Set([name, name.replace(/[-.]/g, '_')])]

/**
 * Antigravity's servers for a run in `dir` with `more` folders, read from
 * everywhere 1.5.21 reads them or is documented to — tried live where
 * marked in the runner spec:
 *
 * - `~/.gemini/config/mcp_config.json` and the older
 *   `~/.gemini/antigravity/mcp_config.json`;
 * - `.agents/mcp_config.json` (and `_agents/`, which 1.5.21 read live) in
 *   every workspace folder and every folder above it, and above each of
 *   `above` — the run's own folder's, which is a workspace folder too;
 * - every plugin: in `~/.gemini/config/plugins/`, in Antigravity's own
 *   `builtin/plugins/`, in `.agents/plugins/` of every workspace folder and
 *   above, and those a `plugins.json` names (`entries`, one level deep, and
 *   the files it `inherits`) — each server as `<plugin>_<server>` by the
 *   folder's name, the manifest's and the entry's, and as its own name;
 * - subagents' definitions (`agents/` in the same places), which can
 *   declare servers of their own: read as text only.
 *
 * Every file is read as `jsonPairs` reads it: a key in any letter case,
 * written twice or more. Answers `{ servers, files, agents, watch, capped }`:
 * `servers` each `{ names, strings, source, file }`; `files` every file
 * read, with its text, what it parsed to (or `undefined`) and its servers;
 * `agents` the subagent files' texts; `watch` every path looked at, there
 * or not, and the hooks beside them, for `agyFingerprint`; `capped` what
 * was left unread for a cap, if anything was.
 */
export function agyServers({ dir, more = [], above = [], home = homedir() }) {
  const g = geminiHome(home)
  const servers = []
  const files = []
  const agents = []
  const watch = new Set()
  const readFiles = new Map()
  let capped = null
  const cap = (what) => {
    capped ??= what
  }
  /* A file, read once by its real path: one reached again — through a
     link, or a folder given as well as its real path — is not read twice. */
  const load = (file) => {
    watch.add(file)
    let key = file
    try {
      key = realpathSync(file)
    } catch {}
    if (readFiles.has(key)) return null
    if (readFiles.size >= MOST.files) {
      cap('files')
      return null
    }
    const text = read(file)
    if (text === null) {
      readFiles.set(key, null)
      return null
    }
    const value = jsonPairs(text)
    const entry = { file, text, value, servers: [] }
    files.push(entry)
    readFiles.set(key, entry)
    return entry
  }
  const add = (entry, list, source, prefixes = []) => {
    for (const s of list) {
      const names = [...prefixes.map((p) => `${p}_${s.name}`), s.name].flatMap(spellings)
      const server = { names: [...new Set(names)], strings: s.strings, config: s.config, source, file: entry.file }
      servers.push(server)
      entry.servers.push(server)
    }
  }
  const list = (folder) => {
    watch.add(folder)
    try {
      const all = readdirSync(folder, { withFileTypes: true })
      if (all.length > MOST.entries) cap(folder)
      return all.slice(0, MOST.entries)
    } catch {
      return []
    }
  }
  /* Subagents' definitions: their text, two levels deep. */
  const readAgents = (folder) => {
    for (const e of list(folder)) {
      const p = join(folder, e.name)
      if (e.isDirectory()) {
        for (const f of list(p)) if (f.isFile()) agents.push(...[load(join(p, f.name))].filter(Boolean))
      } else if (e.isFile()) agents.push(...[load(p)].filter(Boolean))
    }
  }

  for (const file of [join(g, 'config', 'mcp_config.json'), join(g, 'antigravity', 'mcp_config.json')]) {
    const e = load(file)
    if (e?.value) add(e, serversIn(e.value), 'user')
  }
  watch.add(join(g, 'config', 'hooks.json'))

  /* Each plugin's root, with the names a plugins.json entry gives it. */
  const roots = []
  /* Every folder in `folder` is a plugin's root, whatever marks it as one. */
  const plugins = (folder, prefix = null) => {
    for (const e of list(folder)) if (e.isDirectory() || e.isSymbolicLink()) roots.push({ root: join(folder, e.name), prefix })
  }
  plugins(join(g, 'config', 'plugins'))
  plugins(join(g, 'antigravity-cli', 'builtin', 'plugins'))
  readAgents(join(g, 'config', 'agents'))

  const ups = []
  for (const d of realAndGiven([dir, ...more, ...above])) for (const up of upwards(d)) if (!ups.includes(up)) ups.push(up)
  const gitRoot = (from) =>
    upwards(from).find((u) => {
      try {
        readdirSync(join(u, '.git'))
        return true
      } catch {
        return false
      }
    })
  for (const up of ups) {
    for (const sub of DOT_DIRS) {
      const dot = join(up, sub)
      watch.add(dot)
      watch.add(join(dot, 'hooks.json'))
      const e = load(join(dot, 'mcp_config.json'))
      if (e?.value) add(e, serversIn(e.value), 'project')
      plugins(join(dot, 'plugins'))
      readAgents(join(dot, 'agents'))
    }
  }

  /* `plugins.json`: in `~/.gemini/config/` and every workspace dot-folder.
     A relative path is the folder holding the dot-folder's, or the
     repository's root; `~/` is the home folder. */
  let followed = 0
  const manifest = (file, base, depth) => {
    if (depth > MOST.depth || followed++ >= MOST.manifests) {
      if (read(file) !== null) cap(file)
      return
    }
    const e = load(file)
    if (!e?.value) return
    const where = (p) => {
      if (typeof p !== 'string' || !p) return []
      if (p.startsWith('/')) return [p]
      if (p === '~' || p.startsWith('~/')) return [join(home, p.slice(1))]
      const root = gitRoot(base)
      return [...new Set([resolve(base, p), ...(root ? [resolve(root, p)] : [])])]
    }
    for (const entry of under(e.value, 'entries').flat()) {
      const name = stringUnder(entry, 'name') ?? null
      for (const p of where(stringUnder(entry, 'path'))) {
        roots.push({ root: p, prefix: name })
        plugins(p, name)
      }
    }
    for (const entry of under(e.value, 'inherits').flat())
      for (const p of where(stringUnder(entry, 'path'))) manifest(p, dirname(p), depth + 1)
  }
  manifest(join(g, 'config', 'plugins.json'), home, 0)
  for (const up of ups) for (const sub of DOT_DIRS) manifest(join(up, sub, 'plugins.json'), up, 0)

  const seenRoots = new Set()
  for (const { root, prefix } of roots) {
    const source = `plugin:${basename(root)}`
    if (seenRoots.has(root)) continue
    seenRoots.add(root)
    watch.add(join(root, 'hooks.json'))
    const prefixes = new Set([basename(root), ...(prefix ? [prefix] : [])])
    const extra = []
    const found = []
    for (const m of MANIFESTS) {
      const e = load(join(root, m))
      if (!e?.value) continue
      const name = stringUnder(e.value, 'name')
      if (name) prefixes.add(name)
      found.push(e)
      /* A manifest may point at its servers' files — a path, a list of
         them, `${…PLUGIN_ROOT}` in one — and each is read, wherever it is. */
      for (const p of under(e.value, 'mcpServers').flat()) if (typeof p === 'string') extra.push(pluginPath(root, p))
    }
    for (const e of found) add(e, serversIn(e.value), source, [...prefixes])
    for (const f of new Set([...PLUGIN_FILES.map((f) => join(root, f)), ...extra])) {
      const e = load(f)
      if (e?.value) add(e, serversIn(e.value, f.endsWith('mcp.json')), source, [...prefixes])
    }
    readAgents(join(root, 'agents'))
  }
  return { servers, files, agents, watch: [...watch], capped }
}

/* A name a deny rule can hold: `mcp(<name>/*)` with nothing in it that
   could close the rule or widen it. */
const AGY_NAME = /^[A-Za-z0-9_.-]{1,100}$/

/** Whether a name is the agent's own server's, in any spelling: any letter case, any run of other characters as `_`. */
export const isAgentName = (name) =>
  typeof name === 'string' &&
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') === MCP_NAME

/* A name as the terminal says it: one line, short. */
const shown = (n) =>
  String(n)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .slice(0, 100)

/** `${NAME}`, `${NAME:-x}` and `$NAME` as the run's environment has them, those it does not have left as written. */
const expand = (s, env) =>
  s.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::?-[^}]*)?\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => {
    const v = env[a ?? b]
    return typeof v === 'string' ? v : m
  })

/** Whether strings reach this Tuff, as written or with the environment's variables put in. */
function reaches(strings, server, env) {
  try {
    return (
      pointsAt(strings, server) ||
      pointsAt(
        strings.map((s) => expand(s, env)),
        server,
      )
    )
  } catch {
    return false
  }
}

/** Where Antigravity keeps its cache of the servers it has connected to. */
const cacheDirs = (home) => ['antigravity-cli', 'antigravity'].map((sub) => join(geminiHome(home), sub, 'mcp'))

/** The names Antigravity has connected to before, from its own cache of their tools. */
function agyCached(home) {
  const out = []
  for (const d of cacheDirs(home)) {
    try {
      for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) out.push(e.name)
    } catch {}
  }
  return out
}

/** The person's own settings file for the CLI. */
const settingsFile = (home) => join(geminiHome(home), 'antigravity-cli', 'settings.json')

/** The files that hold what the person allowed without asking: config.json's grants, the projects', the settings file. */
function grantFiles(home) {
  const g = join(geminiHome(home), 'config')
  const out = [join(g, 'config.json'), settingsFile(home)]
  try {
    const all = readdirSync(join(g, 'projects'), { withFileTypes: true })
    /* Past 500, the rest unread could hold a grant: the run does not start (`capped`). */
    if (all.length > 500) out.capped = join(g, 'projects')
    for (const e of all.slice(0, 500)) if (e.isFile() && e.name.endsWith('.json')) out.push(join(g, 'projects', e.name))
  } catch {}
  return out
}

/**
 * The servers the person has told Antigravity to allow without asking —
 * `mcp(<name>/…)` saved in `~/.gemini/config/config.json` (its
 * `globalPermissionGrants`, which the CLI honoured live in 1.5.21), in a
 * project's file under `~/.gemini/config/projects/`, or in the settings
 * file's own `permissions.allow` — by name; and whether one of them names
 * every server, or servers by a wildcard (`mcp(*)`, or a `*` in a server’s name).
 */
function agyGranted(home) {
  const names = new Set()
  let wildcard = false
  for (const file of grantFiles(home)) {
    const v = jsonPairs(read(file) ?? '')
    for (const s of stringsIn(v)) {
      const m = /^\s*mcp\(\s*([^/)]*)/i.exec(s)
      if (!m) continue
      const name = m[1].trim()
      if (!name || name.includes('*')) wildcard = true
      else names.add(name)
    }
  }
  return { names: [...names], wildcard }
}

/**
 * What a run of Antigravity must deny, or why it cannot start.
 *
 * `deny`: every name a rule must hold — each server of the person's that
 * reaches this Tuff, by every name it may go by (written as it is or with
 * the run's environment in it); each name Antigravity has connected to
 * before or been told to allow, whose config the runner cannot find, since
 * it may come from somewhere the runner does not read; and with `all`,
 * every server of the person's it can name.
 *
 * `refuse`: what stops the run — a server called `tuff_agent` in any
 * spelling, which would stand in front of the agent's own, since theirs
 * wins by name (`clash`); one that reaches this Tuff under a name no rule
 * can hold (`name`); a config file that names this Tuff and cannot be read
 * (`unreadable`), or that names it somewhere other than a server the
 * runner read (`hidden`); a subagent's definition that names it, whose
 * servers no rule is known to hold (`agent`); more of the person's config
 * than the runner reads (`capped`); in careful, a saved grant that allows
 * servers by a wildcard, which would let in one the runner cannot name
 * (`wildcard`); the person's settings file that cannot be read, whose
 * denies would be lost (`settings`).
 *
 * `skipped`: servers of theirs, not this Tuff, that `all` could not name.
 * `names`: every server name the runner knows, for the watch while it runs.
 * `watch`: the paths of the person's config to fingerprint; `soft` those
 * Antigravity writes itself (its cache) and the grants, which are read again
 * rather than taken as a change.
 */
export function agyIsolation({ dir, more = [], above = [], server, home = homedir(), all = false, careful = !all, env = {} }) {
  const { servers, files, agents, watch, capped } = agyServers({ dir, more, above, home })
  const deny = []
  const refuse = []
  const skipped = []
  const put = (list, v) => {
    if (!list.includes(v)) list.push(v)
  }
  const known = new Set()
  for (const { names, strings } of servers) {
    for (const n of names) known.add(n)
    const clash = names.find(isAgentName)
    if (clash !== undefined) {
      if (!refuse.some((r) => r.why === 'clash')) refuse.push({ name: shown(clash), why: 'clash' })
      continue
    }
    const ours = reaches(strings, server, env)
    if (!ours && !all) continue
    for (const name of names) {
      if (AGY_NAME.test(name)) {
        put(deny, name)
        /* A rule in another letter case, for a reader that folds them. */
        if (name.toLowerCase() !== name && ours) put(deny, name.toLowerCase())
      } else if (ours) refuse.push({ name: shown(name), why: 'name' })
      else put(skipped, shown(name))
    }
  }
  const agentFiles = new Set(agents.map((a) => a.file))
  for (const a of agents) if (reaches([a.text], server, env)) refuse.push({ file: a.file, why: 'agent' })
  for (const f of files) {
    if (agentFiles.has(f.file)) continue
    if (f.value === undefined) {
      if (reaches([f.text], server, env)) refuse.push({ file: f.file, why: 'unreadable' })
      continue
    }
    /* This Tuff written more often in the file than in the servers read
       from it: somewhere a reader other than this one might take it from. */
    const count = (strings) => strings.filter((s) => reaches([s], server, env)).length
    const inServers = f.servers.reduce((n, s) => n + count(s.strings), 0)
    if (count(stringsIn(f.value)) > inServers) refuse.push({ file: f.file, why: 'hidden' })
  }
  const grantsCapped = grantFiles(home).capped
  if (capped ?? grantsCapped) refuse.push({ file: capped ?? grantsCapped, why: 'capped' })
  const granted = agyGranted(home)
  if (careful && granted.wildcard) refuse.push({ why: 'wildcard' })
  const theirs = read(settingsFile(home))
  if (theirs !== null && jsonPairs(theirs) === undefined) refuse.push({ file: settingsFile(home), why: 'settings' })
  for (const name of [...agyCached(home), ...granted.names]) {
    if (isAgentName(name) || !AGY_NAME.test(name)) continue
    if (all || !known.has(name)) put(deny, name)
  }
  const soft = [...cacheDirs(home), ...grantFiles(home), join(geminiHome(home), 'config', 'projects')]
  return { deny, refuse, skipped, names: [...known], watch, soft }
}

/**
 * A fingerprint of every path a run's isolation was read from: each one's
 * kind, size, change time and inode, as itself and as what a link to it
 * leads to, or that it is not there. Two that differ mean something was
 * added, removed or written since — through a link too.
 */
export function agyFingerprint(paths) {
  const out = []
  const of = (st) => `${st.mode}\0${st.size}\0${st.mtimeMs}\0${st.ctimeMs}\0${st.ino}`
  for (const p of paths) {
    let a = '-'
    let b = '-'
    try {
      a = of(lstatSync(p))
    } catch {}
    try {
      b = of(statSync(p))
    } catch {}
    out.push(`${p}\0${a}\0${b}`)
  }
  return out.join('\n')
}

/* An allow rule of the person's that names MCP servers by a wildcard: kept out of careful, where a server the runner cannot see would be allowed by it. */
const anyServer = (rule) => /^\s*mcp\(\s*(\*|[^/)]*\*)/i.test(rule)

/**
 * The settings Antigravity is given for one run (`--settings`, never
 * saved), each key standing in place of the person's own for the session:
 * their permission rules from `~/.gemini/antigravity-cli/settings.json`
 * kept — read as `jsonPairs` reads them, `permissions` in any letter case
 * and every time it is written — less, in careful, an allow that names MCP
 * servers by a wildcard; the agent's server allowed in careful, where
 * nobody is there to answer a prompt; every server in `deny` denied whole
 * — deny wins over ask and allow, theirs and their saved grants included
 * (tried in 1.5.21) — and slash commands off. In careful also
 * `toolPermission: request-review` and no file access outside the
 * workspace, whatever theirs says: a command, or a file outside, asks, and
 * asking with nobody there is a refusal that ends the turn. Their own
 * `command(…)` allows are kept, as Claude Code's careful keeps theirs: it
 * is the CLI's own permission settings, with edits accepted.
 */
export function agySettings({ deny = [], preset = 'careful', home = homedir() } = {}) {
  const file = jsonPairs(read(settingsFile(home)) ?? '{}')
  const perms = under(file, 'permissions')
  const list = (key) => perms.flatMap((p) => under(p, key).flat()).filter((x) => typeof x === 'string')
  const careful = preset !== 'trusted'
  const allow = list('allow').filter((r) => !careful || !anyServer(r))
  if (careful) allow.push(`mcp(${MCP_NAME}/*)`)
  const denied = [...list('deny'), ...deny.filter((n) => AGY_NAME.test(n) && !isAgentName(n)).map((n) => `mcp(${n}/*)`)]
  return {
    permissions: { allow, ask: list('ask'), deny: denied },
    disableSlashCommands: true,
    ...(careful ? { toolPermission: 'request-review', allowNonWorkspaceAccess: false } : {}),
  }
}
