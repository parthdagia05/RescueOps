import { env, sql, seal, open, hash } from "./db";
import { ingest } from "./engine";
import { Tms } from "./tms";
import { z } from "zod";

// The hosted demo owns a single sandbox tenant across deploys and cold starts.
export async function demoKey() {
  return sql.begin(async (t) => {
    await t`select pg_advisory_xact_lock(92132877)`;
    await t`create table if not exists demo_setup(singleton boolean primary key check(singleton),secret text not null)`;
    const [row] = await t`select secret from demo_setup where singleton`;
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
    await t`insert into demo_setup values(true,${seal(api_key)})`;
    return api_key;
  });
}
export async function seedDemo(key: string) {
  if ((await sql`select 1 from cases where tenant=${hash(key)} limit 1`).length)
    return;
  const { data } = await new Tms(key).page(1);
  for (const event of data.slice(0, 6)) await ingest(key, event);
}
