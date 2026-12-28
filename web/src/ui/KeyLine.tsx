import { SECRETS as W } from '../words/secrets.js'

/**
 * Under a field with a key in it: what it is, who will see it, and the two
 * answers.
 *
 * Its buttons are pressed without taking the caret, so the hand is back in
 * the words after either, and a field that keeps itself on leaving it is
 * not left. Where the line has no room for both, they go under the words.
 */
export function KeyLine({
  room = false,
  keep = false,
  onRemove,
  onGo,
  className = '',
}: {
  /** In a room of no project, where "the project" is nobody. */
  room?: boolean
  /** Saved already, as an open description is: kept rather than sent. */
  keep?: boolean
  onRemove: () => void
  onGo: () => void
  className?: string
}) {
  const button =
    'flex h-8 shrink-0 items-center rounded-[var(--r-row)] px-2 text-sm font-medium transition-colors mouse:hover:bg-[var(--hover)]'
  return (
    <div role={keep ? 'status' : 'alert'} data-key-line className={`flex flex-wrap items-center gap-x-2 text-sm text-ink-2 ${className}`}>
      <span className="min-w-px py-1">{room ? W.inRoom : W.inProject}</span>
      <span className="-ml-2 flex shrink-0 items-center">
        <button
          type="button"
          data-testid="key-remove"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRemove}
          className={`${button} text-accent`}
        >
          {W.removeIt}
        </button>
        <button
          type="button"
          data-testid="key-go"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onGo}
          className={`${button} text-ink-2`}
        >
          {keep ? W.keepIt : W.sendAnyway}
        </button>
      </span>
    </div>
  )
}
