# Five-minute operations review

Use only isolated sandbox shipments. Start with a fresh test tenant and evaluation enabled. For reproducible fixtures, tests/live.ts creates five real records and checks TMS timelines. To demonstrate interactively, create additional records with POST /v1/sandbox/ndr in a private HTTP client. Keep authorization hidden. Use a customer_name such as Synthetic QA. The customer tab is a capability, so do not share the browser address bar.

1. **0:00–0:45** Import the generated CUSTOMER_NOT_REACHABLE AWB or wait for worker polling. Show failure reason, attempt time and contact delay. Point out that chat availability is the measured contact proxy.
2. **0:45–1:30** Open the customer tab. Try Listen and dictate “Kal shaam” on a supported device. Show that the draft is editable. Clear it, choose Pick time, select an eligible day and evening, then send. Show that no booking exists until you confirm. On Saturday show Sunday rejection and supply a valid day. Inspect normalized ISO date, slot, attempts and TMS status in Resolution evidence.
3. **1:30–2:20** Import ADDRESS_ISSUE with language ta. Send “முகவரி தவறு. House 17, Test Street, Park அருகில், பின்கோடு 999999”. Supply 400013 on correction for a compatible test city. Verify the proposed line, landmark and city before “ஆம், சரி”. Show serviceability and ADDRESS_UPDATED separately from a booking.
4. **2:20–3:10** Run npm test and inspect the lost-write and crash-recovery cases. The fake transport commits once, loses the reply, fails two retries, then GET proves state. Repeated confirmation uses the same durable operation. Explicitly label this segment fault injection.
5. **3:10–4:20** Open a fresh ambiguous case. Ask about two slots in one message. Take over, reply manually, then enter a clear date and slot in customer chat. Review the instruction and execute from the desk. Release to AI when safe.
6. **4:20–5:00** Review the overview. Show verified bookings and returns, pending payment and the missing final delivery denominator. Explain what finance can and cannot conclude.

Use a separate tenant for STOP because generated shipments can share a phone. Send STOP on an open case, verify silence and TMS opt-out. On another try “I never ordered it”, then confirm return. Test abuse without refusal and verify no return action.

## Wrong day complaint

Search by AWB, take over and pause the affected action type across that brand. Compare the raw request and confirmation with attempt time in IST, structured outcome, normalized date, submitted payload, retries and courier timeline. Determine whether the wrong day arose during interpretation, date rollover, policy, replay or a later external edit. Check adjacent cases by locale and date boundary. Preserve evidence and notify the desk lead.

Tell the customer “We scheduled a different day from the one you requested. I’m sorry. I’ll check what the courier can still change. Which date and slot work for you?” Obtain fresh specific consent. Confirm the old run can be withdrawn before a supervised correction through TMS operations. This version deliberately blocks automatic replacement. Re-read courier state before confirming. Add a frozen-clock regression for the exact language and midnight boundary and alert on any mismatch between confirmed and returned slots.

## Rollout

Start in shadow mode. Randomize eligible NDRs by contact within brand, reason, language and shift into manual control and assisted service. Track nonresponse in the original cohort. Review every assisted write initially. At four weeks report returns per eligible shipment, delivered reattempts per completed reattempt, audited correct decisions per reviewed case, errors per booking, escalations per case, median and p95 attempt-to-resolution, complaints and opt-outs per contacted customer, active desk minutes per case and delivery lift with uncertainty. Match Ritu’s baseline cohort before claiming improvement. Stop automation immediately on duplicate dispatch, unauthorized action, cross-tenant access, post-STOP contact or wrong-day booking. Hold uncertain records for review. Investigate a complaint spike or contact SLA decline before expanding.

## Economics

For volume V multiply by measured outbound messages and tokens per NDR at contracted prices. Add staffing, hosting and exception handling. Divide total spend by completed cases, verified bookings or incremental delivered shipments, explicitly naming the denominator. With B bookings and assumed incremental delivery fraction f, projected freight avoided is ₹150 × B × f to ₹200 × B × f. For example 100 bookings at an illustrative 40% incremental conversion gives ₹6,000–8,000 before costs. Realized attribution requires downstream outcomes and a control. Escalate cost above ₹10 per incremental rescue to finance.

The modular service keeps authorization, jobs and evidence in one transactional database. Model errors cannot grant tool access. Outbound voice calls, custom courier routing and automated replacement of an existing run were excluded to protect the core flow.
