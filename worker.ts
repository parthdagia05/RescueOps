import { env, sql, tenant } from "./db";
import { dispatch, ingest, timer } from "./engine";
import { Tms, category } from "./tms";
import { setTimeout as pause } from "node:timers/promises";
async function jobs() {
  for (;;) {
    try {
      for (const a of await sql`select distinct cid from actions where status in ('queued','sending') and updated<now()-interval '12 seconds' limit 25`)
        await dispatch(a.cid);
      for (const c of await sql`select id from cases where due<=now() order by due limit 100`)
        await timer(c.id);
    } catch (e) {
      console.warn("jobs", category(e));
    }
    await pause(3000);
  }
}
async function poll(key: string) {
  const id = await tenant(key),
    api = new Tms(key);
  for (;;) {
    try {
      const [c] = await sql`select cursor_page from tenants where id=${id}`;
      const page = await api.page(c.cursor_page);
      // Skip previously imported events in one query per page. Ingest still
      // enforces uniqueness if another worker races this read.
      const existing =
        await sql`select ndr from cases where tenant=${id} and ndr=any(${page.data.map((n) => n.ndr_id)}::text[])`;
      const seen = new Set(existing.map((row) => row.ndr));
      for (const n of page.data) if (!seen.has(n.ndr_id)) await ingest(key, n);
      await sql`update tenants set cursor_page=${page.next_page || 1} where id=${id}`;
      await pause(page.next_page ? 3000 : 60000);
    } catch (e) {
      console.warn("poll", category(e));
      await pause(15000);
    }
  }
}
void jobs();
if (env.POLL_ENABLED === "true" && env.TMS_KEY) void poll(env.TMS_KEY);
