import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { sampleLibrary } from '../src/sample'

// Vite copies public/ verbatim, even files ignored by Git or server.fs.deny.
// Check the working directory before starting Vite or packaging the iOS app.
export function checkPublicAssets(root: string) {
  const photos = new Set(sampleLibrary().album.photos.map((photo) => photo.url))
  const files = new Set(['theme.js', 'together.png', 'together.svg', 'THIRD_PARTY_NOTICES.txt'])
  function visit(folder: string) {
    const path = join(root, folder)
    if (lstatSync(path).isSymbolicLink()) throw new Error('Remove symlinks from public/.')
    for (const item of readdirSync(path, { withFileTypes: true })) {
      const file = folder + item.name
      if (item.isDirectory() && (file === 'apps' || file === 'sample')) {
        visit(file + '/')
      } else if (
        !item.isFile() ||
        !(files.has(file) || photos.has('/' + file) || /^apps\/[a-z0-9-]+\.svg$/.test(file))
      ) {
        throw new Error('Unexpected entry in public/. Check the static assets before building.')
      }
    }
  }
  visit('')
}
