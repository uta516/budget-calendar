import { describe, expect, it } from "vitest";
import { adviceMode, CHEER_MESSAGES, cheerMessage } from "./cheer";

describe("cheerMessage（無料版の応援の言葉）", () => {
  it("決まった言葉のどれかを返す", () => {
    expect(CHEER_MESSAGES).toContain(cheerMessage("2026-12-01"));
  });

  it("同じ日は同じ言葉", () => {
    expect(cheerMessage("2026-12-01")).toBe(cheerMessage("2026-12-01"));
  });

  it("日が変わると言葉が変わり、言葉の数の日数で一回りする", () => {
    expect(cheerMessage("2026-12-02")).not.toBe(cheerMessage("2026-12-01"));
    const days = Array.from({ length: CHEER_MESSAGES.length }, (_, i) =>
      cheerMessage(`2026-12-${String(i + 1).padStart(2, "0")}`),
    );
    expect(new Set(days).size).toBe(CHEER_MESSAGES.length);
    expect(cheerMessage(`2026-12-${String(CHEER_MESSAGES.length + 1).padStart(2, "0")}`)).toBe(days[0]);
  });

  it("月や年をまたいでも続けて選ぶ", () => {
    const i = CHEER_MESSAGES.indexOf(cheerMessage("2026-12-31"));
    expect(cheerMessage("2027-01-01")).toBe(CHEER_MESSAGES[(i + 1) % CHEER_MESSAGES.length]);
  });

  it("数字（金額など）は入れない", () => {
    for (const message of CHEER_MESSAGES) {
      expect(message).not.toMatch(/[0-9０-９]/);
    }
  });
});

describe("adviceMode（プランでアドバイスの作り方を決める）", () => {
  it("有料版だけ AI を使う", () => {
    expect(adviceMode("paid")).toBe("ai");
  });

  it("無料版は AI を呼ばない", () => {
    expect(adviceMode("free")).toBe("cheer");
  });

  it("プランを読めなかったときも AI を呼ばない（使いすぎを防ぐ）", () => {
    expect(adviceMode(null)).toBe("cheer");
  });
});
