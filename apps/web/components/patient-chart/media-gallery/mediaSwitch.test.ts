// The chart's Media switches (Telegram Media / Patient Media, Images / Videos) are ToggleGroups.
// They were radio cards, whose checked state draws a check badge in the top right corner of the
// card: on a short one-line label it sat on the text ("Imag✓s").
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ToggleGroup } from "@/components/ui/toggle-group";

const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");

describe("the Media switches", () => {
  test("are ToggleGroups, not radio cards", () => {
    for (const file of ["ImageGallery.tsx", "TelegramMessagesGalleryView.tsx"]) {
      const source = read(file);
      expect(`${file}: ${source.includes("<ToggleGroup")}`).toBe(`${file}: true`);
      expect(`${file}: ${source.includes("RadioCard")}`).toBe(`${file}: false`);
    }
  });

  test("the picked option is marked by its colour and aria-checked, with nothing drawn over the label", () => {
    const html = renderToStaticMarkup(
      React.createElement(ToggleGroup<"images" | "videos">, {
        label: "Media",
        value: "images",
        onValueChange: () => {},
        options: [
          { value: "images", label: "Images" },
          { value: "videos", label: "Videos" },
        ],
      }),
    );
    expect(html).toContain('aria-label="Media"');
    expect(html).toMatch(/aria-checked="true"[^>]*>(?:<[^>]+>)*Images/);
    expect(html).not.toMatch(/\babsolute\b/);
  });
});
