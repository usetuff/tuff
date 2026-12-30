/*
 * A token's colour as `#rrggbb`, read through an element of its own: the
 * theme's own values, whatever their spelling. One element per token, and
 * no transition on it. A single probe whose colour was changed token after
 * token read back the colour it started from — the app eases `color` —
 * so on the dark theme every token came back as the first one, the ink,
 * and a diagram was white boxes with white words on them.
 */
export function colour(token: string, fallback: string): string {
  const probe = document.createElement('span')
  probe.style.cssText = `position:absolute;visibility:hidden;transition:none;color:${fallback};color:var(${token})`
  document.body.appendChild(probe)
  const seen = getComputedStyle(probe).color
  probe.remove()
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(seen)
  if (!m) return fallback
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`
}
