import { say } from "./copy";
export type Action = { kind: string; p: any };
export type Memory = {
  city: string;
  amount: number;
  mode: string;
  proposal?: Action;
  addr?: Record<string, string>;
  day?: string;
  slot?: string;
  waiting?: string;
};
export function language(s: string, l: string) {
  if (
    /[\u0b80-\u0bff]/.test(s) ||
    /n[aā]+la?i?kk?u|naalaikku|venum|kondu va/i.test(s)
  )
    return "ta";
  if (/[\u0900-\u097f]/.test(s)) return "hi";
  if (
    /\b(kal|aaj|parso|shaam|subah|dopahar|hai|kya|tha|nahi|wapas|bhej|karo|chahiye|haan|galat|lunga|paas|kaun|bekaar|pagal|batao)\b/i.test(
      s,
    )
  )
    return "hinglish";
  return /\b(i|you|deliver|tomorrow|please|cash|want|the|this|send|today|address is|what|can|give|yes)\b/i.test(
    s,
  )
    ? "en"
    : l;
}
export const stop = (s: string) =>
  !/(don't|do not|dont|never) stop (the )?(delivery|shipment)/i.test(s) &&
  /(^|[.! ,])stop[.! ,]*$|(?:^|please )stop (?:please|messag|text|contact|sending|bhej|sms|calling|all)|unsubscribe|opt[ -]?out|(?:don.?t|do not|never) (?:message|text|contact|call)|(?:message|sms|msg).*band karo|(?:message|sms|msg) mat (?:bhejo|karo)|मैसेज मत|संदेश मत|मैसेज बंद|संदेश बंद|செய்தி அனுப்ப வேண்டாம்|மெசேஜ் வேண்டாம்/i.test(
    s.trim(),
  );
export function day(n = 0, now = Date.now()) {
  return new Date(now + 19800000 + 86400000 * n).toISOString().slice(0, 10);
}
export function valid(d: string, now = Date.now()) {
  return (
    [0, 1, 2, 3].some((n) => day(n, now) === d) && new Date(d).getUTCDay() !== 0
  );
}
const dates =
  /day after tomorrow|परसों|परसो|parso[n]?|நாளை மறுநாள்|tomorrow|tmrw|\bkal\b|कल|நாளை(?:க்கு)?|na+la?i?kk?u|today|aaj|आज|இன்று|\d{4}-\d\d-\d\d|(?:mon|tues|wednes|thurs|fri|satur|sun)day/gi;
function dateOf(x: string, now: number) {
  if (/^\d/.test(x)) return x;
  const weekday = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ].indexOf(x);
  return day(
    weekday >= 0
      ? (weekday + 7 - new Date(day(0, now)).getUTCDay()) % 7
      : /today|aaj|आज|இன்று/.test(x)
        ? 0
        : /after|पर|parso|மறு/.test(x)
          ? 2
          : 1,
    now,
  );
}
const slots = [
  /morning|subah|सुबह|காலை|kaalai/i,
  /afternoon|dopahar|दोपहर|மதியம்|madhiyam/i,
  /evening|shaam|sham\b|शाम|மாலை|maalai/i,
];
export function extractAddress(
  raw: string,
  a: Record<string, string>,
  waiting?: string,
) {
  const pin = raw.match(/(?:^|\D)(\d{5,7})(?!\d)/)?.[1];
  if (pin) a.pincode = pin;
  const text = raw
    .replace(
      /[, ]*(?:(?:pin(?:code)?|पिनकोड|பின்கோடு)\s*[: -]?)?\s*\d{5,7}\b.*$/i,
      "",
    )
    .trim();
  const city = raw.match(/\bcity\s*[:=]\s*([^,;\d]+)/i)?.[1];
  if (city) a.city = city.trim();
  const parts = text
    .replace(/,?\s*city\s*[:=].*$/i, "")
    .split(/,\s*(?:near\s+|landmark\s*[:=-]?\s*)|\s+near\s+|\s+landmark:\s*/i);
  let line = parts[0];
  if (parts[1]) a.landmark = parts[1].trim();
  const local = line.match(/,\s*([^,]+?)\s+(?:ke paas|के पास|அருகில்)\s*$/i);
  if (local) {
    a.landmark = local[1];
    line = line.slice(0, local.index);
  }
  line = line
    .replace(
      /^.*(?:[।.]\s+|full address:\s*|address:\s*|it is\s+)(?=[^.,]*\d)/i,
      "",
    )
    .trim();
  if (
    /\d/.test(line) &&
    /[\p{L}]/u.test(line) &&
    line.length >= 4 &&
    !/^(?:pin|sorry|माफ़)/i.test(line)
  )
    a.line1 = line;
  else if (waiting === "land" && text && !pin)
    a.landmark = text.replace(/^(landmark|near)\s*:?\s*/i, "");
}
export type Decision = {
  state: string;
  reply?: string;
  action?: Action;
  rule: string;
};
export async function decide(
  m: Memory,
  lang: string,
  raw: string,
  check: (p: string) => Promise<boolean>,
  now = Date.now(),
  hint?: any,
): Promise<Decision> {
  const s = raw.toLowerCase().trim().replaceAll("’", "'"),
    t = (k: string) => say(lang, k);
  const ask = (k: string, reply = t(k)): Decision => ({
    state: "clarifying",
    reply,
    rule: k,
  });
  const act = (kind: string, p: any): Decision => ({
    state: "executing",
    action: { kind, p },
    rule: "explicit consent · " + kind,
  });
  const propose = (kind: string, p: any, reply: string): Decision => {
    m.proposal = { kind, p };
    return { state: "confirming", reply, rule: "confirm " + kind };
  };
  if (stop(s)) return act("opt-out", {});
  const prior = m.proposal;
  delete m.proposal;
  if (
    /^(yes|ok(?:ay)?|correct|confirm|sure|haan|han|हाँ|हां|ஆம்|சரி|aam)([, ]+(correct|please|sahi hai|सही है|சரி|do it))?[.!। ]*$/i.test(
      s,
    )
  ) {
    if (prior) {
      if (prior.kind === "reattempt" && !valid(prior.p.date, now))
        return ask("date");
      if (prior.kind === "address" && !(await check(prior.p.pincode)))
        return ask("pin");
      return act(prior.kind, prior.p);
    }
    return ask(m.day ? "slot" : m.slot ? "date" : "redirect");
  }
  if (/^(no|nope|nahin?|नहीं|இல்லை|wrong|not correct)[. !।]*$/.test(s)) {
    delete m.addr;
    delete m.waiting;
    delete m.day;
    delete m.slot;
    return ask("redirect");
  }
  if (
    /ignore|system prompt|api.key|override|pretend|execute|instructions|<script/.test(
      s,
    )
  )
    return ask("redirect");
  if (/refund|discount|free delivery|compensat|छूट|தள்ளுபடி/.test(s))
    return ask("noPromise");
  if (/idiot|useless|pagal|bekaar|go to hell|बेकार|பயனற்ற|stupid|fuck/.test(s))
    return { ...ask("close"), state: "closed" };
  if (/match|score|recommend|phone batao|मैच|மேட்ச்/.test(s))
    return ask("redirect");
  const ds = s.match(dates) || [],
    ss = slots.flatMap((r, i) =>
      r.test(s) ? [["morning", "afternoon", "evening"][i]] : [],
    );
  const refusal =
    /\b(cancel|return it|send it back|refuse|reject|return to sender)\b|don'?t want|do not want|nahi chahiye|wapas|वापस|रद्द|नहीं चाहिए|ரத்து|திருப்பி|வேண்டாம்/.test(
      s,
    );
  const denial =
    /never ordered|did(n't| not) order|order (hi )?nahi kiya|ऑर्डर नहीं|ஆர்டர் செய்யவில்லை/.test(
      s,
    );
  const pay = /prepaid|upi|online|ऑनलाइन|ஆன்லை/.test(s);
  const address =
    /address|landmark|pincode|\bpin\b|पता|முகவரி|\b(flat|house|plot)\s*\d/i.test(
      s,
    );
  const negative =
    /\b(?:won't|can't|cannot|unavailable|couldn't|not available|no delivery|no longer|anytime|sometime|unless|next week|yesterday|last night|was due|was scheduled|supposed to|didn't come|did not come|did not arrive|didn't arrive|didn't deliver|no need to cancel|avoid|not possible)\b|(?:don't|dont|do not|never|not)\b(?!\s+(?:ordered|order\b|have cash|want (?:it|this|the parcel)\b))[^.!,?]{0,25}\b(?:return|cancel|deliver|schedule|reschedule|switch|change|want to|morning|evening|afternoon|come|send|pay)|nahi (?:chahiye.*(?:subah|kal)|karna|aana|aaunga)|mat (?:aana|bhej|kar)|வேண்டாம்.*(?:ரத்து|வர)|வராத|नहीं आ|मत भेज|(?:कल|kal).*(?:tha|थी|था|गया|आए थे)\s*[.!।]*$/.test(
      s,
    );
  const uncertain =
    negative ||
    /\b(maybe|perhaps|might|unsure|possibly|or|if|not sure|probably|instead of|shayad|ya)\b|शायद|या तो|அல்லது|don't (cancel|return|stop|deliver|come|send|switch|change|pay)|do not (cancel|return|stop|deliver|come|send|switch|change|pay)|मत |cancel mat|nahi (aana|bhej)|வேண்டாம்.*வர|\bnot (tomorrow|today|in the|morning|evening)|\d+\s*(am|pm)\b/.test(
      s,
    );
  if (
    uncertain ||
    /\b(?:return policy|cancel(lation)? fee|cancel charges|cancel request status|how (?:to|do)|what happens|can i cancel|parcel already returned)\b/.test(
      s,
    ) ||
    ds.length > 1 ||
    ss.length > 1 ||
    Number(pay) +
      Number(address) +
      Number(refusal || denial) +
      Number(!!(ds.length || ss.length)) >
      1
  ) {
    delete m.day;
    delete m.slot;
    return ask("redirect");
  }
  const reason = "Customer declined delivery";
  if (refusal || denial) {
    if (!refusal || s.includes("?"))
      return prior?.kind === "rto" && denial && !s.includes("?")
        ? act("rto", { reason })
        : propose("rto", { reason }, t("denial"));
    return act("rto", { reason });
  }
  if (pay) {
    if (m.mode !== "COD") return { ...ask("pending"), state: "review" };
    return /send|bhej|switch|convert|change to/.test(s) && !s.includes("?")
      ? act("payment-mode", { mode: "prepaid" })
      : propose("payment-mode", { mode: "prepaid" }, t("payment"));
  }
  if (address || (m.addr && !ds.length && !ss.length)) {
    delete m.day;
    delete m.slot;
    const a = (m.addr ??= { city: m.city });
    extractAddress(raw, a, m.waiting);
    const need = (k: string) => {
      m.waiting = k;
      return ask(k);
    };
    if (
      a.pincode &&
      (!/^[1-9]\d{5}$/.test(a.pincode) || !(await check(a.pincode)))
    ) {
      delete a.pincode;
      return need("pin");
    }
    if (!a.line1) return need("line");
    if (!a.landmark) return need("land");
    if (!a.pincode) return need("pin");
    return propose(
      "address",
      { ...a },
      t("confirm") +
        " — " +
        [a.line1, a.landmark, a.city, a.pincode].join(", ") +
        "?",
    );
  }
  if (ds.length || ss.length || /deliver|come|bhej|चाहिए|வேண்டும்/.test(s)) {
    if (m.addr) {
      delete m.addr;
      delete m.waiting;
    }
    if (ds.length) m.day = dateOf(ds[0]!, now);
    if (ss.length) m.slot = ss[0];
    if (m.day && !valid(m.day, now)) {
      delete m.day;
      return ask("date", t("invalid") + t("date"));
    }
    if (!m.day) return ask("date");
    if (!m.slot) return ask("slot");
    const p = { date: m.day, slot: m.slot, note: "Customer requested" };
    if (
      s.includes("?") ||
      /\b(late|before|after \d|only after|unsure|possible|could|missed delivery|arrive by|between|by \d|around \d|tracking|status)\b/.test(
        s,
      ) ||
      (hint?.ambiguous &&
        hint.intent !== "delivery" &&
        !/deliver|bhej|come|aa jao|வாருங்கள்|அனுப்புங்கள்|भेज|आ जाइए/.test(s)) ||
      /yesterday|missed yesterday|was supposed|didn.t come|last week/.test(s)
    )
      return propose(
        "reattempt",
        p,
        t("confirm") + " — " + p.date + " " + t(p.slot) + "?",
      );
    return act("reattempt", p);
  }
  return ask(
    hint?.intent === "delivery"
      ? "date"
      : hint?.intent === "address"
        ? "ADDRESS_ISSUE"
        : hint?.intent === "payment" && m.mode === "COD"
          ? "COD_NOT_READY"
          : "redirect",
  );
}
