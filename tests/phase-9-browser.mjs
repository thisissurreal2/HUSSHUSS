// Run after both release builds: node tests/phase-9-browser.mjs <Chromium executable> [rollback output]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const executable = process.argv[2]
const screenshotDirectory = process.env.HUSSHUSS_QA_SCREENSHOTS
async function capture(page, name) {
  if (!screenshotDirectory) return
  await mkdir(screenshotDirectory, { recursive: true })
  const { data } = await page.call('Page.captureScreenshot', { format: 'png' })
  await writeFile(join(screenshotDirectory, name + '.png'), Buffer.from(data, 'base64'))
}
assert.ok(executable, 'Pass the path of a Chromium browser executable.')
const profile = await mkdtemp(join(tmpdir(), 'husshuss-phase9-'))
const file = (name) => readFile(new URL('../dist/' + name, import.meta.url))
const worker = await file('sw.js').then(String)
const fallbackDirectory = process.argv[3]
const fallbackAssets = new Map()
if (fallbackDirectory) {
  const names = [
    'index.html', 'sw.js', 'app-icon.svg', 'apple-touch-icon.png', 'favicon.svg',
    'icon-192.png', 'icon-512.png', 'icons.svg', 'manifest.webmanifest',
    ...(await readdir(join(fallbackDirectory, 'assets'))).map(name => 'assets/' + name),
  ]
  for (const name of names) {
    fallbackAssets.set(name === 'index.html' ? '/' : '/' + name, await readFile(join(fallbackDirectory, name)))
  }
  assert.match(fallbackAssets.get('/sw.js').toString(), /addEventListener\('push'/)
  assert.doesNotMatch(fallbackAssets.get('/sw.js').toString(), /husshuss-app-shell-v1/)
}
const [releaseLine, inventoryLine] = worker.split('\n', 2)
const decode = (line) => JSON.parse(line.slice(line.indexOf('= ') + 2, -1))
const originalRelease = decode(releaseLine)
const inventory = decode(inventoryLine)
const assets = new Map(await Promise.all(inventory.map(async ([path, integrity]) => {
  const content = await file(path === '/' ? 'index.html' : path.slice(1))
  assert.equal('sha256-' + createHash('sha256').update(content).digest('base64'), integrity, path)
  return [path, content]
})))
const headers = (await file('_headers').then(String)).split('\n').slice(1)
  .filter(line => /^  [\w-]+: /.test(line) && !line.includes('Cache-Control:'))
  .map(line => line.trim().split(/: (.*)/s).slice(0, 2))
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const lastRelease = 'f'.repeat(64)
const badRelease = 'e'.repeat(64)
const nextHtml = Buffer.from(assets.get('/').toString().replace('</title>', ' | Update fixture</title>'))
const nextInventory = inventory.map(([path, integrity]) => [path,
  path === '/' ? 'sha256-' + createHash('sha256').update(nextHtml).digest('base64') : integrity,
])
let release = originalRelease
let offline = false
let fallback = false
let corruptRequests = 0
const apiRequests = []
const server = createServer((req, res) => {
  if (offline) return req.socket.destroy()
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/index.html') {
    res.writeHead(308, { Location: '/' })
    return res.end()
  }
  const name = path
  const isApi = path.startsWith('/api/')
  if (isApi) apiRequests.push(path)
  for (const [key, value] of headers) res.setHeader(key, value)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', types[name === '/' ? '.html' : extname(name)] ?? 'application/json')
  if (name === '/v3-fixture.html') return res.end('<!doctype html><title>Synthetic v3 fixture</title>')
  if (fallback && fallbackAssets.has(name)) return res.end(fallbackAssets.get(name))
  if (name === '/sw.js') {
    const script = worker.replace(originalRelease, release)
    return res.end(release === lastRelease
      ? script.replace(inventoryLine, 'const inventory = ' + JSON.stringify(nextInventory) + ';')
      : script)
  }
  if (release === lastRelease && name === '/') return res.end(nextHtml)
  if (release === badRelease && name === '/') {
    corruptRequests++
    return res.end('<!doctype html><title>Wrong deployment bytes</title>')
  }
  if (assets.has(name)) return res.end(assets.get(name))
  res.statusCode = isApi ? 401 : 404
  res.end(JSON.stringify({ error: 'Synthetic mock request' }))
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
let browser
const outputs = []

async function until(fn, label) {
  const deadline = Date.now() + 12000
  while (Date.now() < deadline) {
    const result = await fn()
    if (result) return result
    await delay(100)
  }
  throw new Error('Timed out: ' + label)
}

async function startBrowser() {
  await rm(join(profile, 'DevToolsActivePort'), { force: true })
  browser = spawn(executable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--disable-blink-features=PushMessaging',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true })
  const address = await until(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => null), 'Chromium launch')
  return 'http://127.0.0.1:' + address.split(/\r?\n/)[0]
}

async function tab(debuggerOrigin) {
  const target = await fetch(debuggerOrigin + '/json/new?about:blank', { method: 'PUT' }).then(r => r.json())
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await once(socket, 'open')
  let id = 0
  const pending = new Map()
  const errors = []
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text)
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  })
  const call = (method, params) => new Promise((resolve, reject) => {
    pending.set(++id, ({ error, result }) => error ? reject(new Error(error.message)) : resolve(result))
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  await call('Runtime.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  const open = async () => {
    const navigation = await call('Page.navigate', { url: origin })
    try {
      await until(() => evaluate("location.protocol === 'http:' && !!document.querySelector('.app-shell nav')").catch(() => false), 'application startup')
    } catch (error) {
      const body = await evaluate('document.body?.innerText.slice(0, 500)').catch(() => '')
      throw new Error(`${error.message}: ${navigation.errorText ?? ''} ${body} ${errors.join(' ')}`)
    }
  }
  const click = (label, selector = 'button') => evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find(el =>
      el.getClientRects().length && el.textContent.trim() === ${JSON.stringify(label)})
    if (!button || button.disabled) throw Error('Control unavailable: ' + ${JSON.stringify(label)})
    button.click()
  })()`)
  return { call, evaluate, open, click, errors, close: () => socket.close() }
}

const cache = (releaseId) => 'husshuss-app-shell-v1-' + releaseId
const hasCache = (page, releaseId) => page.evaluate(`caches.has('${cache(releaseId)}')`)
const installed = (page) => page.evaluate('!!navigator.serviceWorker.controller')
const choose = (page, name) => page.click(name, 'nav button')
async function fill(page, selector, value) {
  await page.evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)})
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, ${JSON.stringify(String(value))})
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
}
async function enterMeasurement(page, value) {
  await fill(page, '.measurement-fields input', value)
  await page.click('Save measurement session')
}

const databaseDump = `new Promise((resolve, reject) => {
  const open = indexedDB.open('husshuss-local')
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const db = open.result
    const stores = [...db.objectStoreNames]
    const transaction = db.transaction(stores, 'readonly')
    const reads = stores.map(name => transaction.objectStore(name).getAll())
    transaction.oncomplete = () => {
      db.close()
      resolve({ version: db.version, stores: Object.fromEntries(stores.map((name, index) => [name, reads[index].result])) })
    }
    transaction.onabort = () => { db.close(); reject(transaction.error) }
  }
})`

try {
  let debug = await startBrowser()
  let page = await tab(debug)
  await page.call('Page.navigate', { url: origin + '/v3-fixture.html' })
  await page.evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open('husshuss-local', 3)
    open.onerror = () => reject(open.error)
    open.onupgradeneeded = () => {
      const db = open.result
      const records = db.createObjectStore('records', { keyPath: 'category' })
      const queue = db.createObjectStore('syncQueue', { keyPath: 'category' })
      for (const store of ['migrations', 'recovery', 'syncMetadata']) db.createObjectStore(store, { keyPath: 'id' })
      const snapshot = { version: 1, customAssessments: [], records: [{
        id: 'synthetic-v3', assessmentId: 'plank-hold', assessmentName: 'Plank hold', category: 'core',
        date: '2020-01-01', createdAt: 1577836800000, updatedAt: 1577836800000,
        values: { seconds: 17 }, notes: 'Synthetic record created in v3',
      }] }
      records.put({ category: 'athletic', updatedAt: 1577836800000, snapshot })
      queue.put({ category: 'athletic', queuedAt: 1577836800000, snapshot })
    }
    open.onsuccess = () => { const version = open.result.version; open.result.close(); resolve(version) }
  })`)
  const beforeUpgrade = await page.evaluate(databaseDump)
  assert.equal(beforeUpgrade.version, 3)
  const start = performance.now()
  await page.open()
  await until(() => installed(page), 'online activation')
  const upgraded = await page.evaluate(databaseDump)
  assert.equal(upgraded.version, 4)
  assert.deepEqual(upgraded.stores.records.find(record => record.category === 'athletic').snapshot,
    beforeUpgrade.stores.records[0].snapshot)
  assert.deepEqual(upgraded.stores.syncQueue.find(record => record.category === 'athletic').snapshot,
    beforeUpgrade.stores.syncQueue[0].snapshot)
  assert.equal(await page.evaluate(`new Promise(resolve => {
    const old = indexedDB.open('husshuss-local', 3)
    old.onerror = () => resolve(old.error.name)
    old.onsuccess = () => { old.result.close(); resolve('unexpected success') }
  })`), 'VersionError')
  outputs.push(['v3 to v4 upgrade preserves legacy record and pending data, and rejects the old opener', 'pass'])
  outputs.push(['online application open and service worker activation ms', Math.round(performance.now() - start)])
  await page.call('Performance.enable')
  const { metrics } = await page.call('Performance.getMetrics')
  outputs.push(['initial renderer JS heap used bytes', metrics.find(metric => metric.name === 'JSHeapUsedSize')?.value])
  assert.equal(await page.evaluate('typeof PushManager'), 'undefined')
  assert.deepEqual(await page.evaluate(`(awaitable => awaitable)(caches.open('${cache(originalRelease)}')
    .then(c => c.keys()).then(keys => keys.map(x => new URL(x.url).pathname).sort()))`),
    [...assets.keys()].sort())
  await page.evaluate("caches.open('unrelated-site-cache').then(() => true)")
  assert.equal(await page.evaluate("fetch('/api/github/status').then(r => r.status)"), 401)
  assert.ok(apiRequests.includes('/api/github/status'))
  outputs.push(['inventory', assets.size, [...assets.values()].reduce((sum, bytes) => sum + bytes.length, 0)])
  await choose(page, 'IsoTeFle')
  const isoSuggestion = await page.evaluate("document.querySelector('#iso-suggestion')?.textContent")
  assert.ok(isoSuggestion)

  const responsive = []
  for (const [width, height] of [[320, 844], [375, 812], [390, 844], [430, 932], [768, 844], [1024, 844], [1440, 900]]) {
    await page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await until(() => page.evaluate(`innerWidth === ${width} && innerHeight === ${height}`), 'viewport updated')
    for (const route of ['Today', 'Train', 'IsoTeFle', 'History', 'Progress', width < 768 ? 'Body' : 'Measurements']) {
      try { await choose(page, route) } catch {
        if (!['Body', 'Measurements'].includes(route)) throw new Error('Missing destination ' + route)
        await choose(page, route === 'Body' ? 'Measurements' : 'Body')
      }
      await page.evaluate('document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))')
      const extra = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
      responsive.push({ width, route, overflow: extra })
      if (width === 390 || (route === 'Today' && [375, 430, 1440].includes(width))) {
        await capture(page, `${width}x${height}-${route.toLowerCase()}`)
      }
    }
  }
  assert.deepEqual(responsive.filter(row => row.overflow > 0), [])
  outputs.push(['responsive cases', responsive.length, responsive.filter(row => row.overflow > 0)])

  const stale = await tab(debug)
  await stale.open()
  await choose(stale, 'Measurements')
  await until(() => stale.evaluate("document.querySelector('.measurement-primary-button')?.disabled === false"), 'second editor ready')
  offline = true
  await page.call('Network.enable')
  await page.call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 })
  const offlineStart = performance.now()
  await page.open()
  await until(() => page.evaluate("document.body.innerText.includes('Offline. Your local records')"), 'offline status')
  outputs.push(['offline application open ms', Math.round(performance.now() - offlineStart)])
  await choose(page, 'IsoTeFle')
  assert.equal(await page.evaluate("document.querySelector('#iso-suggestion')?.textContent"), isoSuggestion)
  outputs.push(['IsoTeFle recommendation survives an offline reload', 'pass'])
  await choose(page, 'Measurements')
  await until(() => page.evaluate("document.querySelector('.measurement-primary-button')?.disabled === false"), 'measurement editor')
  await page.click('Save measurement session')
  await until(() => page.evaluate("!!document.querySelector('.measurement-form-error')"), 'empty input validation')
  await enterMeasurement(page, 72.5)
  await until(() => page.evaluate("document.querySelector('.measurement-fields input')?.value === ''"), 'offline save settled')
  await page.click('History & compare', '.measurement-view-tabs button')
  await until(() => page.evaluate("document.body.innerText.includes('72.5')"), 'offline save')
  await enterMeasurement(stale, 80.5)
  await until(() => stale.evaluate("document.body.innerText.includes('Newer local data exists')"), 'stale editor rejection')
  outputs.push(['offline save, validation and stale browser editor rejection', 'pass'])
  await page.call('Browser.close')
  page.close()
  stale.close()
  await once(browser, 'exit')
  debug = await startBrowser()
  page = await tab(debug)
  await page.open()
  await choose(page, 'Measurements')
  await page.click('History & compare', '.measurement-view-tabs button')
  await until(() => page.evaluate("document.body.innerText.includes('72.5')"), 'offline browser restart persistence')
  assert.equal(await page.evaluate("document.body.innerText.includes('80.5')"), false)
  outputs.push(['offline browser restart, saved record retained and stale write absent', 'pass'])

  offline = false
  release = badRelease
  await page.evaluate('navigator.serviceWorker.getRegistration().then(reg => reg.update()).then(() => true).catch(() => false)')
  await until(() => Promise.resolve(corruptRequests > 0), 'corrupt replacement requested')
  await until(() => page.evaluate('navigator.serviceWorker.getRegistration().then(reg => !reg.installing)'), 'failed precache settled')
  assert.equal(await hasCache(page, badRelease), false)
  assert.ok(await hasCache(page, originalRelease))
  assert.equal(await page.evaluate("fetch('/').then(r => r.text()).then(t => t.includes('Wrong deployment bytes'))"), false)
  outputs.push(['failed replacement preserves current shell', 'pass'])
  release = lastRelease
  await page.evaluate('navigator.serviceWorker.getRegistration().then(reg => reg.update()).then(() => true)')
  await until(() => page.evaluate('navigator.serviceWorker.getRegistration().then(reg => !!reg.waiting)'), 'safe waiting update')
  assert.ok(await hasCache(page, originalRelease))
  assert.ok(await hasCache(page, lastRelease))
  assert.equal(await page.evaluate("document.body.innerText.includes('72.5')"), true)
  assert.equal(await page.evaluate("document.title.includes('Update fixture')"), false)
  assert.deepEqual(page.errors, [])
  await page.call('Browser.close')
  page.close()
  await once(browser, 'exit')
  debug = await startBrowser()
  page = await tab(debug)
  await page.open()
  await until(async () => !(await hasCache(page, originalRelease)), 'old shell cleanup')
  assert.ok(await hasCache(page, lastRelease))
  assert.equal(await page.evaluate("document.title.includes('Update fixture')"), true)
  assert.ok(await page.evaluate("caches.has('unrelated-site-cache')"))
  assert.deepEqual(page.errors, [])
  outputs.push(['update applies after close and removes only the old application cache', 'pass'])

  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.ok(await page.evaluate("document.activeElement.matches(':focus-visible')"))
  offline = true
  await choose(page, 'Train')
  await page.click('Explore skill paths')
  await page.click('Practice journal')
  await fill(page, '#practice-value', 12)
  await fill(page, '#practice-notes', 'Synthetic offline verification draft')
  await page.click('Save draft')
  await until(() => page.evaluate("document.body.innerText.includes('Saved draft available')"), 'journal draft saved')
  await choose(page, 'Progress')
  await page.click('Daily readiness')
  await page.evaluate("document.querySelectorAll('.readiness-scale').forEach(group => group.querySelectorAll('button')[2].click())")
  await page.click('SAVE CHECK-IN →')
  await until(() => page.evaluate("document.body.innerText.includes('Saved for today')"), 'readiness saved')
  offline = false
  assert.equal(await page.evaluate("fetch('/api/github/status').then(r => r.status)"), 401)
  await page.click('Backup & recovery')
  await until(() => page.evaluate("document.body.innerText.includes('Offline startup is ready')"), 'shell readiness displayed')
  const fixturePass = 'phase-9-fixture-only'
  async function enterImportPassphrase(value) {
    await page.evaluate("document.querySelector('#backup-restore .backup-passphrase-import input').focus()")
    await page.call('Input.insertText', { text: value })
    await page.evaluate('new Promise(resolve => requestAnimationFrame(() => resolve(true)))')
  }
  // Capture the actual export Blob in memory. No files or remote transfers are made.
  await page.evaluate(`(() => {
    const create = URL.createObjectURL
    URL.createObjectURL = function(blob) {
      if (blob.type === 'application/json') window.fixtureExport = blob.text()
      return create.call(URL, blob)
    }
    const original = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function() {
      if (!this.download || !this.href.startsWith('blob:')) return original.call(this)
    }
  })()`)
  await fill(page, '#backup-files input:first-of-type', fixturePass)
  await fill(page, '#backup-files label:nth-child(2) input', fixturePass)
  await page.click('Download encrypted backup')
  const encrypted = await until(() => page.evaluate('window.fixtureExport ?? null'), 'encrypted export')
  assert.equal(encrypted.includes('Synthetic offline verification draft'), false)

  await choose(page, 'Measurements')
  await until(() => page.evaluate("document.querySelector('.measurement-primary-button')?.disabled === false"), 'fresh editor ready')
  await fill(page, '.measurement-date-field input', '2020-01-01')
  await enterMeasurement(page, 73.5)
  await until(() => page.evaluate("document.querySelector('.measurement-fields input')?.value === ''"), 'online save settled')
  await choose(page, 'Progress')
  await page.click('Backup & recovery')
  await page.evaluate(`(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([${JSON.stringify(encrypted)}], 'synthetic-backup.json', { type: 'application/json' }))
    const input = document.querySelector('#backup-restore input[type=file]')
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    window.confirm = () => true
  })()`)
  await enterImportPassphrase('incorrect-synthetic-passphrase')
  await page.click('Validate backup')
  try {
    await until(() => page.evaluate("document.querySelector('.backup-feedback')?.innerText.includes('passphrase is incorrect')"), 'wrong passphrase feedback')
  } catch (error) {
    const feedback = await page.evaluate("document.querySelector('.backup-feedback')?.innerText || ''")
    throw new Error(error.message + ': ' + feedback)
  }
  assert.equal(await page.evaluate("document.body.innerText.includes('Replace local data')"), false)
  await until(() => page.evaluate("document.querySelector('#backup-restore .backup-passphrase-import input')?.value === ''"), 'passphrase cleared')
  await enterImportPassphrase(fixturePass)
  await page.click('Validate backup')
  try {
    await until(() => page.evaluate("document.body.innerText.includes('Validated:')"), 'valid encrypted backup')
  } catch (error) {
    const feedback = await page.evaluate("document.querySelector('.backup-feedback')?.innerText || ''")
    throw new Error(error.message + ': ' + feedback)
  }
  assert.ok(await page.evaluate("document.body.innerText.includes('1 measurement sessions')"))
  await page.click('Replace local data')
  await until(() => page.evaluate("!!document.querySelector('.topbar') && !document.querySelector('.backup-recovery')"), 'restore reload')
  await choose(page, 'Measurements')
  await page.click('History & compare', '.measurement-view-tabs button')
  await until(() => page.evaluate("document.body.innerText.includes('72.5')"), 'restored baseline')
  assert.equal(await page.evaluate("document.body.innerText.includes('73.5')"), false)
  await choose(page, 'Train')
  await page.click('Explore skill paths')
  await page.evaluate("document.querySelector('[aria-controls=journey-view-practice]').click()")
  await until(() => page.evaluate("document.querySelector('#practice-notes')?.value === 'Synthetic offline verification draft'"), 'restored journal draft')
  await choose(page, 'Progress')
  await page.click('Daily readiness')
  await until(() => page.evaluate("document.body.innerText.includes('SAVED CHECK-IN')"), 'restored readiness check-in')
  await page.click('Backup & recovery')
  await until(() => page.evaluate("document.body.innerText.includes('Restore previous local state')"), 'local recovery point')
  await page.evaluate('window.confirm = () => true')
  await page.click('Restore previous local state')
  await until(() => page.evaluate("!!document.querySelector('.topbar') && !document.querySelector('.backup-recovery')"), 'rollback reload')
  await choose(page, 'Measurements')
  await page.click('History & compare', '.measurement-view-tabs button')
  await until(() => page.evaluate("document.body.innerText.includes('73.5')"), 'rollback restored later record')
  assert.deepEqual(page.errors, [])
  outputs.push(['keyboard focus, offline journal draft and readiness, reconnection, encrypted backup, wrong passphrase, restore and rollback', 'pass'])
  // Use a fixed synthetic Thursday for the plan and timer flow, regardless of when this is run.
  const isoPage = await tab(debug)
  await isoPage.call('Page.enable')
  await isoPage.call('Page.addScriptToEvaluateOnNewDocument', { source: `
    const NativeDate = window.Date;
    const delta = new NativeDate(2026, 11, 3, 12).getTime() - NativeDate.now();
    window.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [NativeDate.now() + delta])); }
      static now() { return NativeDate.now() + delta; }
    };
  ` })
  await isoPage.open()
  await isoPage.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  await choose(isoPage, 'IsoTeFle')
  await isoPage.evaluate("document.querySelector('.iso-alternative').click()")
  await isoPage.evaluate('window.confirmations = 0; window.confirm = () => { window.confirmations++; return false }')
  await isoPage.click('Reschedule')
  assert.equal(await isoPage.evaluate('window.confirmations'), 1)
  assert.match(await isoPage.evaluate("document.querySelector('[aria-label=\"Session plan\"]').textContent"), /Fri, Dec 4/)
  await isoPage.evaluate('window.confirm = () => { window.confirmations++; return true }')
  await isoPage.click('Reschedule')
  await until(() => isoPage.evaluate("!document.querySelector('[aria-label=\"Session plan\"]')"), 'confirmed move settles')
  assert.equal(await isoPage.evaluate('window.confirmations'), 2)
  await isoPage.evaluate("document.querySelector('.iso-symptom input').click()")
  await choose(isoPage, 'Train')
  await choose(isoPage, 'IsoTeFle')
  assert.equal(await isoPage.evaluate("document.querySelector('#iso-suggestion').textContent"), 'Rest for now')
  await isoPage.click('Weekly plan', '.isotefle-view-tabs button')
  await isoPage.evaluate("document.querySelector('.iso-today .iso-day-entry button').click()")
  assert.match(await isoPage.evaluate("document.querySelector('[aria-label=\"Session plan\"]').textContent"), /pain or an injury concern/)
  assert.equal(await isoPage.evaluate("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Start session')"), false)
  await isoPage.click('Suggestion', '.isotefle-view-tabs button')
  await isoPage.evaluate("document.querySelector('.iso-symptom input').click()")
  await isoPage.click('Weekly plan', '.isotefle-view-tabs button')
  assert.match(await isoPage.evaluate("document.querySelector('.iso-today').textContent"), /Lower Body Flexibility & Mobility/)
  await isoPage.evaluate("[...document.querySelectorAll('.iso-today .iso-day-entry')].find(row => row.textContent.includes('Lower Body Flexibility & Mobility')).querySelector('button').click()")
  await isoPage.click('Start session')
  await until(() => isoPage.evaluate("document.activeElement === document.querySelector('.isotefle-session h2')"), 'runner focus after start')
  await isoPage.click('Start stretch timer')
  await delay(1200)
  await isoPage.click('Pause stretch timer')
  await isoPage.click('Log elapsed time')
  await until(() => isoPage.evaluate("document.querySelector('.iso-progress span').textContent.startsWith('1 of')"), 'timed entry logged')
  await capture(isoPage, '390x844-isotefle-runner')
  await isoPage.click('Save & leave')
  await until(() => isoPage.evaluate("document.querySelector('.iso-resume')?.textContent.includes('1 of')"), 'saved session summary')
  await isoPage.click('Open paused session')
  await until(() => isoPage.evaluate("document.querySelector('.iso-progress span').textContent.includes('Paused')"), 'paused session preserved')
  await isoPage.click('Save & leave')
  await until(() => isoPage.evaluate("!!document.querySelector('.iso-resume')"), 'saved session closed')
  await isoPage.click('Suggestion', '.isotefle-view-tabs button')
  await isoPage.evaluate("document.querySelector('.iso-symptom input').click()")
  await isoPage.open()
  await choose(isoPage, 'IsoTeFle')
  assert.equal(await isoPage.evaluate("document.querySelector('.iso-symptom input').checked"), true)
  await isoPage.click('View saved work')
  assert.equal(await isoPage.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent === 'Resume session').disabled"), true)
  assert.equal(await isoPage.evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('Start stretch timer')).disabled"), true)
  await isoPage.evaluate('window.confirm = () => true')
  await isoPage.click('End session')
  await until(() => isoPage.evaluate("document.querySelector('.iso-history-month')?.textContent.includes('Partial')"), 'partial record after end')
  await isoPage.click('Suggestion', '.isotefle-view-tabs button')
  await until(() => isoPage.evaluate("!!document.querySelector('#iso-suggestion')"), 'suggestion after completion')
  assert.match(await isoPage.evaluate("document.querySelector('.iso-secondary')?.textContent ?? document.querySelector('main').innerText"), /Lower Body Flexibility & Mobility · partial record/)
  await isoPage.evaluate("document.querySelector('.iso-secondary summary').click()")
  await capture(isoPage, '390x844-isotefle-recorded-activity')
  assert.deepEqual(isoPage.errors, [])
  isoPage.close()
  outputs.push(['IsoTeFle explicit reschedule, runner focus, timer, paused draft, partial history and symptom safeguards across navigation and reload', 'pass'])
  if (fallbackDirectory) {
    const beforeFallback = await page.evaluate(databaseDump)
    assert.ok(beforeFallback.stores.recovery.length)
    assert.ok(beforeFallback.stores.syncQueue.length)
    fallback = true
    await page.evaluate('navigator.serviceWorker.getRegistration().then(reg => reg.update()).then(() => true)')
    await until(() => page.evaluate('navigator.serviceWorker.getRegistration().then(reg => !!reg.waiting)'), 'rollback worker waits')
    assert.deepEqual(await page.evaluate(databaseDump), beforeFallback)
    await page.call('Browser.close')
    page.close()
    await once(browser, 'exit')
    debug = await startBrowser()
    page = await tab(debug)
    await page.open()
    assert.deepEqual(await page.evaluate(databaseDump), beforeFallback)
    await choose(page, 'Progress')
    await page.click('Backup & recovery')
    await until(() => page.evaluate("document.body.innerText.includes('Offline startup is unavailable')"), 'fallback accurately reports network-only startup')
    await choose(page, 'Measurements')
    await until(() => page.evaluate("document.querySelector('.measurement-primary-button')?.disabled === false"), 'fallback editor ready')
    await fill(page, '.measurement-date-field input', '2020-01-02')
    await enterMeasurement(page, 74.5)
    await until(() => page.evaluate("document.querySelector('.measurement-fields input')?.value === ''"), 'fallback save')
    const afterFallbackWrite = await page.evaluate(databaseDump)
    assert.equal(afterFallbackWrite.version, 4)
    assert.deepEqual(afterFallbackWrite.stores.recovery, beforeFallback.stores.recovery)
    assert.equal(afterFallbackWrite.stores.records.find(record => record.category === 'measurements').revision,
      beforeFallback.stores.records.find(record => record.category === 'measurements').revision + 1)
    fallback = false
    release = originalRelease
    await page.evaluate('navigator.serviceWorker.getRegistration().then(reg => reg.update()).then(() => true)')
    await until(() => page.evaluate('navigator.serviceWorker.getRegistration().then(reg => !!reg.waiting)'), 'candidate worker waits after fallback')
    await page.call('Browser.close')
    page.close()
    await once(browser, 'exit')
    debug = await startBrowser()
    page = await tab(debug)
    await page.open()
    assert.deepEqual(await page.evaluate(databaseDump), afterFallbackWrite)
    await choose(page, 'Progress')
    await page.click('Backup & recovery')
    await until(() => page.evaluate("document.body.innerText.includes('Offline startup is ready')"), 'candidate restores offline startup')
    assert.deepEqual(page.errors, [])
    outputs.push(['v4 network-only fallback preserves all IndexedDB stores, saves a new revision, and returns to the offline candidate without data changes', 'pass'])
  }
} finally {
  console.log(JSON.stringify(outputs, null, 2))
  if (browser && browser.exitCode === null) {
    const exited = once(browser, 'exit')
    browser.kill()
    await exited
  }
  server.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
}
