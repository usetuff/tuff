import { Fragment, type Node, type Schema } from '@tiptap/pm/model'
import { ReplaceStep, StepMap, Transform } from '@tiptap/pm/transform'
import { BLOCK_ID } from '@tracker/shared-schema'
import type * as Y from 'yjs'
import { updateYFragment, yXmlFragmentToProsemirrorJSON } from 'y-prosemirror'
import { FRAGMENT } from '../../data/coedit.js'
import { fits } from '../../data/coeditCheck.js'

/*
 * What somebody typed before the document's room answered, put into the
 * shared state the moment it has.
 * Apart from the screen so the tests can ask it without one.
 */

type Json = Record<string, unknown>

/** A stored body as this editor holds it; a new document's `{}` is its one empty line. */
export function docOf(schema: Schema, body: unknown): Node {
  const content = (body as { content?: unknown[] } | null)?.content
  if (!Array.isArray(content) || content.length === 0) return schema.topNodeType.createAndFill()!
  return schema.nodeFromJSON(body as Json)
}

/*
 * Without the blocks' anchors: the server names a block the first time the
 * room is opened and the editor names the ones it writes, so two copies of
 * one document may differ in nothing else. Taking them out moves nothing —
 * an attribute has no length — so a place in one is a place in the other.
 */
function plain(doc: Node): Node {
  const walk = (n: Json): Json => {
    const attrs = n.attrs as Json | undefined
    const kids = n.content as Json[] | undefined
    return { ...n, ...(attrs ? { attrs: { ...attrs, [BLOCK_ID]: null } } : {}), ...(kids ? { content: kids.map(walk) } : {}) }
  }
  return doc.type.schema.nodeFromJSON(walk(doc.toJSON() as Json))
}

/** Whether two copies say the same, anchors aside. */
export const sameWords = (a: Node, b: Node): boolean => plain(a).eq(plain(b))

/** One place two documents differ in: `from`–`to` in the first is `start`–`end` in the second. */
type Change = { from: number; to: number; start: number; end: number }

/** Which of two runs of blocks are the same, in order: a longest common subsequence. */
function alike(a: readonly Node[], b: readonly Node[]): [number, number][] {
  const out: [number, number][] = []
  let head = 0
  while (head < a.length && head < b.length && a[head]!.eq(b[head]!)) out.push([head, head++])
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail]!.eq(b[b.length - 1 - tail]!)) tail++
  const n = a.length - head - tail
  const m = b.length - head - tail
  /* A middle too large to compare block by block is one change. */
  if (n > 0 && m > 0 && n * m <= 1_000_000) {
    const w = m + 1
    const same = new Uint8Array(n * m)
    const most = new Uint32Array((n + 1) * w)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (a[head + i]!.eq(b[head + j]!)) {
          same[i * m + j] = 1
          most[i * w + j] = most[(i + 1) * w + j + 1]! + 1
        } else most[i * w + j] = Math.max(most[(i + 1) * w + j]!, most[i * w + j + 1]!)
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (same[i * m + j]) out.push([head + i++, head + j++])
      else if (most[(i + 1) * w + j]! >= most[i * w + j + 1]!) i++
      else j++
    }
  }
  for (let t = tail; t > 0; t--) out.push([a.length - t, b.length - t])
  return out
}

/**
 * `next` to be stored where `stored` is: every block nobody touched exactly
 * as the server has it. This editor writes out what its schema fills in —
 * a list's first number, a link's target — and a body from Markdown or
 * from the API leaves those out, so sent as the editor holds them every
 * list, table and link in such a document read as this person's change.
 */
export function asStored(schema: Schema, stored: unknown, next: Node): unknown {
  const said = next.toJSON() as { content?: unknown[] }
  const kids = (stored as { content?: unknown[] } | null)?.content
  if (!Array.isArray(kids) || !said.content) return said
  const was = docOf(schema, stored)
  if (was.childCount !== kids.length) return said
  for (const [i, j] of alike(plain(was).children, plain(next).children)) said.content[j] = kids[i]
  return said
}

/** Whether `parts` is `whole` cut in two inside its words, whatever was typed at the cut: a line, or an item of a list. */
function cutIn(whole: Node, parts: readonly Node[]): boolean {
  const [a, b] = [parts[0]!, parts[1]!]
  if (parts.length !== 2 || a.type !== whole.type || whole.isLeaf || (b.type !== whole.type && !whole.inlineContent)) return false
  const [w, x, y] = [whole.textContent, a.textContent, b.textContent]
  return x.length > 0 && x.length < w.length && w.startsWith(x) && y.endsWith(w.slice(x.length))
}

/** Less than this and two blocks are two blocks, not one rewritten. */
const ONE_BLOCK = 0.6
/** How much of the longer of two blocks both say, from its two ends: 1 is all of it. */
function likeness(a: Node, b: Node): number {
  if (a.type !== b.type) return 0
  const [x, y] = [a.textContent, b.textContent]
  const least = Math.min(x.length, y.length)
  let head = 0
  while (head < least && x[head] === y[head]) head++
  let tail = 0
  while (tail < least - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++
  /* A line typed on, at its end or its start, holds all it said. */
  if (head + tail === least && least > 3) return Math.max(ONE_BLOCK + 0.01, least / Math.max(x.length, y.length))
  return (head + tail) / Math.max(x.length, y.length, 1)
}
/**
 * Where two documents differ, block by block and inside a block down to its
 * words: two edits at the two ends of a document are two changes with
 * everything between them untouched, not one from the first to the last —
 * which took whatever somebody else wrote in between for the same edit.
 */
function changes(a: Node, b: Node): Change[] {
  const out: Change[] = []
  /* One run against another, as the one stretch they differ in. */
  const stretch = (x: Fragment, y: Fragment, px: number, py: number) => {
    const from = x.findDiffStart(y)
    if (from === null) return
    const last = x.findDiffEnd(y)!
    /* A letter typed beside its twin matches from both ends. */
    const over = Math.max(0, from - Math.min(last.a, last.b))
    out.push({ from: px + from, to: px + last.a + over, start: py + from, end: py + last.b + over })
  }
  const block = (x: Node, y: Node, px: number, py: number) => {
    if (x.eq(y)) return
    if (x.isLeaf || !x.sameMarkup(y)) out.push({ from: px, to: px + x.nodeSize, start: py, end: py + y.nodeSize })
    else if (x.inlineContent) stretch(x.content, y.content, px + 1, py + 1)
    else run(x.children, y.children, px + 1, py + 1)
  }
  const sizes = (nodes: readonly Node[]) => nodes.reduce((n, k) => n + k.nodeSize, 0)
  const gap = (x: readonly Node[], y: readonly Node[], px: number, py: number): void => {
    if (!x.length && !y.length) return
    if (!x.length || !y.length) {
      out.push({ from: px, to: px + sizes(x), start: py, end: py + sizes(y) })
      return
    }
    if (x.length === 1 && y.length === 1) return block(x[0]!, y[0]!, px, py)
    /* Enter inside a line, or two lines joined: one place, at the cut, and
       the words on both sides of it are untouched. */
    if ((x.length === 1 && cutIn(x[0]!, y)) || (y.length === 1 && cutIn(y[0]!, x)))
      return stretch(Fragment.fromArray([...x]), Fragment.fromArray([...y]), px, py)
    /* A block rewritten among blocks added and taken out is still that
       block: the closest two are one, and what is around them is asked
       apart. */
    let best = { i: -1, j: -1, is: ONE_BLOCK }
    if (x.length * y.length <= 2500) {
      for (let i = 0; i < x.length; i++) {
        for (let j = 0; j < y.length; j++) {
          const is = likeness(x[i]!, y[j]!)
          if (is > best.is) best = { i, j, is }
        }
      }
    }
    if (best.i >= 0) {
      const [ax, ay] = [px + sizes(x.slice(0, best.i)), py + sizes(y.slice(0, best.j))]
      gap(x.slice(0, best.i), y.slice(0, best.j), px, py)
      block(x[best.i]!, y[best.j]!, ax, ay)
      gap(x.slice(best.i + 1), y.slice(best.j + 1), ax + x[best.i]!.nodeSize, ay + y[best.j]!.nodeSize)
      return
    }
    if (x.length === y.length) {
      let [ax, ay] = [px, py]
      for (let i = 0; i < x.length; i++) {
        block(x[i]!, y[i]!, ax, ay)
        ax += x[i]!.nodeSize
        ay += y[i]!.nodeSize
      }
      return
    }
    stretch(Fragment.fromArray([...x]), Fragment.fromArray([...y]), px, py)
  }
  const run = (x: readonly Node[], y: readonly Node[], px: number, py: number) => {
    let [i, j, ax, ay] = [0, 0, px, py]
    for (const [ni, nj] of [...alike(x, y), [x.length, y.length] as [number, number]]) {
      const [gx, gy] = [x.slice(i, ni), y.slice(j, nj)]
      gap(gx, gy, ax, ay)
      ax += sizes(gx) + (x[ni]?.nodeSize ?? 0)
      ay += sizes(gy) + (y[nj]?.nodeSize ?? 0)
      i = ni + 1
      j = nj + 1
    }
  }
  run(a.children, b.children, 0, 0)
  return out
}

/** Places of `mine` whose block `now` already says too, word for word: written before, by this page or by both. */
function saidAlready(base: Node, mine: Node, now: Node): (c: Change) => boolean {
  const added = (d: Node) => {
    const old = new Set(alike(base.children, d.children).map(([, j]) => j))
    return d.children.map((node, i) => ({ node, i })).filter((k) => !old.has(k.i))
  }
  const [m, n] = [added(mine), added(now)]
  const held = new Set(
    alike(
      m.map((k) => k.node),
      n.map((k) => k.node),
    ).map(([i]) => m[i]!.i),
  )
  const at: { from: number; to: number; held: boolean }[] = []
  mine.forEach((k, from, i) => at.push({ from, to: from + k.nodeSize, held: held.has(i) }))
  return (c) => {
    const touched = at.filter((k) => k.from < c.end && c.start < k.to)
    return touched.length > 0 && touched.every((k) => k.held)
  }
}

export type Rebased = { doc: Node; place: (at: number) => number }

/**
 * `mine`, written from `base`, on the document as it is `now`: what changed
 * here goes where it was written, moved by what others changed meanwhile.
 * Where both changed one place theirs stays and mine goes in after it, so
 * neither loses a word, and what `now` already says is not said twice.
 * `place` says where a caret in `mine` is in the result.
 */
export function rebased(base: Node, mine: Node, now: Node): Rebased {
  const [b, m, n] = [plain(base), plain(mine), plain(now)]
  const theirs = changes(b, n)
  const moved = new StepMap(theirs.flatMap((c) => [c.from, c.to - c.from, c.end - c.start]))
  const tr = new Transform(now)
  const said = saidAlready(b, m, n)
  /* Each change here and where it begins in the result. */
  const put: (Change & { at: number })[] = []
  for (const c of m.eq(n) ? [] : changes(b, m)) {
    if (said(c)) {
      put.push({ ...c, at: tr.mapping.map(moved.map(c.from, -1), -1) })
      continue
    }
    const both = theirs.some((t) => c.from < t.to && t.from < c.to)
    /* Something put in beside what is taken out here stays: the end of
       what goes is before it. */
    const to = tr.mapping.map(moved.map(c.to, both || c.from === c.to ? 1 : -1), 1)
    const from = both ? to : Math.min(to, tr.mapping.map(moved.map(c.from, 1), 1))
    const words = mine.slice(c.start, c.end)
    /* As it was cut when it still fits so; fitted where it does not. */
    if (both || tr.maybeStep(new ReplaceStep(from, to, words)).failed) tr.replace(from, to, words)
    put.push({ ...c, at: from })
  }
  return {
    doc: tr.doc,
    place: (p) => {
      if (m.eq(n)) return p
      let grown = 0
      for (const c of put) {
        if (p < c.start) break
        if (p <= c.end) return Math.min(c.at + (p - c.start), tr.doc.content.size)
        grown += c.end - c.start - (c.to - c.from)
      }
      const side = put.some((c) => c.start <= p) ? 1 : -1
      return tr.mapping.map(moved.map(p - grown, side), side)
    },
  }
}

/** The shared state as this editor would hold it; null when it holds something the editor does not know. */
export function stateOf(doc: Y.Doc, schema: Schema): Node | null {
  const fragment = doc.getXmlFragment(FRAGMENT)
  if (!fits(fragment, schema)) return null
  try {
    const now = docOf(schema, yXmlFragmentToProsemirrorJSON(fragment))
    now.check()
    return now
  } catch {
    return null
  }
}

/** Written into the shared state as one edit of this page's; only what differs is touched. */
export function writeInto(doc: Y.Doc, words: Node): void {
  updateYFragment(doc, doc.getXmlFragment(FRAGMENT), words, { mapping: new Map(), isOMark: new Map() })
}
