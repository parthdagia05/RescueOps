# Pilot acceptance matrix

Rows map assignment phases to inspectable evidence. The behavior report scores the private corpus, never hidden tests.

|Phase and requirement|Implementation|Evidence and remaining limits|
|---|---|---|
|0 Discovery, stakeholders, business KPIs, complete census|discovery, dataset-analysis, walkthrough|Five-file inventory, 2,000 events and 300 dialogs parsed. Cohort and slot cutoffs need agreement.|
|1 Auth, reads, pagination, five writes and errors|tms-contract, tms.ts|Isolated tenant probe, tests/live.ts and read-only 50 + 50 page check. No live throttling induced. Webhooks omitted.|
|2 Modular service, UI, durable state and jobs|architecture, server.ts, db.ts, engine.ts, worker.ts|PostgreSQL 17, Hono, React, Drizzle reads and transactional SQL. Queue and history use case projections.|
|3 Deadlines, jitter, keyed rate limiting, schema, ledger, ambiguous success|tms.ts, migration.sql, engine.ts|core tests for 429, 500, 422, lost response, identical retries, concurrent confirmation, duplicate ingestion and persisted crash state. Restart test reconstructs the interrupted boundary. No multi-host load test.|
|4 Understanding, consent, switching language, correction, policy, refusal, STOP, injection|model.ts, policy.ts, copy.ts, engine.ts|core tests, model-replay and deterministic evaluation-report. Local TF-IDF classifier and optional masked model hint, no open-ended promises. Unclear multi-action requests need clarification. No automatic revised booking after success.|
|5 Reminder and ownership|timer, desk, dispatch and worker|Core tests cover reminder concurrency, no reply, late manual approval, STOP and takeover. Authorization while manual requires an explicit customer instruction. Desk can recheck uncertainty by GET.|
|6 Exact optional synchronous evaluation routes|server.ts, docs/api.md|tests/live.ts and isolation.test.ts. Only the explicitly enabled environment exposes evaluation.|
|7 Relational integrity and audit|migration.sql and engine.ts|Case, action, history, suppression, usage, quota and evaluation tables. Ledger immutable fields protected by trigger. Brand config in environment. Application append-only history, no tamper-proof archive.|
|8 Operations and customer interfaces|src/app.tsx, src/style.css|tests/browser.ts and manual screenshot inspection. Full tenant list with display pagination. Contact delay is attempt to opening. Final delivery unavailable.|
|9 Privacy, tenant access and secrets|db.ts, model.ts, server.ts, .dockerignore|Redaction and cross-tenant HTTP tests, encrypted fields, opaque contact fingerprint and Basic desk authentication. Operational IDs remain indexed. No named staff or expiring customer sessions.|
|10 Brand controls|rules in engine.ts, README|isolation.test.ts verifies prepaid veto. Supported locales, display name, greeting tone and reminder windows configured per brand.|
|11 Replays, failures and actual sandbox|tests/replay.ts, fake.ts, core.test.ts, isolation.test.ts, live.ts|Reports by split, language, reason and action. Behavioral proxies do not establish full dialogue quality or model-only performance.|
|12 Commercial outcomes|Overview and walkthrough|Measured usage, configurable rates, scenarios and denominators. No realized savings or delivery claims.|
|13 Bonuses|Live PIN, native scripts, brand controls, local speech and slot selection|Tamil live write, script replay, brand veto and four-language confirmation tests. Mobile test simulates speech. Real device accuracy remains unmeasured.|
|14 Deployment, CI and documentation|Dockerfile, compose.yaml, render.yaml, CI, README, deployment|Local build, Compose restart, health and browser checks. The Render Blueprint hosts the desk and evaluator on one origin. Free hosting cannot guarantee uptime.|
|15 Demo and incident response|walkthrough|Five-minute run sheet, STOP and refusal, wrong-day containment, rollout and rollback. No external delivery network contacted.|

## Verification record

### 26 December 2026

The build passed, all 21 tests ran without skips, and the local classifier replay matched all 300 supplied outcomes and required fields with simulated TMS responses. The mobile browser check passed with simulated speech and HTTP.

A fresh Chrome session opened the Render desk with the private judge credentials. Health and inbox returned 200. Both evaluator routes accepted requests using existing synthetic shipments in a separate QA tenant. STOP produced zero replies. The four other operations reported that the change was unconfirmed. None of the five expected events appeared in the shipment timelines during this check.

The sandbox returned HTTP 500 when creating a tenant and a sample NDR. A direct return request for a separate synthetic refusal also returned HTTP 500 with code `INTERNAL`. This check did not establish a successful live write. To retest when sandbox creation is working, follow the [live test instructions](../README.md#run-the-checks).

### Earlier pilot checks

Local tests passed 21/21. Compose web and worker restarted against a healthy persistent database, with HTTP health and authentication checked before and after. The restart smoke test used an empty inbox. Persisted recovery at the write boundary is tested separately with a committed action and simulated TMS. Browser checks exercised the populated local sandbox desk and mobile layout. Live HTTP evaluator checks confirmed one matching timeline event for each of the five operations on generated records. External grading and actual delivery lift remain unmeasured.

An explicitly authorized temporary Cloudflare URL returned healthy status and 401 for the unauthenticated desk. A fresh sandbox tenant then exercised both evaluator routes over that public URL. All five timeline checks passed. The URL is intentionally absent from source control. This is point-in-time demo evidence, not a permanent hosted service.
