import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ACTS, MORE } from '../data/words.js'
import { DOC as W } from '../words/doc.js'

/**
 * Drawing over a picture and sending it back.
 *
 * A shape is kept as a path in the picture's own measure, a thousand units
 * across, so the same words draw it on the screen and into the file at the
 * picture's full size.
 */
type Tool = 'arrow' | 'box' | 'pen'
type Shape = { d: string; w: number }
const ACROSS = 1000
/** Seen on a dark screenshot and a light one: a red line with white round it. */
const RED = '#ff3b30'

const n1 = (n: number) => Math.round(n * 10) / 10
type At = { x: number; y: number }

/** One stroke of `tool` through these points, `w` thick; null while it is a dot. */
export function pathOf(tool: Tool, pts: readonly At[], w: number): string | null {
  const a = pts[0]
  const b = pts[pts.length - 1]
  if (!a || !b) return null
  if (tool === 'pen') return pts.length < 2 ? null : `M${pts.map((p) => `${n1(p.x)} ${n1(p.y)}`).join('L')}`
  if (Math.hypot(b.x - a.x, b.y - a.y) < w * 2) return null
  if (tool === 'box') return `M${n1(a.x)} ${n1(a.y)}H${n1(b.x)}V${n1(b.y)}H${n1(a.x)}Z`
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  const head = Math.min(w * 5, Math.hypot(b.x - a.x, b.y - a.y) * 0.6)
  const side = (turn: number) => `${n1(b.x - head * Math.cos(angle + turn))} ${n1(b.y - head * Math.sin(angle + turn))}`
  return `M${n1(a.x)} ${n1(a.y)}L${n1(b.x)} ${n1(b.y)}M${side(0.5)}L${n1(b.x)} ${n1(b.y)}L${side(-0.5)}`
}

/** `shot.png` as `shot-marked.png`; what the bytes are is what it is called. */
export function markedName(name: string, type: string): string {
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/-marked$/, '') || 'picture'
  return `${base}-marked.${type === 'image/jpeg' ? 'jpg' : 'png'}`
}

/** The picture at its full size with the shapes in it. Its bytes are read
    from our own address, so the canvas may be read back. */
async function drawnInto(url: string, name: string, shapes: readonly Shape[]): Promise<File> {
  const r = await fetch(url)
  if (!r.ok) throw new Error('picture')
  const bytes = await r.blob()
  const local = URL.createObjectURL(bytes)
  try {
    const img = new Image()
    img.src = local
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const g = canvas.getContext('2d')
    if (!g || !canvas.width) throw new Error('picture')
    g.drawImage(img, 0, 0)
    g.scale(canvas.width / ACROSS, canvas.width / ACROSS)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (const s of shapes) {
      const p = new Path2D(s.d)
      g.lineWidth = s.w * 1.6
      g.strokeStyle = '#fff'
      g.stroke(p)
      g.lineWidth = s.w
      g.strokeStyle = RED
      g.stroke(p)
    }
    const type = bytes.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const out = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.92))
    if (!out) throw new Error('picture')
    return new File([out], markedName(name, type), { type })
  } finally {
    URL.revokeObjectURL(local)
  }
}

const GLYPH: Record<Tool, string> = {
  arrow: 'M3 13 13 3M6 3h7v7',
  box: 'M3 4h10v8H3z',
  pen: 'M2 11c2-6 4-7 5-5s-2 6 0 6 3-5 7-7',
}

/** The room the tools take at the window's foot. */
const FOOT = 72
type Box = { left: number; top: number; width: number; height: number }
function aside(r: Box): { box: Box; transform: string } {
  const plain = { left: r.left, top: r.top, width: r.width, height: r.height }
  if (r.top + r.height <= innerHeight - FOOT) return { box: plain, transform: '' }
  const k = Math.min(1, (innerHeight - FOOT - 32) / r.height)
  const [width, height] = [r.width * k, r.height * k]
  const top = (innerHeight - FOOT - height) / 2 + 8
  const box = { left: r.left + (r.width - width) / 2, top, width, height }
  return { box, transform: `translateY(${top + height / 2 - (r.top + r.height / 2)}px) scale(${k})` }
}

export function MarkUp({
  picture,
  url,
  name,
  onDone,
  onCancel,
}: {
  /** The picture in the window, drawn over. */
  picture: HTMLElement
  /** The original, for the file made of it. */
  url: string
  name: string
  onDone: (file: File) => void
  onCancel: () => void
}) {
  /* Where the picture stands while it is drawn on: up and a little smaller
     when the tools would cover its foot, so all of it can be drawn on. */
  const [box, setBox] = useState(() => aside(picture.getBoundingClientRect()).box)
  useLayoutEffect(() => {
    const again = () => {
      picture.style.transition = 'none'
      picture.style.transform = ''
      const { box, transform } = aside(picture.getBoundingClientRect())
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      picture.getBoundingClientRect()
      picture.style.transition = still ? 'none' : 'transform 150ms var(--ease-out)'
      picture.style.transform = transform
      setBox(box)
    }
    again()
    window.addEventListener('resize', again)
    return () => {
      window.removeEventListener('resize', again)
      picture.style.transition = ''
      picture.style.transform = ''
    }
  }, [picture])
  const [tool, setTool] = useState<Tool>('arrow')
  const [shapes, setShapes] = useState<Shape[]>([])
  const [now, setNow] = useState<Shape | null>(null)
  const pts = useRef<At[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const high = (ACROSS * box.height) / Math.max(1, box.width)
  /* Four pixels under the hand, whatever size the picture is shown at. */
  const thick = (ACROSS * 4) / Math.max(1, box.width)
  const at = (e: { clientX: number; clientY: number }): At => ({
    x: Math.min(ACROSS, Math.max(0, ((e.clientX - box.left) / box.width) * ACROSS)),
    y: Math.min(high, Math.max(0, ((e.clientY - box.top) / box.height) * high)),
  })
  const stroke = (): Shape | null => {
    const d = pathOf(tool, pts.current, thick)
    return d ? { d, w: thick } : null
  }
  const undo = () => setShapes((had) => had.slice(0, -1))

  /* ⌘Z is the last stroke's here, and not the board's behind it. */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      e.stopPropagation()
      setShapes((had) => had.slice(0, -1))
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])

  const send = async () => {
    if (busy || shapes.length === 0) return
    setBusy(true)
    setFailed(false)
    try {
      const file = await drawnInto(url, name, shapes)
      picture.style.transition = 'none'
      picture.style.transform = ''
      onDone(file)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  const drawn = now ? [...shapes, now] : shapes
  const plain = 'flex h-8 items-center rounded-[var(--r-row)] px-3 text-base text-ink disabled:text-ink-3'
  return (
    <div data-mark-up className="fixed inset-0" onClick={(e) => e.stopPropagation()}>
      <svg
        data-mark-up-sheet
        aria-label={name}
        role="img"
        viewBox={`0 0 ${ACROSS} ${high}`}
        preserveAspectRatio="none"
        className="fixed cursor-crosshair touch-none"
        style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        onPointerDown={(e) => {
          if (e.button !== 0 || busy) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pts.current = [at(e)]
        }}
        onPointerMove={(e) => {
          if (pts.current.length === 0) return
          pts.current = tool === 'pen' ? [...pts.current, at(e)] : [pts.current[0]!, at(e)]
          setNow(stroke())
        }}
        onPointerUp={() => {
          const one = stroke()
          pts.current = []
          setNow(null)
          if (one) setShapes((had) => [...had, one])
        }}
        onPointerCancel={() => {
          pts.current = []
          setNow(null)
        }}
      >
        {drawn.map((s, i) => (
          <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={s.d} stroke="#fff" strokeWidth={s.w * 1.6} />
            <path data-stroke d={s.d} stroke={RED} strokeWidth={s.w} />
          </g>
        ))}
      </svg>
      <div
        role="toolbar"
        aria-label={W.markUp}
        className="fixed bottom-4 left-1/2 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1 p-1 bg-panel text-ink"
        style={{ borderRadius: 'var(--r-card)', boxShadow: 'var(--card-shadow)' }}
      >
        {(['arrow', 'box', 'pen'] as const).map((t) => (
          <button
            key={t}
            data-control
            data-testid={`mark-${t}`}
            aria-label={W[t]}
            title={W[t]}
            aria-pressed={tool === t}
            onClick={() => setTool(t)}
            className="flex size-8 shrink-0 items-center justify-center"
            style={{ borderRadius: 'var(--r-row)', background: tool === t ? 'var(--track)' : undefined }}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
              <path d={GLYPH[t]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ))}
        <button data-control data-testid="mark-undo" disabled={shapes.length === 0} onClick={undo} className={plain}>
          {ACTS.undo}
        </button>
        <button data-control data-testid="mark-cancel" onClick={onCancel} className={plain}>
          {MORE.cancel}
        </button>
        <button
          data-testid="mark-send"
          disabled={shapes.length === 0 || busy}
          onClick={() => void send()}
          className="flex h-8 min-w-px items-center rounded-[var(--r-row)] bg-accent px-3 text-base font-medium disabled:opacity-50"
          style={{ color: 'var(--on-accent)' }}
        >
          <span className="truncate">{W.addToReply}</span>
        </button>
      </div>
      {failed && (
        <p
          role="alert"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 px-3 py-2 text-sm bg-panel text-danger"
          style={{ borderRadius: 'var(--r-row)' }}
        >
          {W.markFailed}
        </p>
      )}
    </div>
  )
}
