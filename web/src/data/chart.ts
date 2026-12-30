/**
 * A `chart` block: a table drawn as a picture.
 *
 * Its first line is what to draw and what to call it, and the rest is the
 * table: names across the top, then a line for each row. Somebody else's
 * words, so everything here is counted, cut and escaped; what comes out is
 * an SVG with nothing in it but shapes and words, shown as an image like any
 * diagram's. No library and nothing of the page's: the colours, the words
 * and how wide a word is are handed in, so a test draws one with no browser.
 */

export const KINDS = ['bar', 'stacked', 'row', 'line', 'area', 'pie'] as const
export type Kind = (typeof KINDS)[number]
export type Chart = {
  kind: Kind
  title: string
  /** The names of the columns of numbers. */
  series: string[]
  /** The first column: what each row is. */
  rows: string[]
  /** By row, then by series; null for a cell left empty. */
  values: (number | null)[][]
  /** What every number was written with: `$` before, `%` after. */
  before: string
  after: string
}
/** Why a block is no chart. `cell` is the word that is no number. */
export type Fault = { why: 'kind' | 'rows' | 'many' | 'below' } | { why: 'number'; cell: string }

export const MOST_SERIES = 8
export const MOST_ROWS = 366
/* Drawn one under another, so a year of days would be a picture twenty screens tall. */
const MOST_BARS_DOWN = 40
const LONGEST = 40_000

const FIRST = /^\s*(bar|stacked|row|line|area|pie)\s*(?::\s*(.*))?$/i

/** A line's cells, a quoted one taken whole. */
function cellsOf(line: string, by: string): string[] {
  const out: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (line[i + 1] === '"') cell += line[++i]
      else quoted = false
    } else if (c === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (c === by) {
      out.push(cell.trim())
      cell = ''
    } else cell += c
  }
  out.push(cell.trim())
  return out
}

/* What parts the cells: the tab a spreadsheet copies, the bar of a Markdown
   table, a semicolon where the comma is the decimal's, or a comma. */
function parterOf(head: string): string {
  if (head.includes('\t')) return '\t'
  if (head.includes('|')) return '|'
  return head.includes(';') ? ';' : ','
}

const EMPTY = /^(?:-|–|—|n\/a)?$/i
const NUMBER = /^([^\d\s.,+\-−]{0,3})\s*([+\-−]?)\s*([^\d\s.,+\-−]{0,3})\s*(\d[\d\s.,'’]*|[.,]\d+)\s*([^\d\s]{0,3})$/

/** A cell as a number, with what was written round it; undefined for one that is none. */
export function numberOf(cell: string): { n: number; before: string; after: string } | undefined {
  const m = NUMBER.exec(cell.trim())
  if (!m) return undefined
  let digits = (m[4] ?? '').replace(/[\s'’]/g, '')
  const comma = digits.lastIndexOf(',')
  const dot = digits.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) digits = comma > dot ? digits.replace(/\./g, '').replace(',', '.') : digits.replace(/,/g, '')
  else if (comma >= 0) digits = /^\d{1,3}(,\d{3})+$/.test(digits) ? digits.replace(/,/g, '') : digits.replace(',', '.')
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(digits)) digits = digits.replace(/\./g, '')
  if (!/^\d*\.?\d*$/.test(digits)) return undefined
  const n = Number(digits)
  if (!Number.isFinite(n) || n > 1e15) return undefined
  return { n: m[2] && m[2] !== '+' ? -n : n, before: (m[1] || m[3]) ?? '', after: m[5] ?? '' }
}

/** A block's words as its chart, or why they are none. */
export function readChart(code: string): Chart | Fault {
  if (code.length > LONGEST) return { why: 'many' }
  const lines = code.split(/\r?\n/).filter((l) => l.trim())
  const first = FIRST.exec(lines[0] ?? '')
  if (!first) return { why: 'kind' }
  const kind = (first[1] ?? '').toLowerCase() as Kind
  const by = parterOf(lines[1] ?? '')
  const table = lines
    .slice(1)
    .map((l) => cellsOf(by === '|' ? l.trim().replace(/^\|/, '').replace(/\|$/, '') : l, by))
    /* A Markdown table's rule under its head. */
    .filter((cells) => !(by === '|' && cells.every((c) => /^:?-+:?$/.test(c))))
  const head = table[0]
  const body = table.slice(1)
  if (!head || head.length < 2 || !body.length) return { why: 'rows' }
  /* A pie is of one column: the first. */
  const series = kind === 'pie' ? head.slice(1, 2) : head.slice(1)
  if (series.length > MOST_SERIES || body.length > (kind === 'row' ? MOST_BARS_DOWN : MOST_ROWS)) return { why: 'many' }
  const before = new Set<string>()
  const after = new Set<string>()
  const values: (number | null)[][] = []
  for (const cells of body) {
    const row: (number | null)[] = []
    for (let i = 0; i < series.length; i++) {
      const cell = cells[i + 1] ?? ''
      if (EMPTY.test(cell)) {
        row.push(null)
        continue
      }
      const got = numberOf(cell)
      if (!got) return { why: 'number', cell: cell.slice(0, 40) }
      if (kind === 'pie' && got.n < 0) return { why: 'below' }
      before.add(got.before)
      after.add(got.after)
      row.push(got.n)
    }
    values.push(row)
  }
  if (!values.some((r) => r.some((v) => v !== null && (kind !== 'pie' || v > 0)))) return { why: 'rows' }
  const one = (said: Set<string>) => (said.size === 1 ? ([...said][0] ?? '') : '')
  return { kind, title: (first[2] ?? '').trim(), series, rows: body.map((c) => c[0] ?? ''), values, before: one(before), after: one(after) }
}

/* ------------------------------------------------------------ drawn */

export type Look = {
  /** What it is drawn on, for the gaps between marks. */
  ground: string
  ink: string
  muted: string
  rule: string
  /** The series' colours, in their order. */
  hues: readonly string[]
  font: string
  /** A number as the reader writes it. */
  say: (n: number) => string
  /** What the smallest slices of a pie are together. */
  other: string
  /** How wide words are at a size. */
  wide: (text: string, size: number, bold?: boolean) => number
}

/* Checked beside one another for the ones who see fewer colours, on both of
   the block's grounds: light on #ececee, dark on #0d0d0d. */
export const HUES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
} as const

/* As XML has it: what it may not hold goes, and the rest is escaped. */
const xml = (s: string) =>
  [...s]
    .filter((c) => c >= ' ' && c !== '\ufffe' && c !== '\uffff' && !(c.length === 1 && c >= '\ud800' && c <= '\udfff'))
    .join('')
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const r = (n: number) => String(Math.round(n * 100) / 100)

const SMALL = 12
const TITLE = 14
/* Room between things, in fours. */
const GAP = 8

function drawing(look: Look) {
  const parts: string[] = []
  const cut = (text: string, room: number, size = SMALL, bold = false): string => {
    if (look.wide(text, size, bold) <= room) return text
    const chars = [...text]
    let n = Math.min(chars.length, Math.max(1, Math.floor(room / (size * 0.4))))
    while (n > 0 && look.wide(`${chars.slice(0, n).join('').trimEnd()}…`, size, bold) > room) n--
    return n > 0 ? `${chars.slice(0, n).join('').trimEnd()}…` : ''
  }
  return {
    parts,
    cut,
    text(x: number, y: number, said: string, o: { at?: 'start' | 'middle' | 'end'; ink?: string; size?: number; bold?: boolean } = {}) {
      if (!said) return
      parts.push(
        `<text x="${r(x)}" y="${r(y)}" fill="${o.ink ?? look.muted}" font-size="${o.size ?? SMALL}"${o.bold ? ' font-weight="600"' : ''}${o.at && o.at !== 'start' ? ` text-anchor="${o.at}"` : ''}>${xml(said)}</text>`,
      )
    },
    rule(x1: number, y1: number, x2: number, y2: number, ink = look.rule) {
      parts.push(`<path d="M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}" stroke="${ink}" stroke-width="1" fill="none"/>`)
    },
    /** A bar from the zero line: round at its far end, square where it stands. */
    bar(x: number, y: number, w: number, h: number, fill: string, round: 'up' | 'down' | 'left' | 'right' | null) {
      if (!(w > 0 && h > 0)) return
      const k = Math.min(4, round === 'up' || round === 'down' ? w / 2 : h / 2, round === 'up' || round === 'down' ? h : w)
      const [a, b, c, d] = round ? { up: [k, k, 0, 0], right: [0, k, k, 0], down: [0, 0, k, k], left: [k, 0, 0, k] }[round] : [0, 0, 0, 0]
      parts.push(
        `<path fill="${fill}" d="M${r(x + (a ?? 0))} ${r(y)}H${r(x + w - (b ?? 0))}Q${r(x + w)} ${r(y)} ${r(x + w)} ${r(y + (b ?? 0))}V${r(y + h - (c ?? 0))}Q${r(x + w)} ${r(y + h)} ${r(x + w - (c ?? 0))} ${r(y + h)}H${r(x + (d ?? 0))}Q${r(x)} ${r(y + h)} ${r(x)} ${r(y + h - (d ?? 0))}V${r(y + (a ?? 0))}Q${r(x)} ${r(y)} ${r(x + (a ?? 0))} ${r(y)}Z"/>`,
      )
    },
  }
}

/** Clean numbers an axis is marked at, from under the least to over the most. */
export function ticks(least: number, most: number, about = 4): number[] {
  if (least === most) most = least + 1
  const rough = (most - least) / about
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * size >= rough * 0.999) ?? 10) * size
  const from = Math.floor(least / step + 1e-9)
  const to = Math.ceil(most / step - 1e-9)
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)))
}

/** A chart as an SVG of the width given, and as tall as it needs. */
export function drawChart(chart: Chart, look: Look, width: number): { svg: string; width: number; height: number } {
  const d = drawing(look)
  const said = (n: number) => `${n < 0 ? '−' : ''}${chart.before}${look.say(Math.abs(n))}${chart.after}`
  const hue = (i: number) => look.hues[i % look.hues.length] ?? look.muted
  let y = 0
  if (chart.title) {
    d.text(0, y + 14, d.cut(chart.title, width, TITLE, true), { ink: look.ink, size: TITLE, bold: true })
    y += 28
  }
  const series = chart.series.map((s) => s || '—')
  if (chart.kind !== 'pie' && series.length > 1) {
    let x = 0
    for (const [i, name] of series.entries()) {
      const word = d.cut(name, Math.min(200, width - 16))
      const w = 16 + look.wide(word, SMALL)
      if (x > 0 && x + w > width) {
        x = 0
        y += 20
      }
      d.parts.push(`<rect x="${r(x)}" y="${r(y + 2)}" width="8" height="8" rx="2" fill="${hue(i)}"/>`)
      d.text(x + 12, y + 10, word)
      x += w + 12
    }
    y += 28
  }
  if (chart.kind === 'pie') y = pie(chart, look, d, width, y, said, hue)
  else if (chart.kind === 'row') y = across(chart, look, d, width, y, said, hue)
  else y = upright(chart, look, d, width, y, said, hue)
  const height = Math.ceil(y)
  const font = look.font.replace(/["<>&]/g, "'")
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${font}">${d.parts.join('')}</svg>`
  return { svg, width, height }
}

type Pen = ReturnType<typeof drawing>
type Say = (n: number) => string
type Hue = (i: number) => string

/** How far the numbers go, with zero in it wherever a mark stands on zero. */
function spanOf(chart: Chart): { least: number; most: number } {
  const all: number[] = []
  if (chart.kind === 'stacked')
    for (const row of chart.values) {
      all.push(row.reduce<number>((n, v) => n + Math.max(0, v ?? 0), 0))
      all.push(row.reduce<number>((n, v) => n + Math.min(0, v ?? 0), 0))
    }
  else for (const row of chart.values) for (const v of row) if (v !== null) all.push(v)
  let least = Infinity
  let most = -Infinity
  for (const n of all) {
    least = Math.min(least, n)
    most = Math.max(most, n)
  }
  /* A line far above zero that hardly moves would be flat along the top:
     it alone may start where it is. */
  const lifted = chart.kind === 'line' && least > 0 && most - least < most * 0.3
  return { least: lifted ? least : Math.min(0, least), most: Math.max(0, most) }
}

function upright(chart: Chart, look: Look, d: Pen, width: number, top: number, said: Say, hue: Hue): number {
  const high = width < 480 ? 200 : 240
  const span = spanOf(chart)
  const marks = ticks(span.least, span.most)
  const low = marks[0] ?? 0
  const far = marks[marks.length - 1] ?? 1
  const left = Math.min(width / 3, Math.max(...marks.map((m) => look.wide(said(m), SMALL)))) + GAP
  const plot = width - left
  const above = top + 12
  const at = (n: number) => above + high - ((n - low) / (far - low)) * high
  for (const m of marks) {
    d.rule(left, at(m), width, at(m), m === 0 ? look.muted : look.rule)
    d.text(left - GAP, at(m) + 4, d.cut(said(m), left - GAP), { at: 'end' })
  }
  const count = chart.rows.length
  const slot = plot / count
  const middle = (i: number) => left + slot * (i + 0.5)

  /* The rows' names, as many as stand side by side. */
  const widest = Math.min(96, Math.max(...chart.rows.map((n) => look.wide(n, SMALL))))
  const every = Math.max(1, Math.ceil((widest + GAP) / slot))
  for (let i = 0; i < count; i += every) {
    const word = d.cut(chart.rows[i] ?? '', Math.min(96, slot * every - 4))
    const w = look.wide(word, SMALL)
    d.text(Math.min(width - w / 2, Math.max(w / 2, middle(i))), above + high + 20, word, { at: 'middle' })
  }

  const n = chart.series.length
  if (chart.kind === 'bar') {
    const gap = slot > n * 6 ? 2 : 0
    const w = Math.max(0.5, Math.min(24, (slot * 0.72 - gap * (n - 1)) / n))
    const whole = w * n + gap * (n - 1)
    for (const [i, row] of chart.values.entries())
      for (const [k, v] of row.entries()) {
        if (v === null) continue
        const x = middle(i) - whole / 2 + k * (w + gap)
        d.bar(x, Math.min(at(0), at(v)), w, Math.abs(at(v) - at(0)), hue(k), v < 0 ? 'down' : 'up')
        const word = said(v)
        if (n === 1 && look.wide(word, SMALL) + 4 <= slot)
          d.text(middle(i), v < 0 ? at(v) + 16 : at(v) - 4, word, { at: 'middle', ink: look.ink })
      }
  } else if (chart.kind === 'stacked') {
    const w = Math.max(0.5, Math.min(24, slot * 0.72))
    for (const [i, row] of chart.values.entries()) {
      let up = 0
      let down = 0
      const last = { up: row.findLastIndex((v) => (v ?? 0) > 0), down: row.findLastIndex((v) => (v ?? 0) < 0) }
      for (const [k, v] of row.entries()) {
        if (!v) continue
        const from = v > 0 ? up : down
        const to = from + v
        /* Two pixels of the ground between one part and the next. */
        const space = from === 0 ? 0 : 2
        const y1 = at(Math.max(from, to)) + (v < 0 ? space : 0)
        const h = Math.abs(at(to) - at(from)) - space
        d.bar(middle(i) - w / 2, y1, w, h, hue(k), v > 0 ? (last.up === k ? 'up' : null) : last.down === k ? 'down' : null)
        if (v > 0) up = to
        else down = to
      }
    }
  } else {
    for (let k = 0; k < n; k++) {
      /* An empty cell is a gap, not a zero. */
      const runs: [number, number][][] = [[]]
      for (const [i, row] of chart.values.entries()) {
        const v = row[k]
        if (v === null || v === undefined) runs.push([])
        else runs[runs.length - 1]?.push([middle(i), at(v)])
      }
      for (const run of runs) {
        const a = run[0]
        const z = run[run.length - 1]
        if (!a || !z) continue
        const path = run.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join('')
        if (chart.kind === 'area' && run.length > 1)
          d.parts.push(
            `<path d="${path}L${r(z[0])} ${r(at(Math.max(low, 0)))}L${r(a[0])} ${r(at(Math.max(low, 0)))}Z" fill="${hue(k)}" fill-opacity="0.12"/>`,
          )
        if (run.length > 1)
          d.parts.push(`<path d="${path}" fill="none" stroke="${hue(k)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`)
        /* Its end, or every point where they are few enough to be read as points. */
        for (const [x, y] of count <= 12 ? run : [z])
          d.parts.push(`<circle cx="${r(x)}" cy="${r(y)}" r="4" fill="${hue(k)}" stroke="${look.ground}" stroke-width="2"/>`)
      }
    }
  }
  return above + high + 28
}

/** Bars across, one row under another, where the names are long. */
function across(chart: Chart, look: Look, d: Pen, width: number, top: number, said: Say, hue: Hue): number {
  const n = chart.series.length
  const names = Math.min(width * 0.36, Math.max(...chart.rows.map((s) => look.wide(s, SMALL)))) + GAP
  const words = Math.max(...chart.values.flat().map((v) => (v === null ? 0 : look.wide(said(v), SMALL)))) + GAP
  const { least, most } = spanOf(chart)
  const room = Math.max(40, width - names - words - (least < 0 ? words : 0))
  const zero = names + (least < 0 ? words : 0) + (least < 0 ? (-least / (most - least || 1)) * room : 0)
  const scale = room / (most - least || 1)
  const thick = n > 1 ? 12 : 16
  const tall = n * thick + (n - 1) * 2
  let y = top
  for (const [i, row] of chart.values.entries()) {
    d.text(0, y + tall / 2 + 4, d.cut(chart.rows[i] ?? '', names - GAP), { ink: look.ink })
    for (const [k, v] of row.entries()) {
      if (v === null) continue
      const at = y + k * (thick + 2)
      const w = Math.abs(v) * scale
      d.bar(v < 0 ? zero - w : zero, at, w, thick, hue(k), v < 0 ? 'left' : 'right')
      d.text(v < 0 ? zero - w - 4 : zero + w + 4, at + thick / 2 + 4, said(v), v < 0 ? { at: 'end' } : {})
    }
    y += tall + 12
  }
  d.rule(zero, top - 4, zero, y - 8, look.muted)
  return y
}

/** A ring, and beside it what each part is, how much, and what share. */
function pie(chart: Chart, look: Look, d: Pen, width: number, top: number, said: Say, hue: Hue): number {
  let parts = chart.values.map((v, i) => ({ name: chart.rows[i] ?? '', n: v[0] ?? 0 })).filter((p) => p.n > 0)
  if (parts.length > MOST_SERIES) {
    /* Largest first, and the rest as one: a ninth colour is one nobody tells from the others. */
    parts = parts.toSorted((a, b) => b.n - a.n)
    const rest = parts.slice(MOST_SERIES - 1)
    parts = [...parts.slice(0, MOST_SERIES - 1), { name: look.other, n: rest.reduce((n, p) => n + p.n, 0) }]
  }
  const all = parts.reduce((n, p) => n + p.n, 0)
  const size = width < 480 ? 128 : 184
  const list = parts.length * 24
  const tall = Math.max(size, list)
  const cx = size / 2
  const cy = top + tall / 2
  const R = size / 2
  const hole = R * 0.6
  const point = (a: number, k: number) => `${r(cx + k * Math.sin(a))} ${r(cy - k * Math.cos(a))}`
  let from = 0
  for (const [i, p] of parts.entries()) {
    const to = from + (p.n / all) * 2 * Math.PI
    if (parts.length === 1)
      d.parts.push(
        `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r((R + hole) / 2)}" fill="none" stroke="${hue(i)}" stroke-width="${r(R - hole)}"/>`,
      )
    else {
      const big = to - from > Math.PI ? 1 : 0
      d.parts.push(
        `<path d="M${point(from, R)}A${r(R)} ${r(R)} 0 ${big} 1 ${point(to, R)}L${point(to, hole)}A${r(hole)} ${r(hole)} 0 ${big} 0 ${point(from, hole)}Z" fill="${hue(i)}" stroke="${look.ground}" stroke-width="2" stroke-linejoin="round"/>`,
      )
    }
    from = to
  }
  const x = size + 24
  const shares = parts.map((p) => `${look.say(Math.round((p.n / all) * 1000) / 10)}%`)
  const sums = parts.map((p) => said(p.n))
  const share = Math.max(...shares.map((s) => look.wide(s, SMALL)))
  const sum = Math.max(...sums.map((s) => look.wide(s, SMALL)))
  /* The numbers beside the names, not across the picture from them. */
  const name = Math.min(width - x - 12 - sum - share - 24, Math.max(...parts.map((p) => look.wide(p.name, SMALL))))
  let y = top + (tall - list) / 2 + 16
  for (const [i, p] of parts.entries()) {
    d.parts.push(`<rect x="${r(x)}" y="${r(y - 8)}" width="8" height="8" rx="2" fill="${hue(i)}"/>`)
    d.text(x + 12, y, d.cut(p.name, name), { ink: look.ink })
    d.text(x + 12 + name + 12 + sum, y, sums[i] ?? '', { at: 'end', ink: look.ink })
    d.text(x + 12 + name + 12 + sum + 12 + share, y, shares[i] ?? '', { at: 'end' })
    y += 24
  }
  return top + tall + 4
}
