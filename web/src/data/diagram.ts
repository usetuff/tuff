import mermaid, { type MermaidConfig } from 'mermaid'
import { lookNow } from './theme.js'
import { colour } from './tokenColour.js'

/**
 * A Mermaid block drawn as a picture, in a chunk of its own.
 *
 * Nothing imports this file but the one `import()` in `diagrams.ts`, so
 * mermaid and everything it carries arrive only when a diagram is about to
 * be on screen. What comes back is a picture: the SVG mermaid wrote, made
 * into an image's address. An SVG drawn as an `<img>` runs no script,
 * follows no link and fetches nothing, whatever got into it — the text is
 * somebody else's, so the picture is never put into the page as markup.
 */

/** A diagram, drawn: an image's address and its size. Or why it could not be. */
export type Drawn = { src: string; width: number; height: number; title?: string } | { error: string }

/*
 * What a diagram's own text may not change. Mermaid reads settings from
 * the diagram itself — `%%{init: …}%%` and a front matter — and keeps only
 * its handful of keys from them. These are added: the labels stay text
 * rather than HTML, the sanitiser keeps its own rules, and the look is the
 * product's, so a diagram follows the theme rather than its author's.
 */
const SECURE = [
  'secure',
  'securityLevel',
  'startOnLoad',
  'maxTextSize',
  'maxEdges',
  'suppressErrorRendering',
  'htmlLabels',
  'dompurifyConfig',
  'arrowMarkerAbsolute',
  'theme',
  'themeVariables',
  'themeCSS',
  'darkMode',
  'fontFamily',
  'altFontFamily',
  'look',
  'handDrawnSeed',
  'legacyMathML',
  'forceLegacyMathML',
  'deterministicIds',
  'deterministicIDSeed',
  'logLevel',
]

function settings(dark: boolean): MermaidConfig {
  const c = (token: string, light: string, night: string) => colour(token, dark ? night : light)
  const ink = c('--ink', '#1d1d1f', '#f5f5f7')
  const muted = c('--ink-3', '#86868b', '#8e8e93')
  const ground = c('--sunken', '#ececee', '#0d0d0d')
  const card = c('--surface', '#ffffff', '#242424')
  const edge = c('--line-strong', '#d2d2d7', '#48484a')
  const accent = c('--accent', '#007aff', '#0a84ff')
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'system-ui, sans-serif'
  /*
   * Mermaid's own shadow is a hard grey smudge down and to the right; a
   * card here lifts off its ground with a soft one straight down, and at
   * night with none — a shadow on near-black reads as dirt, the border
   * carries the shape. An edge's word sits on a patch of the ground with
   * room round it, so the line stops short of the word instead of running
   * into its letters: the patch is the label's own box, widened by a
   * stroke of the same colour.
   */
  const lift = dark ? 'none' : 'drop-shadow(0 1px 1px rgba(0,0,0,0.04)) drop-shadow(0 2px 6px rgba(0,0,0,0.06))'
  const shapes = '.node rect, .node polygon, .node circle, .node ellipse, .node path, .actor, .note, .cluster rect'
  /* Neo's own rules name the look on the node, and outrank plain ones. */
  const neo =
    '[data-look="neo"].node rect, [data-look="neo"].node polygon, [data-look="neo"].node circle, [data-look="neo"].node .outer-path, [data-look="neo"].cluster rect'
  const css = [
    `${shapes} { filter: ${lift}; stroke-width: 1px; }`,
    `${neo} { stroke: ${edge}; fill: ${card}; filter: ${lift}; stroke-width: 1px; }`,
    `.flowchart-link, .edgePath .path, .transition, .relation { stroke-width: 1.5px; }`,
    `.edgeLabel rect.background { fill: ${ground}; stroke: ${ground}; stroke-width: 12px; stroke-linejoin: round; opacity: 1; }`,
    `.edgeLabel, .edgeLabel text, .edgeLabel tspan { fill: ${muted}; color: ${muted}; }`,
    `.marker, .arrowheadPath { fill: ${muted}; stroke: ${muted}; }`,
  ].join('\n')
  return {
    startOnLoad: false,
    /* Labels sanitised, `click` and its callbacks off, links kept from
       running script. `sandbox` would draw into a `data:` frame, which the
       app's policy refuses (`frame-src 'self' blob:`), and gives nothing
       the picture does not: what comes back is shown as an image. */
    securityLevel: 'strict',
    /* Labels as SVG text, not HTML inside a foreignObject. */
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    /* An error is ours to say, as a line under the code — not mermaid's
       bomb drawn into the page. */
    suppressErrorRendering: true,
    secure: SECURE,
    logLevel: 'fatal',
    /* Dagre, as GitHub draws: ELK, mermaid 12's default, is a further
       1.5 MB for a flowchart. A diagram may still ask for ELK itself. */
    layout: 'dagre',
    /* Mermaid 12's own look, "neo", restyled below. Its "classic" look
       left copies of the nodes at the origin while it measured, so the
       picture's frame began left of and above the drawing and cut its
       right and bottom off. */
    theme: 'base',
    darkMode: dark,
    fontFamily: font,
    themeCSS: css,
    themeVariables: {
      darkMode: dark,
      fontFamily: font,
      fontSize: '14px',
      background: ground,
      primaryColor: card,
      primaryTextColor: ink,
      primaryBorderColor: edge,
      secondaryColor: ground,
      tertiaryColor: card,
      lineColor: muted,
      textColor: ink,
      noteTextColor: ink,
      noteBorderColor: edge,
      clusterBkg: ground,
      clusterBorder: edge,
      titleColor: ink,
      edgeLabelBackground: ground,
      actorBkg: card,
      actorBorder: edge,
      actorTextColor: ink,
      signalColor: ink,
      signalTextColor: ink,
      labelTextColor: ink,
      git0: accent,
    },
  }
}

/*
 * One diagram at a time. `initialize` is global, and a light diagram drawn
 * while a dark one is half done would take its colours.
 */
let queue: Promise<unknown> = Promise.resolve()
let set: string | null = null
let made = 0

/** A block's words as a picture, in the theme given. Never throws: a diagram that cannot be drawn says why. */
export function draw(code: string, dark: boolean): Promise<Drawn> {
  const run = queue.then(() => drawNow(code, dark))
  queue = run.catch(() => {})
  return run
}

async function drawNow(code: string, dark: boolean): Promise<Drawn> {
  const look = lookNow()
  if (set !== look) {
    mermaid.initialize(settings(dark))
    set = look
  }
  /* Drawn out of sight first: mermaid measures its words in the page, so
     it needs a place in it, and the reader sees only the finished picture. */
  const stage = document.createElement('div')
  stage.setAttribute('aria-hidden', 'true')
  stage.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;visibility:hidden;pointer-events:none;contain:layout style'
  document.body.appendChild(stage)
  const id = `tuff-diagram-${++made}`
  try {
    const { svg } = await mermaid.render(id, code, stage)
    return picture(svg, stage)
  } catch (e) {
    return { error: said(e) }
  } finally {
    stage.remove()
    document.getElementById(id)?.remove()
    document.getElementById(`d${id}`)?.remove()
  }
}

/** What went wrong, in a line: mermaid's first, without the pointer at the column. */
function said(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  const first = text.split('\n').find((l) => l.trim()) ?? ''
  return first.trim().replace(/:$/, '').slice(0, 160)
}

/*
 * What an SVG may hold that does something: script, a handler, a link, a
 * frame, a reference to something outside it. None of it would run in an
 * `<img>`; it is taken out as well, so nothing that can is ever held.
 */
const ACTIVE = 'script, iframe, object, embed, a, use[href]:not([href^="#"]), use[*|href]:not([*|href^="#"]), animate, set, image'

function scrub(svg: Element) {
  for (const el of [...svg.querySelectorAll(ACTIVE)]) {
    if (el.localName === 'a') el.replaceWith(...el.childNodes)
    else el.remove()
  }
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const value = a.value.trim().toLowerCase()
      if (a.name.toLowerCase().startsWith('on')) el.removeAttribute(a.name)
      else if ((a.localName === 'href' || a.localName === 'src') && !value.startsWith('#')) el.removeAttribute(a.name)
      else if (/javascript:|vbscript:|data:text\/html/.test(value)) el.removeAttribute(a.name)
    }
  }
}

/** Room round the drawing inside its frame, as mermaid leaves it. */
const ROOM = 8

/** Mermaid's SVG as an image's address, at the size its drawing says. */
function picture(markup: string, stage: HTMLElement | null = null): Drawn {
  /* Read as HTML, which is how mermaid wrote it — an `&nbsp;` in a label
     is no XML — into a document that is never shown, so nothing in it
     runs or loads; and written back out as XML, which an image needs. */
  const svg = new DOMParser().parseFromString(markup, 'text/html').querySelector('svg')
  if (!svg) return { error: '' }
  scrub(svg)
  /* The frame, measured again on the picture as it will be shown. The one
     mermaid wrote was measured mid-draw, on the drawing with parts it then
     takes away, and came out half a node left of and above it — the
     picture lost its right and bottom edges. The scrubbed copy is put in
     the hidden stage for the measure and taken out at once: nothing in it
     can act (above), and its styles are its own element's. */
  if (stage) {
    const copy = document.importNode(svg, true) as unknown as SVGSVGElement
    stage.appendChild(copy)
    try {
      const b = copy.getBBox()
      if (b.width > 0 && b.height > 0)
        svg.setAttribute('viewBox', `${b.x - ROOM} ${b.y - ROOM} ${b.width + 2 * ROOM} ${b.height + 2 * ROOM}`)
    } catch {
      /* Mermaid's frame stands. */
    } finally {
      copy.remove()
    }
  }
  const box = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  const width = Math.ceil(box[2] ?? 0)
  const height = Math.ceil(box[3] ?? 0)
  if (!(width > 0 && height > 0)) return { error: '' }
  /* Its own size, rather than mermaid's "the width of whatever holds me":
     an image has none to inherit, and the page reserves the size given. */
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.style.removeProperty('max-width')
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  return { src, width, height }
}
