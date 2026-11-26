import { isSkillReviews, type SkillReview, appendSkillPractice, isSkillBaselines, isSkillPractices, isSkillPracticeDraft, type SkillBaseline, type SkillPractice, type SkillPracticeDraft } from './calisthenicsJourney'
import { getWorkout, workouts, type Exercise, type Workout, type WorkoutId } from './workouts'
import { readPrimarySnapshot, writePrimarySnapshot, type SnapshotRead } from './localDatabase'
import { isExtraSessionRecord, isExtrasDraft, completeExtraSession, type ExtrasDraft, type ExtraSessionRecord } from './extras'
import { isReadinessCheckIn, type ReadinessCheckIn } from './readiness'
import { isRecoverySession, type RecoverySession } from './readinessTraining'
import { validateSubstitutionForExercise } from './exerciseSubstitutions'
import { isActiveJinGuSession, isJinGuSession, type ActiveJinGuSession, type JinGuSession } from './jinGuData'
import { initialIso, isIsoData, type IsoData } from './isotefleData'

export const STORAGE_KEY = 'husshuss.data'
export const DATA_VERSION = 2
const LEGACY_ROTATION_LENGTH = 3

export type SetEntry = {
  id: string
  weightKg: string
  reps: string
  completed: boolean
  leftReps?: string
  rightReps?: string
}

export type ActiveExercise = {
  exerciseId: string
  completed: boolean
  sets: SetEntry[]
  substitution?: { originalExerciseId: string; reason: string }
}

export type ActiveWorkout = {
  id: string
  workoutId: WorkoutId
  startedAt: number
  template: Workout
  exercises: ActiveExercise[]
  warmupCompletedIds: string[]
  cooldownCompletedIds: string[]
  readinessAdjusted?: boolean
}

export type RecordedSet = {
  id: string
  weightKg: number | null
  reps: number | null
  completed: boolean
  leftReps?: number | null
  rightReps?: number | null
}

export type RecordedExercise = {
  exerciseId: string
  name: string
  instructions: string
  targetSets: number
  targetReps: string
  completed: boolean
  sets: RecordedSet[]
  originalExerciseId?: string
  substitutionReason?: string
}

export type WorkoutRecord = {
  id: string
  workoutId: WorkoutId
  workoutName: string
  startedAt: number
  completedAt: number
  durationSeconds: number
  exercises: RecordedExercise[]
  readinessAdjusted?: boolean
}

export type AppData = {
  version: typeof DATA_VERSION
  rotationIndex: number
  currentWorkout: ActiveWorkout | null
  history: WorkoutRecord[]
  restDurationSeconds: number
  timerRemainingSeconds: number
  timerDeadline: number | null
  timerRunning: boolean
  recoverySelected: boolean
  extrasDraft?: ExtrasDraft | null
  extrasSessions?: ExtraSessionRecord[]
  extrasFavourites?: string[]
  timerAutoStart?: boolean
  timerCountdownWarnings?: boolean
  timerVibration?: boolean
  readiness?: ReadinessCheckIn[]
  recoverySessions?: RecoverySession[]
  preferredSubstitutions?: Record<string, string>
  jinGuSessions?: JinGuSession[]
  activeJinGuSession?: ActiveJinGuSession | null
  jinGuHorseStanceTargetSeconds?: number
  jinGuHorseStanceTargetChangedAt?: number | null
  isoTeFle?: IsoData
  skillBaselines?: SkillBaseline[]
  skillPractices?: SkillPractice[]
  skillPracticeDraft?: SkillPracticeDraft | null
  skillReviews?: SkillReview[]
}

export const restPresets = [30, 60, 90, 120, 180] as const
export const MIN_REST_SECONDS = 15
export const MAX_REST_SECONDS = 600

export function createInitialData(): AppData {
  return {
    version: DATA_VERSION,
    rotationIndex: 0,
    currentWorkout: null,
    history: [],
    restDurationSeconds: 90,
    timerRemainingSeconds: 90,
    timerDeadline: null,
    timerRunning: false,
    recoverySelected: false,
    extrasSessions: [],
    extrasFavourites: [],
    readiness: [],
    recoverySessions: [],
    preferredSubstitutions: {},
    jinGuSessions: [],
    activeJinGuSession: null,
    jinGuHorseStanceTargetSeconds: 20,
    jinGuHorseStanceTargetChangedAt: null,
    isoTeFle: initialIso(),
    skillBaselines: [],
    skillPractices: [],
    skillPracticeDraft: null,
    skillReviews: [],
    timerAutoStart: true,
    timerCountdownWarnings: true,
    timerVibration: false,
  }
}

export function createId(): string {
  return globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function previousSets(history: WorkoutRecord[], exerciseId: string): RecordedSet[] {
  let latestAt = -1
  let latest: RecordedSet[] = []
  for (const record of history) {
    const exercise = record.exercises.find((item) => item.exerciseId === exerciseId)
    if (!exercise || record.completedAt <= latestAt) continue
    const done = exercise.sets.filter((set) => set.completed && set.reps !== null)
    if (done.length === 0) continue
    latestAt = record.completedAt
    latest = done
  }
  return latest
}

export function createActiveWorkout(
  workoutId: WorkoutId,
  startedAt = Date.now(),
  history: WorkoutRecord[] = [],
  workoutOverride?: Workout,
  readinessAdjusted = false,
): ActiveWorkout {
  const workout = workoutOverride ?? getWorkout(workoutId)
  return {
    id: createId(),
    workoutId,
    startedAt,
    template: workout,
    exercises: workout.exercises.map((exercise) => {
      const previous = previousSets(history, exercise.id)
      return {
        exerciseId: exercise.id,
        completed: false,
        sets: Array.from({ length: exercise.targetSets }, (_, index) => {
          const last = previous[Math.min(index, previous.length - 1)]
          return {
            id: createId(),
            weightKg: last?.weightKg === null || last === undefined ? '' : String(last.weightKg),
            reps: last ? String(last.reps) : '',
            completed: false,
            ...(last?.leftReps !== undefined ? { leftReps: last.leftReps === null ? '' : String(last.leftReps) } : {}),
            ...(last?.rightReps !== undefined ? { rightReps: last.rightReps === null ? '' : String(last.rightReps) } : {}),
          }
        }),
      }
    }),
    warmupCompletedIds: [],
    cooldownCompletedIds: [],
    ...(readinessAdjusted ? { readinessAdjusted: true } : {}),
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isWorkoutId(value: unknown): value is WorkoutId {
  return workouts.some((workout) => workout.id === value)
}

function isSetEntry(value: unknown): value is SetEntry {
  return isObject(value)
    && typeof value.id === 'string'
    && value.id.length > 0
    && value.id.length <= 128
    && typeof value.weightKg === 'string'
    && (value.weightKg === '' || (/^\d+(\.\d{0,2})?$/.test(value.weightKg) && Number.isFinite(Number(value.weightKg)) && Number(value.weightKg) <= 1000))
    && typeof value.reps === 'string'
    && (value.reps === '' || (/^\d+$/.test(value.reps) && Number(value.reps) > 0 && Number(value.reps) <= 500))
    && typeof value.completed === 'boolean'
    && (value.leftReps === undefined || typeof value.leftReps === 'string' && (value.leftReps === '' || /^\d+$/.test(value.leftReps) && Number(value.leftReps) > 0 && Number(value.leftReps) <= 500))
    && (value.rightReps === undefined || typeof value.rightReps === 'string' && (value.rightReps === '' || /^\d+$/.test(value.rightReps) && Number(value.rightReps) > 0 && Number(value.rightReps) <= 500))
}

function isExercise(value: unknown): value is Exercise {
  return isObject(value)
    && typeof value.id === 'string'
    && value.id.length > 0
    && typeof value.name === 'string'
    && typeof value.focus === 'string'
    && typeof value.instructions === 'string'
    && Number.isInteger(value.targetSets)
    && (value.targetSets as number) > 0
    && (value.targetSets as number) <= 20
    && typeof value.targetReps === 'string'
    && (value.isLowerBody === undefined || typeof value.isLowerBody === 'boolean')
}

function isWorkoutTemplate(value: unknown): value is Workout {
  return isObject(value)
    && isWorkoutId(value.id)
    && typeof value.name === 'string'
    && typeof value.focus === 'string'
    && typeof value.description === 'string'
    && typeof value.duration === 'string'
    && Array.isArray(value.warmup)
    && value.warmup.every((item) => isObject(item)
      && typeof item.id === 'string'
      && typeof item.name === 'string'
      && typeof item.instructions === 'string')
    && Array.isArray(value.cooldown)
    && value.cooldown.every((item) => isObject(item)
      && typeof item.id === 'string'
      && typeof item.name === 'string'
      && typeof item.instructions === 'string')
    && Array.isArray(value.exercises)
    && value.exercises.length > 0
    && value.exercises.length <= 20
    && value.exercises.every(isExercise)
}

function isActiveWorkout(value: unknown): value is ActiveWorkout {
  if (!isObject(value) || typeof value.id !== 'string' || !isWorkoutId(value.workoutId)
    || !isTimestamp(value.startedAt) || !isWorkoutTemplate(value.template)
    || value.template.id !== value.workoutId || !Array.isArray(value.exercises)
    || !Array.isArray(value.warmupCompletedIds) || !Array.isArray(value.cooldownCompletedIds)
    || (value.readinessAdjusted !== undefined && typeof value.readinessAdjusted !== 'boolean')) {
    return false
  }
  const template = value.template
  const warmupIds = template.warmup.map((item) => item.id)
  const cooldownIds = template.cooldown.map((item) => item.id)
  return value.exercises.length === template.exercises.length
    && value.exercises.every((exercise, index) => isObject(exercise)
      && exercise.exerciseId === template.exercises[index].id
      && typeof exercise.completed === 'boolean'
      && (exercise.substitution === undefined || isObject(exercise.substitution)
        && typeof exercise.substitution.originalExerciseId === 'string'
        && typeof exercise.substitution.reason === 'string')
      && Array.isArray(exercise.sets)
      && exercise.sets.length > 0
      && exercise.sets.length <= 20
      && exercise.sets.every(isSetEntry))
    && value.warmupCompletedIds.every((id) => typeof id === 'string' && warmupIds.includes(id))
    && value.cooldownCompletedIds.every((id) => typeof id === 'string' && cooldownIds.includes(id))
    && new Set(value.warmupCompletedIds).size === value.warmupCompletedIds.length
    && new Set(value.cooldownCompletedIds).size === value.cooldownCompletedIds.length
}

type LegacyActiveWorkout = {
  id: string
  workoutId: WorkoutId
  startedAt: number
  exercises: ActiveExercise[]
}

type LegacyAppData = Omit<AppData, 'version' | 'currentWorkout'> & {
  version: 1
  currentWorkout: LegacyActiveWorkout | null
}

const legacyExerciseIds: Partial<Record<WorkoutId, string[]>> = {
  push: ['dumbbell-bench-press', 'seated-shoulder-press', 'cable-fly', 'goblet-squat'],
  pull: ['lat-pulldown', 'chest-supported-row', 'face-pull', 'romanian-deadlift'],
  core: ['dead-bug', 'pallof-press', 'front-plank', 'seated-calf-raise'],
}

const legacyExerciseNames: Record<string, { name: string; focus: string; lowerBody?: boolean }> = {
  'dumbbell-bench-press': { name: 'Dumbbell Bench Press', focus: 'Chest' },
  'seated-shoulder-press': { name: 'Seated Shoulder Press', focus: 'Shoulders' },
  'cable-fly': { name: 'Cable Fly', focus: 'Chest' },
  'goblet-squat': { name: 'Goblet Squat', focus: 'Lower body', lowerBody: true },
  'lat-pulldown': { name: 'Lat Pulldown', focus: 'Back' },
  'chest-supported-row': { name: 'Chest-Supported Row', focus: 'Back' },
  'face-pull': { name: 'Face Pull', focus: 'Rear shoulders' },
  'romanian-deadlift': { name: 'Romanian Deadlift', focus: 'Lower body', lowerBody: true },
  'dead-bug': { name: 'Dead Bug', focus: 'Core' },
  'pallof-press': { name: 'Pallof Press', focus: 'Core' },
  'front-plank': { name: 'Front Plank', focus: 'Core' },
  'seated-calf-raise': { name: 'Seated Calf Raise', focus: 'Lower body', lowerBody: true },
}

function isLegacyActiveWorkout(value: unknown): value is LegacyActiveWorkout {
  if (!isObject(value) || typeof value.id !== 'string' || value.id.length === 0
    || !isWorkoutId(value.workoutId) || !isTimestamp(value.startedAt)
    || !Array.isArray(value.exercises)) {
    return false
  }
  const ids = legacyExerciseIds[value.workoutId]
  if (!ids) return false
  return value.exercises.length === ids.length
    && value.exercises.every((exercise, index) => isObject(exercise)
      && exercise.exerciseId === ids[index]
      && typeof exercise.completed === 'boolean'
      && Array.isArray(exercise.sets)
      && exercise.sets.length > 0
      && exercise.sets.length <= 20
      && exercise.sets.every(isSetEntry))
}

function isRecordedSet(value: unknown): value is RecordedSet {
  return isObject(value)
    && typeof value.id === 'string'
    && value.id.length > 0
    && value.id.length <= 128
    && (value.weightKg === null || (typeof value.weightKg === 'number' && Number.isFinite(value.weightKg) && value.weightKg >= 0 && value.weightKg <= 1000))
    && (value.reps === null || (typeof value.reps === 'number' && Number.isInteger(value.reps) && value.reps > 0 && value.reps <= 500))
    && typeof value.completed === 'boolean'
    && (value.leftReps === undefined || value.leftReps === null || Number.isInteger(value.leftReps) && (value.leftReps as number) > 0 && (value.leftReps as number) <= 500)
    && (value.rightReps === undefined || value.rightReps === null || Number.isInteger(value.rightReps) && (value.rightReps as number) > 0 && (value.rightReps as number) <= 500)
}

function isWorkoutRecord(value: unknown): value is WorkoutRecord {
  if (!isObject(value) || typeof value.id !== 'string' || !isWorkoutId(value.workoutId)
    || typeof value.workoutName !== 'string' || !isTimestamp(value.startedAt)
    || !isTimestamp(value.completedAt) || !Number.isFinite(value.durationSeconds)
    || value.id.length === 0 || value.id.length > 128
    || (value.durationSeconds as number) < 0
    || value.completedAt < value.startedAt
    || (value.readinessAdjusted !== undefined && typeof value.readinessAdjusted !== 'boolean')
    || !Array.isArray(value.exercises) || value.exercises.length === 0 || value.exercises.length > 20) {
    return false
  }
  return value.exercises.every((exercise) => isObject(exercise)
    && typeof exercise.exerciseId === 'string'
    && exercise.exerciseId.length > 0
    && typeof exercise.name === 'string'
    && typeof exercise.instructions === 'string'
    && Number.isInteger(exercise.targetSets)
    && (exercise.targetSets as number) > 0
    && (exercise.targetSets as number) <= 20
    && typeof exercise.targetReps === 'string'
    && exercise.completed === true
    && (exercise.originalExerciseId === undefined || typeof exercise.originalExerciseId === 'string')
    && (exercise.substitutionReason === undefined || typeof exercise.substitutionReason === 'string')
    && Array.isArray(exercise.sets)
    && exercise.sets.length > 0
    && exercise.sets.length <= 20
    && exercise.sets.every(isRecordedSet))
}

export function isAppData(value: unknown): value is AppData {
  if (!isObject(value) || value.version !== DATA_VERSION
    || !Number.isInteger(value.rotationIndex)
    || (value.rotationIndex as number) < 0 || (value.rotationIndex as number) >= LEGACY_ROTATION_LENGTH
    || !(value.currentWorkout === null || isActiveWorkout(value.currentWorkout))
    || !Array.isArray(value.history) || !value.history.every(isWorkoutRecord)
    || !Number.isInteger(value.restDurationSeconds) || (value.restDurationSeconds as number) < MIN_REST_SECONDS || (value.restDurationSeconds as number) > MAX_REST_SECONDS
    || !Number.isInteger(value.timerRemainingSeconds)
    || (value.timerRemainingSeconds as number) < 0 || (value.timerRemainingSeconds as number) > MAX_REST_SECONDS
    || !(value.timerDeadline === null || isTimestamp(value.timerDeadline))
    || typeof value.timerRunning !== 'boolean'
    || typeof value.recoverySelected !== 'boolean'
     || (value.timerAutoStart !== undefined && typeof value.timerAutoStart !== 'boolean')
     || (value.timerCountdownWarnings !== undefined && typeof value.timerCountdownWarnings !== 'boolean')
     || (value.timerVibration !== undefined && typeof value.timerVibration !== 'boolean')
    || (value.extrasDraft !== undefined && value.extrasDraft !== null && !isExtrasDraft(value.extrasDraft))
    || (value.extrasSessions !== undefined && (!Array.isArray(value.extrasSessions) || !value.extrasSessions.every(isExtraSessionRecord)))
    || (value.extrasFavourites !== undefined && (!Array.isArray(value.extrasFavourites) || !value.extrasFavourites.every((id) => typeof id === 'string' && Boolean(id))))
    || (value.readiness !== undefined && (!Array.isArray(value.readiness) || !value.readiness.every(isReadinessCheckIn)))
    || (value.recoverySessions !== undefined && (!Array.isArray(value.recoverySessions) || !value.recoverySessions.every(isRecoverySession)))
    || (value.preferredSubstitutions !== undefined && (!isObject(value.preferredSubstitutions)
      || !Object.entries(value.preferredSubstitutions).every(([key, candidate]) => typeof candidate === 'string' && validateSubstitutionForExercise(key, candidate))))) {
    return false
  }
  if ((value.jinGuSessions !== undefined && (!Array.isArray(value.jinGuSessions) || !value.jinGuSessions.every(isJinGuSession)))
    || (value.activeJinGuSession !== undefined && !(value.activeJinGuSession === null || isActiveJinGuSession(value.activeJinGuSession)))
    || (value.jinGuHorseStanceTargetSeconds !== undefined && ![20, 25, 30, 35].includes(value.jinGuHorseStanceTargetSeconds as number))
    || (value.jinGuHorseStanceTargetChangedAt !== undefined && !(value.jinGuHorseStanceTargetChangedAt === null || isTimestamp(value.jinGuHorseStanceTargetChangedAt)))) return false
  if (value.isoTeFle !== undefined && !isIsoData(value.isoTeFle)) return false
  if (value.skillReviews !== undefined && !isSkillReviews(value.skillReviews)) return false
  if (value.skillBaselines !== undefined && !isSkillBaselines(value.skillBaselines)) return false
  if (value.skillPractices !== undefined && !isSkillPractices(value.skillPractices)) return false
  if (value.skillPracticeDraft != null && (!isSkillPracticeDraft(value.skillPracticeDraft) || ((value.skillPractices as SkillPractice[] | undefined) ?? []).some(record => record.id === (value.skillPracticeDraft as SkillPracticeDraft).id))) return false
  const ids = value.history.map((record) => (record as WorkoutRecord).id)
  const activeWorkout = value.currentWorkout as ActiveWorkout | null
  const extras = (value.extrasSessions as ExtraSessionRecord[] | undefined) ?? []
  const favourites = (value.extrasFavourites as string[] | undefined) ?? []
  const readiness = (value.readiness as ReadinessCheckIn[] | undefined) ?? []
  const recoverySessions = (value.recoverySessions as RecoverySession[] | undefined) ?? []
  const preferredSubstitutions = (value.preferredSubstitutions as Record<string, string> | undefined) ?? {}
  const jinGuSessions = (value.jinGuSessions as JinGuSession[] | undefined) ?? []
  const activeJinGuSession = (value.activeJinGuSession as ActiveJinGuSession | null | undefined) ?? null
  return new Set(ids).size === ids.length
    && !(value.extrasDraft && extras.some(session => session.id === (value.extrasDraft as ExtrasDraft).session.id))
    && new Set(extras.map((session) => session.id)).size === extras.length
    && new Set(favourites).size === favourites.length
    && readiness.every(isReadinessCheckIn)
    && new Set(readiness.map((entry) => entry.date)).size === readiness.length
    && new Set(recoverySessions.map((entry) => entry.id)).size === recoverySessions.length
    && isObject(preferredSubstitutions)
    && new Set(jinGuSessions.map((session) => session.id)).size === jinGuSessions.length
    && (!activeJinGuSession || !jinGuSessions.some((session) => session.id === activeJinGuSession.id))
    // The active session owns a full template snapshot. The legacy rotationIndex
    // remains preserved for older backups, but weekday scheduling selects the
    // new session independently of that historical cursor.
    && (!activeWorkout || !ids.includes(activeWorkout.id))
    && ((value.timerRunning as boolean) === (value.timerDeadline !== null))
}

function isLegacyAppData(value: unknown): value is LegacyAppData {
  if (!isObject(value) || value.version !== 1
    || !Number.isInteger(value.rotationIndex)
    || (value.rotationIndex as number) < 0 || (value.rotationIndex as number) >= LEGACY_ROTATION_LENGTH
    || !(value.currentWorkout === null || isLegacyActiveWorkout(value.currentWorkout))
    || !Array.isArray(value.history) || !value.history.every(isWorkoutRecord)
    || !Number.isInteger(value.restDurationSeconds) || (value.restDurationSeconds as number) < MIN_REST_SECONDS || (value.restDurationSeconds as number) > MAX_REST_SECONDS
    || !Number.isInteger(value.timerRemainingSeconds)
    || (value.timerRemainingSeconds as number) < 0 || (value.timerRemainingSeconds as number) > MAX_REST_SECONDS
    || !(value.timerDeadline === null || isTimestamp(value.timerDeadline))
    || typeof value.timerRunning !== 'boolean'
    || typeof value.recoverySelected !== 'boolean'
     || (value.timerAutoStart !== undefined && typeof value.timerAutoStart !== 'boolean')
     || (value.timerCountdownWarnings !== undefined && typeof value.timerCountdownWarnings !== 'boolean')
     || (value.timerVibration !== undefined && typeof value.timerVibration !== 'boolean')
    || (value.extrasDraft !== undefined && value.extrasDraft !== null && !isExtrasDraft(value.extrasDraft))
    || (value.extrasSessions !== undefined && (!Array.isArray(value.extrasSessions) || !value.extrasSessions.every(isExtraSessionRecord)))
    || (value.extrasFavourites !== undefined && (!Array.isArray(value.extrasFavourites) || !value.extrasFavourites.every((id) => typeof id === 'string' && Boolean(id))))
    || (value.readiness !== undefined && (!Array.isArray(value.readiness) || !value.readiness.every(isReadinessCheckIn)))
    || (value.recoverySessions !== undefined && (!Array.isArray(value.recoverySessions) || !value.recoverySessions.every(isRecoverySession)))) {
    return false
  }
  const ids = value.history.map((record) => (record as WorkoutRecord).id)
  const currentWorkout = value.currentWorkout as LegacyActiveWorkout | null
  return new Set(ids).size === ids.length
    && (!currentWorkout || currentWorkout.workoutId === workouts[value.rotationIndex as number].id)
    && (!currentWorkout || !ids.includes(currentWorkout.id))
    && ((value.timerRunning as boolean) === (value.timerDeadline !== null))
}

function migrateLegacyData(legacy: LegacyAppData): AppData {
  const active = legacy.currentWorkout
  const migratedWorkout: ActiveWorkout | null = active
    ? {
        ...active,
        template: {
          id: active.workoutId,
          name: active.workoutId === 'core' ? 'Core' : active.workoutId[0].toUpperCase() + active.workoutId.slice(1),
          focus: 'Previous routine · preserved session',
          description: 'This in-progress session was preserved from an earlier version.',
          duration: 'Previous session',
          warmup: [],
          cooldown: [],
          exercises: active.exercises.map((state) => {
            const details = legacyExerciseNames[state.exerciseId]
            return {
              id: state.exerciseId,
              name: details?.name ?? 'Previous exercise',
              focus: details?.focus ?? 'Previous routine',
              instructions: 'Preserved from your earlier session. Continue at a comfortable pace.',
              targetSets: state.sets.length,
              targetReps: 'As logged',
              ...(details?.lowerBody ? { isLowerBody: true } : {}),
            }
          }),
        },
        warmupCompletedIds: [],
        cooldownCompletedIds: [],
      }
    : null
  return {
    ...legacy,
    version: DATA_VERSION,
    currentWorkout: migratedWorkout,
    extrasSessions: legacy.extrasSessions ?? [],
    extrasFavourites: legacy.extrasFavourites ?? [],
    timerAutoStart: legacy.timerAutoStart ?? true,
    timerCountdownWarnings: legacy.timerCountdownWarnings ?? true,
    timerVibration: legacy.timerVibration ?? false,
    readiness: legacy.readiness ?? [],
    recoverySessions: legacy.recoverySessions ?? [],
    preferredSubstitutions: legacy.preferredSubstitutions ?? {},
    jinGuSessions: legacy.jinGuSessions ?? [],
    activeJinGuSession: legacy.activeJinGuSession ?? null,
    jinGuHorseStanceTargetSeconds: legacy.jinGuHorseStanceTargetSeconds ?? 20,
    jinGuHorseStanceTargetChangedAt: legacy.jinGuHorseStanceTargetChangedAt ?? null,

  }
}

export function discardOldIsoTeFle(data: AppData): AppData {
  if (!['isoTeFleSessions', 'activeIsoTeFleSession', 'isoTeFleSchedule'].some(key => Object.hasOwn(data, key))) return data
  const updated = { ...data } as AppData & { isoTeFleSessions?: unknown; activeIsoTeFleSession?: unknown; isoTeFleSchedule?: unknown }
  delete updated.isoTeFleSessions
  delete updated.activeIsoTeFleSession
  delete updated.isoTeFleSchedule
  return updated
}

export function normalizeAppData(value: unknown): AppData | null {
  if (isAppData(value)) return { ...discardOldIsoTeFle(value), extrasSessions: value.extrasSessions ?? [], extrasFavourites: value.extrasFavourites ?? [], timerAutoStart: value.timerAutoStart ?? true, timerCountdownWarnings: value.timerCountdownWarnings ?? true, timerVibration: value.timerVibration ?? false, readiness: value.readiness ?? [], recoverySessions: value.recoverySessions ?? [], preferredSubstitutions: value.preferredSubstitutions ?? {}, jinGuSessions: value.jinGuSessions ?? [], activeJinGuSession: value.activeJinGuSession ?? null, jinGuHorseStanceTargetSeconds: value.jinGuHorseStanceTargetSeconds ?? 20, jinGuHorseStanceTargetChangedAt: value.jinGuHorseStanceTargetChangedAt ?? null, isoTeFle: value.isoTeFle ?? initialIso(), skillBaselines: value.skillBaselines ?? [], skillPractices: value.skillPractices ?? [], skillPracticeDraft: value.skillPracticeDraft ?? null, skillReviews: value.skillReviews ?? [] }
  return isLegacyAppData(value) ? normalizeAppData(migrateLegacyData(value)) : null
}

export async function readAppData(): Promise<SnapshotRead<AppData>> {
  const result = await readPrimarySnapshot('workouts', STORAGE_KEY, isAppData, normalizeAppData, createInitialData(), discardOldIsoTeFle)
  return { ...result, data: normalizeAppData(result.data) ?? result.data }
}

export function writeAppData(data: AppData, expected: number): Promise<number> {
  return writePrimarySnapshot('workouts', discardOldIsoTeFle(data), isAppData, expected)
}

function parseWeight(value: string): number | null {
  if (value.trim() === '') return null
  const weight = Number(value)
  return Number.isFinite(weight) && weight >= 0 ? weight : null
}

function parseReps(value: string): number | null {
  if (!/^\d+$/.test(value)) return null
  const reps = Number(value)
  return Number.isInteger(reps) && reps > 0 ? reps : null
}

export function createWorkoutRecord(active: ActiveWorkout, completedAt = Date.now()): WorkoutRecord {
  const workout = active.template
  return {
    id: active.id,
    workoutId: active.workoutId,
    workoutName: workout.name,
    startedAt: active.startedAt,
    completedAt,
    durationSeconds: Math.max(0, Math.floor((completedAt - active.startedAt) / 1000)),
    readinessAdjusted: active.readinessAdjusted ?? false,
    exercises: workout.exercises.map((exercise, index) => {
      const state = active.exercises[index]
      return {
        exerciseId: exercise.id,
        name: exercise.name,
        instructions: exercise.instructions,
        targetSets: exercise.targetSets,
        targetReps: exercise.targetReps,
        completed: state.completed,
        ...(state.substitution ? {
          originalExerciseId: state.substitution.originalExerciseId,
          substitutionReason: state.substitution.reason,
        } : {}),
        sets: state.sets.map((set) => ({
          id: set.id,
          weightKg: parseWeight(set.weightKg),
          reps: parseReps(set.reps),
          completed: set.completed,
          ...(set.leftReps !== undefined ? { leftReps: parseReps(set.leftReps) } : {}),
          ...(set.rightReps !== undefined ? { rightReps: parseReps(set.rightReps) } : {}),
        })),
      }
    }),
  }
}

/** Complete and remove the draft in the same snapshot transaction. Repeated finishes are no-ops. */
export function finishExtrasDraft(data: AppData, id: string, now = Date.now()): AppData {
  if ((data.extrasSessions ?? []).some(record => record.id === id)) return data
  if (!data.extrasDraft || data.extrasDraft.session.id !== id) throw new Error('This Extras draft is no longer available. Reload to see the latest saved session.')
  const record = completeExtraSession(data.extrasDraft.session, now)
  if (record.status !== 'completed') throw new Error('No completed work to save. You can discard this session instead.')
  return { ...data, extrasDraft: null, extrasSessions: [...(data.extrasSessions ?? []), record] }
}

function checkSkillDraft(data: AppData, expected: SkillPracticeDraft | null) {
  const actual = data.skillPracticeDraft ?? null
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('The saved practice draft changed. Reopen the journal before retrying.')
}
export function changeSkillPracticeDraft(data: AppData, expected: SkillPracticeDraft | null, next: SkillPracticeDraft | null): AppData {
  checkSkillDraft(data, expected)
  if (next && (!isSkillPracticeDraft(next) || (expected && expected.id !== next.id) || (data.skillPractices ?? []).some(record => record.id === next.id))) throw new Error('Invalid practice draft.')
  return { ...data, skillPracticeDraft: next }
}
export function finishSkillPractice(data: AppData, expected: SkillPracticeDraft | null, record: SkillPractice): AppData {
  checkSkillDraft(data, expected)
  if (expected && record.id !== expected.id) throw new Error('Practice draft identity changed.')
  return { ...data, skillPractices: appendSkillPractice(data.skillPractices ?? [], record), skillPracticeDraft: null }
}
