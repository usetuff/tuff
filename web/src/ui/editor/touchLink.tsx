import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Editor as Tip } from '@tiptap/react'
import { followHere } from '../../data/route.js'
import { EDITOR as W } from '../../words/editor.js'
import { Icon } from '../glyphs.jsx'

/**
 * A link in a body under a finger — `docs/specs/rich-text.md`, "A link is
 * followed with ⌘, or with a finger".
 *
 * A mouse has ⌘ to say whether a press follows a link or puts the caret in
 * it; a finger has nothing to hold. So the body says: while nobody is
 * writing in it a tap on a link opens it, and while it has the caret a tap
 * moves the caret as it does anywhere, and *Open link* comes up beside it.
 */

/** An address followed: here when it is this product's own to open here, otherwise in a new tab. */
export function followLink(href: string, held = false) {
  if (!held && followHere(href)) return
  window.open(href, '_blank', 'noopener,noreferrer')
}

/** The addresses a finger may open. Anything else is words, as a link the editor refused already is. */
const OPENS = /^(https?|mailto|tel):/i

/* The body's own link under a finger: not a chip's, which follows itself, nor one inside a picture's or a file's controls. */
function linkUnder(target: EventTarget | null, body: HTMLElement): HTMLAnchorElement | null {
  const a = (target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!a?.getAttribute('href') || !OPENS.test(a.href)) return null
  const shut = a.closest('[contenteditable="false"]')
  return shut && shut !== body ? null : a
}

/* How far a finger may stray, and how long it may rest, and still have tapped. Past either it is scrolling or choosing words. */
const STRAY = 10
const REST = 400

/** The link a finger put the caret in, and which of its lines the finger was on. */
export type Tapped = { el: HTMLAnchorElement; line: number }

/**
 * What a body listens to a finger with, for `handleDOMEvents`.
 *
 * On `touchend`, whose default stopped is the whole of the press the
 * browser would make of it: no focus, so no keyboard comes up under a page
 * that is on its way out, and no caret. Every other touch is left alone —
 * a scroll, a long press, a second finger — with the browser's own answer
 * to it.
 */
export function fingerOn(caretIn: (t: Tapped) => void) {
  let from: { x: number; y: number; at: number; el: HTMLAnchorElement; writing: boolean } | null = null
  let scrolled = Number.NEGATIVE_INFINITY
  type View = Tip['view']
  return {
    /* A page still gliding: the finger that stops it is not on a link, whatever is under it. */
    scrolled: () => {
      scrolled = performance.now()
      from = null
    },
    events: {
      touchstart: (view: View, e: TouchEvent) => {
        from = null
        const el = e.touches.length === 1 ? linkUnder(e.target, view.dom) : null
        const at = performance.now()
        if (!el || at - scrolled < 120) return false
        const t = e.touches[0]!
        from = { x: t.clientX, y: t.clientY, at, el, writing: view.editable && view.hasFocus() }
        return false
      },
      touchmove: (_view: View, e: TouchEvent) => {
        const t = e.touches[0]
        if (from && (!t || Math.hypot(t.clientX - from.x, t.clientY - from.y) > STRAY)) from = null
        return false
      },
      touchcancel: () => {
        from = null
        return false
      },
      touchend: (view: View, e: TouchEvent) => {
        const was = from
        from = null
        /* A touch the browser already took for a scroll cannot be stopped, and is not a tap. */
        if (!was || !e.cancelable || e.defaultPrevented || performance.now() - was.at > REST) return false
        if (was.writing) {
          const lines = Array.from(was.el.getClientRects())
          const line = lines.findIndex((r) => was.y >= r.top && was.y <= r.bottom)
          caretIn({ el: was.el, line: Math.max(0, line) })
          return false
        }
        /* Words chosen in it by a long press: the tap lets them go. */
        const chosen = window.getSelection()
        if (chosen && !chosen.isCollapsed && view.dom.contains(chosen.anchorNode)) return false
        e.preventDefault()
        followLink(was.el.href)
        return true
      },
    },
  }
}

/* Whether the caret is still in the link it was put in. */
function caretStays(editor: Tip, el: HTMLAnchorElement): boolean {
  if (editor.isDestroyed || !el.isConnected || !editor.state.selection.empty) return false
  const at = editor.state.selection.from
  const start = editor.view.posAtDOM(el, 0)
  return at >= start && at <= start + (el.textContent?.length ?? 0)
}

/** As tall as a finger needs. */
const TALL = 44

/**
 * *Open link*, beside the link the caret was put in by a finger.
 *
 * Under the line that was tapped, since the system's own menu comes up over
 * it; over the line when the dock or the keyboard is in the way. Drawn over
 * the page, so nothing moves to make room, and gone when the caret leaves
 * the link or the body.
 */
export function OpenLink({ editor, link, onGone }: { editor: Tip; link: Tapped; onGone: () => void }) {
  const box = useRef<HTMLButtonElement | null>(null)
  const [, redraw] = useState(0)

  useEffect(() => {
    const look = () => {
      if (caretStays(editor, link.el)) redraw((n) => n + 1)
      else onGone()
    }
    const again = () => redraw((n) => n + 1)
    const vv = window.visualViewport
    editor.on('selectionUpdate', look)
    editor.on('update', look)
    editor.on('blur', onGone)
    window.addEventListener('scroll', again, true)
    window.addEventListener('resize', again)
    vv?.addEventListener('resize', again)
    vv?.addEventListener('scroll', again)
    return () => {
      editor.off('selectionUpdate', look)
      editor.off('update', look)
      editor.off('blur', onGone)
      window.removeEventListener('scroll', again, true)
      window.removeEventListener('resize', again)
      vv?.removeEventListener('resize', again)
      vv?.removeEventListener('scroll', again)
    }
  }, [editor, link, onGone])

  /* Placed once its width is known, before it is painted. */
  useLayoutEffect(() => {
    const el = box.current
    const lines = link.el.getClientRects()
    const line = lines[link.line] ?? lines[0]
    if (!el || !line) return
    const vv = window.visualViewport
    const dock = document.querySelector('[data-phone-dock]')?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY
    const foot = Math.min(dock, vv ? vv.offsetTop + vv.height : window.innerHeight)
    const under = line.bottom + 8
    el.style.top = `${under + TALL + 8 <= foot ? under : Math.max(8, line.top - 8 - TALL)}px`
    el.style.left = `${Math.max(8, Math.min(line.left, window.innerWidth - 8 - el.offsetWidth))}px`
    /* The line scrolled away: nothing to stand beside. */
    el.style.visibility = line.bottom < 0 || line.top > foot ? 'hidden' : 'visible'
  })

  return createPortal(
    <button
      ref={box}
      type="button"
      data-open-link
      /* The caret stays in the words, and the keyboard up, as with every press on the dock. */
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const { href } = link.el
        /* Leaving this screen for another of ours: what was written is kept first, as leaving the body keeps it. */
        if (link.el.origin === location.origin) editor.view.dom.blur()
        followLink(href)
        onGone()
      }}
      className="fixed z-[60] flex h-11 items-center gap-2 whitespace-nowrap bg-float px-3 text-base font-medium text-ink"
      style={{ boxShadow: 'var(--float-shadow)', borderRadius: 'var(--r-row)' }}
    >
      <Icon name="link" size={16} />
      {W.openLink}
    </button>,
    document.body,
  )
}
