import { useEffect, useState } from 'react'

type ShellStatus = 'checking' | 'ready' | 'waiting' | 'unavailable'

export function useApplicationShell() {
  const supported = import.meta.env.PROD && 'serviceWorker' in navigator
  const [shell, setShell] = useState<ShellStatus>(supported ? 'checking' : 'unavailable')
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const listeners = new AbortController()
    const { signal } = listeners
    const updateNetwork = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateNetwork, { signal })
    window.addEventListener('offline', updateNetwork, { signal })

    if (!supported) return () => listeners.abort()

    const serviceWorker = navigator.serviceWorker
    let registration: ServiceWorkerRegistration | undefined
    let stopProbe: (() => void) | undefined
    const report = () => {
      if (signal.aborted) return
      stopProbe?.()
      if (registration?.waiting) setShell('waiting')
      else if (serviceWorker.controller) {
        const channel = new MessageChannel()
        const timeout = window.setTimeout(() => finish(false), 3000)
        stopProbe = () => {
          window.clearTimeout(timeout)
          channel.port1.close()
        }
        const finish = (available: boolean) => {
          stopProbe?.()
          setShell(available ? 'ready' : 'unavailable')
        }
        channel.port1.onmessage = (event) => finish(event.data === true)
        serviceWorker.controller.postMessage('offline-shell-status', [channel.port2])
      } else {
        const installing = registration?.installing
        setShell(installing && installing.state !== 'redundant' ? 'checking' : 'unavailable')
      }
    }
    const observeInstallation = () => {
      registration?.installing?.addEventListener('statechange', report, { signal })
      report()
    }

    serviceWorker.addEventListener('controllerchange', report, { signal })
    void serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((result) => {
        if (signal.aborted) return
        registration = result
        registration.addEventListener('updatefound', observeInstallation, { signal })
        observeInstallation()
      })
      .catch(report)

    return () => {
      listeners.abort()
      stopProbe?.()
    }
  }, [supported])

  return { shell, online }
}
