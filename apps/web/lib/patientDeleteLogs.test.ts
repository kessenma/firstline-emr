// The patient delete routes log no patient names or Telegram chat ids.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const webRoot = join(import.meta.dir, "..");
const files = ["app/api/patient/[id]/delete/route.ts", "app/api/patient/[id]/route.ts"];
const consoleCalls = (source: string) => source.match(/console\.\w+\([\s\S]*?\);/g) ?? [];

describe("patient delete logs", () => {
  test.each(files)("%s logs no names or chat ids", (rel) => {
    const source = readFileSync(join(webRoot, rel), "utf8");
    const offending = consoleCalls(source).filter((call) =>
      /firstName|lastName|telegramChatId|chatId/.test(call),
    );
    expect(offending).toEqual([]);
  });
});
