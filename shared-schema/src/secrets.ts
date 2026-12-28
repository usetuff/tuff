/**
 * Keys and tokens as they stand in text.
 *
 * One list for the screen that asks before a key is sent, the server that
 * refuses an agent's, and the mask over a run's own reports: a second list
 * is a key one of them does not see.
 *
 * By prefix, alphabet and length alone. There is no rule for a long random
 * string: agents paste hashes, ids and lock files out of logs all day, and
 * a question asked about each of those is one nobody reads by the evening.
 *
 * Linear in the text. One pattern finds where a key could begin, and from
 * there a run of its alphabet is measured once: a key found is stepped
 * over, and one that is not is given up on within its shortest length.
 * Nothing here backtracks, and nothing here writes a key anywhere.
 */
export const SECRET_KINDS = ['anthropic', 'openai', 'github', 'aws', 'slack', 'stripe', 'google', 'tuff', 'private_key'] as const
export type SecretKind = (typeof SECRET_KINDS)[number]

/** One key in a text: what it is, where it starts, how long it is, and what of it is not secret. */
export type FoundSecret = { kind: SecretKind; at: number; length: number; prefix: string }

/**
 * What Tuff itself issues, by the prefix `generateToken` puts first
 * (`server/src/auth/crypto.ts`): each is that, an underscore and thirty-two
 * random bytes. A test reads the server for the prefixes it uses, so a new
 * one is a red test until it stands here.
 */
export const TUFF_PREFIXES = [
  'tok',
  'ref',
  'rft',
  'whs',
  'code',
  'rst',
  'eml',
  'apv',
  'inv',
  'hof',
  'hob',
  'lkd',
  'bnd',
  'chs',
  'hcb',
  'lnk',
] as const

/** A format: what it starts with, and what follows — `rest` measured from the end of the prefix. */
type Format = {
  kind: SecretKind
  rest: RegExp
  /** What may not follow it, where its length is exact. */
  not?: RegExp
  /** Asked of what was measured, where a word could have the shape. */
  is?: (rest: string) => boolean
}

/* What makes a key of an exact length a longer word. An underscore or a dash
   after one is Markdown's, or a sentence's, and the key is whole before it. */
const WORD = /[A-Za-z0-9]/
const github = { kind: 'github', rest: /[A-Za-z0-9]{36,}/y } as const satisfies Format
/* An installation's token grew dots, dashes and underscores; the stop a
   sentence ends with is not a part of it. */
const installation: Format = { kind: 'github', rest: /[A-Za-z0-9_.-]{35,}[A-Za-z0-9]/y }
/* `code_` and `ref_` begin ordinary names in a log, and those are lower
   case: thirty-two random bytes with no capital come once in four billion. */
const tuff: Format = { kind: 'tuff', rest: /[A-Za-z0-9_-]{43}/y, not: WORD, is: (rest) => /[A-Z]/.test(rest) }

const FORMATS: Record<string, Format> = {
  'sk-ant-': { kind: 'anthropic', rest: /[A-Za-z0-9_-]{32,}/y },
  'sk-proj-': { kind: 'openai', rest: /[A-Za-z0-9_-]{40,}/y },
  'sk-svcacct-': { kind: 'openai', rest: /[A-Za-z0-9_-]{40,}/y },
  'sk-admin-': { kind: 'openai', rest: /[A-Za-z0-9_-]{40,}/y },
  'sk-': { kind: 'openai', rest: /[A-Za-z0-9]{32,}/y },
  ghp_: github,
  gho_: github,
  ghu_: github,
  ghr_: github,
  ghs_: installation,
  github_pat_: { kind: 'github', rest: /[A-Za-z0-9_]{60,}/y },
  AKIA: { kind: 'aws', rest: /[A-Z0-9]{16}/y, not: WORD },
  /* A continent too: ASIAN in capitals runs on into other words, and words
     have no digit in them. */
  ASIA: { kind: 'aws', rest: /[A-Z0-9]{16}/y, not: WORD, is: (rest) => /[0-9]/.test(rest) },
  sk_live_: { kind: 'stripe', rest: /[A-Za-z0-9]{16,}/y },
  rk_live_: { kind: 'stripe', rest: /[A-Za-z0-9]{16,}/y },
  AIza: { kind: 'google', rest: /[A-Za-z0-9_-]{35}/y, not: WORD },
  ...Object.fromEntries([...'abcdeoprs'].map((c) => [`xox${c}-`, { kind: 'slack', rest: /[A-Za-z0-9%-]{20,}/y } satisfies Format])),
  ...Object.fromEntries(TUFF_PREFIXES.map((p) => [`${p}_`, tuff])),
}

/* The longest first, so `sk-ant-` is not read as `sk-`. */
const STARTS = new RegExp(
  Object.keys(FORMATS)
    .sort((a, b) => b.length - a.length)
    .concat('-----BEGIN ')
    .join('|'),
  'g',
)

const PEM = /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/y
const PEM_END = /-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/y
/* The lines of a key whose last line did not come with it: a report cut in
   the middle still holds most of one. Break and line share no letter, so
   there is one way to read any text. */
const PEM_LINES = /(?:(?:\s|\\[nr])*[A-Za-z0-9+/=]{40,})*/y
/* Longer than a key of any size people use, and short enough that a header
   named in one paragraph is not joined to a footer named in another. */
const PEM_MOST = 16_384

/**
 * Whether a key can begin here: not in the middle of a word, so `task-…`
 * is not an `sk-…`. The letter of a line break written out (`\n`), the end
 * of a `%3D` and the end of a terminal's colour (`[32m`) are not a word it is
 * in the middle of.
 */
function begins(text: string, at: number): boolean {
  if (at === 0 || !/[A-Za-z0-9]/.test(text[at - 1]!)) return true
  if (at >= 2 && text[at - 2] === '\\' && /[nrt]/.test(text[at - 1]!)) return true
  if (at >= 3 && text[at - 3] === '%' && /^[0-9A-Fa-f]{2}$/.test(text.slice(at - 2, at))) return true
  return /[mK]/.test(text[at - 1]!) && /\[[0-9;]{0,16}[mK]$/.test(text.slice(Math.max(0, at - 18), at))
}

/** Every key in a text, in the order they stand. */
export function secretsIn(text: string): FoundSecret[] {
  const found: FoundSecret[] = []
  /* The next last line of a key, found once and kept until it is passed, so
     a text of headers alone is read once and not once for each. */
  let foot = -1
  STARTS.lastIndex = 0
  for (let m = STARTS.exec(text); m; m = STARTS.exec(text)) {
    const at = m.index
    const start = m[0]
    if (start === '-----BEGIN ') {
      PEM.lastIndex = at
      const head = PEM.exec(text)?.[0]
      if (!head) continue
      /* The header alone is enough to ask about, whatever became of the
         lines after it; with its last line, it is cut to that. */
      const after = at + head.length
      if (foot < after) foot = text.indexOf('-----END ', after)
      if (foot < 0) foot = Number.POSITIVE_INFINITY
      let end = after
      if (foot - after <= PEM_MOST && !text.slice(after, foot).includes('-----BEGIN ')) {
        PEM_END.lastIndex = foot
        end = foot + (PEM_END.exec(text)?.[0].length ?? after - foot)
      }
      if (end === after) {
        PEM_LINES.lastIndex = after
        end = after + (PEM_LINES.exec(text)?.[0].length ?? 0)
      }
      STARTS.lastIndex = end
      /* Cut already by the mask below: what is left is no key. */
      if (end === after && text[after] === '…') continue
      found.push({ kind: 'private_key', at, length: end - at, prefix: head })
      continue
    }
    if (!begins(text, at)) continue
    const f = FORMATS[start]!
    const from = at + start.length
    f.rest.lastIndex = from
    const rest = f.rest.exec(text)?.[0]
    if (!rest) continue
    const end = from + rest.length
    if (f.not && end < text.length && f.not.test(text[end]!)) continue
    if (f.is && !f.is(rest)) continue
    found.push({ kind: f.kind, at, length: end - at, prefix: start })
    STARTS.lastIndex = end
  }
  return found
}

/** The text with every key cut to what it starts with, and `…` for the rest. */
export function maskSecrets(text: string): string {
  let out = ''
  let from = 0
  for (const s of secretsIn(text)) {
    out += `${text.slice(from, s.at)}${s.prefix}…`
    from = s.at + s.length
  }
  return from === 0 ? text : out + text.slice(from)
}

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: unknown; marks?: unknown }

/* Blocks that hold a line of words, where nothing in them says so. */
const LINES = new Set(['paragraph', 'heading', 'codeBlock'])

/**
 * The words of a body as they read, a line for each block, and beside them
 * the strings that are not on the page — a link's address, a file's name —
 * each with where in the words it stands.
 *
 * Words marked in the middle are one run here: a key half of which is bold
 * is a key.
 */
export function bodyWords(body: unknown): { text: string; beside: { at: number; text: string }[] } {
  let text = ''
  const beside: { at: number; text: string }[] = []
  const strings = (attrs: unknown) => {
    if (!attrs || typeof attrs !== 'object') return
    for (const v of Object.values(attrs)) if (typeof v === 'string' && v.length > 15) beside.push({ at: text.length, text: v })
  }
  const walk = (node: unknown, deep: number) => {
    if (!node || typeof node !== 'object' || deep > 400) return
    const n = node as Node
    if (typeof n.text === 'string') {
      if (Array.isArray(n.marks)) for (const mark of n.marks) strings((mark as Node | null)?.attrs)
      text += n.text
      return
    }
    strings(n.attrs)
    const inside: unknown[] = Array.isArray(n.content) ? n.content : []
    const line = LINES.has(n.type ?? '') || inside.some((c) => typeof (c as Node | null)?.text === 'string')
    for (const c of inside) walk(c, deep + 1)
    if (line || n.type === 'hardBreak') text += '\n'
    /* A picture, a name: something stands there, and no key runs through it. */
    else if (inside.length === 0) text += '\uFFFC'
  }
  walk(body, 0)
  return { text, beside }
}
