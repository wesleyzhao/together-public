import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkPublicAssets } from '../server/privacy'

test('the public directory only accepts bundled assets and never follows links', (t) => {
  checkPublicAssets('public')
  const root = mkdtempSync(join(tmpdir(), 'static-assets-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const assets = join(root, 'assets')
  mkdirSync(join(assets, 'sample'), { recursive: true })
  for (const filename of ['Together-setup.txt', 'sample/IMG_0001.jpg', 'AuthKey.p8']) {
    const file = join(assets, filename)
    writeFileSync(file, 'dummy')
    assert.throws(() => checkPublicAssets(assets), /Unexpected entry/)
    rmSync(file)
  }
  symlinkSync('elsewhere', join(assets, 'theme.js'))
  assert.throws(() => checkPublicAssets(assets), /Unexpected entry/)
  symlinkSync(assets, join(root, 'public'))
  assert.throws(() => checkPublicAssets(join(root, 'public')), /symlinks/)
})
