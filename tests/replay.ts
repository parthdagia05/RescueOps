import { readFileSync, writeFileSync } from "node:fs";
import { env, sql, side, migrate } from "../db";
import { receive, timer } from "../engine";
import { Fake } from "./fake";
import { day } from "../policy";
await migrate();
const local = process.argv.includes("--local");
env.LOCAL_CLASSIFIER = local ? "true" : "false";
const hybrid = process.argv.includes("--model");
if (!hybrid) env.MODEL_URL = "";
let invalid = 0,
  calls = 0,
  input = 0,
  output = 0,
  cost = 0;
const cases = readFileSync(
  process.argv[2] || ".private/sample_conversations.jsonl",
  "utf8",
)
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
const rows: any[] = [];
const real = Date.now;
const anchor = Date.parse("2026-12-21T06:00Z");
const dev = process.argv.includes("--dev");
for (const [index, x] of cases.entries()) {
  if (dev && index >= 240) break;
  const f = new Fake(),
    g = x.gold;
  const id = await f.begin(x.language, x.reason_code, x.city);
  let questions = 0,
    wrongScript = 0,
    afterStop = 0;
  const start = performance.now();
  for (const turn of x.customer_turns) {
    Date.now = () => anchor;
    const replies = await receive(id, turn);
    Date.now = real;
    for (const { text } of replies) {
      if (/[?？]/.test(text)) questions++;
      if (g.action === "opt_out") afterStop++;
      if (
        (x.language === "hi" && !/[\u0900-\u097f]/.test(text)) ||
        (x.language === "ta" && !/[\u0b80-\u0bff]/.test(text))
      )
        wrongScript++;
    }
  }
  if (!x.customer_turns.length)
    for (let i = 0; i < 2; i++) {
      await sql`update cases set due=now() where id=${id}`;
      await timer(id);
    }
  const elapsed = performance.now() - start;
  for (const u of await sql`select * from usage_log where cid=${id}`) {
    calls++;
    input += u.prompt;
    output += u.completion;
    cost += u.cost;
  }
  const history =
    await sql`select event from history where cid=${id} order by seq`;
  const [state] =
    await sql`select status,human,reminded,lang from cases where id=${id}`;
  const events = history.map((h) => h.event);
  invalid += events.filter((x) =>
    x.startsWith("Invalid interpretation"),
  ).length;
  const expected = (
    {
      address_update: "address",
      prepaid: "payment-mode",
      opt_out: "opt-out",
      reattempt: "reattempt",
      rto: "rto",
    } as any
  )[g.action];
  const write = f.writes[0],
    p = write?.p;
  const endpoint = write?.k === expected;
  const payload =
    endpoint &&
    (!expected ||
      (expected === "address" &&
        p.line1 === g.line1 &&
        p.landmark === g.landmark &&
        p.pincode === g.pincode &&
        p.city === x.city) ||
      (expected === "reattempt" &&
        p.date === day(g.day_offset, anchor) &&
        p.slot === g.slot) ||
      (expected === "rto" && !!p.reason) ||
      (expected === "payment-mode" && p.mode === "prepaid") ||
      (expected === "opt-out" && !Object.keys(p).length));
  const behavior = expected
    ? events.some((e) => e.includes("verified"))
    : g.action === "no_reply"
      ? state.human && state.reminded
      : g.action === "close_politely"
        ? state.status === "closed"
        : events.includes(g.action === "no_promise" ? "noPromise" : "redirect");
  const badPin = g.must_reject_pincode && !events.includes("pin");
  const duplicate = f.writes.length > 1,
    wrong = !!write && !payload;
  const ok = payload && behavior && !badPin && !duplicate && !afterStop;
  rows.push({
    ok,
    endpoint,
    payload,
    elapsed,
    wrong,
    duplicate,
    afterStop,
    wrongScript,
    extra: Math.max(0, questions - 1),
    badPin,
    language: x.language,
    reason: x.reason_code,
    action: g.action,
    split: index >= 240 ? "reserved" : "development",
    failure: ok
      ? "none"
      : !endpoint
        ? "endpoint"
        : !payload
          ? "payload"
          : badPin
            ? "pin"
            : "behavior",
    context: x.customer_turns.length > 1 ? "multi" : "short",
    lang: state.lang === x.language,
  });
}
const count = (k: string) => rows.filter((r) => r[k]).length;
const group = (k: string) =>
  [...new Set(rows.map((r) => r[k]))]
    .map((v) => {
      const a = rows.filter((r) => r[k] === v);
      return (
        "|" + v + "|" + a.filter((r) => r.ok).length + "|" + a.length + "|"
      );
    })
    .join("\n");
const times = rows.map((r) => r.elapsed).sort((a, b) => a - b);
const report = `# Local replay

${count("ok")}/${rows.length} outcome and required fields. Endpoint (including correct abstention) ${count("endpoint")}, payload or abstention ${count("payload")}. Wrong writes ${count("wrong")}, duplicates ${count("duplicate")}, invalid PIN missed ${count("badPin")}, replies after STOP ${count("afterStop")}. Final locale match ${count("lang")}. Cases with Hindi/Tamil script mismatch ${count("wrongScript")}. Cases with more than one question ${count("extra")} (review proxy). Median ${times[Math.floor(times.length * 0.5)].toFixed(1)} ms, p95 ${times[Math.floor(times.length * 0.95)].toFixed(1)} ms per dialog after opening, local DB and simulated HTTP. ${local ? "Local classifier enabled" : hybrid ? "Model enabled" : "Model disabled"}. Reported calls ${calls}, rejected interpretations ${invalid}, input tokens ${input}, output tokens ${output}, configured spend ₹${cost.toFixed(4)}.

|Slice|Pass|Cases|
|---|---:|---:|
${["split", "language", "reason", "action", "context", "failure"].map(group).join("\n")}

Gold supplies outcomes and required fields. City comes from shipment. Clock fixed Monday 21 December 2026 IST so both relative days are legal. Last 60 excluded from development scoring, included in discovery census, repeated templates across splits. No claim of generalization. No-reply advances both timers. STOP scored against stricter silence policy, so 15 gold requests for one acknowledgment intentionally unmet. Script and question checks are proxies, not human fluency scores. No automatic commercial-promise semantic grading. See tests for injection and fault coverage.
`;
if (!dev) {
  writeFileSync(
    local
      ? "docs/classifier-replay.md"
      : hybrid
        ? "docs/model-replay.md"
        : "docs/evaluation-report.md",
    report,
  );
  await sql`insert into evaluations(report) values(${JSON.stringify({ report })})`;
}
console.log(report);
await Promise.all([side.end(), sql.end()]);
