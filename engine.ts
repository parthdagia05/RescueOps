import { env, hash, log, open, seal, side, sql, tenant, type Tx } from "./db";
import { category, Fault, Tms, verified, type Ndr } from "./tms";
import { day, decide, language, stop, valid, type Memory } from "./policy";
import { say } from "./copy";
import { infer } from "./model";
const config = JSON.parse(env.BRANDS || "{}");
const rules = (brand: string) => ({
  name: brand,
  tone: "neutral",
  languages: ["en", "hi", "hinglish", "ta"],
  actions: ["reattempt", "rto", "payment-mode", "address"],
  reminder: 60,
  escalate: 30,
  ...config[brand],
});
export function deliveryDates(
  brand: string,
  status: string,
  human: boolean,
  now = Date.now(),
) {
  if (
    human ||
    !["waiting", "clarifying", "confirming"].includes(status) ||
    !rules(brand).actions.includes("reattempt")
  )
    return [];
  return [0, 1, 2, 3].map((n) => day(n, now)).filter((d) => valid(d, now));
}
export const client = { create: (key: string) => new Tms(key) };
export const messages = (text?: string) => (text ? [{ text }] : []);
async function lock(t: Tx, id: string) {
  const [c] =
    await t`select c.*,s.secret from cases c join tenants s on s.id=c.tenant where c.id=${id} for no key update of c`;
  if (!c) throw new Fault("missing");
  await t`select pg_advisory_xact_lock(hashtextextended(${c.contact},1))`;
  return c;
}
async function suppressed(t: Tx, c: any) {
  return (
    c.stopped ||
    !!(
      await t`select 1 from suppression where tenant=${c.tenant} and contact=${c.contact}`
    ).length
  );
}
export async function ingest(
  secret: string,
  n: Ndr & { blocked?: boolean; closed?: boolean },
) {
  const tid = await tenant(secret),
    contact = hash(tid + n.customer.phone),
    r = rules(n.brand);
  return sql.begin(async (t) => {
    await t`select pg_advisory_xact_lock(hashtextextended(${contact},1))`;
    if (n.blocked)
      await t`insert into suppression values(${tid},${contact}) on conflict do nothing`;
    const stopped = await suppressed(t, { tenant: tid, contact });
    const l = r.languages.includes(n.customer.preferred_language)
      ? n.customer.preferred_language
      : r.languages[0];
    const status = stopped ? "opted out" : n.closed ? "closed" : "waiting";
    const data = seal({
      city: n.address.city,
      amount: n.cod_amount,
      mode: n.payment_mode,
    });
    const [row] =
      await t`insert into cases(tenant,awb,ndr,brand,reason,lang,contact,data,attempted,status,stopped,due) values(${tid},${n.awb},${n.ndr_id},${n.brand},${n.reason_code},${l},${contact},${data},${n.attempted_at},${status},${stopped},${status === "waiting" ? new Date(Date.now() + 60000 * r.reminder).toISOString() : null}) on conflict do nothing returning id`;
    const c =
      row ||
      (
        await t`select id from cases where tenant=${tid} and ndr=${n.ndr_id} and awb=${n.awb}`
      )[0];
    if (!c) throw new Fault("missing");
    if (row) {
      await log(t, c.id, "TMS", "NDR received · " + n.reason_code);
      await log(t, c.id, "system", "Conversation started");
      if (status === "waiting")
        await log(
          t,
          c.id,
          "AI",
          "message",
          (r.tone === "warm" ? "👋 " : "") +
            r.name +
            " · " +
            say(l, n.reason_code),
        );
    }
    const [first] =
      await t`select body from history where cid=${c.id} and event='message' and actor='AI' order by seq limit 1`;
    return {
      conversation_id: c.id,
      messages: messages(!stopped && first ? open(first.body) : undefined),
    };
  });
}
export async function start(key: string, awb: string) {
  return ingest(key, await client.create(key).lookup(awb));
}
async function attempt(a: any) {
  const [row] =
    await side`update actions set attempts=attempts+1,updated=clock_timestamp(),status='sending' where id=${a.id} and attempts<4 returning attempts`;
  if (!row) throw new Fault("budget");
  await side`insert into history(cid,actor,event) values(${a.cid},'system',${a.kind + " · dispatch " + row.attempts})`;
}
async function failure(a: any, code: string) {
  await side`update actions set error=${code},updated=clock_timestamp() where id=${a.id}`;
  await side`insert into history(cid,actor,event) values(${a.cid},'TMS',${code + " · " + a.kind})`;
}
export async function dispatch(id: string, manual = false, expected?: string) {
  return sql.begin(async (t) => {
    const c = await lock(t, id);
    const [a] =
      await t`select * from actions where cid=${id} and status in ('queued','sending','manual') order by (kind='opt-out') desc,created limit 1`;
    if (!a || (a.status === "manual" && !manual)) return [];
    if (manual && (!c.human || a.status !== "manual" || a.id !== expected))
      throw new Fault("stale");
    const p = open(a.payload),
      api = client.create(open(c.secret)),
      opt = a.kind === "opt-out",
      silent = await suppressed(t, c);
    const prohibited =
      !opt &&
      (silent ||
        !rules(c.brand).actions.includes(a.kind) ||
        (a.kind === "reattempt" && !valid(p.date)));
    if (!a.attempts && (prohibited || (!opt && c.human && !manual))) {
      await t`update actions set status=${prohibited ? "cancelled" : "manual"} where id=${a.id}`;
      if (prohibited && !silent)
        await t`update cases set status='review' where id=${id}`;
      await log(
        t,
        id,
        "system",
        prohibited ? "Dispatch blocked" : "Held for operator",
      );
      return [];
    }
    let result,
      via = "acknowledged",
      error = "";
    async function read() {
      const x = await api.read(a.awb);
      if (verified(a, p, x)) {
        via = "reconciled by GET";
        return x;
      }
    }
    try {
      if (a.attempts) result = await read();
      if (!result && !prohibited && (!c.human || manual || opt)) {
        if (a.kind === "address" && !(await api.check(p.pincode)))
          throw new Fault("unserviceable");
        const x = await api.write(
          a,
          JSON.stringify(p),
          () => attempt(a),
          (code) => failure(a, code),
        );
        if (!verified(a, p, x)) throw new Fault("mismatch");
        result = x;
      }
    } catch (e) {
      error = category(e);
    }
    const [latest] =
      await t`select attempts,error from actions where id=${a.id}`;
    if (!result && latest.attempts)
      try {
        result = await read();
      } catch {
        error ||= "unavailable";
      }
    const status = result
      ? "verified"
      : !latest.attempts ||
          (latest.attempts === 1 && /^http_4(?!08|29)/.test(error))
        ? "failed"
        : "uncertain";
    const evidence = result
      ? [
          via,
          result.status,
          result.payment_mode,
          result.opted_out ? "opted out" : "",
          result.timeline?.at(-1)?.event,
        ]
          .filter(Boolean)
          .join(" · ")
      : "Review required";
    await t`update actions set status=${status},error=${error || latest.error},evidence=${evidence},updated=clock_timestamp() where id=${a.id}`;
    await log(t, id, "TMS", a.kind + " · " + status + " · " + evidence);
    if (!silent || opt)
      await t`update cases set status=${opt ? "opted out" : result ? "resolved" : "review"},finished=${result ? new Date().toISOString() : null},due=null where id=${id}`;
    if (silent || opt || c.human) return [];
    const reply = result
      ? say(c.lang, a.kind) +
        (p.date ? " · " + p.date + " " + say(c.lang, p.slot) : "")
      : say(c.lang, "pending");
    await log(t, id, "AI", "message", reply);
    return messages(reply);
  });
}
export async function receive(id: string, raw: string) {
  const out = await sql.begin(async (t) => {
    const c = await lock(t, id),
      opt = stop(raw);
    if (await suppressed(t, c)) return [];
    if (
      !opt &&
      ["resolved", "closed", "executing", "review"].includes(c.status) &&
      !c.human
    ) {
      await log(t, id, "customer", "message", raw);
      await log(t, id, "system", "Follow-up held · no duplicate dispatch");
      if (
        !/^(yes|ok|thanks|thank you|हाँ|haan|ஆம்|சரி|correct)\b/i.test(raw) &&
        c.status !== "executing"
      )
        await t`update cases set human=true where id=${id}`;
      return [];
    }
    await log(t, id, "customer", "message", raw);
    await t`update cases set due=null where id=${id}`;
    if (opt) {
      await t`insert into suppression values(${c.tenant},${c.contact}) on conflict do nothing`;
      await t`update cases set stopped=true,status='opted out' where id=${id}`;
      await t`update actions set status='cancelled' where cid=${id} and status in ('queued','manual')`;
      await log(t, id, "customer", "Opt-out · outreach suppressed");
    }
    const m: Memory = open(c.data),
      r = rules(c.brand),
      l = language(raw, c.lang);
    const lang = r.languages.includes(l) ? l : r.languages[0];
    const api = client.create(open(c.secret));
    if (
      c.reason === "ADDRESS_ISSUE" &&
      !m.addr &&
      /\d/.test(raw) &&
      !/[0-9]{4}-\d\d-\d\d/.test(raw)
    )
      m.addr = { city: m.city };
    const model =
      c.human || opt || m.addr || m.proposal || /\d/.test(raw)
        ? undefined
        : await infer(raw);
    if (model) {
      const { input, tokens, hint } = model;
      await t`insert into usage_log values(${id},now(),${input},${tokens},${(input * Number(env.INPUT_INR_PER_M || 0) + tokens * Number(env.OUTPUT_INR_PER_M || 0)) / 1e6})`;
      await log(
        t,
        id,
        "model",
        hint
          ? (model.local ? "Local classifier · " : "Intent · ") +
              hint.intent +
              (hint.ambiguous ? " · ambiguous" : "")
          : "Invalid interpretation · local policy",
      );
    }
    let d = await decide(
      m,
      lang,
      raw,
      async (p) => {
        const ok = await api.check(p);
        await log(t, id, "TMS", ok ? "PIN serviceable" : "PIN unavailable");
        return ok;
      },
      Date.now(),
      model?.hint,
    ).catch(() => ({
      rule: "Validation unavailable",
      state: "review",
      reply: say(lang, "pending"),
      action: undefined,
    }));
    if (
      !opt &&
      ((d.action && !r.actions.includes(d.action.kind)) ||
        !r.languages.includes(l))
    )
      d = {
        state: "review",
        rule: "Brand restriction",
        reply: say(lang, "pending"),
      };
    if (d.action) {
      if (m.proposal) delete m.proposal;
      await log(
        t,
        id,
        "system",
        d.action.kind === "reattempt"
          ? "IST window · non-Sunday · slot validated"
          : d.action.kind === "address"
            ? "Address confirmed · PIN checked"
            : d.action.kind === "payment-mode"
              ? "COD · prepaid allowed"
              : d.action.kind === "opt-out"
                ? "Contact blocked"
                : "Refusal confirmed",
      );
    }
    await log(t, id, c.human ? "system" : "AI", d.rule);
    if (c.human && !opt) {
      if (
        d.action &&
        !c.finished &&
        !(
          await t`select 1 from actions where cid=${id} and status in ('sending','uncertain','verified')`
        ).length
      ) {
        await t`update actions set status='cancelled' where cid=${id} and status='manual'`;
        await t`insert into actions(cid,tenant,awb,ndr,kind,payload,status,revision) select ${id},${c.tenant},${c.awb},${c.ndr},${d.action.kind},${seal(d.action.p)},'manual',coalesce(max(revision),0)+1 from actions where cid=${id} and kind=${d.action.kind}`;
      } else
        await t`update actions set status='cancelled' where cid=${id} and status='manual'`;
      delete m.proposal;
      await t`update cases set data=${seal(m)},lang=${lang} where id=${id}`;
      return [];
    }
    await t`update cases set data=${seal(m)},lang=${lang},status=${opt ? "opted out" : d.state},finished=${d.state === "closed" ? new Date().toISOString() : null} where id=${id}`;
    if (d.action) {
      await t`insert into actions(cid,tenant,awb,ndr,kind,payload) values(${id},${c.tenant},${c.awb},${c.ndr},${d.action.kind},${seal(d.action.p)}) on conflict do nothing`;
      return null;
    }
    if (d.reply) await log(t, id, "AI", "message", d.reply);
    return messages(d.reply);
  });
  return out ?? dispatch(id);
}
export async function desk(
  id: string,
  op: string,
  text = "",
  actionId?: string,
) {
  let approved: string | undefined;
  await sql.begin(async (t) => {
    const c = await lock(t, id);
    if (await suppressed(t, c)) throw new Fault("suppressed");
    if (op === "send") {
      if (
        !c.human ||
        !text ||
        /discount|refund|guarantee|free delivery|छूट|தள்ளுபடி|https?:/i.test(text)
      )
        throw new Fault("blocked");
      await log(t, id, "operator", "message", text);
    } else if (op === "approve") {
      const [pending] =
        await t`select id from actions where cid=${id} and status='manual'`;
      if (!c.human || !pending || (actionId && pending.id !== actionId))
        throw new Fault("blocked");
      approved = pending.id;
      await log(t, id, "operator", "Approved customer instruction");
    } else {
      if (
        op === "release" &&
        (await t`select 1 from actions where cid=${id} and status='manual'`)
          .length
      )
        throw new Fault("pending");
      const m = open(c.data);
      delete m.proposal;
      await t`update cases set data=${seal(m)},human=${op === "take"},due=null,status=case when ${op === "release"} and status='review' and not exists(select 1 from actions where cid=${id} and status='uncertain') then 'clarifying' else status end where id=${id}`;
      await log(
        t,
        id,
        "operator",
        op === "take" ? "Human takeover" : "AI resumed",
      );
    }
  });
  if (op === "approve") await dispatch(id, true, approved);
}
export async function timer(id: string) {
  await sql.begin(async (t) => {
    const c = await lock(t, id);
    if (!c.due || new Date(c.due) > new Date()) return;
    if (c.human || c.status !== "waiting" || (await suppressed(t, c))) {
      await t`update cases set due=null where id=${id}`;
      return;
    }
    if (c.reminded) {
      await t`update cases set human=true,due=null,status='review' where id=${id}`;
      await log(t, id, "system", "No reply · assigned to desk");
    } else {
      await t`update cases set reminded=true,due=${new Date(Date.now() + rules(c.brand).escalate * 60000).toISOString()} where id=${id}`;
      await log(t, id, "system", "Single reminder");
      await log(t, id, "AI", "message", say(c.lang, "reminder"));
    }
  });
}

// Manual reconciliation never sends a second write.
export async function reconcile(id: string, actionId: string) {
  await sql.begin(async (t) => {
    const c = await lock(t, id);
    const [a] =
      await t`select * from actions where id=${actionId} and cid=${id} and status='uncertain'`;
    if (!a) throw new Fault("stale");
    const snapshot = await client.create(open(c.secret)).read(a.awb);
    if (!verified(a, open(a.payload), snapshot)) {
      await log(t, id, "operator", "TMS read · still unconfirmed");
      return;
    }
    const proof = [
      "Operator GET",
      snapshot.status,
      snapshot.payment_mode,
      snapshot.timeline?.at(-1)?.event,
    ]
      .filter(Boolean)
      .join(" · ");
    await t`update actions set status='verified',evidence=${proof},updated=now() where id=${actionId}`;
    await t`update cases set finished=now(),status=case when stopped then 'opted out' else 'resolved' end where id=${id}`;
    await log(t, id, "TMS", proof);
  });
}
