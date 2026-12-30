import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { LOOKS, PALETTES } from '../src/data/palettes.js'

/*
 * The colour themes. Their colours are written in
 * the stylesheet, a few again in `data/palettes.ts` for the pictures of
 * them, and the ground once more in `index.html`, which is painted before
 * either arrives. This holds the three together, and the words to the
 * contrast the accessibility spec asks for.
 */
const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

/** The tokens a block sets, by the block's selector, its own nested rules left out. */
function block(selector: string): Record<string, string> {
  const at = css.indexOf(`\n${selector} {`)
  assert.ok(at >= 0, `${selector} is in theme.css`)
  const body = css.slice(css.indexOf('{', at) + 1)
  const out: Record<string, string> = {}
  let deep = 0
  for (const line of body.split('\n')) {
    if (line.includes('{')) deep++
    else if (line.trim() === '}') {
      if (deep === 0) break
      deep--
    } else if (deep === 0) {
      const m = /^\s*(--[\w-]+):\s*([^;]+);/.exec(line)
      if (m) out[m[1]!] = m[2]!
    }
  }
  return out
}

/** What a theme's tokens come to, the way the cascade lays them: light, dark, the palette. */
function tokens(name: keyof typeof LOOKS): Record<string, string> {
  return {
    ...block(':root'),
    ...(LOOKS[name].base === 'dark' ? block(":root[data-theme='dark']") : {}),
    ...(name === 'light' || name === 'dark' ? {} : block(`:root[data-palette='${name}']`)),
  }
}
const value = (t: Record<string, string>, name: string): string => {
  const v = t[name]!
  const ref = /^var\((--[\w-]+)\)$/.exec(v)
  return ref ? value(t, ref[1]!) : v
}

function light(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

test('a picture of a theme is drawn in the colours the theme has', () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    const t = tokens(name as keyof typeof LOOKS)
    for (const key of ['canvas', 'chrome', 'card', 'ink', 'accent'] as const)
      assert.equal(value(t, `--${key}`), look[key], `${name} --${key}`)
  }
})

test('the ground painted before the stylesheet is the theme’s own', () => {
  for (const name of PALETTES) {
    const { base, canvas, chrome } = LOOKS[name]
    assert.ok(html.includes(`${name}: ['${base}', '${canvas}']`), `${name} in the script`)
    const grounds = [...html.matchAll(new RegExp(`html\\[data-palette='${name}'\\] #splash \\{ background-color: (#\\w+)`, 'g'))]
    assert.deepEqual(
      grounds.map((g) => g[1]),
      [canvas, chrome],
      `${name}: a wide window's ground, then a phone's`,
    )
  }
})

test('words are read on every ground they stand on', () => {
  for (const name of PALETTES) {
    const t = tokens(name)
    const at = (a: string, b: string, least: number) => {
      const got = contrast(value(t, a), value(t, b))
      assert.ok(got >= least, `${name}: ${a} on ${b} is ${got.toFixed(2)}, under ${least}`)
    }
    for (const ground of ['--canvas', '--chrome', '--panel', '--card', '--surface', '--control', '--lane']) {
      at('--ink', ground, 7)
      at('--ink-2', ground, 4.5)
    }
    for (const ground of ['--chrome', '--panel', '--card', '--lane']) at('--ink-3', ground, 4.5)
    at('--side-ink', '--canvas', 4.5)
    for (const ground of ['--chrome', '--panel', '--card']) at('--accent', ground, 4.5)
    // The product's own blue is 4.0 under white; a palette is not to be worse.
    at('--on-accent', '--accent', 4)
    at('--on-today', '--today', 3.4)
  }
})
