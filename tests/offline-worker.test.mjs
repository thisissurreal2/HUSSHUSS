import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const worker = readFileSync(new URL('../config/offline-worker.js', import.meta.url), 'utf8')
const pushWorker = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
const release = 'b'.repeat(64)
const old = 'husshuss-app-shell-v1-' + 'a'.repeat(64)
const current = 'husshuss-app-shell-v1-' + release
const origin = 'https://training.example'
const inventory = [['/', 'sha256-shell'], ['/assets/app.js', 'sha256-script']]

function fixture() {
  const listeners = new Map()
  const requests = []
  const stores = new Map([[old, new Map([['/', 'older shell']])], ['other-app', new Map()]])
  let blocked
  let claimed = false
  runInNewContext(worker, {
    URL, inventory, release,
    self: {
      location: { origin },
      clients: { claim: () => { claimed = true } },
      addEventListener: (type, callback) => listeners.set(type, callback),
    },
    caches: {
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
      open: async (name) => {
        if (!stores.has(name)) stores.set(name, new Map())
        const store = stores.get(name)
        return { put: async (key, value) => store.set(key, value), match: async (key) => store.get(key) }
      },
    },
    fetch: async (url, options) => {
      requests.push({ path: url.pathname, options })
      return { ok: url.pathname !== blocked, path: url.pathname }
    },
  })
  return {
    stores, requests, block: path => { blocked = path }, claimed: () => claimed,
    lifecycle(type) {
      let completion
      listeners.get(type)({ waitUntil: promise => { completion = promise } })
      return completion
    },
    request(path, method = 'GET', mode = 'cors') {
      let response
      listeners.get('fetch')({
        request: { url: new URL(path, origin).href, method, mode },
        respondWith: promise => { response = promise },
      })
      return response
    },
  }
}

test('installs a complete, credential-free release and serves the same shell and static assets', async () => {
  const worker = fixture()
  await worker.lifecycle('install')
  assert.equal(worker.claimed(), false)
  assert.ok(worker.stores.has(old))
  assert.deepEqual(worker.requests.map(({ options }) => options.integrity), inventory.map(([, digest]) => digest))
  assert.ok(worker.requests.every(({ options }) =>
    options.credentials === 'omit' && options.cache === 'no-store' && options.redirect === 'error'))
  await worker.lifecycle('activate')
  assert.ok(worker.claimed())
  assert.deepEqual([...worker.stores.keys()], ['other-app', current])
  assert.equal((await worker.request('/', 'GET', 'navigate')).path, '/')
  assert.equal((await worker.request('/assets/app.js')).path, '/assets/app.js')
  assert.equal(worker.requests.length, inventory.length)
})

test('failed precaching removes the partial release and preserves the old shell', async () => {
  const worker = fixture()
  worker.block('/assets/app.js')
  await assert.rejects(worker.lifecycle('install'), /application shell/)
  assert.equal(worker.stores.has(current), false)
  assert.equal(worker.stores.get(old).get('/'), 'older shell')
  assert.equal(worker.claimed(), false)
})

test('bypasses APIs, arbitrary assets, query URLs, third parties and mutations', () => {
  const worker = fixture()
  for (const path of ['/api/github/sync/download', '/register', '/assets/private.json',
    '/?token=synthetic', '/index.html', 'https://elsewhere.example/assets/app.js']) {
    assert.equal(worker.request(path), undefined)
  }
  assert.equal(worker.request('/', 'POST'), undefined)
  assert.equal(worker.requests.length, 0)
})

test('the combined release worker preserves push notification delivery and click handlers', async () => {
  const listeners = new Map()
  const calls = []
  const client = { url: origin + '/', focus: async () => calls.push('focus') }
  runInNewContext(worker + '\n' + pushWorker, {
    URL, inventory, release,
    self: {
      location: { origin },
      addEventListener: (type, callback) => listeners.set(type, callback),
      registration: { showNotification: async (title, options) => calls.push([title, options.tag]) },
      clients: { matchAll: async () => [client] },
    },
  })
  let completion
  const waitUntil = (promise) => { completion = promise }
  listeners.get('push')({ data: { json: () => ({ title: 'Synthetic rest alert' }) }, waitUntil })
  await completion
  listeners.get('notificationclick')({ notification: { close: () => calls.push('close') }, waitUntil })
  await completion
  assert.equal(calls[0][0], 'Synthetic rest alert')
  assert.equal(calls[0][1], 'husshuss-rest-timer')
  assert.deepEqual(calls.slice(1), ['close', 'focus'])
})
