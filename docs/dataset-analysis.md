# Private v1.1 census

Archive inventory in bytes from central directory

* README.md 747
* client_brief.md 1542
* kickoff_transcript.md 2335
* ndr_events.jsonl 932981
* sample_conversations.jsonl 95425

Parsed every line as JSON. One top-level key set per file. Events have string ndr_id, awb, brand, reason_code, courier_remark (8 distinct), attempted_at (UTC timestamp), payment_mode (all COD), integer attempt_no (985 first, 1015 second), cod_amount (199–1649), customer with string name, phone and preferred_language (675 hi, 452 en, 260 ta, 613 null), address with string line1, city and pincode, items array of sku/name strings and integer qty. Zero duplicate AWBs or NDR IDs, 1998 distinct address objects. All phones ten digits and original PINs six digits with nonzero first digit. Shape does not prove reachability.

|Reason|Events|Dialogs|Gold distribution|
|---|---:|---:|---|
|CUSTOMER_NOT_REACHABLE|757|101|50 reattempt, 18 redirect, 12 silent, 12 abuse closure, 9 opt-out|
|ADDRESS_ISSUE|462|70|55 update, 9 silent, 6 opt-out|
|FUTURE_DELIVERY_REQUESTED|270|47|47 reattempt|
|CUSTOMER_REFUSED|266|45|26 RTO, 11 no promise, 8 abuse closure|
|COD_NOT_READY|245|37|31 prepaid, 6 no promise|

Dialogs have unique string conversation_id, string reason_code, language (94 en, 88 hinglish, 69 hi, 49 ta), city (10), brand, customer_turns string array and gold object. No AWB or date anchor. 21 empty, 70 single, 198 two, 11 three turns. Only 130 distinct turn sequences. Gold action string alone for 57, with expected_behaviour string for 91, integer day_offset and slot string for 97 (47 tomorrow, 50 day after, 26 morning, 37 afternoon, 34 evening), string line1, landmark, pincode and nullable string must_reject_pincode for 55. All 11 three-turn cases correct a five-digit PIN, remaining 44 address labels have null rejection. All final PINs present before confirmation. Mixed Latin address lines with local proximity markers or labeled landmarks require preserving commas. House identifiers include hyphens.

Customers offer a slot, ask about online payment or request a link, confirm briefly, explicitly cancel, condition acceptance on concessions, complain, ask sports or shopping questions, or say STOP (14 literal, one extended). Abuse can include contextual stop wording. No gold multi-action sequence, separate ambiguous intent class, Roman Tamil label, Sunday rule or explicit standalone uncertain denial. Add adversarial cases separately. Repeated templates limit generalization.

Event / dialog counts by brand are The Souled Store 232/0, Bombay Shaving Co 215/0, boAt 201/67, Lenskart Lite 201/0, Sugar Cosmetics 200/0, Snitch 199/46, Wakefit 198/0, Bewakoof 196/69, Plum 194/56, Mamaearth 164/62. No distinct brand rules supplied.

Additional integrity checks found exactly one item per event, 2,000 unique phone strings, 2,000 distinct parseable timestamps, a numeric component in every original line1 and no missing top-level identity, brand, reason or courier text. Nested item and address key/type sets are uniform. Missing preferences split into 229 unreachable, 142 address, 93 future, 83 refusal and 66 COD. The pilot cannot exercise shared-phone suppression from these events alone.
