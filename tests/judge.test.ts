import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { env, sql, side } from "../db";
import { Fake } from "./fake";

test("judge has a separate desk with fresh cases, automatic admin intake and local intent evidence", async (t) => {
  if (env.PG_SOCKET || !env.DATABASE_URL)
    return t.skip("Requires an isolated DATABASE_URL");
  const admin = randomUUID(),
    review = randomUUID(),
    service = randomUUID();
  const f = new Fake();
  const fake = createServer((req, res) => {
    if (req.url === "/v1/sandbox/tenants") {
      res.end(JSON.stringify({ api_key: randomUUID() }));
      return;
    }
    const key = req.headers.authorization;
    if (!req.url?.startsWith("/v1/ndr?") || !key) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        data: Array.from({ length: 10 }, (_, i) => ({
          ...f.ndr(),
          ndr_id: "N" + i,
          awb: "TEST" + i,
        })),
        next_page: null,
      }),
    );
  });
  fake.listen(0, "127.0.0.1");
  await once(fake, "listening");
  const address = fake.address();
  assert.ok(address && typeof address !== "string");
  // Never reuse an existing demo table or tenant from the caller's database.
  const schema = "demo_" + randomUUID().replaceAll("-", "");
  await sql`create schema ${sql(schema)}`;
  const port = String(43000 + Math.floor(Math.random() * 6000));
  const url = "http://127.0.0.1:" + port;
  const isolated = new URL(env.DATABASE_URL!);
  isolated.searchParams.set("search_path", schema);
  const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    env: {
      ...env,
      PG_SOCKET: "",
      DATABASE_URL: isolated.toString(),
      PORT: port,
      HOST: "127.0.0.1",
      TMS_BASE: "http://127.0.0.1:" + address.port,
      SANDBOX_DEMO: "true",
      EVAL_ENABLED: "true",
      RUN_JOBS: "true",
      POLL_ENABLED: "true",
      LOCAL_CLASSIFIER: "true",
      TMS_KEY: "",
      OPS_PASSWORD: admin,
      RENDER_SERVICE_ID: service,
      JUDGE_VERIFIER: createHash("sha256")
        .update(service + ":" + review)
        .digest("hex"),
      MODEL_URL: "",
    },
    stdio: "inherit",
  });
  t.after(async () => {
    child.kill();
    fake.close();
    await sql`drop schema ${sql(schema)} cascade`;
    await Promise.all([sql.end(), side.end()]);
  });
  const call = (path: string, role: string, pass: string, body?: object) =>
    fetch(url + path, {
      headers: {
        Authorization:
          "Basic " + Buffer.from(role + ":" + pass).toString("base64"),
        "Content-Type": "application/json",
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
  const judge = (path: string, body?: object) =>
    call(path, "judge", review, body);
  const ops = (path: string) => call(path, "ops", admin);
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(url + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await pause(100);
  }
  assert.equal((await call("/", "ops", review)).status, 401);
  assert.equal((await judge("/")).status, 200);
  const inbox = "/api/ops/inbox";
  const { rows, reviewer } = await (await judge(inbox)).json();
  assert.equal(reviewer, true);
  assert.equal(rows.length, 6);
  let adminRows = [];
  for (let i = 0; i < 30; i++) {
    adminRows = (await (await ops(inbox)).json()).rows;
    if (adminRows.length === 10) break;
    await pause(100);
  }
  assert.equal(adminRows.length, 10);
  const detail = "/api/ops/case/";
  assert.equal((await judge(detail + adminRows[0].id)).status, 404);
  assert.equal(
    (await judge(detail + adminRows[0].id, { op: "take" })).status,
    404,
  );
  assert.equal((await ops(detail + rows[0].id)).status, 404);
  assert.equal((await judge("/api/ops/import", { awb: "TEST1" })).status, 404);
  const { conversation_id: id } = await (
    await judge("/api/ops/example", {})
  ).json();
  assert.ok(id && !rows.some((r: any) => r.id === id));
  const result = await judge("/api/chat/" + id, { text: "I have moved" });
  assert.equal(result.status, 200);
  const state = await (await judge(detail + id)).json();
  assert.ok(
    state.history.some((x: any) => x.event === "Local classifier · address"),
  );
  assert.deepEqual(state.actions, []);
  assert.equal((await judge("/api/eval/conversations", {})).status, 400);
});
