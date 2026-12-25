# HTTP interface

Use JSON with Content-Type application/json. All timestamps shown in the desk use India time. GET /health checks database reachability.

## Evaluator

EVAL_ENABLED must equal true. The demo accepts up to 180 evaluator requests per minute across both routes. Use sandbox keys only. No additional authorization. The supplied tenant secret is encrypted on persistence. Treat the random conversation UUID as a bearer capability and disable access logging of paths and bodies.

POST /api/eval/conversations

```json
{"awb":"SYNTHETIC_AWB","tms_api_key":"REPLACE"}
```

Returns 200 with conversation_id and messages, an array of objects with text. Repeating start recovers the original opening for the same event unless suppressed or closed before contact.

POST /api/eval/conversations/{id}/messages

```json
{"text":"Kal shaam"}
```

Returns 200 with messages in the same format after applicable writes. An empty list means silence, including STOP, human control or an already completed case. A review reply does not establish success. Missing resources return 404, unsupported media 415, invalid inputs 400 and upstream failures during lookup may return 503. Do not regenerate a customer request as a new authorization after transient errors.

## Chat and desk

The judge account uses POST /api/ops/example with an empty JSON object to open a fresh sample. The account cannot use the admin import endpoint.

GET /chat/{id} opens the customer view. GET /api/chat/{id} returns brand, status, lang, dates and messages. The dates array contains eligible IST dates for a reattempt request. An empty array hides the picker. The server rechecks the date on confirmation. POST there with text uses the same engine. Access to this URL grants the customer role. Avoid sharing links outside a controlled test.

Basic credentials protect / and /api/ops/*. GET inbox returns the configured tenant queue. POST import with awb pulls from that tenant. GET case/{id} returns decrypted state, evidence and chronological history only for that tenant. POST case/{id} accepts op take, release, send (include text), or approve (include actionId of a pending manual instruction). An operator cannot submit arbitrary TMS payloads.

The desk can also POST op reconcile with actionId for an uncertain record. This performs a shipment GET, compares the requested fields and records evidence without issuing another mutation.
