// The print step waits for the frame's fonts, then prints; a font that never arrives does not
// block printing. Plain stand-ins for the frame: no browser needed.
import { describe, expect, test } from "bun:test";
import { PRINT_FONT_WEIGHTS, printWithFonts, type PrintFrame } from "./printWithFonts";

function frame(opts: { loads?: (font: string) => Promise<unknown>; family?: string; fonts?: boolean } = {}) {
  const events: string[] = [];
  const f: PrintFrame = {
    contentDocument: {
      body: { firstElementChild: {} },
      fonts:
        opts.fonts === false
          ? undefined
          : {
              load: (font: string) => {
                events.push(`load ${font}`);
                return opts.loads ? opts.loads(font) : Promise.resolve([]);
              },
              ready: Promise.resolve(),
            },
    },
    contentWindow: {
      getComputedStyle: () => ({ fontFamily: opts.family ?? "inter, \"inter Fallback\"" }),
      print: () => {
        events.push("print");
      },
    },
  };
  return { f, events };
}

describe("printing waits for the fonts", () => {
  test("each weight of the root's family is loaded before print", async () => {
    const { f, events } = frame();
    await printWithFonts(f);
    expect(events).toEqual([...PRINT_FONT_WEIGHTS.map((w) => `load ${w} 16px inter, "inter Fallback"`), "print"]);
  });

  test("print waits until the loads are done", async () => {
    let release!: () => void;
    const pending = new Promise<unknown>((r) => {
      release = () => r([]);
    });
    const { f, events } = frame({ loads: () => pending });
    const done = printWithFonts(f, 2000);
    await new Promise((r) => setTimeout(r, 20));
    expect(events).not.toContain("print");
    release();
    await done;
    expect(events[events.length - 1]).toBe("print");
  });

  test("a font that never arrives does not block printing", async () => {
    const { f, events } = frame({ loads: () => new Promise(() => {}) });
    await printWithFonts(f, 30);
    expect(events).toContain("print");
  });

  test("a failed load still prints", async () => {
    const { f, events } = frame({ loads: () => Promise.reject(new Error("404")) });
    await printWithFonts(f);
    expect(events).toContain("print");
  });

  test("a browser without the font API prints at once", async () => {
    const { f, events } = frame({ fonts: false });
    await printWithFonts(f);
    expect(events).toEqual(["print"]);
  });
});
