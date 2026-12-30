import { useEffect, useRef, useState } from 'react'
import { CODE as W } from '../words/code.js'
import type { Drawn } from './diagram.js'
import { save } from './download.js'
import { looksLikeMermaid } from './mermaidText.js'
import { colour } from './tokenColour.js'

export { looksLikeMermaid }

/**
 * A code block in Mermaid, drawn as its diagram.
 *
 * This is what every screen carries: whether a block is a diagram, the
 * pictures drawn so far, and when to ask for one. Mermaid itself is
 * `diagram.ts`, a chunk of its own and a large one, fetched the first time
 * a diagram comes near the screen. A page with no diagram never asks for it;
 * a page with one asks only as it scrolls into reach.
 */

export type { Drawn }

/** Whether a block's language says it is a diagram. */
export function isDiagram(language: unknown): boolean {
  return typeof language === 'string' && /^(mermaid|mmd)$/i.test(language.trim())
}

/** Whether a block's language says it is a chart: a table, drawn — "Charts". */
export function isChart(language: unknown): boolean {
  return typeof language === 'string' && /^charts?$/i.test(language.trim())
}

/** Who draws a block: Mermaid, or our own hand for a chart. */
export type Hand = 'mermaid' | 'chart'
export const handOf = (language: unknown): Hand => (isChart(language) ? 'chart' : 'mermaid')

/**
 * Whether a block is drawn: a chart's language, or a diagram's — its language says so, or it has none —
 * Auto detect — and its words read as Mermaid ("Known without a fence").
 */
export function isDiagramBlock(language: unknown, code: string): boolean {
  if (isDiagram(language) || isChart(language)) return true
  return (language === null || language === undefined || language === '') && looksLikeMermaid(code)
}

/** Whether a drawing is a picture, rather than the reason there is none. */
export const isPicture = (d: Drawn | null): d is Extract<Drawn, { src: string }> => !!d && 'src' in d

/* ---------------------------------------------------------- the chunk */

const coming: { [H in Hand]?: Promise<(code: string, dark: boolean, narrow: boolean) => Promise<Drawn>> | undefined } = {}

/** Whoever draws a block, fetched: Mermaid is large, and a chart does not ask for it. */
function loadHand(hand: Hand) {
  coming[hand] ??= (hand === 'chart' ? import('./chartPicture.js') : import('./diagram.js')).then(
    (c) => c.draw,
    (e: unknown) => {
      /* Asked again next time: offline, or a deploy in between, is not for good. */
      coming[hand] = undefined
      throw e
    },
  )
  return coming[hand]
}

/*
 * The pictures drawn, by theme and words — a block opened again, or the
 * same block in the editor and in a comment, is drawn whole from its first
 * frame. Kept for the window's life; a few dozen at most.
 */
const drawn = new Map<string, Drawn>()
const narrowNow = () => matchMedia('(max-width: 639px)').matches
const keyOf = (code: string, dark: boolean, hand: Hand) =>
  `${dark ? 'd' : 'l'}${hand === 'chart' ? (narrowNow() ? 'n' : 'w') : 'm'}\u0000${code}`
function remember(key: string, d: Drawn) {
  drawn.delete(key)
  drawn.set(key, d)
  if (drawn.size > 48) drawn.delete(drawn.keys().next().value as string)
}

/**
 * A block's picture, drawn ahead for a surface about to show it — the
 * preview — or the one drawn already. Null when it cannot come: offline.
 */
export function drawAhead(code: string, hand: Hand = 'mermaid'): Promise<Drawn | null> {
  const dark = darkNow()
  const key = keyOf(code, dark, hand)
  const had = drawn.get(key)
  if (had) return Promise.resolve(had)
  return loadHand(hand)
    .then((draw) => draw(code, dark, narrowNow()))
    .then(
      (d) => {
        remember(key, d)
        return d
      },
      () => null,
    )
}

/** Whether a block's picture is drawn already, in the window's theme. */
export const drawnAlready = (code: string, hand: Hand = 'mermaid'): boolean => drawn.has(keyOf(code, darkNow(), hand))

/* ----------------------------------------------------- saved as a file */

/**
 * A drawing saved as a PNG, twice its size, on the ground it was drawn for:
 * an SVG with its words in the reader's own font would be another picture on
 * the next machine. Nothing in it comes from anywhere else, so the canvas is
 * ours to read back.
 */
export async function savePicture(p: Extract<Drawn, { src: string }>): Promise<void> {
  const image = new Image()
  image.src = p.src
  await image.decode()
  const room = 24
  /* Never more than a browser's canvas holds. */
  const k = Math.min(2, 8000 / (p.width + room * 2), 8000 / (p.height + room * 2))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round((p.width + room * 2) * k)
  canvas.height = Math.round((p.height + room * 2) * k)
  const c = canvas.getContext('2d')
  if (!c) return
  c.fillStyle = colour('--sunken', darkNow() ? '#0d0d0d' : '#ececee')
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.drawImage(image, room * k, room * k, p.width * k, p.height * k)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  const name = (p.title ?? '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  if (blob) save(blob, `${name || W.diagram}.png`)
}

/* --------------------------------------------------------- the theme */

const darkNow = () =>
  document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches

/** Whether the window is dark now, and again whenever the theme changes. */
function useDark(): boolean {
  const [dark, setDark] = useState(darkNow)
  useEffect(() => {
    const look = () => setDark(darkNow())
    const watch = new MutationObserver(look)
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    look()
    return () => watch.disconnect()
  }, [])
  return dark
}

/* ------------------------------------------------------------ in reach */

/** The nearest box that scrolls an element up and down, or null for the window. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY
    if (y === 'auto' || y === 'scroll') return p
  }
  return null
}

/**
 * Whether an element has come within a screen of the window — and stays
 * so once it has: a diagram is fetched as it is about to be seen, and
 * drawn before it is, not when it is already in view.
 */
export function useNear(el: React.RefObject<HTMLElement | null>, wanted: boolean): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near || !wanted) return
    const node = el.current
    if (!node || typeof IntersectionObserver === 'undefined') return setNear(true)
    /* Measured against the column that scrolls it, not the window: a
       scroller clips what is outside it, and a margin round the window
       would never see a block a screen down the column. */
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && setNear(true), {
      root: scrollerOf(node),
      rootMargin: '100% 0px',
    })
    watch.observe(node)
    return () => watch.disconnect()
  }, [el, near, wanted])
  return near
}

/**
 * A block's diagram, in the window's theme: a picture, the reason there is
 * none, or null while there is neither — the block is its code until then.
 *
 * `wanted` is whether to draw now: the block is near the screen and shown
 * as a diagram. A change of words or of theme keeps the last picture up
 * until the next one is drawn, so nothing goes back to code for a moment.
 * The chunk failing to arrive — offline — leaves the block as its code.
 */
export function useDiagram(code: string, wanted: boolean, hand: Hand = 'mermaid'): Drawn | null {
  const dark = useDark()
  const key = keyOf(code, dark, hand)
  const [shown, setShown] = useState<{ key: string; d: Drawn } | null>(() => {
    const had = drawn.get(key)
    return had ? { key, d: had } : null
  })
  const up = useRef(false)
  up.current = shown !== null
  useEffect(() => {
    const had = drawn.get(key)
    if (had) return setShown({ key, d: had })
    if (!wanted) return
    let gone = false
    /* A diagram already up is being changed — typed into by somebody
       else, or the theme turned — so a burst of changes is drawn once. */
    const wait = up.current ? 120 : 0
    const t = setTimeout(() => {
      loadHand(hand)
        .then((draw) => draw(code, dark, narrowNow()))
        .then(
          (d) => {
            remember(key, d)
            if (!gone) setShown({ key, d })
          },
          () => {},
        )
    }, wait)
    return () => {
      gone = true
      clearTimeout(t)
    }
  }, [key, wanted, code, dark, hand])
  return shown?.d ?? null
}
