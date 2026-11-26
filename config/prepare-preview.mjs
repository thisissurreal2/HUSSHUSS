// Run only in a disposable git archive. This script does not create cloud resources.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const [account, name] = process.argv.slice(2)
assert.match(account ?? '', /^[a-z0-9-]+$/, 'Provide the exact lowercase sandbox GitHub account.')
assert.match(name ?? '', /^[A-Za-z0-9_.-]+$/, 'Provide the exact sandbox repository name.')
assert.notEqual(account, 'thisissurreal2', 'Use a separate GitHub account for preview.')
for (let directory = dirname(join(root, 'package.json')); ; directory = dirname(directory)) {
  assert.ok(!existsSync(join(directory, '.git')), 'Preview overlay requires a disposable archive outside every Git checkout.')
  if (dirname(directory) === directory) break
}
for (const local of ['.env', '.env.local', '.env.production', '.env.production.local', '.dev.vars', '.wrangler']) {
  assert.ok(!existsSync(join(root, local)), 'Unexpected local config in the archive: ' + local)
}

const repository = account + '/' + name
const expectedChanges = [
  ['functions/_shared/github.ts', [['thisissurreal2/husshuss-data', repository.toLowerCase(), 1]]],
  ['src/githubConnection.ts', [
    ['thisissurreal2/HUSSHUSS-data', repository, 1],
    ["value.account === 'thisissurreal2'", "value.account === '" + account + "'", 1],
  ]],
  ['src/BackupRecovery.tsx', [['thisissurreal2/HUSSHUSS-data', repository, 2]]],
]

const overlay = expectedChanges.map(([name, substitutions]) => {
  const path = join(root, name)
  let source = readFileSync(path, 'utf8')
  for (const [before, after, count] of substitutions) {
    assert.equal(source.split(before).length - 1, count, 'Unexpected production pin in ' + name)
    source = source.replaceAll(before, after)
  }
  assert.doesNotMatch(source, /thisissurreal2\/husshuss-data/i, name)
  return { path, source }
})
for (const { path, source } of overlay) writeFileSync(path, source)
console.log('Prepared sandbox-only repository pins in three source files.')
