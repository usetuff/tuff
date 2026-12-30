/**
 * A change of a few words, made in the body itself.
 *
 * An agent that changed two words in a document wrote the whole of it back,
 * converted to Markdown and back again, and whatever the conversion could
 * not carry — a mention, a chip, a comment's mark, a picture's size — was
 * changed with it. Here each edit names the words it replaces, found once
 * in the body's text, and only those words are touched: every node and mark
 * around them is the one that was there.
 *
 * And the other half: a whole body written back from Markdown keeps every
 * block whose Markdown it did not change (`keepSaid`), so what Markdown
 * cannot say is not taken as changed on a task or an announcement either.
 *
 * Run in the server's own thread, for any token, so every step is linear in
 * what it is given and bounded: `old` and `new` at `WORDS_MOST`, a call at
 * `PLACES_MOST` places, and the body it makes at the caller's `most`,
 * counted before anything is built — the review of built a 200 MB
 * body from one `all` before any size was asked.
 */

import { captionRoundTrip } from './markdown.js'

type Mark = { type: string; attrs?: Record<string, unknown> }
export type Node = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: Mark[]; content?: Node[] }
export type Edit = {
  old: string
  new: string
  all?: boolean | undefined
  /** A comment's id: `old` is the words its mark is on, there and nowhere
      else, whole — an accepted suggestion. */
  thread?: string | undefined
}

/** Said to the agent as the tool's refusal; nothing has been written. */
export class EditRefused extends Error {}
/** The words a thread is on are not the ones it was made on any more. */
export class WordsMoved extends EditRefused {}

/** How long an `old` or a `new` may be. */
export const WORDS_MOST = 20_000
/** How many places one call may replace, all its edits together. */
export const PLACES_MOST = 1_000
/** How many edits one call may make. */
export const EDITS_MOST = 50

/** A node that is not words, standing as one character. */
const OBJ = '￼'
const ATOMS = new Set(['hardBreak', 'mention', 'taskref', 'docref'])
const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'detailsSummary'])
/* A toggle's line holds words alone: no line break. */
const WORDS_ONLY = new Set(['detailsSummary'])

/** What a node inside a line reads as — what the Markdown the tools write says of it. */
export function token(n: Node): string {
  if (n.type === 'text') return n.text ?? ''
  if (n.type === 'hardBreak') return '\n'
  const a = n.attrs ?? {}
  if (n.type === 'mention' && typeof a.label === 'string' && a.label) return `@${a.label}`
  if (n.type === 'taskref' && typeof a.number === 'number')
    return typeof a.key === 'string' && a.key ? `${a.key}-${a.number}` : `#${a.number}`
  if (n.type === 'docref' && typeof a.title === 'string' && a.title) return a.title
  return OBJ
}

/** A block whose content is words: a paragraph, a heading, a code block, a toggle's line. */
export const isLine = (n: Node) =>
  TEXTBLOCKS.has(n.type) ||
  (Array.isArray(n.content) && n.content.length > 0 && n.content.every((k) => k.type === 'text' || ATOMS.has(k.type)))

/** Every line of the body, in order, with where it stands: its index in each `content` from the body down. */
function linesOf(body: Node): { line: Node; path: number[] }[] {
  const out: { line: Node; path: number[] }[] = []
  const walk = (n: Node, path: number[]) => {
    if (path.length > 200 || !n || typeof n !== 'object') return
    if (n.type !== 'doc' && isLine(n)) out.push({ line: n, path })
    else (n.content ?? []).forEach((k, i) => walk(k, [...path, i]))
  }
  walk(body, [])
  return out
}

const textOf = (line: Node) => (line.content ?? []).map(token).join('')

/** Where `words` stand in `said`, not overlapping. */
function places(said: string, words: string): number[] {
  const out: number[] = []
  for (let at = said.indexOf(words); at >= 0; at = said.indexOf(words, at + words.length)) out.push(at)
  return out
}

/*
 * The words as the read writes them, put back as the body has them: a line
 * break is written `  ` and a new line, and a bracket either way and a
 * cell's pipe after a backslash (`prompt.ts`).
 */
const asRead = (s: string) => s.replace(/ {2}\n/g, '\n').replace(/\\([[\]|])/g, '$1')

/* What the read writes around words, which the body does not have: a
   line's list mark, heading or quote, and the marks `**`, `*`, `~~` and
   backticks. Links are taken apart by `unlinked`. */
const LINE_MARK = /^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|(?:[-*+]|\d{1,9}[.)])[ \t]+)/
const MARKS = /\*\*|~~|`+|\*/g

/**
 * `[words](address)` and `![words](address)` as their words, in one pass:
 * where each `]` and each `)` next stands is found once, from the end, so
 * a run of `[` costs no more than its length — a pattern tried at every
 * bracket read the rest of the text again from each.
 */
function unlinked(s: string): string {
  const n = s.length
  const close = new Int32Array(n + 2).fill(n)
  const paren = new Int32Array(n + 2).fill(n)
  for (let i = n - 1; i >= 0; i--) {
    const c = s[i]!
    close[i] = c === ']' || c === '\n' ? i : close[i + 1]!
    paren[i] = c === ')' || c === ' ' || c === '\t' || c === '\n' ? i : paren[i + 1]!
  }
  let out = ''
  let i = 0
  while (i < n) {
    const at = s[i] === '!' && s[i + 1] === '[' ? i + 1 : s[i] === '[' ? i : -1
    if (at >= 0) {
      const end = close[at + 1]!
      if (end < n && s[end] === ']' && s[end + 1] === '(') {
        const shut = paren[end + 2]!
        if (shut < n && s[shut] === ')' && shut > end + 2) {
          out += s.slice(at + 1, end)
          i = shut + 1
          continue
        }
      }
    }
    out += s[i]
    i++
  }
  return out
}

/** The words as they read, with the Markdown taken off — linear in their length. */
export function unmarked(s: string): string {
  return unlinked(
    s
      .split('\n')
      .map((l) => l.replace(LINE_MARK, ''))
      .join('\n'),
  ).replace(MARKS, '')
}

/*
 * `new` beside an `old` that was found only with its Markdown taken off.
 * `new` is plain text and nothing in it is read: only what the read put
 * around the words and the agent copied on both — the same line marks at
 * the start of the same lines, and the same run of `**`, `*`, `~~` and
 * backticks in the same order — is taken off it too. A link, an underscore
 * or anything inside a word stays as written.
 */
function sameMarksOff(old: string, next: string): string {
  const oldLines = old.split('\n')
  const lines = next.split('\n').map((l, i) => {
    const m = LINE_MARK.exec(oldLines[i] ?? '')
    return m && l.startsWith(m[0]) ? l.slice(m[0].length) : l
  })
  const joined = lines.join('\n')
  const runs = (s: string) => (s.match(MARKS) ?? []).join('\u0000')
  const theirs = runs(old)
  return theirs && runs(joined) === theirs ? joined.replace(MARKS, '') : joined
}

const sameMarks = (a: Node, b: Node) => JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? [])

/* Sizes in bytes, as the body's bounds are:
   counted in characters, a body of Chinese was three times its bound. The
   words a place replaces are taken off at one byte each, which is never
   more than they were. */
const bytes = (s: string) => Buffer.byteLength(s, 'utf8')

/** `marks`: what the new words wear, where that is not the first of the old. */
type Range = { from: number; to: number; words: string; marks?: Mark[] }
type Meter = { size: number; most: number }

/** The first child whose span ends after `pos`. */
function childAt(spans: readonly (readonly [number, number])[], pos: number): number {
  let lo = 0
  let hi = spans.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (spans[mid]![1] > pos) hi = mid
    else lo = mid + 1
  }
  return lo
}

/**
 * The line with each range of its text replaced, in one pass over its
 * children whatever the number of ranges. A node that is not words and is
 * cut by a range is taken whole, its own text kept around the new words;
 * the new words wear the marks of the first words they replace, or of the
 * words before them when they replace none — as typing there would. What
 * it will add is counted against `meter` before anything is built.
 */
function replaceIn(line: Node, given: Range[], meter: Meter): void {
  const kids = line.content ?? []
  const spans: [number, number][] = []
  let pos = 0
  for (const k of kids) {
    const len = token(k).length
    spans.push([pos, pos + len])
    pos += len
  }
  /* A range that cuts a node which is not words takes the whole of it. */
  const ranges: Range[] = []
  for (const g of given) {
    let { from, to, words } = g
    const a = kids[childAt(spans, from)]
    const ai = childAt(spans, from)
    if (a && a.type !== 'text' && spans[ai]![0] < from) {
      words = token(a).slice(0, from - spans[ai]![0]) + words
      from = spans[ai]![0]
    }
    const bi = childAt(spans, to)
    const b = kids[bi]
    if (b && b.type !== 'text' && spans[bi]![0] < to) {
      words = words + token(b).slice(to - spans[bi]![0])
      to = spans[bi]![1]
    }
    const last = ranges[ranges.length - 1]
    if (last && from < last.to)
      throw new EditRefused('Two of the places cut into the same mention or task. Give the words around each so they are found apart.')
    ranges.push({ from, to, words, ...(g.marks ? { marks: g.marks } : {}) })
  }
  /* Each range's style, and what the line will grow by, before building it. */
  const textAt = (i: number) => (kids[i]?.type === 'text' ? kids[i] : undefined)
  const styles = ranges.map(({ from, to, marks }) => {
    if (marks) return marks
    const j = childAt(spans, from)
    if (from < to) {
      for (let i = j; i < kids.length && spans[i]![0] < to; i++) if (kids[i]!.type === 'text') return kids[i]!.marks
    }
    const inside = textAt(j)
    if (inside && spans[j]![0] < from) return inside.marks
    return (j > 0 && spans[j - 1]![1] === from ? textAt(j - 1)?.marks : undefined) ?? textAt(j)?.marks
  })
  /* What the body grows by, at most: the new words written out, less the
     words they replace, and a node or two with their marks only where the
     new words do not join the run they are in — a place inside one run of
     the same marks joins it, and adds nothing but its words. */
  let grows = 0
  ranges.forEach((r, i) => {
    const j = childAt(spans, r.from)
    const within =
      kids[j]?.type === 'text' &&
      spans[j]![0] <= r.from &&
      spans[j]![1] >= r.to &&
      JSON.stringify(kids[j]!.marks ?? []) === JSON.stringify(styles[i] ?? [])
    const marks = (styles[i] ? bytes(JSON.stringify(styles[i])) : 0) + 40
    /* Each new line in a line of words is a line break and a run of words
       after it, its marks written again with it: a `\n` is two nodes, not
       two characters (the last review stored ten megabytes from forty
       kilobytes of new lines). */
    let breaks = 0
    let runs = 0
    if (line.type !== 'codeBlock' && !WORDS_ONLY.has(line.type)) {
      for (let at = r.words.indexOf('\n'); at >= 0; at = r.words.indexOf('\n', at + 1)) {
        breaks++
        if (at + 1 < r.words.length && r.words[at + 1] !== '\n') runs++
      }
    }
    const nodes = (within && breaks === 0 ? 0 : 2 * marks) + breaks * 22 + runs * marks
    grows += bytes(JSON.stringify(r.words)) - 2 - (r.to - r.from) + nodes
  })
  /* Refused only when it grows past the bound: a body already past it may still be made smaller. */
  if (grows > 0 && meter.size + grows > meter.most)
    throw new EditRefused('This would make the body too large to save. Change fewer places, or with fewer words.')
  meter.size += grows

  const out: Node[] = []
  /* Joined at a seam with words of the same marks: the two pieces of a
     node cut in two come back as one. Nothing else is joined. */
  const push = (n: Node, seam: boolean) => {
    const l = out[out.length - 1]
    if (seam && l && l.type === 'text' && n.type === 'text' && sameMarks(l, n))
      out[out.length - 1] = { ...l, text: (l.text ?? '') + (n.text ?? '') }
    else out.push(n)
  }
  /* What lies between two places in the text, as it was. */
  let k = 0
  const keep = (from: number, to: number) => {
    let seam = true
    while (k < kids.length && spans[k]![1] <= from) k++
    for (; k < kids.length && spans[k]![0] < to; k++) {
      const [a, b] = spans[k]!
      const kid = kids[k]!
      if (kid.type === 'text') {
        const t = kid.text ?? ''
        const piece = a >= from && b <= to ? kid : { ...kid, text: t.slice(Math.max(0, from - a), Math.min(t.length, to - a)) }
        if (piece.text) push(piece, seam)
      } else if (a >= from && b > a) push(kid, seam)
      seam = false
      if (b > to) break
    }
  }
  const words = WORDS_ONLY.has(line.type)
    ? (w: string) => [w.replace(/\n/g, ' ')]
    : line.type === 'codeBlock'
      ? (w: string) => [w]
      : (w: string) => w.split('\n')
  let at = 0
  ranges.forEach((r, i) => {
    keep(at, r.from)
    const marks = styles[i]
    let seam = true
    words(r.words).forEach((p, j) => {
      if (j > 0) {
        push({ type: 'hardBreak' }, false)
        seam = false
      }
      if (p) push(marks?.length ? { type: 'text', text: p, marks } : { type: 'text', text: p }, seam)
      seam = false
    })
    at = r.to
  })
  keep(at, pos)
  if (out.length) line.content = out
  else delete line.content
}

const WORD = /[\p{L}\p{N}_]/u
/* An emoji is two characters here, and half of one is no text at all. */
const inPair = (s: string, at: number) => /[\uD800-\uDBFF]/.test(s[at - 1]!) && /[\uDC00-\uDFFF]/.test(s[at]!)
/* What belongs to the character before it — an accent, a skin tone, a flag's
   tags — and what ties two together: a stretch never begins or ends inside. */
const TIED = /[\p{M}\p{Default_Ignorable_Code_Point}\p{Emoji_Modifier}]/uy
const inOne = (s: string, at: number) => {
  TIED.lastIndex = at
  return /[\u00ad\u200c\u200d\u2060]/.test(s[at - 1]!) || TIED.test(s)
}
/** Whether `at` is between two words of `s`, or at one of its ends — not inside a word. */
const edge = (s: string, at: number) =>
  at <= 0 || at >= s.length || (!inPair(s, at) && !inOne(s, at) && (!WORD.test(s[at - 1]!) || !WORD.test(s[at]!)))

/**
 * The stretch where two texts differ, in whole words: what is the same at
 * both ends is not touched — a chip or a link named only for context stays
 * the node it is — and a word changed is replaced whole, in one style,
 * rather than keeping a letter it shared with the old one.
 */
function trimmed(old: string, next: string): [number, number, string] {
  let head = 0
  while (head < old.length && head < next.length && old[head] === next[head]) head++
  while (head > 0 && !(edge(old, head) && edge(next, head))) head--
  let tail = 0
  while (tail < old.length - head && tail < next.length - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++
  while (tail > 0 && !(edge(old, old.length - tail) && edge(next, next.length - tail))) tail--
  return [head, old.length - tail, next.slice(head, next.length - tail)]
}

const quote = (s: string) => JSON.stringify(s.length > 120 ? `${s.slice(0, 117)}…` : s)

type Found = { old: string; next: string; hits: [number, number[]][]; found: number }

/** Where an edit's `old` stands in the lines' words, as the body has them, with its `new` beside it. */
function findWords(texts: string[], e: Edit, which: string): Found {
  /* Each line's places for these words, and how many in all. */
  const find = (w: string) => {
    const hits: [number, number[]][] = []
    let n = 0
    texts.forEach((t, k) => {
      if (!t.includes(w)) return
      const at = places(t, w)
      hits.push([k, at])
      n += at.length
    })
    return { hits, n }
  }
  let old = e.old
  let next = e.new
  let hit = find(old)
  /* Copied from a read: tried as the body has the words, then without
     the Markdown around them. */
  if (hit.n === 0) {
    const read = asRead(old)
    const asIs = read !== old ? find(read) : hit
    if (asIs.n > 0) {
      old = read
      next = asRead(next)
      hit = asIs
    } else {
      const bare = unmarked(read)
      const without = bare && bare !== old ? find(bare) : hit
      if (without.n > 0) {
        old = bare
        next = sameMarksOff(read, asRead(next))
        hit = without
      }
    }
  }
  const found = hit.n
  if (found === 0) {
    const joined = texts.join('\n')
    const across = unmarked(asRead(e.old)).replace(/\n+/g, '\n')
    if (across.includes('\n') && joined.includes(across))
      throw new EditRefused(
        `${which}${quote(e.old)} runs across more than one paragraph, heading, list item or cell. Change one block at a time: an edit for each, or the whole body.`,
      )
    throw new EditRefused(
      `${which}${quote(e.old)} is not in the body. old is matched against the words as they read, exactly — spaces and capitals included, without Markdown (no **, backticks, # or link addresses). Read it again and copy the words.`,
    )
  }
  if (found > 1 && !e.all)
    throw new EditRefused(
      `${which}${quote(e.old)} is in the body ${found} times. Give more of the words around it so it is found once, or pass all: true to replace every one.`,
    )
  return { old, next, hits: hit.hits, found }
}

/** The children of a line with where each stands in its words. */
function spansOf(line: Node): { kid: Node; from: number; to: number }[] {
  let pos = 0
  return (line.content ?? []).map((kid) => {
    const from = pos
    pos += token(kid).length
    return { kid, from, to: pos }
  })
}

const EACH_SIDE =
  'A mention, a task, a line break, a link or other formatting is among the words this changes, and accepting it would lose that. Send an edit for the words on each side of it.'

const threadIds = (n: Node) =>
  (n.marks ?? []).flatMap((m) =>
    m.type === 'comment'
      ? String(m.attrs?.ids ?? '')
          .split(/\s+/)
          .filter(Boolean)
      : [],
  )
const worn = (n: Node) =>
  JSON.stringify(
    (n.marks ?? [])
      .filter((m) => m.type !== 'comment')
      .map((m) => JSON.stringify([m.type, m.attrs ?? {}]))
      .sort(),
  )

/**
 * What words put in place of a stretch of a line wear, when nothing is lost
 * by it: the stretch is words alone, in one formatting. The threads on any
 * of them stay on what they become. Null when something would be lost.
 */
function wornBy(line: Node, from: number, to: number): Mark[] | null {
  const on = spansOf(line).filter((s) => s.from < to && s.to > from)
  const first = on[0]?.kid
  if (!first || on.some((s) => s.kid.type !== 'text' || worn(s.kid) !== worn(first))) return null
  const ids = [...new Set(on.flatMap((s) => threadIds(s.kid)))]
  return [
    ...(first.marks ?? []).filter((m) => m.type !== 'comment'),
    ...(ids.length ? [{ type: 'comment', attrs: { ids: ids.join(' ') } }] : []),
  ]
}

/**
 * The one stretch a thread's mark is on, when it still says `old` and no
 * more: from its first marked words to its last, in one line, words alone in
 * one formatting. Anything else — changed, gone, made bold in the middle,
 * split in two lines, copied — is `WordsMoved`.
 */
function wordsOfThread(lines: Node[], texts: string[], thread: string, e: Edit): Found {
  const marked = (n: Node) => n.type === 'text' && threadIds(n).includes(thread)
  const on: [number, number, number][] = []
  lines.forEach((line, k) => {
    const its = spansOf(line).filter((x) => marked(x.kid))
    if (its.length) on.push([k, its[0]!.from, its[its.length - 1]!.to])
  })
  const one = on[0]
  if (on.length !== 1 || !one || texts[one[0]]!.slice(one[1], one[2]) !== e.old || !wornBy(lines[one[0]]!, one[1], one[2]))
    throw new WordsMoved('These words have changed since the edit was suggested.')
  return { old: e.old, next: e.new, hits: [[one[0], [one[1]]]], found: 1 }
}

/**
 * The edits applied in order to a copy of the body, each to what the one
 * before left. Throws `EditRefused` — and nothing is applied — when an
 * `old` is not there, is there more than once without `all`, runs from one
 * block into another, or when the call would replace more than
 * `PLACES_MOST` places or make a body past `most` characters of JSON.
 */
export function applyEdits(
  body: unknown,
  edits: Edit[],
  most = Number.POSITIVE_INFINITY,
): { body: Node; replaced: number; touched: number[][] } {
  if (edits.length > EDITS_MOST) throw new EditRefused(`At most ${EDITS_MOST} edits at once.`)
  const doc = structuredClone((body && typeof body === 'object' ? body : { type: 'doc', content: [] }) as Node)
  const start = bytes(JSON.stringify(doc))
  const meter: Meter = { size: start, most }
  /* The lines and their words, read once for the call: an edit changes a
     line's words and never which lines there are, so only the lines it
     touched are read again for the next. */
  const all = linesOf(doc)
  const lines = all.map((l) => l.line)
  const texts = lines.map(textOf)
  const touched = new Set<number>()
  let replaced = 0
  edits.forEach((e, i) => {
    const which = edits.length > 1 ? `Edit ${i + 1}: ` : ''
    if (!e.old) throw new EditRefused(`${which}old is empty: give the words to replace.`)
    if (e.old.length > WORDS_MOST || e.new.length > WORDS_MOST)
      throw new EditRefused(`${which}old and new are at most ${WORDS_MOST} characters each. For more, write the whole body.`)
    const { old, next, hits, found } = e.thread === undefined ? findWords(texts, e, which) : wordsOfThread(lines, texts, e.thread, e)
    if (replaced + found > PLACES_MOST)
      throw new EditRefused(`${which}This would replace ${replaced + found} places; one call replaces at most ${PLACES_MOST}.`)
    /* A suggestion was narrowed when it was made, and all of what it marks is what it replaces. */
    const [head, tail, words] = e.thread === undefined ? trimmed(old, next) : ([0, old.length, next] as const)
    for (const [k, at] of hits) {
      replaced += at.length
      if (head === tail && !words) continue
      replaceIn(
        lines[k]!,
        at.map((p) => {
          const marks = e.thread === undefined ? null : wornBy(lines[k]!, p, p + old.length)
          return { from: p + head, to: p + tail, words, ...(marks ? { marks } : {}) }
        }),
        meter,
      )
      texts[k] = textOf(lines[k]!)
      touched.add(k)
    }
  })
  /* And the body as it now is, measured: the count above refuses early,
     before anything large is built; this is what holds. A body that has
     not grown is never refused for its size. */
  if (Number.isFinite(most) && replaced > 0) {
    let size: number
    try {
      size = bytes(JSON.stringify(doc))
    } catch {
      size = Number.POSITIVE_INFINITY
    }
    if (size > most && size > start)
      throw new EditRefused('This would make the body too large to save. Change fewer places, or with fewer words.')
  }
  return { body: doc, replaced, touched: [...touched].sort((a, b) => a - b).map((k) => all[k]!.path) }
}

/** One place an edit would change, and only what differs there. */
export type Place = { path: number[]; from: number; to: number; old: string; new: string }

/** How many places one call may suggest at, and how long each side may be. */
export const SUGGESTED_PLACES = 50
export const SUGGESTED_OLD = 500
export const SUGGESTED_NEW = 2_000

/**
 * Where the edits would change the body, without changing it.
 * Found as `applyEdits` finds them, each on
 * the body as it is and not on what the one before would leave, since each
 * is accepted on its own; narrowed to the words that differ; and stretched
 * to the word beside where a mark would have no words to stand on. Refused
 * where accepting would drop a mention, a line break, a link or formatting
 * that the person deciding is not shown. `clean` says what of the new words
 * is written, read in the line they go into: only of those that differ, since
 * what the document has around them is not the suggestion's to change.
 */
export function placesOf(
  body: unknown,
  edits: Edit[],
  clean: (s: string, from: number, to: number) => string = (s, from, to) => s.slice(from, to),
): Place[] {
  if (edits.length > EDITS_MOST) throw new EditRefused(`At most ${EDITS_MOST} edits at once.`)
  const all = linesOf((body && typeof body === 'object' ? body : { type: 'doc', content: [] }) as Node)
  const texts = all.map((l) => textOf(l.line))
  const out: (Place & { line: number })[] = []
  edits.forEach((e, i) => {
    const which = edits.length > 1 ? `Edit ${i + 1}: ` : ''
    if (!e.old) throw new EditRefused(`${which}old is empty: give the words to replace.`)
    if (e.old.length > WORDS_MOST || e.new.length > WORDS_MOST)
      throw new EditRefused(`${which}old and new are at most ${WORDS_MOST} characters each. For more, write the whole body.`)
    const { old, next, hits, found } = findWords(texts, e, which)
    if (out.length + found > SUGGESTED_PLACES)
      throw new EditRefused(`${which}One call suggests at most ${SUGGESTED_PLACES} changes. Send the rest in another.`)
    const [head, tail, words] = trimmed(old, next)
    const same = `${which}old and new are the same: there is nothing to suggest.`
    if (head === tail && !words) throw new EditRefused(same)
    for (const [k, at] of hits)
      for (const p of at) {
        const said = texts[k]!
        /* As it will be written: a toggle's line holds no line break. */
        const put = WORDS_ONLY.has(all[k]!.line.type) ? words.replace(/\n/g, ' ') : words
        const next = said.slice(0, p + head) + put + said.slice(p + tail)
        const fresh = clean(next, p + head, p + head + put.length)
        if (fresh === said.slice(p + head, p + tail)) throw new EditRefused(same)
        const [from, to] = onWords(all[k]!.line, said, p + head, p + tail, which)
        const place = {
          line: k,
          path: all[k]!.path,
          from,
          to,
          old: said.slice(from, to),
          new: said.slice(from, p + head) + fresh + said.slice(p + tail, to),
        }
        if (place.old.length > SUGGESTED_OLD || place.new.length > SUGGESTED_NEW)
          throw new EditRefused(
            `${which}One suggestion changes at most ${SUGGESTED_OLD} characters into at most ${SUGGESTED_NEW}. Suggest it in smaller parts.`,
          )
        if (out.some((o) => o.line === k && o.from < to && from < o.to))
          throw new EditRefused(`${which}This is on the same words as another of the edits. Suggest them as one.`)
        out.push(place)
      }
  })
  return out.map(({ line: _, ...p }) => p)
}

/**
 * The stretch a mark stands on: words alone, in one formatting. One that is
 * empty or blank grows over the word before it, or after it where there is
 * none before.
 */
function onWords(line: Node, said: string, from: number, to: number, which: string): [number, number] {
  const spans = spansOf(line)
  const textAt = (pos: number) => spans.find((s) => s.from <= pos && pos < s.to && s.kid.type === 'text')
  /* The word before `pos` in the run it is in, and the one after. A word
     longer than a suggestion may be is refused by its length. */
  const far = SUGGESTED_OLD + 1
  const before = (pos: number) => {
    const run = textAt(pos - 1)
    return run ? pos - (/\S*\s*$/.exec(said.slice(Math.max(run.from, pos - far), pos))?.[0].length || 1) : pos
  }
  const after = (pos: number) => {
    const run = textAt(pos)
    return run ? pos + (/^\s*\S*/.exec(said.slice(pos, Math.min(run.to, pos + far)))?.[0].length || 1) : pos
  }
  const near: [number, number][] = said.slice(from, to).trim()
    ? [[from, to]]
    : [
        [before(from), to],
        [from, after(to)],
      ]
  const worded = near.filter(([a, b]) => a < b && said.slice(a, b).trim())
  const good = worded.find(([a, b]) => wornBy(line, a, b))
  if (good) return good
  throw new EditRefused(
    worded.length
      ? `${which}${EACH_SIDE}`
      : `${which}There are no words here to mark: a mention, a task or a line break stands alone. Suggest a change to words.`,
  )
}

/* ------------------------------------------------------------ whole bodies */

const CONTAINERS = new Set([
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'callout',
  'details',
  'detailsContent',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
])

/** Which of `a` and `b` are the same, in order: a longest common subsequence. */
function pairs(a: string[], b: string[]): [number, number][] {
  const n = a.length
  const m = b.length
  const out: [number, number][] = []
  if (!n || !m) return out
  if (n * m > 4_000_000) {
    for (let i = 0; i < Math.min(n, m) && a[i] === b[i]; i++) out.push([i, i])
    return out
  }
  const w = m + 1
  const dp = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1]! + 1 : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!)
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push([i, j])
      i++
      j++
    } else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) i++
    else j++
  }
  return out
}

/**
 * A body read in from Markdown, with every block of it that says what a
 * block of `now` says — written out as `say` writes it — taken as that
 * block, whole. A block the Markdown changed is the incoming one; inside
 * a list, a quote, a callout, a toggle or a table the same is asked of its
 * parts, so one item changed in a list of fifty leaves the other
 * forty-nine as they were. Read back unchanged, the body is `now` exactly.
 *
 * Like is compared with like: each block is signed with its kind, so a
 * paragraph whose words read as a picture is never taken for the picture,
 * and a line that is not a block of its own — a toggle's line — by its
 * words, which `say` writes only for a block (it wrote nothing, and every
 * toggle's line was the same as every other: a changed one was dropped).
 */
export function keepSaid(now: unknown, incoming: Node, say: (n: Node) => string): Node {
  if (!now || typeof now !== 'object') return incoming
  const sign = (n: Node) =>
    `${n.type}\u0000${
      n.type === 'attachment'
        ? String(n.attrs?.fileId ?? '')
        : isLine(n) && !TEXTBLOCKS_SAID.has(n.type)
          ? say({ type: 'paragraph', content: n.content ?? [] })
          : say(n)
    }`
  const merge = (cur: Node[], inc: Node[], depth: number): Node[] => {
    const cs = cur.map(sign)
    const is = inc.map(sign)
    const matched = pairs(cs, is)
    const out = [...inc]
    let pc = -1
    let pi = -1
    for (const [c, i] of [...matched, [cur.length, inc.length] as [number, number]]) {
      /* A stretch changed the same number of blocks on both sides: each
         container is asked about its parts. */
      if (c - pc === i - pi && depth < 50) {
        for (let k = 1; k < c - pc; k++) {
          const a = cur[pc + k]!
          const b = inc[pi + k]!
          if (a.type === b.type && CONTAINERS.has(a.type) && a.content?.length && b.content?.length) {
            out[pi + k] = { ...a, attrs: { ...(a.attrs ?? {}), ...(b.attrs ?? {}) }, content: merge(a.content, b.content, depth + 1) }
            if (!Object.keys(out[pi + k]!.attrs!).length) delete out[pi + k]!.attrs
          }
        }
      }
      if (c < cur.length) out[i] = recaptioned(cur[c]!, inc[i]!)
      pc = c
      pi = i
    }
    return out
  }
  const was = now as Node
  return { ...incoming, content: merge(was.content ?? [], incoming.content ?? [], 0) }
}

/*
 * What was written between a picture's brackets, by the incoming block it
 * was read into: a caption, or null for `![](file:<id>)`. Kept beside the
 * block rather than in it, so nothing of it is ever stored. A block with no
 * note says its caption by its name, as one built by hand does.
 */
const captions = new WeakMap<object, string | null>()
export function captionSaid(block: Node, caption: string | null): void {
  captions.set(block, caption)
}

/* A picture is one block whatever it is called, so it is kept whole —
   its size, its width — and only its caption is the one written, when one
   was and it says something other than the name read: The name is compared as a read and a write leave
   it — a `]` or a line break a space, runs of spaces one, a narrow space a
   plain one, 300 characters — or every rewrite around a picture called
   `report [final].png` would rename it. An empty caption names nothing, and
   leaves the one a person gave. A file that is not a picture keeps the name
   it downloads under. */
function recaptioned(cur: Node, inc: Node): Node {
  if (cur.type !== 'attachment' || cur.attrs?.kind !== 'image') return cur
  const said = captions.has(inc) ? captions.get(inc) : inc.attrs?.name
  if (typeof said !== 'string' || !said) return cur
  if (said === captionRoundTrip(String(cur.attrs?.name ?? 'file'))) return cur
  return { ...cur, attrs: { ...cur.attrs, name: said } }
}

/* The lines `say` writes as blocks of their own. */
const TEXTBLOCKS_SAID = new Set(['paragraph', 'heading', 'codeBlock'])
