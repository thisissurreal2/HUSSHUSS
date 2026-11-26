import { pairingHeaders } from './pairing'
import { withConnectionTimeout } from './connectionRequest'

export type GitHubConnectionStatus =
  | { kind: 'checking' }
  | { kind: 'pairing-required' }
  | { kind: 'not-configured' }
  | { kind: 'not-connected' }
  | { kind: 'connected'; verifiedAt: string }
  | { kind: 'verification-unavailable' }
  | { kind: 'unavailable' }

type ConnectionRoute = 'status' | 'connect-existing' | 'disconnect'

export class ConnectionError extends Error {
  readonly needsPairing: boolean
  constructor(message: string, needsPairing = false) {
    super(message)
    this.needsPairing = needsPairing
  }
}

async function request(route: ConnectionRoute, body?: Record<string, string>) {
  try {
    return await withConnectionTimeout(async (signal) => {
      const response = await fetch('/api/github/' + route, {
        method: body ? 'POST' : 'GET',
        credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
        headers: body ? { ...pairingHeaders(), 'Content-Type': 'application/json' } : pairingHeaders(),
        ...(body && { body: JSON.stringify(body) }),
      })
      const value: unknown = await response.json().catch(() => null)
      if (response.status === 401) throw new ConnectionError('Enter the device pairing secret again to verify the connection.', true)
      if (response.status === 404) throw new ConnectionError('This connection service is unavailable here. Check status before retrying.')
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ConnectionError('The connection service returned an unreadable response. Check status before retrying.')
      const result = value as Record<string, unknown>
      if (!response.ok) {
        if (route === 'status' && response.status === 503 && result.configured === true && result.error === 'verification_unavailable') return { verificationUnavailable: true }
        if (result.error === 'invalid_state') throw new ConnectionError('Verification expired. Start Connect this device again.')
        if (result.error === 'installation_not_verified') throw new ConnectionError('GitHub could not verify this installation. Check the installation ID and its access to the private data repository.')
        throw new ConnectionError('The connection request could not be completed. Check status and try again.')
      }
      return result
    })
  } catch (cause) {
    if (cause instanceof ConnectionError) throw cause
    throw new ConnectionError('The connection service could not be reached. Check status before retrying.')
  }
}

function verifiedConnection(value: Record<string, unknown>): GitHubConnectionStatus {
  if (value.configured === true && value.connected === true && value.verified === true
    && value.account === 'thisissurreal2' && value.repository === 'thisissurreal2/HUSSHUSS-data'
    && value.visibility === 'private' && typeof value.verifiedAt === 'string' && Number.isFinite(Date.parse(value.verifiedAt))) {
    return { kind: 'connected', verifiedAt: value.verifiedAt }
  }
  throw new ConnectionError('The connection service returned an invalid verification response. Check status before retrying.')
}

export async function requestGitHubStatus(): Promise<GitHubConnectionStatus> {
  try {
    const value = await request('status')
    if (value.verificationUnavailable) return { kind: 'verification-unavailable' }
    if (value.configured === false && value.connected === false) return { kind: 'not-configured' }
    if (value.configured === true && value.connected === false) return { kind: 'not-connected' }
    return verifiedConnection(value)
  } catch (cause) {
    if (cause instanceof ConnectionError && cause.needsPairing) return { kind: 'pairing-required' }
    throw cause
  }
}

export async function prepareInstallation(): Promise<string> {
  const value = await request('connect-existing')
  if (value.configured === true && typeof value.state === 'string' && value.state.length > 0) return value.state
  throw new ConnectionError('Could not start secure verification. Try connecting again.')
}

export async function verifyInstallation(state: string, installationId: string) {
  return verifiedConnection(await request('connect-existing', { state, installationId }))
}

export async function disconnectDevice(): Promise<void> {
  const value = await request('disconnect', {})
  if (value.disconnected !== true) throw new ConnectionError('Disconnection was not confirmed. Check status before retrying.')
}
