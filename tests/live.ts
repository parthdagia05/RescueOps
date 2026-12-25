import { env } from "../db";
import { day, valid } from "../policy";
import { Tms } from "../tms";
import assert from "node:assert/strict";
const base = env.APP_URL || "http://127.0.0.1:3100";
async function freshKey() {
  const r = await fetch(
    (env.TMS_BASE || "https://d2fx6o52qv8n2b.cloudfront.net") +
      "/v1/sandbox/tenants",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Rescue QA " + crypto.randomUUID().slice(0, 8),
      }),
    },
  );
  assert.ok(r.ok);
  const data = (await r.json()) as { api_key: string };
  assert.ok(data.api_key);
  return data.api_key;
}
const key = env.LIVE_USE_DESK === "true" ? env.TMS_KEY! : await freshKey();
const tms = new Tms(key);
async function post(path: string, body: any) {
  const r = await fetch(base + "/api/eval/conversations" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
  });
  assert.equal(r.status, 200);
  return (await r.json()) as any;
}
const date = [day(1), day(2)].find((x) => valid(x))!;
const suite = [
  [
    "CUSTOMER_NOT_REACHABLE",
    "hinglish",
    ["Delivery " + date + " shaam"],
    "REATTEMPT_SCHEDULED",
  ],
  [
    "ADDRESS_ISSUE",
    "ta",
    [
      "முகவரி தவறு. House 17, Test Street, Park அருகில், பின்கோடு 400013",
      "ஆம், சரி",
    ],
    "ADDRESS_UPDATED",
  ],
  ["CUSTOMER_REFUSED", "en", ["Please cancel it"], "RTO_CONFIRMED"],
  ["COD_NOT_READY", "en", ["Can I pay online?", "Yes"], "PAYMENT_LINK_SENT"],
  ["CUSTOMER_NOT_REACHABLE", "en", ["STOP"], "CUSTOMER_OPTED_OUT"],
] as const;
for (const [reason_code, language, turns, outcome] of suite.slice(
  0,
  Number(env.CASE_LIMIT || 5),
)) {
  const r = await fetch(
    (env.TMS_BASE || "https://d2fx6o52qv8n2b.cloudfront.net") +
      "/v1/sandbox/ndr",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reason_code,
        language,
        customer_name: "Synthetic QA",
      }),
    },
  );
  assert.equal(r.status, 201);
  const { awb } = (await r.json()) as any;
  const x = await post("", { awb, tms_api_key: key });
  assert.ok(x.conversation_id && x.messages[0]?.text);
  for (const text of turns) {
    const { messages } = await post("/" + x.conversation_id + "/messages", {
      text,
    });
    assert.equal(messages.length, text === "STOP" ? 0 : 1);
  }
  const s = await tms.read(awb);
  assert.equal(s.timeline?.filter((x) => x.event === outcome).length, 1);
  if (outcome === "REATTEMPT_SCHEDULED")
    assert.deepEqual(s.next_attempt, { date, slot: "evening" });
  if (outcome === "ADDRESS_UPDATED") assert.equal(s.address.landmark, "Park");
  console.log("Verified", outcome);
}
process.exit(0);
