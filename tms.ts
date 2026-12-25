import { z } from "zod";
import { side as sql, env, hash } from "./db";
import { setTimeout as wait } from "node:timers/promises";
const str = z.string(),
  address = z.object({
    line1: str,
    city: str,
    pincode: str,
    landmark: str.nullish(),
  });
export const event = z.object({
  ndr_id: str,
  awb: str.regex(/^[\w-]+$/),
  brand: str,
  reason_code: str,
  attempted_at: z.iso.datetime(),
  customer: z.object({ phone: str, preferred_language: str.nullable() }),
  address,
  cod_amount: z.number(),
  payment_mode: str,
  status: str.optional(),
});
export type Ndr = z.infer<typeof event>;
const list = z.object({
  data: z.array(event),
  next_page: z.number().int().positive().nullable(),
});
const snapshot = z.object({
  awb: str,
  status: str,
  address,
  payment_mode: str,
  opted_out: z.boolean(),
  next_attempt: z.object({ date: str, slot: str }).nullable(),
  timeline: z
    .array(z.object({ event: str, at: str, detail: str.nullish() }))
    .optional(),
});
const pin = z.object({
  pincode: str,
  valid: z.boolean(),
  serviceable: z.boolean(),
});
export class Fault extends Error {}
export const category = (e: unknown) =>
  e instanceof Fault ? e.message : "transport";
async function permit(id: string) {
  const delay = await sql.begin(async (t) => {
    await t`select pg_advisory_xact_lock(hashtextextended(${id},0))`;
    await t`delete from permits where tenant=${id} and at<=clock_timestamp()-interval '60 seconds'`;
    const [r] =
      await t`select count(*) n,extract(epoch from min(at)+interval '60 seconds'-clock_timestamp())*1000 ms from permits where tenant=${id}`;
    if (+r.n >= 30) return +r.ms + 10;
    await t`insert into permits(tenant) values(${id})`;
    return 0;
  });
  if (delay) {
    await wait(delay);
    return permit(id);
  }
}
export class Tms {
  constructor(
    readonly key: string,
    readonly http: typeof fetch = fetch,
    readonly limit = permit,
  ) {}
  async request<T>(
    path: string,
    schema: z.ZodType<T>,
    body?: string,
    token?: string,
    before?: () => Promise<void>,
    failed?: (s: string) => Promise<void>,
  ): Promise<T> {
    for (let i = 0; ; i++) {
      await this.limit(hash(this.key));
      await before?.();
      let delay = 0;
      try {
        const r = await this.http(
          (env.TMS_BASE || "https://d2fx6o52qv8n2b.cloudfront.net") +
            "/v1/" +
            path,
          {
            signal: AbortSignal.timeout(6000),
            redirect: "error",
            method: body ? "POST" : "GET",
            headers: {
              Authorization: "Bearer " + this.key,
              "Content-Type": "application/json",
              ...(token ? { "Idempotency-Key": token } : {}),
            },
            body,
          },
        );
        if (!r.ok) {
          const h = r.headers.get("retry-after");
          if (h)
            delay = Number.isFinite(+h)
              ? +h * 1000
              : Date.parse(h) - Date.now() || 0;
          throw new Fault("http_" + r.status);
        }
        const result = schema.safeParse(await r.json());
        if (!result.success) throw new Fault("schema");
        return result.data;
      } catch (e) {
        const code = category(e);
        await failed?.(code);
        if (
          i >= 2 ||
          delay > 65000 ||
          !/^transport$|^http_(408|429|5\d\d)$/.test(code)
        )
          throw new Fault(code);
        await wait(Math.max(delay, 150 * 2 ** i + Math.random() * 100));
      }
    }
  }
  page(n: number) {
    return this.request("ndr?status=open&page=" + n + "&per_page=50", list);
  }
  async lookup(awb: string) {
    const a = await this.read(awb);
    const n = (
      await this.request("ndr?awb=" + encodeURIComponent(awb), list)
    ).data.find((x) => x.awb === awb);
    if (!n || a.awb !== awb) throw new Fault("missing");
    return {
      ...n,
      address: a.address,
      payment_mode: a.payment_mode,
      blocked: a.opted_out,
      closed: a.status !== "NDR" || n.status === "closed",
    };
  }
  read(awb: string) {
    return this.request("shipments/" + encodeURIComponent(awb), snapshot);
  }
  check(p: string) {
    return this.request("pincodes/" + p, pin).then(
      (x) => x.valid && x.serviceable && x.pincode === p,
    );
  }
  write(
    a: any,
    p: string,
    b: () => Promise<void>,
    f: (s: string) => Promise<void>,
  ) {
    return this.request(
      "shipments/" + encodeURIComponent(a.awb) + "/" + a.kind,
      snapshot,
      p,
      a.token,
      b,
      f,
    );
  }
}
export function verified(a: any, p: any, s: any) {
  if (s.awb !== a.awb) return false;
  switch (a.kind) {
    case "reattempt":
      return (
        s.status === "REATTEMPT_SCHEDULED" &&
        s.next_attempt?.date === p.date &&
        s.next_attempt.slot === p.slot
      );
    case "address":
      return Object.keys(p).every((k) => s.address[k] === p[k]);
    case "payment-mode":
      return s.payment_mode === "PREPAID_PENDING";
    case "opt-out":
      return s.opted_out === true;
    case "rto":
      return s.status === "RTO_CONFIRMED";
    default:
      return false;
  }
}
