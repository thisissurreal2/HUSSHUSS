import { useEffect, useMemo, useRef, useState } from 'react'
import { completeExtraSession, createExtrasDraft, extraCategories, getCategoryExercises, getExtraExercise, type ExtrasDraft, type ExtraCategoryId, type ExtraSessionRecord } from './extras'
import { mascots } from './mascots'

export function ExtrasPage({ sessions, draft, onSaveDraft, onSave, onBack, favourites, onToggleFavourite, initialCategory }: { sessions: ExtraSessionRecord[]; draft: ExtrasDraft | null; onSaveDraft: (draft: ExtrasDraft | null, expectedId: string | null) => Promise<void>; onSave: (id: string) => Promise<void>; onBack: () => void; favourites: string[]; onToggleFavourite: (id: string) => void; initialCategory?: ExtraCategoryId | null }) {
  const [category, setCategory] = useState<ExtraCategoryId | null>(initialCategory ?? null)
  const [selected, setSelected] = useState<string[]>(() => initialCategory ? getCategoryExercises(initialCategory).map(item => item.id) : [])
  const [opened, setOpened] = useState(false)
  const [done, setDone] = useState<ExtraSessionRecord | null>(null)
  const [showPicker, setShowPicker] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [customRest, setCustomRest] = useState('90')
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    if (deadline === null) return
    const interval = window.setInterval(() => setClock(Date.now()), 250)
    return () => window.clearInterval(interval)
  }, [deadline])
  const active = opened ? draft?.session : null
  const exerciseIndex = draft?.exerciseIndex ?? 0
  const paused = draft?.paused ?? true
  const remaining = deadline === null ? draft?.remainingSeconds ?? 90 : Math.max(0, Math.ceil((deadline - clock) / 1000))
  const activeExercise = active?.exercises[exerciseIndex]
  const detail = activeExercise ? getExtraExercise(activeExercise.exerciseId) : undefined
  const completedUnits = draft?.session.exercises.reduce((sum, item) => sum + item.units.filter(unit => unit.completed).length, 0) ?? 0
  const totalUnits = draft?.session.exercises.reduce((sum, item) => sum + item.units.length, 0) ?? 0
  const history = useMemo(() => sessions.filter(session => session.status === 'completed').sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)), [sessions])

  async function save(action: () => Promise<void>, success?: () => void) {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    setError(null)
    try { await action(); success?.() }
    catch (cause) { setDeadline(null); setError(cause instanceof Error ? cause.message : 'Extras could not be saved. Your last saved draft is preserved. Please try again.') }
    finally { saving.current = false; setBusy(false) }
  }
  function begin(ids: string[]) {
    if (!ids.length || draft) return
    void save(() => onSaveDraft(createExtrasDraft(ids), null), () => { setOpened(true); setDone(null); setShowPicker(null); setDeadline(null) })
  }
  function changeDraft(change: Partial<ExtrasDraft>, success?: () => void) {
    if (!draft) return
    void save(() => onSaveDraft({ ...draft, remainingSeconds: remaining, ...change }, draft.session.id), success)
  }
  function markUnit() {
    if (!draft || !active || !activeExercise || activeExercise.units.every(unit => unit.completed)) return
    const next = { ...active, exercises: active.exercises.map((item, index) => index !== exerciseIndex ? item : { ...item, units: item.units.map((unit, unitIndex) => unitIndex === item.units.findIndex(entry => !entry.completed) ? { ...unit, completed: true } : unit) }) }
    const nextIndex = next.exercises[exerciseIndex].units.every(unit => unit.completed) ? Math.min(exerciseIndex + 1, next.exercises.length - 1) : exerciseIndex
    changeDraft({ session: next, exerciseIndex: nextIndex, remainingSeconds: draft.restSeconds }, () => {
      const now = Date.now(); setClock(now); setDeadline(completedUnits + 1 < totalUnits ? now + draft.restSeconds * 1000 : null)
    })
  }
  function finish() {
    if (!active || !completedUnits) return
    setDeadline(null)
    const record = completeExtraSession(active)
    void save(() => onSave(active.id), () => setDone(record))
  }
  function discard() {
    if (!draft || !window.confirm('Discard this unfinished extra session? Saved work units will be removed and no XP will be awarded.')) return
    void save(() => onSaveDraft(null, draft.session.id), () => { setOpened(false); setDeadline(null) })
  }
  const feedback = <div aria-live="polite">{busy ? <p>Saving Extras…</p> : error ? <p role="alert">{error}</p> : draft ? <p className="performance-note">{completedUnits} / {totalUnits} work units saved. You can leave and resume later.</p> : null}</div>

  if (done) return <section className="extras-completion panel">
    <div className="eyebrow">HUSHHUSS // EXTRA SESSION CLEARED</div>
    <img src={mascots.workout} alt="SpongeBob celebrating a completed session" />
    <h1>EXTRA WORK<br/>DONE.</h1>
    <p>{done.xpEarned} XP earned · {done.exercises.reduce((sum, item) => sum + item.units.filter((unit) => unit.completed).length, 0)} work units completed.</p>
    <button className="button-primary" onClick={() => { setDone(null); setOpened(false); setCategory(null) }}>Back to EXTRAS</button>
    <button className="button-secondary" onClick={onBack}>Back to Plan</button>
  </section>

  if (active && detail && activeExercise) {
    const nextUnit = activeExercise.units.findIndex((unit) => !unit.completed)
    return <div className="extras-page">
      <div className="page-heading"><div><div className="eyebrow">HUSHHUSS // OPTIONAL TRAINING</div><h1>Extra session.</h1><p className="page-subtitle">Your progress is saved after each change. Returning pauses the rest timer.</p></div><button className="button-secondary" disabled={busy} onClick={discard}>Discard</button></div>
      {feedback}<fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}><section className="extras-session-panel panel">
        <div className="extras-session-progress"><span>{completedUnits} / {totalUnits} WORK UNITS</span><span>{Math.round((completedUnits / Math.max(1,totalUnits))*100)}%</span></div>
        <div className="extras-progress-track"><span style={{ width: `${(completedUnits / Math.max(1,totalUnits))*100}%` }}/></div>
        <div className="eyebrow">EXERCISE {exerciseIndex + 1} / {active.exercises.length}</div>
        <h2>{detail.name}</h2>
        <div className="extras-prescription"><strong>{detail.prescription}</strong><span>{detail.restSeconds}s rest · {detail.difficulty}</span></div>
        <p className="performance-note">Safety: {detail.safety}</p>
        <div className="extras-work-units">{activeExercise.units.map((unit, index) => <span key={unit.id} className={unit.completed ? 'complete' : ''}>{unit.completed ? '✓' : `0${index + 1}`}</span>)}</div>
        {paused ? <p className="extras-paused">SESSION PAUSED</p> : <p className="performance-note">Complete one prescribed set, interval, round or hold at a time. Rest as needed.</p>}
        <div className="extras-actions">
          <button className="button-primary" disabled={paused || nextUnit < 0} onClick={markUnit}>Complete work unit</button>
          <button className="button-secondary" onClick={() => changeDraft({ paused: !paused }, () => setDeadline(null))}>{paused ? 'Resume' : 'Pause'}</button>
          <button className="button-secondary" onClick={() => changeDraft({ exerciseIndex: Math.min(exerciseIndex + 1, active.exercises.length - 1) })}>Skip exercise</button>
        </div>
        <details className="gym-disclosure extras-technique">
          <summary>Exercise instructions</summary>
          <p>{detail.purpose}</p>
          <ol>{detail.instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}</ol>
          <p className="performance-note">Equipment: {detail.equipment} · Muscles: {Object.keys(detail.muscles).join(', ')}</p>
        </details>
        <section className="rest-timer panel gym-timer" aria-label="Extras rest timer">
          <div className="timer-topline"><h3>Rest timer</h3><div className="timer-display" role="timer">{String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</div></div>
          <div className="timer-controls">
            <button className="timer-main-button" disabled={remaining === 0} onClick={() => changeDraft({}, () => { const now = Date.now(); setClock(now); setDeadline(deadline === null ? now + remaining * 1000 : null) })}>{deadline !== null && remaining > 0 ? 'Pause rest' : 'Start rest'}</button>
            <button className="timer-reset-button" onClick={() => changeDraft({ remainingSeconds: draft!.restSeconds }, () => setDeadline(null))}>Reset rest</button>
            <button className="timer-reset-button" onClick={() => changeDraft({ remainingSeconds: 0 }, () => setDeadline(null))}>Skip rest</button>
          </div>
          <details className="gym-disclosure"><summary>Rest duration</summary><div className="timer-presets">{[30,60,90,120,180].map(seconds => <button key={seconds} aria-pressed={draft!.restSeconds === seconds} onClick={() => changeDraft({ restSeconds: seconds, remainingSeconds: seconds }, () => setDeadline(null))}>{seconds}s</button>)}</div><div className="timer-adjustments">{[-30,-15,15,30].map(delta => <button key={delta} onClick={() => changeDraft({ remainingSeconds: Math.max(0, Math.min(600, remaining + delta)) }, () => setDeadline(null))}>{delta > 0 ? '+' : ''}{delta}s</button>)}</div><form className="timer-custom-form" onSubmit={event => { event.preventDefault(); const seconds = Number(customRest); if (Number.isInteger(seconds) && seconds >= 15 && seconds <= 600) changeDraft({ restSeconds: seconds, remainingSeconds: seconds }, () => setDeadline(null)) }}><label>Seconds<input aria-label="Extras custom rest seconds" type="number" min="15" max="600" value={customRest} onChange={event => setCustomRest(event.currentTarget.value)} /></label><button type="submit">Set custom</button></form></details>
          <p className="timer-note">Extras timer runs here independently. Returning restores the last saved rest time, paused.</p>
        </section>
        <button className="extras-finish-link" disabled={!completedUnits} onClick={finish}>Finish and save completed work</button>
      </section></fieldset>
    </div>
  }

  return <div className="extras-page">
    <div className="page-heading"><div><div className="eyebrow">HUSHHUSS // ATHLETIC UNDERGROUND</div><h1>EXTRAS.</h1><p className="page-subtitle">Optional supplementary work. Your weekday gym plan never depends on this.</p></div><button className="button-secondary" onClick={onBack}>Back to Plan</button></div>
    {feedback}
    {draft ? <section className="performance-panel panel"><div className="eyebrow">UNFINISHED EXTRA SESSION</div><h2>Continue when you want.</h2><p>{draft.session.exercises.length} selected exercises · {completedUnits} / {totalUnits} work units saved.</p><p>Resume at exercise {draft.exerciseIndex + 1}. Rest timer stays paused.</p><div className="extras-actions"><button className="button-primary" disabled={busy} onClick={() => changeDraft({ paused: false }, () => { setOpened(true); setDeadline(null) })}>Resume Extras</button><button className="button-secondary" disabled={busy} onClick={discard}>Discard draft</button></div></section> : <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    {!category ? <>
      <div className="extras-category-grid">{extraCategories.map((item, index) => <button className="extras-category panel" key={item.id} onClick={() => { setCategory(item.id); setSelected(getCategoryExercises(item.id).map((exercise) => exercise.id)) }}><span className="extras-index">0{index + 1}</span><h2>{item.name}</h2><p>{item.description}</p><span className="extras-duration">{item.duration} <b>→</b></span></button>)}</div>
      <section className="performance-panel panel"><div className="eyebrow">FAVOURITES</div><div className="extras-favourite-list">{favourites.length ? favourites.map((id) => { const item = getExtraExercise(id)!; return <button key={id} onClick={() => begin([id])}>{item.name} →</button> }) : <p className="performance-note">Favourite exercises to build a quick-start list.</p>}</div></section>
      <section className="performance-panel panel"><div className="eyebrow">PREVIOUS EXTRA SESSIONS</div>{history.length ? history.slice(0,8).map((session) => <div className="extras-history-row" key={session.id}><span>{new Date(session.completedAt ?? session.startedAt).toLocaleDateString()}</span><strong>{session.exercises.length} exercises</strong><b>+{session.xpEarned} XP</b></div>) : <p className="performance-note">No completed extra sessions yet. That's completely fine.</p>}</section>
    </> : <>
      <button className="extras-back-link" onClick={() => setCategory(null)}>← ALL CATEGORIES</button>
      <section className="performance-panel panel"><div className="eyebrow">CATEGORY ROUTINE</div><h2>{extraCategories.find((item) => item.id === category)?.name}</h2><p className="performance-note">Choose the full suggested routine or select just one or two exercises.</p>
        {getCategoryExercises(category).map((item) => <div className="extras-exercise-row" key={item.id}><label><input type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current,item.id] : current.filter((id) => id !== item.id))}/><span><strong>{item.name}</strong><small>{item.prescription} · {item.equipment}</small></span></label><button aria-label={`${favourites.includes(item.id) ? 'Remove' : 'Add'} ${item.name} ${favourites.includes(item.id) ? 'from' : 'to'} favourites`} onClick={() => onToggleFavourite(item.id)}>{favourites.includes(item.id) ? '★' : '☆'}</button><button onClick={() => setShowPicker(showPicker === item.id ? null : item.id)}>Details</button>{showPicker === item.id && <p className="extras-detail-copy">{item.purpose} {item.instructions.join(' ')} Prescription: {item.prescription}. Rest: {item.restSeconds}s. Difficulty: {item.difficulty}. Equipment: {item.equipment}. Muscles: {Object.keys(item.muscles).join(', ')}. Safety: {item.safety}</p>}</div>)}
        <div className="extras-actions"><button className="button-secondary" onClick={() => setSelected(getCategoryExercises(category).map((item) => item.id))}>Select all</button><button className="button-primary" disabled={selected.length === 0} onClick={() => begin(selected)}>Start selected ({selected.length})</button></div>
      </section>
    </>}
    </fieldset>}
  </div>
}
