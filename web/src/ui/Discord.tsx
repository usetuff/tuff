import { useCallback, useEffect, useState } from 'react'
import { api, Refused } from '../data/api.js'
import { ahead, known } from '../data/ahead.js'
import { DISCORD_POSTS as W } from '../words/discordPosts.js'
import { Icon } from './glyphs.jsx'
import { Button, Panel, SecretInput, SectionHead } from './kit.jsx'

type Link = { name: string; linked_by_name: string; stopped_at: string | null }
type Seen = { link: Link | null; can_link: boolean }

/**
 * In a project's settings: the Discord channel it posts to.
 * The address pasted sends nothing; the button
 * under what will be posted does. An address is the channel's key, so it
 * is drawn as a key is and is never shown again once it is kept.
 */
export function ProjectDiscord({ projectId, may }: { projectId: string; may: boolean }) {
  const path = `/projects/${projectId}/discord`
  const [seen, setSeen] = useState<Seen | null>(() => known<Seen>(path) ?? null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [trouble, setTrouble] = useState<string | null>(null)
  const load = useCallback(async () => setSeen(await ahead<Seen>(path)), [path])
  useEffect(() => void load().catch(() => {}), [load])

  if (!seen) return null
  const { link } = seen
  const mayLink = may && seen.can_link
  const act = async (how: () => Promise<unknown>) => {
    setBusy(true)
    setTrouble(null)
    try {
      await how()
      setUrl('')
    } catch (e) {
      setTrouble(e instanceof Refused ? e.message : String(e))
    }
    await load().catch(() => {})
    setBusy(false)
  }
  const wrong = Boolean(trouble || link?.stopped_at)

  return (
    <section data-testid="project-discord" className="flex flex-col gap-3">
      <SectionHead>{W.head}</SectionHead>
      <Panel>
        <div className="flex min-h-[56px] items-center gap-3 px-4 py-3">
          <Icon name="discord" size={20} className="text-ink" />
          <div className="flex min-w-px flex-1 flex-col gap-1">
            <span className="text-base text-ink">{link ? link.name || W.head : W.noChannel}</span>
            <span data-testid="discord-hint" className="text-sm" style={{ color: wrong ? 'var(--danger)' : 'var(--ink-3)' }}>
              {trouble ??
                (link ? (link.stopped_at ? W.stopped : W.posting(link.name, link.linked_by_name)) : mayLink ? W.where : W.ownerSets)}
            </span>
          </div>
          {may && link && (
            <Button data-testid="discord-stop" disabled={busy} onClick={() => void act(() => api(path, { method: 'DELETE' }))}>
              {W.stop}
            </Button>
          )}
        </div>
        {mayLink && (!link || link.stopped_at) && (
          <form
            data-testid="discord-link"
            className="flex flex-col gap-3 px-4 pb-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (busy || !url.trim()) return
              void act(() => api(path, { method: 'PUT', body: JSON.stringify({ url: url.trim() }) }))
            }}
          >
            <label className="flex flex-col gap-1">
              <span className="text-sm text-ink-2">{W.address}</span>
              <SecretInput
                data-testid="discord-url"
                maxLength={500}
                placeholder="https://discord.com/api/webhooks/…"
                value={url}
                onChange={(e) => {
                  setTrouble(null)
                  setUrl(e.target.value)
                }}
                className="h-8 w-full rounded-[var(--r-tile)] bg-sunken px-2 text-base text-ink outline-none placeholder:text-[var(--ink-3)]"
              />
            </label>
            <span className="text-sm text-ink-3">{W.willPost}</span>
            <div>
              <Button tone="primary" type="submit" data-testid="discord-post-here" disabled={busy || !url.trim()}>
                {W.post}
              </Button>
            </div>
          </form>
        )}
      </Panel>
    </section>
  )
}
