import { useSyncExternalStore } from 'react'
import type { QuestionInInbox, RoomQuestionInInbox } from '@tracker/shared-schema'

/**
 * The inbox's Needs you: the open questions
 * asked of this person, as `GET /api/inbox` last answered them. Kept beside
 * the notes rather than in them: every read of the inbox sets both, and only
 * the panel reads this.
 */
export type Question = (QuestionInInbox & { conversation_id?: undefined }) | (RoomQuestionInInbox & { task_id?: undefined })

/** The questions of one read of the inbox, on tasks and in conversations, newest first as the server gives each. */
export function questionsIn(r: { questions?: readonly QuestionInInbox[]; room_questions?: readonly RoomQuestionInInbox[] }): Question[] {
  return [...((r.questions ?? []) as Question[]), ...((r.room_questions ?? []) as Question[])].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  )
}

let held: readonly Question[] | null = null
const told = new Set<() => void>()

export function setQuestions(list: readonly Question[] | null | undefined): void {
  held = list ?? []
  for (const f of told) f()
}

/** Answered here: gone from the list the next time the panel opens. */
export function dropQuestions(ids: ReadonlySet<string>): void {
  if (!held || ids.size === 0) return
  setQuestions(held.filter((q) => !ids.has(q.id)))
}

export function useQuestions(): readonly Question[] | null {
  return useSyncExternalStore(
    (f) => {
      told.add(f)
      return () => told.delete(f)
    },
    () => held,
  )
}
