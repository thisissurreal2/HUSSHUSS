import { useEffect, useRef, useState, type Ref } from 'react'
import type { AppData } from './workoutStorage'
import {
  dateKey, elapsed, finishSession, handstands, initialIso, isoDay, isoOffset,
  isoTemplates, pauseSession, pauseTimer, scheduledEntry, sessionProgress, setPart, startSession,
  type Entry, type IsoData, type Movement, type PartLog, type Session, type Timer,
} from './isotefleData'
import { canRescheduleIso, editableIsoEntry, getIsoRecommendation, isoEntriesOn } from './isoRecommendations'
import { getSkillTrainingContext } from './skillTrainingContext'
import './isotefle.css'

type Save = (change: (data: IsoData) => IsoData, committed?: boolean) => Promise<boolean>
const symptomKey = 'husshuss.iso.symptom-day'
let inMemorySymptomDay: string | null = null

function readSymptomDay() {
  try { return sessionStorage.getItem(symptomKey) }
  catch { return inMemorySymptomDay }
}
const dateLabel = (date: string) => isoDay(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const label = (m: Movement) => `${m.min === m.max ? m.min : m.min + '–' + m.max} ${m.unit === 'reps' ? 'reps' : 'sec'}${m.parts.length > 1 ? ' per side' + (m.parts.length === 4 ? ' and direction' : '') : ''}`
const performance = (p: PartLog, m: Movement) => p.value === null ? 'Unlogged' :
  `${p.value} ${m.unit === 'reps' ? 'reps' : 'sec'}${p.load !== null ? ' · ' + p.load + ' kg' : ''}${p.resistance ? ' · ' + p.resistance : ''}`

export function IsoTeFlePage({ data, now, onChange }: {
  data: AppData
  now: Date
  onChange: (change: (current: AppData) => AppData, displayAfterSave?: boolean) => Promise<boolean>
}) {
  const [lastEndedAt, setLastEndedAt] = useState(0)
  // A session may be recorded between the app clock's minute ticks.
  const observedAt = new Date(Math.max(now.getTime(), lastEndedAt))
  const today = dateKey(observedAt)
  const iso = data.isoTeFle ?? initialIso()
  const [view, setView] = useState<'today' | 'week' | 'history'>('today')
  const [running, setRunning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [planning, setPlanning] = useState<Entry | null>(null)
  const [moveDate, setMoveDate] = useState('')
  const [ready, setReady] = useState(false)
  const [comparison, setComparison] = useState('')
  const [symptomDay, setSymptomDay] = useState(readSymptomDay)
  const [resting, setResting] = useState(false)
  const runnerHeading = useRef<HTMLHeadingElement>(null)
  const planHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (planning) planHeading.current?.focus() }, [planning])
  useEffect(() => { if (running) runnerHeading.current?.focus() }, [running])
  const symptoms = symptomDay === today
  const recommendation = getIsoRecommendation(data, iso, observedAt, symptoms)
  const recordedDays = view === 'today' && !running ? getSkillTrainingContext(data, observedAt).days.filter(
    day => day.gym.length || day.iso.length || day.observations.length,
  ) : []
  const todayPlan = recommendation.entry
  const monday = isoOffset(today, -((isoDay(today).getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => isoOffset(monday, i))
  const since = iso.since || today

  function reportSymptoms(reported: boolean) {
    const day = reported ? today : null
    inMemorySymptomDay = day
    setSymptomDay(day)
    if (reported) setReady(false)
    try {
      if (day) sessionStorage.setItem(symptomKey, day)
      else sessionStorage.removeItem(symptomKey)
    } catch { /* The in-memory report still applies while the app stays open. */ }
  }

  const save: Save = async (change, committed) => {
    setNotice('')
    const ok = await onChange(current => {
      const previous = current.isoTeFle ?? initialIso()
      const next = change(previous)
      return previous === next ? current : { ...current, isoTeFle: { ...next, since: next.since || today } }
    }, committed)
    if (!ok) setNotice('This IsoTeFle change could not be saved. Check the local data notice before continuing.')
    return ok
  }

  async function begin(entry: Entry) {
    if (busy || recommendation.symptomReport || entry.date !== today || !editableIsoEntry(entry, iso)) return
    setBusy(true)
    const ok = await save(current => current.active || !editableIsoEntry(entry, current)
      ? current : { ...current, active: startSession(entry, current.level) }, true)
    if (ok) { setRunning(true); setPlanning(null) }
    setBusy(false)
  }

  function updateActive(change: (value: Session) => Session, committed = false) {
    return save(current => current.active && current.active.id === iso.active?.id
      ? { ...current, active: change(current.active) } : current, committed)
  }

  async function closeSession() {
    if (!iso.active || busy) return
    const record = finishSession(iso.active)
    if (!window.confirm(record ? 'Save this session with the work you logged?' : 'End this session without a training record?')) return
    setBusy(true)
    const id = iso.active.id
    if (await save(current => {
      if (current.active?.id !== id) return current
      const latest = finishSession(current.active, record?.endedAt)
      return { ...current, active: null, history: latest ? [latest, ...current.history] : current.history }
    }, true)) {
      if (record) setLastEndedAt(record.endedAt)
      setRunning(false)
      setView(record ? 'history' : 'today')
    }
    setBusy(false)
  }

  function plan(entry: Entry) {
    setPlanning(entry)
    setMoveDate(today)
  }

  function reschedule(entry: Entry) {
    if (busy || !moveDate) return
    if (!canRescheduleIso(entry, moveDate, today, iso)) {
      setNotice('Choose an open training day. Leave a day between conditioning sessions and keep Wednesday and Sunday for rest.')
      return
    }
    if (!window.confirm(`Move ${isoTemplates[entry.template].name} to ${dateLabel(moveDate)}?`)) return
    void save(current => canRescheduleIso(entry, moveDate, today, current)
      ? { ...current, changes: [...current.changes.filter(item => item.id !== entry.id), { ...entry, date: moveDate }] }
      : current, true).then(ok => { if (ok) setPlanning(null) })
  }

  function skip(entry: Entry) {
    if (busy || !editableIsoEntry(entry, iso) || !window.confirm('Skip this planned session? No make-up is required.')) return
    void save(current => editableIsoEntry(entry, current)
      ? { ...current, changes: [...current.changes.filter(item => item.id !== entry.id), { ...entry, skipped: true }] }
      : current, true).then(ok => { if (ok) setPlanning(null) })
  }

  const labelFor = (entry: Entry) => iso.history.find(r => r.id === entry.id)?.status
    ?? (iso.active?.id === entry.id ? 'In progress' : entry.skipped ? 'Skipped' : entry.date < today ? 'Not logged' : 'Planned')
  const entriesOn = (day: string) => isoEntriesOn(day, iso)
  const missed = [...new Map([...Array.from({ length: 14 }, (_, i) => scheduledEntry(isoOffset(today, -i - 1), iso.changes)), ...iso.changes]
    .filter((entry): entry is Entry => Boolean(entry && entry.original >= since && labelFor(entry) === 'Not logged'))
    .map(entry => [entry.id, entry])).values()]
  const weekHistory = iso.history.filter(record => days.includes(dateKey(new Date(record.endedAt))))
  const historyMonths = new Map<string, IsoData['history']>()
  for (const record of [...iso.history].sort((a, b) => b.endedAt - a.endedAt)) {
    const month = dateKey(new Date(record.endedAt)).slice(0, 7)
    const group = historyMonths.get(month) ?? []
    group.push(record)
    historyMonths.set(month, group)
  }
  const comparing = iso.history.find(record => record.id === comparison)
  const comparableRecords = iso.history.filter(record => iso.history.some(previous =>
    previous.endedAt < record.endedAt && previous.entry.template === record.entry.template))
  const comparisonRows = comparing?.exercises.flatMap(ex => {
    const previous = iso.history.filter(record => record.endedAt < comparing.endedAt && record.entry.template === comparing.entry.template
      && record.exercises.some(item => item.movement.id === ex.movement.id))
      .sort((a, b) => b.endedAt - a.endedAt)[0]
    const old = previous?.exercises.find(item => item.movement.id === ex.movement.id)
    return old && previous ? [{ ex, old, previous }] : []
  }) ?? []

  return <section className="isotefle-page iso-rebuild">
    <header className="page-heading isotefle-heading">
      <div><h1>IsoTeFle</h1><p className="page-subtitle">Optional conditioning and mobility</p></div>
    </header>
    {notice && <p className="isotefle-error" role="alert">{notice}</p>}
    {iso.active && running ? <Runner session={iso.active} history={iso.history} save={updateActive} busy={busy}
      headingRef={runnerHeading} symptoms={recommendation.symptomReport}
      onEnd={closeSession} onLeave={async () => {
        if (await updateActive(current => current.pausedAt === null ? pauseSession(current) : current, true)) setRunning(false)
      }} /> : <>
      {view === 'today' && <section className="panel iso-panel iso-recommendation" aria-labelledby="iso-suggestion">
        <span className="eyebrow">SUGGESTED NEXT STEP</span>
        <h2 id="iso-suggestion">{resting && !recommendation.symptomReport ? 'Rest today' : recommendation.title}</h2>
        <p>{resting && !recommendation.symptomReport ? 'The plan stays in place. There is nothing to make up.' : recommendation.reason}</p>
        {recommendation.evidence[0] && <p>{recommendation.evidence[0]}</p>}
        <div className="iso-actions">
          {!resting && !iso.active && !recommendation.symptomReport && todayPlan &&
            <button className="button-secondary" type="button" onClick={() => plan(todayPlan)}>
              {recommendation.kind === 'rest' || recommendation.kind === 'gentle' ? 'Review or defer plan' : 'Review today’s plan'}
            </button>}
          {!recommendation.symptomReport && <button className={resting ? 'button-secondary' : 'button-text'} type="button" onClick={() => {
            setResting(!resting)
            setPlanning(null)
          }}>{resting ? 'See options' : 'Rest today'}</button>}
        </div>
        {!resting && !iso.active && recommendation.alternatives.map(entry => (
          <button className="button-secondary iso-alternative" key={entry.id} type="button" onClick={() => plan(entry)}>
            Review mobility · {isoTemplates[entry.template].name}
          </button>
        ))}
        <label className="iso-symptom"><input type="checkbox" checked={symptoms} onChange={event => reportSymptoms(event.currentTarget.checked)} />
          I have pain or an injury concern today
        </label>
        <details className="gym-disclosure">
          <summary>Why this suggestion?</summary>
          {recommendation.evidence.length > 1 && <ul>{recommendation.evidence.slice(1).map(item => <li key={item}>{item}</li>)}</ul>}
          {!recommendation.evidence.length && <p>No relevant activity or recovery records were found for today or yesterday.</p>}
          {recommendation.plans.length > 0 && <p>Possible overlap in the reference gym plan: {recommendation.plans.join('; ')}. Planned work is separate from logged work.</p>}
          <p>HUSHHUSS has no football log. Notes are not interpreted by recommendations.</p>
        </details>
        <p className="iso-uncertainty">{recommendation.uncertainty}</p>
      </section>}
      {iso.active && <section className="panel iso-panel iso-resume">
        <div><span className="eyebrow">UNFINISHED SESSION</span><h2>{isoTemplates[iso.active.entry.template].name}</h2>
          <p>{sessionProgress(iso.active).done} of {sessionProgress(iso.active).total} entries logged</p></div>
        <button type="button" className="button-secondary" disabled={busy} onClick={async () => {
          if (recommendation.symptomReport && iso.active?.pausedAt === null &&
            !await updateActive(current => pauseSession(current), true)) return
          setRunning(true)
        }}>{recommendation.symptomReport ? 'View saved work' : iso.active.pausedAt === null ? 'Open saved session' : 'Open paused session'}</button>
      </section>}
      <nav className="isotefle-view-tabs" aria-label="IsoTeFle views">
        {([['today', 'Suggestion'], ['week', 'Weekly plan'], ['history', 'History & progress']] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} className={view === id ? 'selected' : ''}
            onClick={() => { setPlanning(null); setView(id) }}>{label}</button>
        ))}
      </nav>
      {view === 'today' && recordedDays.length > 0 && <details className="panel iso-panel gym-disclosure iso-secondary">
        <summary>Recorded activity · last 7 days</summary>
        <p>Only logged activity appears here. Skill observations can describe the same activity as a session.</p>
        <ul className="iso-plan">{recordedDays.map(day => <li key={day.date}>
          <strong><time dateTime={day.date}>{dateLabel(day.date)}</time></strong>
          {day.gym.length > 0 && <span>Gym · {day.gym.join(', ')}</span>}
          {day.iso.length > 0 && <span>IsoTeFle · {day.iso.join(', ')}</span>}
          {day.observations.length > 0 && <span>Skill observations · {day.observations.join(', ')}</span>}
        </li>)}</ul>
      </details>}
      {planning && <section className="panel iso-panel" aria-label="Session plan">
        <div className="iso-split"><h2 ref={planHeading} tabIndex={-1}>{isoTemplates[planning.template].name}</h2>
          <button className="button-secondary" onClick={() => setPlanning(null)}>Close plan</button></div>
        <p>{dateLabel(planning.date)} · {isoTemplates[planning.template].kind}. Optional practice.</p>
        <p>{isoTemplates[planning.template].kind === 'Conditioning'
          ? 'Start around 6–8/10 effort with 45–90 seconds between working sets. Increase duration, load or difficulty one at a time.'
          : 'Breathe steadily, stay in a comfortable range and rest between movements as needed.'}</p>
        {recommendation.symptomReport && <p>Keep this plan for another time if you have pain or an injury concern.</p>}
        <div className="iso-actions">
          {planning.date === today && !recommendation.symptomReport && !iso.active &&
            <button type="button" className="button-primary" disabled={busy} onClick={() => void begin(planning)}>Start session</button>}
          <button type="button" className="button-secondary" onClick={() => setPlanning(null)}>Decide later</button>
          <button className="button-text" type="button" disabled={busy} onClick={() => skip(planning)}>Skip session</button>
        </div>
        <div className="iso-actions">
          <label>Move to <input type="date" min={today} value={moveDate} onChange={event => setMoveDate(event.currentTarget.value)} /></label>
          <button className="button-secondary" type="button" disabled={busy} onClick={() => reschedule(planning)}>Reschedule</button>
        </div>
        <ol className="iso-plan">{isoTemplates[planning.template].movements.map(m => m.id === 'wall-plank' ? handstands[iso.level - 1] : m)
          .map(m => <li key={m.id}><span>{m.sets} {isoTemplates[planning.template].kind === 'Mobility' ? 'rounds' : 'sets'} · {label(m)}</span><strong>{m.name}</strong></li>)}</ol>
      </section>}
      {view === 'week' ? <>
        <section className="panel iso-panel iso-week"><h2>Reference week</h2><p>Plans and logs are separate. Optional sessions can be left unlogged.</p>
          {days.map(day => <div key={day} className={`iso-day ${day === today ? 'iso-today' : ''}`}>
            <time dateTime={day}>{dateLabel(day)}{day === today ? ' · Today' : ''}</time>
            {entriesOn(day).length === 0 && <span>{scheduledEntry(day, iso.changes) ? 'Session moved' : 'Rest'}</span>}
            {entriesOn(day).map(entry => <div className="iso-day-entry" key={entry.id}>
              <div><strong>{isoTemplates[entry.template].name}</strong>
                <small>{isoTemplates[entry.template].kind} <span className="iso-day-status">{labelFor(entry)}</span></small></div>
              {(labelFor(entry) === 'Planned' || labelFor(entry) === 'Not logged') &&
                <button className="button-secondary" type="button" onClick={() => plan(entry)}>{entry.date === today ? 'Review session' : 'View plan'}</button>}
            </div>)}
          </div>)}
        </section>
        {missed.length > 0 && <details className="panel iso-panel gym-disclosure iso-secondary"><summary>Earlier unlogged plans · {missed.length}</summary>
          {missed.map(entry => <div key={entry.id} className="iso-split">
            <span>{dateLabel(entry.date)} · {isoTemplates[entry.template].name}</span>
            <button className="button-secondary" type="button" onClick={() => plan(entry)}>Review</button>
          </div>)}
        </details>}
        <details className="panel iso-panel gym-disclosure iso-secondary">
          <summary>Wall handstand progression <span>Level {iso.level} of {handstands.length}</span></summary>
          <p>Prepare your wrists, push actively through the hands, elevate your shoulders and keep your ribs stacked over your pelvis. Stay at your current level or step down if your wrists or shoulders are uncomfortable.</p>
          <ol className="iso-plan">{handstands.map((m, i) => <li key={m.id}><span>{m.sets} sets · {label(m)}{iso.level === i + 1 ? ' · Current level' : ''}</span>
            <strong>{m.name}</strong>
            {iso.level !== i + 1 && <button className="button-secondary" disabled={i >= iso.level && (recommendation.symptomReport || !ready || i !== iso.level ||
              !iso.history.some(session => session.exercises.some(ex => ex.movement.id === handstands[iso.level - 1].id &&
                ex.rounds.every(round => round.every(p => p.done && (p.value ?? 0) >= handstands[iso.level - 1].min)))))}
              onClick={() => void save(current => ({ ...current, level: i + 1 }), true).then(ok => { if (ok) setReady(false) })}>Use level {i + 1}</button>}
          </li>)}</ol>
          <label><input type="checkbox" checked={ready} disabled={recommendation.symptomReport} onChange={event => setReady(event.currentTarget.checked)} /> My wrists and shoulders feel ready to progress</label>
          <small>Moving up requires all three sets at the current level’s minimum duration.</small>
        </details>
      </> : view === 'history' && <section className="panel iso-panel">
        <h2>History & progress</h2>
        <div className="iso-stats">
          <div><strong>{iso.history.filter(record => record.status === 'completed').length}</strong><span>Completed sessions</span></div>
          <div><strong>{weekHistory.filter(record => record.status === 'completed').length}</strong><span>Completed this week</span></div>
          <div><strong>{iso.history.filter(record => record.status === 'completed' && isoTemplates[record.entry.template].kind === 'Mobility').length}</strong><span>Mobility sessions</span></div>
          <div><strong>{iso.level}</strong><span>Handstand level</span></div>
        </div>
        <p>Compare recorded seconds, repetitions and resistance under similar conditions.</p>
        {iso.history.length === 0 ? <p>No new IsoTeFle sessions recorded yet.</p> : <>
          {comparableRecords.length ? <label className="iso-compare-control">Compare with the previous session of the same type <select value={comparison} onChange={event => setComparison(event.currentTarget.value)}>
            <option value="">Choose a session</option>{comparableRecords.map(record => <option key={record.id} value={record.id}>
              {dateLabel(dateKey(new Date(record.endedAt)))} · {isoTemplates[record.entry.template].name}</option>)}</select></label>
            : <p>Comparison is available once there are two logs for the same session type.</p>}
          {comparing && (comparisonRows.length ? comparisonRows.map(({ ex, old, previous }) =>
            <div className="iso-comparison" key={ex.movement.id}><strong>{ex.movement.name}</strong>
              <dl className="iso-comparison-values">
                <div><dt>Previous · {previous.status} · {dateLabel(dateKey(new Date(previous.endedAt)))}</dt><dd><ComparisonEntries exercise={old}/></dd></div>
                <div><dt>Selected · {comparing.status} · {dateLabel(dateKey(new Date(comparing.endedAt)))}</dt><dd><ComparisonEntries exercise={ex}/></dd></div>
              </dl></div>)
            : <p>No comparable prior movements recorded.</p>)}
          {Array.from(historyMonths, ([month, records]) => <section className="iso-history-month" key={month}>
            <h3>{isoDay(month + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
            {records.map(record => <details className="iso-history" key={record.id}><summary>
            <strong>{isoTemplates[record.entry.template].name}</strong>
            <span className="iso-session-meta"><time dateTime={new Date(record.endedAt).toISOString()}>{new Date(record.endedAt).toLocaleString()}</time>
              <b>{record.status === 'partial' ? 'Partial' : 'Completed'}</b><span>{clock(record.duration)}</span></span></summary>
            {record.exercises.map(ex => <div key={ex.movement.id} className="iso-comparison"><strong>{ex.movement.name}{ex.skipped ? ' · Skipped movement' : ''}</strong>
              {ex.rounds.map((round, i) => <span key={i}>{isoTemplates[record.entry.template].kind === 'Mobility' ? 'Round' : 'Set'} {i + 1} · {round.map((p, j) =>
                (ex.movement.parts.length > 1 ? ex.movement.parts[j] + ' ' : '') + performance(p, ex.movement)
                + (p.done ? ' ✓' : p.skipped || ex.skipped ? ' (skipped)' : ' (incomplete)')).join(' · ')}</span>)}
            </div>)}</details>)}
          </section>)}
        </>}
        <details className="iso-history iso-archive"><summary>Archived Jin Gu records</summary>
          <p>Read-only practice archive.</p>
          {data.activeJinGuSession && <p>Unfinished practice · {data.activeJinGuSession.date} · {data.activeJinGuSession.completedExerciseIds.length} movements completed</p>}
          {(data.jinGuSessions ?? []).map(item => <div className="iso-comparison" key={item.id}><strong>{item.date} · {item.status}</strong>
            <span>{clock(item.durationSeconds)} · {item.completedExerciseIds.length} completed · {item.skippedExerciseIds.length} skipped</span>{item.notes && <p>{item.notes}</p>}</div>)}
          {!data.activeJinGuSession && !data.jinGuSessions?.length && <p>No archived Jin Gu records.</p>}
        </details>
      </section>}
    </>}
  </section>
}

function summarize(ex: Session['exercises'][number]): string {
  const done = ex.rounds.flatMap(round => round.flatMap((part, i) => part.done
    ? [(ex.movement.parts.length > 1 ? ex.movement.parts[i] + ': ' : '') + performance(part, ex.movement)] : []))
  return done.length ? done.join(' · ') : 'No completed entries'
}

function ComparisonEntries({exercise}: {exercise: Session['exercises'][number]}) {
  const entries = exercise.rounds.flatMap((round,index)=>round.flatMap((part,side)=>part.done
    ? [<div className="iso-comparison-entry" key={`${index}:${side}`}><span>Set / round {index+1}{exercise.movement.parts.length>1 ? ` · ${exercise.movement.parts[side]}` : ''}</span><strong>{performance(part,exercise.movement)}</strong></div>] : []))
  return entries.length ? <>{entries}</> : <>No completed entries</>
}

function TimerControl({ title, timer, now, disabled, onChange, target, onLog }: {
  title: string; timer: Timer | null; now: number; disabled: boolean; onChange: (timer: Timer | null) => void
  target?: number; onLog?: (seconds: number) => void
}) {
  const seconds = Math.floor(elapsed(timer, now) / 1000)
  const running = timer != null && timer.startedAt !== null
  return <div className="isotefle-hold-timer iso-timer">
    <div><span className="eyebrow">{title}{target ? ' · ' + target + ' sec target' : ''}</span>
      <strong role="timer" aria-label={`${title} ${seconds} seconds elapsed`}>{clock(seconds)}</strong></div>
    <div className="iso-actions">
      <button type="button" className="button-secondary" disabled={disabled} onClick={() => {
        const time = Date.now()
        onChange(running ? pauseTimer(timer, time) : { key: timer?.key ?? 'current', accumulated: elapsed(timer, time), startedAt: time })
      }}>{running ? 'Pause' : timer ? 'Resume' : 'Start'} {title.toLowerCase()}</button>
      <button type="button" className="button-secondary" aria-label={`Reset ${title.toLowerCase()}`} disabled={disabled || !timer} onClick={() => onChange(null)}>Reset</button>
      {onLog && <button type="button" className="button-primary" disabled={disabled || seconds < 1} onClick={() =>
        onLog(Math.min(86_400, Math.floor(elapsed(timer, Date.now()) / 1000)))}>Log elapsed time</button>}
    </div>
  </div>
}

function Runner({ session, history, save, busy, onEnd, onLeave, headingRef, symptoms }: {
  session: Session; history: IsoData['history']; save: (change: (current: Session) => Session, committed?: boolean) => Promise<boolean>
  busy: boolean; onEnd: () => void; onLeave: () => void; headingRef: Ref<HTMLHeadingElement>; symptoms: boolean
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])
  const ex = session.exercises[session.index]
  const m = ex.movement
  const paused = session.pausedAt !== null
  const trainingDisabled = paused || busy || symptoms
  const template = isoTemplates[session.entry.template]
  const roundMode = template.kind === 'Mobility'
  const { round: roundIndex, part: partIndex } = session
  const key = `${session.index}:${roundIndex}:${partIndex}`
  const currentTimer = session.timer?.key === key ? session.timer : null
  const timedPart = ex.rounds[roundIndex][partIndex]
  const { done, total } = sessionProgress(session)
  const prev = history.find(record => record.exercises.some(item => item.movement.id === m.id && item.rounds.some(row => row.some(p => p.done))))
    ?.exercises.find(item => item.movement.id === m.id)
  const next = session.exercises[session.index + 1]
  function move(index: number, round = 0) {
    void save(current => ({ ...current, index, round, part: 0, timer: null }))
  }
  function edit(round: number, part: number, patch: Partial<PartLog>) {
    void save(current => current.index === session.index ? setPart(current, round, part, patch) : current)
  }

  return <section className="panel iso-panel isotefle-session">
    <div className="iso-split"><div><span className="eyebrow">{template.kind} · {dateLabel(session.entry.date)}</span><h2 ref={headingRef} tabIndex={-1}>{template.name}</h2></div>
      <div className="iso-actions">
        <button type="button" className="button-secondary" disabled={busy || (paused && symptoms)} onClick={() => {
          const time = Date.now()
          void save(current => current.pausedAt === null ? pauseSession(current, time) :
            { ...current, pausedAt: null, pausedMs: current.pausedMs + Math.max(0, time - current.pausedAt) }, true)
        }}>{paused ? 'Resume session' : 'Pause session'}</button>
        <button type="button" className="button-secondary" disabled={busy} onClick={onLeave}>Save & leave</button>
      </div>
    </div>
    {symptoms && <p>Keep this session paused. You can leave it saved or end it with the work already logged.</p>}
    <div className="iso-progress"><progress max={total} value={done} aria-label="Session progress" />
      <span>{done} of {total} logged · {Math.round(100 * done / total)}%{paused ? ' · Paused' : ''}</span></div>
    <details className="gym-disclosure iso-jump"><summary>Movements · {session.index + 1} of {session.exercises.length}</summary>
    <div className="isotefle-exercise-navigation" aria-label="Movements">
      {session.exercises.map((item, i) => <button key={item.movement.id} type="button" disabled={trainingDisabled}
        aria-label={item.movement.name + (item.skipped ? ', skipped' : item.rounds.every(round => round.every(p => p.done)) ? ', complete' : '')}
        aria-current={i === session.index ? 'step' : undefined} className={i === session.index ? 'current' : item.rounds.every(row => row.every(p => p.done)) ? 'done' : ''}
        onClick={() => move(i, roundMode ? roundIndex : 0)}><span>{i + 1}</span> {item.movement.name}</button>)}
    </div></details>
    <article className="session-exercise exercise-current iso-exercise">
      <span className="eyebrow">{m.focus} · {session.index + 1}/{session.exercises.length}{ex.skipped ? ' · Skipped' : ''}</span>
      <h3>{m.name}</h3>
      <p>{m.muscles} · {m.equipment}</p>
      <strong>{m.sets} {roundMode ? 'rounds' : 'sets'} · {label(m)}</strong>
      <p className="iso-safety">Breathe steadily. Stop if you feel joint or tendon pain.</p>
      {m.unit !== 'reps' && <p className="performance-note">Timing {roundMode ? 'round' : 'set'} {roundIndex + 1}{m.parts.length > 1 ? ' · ' + m.parts[partIndex] : ''}</p>}
      {m.unit !== 'reps' && <TimerControl title={m.unit === 'stretch' ? 'Stretch timer' : 'Hold timer'} timer={currentTimer}
        now={now} disabled={trainingDisabled || ex.skipped || Boolean(timedPart.skipped)} target={m.min}
        onChange={timer => void save(current => ({ ...current, timer: timer ? { ...timer, key } : null,
          rest: timer?.startedAt != null ? pauseTimer(current.rest, Date.now()) : current.rest }))}
        onLog={value => void save(current => ({
          ...setPart(current, roundIndex, partIndex, { value, done: true }), timer: null,
        }))} />}
      <a className="gym-rest-link iso-rest-link" href="#iso-rest-timer">Rest timer · {clock(Math.floor(elapsed(session.rest, now) / 1000))}</a>
      <details className="gym-disclosure iso-reference"><summary>Technique{prev ? ' and previous entries' : ''}</summary>
        <p>{m.cue}</p>{prev && <p>Previous · {summarize(prev)}</p>}
      </details>
      {ex.rounds.map((round, i) => <fieldset key={i} className="iso-round">
        <legend>{roundMode ? 'Round' : 'Set'} {i + 1}</legend>
        {round.map((p, j) => <div key={j} className={`iso-part ${p.done ? 'iso-done' : p.skipped ? 'iso-skipped' : ''}`}>
          {m.parts.length > 1 && <strong className="iso-side-name">{m.parts[j]}</strong>}
          {m.unit !== 'reps' && <button type="button" className="button-secondary"
            disabled={trainingDisabled || ex.skipped || p.skipped || (currentTimer !== null && (roundIndex !== i || partIndex !== j))}
          aria-pressed={roundIndex === i && partIndex === j} onClick={() => void save(current => ({ ...current, round: i, part: j }))}>Time entry</button>}
          <label>{m.unit === 'reps' ? 'Reps' : 'Seconds'}<input type="number" inputMode="numeric" min="1" max="86400"
            disabled={trainingDisabled || ex.skipped || p.skipped} value={p.value ?? ''} onChange={e => {
              const n = e.currentTarget.valueAsNumber
              if (e.currentTarget.value === '' || (Number.isInteger(n) && n >= 1 && n <= 86400)) edit(i, j, { value: Number.isNaN(n) ? null : n })
            }} /></label>
          {m.load && <label>Load (kg)<input type="number" inputMode="decimal" min="0" max="1000" step="any"
            disabled={trainingDisabled || ex.skipped || p.skipped} value={p.load ?? ''} onChange={e => {
              const n = e.currentTarget.valueAsNumber
              if (e.currentTarget.value === '' || (n >= 0 && n <= 1000)) edit(i, j, { load: Number.isNaN(n) ? null : n })
            }} /></label>}
          {m.equipment === 'Light band' && <label>Band resistance<input value={p.resistance} maxLength={80} disabled={trainingDisabled || ex.skipped || p.skipped}
            onChange={e => edit(i, j, { resistance: e.currentTarget.value })} /></label>}
          <button type="button" className={p.done ? 'button-primary' : 'button-secondary'} aria-pressed={p.done}
            disabled={trainingDisabled || ex.skipped || p.skipped || p.value === null} onClick={() => edit(i, j, { done: !p.done })}>{p.done ? 'Done ✓' : 'Mark done'}</button>
          {!p.done && <button type="button" className="button-text" disabled={trainingDisabled || ex.skipped
            || (currentTimer !== null && roundIndex === i && partIndex === j)}
            onClick={() => edit(i, j, { skipped: !p.skipped })}>{p.skipped ? 'Undo skip' : 'Skip entry'}</button>}
        </div>)}
      </fieldset>)}
      <div className="iso-actions">
        <button type="button" className="button-secondary" disabled={trainingDisabled} onClick={() => void save(current => ({
          ...current, timer: null, exercises: current.exercises.map((item, i) => i === current.index ? { ...item, skipped: !item.skipped } : item),
        }))}>{ex.skipped ? 'Undo skip' : 'Skip movement'}</button>
        {(next || (roundMode && roundIndex + 1 < m.sets)) && <button type="button" className="button-primary" disabled={trainingDisabled}
          onClick={() => next ? move(session.index + 1, roundMode ? roundIndex : 0) : move(0, roundIndex + 1)}>
          {next ? 'Next · ' + next.movement.name : 'Next round'}</button>}
      </div>
    </article>
    <div id="iso-rest-timer" tabIndex={-1}><TimerControl title="Rest timer" timer={session.rest} now={now} disabled={trainingDisabled}
      target={roundMode ? undefined : 60} onChange={rest => void save(current => ({ ...current, rest,
        timer: rest?.startedAt != null ? pauseTimer(current.timer, Date.now()) : current.timer }))} /></div>
    <button type="button" className="button-secondary" disabled={busy} onClick={onEnd}>{done === total ? 'Finish workout' : 'End session'}</button>
  </section>
}
