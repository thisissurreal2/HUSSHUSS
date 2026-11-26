export const ENDED_WORKOUT_ALERT_ERROR = 'Your workout change was saved, but its background rest alert could not be cancelled. An old alert may still arrive.'

/** Keep a failed save's timer intact; enqueue cancellation after a committed end only. */
export async function cancelAlertAfterSavedEnd(save: Promise<boolean>, cancel: () => Promise<void>, reportFailure: (message: string) => void): Promise<boolean> {
  const saved = await save
  if (saved) {
    // Normalize both synchronous failures and rejected promises without reporting a saved workout as failed.
    try {
      void cancel().catch(() => reportFailure(ENDED_WORKOUT_ALERT_ERROR))
    } catch {
      reportFailure(ENDED_WORKOUT_ALERT_ERROR)
    }
  }
  return saved
}
