# RescueOps

A chat and operations desk for failed COD deliveries. One Hono service handles operator, customer and evaluator traffic. React polls PostgreSQL-backed state. A worker ingests NDRs and runs reminders and interrupted writes. Every TMS mutation goes through a committed ledger. The desk separates booking, address correction, pending payment, return and opt-out from verified delivery.

## Judge walkthrough

[Open RescueOps](https://rescueops-desk.onrender.com/) · [Check database health](https://rescueops-desk.onrender.com/health) · [View the replay report](docs/classifier-replay.md)

Allow up to a minute for the free service to wake. Sign in as **judge** using the password in the private submission. The review desk has a separate sandbox tenant shared by reviewers. Use synthetic information only.

1. Click **New case** and open the customer chat using ↗ next to **Take over**.
2. Try “please try again later” and inspect the local classifier event in the desk. Select **Pick time**, choose a date and slot and send the draft. Reply **Yes** to the confirmation question.
3. Return to the desk. Check the timeline and verified TMS action. Try **Take over** in a fresh case to send a manual reply. Open **Overview** for outcomes and costs.

The hosted demo runs a multilingual TF-IDF nearest-neighbour classifier on the server. It compares word and character features with a small hand-written index and abstains on weak or close matches. It helps choose clarification questions. Policy checks control writes. The [optional language model](docs/model-replay.md) was tested separately. No external inference service is required by the hosted demo.

## Run with Docker

Use Node 26 for host development. For Compose, copy .env.example to .env with permissions 600. Set POSTGRES_PASSWORD to random hex, DATA_KEY to 32 random bytes encoded as 64 hex characters, OPS_PASSWORD to another strong random secret and TMS_KEY to a private **sandbox** tenant key. Use a password manager or redirect generated values directly into the private file. Keep DATA_KEY stable across restarts. Compose derives DATABASE_URL internally.

```sh
docker compose up --build -d
curl -fsS http://localhost:3100/health
```

Sign in at http://localhost:3100 with username **ops**. Import one sandbox AWB, then open the arrow beside Take over to chat as the customer in another tab. Messages and evidence refresh automatically. Polling the entire open feed is opt-in with POLL_ENABLED=true. This creates in-app threads only. EVAL_ENABLED=true exposes the two synchronous evaluator routes. Enable it only during a controlled evaluation. Never paste the sandbox key into the desk search.

For local development use a dedicated empty PostgreSQL 17 database and set DATABASE_URL. Run npm ci, npm run build, npm start, then npm run worker in a second terminal. The web service applies migration.sql on boot. Start the worker after health succeeds. For changes to frontend assets, rebuild. Preserve the database volume and encryption key.

## Customer chat

Open an active customer thread and choose **Pick time**. Select a date and a time of day, review the draft and tap Send. The assistant asks for confirmation before booking. Dates follow IST and exclude Sundays. These are request options, with no guarantee of courier capacity.

**Listen** reads the last support reply using a local device voice. **Speak** starts on-device dictation with an installed speech pack and microphone permission. Where the browser offers a language pack, opt in to download it and tap Speak again. Review or edit the transcript before sending. Audio stays on the device. The app has no cloud speech fallback. Use HTTPS or localhost. Hindi and Tamil use their respective locales. English and Hinglish use English speech support, so mixed-language accuracy may vary. Typing and slot selection work without speech support.

Run `npm run build` and `node --import tsx tests/chat-browser.ts` with Chrome installed for a mobile test using simulated speech and HTTP responses.

## Understanding and policy

Set MODEL_URL to a trusted OpenAI-compatible chat completions endpoint with strict JSON schema support. Set MODEL_NAME and optionally MODEL_KEY. The tested local setup uses llama-server on loopback with Qwen2.5 0.5B Instruct Q4_K_M, 4096 context, two slots and /v1/chat/completions. Docker containers require a model address reachable from inside the container. Inference receives only allowlisted words. The parser handles dates, PINs, raw address fields and confirmation locally. Schema errors, timeouts and unconfigured inference fall back to local policy. Model hints can change clarification, never authorize a write.

BRANDS accepts a JSON object keyed by TMS brand. Example for an illustrative account

```json
{"Demo":{"name":"Demo Stores","tone":"warm","languages":["en","hi","hinglish","ta"],"actions":["address","reattempt","rto"],"reminder":60,"escalate":30}}
```

The example blocks payment conversion. Reminder and subsequent escalation intervals are minutes. Opt-out is mandatory. The warm tone adds a greeting. Configure MESSAGE_INR, INPUT_INR_PER_M, OUTPUT_INR_PER_M and CONVERSION (fraction of bookings producing incremental delivery). Defaults are zero assumptions, not quotes.

## Verification

Use an isolated database. Tests persist synthetic rows under separate tenant fingerprints. Never run tests against production.

* npm test exercises policy, transactions, timeouts, retries, lost writes, takeover and suppression.
* npm run eval -- /private/path/sample_conversations.jsonl runs all labeled conversations. Append --dev for the first 240, --local for the hosted classifier or --model for configured inference. Private data is excluded from source control.
* node --import tsx tests/live.ts creates and mutates five synthetic sandbox NDRs. Requires an evaluation-enabled APP_URL. Each run creates a new isolated tenant. To populate a fresh desk tenant use LIVE_USE_DESK=true and CASE_LIMIT=4. Reserve STOP for a separate tenant because synthetic records can share a phone. Defaults to loopback.
* node --import tsx tests/browser.ts requires Chrome, the matching operations credentials and a populated desk. It writes a private screenshot under .private. Create that directory with mode 700 first.

## Review guide

Read [discovery](docs/discovery.md), [data census](docs/dataset-analysis.md), [TMS contract](docs/tms-contract.md), [architecture](docs/architecture.md), [plan](docs/implementation-plan.md), [requirements and gaps](docs/requirements-matrix.md), [replay results](docs/evaluation-report.md), [deployment](docs/deployment.md), [API](docs/api.md) and [walkthrough](docs/walkthrough.md).

Pilot only. A posted message does not establish receipt. No external customer channel or final delivery feed is connected. Do not use these results as a realized rescue rate.

[Deploy a free Render demo](https://render.com/deploy?repo=https://github.com/parthdagia05/RescueOps) with a fresh sandbox tenant and up to six sample cases. See [login instructions and free-tier limits](docs/deployment.md). The repository contains no model weights, sandbox secrets or raw pilot pack.
