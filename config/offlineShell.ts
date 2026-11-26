import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const publicAssets = [
  'app-icon.svg', 'apple-touch-icon.png', 'favicon.svg',
  'icon-192.png', 'icon-512.png', 'icons.svg', 'manifest.webmanifest',
]

export function offlineShell(): Plugin {
  let root = ''
  return {
    name: 'husshuss-offline-shell',
    apply: 'build',
    configResolved(config) {
      if (config.base !== '/') throw new Error('The offline shell requires a root deployment.')
      root = config.root
    },
    async writeBundle({ dir }, bundle) {
      if (!dir) throw new Error('The offline shell requires a build output directory.')
      const output = resolve(root, dir)
      // Include every emitted code chunk and supported static asset, including lazy imports.
      const emitted = Object.keys(bundle).filter((name) =>
        /^assets\/(?:[\w.-]+\/)*[\w.-]+\.(?:m?js|css|woff2?|ttf|otf|png|jpe?g|webp|avif|svg|gif|ico)$/i.test(name),
      )
      const names = [...new Set(['index.html', ...publicAssets, ...emitted])].sort()
      const inventory = await Promise.all(names.map(async (name) => {
        const bytes = await readFile(resolve(output, name))
        // Pages redirects index.html to its canonical directory URL.
        return [name === 'index.html' ? '/' : '/' + name,
          'sha256-' + createHash('sha256').update(bytes).digest('base64')]
      }))
      const push = await readFile(resolve(root, 'public/sw.js'), 'utf8')
      const offline = await readFile(resolve(root, 'config/offline-worker.js'), 'utf8')
      const release = createHash('sha256').update(JSON.stringify(inventory))
        .update(push).update(offline).digest('hex')
      await writeFile(resolve(output, 'sw.js'),
        `const release = ${JSON.stringify(release)};\nconst inventory = ${JSON.stringify(inventory)};\n${offline}\n${push}`)
    },
  }
}
