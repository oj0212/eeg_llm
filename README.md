# CNDL Course Platform

AI-integrated course platform for the Cognition & Neural Dynamics Lab, BITS Pilani. Professors publish materials and assignments; students work with permissioned LLM access; every AI chat is logged server-side.

The full build plan is the "AI-Integrated Course Platform: Complete Build Plan" doc. This repo follows its phases.


**Just want to try it?** See [QUICKSTART.md](QUICKSTART.md): `pnpm install && pnpm demo` runs the whole platform locally with a demo course and accounts.

## Status

| Phase | State |
| --- | --- |
| 0 Design | Decisions recorded in the plan doc |
| 1 Foundation | **Built:** repo, CI, permission engine, security rules, sign-in gate, roster, TA powers, courses, materials, notifications, web app shell |
| 2 Core loop | **Built:** assignment builder with permissions editor and preview-as-student, lab access codes, LLM gateway (OpenRouter) with full logging and streaming chat, drafts, submission and auto-submit, consent notice |
| 3 Workspace | **Built:** resizable workspace, Monaco editor (self-hosted), Python runner (Pyodide in a worker, 10 s timeout), stdin, run limits, paste detection and blocking, editor activity logging with server-side AI-paste matching |
| 4 Review | **Built:** grading queue and gradebook, grade release, chat explorer with code replay, students and extensions, research exports, audit log |
| 7 Experiments | **Built:** randomized masked model behaviour with stratified seeded allocation, crossover, late joiners, kill switch |
| 5 Hardening | **Built:** chat lock, nightly backup and integrity jobs, error boundary with crash reporting, load-test kit, runbook |

## Repository layout

```
packages/shared/   Schemas (zod), permission engine, time windows, lab-network checks, powers, CSV parser
functions/         Cloud Functions (asia-south1): sign-in gate, roster, staff powers, courses, materials, notifications
  src/logic/       Pure business logic, 100% test coverage enforced
apps/web/          React + Vite + Tailwind web app (student and admin)
infra/             Firestore and Storage security rules, indexes
tests/rules/       Security-rules tests (run on the Firebase emulator)
.github/workflows/ CI: typecheck, unit tests with coverage gates, rules tests, emulator tests, builds
```

## What Phase 1 does

- **Sign-in gate.** Blocking auth functions let in only people on the roster; students must use a BITS domain. The roster sets the role, so nobody can make themselves staff. Claims are refreshed on every sign-in.
- **Roster import.** Admins (or TAs with `manage_roster`) upload a CSV: `email,name,bitsId,section,role`. Every row is validated and the whole import is rejected if any row is bad. "Replace" mode removes people missing from the list.
- **Staff powers.** TAs start with every delegable power. Admins switch any power off per TA; the change applies within seconds (the app refreshes its token when `claimsUpdatedAt` changes). The last admin can never be removed.
- **Courses.** Admin-only create/update, with validated default permissions and lab network ranges.
- **Materials.** Upload PDF or PPTX, publish now, schedule, or save as draft. Students open files through 10-minute signed URLs; download follows the course permission. Signed URLs need real credentials, so the viewer does not work against the local emulator.
- **Notifications.** Publishing a material or assignment notifies every enrolled student in its audience (in-app bell). Scheduled items publish automatically every 5 minutes.
- **Permission engine.** `resolveAccess()` in `packages/shared` merges system, course, assignment and question permissions; handles time windows, extensions, late penalties, audiences and access modes (anywhere, lab code, rotating code, lab network, code + network). Phase 2 endpoints call it for every gated action.

## What Phase 2 adds

- **Assignment builder.** Settings (windows, late policy, submission limit, sections), a permissions editor that shows inherited vs overridden values, questions (paragraph, MCQ with server-side answer key, code), and **Preview as student**, which runs the same permission engine as the server.
- **Lab access codes.** A fixed lab code or a 60-second rotating code on a projector page. A code unlocks one browser session; 8 wrong codes lock the student out for 5 minutes.
- **LLM gateway.** `chat` checks consent, enrollment, permissions and quotas; builds the system prompt on the server; logs the student's turn before calling OpenRouter; streams the answer; logs it with model id, tokens, latency, prompt hash and permission snapshot. Blocked attempts are logged too. No consent, no logging and no model call.
- **Drafts and submission.** Drafts autosave to Firestore (strict rules). `submitAssignment` uses the server clock for lateness and stores immutable versions. A scheduler auto-submits non-empty drafts at each student's hard close (extensions respected).
- **Configuration.** `OPENROUTER_API_KEY` (secret), `MODEL_MAP` (JSON of OpenRouter ids; defaults to Claude Haiku 4.5, GPT-4o mini, Gemini 2.5 Flash), `CHAT_MIN_INSTANCES` (set to 1 or 2 during lab sessions).

## What Phase 3 adds

- **Workspace.** Question list, question and answer, and an AI/materials side panel in resizable panes; sizes persist per browser, with "Reset layout". Code questions split into prompt, editor and output.
- **Editor.** Monaco served from our own bundle (Python, JavaScript, C, C++, Java highlighting). No inline AI suggestions, so the chat is the only AI and all AI help is logged. Ctrl+Enter runs.
- **Python runner.** Pyodide (self-hosted under `/pyodide`) in a Web Worker: stdin support, fresh globals per run, output capped at 100,000 characters, tracebacks trimmed to the student's own frames, 10-second limit with automatic restart. The server checks `editorRun` and `editorMaxRuns` before each run (`startRun`). Other languages can be written and submitted but not run in the browser yet.
- **Activity logging.** Code snapshots every 20 s and on run/submit, run results, language changes, focus loss, and every paste (internal or external, blocked or not). Events are batched, retried, never duplicated, and stored by `logEditorEvents`, which decides on the server whether a paste matches one of the student's AI answers.
- **Paste rule.** `editorExternalPaste: deny` blocks pastes from outside the platform in code and paragraph answers; copying from the question or the AI chat still works.
- **Materials pane.** Shows only the materials the question allows; `getMaterialUrl` enforces the question's permissions when opened from an assignment.

## What Phase 4 adds

- **Grading.** Grade question by question with blind grading, regrade flags when a student resubmits, MCQ auto-scores from the hidden key, feedback, a gradebook with CSV download, and release/withdraw with notifications. Grades live in `grades/` and students can read their own only after release.
- **Review.** Chat explorer (filters, pagination, keyword highlight) beside a code replay of the same question: snapshots on a slider, runs, pastes flagged when they match an AI answer, external and blocked pastes, tab switches.
- **Students and extensions.** Per-student view of submissions, grades and AI use; grant or remove extensions (auto-submit re-runs for the new hard close).
- **Exports.** Chats, submission versions, grades, editor activity, material opens, and an identity map; pseudonymized with a salted HMAC by default (`PSEUDONYM_SALT` secret), CSV (formula-safe) or JSONL, 24-hour links, audited.
- **Audit log** for admins.

## What Phase 7 adds

- **Experiments.** Arms with hidden instructions appended to the system prompt for chosen models and assignments. Students are balanced across arms within each section using a seed (reproducible), with optional crossover offsets per assignment; late joiners go to the least-filled arm of their section. Only one active experiment may cover a given assignment and model. Arms are recorded in `chatSessionsPrivate` (never visible to students) and exported with chats. "Stop" is an instant kill switch.

## What Phase 5 adds

- **One answer at a time per student** (a Firestore lock with a 3-minute expiry), so parallel requests cannot get past turn or token limits.
- **Nightly jobs:** backups (Firestore's managed daily backups recommended, or a nightly export via `BACKUP_BUCKET`) and a data integrity check that writes `ops/integrity` and logs `INTEGRITY_ISSUES` for alerting.
- **Crash handling:** an error boundary keeps a broken screen from blanking the app (drafts are safe), and browser errors are reported to the server log as `CLIENT_ERROR`.
- **Load-test kit** in `infra/load`: a mock model server, a staging seed script, and a k6 lab scenario with pass thresholds.
- **[Costs](docs/COSTS.md):** a worked estimate for a 60-student semester, with the model to rerun.
- **[Runbook](docs/RUNBOOK.md):** release, monitoring and alerts, backup and restore, load testing, incident playbooks, pre-semester checklist.

## Running tests

```bash
pnpm install
pnpm --filter @platform/shared build
pnpm test                # unit tests: shared, functions logic, web
pnpm test:coverage       # shared package with 100% coverage gates
pnpm test:rules          # security rules (needs Java 21; downloads the emulator)
pnpm test:functions      # functions against the emulator
pnpm --filter @platform/web e2e   # browser tests: Monaco, Python runner, paste handling
pnpm test:e2e-full       # the whole app in a browser against all emulators and a mock model
```

The full-stack suite (`apps/web/e2e-full`) is the closest thing to a real lab: two users sign in through the roster gate; a student consents, runs Python, gets a streamed AI answer, answers every question type and submits; the instructor grades, reads the chat, sets up an experiment and releases grades; a roster import admits a new student; a published PDF notifies and opens; a lab-code assignment stays locked until the projector's code is entered. It runs on every pull request.

## Local development

```bash
cp apps/web/.env.example apps/web/.env.local     # VITE_USE_EMULATORS=true
pnpm --filter @platform/functions build
pnpm emulators                                     # terminal 1
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GOOGLE_CLOUD_PROJECT=demo-platform \
  pnpm seed:admin you@example.com "Your Name"      # terminal 2, once
pnpm dev                                           # terminal 2
```

## One-time cloud setup (staging first, then prod)

1. Create two Firebase projects (staging, prod) on the **Blaze** plan; put their IDs in `.firebaserc`.
2. Create Firestore and Storage in **asia-south1**.
3. Authentication: enable **Google** sign-in, then **upgrade to Identity Platform** (required for blocking functions). Add your hosting domain to authorized domains.
4. Grant the default compute service account **Service Account Token Creator** on itself (needed for signed material URLs).
   Then let the study view read PDFs from Storage: put your hosting domains in `infra/storage-cors.json` and run `gcloud storage buckets update gs://<project-id>.appspot.com --cors-file=infra/storage-cors.json` (use your bucket's name if it differs). Without it, materials still open, in the browser's own viewer, and students type the page number themselves.
5. The student email domain is the `ALLOWED_EMAIL_DOMAINS` parameter (default `pilani.bits-pilani.ac.in`); the deploy prompts for it or reads `functions/.env.<project>`.
6. Web app config: in the Firebase console, add a **Web app** to the project and copy its config into `apps/web/.env.staging` (same keys as `.env.example`, with `VITE_USE_EMULATORS=false`). Build it: `pnpm --filter @platform/web build -- --mode staging`. For production use `.env.prod` and `--mode prod`. Hosting serves whatever is in `apps/web/dist`, so always build for the project you are about to deploy.
   Then deploy: `firebase deploy --project staging`.
7. In the Auth console, register the blocking functions `beforecreated` and `beforesignedin` (Settings > Blocking functions).
8. Set the secrets: `firebase functions:secrets:set OPENROUTER_API_KEY --project staging` and `firebase functions:secrets:set PSEUDONYM_SALT --project staging` (any long random string; keep it, or pseudonyms change).
9. Bootstrap the first admins: `GOOGLE_CLOUD_PROJECT=<id> pnpm seed:admin prof@... "Prof. Name" you@... "Your Name"`.
10. Sign in, create the course, import the roster, upload materials.

## Conventions

- The client displays; the server decides. Anything gated goes through a function.
- Logs, submissions, experiments and secrets are server-written only (see `infra/firestore.rules`).
- Every new piece of business logic goes in a `logic/` module with tests first.
- No deploys while an assignment is open.
