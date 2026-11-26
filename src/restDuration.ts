/** Validate the form without silently accepting out-of-range individual fields. */
export function parseCustomRestDuration(minutes: string, seconds: string): number | null {
  const m = Number(minutes || 0)
  const s = Number(seconds || 0)
  if (!Number.isInteger(m) || m < 0 || m > 10 || !Number.isInteger(s) || s < 0 || s > 59) return null
  const total = m * 60 + s
  return total >= 15 && total <= 600 ? total : null
}
