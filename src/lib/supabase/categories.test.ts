import { describe, expect, it } from "vitest";
import {
  CATEGORY_UNIQUE_COLUMNS,
  DEFAULT_CATEGORIES,
  defaultCategoryRows,
  isDuplicateNameError,
} from "./categories";
import { buildTrialSeed } from "./trialSeed";

describe("カテゴリの名前の決まり（同じ人に同じ名前は1つだけ）", () => {
  it("upsert の onConflict は unique (user_id, name) と同じ列", () => {
    expect(CATEGORY_UNIQUE_COLUMNS).toBe("user_id,name");
  });

  it("初期カテゴリの名前に重なりが無い（重なると upsert で1つ消える）", () => {
    const names = DEFAULT_CATEGORIES.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("お試しの見本データのカテゴリも、名前に重なりが無い", () => {
    const names = buildTrialSeed("2026-12-06").categories.map((c) => c.name);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
  });

  it("初期カテゴリの行は、その人の id と名前・予算を入れる", () => {
    const rows = defaultCategoryRows("u1");
    expect(rows).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(rows[0]).toEqual({ user_id: "u1", name: "食費", monthly_budget: 25000 });
    expect(rows.every((r) => r.user_id === "u1")).toBe(true);
  });

  it("同じ名前の決まりにぶつかったエラー（23505）だけを見分ける", () => {
    expect(isDuplicateNameError({ code: "23505" })).toBe(true);
    expect(isDuplicateNameError({ code: "42501" })).toBe(false); // RLS など
    expect(isDuplicateNameError({})).toBe(false);
    expect(isDuplicateNameError(null)).toBe(false);
  });
});
