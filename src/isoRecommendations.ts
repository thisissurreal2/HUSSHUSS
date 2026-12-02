import { dateKey, isoDay, isoOffset, isoTemplates, scheduledEntry, canMove, sessionProgress, type Entry, type IsoData } from './isotefleData'
import { getMuscleEntry, type MuscleId } from './muscleMap'
import { getReadinessCategory, isReadinessCheckIn } from './readiness'
import { getScheduledWorkoutForDate } from './workouts'
import type { AppData, RecordedSet } from './workoutStorage'

function loggedSet(set: RecordedSet) {
  return set.completed && [set.reps, set.leftReps, set.rightReps].some(value => typeof value === 'number' && value > 0)
}

export function isoEntriesOn(day: string, iso: IsoData): Entry[] {
  const standard = scheduledEntry(day, iso.changes)
  return [...(standard?.date === day ? [standard] : []), ...iso.changes.filter(entry => entry.date === day && entry.original !== day)]
}

function available(entry: Entry, iso: IsoData) {
  return !entry.skipped && iso.active?.id !== entry.id && !iso.history.some(record => record.id === entry.id)
}

export function editableIsoEntry(entry: Entry, iso: IsoData) {
  return available(entry, iso) && isoEntriesOn(entry.date, iso)
    .some(current => current.id === entry.id && !current.skipped)
}

export function canRescheduleIso(entry: Entry, date: string, today: string, iso: IsoData) {
  if (!editableIsoEntry(entry, iso) || date === entry.date || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(isoDay(date).getTime()) || dateKey(isoDay(date)) !== date) return false
  const nearby = [-1, 0, 1].flatMap(offset => isoEntriesOn(isoOffset(date, offset), iso))
  return canMove(entry, date, today, [...nearby, ...iso.history.map(record => record.entry),
    ...(iso.active ? [iso.active.entry] : [])])
}

const upper: MuscleId[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps']
const lower: MuscleId[] = ['quadriceps', 'hamstrings', 'glutes', 'calves']
const conditioningAreas: Record<string, MuscleId[]> = {
  upper: [...upper, 'calves'],
  lower: [...lower, 'core'],
  posterior: ['hamstrings', 'glutes', 'calves', 'back', 'shoulders', 'core'],
}

function hasOverlap(exerciseIds: string[], entry: Entry) {
  const areas = conditioningAreas[entry.template]
  return Boolean(areas && exerciseIds.some(id => {
    const mapped = getMuscleEntry(id)
    return mapped && !mapped.excluded && areas.some(area => (mapped.weights[area] ?? 0) >= .5)
  }))
}

type RecommendationKind = 'stop' | 'rest' | 'gentle' | 'resume' | 'review' | 'planned'
type RecommendationSource = Pick<AppData, 'history' | 'currentWorkout' | 'readiness' | 'recoverySelected' |
  'recoverySessions' | 'skillPractices' | 'jinGuSessions'>

export function getIsoRecommendation(data: RecommendationSource, iso: IsoData, now: Date, symptoms = false) {
  const today = dateKey(now)
  const yesterday = isoOffset(today, -1)
  const recent = (time: number) => time <= now.getTime() && time >= new Date(yesterday + 'T00:00:00').getTime()
  const planned = isoEntriesOn(today, iso).filter(entry => available(entry, iso))
  const next = planned[0]
  const target = iso.active?.entry ?? next
  const gym = data.history.filter(record => recent(record.completedAt) &&
    record.exercises.some(exercise => exercise.sets.some(loggedSet)))
  const saved = iso.history.filter(record => recent(record.endedAt) && !record.entry.skipped && sessionProgress(record).done > 0)
  const journal = (data.skillPractices ?? []).filter(record => recent(record.recordedAt))
  const checkIn = data.readiness?.find(record => record.date === today && isReadinessCheckIn(record))
  const recovery = (data.recoverySessions ?? []).some(record => record.date === today && record.createdAt <= now.getTime())
  const symptomReport = symptoms || journal.some(record => record.quality === 'Stopped due to discomfort') ||
    (data.jinGuSessions ?? []).some(record => recent(record.completedAt) && record.discomfortReported) ||
    data.history.some(record => recent(record.completedAt) && record.exercises.some(exercise =>
      exercise.substitutionReason === 'pain' || exercise.substitutionReason === 'uncomfortable')) ||
    Boolean(data.currentWorkout?.exercises.some(exercise => ['pain', 'uncomfortable'].includes(exercise.substitution?.reason ?? '')))
  const overlap = target && gym.some(record => hasOverlap(record.exercises.filter(exercise => exercise.sets.some(loggedSet))
    .map(exercise => exercise.exerciseId), target))
  const sameDayIso = saved.find(record => dateKey(new Date(record.endedAt)) === today)
  const activityToday = gym.some(record => dateKey(new Date(record.completedAt)) === today) ||
    journal.some(record => dateKey(new Date(record.recordedAt)) === today)
  const plans = [today, isoOffset(today, 1)].flatMap(date => {
    const workout = getScheduledWorkoutForDate(isoDay(date))
    if (!workout || !target || !hasOverlap(workout.exercises.map(exercise => exercise.id), target)) return []
    if (data.history.some(record => record.workoutId === workout.id && dateKey(new Date(record.completedAt)) === date &&
      record.completedAt <= now.getTime() && record.exercises.some(exercise => exercise.sets.some(loggedSet)))) return []
    if (data.recoverySelected && date === today) return []
    return [`${workout.name} · planned ${date === today ? 'today' : 'tomorrow'}`]
  })
  const evidence = [
    ...new Set(gym.map(record => `${record.workoutName} · logged gym sets (${dateKey(new Date(record.completedAt))})`)),
    ...new Set(saved.map(record => `${isoTemplates[record.entry.template].name} · ${record.status} (${dateKey(new Date(record.endedAt))})`)),
    ...(journal.length ? ['Calisthenics observations were logged. They may describe work already counted above.'] : []),
    ...(data.currentWorkout ? [`${data.currentWorkout.template.name} · open gym workout`] : []),
    ...(recovery || data.recoverySelected ? ['Recovery is recorded or selected today.'] : []),
    ...(checkIn ? ['Today’s readiness check-in is saved.'] : []),
    ...(symptomReport ? ['Pain, a limitation or discomfort was reported.'] : []),
  ]
  const category = checkIn ? getReadinessCategory(checkIn.score) : null
  function result(kind: RecommendationKind, title: string, reason: string) {
    const alternatives = kind === 'gentle' || kind === 'review'
      ? Array.from({ length: 7 }, (_, i) => isoEntriesOn(isoOffset(today, i), iso)).flat()
        .filter(entry => available(entry, iso) && entry.id !== next?.id && isoTemplates[entry.template].kind === 'Mobility' &&
          (entry.date === today || canRescheduleIso(entry, today, today, iso)))
        .slice(0, 2)
      : []
    return { kind, title, reason, planned, evidence, plans, alternatives, entry: next, symptomReport,
      uncertainty: !checkIn ? 'No complete check-in today. Missing records do not tell us how recovered you are.'
        : 'A check-in and activity log cannot assess injury or recovery.' }
  }

  if (symptomReport) return result('stop', 'Rest for now', 'Skip anything that hurts. If pain persists or you suspect an injury, speak with a trusted adult or healthcare professional.')
  if (data.recoverySelected || recovery || category === 'recovery') {
    return result('rest', 'Keep today for recovery', 'Your recovery choice or check-in supports taking a break from optional training.')
  }
  if (data.currentWorkout) return result('rest', 'Keep the open workout separate', 'There is already a gym workout in progress. Leave IsoTeFle for another time.')
  if (sameDayIso) return result('rest', 'No extra session needed', 'You already saved IsoTeFle work today, including work in a partial session.')
  if (overlap || (gym.length > 0 && saved.length > 0) || category === 'caution' ||
    (target && isoTemplates[target.template].kind === 'Conditioning' && (activityToday ||
      saved.some(record => isoTemplates[record.entry.template].kind === 'Conditioning') || plans.length))) {
    return target
      ? result('gentle', isoTemplates[target.template].kind === 'Conditioning' ? 'Defer conditioning or rest' : 'Keep practice optional',
        overlap ? 'Recent logged gym sets overlap this session’s focus. Rest or review a gentler option.' :
        'Recent records, your check-in or a nearby plan give a reason to leave extra work optional.')
      : result('rest', 'Taking a break is an option', 'Your recent records or check-in give a reason to keep optional training light.')
  }
  if (iso.active) return result('resume', 'Review your saved session', 'You have unfinished work. Resume only if it still feels appropriate, or leave it saved.')
  if (!next) return result('rest', 'No session needed today', 'The weekly plan is a reference. Unlogged days do not need a make-up session.')
  if (!checkIn || evidence.length === 1) return result('review', 'Rest or review today’s options', 'There is not enough recorded information to suggest extra training.')
  return result('planned', 'Review the planned session', 'Your saved check-in and recent logs do not show a specific conflict. Rest remains an option.')
}
