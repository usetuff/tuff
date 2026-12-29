import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { CommentOnObject } from '@tracker/shared-schema'
import { commentOfHash } from '../data/commentLinks.js'
import type { Pointed } from '../data/commentPages.js'
import { placeLeft, sayPlace, useAnchorFollowed } from '../data/route.js'
import { UNDER_TOP } from './editor/blockLink.jsx'
import { markFound } from './found.js'

/*
 * Arriving at a comment an address points at:
 * a task, a document or an announcement opened at one of the things said
 * about it, with whatever was over it opened, and marked for a moment.
 */

/** The comment arrived at, and which arrival it was: the thread and the long comment it is in are drawn open for it. */
export type Arrived = {
  id: string
  n: number
  /** In its thread's card beside the words it is on, not in the list under the document. */
  beside: boolean
}

type Screen = {
  /** What the screen's reads keep — `readBackTo`. */
  pointed: RefObject<Pointed>
  /** The task, the document or the announcement on the screen. */
  of: string
  /** The box that scrolls it. */
  scroller: RefObject<HTMLElement | null>
  /** What was said, as the screen draws it. */
  comments: readonly CommentOnObject[]
  /** Whether the screen is drawn: before that there is nothing to scroll. */
  drawn: boolean
  /** Reads the thing again. */
  load: () => Promise<unknown>
  /**
   * On a document: opens a thread beside its words and answers the words,
   * or null while they are not on the page. Asked again when what is above
   * them changes size, so the card stays under them; asked twice in one
   * place it changes nothing.
   */
  beside?: (thread: string) => HTMLElement | null
  /** Closes what `beside` opened, when the address moves on from it. */
  shut?: () => void
}

/** How long a thread's words are waited for once the thread is known: the body is drawn a moment after its frame. */
const WORDS_MS = 1000

/**
 * Lands on the comment in the address, once per arrival: a link followed, a
 * reload, Back or Forward onto it. Back off it is where the reader was when
 * they pressed the link.
 */
export function useCommentArrival(screen: Screen): Arrived | null {
  const { arrival } = useAnchorFollowed()
  const [arrived, setArrived] = useState<Arrived | null>(null)
  const now = useRef(screen)
  now.current = screen
  const landing = useRef<Landing | null>(null)
  const came = useRef<{ of: string; id: string | null; n: number } | null>(null)
  /* Where the reader was on it when a link took them away, until it is drawn. */
  const left = useRef<number | null>(null)
  const { of } = screen

  // biome-ignore lint/correctness/useExhaustiveDependencies: an arrival is the address and its count; it is read from the address itself, which another task opened in the same screen has already changed
  useLayoutEffect(() => {
    const id = commentOfHash(location.hash)
    const { pointed, shut } = now.current
    const had = came.current
    const same = had?.of === of
    came.current = { of, id, n: (had?.n ?? 0) + 1 }
    if (same) shut?.()
    else {
      left.current = null
      pointed.current.read = null
    }
    /* Kept when the address lets go of it: what was read back for it stays. */
    if (id || !same) pointed.current.want = id
    if (!id) {
      left.current = (location.hash === '' ? placeLeft(of) : null) ?? left.current
      return
    }
    left.current = null
    const it = land(id, came.current.n, now, setArrived)
    landing.current = it
    return () => {
      it.stop()
      landing.current = null
    }
  }, [arrival, of])

  /* After every drawing until it has landed: the comment, the frame and the
     thread's card each come in a drawing of their own. Before the paint, so
     the top of the page is not seen first. */
  useLayoutEffect(() => {
    landing.current?.look()
    const box = now.current.scroller.current
    if (left.current === null || !now.current.drawn || !box) return
    box.scrollTop = left.current
    left.current = null
  })

  useEffect(
    () =>
      sayPlace(() => {
        const box = now.current.scroller.current
        return box && now.current.drawn ? { of: now.current.of, top: box.scrollTop } : null
      }),
    [],
  )

  return arrived
}

type Landing = { look: () => void; stop: () => void }

function land(id: string, n: number, now: RefObject<Screen>, show: (a: Arrived) => void): Landing {
  let over = false
  let shown: Arrived | null = null
  let asked = false
  let knownAt = 0
  let noWords = false
  let next = 0
  /* Once it has landed: the comment as the page draws it now, where it
     stood under the frame's top, and the thread whose card it is in. */
  let held: (() => HTMLElement | null) | null = null
  let card: string | null = null
  let stood = 0
  let high = 0
  let watch: ResizeObserver | null = null
  let heard: HTMLElement | null = null

  const under = (el: HTMLElement) => el.getBoundingClientRect().top - (now.current.scroller.current?.getBoundingClientRect().top ?? 0)

  const stop = () => {
    over = true
    cancelAnimationFrame(next)
    watch?.disconnect()
    heard?.removeEventListener('scroll', moved)
    for (const what of ['wheel', 'touchstart', 'pointerdown'] as const) window.removeEventListener(what, hand, true)
    window.removeEventListener('keydown', key, true)
  }
  /* What the reader does wins, from the moment there is a page to do it on:
     nothing is scrolled under a hand that has begun, and nothing is put back
     after it. */
  function hand() {
    if (now.current.drawn) stop()
  }
  function key(e: KeyboardEvent) {
    if (!e.metaKey && !e.ctrlKey) hand()
  }
  /* Scrolled some other way — the bar dragged, a screen reader, ⌘↓. The page
     putting itself right after something changed size is not that: the
     observer hears it in the same frame, so it is asked again after. */
  function moved() {
    const astray = () => {
      const el = over ? null : held?.()
      return !over && (!el || Math.abs(under(el) - stood) > 2)
    }
    if (!astray()) return
    if (heard?.scrollHeight === high) return stop()
    requestAnimationFrame(() => requestAnimationFrame(() => astray() && stop()))
  }

  /** Something changed size: what was arrived at is put back where it stood, before the frame is painted. */
  const keep = () => {
    const box = heard
    if (over || !box || !held) return
    /* The card first, back under its words. */
    if (card) flushSync(() => void now.current.beside?.(card!))
    const el = held()
    if (!el?.isConnected) return stop()
    const off = under(el) - stood
    if (Math.abs(off) >= 1) {
      box.scrollTop += off
      /* As near as the page lets it be. */
      if (Math.abs(under(el) - stood) >= 1) stood = under(el)
    }
    high = box.scrollHeight
  }

  /* Not there: deleted, or never said here. The thing is open as it opens. */
  const letGo = () => {
    const { pointed } = now.current
    if (!over && pointed.current.want === id) pointed.current.want = null
    stop()
  }
  const again = () => {
    cancelAnimationFrame(next)
    next = requestAnimationFrame(look)
  }

  function look(): void {
    const { scroller, comments, drawn, pointed, load, beside } = now.current
    const box = scroller.current
    if (over || held || !drawn || !box) return
    const it = comments.find((c) => c.id === id)
    if (!it) {
      const { read } = pointed.current
      /* Drawn from memory, and the server's answer still to come. */
      if (read?.comments !== comments) return
      if (!read.earlier || read.sought === id) return letGo()
      /* Read before the link was followed: again, as far back as it is. */
      if (!asked) {
        asked = true
        load().catch(letGo)
      }
      return
    }
    knownAt ||= performance.now()
    const thread = comments.find((c) => c.id === it.parent_id) ?? it
    let words: HTMLElement | null = null
    if (beside && thread.quote && !thread.on_deleted_text && !noWords) {
      words = beside(thread.id)
      if (!words) {
        if (performance.now() - knownAt < WORDS_MS) return again()
        noWords = true
      }
    }
    /* Its thread and itself drawn open first, then measured. */
    if (shown?.beside !== Boolean(words)) {
      shown = { id, n, beside: Boolean(words) }
      show(shown)
      return again()
    }
    const find = () =>
      box.querySelector<HTMLElement>(`${words ? '[data-words-card]' : '[data-discussion]'} [data-comment-id="${CSS.escape(id)}"]`)
    const el = find()
    if (!el) return performance.now() - knownAt < 2 * WORDS_MS ? again() : letGo()

    /* The words it is on in sight over it, when both fit; otherwise itself. */
    const row = el.getBoundingClientRect()
    const both = words && row.top - words.getBoundingClientRect().top + Math.min(row.height, 160) < box.clientHeight - 2 * UNDER_TOP
    box.scrollTop += under(both ? words! : el) - UNDER_TOP
    held = find
    card = words && thread.id
    stood = under(el)
    high = box.scrollHeight
    markFound(el)

    heard = box
    box.addEventListener('scroll', moved, { passive: true })
    watch = new ResizeObserver(keep)
    watch.observe(box)
    for (const part of box.children) watch.observe(part)
    const frame = el.closest('[data-words-card]')
    if (frame) watch.observe(frame)
  }

  for (const what of ['wheel', 'touchstart', 'pointerdown'] as const) window.addEventListener(what, hand, { capture: true, passive: true })
  window.addEventListener('keydown', key, true)
  return { look, stop }
}
