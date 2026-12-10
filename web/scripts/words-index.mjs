// Writes `web/src/words/<code>/index.ts` for each language named, or for
// every language with a folder: one import a file of its words, all of
// them in one dictionary — `docs/specs/languages.md`, "Filling a language".
//
//   node web/scripts/words-index.mjs es
//   node web/scripts/words-index.mjs          (every language)
//
// Run after adding a file to a language. Nothing else is read or written.
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WORDS = join(dirname(fileURLToPath(import.meta.url)), '../src/words')
const RESERVED = new Set(['new', 'delete', 'default', 'import', 'export', 'function', 'class', 'in', 'do', 'if', 'for', 'switch', 'case', 'var', 'let', 'const', 'with', 'this'])

const languages = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync(WORDS, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)

for (const lang of languages) {
  const dir = join(WORDS, lang)
  if (!existsSync(dir)) throw new Error(`No folder for ${lang}: make web/src/words/${lang}/ first.`)
  const files = readdirSync(dir)
    .filter((f) => /\.tsx?$/.test(f) && f !== 'index.ts' && f !== 'grammar.ts')
    .map((f) => f.replace(/\.tsx?$/, ''))
    .sort()
  const local = (f) => (RESERVED.has(f) ? `${f}_` : f)
  const text = [
    `/* Every word of this language, by the English file it stands beside — written by`,
    `   \`web/scripts/words-index.mjs\`; run it again after adding a file. \`docs/specs/languages.md\`. */`,
    `import type { Dictionary } from '../../data/words.js'`,
    ...files.map((f) => `import * as ${local(f)} from './${f}.js'`),
    '',
    files.length
      ? `const words: Dictionary = {\n${files.map((f) => (local(f) === f ? `  ${f},` : `  ${f}: ${local(f)},`)).join('\n')}\n}`
      : 'const words: Dictionary = {}',
    '',
    'export default words',
    '',
    `/* Its dates, numbers and lists, which \`data/words.ts\` writes the screens' with — \`data/grammar.ts\`. */`,
    `export { grammar } from './grammar.js'`,
    '',
  ].join('\n')
  writeFileSync(join(dir, 'index.ts'), text)
  console.log(`${lang}: ${files.length} files`)
}
