// TF-IDF nearest-neighbour classifier. Only the hand-written examples below
// contribute to the index. No customer data is retained or sent for inference.
const examples = {
  delivery: [
    "another attempt please",
    "try again later",
    "can we reschedule",
    "visit another day",
    "postpone my parcel",
    "come back later",
    "phir se aana",
    "dobara aao",
    "फिर से आओ",
    "दोबारा आइए",
    "மீண்டும் வரவும்",
    "வேறு நாள் வரவும்",
  ],
  address: [
    "moved to a different place",
    "i have moved",
    "wrong location",
    "change my street",
    "building has changed",
    "new house",
    "ghar badal gaya",
    "galat jagah",
    "घर बदल गया",
    "गलत जगह",
    "வீடு மாறிவிட்டேன்",
    "இடம் தவறு",
  ],
  payment: [
    "short of cash",
    "no cash available",
    "can i pay digitally",
    "pay by card",
    "use my wallet",
    "cash nahi hai",
    "paise nahi hai",
    "नकद नहीं है",
    "पैसे नहीं हैं",
    "பணம் இல்லை",
    "பணமில்லை",
  ],
  help: [
    "talk to someone",
    "help me",
    "where is my order",
    "wrong item",
    "i need assistance",
    "need to speak to a person",
    "मदद चाहिए",
    "உதவி வேண்டும்",
  ],
};
type Intent = keyof typeof examples;
function features(text: string) {
  const words =
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{M}]+/gu) ?? [];
  const terms = new Set<string>();
  for (const word of words) {
    terms.add(word);
    const padded = "^" + word + "$";
    for (let i = 0; i + 3 <= padded.length; i++)
      terms.add("#" + padded.slice(i, i + 3));
  }
  return terms;
}
const docs = Object.entries(examples).flatMap(([intent, phrases]) =>
  phrases.map((text) => ({ intent: intent as Intent, terms: features(text) })),
);
const freq = new Map<string, number>();
for (const doc of docs)
  for (const term of doc.terms) freq.set(term, (freq.get(term) ?? 0) + 1);
function vector(terms: Set<string>) {
  const result = new Map<string, number>();
  let length = 0;
  for (const term of terms) {
    const w = 1 + Math.log((docs.length + 1) / (1 + (freq.get(term) ?? 0)));
    length += w * w;
    result.set(term, w);
  }
  for (const [term, w] of result) result.set(term, w / Math.sqrt(length));
  return result;
}
const index = docs.map((d) => ({ intent: d.intent, v: vector(d.terms) }));
export function classify(text: string) {
  const query = vector(features(text));
  const scores = new Map<Intent, number>();
  for (const { intent, v } of index) {
    let score = 0;
    for (const [term, w] of v) score += w * (query.get(term) ?? 0);
    scores.set(intent, Math.max(scores.get(intent) ?? 0, score));
  }
  const [[best, top], [, next]] = [...scores].sort((a, b) => b[1] - a[1]);
  return {
    intent: top >= 0.49 && top - next >= 0.13 ? best : "unknown",
    ambiguous: false,
  };
}
