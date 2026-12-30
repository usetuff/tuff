import type { Forwarded } from '@tracker/shared-schema'
import { format, goTo, type Route } from '../../data/route.js'
import { plain } from '../../data/doc.js'
import { CHAT as W } from '../../words/chat.js'
import { FORWARD } from '../../words/forward.js'
import { CodeTools } from '../code.jsx'
import { Doc, LinkHostsContext } from '../Doc.jsx'
import { Icon } from '../glyphs.jsx'
import { Avatar } from '../kit.jsx'
import { roomName } from '../Sidebar.jsx'
import { clock, dayLabel, type Message } from './lines.jsx'

/*
 * What a message forwards, under its sender's own words.
 * Who said it, when, the words and the files, and
 * the way to where it was said for a reader the server told where that is.
 * For anybody else there is no line about it at all: "somewhere you can't
 * see" is already something said about a room they were not to hear of.
 */

/** The words of a message as text: its own, or what it forwards when it adds none. */
export const saidIn = (m: Pick<Message, 'body' | 'forwarded'>): unknown =>
  m.forwarded && !plain(m.body).trim() ? m.forwarded.body : m.body

/** Whether the sender wrote or put anything of their own above it. */
export const hasNote = (m: Pick<Message, 'body'>): boolean => ((m.body as { content?: unknown[] } | null)?.content ?? []).length > 0

const roomOf = (from: NonNullable<Forwarded['from']>) =>
  roomName({ channel: from.channel, project_id: null, project_slug: from.project_slug, name: from.name, others: null })

export function ForwardedBlock({
  f,
  still = false,
}: {
  f: Forwarded /** In the window: what will go, with nothing to press. */
  still?: boolean
}) {
  const from = f.from
  const to: Route | null = from
    ? { view: 'chat', roomId: from.conversation_id, messageId: from.message_id, ...(from.parent_id ? { threadId: from.parent_id } : {}) }
    : null
  return (
    <div data-forwarded className="flex max-w-full min-w-0 flex-col gap-1 border-l-4 border-line-strong pl-3">
      <span className="flex min-w-0 items-center gap-2 text-sm text-ink-3">
        {!still && (
          <>
            <Icon name="forward" size={16} />
            <span className="shrink-0">{FORWARD.forwarded}</span>
          </>
        )}
        <Avatar
          name={f.author_name ?? W.someone}
          {...(f.author_id ? { id: f.author_id } : {})}
          url={f.author_avatar_url ?? null}
          size={16}
        />
        <span data-forwarded-author className="min-w-0 truncate font-medium text-ink">
          {f.author_name ?? W.someone}
        </span>
        <span className="shrink-0 whitespace-nowrap tabular-nums">
          {dayLabel(f.at)}, {clock(f.at)}
        </span>
      </span>
      {/* Said by somebody who is not here — a webhook, a room brought across —
          each link says where it really goes, as it did where it was said. */}
      <LinkHostsContext.Provider value={!f.author_id}>
        <CodeTools.Provider value={false}>
          <Doc body={f.body} className="whitespace-pre-wrap [color:var(--ink-2)]" />
        </CodeTools.Provider>
      </LinkHostsContext.Provider>
      {to && from && !still && (
        <a
          data-forwarded-from
          href={format(to)}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            goTo(to)
          }}
          className="max-w-full self-start truncate text-sm text-accent mouse:hover:underline"
        >
          {from.channel ? FORWARD.from(`#${roomOf(from)}`) : FORWARD.fromDirect}
        </a>
      )}
    </div>
  )
}
