# How RescueOps works

A customer asks for delivery on Monday evening. The courier system accepts the booking, but the connection drops before we get a response. That's the failure I designed around. If the customer replies again or the worker restarts, I want to find the original booking before doing anything else.

## System diagram

```mermaid
flowchart TB
    Desk["Operations desk · React"] --> API["Hono API"]
    Chat["Customer chat · React"] --> API
    Eval["Evaluator"] --> API
    API --> Engine["Conversation engine"]
    Worker["Worker"] -->|Reminders and recovery| Engine
    Worker -->|Poll open cases| Client["TMS client"]
    Engine -->|Interpret a reply| Intent["Local classifier or optional model"]
    Intent -->|Intent hint| Policy["Policy and consent checks"]
    Engine --> Policy
    Policy -->|Save decision| DB[("PostgreSQL")]
    DB -->|Committed action| Dispatch["Dispatcher"]
    Dispatch -->|Save evidence| DB
    Dispatch -->|Original action key| Client
    Client --> Sandbox["Dellivery TMS sandbox"]
    classDef app fill:#eff6ff,stroke:#2563eb,color:#172554
    classDef state fill:#ecfdf5,stroke:#059669,color:#064e3b
    classDef ext fill:#fff7ed,stroke:#ea580c,color:#7c2d12
    class API,Engine,Worker,Intent,Policy,Dispatch,Client app
    class DB state
    class Sandbox ext
```

The boxes show responsibilities. [Hono](server.ts) serves the React app and both evaluator routes. They use the same [engine](engine.ts) and [policy](policy.ts). The [worker](worker.ts) runs separately in Compose and inside the web service on Render. PostgreSQL holds the queue. Application code reads it and dispatches the work.

## What happens when the response gets lost

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as RescueOps
    participant D as PostgreSQL
    participant T as TMS
    C->>A: Confirm the delivery slot
    A->>D: Lock case and commit action with key K
    A->>D: Lock case again and record attempt
    A->>T: Request reattempt with key K
    T--xA: Response lost
    A->>T: Retry with the same key K within limits
    alt Requested state verified
        A->>D: Save evidence and mark action complete
    else Outcome still uncertain
        A->>D: Flag case for review
        A->>T: Operator can request a read-only check
    end
```

1. The engine checks the customer's instruction, brand rules, ownership and suppression. For a booking it also validates the date and slot in India time. A classifier hint alone cannot authorize a change.
2. The first transaction saves the message, decision and action together. The dispatcher locks the case again before sending. A separate database connection records attempts so a rollback can't erase the attempt count.
3. The [TMS client](tms.ts) shares a per-key quota and bounds retries. If the process stops mid-request, the worker picks up stale queued or sending actions. The payload and idempotency key stay fixed.
4. If the result is unclear, the desk can read the shipment again. A matching state tells us what the courier system shows now. It can't tell us who made the change.

## Data model

The hosted demo also creates two single-row tables, `demo_setup` and `judge_setup`, in [demo.ts](demo.ts). They keep the two encrypted sandbox credentials separate across restarts.

The [SQL migration](migration.sql) defines the keys, indexes and trigger. An AWB identifies the shipment. An NDR identifies one failed delivery event. A single shipment can have more than one event.

```mermaid
erDiagram
    tenants ||--o{ cases : owns
    tenants ||--o{ suppression : blocks
    cases ||--o{ history : records
    cases ||--o{ actions : proposes
    cases o|--o{ usage_log : tracks
```

| Table | What I store and why |
| --- | --- |
| `tenants` | A credential fingerprint, encrypted sandbox key and the next page to poll. |
| `cases` | One row per tenant and NDR. It holds the AWB, encrypted context, language, status, human ownership and next deadline. Repeated polls find the same row. |
| `history` | Ordered messages and audit events for a case. The app appends events. A database owner can still edit them. |
| `actions` | One row per case, operation and revision. A composite foreign key ties it to the correct tenant, shipment and event. A trigger protects the payload and unique retry key while status, attempts and evidence change. |
| `suppression` | A tenant and contact fingerprint. STOP applies across cases for that contact within the tenant. |
| `usage_log` | Token counts and configured costs, optionally linked to a case. |
| `permits` | Timestamped quota entries shared by requests using the same key. |
| `evaluations` | Standalone replay reports. These and the quota rows have no foreign keys in the diagram. |

[Database helpers](db.ts) encrypt sensitive fields and use keyed fingerprints for lookups. Operational IDs remain indexed. The desk requires authentication. A customer chat link grants access to that conversation, so treat it as private.

## Trade-offs

- **PostgreSQL as the job queue.** I can commit the conversation and its pending work together. Under heavier traffic I'd monitor queue age and lock waits. Holding the case lock during a TMS call means a takeover can wait for that call to finish.
- **Polling.** A saved cursor and duplicate checks make restarts simple. Polling adds delay, and a sleeping free instance can't guarantee the 30-minute outreach target.
- **Local language handling.** The classifier works without a hosted AI service. Ambiguous replies can take another turn. Optional model inference receives only allowlisted words. Addresses, PINs and confirmations are handled locally.
- **Tenant identity.** A sandbox key separates one tenant's cases from another's. Rotating that key requires migrating the tenant mapping. Brand rules live in deployment configuration.
- **Pilot access.** The shared judge login makes review easy. A production rollout needs named accounts, expiring chat links, retention rules and a final delivery feed. The [deployment notes](docs/deployment.md) cover these limits.
