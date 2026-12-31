import type { DesktopPush } from '@tracker/shared-schema'
import { api } from './api.js'
import { onHeard } from './live.js'

/**
 * The Mac app's bridge, as its preload puts it in the window.
 * A handful of named functions and
 * nothing else; absent in a browser, where every caller here does nothing.
 * The app checks every call's frame, origin and arguments again on its
 * side: what is here is what the page may ask, not what it is trusted with.
 */
export type RunnerHere = {
  agentId: string
  name: string
  /** The folder's name, never where it is on the Mac. */
  folder: string
  /** `starting` until its first hello is answered: an app built before it says `off` then, with no error. */
  state: 'on' | 'off' | 'error' | 'starting'
  error?: string
  /** Whether its first search for the CLIs has finished, and `clis` is what it found. Absent from an app built before it. */
  probed?: boolean
  clis: { name: string; version: string | null; outdated: boolean; broken?: boolean }[]
  run: { id: string; title: string } | null
  /** Finishing its run before a new main folder, taking no new work meanwhile — at most ten minutes. */
  waiting?: boolean
}
/** An agent's folders on this Mac, by their names: where they are stays in the app. */
export type MacFolders = { main: string; more: string[] }
/** Whether an agent here runs commands without asking: `app` the app's own switch, `file` the settings file's `trusted_agents`. */
export type MacTrust = { trusted: boolean; app: boolean; file: boolean }
/** Whether an agent's runs here send their full steps: `file` when the settings file's `send_output` does, for every agent. */
export type MacFullSteps = { on: boolean; file: boolean }
/** What a folder or trust call came to. `full` at ten more folders; `unreachable` when Tuff could not be asked whose the token is. */
export type MacAnswer = { ok: true } | { ok: false; reason: 'cancelled' | 'invalid' | 'busy' | 'full' | 'unreachable' }
export type MacSignIn = { ok: true; session: unknown } | { ok: false; reason: 'totp_required' | 'cancelled' | 'failed' | 'busy' }
/** `oidc` is a server's own provider: an app from before it answers `failed`. */
export type MacProvider = 'google' | 'apple' | 'github' | 'oidc'

type Bridge = {
  version: string
  /** `darwin`, `linux` or `win32`. Absent in an app built before it, which was a Mac's. */
  platform?: string
  runners: {
    /** False where the app runs no agents: Windows' beta. Absent in an app built before it, which runs them. */
    canRun?: boolean
    list(): Promise<RunnerHere[]>
    /** `busy` while another add is on the Mac's screen; `invalid` for a token the server says is not this agent's runner's. */
    add(a: {
      agentId: string
      name: string
      token: string
    }): Promise<{ ok: true } | { ok: false; reason: 'cancelled' | 'invalid' | 'busy' }>
    /** Asks in the Mac's own dialog first. */
    remove(agentId: string): Promise<void>
    onChange(cb: () => void): () => void
    /* An agent's folders and whether it asks before running commands.
       Absent in an app built before them.
       No call takes a path: the app draws the Mac's folder picker. */
    folders?: (agentId: string) => Promise<MacFolders | null>
    /** The Mac's picker for a new main folder; the runner starts again in it once its run is finished. */
    setMain?: (agentId: string) => Promise<MacAnswer>
    /** The Mac's picker for one more folder, up to ten. */
    addFolder?: (agentId: string) => Promise<MacAnswer>
    removeFolder?: (agentId: string, index: number) => Promise<MacAnswer>
    trusted?: (agentId: string) => Promise<MacTrust | null>
    /** Turning it on is the Mac's own warning dialog's to decide; the page only asks. */
    setTrusted?: (agentId: string, on: boolean) => Promise<MacAnswer>
    /* Whether its runs send command output and whole thoughts. Absent in an app built before it. */
    fullSteps?: (agentId: string) => Promise<MacFullSteps | null>
    /** Turning it on is the Mac's own dialog's to decide; the page only asks. */
    setFullSteps?: (agentId: string, on: boolean) => Promise<MacAnswer>
    /**
     * A new main folder or *Run commands without asking* changed while a
     * run goes is taken after the run.
     * Absent in an app built before it, which
     * started the runner again.
     */
    afterRuns?: boolean
  }
  /** The page's device id goes with it, so the session the app trades is this Mac's device; and its
      own secret beside the id (`docs/specs/new-sign-in.md`), which an app built before it ignores. */
  signIn(provider: MacProvider, device?: string, key?: string): Promise<MacSignIn>
  signInCode(code: string): Promise<MacSignIn>
  /** The code of the sign-in waiting in the browser, which the browser's page shows too. Absent in an app built before it. */
  signInPending?: () => Promise<{ code: string } | null>
  /** Called when it is there: an app built before it has none, and the page stops waiting all the same. */
  cancelSignIn?: () => void
  /** The Mac's notification settings at Tuff's; an app from before it has none. */
  openNotificationSettings?: () => void
  notify(n: { title: string; body: string; path: string; tag?: string }): void
  badge(count: number): void
  /** The window's frame on the Mac's material or solid — the switch in Account. Absent in an app built before it. */
  glass?: (on: boolean) => void
  onOpen(cb: (path: string) => void): () => void
  onNewTask(cb: () => void): () => void
  /** The strip's sidebar button (`typed` false) and ⌃⌘S (`typed` true, answered without travel). Absent in an app built before tabs. */
  onToggleSidebar?: (cb: (typed: boolean) => void) => () => void
}

/** The bridge, or null in a browser. Read each time: a test puts it in before the page loads. */
export function mac(): Bridge | null {
  if (typeof window === 'undefined') return null
  const b = (window as Window & { tuffDesktop?: Bridge }).tuffDesktop
  return b && typeof b === 'object' && typeof b.signIn === 'function' ? b : null
}

export const inMac = (): boolean => mac() !== null

/**
 * A path the app may be sent to: one of this site's, never another's. What
 * the app hands the page from a notification or a `tuff://open/` link is
 * a path already; this is the page holding its side of that.
 */
export function pathOnly(path: string): string | null {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null
  try {
    const at = new URL(path, location.origin)
    return at.origin === location.origin ? at.pathname + at.search + at.hash : null
  } catch {
    return null
  }
}

/* What the runners here were last, so the agent's page draws them at once
   on a second visit rather than a moment after it — "Nothing jerks". */
let lastRunners: RunnerHere[] | null = null
export const runnersKnown = (): RunnerHere[] | null => lastRunners
export async function readRunners(): Promise<RunnerHere[]> {
  const b = mac()
  if (!b) return []
  lastRunners = await b.runners.list().catch(() => lastRunners ?? [])
  return lastRunners
}

/** The number on the Dock icon, beside the Badging API's. */
export function macBadge(count: number): void {
  try {
    mac()?.badge(Math.max(0, Math.floor(count)))
  } catch {
    /* An app from before the call: nothing to set. */
  }
}

/** Whether a word on `/ws/me` is the worker's `push`, whole. */
function aPush(p: Record<string, unknown> | undefined): DesktopPush | null {
  if (!p || typeof p.title !== 'string' || typeof p.url !== 'string' || typeof p.workspace_id !== 'string') return null
  return {
    workspace_id: p.workspace_id,
    title: p.title,
    body: typeof p.body === 'string' ? p.body : '',
    url: p.url,
    tag: typeof p.tag === 'string' ? p.tag : null,
    reason: typeof p.reason === 'string' ? p.reason : null,
    unread: typeof p.unread === 'number' ? p.unread : null,
  }
}

/**
 * What the app is to the page once the page is the app — `desktop.md`:
 *
 * - a notification pressed, or a `tuff://open/` link, goes to its address;
 * - ⌃⌥Space opens the composer the web's own `c` opens;
 * - the strip's sidebar button and ⌃⌘S press the side column's own toggle;
 * - this Mac is a device, so the worker says on the socket what it would
 *   have pushed, and that is drawn through the system. The worker decided
 *   it — quiet hours, grouping, what was read — and the page adds only
 *   that nothing is drawn for the screen in front of the person.
 *
 * Once, at the app's start. Answers how to undo it.
 */
export function startMac(app: { open(path: string): void; newTask(): void; toggleSidebar(typed: boolean): void }): () => void {
  const b = mac()
  if (!b) return () => {}
  const offs: (() => void)[] = []
  const hold = (off: unknown) => {
    if (typeof off === 'function') offs.push(off as () => void)
  }
  hold(
    b.onOpen((path) => {
      const to = pathOnly(path)
      if (to) app.open(to)
    }),
  )
  hold(b.onNewTask(() => app.newTask()))
  if (typeof b.onToggleSidebar === 'function') hold(b.onToggleSidebar((typed) => app.toggleSidebar(typed === true)))
  /* The window follows what this Mac's page keeps, on every start. */
  b.glass?.(macGlass())
  hold(
    onHeard((kind, payload) => {
      if (kind !== 'push') return
      const told = aPush(payload)
      if (!told) return
      const to = pathOnly(told.url) ?? '/'
      if (document.hasFocus() && to === location.pathname + location.search) return
      b.notify({ title: told.title, body: told.body, path: to, ...(told.tag ? { tag: told.tag } : {}) })
    }),
  )
  /* A device of this Mac's, so the worker has somebody to say it to. Again
     on every start, which is the same row. */
  void api('/push', {
    method: 'POST',
    body: JSON.stringify({
      desktop: true,
      said: `Tuff for ${{ linux: 'Linux', win32: 'Windows' }[b.platform ?? ''] ?? 'Mac'} ${b.version}`.slice(0, 200),
    }),
  }).catch(() => {})
  void readRunners()
  return () => {
    for (const off of offs) off()
  }
}

/** Whether this Mac shows its window frame see-through. Off until turned on. */
export function macGlass(): boolean {
  try {
    return localStorage.getItem('mac-glass') === 'on'
  } catch {
    return false
  }
}
/** Turned on or off from Account, at once, and kept on the device. */
export function setMacGlass(on: boolean): void {
  try {
    if (on) localStorage.setItem('mac-glass', 'on')
    else localStorage.removeItem('mac-glass')
  } catch {
    /* Kept for this visit only. */
  }
  document.documentElement.toggleAttribute('data-mac-glass', on)
  mac()?.glass?.(on)
}
