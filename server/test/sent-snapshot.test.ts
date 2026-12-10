import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { letter, note } from '../src/mail.js'
import { digestLetter } from '../src/digest.js'
import { why } from '../src/push.js'
import { deviceName, signInWords } from '../src/newSignIn.js'
import { pick, SAID } from '../src/sent/said.js'
import type { Language } from '../src/words.js'

/*
 * Every letter and push the server sends, in English, French and
 * Portuguese, held to what they said before their words moved to a file a
 * language — `docs/specs/languages.md`, "Mail and pushes". The subject and
 * the text are kept whole, the HTML by its hash: a change to any byte of
 * any of them in these three languages fails here.
 *
 * `SNAPSHOT_WRITE=1` writes the file anew — only for a change meant to
 * alter what is sent.
 */

const here = dirname(fileURLToPath(import.meta.url))
const FILE = join(here, 'sent-snapshot.json')
const LANGUAGES: Language[] = ['en', 'fr', 'pt']

const words = (l: Language) => Object.fromEntries(Object.entries(SAID).map(([g, group]) => [g, pick(group, l)])) as Said
type Said = { [G in keyof typeof SAID]: ReturnType<typeof pick<(typeof SAID)[G]>> }

/** A function's word with each argument sample, or the word itself. */
const SAMPLES: Record<string, unknown[][]> = {
  'digest.subject': [[1], [2], [5], [21]],
  'digest.subjectBranded': [[1], [2], [5], [21]],
  'digest.more': [
    [1, 'Tuff'],
    [3, 'Acme'],
  ],
  'invite.project': [[['Alpha']], [['Alpha', 'Beta', 'Gamma']]],
  'invite.expires': [[1], [2], [5], [7], [21]],
  'lines.startsInMinutes': [[1], [2], [5], [15], [21]],
  'lines.startsInHours': [[1], [2], [5], [24]],
  'lines.tookOff': [
    ['Ana', 'Bea'],
    ['Ana', null],
  ],
  'lines.movedEvent': [
    ['Ana', '3 Nov'],
    ['Ana', ''],
  ],
  'workspaceDeleted.gone': [
    ['Acme', 'Ana'],
    ['Acme', null],
  ],
}
const MARKS = ['⟨a⟩', '⟨b⟩', '⟨c⟩']
const said = (key: string, v: unknown): unknown =>
  typeof v === 'function' ? (SAMPLES[key] ?? [MARKS.slice(0, v.length)]).map((args) => (v as (...a: unknown[]) => unknown)(...args)) : v

const hashed = (m: { subject?: string; text: string; html: string }) => ({
  ...(m.subject === undefined ? {} : { subject: m.subject }),
  text: m.text,
  html: `${createHash('sha256').update(m.html).digest('hex')} ${m.html.length}`,
})

const BASE = 'https://usetuff.com'
/** Each letter as the code that sends it puts it together. */
function letters(l: Language): Record<string, unknown> {
  const w = words(l)
  const out: Record<string, unknown> = {}
  const put = (name: string, subject: string, body: { text: string; html: string }) => {
    out[name] = hashed({ subject, ...body })
  }
  const mc = w.mailCode
  for (const [purpose, who] of Object.entries({
    leave: mc.whoLeave,
    ways: mc.whoWays,
    twofa: mc.whoTwofa,
    'twofa-off': mc.whoTwofaOff,
    mail: mc.whoMail,
  })) {
    put(`mailCode.${purpose}`, mc.subject('123456'), letter([mc.code('123456'), who], { label: mc.open, url: BASE }, l))
  }
  put('factorOn', w.factorOn.subject, letter([w.factorOn.what, w.factorOn.then], { label: w.factorOn.open, url: BASE }, l))
  const way = w.wayIn
  put(
    'wayIn.added',
    way.addedSubject('Google'),
    letter([way.added('Google (ana@example.com)'), way.then], { label: way.open, url: BASE }, l),
  )
  put('wayIn.removed', way.removedSubject('Apple'), letter([way.removed('Apple'), way.then], { label: way.open, url: BASE }, l))
  const t = w.emailTaken
  put('emailTaken', t.subject, letter([t.what, t.then], { label: t.signIn, url: `${BASE}/signin` }, l))
  const ec = w.emailConfirm
  put('emailConfirm', ec.subject, letter([ec.what, ec.then, ec.forward], { label: ec.confirm, url: `${BASE}/verify/eml_x` }, l))
  const ea = w.emailApprove
  put('emailApprove', ea.subject, letter([ea.what('new@example.com'), ea.then], { label: ea.approve, url: `${BASE}/verify/apv_x` }, l))
  const ch = w.emailChanged
  for (const [k, then] of [
    ['support', ch.thenSupport('hello@usetuff.com')],
    ['owner', ch.thenOwner],
  ] as const) {
    put(`emailChanged.${k}`, ch.subject, letter([ch.what('n…@example.com'), then], { label: ch.signIn, url: `${BASE}/signin` }, l))
  }
  const ns = w.emailNowSignsIn
  for (const [k, then] of [
    ['support', ns.thenSupport('hello@usetuff.com')],
    ['owner', ns.thenOwner],
  ] as const) {
    put(`emailNowSignsIn.${k}`, ns.subject, letter([ns.what('Ana Lima'), then], { label: ns.signIn, url: `${BASE}/signin` }, l))
  }
  const pc = w.passwordChanged
  put('passwordChanged', pc.subject, letter([pc.what, pc.then], { label: pc.reset, url: `${BASE}/forgot` }, l))
  const ah = w.alreadyHere
  put('alreadyHere', ah.subject, letter([ah.what, ah.how(BASE), ah.then], { label: ah.signIn, url: `${BASE}/signin` }, l))
  const cp = w.choosePassword
  put('choosePassword', cp.subject, letter([cp.what, cp.then], { label: cp.confirm, url: `${BASE}/reset/chs_x` }, l))
  const rl = w.resetLink
  put('resetLink', rl.subject, letter([rl.what, rl.then], { label: rl.set, url: `${BASE}/reset/rst_x` }, l))
  const pr = w.passwordReset
  for (const [k, first, then] of [
    ['reset.support', pr.reset, pr.thenSupport('hello@usetuff.com')],
    ['set.owner', pr.set, pr.thenOwner],
  ] as const) {
    put(`passwordReset.${k}`, pr.subject, letter([first, then], { label: pr.again, url: `${BASE}/forgot` }, l))
  }
  put('setupTest', w.setupTest.subject, letter([w.setupTest.line], { label: w.setupTest.open, url: BASE }, l))
  put('instanceTest', w.instanceTest.subject, letter([w.instanceTest.line], { label: w.instanceTest.open, url: BASE }, l))
  const ho = w.handOver
  put('handOver.gave', ho.gaveSubject, letter([ho.gave('Bea Costa', 'Acme'), ho.gaveThen], { label: ho.open, url: BASE }, l))
  put('handOver.gave.unnamed', ho.gaveSubject, letter([ho.gave(ho.them, ho.yours), ho.gaveThen], { label: ho.open, url: BASE }, l))
  put('handOver.took', ho.tookSubject, letter([ho.took('Acme')], { label: ho.open, url: BASE }, l))
  const wd = w.workspaceDeleted
  put('workspaceDeleted.gone', wd.subject, letter([wd.gone('Acme', 'Ana Lima'), wd.yoursStay], { label: wd.open, url: BASE }, l))
  put('workspaceDeleted.gone.nobody', wd.subject, letter([wd.gone('Acme', null), wd.yoursStay], { label: wd.open, url: BASE }, l))
  put(
    'workspaceDeleted.mine.support',
    wd.mineSubject,
    letter([wd.mine('Acme'), wd.backSupport('hello@usetuff.com')], { label: wd.open, url: BASE }, l),
  )
  put('workspaceDeleted.mine.owner', wd.mineSubject, letter([wd.mine('Acme'), wd.backOwner], { label: wd.open, url: BASE }, l))
  const fb = w.feedback
  put('feedback', fb.subject, letter([fb.asked('Acme'), fb.why, fb.notYou], { label: fb.button, url: `${BASE}/f/acme/confirm/x` }, l))
  const iv = w.invite
  for (const [k, brand, projects, days] of [
    ['plain', false, [], 7],
    ['one', false, ['Alpha'], 1],
    ['branded', true, ['Alpha', 'Beta'], 3],
  ] as const) {
    const invited = brand ? iv.invitedBranded : iv.invited
    put(
      `invite.${k}`,
      brand ? iv.subjectBranded : iv.subject,
      note(
        [invited('Ana Lima (ana@example.com)', 'Acme'), ...(projects.length ? [iv.project([...projects])] : [])],
        { label: iv.join, url: `${BASE}/invite/x` },
        [iv.expires(days), ...(brand ? [iv.sentWith] : [])],
        l,
      ),
    )
  }
  put(
    'invite.someone',
    iv.subject,
    note([iv.invited(iv.someone, iv.theirs)], { label: iv.join, url: `${BASE}/invite/x` }, [iv.expires(2)], l),
  )
  const items = [
    { workspace: 'Acme', title: 'Fix the login', line: 'Ana commented · ACM-41', url: `${BASE}/acme/web/tasks/41` },
    { workspace: 'Acme', title: '#general', line: 'Mentioned you', url: `${BASE}/acme/chat/x` },
    { workspace: 'Beta', title: 'Launch', line: 'New announcement · BET-2', url: `${BASE}/beta/site/posts/2` },
  ]
  for (const [k, xs, more, brand] of [
    ['one', items.slice(0, 1), 0, null],
    ['many', items, 12, null],
    ['branded', items.slice(0, 2), 1, 'Acme'],
  ] as const) {
    out[`digest.${k}`] = hashed(digestLetter('Ana', [...xs], more, `${BASE}/digest/off?u=x&t=y`, l, brand))
  }
  const si = signInWords(l)
  put(
    'newSignIn',
    si.subject,
    letter(
      [si.what(`${si.on('Chrome', 'Mac')} · France`, '10 December 2026, 14:03 CET'), si.then],
      { label: si.review, url: `${BASE}/acme/account` },
      l,
    ),
  )
  return out
}

/** Every word, whatever it is part of: the pushes are these. */
function everyWord(l: Language): Record<string, unknown> {
  const w = words(l) as unknown as Record<string, Record<string, unknown>>
  const out: Record<string, unknown> = {}
  for (const [g, group] of Object.entries(w)) for (const [k, v] of Object.entries(group)) out[`${g}.${k}`] = said(`${g}.${k}`, v)
  out['push.why'] = why(l)
  out['newSignIn.devices'] = [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Tuff/1.0 CFNetwork/1568 Darwin/24.0.0 iPhone',
    '',
    'curl/8.0',
  ].map((ua) => deviceName(ua, l))
  return out
}

const now = () => Object.fromEntries(LANGUAGES.map((l) => [l, { letters: letters(l), words: everyWord(l) }]))

test('every letter and push says in English, French and Portuguese what it said before', () => {
  const current = now()
  if (process.env.SNAPSHOT_WRITE === '1' || !existsSync(FILE)) {
    writeFileSync(FILE, `${JSON.stringify(current, null, 2)}\n`)
    if (process.env.SNAPSHOT_WRITE !== '1') assert.fail(`${FILE} was missing and has been written: run again`)
    return
  }
  const kept = JSON.parse(readFileSync(FILE, 'utf8'))
  for (const l of LANGUAGES) {
    for (const part of ['letters', 'words'] as const) {
      for (const name of new Set([...Object.keys(kept[l][part]), ...Object.keys(current[l]![part])])) {
        assert.deepEqual(current[l]![part][name], kept[l][part][name], `${l} ${part} ${name}`)
      }
    }
  }
})
