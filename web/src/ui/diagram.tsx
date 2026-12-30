import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Drawn, drawAhead, drawnAlready, type Hand, isPicture, savePicture, useDiagram } from '../data/diagrams.js'
import { CODE as W } from '../words/code.js'
import { Icon, type IconName } from './glyphs.jsx'
import { usePhone } from './kit.jsx'
import { CopyCode } from './code.jsx'

/**
 * A Mermaid block's bar of icons and its preview over the window
 * and "The preview".
 *
 * Both are drawn the same way by the editor's node view and by `Doc`'s
 * read block; what each may do — change the code, comment on it, take it
 * out — is handed in, and a button with nothing to do is not drawn.
 */

type Picture = Extract<Drawn, { src: string }>

/** One of the bar's icons: a tooltip and a name for a screen reader, from the words. */
export function DiagramTool({
  icon,
  said,
  onPress,
  pressed,
  testId,
  disabled,
}: {
  icon: IconName
  said: string
  onPress: () => void
  pressed?: boolean
  testId: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="code-tool"
      data-diagram-tool={testId}
      aria-label={said}
      title={said}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onPress}
    >
      <Icon name={icon} size={16} />
    </button>
  )
}

/**
 * The icons on a diagram's bar, after whatever the block puts before them:
 * Copy, Code, Expand, Comment where there is commenting, the bin where the
 * block can be changed.
 */
export function DiagramTools({
  code,
  showingCode,
  onCode,
  onExpand,
  picture,
  onComment,
  onRemove,
}: {
  code: () => string
  showingCode: boolean
  onCode: () => void
  onExpand: () => void
  /** The picture up now, to save as a file. */
  picture?: Picture | null | undefined
  onComment?: (() => void) | undefined
  onRemove?: (() => void) | undefined
}) {
  return (
    <>
      <CopyCode text={code} />
      <DiagramTool icon="code" said={W.showCode} pressed={showingCode} onPress={onCode} testId="code" />
      <DiagramTool icon="grow" said={W.expand} onPress={onExpand} testId="expand" />
      {picture && <SavePicture picture={picture} />}
      {onComment && <DiagramTool icon="bubble" said={W.comment} onPress={onComment} testId="comment" />}
      {onRemove && (
        <>
          <span aria-hidden className="code-bar-rule" />
          <DiagramTool icon="trash" said={W.removeDiagram} onPress={onRemove} testId="remove" />
        </>
      )}
    </>
  )
}

/** The picture as a file, as any picture is taken out of a page: into a message, a letter, a slide. */
function SavePicture({ picture }: { picture: Picture }) {
  return <DiagramTool icon="download" said={W.savePicture} onPress={() => void savePicture(picture)} testId="save" />
}

/**
 * Whether the preview is open, and the way to open it whole: at once when
 * the picture is drawn already, or once it is — waiting up to 400 ms, as
 * every surface here does, before opening on what there is.
 */
export function usePreview(code: string, hand: Hand = 'mermaid'): { open: boolean; show: () => void; hide: () => void } {
  const [open, setOpen] = useState(false)
  const asked = useRef(0)
  const show = useCallback(() => {
    const ask = ++asked.current
    if (drawnAlready(code, hand)) return setOpen(true)
    const go = () => ask === asked.current && setOpen(true)
    void Promise.race([drawAhead(code, hand), new Promise((r) => setTimeout(r, 400))]).then(go)
  }, [code, hand])
  const hide = useCallback(() => {
    asked.current++
    setOpen(false)
  }, [])
  return { open, show, hide }
}

/* ------------------------------------------------------------ the preview */

const LEAST = 0.25
const MOST = 8
/* Fitted on opening, and never more than twice its size: two boxes do not fill a screen. */
const FIT_MOST = 2
const STEP = 1.25
const clamp = (k: number) => Math.min(MOST, Math.max(LEAST, k))
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type View = { k: number; x: number; y: number }

/**
 * The diagram over the whole window: the picture, zoomable and movable, on
 * the page's ground, and its code in a column beside it — a field where the
 * block can be changed, words to select where it is only read.
 *
 * The picture stays an image. Zoom is a transform on it, never composited
 * ahead (`will-change`), so the browser draws the SVG again sharp at each
 * size rather than stretching a bitmap.
 */
export function DiagramPreview({
  code,
  hand = 'mermaid',
  onWrite,
  onClose,
}: {
  /** The block's words as they are now — somebody else typing reaches here. */
  code: string
  /** Who draws it: Mermaid, or a chart's own hand. */
  hand?: Hand
  /** Where the block can be changed: the words written into it, one burst at a time. */
  onWrite?: ((code: string) => void) | undefined
  onClose: () => void
}) {
  const phone = usePhone()
  const writable = Boolean(onWrite)
  const [draft, setDraft] = useState(code)
  const drawn = useDiagram(draft, true, hand)
  /* The last picture that could be drawn stays up while the words are not one. */
  const [picture, setPicture] = useState<Picture | null>(() => (isPicture(drawn) ? drawn : null))
  useEffect(() => {
    if (isPicture(drawn)) setPicture(drawn)
  }, [drawn])
  /* What the field's words come to, kept while the next drawing is made. */
  const now = drawn === null ? null : isPicture(drawn) ? W.noErrors : drawn.error ? `${W.broken} ${drawn.error}` : W.broken
  const [status, setStatus] = useState(now)
  useEffect(() => {
    if (now !== null) setStatus(now)
  }, [now])

  /* ---- writing: one step per burst, the rest of the time the block's words */
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(draft)
  latest.current = draft
  const write = useRef(onWrite)
  write.current = onWrite
  const flush = useCallback(() => {
    if (!pending.current) return
    clearTimeout(pending.current)
    pending.current = null
    write.current?.(latest.current)
  }, [])
  useEffect(() => {
    if (!pending.current && code !== latest.current) setDraft(code)
  }, [code])
  const type = (next: string) => {
    latest.current = next
    setDraft(next)
    if (pending.current) clearTimeout(pending.current)
    pending.current = setTimeout(() => {
      pending.current = null
      write.current?.(latest.current)
    }, 400)
  }

  /* ---- the view: fitted when it opens, then the reader's */
  const stage = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<View | null>(null)
  const viewNow = useRef<View | null>(null)
  viewNow.current = view
  const fit = useCallback(() => {
    const s = stage.current
    if (!s || !picture) return
    const r = s.getBoundingClientRect()
    const k = clamp(Math.min(FIT_MOST, (r.width - 64) / picture.width, (r.height - 64) / picture.height))
    setView({ k, x: (r.width - picture.width * k) / 2, y: (r.height - picture.height * k) / 2 })
  }, [picture])
  /* Before the first frame is painted: the picture opens where it will stay. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: fitted once, when there is first a picture to fit
  useLayoutEffect(() => {
    if (picture && !viewNow.current) fit()
  }, [picture])
  /** Zoomed by a factor round a point of the stage, which stays under the pointer. */
  const zoom = useCallback((f: number, at?: { x: number; y: number }) => {
    setView((v) => {
      const s = stage.current
      if (!v || !s) return v
      const r = s.getBoundingClientRect()
      const p = at ?? { x: r.width / 2, y: r.height / 2 }
      const k = clamp(v.k * f)
      const q = k / v.k
      return { k, x: p.x - (p.x - v.x) * q, y: p.y - (p.y - v.y) * q }
    })
  }, [])

  /* The wheel zooms, a pinch too (the browser sends it as the wheel with
     Ctrl) — listened to directly, so the page behind does not scroll. */
  useEffect(() => {
    const s = stage.current
    if (!s) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = s.getBoundingClientRect()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1
      const f = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.002))
      zoom(f, { x: e.clientX - r.left, y: e.clientY - r.top })
    }
    s.addEventListener('wheel', wheel, { passive: false })
    return () => s.removeEventListener('wheel', wheel)
  }, [zoom])

  /* A drag moves it. */
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    d.x = e.clientX
    d.y = e.clientY
    setView((v) => (v ? { ...v, x: v.x + dx, y: v.y + dy } : v))
  }
  const up = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }

  /* ---- opening and closing: opacity, one curve, both ways — nothing in it changes size */
  const root = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    root.current?.focus({ preventScroll: true })
    if (still()) return
    root.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
  }, [])
  const shutting = useRef(false)
  const shut = useCallback(() => {
    if (shutting.current) return
    shutting.current = true
    flush()
    if (still()) return onClose()
    const going = root.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      fill: 'forwards',
    })
    if (going) going.onfinish = () => onClose()
    else onClose()
  }, [flush, onClose])
  /* Written on the way out however it closes — the block going away too. */
  useEffect(() => () => flush(), [flush])

  /* Escape closes this and nothing behind it; the zoom keys while the
     field does not have them. Taken on the way down, before a task's panel
     or a window hears the same press. */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        shut()
        return
      }
      const t = e.target as HTMLElement | null
      if (t?.closest?.('textarea, input') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '+' || e.key === '=') zoom(STEP)
      else if (e.key === '-' || e.key === '_') zoom(1 / STEP)
      else if (e.key === '0') fit()
      else return
      e.stopPropagation()
      e.preventDefault()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [shut, zoom, fit])

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={W.diagram}
      tabIndex={-1}
      data-diagram-preview
      className="diagram-preview fixed inset-0 z-50 flex flex-col outline-none"
    >
      <div className={`flex min-h-px flex-1 ${phone ? 'flex-col' : 'flex-row'}`}>
        <div
          ref={stage}
          data-preview-stage
          className="diagram-preview-stage"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          {!picture && status && status !== W.noErrors && (
            <p className="diagram-preview-none" data-preview-broken>
              {status}
            </p>
          )}
          {picture && view && (
            <img
              src={picture.src}
              width={picture.width}
              height={picture.height}
              alt={W.diagram}
              draggable={false}
              data-preview-picture
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
            />
          )}
          <div className="diagram-preview-zoom" data-preview-zoom onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="code-tool"
              aria-label={W.zoomOut}
              title={W.zoomOut}
              data-zoom="out"
              onClick={() => zoom(1 / STEP)}
            >
              <Icon name="minus" size={16} />
            </button>
            <span className="diagram-preview-scale" aria-label={W.zoom} data-zoom-scale>
              {view ? `${Math.round(view.k * 100)}%` : ''}
            </span>
            <button type="button" className="code-tool" aria-label={W.zoomIn} title={W.zoomIn} data-zoom="in" onClick={() => zoom(STEP)}>
              <Icon name="plusThin" size={16} />
            </button>
            <span aria-hidden className="code-bar-rule" />
            <button type="button" className="code-tool" aria-label={W.fit} title={W.fit} data-zoom="fit" onClick={fit}>
              <Icon name="fit" size={16} />
            </button>
          </div>
        </div>
        <div className={`diagram-preview-code ${phone ? 'diagram-preview-code-below' : ''}`} data-preview-code-panel>
          <div className="diagram-preview-code-head">
            <span className="min-w-px flex-1 truncate">{W.source}</span>
            <CopyCode text={() => latest.current} />
            {picture && <SavePicture picture={picture} />}
            <button type="button" className="code-tool" aria-label={W.close} title={W.close} data-preview-close onClick={shut}>
              <Icon name="close" size={16} />
            </button>
          </div>
          {writable ? (
            <textarea
              data-preview-code
              aria-label={W.diagramCode}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              value={draft}
              onChange={(e) => type(e.target.value)}
              onBlur={flush}
              className="diagram-preview-field"
            />
          ) : (
            <pre data-preview-code data-read aria-label={W.diagramCode} className="diagram-preview-field">
              {draft}
            </pre>
          )}
          {writable && (
            <div
              className="diagram-preview-status"
              data-preview-status
              data-broken={(status !== null && status !== W.noErrors) || undefined}
              aria-live="polite"
            >
              {status ?? ' '}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
