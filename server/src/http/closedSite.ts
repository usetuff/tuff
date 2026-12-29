import { createHash, timingSafeEqual } from 'node:crypto'
import type { Context, MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { attempt, clientOf } from './limits.js'
import { closedSitePass } from './closedSitePass.js'

/**
 * The whole site behind one password.
 *
 * With `SITE_PASSWORD` set, nothing is answered until a browser has given
 * it: not a page, a file, the API or a socket. Only `/health` stays open,
 * for the host. Without it, which is production, this does nothing.
 *
 * A form and a cookie rather than the browser's own password box: that box
 * answers in the `Authorization` header, which is where the app puts its
 * session, so the two would take turns signing each other out.
 *
 * It says who may look, never who somebody is. Behind it a person signs in
 * as they would anywhere, and `can` decides what they may do.
 */
const COOKIE = 'tracker_site'
const NINETY_DAYS = 90 * 86_400
/** Where the form posts. Read here and nowhere else, only while the site is closed. */
const DOOR = '/closed'

const digest = (s: string) => createHash('sha256').update(s).digest()
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

function cookieOf(c: Context): string {
  for (const part of (c.req.header('cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === COOKIE) return part.slice(at + 1).trim()
  }
  return ''
}

/**
 * Where to go once in: a path of this site and nothing else. Resolved as a
 * browser would, so `//elsewhere`, `/\elsewhere` and a whole address all
 * come to the front page.
 */
export function wayBack(to: string): string {
  const here = 'http://here.invalid'
  try {
    const at = new URL(to, here)
    if (!to.startsWith('/') || at.origin !== here) return '/'
    const path = `${at.pathname}${at.search}`
    return path.startsWith('//') || at.pathname === DOOR ? '/' : path
  } catch {
    return '/'
  }
}

const escaped = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/* Drawn here, as the digest's page is (`routes.ts`): the bundle that holds
   the product's words is behind this door too. */
const pageOf = (to: string, said = '') =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Tuff</title>` +
  `<body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">` +
  `<form method="post" action="${DOOR}" style="max-width:320px;margin:80px auto;background:#fff;border-radius:16px;padding:32px;font-size:16px;line-height:1.5;color:#3a3a3c">` +
  `<label for="password" style="display:block;font-weight:600;color:#1d1d1f;padding-bottom:16px">Enter the password to open this site</label>` +
  `<input type="hidden" name="to" value="${escaped(to)}">` +
  `<input id="password" name="password" type="password" autocomplete="current-password" required autofocus style="box-sizing:border-box;width:100%;font:inherit;padding:8px 12px;border:1px solid #c7c7cc;border-radius:12px">` +
  `<p role="alert" style="margin:0;min-height:24px;padding:8px 0;font-size:14px;color:#c9302c">${escaped(said)}</p>` +
  `<button type="submit" style="font:inherit;font-weight:500;background:#0066d6;color:#fff;border:0;border-radius:999px;padding:12px 24px;cursor:pointer">Open</button>` +
  `</form></body></html>`

const HEADERS: Record<string, string> = {
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex',
}

function page(c: Context, status: 403 | 413 | 429, to: string, said?: string) {
  for (const [k, v] of Object.entries(HEADERS)) c.header(k, v)
  return c.html(pageOf(to, said), status)
}

/** Few kilobytes: a password and an address. */
const small = bodyLimit({ maxSize: 16 * 1024, onError: (c) => page(c, 413, '/') })

async function door(c: Context, password: string): Promise<Response> {
  const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>)
  const to = wayBack(typeof form.to === 'string' ? form.to : '/')
  /* Ten wrong in a quarter of an hour from one address, and a hundred from
     everywhere: one password for the whole site is worth guessing at from
     many machines at once. The cookie already given goes on working. */
  const one = await attempt(`fail:site:${clientOf(c)}`, 10, 900)
  const all = one.ok ? await attempt('fail:site', 100, 900) : one
  if (!one.ok || !all.ok) return page(c, 429, to, 'Too many tries. Wait 15 minutes and try again.')
  if (typeof form.password !== 'string' || !same(form.password, password)) return page(c, 403, to, 'Wrong password. Try again.')
  await Promise.all([one.right(), all.right()])
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  c.header('set-cookie', `${COOKIE}=${closedSitePass(password)}; Path=/; Max-Age=${NINETY_DAYS}; HttpOnly; SameSite=Lax${secure}`)
  c.header('cache-control', 'no-store')
  return c.redirect(to, 303)
}

export const closedSite: MiddlewareHandler = async (c, next) => {
  const password = process.env.SITE_PASSWORD ?? ''
  if (!password || c.req.path === '/health') return next()
  const pass = closedSitePass(password)
  /* What the server asks of itself carries the same pass — `fromInside`. */
  if (same(cookieOf(c), pass) || same(c.req.header('x-site-pass') ?? '', pass)) {
    await next()
    /* A copy of the site is not the site: no search engine keeps it. */
    c.header('x-robots-tag', 'noindex')
    return
  }
  if (c.req.path === DOOR && c.req.method === 'POST') {
    let answer: Response | undefined
    const refused = await small(c, async () => {
      answer = await door(c, password)
    })
    return refused ?? answer
  }
  const asksForAPage = c.req.method === 'GET' && (c.req.header('accept') ?? '').includes('text/html')
  if (!asksForAPage) {
    /* 403 and not 401: a 401 is how the app learns its session ended. */
    c.header('cache-control', 'no-store')
    return c.json({ error: { code: 'closed' } }, 403)
  }
  const at = new URL(c.req.url)
  return page(c, 403, wayBack(`${at.pathname}${at.search}`))
}
