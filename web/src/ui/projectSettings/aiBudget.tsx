import { useState } from 'react'
import type { AiBudget } from '@tracker/shared-schema'
import { PROJECT_SETTINGS as W } from '../../words/projectSettings.js'
import { LOCALE, MORE, now } from '../../data/words.js'
import { api } from '../../data/api.js'
import { asDollars, asTokens } from '../../data/spend.js'
import { Avatar, Button, Field, Hairline, Panel, SectionHead } from '../kit.jsx'
import { Said } from './rights.jsx'

/** `2026-12` as a person says it: `December`, `décembre`. */
const monthOf = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(now === 'en' ? 'en-US' : LOCALE, {
    month: 'long',
    timeZone: 'UTC',
  })

/** What a figure typed in a field says: a whole number of tokens, dollars to the cent, or nothing. */
const tokensIn = (typed: string): number | null => {
  const n = Number(typed.replace(/[\s,]/g, ''))
  return typed.trim() && Number.isFinite(n) && n >= 1 ? Math.round(n) : null
}
const dollarsIn = (typed: string): number | null => {
  const n = Number(typed.replace(/[\s,$]/g, ''))
  return typed.trim() && Number.isFinite(n) && n >= 0.01 ? Math.round(n * 100) / 100 : null
}

/**
 * A project's monthly AI budget.
 *
 * Off until somebody who runs the project sets one; shown to everybody on
 * it once it is, with what this month has spent against it, by who and by
 * the tool that reported it. Saved in place, the figures moving before the
 * server answers.
 */
export function AiBudgetSection({ projectId, read, onRead }: { projectId: string; read: AiBudget; onRead: (next: AiBudget) => void }) {
  const [editing, setEditing] = useState(false)
  const [tokens, setTokens] = useState(read.budget?.tokens ? String(read.budget.tokens) : '')
  const [dollars, setDollars] = useState(read.budget?.cost_usd ? String(read.budget.cost_usd) : '')
  const [said, setSaid] = useState<string | null>(null)

  if (!read.budget && !read.can_change) return null

  async function save(next: { tokens: number | null; cost_usd: number | null }) {
    const was = read
    const budget = next.tokens === null && next.cost_usd === null ? null : next
    const used = budget
      ? Math.max(budget.tokens ? read.spent.tokens / budget.tokens : 0, budget.cost_usd ? read.spent.cost_usd / budget.cost_usd : 0)
      : null
    onRead({ ...read, budget, used, reached: used !== null && used >= 1 })
    setEditing(false)
    setSaid(null)
    try {
      await api(`/projects/${projectId}/ai-budget`, { method: 'PUT', body: JSON.stringify(next) })
    } catch {
      onRead(was)
      setSaid(W.aiCouldNotSave)
    }
  }

  const b = read.budget
  const used = Math.min(read.used ?? 0, 1)
  const limitSaid = b
    ? [
        b.tokens ? W.aiOf(W.tokens(asTokens(read.spent.tokens)), asTokens(b.tokens)) : null,
        b.cost_usd ? W.aiOf(asDollars(read.spent.cost_usd), asDollars(b.cost_usd)) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null

  return (
    <section className="flex flex-col gap-3" data-testid="project-ai-budget">
      <SectionHead>{W.aiBudget}</SectionHead>
      <Said>{W.aiBudgetHint}</Said>
      <Panel>
        {editing ? (
          <form
            className="flex flex-wrap items-center gap-3 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault()
              const t = tokensIn(tokens)
              const d = dollarsIn(dollars)
              if (t === null && d === null) return setSaid(W.aiGiveOne)
              void save({ tokens: t, cost_usd: d })
            }}
          >
            <label className="flex items-center gap-2 text-sm text-ink-2">
              {W.aiTokensField}
              <Field
                data-testid="ai-budget-tokens"
                inputMode="numeric"
                value={tokens}
                onChange={(e) => setTokens(e.target.value)}
                placeholder="5000000"
                size={10}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              {W.aiDollarsField}
              <Field
                data-testid="ai-budget-dollars"
                inputMode="decimal"
                value={dollars}
                onChange={(e) => setDollars(e.target.value)}
                placeholder="50"
                size={6}
              />
            </label>
            <span className="ml-auto flex items-center gap-2">
              <Button type="button" onClick={() => (setEditing(false), setSaid(null))}>
                {MORE.cancel}
              </Button>
              <Button tone="primary" type="submit" data-testid="ai-budget-save">
                {W.aiSave}
              </Button>
            </span>
          </form>
        ) : (
          <div className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="min-w-px flex-1 truncate text-base text-ink">{W.aiThisMonth(monthOf(read.month))}</span>
              <span data-testid="ai-budget-said" className="shrink-0 text-base tabular-nums text-ink-2">
                {limitSaid ?? W.aiNoBudget}
              </span>
              {read.can_change && (
                <Button data-testid="ai-budget-edit" onClick={() => setEditing(true)}>
                  {b ? W.change : W.aiSetBudget}
                </Button>
              )}
            </div>
            {b && (
              /* How much of it is gone: a bar, not glass — a content surface. */
              <div className="h-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${used * 100}%`,
                    background: read.reached ? 'var(--danger)' : used >= 0.8 ? 'var(--due)' : 'var(--accent)',
                  }}
                />
              </div>
            )}
            {read.reached && (
              <p data-testid="ai-budget-reached" className="text-sm text-danger">
                {W.aiReached}
              </p>
            )}
            {b && read.can_change && (
              <button
                type="button"
                data-testid="ai-budget-off"
                onClick={() => void save({ tokens: null, cost_usd: null })}
                className="self-start text-sm text-ink-3"
              >
                {W.aiTurnOff}
              </button>
            )}
          </div>
        )}
        {said && <p className="px-4 pb-3 text-sm text-danger">{said}</p>}
      </Panel>

      {b &&
        (read.by_actor.length === 0 ? (
          <Said>{W.aiNothingYet}</Said>
        ) : (
          <>
            <Panel>
              <div className="px-4 pt-3 text-sm text-ink-3">{W.aiByWho}</div>
              {read.by_actor.map((r, i) => (
                <div key={r.actor_id} data-ai-budget-actor>
                  {i > 0 && <Hairline inset={14} />}
                  <div className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={r.name} id={r.actor_id} size={24} />
                    <span className="min-w-px flex-1 truncate text-base text-ink">
                      {r.name}
                      {r.agent && r.connector_name && <span className="text-ink-3">{` · ${W.aiConnectedBy(r.connector_name)}`}</span>}
                    </span>
                    <span className="shrink-0 text-base tabular-nums text-ink-2">
                      {W.tokens(asTokens(r.tokens))}
                      {r.cost_usd != null && ` · ${asDollars(r.cost_usd)}`}
                    </span>
                  </div>
                </div>
              ))}
            </Panel>
            <Panel>
              <div className="px-4 pt-3 text-sm text-ink-3">{W.aiByTool}</div>
              {read.by_client.map((r, i) => (
                <div key={r.client} data-ai-budget-client>
                  {i > 0 && <Hairline inset={14} />}
                  <div className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-px flex-1 truncate text-base text-ink">{r.client}</span>
                    <span className="shrink-0 text-base tabular-nums text-ink-2">
                      {W.tokens(asTokens(r.tokens))}
                      {r.cost_usd != null && ` · ${asDollars(r.cost_usd)}`}
                    </span>
                  </div>
                </div>
              ))}
            </Panel>
          </>
        ))}
    </section>
  )
}
