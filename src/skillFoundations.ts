import { dateKey, isoTemplates, type IsoData, type TemplateId } from './isotefleData'
import type { skillPaths } from './calisthenicsJourney'

type PathId = typeof skillPaths[number]['id']
type FoundationLink = { template: TemplateId; movementId: string }
const link = (template: TemplateId, movementId: string): FoundationLink => ({ template, movementId })

// References to existing records only: these links do not schedule or prescribe work.
export const foundationLinks: Record<PathId, readonly FoundationLink[]> = {
  pull: [link('upper-mobility', 'cross-body'), link('upper-mobility', 'thoracic'), link('posterior', 'external'), link('posterior', 'rotation')],
  push: [link('upper-mobility', 'wrist-flexors'), link('upper-mobility', 'wrist-extensors'), link('posterior', 'external'), link('upper', 'wrist')],
  core: [link('lower-mobility', 'hamstring'), link('lower-mobility', 'hip-flexor'), link('lower-mobility', '90-90'), link('lower', 'bridge')],
  balance: [link('upper-mobility', 'child'), link('upper-mobility', 'wrist-flexors'), link('upper-mobility', 'wrist-extensors'), link('posterior', 'external')],
  support: [link('upper-mobility', 'cross-body'), link('upper-mobility', 'triceps-stretch'), link('posterior', 'external'), link('upper', 'reverse-wrist')],
  legs: [link('lower-mobility', '90-90'), link('lower-mobility', 'wall-calf'), link('lower', 'short-foot'), link('posterior', 'balance'), link('lower', 'bent-calf')],
}

export function getSkillFoundations(path: PathId, iso?: IsoData) {
  return foundationLinks[path].flatMap(({ template, movementId }) => {
    const movement = isoTemplates[template].movements.find(item => item.id === movementId)
    if (!movement) return []
    let latest: number | null = null
    for (const session of iso?.history ?? []) {
      if (session.entry.template !== template || session.entry.skipped) continue
      if (!Number.isFinite(session.endedAt) || session.endedAt <= 0) continue
      const observed = session.exercises.some(ex => ex.movement.id === movementId && !ex.skipped &&
        ex.rounds.some(round => round.some(part => part.done && !part.skipped && part.value !== null && Number.isFinite(part.value) && part.value > 0)))
      if (observed && (latest === null || session.endedAt > latest)) latest = session.endedAt
    }
    return [{ movementId, template, name: movement.name, focus: movement.focus === 'Loading' ? 'Loading history' : movement.focus,
      source: isoTemplates[template].name, lastObserved: latest === null ? null : dateKey(new Date(latest)) }]
  })
}
