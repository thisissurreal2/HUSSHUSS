import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, iso, storage, backup
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  iso = await vite.ssrLoadModule('/src/isotefleData.ts')
  storage = await vite.ssrLoadModule('/src/workoutStorage.ts')
  backup = await vite.ssrLoadModule('/src/backupStorage.ts')
})
after(async () => vite?.close())

test('five prescribed sessions and Wednesday/Sunday rest map to calendar dates', () => {
  const dates = Array.from({ length: 7 }, (_, i) => iso.isoOffset('2026-11-23', i))
  assert.deepEqual(dates.map(date => iso.scheduledEntry(date, [])?.template ?? null),
    ['upper', 'upper-mobility', null, 'lower', 'lower-mobility', 'posterior', null])
  const numeric = template => iso.isoTemplates[template].movements.map(m => [m.sets, m.min, m.max, m.parts.length, m.unit])
  const hold = (sets, min, max = min, parts = 1) => [sets, min, max, parts, 'hold']
  const stretch = (min, max = min, parts = 2) => [2, min, max, parts, 'stretch']
  const reps = (n, parts) => [2, n, n, parts, 'reps']
  assert.deepEqual(numeric('upper'), [hold(3,30),hold(2,30),hold(3,30),hold(2,20),hold(2,30),hold(2,30),hold(3,30),hold(3,30,30,2),hold(2,20),hold(3,30)])
  assert.deepEqual(numeric('upper-mobility'), [...Array(6).fill(stretch(30)),stretch(45,45,1),reps(10,2),reps(12,1)])
  assert.deepEqual(numeric('lower'), [hold(3,30),hold(2,30,30,2),hold(2,20,20,2),hold(3,30),hold(3,30),hold(2,20),hold(2,20,20,2),hold(2,30)])
  assert.deepEqual(numeric('lower-mobility'), [stretch(40),stretch(30),stretch(40),stretch(45,45,1),stretch(30),stretch(40),stretch(30),reps(10,2),stretch(30,45,1)])
  assert.deepEqual(numeric('posterior'), [hold(3,20,30),hold(2,30,30,2),hold(2,20),hold(2,20),hold(2,20,20,2),hold(2,20,20,4),hold(2,30,30,2),hold(2,20)])
})

test('handstand levels occupy exactly one slot with their prescribed alternatives', () => {
  const entry = iso.scheduledEntry('2026-11-23', [])
  const targets = [1,2,3,4].map(level => {
    const session = iso.startSession(entry, level, 1000)
    assert.equal(session.exercises.length, 10)
    return session.exercises.at(-1).movement
  })
  assert.deepEqual(targets.map(m => [m.sets,m.min,m.max]), [[3,30,30],[3,20,20],[3,15,15],[3,30,45]])
})

test('timed stretches and rep mobility log individual sides and rounds independently', () => {
  let session = iso.startSession(iso.scheduledEntry('2026-11-24', []), 1, 1000)
  session = iso.setPart(session, 0, 0, { done: true })
  assert.equal(iso.sessionProgress(session).done, 0)
  session = iso.setPart(session, 0, 0, { value: 24, done: true })
  assert.equal(session.exercises[0].rounds[0][1].done, false)
  assert.equal(session.exercises[0].rounds[1][0].done, false)
  session = iso.setPart({ ...session, index: 7 }, 1, 1, { value: 8, done: true })
  assert.equal(session.exercises[7].rounds[1][1].value, 8)
  assert.equal(iso.sessionProgress(session).done, 2)
})

test('four forearm directions can hold different times and loads in the same set', () => {
  let session = { ...iso.startSession(iso.scheduledEntry('2026-11-28', []), 1, 1000), index: 5 }
  for (const [i, value] of [11, 13, 17, 19].entries()) session = iso.setPart(session, 0, i, { value, load: i + 1, done: true })
  assert.deepEqual(session.exercises[5].rounds[0].map(p => [p.value, p.load]), [[11,1],[13,2],[17,3],[19,4]])
})

test('paused timers preserve actual elapsed time and exclude the pause interval', () => {
  const t = { key: '0:0:0', accumulated: 3000, startedAt: 10000 }
  const paused = iso.pauseTimer(t, 16000)
  assert.equal(iso.elapsed(paused, 60000), 9000)
  assert.equal(iso.elapsed({ ...paused, startedAt: 61000 }, 67000), 15000)
  const s = iso.startSession(iso.scheduledEntry('2026-11-23', []), 1, 10000)
  const session = iso.pauseSession({ ...s, timer: t, rest: t }, 16000)
  assert.equal(session.pausedAt, 16000)
  assert.deepEqual(session.timer, session.rest)
  assert.equal(iso.elapsed(null, 67000), 0)
})

test('partial sessions keep performed and skipped movements and cannot become ghost completions', () => {
  const s = iso.startSession(iso.scheduledEntry('2026-11-23', []), 1, 1000)
  assert.equal(iso.finishSession(s, 2000), null)
  const logged = iso.setPart(s, 0, 0, { value: 14, load: 7.5, done: true })
  logged.exercises[1].skipped = true
  const partial = iso.finishSession(logged, 20000)
  assert.equal(partial.status, 'partial')
  assert.equal(partial.exercises[0].rounds[0][0].value, 14)
  assert.equal(partial.exercises[1].skipped, true)
  let complete = s
  for (const [index, ex] of s.exercises.entries()) {
    complete = { ...complete, index }
    for (const [i, round] of ex.rounds.entries()) for (const j of round.keys()) {
      complete = iso.setPart(complete, i, j, { value: 10, done: true })
    }
  }
  const finished = iso.finishSession(complete, 21500)
  assert.equal(finished.status, 'completed')
  assert.equal(finished.duration, 20)
  assert.equal(iso.isIsoData({ ...iso.initialIso(), active: complete, history: [finished] }), false)
  assert.equal(iso.isIsoData({ ...iso.initialIso(), history: [finished, finished] }), false)
})

test('rescheduling retains identity, guards rest and adjacent conditioning, and detects gym overlap', () => {
  const entry = iso.scheduledEntry('2026-11-23', [])
  const lower = iso.scheduledEntry('2026-11-26', [])
  const mobility = iso.scheduledEntry('2026-11-27', [])
  assert.equal(iso.canMove(entry, '2026-11-25', '2026-11-24', []), false)
  assert.equal(iso.canMove(entry, '2026-11-27', '2026-11-24', [lower]), false)
  assert.equal(iso.canMove(entry, '2026-11-27', '2026-11-24', [mobility]), true)
  assert.equal(iso.scheduledEntry(entry.original, [{ ...entry, date: '2026-11-27' }]).id, entry.id)
  assert.ok(iso.gymOverlap(entry).some(row => /Push/.test(row)))
  assert.deepEqual(iso.gymOverlap(mobility), [])
})

test('older backups discard only retired IsoTeFle state', async () => {
  const current = storage.createInitialData()
  const gym = storage.createActiveWorkout('push', 1000)
  const completed = storage.createActiveWorkout('pull', 1000)
  for (const exercise of completed.exercises) {
    exercise.completed = true
    for (const set of exercise.sets) { set.reps = '8'; set.completed = true }
  }
  const workouts = { ...current, currentWorkout: gym, history: [storage.createWorkoutRecord(completed, 2000)],
    extrasFavourites: ['wrist-curls'], isoTeFleSessions: [{ id: 'old-log' }],
    activeIsoTeFleSession: { id: 'old-draft' }, isoTeFleSchedule: [{ id: 'old-schedule' }] }
  const bundle = { format: 'husshuss-backup', version: 2, exportedAt: new Date().toISOString(),
    data: { workouts, measurements: { version: 1, sessions: [] }, athletic: { version: 1, customAssessments: [], records: [] } } }
  const decoded = await backup.parseBackup(JSON.stringify(bundle), '')
  const data = decoded.data.workouts
  for (const retired of ['isoTeFleSessions','activeIsoTeFleSession','isoTeFleSchedule']) assert.equal(Object.hasOwn(data, retired), false)
  assert.deepEqual(data.isoTeFle, iso.initialIso())
  assert.deepEqual(data.currentWorkout, gym)
  assert.deepEqual(data.history, workouts.history)
  assert.deepEqual(data.extrasFavourites, workouts.extrasFavourites)
})
