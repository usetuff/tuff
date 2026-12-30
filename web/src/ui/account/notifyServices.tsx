import { useEffect, useState } from 'react'
import type { NotifyService, NotifyServices as Services, NotifyServiceTried } from '@tracker/shared-schema'
import { api, Refused } from '../../data/api.js'
import { NOTIFY_SERVICES, ahead, know, known } from '../../data/ahead.js'
import { MORE, relative } from '../../data/words.js'
import { ACCOUNT } from '../../words/account.jsx'
import { CALENDAR_FEED } from '../../words/calendarFeed.js'
import { DISCORD_POSTS } from '../../words/discordPosts.js'
import { NOTIFY_SERVICES as W } from '../../words/notifyServices.js'
import { Icon } from '../glyphs.jsx'
import { Button, Hairline, Panel, SecretInput, SectionHead } from '../kit.jsx'

/**
 * Settings › Notifications: your own notifications sent to ntfy or Discord
 * as well as to your devices.
 *
 * A line a service: off, sending, failing or stopped, and said in the line
 * itself. An address is a key to what is sent there, so it is typed as a
 * key and never shown again. Nothing is sent before Save.
 */

const PLACES = [
  { service: 'ntfy', name: 'ntfy', icon: 'bell', about: W.ntfyAbout, example: 'https://ntfy.sh/…' },
  { service: 'discord', name: 'Discord', icon: 'discord', about: W.discordAbout, example: 'https://discord.com/api/webhooks/…' },
] as const

const FIELD = 'h-8 w-full rounded-[var(--r-tile)] bg-sunken px-2 text-base text-ink outline-none placeholder:text-[var(--ink-3)]'

/* A word the server says and this does not know is still a failure, said plainly. */
const failing = (why: string | null): string =>
  ({
    unreachable: W.errUnreachable,
    private: W.errPrivate,
    not_ntfy: W.errNotNtfy,
    rate_limited: W.errBusy,
    message: W.errMessage,
  })[why ?? ''] ?? W.errOther

const ended = (why: string | null): string =>
  ({ refused: W.endRefused, gone: W.endGone, unreachable: W.endUnreachable, signed_out: W.endSignedOut })[why ?? ''] ?? W.endOther

export function NotifyServices() {
  const [list, setList] = useState<NotifyService[] | null>(() => known<Services>(NOTIFY_SERVICES)?.services ?? null)

  useEffect(() => {
    void ahead<Services>(NOTIFY_SERVICES)
      .then((got) => setList(got.services))
      .catch(() => {})
  }, [])

  /* Drawn whole or not at all: the section waits for this read. */
  if (!list) return null
  const took = (services: NotifyService[]) => setList(know<Services>(NOTIFY_SERVICES, { services }).services)

  return (
    <section data-testid="notify-services" className="mt-9 flex flex-col gap-3">
      <SectionHead>{W.head}</SectionHead>
      <Panel>
        {PLACES.map((p, i) => (
          <div key={p.service} className="contents">
            {i > 0 && <Hairline inset={16} />}
            <Place place={p} on={list.find((s) => s.service === p.service) ?? null} onList={took} />
          </div>
        ))}
      </Panel>
    </section>
  )
}

function Place({
  place,
  on,
  onList,
}: {
  place: (typeof PLACES)[number]
  on: NotifyService | null
  onList: (services: NotifyService[]) => void
}) {
  const path = `${NOTIFY_SERVICES}/${place.service}`
  const [open, setOpen] = useState(false)
  const [address, setAddress] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  /** What the last press came to: a test sent, or what went wrong. */
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)

  async function act(how: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setSaid(null)
    try {
      await how()
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Refused ? e.message : W.failed })
    } finally {
      setBusy(false)
    }
  }
  const close = () => {
    setOpen(false)
    setAddress('')
    setToken('')
    setSaid(null)
  }
  const save = () =>
    act(async () => {
      const got = await api<Services>(path, {
        method: 'PUT',
        body: JSON.stringify({ address: address.trim(), ...(token.trim() ? { token: token.trim() } : {}) }),
      })
      close()
      onList(got.services)
    })
  const test = () =>
    act(async () => {
      const got = await api<NotifyServiceTried>(`${path}/test`, { method: 'POST' })
      onList(got.services)
      /* Over for good: the line itself says so now. */
      if (got.services.find((s) => s.service === place.service)?.stopped_at) return
      setSaid(got.ok ? { ok: true, text: W.testSent } : { ok: false, text: failing(got.error) })
    })
  const off = () =>
    act(async () => {
      const got = await api<Services>(path, { method: 'DELETE' })
      close()
      onList(got.services)
    })

  const running = on !== null && !on.stopped_at
  const trouble = Boolean(on && (on.stopped_at || on.failed_at))
  const hint = !on
    ? place.about
    : on.stopped_at
      ? ended(on.stopped)
      : on.failed_at
        ? on.error === 'message'
          ? W.errMessage
          : `${failing(on.error)} ${W.trying}`
        : `${W.sendingTo(on.label)} · ${on.last_sent_at ? W.lastSent(since(on.last_sent_at)) : W.nothingYet}`

  return (
    <div data-testid={`notify-${place.service}`} className="flex flex-col">
      <div className="flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <div className="flex min-w-[200px] flex-1 items-center gap-3">
          <Icon name={place.icon} size={20} className="shrink-0 text-ink" />
          <div className="flex min-w-px flex-1 flex-col gap-1">
            <span className="text-base text-ink">{place.name}</span>
            <span
              data-testid={`notify-${place.service}-hint`}
              className="text-sm [overflow-wrap:anywhere]"
              style={{ color: trouble ? 'var(--danger)' : 'var(--ink-3)' }}
            >
              {hint}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {running && (
            <Button data-testid={`notify-${place.service}-test`} disabled={busy} onClick={() => void test()}>
              {W.test}
            </Button>
          )}
          {on && !open && (
            <button
              type="button"
              data-testid={`notify-${place.service}-off`}
              disabled={busy}
              onClick={() => void off()}
              className="inline-flex h-8 items-center rounded-full px-4 text-sm font-medium text-ink-3"
            >
              {running ? CALENDAR_FEED.turnOff : MORE.remove}
            </button>
          )}
          {!running && !open && (
            <Button data-testid={`notify-${place.service}-set-up`} disabled={busy} onClick={() => setOpen(true)}>
              {W.setUp}
            </Button>
          )}
        </div>
      </div>
      {open && !running && (
        <form
          data-testid={`notify-${place.service}-form`}
          className="flex flex-col gap-3 px-4 pb-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (address.trim()) void save()
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-sm text-ink-2">{place.service === 'ntfy' ? W.topicAddress : DISCORD_POSTS.address}</span>
            <SecretInput
              autoFocus
              data-testid={`notify-${place.service}-address`}
              maxLength={500}
              placeholder={place.example}
              value={address}
              onChange={(e) => {
                setSaid(null)
                setAddress(e.target.value)
              }}
              className={FIELD}
            />
          </label>
          <span className="text-sm text-ink-3">{place.service === 'ntfy' ? W.topicWhere : DISCORD_POSTS.where}</span>
          {place.service === 'ntfy' && (
            <label className="flex flex-col gap-1">
              <span className="text-sm text-ink-2">{W.token}</span>
              <SecretInput
                data-testid="notify-ntfy-token"
                maxLength={200}
                value={token}
                onChange={(e) => {
                  setSaid(null)
                  setToken(e.target.value)
                }}
                className={FIELD}
              />
              <span className="text-sm text-ink-3">{W.sharedLimit}</span>
            </label>
          )}
          <span className="text-sm text-ink-3">
            {W.willSend}
            {place.service === 'discord' ? ` ${W.channelSees}` : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button tone="primary" type="submit" data-testid={`notify-${place.service}-save`} disabled={busy || !address.trim()}>
              {MORE.save}
            </Button>
            <button
              type="button"
              data-testid={`notify-${place.service}-cancel`}
              onClick={close}
              className="inline-flex h-8 items-center rounded-full px-4 text-sm font-medium text-ink-3"
            >
              {ACCOUNT.cancel}
            </button>
          </div>
        </form>
      )}
      {said && (
        <p
          role="status"
          data-testid={`notify-${place.service}-said`}
          className={`px-4 pb-3 text-sm ${said.ok ? 'text-ink-3' : 'text-danger'}`}
        >
          {said.text}
        </p>
      )}
    </div>
  )
}

/** How long ago, as the calendar link says it. */
function since(at: string): string {
  const s = (Date.now() - new Date(at).getTime()) / 1000
  if (s < 3600) return relative(-Math.max(1, Math.round(s / 60)), 'minute')
  if (s < 86_400) return relative(-Math.round(s / 3600), 'hour')
  return relative(-Math.round(s / 86_400), 'day')
}
