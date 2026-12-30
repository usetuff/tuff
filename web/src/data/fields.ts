/**
 * The lines on the screen a file can be put on, so a picture marked up in
 * the lightbox has somewhere to go. Kept by
 * `useAttach`, whose clip is where each one stands.
 */
type Field = { at: () => HTMLElement | null; add: (files: readonly File[]) => unknown }
const fields = new Set<Field>()

export function offerField(f: Field): () => void {
  fields.add(f)
  return () => fields.delete(f)
}

const depth = (el: Element | null): number => {
  let n = 0
  for (let at = el; at; at = at.parentElement) n++
  return n
}

/**
 * The line that answers a picture: the one nearest to it on the page. A
 * picture in a thread is answered in that thread, one in a room in the
 * room, one in a task's description in a comment. Of two as near, the first.
 */
export function fieldNear(from: Element): Field | null {
  let best: { f: Field; el: HTMLElement; near: number } | null = null
  for (const f of fields) {
    const el = f.at()
    /* A clip not on the screen: a screen kept behind another, a drawer shut. */
    if (!el?.isConnected || !el.parentElement?.offsetParent || el.closest('[inert]')) continue
    let common: Element | null = el
    while (common && !common.contains(from)) common = common.parentElement
    if (!common || common === document.body || common === document.documentElement) continue
    const near = depth(common)
    if (!best || near > best.near || (near === best.near && el.compareDocumentPosition(best.el) & Node.DOCUMENT_POSITION_FOLLOWING))
      best = { f, el, near }
  }
  return best?.f ?? null
}

/** The hand on that line, with the line in view. */
export function goToField(f: Field): void {
  let at = f.at()?.parentElement ?? null
  while (at) {
    const line = at.querySelector<HTMLElement>('[contenteditable="true"], textarea, input:not([type="file"])')
    if (line) {
      line.scrollIntoView({ block: 'nearest' })
      line.focus({ preventScroll: true })
      return
    }
    at = at.parentElement
  }
}
