import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bodyWords, maskSecrets, secretsIn, TUFF_PREFIXES } from '../src/index.js'

/*
 * Keys in text. Every key here is made of
 * a letter pattern and never was one; they are joined from halves, so a
 * scanner reading this repository does not take the file for a leak.
 */

const run = (n: number, of = 'aB3dE5gH7jK9mN1pQ2') => of.repeat(Math.ceil(n / of.length)).slice(0, n)
const PEM = ['-----BEGIN RSA PRIVATE', ' KEY-----'].join('')
const PEM_END = ['-----END RSA PRIVATE', ' KEY-----'].join('')

const KEYS: [string, string][] = [
  ['anthropic', `sk-${'ant'}-api03-${run(93)}AA`],
  ['openai', `sk-${run(48)}`],
  ['openai', `sk-${'proj'}-${run(20)}_${run(20)}-${run(40)}`],
  ['openai', `sk-${'svcacct'}-${run(60)}`],
  ['github', `ghp_${run(36)}`],
  ['github', `gho_${run(36)}`],
  ['github', `ghu_${run(36)}`],
  ['github', `ghr_${run(76)}`],
  ['github', `ghs_${run(36)}`],
  ['github', `ghs_${run(20)}.${run(90)}.${run(40)}-_${run(8)}`],
  ['github', `github_${'pat'}_${run(22)}_${run(59)}`],
  ['aws', `AK${'IA'}IOSFODNN7ABCDEFG`],
  ['aws', `AS${'IA'}IOSFODNN7ABCDEFG`],
  ['slack', `xox${'b'}-123456789012-1234567890123-${run(24)}`],
  ['slack', `xox${'p'}-123456789012-1234567890123-${run(24)}`],
  ['stripe', `sk_${'live'}_${run(24)}`],
  ['stripe', `rk_${'live'}_${run(99)}`],
  ['google', `AI${'za'}Sy${run(33)}`],
  ...TUFF_PREFIXES.map((p): [string, string] => ['tuff', `${p}_${run(43, 'aB3-dE_5gH7jK9mN')}`]),
]

test('each format is found, whole, wherever it stands', () => {
  for (const [kind, key] of KEYS) {
    for (const [before, after] of [
      ['', ''],
      ['try ', ' please'],
      ['TOKEN=', '\nnext'],
      ['"', '"'],
      ['(`', '`)'],
      ['https://x.test/?k=', '&a=1'],
      ['log\\n', '\\n'],
      ['a%3D', ', b'],
      /* Coloured by a terminal, its escape kept or gone. */
      ['\u001b[32m', '\u001b[0m'],
      ['[1;32m', ' [K'],
    ] as const) {
      const found = secretsIn(before + key + after)
      assert.equal(found.length, 1, `${kind} after ${JSON.stringify(before)}`)
      assert.deepEqual(
        { kind: found[0]!.kind, at: found[0]!.at, length: found[0]!.length },
        { kind, at: before.length, length: key.length },
        `${kind} after ${JSON.stringify(before)}`,
      )
    }
  }
})

test('slanted by Markdown, a key is a key; one of no fixed length may take the mark after it', () => {
  for (const [kind, key] of KEYS) {
    const [found, more] = secretsIn(`Use _${key}_ then`)
    assert.ok(found && !more, kind)
    assert.equal(found.at, 5, kind)
    assert.ok(found.length === key.length || found.length === key.length + 1, kind)
    assert.ok(!maskSecrets(`Use _${key}_ then`).includes(key.slice(-12)), kind)
  }
})

test('the stop a sentence ends with is not a part of the key', () => {
  for (const [kind, key] of KEYS) {
    const [one] = secretsIn(`It is ${key}. Try it.`)
    assert.equal(one?.length, key.length, kind)
  }
})

test('a private key is found from its first line to its last', () => {
  const key = `${PEM}\n${`${run(64)}\n`.repeat(8)}${PEM_END}`
  assert.deepEqual(
    secretsIn(`before\n${key}\nafter`).map((s) => [s.kind, s.at, s.length]),
    [['private_key', 7, key.length]],
  )
  /* On one line, as a .env holds it. */
  const flat = key.replaceAll('\n', '\\n')
  assert.equal(secretsIn(`K="${flat}"`)[0]?.length, flat.length)
  /* Cut in the middle: what came of it is still most of a key. */
  const cut = `${PEM}\n${`${run(64)}\n`.repeat(3)}`
  assert.equal(maskSecrets(cut), `${PEM}…\n`)
  /* The header alone is asked about; the words after it are not cut. */
  assert.equal(secretsIn(`${PEM} is how it begins`)[0]?.length, PEM.length)
  /* A header in one paragraph and a whole key in the next are two. */
  assert.equal(secretsIn(`${PEM} is how it begins\n${key}`).length, 2)
  /* And a public one is nobody's secret. */
  assert.deepEqual(secretsIn('-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----'), [])
  assert.deepEqual(secretsIn('-----BEGIN CERTIFICATE-----'), [])
})

test('what agents paste all day is not a key', () => {
  const jwt = `${'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'}.${'eyJzdWIiOiIxMjM0NTY3ODkwIn0'}.${run(43, 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U')}`
  for (const text of [
    'sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    'sha512-z4PhNX7vuL3xVChQ1m2AB9Yg5AULVxXcg/SpIdNs6c5H0NE8XYXysP+DGNKHfuwvY7kxvUdBeoGlODJ6+SfaPg==',
    '6f9619ff-8b86-4d01-b42d-00cf4fc964ff',
    '8e7e0d8531b829eca2e733e19369b69eb59a37e58',
    jwt,
    `req_${run(43).toLowerCase()} trace ${jwt}`,
    'a task-runner, a disk-usage report and a risk-assessment-of-the-whole-plan-2026-q4',
    'task-0123456789abcdef0123456789abcdef0123',
    'sk-learn and sk-SK and sk-ant-colony',
    'the prefixes are ghp_, gho_, sk-ant- and AKIA',
    `ghp_${run(35)}`,
    `AK${'IA'}IOSFODNN7ABCDEFGH1`,
    `sk_${'test'}_${run(24)}`,
    'code_review_comments_are_refused_when_closed',
    'ref_some_long_snake_case_identifier_name_here_ok',
    'code_a_name_in_a_log_as_long_as_a_token_is_xyz',
    'inv_0001 tok_abc whs_',
    'the ASIANDEVELOPMENTBANK sent its report',
  ])
    assert.deepEqual(secretsIn(text), [], text)
})

test('masked, a key is its prefix and nothing of the rest', () => {
  for (const [kind, key] of KEYS) {
    const said = maskSecrets(`it printed ${key} and went on`)
    assert.match(said, /^it printed \S+… and went on$/, kind)
    assert.ok(key.length - said.length + 'it printed  and went on'.length >= 15, kind)
    assert.deepEqual(secretsIn(said), [], kind)
  }
  assert.equal(maskSecrets(`ghp_${run(36)} ghp_${run(36)}`), 'ghp_… ghp_…')
  assert.equal(maskSecrets('nothing here'), 'nothing here')
  const key = `${PEM}\n${`${run(64)}\n`.repeat(8)}${PEM_END}`
  assert.equal(maskSecrets(`a ${key} b`), `a ${PEM}… b`)
  assert.deepEqual(secretsIn(maskSecrets(key)), [])
})

/*
 * Linear: twice the text is about twice the time. Counted rather than
 * clocked — the slowest of these took fifty milliseconds on a quiet laptop
 * and quadratic would be minutes, so a second fails only for that.
 */
test('two hundred thousand characters made to be slow are read at once', () => {
  const long = (of: string) => of.repeat(Math.ceil(200_000 / of.length)).slice(0, 200_000)
  for (const of of [
    'sk-',
    'sk-ant-',
    'sk-proj-',
    `sk-${'proj'}-${run(30)} `,
    'ghs_',
    'ghs_.',
    `ghs_${'.'.repeat(400)}`,
    'github_pat_',
    'AKIA',
    'AIza',
    'xoxb-',
    'code_',
    `tok_${run(42)}`,
    '-----BEGIN ',
    PEM,
    `${PEM}\n`,
    `${PEM}${' '.repeat(500)}`,
    `${PEM}\n${run(64)}\n`,
    `${PEM}-----END `,
    '-----END ',
    'a',
    ' ',
    '\\n',
    '%3D',
  ]) {
    const text = long(of)
    const started = performance.now()
    secretsIn(text)
    maskSecrets(text)
    assert.ok(performance.now() - started < 1000, `${JSON.stringify(of.slice(0, 40))} took ${Math.round(performance.now() - started)} ms`)
  }
  /* One header, and nothing but its lines or its spaces after it. */
  for (const text of [`${PEM}${long('A')}`, `${PEM}${long(' ')}`, `${PEM}${long('\\n')}`, `ghs_a${long('.')}`, `sk-${long('a')}`]) {
    const started = performance.now()
    secretsIn(text)
    assert.ok(performance.now() - started < 1000, text.slice(0, 40))
  }
})

test("a body's words read as they do on the page, and what is not on it is beside them", () => {
  const key = `ghp_${run(36)}`
  const body = {
    type: 'doc',
    content: [
      { type: 'heading', content: [{ type: 'text', text: 'Deploy' }] },
      { type: 'paragraph' },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'use ' },
          { type: 'text', text: key.slice(0, 10), marks: [{ type: 'bold' }] },
          { type: 'text', text: key.slice(10) },
          { type: 'mention', attrs: { id: 'x', label: 'Ann' } },
        ],
      },
      {
        type: 'bulletList',
        content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'here', marks: [{ type: 'link', attrs: { href: `https://x.test/?t=${key}` } }] }],
      },
    ],
  }
  const { text, beside } = bodyWords(body)
  assert.equal(text, `Deploy\n\nuse ${key}\uFFFC\none\nhere\n`)
  assert.deepEqual(
    secretsIn(text).map((s) => s.at),
    [12],
  )
  assert.deepEqual(beside, [{ at: text.indexOf('here'), text: `https://x.test/?t=${key}` }])
  for (const odd of [null, undefined, 'words', 3, [], {}, { content: 'x' }, { type: 'doc', content: [null, 1, { text: 2 }] }])
    assert.doesNotThrow(() => bodyWords(odd))
})
