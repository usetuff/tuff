import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inlineScripts, pageHeaders } from '../shared-schema/src/headers.js'
import { HEARD, TONGUE_CODES, written, type Tongue } from './src/data/tongues.js'

// Proxy to the server so that there is no CORS and cookies and headers behave
// the same as they do in production behind one domain.
const proxy = {
  '/api': 'http://localhost:8787',
  '/ws': { target: 'ws://localhost:8787', ws: true },
  '/auth': 'http://localhost:8787',
  /* An agent signing in from elsewhere, and its MCP server — the page that
     asks, `/oauth/authorize`, is the app's and not proxied. */
  '/oauth/register': 'http://localhost:8787',
  '/oauth/token': 'http://localhost:8787',
  '/.well-known/oauth': 'http://localhost:8787',
  '/mcp': 'http://localhost:8787',
  /* A board's own MCP server; the board's page is the app's. */
  '^/b/[0-9A-Za-z]+/mcp$': 'http://localhost:8787',
  /* The link at the foot of a digest — `docs/specs/notifications.md`. */
  '/digest/off': 'http://localhost:8787',
  /* A room's incoming webhooks, at the address its settings show. */
  '/hooks/rooms': 'http://localhost:8787',
  /* And the ones that create tasks. */
  '/hooks/tasks': 'http://localhost:8787',
}

/*
 * The headers production sends, on the built app the browser tests run
 * against — so a policy that would refuse something the app does fails a
 * test here instead of a page in production. `shared-schema/src/headers.ts`.
 */
function guarded(): Record<string, string> {
  try {
    const page = readFileSync(new URL('./dist/index.html', import.meta.url), 'utf8')
    return pageHeaders({
      scriptHashes: inlineScripts(page).map((s) => `sha256-${createHash('sha256').update(s).digest('base64')}`),
      production: false,
    })
  } catch {
    return {}
  }
}

/*
 * Your own server's page is the app's alone.
 * What a link to usetuff.com unfurls as — its headline, its
 * price, its picture — and Safari's offer of the App Store app, which talks
 * only to usetuff.com, are the site's. A tree without `cloud/` is the
 * community edition, and they come out of `index.html` here, as `pnpm web`
 * serves it and as it is built; the service's page is left as written.
 */
const service = existsSync(new URL('./src/cloud', import.meta.url))
function ownServerPage(): Plugin {
  return {
    name: 'own-server-page',
    transformIndexHtml: (html) =>
      service
        ? html
        : html
            .replace(/[ \t]*<meta (?:property="og:[^"]*"|name="twitter:[^"]*"|name="apple-itunes-app")[^>]*>\n?/g, '')
            .replace(/<meta name="description" content="[^"]*"/, '<meta name="description" content="Tasks, chat and docs for a team and its AI agents."'),
  }
}

/*
 * Mermaid, SheetJS and mammoth, and everything only they use, under
 * `assets/later/`, and
 * KaTeX too, with its stylesheet and its fonts.
 *
 * The service worker keeps every file the bundles name, by following the
 * names they carry (`public/sw.js`), so a window opened offline is the app.
 * Mermaid is the largest thing in the build and most people never draw a
 * diagram; kept the same way, every deploy would send it to every device.
 * The worker follows names in `assets/` and not below it, so the chunks
 * here are fetched when a diagram is drawn and not before.
 *
 * Which modules those are is worked out from the graph: reached from
 * `data/diagram.ts`, `data/sheet.ts` or `data/word.ts`, and not from any
 * entry without passing through one of them. A chunk all of whose modules
 * are such goes here; anything shared with the app stays where it was, and
 * is kept as it always was. A workbook or a Word file opened offline is
 * not previewed, which the window says; it is still there to save.
 */
const LATER = /\/src\/data\/(diagram|sheet|word|formula)\.ts$/
let later = new Set<string>()
function laterChunks(): Plugin {
  return {
    name: 'later-chunks',
    apply: 'build',
    buildEnd() {
      const ids = [...this.getModuleIds()]
      const roots = ids.filter((id) => LATER.test(id))
      if (roots.length === 0) return
      const walk = (from: string[], stop: string[] = []) => {
        const seen = new Set<string>()
        const next = [...from]
        while (next.length) {
          const id = next.pop()!
          if (stop.includes(id) || seen.has(id)) continue
          seen.add(id)
          const info = this.getModuleInfo(id)
          if (info) next.push(...info.importedIds, ...info.dynamicallyImportedIds)
        }
        return seen
      }
      const app = walk(
        ids.filter((id) => this.getModuleInfo(id)?.isEntry),
        roots,
      )
      later = new Set([...walk(roots)].filter((id) => !app.has(id)))
    },
  }
}

/*
 * The reader's words, asked for with the app rather than after it.
 *
 * `data/words.ts` fetches a language's chunk only once the app's own
 * chunk has run, so every reader not in English waited one round trip
 * more before the first paint. A small script in the page chooses the
 * language as `tongue()` does — the choice this device kept when it is
 * written, else the browser's language when it is heard — and adds a
 * `modulepreload` for that language's chunk, by the hashed name this build
 * gave it. Only where the app speaks the person's choice: a public page of
 * the site (`/`, `/fr`, `/pt` with nobody signed in, and the pages
 * `SITE_PAGE` in `data/words.ts` names) is in its address's language and
 * asks for nothing. A wrong guess costs one fetch, never a wrong word: the
 * words are still chosen by `data/words.ts`. `docs/specs/languages.md`.
 */
function wordsAhead(): Plugin {
  return {
    name: 'words-ahead',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const files: Record<string, string[]> = {}
        for (const chunk of Object.values(ctx.bundle ?? {})) {
          if (chunk.type !== 'chunk') continue
          const t = chunk.facadeModuleId?.match(/\/src\/words\/([\w-]+)\/index\.ts$/)?.[1]
          if (t && written(t as Tongue)) files[t] = [chunk.fileName, ...chunk.imports].map((f) => `/${f}`)
        }
        if (!Object.keys(files).length) return html
        const source = readFileSync(new URL('./src/data/words.ts', import.meta.url), 'utf8')
        const site = /^const SITE_PAGE = (\/.*\/)$/m.exec(source)?.[1]
        if (!site) throw new Error('words-ahead: SITE_PAGE is not where data/words.ts kept it')
        /* A page of the site in another language — `/fr/…`, `/zh-CN/…` — and its front door, `/es`. */
        const others = TONGUE_CODES.filter((t) => t !== 'en').join('|')
        const spelled = `/^\\/(${others})\\//`
        const front = `/^\\/(${others})?\\/?$/`
        const script = `
      try {
        (function () {
          var files = ${JSON.stringify(files)}, codes = ${JSON.stringify(TONGUE_CODES)}, heard = ${JSON.stringify(HEARD)}
          var path = location.pathname, signedIn = localStorage.getItem('session') !== null
          if (${site}.test(path) || ${spelled}.test(path) || (!signedIn && ${front}.test(path))) return
          var t = localStorage.getItem('tongue')
          if (codes.indexOf(t) < 0) {
            var parts = String(navigator.language || '').trim().replace(/_/g, '-').toLowerCase().split('-')
            t = parts[0] !== 'zh' ? parts[0] : parts.some(function (p) { return p === 'hant' || p === 'tw' || p === 'hk' || p === 'mo' }) ? 'zh-TW' : 'zh-CN'
            if (heard.indexOf(t) < 0) return
          }
          ;(files[t] || []).forEach(function (href) {
            var link = document.createElement('link')
            link.rel = 'modulepreload'
            link.crossOrigin = ''
            link.href = href
            document.head.appendChild(link)
          })
        })()
      } catch (e) {}
    `
        return [{ tag: 'script', children: script, injectTo: 'head' }]
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), ownServerPage(), laterChunks(), wordsAhead()],
  build: {
    rollupOptions: {
      output: {
        /* What a language's words import — its grammar, and JSX — in a chunk
           of its own that imports nothing. `data/words.ts` waits for the
           language's words before anything else of the app runs; were any of
           this in the app's chunk, the words would wait for the app and the
           app for the words, and the page would never draw.
           `docs/specs/languages.md`, "How the words are fetched". */
        manualChunks: (id) =>
          /\/src\/data\/(grammar|tongues)\.ts$|\/react\/jsx-runtime\.js|react-jsx-runtime\.production\.js|commonjsHelpers/.test(id) ? 'grammar' : undefined,
        /* A language's words under `assets/words/<code>/`, which the service
           worker keeps only for a device that reads it (`public/sw.js`,
           `docs/specs/languages.md`). */
        chunkFileNames: (chunk) => {
          const words = chunk.facadeModuleId?.match(/\/src\/words\/([\w-]+)\/index\.ts$/)?.[1]
          if (words) return `assets/words/${words}/[hash].js`
          /* The public site's words in a language, a file a page — `cloud/words/languages.ts` —
             and whatever only one language's words share, kept with that language's. */
          const site = chunk.facadeModuleId?.match(/\/src\/cloud\/words\/([\w-]+)\/(\w+)\.tsx?$/)
          if (site) return `assets/words/${site[1]}/site-${site[2]}-[hash].js`
          const one = new Set(chunk.moduleIds.map((id) => id.match(/\/src\/(?:cloud\/)?words\/([\w-]+)\//)?.[1] ?? ''))
          if (chunk.moduleIds.length > 0 && one.size === 1 && !one.has('')) return `assets/words/${[...one][0]}/[name]-[hash].js`
          return chunk.moduleIds.length > 0 && chunk.moduleIds.every((id) => later.has(id))
            ? 'assets/later/[name]-[hash].js'
            : 'assets/[name]-[hash].js'
        },
        /* KaTeX's stylesheet — the formula chunk's own — and the fonts it
           names, beside the chunk: fetched with the first formula. */
        assetFileNames: (asset) =>
          asset.names.some((n) => /^formula.*\.css$|^KaTeX_/.test(n))
            ? 'assets/later/[name]-[hash][extname]'
            : 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: { port: 5180, proxy },
  /*
   * The built app, on the same port and behind the same proxy.
   *
   * The browser tests ran against the dev server, which is also compiling
   * modules on demand and holding an HMR socket while it answers every API
   * call. On a slow machine that surface gives way: CI logged twenty
   * `ECONNRESET`s from the proxy and twenty-three tests failed waiting on
   * requests that never came back. Tests of what ships should run against
   * what ships.
   */
  preview: { port: 5180, proxy, headers: guarded() },
})
