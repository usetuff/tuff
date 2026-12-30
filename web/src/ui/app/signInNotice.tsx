import { useEffect, useState } from 'react'
import { dayTime } from '../../data/words.js'
import { APP as W } from '../../words/app.js'
import { Icon } from '../glyphs.jsx'
import type { Note } from './notes.jsx'

/** How long a sign-in stays news on the other devices. */
const NEWS_MS = 7 * 86_400_000
/** How long it takes to arrive and to leave — the same path both ways. */
const MOVE_MS = 200

/**
 * A sign-in on a new device, said on this one the next time it is open —
 * `docs/specs/new-sign-in.md`. The newest unread `signed_in` note: the
 * device, where, and when, with two presses. "It was me" reads it; "This
 * wasn't me" reads it and opens Account, where the device list has that
 * sign-in first and signing it out is the person's own press. Nothing is
 * signed out from here.
 *
 * Over the screen, at the foot's corner, so its arrival moves nothing; it
 * comes in the way it leaves. The browser that signed in never sees it: the
 * server does not list a note about one's own sign-in.
 */
export function SignInNotice({
  notes,
  onAnswer,
}: {
  notes: Note[] | null
  /** Every sign-in it speaks for, and whether the person said it wasn't them. */
  onAnswer: (ids: string[], notMe: boolean) => void
}) {
  /* Only what this window may answer for: a note it may not mark read
     (`may_read`) stays in the bell, and is not asked about here. */
  const fresh = (notes ?? []).filter(
    (n) => n.reason === 'signed_in' && !n.read_at && n.may_read !== false && Date.now() - Date.parse(n.created_at) < NEWS_MS,
  )
  const newest = fresh[0] ?? null
  /* Kept for the moment it takes to leave, so it goes the way it came. */
  const [last, setLast] = useState<Note | null>(newest)
  useEffect(() => {
    if (newest) {
      setLast(newest)
      return
    }
    const t = setTimeout(() => setLast(null), MOVE_MS)
    return () => clearTimeout(t)
  }, [newest])

  const shown = newest ?? last
  if (!shown) return null
  const leaving = !newest
  const when = dayTime(new Date(shown.created_at), { hour: '2-digit' })
  const answer = (notMe: boolean) =>
    onAnswer(
      fresh.map((n) => n.id),
      notMe,
    )

  return (
    <div
      {...(leaving ? {} : { 'data-sign-in-notice': shown.id })}
      role="status"
      aria-live="polite"
      className="fixed right-4 z-40 flex w-[min(400px,calc(100%-32px))] flex-col gap-3 rounded-[16px] bg-surface p-4 transition-[opacity,transform] duration-200 ease-[var(--ease-out)] starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none"
      style={{
        bottom: 'calc(24px + var(--foot, 0px))',
        boxShadow: 'var(--card-shadow), inset 0 0 0 1px var(--line)',
        ...(leaving ? { opacity: 0, transform: 'translateY(8px)', pointerEvents: 'none' } : {}),
      }}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Icon name="lock" size={16} />
        </span>
        <span className="flex min-w-px flex-1 flex-col gap-1">
          <span className="text-base font-medium leading-[1.4] text-ink">{W.newSignInTitle}</span>
          <span data-sign-in-said className="text-sm leading-[1.4] break-words text-ink-2">
            {[shown.what, when].filter(Boolean).join(' · ')}
          </span>
        </span>
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          data-testid="sign-in-was-me"
          tabIndex={leaving ? -1 : undefined}
          onClick={() => answer(false)}
          className="h-8 shrink-0 rounded-full px-4 text-sm font-medium text-ink-2"
        >
          {W.wasMe}
        </button>
        <button
          type="button"
          data-testid="sign-in-not-me"
          tabIndex={leaving ? -1 : undefined}
          onClick={() => answer(true)}
          className="h-8 shrink-0 rounded-full bg-accent px-4 text-sm font-medium transition-transform active:scale-[0.97]"
          style={{ color: 'var(--on-accent)' }}
        >
          {W.notMe}
        </button>
      </div>
    </div>
  )
}
