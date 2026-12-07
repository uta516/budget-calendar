import { describe, expect, it } from "vitest";
import { buildScreenshotPrompt, SCREENSHOT_PROMPT_VERSION, SCREENSHOT_SCHEMA } from "./screenshotPrompt";

describe("buildScreenshotPrompt（スクショを読むときの指示）", () => {
  const prompt = buildScreenshotPrompt("2026-12-07");

  it("月の表示の決まりが入っている（見出しの年と月・前後の月のマス・祝日・隠れた予定）", () => {
    expect(prompt).toContain("月の表示");
    expect(prompt).toContain("見出しの年と月");
    expect(prompt).toContain("前の月・次の月の日");
    expect(prompt).toContain("祝日");
    expect(prompt).toContain("+2");
  });

  it("名前が切れていたらそのまま、時刻は想像しない、何日も続く予定は endDate で1件", () => {
    expect(prompt).toContain("途中で切れていたら");
    expect(prompt).toContain("時刻を想像して入れない");
    expect(prompt).toContain("endDate");
    expect(prompt).toContain("2026-12-07");
  });

  it("答えの形に endDate があり、版は 2", () => {
    expect(SCREENSHOT_SCHEMA.properties.items.items.required).toContain("endDate");
    expect(SCREENSHOT_SCHEMA.properties.items.items.properties.endDate.nullable).toBe(true);
    expect(SCREENSHOT_PROMPT_VERSION).toBe(2);
  });
});
