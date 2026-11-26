import { getSkill } from './calisthenicsJourney'
import { dateKey, isoOffset, isoTemplates } from './isotefleData'
import { getScheduledWorkoutForDate } from './workouts'
import type { AppData, RecordedSet } from './workoutStorage'

export type SkillTrainingSource = Pick<AppData, 'history' | 'currentWorkout' | 'isoTeFle' | 'skillPractices' | 'skillPracticeDraft'>

function hasResult(set: RecordedSet) {
  return set.completed && [set.reps, set.leftReps, set.rightReps].some(value =>
    typeof value === 'number' && Number.isFinite(value) && value > 0)
}

// Dates are local log dates, not proof of the date or amount of physical exertion.
export function getSkillTrainingContext(data: SkillTrainingSource, now: Date) {
  const today = dateKey(now)
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: isoOffset(today, -index), gym: [] as string[], iso: [] as string[], observations: [] as string[],
  }))
  const byDate = new Map(days.map(day => [day.date, day]))
  const dayAt = (timestamp: number) => Number.isFinite(timestamp) && timestamp <= now.getTime()
    ? byDate.get(dateKey(new Date(timestamp))) : undefined
  for (const record of data.history) {
    const day = dayAt(record.completedAt)
    if (day && record.exercises.some(exercise => exercise.sets.some(hasResult))) day.gym.push(record.workoutName)
  }
  for (const record of data.isoTeFle?.history ?? []) {
    const day = dayAt(record.endedAt)
    if (day && !record.entry.skipped && record.exercises.some(exercise => !exercise.skipped &&
      exercise.rounds.some(round => round.some(part => part.done && !part.skipped &&
        typeof part.value === 'number' && Number.isFinite(part.value) && part.value > 0)))) {
      day.iso.push(`${isoTemplates[record.entry.template].name} · ${record.status === 'partial' ? 'partial record' : 'saved session'}`)
    }
  }
  for (const record of data.skillPractices ?? []) {
    const day = dayAt(record.recordedAt)
    const skill = getSkill(record.skillId)
    if (day && skill && !day.observations.includes(skill.name)) day.observations.push(skill.name)
  }
  return {
    days,
    scheduledGym: getScheduledWorkoutForDate(now)?.name ?? null,
    gymOpen: data.currentWorkout?.template.name ?? null,
    isoOpen: data.isoTeFle?.active ? isoTemplates[data.isoTeFle.active.entry.template].name : null,
    journalDraft: Boolean(data.skillPracticeDraft),
  }
}
