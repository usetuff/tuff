import { useEffect, useState } from 'react'
import { PROJECT_SETTINGS as W } from '../../words/projectSettings.js'
import { weekday } from '../../data/words.js'
import { api } from '../../data/api.js'
import { setWeek, weekOrder } from '../../data/week.js'
import { SectionHead, Panel, Select } from '../kit.jsx'

/* The ISO days' names in the screen's language, long and short. 1 January
   2024 was a Monday. */
const dayName = (iso: number, width: 'long' | 'short') => weekday(new Date(2024, 0, iso, 12), width)
/* "Mo", "Tu" — the chip's two letters. */
const chipName = (iso: number) => dayName(iso, 'short').replace(/\.$/, '').slice(0, 2)

/**
 * The project's week: the day it starts on and the
 * days that are its weekend, which the date picker and the timeline draw.
 * Each change is written at once and shown before the server answers.
 */
export function WeekSettings({
  projectId,
  starts: wasStarts,
  weekend: wasWeekend,
  may,
  onChanged,
}: {
  projectId: string
  starts: number
  weekend: readonly number[]
  may: boolean
  onChanged: () => Promise<void> | void
}) {
  const [starts, setStarts] = useState(wasStarts)
  const [weekend, setWeekend] = useState<number[]>([...wasWeekend])
  const [busy, setBusy] = useState(false)
  /* The project's answer wins whenever no press of ours is on its way. */
  useEffect(() => {
    if (busy) return
    setStarts(wasStarts)
    setWeekend([...wasWeekend])
  }, [wasStarts, wasWeekend, busy])

  const save = async (next: { starts: number; weekend: number[] }) => {
    const before = { starts, weekend }
    setStarts(next.starts)
    setWeekend(next.weekend)
    setWeek(projectId, next)
    setBusy(true)
    try {
      await api(`/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ week_starts: next.starts, weekend: next.weekend }),
      }).catch(() => {
        setStarts(before.starts)
        setWeekend(before.weekend)
        setWeek(projectId, before)
      })
      await onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" data-testid="week-settings">
      <SectionHead>{W.weekHead}</SectionHead>
      <Panel>
        <div className="flex min-h-[56px] items-center gap-4 px-4 py-3">
          <span className="min-w-px flex-1 text-base text-ink">{W.weekStarts}</span>
          {may ? (
            <Select
              testId="week-starts"
              label={W.weekStarts}
              value={String(starts)}
              onPick={(v) => void save({ starts: Number(v), weekend })}
              options={[1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: String(d), label: dayName(d, 'long') }))}
            />
          ) : (
            <span className="text-base text-ink-2">{dayName(starts, 'long')}</span>
          )}
        </div>
        <div className="flex min-h-[56px] flex-wrap items-center gap-4 px-4 py-3">
          <span className="flex min-w-px flex-1 flex-col gap-1">
            <span className="text-base text-ink">{W.weekend}</span>
            <span className="text-sm text-ink-3">{W.weekendHint}</span>
          </span>
          <span className="flex gap-1" role="group" aria-label={W.weekend}>
            {weekOrder(starts).map((d) => {
              const on = weekend.includes(d)
              /* A week keeps one working day at least. */
              const last = !on && weekend.length >= 6
              return (
                <button
                  key={d}
                  type="button"
                  data-weekend-day={d}
                  aria-pressed={on}
                  aria-label={dayName(d, 'long')}
                  disabled={!may || busy || last}
                  onClick={() =>
                    void save({ starts, weekend: on ? weekend.filter((x) => x !== d) : [...weekend, d].sort((a, b) => a - b) })
                  }
                  className="flex h-8 w-10 items-center justify-center rounded-full text-sm font-medium transition-[background-color,color,transform] active:scale-[0.97] disabled:opacity-50"
                  style={{
                    background: on ? 'var(--track-on)' : 'transparent',
                    boxShadow: on ? 'var(--control-shadow)' : 'inset 0 0 0 1px var(--line)',
                    color: on ? 'var(--ink)' : 'var(--ink-2)',
                  }}
                >
                  {chipName(d)}
                </button>
              )
            })}
          </span>
        </div>
      </Panel>
    </section>
  )
}
