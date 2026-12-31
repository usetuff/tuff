/**
 * The agent's Tuff for one run of Antigravity, through the runner, so its
 * token is never on disk. Antigravity reads an MCP server only from a
 * config file, and a header there cannot name an environment variable, so
 * before 0.5.0 the token was written into the run folder's
 * `workspace/.agents/mcp_config.json`. The deny rules that kept the
 * agent's file tools out of that folder match the path as written, letter
 * case and all, and a Mac's disk does not care about case: in 1.5.21 a
 * read of `…/TUFF-RUNNER-…/settings.json` went through (the second review,
 * M1). Antigravity also refuses a config that is a link, so the file
 * cannot be put outside the folder either.
 *
 * So the config names a server on this machine instead — `127.0.0.1`, a
 * port the system picks, and a path of 48 random hex characters — and this
 * forwards what comes to that path to `{server}/mcp` with the token added.
 * Whatever reads the config learns an address that answers only on this
 * machine, only while this run goes, and only as the agent the run already
 * is. Anything to another path is 404. Nothing is kept or logged.
 *
 * A run's room is the runner answering on sockets of the run's own, for
 * every CLI: an upload of a file from the agent's disk, which the runner
 * reads, checks and sends with the token, so the token is in no command the
 * agent runs; and for Claude Code the guard
 * its hook asks about every call, in a folder of its own that the runner
 * watches (`runRoom`).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, watch as fsWatch, lstatSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { HERE, judge, MOST, UNREADABLE } from './guard.js'
import { direct, Refused, upload } from './upload.js'
import { guardKey, NONCE } from './windows.js'

/* What goes up: the MCP transport's own headers. Nothing else of the caller's — its own Authorization least of all. */
const UP = ['content-type', 'accept', 'mcp-session-id', 'mcp-protocol-version', 'last-event-id']
/* What comes back: all but what is about one connection. */
const HOP = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'upgrade',
  /* A sign-in Tuff asks for is not Antigravity's to start: the token is the runner's, and a refusal fails the run. */
  'www-authenticate',
])

/**
 * Start it for `target` (the agent's MCP address, `mcpUrl(server)`) and
 * `token`. Answers `{ ready, close }`: `ready` resolves to the address to
 * write into the config, or rejects when nothing could listen.
 */
export function tuffProxy(target, token) {
  const secret = randomBytes(24).toString('hex')
  const up = new URL(target)
  const send = up.protocol === 'https:' ? httpsRequest : httpRequest
  const open = new Set()
  const want = Buffer.from(`/${secret}/mcp`)
  /* The path compared in constant time, so how long a 404 takes says nothing of the secret. */
  const right = (path) => {
    const got = Buffer.from(path)
    return got.length === want.length && timingSafeEqual(got, want)
  }
  const server = createServer((req, res) => {
    /* Only a request for this address by its own name: a page in a browser
       on this machine whose name was pointed at 127.0.0.1 (DNS rebinding)
       sends its own name, and is refused. */
    const port = server.address()?.port
    if (req.headers.host !== `127.0.0.1:${port}`) {
      res.writeHead(421).end()
      return
    }
    const at = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (!right(at.pathname)) {
      res.writeHead(404).end()
      return
    }
    const headers = { authorization: `Bearer ${token}` }
    for (const h of UP) if (typeof req.headers[h] === 'string') headers[h] = req.headers[h]
    const where = new URL(up)
    where.search = at.search
    const out = send(where, { method: req.method, headers }, (r) => {
      const back = {}
      for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k) && v !== undefined) back[k] = v
      res.writeHead(r.statusCode ?? 502, back)
      res.flushHeaders()
      r.pipe(res)
    })
    out.on('error', () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    res.on('close', () => out.destroy())
    req.pipe(out)
  })
  server.on('connection', (s) => {
    open.add(s)
    s.on('close', () => open.delete(s))
  })
  const ready = new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/${secret}/mcp`))
  })
  return {
    ready,
    close() {
      server.close()
      for (const s of open) s.destroy()
    },
  }
}

/* ------------------------------------------------------------ the run's room */

/* What the room reads of an upload's words at most: a command line, never a file. */
const WORDS_MAX = 64 * 1024
/* How many calls are judged, and uploads sent, at once; past that, a refusal. */
const JUDGED_AT_ONCE = 16
const SENT_AT_ONCE = 4
const NO_RULES = 'Refused by the Tuff runner: its guard for this run is not ready, so this call could not be checked.'
const BUSY = 'Refused by the Tuff runner: too many calls at once to check. Try again.'

/* POSIX sh's own quoting: the one character it cannot hold inside single quotes, closed around. */
const shq = (s) => `'${String(s).replaceAll("'", `'\\''`)}'`

/**
 * The program a run's commands upload with, on a Mac and on Linux:
 * `/bin/sh` and curl, and no Node — the Mac app's Node is its Helper,
 * which the RunAsNode fuse keeps from running a script. It hands the
 * command's words and the folder it runs in to the run's socket, where
 * the runner reads the file, checks it and sends it (`runRoom`), and
 * prints what the runner answers: one line of JSON and exit 0, or one line
 * on standard error and exit 1. curl by its path and with `-q`, as the
 * hook's (`hookCommand` in `approvals.js`).
 */
export function uploadScript(socket) {
  return [
    '#!/bin/sh',
    '# A file from the disk into Tuff, for one run of Tuff’s runner.',
    '# The runner reads the file, checks it and sends it with the agent’s token: this only hands it the words.',
    'c=',
    'for x in /usr/bin/curl /bin/curl; do if [ -x "$x" ]; then c=$x; break; fi; done',
    'if [ -z "$c" ]; then echo "No upload here: curl is not installed. Use upload_file instead." >&2; exit 1; fi',
    'd=$(pwd -P 2>/dev/null) || d=',
    'n=$#',
    'for a do set -- "$@" --data-urlencode "arg=$a"; done',
    'shift "$n"',
    `a=$("$c" -q -s -f --noproxy "*" --connect-timeout 5 --max-time 330 --unix-socket ${shq(socket)} -H "Expect:" --data-urlencode "cwd=$d" "$@" http://tuff-runner/upload 2>/dev/null) || a=`,
    'case $a in',
    '  "ok "*) printf "%s\\n" "${a#ok }"; exit 0 ;;',
    '  "no "*) printf "%s\\n" "${a#no }" >&2; exit 1 ;;',
    '  "") echo "Could not reach the Tuff runner for this run. If commands here have no network, use upload_file instead." >&2; exit 1 ;;',
    'esac',
    'echo "The Tuff runner gave an answer that could not be read." >&2',
    'exit 1',
    '',
  ].join('\n')
}

/* A request's body as text, or null past `max` or broken. */
function bodyOf(req, max) {
  return new Promise((done) => {
    const chunks = []
    let size = 0
    let over = Number(req.headers['content-length']) > max
    if (over) {
      req.resume()
      return done(null)
    }
    req.on('data', (d) => {
      if (over) return
      size += d.length
      if (size > max) {
        over = true
        chunks.length = 0
        done(null)
        return
      }
      chunks.push(d)
    })
    req.on('end', () => done(over ? null : Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => done(null))
    req.on('aborted', () => done(null))
  })
}

/* The run folders still open, removed should the runner exit with one. */
const rooms = new Set()
process.on('exit', () => {
  for (const r of rooms) rmSync(r, { recursive: true, force: true })
})

/* A path as the disk has it: its nearest part that is there, links followed, with the rest put back after it; null when none is. */
function realish(p) {
  if (!isAbsolute(p)) return null
  for (let at = p, rest = ''; ; ) {
    try {
      return join(realpathSync(at), rest)
    } catch {}
    const up = dirname(at)
    if (up === at) return null
    rest = join(basename(at), rest)
    at = up
  }
}

/* A Unix socket's path has a short limit (104 bytes on a Mac); the longer of a room's two, at its root. */
const SOCKET_MOST = 100
const longest = (root) => join(root, 'tuff-runner-XXXXXX', 'upload.sock')
/* What a room's path may hold: nothing a shell splits, globs or unescapes, so the upload program's path is one word written out. */
const PLAIN_PATH = /^[\w./-]+$/
/* How often the room's folders are looked at besides what `fs.watch` says. */
const LOOK_EVERY_MS = 200

/*
 * Where a room is made: `root`, as its real path; or, when a socket there
 * would be past the limit (a long home on Linux) or the path holds what a
 * shell reads (a space), `/tmp`, where each folder is still the run's own,
 * mode 700, and holds no token.
 */
function roomRoot(root) {
  const fits = (r) => {
    try {
      const real = realpathSync(r)
      return PLAIN_PATH.test(real) && Buffer.byteLength(longest(real)) <= SOCKET_MOST ? real : null
    } catch {
      return null
    }
  }
  return fits(root) ?? fits('/tmp') ?? realpathSync(root)
}

/* An HTTP server on a socket for one of the room's two asks, with the connections it holds, closed together. */
function served(handle) {
  const srv = createServer(handle)
  /* A request that never finishes arriving holds nothing for long. */
  srv.headersTimeout = 10_000
  srv.requestTimeout = 20_000
  const open = new Set()
  srv.on('connection', (s) => {
    open.add(s)
    s.on('close', () => open.delete(s))
  })
  return {
    srv,
    listen: (path) =>
      new Promise((resolve) => {
        srv.once('error', () => resolve(false))
        srv.listen(path, () => resolve(true))
      }),
    close() {
      srv.close()
      for (const s of open) s.destroy()
    },
  }
}

/**
 * A run's room. In
 * `root` (the runner's private folder, `runRoot`) two folders of the run's
 * own, mode 700, each with a socket (a Unix socket, or on Windows a pipe
 * with a random name) the runner itself answers on:
 *
 * - The guard's, `tuff-runner-…/run.sock` and nothing else: `POST /guard`,
 *   Claude Code's JSON for one hooked call, answered `allow` or
 *   `deny <reason>` by `judge` (`guard.js`) with the run's rules
 *   (`guard()`); until they are set, every call is refused. Its path is in
 *   Claude Code's hook and in no variable the agent is handed.
 * - The upload's, `tuff-runner-…/upload.sock` beside `tuff-upload`, the
 *   program a run's commands upload with (`uploadScript`), named by its
 *   path in Claude Code's prompt and by `TUFF_UPLOAD` in every run's
 *   environment: `POST /upload`, the command's words (`arg`, in
 *   order) and the folder it ran in (`cwd`), as a form. The runner reads
 *   the file — its real path inside `work`, the run's working folder, read
 *   from the opened file, links followed, no larger than the ceiling
 *   (`readUpload`) — finds the task's project and sends it with `token` to
 *   `server`, and answers `ok <the line the program prints>` or
 *   `no <the refusal>`. Nothing reaches Tuff before every check has
 *   passed, and nothing the token could read beyond the new file's id
 *   comes back.
 *
 * Two folders, because the program is the agent's to read, and what it
 * reads names its socket: a socket the agent could find and replace with
 * a listener of its own answering `allow` would be a guard that allows
 * everything. Both folders are watched besides (`fs.watch`, and a look
 * every 200 ms at each folder, each socket and the upload program by
 * device and inode): once both listen, anything that changes there — a
 * socket removed or replaced, the program rewritten, replaced or opened
 * up, a file added, a folder moved or opened up — and the guard and the
 * upload stop answering, and `onTamper`'s callbacks are told, which end
 * the run (`run.js`). The upload's folder is watched too because the
 * judge lets the program run by its path, written out, and by nothing
 * else (`agent-approvals.md`): a program replaced there would run as the
 * upload. Nothing of the runner's own writes in either after the sockets.
 * On Windows there is one pipe, the guard's, and no upload program. A pipe
 * is no file and nothing is watched: its answers are signed instead with a
 * key of the run's own (`guardKey` in `windows.js`), `pub` its public half.
 *
 * Answers `{ dir, guardDir, socket, uploadSocket, program, ready, guard,
 * onTamper, close }`; `program` goes into the run's environment
 * (`childEnv`), `socket` into Claude Code's hook (`hookSettings`). Throws
 * when it cannot be made: the run goes without an upload, and Claude
 * Code's does not start.
 */
export function runRoom({
  server,
  token,
  root,
  work,
  prefix = 'tuff-runner-',
  platform = process.platform,
  home,
  fetchImpl = globalThis.fetch,
  lookEvery = LOOK_EVERY_MS,
}) {
  if (typeof work !== 'string' || !isAbsolute(work)) throw new Error('the run has no working folder to upload from')
  const windows = platform === 'win32'
  const at = windows ? root : roomRoot(root)
  const made = []
  const folder = () => {
    const d = realpathSync(mkdtempSync(join(at, prefix)))
    made.push(d)
    rooms.add(d)
    chmodSync(d, 0o700)
    return d
  }
  const removeAll = () => {
    for (const d of made) {
      rmSync(d, { recursive: true, force: true })
      rooms.delete(d)
    }
  }
  try {
    const dir = folder()
    const guardDir = windows ? null : folder()
    const pipe = () => `\\\\.\\pipe\\tuff-run-${randomBytes(24).toString('hex')}`
    const socket = windows ? pipe() : join(guardDir, 'run.sock')
    const uploadSocket = windows ? null : join(dir, 'upload.sock')
    /* Past the limit still (a root that would not do, and no `/tmp`): no room for this run rather than a socket somewhere shared. */
    if (!windows && [socket, uploadSocket].some((s) => Buffer.byteLength(s) > SOCKET_MOST))
      throw new Error('the run’s folder has too long a path for a socket')
    /* No upload program on Windows: an agent there attaches a file with Tuff's own `upload_file`. */
    const program = windows ? null : join(dir, 'tuff-upload')
    if (program) writeFileSync(program, uploadScript(uploadSocket), { mode: 0o500, flag: 'wx' })
    /* Windows' answers are signed: another program can answer on a pipe of the same name (`guardKey`). */
    const key = windows ? guardKey() : null
    /* The guard's rules for this run, once the runner knows them; none, and every call is refused. */
    let rules = null
    let judging = 0
    let sending = 0
    let closed = false
    let tampered = false
    /* The calls let by, by Claude Code's id for each (`judged`), on Windows. */
    const passed = new Set()
    const told = []
    const send = direct(server, token, fetchImpl)
    const answer = (res, text, status = 200) => {
      if (res.headersSent) return res.end()
      res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' })
      res.end(text)
    }
    const guardSrv = served(async (req, res) => {
      if (req.method !== 'POST' || req.url !== '/guard') {
        req.resume()
        return answer(res, 'not found', 404)
      }
      if (!rules || tampered || judging >= JUDGED_AT_ONCE) {
        req.resume()
        return answer(res, `deny ${rules && !tampered ? BUSY : NO_RULES}`)
      }
      judging++
      try {
        const text = await bodyOf(req, MOST)
        const said = text === null ? { deny: UNREADABLE } : await judge(text, rules)
        /* Judged while the folder changed: refused, whatever the judge said. */
        const words = said.allow === true && !tampered ? 'allow' : `deny ${said.deny || NO_RULES}`
        if (windows && words === 'allow') {
          const id = JSON.parse(text).tool_use_id
          if (typeof id === 'string') passed.add(id)
        }
        const nonce = req.headers['x-tuff-nonce']
        return answer(res, key && text !== null && NONCE.test(nonce ?? '') ? `${key.sign(nonce, text, words)}\n${words}` : words)
      } catch {
        return answer(res, `deny ${UNREADABLE}`)
      } finally {
        judging--
      }
    })
    const uploadSrv = served(async (req, res) => {
      if (req.method !== 'POST' || req.url !== '/upload') {
        req.resume()
        return answer(res, 'not found', 404)
      }
      if (sending >= SENT_AT_ONCE) {
        req.resume()
        return answer(res, 'no Too many uploads at once from this run. Try again in a moment.')
      }
      sending++
      try {
        const text = await bodyOf(req, WORDS_MAX)
        if (text === null) return answer(res, 'no The command line could not be read.')
        const words = new URLSearchParams(text)
        const cwd = words.get('cwd')
        const done = await upload(words.getAll('arg'), send, {
          home,
          platform,
          cwd: typeof cwd === 'string' && isAbsolute(cwd) ? cwd : null,
          root: work,
        })
        return answer(res, `ok ${JSON.stringify(done)}`)
      } catch (e) {
        const words =
          e instanceof Refused
            ? e.message
            : `Could not reach Tuff (${e?.cause?.code ?? e?.code ?? e?.message ?? 'error'}). Try again, or use upload_file instead.`
        return answer(res, `no ${words.replace(/[\r\n]+/g, ' ')}`)
      } finally {
        sending--
      }
    })

    /*
     * The room as it was once both sockets listened: each folder by device,
     * inode, mode and times, so an entry made, removed or renamed in it
     * shows; each socket by device, inode and links; the upload program by
     * device, inode, mode, links, size and times, since the judge lets it
     * run by its path; and each folder holding only what the runner put
     * there.
     */
    let marks = null
    const watchers = []
    let ticker = null
    const stat = (p) => lstatSync(p, { bigint: true })
    const mark = () => ({ g: stat(guardDir), s: stat(socket), u: stat(dir), us: stat(uploadSocket), p: stat(program) })
    const same = (a, b, keys) => keys.every((k) => a[k] === b[k])
    const FOLDER = ['dev', 'ino', 'mode', 'mtimeNs', 'ctimeNs']
    const SOCKET = ['dev', 'ino', 'nlink']
    const FILE = ['dev', 'ino', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs']
    const intact = () => {
      try {
        const now = mark()
        const was = marks
        return (
          now.g.isDirectory() &&
          now.u.isDirectory() &&
          now.s.isSocket() &&
          now.us.isSocket() &&
          now.p.isFile() &&
          same(now.g, was.g, FOLDER) &&
          same(now.u, was.u, FOLDER) &&
          same(now.s, was.s, SOCKET) &&
          same(now.us, was.us, SOCKET) &&
          same(now.p, was.p, FILE) &&
          readdirSync(guardDir).join('/') === 'run.sock' &&
          readdirSync(dir).sort().join('/') === 'tuff-upload/upload.sock'
        )
      } catch {
        return false
      }
    }
    const unwatch = () => {
      for (const w of watchers.splice(0)) w.close()
      clearInterval(ticker)
      ticker = null
    }
    const look = () => {
      if (closed || tampered || !marks || intact()) return
      tampered = true
      unwatch()
      guardSrv.close()
      uploadSrv.close()
      for (const fn of told.splice(0)) {
        try {
          fn()
        } catch {}
      }
    }
    const watch = () => {
      if (windows || closed) return
      try {
        marks = mark()
      } catch {
        marks = null
        return
      }
      for (const d of [guardDir, dir])
        try {
          const w = fsWatch(d, { persistent: false }, () => look())
          w.on('error', () => look())
          watchers.push(w)
        } catch {}
      ticker = setInterval(look, lookEvery)
      ticker.unref?.()
    }
    const ready = Promise.all([guardSrv.listen(socket), windows ? true : uploadSrv.listen(uploadSocket)]).then(([a, b]) => {
      if (a && b) watch()
      return a && b
    })
    return {
      dir,
      guardDir,
      socket,
      uploadSocket,
      program,
      /** The public half of the key the guard's answers are signed with, on Windows; else null. */
      pub: key?.pub ?? null,
      /** Whether the guard let this call by. One that ran without it had its hook ended before it answered, which Claude Code takes as nothing to say. */
      judged: (id) => passed.has(id),
      /* Whether both listen: never a rejection nobody waits for. */
      ready,
      /**
       * The guard's rules for the run: its kinds, the default branch, its
       * repository and the person's aliases, the folders beside the
       * runner's own and the room's that no run writes to, and whether it is
       * a trial.
       */
      guard({ allowed = [], defaults = [], repo = null, aliases = null, guarded = [], home: own = home, trial = false } = {}) {
        rules = {
          home: own,
          /* A trial: no command and no file written, whatever else is let by. */
          trial: trial === true,
          /* And no held kind granted to it. */
          allowed: trial === true ? [] : allowed,
          defaults,
          repo,
          aliases,
          /* Each as written and as the disk has it, should it be a link (`~/.claude` kept in a dotfiles folder): a link followed is judged by where it leads. */
          guarded: [HERE, ...made, ...guarded.filter((g) => typeof g === 'string' && g)].flatMap((g) => {
            const real = realish(g)
            return real && real !== g ? [g, real] : [g]
          }),
          upload: program,
        }
      },
      /** `fn` is called once should the room's folders change; at once, should they have already. */
      onTamper(fn) {
        if (tampered) fn()
        else if (!closed) told.push(fn)
      },
      /** Whether the room's folders changed. */
      get tampered() {
        return tampered
      },
      /** Looked at now, besides the clock: for a test, and for the run's end. */
      look,
      close() {
        if (closed) return
        closed = true
        told.length = 0
        unwatch()
        guardSrv.close()
        uploadSrv.close()
        removeAll()
      },
    }
  } catch (e) {
    removeAll()
    throw e
  }
}
