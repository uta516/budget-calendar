import { describe, expect, it } from "vitest";
import {
  AI_ESTIMATE_BATCH,
  AI_ESTIMATE_MAX_AMOUNT,
  applyAiAnswer,
  keywordEstimate,
  mapEstimates,
  titlesToAsk,
} from "./estimateResult";
import { buildEstimatePrompt } from "./estimatePrompt";

describe("titlesToAsk（AI に聞くタイトル）", () => {
  it("同じタイトルは1回だけ", () => {
    expect(titlesToAsk(["授業", "飲み会", "授業", "授業"])).toEqual(["授業", "飲み会"]);
  });

  it("20件まで。超えた分は聞かない", () => {
    const titles = Array.from({ length: 25 }, (_, i) => `予定${i}`);
    const asked = titlesToAsk(titles);
    expect(asked).toHaveLength(AI_ESTIMATE_BATCH);
    expect(asked[19]).toBe("予定19");
  });
});

describe("applyAiAnswer（AI の答えを確かめる）", () => {
  const asked = ["サークル飲み会", "ゼミ", "シフト"];

  it("正しい答えは AI の予想にする（番号の順番がばらばらでもよい）", () => {
    const result = applyAiAnswer(asked, {
      items: [
        { index: 2, kind: "work", amount: 0 },
        { index: 0, kind: "drink", amount: 4500 },
        { index: 1, kind: "other", amount: 0 },
      ],
    });
    expect(result).toEqual([
      { kind: "drink", estimatedAmount: 4500, source: "ai" },
      { kind: "other", estimatedAmount: 0, source: "ai" },
      { kind: "work", estimatedAmount: 0, source: "ai" },
    ]);
  });

  it("おかしい答えは、その1件だけキーワードの予想に戻す", () => {
    const bad = [
      { index: 0, kind: "party", amount: 4000 }, // 種類が無い
      { index: 0, kind: "drink", amount: -100 }, // マイナス
      { index: 0, kind: "drink", amount: 1500.5 }, // 小数
      { index: 0, kind: "drink", amount: AI_ESTIMATE_MAX_AMOUNT + 1 }, // 上限を超える
      { index: 0, kind: "drink", amount: "4000" }, // 文字
    ];
    for (const item of bad) {
      const [first, second] = applyAiAnswer(asked, { items: [item, { index: 1, kind: "other", amount: 0 }] });
      expect(first).toEqual(keywordEstimate("サークル飲み会"));
      expect(second.source).toBe("ai");
    }
  });

  it("上限ちょうどは使う", () => {
    expect(applyAiAnswer(["海外旅行"], { items: [{ index: 0, kind: "trip", amount: AI_ESTIMATE_MAX_AMOUNT }] })[0]).toEqual({
      kind: "trip",
      estimatedAmount: AI_ESTIMATE_MAX_AMOUNT,
      source: "ai",
    });
  });

  it("番号が抜けた・範囲の外・重なったものはキーワードの予想", () => {
    const result = applyAiAnswer(asked, {
      items: [
        { index: 0, kind: "drink", amount: 4000 },
        { index: 0, kind: "meal", amount: 1000 }, // 重なり → 0番はどちらも使わない
        { index: 9, kind: "fun", amount: 2000 }, // 範囲の外
      ],
    });
    expect(result).toEqual(asked.map((t) => keywordEstimate(t)));
  });

  it("バイトの金額は 0 にそろえる", () => {
    expect(applyAiAnswer(["カフェのシフト"], { items: [{ index: 0, kind: "work", amount: 5000 }] })[0]).toEqual({
      kind: "work",
      estimatedAmount: 0,
      source: "ai",
    });
  });

  it("答えが無いときは、全部キーワードの予想", () => {
    expect(applyAiAnswer(asked, null)).toEqual(asked.map((t) => keywordEstimate(t)));
    expect(applyAiAnswer(asked, {})).toEqual(asked.map((t) => keywordEstimate(t)));
  });
});

describe("mapEstimates（もとのタイトルの一覧に当てはめる）", () => {
  it("同じタイトルには同じ予想、聞いていないタイトルはキーワードの予想", () => {
    const asked = ["飲み会", "授業"];
    const estimates = applyAiAnswer(asked, {
      items: [
        { index: 0, kind: "drink", amount: 4200 },
        { index: 1, kind: "other", amount: 0 },
      ],
    });
    const result = mapEstimates(["授業", "飲み会", "授業", "映画"], asked, estimates);
    expect(result.map((r) => r.source)).toEqual(["ai", "ai", "ai", "keyword"]);
    expect(result[1].estimatedAmount).toBe(4200);
    expect(result[3]).toEqual(keywordEstimate("映画"));
  });
});

describe("buildEstimatePrompt（仮の指示）", () => {
  it("タイトルに番号を付けて並べる", () => {
    const { prompt, system } = buildEstimatePrompt(["飲み会", "ゼミ"]);
    expect(prompt).toContain("0: 飲み会");
    expect(prompt).toContain("1: ゼミ");
    expect(system).toContain("drink");
  });
});
