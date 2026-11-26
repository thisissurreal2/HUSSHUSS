import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite
let substitutions
let storage
let analytics
let xp
let muscleBalance
let workouts

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  substitutions = await vite.ssrLoadModule('/src/exerciseSubstitutions.ts')
  storage = await vite.ssrLoadModule('/src/workoutStorage.ts')
  analytics = await vite.ssrLoadModule('/src/strengthAnalytics.ts')
  xp = await vite.ssrLoadModule('/src/xp.ts')
  muscleBalance = await vite.ssrLoadModule('/src/muscleBalance.ts')
  workouts = await vite.ssrLoadModule('/src/workouts.ts')
})

after(async () => { await vite?.close() })

function record(id, exerciseId, name, targetReps, sets, completedAt = 1000, originalExerciseId) {
  return {
    id, workoutId: 'push', workoutName: 'Push', startedAt: completedAt - 1800_000, completedAt, durationSeconds: 1800,
    exercises: [{ exerciseId, name, instructions: '', targetSets: sets.length, targetReps, completed: true,
      ...(originalExerciseId ? { originalExerciseId, substitutionReason: 'equipment-unavailable' } : {}),
      sets: sets.map(([weightKg, reps], index) => ({ id: `${id}-${index}`, weightKg, reps, completed: true })) }],
  }
}

test('matches preserve movement pattern and muscle purpose rather than muscle alone', () => {
  const bench = substitutions.getSubstitutionCandidates('barbell-bench-press', 'equipment-unavailable')
  assert.ok(bench.some((item) => item.id === 'dumbbell-bench-press'))
  assert.ok(bench.some((item) => item.id === 'machine-chest-press'))
  assert.ok(bench.some((item) => item.id === 'push-ups'))
  const lateral = substitutions.getSubstitutionCandidates('dumbbell-lateral-raises', 'variation')
  assert.ok(lateral.length > 0)
  assert.ok(lateral.every((item) => item.pattern === 'shoulder-isolation'))
  assert.ok(!lateral.some((item) => item.id === 'machine-shoulder-press'))
  assert.ok(substitutions.getSubstitutionCandidates('pull-ups', 'variation').some((item) => item.id === 'lat-pulldown'))
  assert.ok(substitutions.getSubstitutionCandidates('romanian-deadlift', 'variation').some((item) => item.id === 'dumbbell-romanian-deadlift'))
})

test('muscle metadata matches Muscle Balance map and equipment filters remove unavailable choices', () => {
  assert.equal(substitutions.catalogueMatchesMuscleMap(), true)
  const filtered = substitutions.getSubstitutionCandidates('barbell-bench-press', 'equipment-unavailable', ['machine', 'dumbbells', 'bodyweight', 'bench'])
  assert.ok(filtered.every((item) => !item.equipment.some((equipment) => ['machine', 'dumbbells', 'bodyweight', 'bench'].includes(equipment))))
  assert.ok(filtered.length === 0)
  const machineOccupied = substitutions.getSubstitutionCandidates('pull-ups', 'machine-occupied')
  assert.ok(machineOccupied.every((item) => !item.equipment.includes('machine')))
})

test('session substitution uses the alternative own history and preserves the programme and original history', () => {
  const originalHistory = record('old-bench', 'barbell-bench-press', 'Barbell Bench Press', '5–8', [[70, 8], [70, 8], [70, 7]])
  const substituteHistory = record('old-dumbbell', 'dumbbell-bench-press', 'Dumbbell Bench Press', '8–12', [[22.5, 10], [22.5, 9], [22.5, 8]])
  const active = storage.createActiveWorkout('arnold-chest-back', 2000, [originalHistory, substituteHistory])
  const programme = workouts.getWorkout('arnold-chest-back')
  const next = substitutions.applySessionSubstitution(active, 0, 'dumbbell-bench-press', 'equipment-unavailable', [originalHistory, substituteHistory])
  assert.equal(next.template.exercises[0].id, 'dumbbell-bench-press')
  assert.equal(next.template.exercises[0].targetReps, '8–12')
  assert.equal(next.exercises[0].exerciseId, 'dumbbell-bench-press')
  assert.equal(next.exercises[0].completed, false)
  assert.deepEqual([next.exercises[0].sets[0].weightKg, next.exercises[0].sets[0].reps], ['22.5', '10'])
  assert.equal(next.exercises[0].substitution.originalExerciseId, 'barbell-bench-press')
  assert.equal(workouts.getWorkout('arnold-chest-back').exercises[0].id, programme.exercises[0].id)
  assert.equal(originalHistory.exercises[0].sets[0].weightKg, 70)
})

test('substitute progression starts from its own history and unrelated original history is not a comparison', () => {
  const bench = record('bench', 'barbell-bench-press', 'Barbell Bench Press', '5–8', [[100, 8], [100, 8], [100, 8]])
  const exercise = { exerciseId: 'dumbbell-bench-press', name: 'Dumbbell Bench Press', targetSets: 3, targetReps: '8–12' }
  assert.equal(analytics.getProgressionPlan([bench], exercise).status, 'New exercise')
  const own = record('db', exercise.exerciseId, exercise.name, exercise.targetReps, [[20, 9], [20, 8], [20, 8]])
  assert.equal(analytics.getProgressionPlan([bench, own], exercise).sourceRecord.id, 'db')
})

test('actual substitute ID drives Muscle Balance and XP once; record retains original prescription', () => {
  const active = storage.createActiveWorkout('arnold-chest-back', 2000, [])
  let substituted = substitutions.applySessionSubstitution(active, 0, 'machine-chest-press', 'variation', [])
  substituted = {
    ...substituted,
    exercises: substituted.exercises.map((exercise, index) => ({
      ...exercise, completed: true,
      sets: exercise.sets.map((set) => ({ ...set, weightKg: index === 0 ? '25' : '', reps: '8', completed: index === 0 })),
    })),
  }
  const saved = storage.createWorkoutRecord(substituted, 3000)
  const actual = saved.exercises.find((exercise) => exercise.exerciseId === 'machine-chest-press')
  assert.equal(actual.originalExerciseId, 'barbell-bench-press')
  assert.equal(actual.substitutionReason, 'variation')
  assert.equal(saved.exercises.some((exercise) => exercise.exerciseId === 'barbell-bench-press'), false)
  assert.equal(muscleBalance.computeExposure([saved], 7).unmappedSets, 0)
  const summary = xp.getXpSummary([saved])
  assert.equal(summary.lastWorkoutXp, 3 * xp.XP_PER_SET + xp.XP_PER_WORKOUT)
})

test('preferred replacements validate, can change or be removed, and normalize older AppData', () => {
  assert.equal(substitutions.validateSubstitutionForExercise('barbell-bench-press', 'machine-chest-press'), true)
  assert.equal(substitutions.validateSubstitutionForExercise('dumbbell-lateral-raises', 'machine-shoulder-press'), false)
  const oldData = storage.createInitialData()
  delete oldData.preferredSubstitutions
  assert.deepEqual(storage.normalizeAppData(oldData).preferredSubstitutions, {})
  const withPreference = { ...oldData, preferredSubstitutions: { 'barbell-bench-press': 'machine-chest-press' } }
  assert.equal(storage.isAppData(withPreference), true)
  assert.equal(storage.normalizeAppData(withPreference).preferredSubstitutions['barbell-bench-press'], 'machine-chest-press')
  const changed = { ...withPreference, preferredSubstitutions: { 'barbell-bench-press': 'push-ups' } }
  assert.equal(storage.isAppData(changed), true)
  const removed = { ...changed, preferredSubstitutions: {} }
  assert.equal(storage.isAppData(removed), true)
})

test('replacement selectors keep a pain caution and alternatives explain a comparable movement', () => {
  const options = substitutions.getSubstitutionCandidates('hanging-knee-raises', 'pain')
  assert.ok(options.some((item) => item.id === 'captains-chair-knee-raises'))
  assert.ok(options.every((item) => item.pattern === 'trunk-flexion'))
  assert.ok(options.every((item) => item.reason.length > 0 && item.difficulty.length > 0))
})

for (const [workoutId, source, occupied] of [
  ['push', 'incline-smith-machine-bench-press', 'machine-chest-press'],
  ['pull', 'seated-cable-row', 'chest-supported-rows'],
  ['core', 'hanging-knee-raises', 'cable-crunches'],
  ['arnold-chest-back', 'barbell-bench-press', 'incline-dumbbell-press'],
  ['arnold-shoulders-arms', 'preacher-curls', 'cable-curls'],
]) {
  test(workoutId + ': an occupied substitution is excluded and rejected, even when preferred', () => {
    const active = storage.createActiveWorkout(workoutId)
    const index = active.exercises.findIndex((slot) => slot.exerciseId === source)
    assert.ok(index >= 0)
    assert.ok(active.exercises.some((slot) => slot.exerciseId === occupied))
    assert.ok(substitutions.validateSubstitutionForExercise(source, occupied))
    const options = substitutions.getSessionSubstitutionCandidates(active, index, 'variation', [], occupied)
    assert.ok(options.length > 0)
    assert.ok(options.every((option) => !active.exercises.some((slot) => slot.exerciseId === option.id)))
    assert.equal(substitutions.applySessionSubstitution(active, index, occupied, 'variation', []), active)
    const legal = substitutions.applySessionSubstitution(active, index, options[0].id, 'variation', [])
    assert.equal(legal.exercises[index].exerciseId, options[0].id)
    assert.equal(new Set(legal.exercises.map((e) => e.exerciseId)).size, active.exercises.length)
  })
}

test('applying a stale choice checks current occupancy, equipment and reason', () => {
  const active = storage.createActiveWorkout('arnold-chest-back')
  const option = 'machine-chest-press'
  const index = active.exercises.findIndex((e) => e.exerciseId === 'incline-dumbbell-press')
  assert.ok(substitutions.getSessionSubstitutionCandidates(active, index, 'variation').some((e) => e.id === option))
  const changed = substitutions.applySessionSubstitution(active, 0, option, 'variation', [])
  assert.notEqual(changed, active)
  assert.equal(substitutions.applySessionSubstitution(changed, index, option, 'variation', []), changed)
  assert.equal(substitutions.applySessionSubstitution(active, index, option, 'equipment-unavailable', [], ['machine']), active)
  assert.equal(substitutions.applySessionSubstitution(active, index, option, 'machine-occupied', []), active)
})

test('saved duplicate slots edit, reload and finish independently through the workout controls', async () => {
  const { WorkoutSession } = await vite.ssrLoadModule('/src/WorkoutFeatures.tsx')
  const data = storage.createInitialData()
  let active = storage.createActiveWorkout('push', 1000)
  const duplicate = active.exercises.findIndex((slot) => slot.exerciseId === 'machine-chest-press')
  const original = active.exercises[0].exerciseId
  active.template = structuredClone(active.template)
  active.template.exercises[0] = structuredClone(active.template.exercises[duplicate])
  active.exercises[0] = { ...structuredClone(active.exercises[duplicate]), substitution: { originalExerciseId: original, reason: 'variation' } }
  const untouched = structuredClone(active.exercises[duplicate])
  function reload() {
    const snapshot = JSON.parse(JSON.stringify({ ...data, currentWorkout: active }))
    assert.ok(storage.isAppData(snapshot))
    active = storage.normalizeAppData(snapshot).currentWorkout
  }
  reload()

  function nodes(element, match) {
    if (Array.isArray(element)) return element.flatMap((child) => nodes(child, match))
    if (!element?.props) return []
    return [...(match(element) ? [element] : []), ...nodes(element.props.children, match)]
  }
  function render() {
    return WorkoutSession({ workout: active.template, activeWorkout: active, history: [], preferredSubstitutions: {},
      onChange: (change) => { active = change(active) }, onWorkUnitComplete() {} })
  }
  function control(slot, match) {
    const articles = nodes(render(), (e) => e.type === 'article')
    const [element] = nodes(articles[slot], match)
    assert.ok(element)
    return element.props
  }
  const button = (slot, name) => control(slot, (e) => e.type === 'button' && e.props.className.includes(name))
  const input = (slot, field) => control(slot, (e) => e.type === 'input' && e.props.id.endsWith('-' + field))
  assert.notEqual(input(0, 'weight').id, input(duplicate, 'weight').id)
  input(0, 'weight').onChange({ currentTarget: { value: '22.5' } })
  input(0, 'reps').onChange({ currentTarget: { value: '9' } })
  button(0, 'set-complete-button').onClick()
  button(0, 'add-set-button').onClick()
  assert.equal(active.exercises[0].sets.length, untouched.sets.length + 1)
  const removes = nodes(nodes(render(), (e) => e.type === 'article')[0], (e) => e.props.className === 'set-remove-button')
  // This saved row's set ID also exists in the sibling slot.
  removes[1].props.onClick()
  button(0, 'exercise-done-button').onClick()
  reload()
  assert.deepEqual(active.exercises[duplicate], untouched)
  assert.equal(active.exercises[0].sets.length, untouched.sets.length)
  assert.equal(active.exercises[0].completed, true)
  assert.equal(active.exercises[0].sets[0].weightKg, '22.5')
  assert.equal(active.exercises[0].sets[0].reps, '9')
  assert.equal(active.exercises[0].sets[0].completed, true)
  const finishDisabled = () => nodes(render(), (e) => e.type === 'button' && e.props.children?.[0] === 'Finish workout ')[0].props.disabled
  assert.equal(finishDisabled(), true)
  for (let slot = 1; slot < active.exercises.length; slot++) button(slot, 'exercise-done-button').onClick()
  assert.equal(finishDisabled(), false)
  const saved = storage.createWorkoutRecord(active, 5000)
  assert.ok(storage.isAppData({ ...data, history: [saved] }))
  assert.equal(saved.exercises.length, active.exercises.length)
  assert.equal(saved.exercises[0].originalExerciseId, original)
  assert.equal(saved.exercises[0].sets[0].weightKg, 22.5)
  assert.equal(saved.exercises[0].sets[0].reps, 9)
  assert.equal(saved.exercises[duplicate].exerciseId, saved.exercises[0].exerciseId)
  assert.equal(saved.exercises[duplicate].sets[0].completed, false)
  assert.equal(saved.exercises[duplicate].sets[0].weightKg, null)
})
