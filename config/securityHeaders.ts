/** Static Cloudflare Pages headers. Functions and the push Worker set their own headers. */
export function createPagesHeaders(pushApiUrl?: string): string {
  const connections = ["'self'"]
  if (pushApiUrl) {
    let url: URL
    try {
      url = new URL(pushApiUrl)
    } catch {
      throw new Error('VITE_PUSH_API_URL must be an absolute HTTPS URL.')
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('VITE_PUSH_API_URL must be an HTTPS URL without credentials, query or fragment.')
    }
    connections.push(url.origin)
  }
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    // Existing React components use inline styles for progress and chart geometry.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connections.join(' ')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ')
  return [
    '/*',
    `  Content-Security-Policy: ${policy}`,
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: no-referrer',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    '',
    '/sw.js',
    '  Cache-Control: no-cache',
    '',
  ].join('\n')
}
