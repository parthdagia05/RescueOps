# RescueOps

[Open the live desk](https://rescueops-desk.onrender.com/) · [See the architecture](ARCHITECTURE.md) · [Check service health](https://rescueops-desk.onrender.com/health)

I built RescueOps for the team that handles failed cash-on-delivery orders. Say a customer replies “kal shaam” after missing a delivery. The desk needs to know which shipment they mean, whether tomorrow is a valid delivery day and whether the courier actually saved the booking.

RescueOps keeps the chat and the courier's response in one place. If a request times out, the operator can check what happened before trying again. I count a confirmed booking and a delivered parcel separately. The sandbox only lets me verify the booking.

> **Sandbox check, 26 Dec 2026.** The desk and chat were reachable. The courier sandbox returned HTTP 500 during testing, and I couldn't verify any of the five updates in its timeline. If a case goes to review, check the evidence before retrying. [See the test record](docs/requirements-matrix.md#verification-record).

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

## AI usage log

| Where I used AI | What it did | How I checked it |
| --- | --- | --- |
| Development and review | I used OpenAI Codex to help inspect the implementation, run tests, check the hosted app and write the README and architecture diagrams. | I checked the routes against the code and sandbox contract, ran the test suite and rendered the diagrams in Chrome. |
| Live demo | A [local classifier](classifier.ts) compares words and character patterns with hand-written examples in four languages. It can suggest a follow-up question or abstain when two intents look too close. | I replayed the 300 supplied conversations with the classifier enabled. The [replay report](docs/classifier-replay.md) breaks down results by language, intent and failure type. |
| Optional experiment | I tried Qwen2.5 0.5B Instruct Q4_K_M through a local llama-server to suggest intent from allowlisted words. The hosted demo runs without it. | I compared the [model replay](docs/model-replay.md) with the [rules-only replay](docs/evaluation-report.md). All three configurations matched the expected outcomes on this dataset. The local classifier avoids a separate inference service. |

I keep the final decision in [policy.ts](policy.ts). For example, an intent hint can suggest that someone wants a different delivery date. It can't invent a slot, override STOP or call the courier API. The app handles addresses, PINs, dates and confirmation locally.

## What I tested

The [test suite](tests/) passed **21 of 21 tests**. The local replay matched **300 of 300** expected outcomes and required fields, with no duplicate writes in the simulation. Some templates repeat across the two splits. These scores describe this sample set. They don't measure real deliveries or performance on unseen customer conversations.

For STOP, I chose immediate silence. Fifteen sample conversations expect one acknowledgment. The replay scores the opt-out action and checks silence separately.

### Run the checks

Use a separate, empty test database. The tests write synthetic rows. Set `DATABASE_URL` to that database and leave `PG_SOCKET` unset so the judge integration test runs.

```sh
npm run build
npm test
node --import tsx tests/chat-browser.ts
```

The mobile test needs Chrome and simulates speech and HTTP responses. For a populated local desk, create a private `.private` directory with mode 700 and run `node --import tsx tests/browser.ts` with matching operator credentials.

If you have the private pilot pack, run the following from the repo root. A full replay updates the corresponding report under `docs/`.

```sh
npm run eval -- /path/to/sample_conversations.jsonl --local
```

Use `--dev` for the first 240 conversations. Replace `--local` with `--model` for configured inference or omit it for rules only.

To exercise both hosted routes, set `APP_URL` to an evaluation-enabled **sandbox** deployment and run `node --import tsx tests/live.ts`. This creates a new tenant and changes five synthetic shipments. It needs a working sandbox and a migrated local test database for request limits. Keep STOP tests separate from shared demos because sample shipments can reuse a contact.

## Optional settings

- **Speech.** Use **Listen** to hear the latest support reply or **Speak** for on-device dictation. Use HTTPS or localhost, allow microphone access and install a language pack if prompted. Check the transcript before sending. Hinglish uses English speech support, so mixed-language accuracy varies.
- **Model.** Set `MODEL_URL` to a trusted OpenAI-compatible chat completions endpoint with strict JSON schema support. Set `MODEL_NAME` and optionally `MODEL_KEY`. I tested llama-server with a 4,096-token context and two slots. Containers need an endpoint they can reach. Timeouts and schema errors fall back to local policy.
- **Costs.** Set `MESSAGE_INR`, `INPUT_INR_PER_M`, `OUTPUT_INR_PER_M` and `CONVERSION` to model your costs and the share of bookings that produce an extra delivery. The default estimates are zero.

For brand-specific rules, set `BRANDS` to a JSON object keyed by TMS brand. This example allows address updates, reattempts and returns. It blocks payment conversion, sends a reminder after 60 minutes and escalates 30 minutes later. Opt-out always applies.

```json
{"Demo":{"name":"Demo Stores","tone":"warm","languages":["en","hi","hinglish","ta"],"actions":["address","reattempt","rto"],"reminder":60,"escalate":30}}
```

## Project notes

- [Client discovery](docs/discovery.md) · [Dataset analysis](docs/dataset-analysis.md) · [Implementation plan](docs/implementation-plan.md)
- [Architecture and trade-offs](ARCHITECTURE.md) · [Deployment and free hosting limits](docs/deployment.md) · [Walkthrough](docs/walkthrough.md)
- [Deploy a separate Render demo](https://render.com/deploy?repo=https://github.com/parthdagia05/RescueOps) with a fresh sandbox tenant and up to six sample cases.
