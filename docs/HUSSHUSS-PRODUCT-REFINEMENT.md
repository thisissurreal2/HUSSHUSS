# HUSSHUSS product refinement

Batch A is based on the clean `codex/product-refinement` checkout at `ccc690e22184bcbd8124a00db395470ce406e526`. The initial review used the matching release archive and was checked again in Chrome against the restored checkout. HUSHHUSS is a React/TypeScript/Vite app with six primary destinations, IndexedDB v4, encrypted backup and production offline support.

## Verified problems and changes

| Problem | Batch A change |
| --- | --- |
| At 375px, the seven-section Progress grid took three rows before the page title and the period choices scrolled sideways. | A labeled native picker exposes all seven sections on mobile. Desktop keeps the same destinations as buttons. Period controls wrap on narrow screens and retain the existing selection state. |
| Switching primary destinations could land partway down the next screen. | Primary navigation returns to the top. Existing workout Start and Resume scrolling honors reduced motion. |
| Active workout users had to pass warm-up and timer controls to reach logging. | “Go to current exercise” goes directly to the active set area. The timer's mobile header is shorter, timer settings stay available, and Cancel has a 44px minimum height. |
| Page slogans, greetings, duplicate schedule cues, and a tall History empty card delayed the useful content. | Today, Weekly plan, Workout history, Performance, Exercise progression, Personal insights, Readiness check-in and Backup & recovery lead with direct headings. The empty History message and skill-map intro are shorter. |
| IsoTeFle's paused-session entry looked the same as other saved sessions. | The entry distinguishes “Open paused session” from “Open saved session”. Opening and resuming remain separate. The progress indicator uses the existing cyan accent. |

Workout handlers, set prescriptions, recovery, substitution, history, backup, IndexedDB and service-worker code remain in place. The PWA harness uses the revised backup label.

## Before and after

These local captures use disposable browser storage. Chrome also verified the Progress picker, mobile Backup & recovery navigation, a 12-rep synthetic set with no added load, and opening the substitution picker. No substitution was applied in that visual pass.

| View | Before | After |
| --- | --- | --- |
| Progress, 375 × 812 | [Three-row chooser](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/progress-375.png) | [Native picker and wrapping filters](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/after/progress-375.png) |
| Today, 390 × 844 | [Intro and action](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/today-390.png) | [Shorter intro](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/after/today-390.png) |
| Today, 430 × 932 | — | [Wide mobile layout](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/after/today-430.png) |
| Workout logging, 390 × 844 | [Original set table](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/gym-set-entry-390.png) | [Current-set shortcut destination](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/after/gym-log-390.png) |
| History, 375 × 812 | [Original empty state](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/history-375.png) | [Compact empty state](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/after/history-375.png) |
| IsoTeFle, desktop | [Original layout](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/isotefle-1440.png) | [Batch A layout](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/after/isotefle-1440.png) |

## IsoTeFle audit findings carried into Batch B

1. **P1 · Today and the selected plan.** On the synthetic training day, past sessions pushed today's review below the fold and opening a plan scrolled past the full week. Put today's status or paused draft first, and make the selected plan the immediate target. Keep eligible moves and skips under the existing rules. [Week](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/iso-training-day-390.png) · [Plan](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/iso-plan-390.png)
2. **P1 · Runner.** Starting from a long plan landed below the movement and timer. Put focus on the runner heading or current movement and distinguish hold/stretch from rest controls by name. Keep the selected round and side explicit. Test elapsed time, skips, movement changes, and leaving by both Save & leave and global navigation. [Runner entry](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/iso-runner-390.png) · [Timer](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/iso-timer-390.png)
3. **P2 · History and comparison.** Synthetic logging preserved one completed entry through pause and reopen, then recorded a partial session. The comparison picker appeared with only one record. Explain when a same-template comparison is available. Preserve partial logs and Jin Gu archives. Confirm that Calisthenics Journey observes work without duplicating schedules, recording a second workout, or advancing skills. [Reopen](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/iso-reopened-390.png) · [Partial history](C:/Users/daniel/.codex/visualizations/2026/11/14/01a1da98-c094-7f30-a265-40caf4565fd7/product-refinement-audit/iso-history-390.png)

Relevant files are `IsoTeFle.tsx`, `isotefle.css`, `isotefleData.ts`, and `CalisthenicsJourneyPage.tsx`. The dedicated batch should prove behavior with synthetic mobility, unilateral and multi-round fixtures before changing logging. Keep the minor presentation changes in this checkpoint separate from that work.

## Verification and limits

- `npm test` — 235 passed, zero failures, skips or cancellations. Lint, production build and whitespace check passed.
- Chrome captures covered 375 × 812, 390 × 844, 430 × 932 and 1440 × 900. No document overflow in the representative views. The production Chromium harness passed 42 primary route/width checks, service-worker installation and update, offline reopening, synthetic journal and readiness saves, stale-tab protection, encrypted restore and rollback.
- This baseline has no light theme switch. Installed iOS/Android experience, software keyboard, physical safe areas and real push delivery were not verified. Local Chromium verifies production PWA behavior without establishing device parity.
- Product Design informed the focused audit. External references are carried from the prior audit. Mobbin and TinyFish were skipped as requested.

## Batch B · Adaptive IsoTeFle

The reference week still comes from the existing programme. The old overlap warning used gym calendar items and exercise-name patterns, even if nothing was logged. The suggestion now opens first. Weekly plan and History & progress remain separate views.

| Rule | Result and evidence |
| --- | --- |
| Direct symptom flag, recent gym pain/discomfort substitution, a calisthenics observation stopped for discomfort, or a recent archived Jin Gu discomfort flag | Suggest rest. Suppress starts and keep a saved session paused when opened, with existing save/end controls available. The checkbox applies to this visit and is not a stored medical record. |
| Recovery already selected or logged, a recovery-range check-in, or an open gym workout | Suggest rest or deferral. An open workout is shown as unfinished, not counted as completed activity. |
| Logged complete or partial IsoTeFle work today | No extra session suggested. The session is never counted twice or turned into a gym or calisthenics record. |
| Recorded gym overlap, multiple sources, caution check-in, or a relevant upcoming gym plan | Suggest deferring conditioning or reviewing an eligible mobility option. Gym overlap uses mappings for actual logged sets against broad programme areas. Plans use the same mapping but are listed separately. A calisthenics observation may refer to work already logged. |
| Otherwise | Show a saved session for review, a neutral rest day, or the existing plan. Incomplete check-ins and missing logs never imply recovery. |

The activity window is today and yesterday in the device's local calendar. It is a browsing heuristic, not a recovery interval. The app has no structured football record and does not interpret free-text notes, diagnose symptoms, or estimate tendon recovery. Missed work stays “Not logged” and is never added automatically. No new records or schema fields are written by recommendations.

Review, rest, and decide later leave the programme unchanged. Move and skip explicitly confirm before the existing revision-checked write. Moves retain the original entry ID and keep rest-day, same-kind and adjacent-conditioning safeguards. A mobility alternative comes from the existing week and can only move into today if those checks pass. The runner focuses its heading when opened, names hold/stretch/rest controls separately, preserves explicit timer logging, and keeps saved sessions accessible. Comparison appears when two logs of the same session type exist. No new work, XP or skill advancement is assigned.

Coverage includes the no-record case, future and incomplete data, mapped gym overlap, planned conflicts, full and partial logs, pause, rest preference, recorded discomfort, stale moves, reload consistency and no new journal records. The browser harness covers offline suggestions, cancelling and accepting a move, timed logging, save/reopen and partial history. Physical-device focus and notification behavior remain for the later verification batch.

Batch B verification: 240 tests passed with no failures, skips or cancellations. Lint, production build, whitespace checks and the production Chromium harness passed.

## Batch C · Release acceptance

The Today hero keeps the mascot and drops its decorative copy. The desktop sidebar keeps the local-storage notice and drops the motivational panel. The IsoTeFle runner puts the current round and side above the movement timer.

- The pain or injury checkbox now carries across navigation and reload in the same browser tab on the same local date. It stays out of workout records and backups. If tab storage is unavailable, it lasts while the page is open. Other tabs and devices do not share the checkbox. Existing logged discomfort still feeds the recommendation independently. The weekly plan cannot start a session while the safeguard applies. Saved work remains available to review, save or end. Resume, training controls and handstand advancement are blocked.
- A collapsed seven-day view groups recorded gym work, completed or partial IsoTeFle sessions and Calisthenics Journey observations by date. It is read-only and appears when records exist. Observations can describe the same work as a session. Neither the seven-day view nor missing logs measure recovery. Recommendations retain their two-day lookback and separate reference plans. Football logging is deferred because there is no structured football record.
- Browser artwork and layout evidence is in the local visualizations folder under `product-refinement-audit/batch-c`. It includes all six destinations at 390 × 844, the IsoTeFle runner and recorded activity, and Today at 375 × 812, 430 × 932 and 1440 × 900. Running the production harness with `HUSSHUSS_QA_SCREENSHOTS` set recreates these captures with a disposable profile.

The built-in Browser verified the weekly plan, gym start, set logging, resume, substitution picker and Backup & recovery entry. The production Chromium harness passed 42 navigation and viewport combinations with no document overflow. It also passed offline reopen, stale-write rejection, encrypted restore and rollback, the v3 upgrade, and the v4 network fallback and return. The IsoTeFle scenario covered explicit rescheduling, timed logging, paused-session recovery, partial history, the seven-day summary, and the symptom safeguard after navigation and reload.

Final verification: 240 tests passed with no failures, skips or cancellations. Lint passed with zero warnings. Production and v4 fallback builds and Git whitespace checks passed.

Local acceptance uses synthetic records. Physical iPhone and Android installation, safe areas and keyboard behavior, real push delivery, hosted fallback and live GitHub/Cloudflare behavior still require the checks in [release verification](release-verification.md). Preview the verified branch in isolation before requesting production approval.
