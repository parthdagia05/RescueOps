# TMS observations, 25 Dec IST

Base https://d2fx6o52qv8n2b.cloudfront.net/v1 with Bearer authentication after POST sandbox/tenants {name} → tenant_id, api_key, ndr_events. POST sandbox/ndr {reason_code,language,customer_name} → 201 event per dataset. Only fresh synthetic records mutated. GET ndr?awb= returns {data:[event with status open],page:1,per_page:1,total:1,next_page:null}. GET ndr?status=open&page=100&per_page=50 yielded empty data and null cursor at total 2001. GET shipments/{awb} gives awb, brand, status NDR, payment_mode COD, cod_amount, address, nullable next_attempt, opted_out boolean and timeline [{at,event,detail}] starting DELIVERY_FAILED.

GET pincodes/{digits} returns pincode string and booleans valid/serviceable. 400013 both true, 12345 both false, 999999 valid but unserved.

POST below shipments/{awb} returns 200 snapshot with awb,status,next_attempt,address,payment_mode,payment_link, opted_out. Timeline via GET.

* reattempt {date,slot,note} → REATTEMPT_SCHEDULED and next_attempt {date,slot}. 422 error.code BAD_DATE outside IST today..+3, SUNDAY on Sunday, BAD_SLOT for night. Identical Idempotency-Key replayed morning even with changed evening body. A new key scheduled afternoon on the already scheduled shipment. Two timeline entries across four accepted calls. Never automatically replace.
* address {line1,landmark,city,pincode} → echoed address, ADDRESS_UPDATED, still NDR.
* payment-mode {mode:"prepaid"} → PREPAID_PENDING, PAYMENT_LINK_SENT, still NDR. Discard link.
* opt-out {} → opted_out true, CUSTOMER_OPTED_OUT, still NDR.
* rto {reason} → RTO_CONFIRMED state and event.

No 429 or 500 in first bounded suite. Respect documented limit and test faults locally instead of flooding service. Webhook registration documented only, omitted in favour of polling.

Follow-up live GET checks returned 50 events on page one, 50 on page two and next_page 3. Through the evaluator a second synthetic suite independently verified all five timeline event names including Tamil address correction. No credentials, tenant identifiers, customer data or payment links are included here.

Generated records can reuse a contact. In one tenant all six new NDRs had a single phone fingerprint. A STOP therefore suppressed a later synthetic shipment. Keep opt-out demos separate and preserve the block. The live suite provisions a new tenant by default.
