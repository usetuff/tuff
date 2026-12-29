import type { Node, Schema } from '@tiptap/pm/model'
import { asStored, docOf, rebased, sameWords, unended, type Rebased } from './rebase.js'

/*
 * What somebody types into a document while its room has not answered:
 * what they began from, what has been sent, and what the server said last.
 * Apart from the screen so
 * the tests can ask it against the server's own merge.
 *
 * One rule holds it together: nothing is ever sent as "the document is
 * this now". What is sent is a body the server is known to have had with
 * this person's changes put in it, and that same body beside it, so what
 * the server takes for theirs is what they typed and nothing else. A body
 * sent as it stood in the editor, against a revision that held more, told
 * the server that everything the editor had never seen was taken out.
 */

/** The document as the server answered it. */
export type Answer = { body: unknown; rev?: number }
/** A save the server took: how many places it left as others had them. */
export type Kept = { version: number | null; rev?: number; conflicts?: number }

export type Wire = {
  /** The document as it is, asked for no longer than this. */
  read: (within: number) => Promise<Answer>
  /** `body`, written on `at`. */
  send: (body: unknown, at: Answer) => Promise<Kept>
  /** A refusal that says what is there now: what it was written on is too old. */
  newer: (e: unknown) => Answer | null
  /** A refusal the server gave having read the request: nothing of it is kept. */
  refused: (e: unknown) => boolean
}

/** How long a room that has just answered may take to say what was sent through the other door. */
const SAID_WITHIN = 5000
/** A read the words cannot be sent without, and one that only looks at what became of them. */
const NEEDED = 60_000
const LOOKED = 10_000
/** A place somebody is typing in is tried this often before it is said to have failed. */
const TRIES = 5

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export class Draft {
  /** The words this person's changes are counted from. */
  private from: unknown = null
  /** What the server is known to have: its last answer, or the last body it or the room took from here. */
  private there: Answer | null = null
  /** The copy the document opened on, before any answer. */
  private kept: unknown = null
  /** An answer from before this revision does not have what was given from here, and is not news. */
  private least = 0
  /** The last words sent, not yet seen in the room; with a version when the server said they were kept. */
  private sent: { from: unknown; body: unknown; version: number | null; until: number } | null = null
  /** All the words sent with no answer, in order, and what they were counted from. */
  private unheard: { from: unknown; words: unknown[] } | null = null
  private going: Promise<Kept> | null = null
  /** The body on its way this moment, and the words it says. */
  private air: { body: unknown; words: unknown } | null = null
  /** Counts what the room was given: a save begun before that has nothing left to do. */
  private turn = 0

  constructor(
    private readonly wire: Wire,
    private readonly within = SAID_WITHIN,
  ) {}

  /** The body the page is drawn from until the server answers: one the server had, on some day. */
  opened(kept: unknown): this {
    this.kept = kept
    return this
  }

  /** A first change, made on these words. */
  begin(from: unknown): void {
    this.from = from
  }

  /** The server's answer to a read of the document; false when what is known here is newer. */
  heard(a: Answer): boolean {
    if (a.rev !== undefined && a.rev < Math.max(this.least, this.there?.rev ?? 0)) return false
    this.there = a
    return true
  }

  /** Nothing more is sent: the document was put back to an earlier version. */
  stop(): void {
    this.turn++
  }

  /** What the server is known to say now, to draw the document from the next time. */
  get says(): unknown {
    return this.there?.body ?? null
  }

  /**
   * The words to count from in `at`: what was sent with no answer may have
   * landed or not, and the document says which.
   */
  private counted(schema: Schema, at: unknown): unknown {
    if (!this.unheard) return this.from
    let { from } = this.unheard
    for (const words of this.unheard.words) if (this.over(schema, from, words, at) === null) from = words
    return from
  }

  /** Whether these words are what the server is known to have been given. */
  has(words: unknown): boolean {
    return !this.going && !this.unheard && same(words, this.from)
  }

  /** The save on its way, if there is one. */
  get saving(): Promise<Kept> | null {
    return this.going
  }

  /** Whether a body is on its way this moment, rather than being made ready or read back. */
  get flying(): boolean {
    return this.air !== null
  }

  /** These words as they would be on `at`; null when it says them already. */
  private over(schema: Schema, base: unknown, words: unknown, at: unknown): unknown {
    if (same(base, at)) return same(words, base) ? null : words
    const now = docOf(schema, at)
    const was = docOf(schema, base)
    /* The same but for the empty line the editor keeps under the last block:
       what was written on that line is written on the document as it is. */
    const mine = docOf(schema, words)
    if (unended(was).eq(unended(now))) return unended(mine).eq(unended(now)) ? null : asStored(schema, at, mine)
    const next = rebased(was, mine, now).doc
    return sameWords(next, now) ? null : asStored(schema, at, next)
  }

  /** Saved through `PATCH`. One at a time: ask `saving` first. */
  save(schema: Schema, words: unknown): Promise<Kept> {
    const going = this.keep(schema, words).finally(() => {
      if (this.going === going) this.going = null
    })
    this.going = going
    return going
  }

  private async keep(schema: Schema, words: unknown): Promise<Kept> {
    const { turn } = this
    const nothing: Kept = { version: null }
    let now: Answer | null = null
    for (let tries = 1; ; tries++) {
      const known: Answer | null = now ?? (tries === 1 && !this.unheard ? this.there : null)
      const at: Answer = known ?? (await this.wire.read(NEEDED))
      if (turn !== this.turn) return nothing
      this.there = at
      now = null
      /* One that failed may have been kept and its answer lost: then the
         server says so, and this counts from there. */
      if (this.unheard) {
        this.from = this.counted(schema, at.body)
        this.unheard = null
        this.sent = null
      }
      const from = this.from
      const next = this.over(schema, from, words, at.body)
      if (next === null) {
        this.from = words
        return nothing
      }
      this.unheard = { from, words: [words] }
      this.sent = { from, body: words, version: null, until: Date.now() + this.within }
      this.air = { body: next, words }
      let r: Kept
      try {
        r = await this.wire.send(next, at)
      } catch (e) {
        if (turn !== this.turn) return nothing
        now = this.wire.newer(e)
        if (now || this.wire.refused(e)) {
          this.unheard = null
          this.sent = null
        }
        if (now && tries < TRIES) continue
        throw e
      } finally {
        this.air = null
      }
      if (turn !== this.turn) return r
      /* A place somebody else was writing in was left as theirs, and these
         words are not there: read again, and put in beside theirs. */
      if (r.conflicts) {
        if (tries >= TRIES) throw new Error('others are writing in the same place')
        continue
      }
      this.from = words
      this.unheard = null
      this.sent = { from, body: words, version: r.version, until: Date.now() + this.within }
      this.there = { body: next }
      this.least = r.rev ?? this.least
      const after = await this.wire.read(LOOKED).catch(() => null)
      if (after && turn === this.turn) this.heard(after)
      return r
    }
  }

  /**
   * What to send as the page closes, with no time to ask anything; null
   * when the words are on their way or there already. Before the server has
   * said anything it is written on the copy the document opened on: that is
   * a body it had once, and only what was typed on it is taken for this
   * person's. With an earlier save on its way, written on what that one
   * makes of the document: it was sent first.
   *
   * A browser may bring the page back as it was left. What went is counted
   * then as a save whose answer never came, and is asked about first.
   */
  last(schema: Schema, words: unknown): { body: unknown; at: Answer } | null {
    const flying = this.air && { from: this.air.words, at: { body: this.air.body } }
    const { from, at } = flying ?? { from: this.from, at: this.there ?? (this.kept ? { body: this.kept } : null) }
    if (!at) return null
    const body = this.over(schema, from, words, at.body)
    if (body === null) return null
    this.unheard = { from: this.unheard?.from ?? this.from, words: [...(this.unheard?.words ?? []), words] }
    this.sent = { from: this.unheard.from, body: words, version: null, until: Date.now() + this.within }
    this.turn++
    return { body, at }
  }

  /** Whether a room says what was sent. */
  private said(schema: Schema, room: Node, version: number | null): boolean {
    const { sent } = this
    if (!sent || (sent.version !== null && version !== null && version >= sent.version)) return true
    return sameWords(rebased(docOf(schema, sent.from), docOf(schema, sent.body), room).doc, room)
  }

  /**
   * Whether the room may yet say what was sent through `PATCH`: put in
   * before it does, the same words would be there twice.
   */
  waits(schema: Schema, room: Node, version: number | null): boolean {
    if (this.going) return true
    return Boolean(this.sent && Date.now() < this.sent.until && !this.said(schema, room, version))
  }

  /** These words on the room's state, with where a caret in them goes. */
  onto(words: Node, room: Node): Rebased {
    const { schema } = words.type
    /* A save whose answer never came is counted from only if the room says
       it. One that was kept is in the room or on its way there, and `from`
       is what was typed on since: that save, or a document read after it
       with others' words in it too. */
    return rebased(docOf(schema, this.counted(schema, room.toJSON())), words, room)
  }

  /** The room has these words now, and says `room` with them. The stored body follows it, and a read may be behind. */
  given(words: unknown, room: unknown): void {
    this.turn++
    this.from = words
    this.unheard = null
    this.sent = null
    this.there = { body: room }
    this.least = Number.POSITIVE_INFINITY
  }
}
