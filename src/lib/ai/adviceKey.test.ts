import { describe, expect, it } from "vitest";
import { adviceKey } from "./adviceKey";
import type { BigExpense } from "./bigExpenses";
import { PROMPT_VERSION } from "./prompts";

const big: BigExpense[] = [
  { date: "2026-12-05", name: "旅行", amount: 15000, type: "予定" },
  { date: "2026-12-01", name: "家電", amount: 20000, type: "支出" },
];
const commitments = [
  { name: "推し活", monthlyAmount: 5000 },
  { name: "ジム", monthlyAmount: 3000 },
];
const base = adviceKey({ bigExpenses: big, commitments, promptVersion: PROMPT_VERSION });

describe("adviceKey（アドバイスを作り直すかを決める指紋）", () => {
  it("同じ中身なら同じ。並び順が変わっても同じ", () => {
    expect(adviceKey({ bigExpenses: big, commitments, promptVersion: PROMPT_VERSION })).toBe(base);
    expect(
      adviceKey({ bigExpenses: [...big].reverse(), commitments: [...commitments].reverse(), promptVersion: PROMPT_VERSION }),
    ).toBe(base);
  });

  it("こだわりを足した・名前を変えた・金額を変えた・消したら変わる", () => {
    const cases = [
      [...commitments, { name: "カフェ巡り", monthlyAmount: 2000 }],
      [{ name: "推し活（遠征）", monthlyAmount: 5000 }, commitments[1]],
      [{ name: "推し活", monthlyAmount: 6000 }, commitments[1]],
      [commitments[0]],
      [],
    ];
    for (const c of cases) {
      expect(adviceKey({ bigExpenses: big, commitments: c, promptVersion: PROMPT_VERSION })).not.toBe(base);
    }
  });

  it("大きな出費が変わったら変わる", () => {
    expect(adviceKey({ bigExpenses: [big[0]], commitments, promptVersion: PROMPT_VERSION })).not.toBe(base);
  });

  it("AI への指示の版（PROMPT_VERSION）が上がったら変わる", () => {
    expect(adviceKey({ bigExpenses: big, commitments, promptVersion: PROMPT_VERSION + 1 })).not.toBe(base);
  });

  it("大きな出費とこだわりが両方空でも作れる（版ごとに1つ）", () => {
    const empty = adviceKey({ bigExpenses: [], commitments: [], promptVersion: PROMPT_VERSION });
    expect(empty).toMatch(/^[0-9a-f]{64}$/);
    expect(adviceKey({ bigExpenses: [], commitments: [], promptVersion: PROMPT_VERSION })).toBe(empty);
  });
});
