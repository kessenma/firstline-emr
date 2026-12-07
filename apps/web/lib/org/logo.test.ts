import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import { LogoError, processLogo, suggestColors } from "./logo";

const solid = (w: number, h: number, color: { r: number; g: number; b: number; alpha?: number }, format: "png" | "jpeg" | "webp" = "png") =>
  sharp({ create: { width: w, height: h, channels: 4, background: { alpha: 1, ...color } } })[format]().toBuffer();

describe("processLogo", () => {
  test("square PNG makes every size, not padded", async () => {
    const logo = await processLogo(await solid(1024, 1024, { r: 139, g: 30, b: 30 }));
    expect(logo.padded).toBe(false);
    expect(logo.hash).toHaveLength(12);
    for (const size of [512, 192, 180, 64] as const) {
      const meta = await sharp(logo.sizes[size]).metadata();
      expect(meta.format).toBe("png");
      expect(meta.width).toBe(size);
      expect(meta.height).toBe(size);
    }
    expect(logo.suggestedColors[0]).toBe("#8b1e1e");
  });

  test("wide JPEG is padded to a transparent square", async () => {
    const logo = await processLogo(await solid(800, 400, { r: 20, g: 80, b: 160 }, "jpeg"));
    expect(logo.padded).toBe(true);
    const { data, info } = await sharp(logo.sizes[512]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(512);
    // Top-left corner is padding: transparent.
    expect(data[3]).toBe(0);
    // Centre is the image: opaque.
    const mid = (256 * 512 + 256) * 4;
    expect(data[mid + 3]).toBe(255);
  });

  test("WebP is accepted", async () => {
    const logo = await processLogo(await solid(300, 300, { r: 0, g: 128, b: 0 }, "webp"));
    expect(logo.width).toBe(300);
  });

  test("too small is refused with the size in the message", async () => {
    await expect(processLogo(await solid(100, 100, { r: 1, g: 2, b: 3 }))).rejects.toThrow("100 x 100");
  });

  test("SVG is refused", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><script>alert(1)</script><rect width="512" height="512"/></svg>');
    await expect(processLogo(svg)).rejects.toThrow("SVG");
  });

  test("not an image is refused", async () => {
    await expect(processLogo(Buffer.from("%PDF-1.4 hello"))).rejects.toBeInstanceOf(LogoError);
  });

  test("bigger than 5 MB is refused before decoding", async () => {
    await expect(processLogo(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toThrow("5 MB");
  });

  test("metadata is dropped", async () => {
    const withExif = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#123456" } })
      .withMetadata({ exif: { IFD0: { Copyright: "secret-gps-owner" } } })
      .jpeg()
      .toBuffer();
    const logo = await processLogo(withExif);
    expect(logo.original.includes(Buffer.from("secret-gps-owner"))).toBe(false);
    const meta = await sharp(logo.original).metadata();
    expect(meta.exif).toBeUndefined();
  });
});

describe("suggestColors", () => {
  test("skips white, black, grey and transparent", async () => {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
    })
      .composite([
        { input: await solid(32, 32, { r: 200, g: 40, b: 40 }), top: 0, left: 0 },
        { input: await solid(16, 16, { r: 30, g: 60, b: 200 }), top: 40, left: 40 },
        { input: await solid(8, 8, { r: 0, g: 0, b: 0 }), top: 0, left: 48 },
      ])
      .png()
      .toBuffer();
    expect(await suggestColors(png)).toEqual(["#c82828", "#1e3cc8"]);
  });
});
