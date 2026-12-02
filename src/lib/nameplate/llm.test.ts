import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertEndpoint, LlmError, textFromGemini, textFromOpenAI } from "./llm.ts";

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

  it("allows localhost and rejects plain http", () => {
    assert.equal(assertEndpoint("http://127.0.0.1:8080/v1/"), "http://127.0.0.1:8080/v1");
    assert.throws(() => assertEndpoint("http://example.com/v1"), LlmError);
  });
});
