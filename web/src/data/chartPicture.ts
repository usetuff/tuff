import { CODE as W } from '../words/code.js'
import { drawChart, HUES, readChart } from './chart.js'
import type { Drawn } from './diagram.js'
import { colour } from './tokenColour.js'
import { number } from './words.js'

/**
 * A `chart` block as a picture. What
 * `chart.ts` works out, in the page's colours and the reader's numbers; a
 * chunk of its own, asked for by the first chart that comes near the screen.
 */

let ruler: CanvasRenderingContext2D | null = null

/** Never throws: a table that is no chart says why. */
export function draw(code: string, dark: boolean, narrow: boolean): Promise<Drawn> {
  const chart = readChart(code)
  if ('why' in chart) {
    const said = {
      kind: () => W.chartKind,
      rows: () => W.chartRows,
      many: () => W.chartMany,
      below: () => W.chartBelow,
      number: () => W.chartNumber('cell' in chart ? chart.cell : ''),
    }[chart.why]()
    return Promise.resolve({ error: said })
  }
  const c = (token: string, light: string, night: string) => colour(token, dark ? night : light)
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'system-ui, sans-serif'
  ruler ??= document.createElement('canvas').getContext('2d')
  const { svg, width, height } = drawChart(
    chart,
    {
      ground: c('--sunken', '#ececee', '#0d0d0d'),
      ink: c('--ink', '#1d1d1f', '#f5f5f7'),
      muted: c('--ink-3', '#68686c', '#85858c'),
      /* The page's own line is a wash of ink, and a token is read here without how much of it there is. */
      rule: dark ? '#303034' : '#d2d2d7',
      hues: dark ? HUES.dark : HUES.light,
      font,
      say: (n) => number(n, { max: Math.abs(n) < 1 ? 4 : 2 }),
      other: W.chartOther,
      wide: (text, size, bold) => {
        if (!ruler) return text.length * size * 0.6
        ruler.font = `${bold ? 600 : 400} ${size}px ${font}`
        return ruler.measureText(text).width
      },
    },
    /* A phone's column: drawn for it, not a wide one shrunk until its words cannot be read. */
    narrow ? 320 : 640,
  )
  return Promise.resolve({ src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width, height, title: chart.title })
}
