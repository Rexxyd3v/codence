import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildProjectContext } from '../src/services/projectContext.js'

function file(path, content) {
  return {
    path,
    versions: [
      { number: 2, content },
      { number: 1, content: 'old version' },
    ],
  }
}

test('project context uses the latest published source and excludes credential files', () => {
  const result = buildProjectContext(
    {
      name: 'Codence',
      files: [
        file('README.md', 'Project docs'),
        file('src/main.js', 'export const main = true;'),
        file('.env', 'PASSWORD=secret'),
        file('config/firebase.json', '{"type":"service_account","private_key":"hidden"}'),
      ],
    },
    'What does this project do?'
  )
  assert.deepEqual(
    result.inventory.map(entry => entry.path),
    ['README.md', 'src/main.js']
  )
  assert(result.sources.every(source => source.version === 2 && source.complete))
  assert.deepEqual(result.coverage, {
    totalFiles: 4,
    fullFiles: 2,
    excerptFiles: 0,
    excludedFiles: 2,
  })
  assert(!JSON.stringify(result).includes('PASSWORD=secret'))
})

test('large projects retain a project-wide source sample within the byte budget', () => {
  const files = Array.from({ length: 25 }, (_, index) =>
    file('src/file-' + index + '.js', 'é'.repeat(20_000))
  )
  files.push(file('src/voice_chat.js', 'voice handler\n' + '音'.repeat(10_000)))
  const result = buildProjectContext({ name: 'Large project', files }, 'Trace voice_chat')
  assert.equal(result.sources.length, files.length)
  assert.equal(result.sources[0].path, 'src/voice_chat.js')
  assert(
    result.sources.every(source => source.content.length > 0 && !source.content.endsWith('\uFFFD'))
  )
  assert(
    result.sources.reduce((size, source) => size + Buffer.byteLength(source.content), 0) <= 160_000
  )
  assert.equal(result.coverage.fullFiles + result.coverage.excerptFiles, files.length)
})
