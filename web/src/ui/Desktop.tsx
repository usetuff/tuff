import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { RunnerPresence } from '@tracker/shared-schema'
import { AuthShell, fieldLook, primaryLook } from './Access.jsx'
import { Button, Hairline, Panel, SectionHead, Switch } from './kit.jsx'
import { Line } from './account/line.jsx'
import { AGENTS } from '../words/agents.js'
import { runnerCli } from './AgentRunner.jsx'
import { cliOffers, installHelp, offeredNames } from './agentCli.js'
import { edition } from '../edition.jsx'
import type { WebEdition } from '../editionShape.js'
import { api, authHeaders, device, deviceKey } from '../data/api.js'
import { DESKTOP as W } from '../words/desktop.js'
import {
  inMac,
  macBadge,
  macGlass,
  startMac,
  setMacGlass,
  mac,
  readRunners,
  runnersKnown,
  type MacAnswer,
  type MacFolders,
  type MacFullSteps,
  type MacTrust,
  type RunnerHere,
} from '../data/desktop.js'

/**
 * The Mac app's pieces of the web client. Each
 * draws nothing in a browser, where there is no bridge, except the way
 * back, which is the browser's by definition.
 */

/**
 * How to install an AI, in Help. A server of one's own has no Help of its
 * own, and these pieces are drawn only in our app: there it is usetuff.com's.
 */
const helpFor = (cli?: string) => (edition.help ? installHelp(cli) : `https://usetuff.com${installHelp(cli)}`)

/** The code the app says it shows, if it has the code's shape: Crockford's base32, `XXX-XXX`. */
const appCode = (v: string | null): string | null => (v && /^[0-9A-HJKMNP-TV-Z]{3}-[0-9A-HJKMNP-TV-Z]{3}$/.test(v) ? v : null)

/* Six characters to read off the Mac and type in the browser. */
function Code({ code }: { code: string | null }) {
  return (
    <p
      data-testid="mac-sign-in-code"
      aria-label={code ?? undefined}
      className="flex h-12 items-center justify-center font-mono text-2xl font-semibold tracking-widest text-ink tabular-nums"
    >
      {code ?? ' '}
    </p>
  )
}

/** The service's one more question on the way back: whether its links always open in the app (`cloud/ui/OpenLinks.tsx`). */
export type AlwaysOpen = { label: string; keep: (on: boolean) => void }

/**
 * `/signin?handoff=…&app_client=desktop`, in the person's own browser after
 * a provider's sign-in the Mac app began. The page never trades the ticket
 * — a page that brings an app's ticket burns it — and offers one press back
 * to the app instead, which the browser asks about too. Not opened by
 * itself: the press is the person's.
 *
 * Before the press, the person types the code the app shows while it
 * waits, and the server checks it against the ticket's own sign-in: one
 * that somebody else started and sent as a link ends here too, and the way
 * back would hand its ticket to whatever app claimed `tuff://` on their
 * side. Their Mac shows no code of that sign-in's, so it goes no further
 * — unless the sender put the code in the lure too, which is why the page
 * says only Tuff on the Mac shows it. The page is never told the code, and takes nothing but the
 * server's own `{ ok: true }` for a yes.
 */
export function BackToApp({ handoff, always: asked }: { handoff: string; always?: AlwaysOpen | null }) {
  const [typed, setTyped] = useState('')
  const [stage, setStage] = useState<'ask' | 'checking' | 'open' | 'ended'>('ask')
  const [error, setError] = useState<string | null>(null)
  const opener = useRef<HTMLAnchorElement>(null)
  /* Links to Tuff opened in the app from now on — "Links from elsewhere".
     Asked here because this is the one moment the browser knows the app is
     on this Mac; kept on the press, so a page left alone changes nothing.
     Empty until ticked: this page can be reached from a link somebody else
     sent, and where this browser's links land is the person's to choose. */
  const [always, setAlways] = useState(false)
  useEffect(() => {
    if (stage === 'open') opener.current?.focus()
  }, [stage])

  async function check() {
    if (stage === 'checking') return
    setStage('checking')
    const r = await fetch('/auth/oauth/desktop-code', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ handoff, code: typed }),
    }).catch(() => null)
    /* Only the server's own yes: a 2xx with anything else in it — a proxy's
       page, an answer of some other shape — is not the code being right. */
    const said = r?.ok ? ((await r.json().catch(() => null)) as { ok?: unknown } | null) : null
    if (said?.ok === true) {
      setError(null)
      setStage('open')
      return
    }
    if (r?.status === 401) {
      setStage('ended')
      return
    }
    setStage('ask')
    setError(r?.status === 429 ? W.backTooMany : r?.status === 400 ? W.backWrong : W.backFailed)
  }

  if (stage === 'ended')
    return (
      <AuthShell title={W.backTitle}>
        <div data-testid="back-to-app" className="flex flex-col items-center gap-4 text-center">
          <p className="text-md leading-6 text-ink-2">{W.backNoCode}</p>
        </div>
      </AuthShell>
    )
  if (stage !== 'open')
    return (
      <AuthShell title={W.backTitle}>
        <form
          data-testid="back-to-app"
          noValidate
          className="flex flex-col items-stretch gap-4 text-center"
          onSubmit={(e) => {
            e.preventDefault()
            void check()
          }}
        >
          <p className="text-md leading-6 text-ink-2">{W.backAsk}</p>
          <input
            autoFocus
            data-testid="back-to-app-code"
            aria-label={W.backField}
            aria-describedby="back-to-app-only-here"
            placeholder={W.backField}
            className="h-12 w-full rounded-[10px] px-4 text-center font-mono text-2xl font-semibold tracking-widest uppercase tabular-nums outline-none placeholder:font-sans placeholder:text-md placeholder:font-normal placeholder:tracking-normal placeholder:normal-case"
            style={fieldLook}
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={9}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value.toUpperCase())
              setError(null)
            }}
          />
          {/* A link somebody else sent can carry the code of the sign-in
              they started, with "enter it when asked": the one thing that
              tells it apart is where the code came from. `docs/specs/
              handoff.md`, "The Mac app's code". */}
          <p id="back-to-app-only-here" data-testid="back-to-app-only-here" className="text-base leading-5 text-ink-2">
            {W.backOnlyHere}
          </p>
          {error && (
            <p role="alert" className="text-base leading-5 text-danger">
              {error}
            </p>
          )}
          <button
            type="submit"
            data-testid="back-to-app-check"
            disabled={typed.replace(/[\s-]/g, '').length !== 6 || stage === 'checking'}
            className="h-11 w-full rounded-full text-md font-medium transition-transform active:scale-[0.98] disabled:opacity-50"
            style={primaryLook}
          >
            {W.backCheck}
          </button>
          <p className="text-base leading-5 text-ink-3">{W.backNotYou}</p>
        </form>
      </AuthShell>
    )
  /* With whose it is: the app gives a ticket, and its secret, only to the server that made it. */
  const to = `tuff://signin?handoff=${encodeURIComponent(handoff)}&from=${encodeURIComponent(location.origin)}`
  return (
    <AuthShell title={W.backTitle}>
      <div data-testid="back-to-app" className="flex flex-col items-center gap-4 text-center">
        <p className="text-md leading-6 text-ink-2">{W.backRight}</p>
        {asked && (
          <label className="flex h-8 cursor-pointer items-center gap-2 text-base text-ink-2">
            <input
              type="checkbox"
              data-testid="back-to-app-always"
              checked={always}
              onChange={(e) => setAlways(e.target.checked)}
              className="size-4 shrink-0 accent-[var(--accent)]"
            />
            {asked.label}
          </label>
        )}
        <a
          ref={opener}
          href={to}
          data-testid="back-to-app-open"
          onClick={() => asked?.keep(always)}
          className="flex h-11 w-full items-center justify-center rounded-full text-md font-medium transition-transform active:scale-[0.98]"
          style={primaryLook}
        >
          {W.backOpen}
        </a>
      </div>
    </AuthShell>
  )
}

/**
 * The sign-in in the app while the browser has it: what to do there, the
 * code the browser will ask for before its way back, and the way out of
 * waiting. The code is the app's own, asked over the bridge in a moment;
 * its line holds its height until then, so nothing moves when it arrives.
 */
export function Waiting({ onCancel }: { onCancel: () => void }) {
  const [code, setCode] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const ask = mac()?.signInPending
    if (typeof ask === 'function')
      void ask()
        .then((p) => live && setCode(appCode(p?.code ?? null)))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return (
    <AuthShell title={W.waitTitle}>
      <div data-testid="mac-sign-in-waiting" className="flex flex-col items-center gap-4 text-center">
        <p className="text-md leading-6 text-ink-2">{W.waitLine}</p>
        <Code code={code} />
        <p className="text-base leading-5 text-ink-3">{W.waitCode}</p>
        <button type="button" data-testid="mac-sign-in-cancel" onClick={onCancel} className="h-8 px-3 text-base font-medium text-accent">
          {W.cancel}
        </button>
      </div>
    </AuthShell>
  )
}

/** The runners on this Mac, kept current with the app's word that they changed. */
function useRunners(): RunnerHere[] | null {
  const [all, setAll] = useState<RunnerHere[] | null>(runnersKnown)
  useEffect(() => {
    const b = mac()
    if (!b) return
    let live = true
    const read = () => void readRunners().then((r) => live && setAll(r))
    read()
    const off = b.runners.onChange(read)
    return () => {
      live = false
      if (typeof off === 'function') off()
    }
  }, [])
  return all
}

/**
 * Whether the runner here is still starting: the app says so, or an app
 * built before it said `starting` says off with nothing heard yet — which
 * there meant only that. The card says *Starting on this Mac…* then, never
 * *not running*, and nothing about the CLIs.
 */
export const startingHere = (h: RunnerHere): boolean => h.state === 'starting' || (h.probed === undefined && h.state === 'off' && !h.error)

/**
 * Whether the runner here has looked for its CLIs and been heard, so its
 * list is what is here: never while it starts; then as the app says, or,
 * from an app built before it said, once it is on air.
 */
export const lookedHere = (h: RunnerHere): boolean => !startingHere(h) && (h.probed ?? h.state === 'on')

/**
 * *Running on this Mac* — `desktop.md`, "What the page sees": whether this
 * agent runs here, in which folder (by its name: the app does not tell the
 * page where it is), what it is doing, and the press that stops it, which
 * the Mac asks about in its own dialog. When it is not here, the server's
 * line alone, as the page drew it before.
 *
 * The server's line (*Connected · iMac · Claude Code 2.1.332*) and this
 * card said the same thing twice whenever the agent ran on this Mac. It is
 * left out when they agree — the app says it runs, the server hears it, and
 * no CLI is too old (the command that updates one lives in that line) — and
 * kept above the card when they do not, since then it is the news.
 *
 * From the press until the runner's first hello it says one thing:
 * starting. That no AI is here is said only once the runner has looked and
 * found none, naming every one a person may install, with the way to help.
 * With `choose` — right after *Run on this Mac*, in the window that holds
 * the token — the card also picks which AI the agent uses (`CliChoice`).
 */
export function RunningHere({
  agentId,
  cli: chosen,
  choose = false,
  onCliChanged,
  onStopped,
  runner,
  status,
}: {
  agentId: string
  cli?: string | null | undefined
  /** Draw the picker of the agent's CLI in the card, for somebody who may manage it. */
  choose?: boolean
  /** The agent's CLI was changed from the card. */
  onCliChanged?: (() => void) | undefined
  onStopped?: () => void
  runner?: RunnerPresence | null | undefined
  status?: ReactNode
}) {
  const all = useRunners()
  const [stopping, setStopping] = useState(false)
  const here = all?.find((r) => r.agentId === agentId)
  if (!mac() || !here) return <>{status ?? null}</>
  const starting = startingHere(here)
  const looked = lookedHere(here)
  const state = starting ? 'starting' : here.state
  const agree = state === 'on' && !!runner?.on_air && runner.clis.length > 0 && !runner.clis.some((c) => c.outdated)
  const cli = starting ? null : runnerCli(here.clis, chosen)
  const said = starting ? W.startingHere : state === 'on' ? W.runningHere : state === 'error' ? W.failedHere : W.stoppedHere
  return (
    <>
      {!agree && status}
      <div data-runner-here={state} className="flex flex-col gap-2 rounded-[var(--r-card)] bg-sunken p-3">
        <p className="flex items-center gap-2 text-sm leading-5 font-medium text-ink">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ background: state === 'on' ? 'var(--tint-3)' : state === 'error' ? 'var(--danger)' : 'var(--ink-3)' }}
          />
          <span data-runner-here-said className="min-w-px truncate">
            {[said, cli].filter(Boolean).join(' · ')}
          </span>
        </p>
        <p className="truncate text-sm leading-5 text-ink-3" title={here.folder}>
          {W.folderHere(here.folder)}
        </p>
        {state === 'error' && here.error && <p className="text-sm leading-5 text-danger">{here.error}</p>}
        {here.run && <p className="truncate text-sm leading-5 text-ink-2">{W.workingOn(here.run.title)}</p>}
        {choose ? (
          <CliChoice agentId={agentId} cli={chosen ?? 'claude'} here={here} looked={looked} onChanged={onCliChanged} />
        ) : (
          looked &&
          here.clis.length === 0 && (
            <p data-runner-here-none className="text-sm leading-5 text-ink-3">
              <NoneHere />
            </p>
          )
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm leading-5 text-ink-3">{W.stopHereLine}</span>
          <Button
            data-testid="runner-here-stop"
            disabled={stopping}
            onClick={async () => {
              setStopping(true)
              try {
                /* Resolves once the runner's process has ended — after its
                 goodbye to Tuff (`runner.js`, `bye`) — so the agent read
                 again here says Not connected. */
                await mac()?.runners.remove(agentId)
                onStopped?.()
              } finally {
                setStopping(false)
                void readRunners()
              }
            }}
          >
            {W.stopHere}
          </Button>
        </div>
      </div>
    </>
  )
}

/* That no AI is on this Mac, once the runner looked: every one a person may install, and where help says how. */
function NoneHere() {
  return (
    <span data-runner-here-none-said>
      {W.noCliHere(offeredNames())}{' '}
      <a href={helpFor()} target="_blank" rel="noreferrer" data-runner-here-help className="text-ink-2 underline underline-offset-4">
        {W.installOne}
      </a>
    </span>
  )
}

/**
 * Which AI the agent uses, picked in the card. The same CLIs, in
 * the same order, as the Runtime tab's picker (`cliOffers`): one found on
 * this Mac with its version, and one that is not greyed with its link to
 * help's section on installing it. Rows rather than a select, since a
 * select's line cannot hold a link.
 *
 * Drawn whole from the press: before the runner has looked, the same rows
 * without versions and a line that says it is looking, so nothing moves
 * when the answer lands. A press saves through `PATCH /agents/:id`, as the
 * Runtime tab does, and is put back if the server says no. The list moves
 * by itself when a CLI is installed: the runner looks again when the
 * window comes back and every minute while one is missing.
 */
function CliChoice({
  agentId,
  cli: given,
  here,
  looked,
  onChanged,
}: {
  agentId: string
  cli: string
  here: RunnerHere
  looked: boolean
  onChanged?: (() => void) | undefined
}) {
  const [cli, setCli] = useState(given)
  useEffect(() => setCli(given), [given])
  const [failed, setFailed] = useState(false)
  const trusted = useTrustedHere(agentId)
  /* Only an app that says it looked is believed about what is missing: an
     older one listed Claude Code and Codex alone. */
  const sure = looked && here.probed === true
  const offers = cliOffers({ cli, clis: looked ? here.clis : [], heard: sure })
  const chosen = offers.find((o) => o.id === cli)

  async function pick(to: string) {
    if (to === cli) return
    const was = cli
    setCli(to)
    setFailed(false)
    try {
      await api(`/agents/${agentId}`, { method: 'PATCH', body: JSON.stringify({ cli: to }) })
      onChanged?.()
    } catch {
      setCli(was)
      setFailed(true)
    }
  }

  const line = failed ? (
    <span className="text-danger">{AGENTS.couldntSaveRuntime}</span>
  ) : !looked ? (
    W.lookingHere
  ) : here.clis.length === 0 ? (
    <NoneHere />
  ) : sure && chosen?.broken ? (
    W.chosenBroken(chosen.name)
  ) : sure && chosen && !chosen.found ? (
    W.chosenMissing(chosen.name)
  ) : cli === 'grok' && trusted !== true ? (
    <span data-agent-cli-needs-trusted>{AGENTS.cliNeedsTrusted}</span>
  ) : (
    W.choiceLine
  )

  return (
    <div data-runner-here-choice className="flex flex-col gap-1">
      <p className="text-sm leading-5 font-medium text-ink-2">{W.choiceHead}</p>
      <div role="radiogroup" aria-label={W.choiceHead} className="flex flex-col">
        {offers.map((o) => {
          const on = o.id === cli
          const mark = (
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-full transition-shadow duration-150 ease-[var(--ease-out)]"
              style={{
                boxShadow: on ? 'inset 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px var(--line-strong)',
                opacity: o.disabled ? 0.5 : 1,
              }}
            />
          )
          const name = (
            <span className={`min-w-px truncate text-base ${sure && !o.found ? 'text-ink-3' : 'text-ink'}`}>
              {o.name}
              {o.version && <span className="ml-2 text-sm text-ink-3 tabular-nums">{o.version}</span>}
            </span>
          )
          /* Not on this Mac: its way to help instead of a press — the one
             chosen too, which stays chosen and is said so on the line below.
             One there that won't start goes to how to fix it. */
          if (sure && !o.found) {
            return (
              <div
                key={o.id}
                role="radio"
                aria-checked={on}
                aria-disabled
                data-runner-here-cli={o.id}
                data-missing
                data-broken={o.broken || undefined}
                className="flex h-10 items-center gap-3 px-2"
              >
                {mark}
                {name}
                <a
                  href={helpFor(o.id)}
                  target="_blank"
                  rel="noreferrer"
                  {...(o.broken ? { 'data-runner-here-fix': o.id } : { 'data-runner-here-install': o.id })}
                  className="ml-auto shrink-0 text-sm text-ink-2 underline underline-offset-4"
                >
                  {o.broken ? W.fixHow : W.installHow}
                </a>
              </div>
            )
          }
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              data-runner-here-cli={o.id}
              data-found={o.found || undefined}
              onClick={() => void pick(o.id)}
              className="flex h-10 items-center gap-3 rounded-[var(--r-row)] px-2 text-left mouse:hover:bg-[var(--hover)]"
            >
              {mark}
              {name}
            </button>
          )
        })}
      </div>
      <p data-runner-here-line className="min-h-5 text-sm leading-5 text-ink-3">
        {line}
      </p>
    </div>
  )
}

/**
 * **Run on this Mac**, wherever the page holds a runner agent's token — the
 * token goes to the app on this press and nowhere else. The app asks the
 * server whose it is, says in the Mac's own dialog what will happen, and
 * asks for the folder in the Mac's own picker. Once it is here, the line
 * that says so takes its place.
 */
export function RunHere({
  agentId,
  name,
  token,
  cli,
  onCliChanged,
}: {
  agentId: string
  name: string
  token: string
  /** The CLI the agent is set to run, picked again in the card once it is here. */
  cli?: string | null | undefined
  onCliChanged?: (() => void) | undefined
}) {
  const all = useRunners()
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const b = mac()
  /* Where the app runs none, the terminal's steps stand alone, as in a browser. */
  if (!b || b.runners.canRun === false) return null
  /* The token is in this window, so whoever holds it manages the agent: the
     card picks its AI here, the step after adding it. */
  if (all?.some((r) => r.agentId === agentId))
    return <RunningHere agentId={agentId} cli={cli ?? 'claude'} choose onCliChanged={onCliChanged} />
  return (
    <div data-testid="run-here" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm leading-5 text-ink-2">{W.runHereLine}</p>
        <Button
          tone="primary"
          data-testid="run-here-go"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setSaid(null)
            try {
              const r = await b.runners.add({ agentId, name, token })
              if (!r.ok && r.reason === 'invalid') setSaid(W.runHereInvalid)
              else if (!r.ok && r.reason === 'busy') setSaid(W.runHereBusy)
            } catch {
              setSaid(AGENTS.couldntConnect)
            } finally {
              setBusy(false)
              void readRunners()
            }
          }}
        >
          {W.runHere}
        </Button>
      </div>
      {said && (
        <p role="alert" className="text-sm leading-5 text-danger">
          {said}
        </p>
      )}
      <p className="text-sm leading-5 text-ink-3">{W.orInTerminal}</p>
    </div>
  )
}

/**
 * Account → Notifications in the Mac app. The browser's push cannot reach
 * Electron; the app is a device of its own and is told over its socket,
 * so there is nothing to turn
 * on here — only one to see, and the Mac's own settings, which decide
 * whether banners and the number on the icon are shown at all.
 */
export function ThisMac({ unread }: { unread: () => Promise<number> }) {
  const [sent, setSent] = useState(false)
  const b = mac()
  if (!b) return null
  return (
    <Line label={W.thisMac} hint={<span data-mac-notifications>{sent ? W.macProbeSent : W.macNotifications}</span>} wrap>
      <Button
        data-testid="mac-notify-probe"
        tone="quiet"
        onClick={async () => {
          b.notify({ title: W.macProbeTitle, body: W.macProbeBody, path: location.pathname, tag: 'probe' })
          setSent(true)
          /* And the number, so the Dock shows what it will look like. */
          b.badge(await unread().catch(() => 0))
        }}
      >
        {W.macShowOne}
      </Button>
      {b.openNotificationSettings && (
        <Button data-testid="mac-notify-settings" tone="quiet" onClick={() => b.openNotificationSettings?.()}>
          {W.macSettings}
        </Button>
      )}
    </Line>
  )
}

/* What an agent's folders and trust were last, so its Runtime tab draws
   them at once on a second visit — "Nothing jerks". */
const foldersKnown = new Map<string, MacFolders>()
const trustKnown = new Map<string, MacTrust>()
const fullKnown = new Map<string, MacFullSteps>()

const NO_ANSWER: MacAnswer = { ok: false, reason: 'cancelled' }

/**
 * Whether this agent runs commands without asking on this Mac — the
 * switch under *On this Mac* — for the line under its CLI that says Grok
 * Build needs it. Null in a browser, for an agent with no runner here, or
 * before the app has said; read again whenever the app says its runners
 * changed, which turning the switch does (the runner starts again).
 */
export function useTrustedHere(agentId: string): boolean | null {
  const all = useRunners()
  const here = Boolean(all?.some((r) => r.agentId === agentId))
  const [trust, setTrust] = useState<MacTrust | null>(() => trustKnown.get(agentId) ?? null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `all` is the app's word that something changed
  useEffect(() => {
    const r = mac()?.runners
    if (!r || !here || typeof r.trusted !== 'function') return
    let live = true
    void r
      .trusted(agentId)
      .then((t) => {
        if (!live || !t) return
        trustKnown.set(agentId, t)
        setTrust(t)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [agentId, here, all])
  return here && trust ? trust.trusted : null
}

/**
 * *On this Mac*, on an agent's Runtime tab:
 * the main folder and the more folders it may work
 * in, by their names (the app keeps where they are), whether it runs
 * commands without asking, and whether its runs send their full steps.
 * Every change is the Mac's: a picker it draws, or its own dialog before
 * either switch goes on, which the page only asks for — so a switch shows
 * what the app says, never what was pressed.
 * Nothing in a browser, or for an agent that does not run on this Mac.
 */
export function Folders({ agentId }: { agentId: string }) {
  const all = useRunners()
  const here = all?.find((r) => r.agentId === agentId)
  const [folders, setFolders] = useState<MacFolders | null>(() => foldersKnown.get(agentId) ?? null)
  const [trust, setTrust] = useState<MacTrust | null>(() => trustKnown.get(agentId) ?? null)
  const [full, setFull] = useState<MacFullSteps | null>(() => fullKnown.get(agentId) ?? null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const runners = mac()?.runners
  const able = Boolean(runners && typeof runners.folders === 'function')
  const seen = Boolean(here)

  const reread = () => {
    const r = mac()?.runners
    if (!r) return
    void r
      .folders?.(agentId)
      .then((f) => {
        if (!f) return
        foldersKnown.set(agentId, f)
        setFolders(f)
      })
      .catch(() => {})
    void r
      .trusted?.(agentId)
      .then((t) => {
        if (!t) return
        trustKnown.set(agentId, t)
        setTrust(t)
      })
      .catch(() => {})
    void r
      .fullSteps?.(agentId)
      .then((f) => {
        if (!f) return
        fullKnown.set(agentId, f)
        setFull(f)
      })
      .catch(() => {})
  }

  /* Read again whenever the app says its runners changed: `all` is that word. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: `all` is the app's word that something changed, and `reread` reads the bridge afresh
  useEffect(() => {
    if (able && seen) reread()
  }, [agentId, able, seen, all])

  /* Drawn whole: the folders and, from an app that says them, the trust
     and the full steps, all there before anything is. */
  if (
    !runners ||
    !able ||
    !here ||
    !folders ||
    (typeof runners.trusted === 'function' && !trust) ||
    (typeof runners.fullSteps === 'function' && !full)
  )
    return null

  const act = async (ask: () => Promise<MacAnswer> | undefined) => {
    setBusy(true)
    setSaid(null)
    try {
      const r = (await ask()) ?? NO_ANSWER
      if (!r.ok) {
        if (r.reason === 'busy') setSaid(W.macBusy)
        else if (r.reason === 'full') setSaid(W.foldersFull)
        else if (r.reason === 'invalid') setSaid(W.runHereInvalid)
        else if (r.reason === 'unreachable') setSaid(AGENTS.couldntConnect)
      }
    } catch {
      setSaid(AGENTS.couldntConnect)
    } finally {
      setBusy(false)
      reread()
    }
  }

  const fromFile = trust?.file === true
  const trusted = trust?.trusted === true
  /* A run going: a new main folder or the switch waits for it to finish. */
  const after =
    runners.afterRuns === true && here.run ? (
      <span data-mac-after-run className="block">
        {W.afterRun}
      </span>
    ) : null
  return (
    <div data-testid="mac-folders" className="flex flex-col gap-2">
      <Panel>
        <Line
          label={W.mainFolder}
          hint={
            <>
              {W.mainFolderLine}
              {after}
              {here.waiting === true && (
                <span data-mac-waiting className="block">
                  {W.waitingForRun}
                </span>
              )}
            </>
          }
        >
          <span data-testid="mac-folder-main" className="max-w-[200px] truncate text-sm text-ink-2" title={folders.main}>
            {folders.main}
          </span>
          <Button data-testid="mac-folder-change" disabled={busy} onClick={() => void act(() => runners.setMain?.(agentId))}>
            {W.change}
          </Button>
        </Line>
        <Hairline inset={16} />
        <Line label={W.moreFolders} hint={W.moreFoldersLine} wrap>
          {folders.more.map((name, i) => (
            <span
              /* Two folders can share a name; the position is what the app removes by. */
              key={`${i}:${name}`}
              data-testid="mac-folder-more"
              className="inline-flex h-8 max-w-[200px] items-center gap-1 rounded-full bg-sunken pr-1 pl-3 text-sm text-ink-2"
            >
              <span className="min-w-px truncate" title={name}>
                {name}
              </span>
              <button
                type="button"
                data-testid="mac-folder-remove"
                aria-label={W.removeFolder(name)}
                title={W.removeFolder(name)}
                disabled={busy}
                onClick={() => void act(() => runners.removeFolder?.(agentId, i))}
                className="flex size-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:text-ink"
              >
                <svg
                  aria-hidden
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                >
                  <path d="M3 3l6 6M9 3l-6 6" />
                </svg>
              </button>
            </span>
          ))}
          <Button
            data-testid="mac-folder-add"
            disabled={busy || folders.more.length >= 10}
            onClick={() => void act(() => runners.addFolder?.(agentId))}
          >
            {W.addFolder}
          </Button>
        </Line>
        {trust && typeof runners.setTrusted === 'function' && (
          <>
            <Hairline inset={16} />
            <Line
              label={W.trustLabel}
              hint={
                <>
                  <span data-mac-trust-said>{fromFile ? W.trustFromFile : trusted ? W.trustOn : W.trustOff}</span>
                  {fromFile ? null : after}
                </>
              }
            >
              <Switch
                testId="mac-trusted"
                said={W.trustLabel}
                on={trusted}
                disabled={busy || fromFile}
                onChange={(on) => void act(() => runners.setTrusted?.(agentId, on))}
              />
            </Line>
          </>
        )}
        {full && typeof runners.setFullSteps === 'function' && (
          <>
            <Hairline inset={16} />
            <Line label={W.fullStepsLabel} hint={<span data-mac-full-steps-said>{full.file ? W.trustFromFile : W.fullStepsLine}</span>}>
              <Switch
                testId="mac-full-steps"
                said={W.fullStepsLabel}
                on={full.on}
                disabled={busy || full.file}
                onChange={(on) => void act(() => runners.setFullSteps?.(agentId, on))}
              />
            </Line>
          </>
        )}
      </Panel>
      {/* A line of its own, always there, so a refusal moves nothing. */}
      <p role="alert" className="min-h-5 px-4 text-sm leading-5 text-danger">
        {said ?? ''}
      </p>
    </div>
  )
}

/**
 * Account in the Mac app: how its window looks, on this Mac. The frame —
 * the tabs, the top bar and the sidebar — shows the Mac's own material
 * through it unless this is turned off; the work stays solid either way.
 */
export function MacLook() {
  const [on, setOn] = useState(macGlass)
  /* Only where the app can draw the material: a Mac's, not Linux's or Windows'. */
  const b = mac()
  if (!b || b.platform === 'linux' || b.platform === 'win32') return null
  return (
    <section className="mt-9 flex flex-col gap-3">
      <SectionHead>{W.lookHead}</SectionHead>
      <Panel>
        <Line label={W.glassLabel} hint={W.glassHint}>
          <Switch
            on={on}
            testId="mac-glass"
            said={W.glassLabel}
            onChange={(to) => {
              setOn(to)
              setMacGlass(to)
            }}
          />
        </Line>
      </Panel>
    </section>
  )
}

/**
 * The desktop app's pieces, the same on the service and on a server of
 * one's own. The service adds its own links'
 * two (`edition.tsx`): *Open links in the Mac app* hands on usetuff.com's
 * addresses and nobody else's.
 */
export const desktopApp: NonNullable<WebEdition['desktop']> = {
  here: inMac,
  start: startMac,
  badge: macBadge,
  signIn: (p) => mac()?.signIn(p, device(), deviceKey()) ?? Promise.resolve({ ok: false, reason: 'failed' }),
  signInCode: (code) => mac()?.signInCode(code) ?? Promise.resolve({ ok: false, reason: 'failed' }),
  cancelSignIn: () => {
    try {
      mac()?.cancelSignIn?.()
    } catch {
      /* An app from before the call: the page stops waiting all the same. */
    }
  },
  Waiting,
  BackToApp,
  RunHere,
  RunningHere,
  Folders,
  useTrusted: useTrustedHere,
  ThisMac,
  MacLook,
  OpenLinks: () => null,
  say: { busy: W.busy, cancel: W.cancel },
}
