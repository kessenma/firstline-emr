import { describe, expect, test } from "bun:test";
import { resolveS3Key } from "./mediaProxy";

describe("resolveS3Key", () => {
  test("a plain key is used as is", () => {
    expect(resolveS3Key("dev/patient-media/p1/scan.pdf", "fl")).toBe(
      "dev/patient-media/p1/scan.pdf",
    );
  });

  test("a full signed URL drops the bucket and the query string", () => {
    expect(
      resolveS3Key(
        "http://127.0.0.1:9310/fl/dev/patient-media/p1/a%20b.pdf?X-Amz-Signature=abc",
        "fl",
      ),
    ).toBe("dev/patient-media/p1/a b.pdf");
  });

  test("a stray percent sign doesn't throw", () => {
    expect(resolveS3Key("dev/100%.pdf", "fl")).toBe("dev/100%.pdf");
  });

  test("a key that merely starts with 'http' is a key, not a URL", () => {
    expect(resolveS3Key("httpdocs/scan.pdf", "fl")).toBe("httpdocs/scan.pdf");
  });
});
