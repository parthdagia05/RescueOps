import { randomUUID } from "node:crypto";
import { client, ingest } from "../engine";
import { Tms } from "../tms";
export class Fake {
  key = randomUUID();
  writes: any[] = [];
  sent: any[] = [];
  cache = new Map<string, any>();
  faults: string[] = [];
  state: any;
  constructor() {
    this.state = {
      awb: "QA" + randomUUID(),
      status: "NDR",
      payment_mode: "COD",
      next_attempt: null,
      opted_out: false,
      address: { line1: "1 Test Lane", city: "Test", pincode: "400013" },
    };
  }
  ndr(lang = "en", reason = "CUSTOMER_NOT_REACHABLE", city = "Test") {
    return {
      awb: this.state.awb,
      ndr_id: "N" + this.state.awb,
      brand: "Test",
      customer: { phone: this.state.awb, preferred_language: lang },
      reason_code: reason,
      attempted_at: new Date().toISOString(),
      payment_mode: "COD",
      cod_amount: 123,
      address: { ...this.state.address, city },
    };
  }
  async begin(lang?: string, reason?: string, city?: string) {
    client.create = (key) => {
      if (key !== this.key) throw Error("wrong tenant");
      return this.api();
    };
    return (await ingest(this.key, this.ndr(lang, reason, city)))
      .conversation_id;
  }
  api() {
    return new Tms(
      this.key,
      async (url, opts) => {
        const k = String(url).split("/").at(-1)!;
        if (String(url).includes("pincodes/"))
          return Response.json({
            pincode: k,
            valid: k.length === 6,
            serviceable: k !== "999999",
          });
        if (!opts?.body) return Response.json(this.state);
        const token = new Headers(opts.headers).get("Idempotency-Key")!;
        const p = JSON.parse(String(opts.body));
        this.sent.push({ k, p, token });
        const fault = this.faults.shift();
        if (fault === "timeout") throw Error();
        if (fault && fault !== "lost")
          return new Response("", {
            status: +fault,
            headers: { "Retry-After": "0" },
          });
        if (!this.cache.has(token)) {
          this.writes.push({ k, p });
          Object.assign(
            this.state,
            k === "reattempt"
              ? { next_attempt: p, status: "REATTEMPT_SCHEDULED" }
              : k === "payment-mode"
                ? { payment_mode: "PREPAID_PENDING" }
                : k === "address"
                  ? { address: p }
                  : k === "opt-out"
                    ? { opted_out: true }
                    : { status: "RTO_CONFIRMED" },
          );
          this.cache.set(token, structuredClone(this.state));
        }
        if (fault === "lost") throw Error();
        return Response.json(this.cache.get(token));
      },
      async () => {},
    );
  }
}
