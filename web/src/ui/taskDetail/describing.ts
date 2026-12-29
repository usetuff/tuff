import type { Schema } from '@tiptap/pm/model'
import { type Answer, Draft } from '../editor/draft.js'
import { docOf, sameWords } from '../editor/rebase.js'

/*
 * A task's description as somebody writes it: what is typed and not yet
 * kept, one save at a time, and what the server says it came to with what
 * others wrote meanwhile — `docs/specs/task-screen.md`, "Two people in one
 * description". The counting and the putting back are a document's own
 * (`editor/draft.ts`); this holds the words between the presses. Apart from
 * the screen so the tests can ask it without one.
 */

/** What the server says the description is after a save, and how many places it left as others have them. */
export type Said = { body: unknown; conflicts: number }

export type Door = {
  /** The description as it is now. */
  read: () => Promise<unknown>
  /** `body`, written on `base`. */
  send: (body: unknown, base: unknown) => Promise<Said>
  /** The same as the page goes, with nobody left to hear the answer. */
  last: (body: unknown, base: unknown) => void
  /** A refusal the server gave having read the request: nothing of it is kept. */
  refused: (e: unknown) => boolean
}

export class Description {
  private readonly draft: Draft
  /** The answer to the last save, which is the read that follows it. */
  private answered: Answer | null = null
  /** The words typed and not known to be kept. */
  private held: { schema: Schema; words: unknown } | null = null
  /** The last words kept from here, for whether the server's say anything else. */
  private kept: { schema: Schema; words: unknown } | null = null
  private running: Promise<boolean> | null = null
  private wanted = false
  /** Counts the times the page went: a save on its way then proves nothing about what went after it. */
  private gone = 0

  constructor(
    readonly id: string,
    public door: Door,
  ) {
    this.draft = new Draft({
      read: async () => {
        const said = this.answered ?? { body: await this.door.read() }
        this.answered = null
        return said
      },
      send: async (body, at) => {
        const said = await this.door.send(body, at.body)
        this.answered = { body: said.body }
        return { version: null, conflicts: said.conflicts }
      },
      newer: () => null,
      refused: (e) => this.door.refused(e),
    })
  }

  /** Drawn from what this device kept, before the server has answered. */
  opened(body: unknown): void {
    this.draft.opened(body)
  }

  /** The server's answer to a read of the task. */
  heard(body: unknown): void {
    if (!this.running) this.draft.heard({ body })
  }

  /** Whether something typed is not known to be kept. */
  get unsaved(): boolean {
    return this.held !== null
  }

  /** The words typed and not yet kept. */
  get words(): unknown {
    return this.held?.words ?? null
  }

  /** A change made here, on what the screen showed before it. */
  typed(schema: Schema, before: () => unknown, words: unknown): void {
    if (!this.held) this.draft.begin(before())
    this.held = { schema, words }
  }

  /**
   * Kept, if anything was typed; what is typed while a save is on its way
   * waits for the next time this is asked. False when it is still not kept.
   */
  keep(): Promise<boolean> {
    this.wanted = true
    this.running ??= this.run().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async run(): Promise<boolean> {
    while (this.held && this.wanted) {
      this.wanted = false
      const { held, gone } = this
      try {
        await this.draft.save(held.schema, held.words)
      } catch {
        return false
      }
      if (gone !== this.gone) return false
      if (this.held === held) {
        this.held = null
        this.kept = held
      }
    }
    return this.held === null
  }

  /** The page is going: what is not kept goes with it. */
  close(): void {
    if (!this.held) return
    try {
      const out = this.draft.last(this.held.schema, this.held.words)
      if (!out) return
      this.gone++
      this.door.last(out.body, out.at.body)
    } catch {
      // A block this editor does not know: there is no saying where the words go.
    }
  }

  /** The description with others' words in it, when the last save came back with some; null when it says what was typed. */
  news(): unknown {
    if (this.held || !this.kept) return null
    const { schema, words } = this.kept
    const says = this.draft.says
    try {
      return sameWords(docOf(schema, says), docOf(schema, words)) ? null : says
    } catch {
      return says
    }
  }
}

/* Words the server would not take, or could not be asked to, outlive the
   screen: the task opened again shows them and sends them again. */
const waiting = new Map<string, Description>()

export function describing(id: string, door: Door): Description {
  const had = waiting.get(id)
  if (had?.unsaved) {
    had.door = door
    return had
  }
  const d = new Description(id, door)
  waiting.set(id, d)
  return d
}

/** Forgotten once nothing in it is waiting: called as its screen goes. */
export function doneDescribing(d: Description): void {
  void d.keep().then((kept) => {
    if (kept && waiting.get(d.id) === d) waiting.delete(d.id)
  })
}
