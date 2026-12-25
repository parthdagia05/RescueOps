import { loadEnvFile } from "node:process";
import { existsSync, readFileSync } from "node:fs";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { pgTable, text, uuid, timestamp, bigserial } from "drizzle-orm/pg-core";
if (existsSync(".env")) loadEnvFile();
export const env = process.env;
// Render generates 256-bit secrets in base64. Preserve existing hex keys.
if (!env.DATA_KEY && env.DATA_KEY_BASE64) {
  const raw = Buffer.from(env.DATA_KEY_BASE64, "base64");
  if (raw.length !== 32 || raw.toString("base64") !== env.DATA_KEY_BASE64)
    throw Error("Invalid DATA_KEY_BASE64");
  env.DATA_KEY = raw.toString("hex");
}
if (!/^[a-f0-9]{64}$/i.test(env.DATA_KEY || "")) throw Error("Set DATA_KEY");
const key = Buffer.from(env.DATA_KEY!, "hex");
export const hash = (s: string) =>
  createHmac("sha256", key).update(s).digest("hex");
export function seal(o: any) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([
    iv,
    c.update(JSON.stringify(o)),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
export function open(s: string) {
  const b = Buffer.from(s, "base64"),
    d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  return JSON.parse(
    Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString(),
  );
}
const options = { max: 12, onnotice: () => {}, idle_timeout: 10 };
const pool = () =>
  env.PG_SOCKET
    ? postgres({
        ...options,
        host: env.PG_SOCKET,
        port: +env.PGPORT!,
        database: "postgres",
      })
    : postgres(env.DATABASE_URL!, options);
export const sql = pool(),
  side = pool();
export type Tx = postgres.TransactionSql;
export const db = drizzle(sql);
export const history = pgTable("history", {
  seq: bigserial({ mode: "number" }),
  cid: uuid(),
  at: timestamp({ withTimezone: true }),
  actor: text(),
  event: text(),
  body: text(),
});
export const migrate = () => sql.unsafe(readFileSync("migration.sql", "utf8"));
export const log = (
  t: Tx,
  cid: string,
  actor: string,
  event: string,
  body?: string,
) =>
  t`insert into history(cid,actor,event,body) values(${cid},${actor},${event},${body ? seal(body) : null})`;
export async function tenant(secret: string) {
  const id = hash(secret);
  await sql`insert into tenants(id,secret) values(${id},${seal(secret)}) on conflict do nothing`;
  return id;
}
