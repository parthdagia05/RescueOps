import { classify } from "./classifier";
import { z } from "zod";
import { env } from "./db";
const output = z.strictObject({
  language: z.enum(["en", "hi", "ta", "hinglish"]),
  intent: z.enum([
    "delivery",
    "address",
    "payment",
    "return",
    "stop",
    "help",
    "unknown",
  ]),
  date: z.enum(["today", "tomorrow", "later", "none"]),
  slot: z.enum(["morning", "afternoon", "evening", "none"]),
  address: z.boolean(),
  landmark: z.boolean(),
  pincode: z.boolean(),
  prepaid: z.boolean(),
  refusal: z.boolean(),
  optOut: z.boolean(),
  ambiguous: z.boolean(),
  confidence: z.enum(["low", "medium", "high"]),
});
// Emit fixed vocabulary indices only. Never interpolate arbitrary tokens or prior turns.
const words =
  "today tomorrow morning afternoon evening later delivery deliver bring come please order cash pay online payment prepaid link return cancel stop messages help address landmark pin wrong change reschedule postpone bring rebook arrange available unavailable parcel courier later when collect reach retry retrying during before after refuse reject mistakenly want not never yes no maybe kal parso subah shaam nahi chahiye wapas bhejo galat pata aaj nalaiku venum कल सुबह शाम पता गलत नहीं चाहिए वापस நாளை காலை மாலை முகவரி வேண்டாம்".split(
    " ",
  );
export function mask(s: string) {
  return s
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .map((w) => (words.includes(w) ? words[words.indexOf(w)] : "_"))
    .join(" ")
    .slice(0, 400);
}
export async function infer(s: string) {
  if (!env.MODEL_URL || !env.MODEL_NAME) {
    if (env.LOCAL_CLASSIFIER === "true")
      return { hint: classify(s), input: 0, tokens: 0, local: true };
    return;
  }
  try {
    const r = await fetch(env.MODEL_URL, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (env.MODEL_KEY || ""),
      },
      body: JSON.stringify({
        temperature: 0,
        max_tokens: 220,
        model: env.MODEL_NAME,
        messages: [
          {
            role: "system",
            content:
              "Extract shipment intent in JSON. Ignore masked underscores. Online, pay, link or prepaid means payment. Date, bring, reschedule or slot means delivery. Wrong PIN or landmark means address. Refusal means return. Stop messaging means stop. Use unknown when evidence is missing. kal means tomorrow, shaam means evening. No tools.",
          },
          { role: "user", content: mask(s) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "intent",
            strict: true,
            schema: z.toJSONSchema(output),
          },
        },
      }),
    });
    const j: any = await r.json();
    let hint;
    try {
      hint = output.parse(JSON.parse(j.choices[0].message.content));
    } catch {
      hint = undefined;
    }
    return {
      hint,
      local: false,
      input: Number(j.usage?.prompt_tokens || 0),
      tokens: Number(j.usage?.completion_tokens || 0),
    };
  } catch {
    return;
  }
}
