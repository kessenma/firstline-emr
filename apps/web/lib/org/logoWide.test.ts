// apps/web/lib/org/logoWide.test.ts
//
// Phase 9 (Q8): the wide logo keeps its shape (no padding), is capped at 1200 x 300 and is
// refused when too small; a squarish image is accepted with a note.
import { describe, expect, test } from "bun:test"
import sharp from "sharp"
import { WIDE_LOGO_MAX, processWideLogo } from "./logo"

const solid = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 4, background: { r: 20, g: 80, b: 160, alpha: 1 } } }).png().toBuffer()

describe("processWideLogo", () => {
  test("a big wide image is scaled down inside 1200 x 300, shape kept", async () => {
    const logo = await processWideLogo(await solid(2400, 400))
    const meta = await sharp(logo.wide).metadata()
    expect(meta.width).toBe(WIDE_LOGO_MAX.width)
    expect(meta.height).toBe(200)
    expect(logo.notWide).toBe(false)
    expect(logo.hash).toHaveLength(12)
  })

  test("a small wide image is not enlarged", async () => {
    const logo = await processWideLogo(await solid(400, 100))
    const meta = await sharp(logo.wide).metadata()
    expect([meta.width, meta.height]).toEqual([400, 100])
  })

  test("squarish is accepted with a note; too small is refused with the size", async () => {
    expect((await processWideLogo(await solid(300, 200))).notWide).toBe(true)
    await expect(processWideLogo(await solid(100, 40))).rejects.toThrow("100 x 40")
  })

  test("not an image is refused", async () => {
    await expect(processWideLogo(Buffer.from("not an image"))).rejects.toThrow("isn't an image")
  })
})
