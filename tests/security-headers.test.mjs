import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'vite'

async function withHeaders(run) {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { createPagesHeaders } = await vite.ssrLoadModule('/config/securityHeaders.ts')
    await run(createPagesHeaders)
  } finally {
    await vite.close()
  }
}

test('static policy restricts scripts, framing and connections while retaining app assets and inline styles', async () => {
  await withHeaders((create) => {
    const text = create()
    assert.match(text, /^\/\*\n  Content-Security-Policy: default-src 'none'; script-src 'self';/)
    assert.match(text, /; connect-src 'self'; worker-src 'self'; manifest-src 'self';/)
    assert.match(text, /; frame-ancestors 'none';/)
    assert.match(text, /style-src 'self' 'unsafe-inline';/)
    assert.doesNotMatch(text, /script-src[^;]*unsafe|connect-src[^;]*https:|\n  Access-Control-Allow-Origin/)
    assert.match(text, /X-Frame-Options: DENY/)
    assert.match(text, /X-Content-Type-Options: nosniff/)
    assert.match(text, /Referrer-Policy: no-referrer/)
    assert.match(text, /Permissions-Policy: camera=\(\), microphone=\(\), geolocation=\(\)/)
    assert.match(text, /\/sw\.js\n  Cache-Control: no-cache\n/)
  })
})

test('notification policy permits only the configured HTTPS origin and rejects invalid build URLs', async () => {
  await withHeaders((create) => {
    const text = create('https://notifications.example.test:8443/api/')
    assert.match(text, /connect-src 'self' https:\/\/notifications\.example\.test:8443;/)
    assert.doesNotMatch(text, /connect-src[^;]*\/api/)
    for (const invalid of ['http://example.test', 'not a URL', 'https://user:secret@example.test', 'https://example.test/?q=1', 'https://example.test/#fragment']) {
      assert.throws(() => create(invalid), /VITE_PUSH_API_URL/)
    }
  })
})

test('GitHub and notification API responses protect sensitive JSON without breaking notification CORS', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { jsonResponse } = await vite.ssrLoadModule('/functions/_shared/github.ts')
    const { default: worker } = await vite.ssrLoadModule('/push-worker/worker.ts')
    const origin = 'https://app.example.test'
    const env = { APP_ORIGIN: origin, VAPID_PUBLIC_KEY: 'synthetic-public', VAPID_PRIVATE_KEY: 'synthetic-private', VAPID_SUBJECT: 'mailto:test@example.test' }
    const allowed = await worker.fetch(new Request('https://push.example.test/config', { headers: { Origin: origin } }), env)
    const denied = await worker.fetch(new Request('https://push.example.test/config'), env)
    assert.equal(allowed.status, 200)
    assert.equal(allowed.headers.get('access-control-allow-origin'), origin)
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.get('access-control-allow-origin'), null)
    for (const response of [allowed, denied, jsonResponse({ ok: true }), jsonResponse({ error: 'test' }, 403)]) {
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
      assert.equal(response.headers.get('x-frame-options'), 'DENY')
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    }
  } finally {
    await vite.close()
  }
})
