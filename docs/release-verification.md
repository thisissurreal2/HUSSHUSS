# Release verification: dependencies and deployment

This checklist describes the current Phase 9 configuration. Earlier phase documents retain historical design details. These are verification requirements, not a record of a completed deployment. Use the [release candidate review](release-candidate-review.md) for the exact commit list, isolated commands, device tests and version-compatible rollback requirements.

## Reproducible dependency checks

- Use a supported Node.js LTS release satisfying the locked toolchain's Node engine range (`^20.19.0 || >=22.12.0`). Record `node --version` and `npm --version`.
- Keep `package.json` and `package-lock.json` together. Use `npm ci` for a clean installation; do not use `npm update` or `npm audit fix --force` as a release step.
- Run `npm audit --json` and `npm audit --omit=dev --json` against the official npm registry. A network or advisory-service failure is an incomplete audit, not a clean result. Review both runtime and build-time findings; assess affected paths and fix versions before changing dependencies.
- Run `npm test`, `npm run lint`, `npm run build` and `git diff --check`. Confirm that the clean installation did not rewrite the lockfile. Record the test summary and inspect `dist/_headers`.
- The notification Worker deployment tool is not a project dependency. Record and review its version separately before using it to deploy. Do not run unreviewed remote install or deployment commands during verification.

## Cloudflare Pages (current configuration)

Use the repository-root project, the production branch selected by the owner, `npm run build` as the build command, and `dist` as the output directory. Install dependencies with `npm ci` as part of the build environment. Deploy Pages Functions together with the static app; uploading only `dist/` does not deploy the Functions.

| Setting | Location | Requirement |
| --- | --- | --- |
| `APP_ORIGIN` | Pages server variable | Exact production HTTPS origin, without path or trailing slash |
| `ALLOWED_REPOSITORY` | Pages server variable | Exact private data repository pinned independently in the client and Functions. Use the separately reviewed throwaway overlay for a disposable repository. |
| `GITHUB_APP_SLUG` | Pages server variable | The existing private App slug |
| `GITHUB_APP_ID` | Pages server secret | Existing numeric App ID |
| `GITHUB_APP_PRIVATE_KEY` | Pages server secret | Existing App PEM, never bundled into frontend code |
| `SESSION_SIGNING_KEY` | Pages server secret | Independent random 32-byte key encoded as 64 hex characters |
| `PAIRING_SECRET` | Pages server secret | Independent cryptographically random secret of at least 32 characters |
| `VITE_PUSH_API_URL` | Pages public build variable | Optional HTTPS notification Worker URL; never a credential |

Do not copy production credentials into preview deployments. Use isolated test resources and separately scoped credentials when testing cloud functionality. The notification Worker uses its own `APP_ORIGIN`, `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `PUSH_DEVICES` Durable Object binding as described in the notification documentation. Do not alter an existing Durable Object migration during an ordinary release.

The current GitHub App permissions are Metadata read and Contents read/write, installed on exactly one private data repository. The redirect install and callback routes are disabled. Pair the browser and use Connect this device; installation ID alone is not authentication. The pairing secret is stored in browser localStorage after pairing and sent to same-origin GitHub API routes, so protect the browser profile. Disconnect clears the browser's cookies and stored pairing secret; it is not global session revocation or GitHub App uninstallation. Existing signed sessions expire after ten minutes; key rotation invalidates previous signed cookies.

Never paste actual secrets into logs, issue reports, source, chat, or `VITE_*` variables. Keep private keys outside the source checkout; ignore rules are only a supplementary guard and do not remove previously tracked files or history. Review the intended staged changes and use an approved secret scanner locally before publishing. Rotate exposed credentials through the provider if exposure is confirmed. Do not delete existing backups or reset the source tree to resolve an audit finding.

## Offline shell and safe updates

- The production build generates `dist/sw.js` from the push handlers, offline worker and emitted release inventory. It includes the app HTML, code chunks, styles, built image and font assets, and approved public icons and manifest. Deploy the complete `dist/` output atomically. The worker script must be served at `/sw.js` from the app origin with revalidation. Vite development does not register the application worker.
- On the first online visit the worker downloads the static release without credentials and checks each response against its build hash. Installation fails if an asset is unavailable, redirected or from a different release. Any partial new cache is removed. The currently active worker keeps serving its own release.
- Serve the HTML at its canonical root URL `/`. Pages can redirect `/index.html` to the directory URL. Avoid HTML or asset rewriting at the edge, since it changes the verified bytes. Check this on the actual preview hostname. [Cloudflare Pages routing](https://developers.cloudflare.com/pages/configuration/serving-pages/)
- An installed replacement waits while existing controlled windows remain open. Save drafts and close all open HUSHHUSS tabs and installed windows to apply the update. Reopening or refreshing an existing window alone may leave the update waiting. No reload is forced. On activation the new worker removes obsolete release caches in its own namespace.
- Offline reopening supports the app root and its same-origin release assets. Private browsing, storage eviction, a new browser profile or a first visit without connectivity can prevent startup. Revisit online to prepare offline startup. API calls, encrypted backups and local records never enter the app-shell cache. HTTPS is required outside loopback.
- IndexedDB still owns the records, pending backup metadata, drafts and rollback snapshots. Browser storage is accessible to code running on the same origin and to someone with access to the browser profile. Keep a separate encrypted export. A stale writer must copy unsaved entries before reloading. Failed remote requests do not trigger automatic uploads. After reconnection, use Backup & Recovery to refresh the remote state and explicitly approve transfers.
- Foreground timer behavior does not depend on the shell or on push support. Browser suspension limits execution. Background alerts additionally depend on platform support, permission, registration, connectivity and the notification Worker. Use an authorized device and synthetic alert to verify delivery and cancellation.

## Release checklist

The [final release candidate runbook](release-candidate-review.md) is the single deployment and acceptance checklist. It covers the isolated Pages preview, sandbox-only GitHub pins, physical devices, real notification delivery, host limits, and the rehearsed v4 network fallback. Do not roll back an upgraded profile to the v3 checkout.
