/**
 * A written document downloaded.
 *
 * Markdown and HTML are the server's (`GET /api/files/:id/export`), made by
 * the converter an agent's Markdown comes from, and saved here under the
 * name the server gives. A PDF is the browser's printing (`print.ts`): from
 * the document's page, the body as it is drawn; from a row, where nothing
 * is drawn, the server's page, printed in a window opened on the press.
 */
import { apiFile } from './api.js'
import { printAsPdf } from './print.js'

export type DocFormat = 'md' | 'pdf' | 'html'

/** Handed to the browser to save, as a link with `download` is. */
export function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  /* Long enough for the browser to have taken it. */
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const exported = (id: string, format: 'md' | 'html') => apiFile(`/files/${id}/export?format=${format}`)

/*
 * What the server's page is made of (`server/src/docHtml.ts`), and all a
 * printed copy keeps of it. Anything else is dropped with what it holds
 * when it can hold something that runs or loads, and is its contents
 * otherwise; an attribute not named here goes.
 */
const DROPPED = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'template',
  'noscript',
  'svg',
  'math',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'video',
  'audio',
  'source',
  'track',
  'picture',
  'canvas',
])
const KEPT: Record<string, readonly string[]> = {
  p: [],
  br: [],
  strong: [],
  em: [],
  s: [],
  u: [],
  code: ['class'],
  pre: [],
  a: ['href'],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  blockquote: [],
  div: ['class', 'data-tone'],
  span: ['class'],
  details: ['open'],
  summary: [],
  hr: [],
  ul: [],
  ol: ['start'],
  li: [],
  table: [],
  thead: [],
  tbody: [],
  tr: [],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
  figure: [],
  figcaption: [],
  img: ['src', 'alt'],
}
const HREF = /^(https?:|mailto:)/i
const SRC = /^data:image\/(png|jpeg|gif|webp);/i

/**
 * The server's page, kept to what it is made of before it is printed.
 *
 * Its words are escaped where it is made, and parsing it runs nothing. But
 * printing writes it into a window of the app's own origin, so a fault in
 * that escaping would run there as the app: the page's own policy stays
 * behind in the file. So the window forbids scripts itself (`print.ts`),
 * and this keeps only the elements and attributes the page is written
 * with — no handler, no style, a link only to the web or mail, a picture
 * only as the bytes of one of the four every browser draws.
 */
export function allowListed(root: Element): Element {
  const walk = (parent: Element) => {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) continue
      if (child.nodeType !== Node.ELEMENT_NODE) {
        child.remove()
        continue
      }
      const el = child as Element
      const tag = el.localName
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || DROPPED.has(tag)) {
        el.remove()
        continue
      }
      walk(el)
      const kept = KEPT[tag]
      if (!kept) {
        el.replaceWith(...el.childNodes)
        continue
      }
      for (const { name, value } of [...el.attributes]) {
        const ok = kept.includes(name) && (name === 'href' ? HREF.test(value.trim()) : name === 'src' ? SRC.test(value.trim()) : true)
        if (!ok) el.removeAttribute(name)
      }
      if (tag === 'img' && !el.hasAttribute('src')) el.remove()
    }
  }
  walk(root)
  for (const { name } of [...root.attributes]) root.removeAttribute(name)
  return root
}

/**
 * Saved as Markdown or HTML, or printed from the server's page. Called on
 * the press: the PDF's window is opened before anything is asked, or a
 * browser takes it for a popup nobody asked for.
 */
export async function downloadDoc(doc: { id: string; name: string }, format: DocFormat): Promise<void> {
  if (format === 'pdf') {
    const w = window.open('', '_blank')
    if (!w) return
    w.opener = null
    try {
      const { blob } = await exported(doc.id, 'html')
      /* Parsed, which runs nothing, and kept to what the page is made of
         before it is written into the print window (`allowListed`). */
      const page = new DOMParser().parseFromString(await blob.text(), 'text/html')
      const facts = (page.querySelector('p.facts')?.textContent ?? '').split(' · ').filter(Boolean)
      const article = page.querySelector('article')
      printAsPdf({ title: doc.name, facts, body: article ? allowListed(article) : null }, w)
    } catch (e) {
      w.close()
      throw e
    }
    return
  }
  const { blob, name } = await exported(doc.id, format)
  save(blob, name ?? `${doc.name}.${format}`)
}
