import { getScheduledWorkoutForDate } from './workouts'

type Focus = 'Strength' | 'Loading' | 'Stability' | 'Balance' | 'Flexibility' | 'Mobility'
export type Movement = {
  id: string
  name: string
  focus: Focus
  muscles: string
  equipment: string
  load: boolean
  sets: number
  min: number
  max: number
  unit: 'hold' | 'stretch' | 'reps'
  parts: readonly string[]
  cue: string
}
const both = ['Left', 'Right']
const single = ['Both']
function movement(id: string, name: string, sets: number, target: number | [number, number], focus: Focus,
  muscles: string, equipment: string, cue: string, parts: readonly string[] = single, load = false): Movement {
  const [min, max] = typeof target === 'number' ? [target, target] : target
  return { id, name, sets, min, max, focus, muscles, equipment, cue, parts, load,
    unit: focus === 'Flexibility' ? 'stretch' : focus === 'Mobility' ? 'reps' : 'hold' }
}

export const handstands = [
  movement('wall-plank', 'Wall Plank Hold', 3, 30, 'Strength', 'Shoulders · trunk', 'Wall', 'Face a sturdy wall and place your hands at shoulder height. Step back, brace your trunk, and actively push away.'),
  movement('pike', 'Feet-Elevated Pike Hold', 3, 20, 'Strength', 'Shoulders · trunk', 'Stable low platform', 'Place your feet on a stable low platform and hands on the floor. Raise your hips and push the floor away. Lower the platform if control is limited.'),
  movement('wall-handstand', 'Wall-Facing Handstand Hold', 3, 15, 'Balance', 'Shoulders · wrists · trunk', 'Clear wall · non-slip floor', 'Use a controlled wall walk only if you can also walk down. Keep hands far enough from the wall for a controlled exit. Elevate the shoulders, push through the hands and stack ribs over pelvis.'),
  movement('wall-duration', 'Handstand Duration Development', 3, [30, 45], 'Balance', 'Shoulders · wrists · trunk', 'Clear wall · non-slip floor', 'Keep the same wall-facing alignment and controlled exit. Build from a comfortable duration in small steps.'),
] as const
const stretch = (id: string, name: string, target: number | [number, number], muscles: string, cue: string, parts = both, equipment = 'None') =>
  movement(id, name, 2, target, 'Flexibility', muscles, equipment, cue, parts)

export const isoTemplates = {
  upper: { name: 'Upper Body + Forearms + Ankles', kind: 'Conditioning', movements: [
    movement('curl', 'Dumbbell Bicep Curl Hold', 3, 30, 'Strength', 'Biceps', 'Dumbbells', 'Keep elbows by your ribs and hold at about a right angle without leaning.', single, true),
    movement('hammer', 'Dumbbell Hammer Curl Hold', 2, 30, 'Strength', 'Biceps · forearms', 'Dumbbells', 'Hold with palms facing inward and wrists straight. Keep your upper arms still.', single, true),
    movement('triceps', 'Dumbbell Tricep Extension Hold', 3, 30, 'Strength', 'Triceps', 'Dumbbell', 'Support a light dumbbell with both hands. Hold with elbows bent in a comfortable range and ribs stacked. Use a supported lying position if overhead is uncomfortable.', single, true),
    movement('lateral', 'Dumbbell Lateral Raise Hold', 2, 20, 'Strength', 'Side deltoids', 'Dumbbells', 'Hold the arms slightly forward of the body, below shoulder height if needed. Keep elbows soft.', single, true),
    movement('wrist', 'Wrist Curl Hold', 2, 30, 'Loading', 'Wrist flexors', 'Light dumbbells · bench', 'Support forearms palms-up and hold the wrists near neutral against light resistance.', single, true),
    movement('reverse-wrist', 'Reverse Wrist Curl Hold', 2, 30, 'Loading', 'Wrist extensors', 'Light dumbbells · bench', 'Support forearms palms-down and lift the knuckles slightly without lifting the elbows.', single, true),
    movement('carry', "Dumbbell Farmer's Carry", 3, 30, 'Strength', 'Grip · trunk', 'Dumbbells', 'Walk a clear path in short controlled steps, with the weights at your sides and shoulders level.', single, true),
    movement('calf', 'Single-Leg Calf Raise Hold', 3, 30, 'Loading', 'Calf · ankle', 'Wall or rail', 'Use hand support, rise onto the ball of one foot and hold without rolling the ankle.', both, true),
    movement('tibialis', 'Tibialis Raise Hold', 2, 20, 'Strength', 'Front of shin', 'Wall', 'Lean back on a wall, keep heels down and lift the forefeet steadily.'),
    handstands[0],
  ] },
  'upper-mobility': { name: 'Upper Body Flexibility & Mobility', kind: 'Mobility', movements: [
    stretch('chest', 'Doorway Chest Stretch', 30, 'Chest', 'Set one forearm on a door frame and turn your chest away gently.', both, 'Doorway'),
    stretch('cross-body', 'Cross-Body Shoulder Stretch', 30, 'Rear shoulder', 'Guide one arm across your chest while keeping the shoulder relaxed.'),
    stretch('triceps-stretch', 'Overhead Triceps Stretch', 30, 'Triceps', 'Bend one elbow overhead with the ribs down. Guide the elbow gently.'),
    stretch('biceps-wall', 'Biceps Wall Stretch', 30, 'Biceps', 'Place a low hand on the wall and slowly turn your torso away.', both, 'Wall'),
    stretch('wrist-flexors', 'Wrist Flexor Stretch', 30, 'Wrist flexors', 'With palm up and elbow soft, gently guide your fingers down.'),
    stretch('wrist-extensors', 'Wrist Extensor Stretch', 30, 'Wrist extensors', 'With palm down and elbow soft, gently guide the knuckles down.'),
    stretch('child', "Child's Pose", 45, 'Back · shoulders', 'Sit hips towards heels and reach forward. Support the hips if needed.', single, 'Mat'),
    movement('thoracic', 'Thoracic Rotation', 2, 10, 'Mobility', 'Upper back', 'Mat', 'From side lying, open the top arm and rotate through the upper back while keeping knees together.', both),
    movement('cat-cow', 'Cat-Cow', 2, 12, 'Mobility', 'Spine', 'Mat', 'On hands and knees, move slowly between rounding and extending your spine as you breathe.'),
  ] },
  lower: { name: 'Lower Body + Hips + Knees', kind: 'Conditioning', movements: [
    movement('spanish', 'Spanish Squat Hold', 3, 30, 'Loading', 'Quadriceps · knee', 'Purpose-built strap · fixed anchor', 'With a secure strap behind both knees, sit back into a comfortable upright squat. Use a shallow depth and steady foot pressure.'),
    movement('split', 'Dumbbell Split Squat Hold', 2, 30, 'Strength', 'Glutes · quadriceps', 'Dumbbells · support', 'Use a stable split stance, bend both knees slightly and keep the front knee over the foot. Regress with bodyweight, a shallower hold and hand support.', both, true),
    movement('copenhagen', 'Copenhagen Plank', 2, 20, 'Stability', 'Adductors · trunk', 'Sturdy bench', 'Support the top knee on a padded bench and the elbow under the shoulder. Keep hips stacked, using the lower foot for assistance as needed.', both),
    movement('bridge', 'Glute Bridge Hold', 3, 30, 'Strength', 'Glutes', 'Mat', 'Drive through the feet and hold hips up without arching the back.'),
    movement('bent-calf', 'Bent-Knee Calf Raise Hold', 3, 30, 'Loading', 'Calves · ankle', 'Wall or rail', 'Support your balance, bend the knees gently and hold both heels raised.', single, true),
    movement('tibialis', 'Tibialis Raise Hold', 2, 20, 'Strength', 'Front of shin', 'Wall', 'Lean back on a wall, keep heels down and lift the forefeet steadily.'),
    movement('short-foot', 'Short-Foot Hold', 2, 20, 'Stability', 'Foot arch', 'None', 'Keep heel and toe pads down and shorten the foot gently without curling the toes.', both),
    movement('wall-sit', 'Wall Sit', 2, 30, 'Strength', 'Quadriceps · glutes', 'Wall', 'Slide into a comfortable hold with full foot contact. Stay higher if control or comfort drops.'),
  ] },
  'lower-mobility': { name: 'Lower Body Flexibility & Mobility', kind: 'Mobility', movements: [
    stretch('hip-flexor', 'Kneeling Hip Flexor Stretch', 40, 'Hip flexors', 'Pad the rear knee, tuck the pelvis slightly and shift forward without arching.', both, 'Mat'),
    stretch('quad', 'Standing Quadriceps Stretch', 30, 'Quadriceps', 'Hold a support and gently bring the heel back with knees near each other.', both, 'Wall or rail'),
    stretch('hamstring', 'Seated Hamstring Stretch', 40, 'Hamstrings', 'Extend one leg with a soft knee and hinge forward from the hips.'),
    stretch('butterfly', 'Butterfly Stretch', 45, 'Adductors', 'Bring soles together and lean slightly from the hips. Let your knees settle without pressing them down.', single),
    stretch('figure-four', 'Figure-Four Glute Stretch', 30, 'Glutes', 'Lie back, cross one ankle above the opposite knee and draw the supporting leg towards you.', both, 'Mat'),
    stretch('wall-calf', 'Wall Calf Stretch', 40, 'Calves', 'Face the wall with rear knee straight and rear heel grounded. Shift forward gently.', both, 'Wall'),
    stretch('soleus', 'Bent-Knee Soleus Stretch', 30, 'Soleus', 'With the rear heel grounded, bend the rear knee slightly and move forwards.', both, 'Wall'),
    movement('90-90', '90/90 Hip Switches', 2, 10, 'Mobility', 'Hip rotators', 'Mat', 'Sit with knees bent, then rotate both knees to each side without forcing range. Use hands for support.', both),
    stretch('deep-squat', 'Deep Squat Hold', [30, 45], 'Hips · ankles', 'Hold a stable support and sit only as deep as you can breathe and control.', single, 'Sturdy support'),
  ] },
  posterior: { name: 'Posterior Chain + Full-Body Conditioning', kind: 'Conditioning', movements: [
    movement('rdl', 'Dumbbell Romanian Deadlift Hold', 3, [20, 30], 'Loading', 'Hamstrings · glutes', 'Dumbbells', 'With soft knees, hinge at the hips and hold the dumbbells close at a height where your back stays steady.', single, true),
    movement('single-bridge', 'Single-Leg Glute Bridge Hold', 2, 30, 'Strength', 'Glutes · hamstrings', 'Mat', 'Press through one foot and lift your hips. Keep pelvis level and use both feet if needed.', both),
    movement('walkout', 'Hamstring Bridge Walkout Hold', 2, 20, 'Loading', 'Hamstrings', 'Mat', 'From a bridge, take small heel steps out and hold with hips level. Shorten the walkout if the hips drop.'),
    movement('push-up', 'Isometric Push-Up Hold', 2, 20, 'Strength', 'Chest · triceps · shoulders', 'Floor or sturdy bench', 'Hold a controlled push-up position with elbows angled back and hips level. Raise your hands to reduce difficulty.'),
    movement('external', 'Shoulder External Rotation Hold', 2, 20, 'Stability', 'Rotator cuff', 'Light band', 'Keep the elbow tucked at a right angle. Rotate the forearm out slightly and hold without turning the torso.', both),
    movement('rotation', 'Dumbbell Forearm Pronation/Supination Hold', 2, 20, 'Loading', 'Forearm rotators', 'Light dumbbell · bench', 'Support the forearm with elbow bent. Hold light resistance in each direction through a comfortable range.', ['Left pronation', 'Left supination', 'Right pronation', 'Right supination'], true),
    movement('balance', 'Single-Leg Balance Hold', 2, 30, 'Balance', 'Foot · hip stabilisers', 'Sturdy support', 'Stand tall on one leg beside a support and keep a soft knee. Use fingertips as needed.', both),
    movement('toe', 'Toe-Flexion Hold', 2, 20, 'Strength', 'Foot flexors', 'Floor', 'Press toes gently into the floor and hold while keeping the ankle still.'),
  ] },
} as const
export type TemplateId = keyof typeof isoTemplates
export const isoWeek: readonly (TemplateId | null)[] = [null, 'upper', 'upper-mobility', null, 'lower', 'lower-mobility', 'posterior']
export const isoDay = (date: string) => new Date(date + 'T12:00:00')
export const dateKey = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
export function isoOffset(date: string, days: number) {
  const result = isoDay(date)
  result.setDate(result.getDate() + days)
  return dateKey(result)
}
export type Entry = { id: string; template: TemplateId; original: string; date: string; skipped: boolean }
export type PartLog = { value: number | null; load: number | null; resistance: string; done: boolean; skipped?: boolean }
export type ExerciseLog = { movement: Movement; rounds: PartLog[][]; skipped: boolean }
export type Timer = { key: string; accumulated: number; startedAt: number | null }
export type Session = { id: string; entry: Entry; startedAt: number; pausedAt: number | null; pausedMs: number;
  index: number; round: number; part: number; exercises: ExerciseLog[]; timer: Timer | null; rest: Timer | null }
export type Record = Session & { endedAt: number; duration: number; status: 'completed' | 'partial' }
export type IsoData = { version: 1; level: number; since: string; changes: Entry[]; active: Session | null; history: Record[] }
export const initialIso = (since = ''): IsoData => ({ version: 1, level: 1, since, changes: [], active: null, history: [] })
export function scheduledEntry(date: string, changes: Entry[]): Entry | null {
  const template = isoWeek[isoDay(date).getDay()]
  if (!template) return null
  const id = date + ':' + template
  return changes.find(entry => entry.id === id) ?? { id, template, original: date, date, skipped: false }
}
export function startSession(entry: Entry, level: number, now = Date.now()): Session {
  return { id: entry.id, entry, startedAt: now, pausedAt: null, pausedMs: 0, index: 0, round: 0, part: 0, timer: null, rest: null,
    exercises: isoTemplates[entry.template].movements.map(move => {
      const m = move.id === 'wall-plank' ? handstands[level - 1] : move
      return { movement: m, skipped: false, rounds: Array.from({ length: m.sets }, () =>
        m.parts.map(() => ({ value: null, load: null, resistance: '', done: false }))) }
    }) }
}
export const elapsed = (timer: Timer | null, now: number): number => timer
  ? timer.accumulated + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt)) : 0
export const pauseTimer = (timer: Timer | null, now: number): Timer | null => timer
  ? { ...timer, accumulated: elapsed(timer, now), startedAt: null } : null
export function pauseSession(session: Session, now = Date.now()): Session {
  return { ...session, pausedAt: Math.max(now, session.startedAt), timer: pauseTimer(session.timer, now), rest: pauseTimer(session.rest, now) }
}
export function setPart(session: Session, round: number, part: number, patch: Partial<PartLog>): Session {
  return { ...session, exercises: session.exercises.map((ex, i) => i !== session.index ? ex : {
    ...ex, rounds: ex.rounds.map((items, j) => j !== round ? items : items.map((item, k) => {
      if (k !== part) return item
      const updated = { ...item, ...patch }
      return { ...updated, done: !updated.skipped && updated.value !== null && updated.value > 0 && updated.done }
    })),
  }) }
}
export function sessionProgress(session: Session) {
  const parts = session.exercises.flatMap(ex => ex.rounds.flat())
  return { done: parts.filter(part => part.done).length, total: parts.length }
}
export function finishSession(session: Session, now = Date.now()): Record | null {
  const { done, total } = sessionProgress(session)
  if (!done) return null
  return { ...session, timer: null, rest: null, endedAt: Math.max(now, session.startedAt),
    duration: Math.floor(Math.max(0, (session.pausedAt ?? now) - session.startedAt - session.pausedMs) / 1000),
    status: done === total ? 'completed' : 'partial' }
}
export function gymOverlap(entry: Entry): string[] {
  if (isoTemplates[entry.template].kind !== 'Conditioning') return []
  const groups = { upper: /press|raise|triceps|curl|pull|row|carry/i, lower: /squat|leg press|leg curl|calf|deadlift|lunge/i,
    posterior: /deadlift|leg curl|bridge|row|pull|push.up|press|carry|wrist/i }
  const pattern = groups[entry.template as keyof typeof groups]
  return [-1, 0, 1].flatMap(offset => {
    const gym = getScheduledWorkoutForDate(isoDay(isoOffset(entry.date, offset)))
    const movements = gym?.exercises.filter(x => pattern.test(x.name)) ?? []
    return movements.length && gym ? [gym.name + ' (' + (offset === 0 ? 'same day' : offset < 0 ? 'day before' : 'day after')
      + ') · ' + movements.map(x => x.name).join(', ')] : []
  })
}
export function canMove(entry: Entry, date: string, today: string, entries: Entry[]) {
  const kind = isoTemplates[entry.template].kind
  return date >= today && isoWeek[isoDay(date).getDay()] != null && !entries.some(other => !other.skipped && other.id !== entry.id
    && isoTemplates[other.template].kind === kind
    && (other.date === date || (kind === 'Conditioning' && [isoOffset(date, -1), isoOffset(date, 1)].includes(other.date))))
}

const object = (v: unknown): v is { [key: string]: unknown } => Boolean(v && typeof v === 'object' && !Array.isArray(v))
const int = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && dateKey(isoDay(v)) === v
const entryValid = (v: unknown): v is Entry => object(v) && typeof v.template === 'string' && Object.hasOwn(isoTemplates, v.template)
  && date(v.date) && date(v.original) && v.id === v.original + ':' + v.template && typeof v.skipped === 'boolean'
const validTimer = (v: unknown) => v === null || (object(v) && typeof v.key === 'string' && int(v.accumulated, 0) && (v.startedAt === null || int(v.startedAt, 0)))
function validPart(v: unknown) {
  return object(v) && (v.value === null || int(v.value, 1, 86400))
    && (v.load === null || (typeof v.load === 'number' && Number.isFinite(v.load) && v.load >= 0 && v.load <= 1000))
    && typeof v.resistance === 'string' && v.resistance.length <= 80
    && (v.skipped === undefined || typeof v.skipped === 'boolean')
    && typeof v.done === 'boolean' && (!v.done || (v.value !== null && !v.skipped))
}
function validSession(v: unknown): v is Session {
  if (!object(v) || !entryValid(v.entry) || v.id !== v.entry.id || !int(v.startedAt, 0)
    || !(v.pausedAt === null || int(v.pausedAt, v.startedAt)) || !int(v.pausedMs, 0)
    || !validTimer(v.timer) || !validTimer(v.rest) || !Array.isArray(v.exercises)) return false
  const defs: readonly Movement[] = isoTemplates[v.entry.template].movements
  if (v.exercises.length !== defs.length || !int(v.index, 0, defs.length - 1)) return false
  const current = v.exercises[v.index]
  return object(current) && Array.isArray(current.rounds) && int(v.round, 0, current.rounds.length - 1)
    && Array.isArray(current.rounds[v.round]) && int(v.part, 0, current.rounds[v.round].length - 1)
    && v.exercises.every((ex, index) => {
    if (!object(ex) || !object(ex.movement) || !Array.isArray(ex.rounds) || typeof ex.skipped !== 'boolean') return false
    const options: readonly Movement[] = defs[index].id === 'wall-plank' ? handstands : [defs[index]]
    const m = options.find(option => JSON.stringify(option) === JSON.stringify(ex.movement))
    return Boolean(m && ex.rounds.length === m.sets && ex.rounds.every(round => Array.isArray(round) && round.length === m.parts.length && round.every(validPart)))
  })
}
export function isIsoData(value: unknown): value is IsoData {
  if (!object(value) || value.version !== 1 || !int(value.level, 1, 4) || !(value.since === '' || date(value.since))
    || !Array.isArray(value.changes) || !value.changes.every(entryValid)
    || !Array.isArray(value.history) || !value.history.every(r => object(r) && int(r.startedAt, 0)
      && int(r.endedAt, r.startedAt) && int(r.duration, 0) && (r.status === 'completed' || r.status === 'partial') && validSession(r))
    || !(value.active === null || validSession(value.active))) return false
  const ids = value.history.map(r => r.id)
  return new Set(ids).size === ids.length && (!value.active || !ids.includes(value.active.id))
    && new Set(value.changes.map(e => e.id)).size === value.changes.length
}
