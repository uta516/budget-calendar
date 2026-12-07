import { describe, expect, it } from "vitest";
import {
  checkScreenshotImage,
  detectImageType,
  screenshotAccess,
  screenshotDeniedMessage,
  shrinkSize,
  SCREENSHOT_MAX_BYTES,
} from "./screenshotRules";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0];

describe("detectImageType・checkScreenshotImage（送れる画像）", () => {
  it("先頭のバイトで PNG・JPEG を見分ける", () => {
    expect(detectImageType(new Uint8Array(PNG))).toBe("image/png");
    expect(detectImageType(new Uint8Array(JPEG))).toBe("image/jpeg");
    expect(detectImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull(); // GIF
    expect(detectImageType(new Uint8Array([]))).toBeNull();
  });

  it("空・大きすぎる・PNG/JPEG でない画像は理由を返す", () => {
    expect(checkScreenshotImage(new Uint8Array([]))).toEqual({ error: expect.stringContaining("空") });
    const big = new Uint8Array(SCREENSHOT_MAX_BYTES + 1);
    big.set(JPEG);
    expect(checkScreenshotImage(big)).toEqual({ error: expect.stringContaining("4MB") });
    expect(checkScreenshotImage(new Uint8Array([1, 2, 3]))).toEqual({ error: expect.stringContaining("PNG か JPEG") });
    expect(checkScreenshotImage(new Uint8Array(PNG))).toEqual({ type: "image/png" });
  });
});

describe("shrinkSize（送る前に小さくする大きさ）", () => {
  it("長い辺を2000px にそろえる（縦長のスクショ）", () => {
    expect(shrinkSize(1179, 2556)).toEqual({ width: 923, height: 2000 });
  });

  it("小さい画像はそのまま", () => {
    expect(shrinkSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("screenshotAccess（使える回数）", () => {
  it("無料版は使えない", () => {
    const access = screenshotAccess({ plan: "free", isTrial: false, used: 0 });
    expect(access).toEqual({ allowed: false, remaining: 0, limit: 0, period: null, reason: "free" });
    expect(screenshotDeniedMessage(access)).toContain("有料版の機能");
  });

  it("有料版は1か月1回", () => {
    expect(screenshotAccess({ plan: "paid", isTrial: false, used: 0 })).toMatchObject({
      allowed: true,
      remaining: 1,
      period: "month",
    });
    const used = screenshotAccess({ plan: "paid", isTrial: false, used: 1 });
    expect(used).toMatchObject({ allowed: false, remaining: 0, reason: "used" });
    expect(screenshotDeniedMessage(used)).toContain("1か月に1回");
  });

  it("お試しの人は全部で1回（プランに関係なく）", () => {
    expect(screenshotAccess({ plan: "paid", isTrial: true, used: 0 })).toMatchObject({
      allowed: true,
      period: "trial",
    });
    const used = screenshotAccess({ plan: "free", isTrial: true, used: 1 });
    expect(used).toMatchObject({ allowed: false, reason: "used", period: "trial" });
    expect(screenshotDeniedMessage(used)).toContain("お試し");
  });
});
