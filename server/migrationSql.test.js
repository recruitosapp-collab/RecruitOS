import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const migrationDirectory = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))

test('Supabase migration files contain real line breaks, not escaped newline text', async () => {
  const entries = await readdir(migrationDirectory, { withFileTypes: true })
  const migrationFiles = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
  assert.ok(migrationFiles.length > 0, 'Supabase migrations must be present')

  for (const entry of migrationFiles) {
    const source = await readFile(join(migrationDirectory, entry.name), 'utf8')
    assert.equal(source.includes('\\n'), false, entry.name + ' contains a literal escaped newline sequence')
    assert.equal(source.endsWith('\n'), true, entry.name + ' must end with a newline')
  }
})
