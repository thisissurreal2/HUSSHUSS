import { useViewPreference } from './viewPreferences'
import { RecordChart } from './RecordChart'
import { getExerciseSessionSummaries, getAnalyticsPersonalRecords, getRecordedWork, getCompletedSets } from './strengthAnalytics'
import { useState } from 'react'
import type { ActiveExercise, RecordedExercise, WorkoutRecord } from './workoutStorage'
import {
  formatDate,
  formatKg,
  formatRecordedSet,
  getExerciseOptions,
  getExercisePerformances,
  getHistoricalBestOneRepMax,
  getLiveEstimatedOneRepMax,
  getProgressionPlan,
  getExerciseCompletionFeedback,
  getStalledExercises,
  type ExercisePerformance,
} from './strengthAnalytics'

type Metric = 'estimated1RM' | 'volume' | 'topWeight' | 'reps' | 'sec' | 'm' | 'km'

const metricLabels: Record<Metric, string> = {
  estimated1RM: 'Estimated 1RM',
  volume: 'Volume load',
  topWeight: 'Top resistance',
  reps: 'Repetitions', sec: 'Hold time', m: 'Distance (m)', km: 'Distance (km)',
}

function getMetricValue(performance: ExercisePerformance, metric: Metric): number | null {
  if (metric === 'estimated1RM') return performance.estimatedOneRepMaxKg
  if (metric === 'volume') return performance.volumeKg
  if (metric === 'topWeight') return performance.topWeightKg
  const slots = 'slots' in performance ? performance.slots as RecordedExercise[] : [performance.exercise]
  const amounts = slots.map(getRecordedWork).filter(work => work.unit === metric && work.quantity > 0)
  return amounts.length ? amounts.reduce((sum, work) => sum + work.quantity, 0) : null
}

function formatMetric(value: number, metric: Metric): string {
  if (['reps','sec','m','km'].includes(metric)) return `${formatKg(value)} ${metric}`
  return metric === 'volume'
    ? `${Math.round(value).toLocaleString()} kg × reps`
    : `${formatKg(value)} kg`
}

function ProgressChart({
  performances,
  metric,
}: {
  performances: ExercisePerformance[]
  metric: Metric
}) {
  const points = performances.flatMap((performance) => {
    const value = getMetricValue(performance, metric)
    return value === null ? [] : [{ performance, value }]
  }).slice(-12)

  return <div className="strength-chart-wrap"><RecordChart label={metricLabels[metric]} unit={metric === 'volume' ? 'kg × reps' : ['reps','sec','m','km'].includes(metric) ? metric : 'kg'} records={points.map(point => ({id: point.performance.record.id, date: new Date(point.performance.record.completedAt).toISOString(), value: point.value, detail: point.performance.record.readinessAdjusted ? 'Readiness-adjusted session' : undefined}))}/></div>
}

function PerformanceSummary({
  performances,
  metric,
}: {
  performances: ExercisePerformance[]
  metric: Metric
}) {
  const values = performances
    .map((performance) => getMetricValue(performance, metric))
    .filter((value): value is number => value !== null)
  const latest = values.at(-1)
  const previous = values.at(-2)
  const change = latest !== undefined && previous !== undefined ? latest - previous : null

  return (
    <div className="strength-summary">
      <div>
        <span className="eyebrow">LATEST</span>
        <strong>{latest === undefined ? '—' : formatMetric(latest, metric)}</strong>
      </div>
      <div>
        <span className="eyebrow">CHANGE VS PREVIOUS</span>
        <strong className={change !== null && change > 0 ? 'strength-positive' : ''}>
          {change === null ? '—' : `${change > 0 ? '+' : ''}${formatMetric(change, metric)}`}
        </strong>
      </div>
      <div>
        <span className="eyebrow">LOGGED SESSIONS</span>
        <strong>{values.length}</strong>
      </div>
    </div>
  )
}

export function StrengthProgressPage({ history }: { history: WorkoutRecord[] }) {
  const exerciseOptions = getExerciseOptions(history)
  const [requestedExerciseId, setRequestedExerciseId] = useViewPreference('StrengthProgress.tsx:requestedExerciseId', '')
  const [historyLimit, setHistoryLimit] = useState(20)
  const [search, setSearch] = useViewPreference('StrengthProgress.tsx:search', '')
  const [metric, setMetric] = useViewPreference<Metric>('StrengthProgress.tsx:metric', 'estimated1RM')
  const selectedExerciseId = exerciseOptions.some((exercise) => exercise.id === requestedExerciseId)
    ? requestedExerciseId
    : exerciseOptions[0]?.id ?? ''

  const selectedExercise = exerciseOptions.find((exercise) => exercise.id === selectedExerciseId)
  const performances = selectedExerciseId
    ? getExerciseSessionSummaries(history, selectedExerciseId)
    : []
  const relevantPerformances = performances.filter((performance) => performance.sets.length > 0)
  const personalRecords = getAnalyticsPersonalRecords(history).slice(0, 8)
  const stalledExercises = getStalledExercises(history).filter(item => !history.some(record => record.exercises.filter(slot => slot.exerciseId === item.exerciseId).length > 1))

  return (
    <div className="strength-progress-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR PROGRESS · STRENGTH PROGRESSION</div>
          <h1>Strength, over time.</h1>
          <p className="page-subtitle">A clear view of completed, logged working sets. Nothing is estimated from missing data.</p>
        </div>
        <div className="weekly-chip">LOCAL RECORDS</div>
      </div>

      <section className="strength-progress-panel panel">
        <div className="strength-panel-heading">
          <div>
            <div className="eyebrow">EXERCISE TREND</div>
            <h2>{selectedExercise?.name ?? 'Choose an exercise'}</h2>
          </div>
          <label className="strength-select-label">
            <span className="visually-hidden">Select exercise</span>
            <input aria-label="Filter exercise names" placeholder="Find an exercise" value={search} onChange={event => setSearch(event.currentTarget.value)} />
            <select
              className="strength-exercise-select"
              value={selectedExerciseId}
              onChange={(event) => setRequestedExerciseId(event.currentTarget.value)}
            >
              {exerciseOptions.filter(exercise => exercise.id === selectedExerciseId || exercise.name.toLowerCase().includes(search.toLowerCase())).map((exercise) => (
                <option key={exercise.id} value={exercise.id}>{exercise.name}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="strength-metric-tabs" aria-label="Chart metric">
          {(Object.keys(metricLabels) as Metric[]).filter(id => ['estimated1RM','volume','topWeight'].includes(id) || relevantPerformances.some(p => getMetricValue(p,id) !== null)).map((metricId) => (
            <button
              className={metric === metricId ? 'selected' : ''}
              key={metricId}
              type="button"
              aria-pressed={metric === metricId}
              onClick={() => setMetric(metricId)}
            >
              {metricLabels[metricId]}
            </button>
          ))}
        </div>
        <PerformanceSummary performances={relevantPerformances} metric={metric} />
        <ProgressChart performances={relevantPerformances} metric={metric} />
        <p className="strength-method-note">
          Charts show the 12 most recent logged exposures. Estimated 1RM uses the Epley formula (weight × (1 + reps ÷ 30)) for completed, weighted sets of 2–12 reps; a single completed rep uses the logged weight. It is an estimate, not a tested maximum. Volume load is logged weight × completed repetitions (kg × reps), with explicit left/right reps added once. Seconds, distance and assistance are excluded. Unspecified legacy side totals are omitted. Corrected historical PR summaries do not recalculate XP awards.
        </p>
      </section>

      <div className="strength-secondary-grid">
        <section className="strength-progress-panel panel">
          <div className="eyebrow">PERSONAL RECORDS</div>
          <h2>Estimated 1RM bests</h2>
          <p className="strength-panel-intro">Only new best estimates from completed, weighted sets are shown.</p>
          {personalRecords.length === 0 ? (
            <div className="strength-empty">Complete and log a weighted set of up to 12 reps to establish a benchmark.</div>
          ) : (
            <div className="strength-record-list">
              {personalRecords.map((record) => (
                <div className="strength-record-row" key={`${record.recordId}:${record.exerciseId}`}>
                  <div>
                    <strong>{record.exerciseName}</strong>
                    <span>{formatDate(record.completedAt)} · {record.workoutName}</span>
                  </div>
                  <div className="strength-record-value">
                    <strong>{formatKg(record.estimatedOneRepMaxKg)} kg</strong>
                    <span>{record.firstBenchmark ? 'FIRST BENCHMARK' : 'NEW PR'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="strength-progress-panel panel">
          <div className="eyebrow">POTENTIAL PLATEAUS</div>
          <h2>Three-exposure check</h2>
          <p className="strength-panel-intro">After three comparable non-readiness exposures with full in-range sets, flags estimated 1RM growth of 1% or less. One low session does not trigger a plateau. Exercises with ambiguous legacy duplicate slots are excluded from plateau flags.</p>
          {stalledExercises.length === 0 ? (
            <div className="strength-empty">Not enough comparable logged weighted sets to flag a plateau yet.</div>
          ) : (
            <div className="strength-record-list">
              {stalledExercises.map((item) => (
                <div className="strength-stall-row" key={item.exerciseId}>
                  <strong>{item.exerciseName}</strong>
                  <span>{formatKg(item.sessions[0].estimatedOneRepMaxKg ?? 0)} → {formatKg(item.sessions[2].estimatedOneRepMaxKg ?? 0)} kg estimated 1RM across three exposures</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="strength-progress-panel panel">
        <div className="eyebrow">EXERCISE HISTORY</div>
        <h2>{selectedExercise?.name ?? 'Selected exercise'}</h2>
        {relevantPerformances.length === 0 ? (
          <div className="strength-empty">No completed sets for this exercise are recorded yet.</div>
        ) : (
          <div className="strength-history-list">
            {[...relevantPerformances].reverse().slice(0, historyLimit).map((performance) => (
              <article className="strength-history-row" key={performance.record.id}>
                <div className="strength-history-date">
                  <strong>{formatDate(performance.record.completedAt)}</strong>
                  <span>{performance.record.workoutName}</span>
                </div>
                <div className="strength-history-sets">
                  {performance.sets.length === 0
                    ? <span>No completed sets logged</span>
                    : performance.slots.flatMap((slot, slotIndex) => getCompletedSets(slot).map(set => <span key={`${slotIndex}:${set.id}`}>{performance.slots.length > 1 ? `Slot ${slotIndex + 1} · ` : ''}{formatRecordedSet(set, slot)}</span>))}
                </div>
                <div className="strength-history-estimate">
                  {performance.estimatedOneRepMaxKg === null
                    ? '—'
                    : `${formatKg(performance.estimatedOneRepMaxKg)} kg est. 1RM`}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {relevantPerformances.length > historyLimit && <button className="button-secondary" onClick={() => setHistoryLimit(historyLimit + 20)}>Show 20 earlier sessions</button>}
      <p className="strength-disclaimer">Progression notes are based only on completed sets with saved weights and reps. They are suggestions, not instructions; prioritize comfortable technique and recovery.</p>
    </div>
  )
}

export function PreviousPerformance({
  history,
  exercise,
  activeExercise,
  readinessAdjusted,
}: {
  history: WorkoutRecord[]
  exercise: Pick<RecordedExercise, 'exerciseId' | 'name' | 'targetSets' | 'targetReps'>
  activeExercise: ActiveExercise
  readinessAdjusted: boolean
}) {
  const previous = getExercisePerformances(history, exercise.exerciseId)
    .filter((performance) => performance.sets.length > 0)
    .at(-1) ?? null
  const estimate = previous?.estimatedOneRepMaxKg ?? null
  const historicalBest = getHistoricalBestOneRepMax(
    getExercisePerformances(history, exercise.exerciseId),
  )
  const liveEstimate = getLiveEstimatedOneRepMax(exercise, activeExercise)
  const isNewRecord = liveEstimate !== null
    && (historicalBest === null || liveEstimate > historicalBest)
  const plan = getProgressionPlan(history, exercise, activeExercise.sets.length, readinessAdjusted)
  const completionFeedback = getExerciseCompletionFeedback(plan, activeExercise.sets, activeExercise.completed)

  return (
    <div className="exercise-performance-note">
      {previous ? (
        <>
          <strong>Previous · {formatDate(previous.record.completedAt)}</strong>
          <span>
            {previous.sets.map((set) => formatRecordedSet(set, previous.exercise)).join(' · ')}
            {estimate === null ? '' : ` · ${formatKg(estimate)} kg estimated 1RM`}
            {` · ${previous.sets.length} completed working set${previous.sets.length === 1 ? '' : 's'}`}
          </span>
          {previous.record.readinessAdjusted && <span className="exercise-readiness-history">Readiness-scaled exposure · shown as actual work, excluded from progression and plateau judgements.</span>}
        </>
      ) : (
        <span>No previous completed, logged sets for this exercise.</span>
      )}
      {isNewRecord && (
        <span className="exercise-pr-badge">
          {historicalBest === null ? 'First estimated 1RM benchmark' : 'New estimated 1RM PR'}
          {' · '}{formatKg(liveEstimate)} kg
        </span>
      )}
      <div className="exercise-progression-plan">
        <div className="exercise-progression-heading"><strong>PROGRESSION STATUS</strong><span className={`progression-status progression-status-${plan.status.toLowerCase().replaceAll(' ', '-')}`}>{plan.status}</span></div>
        <span><b>Normal target:</b> {plan.targetText}</span>
        {readinessAdjusted && <span className="exercise-readiness-history"><b>Today’s adjusted target:</b> {activeExercise.sets.length} working sets. Your normal target above is unchanged.</span>}
        <span>{plan.reason}</span>
        <small>Edit today’s set entries below to override any suggested target.</small>
      </div>
      {completionFeedback && <span className="exercise-completion-feedback" role="status">{completionFeedback}</span>}
    </div>
  )
}
