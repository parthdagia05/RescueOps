# RescueOps

[Open the live desk](https://rescueops-desk.onrender.com/) · [See the architecture](ARCHITECTURE.md) · [Check service health](https://rescueops-desk.onrender.com/health)

I built RescueOps for the team that handles failed cash-on-delivery orders. Say a customer replies “kal shaam” after missing a delivery. The desk needs to know which shipment they mean, whether tomorrow is a valid delivery day and whether the courier actually saved the booking.

RescueOps keeps the chat and the courier's response in one place. If a request times out, the operator can check what happened before trying again. I count a confirmed booking and a delivered parcel separately. The sandbox only lets me verify the booking.

## Test logins

| Where | Username | Password |
| --- | --- | --- |
| [Live demo](https://rescueops-desk.onrender.com/) | `judge` | Use the password supplied privately with the submission. |
| [Local desk](http://localhost:3100/) | `ops` | Use the `OPS_PASSWORD` you set in `.env`. |
| Customer chat | No login | Open the private link from a case. Anyone with that link can reply. |

The free service can take a minute to wake up. Reviewers share a sandbox, so please use made-up details and start a fresh case.

## Try a booking in two minutes

1. Sign in as **judge**, click **New case** and open **↗** beside **Take over**. Keep both tabs open.
2. In customer chat, type “please try again later”. Check the desk timeline to see how the app interpreted it.
3. Choose **Pick time**, select an available date and slot, then send the draft. If asked to confirm, reply “Yes”.
4. Go back to the desk. Look for the requested slot and the result from the transport management system (TMS). Open **Overview** to see how the case is counted.

To try a manual reply, open another case and click **Take over**. Click **Resume AI** to hand it back.

## Feature status

| Feature | Status | What you can verify |
| --- | --- | --- |
| Failed delivery intake | Working | The admin worker polls open non-delivery reports (NDRs). Judges can open a fresh example. |
| Customer chat | Working | English, Hindi, Hinglish and Tamil. The slot picker covers today through three days ahead in India, excluding Sundays. |
| Courier updates | Sandbox | Schedule a reattempt, correct an address, request a prepaid link, confirm a return or opt out. A payment link means payment is pending. |
| Operator controls | Working | Read the timeline, take over, resume automation and recheck an uncertain update. STOP suppresses further outreach to that contact within the tenant. |
| Reminders and escalation | Working while awake | The worker checks due cases. Free hosting can sleep, so I can't guarantee contact within 30 minutes. |
| Speech | Device dependent | Dictation and playback need local browser support. Typing works without them. |
| Outcomes | Partial | Overview shows recorded actions, timing and cost estimates. External messaging, final delivery and actual savings aren't connected. |

See the [requirements matrix](docs/requirements-matrix.md) for test coverage and remaining gaps.

## Setup with Docker Compose

You'll need Docker Compose and a private key for the [Dellivery sandbox](https://d2fx6o52qv8n2b.cloudfront.net/). Use the sandbox's `POST /v1/sandbox/tenants` to create a tenant if you don't already have one.

From the repo root, copy [`.env.example`](.env.example) once. Keep your existing `.env` if you've already set it up.

```sh
cp -n .env.example .env
chmod 600 .env
```

| Variable | What to enter |
| --- | --- |
| `POSTGRES_PASSWORD` | A random hex password. Compose builds the database URL for you. |
| `DATA_KEY` | 32 random bytes encoded as 64 hex characters. Keep this key across restarts so saved cases stay readable. |
| `OPS_PASSWORD` | A separate strong password for the local desk. |
| `TMS_KEY` | Your private sandbox API key. |

Generate each secret separately. Keep the values in your local `.env` and out of Git. Set `LOCAL_CLASSIFIER=true` to use the same classifier as the live desk. Leave `POLL_ENABLED=false` to import one shipment at a time.

```sh
docker compose up --build -d
curl -fsS http://localhost:3100/health
```

Once health returns `{"ok":true}`, sign in as **ops** and import a sandbox shipment using its air waybill number (AWB). Use **↗** to open the customer side.

### Run without Docker

Use Node.js 26 and an empty PostgreSQL 17 database. Set `DATABASE_URL` in `.env` to that database instead of the Compose hostname. Keep the same app settings.

```sh
npm ci
npm run build
npm start
```

The web server applies [migration.sql](migration.sql) at startup. Once health passes, run `npm run worker` in a second terminal. Rebuild after changing frontend files.

## Evaluator and TMS operations

Set `EVAL_ENABLED=true` for a controlled sandbox evaluation. These routes accept requests without a desk login. Disable them after grading.

| POST route | Request | Response |
| --- | --- | --- |
| `/api/eval/conversations` | `awb`, `tms_api_key` | `conversation_id`, `messages` |
| `/api/eval/conversations/{id}/messages` | `text` | `messages` |

The TMS write paths end in `reattempt`, `address`, `payment-mode`, `rto` and `opt-out`. See the [HTTP examples](docs/api.md) and [sandbox contract](docs/tms-contract.md) for payloads and expected results.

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

Read [discovery](docs/discovery.md), [data census](docs/dataset-analysis.md), [TMS contract](docs/tms-contract.md), [architecture](ARCHITECTURE.md), [plan](docs/implementation-plan.md), [requirements and gaps](docs/requirements-matrix.md), [replay results](docs/evaluation-report.md), [deployment](docs/deployment.md), [API](docs/api.md) and [walkthrough](docs/walkthrough.md).

Pilot only. A posted message does not establish receipt. No external customer channel or final delivery feed is connected. Do not use these results as a realized rescue rate.

[Deploy a free Render demo](https://render.com/deploy?repo=https://github.com/parthdagia05/RescueOps) with a fresh sandbox tenant and up to six sample cases. See [login instructions and free-tier limits](docs/deployment.md). The repository contains no model weights, sandbox secrets or raw pilot pack.
