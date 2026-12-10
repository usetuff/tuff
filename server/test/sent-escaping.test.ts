import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SENT } from '../src/sent/en.js'
import { SENT_IN } from '../src/sent/index.js'
import { CLOUD_SENT } from '../src/cloud/sent/en.js'
import { CLOUD_SENT_IN } from '../src/cloud/sent/index.js'
import { letter, note } from '../src/mail.js'
import { digestLetter } from '../src/digest.js'
import { TONGUES } from '../src/words.js'

/*
 * What is sent out, in every one of the thirteen, read as somebody hostile
 * would write into it — `docs/specs/languages.md`, "Mail and pushes". A
 * name, a workspace, a project and an address go into a letter's HTML
 * escaped whichever language carries them; the one-time code and every
 * link come through once and as they were given; and the plain text says
 * what the HTML says. `sent-languages.test.ts` holds that each language
 * says the English's names at all; this holds how many times, and how.
 */

/** Text a stranger chooses: a tag, an attribute's quote, an entity and a line break. */
const EVIL = (tag: string) => `<i data-${tag}="x">${tag}</i>" onmouseover="${tag}" &amp; \r\nBcc: ${tag}@evil.test`
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const count = (hay: string, needle: string) => hay.split(needle).length - 1

/** Every word that is a function, called with marks; numbers where the English counts. */
function calls(words: Record<string, Record<string, unknown>>, en: Record<string, Record<string, unknown>>) {
  const out: { key: string; said: string; english: string }[] = []
  for (const [g, group] of Object.entries(en)) {
    for (const [k, e] of Object.entries(group)) {
      if (typeof e !== 'function') continue
      const f = words[g]![k] as (...a: unknown[]) => string
      const fe = e as (...a: unknown[]) => string
      const tries: unknown[][] = [
        Array.from({ length: fe.length }, (_, i) => `⟦${i}⟧`),
        Array.from({ length: fe.length }, (_, i) => (i === 0 ? 34567 : `⟦${i}⟧`)),
        Array.from({ length: fe.length }, (_, i) => (i === 0 ? ['⟦p⟧', '⟦q⟧'] : `⟦${i}⟧`)),
      ]
      const args = tries.find((a) => {
        try {
          return typeof fe(...a) === 'string' && !/undefined|NaN|\[object/.test(fe(...a))
        } catch {
          return false
        }
      })
      assert.ok(args, `${g}.${k}: no arguments the English takes`)
      out.push({ key: `${g}.${k}`, said: f(...args), english: fe(...args) })
    }
  }
  return out
}

for (const [name, table, en] of [
  ['core', SENT_IN, SENT],
  ['cloud', CLOUD_SENT_IN, CLOUD_SENT],
] as const) {
  test(`${name}: every language says each name, number and link as many times as the English`, () => {
    for (const t of TONGUES) {
      for (const { key, said, english } of calls(table[t] as never, en as never)) {
        for (const m of new Set(english.match(/⟦[0-9pq]⟧|34567/g) ?? [])) {
          assert.equal(count(said, m), count(english, m), `${t} ${key}: “${m}” in “${said}”`)
        }
        assert.doesNotMatch(said, /34[\s.,  ']567/, `${t} ${key}: a number grouped`)
      }
    }
  })

  test(`${name}: no language writes HTML or a line break of its own`, () => {
    for (const t of TONGUES) {
      for (const [g, group] of Object.entries(table[t] as never as Record<string, Record<string, unknown>>)) {
        for (const [k, v] of Object.entries(group)) {
          const said = typeof v === 'string' ? v : calls(table[t] as never, en as never).find((c) => c.key === `${g}.${k}`)!.said
          assert.doesNotMatch(said.replace(/⟦[0-9pq]⟧/g, ''), /[<>&"\r\n\t]/, `${t} ${g}.${k}: “${said}”`)
        }
      }
    }
  })
}

/** Every letter as its sender puts it together, in a language, with a stranger's text wherever a stranger's text goes. */
function letters(t: (typeof TONGUES)[number]) {
  const w = SENT_IN[t]
  const c = CLOUD_SENT_IN[t]
  const code = '012345'
  const out: { name: string; subject: string; mail: { text: string; html: string }; url: string; lines: string[]; code?: string }[] = []
  const put = (name: string, subject: string, lines: string[], label: string, url: string, extra: { code?: string } = {}) =>
    out.push({ name, subject, mail: letter(lines, { label, url }, t), url, lines: [...lines, label], ...extra })
  const mc = w.mailCode
  for (const who of [mc.whoLeave, mc.whoWays, mc.whoTwofa, mc.whoTwofaOff, mc.whoMail]) {
    put('mailCode', mc.subject(code), [mc.code(code), who], mc.open, 'https://usetuff.com/', { code })
  }
  put('factorOn', w.factorOn.subject, [w.factorOn.what, w.factorOn.then], w.factorOn.open, 'https://usetuff.com/')
  put(
    'wayIn.added',
    w.wayIn.addedSubject('Okta'),
    [w.wayIn.added(`Okta (${EVIL('way')})`), w.wayIn.then],
    w.wayIn.open,
    'https://usetuff.com/',
  )
  put('emailTaken', w.emailTaken.subject, [w.emailTaken.what, w.emailTaken.then], w.emailTaken.signIn, 'https://usetuff.com/signin')
  const ec = w.emailConfirm
  put('emailConfirm', ec.subject, [ec.what, ec.then, ec.forward], ec.confirm, 'https://usetuff.com/verify/eml_A-b_9')
  put(
    'emailApprove',
    w.emailApprove.subject,
    [w.emailApprove.what(EVIL('to')), w.emailApprove.then],
    w.emailApprove.approve,
    'https://usetuff.com/verify/apv_A-b_9',
  )
  put(
    'emailChanged',
    w.emailChanged.subject,
    [w.emailChanged.what(EVIL('masked')), w.emailChanged.thenSupport('hello@usetuff.com')],
    w.emailChanged.signIn,
    'https://usetuff.com/signin',
  )
  put(
    'emailNowSignsIn',
    w.emailNowSignsIn.subject,
    [w.emailNowSignsIn.what(EVIL('account')), w.emailNowSignsIn.thenOwner],
    w.emailNowSignsIn.signIn,
    'https://usetuff.com/signin',
  )
  put(
    'passwordChanged',
    w.passwordChanged.subject,
    [w.passwordChanged.what, w.passwordChanged.then],
    w.passwordChanged.reset,
    'https://usetuff.com/forgot',
  )
  const ah = w.alreadyHere
  put('alreadyHere', ah.subject, [ah.what, ah.how('https://usetuff.com'), ah.then], ah.signIn, 'https://usetuff.com/signin')
  put(
    'choosePassword',
    w.choosePassword.subject,
    [w.choosePassword.what, w.choosePassword.then],
    w.choosePassword.confirm,
    'https://usetuff.com/reset/chs_A-b_9',
  )
  put('resetLink', w.resetLink.subject, [w.resetLink.what, w.resetLink.then], w.resetLink.set, 'https://usetuff.com/reset/rst_A-b_9')
  const pr = w.passwordReset
  put('passwordReset', pr.subject, [pr.reset, pr.thenSupport('hello@usetuff.com')], pr.again, 'https://usetuff.com/forgot')
  const ho = w.handOver
  put('handOver.gave', ho.gaveSubject, [ho.gave(EVIL('who'), EVIL('where')), ho.gaveThen], ho.open, 'https://usetuff.com/')
  put('handOver.took', ho.tookSubject, [ho.took(EVIL('where')), c.planMail.took(EVIL('plan'))], ho.open, 'https://usetuff.com/')
  const wd = w.workspaceDeleted
  put('workspaceDeleted', wd.subject, [wd.gone(EVIL('place'), EVIL('by')), wd.yoursStay], wd.open, 'https://usetuff.com/')
  put(
    'workspaceDeleted.mine',
    wd.mineSubject,
    [wd.mine(EVIL('place')), c.planMail.deletedMine(EVIL('plan')), wd.backOwner],
    wd.open,
    'https://usetuff.com/',
  )
  const fb = w.feedback
  put('feedback', fb.subject, [fb.asked(EVIL('page')), fb.why, fb.notYou], fb.button, 'https://usetuff.com/f/acme/confirm/A-b_9')
  const si = w.signIn
  put(
    'newSignIn',
    si.subject,
    [si.what(si.on(EVIL('browser'), EVIL('system')), 'now'), si.then],
    si.review,
    'https://usetuff.com/acme/account',
  )
  const d = c.domainStopped
  for (const why of ['dropped', 'taken', 'paused'] as const) {
    put(`domainStopped.${why}`, d.subject, [d[why]('tasks.acme.test', EVIL('ws')), d.then], d.open, 'https://usetuff.com/')
  }
  const h = c.hostCode
  put('hostCode', h.subject('1234-5678'), [h.code('tasks.acme.test', '1234-5678'), h.who], h.open, 'https://tasks.acme.test/signin', {
    code: '1234-5678',
  })
  put(
    'hostCode.join',
    h.subject('1234-5678'),
    [h.join('tasks.acme.test', '1234-5678'), h.who],
    h.openHost('tasks.acme.test'),
    'https://tasks.acme.test/',
    {
      code: '1234-5678',
    },
  )
  return out
}

test('every letter in every language: a stranger’s text escaped, the code and the link once and unchanged, the text as the HTML', () => {
  for (const t of TONGUES) {
    for (const l of letters(t)) {
      const at = `${t} ${l.name}`
      const { text, html } = l.mail
      assert.doesNotMatch(html, /<i data-|onmouseover="/, `${at}: a stranger's text unescaped`)
      assert.doesNotMatch(l.subject, /[\r\n<>]/, `${at}: the subject`)
      for (const line of l.lines) {
        assert.ok(html.includes(esc(line)), `${at}: the HTML says “${line}”`)
        assert.ok(text.includes(line), `${at}: the text says “${line}”`)
      }
      assert.equal(count(text, l.url), 1, `${at}: the link in the text`)
      assert.equal(count(html, `href="${esc(l.url)}"`), 1, `${at}: the button's link`)
      assert.equal(count(html, esc(l.url)), 2, `${at}: the link, on the button and under it`)
      if (l.code) {
        assert.equal(count(l.subject, l.code), 1, `${at}: the code in the subject`)
        assert.equal(count(text, l.code), 1, `${at}: the code in the text`)
        assert.equal(count(html, l.code), 1, `${at}: the code in the HTML`)
      }
    }
    const w = SENT_IN[t]
    const iv = w.invite
    const n = note(
      [iv.invited(EVIL('sender'), EVIL('ws')), iv.project([EVIL('p1'), EVIL('p2')])],
      { label: iv.join, url: 'https://usetuff.com/invite/A-b_9' },
      [iv.expires(7), iv.sentWith],
      t,
    )
    assert.doesNotMatch(n.html, /<i data-|onmouseover="/, `${t} invite: a stranger's text unescaped`)
    assert.equal(count(n.text, 'https://usetuff.com/invite/A-b_9'), 1, `${t} invite: the link in the text`)
    assert.equal(count(n.html, 'href="https://usetuff.com/invite/A-b_9"'), 1, `${t} invite: the link in the HTML`)
    const dg = digestLetter(
      EVIL('name'),
      [{ workspace: EVIL('ws'), title: EVIL('title'), line: EVIL('line'), url: 'https://usetuff.com/a/b/tasks/1' }],
      3,
      'https://usetuff.com/digest/off?u=x&t=y',
      t,
      EVIL('brand'),
    )
    assert.doesNotMatch(dg.html, /<i data-|onmouseover="/, `${t} digest: a stranger's text unescaped`)
    assert.doesNotMatch(dg.subject, /evil|<|\r|\n/, `${t} digest: no name in the subject`)
    assert.equal(count(dg.html, 'href="https://usetuff.com/digest/off?u=x&amp;t=y"'), 1, `${t} digest: the way off`)
    assert.equal(count(dg.text, 'https://usetuff.com/digest/off?u=x&t=y'), 1, `${t} digest: the way off in the text`)
  }
})
