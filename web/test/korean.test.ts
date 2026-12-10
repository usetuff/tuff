import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchim, josa } from '../src/words/ko/grammar.js'

/*
 * A Korean particle is chosen by the sound the word before it ends on —
 * `web/src/words/ko/grammar.ts`, `docs/specs/languages.md`.
 */

test('a Hangul syllable says its own final consonant', () => {
  assert.equal(batchim('작업'), 17)
  assert.equal(batchim('프로젝트'), 0)
  assert.equal(batchim('서울'), 8)
  assert.equal(batchim('  할 일 '), 8)
  assert.equal(batchim('Sam'), null)
  assert.equal(batchim(''), null)
})

test('the particle follows a final consonant or a vowel', () => {
  assert.equal(josa('작업', '을'), '작업을')
  assert.equal(josa('프로젝트', '을'), '프로젝트를')
  assert.equal(josa('프로젝트', '를'), '프로젝트를')
  assert.equal(josa('민준', '이'), '민준이')
  assert.equal(josa('지아', '이'), '지아가')
  assert.equal(josa('디자인', '은'), '디자인은')
  assert.equal(josa('마케팅', '과'), '마케팅과')
  assert.equal(josa('지아', '와'), '지아와')
  assert.equal(josa('보드', '이에요'), '보드예요')
  assert.equal(josa('목록', '이에요'), '목록이에요')
})

test('ㄹ takes 로, as a vowel does', () => {
  assert.equal(josa('서울', '으로'), '서울로')
  assert.equal(josa('완료', '으로'), '완료로')
  assert.equal(josa('진행 중', '으로'), '진행 중으로')
})

test('a digit is read as Korean reads it', () => {
  assert.equal(josa('1', '을'), '1을')
  assert.equal(josa('2', '을'), '2를')
  assert.equal(josa('10', '이'), '10이')
  assert.equal(josa('7', '으로'), '7로')
  assert.equal(josa('3', '으로'), '3으로')
})

test('a word that cannot be read gets both, as Korean software writes it', () => {
  assert.equal(josa('Sam', '이'), 'Sam이(가)')
  assert.equal(josa('Slack', '을'), 'Slack을(를)')
  assert.equal(josa('Design', '으로'), 'Design(으)로')
  assert.equal(josa('Mark', '이에요'), 'Mark(이)에요')
})

test('closing punctuation and quotes are not what the particle is chosen by', () => {
  assert.equal(josa('“작업”', '을'), '“작업”을')
  assert.equal(josa('프로젝트)', '을'), '프로젝트)를')
})
