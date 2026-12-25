import { env } from "../db";
import assert from "node:assert/strict";
const base = env.APP_URL || "http://127.0.0.1:3100";
const headers = {
  Authorization:
    "Basic " + Buffer.from("ops:" + env.OPS_PASSWORD).toString("base64"),
  "Content-Type": "application/json",
};
const get = async (path: string, auth = true) =>
  fetch(base + path, { headers: auth ? headers : {} });
assert.equal((await get("/health", false)).status, 200);
assert.equal((await get("/api/ops/inbox", false)).status, 401);
assert.equal((await get("/", false)).status, 401);
const data: any = await (await get("/api/ops/inbox")).json();
assert.ok(Array.isArray(data.rows));
if (process.argv.includes("--disabled")) {
  assert.equal(
    (
      await fetch(base + "/api/eval/conversations", {
        method: "POST",
        headers,
        body: "{}",
      })
    ).status,
    404,
  );
}
console.log("HTTP checks passed, inbox rows", data.rows.length);
