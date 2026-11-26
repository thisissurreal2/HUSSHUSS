// A neutral skill journal, not an exercise prescription or readiness assessment.
export const skillPaths = [
  { id: 'pull', title: 'Pulling', goal: 'Muscle-up', foundations: 'Pulling control, shoulder mobility, support control and coordination.' },
  { id: 'push', title: 'Pushing', goal: 'Planche', foundations: 'Wrist mobility, shoulder stability, comfortable joint positioning and trunk control.' },
  { id: 'core', title: 'Compression', goal: 'L-sit control', foundations: 'Hip mobility, hamstring flexibility and active core control.' },
  { id: 'balance', title: 'Balance', goal: 'Freestanding handstand', foundations: 'Overhead mobility, wrist comfort and balance.' },
  { id: 'support', title: 'Support', goal: 'Bodyweight support control', foundations: 'Shoulder stability and elbow comfort.' },
  { id: 'legs', title: 'Lower body', goal: 'Single-leg squat control', foundations: 'Ankle and hip mobility, knee control and balance.' },
] as const
export const skillMovements = [
  { id: 'pull-up', path: 'pull', name: 'Strict pull-up', unit: 'reps' },
  { id: 'weighted-pull-up', path: 'pull', name: 'Weighted pull-up', unit: 'weighted' },
  { id: 'chin-up', path: 'pull', name: 'Chin-up', unit: 'reps' },
  { id: 'push-up', path: 'push', name: 'Standard push-up', unit: 'reps' },
  { id: 'slow-push-up', path: 'push', name: 'Slow-tempo push-up', unit: 'reps' },
  { id: 'l-sit', path: 'core', name: 'L-sit', unit: 'seconds' },
  { id: 'leg-raises-reps', path: 'core', name: 'Hanging leg raises (reps)', unit: 'reps' },
  { id: 'leg-raises-time', path: 'core', name: 'Hanging leg raises (elapsed time)', unit: 'seconds' },
  { id: 'supported-handstand', path: 'balance', name: 'Supported handstand', unit: 'seconds' },
  { id: 'dip', path: 'support', name: 'Parallel-bar dip', unit: 'reps' },
  { id: 'bodyweight-squat', path: 'legs', name: 'Bodyweight squat', unit: 'reps' },
] as const
export type SkillId = typeof skillMovements[number]['id']
export type SkillBaseline = {
  skillId: SkillId
  value: number
  recordedAt: number
  weightKg?: number
  sets?: number
  notes: string
}
export function getSkill(id: unknown) { return skillMovements.find(skill => skill.id === id) }
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function bounded(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max
}
export function isSkillBaseline(value: unknown): value is SkillBaseline {
  if (!object(value)) return false
  const movement = getSkill(value.skillId)
  if (!movement || !bounded(value.value, movement.unit === 'seconds' ? 86400 : 10000)
    || (movement.unit !== 'seconds' && !Number.isInteger(value.value))
    || !bounded(value.recordedAt, 8.64e15) || !Number.isInteger(value.recordedAt)
    || typeof value.notes !== 'string' || value.notes.length > 500) return false
  return movement.unit === 'weighted'
    ? bounded(value.weightKg, 1000) && bounded(value.sets, 1000) && Number.isInteger(value.sets)
    : value.weightKg === undefined && value.sets === undefined
}
export function isSkillBaselines(value: unknown): value is SkillBaseline[] {
  return Array.isArray(value) && value.length <= skillMovements.length
    && value.every(isSkillBaseline) && new Set(value.map(record => record.skillId)).size === value.length
}
export function upsertSkillBaseline(records: SkillBaseline[], record: SkillBaseline): SkillBaseline[] {
  if (!isSkillBaselines(records) || !isSkillBaseline(record)) throw new Error('Invalid skill record.')
  return [...records.filter(existing => existing.skillId !== record.skillId), record]
}
export function describeSkillBaseline(record: SkillBaseline): string {
  const movement = getSkill(record.skillId)
  if (movement?.unit === 'weighted') return `+${record.weightKg} kg · ${record.value} reps · ${record.sets} sets`
  return `${record.value} ${movement?.unit === 'seconds' ? 'sec' : 'reps'}`
}

// Retrospective records only; no readiness score, prescription or training reward.
export const practiceQuality = ['Not specified', 'Still learning', 'Controlled', 'Needs adjustment', 'Stopped due to discomfort'] as const
export type PracticeQuality = typeof practiceQuality[number]
export type SkillPractice = SkillBaseline & { id: string; quality: PracticeQuality }
export function isSkillPractice(value: unknown): value is SkillPractice {
  return object(value) && typeof value.id === 'string'
    && value.id.length > 0 && value.id.length <= 128 && value.id.trim() === value.id
    && practiceQuality.some(quality => quality === value.quality) && isSkillBaseline(value)
}
export function isSkillPractices(value: unknown): value is SkillPractice[] {
  return Array.isArray(value) && value.every(isSkillPractice)
    && new Set(value.map(record => record.id)).size === value.length
}
export function appendSkillPractice(records: SkillPractice[], record: SkillPractice): SkillPractice[] {
  if (!isSkillPractices(records) || !isSkillPractice(record) || records.some(existing => existing.id === record.id)) throw new Error('Invalid or duplicate practice record.')
  return [...records, record]
}

// Explicitly saved, incomplete journal entries. No exercise targets or persisted running timers.
export type SkillPracticeDraft = {
  id: string; skillId: SkillId; value: string; weight: string; sets: string
  notes: string; quality: PracticeQuality
}
function draftNumber(value: unknown, max: number, integer = false): value is string {
  if (typeof value !== 'string' || value.length > 32) return false
  if (value === '') return true
  const n = Number(value)
  return value.trim() === value && bounded(n, max) && (!integer || Number.isInteger(n))
}
export function isSkillPracticeDraft(value: unknown): value is SkillPracticeDraft {
  if (!object(value)) return false
  const movement = getSkill(value.skillId)
  return !!movement && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128 && value.id.trim() === value.id
    && draftNumber(value.value, movement.unit === 'seconds' ? 86400 : 10000, movement.unit !== 'seconds')
    && (movement.unit === 'weighted' ? draftNumber(value.weight, 1000) && draftNumber(value.sets, 1000, true) : value.weight === '' && value.sets === '')
    && typeof value.notes === 'string' && value.notes.length <= 500 && practiceQuality.some(quality => quality === value.quality)
}

// A foreground-only observer clock. No prescribed duration, target or reward.
export type ObservationClock = { elapsedMs: number; runningSince: number | null }
export const emptyObservationClock: ObservationClock = { elapsedMs: 0, runningSince: null }
const observationLimitMs = 86400 * 1000 // Existing journal storage validation limit, not a practice target.
export function startObservationClock(clock: ObservationClock, now: number): ObservationClock {
  if (clock.runningSince !== null || !Number.isFinite(now) || now < 0 || clock.elapsedMs >= observationLimitMs) return clock
  return { ...clock, runningSince: now }
}
export function sampleObservationClock(clock: ObservationClock, now: number): ObservationClock {
  if (clock.runningSince === null || !Number.isFinite(now) || now < clock.runningSince) return clock
  const elapsedMs = Math.min(observationLimitMs, clock.elapsedMs + now - clock.runningSince)
  return { elapsedMs, runningSince: elapsedMs === observationLimitMs ? null : now }
}
export function pauseObservationClock(clock: ObservationClock, now: number): ObservationClock {
  return { ...sampleObservationClock(clock, now), runningSince: null }
}
export function observationSeconds(clock: ObservationClock): number {
  return Math.floor(clock.elapsedMs / 10) / 100
}

// Self-reported foundation milestones, never an assessment of advanced-skill readiness.
export type SkillPathId = typeof skillPaths[number]['id']
export const skillReviewStatuses = ['Unassessed', 'Learning', 'Practising', 'Established', 'Maintaining', 'Paused', 'Discuss with coach'] as const
export type SkillReviewStatus = typeof skillReviewStatuses[number]
export type SkillReview = { id: string; pathId: SkillPathId; status: SkillReviewStatus; notes: string; recordedAt: number }
export function isSkillReview(value: unknown): value is SkillReview {
  return object(value) && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128 && value.id.trim() === value.id
    && skillPaths.some(path => path.id === value.pathId) && skillReviewStatuses.some(status => status === value.status)
    && typeof value.notes === 'string' && value.notes.length <= 500
    && bounded(value.recordedAt, 8.64e15) && Number.isInteger(value.recordedAt)
}
export function isSkillReviews(value: unknown): value is SkillReview[] {
  return Array.isArray(value) && value.every(isSkillReview) && new Set(value.map(review => review.id)).size === value.length
}
export function skillPathReviews(reviews: SkillReview[], pathId: SkillPathId): SkillReview[] {
  // Commit order is authoritative, even if the device clock was adjusted.
  return reviews.filter(review => review.pathId === pathId).reverse()
}
export function appendSkillReview(reviews: SkillReview[], expectedId: string | null, review: SkillReview): SkillReview[] {
  if (!isSkillReviews(reviews) || !isSkillReview(review) || reviews.some(existing => existing.id === review.id)) throw new Error('Invalid or duplicate milestone review.')
  if ((skillPathReviews(reviews, review.pathId)[0]?.id ?? null) !== expectedId) throw new Error('This milestone review changed. Reopen the journal before retrying.')
  return [...reviews, review]
}
