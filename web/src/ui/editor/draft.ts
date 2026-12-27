import type { Node, Schema } from '@tiptap/pm/model'
import { asStored, docOf, rebased, sameWords, type Rebased } from './handover.js'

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
  read: () => Promise<Answer>
  /** `body`, written on `at`. */
  send: (body: unknown, at: Answer) => Promise<Kept>
  /** A refusal that says what is there now: what it was written on is too old. */
  newer: (e: unknown) => Answer | null
  /** A refusal the server gave having read the request: nothing of it is kept. */
  refused: (e: unknown) => boolean
}

/** How long a room that has just answered may take to say what was sent through the other door. */
const SAID_WITHIN = 5000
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
  /** Sent, and not yet seen in the room; `sure` when the server said it was kept. */
  private sent: { from: unknown; body: unknown; sure: boolean; version: number | null; until: number } | null = null
  private going: Promise<Kept> | null = null
  /** The body on its way this moment. */
  private air: unknown = null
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

  /** Whether these words are what the server is known to have been given. */
  has(words: unknown): boolean {
    return !this.going && (!this.sent || this.sent.sure) && same(words, this.from)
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
    const next = rebased(docOf(schema, base), docOf(schema, words), now).doc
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
      const unsure = this.sent && !this.sent.sure ? this.sent : null
      const known: Answer | null = now ?? (tries === 1 && !unsure ? this.there : null)
      const at: Answer = known ?? (await this.wire.read())
      if (turn !== this.turn) return nothing
      this.there = at
      now = null
      /* One that failed may have been kept and its answer lost: then the
         server says so, and this counts from there. */
      if (unsure) {
        if (this.over(schema, unsure.from, unsure.body, at.body) === null) this.from = unsure.body
        this.sent = null
      }
      const from = this.from
      const next = this.over(schema, from, words, at.body)
      if (next === null) {
        this.from = words
        return nothing
      }
      this.sent = { from, body: words, sure: false, version: null, until: Date.now() + this.within }
      this.air = next
      let r: Kept
      try {
        r = await this.wire.send(next, at)
      } catch (e) {
        if (turn !== this.turn) return nothing
        now = this.wire.newer(e)
        if (now || this.wire.refused(e)) this.sent = null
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
      this.sent = { from, body: words, sure: true, version: r.version, until: Date.now() + this.within }
      this.there = { body: next }
      this.least = r.rev ?? this.least
      const after = await this.wire.read().catch(() => null)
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
    const flying = this.air !== null && this.sent ? { from: this.sent.body, at: { body: this.air } } : null
    const { from, at } = flying ?? { from: this.from, at: this.there ?? (this.kept ? { body: this.kept } : null) }
    if (!at) return null
    const body = this.over(schema, from, words, at.body)
    if (body === null) return null
    this.sent = {
      from: this.sent && !this.sent.sure ? this.sent.from : this.from,
      body: words,
      sure: false,
      version: null,
      until: Date.now() + this.within,
    }
    this.turn++
    return { body, at }
  }

  /** What was sent, put on a room that does not say it; null when it does. */
  private unsaid(schema: Schema, room: Node, version: number | null): Rebased | null {
    const { sent } = this
    if (!sent || (sent.sure && sent.version !== null && version !== null && version >= sent.version)) return null
    const both = rebased(docOf(schema, sent.from), docOf(schema, sent.body), room)
    return sameWords(both.doc, room) ? null : both
  }

  /**
   * Whether the room may yet say what was sent through `PATCH`: put in
   * before it does, the same words would be there twice.
   */
  waits(schema: Schema, room: Node, version: number | null): boolean {
    if (this.going) return true
    return Boolean(this.sent && Date.now() < this.sent.until && this.unsaid(schema, room, version))
  }

  /** These words on the room's state, with where a caret in them goes. */
  onto(words: Node, room: Node, version: number | null): Rebased {
    const { schema } = words.type
    /* A save whose answer never came is put in here when the room does not
       say it, and counted from either way. One that was kept is in the room
       or on its way there, and `from` is what was typed on since: that
       save, or a document read after it with others' words in it too. */
    const unsure = this.sent && !this.sent.sure ? this.sent : null
    const both = unsure ? this.unsaid(schema, room, version) : null
    return rebased(docOf(schema, unsure ? unsure.body : this.from), words, both?.doc ?? room)
  }

  /** The room has these words now, and says `room` with them. The stored body follows it, and a read may be behind. */
  given(words: unknown, room: unknown): void {
    this.turn++
    this.from = words
    this.sent = null
    this.there = { body: room }
    this.least = Number.POSITIVE_INFINITY
  }
}
