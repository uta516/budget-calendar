import { describe, expect, it } from "vitest";
import { categoryIdForEvent, categoryIdForKind } from "./eventCategory";

const categories = [
  { id: 1, name: "食費" },
  { id: 2, name: "遊び・飲み会" },
  { id: 3, name: "旅行" },
  { id: 4, name: "交通費" },
  { id: 5, name: "その他" },
];

describe("categoryIdForEvent（予定の種類から支出のカテゴリを決める）", () => {
  it.each([
    ["drink", 2],
    ["fun", 2],
    ["meal", 1],
    ["trip", 3],
    ["shop", 5],
    ["other", 5],
  ])("%s → %i", (kind, id) => {
    expect(categoryIdForEvent(kind, categories)).toBe(id);
  });

  it("決まっていない種類は「その他」", () => {
    expect(categoryIdForEvent("unknown", categories)).toBe(5);
  });

  it("対応するカテゴリが無ければ「その他」に入れる", () => {
    const noTrip = categories.filter((c) => c.name !== "旅行");
    expect(categoryIdForEvent("trip", noTrip)).toBe(5);
  });

  it("「その他」も無ければ null（カテゴリなし）", () => {
    expect(categoryIdForEvent("trip", [{ id: 1, name: "食費" }])).toBeNull();
    expect(categoryIdForEvent("meal", [])).toBeNull();
  });

  it("work の予定は null（予算に数えない）", () => {
    expect(categoryIdForEvent("work", categories)).toBeNull();
  });
});

describe("categoryIdForKind（まとめで使う形）", () => {
  const byName = new Map(categories.map((c) => [c.name, c.id]));

  it("work は null、「その他」も無ければ undefined", () => {
    expect(categoryIdForKind("work", byName)).toBeNull();
    expect(categoryIdForKind("trip", new Map([["食費", 1]]))).toBeUndefined();
    expect(categoryIdForKind("meal", byName)).toBe(1);
  });
});
