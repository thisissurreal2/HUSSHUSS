import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, cancelAlertAfterSavedEnd, ENDED_WORKOUT_ALERT_ERROR
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  const lifecycle = await vite.ssrLoadModule('/src/workoutAlertLifecycle.ts')
  cancelAlertAfterSavedEnd = lifecycle.cancelAlertAfterSavedEnd
  ENDED_WORKOUT_ALERT_ERROR = lifecycle.ENDED_WORKOUT_ALERT_ERROR
})
after(async () => { await vite?.close() })

const tick = () => new Promise(resolve => setImmediate(resolve))

test('background cancellation is queued only after the end save commits', async () => {
  const events = []
  let completeSave
  const save = new Promise(resolve => { completeSave = resolve })
  const end = cancelAlertAfterSavedEnd(save, async () => { events.push('cancel') }, message => events.push(message))
  await tick()
  assert.deepEqual(events, [])
  completeSave(true)
  assert.equal(await end, true)
  assert.deepEqual(events, ['cancel'])
})

test('failed or rejected end saves do not cancel a live rest alert', async () => {
  let calls = 0
  const cancel = async () => { calls++ }
  assert.equal(await cancelAlertAfterSavedEnd(Promise.resolve(false), cancel, () => assert.fail()), false)
  await assert.rejects(cancelAlertAfterSavedEnd(Promise.reject(new Error('storage unavailable')), cancel, () => assert.fail()), /storage unavailable/)
  assert.equal(calls, 0)
})

test('an asynchronous cancellation failure reports a separate notice without undoing the saved end', async () => {
  const notices = []
  assert.equal(await cancelAlertAfterSavedEnd(Promise.resolve(true), async () => { throw Error('offline') }, message => notices.push(message)), true)
  await tick()
  assert.deepEqual(notices, [ENDED_WORKOUT_ALERT_ERROR])
})

test('a synchronous cancellation failure does not turn a successful save into a failed workout', async () => {
  const notices = []
  assert.equal(await cancelAlertAfterSavedEnd(Promise.resolve(true), () => { throw Error('unavailable') }, message => notices.push(message)), true)
  assert.deepEqual(notices, [ENDED_WORKOUT_ALERT_ERROR])
})

test('a slow cancellation does not block the committed workout end', async () => {
  let finishCancel
  const cancel = new Promise(resolve => { finishCancel = resolve })
  assert.equal(await cancelAlertAfterSavedEnd(Promise.resolve(true), () => cancel, () => assert.fail()), true)
  finishCancel()
  await tick()
})
