# HUSHHUSS Phase 9 progress

Branch `codex/app-audit-polish`. Starting point `dc81f76` plus the existing uncommitted Phase 9 and application work. Keep those changes together when reviewing this candidate. This pass does not stage, commit, push, or deploy.

## Checkpoints

| Checkpoint | Evidence and scope |
| --- | --- |
| 9A.1, 9A.2, 9B, 9C | Preserved. Starting tree reproduced 231 passing tests and built the expected 401.44 kB app and 218.77 kB React vendor chunks. |
| 9D | The production shell, release-specific integrity checks, offline status, and deferred updates are implemented. Real Chromium verified first install without push support, offline reopening, offline save, browser restart with the server unreachable, rejected stale edit, failed precache, successful update, and cache isolation. Physical devices and live push delivery are pending. |
| 9E | Existing suites cover feature rules, backup encryption, transaction interruption, legacy inputs, signed sessions, origin checks, bounded and malformed bodies, GitHub permissions, and conditional uploads. GitHub tests use mocked providers. Browser checks are representative and recorded separately below. |
| 9F | Full and production-only npm advisory checks reported zero vulnerabilities. A disposable copy passed `npm ci` and production compilation without changing the lockfile. Local checks and the controlled deployment protocol are documented here and in [release verification](release-verification.md). Production verification remains open. |

## Findings and decisions

- **P1 fixed.** The old worker only handled push and registered only when the browser supported push. A disconnected browser had no application shell guarantee. The build now enumerates release assets and uses byte hashes for each fetch. Root navigation and approved asset requests stay with their active worker release. APIs, authenticated responses and arbitrary URLs bypass the shell.
- **P1 fixed.** An installed replacement could not previously coordinate an offline release. The new worker waits for existing clients to close, and failed installs remove only their partial cache. Explicit cache names plus byte validation prevent serving a mixed release if CDN publication is incomplete.
- **P2 fixed.** Foreground notifiers and push enrollment could wait indefinitely for a worker that did not activate. They now check for an active registration and use existing failure feedback. The original push payload, notification tag and click handlers are retained.
- **P2 operational.** Device storage can be evicted. Install status describes the current browser. It is separate from encrypted backup availability. Remote operations remain explicit, with revision and remote change checks. There is no automatic upload on reconnection.
- **P2 verification gap.** Full physical-device layout, installation, background push, live GitHub and Cloudflare limits remain unverified. The existing UI is dark and has no light-theme setting to exercise.

## Changes and reproducibility

| Files | Purpose |
| --- | --- |
| `vite.config.ts`, `config/offlineShell.ts`, `config/offline-worker.js` | Generate the fingerprinted production service worker and scope cache lifecycle to approved static files. |
| `src/App.tsx`, `src/useApplicationShell.ts`, `src/pushNotifications.ts` | Register independently of push, report connection and update states, and avoid indefinitely waiting for a failed worker. |
| `package.json`, `tests/offline-worker.test.mjs` | Run targeted tests for complete installation, failed installation, fetch exclusions, and push/click compatibility. |
| `tests/phase-9-browser.mjs` | Reproducible disposable Chromium checks using a local static server, fresh profile, generated headers, and synthetic records. |
| `README.md`, `docs/background-timer-notifications.md`, `docs/release-verification.md`, `docs/phase-9-progress.md` | Offline startup, timer limitations, deployment and rollback instructions, and verification evidence. |

Run `node tests/phase-9-browser.mjs <Chromium executable>` after building. The test server redirects `/index.html` to `/`, matching the Pages canonical URL behavior. It serves incorrect bytes to exercise rejection, then serves changed HTML with a matching inventory to verify activation. The harness does not contact external services. `dist/` stays generated and ignored. The static inventory excludes local backup and private configuration files. A targeted scan found no known GitHub token or private-key signatures in the emitted JavaScript and HTML. A separate review of the intended staged changes remains part of release approval.

## Current local evidence

Node 26.13.1, npm 12.0.2. `npm test` passed **235 tests**, zero failed, skipped, or cancelled. Lint completed with zero warnings or errors. Frontend and server TypeScript compilation, Vite build and `git diff --check` passed. The production build generated `_headers`, the manifest and the versioned worker.

One complete Chromium run measured 259 ms from navigation through worker activation and 137 ms for an offline render. Initial renderer JavaScript heap use was 2,504,740 bytes. These are individual loopback measurements with synthetic records. The renderer metric excludes browser-wide and IndexedDB memory. The complete precache held 15 files and 2,829,506 bytes. The app and React vendor chunks were 403.18 kB and 218.77 kB respectively. A build without the local public notification endpoint produced a 403.11 kB app chunk. There was no Vite chunk-size warning.

Chromium reported zero document overflow in 42 primary screen and width combinations covering 320, 375, 390, 430, 768, 1024 and 1440 CSS pixels. It verified that a mocked API request reached the network, another tab's stale measurement save was rejected, and an unrelated cache survived an app update. The harness does not establish exhaustive dialog, focus, chart, screen-reader, memory, or real-device coverage.

Chromium also verified keyboard focus, local journal and readiness saves while the server was unreachable, reconnection, encrypted export generation, rejection of an incorrect passphrase, restore, and rollback. The restored export recovered the older measurement snapshot along with the saved journal draft and readiness check-in. Rollback brought back the newer measurement. The harness captures the export Blob in memory and affirms confirmation dialogs programmatically for disposable data. These checks do not establish native download, file-picker or confirmation-dialog behavior on a physical device. Existing automated suites provide the broader coverage for workout logging, substitutions, Jin Gu, Extras, training context, timer lifecycle, preference persistence, backup failure cases and analytics.

## Gate and resume point

Estimated **90%** of the overall milestone including production verification. Local implementation and the local release gate are complete. **Ready for controlled deployment to an isolated preview** once authorized. The remaining preview and production checks are listed in [release verification](release-verification.md). Production headers, provider permissions, the live backup round trip, rate limits, runtime resource limits, physical iOS/Android PWA behavior and actual notification delivery require separately authorized environments. No preview or production deployment was performed.

Recommended commit message: `Add versioned offline startup and verify Phase 9 release candidate`.

Final Git status: branch `codex/app-audit-polish`, HEAD `dc81f76`, 53 modified tracked files and 29 untracked files across existing work and this pass, with an empty index.

The status above records the end of the Phase 9 implementation pass. See the [final release candidate runbook](release-candidate-review.md) for the finalized commit inventory, locally rehearsed v4 fallback and remaining external acceptance checks.
