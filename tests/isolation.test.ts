import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import { env, sql, side, migrate } from "../db";
import { Fake } from "./fake";

test("separate HTTP tenant, brand veto, disabled evaluator and authenticated operations", async () => {
  const a = new Fake(),
    b = new Fake();
  const password = randomUUID();
  const port = String(32000 + Math.floor(Math.random() * 10000));
  const url = "http://127.0.0.1:" + port;
  await migrate();
  const mine = await a.begin("en", "COD_NOT_READY"),
    other = await b.begin();
  const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    env: {
      ...env,
      PORT: port,
      HOST: "127.0.0.1",
      EVAL_ENABLED: "false",
      RUN_JOBS: "false",
      TMS_KEY: a.key,
      OPS_PASSWORD: password,
      MODEL_URL: "",
      BRANDS: JSON.stringify({ Test: { actions: ["rto"] } }),
    },
    stdio: "ignore",
  });
  try {
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(url + "/health")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await pause(100);
    }
    const headers = {
      "Content-Type": "application/json",
      Authorization:
        "Basic " + Buffer.from("ops:" + password).toString("base64"),
    };
    const post = (path: string, body: any) =>
      fetch(url + path, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    const chat = await (await fetch(url + "/api/chat/" + mine)).json();
    assert.deepEqual(chat.dates, []);
    assert.equal(chat.lang, "en");
    assert.equal((await post("/api/eval/conversations", {})).status, 404);
    assert.equal((await fetch(url + "/api/ops/inbox")).status, 401);
    assert.equal(
      (await fetch(url + "/api/ops/case/" + other, { headers })).status,
      404,
    );
    assert.equal(
      (await post("/api/ops/case/" + other, { op: "take" })).status,
      404,
    );
    assert.equal(
      (await fetch(url + "/api/ops/case/" + mine, { headers })).status,
      200,
    );
    assert.equal(
      (await post("/api/chat/" + mine, { text: "switch to prepaid" })).status,
      200,
    );
    assert.equal(
      (await sql`select * from actions where cid=${mine}`).length,
      0,
    );
    assert.equal(
      (await sql`select status from cases where id=${mine}`)[0].status,
      "review",
    );
  } finally {
    child.kill();
    await Promise.all([sql.end(), side.end()]);
  }
});
