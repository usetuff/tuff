/*
 * The colour themes, and the little of each that is needed outside the
 * stylesheet.
 *
 * A palette is a light theme or a dark one with other colours: it stands on
 * `data-theme`, which stays `light` or `dark` for everything that asks only
 * that, and names itself in `data-palette`, which `theme.css` answers with
 * its tokens. What is here is what a picture of a theme is drawn with while
 * the page wears another one, and `web/test/palettes.test.ts` holds it to
 * the stylesheet and to `index.html`, so no copy drifts.
 */
export const PALETTES = ['sand', 'sage', 'mint', 'violet', 'ember'] as const
export type Palette = (typeof PALETTES)[number]

export type Look = {
  base: 'light' | 'dark'
  canvas: string
  chrome: string
  card: string
  ink: string
  accent: string
}

export const LOOKS: Record<'light' | 'dark' | Palette, Look> = {
  light: { base: 'light', canvas: '#f5f5f7', chrome: '#ffffff', card: '#ffffff', ink: '#1d1d1f', accent: '#007aff' },
  dark: { base: 'dark', canvas: '#090909', chrome: '#111111', card: '#191919', ink: '#f5f5f7', accent: '#0a84ff' },
  sand: { base: 'light', canvas: '#e3e0d8', chrome: '#f0ede6', card: '#ffffff', ink: '#1f1d19', accent: '#1f1d19' },
  sage: { base: 'light', canvas: '#dde5dd', chrome: '#edf2ec', card: '#ffffff', ink: '#17211b', accent: '#2b6a4c' },
  mint: { base: 'dark', canvas: '#0c0d0d', chrome: '#151616', card: '#1f2120', ink: '#f2f4f3', accent: '#7fdfa2' },
  violet: { base: 'dark', canvas: '#050507', chrome: '#0d0d11', card: '#15151a', ink: '#f4f4f8', accent: '#7569ff' },
  ember: { base: 'dark', canvas: '#110e0c', chrome: '#1a1613', card: '#25201c', ink: '#f7f1ea', accent: '#ff9561' },
}

export const isPalette = (v: unknown): v is Palette => (PALETTES as readonly unknown[]).includes(v)
