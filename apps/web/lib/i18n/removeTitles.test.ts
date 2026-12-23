// apps/web/lib/i18n/removeTitles.test.ts
// The title of the box that asks before a chart list entry is removed is one whole sentence for
// each kind (labels.ts). English must stay what it was: "Remove this " + the kind's noun + "?".
import { describe, expect, test } from "bun:test";
import { KIND_COPY, type ListItemKind } from "@firstline/shared/clinical";
import { REMOVE_ITEM_TITLES, removeItemTitle } from "./labels";

describe("Remove this …?", () => {
  const kinds = Object.keys(KIND_COPY) as ListItemKind[];

  test("there is a sentence for every kind of chart list", () => {
    expect(Object.keys(REMOVE_ITEM_TITLES).sort()).toEqual([...kinds].sort());
  });

  test("English is the sentence the screen had", () => {
    for (const kind of kinds) {
      expect(REMOVE_ITEM_TITLES[kind].message).toBe(`Remove this ${KIND_COPY[kind].noun}?`);
      expect(removeItemTitle(kind)).toBe(`Remove this ${KIND_COPY[kind].noun}?`);
    }
  });
});
