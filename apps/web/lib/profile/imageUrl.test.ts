// lib/profile/imageUrl.test.ts
// Which profile pictures go out as they are: only the app's own /assets/ files. A full URL or
// another path is never handed to a browser; anything else is a storage key and is signed.
import { describe, expect, test } from "bun:test";
import { isFullUrl, isSiteAsset, profileImageUrl } from "./imageUrl";

describe("profile picture values", () => {
  test("the app's own /assets/ files pass", () => {
    for (const v of ["/assets/demo/staff/sara.png", "/assets/a.webp", "/assets/x/y_z-1/p.jpeg"]) {
      expect(`${v}: ${isSiteAsset(v)}`).toBe(`${v}: true`);
    }
  });

  test("anything else is not a site asset", () => {
    for (const v of [
      "/assets/../api/admin/x",
      "/assets/demo/../../secret.png",
      "/assets/",
      "/assets//evil.example/x.png",
      "//evil.example/assets/x.png",
      "/assetsX/a.png",
      "/api/users/directory",
      "/assets/a.png?track=1",
      "/assets/a.png#x",
      "https://evil.example/assets/a.png",
      "/assets/.hidden",
      "/assets/a b.png",
      "\\assets\\a.png",
      "uploads/profile/abc.jpg",
    ]) {
      expect(`${v}: ${isSiteAsset(v)}`).toBe(`${v}: false`);
    }
  });

  test("full URLs are recognised, storage keys are not", () => {
    expect(isFullUrl("https://x.example/a.png")).toBe(true);
    expect(isFullUrl("HTTP://x.example/a.png")).toBe(true);
    expect(isFullUrl("//x.example/a.png")).toBe(true);
    expect(isFullUrl("profile-images/u1/a.png")).toBe(false);
  });

  test("profileImageUrl: an asset as it is; a full URL or another path never goes out", async () => {
    expect(await profileImageUrl("/assets/demo/staff/omar.png")).toBe("/assets/demo/staff/omar.png");
    expect(await profileImageUrl("https://tracker.example/pixel.gif")).toBeNull();
    expect(await profileImageUrl("//tracker.example/pixel.gif")).toBeNull();
    expect(await profileImageUrl("/api/admin/anything")).toBeNull();
    expect(await profileImageUrl("/assets/../api/x")).toBeNull();
    expect(await profileImageUrl(null)).toBeNull();
    expect(await profileImageUrl("")).toBeNull();
  });
});
