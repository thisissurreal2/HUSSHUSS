import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

class MemoryDatabase {
  constructor() {
    this.version = 4
    this.stores = new Map()
    this.keyPaths = new Map()
    for (const [name, keyPath] of [['records', 'category'], ['syncQueue', 'category'], ['migrations', 'id'], ['recovery', 'id'], ['syncMetadata', 'id']]) {
      this.stores.set(name, new Map())
      this.keyPaths.set(name, keyPath)
    }
    this.objectStoreNames = { contains: (name) => this.stores.has(name) }
    this.transactionCount = 0
    this.failNextActualWrite = false
  }
  close() {}
  transaction(storeNames, mode) {
    const names = Array.isArray(storeNames) ? storeNames : [storeNames]
    this.transactionCount += 1
    return new MemoryTransaction(this, names, mode, this.transactionCount)
  }
}

class MemoryTransaction {
  constructor(database, names, mode, transactionNumber) {
    this.database = database
    this.names = names
    this.mode = mode
    this.transactionNumber = transactionNumber
    this.working = new Map(names.map((name) => [name, new Map(
      [...database.stores.get(name)].map(([key, value]) => [key, structuredClone(value)]),
    )]))
    this.pending = 0
    this.completionQueued = false
    this.settled = false
  }
  objectStore(name) {
    assert.ok(this.names.includes(name))
    const store = this.working.get(name)
    return {
      get: (key) => this.request(() => {
        const value = store.get(key)
        return value === undefined ? undefined : structuredClone(value)
      }),
      put: (value) => this.request(() => {
        if (this.database.failPut?.(name, value)) {
          this.error = new DOMException('Synthetic storage capacity failure', 'QuotaExceededError')
          this.abort()
          throw this.error
        }
        this.didPut = true
        const keyPath = this.database.keyPaths.get(name)
        store.set(value[keyPath], structuredClone(value))
        return value[keyPath]
      }),
    }
  }
  request(operation) {
    const request = { result: undefined, error: null, onsuccess: null, onerror: null }
    this.pending += 1
    setTimeout(() => {
      try {
        request.result = operation()
        request.onsuccess?.()
      } catch (error) {
        request.error = error
        request.onerror?.()
      } finally {
        this.pending -= 1
        this.scheduleComplete()
      }
    }, 0)
    return request
  }
  abort() {
    this.aborted = true
    this.scheduleComplete()
  }
  scheduleComplete() {
    if (this.pending !== 0 || this.completionQueued || this.settled) return
    this.completionQueued = true
    setTimeout(() => {
      this.completionQueued = false
      if (this.pending !== 0 || this.settled) return
      this.settled = true
      if (this.aborted || (this.mode === 'readwrite' && this.didPut && this.database.failNextActualWrite)) {
        this.database.failNextActualWrite = false
        this.onabort?.()
        return
      }
      if (this.mode === 'readwrite') {
        for (const [name, store] of this.working) this.database.stores.set(name, store)
      }
      this.oncomplete?.()
    }, 0)
  }
}

class MemoryIndexedDB {
  constructor(database) { this.database = database }
  open(_name, version) {
    const request = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }
    setTimeout(() => {
      if (version > this.database.version) {
        request.error = new Error('Unexpected database version in isolated backup test.')
        request.onerror?.()
      } else {
        request.result = this.database
        request.onsuccess?.()
      }
    }, 0)
    return request
  }
}

let vite
let backup
let workoutStorage
let measurementStorage
let athleticStorage
let readiness
let readinessTraining
let extras
let isotefle
let jinGu
let database
let localValues
let expectedData
let fixture

function installIsolatedDatabase() {
  database = new MemoryDatabase()
  for (const [category, snapshot] of Object.entries(fixture)) {
    database.stores.get('records').set(category, { category, updatedAt: 1, snapshot: structuredClone(snapshot) })
    database.stores.get('migrations').set(`migration:${category}`, {
      id: `migration:${category}`, status: 'verified', source: 'indexedDB', completedAt: 1,
    })
  }
  localValues = new Map()
  globalThis.window = {
    indexedDB: new MemoryIndexedDB(database),
    localStorage: {
      getItem: (key) => localValues.get(key) ?? null,
      setItem: (key, value) => localValues.set(key, String(value)),
      removeItem: (key) => localValues.delete(key),
    },
    dispatchEvent: () => true,
  }
}

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  backup = await vite.ssrLoadModule('/src/backupStorage.ts')
  workoutStorage = await vite.ssrLoadModule('/src/workoutStorage.ts')
  measurementStorage = await vite.ssrLoadModule('/src/measurementStorage.ts')
  athleticStorage = await vite.ssrLoadModule('/src/athleticStorage.ts')
  readiness = await vite.ssrLoadModule('/src/readiness.ts')
  readinessTraining = await vite.ssrLoadModule('/src/readinessTraining.ts')
  extras = await vite.ssrLoadModule('/src/extras.ts')
  isotefle = await vite.ssrLoadModule('/src/isotefleData.ts')
  jinGu = await vite.ssrLoadModule('/src/jinGuData.ts')

  const previousWindow = globalThis.window
  try {
    const completed = workoutStorage.createActiveWorkout('push', 1_700_000_000_000)
    for (const exercise of completed.exercises) {
      exercise.completed = true
      for (const set of exercise.sets) {
        set.reps = '10'
        set.completed = true
      }
    }
    const record = workoutStorage.createWorkoutRecord(completed, 1_700_000_003_000)
    const completedArnold = workoutStorage.createActiveWorkout('arnold-chest-back', 1_700_000_005_000, [record])
    for (const exercise of completedArnold.exercises) {
      exercise.completed = true
      for (const set of exercise.sets) {
        set.reps = '9'
        set.completed = true
      }
    }
    const arnoldRecord = workoutStorage.createWorkoutRecord(completedArnold, 1_700_000_008_000)
    const incomplete = workoutStorage.createActiveWorkout('core', 1_700_000_010_000, [record])
    incomplete.exercises[0] = {
      ...incomplete.exercises[0],
      sets: incomplete.exercises[0].sets.map((set, index) => index === 0 ? { ...set, reps: '12', completed: true } : set),
    }
    incomplete.exercises[0].completed = false
    const extraSession = extras.completeExtraSession(extras.createExtraSession(['wrist-curls', 'dead-hangs'], 1_700_000_020_000), 1_700_000_030_000)
    extraSession.exercises.forEach((exercise) => { exercise.units[0].completed = true })
    const completedExtra = extras.completeExtraSession(extraSession, 1_700_000_030_000)
    const ratings = { sleep: 4, energy: 3, soreness: 2, motivation: 5, stress: 2 }
    const assessment = athleticStorage.builtInAssessments.find((item) => item.id === 'plank-hold')

    expectedData = {
      workouts: {
        ...workoutStorage.createInitialData(),
        rotationIndex: 2,
        history: [arnoldRecord, record],
        currentWorkout: incomplete,
        extrasSessions: [completedExtra],
        extrasFavourites: ['wrist-curls'],
        readiness: readiness.upsertReadinessCheckIn([], ratings, '2026-11-15'),
        recoverySessions: [readinessTraining.createRecoverySession('mobility', 20, 'easy movement', '2026-11-15', 1_700_000_040_000)],
        restDurationSeconds: 120,
        timerRemainingSeconds: 45,
        timerAutoStart: false,
        timerCountdownWarnings: false,
        timerVibration: true,
      },
      measurements: {
        version: 1,
        sessions: [{
          id: 'synthetic-measurement', date: '2026-11-15', createdAt: 1_700_000_050_000, updatedAt: 1_700_000_050_000,
          values: { ...measurementStorage.createEmptyMeasurementValues(), bodyWeightKg: 72.4, waistCm: 81 },
        }],
      },
      athletic: {
        version: 1,
        customAssessments: [],
        records: [{
          id: 'synthetic-athletic-record', assessmentId: assessment.id, assessmentName: assessment.name,
          category: assessment.category, date: '2026-11-15', createdAt: 1_700_000_060_000,
          updatedAt: 1_700_000_060_000, values: { seconds: 68 }, notes: 'synthetic record',
        }],
      },
    }
    const isoEntry = isotefle.scheduledEntry('2026-11-16', [])
    let isoActive = isotefle.startSession(isoEntry, 1, 1_700_000_100_000)
    isoActive = isotefle.setPart(isoActive, 0, 0, { value: 34, load: 8, done: true })
    const isoRecord = isotefle.finishSession(isoActive, 1_700_000_160_000)
    const oldActive = jinGu.createActiveJinGuSession(true, 20, '2026-11-15', 1_700_000_020_000)
    const oldRecord = jinGu.createJinGuSessionRecord(jinGu.setJinGuExerciseStatus(oldActive, 'gentle-shaking', 'completed'), 1_700_000_060_000, { difficulty: 2, discomfortReported: false, notes: 'archived synthetic record' })
    expectedData.workouts = {
      ...expectedData.workouts,
      jinGuSessions: [oldRecord],
      activeJinGuSession: jinGu.createActiveJinGuSession(true, 20, '2026-11-16', 1_700_000_200_000),
      isoTeFle: {
        ...isotefle.initialIso('2026-11-16'), history: [isoRecord],
        active: isotefle.startSession(isotefle.scheduledEntry('2026-11-19', []), 1, 1_700_000_200_000),
      },
    }
    assert.equal(workoutStorage.isAppData(expectedData.workouts), true)
    assert.equal(measurementStorage.isMeasurementData(expectedData.measurements), true)
    assert.equal(athleticStorage.isAthleticData(expectedData.athletic), true)
    fixture = expectedData
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

after(async () => { await vite?.close() })

test('synthetic backup encrypts and round-trips all supported data categories', async () => {
  const previousWindow = globalThis.window
  installIsolatedDatabase()
  try {
    const passphrase = 'synthetic-test-only-passphrase'
    const encrypted = await backup.createEncryptedBackup(passphrase)
    const envelope = JSON.parse(encrypted)
    assert.deepEqual(Object.keys(envelope).sort(), ['cipher', 'ciphertext', 'format', 'iterations', 'iv', 'kdf', 'salt', 'version'].sort())
    assert.equal(envelope.format, 'husshuss-encrypted-backup')
    assert.equal(envelope.cipher, 'AES-256-GCM')
    assert.equal(envelope.kdf, 'PBKDF2-SHA-256')
    assert.equal(envelope.iterations, 600_000)
    assert.equal(Buffer.from(envelope.salt, 'base64').length, 16)
    assert.equal(Buffer.from(envelope.iv, 'base64').length, 12)

    const parsed = await backup.parseBackup(encrypted, passphrase)
    assert.deepEqual(parsed.data, expectedData)
    assert.equal(parsed.format, 'husshuss-backup')
    assert.equal(parsed.version, 2)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('wrong passphrases, altered ciphertext or authenticated metadata, and malformed envelopes are rejected', async () => {
  const previousWindow = globalThis.window
  installIsolatedDatabase()
  try {
    const encrypted = await backup.createEncryptedBackup('synthetic-test-only-passphrase')
    const envelope = JSON.parse(encrypted)
    await assert.rejects(backup.parseBackup(encrypted, 'wrong-test-only-passphrase'), /incorrect or .*altered/i)

    const alteredCipher = { ...envelope, ciphertext: `${envelope.ciphertext.slice(0, -4)}AAAA` }
    await assert.rejects(backup.parseBackup(JSON.stringify(alteredCipher), 'synthetic-test-only-passphrase'), /incorrect or .*altered/i)

    const alteredMetadata = { ...envelope, iterations: envelope.iterations + 1 }
    await assert.rejects(backup.parseBackup(JSON.stringify(alteredMetadata), 'synthetic-test-only-passphrase'), /incorrect or .*altered/i)
    await assert.rejects(backup.parseBackup(JSON.stringify({ format: envelope.format, version: envelope.version }), 'synthetic-test-only-passphrase'), /invalid.*unsupported/i)
    await assert.rejects(backup.parseBackup(JSON.stringify({ format: 'husshuss-backup', version: 2, exportedAt: new Date().toISOString(), data: {} }), ''), /invalid.*unsupported/i)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

function useRestoreFixture(t) {
  const previousWindow = globalThis.window
  installIsolatedDatabase()
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  })
  const bundle = { format: 'husshuss-backup', version: 2, exportedAt: new Date().toISOString(), data: structuredClone(expectedData) }
  bundle.data.workouts.restDurationSeconds = 210
  bundle.data.measurements.sessions = []
  bundle.data.athletic.records = []
  assert.notDeepEqual(bundle.data, fixture)
  return bundle
}

async function localRevisions() {
  const [workouts, measurements, athletic] = await Promise.all([
    workoutStorage.readAppData(), measurementStorage.readMeasurementData(), athleticStorage.readAthleticData(),
  ])
  return { workouts: workouts.revision, measurements: measurements.revision, athletic: athletic.revision }
}

async function liveData() {
  return (await backup.parseBackup(await backup.createPlainBackup(), '')).data
}

test('independent readers of legacy records cannot overwrite a newer favourite with a preference edit', async t => {
  useRestoreFixture(t)
  const a = await workoutStorage.readAppData()
  const b = await workoutStorage.readAppData()
  assert.equal(a.revision, 0)
  assert.equal(b.revision, a.revision)
  const favourites = ['dead-hangs']
  const revision = await workoutStorage.writeAppData({ ...a.data, extrasFavourites: favourites }, a.revision)
  const saved = structuredClone(database.stores)
  await assert.rejects(workoutStorage.writeAppData({ ...b.data, timerVibration: true }, b.revision), /newer local data/i)
  assert.deepEqual(database.stores, saved)
  const fresh = await workoutStorage.readAppData()
  assert.deepEqual(fresh.data.extrasFavourites, favourites)
  assert.equal(fresh.revision, revision)
  assert.equal(await workoutStorage.writeAppData({ ...fresh.data, timerVibration: true }, revision), revision + 1)
  assert.deepEqual((await workoutStorage.readAppData()).data.extrasFavourites, favourites)
})

test('first read purges retired IsoTeFle from the canonical snapshot and pending upload, retaining gym and Jin Gu', async t => {
  useRestoreFixture(t)
  const old = { ...fixture.workouts, isoTeFleSessions: [{ id: 'retired' }], activeIsoTeFleSession: { id: 'draft' }, isoTeFleSchedule: [] }
  delete old.isoTeFle
  database.stores.get('records').set('workouts', { category: 'workouts', updatedAt: 1, snapshot: old })
  database.stores.get('syncQueue').set('workouts', { category: 'workouts', queuedAt: 1, snapshot: old })
  const current = await workoutStorage.readAppData()
  assert.equal(current.revision, 1)
  assert.deepEqual(current.data.isoTeFle, isotefle.initialIso())
  const persisted = database.stores.get('records').get('workouts').snapshot
  assert.deepEqual(database.stores.get('syncQueue').get('workouts').snapshot, persisted)
  assert.deepEqual(persisted.history, old.history)
  assert.deepEqual(persisted.currentWorkout, old.currentWorkout)
  assert.deepEqual(persisted.jinGuSessions, old.jinGuSessions)
  assert.notEqual(persisted.jinGuSessions.length, 0)
  for (const key of ['isoTeFleSessions', 'activeIsoTeFleSession', 'isoTeFleSchedule']) assert.equal(Object.hasOwn(persisted, key), false)
  assert.equal((await workoutStorage.readAppData()).revision, current.revision)
})

test('stale set entry and expired timer cannot undo saved workout progress or alter the queue', async t => {
  useRestoreFixture(t)
  const { data, revision } = await workoutStorage.readAppData()
  const next = structuredClone(data)
  next.currentWorkout.exercises[0].sets[0].reps = '14'
  await workoutStorage.writeAppData(next, revision)
  const saved = structuredClone(database.stores)
  const staleSet = structuredClone(data)
  staleSet.currentWorkout.exercises[0].sets[0].completed = false
  for (const draft of [staleSet, { ...data, timerDeadline: null, timerRemainingSeconds: 0, timerRunning: false }]) {
    await assert.rejects(workoutStorage.writeAppData(draft, revision), /newer local data/i)
    assert.deepEqual(database.stores, saved)
  }
})

test('simultaneous save requests using one revision yield exactly one commit', async t => {
  useRestoreFixture(t)
  const { data, revision } = await workoutStorage.readAppData()
  const attempts = await Promise.allSettled([150, 180].map(seconds =>
    workoutStorage.writeAppData({ ...data, restDurationSeconds: seconds }, revision)))
  assert.equal(attempts.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(attempts.find(r => r.status === 'rejected').reason.message, /newer local data/i)
  assert.equal((await workoutStorage.readAppData()).revision, revision + 1)
})

test('a failed queue write never consumes the expected revision and the same edit can be retried', async t => {
  useRestoreFixture(t)
  const { data, revision } = await workoutStorage.readAppData()
  database.failPut = name => name === 'syncQueue'
  await assert.rejects(workoutStorage.writeAppData(data, revision))
  assert.equal((await workoutStorage.readAppData()).revision, revision)
  database.failPut = null
  assert.equal(await workoutStorage.writeAppData(data, revision), revision + 1)
})

test('restore and rollback invalidate every older editor including pre-restore data with identical contents', async t => {
  const bundle = useRestoreFixture(t)
  const before = await localRevisions()
  await backup.restoreBackup(bundle, before)
  const restored = await localRevisions()
  await backup.restorePreviousDataSnapshot(restored)
  const after = structuredClone(database.stores)
  for (const stale of [before, restored]) {
    await assert.rejects(workoutStorage.writeAppData(fixture.workouts, stale.workouts), /newer local data/i)
    await assert.rejects(measurementStorage.writeMeasurementData(fixture.measurements, stale.measurements), /newer local data/i)
    await assert.rejects(athleticStorage.writeAthleticData(fixture.athletic, stale.athletic), /newer local data/i)
    await assert.rejects(backup.restoreBackup(bundle, stale), /newer local data/i)
    await assert.rejects(backup.restorePreviousDataSnapshot(stale), /newer local data/i)
    assert.deepEqual(database.stores, after)
  }
})

test('a single stale category blocks the entire restore and preserves the existing recovery point', async t => {
  const bundle = useRestoreFixture(t)
  await backup.restoreBackup(bundle, await localRevisions())
  const prior = await localRevisions()
  await athleticStorage.writeAthleticData(fixture.athletic, prior.athletic)
  const saved = structuredClone(database.stores)
  await assert.rejects(backup.restorePreviousDataSnapshot(prior), /newer local data/i)
  assert.deepEqual(database.stores, saved)
})

test('the fingerprint of a committed restore excludes edits another tab saves immediately afterwards', async t => {
  const bundle = useRestoreFixture(t)
  const restored = await backup.restoreBackup(bundle, await localRevisions())
  const originalFingerprint = await backup.getCurrentBackupFingerprint()
  const fresh = await workoutStorage.readAppData()
  await workoutStorage.writeAppData({ ...fresh.data, restDurationSeconds: 300 }, fresh.revision)
  assert.equal(await backup.fingerprintBackupData(restored), originalFingerprint)
  assert.notEqual(await backup.getCurrentBackupFingerprint(), originalFingerprint)
})

test('successful restore and recovery swap the full data, queue and recovery point atomically', async t => {
  const restored = useRestoreFixture(t)
  const original = await liveData()
  await backup.restoreBackup(restored, await localRevisions())
  assert.deepEqual(await liveData(), restored.data)
  assert.ok(await backup.getRestoreSafetyDate())
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual(await liveData(), original)
  for (const [category, data] of Object.entries(original)) {
    assert.deepEqual(database.stores.get('syncQueue').get(category).snapshot, data)
  }
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual(await liveData(), restored.data)
})

for (const [stage, fault] of [
  ['capacity failure writing the rollback point', db => { db.failPut = name => name === 'recovery' }],
  ['failure after primary writes begin', db => { db.failPut = (name, value) => name === 'syncQueue' && value.category === 'athletic' }],
  ['interruption at commit', db => { db.failNextActualWrite = true }],
]) {
  test(stage + ' keeps the prior data, queue and older rollback usable after reopening', async t => {
    const current = useRestoreFixture(t)
    const original = await liveData()
    await backup.restoreBackup(current, await localRevisions())
    const incoming = structuredClone(current)
    incoming.data.workouts.restDurationSeconds = 300
    const before = structuredClone(database.stores)
    fault(database)
    await assert.rejects(backup.restoreBackup(incoming, await localRevisions()), /aborted|insufficient browser storage/i)
    assert.deepEqual(database.stores, before)
    globalThis.window.indexedDB = new MemoryIndexedDB(database)
    assert.deepEqual(await liveData(), current.data)
    database.failPut = null
    await backup.restorePreviousDataSnapshot(await localRevisions())
    assert.deepEqual(await liveData(), original)
  })
}

test('an interrupted rollback keeps its target and can be retried', async t => {
  const incoming = useRestoreFixture(t)
  const original = await liveData()
  await backup.restoreBackup(incoming, await localRevisions())
  const before = structuredClone(database.stores)
  database.failNextActualWrite = true
  await assert.rejects(backup.restorePreviousDataSnapshot(await localRevisions()), /aborted/i)
  assert.deepEqual(database.stores, before)
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual(await liveData(), original)
})

test('a legacy localStorage rollback survives a failed restore and works without migration', async t => {
  const legacy = useRestoreFixture(t)
  const current = await liveData()
  const raw = JSON.stringify({ format: 'husshuss-restore-safety', version: 1, createdAt: legacy.exportedAt, values: {
    [workoutStorage.STORAGE_KEY]: JSON.stringify(legacy.data.workouts),
    [measurementStorage.MEASUREMENT_STORAGE_KEY]: JSON.stringify(legacy.data.measurements),
    [athleticStorage.ATHLETIC_STORAGE_KEY]: JSON.stringify(legacy.data.athletic),
  } })
  localValues.set(backup.RESTORE_SAFETY_KEY, raw)
  assert.equal(await backup.getRestoreSafetyDate(), legacy.exportedAt)
  database.failNextActualWrite = true
  await assert.rejects(backup.restoreBackup(legacy, await localRevisions()), /aborted/i)
  assert.equal(localValues.get(backup.RESTORE_SAFETY_KEY), raw)
  assert.equal(await backup.getRestoreSafetyDate(), legacy.exportedAt)
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual(await liveData(), legacy.data)
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual(await liveData(), current)
  assert.equal(localValues.get(backup.RESTORE_SAFETY_KEY), raw)
})

test('invalid imports and decryption failures preserve live data and an existing recovery point', async t => {
  const bundle = useRestoreFixture(t)
  await backup.restoreBackup(bundle, await localRevisions())
  const before = structuredClone(database.stores)
  const encrypted = await backup.createEncryptedBackup('isolated-restore-passphrase')
  const bad = JSON.parse(encrypted)
  bad.ciphertext = (bad.ciphertext[0] === 'A' ? 'B' : 'A') + bad.ciphertext.slice(1)
  await assert.rejects(backup.parseBackup(encrypted, 'incorrect-passphrase'), /incorrect or .*altered/i)
  await assert.rejects(backup.parseBackup(JSON.stringify(bad), 'isolated-restore-passphrase'), /incorrect or .*altered/i)
  await assert.rejects(backup.parseBackup('invalid', ''), /not valid JSON/i)
  await assert.rejects(backup.restoreBackup({ ...bundle, data: { ...bundle.data, athletic: {} } }, await localRevisions()), /invalid or uses an unsupported/i)
  assert.deepEqual(database.stores, before)
})

test('encrypted export rejects an unreadable local data category without producing a partial backup', async () => {
  const previousWindow = globalThis.window
  installIsolatedDatabase()
  try {
    const record = database.stores.get('records').get('measurements')
    record.snapshot = { invalid: true }
    const previousWorkout = structuredClone(database.stores.get('records').get('workouts'))
    await assert.rejects(backup.createEncryptedBackup('synthetic-test-only-passphrase'), /measurement|invalid/i)
    assert.deepEqual(database.stores.get('records').get('workouts'), previousWorkout)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('an encrypted v1 envelope produced with the previous format remains importable', async t => {
  const bundle = useRestoreFixture(t)
  const { createCipheriv, pbkdf2Sync } = await import('node:crypto')
  const passphrase = 'legacy-fixture-passphrase'
  const salt = Buffer.alloc(16, 17), iv = Buffer.alloc(12, 29)
  const saltText = salt.toString('base64'), ivText = iv.toString('base64')
  const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(passphrase, salt, 600_000, 32, 'sha256'), iv)
  cipher.setAAD(Buffer.from(['husshuss-encrypted-backup', '1', 'AES-256-GCM', 'PBKDF2-SHA-256', '600000', saltText, ivText].join('\n')))
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(bundle)), cipher.final(), cipher.getAuthTag()]).toString('base64')
  const text = JSON.stringify({ format: 'husshuss-encrypted-backup', version: 1, cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA-256', iterations: 600_000, salt: saltText, iv: ivText, ciphertext })
  const parsed = await backup.parseBackupFile(new Blob([text]), passphrase)
  assert.deepEqual(parsed, bundle)
})

test('UTF-8 medium encrypted exports round-trip from the same bytes accepted by file import', async t => {
  useRestoreFixture(t)
  const live = database.stores.get('records').get('workouts').snapshot
  const instructions = '界é🙂'.repeat(140_000)
  live.history[0].exercises[0].instructions = instructions
  const file = new Blob([await backup.createEncryptedBackup('medium-fixture-passphrase')])
  assert.ok(file.size > 1_000_000 && file.size < 2_000_000)
  const parsed = await backup.parseBackupFile(file, 'medium-fixture-passphrase')
  assert.equal(parsed.data.workouts.history[0].exercises[0].instructions, instructions)
})

test('near-limit encrypted export round-trips and the exact file boundary is inclusive', async t => {
  const initial = useRestoreFixture(t)
  const original = await liveData()
  await backup.restoreBackup(initial, await localRevisions())
  const password = 'size-fixture-passphrase'
  const { MAX_BACKUP_FILE_BYTES: limit } = backup
  assert.equal(limit, 50_000_000)
  const exercise = () => database.stores.get('records').get('workouts').snapshot.history[0].exercises[0]
  exercise().instructions = ''
  const baseBytes = Buffer.byteLength(await backup.createPlainBackup())
  const env = JSON.parse(await backup.createEncryptedBackup(password))
  env.ciphertext = ''
  const envelopeBytes = Buffer.byteLength(JSON.stringify(env, null, 2))
  const maxPlainBytes = Math.floor((limit - envelopeBytes) / 4) * 3 - 16
  const targetBytes = maxPlainBytes - baseBytes
  // Non-ASCII data ensures character counting would allow an oversized export.
  const instructions = '界'.repeat(Math.floor(targetBytes / 3)) + 'a'.repeat(targetBytes % 3)
  exercise().instructions = instructions
  const text = await backup.createEncryptedBackup(password)
  assert.equal(Buffer.byteLength(text), envelopeBytes + 4 * Math.floor((limit - envelopeBytes) / 4))
  const exact = new Blob([text, ' '.repeat(limit - Buffer.byteLength(text))])
  assert.equal(exact.size, limit)
  const parsed = await backup.parseBackupFile(exact, password)
  assert.equal(parsed.data.workouts.history[0].exercises[0].instructions, instructions)

  exercise().instructions += 'a'
  const before = structuredClone(database.stores)
  await assert.rejects(backup.createEncryptedBackup(password), /exceed the 50 MB import limit/)
  let read = false
  await assert.rejects(backup.parseBackupFile({ size: limit + 1, text: async () => { read = true; return text } }, password), /too large to import/)
  assert.equal(read, false)
  await assert.rejects(backup.parseBackup('é'.repeat(limit / 2) + 'a', password), /too large to import/)
  assert.deepEqual(database.stores, before)
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual(await liveData(), original)
})


function partialExtrasDraft() {
  const draft = extras.createExtrasDraft(['wrist-curls', 'dead-hangs'])
  draft.session.exercises[0].units[0].completed = true
  draft.exerciseIndex = 1
  draft.paused = true
  draft.remainingSeconds = 22
  return draft
}

test('Extras draft survives encrypted export, restore, rollback and pending synchronization', async t => {
  const older = useRestoreFixture(t)
  const current = await workoutStorage.readAppData()
  const draft = partialExtrasDraft()
  await workoutStorage.writeAppData({...current.data, extrasDraft: draft}, current.revision)
  const bundle = await backup.parseBackup(await backup.createEncryptedBackup('synthetic-extras-passphrase'), 'synthetic-extras-passphrase')
  assert.deepEqual(bundle.data.workouts.extrasDraft, draft)
  await backup.restoreBackup(older, await localRevisions())
  assert.equal((await workoutStorage.readAppData()).data.extrasDraft, undefined)
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.extrasDraft, draft)
  assert.deepEqual(database.stores.get('syncQueue').get('workouts').snapshot.extrasDraft, draft)
  await backup.restoreBackup(bundle, await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.extrasDraft, draft)
  const stores = structuredClone(database.stores)
  bundle.data.workouts.extrasDraft.exerciseIndex = 500
  await assert.rejects(backup.restoreBackup(bundle, await localRevisions()), /invalid|unsupported/)
  assert.deepEqual(database.stores, stores)
})

test('failed Extras save or finish preserves draft, history, pending sync and revision after reload', async t => {
  useRestoreFixture(t)
  const current = await workoutStorage.readAppData()
  await workoutStorage.writeAppData({...current.data, extrasDraft: partialExtrasDraft()}, current.revision)
  const saved = await workoutStorage.readAppData(), stores = structuredClone(database.stores)
  database.failPut = name => name === 'syncQueue'
  const completed = workoutStorage.finishExtrasDraft(saved.data, saved.data.extrasDraft.session.id)
  await assert.rejects(workoutStorage.writeAppData(completed, saved.revision))
  assert.deepEqual(database.stores, stores)
  assert.deepEqual(await workoutStorage.readAppData(), saved)
  const changed = structuredClone(saved.data)
  changed.extrasDraft.exerciseIndex = 0
  await assert.rejects(workoutStorage.writeAppData(changed, saved.revision))
  assert.deepEqual(database.stores, stores)
  database.failPut = null
  await workoutStorage.writeAppData(completed, saved.revision)
  const fresh = await workoutStorage.readAppData()
  assert.equal(fresh.data.extrasDraft, null)
  assert.equal(workoutStorage.finishExtrasDraft(fresh.data, saved.data.extrasDraft.session.id), fresh.data)
})

test('stale Extras updates, discard and Finish cannot overwrite another tab or restore point', async t => {
  useRestoreFixture(t)
  const current = await workoutStorage.readAppData()
  await workoutStorage.writeAppData({...current.data, extrasDraft: partialExtrasDraft()}, current.revision)
  const a = await workoutStorage.readAppData(), b = await workoutStorage.readAppData()
  await workoutStorage.writeAppData({...a.data, extrasFavourites: ['dead-hangs']}, a.revision)
  const stores = structuredClone(database.stores)
  for (const stale of [{...b.data, extrasDraft: null}, workoutStorage.finishExtrasDraft(b.data, b.data.extrasDraft.session.id), {...b.data, extrasDraft: {...b.data.extrasDraft, remainingSeconds: 0}}]) {
    await assert.rejects(workoutStorage.writeAppData(stale, b.revision), /newer local data/i)
    assert.deepEqual(database.stores, stores)
  }
})


test('skill starting records survive encrypted backup, rollback, and reject stale or invalid updates', async t => {
  const older = useRestoreFixture(t)
  const current = await workoutStorage.readAppData()
  const records = [{skillId:'pull-up', value:12, recordedAt:1700000000000, notes:'Synthetic baseline'}]
  await workoutStorage.writeAppData({...current.data, skillBaselines:records}, current.revision)
  const saved = await workoutStorage.readAppData()
  const bundle = await backup.parseBackup(await backup.createEncryptedBackup('synthetic-skill-passphrase'), 'synthetic-skill-passphrase')
  assert.deepEqual(bundle.data.workouts.skillBaselines, records)
  assert.deepEqual(saved.data.history,current.data.history)
  const stores = structuredClone(database.stores)
  await assert.rejects(workoutStorage.writeAppData({...current.data, skillBaselines:[]}, current.revision), /newer local data/i)
  assert.deepEqual(database.stores,stores)
  await backup.restoreBackup(older, await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.skillBaselines,[])
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.skillBaselines,records)
  assert.deepEqual(database.stores.get('syncQueue').get('workouts').snapshot.skillBaselines,records)
  const prior = structuredClone(database.stores)
  bundle.data.workouts.skillBaselines = [records[0],records[0]]
  await assert.rejects(backup.restoreBackup(bundle, await localRevisions()), /invalid|unsupported/)
  assert.deepEqual(database.stores,prior)
})


test('practice history survives encrypted backup, rollback and rejects stale or failed writes', async t => {
  const older = useRestoreFixture(t)
  const current = await workoutStorage.readAppData()
  const practices = [{id:'practice-1',skillId:'pull-up',value:8,recordedAt:1700000000000,notes:'Synthetic practice',quality:'Controlled'}]
  await workoutStorage.writeAppData({...current.data,skillPractices:practices},current.revision)
  const saved=await workoutStorage.readAppData()
  const bundle=await backup.parseBackup(await backup.createEncryptedBackup('synthetic-practice-passphrase'),'synthetic-practice-passphrase')
  assert.deepEqual(bundle.data.workouts.skillPractices,practices)
  assert.deepEqual(saved.data.history,current.data.history)
  assert.deepEqual(saved.data.skillBaselines,current.data.skillBaselines)
  const prior=structuredClone(database.stores)
  await assert.rejects(workoutStorage.writeAppData({...current.data,skillPractices:[]},current.revision),/newer local data/i)
  assert.deepEqual(database.stores,prior)
  database.failPut = name => name === 'syncQueue'
  await assert.rejects(workoutStorage.writeAppData({...saved.data,skillPractices:[...practices,{...practices[0],id:'practice-2'}]},saved.revision))
  assert.deepEqual(database.stores,prior)
  assert.deepEqual(await workoutStorage.readAppData(),saved)
  database.failPut = null
  await backup.restoreBackup(older,await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.skillPractices,[])
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.skillPractices,practices)
  assert.deepEqual(database.stores.get('syncQueue').get('workouts').snapshot.skillPractices,practices)
  const restored=structuredClone(database.stores)
  bundle.data.workouts.skillPractices=[practices[0],practices[0]]
  await assert.rejects(backup.restoreBackup(bundle,await localRevisions()),/invalid|unsupported/)
  assert.deepEqual(database.stores,restored)
})

test('skill draft survives backup and rollback; failed or stale finish preserves the saved draft', async t => {
  const older=useRestoreFixture(t)
  const current=await workoutStorage.readAppData()
  const draft={id:'draft-1',skillId:'pull-up',value:'8',weight:'',sets:'',notes:'Partial entry',quality:'Controlled'}
  const record={id:draft.id,skillId:draft.skillId,value:8,recordedAt:1700000000000,notes:draft.notes,quality:draft.quality}
  await workoutStorage.writeAppData(workoutStorage.changeSkillPracticeDraft(current.data,null,draft),current.revision)
  const saved=await workoutStorage.readAppData()
  const bundle=await backup.parseBackup(await backup.createEncryptedBackup('synthetic-draft-passphrase'),'synthetic-draft-passphrase')
  assert.deepEqual(bundle.data.workouts.skillPracticeDraft,draft)
  const finished=workoutStorage.finishSkillPractice(saved.data,draft,record)
  const prior=structuredClone(database.stores)
  database.failPut=name=>name==='syncQueue'
  await assert.rejects(workoutStorage.writeAppData(finished,saved.revision))
  assert.deepEqual(database.stores,prior)
  assert.deepEqual(await workoutStorage.readAppData(),saved)
  database.failPut=null
  await backup.restoreBackup(older,await localRevisions())
  assert.equal((await workoutStorage.readAppData()).data.skillPracticeDraft,null)
  await backup.restorePreviousDataSnapshot(await localRevisions())
  const reopened=await workoutStorage.readAppData()
  assert.deepEqual(reopened.data.skillPracticeDraft,draft)
  assert.deepEqual(database.stores.get('syncQueue').get('workouts').snapshot.skillPracticeDraft,draft)
  await assert.rejects(workoutStorage.writeAppData(finished,saved.revision),/newer local data/i)
  await workoutStorage.writeAppData(workoutStorage.finishSkillPractice(reopened.data,draft,record),reopened.revision)
  const done=await workoutStorage.readAppData()
  assert.equal(done.data.skillPracticeDraft,null)
  assert.deepEqual(done.data.skillPractices,[record])
})


test('milestone reviews survive encrypted backup and rollback and reject invalid, failed or stale writes', async t => {
  const older=useRestoreFixture(t)
  const current=await workoutStorage.readAppData()
  const review={id:'review-1',pathId:'pull',status:'Practising',notes:'Synthetic foundation review',recordedAt:1700000000000}
  await workoutStorage.writeAppData({...current.data,skillReviews:[review]},current.revision)
  const saved=await workoutStorage.readAppData()
  const bundle=await backup.parseBackup(await backup.createEncryptedBackup('synthetic-review-passphrase'),'synthetic-review-passphrase')
  assert.deepEqual(bundle.data.workouts.skillReviews,[review])
  assert.deepEqual(saved.data.history,current.data.history)
  assert.deepEqual(saved.data.skillPractices,current.data.skillPractices)
  const prior=structuredClone(database.stores)
  await assert.rejects(workoutStorage.writeAppData({...current.data,skillReviews:[]},current.revision),/newer local data/i)
  database.failPut=name=>name==='syncQueue'
  await assert.rejects(workoutStorage.writeAppData({...saved.data,skillReviews:[review,{...review,id:'review-2',status:'Paused'}]},saved.revision))
  assert.deepEqual(database.stores,prior)
  database.failPut=null
  await backup.restoreBackup(older,await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.skillReviews,[])
  await backup.restorePreviousDataSnapshot(await localRevisions())
  assert.deepEqual((await workoutStorage.readAppData()).data.skillReviews,[review])
  assert.deepEqual(database.stores.get('syncQueue').get('workouts').snapshot.skillReviews,[review])
  const restored=structuredClone(database.stores)
  bundle.data.workouts.skillReviews=[review,review]
  await assert.rejects(backup.restoreBackup(bundle,await localRevisions()),/invalid|unsupported/)
  assert.deepEqual(database.stores,restored)
})
