import assert from 'node:assert/strict'
import { generateKeyPairSync, verify as verifySignature } from 'node:crypto'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const originalFetch = globalThis.fetch
const appOrigin = 'https://husshuss-app.pages.dev'
const appId = '5716182'
const repositoryName = 'thisissurreal2/HUSSHUSS-data'
const installationId = '180968038'
const installToken = 'test-installation-token-with-enough-length'
let vite
let env
let appPublicKey
let createInstallState
let onFirstInstallCallback
let onExistingConnectionGet
let onExistingConnectionPost
let onSyncMetadataGet
let onSyncDownloadGet
let onSyncUploadPost
let clientSync
let maxRemoteBackupFileBytes
let withConnectionTimeout
let fetchCalls
let remoteBackupRecord
let successfulRemotePuts

before(async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  appPublicKey = publicKey
  env = {
    APP_ORIGIN: appOrigin,
    ALLOWED_REPOSITORY: repositoryName,
    GITHUB_APP_ID: appId,
    GITHUB_APP_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    GITHUB_APP_SLUG: 'husshuss-cloud-sync',
    SESSION_SIGNING_KEY: 'a'.repeat(64),
  }
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  const helper = await vite.ssrLoadModule('/functions/_shared/github.ts')
  const callback = await vite.ssrLoadModule('/functions/api/github/callback.ts')
  const existing = await vite.ssrLoadModule('/functions/api/github/connect-existing.ts')
  const syncMetadata = await vite.ssrLoadModule('/functions/api/github/sync/metadata.ts')
  const syncDownload = await vite.ssrLoadModule('/functions/api/github/sync/download.ts')
  const syncUpload = await vite.ssrLoadModule('/functions/api/github/sync/upload.ts')
  const syncHelper = await vite.ssrLoadModule('/functions/_shared/githubSync.ts')
  const connectionRequest = await vite.ssrLoadModule('/src/connectionRequest.ts')
  clientSync = await vite.ssrLoadModule('/src/githubSync.ts')
  createInstallState = helper.createInstallState
  onFirstInstallCallback = callback.onRequestGet
  onExistingConnectionGet = existing.onRequestGet
  onExistingConnectionPost = existing.onRequestPost
  onSyncMetadataGet = syncMetadata.onRequestGet
  onSyncDownloadGet = syncDownload.onRequestGet
  onSyncUploadPost = syncUpload.onRequestPost
  maxRemoteBackupFileBytes = syncHelper.MAX_REMOTE_BACKUP_FILE_BYTES
  withConnectionTimeout = connectionRequest.withConnectionTimeout
})

after(async () => {
  globalThis.fetch = originalFetch
  await vite?.close()
})

function installationResponse(overrides = {}) {
  return {
    id: Number(installationId),
    app_id: Number(appId),
    account: { login: 'thisissurreal2' },
    repository_selection: 'selected',
    target_type: 'User',
    permissions: { metadata: 'read', contents: 'write' },
    ...overrides,
  }
}

const encryptedBackupText = JSON.stringify({
  format: 'husshuss-encrypted-backup',
  version: 1,
  cipher: 'AES-256-GCM',
  kdf: 'PBKDF2-SHA-256',
  iterations: 600_000,
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  iv: 'AAAAAAAAAAAAAAAA',
  ciphertext: 'AAAAAAAAAAAAAAAAAAAAAAAA',
})

function remoteBackupFile(revision = 1) {
  const content = JSON.stringify({
    format: 'husshuss-cloud-backup',
    version: 1,
    revision,
    versionId: `00000000-0000-4000-8000-${String(revision).padStart(12, '0')}`,
    updatedAt: '2026-01-01T00:00:00.000Z',
    encryptedBackup: encryptedBackupText,
  })
  return {
    sha: 'a'.repeat(40),
    content,
    revision,
    size: Buffer.byteLength(content),
  }
}

function mockGitHub({
  installation = installationResponse(),
  repositories,
  initialRemoteBackup = null,
  metadataSizeOverride,
  blobSizeOverride,
  beforePut,
  onSuccessfulPut,
  failAt,
  failWith,
  failBody,
  networkFailAt,
  invalidJsonAt,
  beforeRepositoryResponse,
} = {}) {
  fetchCalls = []
  remoteBackupRecord = initialRemoteBackup
  successfulRemotePuts = 0
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    fetchCalls.push({ url, init })
    assert.equal(init.headers['X-GitHub-Api-Version'], '2026-03-10')
    if (url.pathname.startsWith('/app/')) {
      const authorization = init.headers.Authorization
      assert.match(authorization, /^Bearer /)
      const jwt = authorization.slice('Bearer '.length)
      const [encodedHeader, encodedPayload, encodedSignature] = jwt.split('.')
      const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString())
      const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString())
      const now = Math.floor(Date.now() / 1000)
      assert.equal(header.alg, 'RS256')
      assert.equal(claims.iss, appId)
      assert.ok(claims.iat <= now - 59 && claims.iat >= now - 65)
      assert.equal(claims.exp - claims.iat, 9 * 60)
      assert.ok(claims.exp <= now + 8 * 60)
      assert.equal(verifySignature(
        'RSA-SHA256',
        Buffer.from(`${encodedHeader}.${encodedPayload}`),
        appPublicKey,
        Buffer.from(encodedSignature, 'base64url'),
      ), true)
    }
    if (networkFailAt === url.pathname) throw new TypeError('mock network failure')
    if (failWith && (!failAt || failAt === url.pathname)) {
      const body = typeof failBody === 'function'
        ? failBody(init)
        : failBody ?? { message: 'mock verification failure' }
      return Response.json(body, {
        status: failWith,
        headers: { 'x-github-request-id': 'MOCK-REQUEST-ID' },
      })
    }
    if (invalidJsonAt === url.pathname) return new Response('not-json', { status: 200 })
    if (url.pathname === `/app/installations/${installationId}` && init.method !== 'POST') {
      return Response.json(installation)
    }
    if (url.pathname === `/app/installations/${installationId}/access_tokens` && init.method === 'POST') {
      assert.deepEqual(JSON.parse(init.body), { permissions: { metadata: 'read', contents: 'write' } })
      return Response.json({ token: installToken })
    }
    if (url.pathname === '/installation/repositories') {
      assert.equal(init.headers.Authorization, `Bearer ${installToken}`)
      const response = Response.json(repositories ?? {
        total_count: 1,
        repositories: [{ full_name: repositoryName, private: true }],
      })
      beforeRepositoryResponse?.()
      return response
    }
    if (url.pathname === `/repos/${repositoryName.toLowerCase()}/contents/husshuss/encrypted-backup-v1.json` && init.method === 'PUT') {
      const payload = JSON.parse(init.body)
      await beforePut?.(payload, remoteBackupRecord)
      if ((!remoteBackupRecord && Object.hasOwn(payload, 'sha'))
        || (remoteBackupRecord && payload.sha !== remoteBackupRecord.sha)) {
        return Response.json({ message: 'Conflict: file SHA does not match' }, { status: 409 })
      }
      const sha = `${String((remoteBackupRecord?.revision ?? 0) + 1).padStart(40, '0')}`
      const content = Buffer.from(payload.content, 'base64').toString('utf8')
      remoteBackupRecord = {
        sha,
        content,
        revision: (remoteBackupRecord?.revision ?? 0) + 1,
        size: Buffer.byteLength(content),
      }
      successfulRemotePuts += 1
      onSuccessfulPut?.(remoteBackupRecord, successfulRemotePuts)
      return Response.json({ content: { sha, size: remoteBackupRecord.size } })
    }
    if (url.pathname === `/repos/${repositoryName.toLowerCase()}/contents/husshuss/encrypted-backup-v1.json`) {
      if (!remoteBackupRecord) return Response.json({ message: 'Not Found' }, { status: 404 })
      return Response.json({
        type: 'file',
        sha: remoteBackupRecord.sha,
        size: metadataSizeOverride ?? remoteBackupRecord.size,
      })
    }
    if (url.pathname.startsWith(`/repos/${repositoryName.toLowerCase()}/git/blobs/`)) {
      if (!remoteBackupRecord || url.pathname.endsWith(remoteBackupRecord.sha) === false) {
        return Response.json({ message: 'Not Found' }, { status: 404 })
      }
      return Response.json({
        sha: remoteBackupRecord.sha,
        size: blobSizeOverride ?? remoteBackupRecord.size,
        encoding: 'base64',
        content: Buffer.from(remoteBackupRecord.content).toString('base64'),
      })
    }
    throw new Error(`Unexpected mocked GitHub request: ${url}`)
  }
}

async function beginExistingConnection() {
  const response = await onExistingConnectionGet({
    request: new Request(`${appOrigin}/api/github/connect-existing`),
    env,
  })
  assert.equal(response.status, 200)
  const body = await response.json()
  const stateCookie = response.headers.getSetCookie().find((cookie) => cookie.startsWith('__Host-husshuss_github_state='))
  assert.ok(stateCookie)
  return { state: body.state, cookie: stateCookie.split(';')[0] }
}

async function submitExistingConnection({
  state,
  cookie,
  id = installationId,
  modifyRequest,
  requestEnv = env,
}) {
  const request = new Request(`${appOrigin}/api/github/connect-existing`, {
    method: 'POST',
    headers: {
      Origin: appOrigin,
      'Content-Type': 'application/json',
      'Sec-Fetch-Site': 'same-origin',
      Cookie: cookie,
    },
    body: JSON.stringify({ state, installationId: id }),
  })
  modifyRequest?.(request)
  return onExistingConnectionPost({
    request,
    env: requestEnv,
  })
}

async function establishSessionCookie() {
  const challenge = await beginExistingConnection()
  const response = await submitExistingConnection(challenge)
  assert.equal(response.status, 200)
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith('__Host-husshuss_github='))
  assert.ok(cookie)
  return cookie.split(';')[0]
}

function syncContext(path, method, cookie, body) {
  const headers = { Cookie: cookie }
  if (method === 'POST') {
    headers.Origin = appOrigin
    headers['Content-Type'] = 'application/json'
    headers['Sec-Fetch-Site'] = 'same-origin'
  }
  return {
    request: new Request(`${appOrigin}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
  }
}

async function captureUnexpectedFailure(challenge, options = {}) {
  const logged = []
  const originalError = console.error
  console.error = (...values) => logged.push(values.join(' '))
  try {
    const response = await submitExistingConnection({ ...challenge, ...options })
    return { response, logged }
  } finally {
    console.error = originalError
  }
}

test('GitHub connection handler verification with mocked GitHub', async (context) => {
  await context.test('legacy callback handler verifies its input when tested independently of route availability', async () => {
    mockGitHub()
    const { state, cookie } = await createInstallState(env)
    const response = await onFirstInstallCallback({
      request: new Request(`${appOrigin}/api/github/callback?setup_action=install&installation_id=${installationId}&state=${encodeURIComponent(state)}`, {
        headers: { Cookie: cookie.split(';')[0] },
      }),
      env,
    })
    assert.equal(response.status, 302)
    assert.equal(new URL(response.headers.get('Location')).searchParams.get('github_connection'), 'complete')
    const cookies = response.headers.getSetCookie()
    assert.ok(cookies.some((value) => value.startsWith('__Host-husshuss_github=') && value.includes('HttpOnly') && value.includes('Secure')))
    assert.ok(cookies.some((value) => value.startsWith('__Host-husshuss_github_state=;') && value.includes('Max-Age=0')))
    assert.equal(fetchCalls.length, 3)
  })

  await context.test('already-installed flow issues a state-bound session only after verification', async () => {
    mockGitHub()
    const challenge = await beginExistingConnection()
    const response = await submitExistingConnection(challenge)
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.connected, true)
    assert.equal(result.verified, true)
    assert.equal(result.account, 'thisissurreal2')
    assert.equal(result.repository, repositoryName)
    assert.equal(result.visibility, 'private')
    assert.equal(JSON.stringify(result).includes(installToken), false)
    const cookies = response.headers.getSetCookie()
    assert.ok(cookies.some((value) => value.startsWith('__Host-husshuss_github=') && value.includes('HttpOnly') && value.includes('Secure')))
    assert.ok(cookies.some((value) => value.startsWith('__Host-husshuss_github_state=;') && value.includes('Max-Age=0')))
    assert.equal(fetchCalls.length, 3)
  })

  await context.test('rejects malformed installation IDs before contacting GitHub', async () => {
    mockGitHub()
    const challenge = await beginExistingConnection()
    const response = await submitExistingConnection({ ...challenge, id: '180968038x' })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).error, 'invalid_installation')
    assert.equal(fetchCalls.length, 0)
  })

  await context.test('logs safe diagnostics for GitHub API failures at each verification stage', async (subtests) => {
    const cases = [
      {
        name: 'installation lookup',
        path: `/app/installations/${installationId}`,
        stage: 'installation_lookup',
        status: 401,
        body: { message: `Bad credentials for installation ${installationId}`, errors: [{ code: 'invalid' }] },
        expectedMessage: 'Bad credentials for installation [REDACTED_SECRET]',
      },
      {
        name: 'installation token creation',
        path: `/app/installations/${installationId}/access_tokens`,
        stage: 'installation_token_creation',
        status: 422,
        body: { message: 'Validation failed', errors: [{ code: 'unprocessable', message: 'Permission denied' }] },
      },
      {
        name: 'repository listing',
        path: '/installation/repositories',
        stage: 'repository_listing',
        status: 403,
        body: { message: 'Resource not accessible by integration' },
      },
    ]

    for (const item of cases) {
      await subtests.test(item.name, async () => {
        mockGitHub({ failAt: item.path, failWith: item.status, failBody: item.body })
        const challenge = await beginExistingConnection()
        const logged = []
        const originalError = console.error
        console.error = (...values) => logged.push(values.join(' '))
        let response
        try {
          response = await submitExistingConnection(challenge)
        } finally {
          console.error = originalError
        }

        assert.equal(response.status, 502)
        assert.deepEqual(await response.json(), { error: 'verification_unavailable' })
        assert.equal(response.headers.getSetCookie().length, 0)
        assert.equal(logged.length, 1)
        const diagnostic = JSON.parse(logged[0])
        assert.equal(diagnostic.event, 'github_installation_verification_failed')
        assert.equal(diagnostic.stage, item.stage)
        assert.equal(diagnostic.status, item.status)
        assert.equal(diagnostic.message, item.expectedMessage ?? item.body.message)
        assert.equal(diagnostic.requestId, 'MOCK-REQUEST-ID')
        assert.equal(logged[0].includes(installationId), false)
        if (item.body.errors) assert.equal(diagnostic.code, item.body.errors[0].code)
        assert.equal(logged[0].includes(env.GITHUB_APP_PRIVATE_KEY), false)
        assert.equal(logged[0].includes(installToken), false)
        assert.equal(logged[0].includes(challenge.cookie), false)
      })
    }
  })

  await context.test('logs safe network and malformed-response diagnostics without changing the public error', async (subtests) => {
    const cases = [
      {
        name: 'network failure',
        options: { networkFailAt: `/app/installations/${installationId}` },
        stage: 'installation_lookup',
        status: null,
        code: 'NETWORK_ERROR',
      },
      {
        name: 'invalid JSON response',
        options: { invalidJsonAt: `/app/installations/${installationId}` },
        stage: 'installation_lookup',
        status: 200,
        code: 'INVALID_JSON_RESPONSE',
      },
    ]

    for (const item of cases) {
      await subtests.test(item.name, async () => {
        mockGitHub(item.options)
        const challenge = await beginExistingConnection()
        const logged = []
        const originalError = console.error
        console.error = (...values) => logged.push(values.join(' '))
        let response
        try {
          response = await submitExistingConnection(challenge)
        } finally {
          console.error = originalError
        }

        assert.equal(response.status, 502)
        assert.deepEqual(await response.json(), { error: 'verification_unavailable' })
        const diagnostic = JSON.parse(logged[0])
        assert.equal(diagnostic.stage, item.stage)
        assert.equal(diagnostic.status, item.status)
        assert.equal(diagnostic.code, item.code)
      })
    }
  })

  await context.test('redacts token and JWT-shaped strings from GitHub error messages', async () => {
    const fakeToken = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789ABCDEF'
    const fakeJwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue123'
    mockGitHub({
      failAt: `/app/installations/${installationId}`,
      failWith: 401,
      failBody: { message: `Rejected ${fakeToken} ${fakeJwt}` },
    })
    const challenge = await beginExistingConnection()
    const logged = []
    const originalError = console.error
    console.error = (...values) => logged.push(values.join(' '))
    try {
      const response = await submitExistingConnection(challenge)
      assert.equal(response.status, 502)
      assert.deepEqual(await response.json(), { error: 'verification_unavailable' })
    } finally {
      console.error = originalError
    }
    assert.equal(logged.length, 1)
    assert.equal(logged[0].includes(fakeToken), false)
    assert.equal(logged[0].includes(fakeJwt), false)
    assert.match(JSON.parse(logged[0]).message, /\[REDACTED_TOKEN\].*\[REDACTED_JWT\]/)
  })

  await context.test('redacts the exact bearer credential if GitHub echoes it in an error', async () => {
    mockGitHub({
      failAt: '/installation/repositories',
      failWith: 401,
      failBody: (init) => ({ message: `Rejected ${init.headers.Authorization}` }),
    })
    const challenge = await beginExistingConnection()
    const logged = []
    const originalError = console.error
    console.error = (...values) => logged.push(values.join(' '))
    try {
      const response = await submitExistingConnection(challenge)
      assert.equal(response.status, 502)
      assert.deepEqual(await response.json(), { error: 'verification_unavailable' })
    } finally {
      console.error = originalError
    }
    assert.equal(logged.length, 1)
    assert.equal(logged[0].includes(fetchCalls[0].init.headers.Authorization), false)
    assert.match(JSON.parse(logged[0]).message, /\[REDACTED_SECRET\]/)
  })

  await context.test('returns a safe 500 and logs unexpected exceptions at each major stage', async (subtests) => {
    const cases = [
      {
        name: 'configuration',
        stage: 'configuration',
        options: {
          requestEnv: new Proxy(env, {
            get(target, property, receiver) {
              if (property === 'APP_ORIGIN') throw new TypeError('sensitive environment binding')
              return Reflect.get(target, property, receiver)
            },
          }),
        },
      },
      {
        name: 'origin validation',
        stage: 'origin_validation',
        options: {
          modifyRequest: (request) => {
            const originalGet = request.headers.get.bind(request.headers)
            request.headers.get = (name) => {
              if (name === 'Origin') throw new TypeError('sensitive header')
              return originalGet(name)
            }
          },
        },
      },
      {
        name: 'request size validation',
        stage: 'request_size_validation',
        options: {
          modifyRequest: (request) => {
            const originalGet = request.headers.get.bind(request.headers)
            request.headers.get = (name) => {
              if (name === 'Content-Length') throw new TypeError('sensitive header')
              return originalGet(name)
            }
          },
        },
      },
      {
        name: 'request body read',
        stage: 'request_body_read',
        options: {
          modifyRequest: (request) => {
            Object.defineProperty(request, 'body', { get() { throw new TypeError('sensitive body read failure') } })
          },
        },
      },
      {
        name: 'request body parse',
        stage: 'request_body_parse',
        before: () => {
          const originalParse = JSON.parse
          JSON.parse = (value, ...args) => {
            if (typeof value === 'string' && value.includes('"installationId"')) {
              throw new TypeError('sensitive parse failure')
            }
            return originalParse(value, ...args)
          }
          return () => { JSON.parse = originalParse }
        },
      },
      {
        name: 'state validation',
        stage: 'state_validation',
        options: {
          modifyRequest: (request) => {
            const originalGet = request.headers.get.bind(request.headers)
            request.headers.get = (name) => {
              if (name === 'Cookie') throw new TypeError('sensitive cookie')
              return originalGet(name)
            }
          },
        },
      },
      {
        name: 'installation verification',
        stage: 'installation_verification',
        before: () => {
          const originalImportKey = crypto.subtle.importKey.bind(crypto.subtle)
          crypto.subtle.importKey = async (format, keyData, algorithm, ...rest) => {
            if (typeof algorithm === 'object' && algorithm.name === 'RSASSA-PKCS1-v1_5') {
              throw new TypeError('sensitive signing key failure')
            }
            return originalImportKey(format, keyData, algorithm, ...rest)
          }
          return () => { crypto.subtle.importKey = originalImportKey }
        },
      },
      {
        name: 'session cookie signing',
        stage: 'session_cookie_signing',
        before: () => {
          const originalSign = crypto.subtle.sign.bind(crypto.subtle)
          crypto.subtle.sign = async (algorithm, ...args) => {
            if (algorithm === 'HMAC' || (typeof algorithm === 'object' && algorithm.name === 'HMAC')) {
              throw new TypeError('sensitive signing secret failure')
            }
            return originalSign(algorithm, ...args)
          }
          return () => { crypto.subtle.sign = originalSign }
        },
      },
      {
        name: 'response construction',
        stage: 'response_construction',
        configureMock: () => {
          const originalHeaders = globalThis.Headers
          mockGitHub({
            beforeRepositoryResponse: () => {
              globalThis.Headers = class extends originalHeaders {
                constructor(...args) {
                  super(...args)
                  throw new TypeError('sensitive response construction failure')
                }
              }
            },
          })
          return () => { globalThis.Headers = originalHeaders }
        },
      },
    ]

    for (const item of cases) {
      await subtests.test(item.name, async () => {
        const restoreMock = item.configureMock?.()
        if (!item.configureMock) mockGitHub()
        const challenge = await beginExistingConnection()
        const restore = item.before?.()
        try {
          const { response, logged } = await captureUnexpectedFailure(challenge, item.options)
          assert.equal(response.status, item.status ?? 500)
          assert.deepEqual(await response.json(), { error: 'connection_unavailable' })
          assert.equal(logged.length, 1)
          const diagnostic = JSON.parse(logged[0])
          assert.equal(diagnostic.event, 'github_connect_existing_post_unexpected_failure')
          assert.equal(diagnostic.stage, item.stage)
          assert.ok(diagnostic.errorType)
          assert.equal(logged[0].includes(installationId), false)
          assert.equal(logged[0].includes(challenge.cookie), false)
          assert.equal(logged[0].includes(challenge.state), false)
          assert.equal(logged[0].includes(env.GITHUB_APP_PRIVATE_KEY), false)
          assert.equal(logged[0].includes(env.SESSION_SIGNING_KEY), false)
          assert.equal(logged[0].includes(installToken), false)
        } finally {
          restore?.()
          restoreMock?.()
        }
      })
    }
  })

  await context.test('preserves the service-unavailable response for missing configuration', async () => {
    const challenge = await beginExistingConnection()
    const response = await submitExistingConnection({ ...challenge, requestEnv: {} })
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'connection_unavailable' })
  })

  await context.test('browser connection request timeout aborts and settles the pending operation', async () => {
    let receivedSignal
    await assert.rejects(
      withConnectionTimeout((signal) => {
        receivedSignal = signal
        return new Promise(() => {})
      }, 10),
      /timed out/,
    )
    assert.equal(receivedSignal.aborted, true)
  })

  await context.test('rejects installations outside the required app/account/scope/permission/repository', async (subtests) => {
    const cases = [
      ['wrong app ID', { installation: installationResponse({ app_id: 999 }) }],
      ['wrong installation ID', { installation: installationResponse({ id: 1 }) }],
      ['wrong account', { installation: installationResponse({ account: { login: 'someone-else' } }) }],
      ['all-repository installation', { installation: installationResponse({ repository_selection: 'all' }) }],
      ['missing contents permission', { installation: installationResponse({ permissions: { metadata: 'read' } }) }],
      ['contents read-only permission', { installation: installationResponse({ permissions: { metadata: 'read', contents: 'read' } }) }],
      ['write or extra app permission', { installation: installationResponse({ permissions: { metadata: 'write', contents: 'write' } }) }],
      ['extra repository permission', { installation: installationResponse({ permissions: { metadata: 'read', contents: 'write', issues: 'read' } }) }],
      ['wrong repository', { repositories: { total_count: 1, repositories: [{ full_name: 'thisissurreal2/HUSSHUSS', private: true }] } }],
      ['public repository', { repositories: { total_count: 1, repositories: [{ full_name: repositoryName, private: false }] } }],
      ['multiple repositories', { repositories: { total_count: 2, repositories: [
        { full_name: repositoryName, private: true },
        { full_name: 'thisissurreal2/other', private: true },
      ] } }],
    ]

    for (const [label, mock] of cases) {
      await subtests.test(label, async () => {
        mockGitHub(mock)
        const challenge = await beginExistingConnection()
        const response = await submitExistingConnection(challenge)
        assert.equal(response.status, 403)
        assert.equal((await response.json()).error, 'installation_not_verified')
        assert.equal(response.headers.getSetCookie().length, 0)
      })
    }
  })

  await context.test('rejects a missing or mismatched state cookie', async () => {
    mockGitHub()
    const challenge = await beginExistingConnection()
    const response = await submitExistingConnection({ ...challenge, cookie: '' })
    assert.equal(response.status, 403)
    assert.equal((await response.json()).error, 'invalid_state')
    assert.equal(fetchCalls.length, 0)
  })
})

test('GitHub encrypted backup routes preserve encryption and reject unsafe overwrites', async (context) => {
  await context.test('metadata checks report existence without downloading backup contents', async () => {
    mockGitHub()
    const cookie = await establishSessionCookie()
    fetchCalls = []

    const response = await onSyncMetadataGet(syncContext('/api/github/sync/metadata', 'GET', cookie))
    assert.equal(response.status, 200, JSON.stringify(fetchCalls.map(({ url }) => url.pathname)))
    assert.deepEqual(await response.json(), { exists: false })
    assert.equal(fetchCalls.some(({ url }) => url.pathname.includes('/git/blobs/')), false)
  })

  await context.test('uploads only a validated encrypted envelope and downloads it unchanged', async () => {
    mockGitHub()
    const cookie = await establishSessionCookie()
    fetchCalls = []
    const upload = await onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, {
      backup: encryptedBackupText,
      expectedRemote: { sha: null, revision: null, versionId: null },
    }))
    assert.equal(upload.status, 200)
    const uploaded = await upload.json()
    assert.equal(uploaded.uploaded, true)
    assert.equal(uploaded.revision, 1)
    assert.equal(JSON.parse(remoteBackupRecord.content).encryptedBackup, encryptedBackupText)
    assert.equal(JSON.stringify(uploaded).includes('installToken'), false)

    const updated = await onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, {
      backup: encryptedBackupText,
      expectedRemote: {
        sha: uploaded.sha,
        revision: uploaded.revision,
        versionId: uploaded.versionId,
      },
    }))
    assert.equal(updated.status, 200)
    assert.equal((await updated.json()).revision, 2)

    const metadata = await onSyncMetadataGet(syncContext('/api/github/sync/metadata', 'GET', cookie))
    const status = await metadata.json()
    assert.equal(status.exists, true)
    assert.equal(status.sha, remoteBackupRecord.sha)

    const download = await onSyncDownloadGet(syncContext('/api/github/sync/download', 'GET', cookie))
    assert.equal(download.status, 200)
    const downloaded = await download.json()
    assert.equal(downloaded.backup, encryptedBackupText)
    assert.equal(downloaded.remote.revision, 2)
    assert.ok(fetchCalls.some(({ url }) => url.pathname.includes('/git/blobs/')))
  })

  await context.test('rejects plaintext and malformed encrypted payloads without writing', async (subtests) => {
    const payloads = [
      { backup: JSON.stringify({ workouts: ['plaintext'] }), expectedRemote: { sha: null, revision: null, versionId: null } },
      { backup: '{"format":"husshuss-encrypted-backup"}', expectedRemote: { sha: null, revision: null, versionId: null } },
    ]
    for (const body of payloads) {
      await subtests.test('invalid backup format', async () => {
        mockGitHub()
        const cookie = await establishSessionCookie()
        fetchCalls = []
        const response = await onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, body))
        assert.equal(response.status, 400)
        assert.equal(remoteBackupRecord, null)
        assert.equal(fetchCalls.some(({ init }) => init.method === 'PUT'), false)
      })
    }
  })

  await context.test('returns a conflict instead of replacing an existing backup without its baseline', async () => {
    mockGitHub({ initialRemoteBackup: remoteBackupFile() })
    const cookie = await establishSessionCookie()
    const response = await onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, {
      backup: encryptedBackupText,
      expectedRemote: { sha: null, revision: null, versionId: null },
    }))
    assert.equal(response.status, 409)
    const conflict = await response.json()
    assert.equal(conflict.error, 'remote_conflict')
    assert.equal(conflict.remote.exists, true)
    assert.equal(conflict.remote.sha, remoteBackupRecord.sha)
    assert.equal(conflict.remote.revision, 1)
    assert.equal(remoteBackupRecord.revision, 1)
  })

  await context.test('GitHub SHA preconditions allow only one concurrent upload from the same baseline', async () => {
    let signalFirstPut
    let signalSecondPut
    let signalFirstWrite
    const firstPutReached = new Promise((resolve) => { signalFirstPut = resolve })
    const secondPutReached = new Promise((resolve) => { signalSecondPut = resolve })
    const firstWriteCompleted = new Promise((resolve) => { signalFirstWrite = resolve })
    let putCount = 0
    const baseline = remoteBackupFile(1)
    mockGitHub({
      initialRemoteBackup: baseline,
      beforePut: async () => {
        putCount += 1
        if (putCount === 1) {
          signalFirstPut()
          await secondPutReached
        } else {
          signalSecondPut()
          await firstWriteCompleted
        }
      },
      onSuccessfulPut: (_record, count) => {
        if (count === 1) {
          signalFirstWrite()
        }
      },
    })
    const cookie = await establishSessionCookie()
    const expectedRemote = {
      sha: baseline.sha,
      revision: baseline.revision,
      versionId: '00000000-0000-4000-8000-000000000001',
    }
    const firstPayload = {
      backup: encryptedBackupText,
      expectedRemote,
    }
    const secondBackup = encryptedBackupText.replace('AAAAAAAAAAAAAAAAAAAAAAAA', 'BBBBBBBBBBBBBBBBBBBBBBBB')
    const secondPayload = { backup: secondBackup, expectedRemote }

    const firstUpload = onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, firstPayload))
    await firstPutReached
    const secondUpload = onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, secondPayload))
    const [firstResponse, secondResponse] = await Promise.all([firstUpload, secondUpload])
    assert.equal(firstResponse.status, 200)
    assert.equal(secondResponse.status, 409)
    assert.deepEqual(await secondResponse.json(), { error: 'remote_conflict', remote: null })
    assert.equal(remoteBackupRecord.revision, 2)
    assert.equal(JSON.parse(remoteBackupRecord.content).encryptedBackup, encryptedBackupText)
    assert.equal(successfulRemotePuts, 1)
  })

  await context.test('rejects oversized metadata before requesting the Git blob', async () => {
    mockGitHub({
      initialRemoteBackup: remoteBackupFile(),
      metadataSizeOverride: maxRemoteBackupFileBytes + 1,
    })
    const cookie = await establishSessionCookie()
    fetchCalls = []
    const response = await onSyncDownloadGet(syncContext('/api/github/sync/download', 'GET', cookie))
    assert.equal(response.status, 502)
    assert.equal(fetchCalls.some(({ url }) => url.pathname.includes('/git/blobs/')), false)
  })

  await context.test('rejects a Git blob whose reported byte size differs from file metadata', async () => {
    const backup = remoteBackupFile()
    mockGitHub({
      initialRemoteBackup: backup,
      blobSizeOverride: backup.size + 1,
    })
    const cookie = await establishSessionCookie()
    fetchCalls = []
    const response = await onSyncDownloadGet(syncContext('/api/github/sync/download', 'GET', cookie))
    assert.equal(response.status, 502)
    assert.equal(fetchCalls.some(({ url }) => url.pathname.includes('/git/blobs/')), true)
  })

  await context.test('keeps GitHub contents failures generic in the browser response', async () => {
    mockGitHub({
      failAt: `/repos/${repositoryName.toLowerCase()}/contents/husshuss/encrypted-backup-v1.json`,
      failWith: 500,
      failBody: { message: 'private repository diagnostic' },
    })
    const cookie = await establishSessionCookie()
    const response = await onSyncMetadataGet(syncContext('/api/github/sync/metadata', 'GET', cookie))
    assert.equal(response.status, 502)
    const body = await response.text()
    assert.equal(body.includes('private repository diagnostic'), false)
    assert.equal(body.includes(installToken), false)
  })

  await context.test('requires a valid signed browser session', async () => {
    mockGitHub()
    fetchCalls = []
    const response = await onSyncMetadataGet(syncContext('/api/github/sync/metadata', 'GET', ''))
    assert.equal(response.status, 401)
    assert.equal(fetchCalls.length, 0)
  })

  await context.test('browser upload sends encrypted JSON with same-origin credentials only', async () => {
    const savedFetch = globalThis.fetch
    let outgoing
    globalThis.fetch = async (input, init) => {
      outgoing = { url: String(input), init }
      return Response.json({
        uploaded: true,
        backupFormatVersion: 1,
        sha: 'b'.repeat(40),
        size: 1024,
        revision: 1,
        versionId: '00000000-0000-4000-8000-000000000001',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    }
    try {
      await clientSync.uploadEncryptedBackup(encryptedBackupText, {
        sha: null,
        revision: null,
        versionId: null,
      })
      assert.equal(outgoing.url, '/api/github/sync/upload')
      assert.equal(outgoing.init.credentials, 'same-origin')
      assert.equal(outgoing.init.headers.Authorization, undefined)
      assert.equal(JSON.parse(outgoing.init.body).backup, encryptedBackupText)
    } finally {
      globalThis.fetch = savedFetch
    }
  })
})

test('paired browser can verify its installation and disconnect through the actual middleware', async (t) => {
  const client = await vite.ssrLoadModule('/src/githubConnection.ts')
  const pairing = await vite.ssrLoadModule('/src/pairing.ts')
  const { onRequest } = await vite.ssrLoadModule('/functions/api/github/_middleware.ts')
  const disconnect = await vite.ssrLoadModule('/functions/api/github/disconnect.ts')
  const status = await vite.ssrLoadModule('/functions/api/github/status.ts')
  const testEnv = { ...env, PAIRING_SECRET: 'synthetic-browser-pairing'.repeat(2) }
  const values = new Map()
  t.mock.method(globalThis, 'fetch', globalThis.fetch)
  const previousWindow = globalThis.window
  globalThis.window = { localStorage: {
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key),
  } }
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  })
  mockGitHub()
  const gitHubFixture = globalThis.fetch
  const cookies = new Map()
  const dispatched = []
  globalThis.fetch = async (path, init) => {
    if (String(path).startsWith('https://api.github.com/')) return gitHubFixture(path, init)
    assert.ok(path.startsWith('/api/github/'))
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.redirect, 'error')
    const headers = new Headers(init.headers)
    headers.set('Cookie', [...cookies.values()].join('; '))
    if (init.method === 'POST') headers.set('Origin', appOrigin)
    const request = new Request(new URL(path, appOrigin), { ...init, headers })
    const ctx = { request, env: testEnv }
    const response = await onRequest({ ...ctx, next: () => {
      dispatched.push([init.method, path])
      if (path.endsWith('/disconnect')) return disconnect.onRequestPost(ctx)
      if (path.endsWith('/status')) return status.onRequestGet(ctx)
      assert.equal(path, '/api/github/connect-existing')
      return init.method === 'POST' ? onExistingConnectionPost(ctx) : onExistingConnectionGet(ctx)
    } })
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0], name = pair.split('=')[0]
      if (cookie.includes('Max-Age=0')) cookies.delete(name)
      else cookies.set(name, pair)
    }
    return response
  }
  assert.equal((await client.requestGitHubStatus()).kind, 'pairing-required')
  pairing.savePairingSecret(testEnv.PAIRING_SECRET)
  assert.equal((await client.requestGitHubStatus()).kind, 'not-connected')
  const challenge = await client.prepareInstallation()
  assert.equal((await client.verifyInstallation(challenge, installationId)).kind, 'connected')
  assert.equal((await client.requestGitHubStatus()).kind, 'connected')
  const callsBeforeDisconnect = dispatched.length
  for (const invalid of ['', 'incorrect-synthetic-pairing']) {
    pairing.savePairingSecret(invalid)
    await assert.rejects(client.disconnectDevice, e => e.needsPairing && /pairing secret again/.test(e.message))
    assert.equal(dispatched.length, callsBeforeDisconnect)
    assert.ok(cookies.has('__Host-husshuss_github'))
  }
  pairing.savePairingSecret(testEnv.PAIRING_SECRET)
  await client.disconnectDevice()
  assert.deepEqual(dispatched.at(-1), ['POST', '/api/github/disconnect'])
  assert.equal(cookies.has('__Host-husshuss_github'), false)
  assert.equal((await client.requestGitHubStatus()).kind, 'not-connected')
  assert.equal(successfulRemotePuts, 0)
})

test('redirect installation and callback routes stay unavailable', async () => {
  const { onRequest } = await vite.ssrLoadModule('/functions/api/github/_middleware.ts')
  for (const path of ['connect', 'callback']) {
    const response = await onRequest({ request: new Request(appOrigin + '/api/github/' + path), env: {}, next: () => assert.fail('Disabled route was dispatched') })
    assert.equal(response.status, 404)
  }
})

test('connection failures give actionable messages and cannot acknowledge disconnect or verify setup', async (t) => {
  const client = await vite.ssrLoadModule('/src/githubConnection.ts')
  const mock = t.mock.method(globalThis, 'fetch')
  for (const [response, pattern] of [
    [new Response('fixture-only diagnostic', { status: 404 }), /unavailable here/],
    [Response.json({ error: 'fixture-only diagnostic' }, { status: 503 }), /Check status/],
    [Response.json({ disconnected: false }), /not confirmed/],
    [new Response('<html>fixture-only diagnostic</html>'), /unreadable response/],
  ]) {
    mock.mock.mockImplementation(async () => response.clone())
    await assert.rejects(client.disconnectDevice, err => pattern.test(err.message) && !err.message.includes('fixture-only'))
  }
  mock.mock.mockImplementation(async () => Response.json({ configured: true, state: '' }))
  await assert.rejects(client.prepareInstallation, /Could not start secure verification/)
  mock.mock.mockImplementation(async () => Response.json({ error: 'invalid_state' }, { status: 403 }))
  await assert.rejects(client.verifyInstallation('fixture', '1'), /Verification expired/)
  mock.mock.mockImplementation(async () => { throw new TypeError('fixture-only diagnostic') })
  await assert.rejects(client.disconnectDevice, /could not be reached/)
})

test('failed backup transfers and invalid success receipts never resolve as a completed transfer', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch')
  const expected = { sha: null, revision: null, versionId: null }
  for (const response of [
    Response.json({ error: 'verification_unavailable' }, { status: 502 }),
    Response.json({ uploaded: true }),
    new Response('<html>unavailable</html>'),
  ]) {
    mock.mock.mockImplementation(async () => response.clone())
    await assert.rejects(clientSync.uploadEncryptedBackup(encryptedBackupText, expected), clientSync.RemoteSyncError)
    await assert.rejects(clientSync.downloadRemoteBackup(), clientSync.RemoteSyncError)
  }
})


test('browser preserves typed conflicts from the real upload route, including unknown or absent remote status', async () => {
  const savedFetch = globalThis.fetch
  try {
    const baseline = remoteBackupFile()
    const expected = { sha: baseline.sha, revision: 1, versionId: '00000000-0000-4000-8000-000000000001' }
    const empty = { sha: null, revision: null, versionId: null }
    for (const fixture of [
      { options: { initialRemoteBackup: baseline }, expected: empty, status: true },
      { options: {}, expected, status: false },
    ]) {
      mockGitHub(fixture.options)
      const cookie = await establishSessionCookie()
      const response = await onSyncUploadPost(syncContext('/api/github/sync/upload', 'POST', cookie, { backup: encryptedBackupText, expectedRemote: fixture.expected }))
      assert.equal(response.status, 409)
      globalThis.fetch = async () => response.clone()
      await assert.rejects(clientSync.uploadEncryptedBackup(encryptedBackupText, fixture.expected), error =>
        error instanceof clientSync.RemoteSyncError && error.code === 'remote_conflict' && error.remote?.exists === fixture.status)
      assert.equal(successfulRemotePuts, 0)
    }
    globalThis.fetch = async () => Response.json({ error: 'remote_conflict', remote: null }, { status: 409 })
    await assert.rejects(clientSync.uploadEncryptedBackup(encryptedBackupText, expected), error =>
      error instanceof clientSync.RemoteSyncError && error.code === 'remote_conflict' && error.remote === null)
  } finally {
    globalThis.fetch = savedFetch
  }
})


test('bounded UTF-8 bodies count bytes, reject malformed encoding and cancel over-limit streams', async () => {
  const { readBoundedUtf8, BodyTooLargeError, InvalidBodyEncodingError } = await vite.ssrLoadModule('/functions/_shared/boundedBody.ts')
  const { MAX_BACKUP_FILE_BYTES, utf8SizeWithin } = await vite.ssrLoadModule('/src/backupLimits.ts')
  const local = await vite.ssrLoadModule('/src/backupStorage.ts')
  assert.equal(MAX_BACKUP_FILE_BYTES, 50_000_000)
  assert.equal(local.MAX_BACKUP_FILE_BYTES, MAX_BACKUP_FILE_BYTES)
  assert.equal(utf8SizeWithin('a\u00e9\ud83d\ude00', 7), 7)
  assert.ok(utf8SizeWithin('a\u00e9\ud83d\ude00', 6) > 6)
  const encoded = new TextEncoder().encode('a\u00e9\ud83d\ude00')
  const split = new Response(new ReadableStream({ start(controller) {
    for (const byte of encoded) controller.enqueue(Uint8Array.of(byte))
    controller.close()
  } }))
  assert.equal(await readBoundedUtf8(split, 7), 'a\u00e9\ud83d\ude00')
  let cancelled = false
  const oversized = new Response(new ReadableStream({
    pull(controller) { controller.enqueue(Uint8Array.of(65, 66)) },
    cancel() { cancelled = true },
  }), { headers: { 'Content-Length': '1' } })
  await assert.rejects(readBoundedUtf8(oversized, 3), BodyTooLargeError)
  assert.equal(cancelled, true)
  await assert.rejects(readBoundedUtf8(new Response(Uint8Array.of(0xc3)), 1), InvalidBodyEncodingError)
  await assert.rejects(readBoundedUtf8(new Response('a', { headers: { 'Content-Length': '4' } }), 3), BodyTooLargeError)
})

test('oversized and malformed cloud uploads leave the remote backup unchanged', async () => {
  const { MAX_BACKUP_FILE_BYTES } = await vite.ssrLoadModule('/src/backupLimits.ts')
  const baseline = remoteBackupFile()
  mockGitHub({ initialRemoteBackup: baseline })
  const cookie = await establishSessionCookie()
  const headers = { Cookie: cookie, Origin: appOrigin, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }
  const requestFor = (body, extraHeaders = {}) => ({ env, request: new Request(`${appOrigin}/api/github/sync/upload`, {
    method: 'POST', headers: { ...headers, ...extraHeaders }, body, duplex: 'half',
  }) })
  const expectedRemote = { sha: null, revision: null, versionId: null }
  const tooLarge = 'a'.repeat(MAX_BACKUP_FILE_BYTES + 1)
  let cancelled = false
  const chunk = new Uint8Array(1024 * 1024).fill(65)
  const streamed = new ReadableStream({ pull(controller) { controller.enqueue(chunk) }, cancel() { cancelled = true } })
  for (const [context, status] of [
    [requestFor('{}', { 'Content-Length': String(MAX_BACKUP_FILE_BYTES + 16_385) }), 413],
    [requestFor(streamed), 413],
    [requestFor(JSON.stringify({ backup: tooLarge, expectedRemote })), 413],
    [requestFor(Uint8Array.of(0xc3)), 400],
  ]) {
    fetchCalls = []
    const response = await onSyncUploadPost(context)
    assert.equal(response.status, status)
    assert.equal((await response.json()).error, status === 413 ? 'payload_too_large' : 'invalid_request')
    assert.equal(fetchCalls.some(({ init }) => init.method === 'PUT'), false)
    assert.deepEqual(remoteBackupRecord, baseline)
  }
  assert.equal(cancelled, true)
  fetchCalls = []
  await assert.rejects(clientSync.uploadEncryptedBackup(tooLarge, expectedRemote), error => error instanceof clientSync.RemoteSyncError && error.code === 'payload_too_large')
  assert.equal(fetchCalls.length, 0)
})


test('session validation rejects expired, duplicated, tampered and rotated-key cookies before provider access', async (t) => {
  const { getSession, createSessionCookie } = await vite.ssrLoadModule('/functions/_shared/github.ts')
  const installation = { installationId, account: 'thisissurreal2', repository: repositoryName }
  const initialTime = Date.now()
  t.mock.method(Date, 'now', () => initialTime)
  const setCookie = await createSessionCookie(env, installation)
  assert.match(setCookie, /; Max-Age=600; HttpOnly; Secure; SameSite=Strict$/)
  const cookie = setCookie.split(';')[0]
  const makeRequest = value => new Request(`${appOrigin}/api/github/sync/metadata`, { headers: { Cookie: value } })
  assert.equal((await getSession(makeRequest(cookie), env)).installationId, installationId)
  mockGitHub()
  for (const value of [cookie + '; ' + cookie, cookie + 'x', '__Host-husshuss_github=' + 'a'.repeat(4097)]) {
    const response = await onSyncMetadataGet({ request: makeRequest(value), env })
    assert.equal(response.status, 401)
  }
  assert.equal(await getSession(makeRequest(cookie), { ...env, SESSION_SIGNING_KEY: 'b'.repeat(64) }), null)
  Date.now.mock.mockImplementation(() => initialTime + 600_000)
  assert.equal((await onSyncMetadataGet({ request: makeRequest(cookie), env })).status, 401)
  assert.equal(fetchCalls.length, 0)
})

test('connection setup rejects oversized, malformed and ambiguous state inputs without GitHub access', async () => {
  mockGitHub()
  const challenge = await beginExistingConnection()
  let cancelled = false
  const oversized = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(1024).fill(65)) },
    cancel() { cancelled = true },
  })
  const headers = { Origin: appOrigin, 'Content-Type': 'application/json', Cookie: challenge.cookie }
  for (const body of [oversized, Uint8Array.of(0xc3), 'é'.repeat(1025)]) {
    const request = new Request(`${appOrigin}/api/github/connect-existing`, { method: 'POST', headers, body, duplex: 'half' })
    const response = await onExistingConnectionPost({ request, env })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).error, 'invalid_request')
    assert.equal(response.headers.has('Set-Cookie'), false)
  }
  assert.equal(cancelled, true)
  assert.equal((await submitExistingConnection({ ...challenge, cookie: `${challenge.cookie}; ${challenge.cookie}` })).status, 403)
  assert.equal(fetchCalls.length, 0)
})

test('disconnect rejects alternate request origins without clearing cookies', async () => {
  const { onRequestPost } = await vite.ssrLoadModule('/functions/api/github/disconnect.ts')
  const request = new Request('https://preview.example.invalid/api/github/disconnect', {
    method: 'POST', headers: { Origin: appOrigin, 'Content-Type': 'application/json' }, body: '{}',
  })
  const rejected = await onRequestPost({ request, env })
  assert.equal(rejected.status, 503)
  assert.equal(rejected.headers.has('Set-Cookie'), false)
  const accepted = await onRequestPost({ request: new Request(`${appOrigin}/api/github/disconnect`, {
    method: 'POST', headers: { Origin: appOrigin, 'Content-Type': 'application/json' }, body: '{}',
  }), env })
  assert.equal(accepted.status, 200)
  assert.equal(accepted.headers.getSetCookie().filter(value => value.includes('Max-Age=0')).length, 2)
})


test('GitHub success and error response streams stop at their respective resource limits', async () => {
  for (const status of [200, 500]) {
    mockGitHub()
    const cookie = await establishSessionCookie()
    const upstream = globalThis.fetch
    let cancelled = false
    const chunk = new Uint8Array(16 * 1024).fill(65)
    let produced = 0
    globalThis.fetch = async (input, init) => {
      if (new URL(String(input)).pathname.endsWith('/contents/husshuss/encrypted-backup-v1.json')) {
        return new Response(new ReadableStream({
          pull(controller) { produced += chunk.length; controller.enqueue(chunk) },
          cancel() { cancelled = true },
        }), { status })
      }
      return upstream(input, init)
    }
    try {
      const response = await onSyncMetadataGet(syncContext('/api/github/sync/metadata', 'GET', cookie))
      assert.equal(response.status, 502)
      assert.equal(cancelled, true)
      const limit = status === 200 ? 2 * 1024 * 1024 : 64 * 1024
      assert.ok(produced > limit && produced <= limit + 2 * chunk.length)
    } finally {
      globalThis.fetch = upstream
    }
  }
})
