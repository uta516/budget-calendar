import { describe, expect, it } from "vitest";
import { assertId, assertPlan, assertPositiveYen } from "./validate";

describe("assertPlan（プラン）", () => {
  it('"free" と "paid" は通る', () => {
    expect(() => assertPlan("free")).not.toThrow();
    expect(() => assertPlan("paid")).not.toThrow();
  });

  it("それ以外は Error", () => {
    for (const value of ["", "Paid", "premium", null, undefined, 1]) {
      expect(() => assertPlan(value)).toThrow('プランは "free"（無料版）か "paid"（有料版）で指定してください');
    }
  });
});

describe("assertPositiveYen（大きな出費の金額）", () => {
  it("1以上の整数は通る", () => {
    expect(() => assertPositiveYen(1)).not.toThrow();
    expect(() => assertPositiveYen(10000)).not.toThrow();
  });

  it("0・マイナス・小数は Error", () => {
    for (const value of [0, -1, 1.5, Number.NaN]) {
      expect(() => assertPositiveYen(value, "大きな出費の金額")).toThrow(
        "大きな出費の金額は1以上の整数（円）で入力してください",
      );
    }
  });
});

describe("assertId", () => {
  it("1以上の整数は通る", () => {
    expect(() => assertId(1, "バイト先")).not.toThrow();
  });

  it("0・小数・文字は Error", () => {
    for (const value of [0, -3, 2.5, "3", null]) {
      expect(() => assertId(value, "バイト先")).toThrow("バイト先の id が正しくありません");
    }
  });
});
