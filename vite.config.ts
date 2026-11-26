import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'
import { createPagesHeaders } from './config/securityHeaders.ts'
import { offlineShell } from './config/offlineShell.ts'

function pagesSecurityHeaders(): Plugin {
  let headers = ''
  return {
    name: 'husshuss-pages-security-headers',
    apply: 'build',
    configResolved(config) {
      headers = createPagesHeaders(config.env.VITE_PUSH_API_URL)
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headers })
    },
  }
}

export default defineConfig(({ mode }) => ({
  // The rollback artifact keeps the v4 database code and push-only worker,
  // so it can recover from an offline-shell defect without reopening writes to v3 clients.
  plugins: [react(), tailwindcss(), pagesSecurityHeaders(), ...(mode === 'rollback' ? [] : [offlineShell()])],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // Keep React's runtime reusable across application-only releases.
              // All application screens retain their existing static imports.
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
}))
