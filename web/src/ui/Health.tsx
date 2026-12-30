import { useEffect, useRef, useState } from 'react'
import { POST_DETAIL as W } from '../words/postDetail.js'
import { shortDay } from '../data/words.js'
import { Icon } from './glyphs.jsx'
import { Glass } from './Glass.jsx'
import { Fluid, Over, inWindow } from './kit.jsx'

/** How a project is doing, as an announcement says it. */
export const HEALTHS = ['on_track', 'at_risk', 'off_track'] as const
export type Health = (typeof HEALTHS)[number]

const DOT: Record<Health, string> = { on_track: 'var(--tint-3)', at_risk: 'var(--tint-1)', off_track: 'var(--tint-0)' }
const SAID: Record<Health, string> = { on_track: W.onTrack, at_risk: W.atRisk, off_track: W.offTrack }

/** The answer when it is one this build knows; a newer server's word is drawn as none. */
export const healthOf = (v: string | null | undefined): Health | null => HEALTHS.find((h) => h === v) ?? null
export const healthSaid = (v: string | null | undefined): string => {
  const h = healthOf(v)
  return h ? SAID[h] : ''
}

const Dot = ({ of }: { of: Health }) => <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: DOT[of] }} />

/** The mark and its words; `at` adds the day it was said. The colour never says it alone. */
export function HealthMark({ value, at, dotOnly = false }: { value: string | null | undefined; at?: string | null; dotOnly?: boolean }) {
  const h = healthOf(value)
  if (!h) return null
  const said = at ? `${SAID[h]} · ${shortDay(new Date(at))}` : SAID[h]
  return (
    <span data-health={h} title={said} className="inline-flex shrink-0 items-center gap-2 text-sm whitespace-nowrap text-ink-2">
      <Dot of={h} />
      {dotOnly ? <span className="sr-only">{said}</span> : said}
    </span>
  )
}

/**
 * Chosen where the announcement is written. None is an answer: most
 * announcements are not about this. The priority's menu, which opens over a
 * window as well as over the page.
 */
export function HealthPick({ value, onPick }: { value: string | null | undefined; onPick: (to: Health | null) => void }) {
  const on = healthOf(value)
  const mark = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<{ x: number; y: number; r: number } | null>(null)
  useEffect(() => {
    if (!at) return
    /* The menu's Escape, and not the window's under it. */
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setAt(null)
      mark.current?.focus()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [at])
  return (
    <>
      <button
        ref={mark}
        type="button"
        data-control
        data-testid="post-health"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={on ? `${W.projectStatus}: ${SAID[on]}` : W.projectStatus}
        onClick={() => {
          const box = mark.current?.getBoundingClientRect()
          setAt(at || !box ? null : { x: box.left, y: box.bottom, r: box.right })
        }}
        className={`flex h-8 items-center gap-2 rounded-full bg-[var(--panel)] px-3 text-sm ${on ? 'text-ink' : 'text-ink-2'}`}
      >
        {on ? <Dot of={on} /> : <Icon name="chart" size={14} className="text-ink-3" />}
        {on ? SAID[on] : W.projectStatus}
      </button>
      {at && <Over onClose={() => setAt(null)} />}
      {at && (
        <div data-over role="menu" className="fixed z-40" style={{ left: inWindow(at.x, 200, at.r), top: at.y + 4, width: 200 }}>
          <Glass data-fluid data-menu radius={16} className="overflow-hidden py-1">
            <Fluid />
            {[...HEALTHS, null].map((h) => (
              <button
                key={h ?? 'none'}
                type="button"
                role="menuitem"
                data-row
                data-health-pick={h ?? 'none'}
                onClick={() => {
                  setAt(null)
                  if (h !== on) onPick(h)
                }}
                className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                style={{ height: 'var(--row-h)' }}
              >
                <span className="flex size-4 items-center justify-center">{h && <Dot of={h} />}</span>
                <span className="min-w-px flex-1 truncate">{h ? SAID[h] : W.noStatus}</span>
                {h === on && <Icon name="tasks" size={14} className="text-ink-2" />}
              </button>
            ))}
          </Glass>
        </div>
      )}
    </>
  )
}
