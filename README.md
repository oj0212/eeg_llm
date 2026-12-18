# CNDL Course Platform

AI-integrated course platform for the Cognition & Neural Dynamics Lab, BITS Pilani. Professors publish materials and assignments; students work with permissioned LLM access; every AI chat is logged server-side.

The full build plan is the "AI-Integrated Course Platform: Complete Build Plan" doc. This repo follows its phases.

## Status

| Phase | State |
| --- | --- |
| 0 Design | Decisions recorded in the plan doc |
| 1 Foundation | **Built:** repo, CI, permission engine, security rules, sign-in gate, roster, TA powers, courses, materials, notifications, web app shell |
| 2 Core loop | Next: assignment builder, LLM gateway (OpenRouter) with logging, chat panel, submit, consent screen |
| 3 to 7 | Not started |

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

## Running tests

```bash
pnpm install
pnpm --filter @platform/shared build
pnpm test                # unit tests: shared, functions logic, web
pnpm test:coverage       # shared package with 100% coverage gates
pnpm test:rules          # security rules (needs Java 21; downloads the emulator)
pnpm test:functions      # functions against the emulator
```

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
5. The student email domain is the `ALLOWED_EMAIL_DOMAINS` parameter (default `pilani.bits-pilani.ac.in`); the deploy prompts for it or reads `functions/.env.<project>`.
6. Deploy: `firebase deploy --project staging`.
7. In the Auth console, register the blocking functions `beforecreated` and `beforesignedin` (Settings > Blocking functions).
8. Bootstrap the first admins: `GOOGLE_CLOUD_PROJECT=<id> pnpm seed:admin prof@... "Prof. Name" you@... "Your Name"`.
9. Sign in, create the course, import the roster, upload materials.

## Conventions

- The client displays; the server decides. Anything gated goes through a function.
- Logs, submissions, experiments and secrets are server-written only (see `infra/firestore.rules`).
- Every new piece of business logic goes in a `logic/` module with tests first.
- No deploys while an assignment is open.
