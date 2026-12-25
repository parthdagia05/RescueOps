# Local replay

300/300 outcome and required fields. Endpoint (including correct abstention) 300, payload or abstention 300. Wrong writes 0, duplicates 0, invalid PIN missed 0, replies after STOP 0. Final locale match 300. Cases with Hindi/Tamil script mismatch 0. Cases with more than one question 0 (review proxy). Median 573.5 ms, p95 710.1 ms per dialog after opening, local DB and simulated HTTP. Model enabled. Reported calls 208, rejected interpretations 0, input tokens 18791, output tokens 17346, configured spend ₹0.0000.

|Slice|Pass|Cases|
|---|---:|---:|
|development|240|240|
|reserved|60|60|
|en|94|94|
|hinglish|88|88|
|hi|69|69|
|ta|49|49|
|ADDRESS_ISSUE|70|70|
|CUSTOMER_NOT_REACHABLE|101|101|
|CUSTOMER_REFUSED|45|45|
|FUTURE_DELIVERY_REQUESTED|47|47|
|COD_NOT_READY|37|37|
|address_update|55|55|
|reattempt|97|97|
|no_reply|21|21|
|rto|26|26|
|opt_out|15|15|
|close_politely|20|20|
|prepaid|31|31|
|redirect|18|18|
|no_promise|17|17|
|multi|209|209|
|short|91|91|
|none|300|300|

Gold supplies outcomes and required fields. City comes from shipment. Clock fixed Monday 21 December 2026 IST so both relative days are legal. Last 60 excluded from development scoring, included in discovery census, repeated templates across splits. No claim of generalization. No-reply advances both timers. STOP scored against stricter silence policy, so 15 gold requests for one acknowledgment intentionally unmet. Script and question checks are proxies, not human fluency scores. No automatic commercial-promise semantic grading. See tests for injection and fault coverage.
