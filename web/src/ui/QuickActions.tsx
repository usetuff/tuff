import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PersonInProject, QuickAction, QuickActions } from '@tracker/shared-schema'
import { api, newId, Refused } from '../data/api.js'
import { ahead, know, known, warm, whenRead } from '../data/ahead.js'
import { ACTS, MORE } from '../data/words.js'
import { QUICK as W } from '../words/quickActions.js'
import { WAKES } from '../words/wakes.js'
import { Icon } from './glyphs.jsx'
import { Avatar, Button, Dialog, Hairline, notALogin, Select, Switch, usePhone } from './kit.jsx'

/*
 * Quick actions.
 *
 * Asked for from a task's menu and from the palette, and drawn once by the
 * shell. A request chosen here is put in the field and nothing more: what
 * goes to the task, and who it wakes, is on the screen before the press
 * that sends it.
 */
type Asked = { taskId: string; projectId: string; handle: string | null; start: string | null }
let asked: Asked | null = null
const heard = new Set<() => void>()
const put = (next: Asked | null) => {
  asked = next
  for (const f of heard) f()
}
const listen = (f: () => void) => {
  heard.add(f)
  return () => {
    heard.delete(f)
  }
}

export const quickPath = (projectId: string) => `/projects/${projectId}/quick-actions`
const membersPath = (projectId: string) => `/projects/${projectId}/members`

/** Read ahead by the menu that offers them, so the window opens whole. */
export const warmQuick = (projectId: string): void => warm([quickPath(projectId), membersPath(projectId)])

export const askQuick = (what: { taskId: string; projectId: string; handle?: string | null; start?: string | null }): void => {
  const at = { taskId: what.taskId, projectId: what.projectId, handle: what.handle ?? null, start: what.start ?? null }
  void whenRead([quickPath(at.projectId), membersPath(at.projectId)]).then(() => put(at))
}

export function QuickActionsHost({ onSent }: { onSent: () => void }) {
  const at = useSyncExternalStore(listen, () => asked)
  return at ? <QuickActionsWindow key={at.taskId} {...at} onSent={onSent} onClose={() => put(null)} /> : null
}

/** What goes: the agent named first, then the words, a paragraph a line. */
export function commentOf(text: string, agent: { actor_id: string; name: string } | null) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  return {
    type: 'doc',
    content: lines.map((line, i) => ({
      type: 'paragraph',
      content: [
        ...(i === 0 && agent ? [{ type: 'mention', attrs: { id: agent.actor_id, label: agent.name } }] : []),
        { type: 'text', text: i === 0 && agent ? ` ${line}` : line },
      ],
    })),
  }
}

type Draft = { id: string; was: 'mine' | 'project' | null; name: string; text: string; agent: string; shared: boolean }
const NOTHING: QuickActions = { mine: [], project: [], may_share: false }
const field = 'w-full bg-transparent text-base text-ink outline-none placeholder:text-[var(--ink-3)]'

function QuickActionsWindow({ taskId, projectId, handle, start, onSent, onClose }: Asked & { onSent: () => void; onClose: () => void }) {
  const phone = usePhone()
  const [all, setAll] = useState(() => known<QuickActions>(quickPath(projectId)) ?? NOTHING)
  const [members, setMembers] = useState(() => known<{ members: PersonInProject[] }>(membersPath(projectId))?.members ?? [])
  const begun = [...all.mine, ...all.project].find((a) => a.id === start) ?? null
  const [chosen, setChosen] = useState<string | null>(begun?.id ?? null)
  const [text, setText] = useState(begun?.text ?? '')
  const [agent, setAgent] = useState(begun?.agent_id ?? '')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState<'no' | 'yes' | 'sent'>('no')
  const [trouble, setTrouble] = useState<string | null>(null)
  const words = useRef<HTMLTextAreaElement>(null)

  const reread = () =>
    ahead<QuickActions>(quickPath(projectId), true)
      .then(setAll)
      .catch(() => {})
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once as the window opens
  useEffect(() => {
    void reread()
    void ahead<{ members: PersonInProject[] }>(membersPath(projectId), true)
      .then((r) => setMembers(r.members))
      .catch(() => {})
  }, [])

  const agents = members.filter((m) => m.agent)
  const agentOf = (id: string | null | undefined) => agents.find((a) => a.actor_id === id) ?? null
  const to = agentOf(agent)
  const told = to && to.may_give_work !== false

  const choose = (a: QuickAction) => {
    setChosen(a.id)
    setText(a.text)
    setAgent(a.agent_id ?? '')
    setTrouble(null)
    if (!phone) words.current?.focus()
  }

  const send = async () => {
    if (!text.trim() || busy !== 'no') return
    setBusy('yes')
    setTrouble(null)
    try {
      await api(`/tasks/${taskId}/comments`, { method: 'POST', body: JSON.stringify({ body: commentOf(text, to) }) })
      setBusy('sent')
      onSent()
      setTimeout(onClose, 700)
    } catch {
      setBusy('no')
      setTrouble(W.failed)
    }
  }

  const failed = (e: unknown) =>
    setTrouble(
      e instanceof Refused && (e.said as { error?: { code?: string } } | undefined)?.error?.code === 'too_many' ? W.tooMany : W.failed,
    )

  const save = async () => {
    if (!draft || !draft.name.trim() || !draft.text.trim() || busy !== 'no') return
    setBusy('yes')
    setTrouble(null)
    const kept: QuickAction = {
      id: draft.id,
      name: draft.name.trim(),
      text: draft.text.trim(),
      agent_id: agentOf(draft.agent)?.actor_id ?? null,
    }
    const place = draft.shared ? 'project' : 'mine'
    try {
      await api(`${quickPath(projectId)}/${draft.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: kept.name, text: kept.text, agent_id: kept.agent_id, shared: draft.shared }),
      })
      /* Carried to the other list: in its new place before it leaves the old. */
      if (draft.was && draft.was !== place)
        await api(`${quickPath(projectId)}/${draft.id}${draft.was === 'project' ? '?shared=true' : ''}`, { method: 'DELETE' })
      const put = (l: QuickAction[], here: boolean) =>
        !here
          ? l.filter((a) => a.id !== kept.id)
          : l.some((a) => a.id === kept.id)
            ? l.map((a) => (a.id === kept.id ? kept : a))
            : [...l, kept]
      setAll(know(quickPath(projectId), { ...all, mine: put(all.mine, place === 'mine'), project: put(all.project, place === 'project') }))
      setDraft(null)
      choose(kept)
    } catch (e) {
      failed(e)
    }
    setBusy('no')
  }

  const remove = async () => {
    if (!draft?.was || busy !== 'no') return
    setBusy('yes')
    try {
      await api(`${quickPath(projectId)}/${draft.id}${draft.was === 'project' ? '?shared=true' : ''}`, { method: 'DELETE' })
      const less = (l: QuickAction[]) => l.filter((a) => a.id !== draft.id)
      setAll(know(quickPath(projectId), { ...all, [draft.was]: less(all[draft.was]) }))
      if (chosen === draft.id) setChosen(null)
      setDraft(null)
    } catch (e) {
      failed(e)
    }
    setBusy('no')
  }

  const row = (a: QuickAction, was: 'mine' | 'project') => {
    const on = a.id === chosen
    const who = agentOf(a.agent_id)
    return (
      <div
        key={a.id}
        className={`flex shrink-0 items-center rounded-[var(--r-row)] ${on ? 'bg-accent-soft' : 'mouse:hover:bg-[var(--hover)]'}`}
      >
        <button
          type="button"
          role="radio"
          aria-checked={on}
          data-quick={a.id}
          onClick={() => choose(a)}
          className={`flex min-w-px flex-1 items-center gap-3 px-2 text-left ${phone ? 'h-11' : 'h-9'}`}
        >
          {who ? (
            <Avatar name={who.name} id={who.actor_id} url={who.avatar_url} size={20} />
          ) : (
            <Icon name="bubble" size={20} className="shrink-0 text-ink-3" />
          )}
          <span className="min-w-px flex-1 truncate text-base text-ink">{a.name}</span>
          {who && <span className="max-w-[40%] shrink-0 truncate text-sm text-ink-3">{who.name}</span>}
        </button>
        {(was === 'mine' || all.may_share) && (
          <button
            type="button"
            data-control
            data-quick-edit={a.id}
            aria-label={W.edit(a.name)}
            onClick={() => {
              setTrouble(null)
              setDraft({ id: a.id, was, name: a.name, text: a.text, agent: a.agent_id ?? '', shared: was === 'project' })
            }}
            className={`flex shrink-0 items-center justify-center text-ink-3 ${phone ? 'size-11' : 'size-8'}`}
            style={{ borderRadius: 'var(--r-row)' }}
          >
            <Icon name="ellipsis" size={16} />
          </button>
        )}
      </div>
    )
  }
  const group = (name: string, l: QuickAction[], was: 'mine' | 'project') =>
    l.length > 0 && (
      <>
        <div className="px-2 pt-2 pb-1 text-sm text-ink-3">{name}</div>
        {l.map((a) => row(a, was))}
      </>
    )
  const pickAgent = (value: string, onPick: (v: string) => void, testId: string) => (
    <div className="flex h-12 shrink-0 items-center gap-3 px-4">
      <span className="min-w-px flex-1 text-base text-ink">{W.agent}</span>
      <Select
        value={agentOf(value) ? value : ''}
        onPick={onPick}
        label={W.agent}
        testId={testId}
        options={[
          { id: '', label: W.noAgent },
          ...agents.map((a) => ({ id: a.actor_id, label: a.name, disabled: a.may_give_work === false })),
        ]}
      />
    </div>
  )
  const quiet = 'h-8 shrink-0 px-3 text-base font-medium'
  const ready = draft ? Boolean(draft.name.trim() && draft.text.trim()) : Boolean(text.trim())
  /* Said before it is sent, as under a comment's own field. */
  const says = agent && members.length > 0 && !to ? W.agentGone : told ? WAKES.wakes([to.name]) : to ? WAKES.untold([to.name]) : null

  return (
    <Dialog
      title={handle ? W.on(handle) : W.quickActions}
      testId="quick-actions"
      onClose={onClose}
      held={busy === 'yes'}
      footer={
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          {draft?.was && (
            <button type="button" data-testid="quick-delete" onClick={() => void remove()} className={`${quiet} -ml-3 text-danger`}>
              {ACTS.delete}
            </button>
          )}
          <span role="status" className={`min-w-px flex-1 truncate text-sm ${trouble ? 'text-danger' : 'text-ink-3'}`}>
            {trouble ?? (draft ? null : says)}
          </span>
          <button
            type="button"
            onClick={() => {
              setTrouble(null)
              if (draft) setDraft(null)
              else onClose()
            }}
            className={`${quiet} text-ink-2`}
          >
            {MORE.cancel}
          </button>
          <Button
            tone="primary"
            data-testid={draft ? 'quick-save' : 'quick-send'}
            disabled={!ready || busy !== 'no'}
            style={{ height: 32, background: 'var(--accent)', color: 'var(--on-accent)', opacity: ready ? 1 : 0.4 }}
            onClick={() => void (draft ? save() : send())}
          >
            {draft ? MORE.save : busy === 'sent' ? W.sent : W.send}
          </Button>
        </div>
      }
    >
      {/* One height, choosing or writing one: the window never grows under the hand. */}
      <div
        className="flex h-[360px] flex-col"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            void (draft ? save() : send())
          }
        }}
      >
        {draft ? (
          <>
            <input
              {...notALogin}
              autoFocus={!phone}
              data-testid="quick-name"
              maxLength={60}
              aria-label={W.name}
              placeholder={W.name}
              className={`${field} h-12 shrink-0 px-4`}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <Hairline inset={16} />
            <textarea
              data-testid="quick-text"
              maxLength={2000}
              aria-label={W.text}
              placeholder={W.text}
              className={`${field} min-h-0 flex-1 resize-none px-4 py-3 leading-5`}
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            />
            <Hairline inset={16} />
            {pickAgent(draft.agent, (v) => setDraft({ ...draft, agent: v }), 'quick-draft-agent')}
            {all.may_share && (
              <>
                <Hairline inset={16} />
                <div className="flex h-12 shrink-0 items-center gap-3 px-4">
                  <span className="min-w-px flex-1 text-base text-ink">{W.shared}</span>
                  <Switch on={draft.shared} onChange={(on) => setDraft({ ...draft, shared: on })} testId="quick-shared" said={W.shared} />
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div role="radiogroup" aria-label={W.quickActions} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
              {group(W.mine, all.mine, 'mine')}
              {group(W.projects, all.project, 'project')}
              {all.mine.length + all.project.length === 0 && <p className="px-2 py-3 text-base leading-5 text-ink-2">{W.none}</p>}
              <button
                type="button"
                data-row
                data-testid="quick-new"
                onClick={() => {
                  setTrouble(null)
                  setDraft({ id: newId(), was: null, name: '', text: chosen ? '' : text, agent: chosen ? '' : agent, shared: false })
                }}
                className={`flex w-full shrink-0 items-center gap-3 px-2 text-left text-base text-ink-2 ${phone ? 'h-11' : 'h-9'}`}
                style={{ borderRadius: 'var(--r-row)' }}
              >
                <Icon name="plusThin" size={20} className="shrink-0" />
                {W.add}
              </button>
            </div>
            <Hairline inset={16} />
            <textarea
              ref={words}
              data-testid="quick-say"
              maxLength={2000}
              aria-label={W.text}
              placeholder={W.text}
              className={`${field} h-24 shrink-0 resize-none px-4 py-3 leading-5`}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Hairline inset={16} />
            {pickAgent(agent, setAgent, 'quick-agent')}
          </>
        )}
      </div>
    </Dialog>
  )
}
