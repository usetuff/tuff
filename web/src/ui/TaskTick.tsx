import { useSyncExternalStore } from 'react'
import { api } from '../data/api.js'
import { MORE } from '../data/words.js'
import { dropUndo, offerUndo } from '../data/undo.js'
import { TASK_CARD as W } from '../words/taskCard.js'
import { Button, Dialog } from './kit.jsx'
import { cardNow, type TaskCardData } from './TaskCard.jsx'

/**
 * A task finished where it is only named.
 *
 * The tick in a body's words finishes the real task, and somebody reading a
 * list of tasks to look at took it for "looked at". So it is offered back
 * like a delete, and asked about first when the task takes open sub-tasks
 * with it. Both are held here and drawn by the shell: the words the chip
 * stands in can be drawn again under a question, or closed under a toast.
 */

type Show = (done: boolean | null) => void
type Finish = { list_id: string | null; after: string | null; parts: string[] }
type Ask = { title: string; parts: number; go: () => void }

let asking: Ask | null = null
const heard = new Set<() => void>()
function ask(next: Ask | null) {
  asking = next
  for (const f of heard) f()
}

/**
 * Finishes a task from its name, after the question when there is one to
 * ask. `show` draws the tick at once — done, open, or null for what the
 * task's own card says — and is always left at null.
 */
export async function finishNamed(id: string, title: string, known: TaskCardData | null | undefined, show: Show): Promise<void> {
  /* Pressed before its card was in, or just after it was opened again: what
     it takes along is asked now. */
  const card = known && !known.completed_at ? known : await cardNow(id)
  if (card?.completed_at) return
  const go = () => finish(id, card?.title ?? title, show)
  const parts = card?.finishes_parts ?? 0
  if (parts > 0) ask({ title: card?.title ?? title, parts, go })
  else go()
}

/** The offer each task's last finish made, so opening it again takes the offer away. */
const offers = new Map<string, number>()
/** Each task's changes from here, one after another: two quick presses land in the order they were made. */
const queue = new Map<string, Promise<unknown>>()
function send<T>(id: string, body: unknown): Promise<T> {
  const sent = (queue.get(id) ?? Promise.resolve())
    .catch(() => null)
    .then(() => api<T>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(body) }))
  queue.set(id, sent)
  void sent
    .catch(() => null)
    .then(() => {
      if (queue.get(id) === sent) queue.delete(id)
    })
  return sent
}

/**
 * One change drawn at once and let go when the task's card says it: read
 * before the tick is let go, or it would be drawn as it was for the moment
 * between the two. Only the last change of a task lets go of it.
 */
const drawn = new Map<string, { show: Show }>()
function draw(id: string, done: boolean, show: Show): () => Promise<void> {
  /* The same task named twice on the page: the other chip lets go of its
     own, and says what the card does. */
  const other = drawn.get(id)
  if (other && other.show !== show) other.show(null)
  const mine = { show }
  drawn.set(id, mine)
  show(done)
  return async () => {
    await cardNow(id)
    if (drawn.get(id) !== mine) return
    drawn.delete(id)
    show(null)
  }
}

function finish(id: string, title: string, show: Show): void {
  const settle = draw(id, true, show)
  const sent = send<{ undo?: Finish }>(id, { completed: true })
  const key = offerUndo(
    W.completed(title),
    sent,
    async () => {
      const { undo } = await sent
      if (!undo) return
      const back = draw(id, false, show)
      await send(id, { completed: false, undo }).catch(() => null)
      await back()
    },
    undefined,
    { justPressed: true },
  )
  offers.set(id, key)
  /* Refused, or finished by somebody else first: there is nothing of this
     press to take back. */
  void sent
    .then(
      (r) => r.undo !== undefined,
      () => false,
    )
    .then((mine) => {
      if (!mine) dropUndo(key)
      return settle()
    })
}

/** Opened again by a second tick, which asks nothing. */
export async function reopenNamed(id: string, show: Show): Promise<void> {
  const key = offers.get(id)
  if (key !== undefined) dropUndo(key)
  offers.delete(id)
  const settle = draw(id, false, show)
  await send(id, { completed: false }).catch(() => null)
  await settle()
}

/** The question, drawn once by the shell. */
export function FinishAsk() {
  const it = useSyncExternalStore(
    (f) => {
      heard.add(f)
      return () => {
        heard.delete(f)
      }
    },
    () => asking,
  )
  if (!it) return null
  return (
    <Dialog
      title={W.completeAsk(it.title)}
      testId="finish-ask"
      onClose={() => ask(null)}
      footer={
        <div className="flex flex-1 items-center justify-end gap-2">
          <button type="button" onClick={() => ask(null)} className="h-8 px-3 text-base font-medium text-ink-2">
            {MORE.cancel}
          </button>
          <Button
            tone="primary"
            data-testid="finish-ask-go"
            autoFocus
            onClick={() => {
              ask(null)
              it.go()
            }}
          >
            {W.complete}
          </Button>
        </div>
      }
    >
      <p className="px-4 pt-2 pb-4 text-base leading-5 text-ink-2">{W.completeParts(it.parts)}</p>
    </Dialog>
  )
}
