# HUSSHUSS release candidate review

**Ready for controlled deployment to an isolated preview.** Production approval remains open. The following is the exact 84-path candidate inventory. It includes the 83 previously reviewed paths and the disposable preview helper. The inventory is relative to the pre-release baseline `dc81f76`.

| Purpose | Exact commit contents |
| --- | --- |
| Repository, build and offline shell | `.gitignore`, `index.html`, `package.json`, `vite.config.ts`, `config/offline-worker.js`, `config/offlineShell.ts`, `config/prepare-preview.mjs`, `config/securityHeaders.ts`, `src/useApplicationShell.ts` |
| Shared styling, navigation and training interfaces | `src/App.css`, `src/App.tsx`, `src/AppNavigation.tsx`, `src/index.css`, `src/ui-polish.css`, `src/WorkoutFeatures.tsx`, `src/ExtrasPage.tsx`, `src/IsoTeFle.tsx`, `src/isotefle.css`, `src/CalisthenicsJourneyPage.tsx`, `src/AthleticDevelopment.tsx`, `src/BodyMeasurements.tsx` |
| Readiness and analytics | `src/ReadinessActions.tsx`, `src/ReadinessView.tsx`, `src/readinessTraining.ts`, `src/MuscleBalance.tsx`, `src/muscleBalance.ts`, `src/PerformanceDashboard.tsx`, `src/PersonalInsights.tsx`, `src/StrengthProgress.tsx`, `src/strengthAnalytics.ts`, `src/RecordChart.tsx`, `src/viewPreferences.ts` |
| Local records, revision checks and workout identity | `src/athleticStorage.ts`, `src/measurementStorage.ts`, `src/localDatabase.ts`, `src/workoutStorage.ts`, `src/exerciseSubstitutions.ts`, `src/extras.ts`, `src/isotefleData.ts`, `src/calisthenicsJourney.ts`, `src/skillFoundations.ts`, `src/skillTrainingContext.ts` |
| Backup UI, authenticated endpoints and data validation | `src/BackupRecovery.tsx`, `src/backupStorage.ts`, `src/backupLimits.ts`, `src/githubConnection.ts`, `src/githubSync.ts`, `functions/_shared/boundedBody.ts`, `functions/_shared/github.ts`, `functions/api/github/connect-existing.ts`, `functions/api/github/disconnect.ts`, `functions/api/github/sync/upload.ts` |
| Timer and push | `push-worker/worker.ts`, `src/pushNotifications.ts`, `src/restDuration.ts`, `src/workoutAlertLifecycle.ts` |
| Runtime artwork | `src/mascots.ts`, `design/mascot-main.webp`, `design/mascot-pr.webp`, `design/mascot-recovery.webp`, `design/mascot-workout.webp` |
| Tests and Chromium harness | `tests/app-navigation.test.mjs`, `tests/backup-storage.test.mjs`, `tests/calisthenics-journey.test.mjs`, `tests/exercise-substitution.test.mjs`, `tests/extras.test.mjs`, `tests/github-connection.test.mjs`, `tests/isotefle.test.mjs`, `tests/jin-gu.test.mjs`, `tests/local-database.test.mjs`, `tests/offline-worker.test.mjs`, `tests/phase-9-browser.mjs`, `tests/progressive-overload.test.mjs`, `tests/readiness.test.mjs`, `tests/rest-timer.test.mjs`, `tests/security-headers.test.mjs`, `tests/workout-alert-lifecycle.test.mjs` |
| Documentation | `README.md`, `docs/background-timer-notifications.md`, `docs/phase-4.2-github-connection.md`, `docs/phase-4.3-encrypted-backup-sync.md`, `docs/phase-9-progress.md`, `docs/release-verification.md`, `docs/release-candidate-review.md` |

There are no excluded paths among the 82 original candidates. The WebPs are referenced by the application and each contains a lossless VP8L image chunk without EXIF/XMP chunks. Keep the tracked original PNGs. The browser harness creates synthetic fixtures at runtime. Keep it as test source. Exclude the local `.env`, the ignored encrypted workout export, `dist/`, `node_modules/`, `.wrangler/`, any key or credential containers, browser profiles, screenshots, test downloads and preview overlays. Leave the unchanged tracked `.env.example` as a template. The audit did not open the local environment or backup files.

A targeted scan of candidate text found token-shaped strings only in mocked GitHub tests. These are deliberately fake values used to verify redaction and signing-key behavior. The test generates its own ephemeral RSA key. No actual secrets, personal record files or untracked run artifacts were identified in the candidate set. A scan of known signatures is evidence, not proof that every credential format is absent. Review the exact staged diff and run the chosen local secret scanner before publishing.

The Phase 9 report's Chromium, build and audit evidence applies to local checks. Its original Git counts are historical. The existing authorization, encryption and API cache restrictions remain in scope for live verification. The review also confirmed two deployment constraints:

- The current client and Functions both pin the GitHub owner/repository. Changing `ALLOWED_REPOSITORY` alone rejects the sandbox setup. Use the restricted throwaway build below. A passing run verifies transfer behavior with the test installation and documents the identifier substitution. It does not verify production credentials or bindings.
- The baseline checkout opens IndexedDB v3 and cannot safely serve already-upgraded users. The rehearsed `rollback` artifact retains the same v4 application, transactional writes, backup compatibility and push-only worker. It removes the offline shell rather than downgrading the data layer. It is suitable for an offline-shell regression. An unrelated application or server regression still calls for a known-good v4 artifact or a forward fix. The previously approved IsoTeFle rebuild removes retired IsoTeFle records only. Version rollback does not restore them.

## Isolated preview procedure

Execute these commands only after explicit authorization. Use a sandbox Cloudflare account with no production access, a GitHub identity that has no access to the production backup, and a disposable browser profile or test-device install. Use a clean export of the reviewed candidate into a throwaway directory with no Git remote, personal data, existing `.env`, or production keys. Keep preview static resources reachable without cookies or a login interstitial. The worker fetches them anonymously and rejects redirects. Use a short-lived origin, synthetic data and authenticated API routes. Set a distinct project, no custom domains and no Git integration.

From the repository, run the preparation commands below. Use the reviewed local release commit and do not export the working directory. Select a reviewed Wrangler executable. Replace the example test names with unique names and confirm the sandbox identity before resource creation. The `parking` production branch of the disposable project receives no deployment. Use the stable `rc` alias throughout testing. [Cloudflare Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Pages Functions deployment](https://developers.cloudflare.com/pages/functions/get-started/) · [Preview aliases](https://developers.cloudflare.com/pages/configuration/preview-deployments/).

```powershell
# PowerShell 7.4+ stops on a failed native command.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$Commit = git rev-parse HEAD
$Scratch = Join-Path ([IO.Path]::GetTempPath()) ('husshuss-rc-' + [guid]::NewGuid())
$CandidateRoot = Join-Path $Scratch 'candidate'
$PreviewRoot = Join-Path $Scratch 'github-preview'
$Export = Join-Path $Scratch 'candidate.zip'
New-Item -ItemType Directory -Path $Scratch, $CandidateRoot, $PreviewRoot
git archive --format=zip --output=$Export $Commit
Expand-Archive -LiteralPath $Export -DestinationPath $CandidateRoot
Expand-Archive -LiteralPath $Export -DestinationPath $PreviewRoot
Set-Location -LiteralPath $CandidateRoot

$Wrangler = 'C:\Tools\Approved\wrangler.cmd'
$PreviewProject = 'husshuss-rc-unique-sandbox'
$PreviewBranch = 'rc'
$PreviewOrigin = "https://$PreviewBranch.$PreviewProject.pages.dev"

& $Wrangler --version
& $Wrangler whoami
# Verify the sandbox account in the output before continuing.
& $Wrangler pages project create $PreviewProject --production-branch parking

npm ci
npm test
npm run lint
Remove-Item Env:VITE_PUSH_API_URL -ErrorAction SilentlyContinue
npm run build
$FallbackOut = Join-Path $Scratch 'candidate-network-fallback'
npm run build -- --mode rollback --outDir $FallbackOut
Get-FileHash 'dist/sw.js', (Join-Path $FallbackOut 'sw.js')
& $Wrangler pages deploy dist --project-name $PreviewProject --branch $PreviewBranch
& $Wrangler pages deployment list --project-name $PreviewProject
```

Before every upload check the target project and exit status, confirm the working directory is the throwaway source root, and verify the exact stable alias in the provider. Stop if Wrangler prompts to use an existing project or production branch. The first upload verifies the exact candidate's static app and Functions with cloud storage disabled. Leave GitHub server bindings and push unset for that run. Confirm `/api/github/status` returns a controlled failure with `Cache-Control: no-store` rather than HTML, and confirm `/api/github/connect` and `/api/github/callback` return 404. Inspect the actual document and worker headers, root HTML, asset hashes, manifest, app startup, and service worker status. Confirm the browser makes no calls to a production origin.

### Disposable GitHub integration

1. Create an initialized private repository under a separate test account. Register a separate private GitHub App with only Metadata read and Contents read/write. Install it on exactly that repository using **Only select repositories**. Use its test installation ID and test App key. Avoid the production source and backup repositories entirely. [GitHub App installation scopes](https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party).
2. Use the second throwaway source copy, `$PreviewRoot`. Run `node config/prepare-preview.mjs TEST-ACCOUNT TEST-REPOSITORY` from that copy, replacing the arguments with the sandbox account (lowercase) and exact repository name. The helper refuses a Git checkout, rejects the production account, and replaces only the exact repository pins and UI label across `functions/_shared/github.ts`, `src/githubConnection.ts` and `src/BackupRecovery.tsx`. Review the three-file difference against `$CandidateRoot`. Preserve exact matching, selected-only validation, privacy and permission checks. Never commit or reuse the overlay for production.
3. In the disposable Pages project's **Preview** environment only, configure the exact alias as `APP_ORIGIN`, the test full repository as `ALLOWED_REPOSITORY`, and the test App slug as `GITHUB_APP_SLUG`. Supply the test App ID and key, a fresh independent signing key, and a separate pairing secret through encrypted bindings. Use the dashboard's secret entry fields. Keep credentials out of command arguments, source, terminal transcripts, reports and `VITE_*`. From `$PreviewRoot`, run `npm ci`, `npm run build`, and `& $Wrangler pages deploy dist --project-name $PreviewProject --branch $PreviewBranch`. Keep credentials off the unchanged candidate deployment. The deployment is for the same disposable alias only.
4. In profile A, verify unpaired access fails. Pair and connect with the test installation ID. Verify a second installation or wrong-scope test App is rejected. Confirm successful pairing alone creates no backup. Create synthetic gym history, measurements, readiness and a journal/Extras draft. Export an encrypted copy, then explicitly upload. Inspect only the envelope format, file size and commit/SHA metadata in the test repository. Expected path is `husshuss/encrypted-backup-v1.json`.
5. In clean profile B, pair independently and download. Confirm wrong passphrase and altered ciphertext leave local records, pending state and existing rollback point untouched. Verify validation previews counts before replacement, then restore and compare synthetic records and drafts. Make a local change and roll back. Repeat with a legacy synthetic export.
6. Establish a common remote baseline. Upload newer data from B. Have A attempt its stale upload and confirm conflict feedback, no success receipt and no change to B's remote SHA. Concurrent authorized uploads should permit one write from the common baseline. Repeat with a revoked test installation or read-only test App and a controlled network failure. Check that failed or uncertain writes keep pending changes and require an explicit status refresh before retry. Disconnect B. Verify A remains connected and the remote file stays intact. Verify session expiry, wrong-origin rejection and response cache policy without logging cookies or secrets.
7. Measure transfer sizes on the target-like runtime with disposable data. Start small and increase toward the **50,000,000-byte** client ceiling. Measure upload and download separately. Encoding and simultaneous copies can consume much more memory than file size. Record status, response time and runtime outcomes, including memory exhaustion. Treat any reliable ceiling below the advertised maximum, unexplained write after an error, false success, or loss of a rollback point as a production blocker. Check rate limits on the actual hostname and record who owns failures and retries. [Cloudflare runtime limits](https://developers.cloudflare.com/workers/platform/limits/).

## Physical-device acceptance

Record the model, OS/browser version, exact deployment and worker IDs, install mode, network state, observed outcome and sanitized evidence for every test. Use a fresh test install. Do not clear an existing production profile to simulate a fresh profile.

| Check | Android | iOS |
| --- | --- | --- |
| Install and launch | In Chrome use **Install app** and launch it from the Android launcher. Verify standalone layout and the correct icon. | In Safari use **Add to Home Screen** and launch from its icon. Verify standalone mode, icon and status-bar treatment on the iPhone 13 mini or an equivalent narrow physical screen. |
| Online setup and offline cold reopen | Confirm offline startup ready. Enable airplane mode and disable Wi-Fi, close all preview windows, reopen from launcher and repeat after device restart. | Repeat from Home Screen after closing the preview PWA and relevant Safari tabs. Test after restart and verify that an unprimed origin fails honestly. |
| Local records and reconnection | Save a synthetic set or draft, readiness and a measurement offline. Reopen, reconnect and verify preserved values, pending state, no automatic upload and conflict handling. | Run the same checks in the installed app. Verify file export, file selection, incorrect passphrase, restore and rollback using the preview export only. |
| Input, layout and accessibility | Check narrow portrait, rotation, keyboard appearance, larger text, touch targets, focus, scroll clearance and TalkBack on critical controls. | Check safe areas, home indicator, landscape, numeric keyboard, VoiceOver, larger text, focus after confirmations and final-row clearance above navigation and timer. |
| Update | Leave an unfinished draft and another preview window open. Deploy a changed sandbox build on the same alias. Verify waiting status, intact draft and no forced reload. Save and close all preview windows, relaunch and verify the new release. | Repeat with standalone and browser windows. Check old icons/service-worker caches after activation and working history after update. |

[Chrome Android installation](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en-G) · [WebKit Home Screen push behavior](https://webkit.org/blog/13878/).

## Real notification verification

After separate authorization, prepare a disposable Worker config in the same throwaway root. Use a unique sandbox Worker name, a fresh `PUSH_DEVICES` Durable Object namespace with the existing `PushDevice` class and initial SQLite migration, and the exact Pages preview alias for `APP_ORIGIN`. Copy the structure of `wrangler.push.toml` and replace the production Worker name and origin. Review the generated config before use. Never run a deployment against the checked-in production Worker config.

```powershell
& $Wrangler deploy --config wrangler.rc.push.toml
# In the sandbox dashboard, set VAPID_SUBJECT, VAPID_PUBLIC_KEY and
# VAPID_PRIVATE_KEY for this Worker before continuing.
# Use only the sandbox Worker URL printed for the unique test Worker.
$env:VITE_PUSH_API_URL = 'https://REPLACE-WITH-TEST-WORKER.workers.dev'
npm run build
# Stop on build failure. Confirm the Pages CSP references the sandbox Worker only.
& $Wrangler pages deploy dist --project-name $PreviewProject --branch $PreviewBranch
```

On opted-in test devices, use the installed PWA and tap **Enable background alerts**. On iOS use a supported Home Screen web app on iOS 16.4 or later. Record schedule and delivery times with the app foregrounded, backgrounded, and device locked. Verify a notification tap focuses/opens the sandbox app, and check the foreground/background race for duplicates. Schedule synthetic rests and verify pause, skip, reset, duration changes, successful Finish and Cancel affect only the intended timer. Repeat with permissions denied or revoked, device offline, and a failed request. The foreground timer must remain usable. Verify a failed workout save leaves its still-valid alarm in place and failed cancellation reports uncertainty. Check origins and registration limits without logging device tokens, subscriptions or payloads. Respect device Focus and system delivery policies. [Apple Web Push requirements](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers).

## Rollback and production gate

1. On the disconnected candidate preview, run `& $Wrangler pages deploy $FallbackOut --project-name $PreviewProject --branch $PreviewBranch` from `$CandidateRoot` to rehearse an offline-shell rollback. Verify waiting behavior, then close all preview windows and reopen online. Verify records and saving. Redeploy `dist` from the same source root to restore offline startup. If testing with the connected sandbox, build both artifacts from `$PreviewRoot` with identical preview bindings and push build variables. Pages preview deployments are not eligible for the normal Pages rollback action. Record both artifact and Worker versions. [Cloudflare Pages rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/).
2. Identify the actual deployed production version and provider configuration before cutover. Retain the exact release archive and the v4 network fallback built with the same intended production public build variables. Treat the v3 baseline as unsafe for already-upgraded devices. If the defect is outside the offline shell and no verified v4 artifact is available, pause rollout and forward-fix. Never clear IndexedDB, import a backup blindly or downgrade the database to force the old UI to load.
3. On an authorized production incident, record symptoms, IDs and affected surfaces. Stop remote writes if data integrity is uncertain. Preserve an independently verified encrypted backup under the owner's control before any data operation. Restore known-good Pages and Worker versions separately as appropriate. Confirm the Worker rollback preserves the existing Durable Object namespace, configuration and VAPID keys. Provider code rollback does not reverse database or remote backup writes. Use transactional recovery only after the owner approves the data recovery action. Browser windows can retain the old worker until closed, so verify served version, active controller, records, headers and backup state after reopening.

Production approval needs all of the following evidence:

- Reviewed commit and approved secret scan. Clean install, tests, lint, TypeScript/build, dual audits and diff checks against the exact approved commit. Record artifact hashes and the approved Wrangler version.
- Passed isolated backup, conflict, failure, size, encryption and rollback checks. Correct production project, exact hostname, bindings, App installation scope, secret custody and rotation plan. Short-lived sessions and browser-local pairing have no global per-device revocation. Record that limitation and the owner-approved response.
- Verified host-delivered security headers, cache behavior and absence of accidental asset rewriting. Confirm provider request, CPU and memory limits, rate limits and controlled error handling on the intended host. Verify the production artifact does not contain sandbox identities or endpoint URLs.
- Passed Android and iOS acceptance on intended devices, real notifications with consent, the hosted fallback rehearsal and independent encrypted recovery evidence. Document supported device/browser limits and local browser storage exposure.
- Explicit owner authorization for production deploy and any live-data operation. After deploy, complete a read-only delivery/configuration smoke check first. A live write or restore needs separate approval. Record deployment identifiers, monitoring owners and stop criteria. Promote the release classification only after the required production evidence is recorded.

## Review verification

The local Chromium rehearsal upgraded a synthetic v3 database, preserved its record and pending entry, and confirmed the v3 opener is fenced out. The v4 network fallback waited for open clients to close, preserved every database store, saved a new revision and retained it when the offline candidate returned. The fallback retains push handlers and requires an online launch. Run the rehearsal with `node tests/phase-9-browser.mjs '<Chromium executable>' $FallbackOut` after building both variants. No cloud or device writes were made by this rehearsal.

Both isolated copies passed the production build after `npm ci`. Mocked Functions configuration and browser connection status accepted their own exact repository and rejected the other copy's repository. Each compiled browser bundle contained only its own repository pin. The original is unchanged by preview preparation. The setup help now uses the same repository spelling as the production pin.

Local verification passed with 235 tests and zero failures, skips or cancellations. Lint reported zero warnings and errors. The frontend and Functions TypeScript checks, Vite production build, v4 fallback build, and whitespace checks passed. Full and production-only npm audits reported zero known vulnerabilities. No preview or production deployment was performed.
