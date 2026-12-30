import { type FormEvent, useEffect, useState } from 'react'
import type { MessageInRoom, PersonInWorkspace } from '@tracker/shared-schema'
import { api } from '../../data/api.js'
import { recall } from '../../data/memory.js'
import { goTo } from '../../data/route.js'
import { inList, MORE } from '../../data/words.js'
import { GROUPS as W } from '../../words/groups.js'
import { PeoplePicker, useCandidates, warmCandidates } from '../Channels.jsx'
import { Icon } from '../glyphs.jsx'
import { Avatar, Hairline, Popover, notALogin } from '../kit.jsx'
import { LeaveChannelDialog } from '../Leaving.jsx'
import { roomName, type Room } from '../Sidebar.jsx'

/**
 * A direct conversation's gear.
 *
 * In a group: its name, somebody added, an agent taken out, and leaving. In a
 * conversation of two only somebody added, which starts a group of its own:
 * what two people said to each other stays between them.
 */
export function GroupSettings({
  room,
  members,
  onChanged,
  onLeft,
}: {
  room: Room
  members: PersonInWorkspace[]
  onChanged: () => Promise<void> | void
  onLeft: () => Promise<void> | void
}) {
  const [quitting, setQuitting] = useState(false)
  /* The people to choose from, read once ahead of the press, so the panel
     opens with its list in it. */
  useEffect(() => {
    if (!recall('candidates:/people')) void warmCandidates(null).catch(() => {})
  }, [])
  const group = Boolean(room.group)
  const called = roomName(room)
  const gear = (
    <span data-control className="flex size-9 items-center justify-center rounded-full text-ink-2" style={{ background: 'var(--track)' }}>
      <Icon name={group ? 'gear' : 'plus'} size={16} />
    </span>
  )
  /* Until the room has said who is in it, a gear with nothing behind it: the
     panel lists who is not, and would lose rows as they came. */
  if (!members.length) return gear
  return (
    <span onPointerEnter={() => void warmCandidates(null).catch(() => {})}>
      {quitting && (
        <LeaveChannelDialog
          room={{ id: room.id, name: called, chosen: true }}
          said={{ title: W.leaveAsk, body: W.leaveSaid }}
          onClose={() => setQuitting(false)}
          onLeft={() => {
            setQuitting(false)
            void onLeft()
          }}
        />
      )}
      <Popover
        shape="bare"
        width={328}
        align="right"
        testId="group-settings"
        said={group ? W.settingsFor(called) : W.addPeople}
        label={gear}
      >
        {(close) => (
          <GroupBody
            room={room}
            members={members}
            close={close}
            onChanged={onChanged}
            onLeave={() => {
              close()
              setQuitting(true)
            }}
          />
        )}
      </Popover>
    </span>
  )
}

function GroupBody({
  room,
  members,
  close,
  onChanged,
  onLeave,
}: {
  room: Room
  members: PersonInWorkspace[]
  close: () => void
  onChanged: () => Promise<void> | void
  onLeave: () => void
}) {
  const group = Boolean(room.group)
  /* As it was when this opened: somebody else's new name since is not undone
     by adding a person. */
  const [was] = useState(room.name ?? null)
  const [name, setName] = useState(was ?? '')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  /* As they were when it opened: whoever is added meanwhile does not move the
     rows under the pointer. */
  const [inside] = useState(() => new Set(members.map((m) => m.actor_id)))
  const people = useCandidates(null, true).filter((p) => !inside.has(p.actor_id))
  /* The room's people say whom an agent takes work from, and nothing else marks one. */
  const agents = members.filter((m) => m.agent || m.takes_work_from)
  const named = name.replace(/\s+/g, ' ').trim() || null
  const renamed = group && named !== was

  const doing = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await work()
      close()
      await onChanged()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!picked.size && !renamed) return
    void doing(async () => {
      if (!group) {
        const r = await api<{ id: string }>('/conversations/direct', {
          method: 'POST',
          body: JSON.stringify({ actor_ids: [...inside, ...picked] }),
        })
        await onChanged()
        goTo({ view: 'chat', roomId: r.id })
        return
      }
      if (renamed) await api(`/conversations/${room.id}`, { method: 'PATCH', body: JSON.stringify({ name: named }) })
      if (picked.size) {
        await api(`/conversations/${room.id}/people`, { method: 'POST', body: JSON.stringify({ actor_ids: [...picked] }) })
      }
    })
  }

  return (
    <form data-group-settings className="flex flex-col" onSubmit={save}>
      {group && (
        <>
          <input
            {...notALogin}
            data-testid="group-name"
            aria-label={W.name}
            maxLength={80}
            className="mx-4 mt-4 mb-3 min-w-px bg-transparent text-base outline-none text-ink placeholder:text-[var(--ink-3)]"
            placeholder={W.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Hairline inset={16} />
        </>
      )}
      {group &&
        agents.map((a) => (
          <div key={a.actor_id} data-group-agent={a.name} className="flex h-12 shrink-0 items-center gap-3 px-4">
            <Avatar name={a.name} id={a.actor_id} url={a.avatar_url} size={24} />
            <span className="min-w-px flex-1 truncate text-base text-ink">{a.name}</span>
            <button
              type="button"
              data-testid="group-agent-out"
              aria-label={W.removeAgent(a.name)}
              disabled={busy}
              onClick={() => void doing(() => api(`/conversations/${room.id}/people/${a.actor_id}`, { method: 'DELETE' }))}
              className="shrink-0 text-sm font-medium text-danger"
            >
              {W.remove}
            </button>
          </div>
        ))}
      {group && agents.length > 0 && <Hairline inset={16} />}
      {people.length > 0 && (
        <>
          <PeoplePicker people={people} picked={picked} onPick={setPicked} everyone={W.everyone} noneIs={W.addPeople} />
          <p className="m-0 px-4 pt-1 pb-3 text-sm text-ink-3">{group ? W.readsAll : W.startsNew}</p>
          <Hairline inset={16} />
        </>
      )}
      <div className="flex items-center gap-2 px-4 py-3">
        {room.can?.includes('leave') && (
          <button type="button" data-testid="group-leave" className="h-8 text-base font-medium text-danger" onClick={onLeave}>
            {W.leave}
          </button>
        )}
        <span role="alert" className="min-w-px flex-1 truncate text-sm text-danger">
          {failed ? W.failed : null}
        </span>
        <button
          data-testid="group-save"
          disabled={busy || (!picked.size && !renamed)}
          className="flex h-8 shrink-0 items-center rounded-full bg-accent px-4 text-base font-medium text-[var(--on-accent)] disabled:opacity-40"
        >
          {!group ? W.start : MORE.save}
        </button>
      </div>
    </form>
  )
}

/** What somebody did to the group, on a line of its own in the middle: it is not something they said. */
export function GroupNotice({ m, meId }: { m: MessageInRoom; meId?: string | undefined }) {
  const n = m.notice!
  const mine = m.author_id === meId
  const who = m.author_name
  const names = inList(n.people.map((p) => (p.id === meId ? W.youThem : p.name)))
  const said =
    n.kind === 'added'
      ? mine
        ? W.youAdded(names)
        : W.added(who, names)
      : n.kind === 'removed'
        ? mine
          ? W.youRemoved(names)
          : W.removed(who, names)
        : n.kind === 'left'
          ? mine
            ? W.youLeft
            : W.left(who)
          : n.name
            ? mine
              ? W.youNamed(n.name)
              : W.named(who, n.name)
            : mine
              ? W.youUnnamed
              : W.unnamed(who)
  return (
    <p data-group-notice={n.kind} data-message-id={m.id} className="m-0 px-4 py-2 text-center text-sm text-ink-3 [overflow-wrap:anywhere]">
      {said}
    </p>
  )
}
