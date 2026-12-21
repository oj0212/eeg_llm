# Runbook

How to deploy, watch and fix the platform during a semester. Read the "Before the semester" checklist once; keep the incident section open during labs.

## Environments

| | Staging | Production |
|---|---|---|
| Purpose | Every change lands here first; load tests; TA training | The course |
| Data | Fake students (`infra/load/seed.mjs`) | Real students |
| Model calls | Mock server or a cheap model | OpenRouter, real models |

Deploy order is always staging, then a smoke test, then production. Never seed or load-test production (the seed script refuses project ids containing "prod").

## Release

1. CI green on the pull request (unit, coverage, rules, emulator, browser).
2. `firebase deploy --project staging`; run the smoke test below.
3. Tag the commit: `git tag v<yyyy.mm.dd> && git push --tags`.
4. `firebase deploy --project prod` **outside lab hours** (check the lab timetable; never during an open assignment with a lab code).
5. Repeat the smoke test on production with a staff account in student preview.

To roll back, check out the previous tag and deploy it. Firestore data is forward compatible: every schema change so far only adds optional fields.

### Smoke test (10 minutes)

- Sign in as a student test account; the course and materials appear.
- Open a published practice assignment: type code, run it, ask each model one question, submit.
- As staff: the chat appears in the chat explorer with the code replay; grade it; release; the student sees the grade.
- Admin home shows no integrity warning (`ops/integrity.lastOk` is true).
- AI models page: **Test models** answers on all three.

## Secrets and parameters

| Name | Kind | What it does |
|---|---|---|
| `OPENROUTER_API_KEY` | secret | Model calls. Rotate: set a new version, redeploy `chat`, delete the old key in OpenRouter. |
| `PSEUDONYM_SALT` | secret | Makes research pseudonyms. **Never change it mid-study** or pseudonyms stop matching across exports. Store a copy offline. |
| `MODEL_MAP` | param | JSON mapping `claude`/`gpt`/`gemini` to OpenRouter model ids, used until an admin saves models on the **AI models** page (stored in `config/ai`, which then wins). |
| `JUDGE_MODEL` | param | Model that grades replies in the mask check (default `anthropic/claude-sonnet-5.5`). If it fails, the Claude choice's model judges instead. |
| `OPENROUTER_BASE_URL` | param | Point at the mock server for load tests. |
| `CHAT_MIN_INSTANCES` | param | Set to 1 or 2 during lab hours to avoid cold starts; 0 otherwise. |
| `ALLOWED_EMAIL_DOMAINS` | param | Student email domains allowed to sign in. |
| `BACKUP_BUCKET` | param | `managed` when Firestore's built-in daily backups are on (recommended), a bucket name to use the nightly export function instead, or `none` (default: no backups, and the admin home warns). |

## Scheduled jobs

| Job | When (IST) | What it does |
|---|---|---|
| `autoSubmit` | every 5 min | Submits non-empty drafts once an assignment's hard close passes. |
| `publishScheduled` | every 5 min | Publishes materials and notifications at their scheduled time. |
| `nightlyBackup` | 01:30 | Only when `BACKUP_BUCKET` is a bucket: full Firestore export to `gs://BACKUP_BUCKET/firestore/<date>`. |
| `nightlyIntegrity` | 03:00 | Checks the last day's data; deletes abandoned chat locks; writes `ops/integrity`. |

The integrity job checks that every chat session has its private record (experiment arm), every submission has its latest version and a grades record, and every active experiment has an allocation. Any issue logs `INTEGRITY_ISSUES` at ERROR.

## Monitoring and alerts

Create these once per project in Cloud Monitoring (Alerting > Create policy), all sending email to both admins:

1. **Function errors:** log-based metric on `severity>=ERROR AND resource.type="cloud_run_revision"`; alert when more than 10 in 5 minutes.
2. **Integrity:** log match `jsonPayload.message="INTEGRITY_ISSUES"`; alert on any.
3. **Browser crashes:** log match `jsonPayload.message="CLIENT_ERROR"`; alert when more than 5 in 10 minutes (one student with a broken extension is not an incident; a class is).
4. **Chat latency:** Cloud Run request latency for service `chat`, p95 above 30 s for 10 minutes.
5. **Backups:** with managed backups, check `gcloud firestore backups list` weekly; with exports, alert if `nightlyBackup` has not logged `nightlyBackup started` in 26 hours.
6. **Spend:** a Cloud Billing budget at the expected monthly amount with 50/90/100% alerts, and a credit limit plus low-balance email in OpenRouter.

Quick checks: `firebase functions:log --only chat --project prod` and the Functions dashboard.

## Backups and restore

**Use Firestore's built-in backups.** They are billed by storage (a few rupees a month at our size). The nightly export function bills one document read per document per night, which grows with the editor activity log and would cost roughly $80 over a semester. Turn on daily backups kept for 14 weeks, then set `BACKUP_BUCKET=managed`:

```
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=14w --project <prod>
gcloud firestore databases update --database='(default)' --enable-pitr --project <prod>
```

Restore a backup into a new database and copy back what is needed: `gcloud firestore databases restore --source-backup=<backup name> --destination-database=restore-<date>`.

Turn on Firestore **point-in-time recovery** (7 days) in the console as well as the nightly export: PITR covers "a bad deploy corrupted data an hour ago", the exports cover everything older.

Restore one collection into a scratch project first, inspect it, then restore into production only what is needed:

```
gcloud firestore import gs://<bucket>/firestore/<date> --collection-ids=submissions,grades --project <scratch>
```

Set a lifecycle rule on the bucket that matches the retention policy (identifiable data deleted one semester after grades are final).

## Load test (before the first lab, and after big changes)

1. Deploy the mock model server: `gcloud run deploy mock-openrouter --source infra/load/mock-openrouter --region asia-south1 --allow-unauthenticated --project <staging>`.
2. Point staging at it: set `OPENROUTER_BASE_URL=https://<mock-url>/api/v1` in `functions/.env.<staging>` and redeploy `chat`.
3. Seed: `node infra/load/seed.mjs --project <staging> --api-key <web apiKey> --students 120`.
4. Run: `k6 run infra/load/lab-session.js`. The thresholds in the script are the pass criteria (fewer than 1% failed requests; p95 under 1.5 s for opening an assignment, under 0.8 s for saves, runs and logging; under 20 s for a full chat answer).
5. Clean up: `node infra/load/seed.mjs --project <staging> --cleanup`, and set `OPENROUTER_BASE_URL` back.

## Incidents

**A model is down or slow.** Students see an error in the chat panel; other models still work. Switch that model's id in `MODEL_MAP` to another provider's equivalent and redeploy `chat` (about 2 minutes). Tell the class in a notification.

**Everything is down during a lab.** Extend the deadline for everyone (assignment builder > window), or per student from the Students page. Drafts are saved in Firestore every few seconds, so nobody loses work.

**An experiment is causing harm or confusion.** Experiments page > Stop. It takes effect on the next message; no deploy needed.

**A lab code leaked.** Switch the assignment to a rotating code, or issue a new lab code from the access code page. Students already unlocked stay unlocked for that browser session only.

**A student says their chat or submission is missing.** Look them up on the Students page; then the chat explorer filtered by their name. Every turn is written before the model answers, so if a turn is missing it never reached the server (check `CLIENT_ERROR` logs for their uid).

**"Wait for the current answer to finish."** One answer at a time per student is enforced. A lock left by a crashed instance frees itself after 3 minutes and is cleaned up nightly.

**Integrity alert.** Open `ops/integrity/runs/<date>` in the Firestore console for the list. `grades_missing` can be repaired by regrading that submission; anything else, check the function logs around the record's timestamp before changing data.

## Before the semester

- [ ] Staging and production created per the README; Identity Platform enabled; blocking functions registered.
- [ ] Secrets set (`PSEUDONYM_SALT` copied offline); Firestore daily backups and PITR on; `BACKUP_BUCKET=managed`.
- [ ] Alerts 1 to 6 created and tested (trigger one by calling a function with bad input).
- [ ] Load test passed at 1.2x the class size.
- [ ] Roster imported; one student and one TA test account in the roster.
- [ ] TAs given only the powers they need on the Staff page.
- [ ] Storage CORS set from `infra/storage-cors.json` (README step 4), then open a PDF as a student: the page counter follows scrolling. If it shows the browser's own viewer instead, CORS is not set.
- [ ] **AI models** page: all three models answer with the production key. Check OpenRouter's and the vendors' deprecation pages for retirements during the term (GPT-4o mini, the earlier default, shuts down 14 Jan 2027).
- [ ] Every experiment: **Test > Run mask check** shows "Holds" on each masked arm for each model before you activate it, and again after changing models or arm instructions. Keep the saved result with the study records.
- [ ] Consent notice text approved by the ethics committee; `CONSENT_VERSION` matches it.
- [ ] A practice assignment (no grades) in week 1, so problems surface when nothing is at stake.
- [ ] `CHAT_MIN_INSTANCES` raised during lab hours.
