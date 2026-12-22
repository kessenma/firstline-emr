// The size of the list the catalogue is asked about (lib/specialties/rules.ts): a held name
// sent again in many spellings must not make it unbounded.
import { describe, expect, it } from "bun:test";
import { SPECIALTY_INPUT_MAX_LENGTH, SPECIALTY_INPUT_MAX_NAMES } from "./inputCap";
import { decideSpecialties, SPECIALTY_REFUSAL_CODES, type Looked } from "./rules";

const asked: string[][] = [];
const ask = async (names: string[]): Promise<Looked[]> => {
  asked.push(names);
  const seen = new Set<string>();
  const rows: Looked[] = [];
  for (const sent of names) {
    const key = sent.trim().toLowerCase();
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    rows.push({ sent, name: key === "spine" ? "Spine" : key === "trauma" ? "Trauma" : null, held: key === "spine", offered: true });
  }
  return rows;
};

describe("how many names the catalogue is asked about", () => {
  it("a held name and a new one: asked, and given in the catalogue's spelling", async () => {
    asked.length = 0;
    const result = await decideSpecialties("patient", [" spine ", "TRAUMA"], ["Spine"], ask);
    expect(result).toEqual({ ok: true, value: ["Spine", "Trauma"] });
    expect(asked).toHaveLength(1);
  });

  it("a held name in more spellings than the ceiling allows is refused before anything is asked", async () => {
    asked.length = 0;
    const spellings = Array.from({ length: SPECIALTY_INPUT_MAX_NAMES + 2 }, (_, i) => "Spine" + " ".repeat(i));
    const result = await decideSpecialties("patient", spellings, ["Spine"], ask);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe(SPECIALTY_REFUSAL_CODES.notAList);
    expect(asked).toHaveLength(0);
  });

  it("a held name padded beyond the ceiling's length is refused before anything is asked", async () => {
    asked.length = 0;
    const padded = "Spine" + " ".repeat(SPECIALTY_INPUT_MAX_LENGTH);
    const result = await decideSpecialties("person", [padded], ["Spine"], ask);
    expect(result.ok).toBe(false);
    expect(asked).toHaveLength(0);
  });

  it("a long name someone already holds can still be sent back as it is", async () => {
    asked.length = 0;
    const long = "x".repeat(SPECIALTY_INPUT_MAX_LENGTH + 40);
    const held = async (names: string[]): Promise<Looked[]> => names.map((sent) => ({ sent, name: sent, held: true, offered: false }));
    const result = await decideSpecialties("patient", [long], [long], held);
    expect(result).toEqual({ ok: true, value: [long] });
  });
});
