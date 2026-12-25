import { env, sql, seal, open, hash } from "./db";
import { ingest } from "./engine";
import { Tms } from "./tms";
import { z } from "zod";

// The hosted demo keeps each role in a separate sandbox tenant across deploys and cold starts.
export async function demoKey(role: "ops" | "judge" = "ops") {
  const table = sql(role === "ops" ? "demo_setup" : "judge_setup");
  return sql.begin(async (t) => {
    await t`select pg_advisory_xact_lock(92132877)`;
    await t`create table if not exists ${table}(singleton boolean primary key check(singleton),secret text not null)`;
    const [row] = await t`select secret from ${table} where singleton`;
    if (row) return open(row.secret) as string;
    const response = await fetch(
      (env.TMS_BASE || "https://d2fx6o52qv8n2b.cloudfront.net") +
        "/v1/sandbox/tenants",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "RescueOps demo " + crypto.randomUUID().slice(0, 8),
        }),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw Error("Sandbox registration failed");
    const { api_key } = z
      .object({ api_key: z.string().min(1) })
      .parse(await response.json());
    await t`insert into ${table} values(true,${seal(api_key)})`;
    return api_key;
  });
}
export async function seedDemo(key: string) {
  if ((await sql`select 1 from cases where tenant=${hash(key)} limit 1`).length)
    return;
  const { data } = await new Tms(key).page(1);
  for (const event of data.slice(0, 6)) await ingest(key, event);
}

let reviewer: Promise<string> | undefined;
export function judgeKey() {
  return (reviewer ??= demoKey("judge")
    .then(async (key) => {
      await seedDemo(key);
      return key;
    })
    .catch((error) => {
      reviewer = undefined;
      throw error;
    }));
}

// Use an unclaimed open event so a new walkthrough never edits a previous case.
export async function nextExample(key: string) {
  const tid = hash(key);
  return sql.begin(async (t) => {
    await t`select pg_advisory_xact_lock(92132878)`;
    const seen = await t`select ndr from cases where tenant=${tid}`;
    if (seen.length >= 100) throw Error("Demo full");
    const used = new Set(seen.map((row) => row.ndr));
    const tms = new Tms(key);
    let page: number | null = 1;
    for (let i = 0; page && i < 3; i++) {
      const batch = await tms.page(page);
      const unused = batch.data.filter((item) => !used.has(item.ndr_id));
      const example =
        unused.find(
          (item) =>
            item.customer.preferred_language === "en" &&
            item.reason_code === "CUSTOMER_NOT_REACHABLE",
        ) ??
        unused.find((item) => item.customer.preferred_language === "en") ??
        unused[0];
      if (example) return ingest(key, example);
      page = batch.next_page;
    }
    throw Error("No fresh examples");
  });
}
