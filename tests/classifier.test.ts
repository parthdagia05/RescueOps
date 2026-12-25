import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../classifier";
import { decide } from "../policy";
test("multilingual classifier handles new wording and abstains on unrelated input", () => {
  for (const [input, expected] of [
    ["please try again later", "delivery"],
    ["ghar badal gaya hai", "address"],
    ["मेरे पास नकद नहीं है", "payment"],
    ["இடம் தவறு தான்", "address"],
    ["what is the weather", "unknown"],
    ["", "unknown"],
  ])
    assert.equal(classify(input).intent, expected, input);
});
test("a classifier prediction can ask a question but never grants consent", async () => {
  for (const text of ["i have moved", "short of cash", "try again later"]) {
    const memory = { mode: "COD", city: "Test", amount: 10 };
    const d = await decide(
      memory,
      "en",
      text,
      async () => false,
      Date.now(),
      classify(text),
    );
    assert.equal(d.state, "clarifying");
    assert.equal(d.action, undefined);
    assert.notEqual(d.rule, "redirect");
    assert.equal("proposal" in memory, false);
  }
});
