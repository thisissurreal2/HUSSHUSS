import { AppNavigation, type Tab } from './AppNavigation'
import { CalisthenicsJourney } from './CalisthenicsJourneyPage'
import { appendSkillReview, upsertSkillBaseline } from './calisthenicsJourney'
import { ViewPreferences } from './viewPreferences'
import { cancelAlertAfterSavedEnd } from './workoutAlertLifecycle'
import { useApplicationShell } from './useApplicationShell'
import { changeSkillPracticeDraft, finishExtrasDraft, finishSkillPractice } from './workoutStorage'
import { isExtrasDraft, type ExtrasDraft } from './extras'
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { HistoryPage, WorkoutSession, type RestTimerProps } from './WorkoutFeatures'
import { PerformanceDashboard } from './PerformanceDashboard'
import { StrengthProgressPage } from './StrengthProgress'
import { MuscleBalance } from './MuscleBalance.tsx'
import { BrandMark, BrandWordmark } from './BrandIdentity'
import { mascots } from './mascots'
import { BodyMeasurements } from './BodyMeasurements'
import { AthleticDevelopment } from './AthleticDevelopment'
import { PersonalInsights } from './PersonalInsights'
import { XpCard } from './xpCard'
import { didWorkoutLevelUp } from './xp'
import { isSoundEnabled, playSound, unlockSound } from './sound'
import {
  cancelRestPush,
  enablePushNotifications,
  hasPushRegistration,
  scheduleRestPush,
} from './pushNotifications'
import { BackupRecovery } from './BackupRecovery'
import { SnapshotConflict, type LocalRevisions } from './localDatabase'
import { readMeasurementData } from './measurementStorage'
import { readAthleticData } from './athleticStorage'
import {
  createActiveWorkout,
  createWorkoutRecord,
  type WorkoutRecord,
  createInitialData,
  readAppData,
  writeAppData,
  type ActiveWorkout,
  type AppData,
} from './workoutStorage'
import { getScheduledWorkoutForDate, weeklyGymSchedule, workouts, type Workout, type WorkoutId } from './workouts'
import { ExtrasPage } from './ExtrasPage'
import { IsoTeFlePage } from './IsoTeFle'
import { ReadinessPage } from './ReadinessView'
import { getLocalDateKey, upsertReadinessCheckIn, type ReadinessCheckIn } from './readiness'
import { ReadinessDecisionPanel } from './ReadinessActions'
import { chooseWorkoutPlan, createRecoverySession, shouldScaleWorkout, type RecoveryActivity } from './readinessTraining'
import {
  getExtraRecommendation,
  extraCategories,
  getCategoryExercises,
  type ExtraCategoryId,
  type ExtraSessionRecord,
} from './extras'
import './App.css'
import './ui-polish.css'

type IconName =
  | 'activity'
  | 'arrow'
  | 'body'
  | 'check'
  | 'chevron'
  | 'clock'
  | 'grid'
  | 'moon'
  | 'spark'
  | 'target'
  | 'trend'

type ProgressView = 'dashboard' | 'strength' | 'muscle' | 'athletic' | 'insights' | 'backup' | 'readiness'

function Icon({
  name,
  size = 20,
}: {
  name: IconName
  size?: number
}) {
  const paths: Record<IconName, ReactNode> = {
    activity: <><path d="M3 12h4l3-8 4 16 3-8h4" /></>,
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    body: <><circle cx="12" cy="5" r="2" /><path d="M12 7v5m-4 9 2-6h4l2 6m-8-8 4 2 4-2" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    chevron: <><path d="m9 18 6-6-6-6" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
    moon: <><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" /></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></>,
    target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
    trend: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  }

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  )
}

function App() {
  const { shell, online } = useApplicationShell()
  const [activeTab, setActiveTab] = useState<Tab>('overview')
  const [progressPreferences] = useState(() => new Map<string, unknown>())
  const noticeRef = useRef<HTMLDivElement>(null)
  const [progressView, setProgressView] = useState<ProgressView>('dashboard')
  const [data, setData] = useState<AppData>(createInitialData)
  const dataRef = useRef(data)
  const persistedDataRef = useRef(data)
  const pendingWorkoutWritesRef = useRef(0)
  const revisions = useRef<LocalRevisions>({ workouts: -1, athletic: -1, measurements: -1 })
  const workoutWriteTail = useRef<Promise<number> | null>(null)
  const conflictRef = useRef(false)
  const reloadConfirmed = useRef(false)
  const [conflict, setConflict] = useState(false)
  const [countdown, setCountdown] = useState<{ deadline: number; seconds: number } | null>(null)
  const remainingSeconds = countdown && countdown.deadline === data.timerDeadline
    ? countdown.seconds : data.timerRemainingSeconds
  const [storageError, setStorageError] = useState<string | null>(null)
  const [endedAlertError, setEndedAlertError] = useState<string | null>(null)
  const [completedWorkout, setCompletedWorkout] = useState<WorkoutRecord | null>(null)
  const completionHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (completedWorkout) completionHeading.current?.focus()
  }, [completedWorkout])
  const [extraLaunchCategory, setExtraLaunchCategory] = useState<ExtraCategoryId | null>(null)
  const [dataReady, setDataReady] = useState(false)
  const [workoutWriteAvailable, setWorkoutWriteAvailable] = useState(false)
  const [timerNotice, setTimerNotice] = useState<string | null>(null)

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )

  const [pushConfigured, setPushConfigured] = useState(() => hasPushRegistration())

  const completedTimerRef = useRef<number | null>(null)
  const timerWarningRef = useRef<string | null>(null)
  const finishingWorkoutRef = useRef(false)

  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(interval)
  }, [])
  const scheduledWorkout = getScheduledWorkoutForDate(now)
  const workout = data.currentWorkout?.template ?? scheduledWorkout

  const dateLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(now)

  const greeting = now.getHours() < 12
    ? 'Good morning.'
    : now.getHours() < 18
      ? 'Good afternoon.'
      : 'Good evening.'

  useEffect(() => {
    const pause = () => {
      conflictRef.current = true
      setConflict(true)
    }
    window.addEventListener('husshuss:snapshot-conflict', pause)
    return () => window.removeEventListener('husshuss:snapshot-conflict', pause)
  }, [])

  useEffect(() => {
    if (!conflict) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!reloadConfirmed.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [conflict])

  useEffect(() => {
    let active = true

    void Promise.all([
      readAppData(),
      readMeasurementData(),
      readAthleticData(),
    ])
      .then(([workoutsResult, measurementsResult, athleticResult]) => {
        if (!active) return

        dataRef.current = workoutsResult.data
        persistedDataRef.current = workoutsResult.data
        revisions.current = { workouts: workoutsResult.revision, measurements: measurementsResult.revision, athletic: athleticResult.revision }
        setData(workoutsResult.data)
        setWorkoutWriteAvailable(workoutsResult.usable)

        const errors = [
          workoutsResult.error,
          measurementsResult.error,
          athleticResult.error,
        ].filter((error): error is string => error !== null)

        setStorageError(errors.length > 0 ? errors.join(' ') : null)
        setDataReady(true)
      })
      .catch((error: unknown) => {
        if (active) {
          setStorageError(
            `Local IndexedDB could not be initialized: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
          )
          setWorkoutWriteAvailable(false)
          setDataReady(true)
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (conflict || storageError) {
      noticeRef.current?.focus()
      noticeRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }, [conflict, storageError])

  const updateData = useCallback((change: (current: AppData) => AppData, displayAfterSave = false) => {
    if (conflictRef.current || !dataReady || !workoutWriteAvailable) return Promise.resolve(false)

    const current = dataRef.current
    const next = change(current)

    if (next === current) return workoutWriteTail.current
      ? workoutWriteTail.current.then(() => true, () => false)
      : Promise.resolve(true)

    dataRef.current = next
    if (!displayAfterSave) setData(next)
    pendingWorkoutWritesRef.current += 1

    // A queued draft depends on its parent's actual commit, never a predicted revision.
    const base = workoutWriteTail.current ?? Promise.resolve(revisions.current.workouts)
    const write = base.then(expected => writeAppData(next, expected))
    workoutWriteTail.current = write
    return write
      .then(revision => {
        revisions.current.workouts = revision
        persistedDataRef.current = next
        if (displayAfterSave && dataRef.current === next) setData(next)
        setStorageError((error) =>
          error?.startsWith('Workout data could not be saved') ? null : error,
        )
        return true
      })
      .catch((error: unknown) => {
        if (error instanceof SnapshotConflict) return false
        setStorageError(
          `Workout data could not be saved to IndexedDB: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        )
        if (import.meta.env.DEV) console.error('HUSHHUSS local workout save failed', error)
        return false
      })
      .finally(() => {
        pendingWorkoutWritesRef.current -= 1
        if (pendingWorkoutWritesRef.current === 0) workoutWriteTail.current = null
        if (!conflictRef.current && pendingWorkoutWritesRef.current === 0 && dataRef.current !== persistedDataRef.current) {
          dataRef.current = persistedDataRef.current
          setData(persistedDataRef.current)
        }
      })
  }, [dataReady, workoutWriteAvailable])

  function startWorkout(applyScaleBack = false) {
    const current = dataRef.current

    if (current.currentWorkout) {
      setActiveTab('overview')
      window.requestAnimationFrame(() =>
        document.getElementById('active-workout')?.scrollIntoView({
          behavior: 'smooth',
        }),
      )
      return
    }

    const scheduledWorkout = getScheduledWorkoutForDate(new Date())
    if (!scheduledWorkout) return
    const nextWorkoutId: WorkoutId = scheduledWorkout.id
    const todayCheckIn = current.readiness?.find((entry) => entry.date === getLocalDateKey())
    const shouldScale = shouldScaleWorkout(todayCheckIn, applyScaleBack)
    const workoutTemplate = shouldScale ? chooseWorkoutPlan(scheduledWorkout, true) : undefined

    updateData((latest) => ({
      ...latest,
      currentWorkout: createActiveWorkout(
        nextWorkoutId,
        Date.now(),
        latest.history,
        workoutTemplate,
        Boolean(shouldScale),
      ),
      recoverySelected: false,
    }))

    setActiveTab('overview')

    window.requestAnimationFrame(() =>
      document.getElementById('active-workout')?.scrollIntoView({
        behavior: 'smooth',
      }),
    )
  }

  function saveRecovery(activity: RecoveryActivity, duration: number | null, notes: string) {
    const session = createRecoverySession(activity, duration, notes, getLocalDateKey())
    return updateData((current) => ({
      ...current,
      recoverySessions: [session, ...(current.recoverySessions ?? [])],
    }), true)
  }

  function updateCurrentWorkout(
    change: (current: ActiveWorkout) => ActiveWorkout,
  ) {
    updateData((current) =>
      current.currentWorkout
        ? { ...current, currentWorkout: change(current.currentWorkout) }
        : current,
    )
  }

  async function cancelEndedAlert() {
    await cancelRestPush()
    setEndedAlertError(null)
  }

  function cancelWorkout(selectRecovery = false) {
    const current = dataRef.current.currentWorkout
    if (!current) return

    const name = current.template.name
    const recoveryMessage = selectRecovery
      ? ' Today will be marked as a recovery day.'
      : ''

    if (
      !window.confirm(
        `Cancel this ${name} workout? It will not be added to history, and you can start it again later.${recoveryMessage}`,
      )
    ) {
      return
    }

    void cancelAlertAfterSavedEnd(updateData((latest) =>
      latest.currentWorkout?.id !== current.id
        ? latest
        : {
            ...latest,
            currentWorkout: null,
            recoverySelected: selectRecovery,
            timerRunning: false,
            timerDeadline: null,
            timerRemainingSeconds: latest.restDurationSeconds,
          },
      true,
    ), cancelEndedAlert, setEndedAlertError)
  }

  async function finishWorkout() {
    const current = dataRef.current.currentWorkout

    if (
      !current ||
      current.exercises.some((exercise) => !exercise.completed) ||
      finishingWorkoutRef.current
    ) {
      return
    }

    if (dataRef.current.history.some((record) => record.id === current.id)) {
      return
    }

    finishingWorkoutRef.current = true
    const previous = dataRef.current

    try {
      const record = createWorkoutRecord(current)

      const next: AppData = {
        ...previous,
        currentWorkout: null,
        history: [record, ...previous.history],
        recoverySelected: false,
        timerRunning: false,
        timerDeadline: null,
        timerRemainingSeconds: previous.restDurationSeconds,
      }

      if (!await cancelAlertAfterSavedEnd(updateData(() => next, true), cancelEndedAlert, setEndedAlertError)) return
      setCompletedWorkout(record)

      void playSound(
        didWorkoutLevelUp(
          previous.history,
          record,
          previous.extrasSessions ?? [],
        )
          ? 'levelUp'
          : 'finish',
      )
    } catch (error) {
      dataRef.current = previous
      setData(previous)

      setStorageError(
        `The workout could not be completed and saved. Your current session is still available to resume. ${
          error instanceof Error ? error.message : ''
        }`,
      )
    } finally {
      finishingWorkoutRef.current = false
    }
  }

  async function saveExtrasDraft(draft: ExtrasDraft | null, expectedId: string | null) {
    if (draft && !isExtrasDraft(draft)) throw new Error('This Extras draft is invalid.')
    const saved = await updateData(current => {
      if ((current.extrasDraft?.session.id ?? null) !== expectedId) throw new Error('The saved Extras session changed. Reload before continuing.')
      return { ...current, extrasDraft: draft }
    }, true)
    if (!saved) throw new Error('Extras could not be saved. Your last saved draft is preserved. If another window saved newer data, reload before continuing.')
  }

  async function saveExtraSession(id: string) {
    if (!await updateData(current => finishExtrasDraft(current, id), true)) throw new Error('Extras could not be completed. Your saved draft is preserved. If another window saved newer data, reload before continuing.')
    void playSound('finish')
  }

  async function selectRestDuration(seconds: number) {
    const safeSeconds = Math.max(15, Math.min(600, Math.round(seconds)))

    timerWarningRef.current = null

    const saved = await updateData((current) => ({
      ...current,
      restDurationSeconds: safeSeconds,
      timerRemainingSeconds: safeSeconds,
      timerDeadline: null,
      timerRunning: false,
    }))

    if (saved) {
      void cancelRestPush().catch(() => undefined)
      setTimerNotice(null)
    }
  }

  async function adjustRestTimer(deltaSeconds: number) {
    const current = dataRef.current

    const remaining =
      current.timerRunning && current.timerDeadline !== null
        ? Math.max(
            0,
            Math.ceil((current.timerDeadline - Date.now()) / 1000),
          )
        : current.timerRemainingSeconds

    const nextRemaining = Math.max(
      0,
      Math.min(600, remaining + deltaSeconds),
    )

    const nextDeadline =
      current.timerRunning && nextRemaining > 0
        ? Date.now() + nextRemaining * 1000
        : null

    timerWarningRef.current = null

    const saved = await updateData((latest) => ({
      ...latest,
      timerRemainingSeconds: nextRemaining,
      timerDeadline: nextDeadline,
      timerRunning: latest.timerRunning && nextRemaining > 0,
    }))

    if (!saved) return
    if (nextDeadline !== null) {
      void scheduleRestPush(nextDeadline).catch((error: unknown) => {
        setPushConfigured(false)
        setTimerNotice(
          error instanceof Error
            ? error.message
            : 'Background alert could not be updated.',
        )
      })
    } else {
      void cancelRestPush().catch(() => undefined)
    }
  }

  async function skipRestTimer() {
    completedTimerRef.current = null
    timerWarningRef.current = null

    const saved = await updateData((current) => ({
      ...current,
      timerRemainingSeconds: 0,
      timerDeadline: null,
      timerRunning: false,
    }))

    if (saved) {
      void cancelRestPush().catch(() => undefined)
      setTimerNotice('Rest skipped. Continue when you’re ready.')
    }
  }

  function updateTimerPreference(
    key: 'timerAutoStart' | 'timerCountdownWarnings' | 'timerVibration',
    value: boolean,
  ) {
    updateData((current) => ({
      ...current,
      [key]: value,
    }))
  }

  async function startRestTimer(restartFullDuration = false) {
    const current = dataRef.current

    const remaining = restartFullDuration
      ? current.restDurationSeconds
      : current.timerRemainingSeconds || current.restDurationSeconds

    const deadline = Date.now() + remaining * 1000
    // Unlock audio in the user gesture. Alert scheduling still waits for the commit.
    const audioReady = isSoundEnabled() ? unlockSound() : null

    completedTimerRef.current = null
    timerWarningRef.current = null

    const saved = await updateData((latest) => ({
      ...latest,
      timerRemainingSeconds: remaining,
      timerDeadline: deadline,
      timerRunning: true,
    }))

    if (!saved) return
    setTimerNotice(null)

    if (pushConfigured) {
      void scheduleRestPush(deadline).catch((error: unknown) => {
        setPushConfigured(false)
        setTimerNotice(
          error instanceof Error
            ? error.message
            : 'Background alert could not be scheduled.',
        )
      })
    }

    if (audioReady) {
      void audioReady.then((unlocked) => {
        if (!unlocked && isSoundEnabled()) {
          setTimerNotice(
            'The timer is running. Browser sound is unavailable; keep the timer visible for its on-screen alert.',
          )
        }
      })
    }
  }

  async function pauseRestTimer() {
    const current = dataRef.current

    const remaining =
      current.timerDeadline === null
        ? current.timerRemainingSeconds
        : Math.max(
            0,
            Math.ceil((current.timerDeadline - Date.now()) / 1000),
          )

    const saved = await updateData((latest) => ({
      ...latest,
      timerRemainingSeconds: remaining,
      timerDeadline: null,
      timerRunning: false,
    }))
    if (saved) void cancelRestPush().catch(() => undefined)
  }

  async function resetRestTimer() {
    completedTimerRef.current = null
    timerWarningRef.current = null

    const saved = await updateData((current) => ({
      ...current,
      timerRemainingSeconds: current.restDurationSeconds,
      timerDeadline: null,
      timerRunning: false,
    }))
    if (saved) void cancelRestPush().catch(() => undefined)

    setTimerNotice(null)
  }

  const alertRestTimerFinished = useCallback(async () => {
    if (
      dataRef.current.timerVibration &&
      typeof navigator !== 'undefined' &&
      'vibrate' in navigator
    ) {
      navigator.vibrate?.([180, 90, 180])
    }

    let notificationShown = false

    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        if ('serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.getRegistration()
          if (!registration?.active) throw new Error('Notification worker is unavailable.')

          await registration.showNotification('REST COMPLETE', {
            body: 'Your rest is over. Time for the next set.',
            icon: '/icon-192.png',
            tag: 'husshuss-rest-timer',
          })
        } else {
          new Notification('REST COMPLETE', {
            body: 'Your rest is over. Time for the next set.',
          })
        }

        notificationShown = true
      } catch {
        setTimerNotice(
          'Rest complete. Take the next set when you’re ready.',
        )
      }
    }

    if (!(await playSound('timer')) && !notificationShown) {
      setTimerNotice(
        'Rest complete. Take the next set when you’re ready.',
      )
    }
  }, [])

  async function enableTimerNotifications() {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported')
      setTimerNotice('Notifications are not supported in this browser.')
      return
    }

    try {
      await enablePushNotifications()

      setNotificationPermission(Notification.permission)
      setPushConfigured(true)

      const current = dataRef.current

      if (current.timerRunning && current.timerDeadline !== null) {
        await scheduleRestPush(current.timerDeadline)
      }

      setTimerNotice(
        'Background alerts enabled. You can leave HUSHHUSS while resting.',
      )
    } catch (error) {
      setPushConfigured(false)
      setNotificationPermission(Notification.permission)

      setTimerNotice(
        error instanceof Error
          ? error.message
          : 'Background notifications could not be enabled.',
      )
    }
  }

  useEffect(() => {
    if (conflict || !data.timerRunning || data.timerDeadline === null) return

    const deadline = data.timerDeadline

    const updateRemaining = () => {
      const current = dataRef.current

      if (conflictRef.current || !current.timerRunning || current.timerDeadline !== deadline) {
        return
      }

      const remaining = Math.max(
        0,
        Math.ceil((deadline - Date.now()) / 1000),
      )

      if (remaining === 0) {
        if (completedTimerRef.current === deadline) return
        completedTimerRef.current = deadline
        void updateData((latest) =>
          latest.timerDeadline !== deadline
            ? latest
            : {
                ...latest,
                timerRunning: false,
                timerDeadline: null,
                timerRemainingSeconds: 0,
              },
        ).then(saved => {
          if (!saved) return
          void cancelRestPush().catch(() => undefined)
          void alertRestTimerFinished()
        })
      } else {
        // The persisted deadline is authoritative across reloads. Ticks are display only.
        setCountdown(previous => previous?.seconds === remaining && previous.deadline === deadline
          ? previous : { deadline, seconds: remaining })

        if (
          current.timerCountdownWarnings &&
          [10, 5, 3].includes(remaining)
        ) {
          const warningKey = `${deadline}:${remaining}`

          if (timerWarningRef.current !== warningKey) {
            timerWarningRef.current = warningKey

            if (
              current.timerVibration &&
              typeof navigator !== 'undefined' &&
              'vibrate' in navigator
            ) {
              navigator.vibrate?.(55)
            }

            void playSound('timer')
          }
        }
      }
    }

    updateRemaining()

    const intervalId = window.setInterval(updateRemaining, 250)

    return () => window.clearInterval(intervalId)
  }, [
    conflict,
    data.timerDeadline,
    data.timerRunning,
    pushConfigured,
    updateData,
    alertRestTimerFinished,
  ])

  function deleteHistoryRecord(recordId: string) {
    updateData((current) => ({
      ...current,
      history: current.history.filter((record) => record.id !== recordId),
    }))
  }

  function goToTab(tab: Tab) {
    if (tab !== 'extras') {
      setExtraLaunchCategory(null)
    }

    setCompletedWorkout(null)
    setActiveTab(tab)
  }

  if (!dataReady) {
    return (
      <div className="app-shell min-h-screen">
        <main className="main-content" role="status">
          Opening your local HUSHHUSS database…
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell min-h-screen">
      {(!online || shell === 'waiting') && (
        <div className="storage-alert" role="status">
          {!online && <span>Offline. Your local records remain available. Remote backup requires a connection.</span>}
          {shell === 'waiting' && <span>An update is ready. After saving your work, close all HUSHHUSS windows and reopen the app to apply it.</span>}
        </div>
      )}
      {conflict ? (
        <div ref={noticeRef} tabIndex={-1} className="storage-alert snapshot-conflict" role="alert">
          <strong>Newer local data exists</strong>
          <span>Saving is paused in this window. Your last change was not saved. Review and copy any unsaved entries before reloading the latest records.</span>
          <button onClick={() => {
            if (window.confirm('Discard unsaved changes in this window and reload the latest saved records?')) {
              reloadConfirmed.current = true
              window.location.reload()
            }
          }}>Reload latest records</button>
        </div>
      ) : storageError && (
        <div ref={noticeRef} tabIndex={-1} className="storage-alert" role="alert">
          <strong>Local data notice</strong>
          <span>{storageError}</span>
          <p>Saved records remain available. Review any unsaved entries before leaving this page.</p>
        </div>
      )}
      {!conflict && endedAlertError && (
        <div className="storage-alert ended-alert-notice" role="status">
          <strong>Background alert notice</strong>
          <span>{endedAlertError}</span>
          <p>Check the current in-app timer before acting on a background alert.</p>
        </div>
      )}
      <a className="skip-to-content" href="#app-main">Skip to main content</a>
      <fieldset disabled={conflict} style={{ display: 'contents' }}>
      <aside className="sidebar">
        <a
          className="brand"
          href="#overview"
          onClick={(event) => {
            event.preventDefault()
            if (conflictRef.current) return
            goToTab('overview')
          }}
          aria-label="HUSHHUSS home"
        >
          <BrandMark />
          <BrandWordmark />
        </a>

        <div className="sidebar-label">YOUR SPACE</div>

        <AppNavigation activeTab={activeTab} onNavigate={goToTab} renderIcon={(name, size) => <Icon name={name} size={size} />} />

        <div className="sidebar-spacer" />

        <div className="sidebar-note">
          <div className="note-icon">
            <Icon name="moon" size={17} />
          </div>
          <p>Rest is part of the work.</p>
          <span>Take the day you need.</span>
        </div>

        <div className="sidebar-footer">
          <span className="status-dot" />
          PRIVATE · STORED ON THIS DEVICE
        </div>
      </aside>

      <div className="page-column">
        <header className="topbar">
          <div className="mobile-brand">
            <BrandMark />
            <BrandWordmark />
          </div>

          <div className="topbar-date">
            <span className="status-dot" /> {dateLabel}
          </div>

          <div className="topbar-profile" aria-label="HUSHHUSS profile">
            <BrandMark variant="avatar" />
          </div>
        </header>

        <main className="main-content" id="app-main" tabIndex={-1}>
          {activeTab === 'overview' && !completedWorkout && (
            <Overview
              workout={workout}
              today={now}
              activeWorkout={data.currentWorkout}
              preferredSubstitutions={data.preferredSubstitutions ?? {}}
              onSavePreferredSubstitution={(sourceId, candidateId) => updateData((current) => ({
                ...current,
                preferredSubstitutions: { ...(current.preferredSubstitutions ?? {}), [sourceId]: candidateId },
              }))}
              onRemovePreferredSubstitution={(sourceId) => updateData((current) => {
                const preferredSubstitutions = { ...(current.preferredSubstitutions ?? {}) }
                delete preferredSubstitutions[sourceId]
                return { ...current, preferredSubstitutions }
              })}
              recoverySelected={data.recoverySelected}
              todayReadiness={(data.readiness ?? []).find((entry) => entry.date === getLocalDateKey())}
              onOpenReadiness={() => { setProgressView('readiness'); goToTab('progress') }}
              onStartScaled={() => startWorkout(true)}
              onSaveRecovery={saveRecovery}
              greeting={greeting}
              history={data.history}
              extras={data.extrasSessions ?? []}
              onStart={() => startWorkout()}
              onRecover={() =>
                updateData((current) =>
                  current.currentWorkout
                    ? current
                    : { ...current, recoverySelected: true },
                )
              }
              onResume={() => startWorkout()}
              onCancel={() => cancelWorkout()}
              onCancelToRecover={() => cancelWorkout(true)}
              onFinish={finishWorkout}
              onWorkoutChange={updateCurrentWorkout}
              timer={{
                durationSeconds: data.restDurationSeconds,
                remainingSeconds,
                running: data.timerRunning,
                deadline: data.timerDeadline,
                notificationAvailable: typeof Notification !== 'undefined',
                notificationPermission,
                pushConfigured,
                notice: timerNotice,
                onSelectDuration: selectRestDuration,
                onStart: startRestTimer,
                onPause: pauseRestTimer,
                onReset: resetRestTimer,
                onAdjust: adjustRestTimer,
                onSkip: skipRestTimer,
                autoStartOnSet: data.timerAutoStart ?? true,
                countdownWarnings: data.timerCountdownWarnings ?? true,
                vibrationEnabled: data.timerVibration ?? false,
                onToggleAutoStart: (value: boolean) =>
                  updateTimerPreference('timerAutoStart', value),
                onToggleCountdownWarnings: (value: boolean) =>
                  updateTimerPreference('timerCountdownWarnings', value),
                onToggleVibration: (value: boolean) =>
                  updateTimerPreference('timerVibration', value),
                onWorkUnitComplete: () => {
                  if (dataRef.current.timerAutoStart ?? true) {
                    startRestTimer(true)
                  }
                },
                onEnableNotifications: () => {
                  void enableTimerNotifications()
                },
              }}
              onOpenRotation={() => goToTab('rotation')}
            />
          )}

          {activeTab === 'rotation' && (
            <RotationPage
              workout={workout}
              today={now}
              history={data.history}
              onStart={() => startWorkout()}
              todayReadiness={(data.readiness ?? []).find((entry) => entry.date === getLocalDateKey())}
              activeWorkout={data.currentWorkout}
              onOpenReadiness={() => { setProgressView('readiness'); goToTab('progress') }}
              onStartScaled={() => startWorkout(true)}
              onSaveRecovery={saveRecovery}
              onOpenCalisthenics={() => goToTab('calisthenics')}
              onOpenExtras={() => {
                setExtraLaunchCategory(null)
                setActiveTab('extras')
              }}
            />
          )}

          {activeTab === 'calisthenics' && <CalisthenicsJourney trainingSource={data} today={now} iso={data.isoTeFle} records={data.skillBaselines ?? []} practices={data.skillPractices ?? []} reviews={data.skillReviews ?? []} onSaveReview={(expected, review) => updateData(current => ({ ...current, skillReviews: appendSkillReview(current.skillReviews ?? [], expected, review) }), true)} draft={data.skillPracticeDraft ?? null} onSaveDraft={(expected, next) => updateData(current => changeSkillPracticeDraft(current, expected, next), true)} onSavePractice={(record, expected) => updateData(current => finishSkillPractice(current, expected, record), true)} canSave={workoutWriteAvailable && !conflict} onBack={() => goToTab('rotation')} onOpenIso={() => goToTab('isotefle')} onSave={record => updateData(current => ({ ...current, skillBaselines: upsertSkillBaseline(current.skillBaselines ?? [], record) }), true)} />}

          {activeTab === 'isotefle' && <IsoTeFlePage data={data} onChange={updateData} />}

          {activeTab === 'extras' && (
            <ExtrasPage
              initialCategory={extraLaunchCategory}
              sessions={data.extrasSessions ?? []}
              favourites={data.extrasFavourites ?? []}
              onToggleFavourite={(id: string) =>
                updateData((current) => ({
                  ...current,
                  extrasFavourites: (
                    current.extrasFavourites ?? []
                  ).includes(id)
                    ? (current.extrasFavourites ?? []).filter(
                        (item) => item !== id,
                      )
                    : [...(current.extrasFavourites ?? []), id],
                }))
              }
              draft={data.extrasDraft ?? null}
              onSaveDraft={saveExtrasDraft}
              onSave={saveExtraSession}
              onBack={() => {
                setExtraLaunchCategory(null)
                setActiveTab('rotation')
              }}
            />
          )}

          {activeTab === 'history' && (
            <HistoryPage
              history={data.history}
              onDelete={deleteHistoryRecord}
            />
          )}

          {activeTab === 'progress' && (
            <ViewPreferences.Provider value={progressPreferences}><div className="progress-tab-content">
              <div className="progress-view-tabs" role="group" aria-label="Progress views">
                <button type="button" className={progressView === 'readiness' ? 'selected' : ''} aria-pressed={progressView === 'readiness'} onClick={() => setProgressView('readiness')}>Daily readiness</button>
                <button
                  type="button"
                  className={progressView === 'dashboard' ? 'selected' : ''}
                  aria-pressed={progressView === 'dashboard'}
                  onClick={() => setProgressView('dashboard')}
                >
                  Performance dashboard
                </button>

                <button
                  type="button"
                  className={progressView === 'strength' ? 'selected' : ''}
                  aria-pressed={progressView === 'strength'}
                  onClick={() => setProgressView('strength')}
                >
                  Exercise progression
                </button>

                <button
                  type="button"
                  className={progressView === 'muscle' ? 'selected' : ''}
                  aria-pressed={progressView === 'muscle'}
                  onClick={() => setProgressView('muscle')}
                >
                  Muscle balance
                </button>

                <button
                  type="button"
                  className={progressView === 'athletic' ? 'selected' : ''}
                  aria-pressed={progressView === 'athletic'}
                  onClick={() => setProgressView('athletic')}
                >
                  Athletic development
                </button>

                <button
                  type="button"
                  className={progressView === 'insights' ? 'selected' : ''}
                  aria-pressed={progressView === 'insights'}
                  onClick={() => setProgressView('insights')}
                >
                  Personal insights
                </button>

                <button
                  type="button"
                  className={progressView === 'backup' ? 'selected' : ''}
                  aria-pressed={progressView === 'backup'}
                  onClick={() => setProgressView('backup')}
                >
                  Backup &amp; sync
                </button>
              </div>

              {progressView === 'dashboard' && <div>
                <PerformanceDashboard
                  history={data.history}
                  onOpenHistory={() => setActiveTab('history')}
                  onOpenStrengthProgress={() => setProgressView('strength')}
                />
              </div>}

              <div hidden={progressView !== 'readiness'}>
                <ReadinessPage
                  scheduledRest={!scheduledWorkout}
                  history={data.readiness ?? []}
                  workouts={data.history}
                  recoverySessions={data.recoverySessions ?? []}
                  onSave={(ratings) => updateData((current) => ({
                    ...current,
                    readiness: upsertReadinessCheckIn(current.readiness ?? [], ratings, getLocalDateKey()),
                  }), true)}
                />
              </div>

              {progressView === 'strength' && <div>
                <StrengthProgressPage history={data.history} />
              </div>}

              {progressView === 'muscle' && (
                <MuscleBalance
                  history={data.history}
                  extras={data.extrasSessions ?? []}
                />
              )}

              <div hidden={progressView !== 'athletic'}>
                <AthleticDevelopment onSaved={revision => { revisions.current.athletic = revision }} />
              </div>

              {progressView === 'insights' && <div>
                <PersonalInsights history={data.history} />
              </div>}

              <div hidden={progressView !== 'backup'}>
                <p className="page-subtitle" role="status">
                  {shell === 'ready' ? 'Offline startup is ready in this browser.'
                    : shell === 'checking' ? 'Preparing offline startup…'
                      : shell === 'waiting' ? 'An application update is waiting.'
                        : 'Offline startup is unavailable. Keep an online connection when opening the app.'}
                </p>
                <BackupRecovery
                  active={progressView === 'backup'}
                  getRevisions={() => ({ ...revisions.current })}
                  onRestored={() => window.location.reload()}
                />
              </div>
            </div></ViewPreferences.Provider>
          )}

          {activeTab === 'body' && <BodyMeasurements onSaved={revision => { revisions.current.measurements = revision }} />}

          {activeTab === 'overview' && completedWorkout && (
            <section className={`workout-completion ${completedWorkout.workoutId === 'pull' || completedWorkout.workoutId === 'core' ? 'field-workout-completion' : ''}`}>
              <div className="completion-topline">
                <span className="eyebrow">HUSHHUSS // SESSION CLEARED</span>
                <span className="completion-status">COMPLETE</span>
              </div>

              <div className="completion-content">
                <div className="completion-copy">
                  <h1 ref={completionHeading} tabIndex={-1}>Workout saved.</h1>
                  <p>{completedWorkout.workoutName}</p>
                  <dl className="completion-record">
                    <div><dt>Elapsed time</dt><dd>{Math.floor(completedWorkout.durationSeconds / 60)} min {completedWorkout.durationSeconds % 60} sec</dd></div>
                    <div><dt>Exercises marked done</dt><dd>{completedWorkout.exercises.filter(exercise => exercise.completed).length}</dd></div>
                    <div><dt>Sets marked done</dt><dd>{completedWorkout.exercises.reduce((count, exercise) => count + exercise.sets.filter(set => set.completed).length, 0)}</dd></div>
                  </dl>
                  <div className="completion-actions">
                    <button className="button-primary" onClick={() => goToTab('overview')}>Back to Today</button>
                    <button className="button-secondary" onClick={() => goToTab('history')}>View History</button>
                  </div>
                </div>

                <div className="completion-mascot">
                  <img
                    src={mascots.workout}
                    alt="SpongeBob after completing a workout"
                  />
                </div>
              </div>

              <section className="extras-recommendation">
                {(() => {
                  const recommendation = getExtraRecommendation(
                    data.history,
                    data.extrasSessions ?? [],
                  )

                  const category = extraCategories.find(
                    (item) => item.id === recommendation.category,
                  )!

                  return (
                    <div>
                      <span className="eyebrow">
                        OPTIONAL · ONLY IF YOU FEEL LIKE IT
                      </span>

                      <h2>Optional Extras</h2>

                      <strong>{category.name}</strong>

                      <p>
                        {recommendation.reason} {category.duration} ·{' '}
                        {getCategoryExercises(recommendation.category).length}{' '}
                        exercises.
                      </p>
                    </div>
                  )
                })()}

                <div className="extras-recommendation-actions">
                  <button
                    className="button-primary"
                    onClick={() => {
                      setExtraLaunchCategory(
                        getExtraRecommendation(
                          data.history,
                          data.extrasSessions ?? [],
                        ).category,
                      )
                      setCompletedWorkout(null)
                      setActiveTab('extras')
                    }}
                  >
                    START EXTRA SESSION
                  </button>

                  <button
                    className="button-secondary"
                    onClick={() => setCompletedWorkout(null)}
                  >
                    NOT TODAY
                  </button>
                </div>
              </section>
            </section>
          )}
        </main>
      </div>

      <AppNavigation mobile activeTab={activeTab} onNavigate={goToTab} renderIcon={(name, size) => <Icon name={name} size={size} />} />

      </fieldset>

    </div>
  )
}

function Overview({
  workout,
  today,
  activeWorkout,
  preferredSubstitutions,
  onSavePreferredSubstitution,
  onRemovePreferredSubstitution,
  recoverySelected,
  todayReadiness,
  greeting,
  history,
  extras,
  onStart,
  onRecover,
  onResume,
  onCancel,
  onCancelToRecover,
  onFinish,
  onWorkoutChange,
  timer,
  onOpenRotation,
  onOpenReadiness,
  onStartScaled,
  onSaveRecovery,
}: {
  workout: Workout | null
  today: Date
  activeWorkout: ActiveWorkout | null
  preferredSubstitutions: Record<string, string>
  onSavePreferredSubstitution: (sourceId: string, candidateId: string) => void
  onRemovePreferredSubstitution: (sourceId: string) => void
  recoverySelected: boolean
  todayReadiness?: ReadinessCheckIn
  greeting: string
  history: AppData['history']
  extras: ExtraSessionRecord[]
  onStart: () => void
  onRecover: () => void
  onResume: () => void
  onCancel: () => void
  onCancelToRecover: () => void
  onFinish: () => void
  onWorkoutChange: (change: (current: ActiveWorkout) => ActiveWorkout) => void
  timer: RestTimerProps
  onOpenRotation: () => void
  onOpenReadiness: () => void
  onStartScaled: () => void
  onSaveRecovery: (activity: RecoveryActivity, duration: number | null, notes: string) => Promise<boolean>
}) {
  const dayStatus = activeWorkout
    ? 'active'
    : !workout
      ? 'rest'
      : recoverySelected
        ? 'recovery'
        : 'planned'

  return (
    <div className="gym-today">
      <div className="page-heading">
        <div>
          <div className="eyebrow">TRAINING JOURNAL</div>
          <h1>Today</h1>
          <p className="page-subtitle">{greeting}</p>
        </div>
      </div>

      <section
        className={`hero-card today-brief ${
          dayStatus === 'recovery' ? 'recovery-hero' : ''
        }`}
      >
        <div className="hero-content">
          <div className="hero-kicker">
            <span className="hero-kicker-dot" />

            {dayStatus === 'recovery'
              ? 'TODAY · RECOVERY'
              : dayStatus === 'active'
                ? 'WORKOUT IN PROGRESS'
                : dayStatus === 'rest'
                  ? 'TODAY · REST DAY'
                  : `${new Intl.DateTimeFormat('en', { weekday: 'long' }).format(today)} · SCHEDULED`}
          </div>

          <h2>
            {dayStatus === 'recovery'
              ? 'Recovery selected'
              : dayStatus === 'active'
                ? activeWorkout?.template.name ?? 'Workout'
                : dayStatus === 'rest'
                  ? 'Scheduled rest day'
                  : workout?.name ?? 'Scheduled workout'}
          </h2>

          <p>
            {dayStatus === 'recovery'
              ? 'Today’s scheduled workout is not moved. The next weekday follows the plan.'
              : dayStatus === 'active'
                ? `${
                    activeWorkout?.exercises.filter(
                      (exercise) => !exercise.completed,
                    ).length ?? 0
                  } exercises remaining.`
                : dayStatus === 'rest'
                  ? 'Your weekday plan stays on schedule.'
                  : workout?.description}
          </p>

          {dayStatus === 'active' ? (
            <button className="button-primary" onClick={onResume}>
              Resume workout <Icon name="arrow" size={17} />
            </button>
          ) : dayStatus === 'rest' ? (
            <button className="button-secondary" onClick={onOpenRotation}>
              View weekly plan <Icon name="arrow" size={17} />
            </button>
          ) : (
            <button className="button-primary" onClick={onStart}>
              {dayStatus === 'recovery'
                ? `Start ${workout?.name ?? 'scheduled workout'} when ready`
                : `Start ${workout?.name ?? 'scheduled workout'} workout`}
              <Icon name="arrow" size={17} />
            </button>
          )}

          {dayStatus === 'planned' && (
            <button className="button-text" onClick={onRecover}>
              <Icon name="moon" size={16} /> Make today a recovery day
            </button>
          )}

          {dayStatus === 'active' && (
            <button className="button-text" onClick={onCancelToRecover}>
              <Icon name="moon" size={16} /> Cancel and take a recovery day
            </button>
          )}
        </div>

        <div className="hero-campaign-mark" aria-hidden="true">
          <span className="campaign-mark-top">
            HUSHHUSS · FIELD NOTES
          </span>
          <BrandMark variant="hero" />
          <span className="campaign-mark-bottom">
            TRAIN WITH INTENTION
          </span>
        </div>

        <div className="hero-foot">
          <span>
            <Icon name="clock" size={15} />{' '}
            {dayStatus === 'recovery'
              ? 'No schedule to catch up on'
              : workout?.duration ?? 'No gym session scheduled'}
          </span>

          <span className="hero-foot-divider" />

          <span>
            <Icon name="target" size={15} />{' '}
            {dayStatus === 'recovery' ? 'Recovery' : dayStatus === 'rest' ? 'Rest' : workout?.focus}
          </span>
        </div>
      </section>

      {activeWorkout && (
        <div id="active-workout">
          <WorkoutSession
            workout={activeWorkout.template}
            activeWorkout={activeWorkout}
            preferredSubstitutions={preferredSubstitutions}
            onSavePreferredSubstitution={onSavePreferredSubstitution}
            onRemovePreferredSubstitution={onRemovePreferredSubstitution}
            history={history}
            onChange={onWorkoutChange}
            onFinish={onFinish}
            onCancel={onCancel}
            {...timer}
          />
        </div>
      )}
      <ReadinessDecisionPanel
          checkIn={todayReadiness}
          workout={workout}
          activeWorkout={activeWorkout}
          onOpenCheckIn={onOpenReadiness}
          onStartScaled={onStartScaled}
          onSaveRecovery={onSaveRecovery}
        />

      <div className="today-journal-row">
        <span>{history.length} completed {history.length === 1 ? 'session' : 'sessions'}</span>
        <button className="text-link" onClick={onOpenRotation}>Weekly plan <Icon name="arrow" size={16} /></button>
      </div>
      <XpCard history={history} extras={extras} />
    </div>
  )
}

function RotationExerciseList({ workout }: { workout: Workout }) {
  const sectionFor = (index: number) => index < 4 ? 'CORE' : index < 7 ? 'LEGS' : 'ATHLETICISM'
  const isCoreAndLegs = workout.id === 'core'

  return (
    <div className={`rotation-exercises rotation-exercises-${workout.id}`} aria-label={`${workout.name} exercises`}>
      {isCoreAndLegs && <div className="rotation-exercise-section-label">CORE</div>}
      {workout.exercises.map((exercise, exerciseIndex) => {
        const startsSection = isCoreAndLegs && [4, 7].includes(exerciseIndex)
        const hasExplicitUnit = /\b(seconds?|secs?|sec|s|meters?|metres?|m|km|per side|per leg|per arm)\b/i.test(exercise.targetReps)
        const target = hasExplicitUnit ? exercise.targetReps : `${exercise.targetReps} reps`

        return (
          <Fragment key={exercise.id}>
            {startsSection && <div className="rotation-exercise-section-label">{sectionFor(exerciseIndex)}</div>}
            <div className="rotation-exercise-row">
              <span className="rotation-exercise-number">{String(exerciseIndex + 1).padStart(2, '0')}</span>
              <div className="rotation-exercise-copy">
                <span>{exercise.targetSets} sets · {target}</span>
                <strong>{exercise.name}</strong>
              </div>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

function RotationPage({
  workout,
  today,
  history,
  onStart,
  todayReadiness,
  activeWorkout,
  onOpenReadiness,
  onStartScaled,
  onSaveRecovery,
  onOpenExtras,
  onOpenCalisthenics,
}: {
  workout: Workout | null
  today: Date
  history: WorkoutRecord[]
  onStart: () => void
  todayReadiness?: ReadinessCheckIn
  activeWorkout: ActiveWorkout | null
  onOpenReadiness: () => void
  onStartScaled: () => void
  onSaveRecovery: (activity: RecoveryActivity, duration: number | null, notes: string) => Promise<boolean>
  onOpenExtras: () => void
  onOpenCalisthenics: () => void
}) {
  const weekStart = new Date(today)
  weekStart.setHours(0, 0, 0, 0)
  weekStart.setDate(weekStart.getDate() - ((today.getDay() + 6) % 7))

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">FIXED WEEKDAY TRAINING PLAN</div>
          <h1>Your weekly plan.</h1>
          <p className="page-subtitle">Monday through Friday training, with Saturday and Sunday for rest.</p>
        </div>

        <div className="weekly-chip">
          <Icon name="moon" size={16} /> SAT + SUN · REST
        </div>
      </div>

      <section className="rotation-intro panel">
        <div className="rotation-intro-icon"><Icon name={workout ? 'activity' : 'moon'} size={21} /></div>
        <div>
          <div className="eyebrow">TODAY · {new Intl.DateTimeFormat('en', { weekday: 'long' }).format(today).toUpperCase()}</div>
          <h2>{activeWorkout ? `${activeWorkout.template.name} in progress` : workout?.name ?? 'Rest day'}</h2>
          <p>{activeWorkout ? 'Your saved session remains available to resume.' : workout ? 'Start today’s scheduled session when you are ready. Missed weekday sessions are not moved or added to history.' : 'Rest is scheduled today. No gym session is carried forward.'}</p>
        </div>
        {activeWorkout || workout
          ? <button className="button-primary" onClick={onStart}>{activeWorkout ? 'Resume workout' : 'Start workout'} <Icon name="arrow" size={17} /></button>
          : <span className="tiny-pill"><Icon name="moon" size={14} /> RECOVERY DAY</span>}
      </section>

      <details className="gym-disclosure train-readiness">
        <summary>Readiness and recovery</summary>
        <ReadinessDecisionPanel
        checkIn={todayReadiness}
        workout={workout}
        activeWorkout={activeWorkout}
        onOpenCheckIn={onOpenReadiness}
        onStartScaled={onStartScaled}
        onSaveRecovery={onSaveRecovery}
      />
      </details>

      <section className="extras-plan-entry panel journey-entry"><div><div className="eyebrow">OPTIONAL · LONG-TERM SKILLS</div><h2>CALISTHENICS JOURNEY</h2><p>Record bodyweight skills and supporting foundations at your own pace.</p></div><button className="button-secondary" onClick={onOpenCalisthenics}>Explore skill paths <Icon name="arrow" size={17} /></button></section>

      <div className="rotation-list">
        {weeklyGymSchedule.map((entry, index) => {
          const item = entry.workoutId ? workouts.find((candidate) => candidate.id === entry.workoutId) ?? null : null
          const isToday = entry.dayOfWeek === today.getDay()
          const date = new Date(weekStart)
          date.setDate(weekStart.getDate() + index)
          const dateKey = getLocalDateKey(date)
          const status = item && activeWorkout?.workoutId === item.id && getLocalDateKey(new Date(activeWorkout.startedAt)) === dateKey
            ? 'In progress'
            : item && history.some(record => record.workoutId === item.id && getLocalDateKey(new Date(record.startedAt)) === dateKey)
              ? 'Completed'
              : isToday ? 'Today' : item && date > today ? 'Upcoming' : null
          return <article className={`rotation-card panel ${item?.id === 'pull' || item?.id === 'core' ? 'field-rotation-card' : ''} ${isToday ? 'current' : ''}`} key={entry.day}>
            <div className="rotation-card-top"><span className="rotation-card-number">{String(index + 1).padStart(2, '0')}</span><span className="micro-label">{entry.day.toUpperCase()}</span>{status && <span className="tiny-pill">{status}</span>}</div>
            <h3>{item?.name ?? 'Rest'}</h3>
            <p>{item?.focus ?? 'Recovery · no gym session scheduled'}</p>
            {item ? <>
              <div className="rotation-card-divider" />
              <div className="rotation-duration"><Icon name="clock" size={15} /> {item.duration}</div>
              <details className="gym-disclosure rotation-preview">
                <summary>{item.exercises.length} exercises</summary>
                <RotationExerciseList workout={item} />
              </details>
            </> : <div className="rotation-duration"><Icon name="moon" size={15} /> Rest day</div>}
          </article>
        })}
      </div>

      <section className="extras-plan-entry panel">
        <div>
          <div className="eyebrow">
            OPTIONAL SUPPLEMENTARY TRAINING
          </div>
          <h2>EXTRAS LIBRARY</h2>
          <p>
            Neck, grip, calves, posture, athleticism and mobility. Never
            part of the weekday gym schedule.
          </p>
        </div>

        <button className="button-secondary" onClick={onOpenExtras}>
          Explore EXTRAS <Icon name="arrow" size={17} />
        </button>
      </section>

      <p className="rotation-note">
        <Icon name="moon" size={16} /> A missed weekday session is skipped; later workouts stay on their scheduled day. Completed history is never generated or changed by the schedule.
      </p>
    </>
  )
}

export default App
