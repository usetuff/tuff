import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PersonInWorkspace } from '@tracker/shared-schema'
import { TASKS as W } from '../../words/tasks.js'
import { Avatar } from '../kit.jsx'
import { drawnAt } from './arrivals.js'

/**
 * Which agent made a task that has just come in.
 * The row fades in and says so for a few seconds, then is a row
 * like the rest: who made a task stays on the task itself.
 */

/** How long it is said, of the time somebody could have read it. */
const SAID_FOR = 6000
/** Slower than a window leaves, and even at both ends: nobody pressed anything,
    so it should go without being noticed going. */
const LEAVES_IN = 900

let made: ReadonlyMap<string, string> = new Map()
const heard = new Set<() => void>()
const subscribe = (f: () => void) => {
  heard.add(f)
  return () => void heard.delete(f)
}
const set = (next: ReadonlyMap<string, string>) => {
  made = next
  for (const f of heard) f()
}

/** These came in, each made by its author; whether that is an agent is asked where it is drawn.
    One in a folded list is not said: opened later, it is not news. */
export function sayWho(rows: { id: string; author_id?: string }[]) {
  const by = rows.flatMap((r): [string, string][] => (r.author_id && drawnAt(r.id).length ? [[r.id, r.author_id]] : []))
  if (by.length) set(new Map([...made, ...by]))
}

function said(taskId: string) {
  if (!made.has(taskId)) return
  const rest = new Map(made)
  rest.delete(taskId)
  set(rest)
}

/** The agent that made this task a moment ago, or null. */
export function useCameFrom(taskId: string, people: PersonInWorkspace[]): PersonInWorkspace | null {
  const by = useSyncExternalStore(subscribe, () => made.get(taskId))
  return (by && people.find((p) => p.actor_id === by && p.agent)) || null
}

/** Its face and name, one line tall. Where the agent already says what it is doing, that is said instead. */
export function CameFrom({
  taskId,
  agent,
  short = false,
  className = '',
}: {
  taskId: string
  agent: PersonInWorkspace
  /** The name alone, where the line is a card's: "Added by" left no room for whom. */
  short?: boolean
  className?: string
}) {
  const [leaving, setLeaving] = useState(false)
  const here = useRef(false)
  useLayoutEffect(() => {
    here.current = true
    let wait = 0
    let gone = 0
    /* A window nobody is looking at says it when they come back. */
    const start = () => {
      clearTimeout(wait)
      if (document.hidden) return
      wait = window.setTimeout(() => {
        setLeaving(true)
        gone = window.setTimeout(() => said(taskId), LEAVES_IN)
      }, SAID_FOR)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      clearTimeout(wait)
      clearTimeout(gone)
      document.removeEventListener('visibilitychange', start)
      /* Once: a screen left and come back to does not say it again. */
      here.current = false
      queueMicrotask(() => !here.current && said(taskId))
    }
  }, [taskId])
  const words = W.addedBy(agent.name)
  return (
    <span
      data-came-from={agent.actor_id}
      title={words}
      className={`flex min-w-0 items-center gap-1 text-sm text-ink-3 transition-opacity motion-reduce:transition-none ${className}`}
      style={{ opacity: leaving ? 0 : 1, transitionDuration: `${LEAVES_IN}ms`, transitionTimingFunction: 'cubic-bezier(0.37, 0, 0.63, 1)' }}
    >
      <Avatar name={agent.name} id={agent.actor_id} url={agent.avatar_url} size={16} />
      <span className="truncate">{short ? agent.name : words}</span>
    </span>
  )
}
