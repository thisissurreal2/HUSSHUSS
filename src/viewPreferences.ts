import { createContext, useCallback, useContext, useRef, useState, type Dispatch, type SetStateAction } from 'react'

// App-lifetime presentation preferences only: never part of training data or backups.
export const ViewPreferences = createContext<Map<string, unknown> | null>(null)
export function useViewPreference<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const preferences = useContext(ViewPreferences)
  const [value, setValue] = useState<T>(() => preferences?.has(key) ? preferences.get(key) as T : initial)
  const current = useRef(value)
  const update = useCallback<Dispatch<SetStateAction<T>>>((change) => {
    const next = typeof change === 'function' ? (change as (value: T) => T)(current.current) : change
    current.current = next
    preferences?.set(key, next)
    setValue(next)
  }, [key, preferences])
  return [value, update]
}
