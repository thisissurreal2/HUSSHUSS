import { useEffect, useRef, useState } from 'react'
import {
  createEncryptedBackup,
  createEncryptedBackupWithFingerprint,
  createPlainBackup,
  fingerprintBackupData,
  getCurrentBackupFingerprint,
  getRestoreSafetyDate,
  parseBackup,
  parseBackupFile,
  restoreBackup,
  restorePreviousDataSnapshot,
  type BackupBundle,
} from './backupStorage'
import { forgetPairingSecret, MIN_PAIRING_SECRET_LENGTH, savePairingSecret } from './pairing'
import { getPendingLocalChanges } from './localSyncQueue'
import { ConnectionError, disconnectDevice, prepareInstallation, requestGitHubStatus, verifyInstallation, type GitHubConnectionStatus } from './githubConnection'
import { readRemoteSyncState, writeRemoteSyncState, type LocalRevisions, type RemoteSyncState } from './localDatabase'
import {
  downloadRemoteBackup,
  getRemoteBackupStatus,
  RemoteSyncError,
  uploadEncryptedBackup,
  type RemoteBackupInfo,
  type RemoteBackupStatus,
} from './githubSync'

function downloadJson(text: string, suffix: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `husshuss-backup-${new Date().toISOString().slice(0, 10)}-${suffix}.json`
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function BackupRecovery({ onRestored, getRevisions, active = true }: { onRestored: () => void; getRevisions: () => LocalRevisions; active?: boolean }) {
  const feedbackRef = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [exportPassphrase, setExportPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [importPassphrase, setImportPassphrase] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [validatedBundle, setValidatedBundle] = useState<BackupBundle | null>(null)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [githubStatus, setGithubStatus] = useState<GitHubConnectionStatus>({ kind: 'checking' })
  const [connectionBusy, setConnectionBusy] = useState(false)
  const [pairingInput, setPairingInput] = useState('')
  const [existingInstallState, setExistingInstallState] = useState<string | null>(null)
  const [installationId, setInstallationId] = useState('')
  const [connectionMessage, setConnectionMessage] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    return new URLSearchParams(window.location.search).get('github_connection') === 'failed'
      ? 'GitHub could not verify the selected private repository. No fitness data was sent.'
      : null
  })
  const [remoteBackupStatus, setRemoteBackupStatus] = useState<RemoteBackupStatus | null>(null)
  const [remoteSyncState, setRemoteSyncState] = useState<RemoteSyncState | null>(null)
  const [localFingerprint, setLocalFingerprint] = useState<string | null>(null)
  const [localChangesPending, setLocalChangesPending] = useState(false)
  const [remoteChangesPending, setRemoteChangesPending] = useState(false)
  const [cloudPassphrase, setCloudPassphrase] = useState('')
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false)
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string | null>(null)
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null)
  const [cloudExpanded, setCloudExpanded] = useState(false)
  const [remoteRestoreCandidate, setRemoteRestoreCandidate] = useState<{
    bundle: BackupBundle
    remote: RemoteBackupInfo
  } | null>(null)
  const [restoreSafetyDate, setRestoreSafetyDate] = useState<string | null>(null)
  const [recoveryReadError, setRecoveryReadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const remoteStatusRequest = useRef<symbol | null>(null)

  useEffect(() => {
    if (active && (error || cloudSyncError)) feedbackRef.current?.focus()
  }, [active, error, cloudSyncError])

  useEffect(() => {
    let active = true
    void getRestoreSafetyDate().then(date => {
      if (active) setRestoreSafetyDate(date)
    }).catch(() => { if (active) setRecoveryReadError(true) })
    return () => { active = false }
  }, [])

  // Open the disclosure when an operation reports feedback, not in a render effect.
  function reportCloudSyncError(value: string) {
    setCloudSyncError(value)
    setCloudExpanded(true)
  }

  function reportCloudSyncMessage(value: string) {
    setCloudSyncMessage(value)
    setCloudExpanded(true)
  }

  function handleCloudAuthorization(cause: unknown) {
    if (!(cause instanceof RemoteSyncError)) return
    if (cause.code === 'pairing_required') setGithubStatus({ kind: 'pairing-required' })
    else if (cause.code === 'not_connected') setGithubStatus({ kind: 'not-connected' })
    else if (cause.code === 'installation_not_verified') setGithubStatus({ kind: 'verification-unavailable' })
    else return
    setConnectionMessage('Cloud backup requires a verified connection. Check the connection for this browser before retrying.')
  }

  async function refreshCloudBackupStatus() {
    const request = Symbol()
    remoteStatusRequest.current = request
    try {
      const [remote, savedState, fingerprint] = await Promise.all([
        getRemoteBackupStatus(),
        readRemoteSyncState(),
        getCurrentBackupFingerprint(),
      ])
      if (request !== remoteStatusRequest.current) return
      setCloudSyncError(null)
      setRemoteBackupStatus(remote)
      setRemoteSyncState(savedState)
      setLocalFingerprint(fingerprint)
      setLocalChangesPending(!savedState || savedState.localFingerprint !== fingerprint)
      setRemoteChangesPending(savedState
        ? !remote.exists || remote.sha !== savedState.sha
        : remote.exists)
    } catch (cause) {
      if (request !== remoteStatusRequest.current) return
      handleCloudAuthorization(cause)
      setRemoteBackupStatus(null)
      reportCloudSyncError('Could not check the remote backup or local sync state. No data was changed.')
    }
  }

  useEffect(() => {
    let active = true
    const refresh = () => {
      void getPendingLocalChanges()
      .then((changes) => { if (active) setPendingCount(changes.length) })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not read the local sync queue.')
      })
    }
    refresh()
    window.addEventListener('husshuss:local-queue-updated', refresh)
    return () => {
      active = false
      window.removeEventListener('husshuss:local-queue-updated', refresh)
    }
  }, [])

  useEffect(() => {
    if (githubStatus.kind !== 'connected') return
    const timer = window.setTimeout(() => { void refreshCloudBackupStatus() }, 0)
    return () => {
      window.clearTimeout(timer)
      remoteStatusRequest.current = null
      setRemoteRestoreCandidate(null)
      setRemoteBackupStatus(null)
      setCloudPassphrase('')
      setCloudSyncMessage(null)
      setCloudSyncError(null)
    }
  }, [githubStatus.kind])

  useEffect(() => {
    let active = true
    const result = new URLSearchParams(window.location.search).get('github_connection')
    if (result === 'failed' || result === 'complete') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
    }

    async function refreshConnection() {
      try {
        const status = await requestGitHubStatus()
        if (active) setGithubStatus(status)
      } catch {
        if (active) setGithubStatus({ kind: 'unavailable' })
      }
    }

    void refreshConnection()
    return () => { active = false }
  }, [])

  async function refreshGitHubStatus() {
    setGithubStatus({ kind: 'checking' })
    try {
      setGithubStatus(await requestGitHubStatus())
    } catch {
      setGithubStatus({ kind: 'unavailable' })
    }
  }

  function connectionFailure(cause: unknown) {
    setExistingInstallState(null)
    if (cause instanceof ConnectionError && cause.needsPairing) {
      forgetPairingSecret()
      setGithubStatus({ kind: 'pairing-required' })
    }
    setConnectionMessage(cause instanceof ConnectionError ? cause.message : 'Connection could not be confirmed. Check status before retrying.')
  }

  async function pairDevice() {
    setConnectionBusy(true)
    setConnectionMessage(null)
    try {
      savePairingSecret(pairingInput)
      setPairingInput('')
      const status = await requestGitHubStatus()
      setGithubStatus(status)
      if (status.kind === 'pairing-required') {
        forgetPairingSecret()
        setConnectionMessage('Pairing was not accepted. Check the pairing secret and try again.')
      }
    } catch {
      setConnectionMessage('Could not complete pairing on this device. Check browser storage and connection status.')
    } finally {
      setConnectionBusy(false)
    }
  }

  async function prepareExistingInstallation() {
    setConnectionBusy(true)
    setConnectionMessage(null)
    try {
      setExistingInstallState(await prepareInstallation())
    } catch (cause) {
      connectionFailure(cause)
    } finally {
      setConnectionBusy(false)
    }
  }

  async function connectExistingInstallation() {
    if (!existingInstallState || !/^\d{1,20}$/.test(installationId)) return
    setConnectionBusy(true)
    setConnectionMessage(null)
    try {
      setGithubStatus(await verifyInstallation(existingInstallState, installationId))
      setConnectionMessage('The private repository installation was verified for this device.')
      setExistingInstallState(null)
      setInstallationId('')
    } catch (cause) {
      connectionFailure(cause)
    } finally {
      setConnectionBusy(false)
    }
  }

  async function disconnectGitHub() {
    if (connectionBusy || busy || cloudSyncBusy) return
    if (!window.confirm('Disconnect this browser from GitHub backup? Your local records, remote backup and GitHub App installation will be kept.')) return
    setConnectionBusy(true)
    setConnectionMessage(null)
    try {
      await disconnectDevice()
      forgetPairingSecret()
      setGithubStatus({ kind: 'pairing-required' })
      setRemoteSyncState(null)
      setConnectionMessage('This browser is disconnected from GitHub backup.')
    } catch (cause) {
      connectionFailure(cause)
      if (!(cause instanceof ConnectionError && cause.needsPairing)) await refreshGitHubStatus()
    } finally {
      setConnectionBusy(false)
    }
  }

  async function uploadCloudBackup(reviewedRemote?: RemoteBackupInfo | 'new') {
    if (busy || cloudSyncBusy) return
    if (githubStatus.kind !== 'connected' || !remoteBackupStatus || !localFingerprint) return
    const reviewedRemoteInfo = typeof reviewedRemote === 'object' ? reviewedRemote : null
    const replacingReviewedRemote = reviewedRemoteInfo !== null
    const recreatingMissingRemote = reviewedRemote === 'new'
    if (remoteChangesPending && !replacingReviewedRemote && !recreatingMissingRemote) {
      reportCloudSyncError('The remote backup changed or this device has no matching baseline. Download and review it before replacing anything.')
      return
    }
    if (recreatingMissingRemote && (remoteBackupStatus.exists || !remoteSyncState)) return
    if (cloudPassphrase.length < 12) {
      reportCloudSyncError('Use the encrypted-backup passphrase with at least 12 characters.')
      return
    }
    const confirmation = replacingReviewedRemote
      ? 'You validated the current remote backup. Replace it with this device’s local data? The two versions will not be merged.'
      : recreatingMissingRemote
        ? 'The previously synced remote backup is missing. Create a new encrypted backup from this device’s local data? The deleted remote version cannot be recovered here.'
        : 'Encrypt the current local workout history (including EXTRAS), measurement, and athletic data with this passphrase and upload it to your private GitHub repository?'
    if (!window.confirm(confirmation)) return

    setCloudSyncBusy(true)
    setCloudSyncError(null)
    setCloudSyncMessage(null)
    setRemoteRestoreCandidate(null)
    try {
      const currentRemote = await getRemoteBackupStatus()
      const expectedRemoteMatches = reviewedRemoteInfo
        ? currentRemote.exists && currentRemote.sha === reviewedRemoteInfo.sha
        : recreatingMissingRemote
          ? !currentRemote.exists
          : remoteSyncState
            ? currentRemote.exists && currentRemote.sha === remoteSyncState.sha
            : !currentRemote.exists
      if (!expectedRemoteMatches) {
        setRemoteBackupStatus(currentRemote)
        setRemoteChangesPending(true)
        reportCloudSyncError('The remote backup changed before upload. Nothing was overwritten; check the current version and review it before trying again.')
        return
      }

      const { encryptedBackup, localFingerprint: snapshotFingerprint } =
        await createEncryptedBackupWithFingerprint(cloudPassphrase)
      const expected = reviewedRemoteInfo
        ? {
            sha: reviewedRemoteInfo.sha,
            revision: reviewedRemoteInfo.revision,
            versionId: reviewedRemoteInfo.versionId,
          }
        : !recreatingMissingRemote && remoteSyncState
        ? {
            sha: remoteSyncState.sha,
            revision: remoteSyncState.revision,
            versionId: remoteSyncState.versionId,
          }
        : { sha: null, revision: null, versionId: null }
      const uploaded = await uploadEncryptedBackup(encryptedBackup, expected)
      const savedState: RemoteSyncState = {
        id: 'github-backup-v1',
        sha: uploaded.sha,
        revision: uploaded.revision,
        versionId: uploaded.versionId,
        updatedAt: uploaded.updatedAt,
        localFingerprint: snapshotFingerprint,
      }
      try {
        await writeRemoteSyncState(savedState)
      } catch {
        await refreshCloudBackupStatus()
        reportCloudSyncError('The encrypted backup was uploaded, but this device could not save its sync marker. Check remote status before retrying.')
        return
      }
      setRemoteSyncState(savedState)
      setRemoteBackupStatus({ exists: true, sha: uploaded.sha, size: uploaded.size })
      let currentFingerprint: string
      try {
        currentFingerprint = await getCurrentBackupFingerprint()
      } catch {
        setLocalFingerprint(null)
        setRemoteBackupStatus(null)
        reportCloudSyncError('The encrypted backup was uploaded. Check remote status again to compare it with the latest local data.')
        return
      }
      setLocalFingerprint(currentFingerprint)
      setLocalChangesPending(currentFingerprint !== snapshotFingerprint)
      setRemoteChangesPending(false)
      reportCloudSyncMessage(currentFingerprint === snapshotFingerprint
        ? `Encrypted backup uploaded as revision ${uploaded.revision}.`
        : `Revision ${uploaded.revision} was uploaded; local data changed during the upload and still needs syncing.`)
    } catch (cause) {
      handleCloudAuthorization(cause)
      if (cause instanceof RemoteSyncError && cause.code === 'remote_conflict') {
        setRemoteBackupStatus(cause.remote)
        setRemoteChangesPending(true)
        reportCloudSyncError(cause.remote === null
          ? 'The remote backup changed during upload. Nothing was overwritten; check remote backup status before retrying.'
          : 'The remote backup changed. Nothing was overwritten; review the current remote status before choosing which version to keep.')
      } else if (cause instanceof RemoteSyncError && cause.code === 'payload_too_large') {
        reportCloudSyncError('The encrypted backup exceeds the 50 MB cloud upload limit. Local data was not changed.')
      } else {
        reportCloudSyncError('Could not upload the encrypted backup. Local data was not changed; check the connection and try again.')
      }
    } finally {
      setCloudPassphrase('')
      setCloudSyncBusy(false)
    }
  }

  async function validateRemoteBackup() {
    if (busy || cloudSyncBusy) return
    if (githubStatus.kind !== 'connected') return
    if (cloudPassphrase.length < 12) {
      reportCloudSyncError('Enter the encrypted-backup passphrase with at least 12 characters.')
      return
    }
    setCloudSyncBusy(true)
    setCloudSyncError(null)
    setCloudSyncMessage(null)
    setRemoteRestoreCandidate(null)
    try {
      const downloaded = await downloadRemoteBackup()
      if (!downloaded) {
        setRemoteBackupStatus({ exists: false })
        setRemoteChangesPending(Boolean(remoteSyncState))
        reportCloudSyncMessage('No remote backup exists. Local data has not been changed.')
        return
      }
      const bundle = await parseBackup(downloaded.backup, cloudPassphrase)
      setRemoteBackupStatus({ exists: true, sha: downloaded.remote.sha, size: downloaded.remote.size })
      setRemoteRestoreCandidate({ bundle, remote: downloaded.remote })
      reportCloudSyncMessage(
        `Validated revision ${downloaded.remote.revision}: ${bundle.data.workouts.history.length} workouts, `
        + `${bundle.data.measurements.sessions.length} measurement sessions, and `
        + `${bundle.data.athletic.records.length} athletic records. No local data has been changed.`,
      )
    } catch (cause) {
      handleCloudAuthorization(cause)
      reportCloudSyncError('The remote backup could not be downloaded or validated. Check the passphrase and connection; local data was not changed.')
    } finally {
      setCloudPassphrase('')
      setCloudSyncBusy(false)
    }
  }

  async function restoreRemoteBackup() {
    if (busy || cloudSyncBusy) return
    if (!remoteRestoreCandidate || githubStatus.kind !== 'connected') return
    if (!window.confirm('Replace this device’s workouts (including EXTRAS), measurements, and athletic records with the validated remote backup? A recovery snapshot of current local data will be saved first.')) return
    setCloudSyncBusy(true)
    setCloudSyncError(null)
    setCloudSyncMessage(null)
    let localDataReplaced = false
    const expected = getRevisions()
    try {
      const latestRemote = await getRemoteBackupStatus()
      if (!latestRemote.exists || latestRemote.sha !== remoteRestoreCandidate.remote.sha) {
        setRemoteBackupStatus(latestRemote)
        setRemoteChangesPending(true)
        setRemoteRestoreCandidate(null)
        reportCloudSyncError('The remote backup changed after validation. Download and review the latest version before restoring.')
        return
      }
      const restored = await restoreBackup(remoteRestoreCandidate.bundle, expected)
      localDataReplaced = true
      // A second tab can already have edited the database after the restore committed.
      const fingerprint = await fingerprintBackupData(restored)
      const savedState: RemoteSyncState = {
        id: 'github-backup-v1',
        sha: remoteRestoreCandidate.remote.sha,
        revision: remoteRestoreCandidate.remote.revision,
        versionId: remoteRestoreCandidate.remote.versionId,
        updatedAt: remoteRestoreCandidate.remote.updatedAt,
        localFingerprint: fingerprint,
      }
      await writeRemoteSyncState(savedState)
      setRemoteSyncState(savedState)
      setRemoteChangesPending(false)
      setRemoteRestoreCandidate(null)
      reportCloudSyncMessage(`Revision ${savedState.revision} was restored. A safety snapshot of the previous local data is available.`)
      onRestored()
    } catch (cause) {
      handleCloudAuthorization(cause)
      reportCloudSyncError(localDataReplaced
        ? 'The remote data was restored, but this device could not save its sync marker. A local recovery snapshot is available; check status before syncing.'
        : 'The remote backup could not be restored. Check local storage and the recovery snapshot before trying again.')
      if (localDataReplaced) {
        setRemoteRestoreCandidate(null)
        onRestored()
      }
    } finally {
      setCloudPassphrase('')
      setCloudSyncBusy(false)
    }
  }

  async function exportEncrypted() {
    if (cloudSyncBusy) return
    setError(null)
    setMessage(null)
    if (exportPassphrase.length < 12) {
      setError('Use a passphrase with at least 12 characters.')
      return
    }
    if (exportPassphrase !== confirmPassphrase) {
      setError('The passphrases do not match.')
      return
    }
    setBusy(true)
    try {
      downloadJson(await createEncryptedBackup(exportPassphrase), 'encrypted')
      setMessage('Encrypted backup prepared for download. Keep the passphrase separate so you can restore it.')
      setExportPassphrase('')
      setConfirmPassphrase('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the encrypted backup.')
    } finally {
      setExportPassphrase('')
      setConfirmPassphrase('')
      setBusy(false)
    }
  }

  async function exportPlaintext() {
    if (cloudSyncBusy) return
    setError(null)
    setMessage(null)
    if (!window.confirm('This file contains readable personal workout and body data. Save it only in a location you trust. Continue?')) return
    setBusy(true)
    try {
      downloadJson(await createPlainBackup(), 'plaintext')
      setMessage('Plaintext backup prepared for download. Anyone with the file can read its contents.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the backup.')
    } finally {
      setBusy(false)
    }
  }

  async function validateSelectedFile() {
    if (cloudSyncBusy) return
    if (!selectedFile) return
    setBusy(true)
    setError(null)
    setMessage(null)
    setValidatedBundle(null)
    try {
      const bundle = await parseBackupFile(selectedFile, importPassphrase)
      setValidatedBundle(bundle)
      setImportPassphrase('')
      const workoutCount = bundle.data.workouts.history.length
      const measurementCount = bundle.data.measurements.sessions.length
      const assessmentCount = bundle.data.athletic.records.length
      setMessage(`Validated: ${workoutCount} completed workouts, ${measurementCount} measurement sessions, and ${assessmentCount} athletic records. No data has been changed yet.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not validate this backup.')
    } finally {
      setImportPassphrase('')
      setBusy(false)
    }
  }

  async function performRestore() {
    if (cloudSyncBusy) return
    if (!validatedBundle) return
    if (!window.confirm('Replace all HUSSHUSS workout history (including EXTRAS), measurement, and athletic data on this device with this backup? A recovery snapshot of the current data will be saved first.')) return
    setError(null)
    setMessage(null)
    setBusy(true)
    try {
      await restoreBackup(validatedBundle, getRevisions())
      onRestored()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Restore failed.')
    } finally {
      setImportPassphrase('')
      setCloudPassphrase('')
      setBusy(false)
    }
  }

  async function restorePrevious() {
    if (cloudSyncBusy) return
    if (!window.confirm('Restore your records from the last local recovery point? Your current records will become the new recovery point.')) return
    setError(null)
    setMessage(null)
    setBusy(true)
    try {
      await restorePreviousDataSnapshot(getRevisions())
      onRestored()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not restore the safety snapshot.')
    } finally {
      setImportPassphrase('')
      setCloudPassphrase('')
      setBusy(false)
    }
  }

  return (
    <div className="backup-recovery">
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR DATA · BACKUP & RECOVERY</div>
          <h1>Keep a copy. Keep control.</h1>
          <p className="page-subtitle">Local records stay primary. Export, restore, or explicitly sync an encrypted backup.</p>
        </div>
        <div className="weekly-chip">LOCAL FIRST</div>
      </div>

      <nav className="backup-section-nav" aria-label="Backup sections"><a href="#backup-connection">Remote connection</a><a href="#backup-files">Encrypted file</a><a href="#backup-restore">Restore &amp; recovery</a></nav>
      {(message || error || cloudSyncError) && <div className="backup-feedback" ref={feedbackRef} tabIndex={-1}>{message && <p className="backup-message" role="status">{message}</p>}{error && <p className="backup-error" role="alert">{error}</p>}{cloudSyncError && <p className="backup-error" role="alert">{cloudSyncError}</p>}</div>}
      <section className="backup-status panel" id="backup-connection">
        <div>
          <div className="eyebrow">REMOTE CONNECTION</div>
          <h2>
            {githubStatus.kind === 'connected' ? 'Private repository verified'
              : githubStatus.kind === 'pairing-required' ? 'Pair this browser'
              : githubStatus.kind === 'not-connected' ? 'Not connected'
                : githubStatus.kind === 'not-configured' ? 'Connection setup unavailable'
                    : githubStatus.kind === 'verification-unavailable' ? 'Unable to verify connection'
                    : githubStatus.kind === 'unavailable' ? 'Status unavailable'
                    : 'Checking connection'}
          </h2>
          <p aria-live="polite">
            {githubStatus.kind === 'connected'
              ? `Verified ${new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(githubStatus.verifiedAt))}. ${'thisissurreal2/HUSSHUSS-data'} is private.`
              : githubStatus.kind === 'pairing-required'
                ? 'Enter your HUSHHUSS device pairing code to check the GitHub connection. Use the pairing code supplied by the app owner.'
              : githubStatus.kind === 'not-connected'
                ? 'No GitHub installation is connected to this device. Fitness data remains local.'
                : githubStatus.kind === 'not-configured'
                  ? 'The secure connection service is not configured. Nothing is uploaded.'
                  : githubStatus.kind === 'verification-unavailable'
                    ? 'GitHub could not verify the existing installation. No connected state is assumed, and no fitness data was sent.'
                  : githubStatus.kind === 'unavailable'
                    ? 'The secure connection service could not be reached or returned an invalid status. No connected state is assumed.'
                    : 'Checking with the secure connection service…'}
          </p>
          <p>Cloud transfer is limited to encrypted backups and requires a verified private repository connection for this device.</p>
          {githubStatus.kind === 'not-connected' && <details className="gym-disclosure backup-setup"><summary>Connection setup instructions</summary><p>In GitHub, install the HUSHHUSS GitHub App on the private thisissurreal2/HUSSHUSS-data repository only. If it is already installed, open Settings → Applications → Installed GitHub Apps → Configure. Copy the numeric ID at the end of the installation URL, then choose Connect this device here.</p><p>This uses an existing GitHub App installation. Pairing verifies this browser; it does not upload your records.</p></details>}
          {connectionMessage && <p className="connection-message" role="status">{connectionMessage}</p>}
          <div className="backup-actions connection-actions">
            {githubStatus.kind === 'pairing-required' && <>
              <label>Device pairing code<input type="password" autoComplete="off" value={pairingInput}
                onChange={(event) => setPairingInput(event.target.value)} /></label>
              <button type="button" className="button-primary" disabled={connectionBusy || pairingInput.trim().length < MIN_PAIRING_SECRET_LENGTH}
                onClick={() => void pairDevice()}>Pair this browser</button>
            </>}
            {githubStatus.kind === 'not-connected' && !existingInstallState && <button className="button-primary"
              type="button" disabled={connectionBusy || cloudSyncBusy} onClick={() => void prepareExistingInstallation()}>
              Connect this device
            </button>}
            {(githubStatus.kind === 'connected' || githubStatus.kind === 'verification-unavailable') && (
              <button className="button-secondary" type="button" disabled={connectionBusy || cloudSyncBusy} onClick={() => void disconnectGitHub()}>
                Disconnect this device
              </button>
            )}
            <button
              className="button-secondary"
              type="button"
              disabled={connectionBusy || cloudSyncBusy || githubStatus.kind === 'checking'}
              onClick={() => void refreshGitHubStatus()}
            >
              Check status
            </button>
          </div>
          {existingInstallState && githubStatus.kind === 'not-connected' && (
            <div className="existing-installation-connect">
              <label>
                <span>GitHub installation ID</span>
                <input
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={20}
                  pattern="[0-9]{1,20}"
                  value={installationId}
                  onChange={(event) => setInstallationId(event.target.value)}
                  aria-describedby="existing-installation-help"
                />
              </label>
              <p id="existing-installation-help">
                Find the numeric ID in the GitHub installation settings page URL. HUSSHUSS treats it as untrusted and verifies it directly with GitHub.
              </p>
              <div className="backup-actions">
                <button
                  className="button-primary"
                  type="button"
                  disabled={connectionBusy || cloudSyncBusy || !existingInstallState || !/^\d{1,20}$/.test(installationId)}
                  onClick={() => void connectExistingInstallation()}
                >
                  {connectionBusy ? 'Verifying…' : 'Verify and connect'}
                </button>
                <button
                  className="button-secondary"
                  type="button"
                  disabled={connectionBusy || cloudSyncBusy}
                  onClick={() => {
                    setExistingInstallState(null)
                    setInstallationId('')
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="backup-queue-count">
          <strong>{pendingCount === null ? '—' : pendingCount}</strong>
          <span>local data areas awaiting a backup</span>
        </div>
      </section>

      <details className="backup-panel panel backup-cloud" open={cloudExpanded} onToggle={event => setCloudExpanded(event.currentTarget.open)}><summary>Remote encrypted backup</summary>
        <div>
          <div className="eyebrow">ENCRYPTED CLOUD BACKUP</div>
          <h2>Sync an encrypted backup</h2>
        </div>
        <p>
          HUSSHUSS encrypts the complete backup in this browser with AES-256-GCM before upload. The GitHub service stores and returns only the encrypted file; it never receives your passphrase or plaintext fitness data. GitHub is not a guaranteed permanent backup.
        </p>
        <p aria-live="polite">
          {githubStatus.kind !== 'connected'
            ? 'Connect and verify the private repository before using encrypted cloud backup.'
            : remoteBackupStatus === null
              ? cloudSyncError ? 'Remote backup status is unconfirmed.' : 'Checking remote backup status…'
              : remoteBackupStatus.exists
                ? `A remote encrypted backup exists (${formatBytes(remoteBackupStatus.size)}).`
                : 'No remote backup exists yet.'}
        </p>
        {githubStatus.kind === 'connected' && remoteBackupStatus !== null && (
          <p>
            {localChangesPending ? 'Local data differs from this device’s last synced snapshot.'
              : remoteSyncState ? 'Local data matches this device’s last synced snapshot.'
                : 'This device has no saved sync baseline.'}
            {remoteChangesPending
              ? remoteBackupStatus.exists
                ? ' The remote version differs from this device’s baseline; download and validate it before choosing which version to keep.'
                : ' The previously synced remote file is missing; a new upload requires an explicit confirmation.'
              : ''}
          </p>
        )}
        {remoteSyncState && <p className="backup-sync-baseline">Last recorded remote version: {new Date(remoteSyncState.updatedAt).toLocaleString()}. This timestamp alone does not verify that a file can be restored.</p>}
        <label className="backup-passphrase-import">
          <span>Encryption passphrase · 12 characters minimum</span>
          <input
            autoComplete="new-password"
            type="password"
            value={cloudPassphrase}
            onChange={(event) => setCloudPassphrase(event.target.value)}
          />
        </label>
        <div className="backup-actions">
          <button
            className="button-secondary"
            type="button"
            disabled={githubStatus.kind !== 'connected' || connectionBusy || cloudSyncBusy || busy}
            onClick={() => void refreshCloudBackupStatus()}
          >
            Check remote backup
          </button>
          <button
            className="button-primary"
            type="button"
            disabled={githubStatus.kind !== 'connected' || connectionBusy || cloudSyncBusy || busy || !localChangesPending
              || remoteChangesPending || remoteBackupStatus === null || cloudPassphrase.length < 12}
            onClick={() => void uploadCloudBackup()}
          >
            {cloudSyncBusy ? 'Working…' : 'Encrypt and upload'}
          </button>
          {remoteChangesPending && remoteRestoreCandidate && githubStatus.kind === 'connected' && (
            <button
              className="button-secondary"
              type="button"
              disabled={githubStatus.kind !== 'connected' || connectionBusy || cloudSyncBusy || busy || cloudPassphrase.length < 12}
              onClick={() => void uploadCloudBackup(remoteRestoreCandidate.remote)}
            >
              Keep local data and replace remote
            </button>
          )}
          {remoteChangesPending && remoteBackupStatus?.exists === false && remoteSyncState && (
            <button
              className="button-secondary"
              type="button"
              disabled={githubStatus.kind !== 'connected' || connectionBusy || cloudSyncBusy || busy || cloudPassphrase.length < 12}
              onClick={() => void uploadCloudBackup('new')}
            >
              Create a new remote backup
            </button>
          )}
          <button
            className="button-secondary"
            type="button"
            disabled={githubStatus.kind !== 'connected' || connectionBusy || cloudSyncBusy || busy
              || remoteBackupStatus?.exists !== true || cloudPassphrase.length < 12}
            onClick={() => void validateRemoteBackup()}
          >
            Download and validate
          </button>
          {remoteRestoreCandidate && githubStatus.kind === 'connected' && (
            <button
              className="button-primary"
              type="button"
              disabled={githubStatus.kind !== 'connected' || connectionBusy || cloudSyncBusy || busy}
              onClick={() => void restoreRemoteBackup()}
            >
              Restore validated remote backup
            </button>
          )}
        </div>
        {cloudSyncMessage && <p className="backup-message" role="status">{cloudSyncMessage}</p>}

      </details>

      <section className="backup-panel panel" id="backup-files">
        <div className="performance-section-heading">
          <div>
            <div className="eyebrow">EXPORT</div>
            <h2>Create a portable backup</h2>
          </div>
        </div>
        <p>Encrypted exports use AES-256-GCM and a passphrase-derived key. The passphrase is never saved; losing it makes that file unrecoverable.</p>
        <div className="backup-fields">
          <label>
            <span>Backup passphrase · 12 characters minimum</span>
            <input autoComplete="new-password" type="password" value={exportPassphrase} onChange={(event) => setExportPassphrase(event.target.value)} />
          </label>
          <label>
            <span>Confirm passphrase</span>
            <input autoComplete="new-password" type="password" value={confirmPassphrase} onChange={(event) => setConfirmPassphrase(event.target.value)} />
          </label>
        </div>
        <div className="backup-actions">
          <button className="button-primary" type="button" disabled={busy || cloudSyncBusy} onClick={() => void exportEncrypted()}>
            {busy ? 'Preparing…' : 'Download encrypted backup'}
          </button>
        </div><details className="gym-disclosure backup-advanced"><summary>Advanced · unencrypted export</summary><p>This readable file contains personal training and measurement data. Use only when you specifically need an unencrypted copy.</p><div className="backup-actions"><button className="button-secondary" type="button" disabled={busy || cloudSyncBusy} onClick={() => void exportPlaintext()}>Download plaintext JSON</button></div></details>
      </section>

      <section className="backup-panel panel" id="backup-restore">
        <div>
          <div className="eyebrow">RECOVERY</div>
          <h2>Restore from a backup</h2>
        </div>
        <p>Choose a HUSSHUSS JSON backup. It is fully validated before any data is changed; a local recovery point protects the records being replaced.</p>
        <label className="backup-file-label">
          <span>Backup file</span>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null
              setSelectedFile(file)
              setValidatedBundle(null)
              setMessage(file ? `${file.name} · ${formatBytes(file.size)}` : null)
              setError(null)
            }}
          />
        </label>
        {selectedFile && (
          <label className="backup-passphrase-import">
            <span>Backup passphrase · only needed for encrypted files</span>
            <input autoComplete="off" type="password" value={importPassphrase} onChange={(event) => {
              setImportPassphrase(event.target.value)
              setValidatedBundle(null)
            }} />
          </label>
        )}
        <div className="backup-actions">
          <button className="button-secondary" type="button" disabled={!selectedFile || busy || cloudSyncBusy} onClick={() => void validateSelectedFile()}>
            {busy ? 'Checking…' : 'Validate backup'}
          </button>
          {validatedBundle && <button className="button-primary" type="button" disabled={busy || cloudSyncBusy} onClick={() => void performRestore()}>Replace local data</button>}
        </div>
        {recoveryReadError && <p className="backup-error" role="alert">Could not read the local recovery point. Reopen this screen to try again.</p>}
        {restoreSafetyDate && (
          <div className="backup-safety-restore">
            <p>Local recovery point · {new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(restoreSafetyDate))}.</p>
            <button type="button" className="button-secondary" disabled={busy || cloudSyncBusy} onClick={() => void restorePrevious()}>
              Restore previous local state
            </button>
          </div>
        )}

      </section>

      <section className="backup-note">
        <strong>Important</strong>
        <span>These backups include workout history, unfinished workout state, EXTRAS history and unfinished draft, readiness and recovery records, IsoTeFle and archived Jin Gu records, body measurements, and athletic assessments. They do not include unrelated browser data. Store exported files securely.</span>
      </section>
    </div>
  )
}
