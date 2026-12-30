import { isPalette, LOOKS, type Palette } from './palettes.js'

/**
 * Which theme, and who decided.
 *
 * The machine's is one of the answers and the first of them. A switch with only light and dark takes the
 * choice away from the machine for ever: somebody who turns their laptop dark
 * at sunset would have to come back here and do it again. "System" is the
 * default and the way back to it.
 *
 * The value lives on the device. It is not a workspace setting — two people
 * in one workspace do not have to agree about it, and a theme that travelled
 * with the account would follow somebody from a dark room to a bright one.
 */
export type Theme = 'system' | 'light' | 'dark' | Palette

const KEY = 'theme'

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' || isPalette(v) ? v : 'system'
  } catch {
    return 'system'
  }
}

/** What the machine says, for when nobody has said anything else. */
function fromSystem(): 'light' | 'dark' {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Light or dark, whichever theme it is: a palette is one of the two. */
export const baseOf = (theme: Theme): 'system' | 'light' | 'dark' => (theme === 'system' ? theme : LOOKS[theme].base)

/**
 * A page that is dark whatever the reader chose — signing up, a link from a
 * letter, the site. The palette comes off with it: it would paint those
 * pages in the reader's colours. Hands back the way to put both back.
 */
export function wearDark(): () => void {
  const root = document.documentElement
  const { theme, palette } = root.dataset
  delete root.dataset.palette
  root.dataset.theme = 'dark'
  return () => {
    if (theme) root.dataset.theme = theme
    else delete root.dataset.theme
    if (palette) root.dataset.palette = palette
  }
}

/** Everything about the page's colours that a drawing made from them depends on. */
export const lookNow = (): string => {
  const { theme, palette } = document.documentElement.dataset
  return palette ?? theme ?? fromSystem()
}

/** Called whenever the page's colours change. */
export function watchLook(onChange: () => void): () => void {
  const seen = new MutationObserver(onChange)
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette'] })
  return () => seen.disconnect()
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  if (isPalette(theme)) root.dataset.palette = theme
  else delete root.dataset.palette
  root.dataset.theme = theme === 'system' ? fromSystem() : LOOKS[theme].base
  /*
   * And the window's own bar with it.
   *
   * An installed copy takes its title bar from `theme-color`, and left alone
   * that is whatever the manifest said on the day it was installed — one
   * colour for ever, so a dark app sat under a white bar. Read from the token
   * rather than written twice: the page's ground and the bar above it are one
   * colour, and a second copy of it is a copy that drifts.
   *
   * The shell sets an approximation before the stylesheet arrives, because a
   * bar that corrects itself a beat later is a white flash on every start.
   */
  const canvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()
  if (!canvas) return
  let bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!bar) {
    bar = document.createElement('meta')
    bar.name = 'theme-color'
    document.head.appendChild(bar)
  }
  bar.content = canvas
}

export function writeTheme(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, theme)
  } catch {
    // Blocked storage: the theme still changes, it just will not be
    // remembered — which is better than refusing to change it.
  }
  applyTheme(theme)
}

/**
 * Follow the machine while nobody has overruled it.
 *
 * Without this, choosing "System" and then turning the laptop dark leaves the
 * app light until it is reloaded — the setting says "follow" and it does not.
 */
export function watchSystem(): () => void {
  const media = matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (readTheme() === 'system') applyTheme('system')
  }
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
