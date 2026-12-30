import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { VERSION } from '../src/version.js'

const chart = (name: string) => readFileSync(new URL(`../../charts/tuff/${name}`, import.meta.url), 'utf8')

test('the Helm chart is the release the server says it is', () => {
  const yaml = chart('Chart.yaml')
  assert.equal(/^version: (.+)$/m.exec(yaml)?.[1], VERSION)
  assert.equal(/^appVersion: "(.+)"$/m.exec(yaml)?.[1], VERSION)
})

/* Uninstalling is one word, and what people wrote does not go with it. */
test('the secrets and the files outlive the chart', () => {
  for (const file of ['templates/secret.yaml', 'templates/volumes.yaml']) assert.match(chart(file), /helm\.sh\/resource-policy: keep/, file)
})

test('the worker starts as it does under compose', () => {
  const compose = readFileSync(new URL('../../docker-compose.prod.yml', import.meta.url), 'utf8')
  const words = ['node', '--conditions=compiled', 'server/dist/worker.js']
  assert.ok(chart('templates/app.yaml').includes(`exec ${words.join(' ')}`))
  assert.ok(
    compose.replaceAll("'", '"').includes(JSON.stringify(words).replaceAll(',', ', ')),
    'docker-compose.prod.yml starts it another way now',
  )
})
