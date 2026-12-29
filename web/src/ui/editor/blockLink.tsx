import { type RefObject, useEffect, useRef, useState } from 'react'
import { Icon } from '../glyphs.jsx'
import { EDITOR as W } from '../../words/editor.js'
import { anchorOfHash, linkTo } from '../../data/blockLinks.js'

/*
 * A link to a paragraph of a document.
 *
 * Two halves, both on the document's screen around its body rather than in
 * the editor: the link offered beside the paragraph or heading under the
 * hand, and the arrival — the document opened at the block an address
 * points at, the block washed for a moment so the eye finds it.
 */

/** The box that scrolls the document. */
function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  let s = el?.parentElement ?? null
  while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement
  return s ?? (document.scrollingElement as HTMLElement | null)
}

/** The block named by an anchor inside a body, whichever editor draws it now. */
export function blockIn(body: HTMLElement | null, id: string): HTMLElement | null {
  return body?.querySelector<HTMLElement>(`.ProseMirror [data-block="${CSS.escape(id)}"]`) ?? null
}

/** Copied to the clipboard: the block's whole address. */
async function copy(href: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(href)
    return true
  } catch {
    return false
  }
}

/** A line's link for a page with no hand to hover: the block the words start in. */
export async function copyLineLink(at: Node | null, address: string): Promise<boolean> {
  const el = (at instanceof HTMLElement ? at : at?.parentElement)?.closest<HTMLElement>('[data-block]')
  const id = el?.getAttribute('data-block')
  if (!id) return false
  return copy(linkTo(address, id))
}

type Hovered = { id: string; top: number; heading: boolean }

/**
 * The link beside the paragraph or heading under the hand, in the margin
 * to the left of its first line — where GitHub and Notion put a heading's.
 *
 * A link, not a button: its address is the block's, so a press copies it
 * and a right press offers the browser's own "Copy link address". Only
 * where something can hover (`(hover: hover)`), only over a block with
 * words in it, and not while the hand is choosing words. Coming and going
 * is its opacity alone; it does not travel between blocks.
 */
export function BlockLink({ body, address }: { body: RefObject<HTMLElement | null>; address: () => string }) {
  const [hovered, setHovered] = useState<Hovered | null>(null)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const self = useRef<HTMLAnchorElement | null>(null)
  const last = useRef<Hovered | null>(null)
  if (hovered) last.current = hovered

  useEffect(() => {
    const box = body.current
    if (!box || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const over = (e: MouseEvent) => {
      if (e.buttons !== 0) return setHovered(null)
      const target = e.target as HTMLElement | null
      /* On the link itself: it stays for the block it was drawn for. */
      if (target && self.current?.contains(target)) return
      const el = target?.closest?.<HTMLElement>('[data-block]')
      const id = el?.getAttribute('data-block')
      if (!el || !id || !box.contains(el) || !(el.textContent ?? '').trim()) return setHovered(null)
      const line = Number.parseFloat(getComputedStyle(el).lineHeight) || 24
      const top = Math.round(el.getBoundingClientRect().top - box.getBoundingClientRect().top + (line - 24) / 2)
      setHovered((was) => (was && was.id === id && was.top === top ? was : { id, top, heading: /^H\d$/.test(el.tagName) }))
    }
    const out = () => setHovered(null)
    box.addEventListener('mousemove', over)
    box.addEventListener('mouseleave', out)
    return () => {
      box.removeEventListener('mousemove', over)
      box.removeEventListener('mouseleave', out)
    }
  }, [body])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 1600)
    return () => clearTimeout(t)
  }, [copied])

  const shown = last.current
  const label = shown?.heading ? W.copyHeadingLink : W.copyParagraphLink
  return (
    <>
      {shown && (
        <a
          ref={self}
          href={linkTo(address(), shown.id)}
          data-block-link={shown.id}
          aria-label={label}
          title={label}
          tabIndex={-1}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            void copy(linkTo(address(), shown.id)).then((ok) => setCopied(ok ? 'yes' : 'no'))
          }}
          /* 32 wide from the words' edge, so the hand crossing from the words
             to it never leaves the body and never loses it. */
          className="absolute -left-8 flex h-6 w-8 items-center justify-start text-ink-3 transition-opacity duration-150 mouse:hover:text-ink-2"
          style={{
            top: shown.top,
            opacity: hovered ? 1 : 0,
            pointerEvents: hovered ? 'auto' : 'none',
          }}
        >
          <span className="flex size-6 items-center justify-center rounded-full mouse:hover:bg-[var(--hover)]">
            <Icon name={copied === 'yes' ? 'check' : 'link'} size={16} />
          </span>
        </a>
      )}
      <span role="status" className="sr-only">
        {copied === 'yes' ? W.lineLinkCopied : copied === 'no' ? W.lineLinkNotCopied : ''}
      </span>
    </>
  )
}

/** Where the block stands once arrived at: this far under the top of what is seen. A comment too (`ui/commentArrival.ts`). */
export const UNDER_TOP = 96
/** How long the block is held there while what is above it settles. */
const SETTLE_MS = 1200
/** How long a block not yet drawn is waited for — the shared state takes a moment to arrive. */
const WAIT_MS = 6000

export type Flash = { id: string; top: number; left: number; width: number; height: number; n: number }

/**
 * Arriving at the block an address points at: the document scrolled so the
 * block stands near the top of what is seen, and washed for a moment.
 *
 * In one jump, not a glide — a page opening is not a page being read —
 * and held there while it settles: pictures above it are drawn at their
 * size, but the editor bound to the shared state takes over from the one
 * the stored body drew, and the block is placed again on each frame for
 * a second so nothing above it can carry it off. A hand on the page —
 * a wheel, a touch, a key, a press — ends that at once: what the reader
 * does wins. A block not there — deleted, or an anchor nobody wrote — is
 * waited for while the document arrives and then let go: the document
 * stays where it opened, at the top, and nothing says it failed.
 */
export function useArrival(
  body: RefObject<HTMLElement | null>,
  hash: string,
  arrival: number,
  ready: boolean,
  onFlash: (f: Flash | null) => void,
): void {
  const told = useRef(onFlash)
  told.current = onFlash
  // biome-ignore lint/correctness/useExhaustiveDependencies: an arrival is the hash and its count; `ready` only lets the first one begin once there is a body
  useEffect(() => {
    const id = anchorOfHash(hash)
    const box = body.current
    if (!id || !ready || !box) return
    const scroller = scrollerOf(box)
    if (!scroller) return
    let stop = false
    let foundAt = 0
    let frame = 0
    const began = performance.now()
    const hand = () => {
      stop = true
    }
    const keys = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) stop = true
    }
    scroller.addEventListener('wheel', hand, { passive: true })
    scroller.addEventListener('touchstart', hand, { passive: true })
    scroller.addEventListener('pointerdown', hand)
    window.addEventListener('keydown', keys)
    let washed: Omit<Flash, 'n'> | null = null
    const tick = () => {
      if (stop) return
      const now = performance.now()
      const el = blockIn(box, id)
      if (el) {
        const off = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - UNDER_TOP
        if (Math.abs(off) >= 1) scroller.scrollTop += off
        const r = el.getBoundingClientRect()
        const b = box.getBoundingClientRect()
        const at = {
          id,
          top: Math.round(r.top - b.top) - 4,
          left: Math.round(r.left - b.left) - 8,
          width: Math.round(r.width) + 16,
          height: Math.round(r.height) + 8,
        }
        if (!washed || washed.top !== at.top || washed.left !== at.left || washed.width !== at.width || washed.height !== at.height) {
          washed = at
          told.current({ ...at, n: arrival })
        }
        if (!foundAt) foundAt = now
        if (now - foundAt > SETTLE_MS) return
      } else if (now - began > WAIT_MS) return
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      stop = true
      cancelAnimationFrame(frame)
      scroller.removeEventListener('wheel', hand)
      scroller.removeEventListener('touchstart', hand)
      scroller.removeEventListener('pointerdown', hand)
      window.removeEventListener('keydown', keys)
    }
  }, [hash, arrival, ready])
}

/**
 * The wash behind a block arrived at: in, a moment, out — opacity alone,
 * drawn behind the words (`[data-block-flash]` in `theme.css`), and taken
 * off when its time is up.
 */
export function BlockFlash({ flash, onDone }: { flash: Flash | null; onDone: () => void }) {
  if (!flash) return null
  return (
    <span
      key={`${flash.id}-${flash.n}`}
      aria-hidden
      data-block-flash={flash.id}
      onAnimationEnd={onDone}
      style={{ top: flash.top, left: flash.left, width: flash.width, height: flash.height }}
    />
  )
}
