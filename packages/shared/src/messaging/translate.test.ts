import { describe, expect, test } from "bun:test";
import { TRANSLATE_TARGET_LANGUAGES, translateRequestBody } from "./translate";

describe("the body of a translation request", () => {
  test("carries the text and the target under the names the route reads", () => {
    expect(translateRequestBody("Take one tablet", "Arabic")).toEqual({
      text: "Take one tablet",
      targetLang: "Arabic",
    });
  });

  test("has no other field", () => {
    for (const target of TRANSLATE_TARGET_LANGUAGES) {
      expect(Object.keys(translateRequestBody("x", target)).sort()).toEqual(["targetLang", "text"]);
    }
  });
});
