import { useEffect, useRef, useState, type FormEvent } from 'react'
import { skillPathReviews, skillReviewStatuses, isSkillReview, type SkillPathId, type SkillReview, type SkillReviewStatus, describeSkillBaseline, getSkill, isSkillBaseline, skillMovements, skillPaths, isSkillPractice, isSkillPracticeDraft, practiceQuality, emptyObservationClock, startObservationClock, sampleObservationClock, pauseObservationClock, observationSeconds, type PracticeQuality, type SkillBaseline, type SkillId, type SkillPractice, type SkillPracticeDraft } from './calisthenicsJourney'
import { createId } from './workoutStorage'
import { getSkillFoundations } from './skillFoundations'
import type { IsoData } from './isotefleData'
import { getSkillTrainingContext, type SkillTrainingSource } from './skillTrainingContext'

const journeyViews = [
  { id: 'map', label: 'Skill map' },
  { id: 'profile', label: 'Starting profile' },
  { id: 'practice', label: 'Practice journal' },
  { id: 'context', label: 'Training context' },
] as const
type JourneyView = typeof journeyViews[number]['id']

export function CalisthenicsJourney({ trainingSource, today, iso, records, practices = [], reviews = [], onSaveReview, draft = null, onSaveDraft, onSave, onSavePractice, onBack, onOpenIso, canSave }: {
  trainingSource?: SkillTrainingSource
  today?: Date
  iso?: IsoData
  records: SkillBaseline[]
  practices: SkillPractice[]
  reviews?: SkillReview[]
  onSaveReview: (expected: string | null, review: SkillReview) => Promise<boolean>
  draft?: SkillPracticeDraft | null
  onSaveDraft: (expected: SkillPracticeDraft | null, next: SkillPracticeDraft | null) => Promise<boolean>
  onSavePractice: (record: SkillPractice, expected: SkillPracticeDraft | null) => Promise<boolean>
  onSave: (record: SkillBaseline) => Promise<boolean>
  onBack: () => void
  onOpenIso: () => void
  canSave: boolean
}) {
  const [view, setView] = useState<JourneyView>(draft ? 'practice' : 'map')
  const [activePath, setActivePath] = useState<SkillPathId>('pull')
  const [selected, setSelected] = useState<SkillId>('pull-up')
  const initialRecord = records.find(record => record.skillId === 'pull-up')
  const [value, setValue] = useState(() => initialRecord ? String(initialRecord.value) : '')
  const [weight, setWeight] = useState('')
  const [sets, setSets] = useState('')
  const [notes, setNotes] = useState(() => initialRecord?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const saving = useRef(false)
  const movement = getSkill(selected)!
  const previous = records.find(record => record.skillId === selected)
  function select(id: SkillId) {
    const existing = records.find(record => record.skillId === id)
    setSelected(id); setValue(existing ? String(existing.value) : '')
    setWeight(existing?.weightKg === undefined ? '' : String(existing.weightKg))
    setSets(existing?.sets === undefined ? '' : String(existing.sets))
    setNotes(existing?.notes ?? ''); setMessage(''); setError('')
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current || !canSave) return
    setMessage(''); setError('')
    const record: SkillBaseline = { skillId: selected, value: Number(value), recordedAt: Date.now(), notes: notes.trim(), ...(movement.unit === 'weighted' ? { weightKg: Number(weight), sets: Number(sets) } : {}) }
    if (!isSkillBaseline(record)) { setError('Enter a valid previously recorded result. Leave unknown skills unrecorded.'); return }
    saving.current = true; setBusy(true)
    try {
      if (!await onSave(record)) { setError('Your entry was not saved. Review any storage or conflict notice before retrying.'); return }
      setMessage('Starting record saved.')
    } catch { setError('Your entry was not saved. Your previous record is preserved.') }
    finally { saving.current = false; setBusy(false) }
  }
  return <div className="skill-journey">
    <div className="page-heading"><div><div className="eyebrow">OPTIONAL · SKILL JOURNAL</div><h1>Calisthenics Journey.</h1><p className="page-subtitle">Your own pace. No deadlines, required streaks or automatic advancement.</p></div><button className="button-secondary" onClick={onBack}>Back to Train</button></div>
    <nav className="journey-view-nav" aria-label="Calisthenics views">
      {journeyViews.map(item => <button key={item.id} type="button" className="journey-view-button" aria-pressed={view === item.id} aria-controls={`journey-view-${item.id}`} onClick={() => setView(item.id)}>{item.label}{item.id === 'practice' && draft && <span className="journey-draft-label">Saved draft</span>}</button>)}
    </nav>
    {!canSave && <p role="status" className="journey-caption">Local saving is unavailable. Resolve the storage notice before recording.</p>}
    <div id="journey-view-map" className="journey-view" hidden={view !== 'map'}>
      <section className="panel journey-panel journey-intro"><div className="eyebrow">SIX INDEPENDENT PATHS</div><h2>Explore your skills.</h2><p>Choose a path to see its foundations, starting records and milestone reviews. Long-term goals are for reflection, not automatic unlocks.</p></section>
      <div className="journey-path-picker" role="group" aria-label="Skill paths">
        {skillPaths.map((path, index) => <button type="button" key={path.id} className="journey-path-card" aria-pressed={activePath === path.id} aria-controls={`journey-path-${path.id}`} onClick={() => setActivePath(path.id)}>
          <span className="journey-path-index">{String(index + 1).padStart(2, '0')} · {path.title}</span>
          <strong>{path.goal}</strong>
          <span className="journey-path-status">{skillPathReviews(reviews, path.id)[0]?.status ?? 'Unassessed'}</span>
        </button>)}
      </div>
      {skillPaths.map(path => <section id={`journey-path-${path.id}`} hidden={activePath !== path.id} className="panel journey-panel journey-path-detail" key={path.id} aria-label={`${path.title} path details`}>
      <div className="eyebrow">{path.title} · LONG-TERM GOAL</div><h2>{path.goal}</h2><p>{path.foundations}</p>
      <div className="journey-movements">{skillMovements.filter(skill => skill.path === path.id).map(skill => {
        const record = records.find(item => item.skillId === skill.id)
        return <div className="journey-movement" key={skill.id}><strong>{skill.name}</strong><span>{record ? describeSkillBaseline(record) : 'Not recorded'}</span></div>
      })}</div>
      <details className="journey-foundations"><summary>Related IsoTeFle foundations</summary>
        <p className="journey-caption">Existing movement references, not additional exercises. Dates reflect logged observations, not completion of a foundation or tissue readiness.</p>
        {getSkillFoundations(path.id, iso).map(item => <div className="journey-movement" key={`${item.template}:${item.movementId}`}>
          <strong>{item.name}</strong><span>{item.focus} · {item.source}</span><span>{item.lastObserved ? `Last logged: ${item.lastObserved}` : 'No saved observation'}</span>
        </div>)}
        <button type="button" className="button-secondary" onClick={onOpenIso}>View IsoTeFle</button>
      </details>
      <SkillMilestoneReview pathId={path.id} reviews={reviews} canSave={canSave} onSave={onSaveReview} />
      <p className="journey-caption">Long-term goal · review technique and comfort with a qualified coach. Recorded results do not unlock or prescribe advanced skills.</p>
    </section>)}
    </div>
    <div id="journey-view-profile" className="journey-view" hidden={view !== 'profile'}>
    <section className="panel journey-panel"><div className="eyebrow">STARTING PROFILE</div><h2>Record what you already know.</h2><p>No new maximum-effort tests are required. These are self-reported starting records, not completed workouts or assessments of readiness.</p>
      <form className="journey-form" onSubmit={event => void save(event)}>
        <fieldset disabled={busy || !canSave}><label htmlFor="journey-skill">Movement</label><select id="journey-skill" value={selected} onChange={event => select(event.target.value as SkillId)}>{skillMovements.map(skill => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</select>
          {previous && <p className="journey-caption">Current starting record: {describeSkillBaseline(previous)}</p>}
          <label htmlFor="journey-value">{movement.unit === 'seconds' ? 'Recorded seconds' : 'Recorded repetitions (per set if weighted)'}</label><input id="journey-value" type="number" inputMode={movement.unit === 'seconds' ? 'decimal' : 'numeric'} min={movement.unit === 'seconds' ? '0.01' : '1'} step={movement.unit === 'seconds' ? 'any' : '1'} required value={value} onChange={event => setValue(event.target.value)} />
          {movement.unit === 'weighted' && <><label htmlFor="journey-weight">Additional resistance (kg)</label><input id="journey-weight" type="number" inputMode="decimal" min="0.01" step="any" required value={weight} onChange={event => setWeight(event.target.value)} /><label htmlFor="journey-sets">Recorded sets</label><input id="journey-sets" type="number" inputMode="numeric" min="1" step="1" required value={sets} onChange={event => setSets(event.target.value)} /></>}
          <label htmlFor="journey-notes">Notes (optional)</label><textarea id="journey-notes" maxLength={500} rows={3} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Variation, support, tempo or other context" />
          <button type="submit" className="button-primary">{busy ? 'Saving…' : previous ? 'Update starting record' : 'Save starting record'}</button>
        </fieldset>
        {!canSave && <p role="status">Local saving is unavailable. Resolve the storage notice before recording.</p>}
        {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
      </form>
    </section>
    </div>
    <div id="journey-view-practice" className="journey-view" hidden={view !== 'practice'}>
      <SkillPracticeJournal active={view === 'practice'} practices={practices} draft={draft} onSaveDraft={onSaveDraft} onSave={onSavePractice} canSave={canSave} />
    </div>
    <div id="journey-view-context" className="journey-view" hidden={view !== 'context'}>
      <section className="panel journey-panel"><div className="eyebrow">CONNECTED FOUNDATIONS</div><h2>Strength, mobility and control.</h2><p>Flexibility, mobility, joint stability and gradual tendon loading all matter. Existing gym and IsoTeFle work counts toward your overall workload. This journal does not schedule additional sessions or assess medical readiness.</p><button className="button-secondary" onClick={onOpenIso}>View IsoTeFle</button></section>
      {trainingSource && today && <SkillTrainingOverview source={trainingSource} today={today} onOpenIso={onOpenIso} onBack={onBack} />}
    </div>
  </div>
}


function SkillTrainingOverview({ source, today, onOpenIso, onBack }: { source: SkillTrainingSource; today: Date; onOpenIso: () => void; onBack: () => void }) {
  const context = getSkillTrainingContext(source, today)
  const [selectedDate, setSelectedDate] = useState(context.days[0].date)
  const day = context.days.find(item => item.date === selectedDate) ?? context.days[0]
  return <section className="panel journey-panel">
    <div className="eyebrow">TRAINING CONTEXT · READ ONLY</div><h2>One training picture.</h2>
    <p>Use existing records to discuss overlapping activity and recovery. No new workout is scheduled here. Rest is a valid choice.</p>
    <div className="journey-movement"><strong>Today's gym plan</strong><span>{context.scheduledGym ?? 'Scheduled gym rest'}</span></div>
    {(context.gymOpen || context.isoOpen || context.journalDraft) && <div className="journey-movement"><strong>Unfinished items (not counted as saved activity)</strong>
      {context.gymOpen && <span>Gym: {context.gymOpen}</span>}{context.isoOpen && <span>IsoTeFle: {context.isoOpen}</span>}{context.journalDraft && <span>Skill journal: saved draft</span>}
    </div>}
    <div className="journey-form"><label htmlFor="journey-context-date">Recent log date</label><select id="journey-context-date" value={day.date} onChange={event => setSelectedDate(event.target.value)}>{context.days.map(item => <option key={item.date} value={item.date}>{item.date}{item.date === context.days[0].date ? ' · Today' : ''}</option>)}</select></div>
    <div className="journey-movements">
      <div className="journey-movement"><strong>Gym records with logged work</strong><span>{day.gym.join(' · ') || 'No saved work for this log date'}</span></div>
      <div className="journey-movement"><strong>IsoTeFle records with logged work</strong><span>{day.iso.join(' · ') || 'No saved work for this log date'}</span></div>
      <div className="journey-movement"><strong>Skill journal observations</strong><span>{day.observations.join(' · ') || 'No saved observations for this log date'}</span></div>
    </div>
    {day.gym.length > 0 && day.iso.length > 0 && <p role="status">Gym and IsoTeFle both have saved work on this log date. Consider the combined activity when discussing recovery with your coach.</p>}
    <p className="journey-caption">Dates use the device's local time and saved record timestamps. Journal observations may describe the same work already recorded elsewhere; they are not additional sessions. Missing records do not prove rest. This overview does not measure training load or determine readiness.</p>
    <div className="journey-clock-actions"><button className="button-secondary" type="button" onClick={onBack}>View gym plan</button><button className="button-secondary" type="button" onClick={onOpenIso}>View IsoTeFle</button></div>
  </section>
}

function SkillMilestoneReview({ pathId, reviews, canSave, onSave }: { pathId: SkillPathId; reviews: SkillReview[]; canSave: boolean; onSave: (expected: string | null, review: SkillReview) => Promise<boolean> }) {
  const history = skillPathReviews(reviews, pathId)
  const latest = history[0]
  const [status, setStatus] = useState<SkillReviewStatus>(latest?.status ?? 'Unassessed')
  const [expectedId, setExpectedId] = useState<string | null>(latest?.id ?? null)
  const reviewChanged = expectedId !== (latest?.id ?? null)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null)
  const [limit, setLimit] = useState(3)
  const saving = useRef(false)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || saving.current || reviewChanged) return
    const review: SkillReview = { id: createId(), pathId, status, notes: notes.trim(), recordedAt: Date.now() }
    if (!isSkillReview(review)) { setFeedback({ text: 'Check your milestone entry.', error: true }); return }
    saving.current = true; setBusy(true); setFeedback(null)
    try {
      if (!await onSave(expectedId, review)) { setFeedback({ text: 'Review not saved. Check the storage notice before retrying.', error: true }); return }
      setExpectedId(review.id); setNotes(''); setLimit(3); setFeedback({ text: 'Milestone review saved.', error: false })
    } catch { setFeedback({ text: 'Review not saved. Previous history is preserved.', error: true }) }
    finally { saving.current = false; setBusy(false) }
  }
  return <details className="journey-foundations">
    <summary>Milestone review · {latest?.status ?? 'Unassessed'}</summary>
    <p className="journey-caption">Describe your experience with familiar foundation movements, not whether the long-term goal is achieved. You can change or pause a milestone at any time. A status is not clearance for an advanced skill.</p>
    <form className="journey-form" onSubmit={event => void save(event)}>
      <fieldset disabled={busy || !canSave || reviewChanged}>
        <label htmlFor={`review-status-${pathId}`}>Foundation milestone</label>
        <select id={`review-status-${pathId}`} value={status} onChange={event => setStatus(event.target.value as SkillReviewStatus)}>{skillReviewStatuses.map(item => <option key={item}>{item}</option>)}</select>
        <label htmlFor={`review-notes-${pathId}`}>Reflection or coach notes (optional)</label>
        <textarea id={`review-notes-${pathId}`} rows={2} maxLength={500} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Comfort, coordination, adjustments or coaching feedback" />
        <button type="submit" className="button-primary">{busy ? 'Saving…' : 'Save milestone review'}</button>
      </fieldset>
      {reviewChanged && <p role="alert">The saved review changed. Reopen the journal to edit the latest review.</p>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
      {!canSave && <p role="status">Local saving is unavailable.</p>}
    </form>
    <h3>Milestone history</h3>
    {history.length === 0 ? <p>No milestone reviews saved.</p> : <div className="journey-movements">{history.slice(0, limit).map(review => <article className="journey-movement" key={review.id}><strong>{review.status}</strong><span>{new Date(review.recordedAt).toLocaleString()}</span>{review.notes && <p>{review.notes}</p>}</article>)}</div>}
    {history.length > limit && <button type="button" className="button-secondary" onClick={() => setLimit(current => current + 3)}>Show more reviews</button>}
  </details>
}

function SkillPracticeJournal({ active, practices, draft, onSaveDraft, onSave, canSave }: { active: boolean; practices: SkillPractice[]; draft: SkillPracticeDraft | null; onSaveDraft: (expected: SkillPracticeDraft | null, next: SkillPracticeDraft | null) => Promise<boolean>; onSave: (record: SkillPractice, expected: SkillPracticeDraft | null) => Promise<boolean>; canSave: boolean }) {
  const [selected, setSelected] = useState<SkillId>(draft?.skillId ?? 'pull-up')
  const [value, setValue] = useState(draft?.value ?? '')
  const [weight, setWeight] = useState(draft?.weight ?? '')
  const [sets, setSets] = useState(draft?.sets ?? '')
  const [notes, setNotes] = useState(draft?.notes ?? '')
  const [quality, setQuality] = useState<PracticeQuality>(draft?.quality ?? 'Not specified')
  const [clockVersion, setClockVersion] = useState(0)
  const [filter, setFilter] = useState<SkillId | 'all'>('all')
  const [limit, setLimit] = useState(10)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const saving = useRef(false)
  const movement = getSkill(selected)!
  const history = practices.filter(record => filter === 'all' || record.skillId === filter).slice().reverse().sort((a,b) => b.recordedAt - a.recordedAt)
  function clearResult() { setValue(''); setWeight(''); setSets(''); setNotes(''); setQuality('Not specified'); setClockVersion(current => current + 1) }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current || !canSave) return
    setMessage(''); setError('')
    const record: SkillPractice = { id: draft?.id ?? createId(), skillId: selected, value: Number(value), recordedAt: Date.now(), notes: notes.trim(), quality, ...(movement.unit === 'weighted' ? { weightKg: Number(weight), sets: Number(sets) } : {}) }
    if (!isSkillPractice(record)) { setError('Enter a valid result from practice you already completed.'); return }
    saving.current = true; setBusy(true)
    try {
      if (!await onSave(record, draft)) { setError('Practice was not saved. Review the storage notice before retrying.'); return }
      clearResult(); setFilter('all'); setLimit(10); setMessage('Practice saved to your journal.')
    } catch { setError('Practice was not saved. Your previous history is preserved.') }
    finally { saving.current = false; setBusy(false) }
  }
  async function saveDraft(discard = false) {
    if (saving.current || !canSave) return
    if (discard && !window.confirm('Discard the saved practice draft and its unsaved edits?')) return
    const next: SkillPracticeDraft | null = discard ? null : { id: draft?.id ?? createId(), skillId: selected, value, weight, sets, notes, quality }
    setMessage(''); setError('')
    if (next && !isSkillPracticeDraft(next)) { setError('Check the entered values before saving your draft. Unknown fields can be left blank.'); return }
    saving.current = true; setBusy(true)
    try {
      if (!await onSaveDraft(draft, next)) { setError('Draft change was not saved. Your previous saved data is preserved.'); return }
      if (discard) { setSelected('pull-up'); clearResult() }
      setMessage(discard ? 'Draft discarded.' : 'Draft saved. You can reopen the journal to continue editing.')
    } catch { setError('Draft change was not saved. Your previous saved data is preserved.') }
    finally { saving.current = false; setBusy(false) }
  }
  return <>
    <section className="panel journey-panel"><div className="eyebrow">OPTIONAL PRACTICE LOG</div><h2>Record a practice result.</h2>{draft && <p role="status">Saved draft available · {getSkill(draft.skillId)?.name}. Editing fields does not change the saved draft until you save again.</p>}<p>Record work already performed, including practice from your gym or IsoTeFle session. This is a separate observation, not an additional workout, a new target or an XP event.</p>
      <form className="journey-form" onSubmit={event => void save(event)}>
        <fieldset disabled={busy || !canSave}>
          <label htmlFor="practice-skill">Movement</label><select id="practice-skill" value={selected} onChange={event => { setSelected(event.target.value as SkillId); clearResult(); setMessage(''); setError('') }}>{skillMovements.map(skill => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</select>
          <label htmlFor="practice-value">{movement.unit === 'seconds' ? 'Actual recorded seconds' : 'Actual recorded repetitions (per set if weighted)'}</label><input id="practice-value" type="number" inputMode={movement.unit === 'seconds' ? 'decimal' : 'numeric'} min={movement.unit === 'seconds' ? '0.01' : '1'} step={movement.unit === 'seconds' ? 'any' : '1'} required value={value} onChange={event => setValue(event.target.value)} />
          {active && movement.unit === 'seconds' && canSave && quality !== 'Stopped due to discomfort' && <ObservationStopwatch key={`${selected}-${clockVersion}`} onUse={seconds => setValue(String(seconds))} />}
          {movement.unit === 'weighted' && <><label htmlFor="practice-weight">Additional resistance (kg)</label><input id="practice-weight" type="number" inputMode="decimal" min="0.01" step="any" required value={weight} onChange={event => setWeight(event.target.value)} /><label htmlFor="practice-sets">Recorded sets with the same result</label><input id="practice-sets" type="number" inputMode="numeric" min="1" step="1" required value={sets} onChange={event => setSets(event.target.value)} /></>}
          <label htmlFor="practice-quality">Technique observation (optional)</label><select id="practice-quality" value={quality} onChange={event => setQuality(event.target.value as PracticeQuality)}>{practiceQuality.map(item => <option key={item}>{item}</option>)}</select>
          {quality === 'Stopped due to discomfort' && <p role="status">Stop the uncomfortable movement; seek appropriate guidance before resuming. There is no need to complete or repeat a set to log a result.</p>}
          <label htmlFor="practice-notes">Notes (optional)</label><textarea id="practice-notes" maxLength={500} rows={3} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Assistance, tempo, technique or comfort" />
          <button className="button-primary" type="submit">{busy ? 'Saving…' : 'Save practice result'}</button>
          <button className="button-secondary" type="button" onClick={() => void saveDraft()}>Save draft</button>
          {draft && <button className="button-secondary" type="button" onClick={() => void saveDraft(true)}>Discard saved draft</button>}
          <p className="journey-caption">Save a draft before leaving if you want to preserve unfinished edits. A draft is not a completed observation.</p>
        </fieldset>
        {!canSave && <p role="status">Local saving is unavailable. Resolve the storage notice before recording.</p>}
        {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
      </form>
    </section>
    <section className="panel journey-panel"><div className="eyebrow">PRACTICE HISTORY</div><h2>Recorded observations.</h2><div className="journey-form"><label htmlFor="practice-filter">Filter by movement</label><select id="practice-filter" value={filter} onChange={event => { setFilter(event.target.value as SkillId | 'all'); setLimit(10) }}><option value="all">All movements</option>{skillMovements.map(skill => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</select></div>
      {history.length === 0 ? <p>No practice results recorded for this selection.</p> : <><p>{history.length} {history.length === 1 ? 'observation' : 'observations'}. Results do not indicate readiness for a more demanding skill.</p><div className="journey-movements">{history.slice(0,limit).map(record => <article className="journey-movement" key={record.id}><strong>{getSkill(record.skillId)?.name}</strong><span>{describeSkillBaseline(record)} · Logged {new Date(record.recordedAt).toLocaleString()}</span><span>{record.quality}</span>{record.notes && <p>{record.notes}</p>}</article>)}</div>{history.length > limit && <button type="button" className="button-secondary" onClick={() => setLimit(current => current + 10)}>Show more</button>}</>}
    </section>
  </>
}

function ObservationStopwatch({ onUse }: { onUse: (seconds: number) => void }) {
  const [clock, setClock] = useState(emptyObservationClock)
  const running = clock.runningSince !== null
  const seconds = observationSeconds(clock)
  useEffect(() => {
    if (!running) return
    function pauseWhenHidden() {
      if (document.visibilityState === 'hidden') {
        const now = performance.now()
        setClock(current => pauseObservationClock(current, now))
      }
    }
    const interval = window.setInterval(() => {
      const now = performance.now()
      const hidden = document.visibilityState === 'hidden'
      setClock(current => hidden ? pauseObservationClock(current, now) : sampleObservationClock(current, now))
    }, 200)
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', pauseWhenHidden) }
  }, [running])
  function toggle() {
    const now = performance.now()
    if (document.visibilityState === 'hidden') return
    setClock(current => current.runningSince === null ? startObservationClock(current, now) : pauseObservationClock(current, now))
  }
  return <div className="journey-clock" role="group" aria-label="Optional observation stopwatch">
    <strong>Optional observation stopwatch</strong>
    <p className="journey-caption">For an observer to record elapsed time during existing practice. No duration target. Stop whenever needed; do not handle the device during a movement.</p>
    <output aria-label="Observed elapsed seconds" aria-live="off">{seconds.toFixed(2)} s</output>
    <div className="journey-clock-actions">
      <button type="button" className="button-secondary" onClick={toggle}>{running ? 'Pause stopwatch' : clock.elapsedMs > 0 ? 'Resume stopwatch' : 'Start stopwatch'}</button>
      <button type="button" className="button-secondary" disabled={!running && clock.elapsedMs === 0} onClick={() => setClock(emptyObservationClock)}>Reset stopwatch</button>
      <button type="button" className="button-secondary" disabled={running || seconds < 0.01} onClick={() => { onUse(seconds); setClock(emptyObservationClock) }}>Use elapsed time</button>
    </div>
    <p className="journey-caption">Pauses when the page is hidden. Use elapsed time to replace the seconds field, then save your result or draft. Untransferred time is not saved when leaving the practice view or changing movements.</p>
  </div>
}
