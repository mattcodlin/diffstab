import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertEndpoint,
  httpFailureMessage,
  LlmError,
  OUTPUT_TOKEN_CAP,
  textFromGemini,
  textFromOpenAI,
} from "./llm.ts";

describe("llm response text", () => {
  it("skips Gemini thought parts", () => {
    const text = textFromGemini({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: "thinking about the plate" },
              { text: "{\"warnings\":[],\"fields\":[]}" },
            ],
          },
        },
      ],
    });
    assert.match(text, /"fields"/);
    assert.doesNotMatch(text, /thinking/);
  });

  it("reads an OpenAI message string", () => {
    assert.equal(
      textFromOpenAI({ choices: [{ message: { content: "{\"ok\":true}" } }] }),
      "{\"ok\":true}",
    );
  });

  it("reports a cut-off Gemini reply instead of a partial JSON error", () => {
    assert.throws(
      () =>
        textFromGemini({
          candidates: [
            {
              finishReason: "MAX_TOKENS",
              content: { parts: [{ text: "{\"fields\":[" }] },
            },
          ],
        }),
      /MAX_TOKENS/,
    );
  });

  it("reports an OpenAI length cutoff", () => {
    assert.throws(
      () =>
        textFromOpenAI({
          choices: [{ finish_reason: "length", message: { content: "{" } }],
        }),
      /length limit/,
    );
  });

  it("points a 429 at Flash or billing", () => {
    const message = httpFailureMessage("Gemini", 429, { error: { message: "quota" } }, "gemini-3.1-pro-preview");
    assert.match(message, /429/);
    assert.match(message, /gemini-3.5-flash/);
    assert.match(message, /billing/);
    assert.ok(OUTPUT_TOKEN_CAP >= 16384);
  });

  it("allows localhost and rejects plain http", () => {
    assert.equal(assertEndpoint("http://127.0.0.1:8080/v1/"), "http://127.0.0.1:8080/v1");
    assert.throws(() => assertEndpoint("http://example.com/v1"), LlmError);
  });
});
