import { describe, expect, it } from "vitest";
import {
  aiMemoryWrites,
  applyMemory,
  MEMORY_AI_MAX_AGE_DAYS,
  titleKey,
  usableMemory,
  type MemoryRow,
} from "./estimateMemory";

const now = new Date("2026-12-05T12:00:00.000Z");
const VERSION = "1";
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const row = (over: Partial<MemoryRow>): MemoryRow => ({
  title_key: "サークル飲み会",
  kind: "drink",
  amount: 3500,
  source: "user",
  updated_at: daysAgo(1),
  prompt_version: null,
  ...over,
});

describe("titleKey（タイトルのそろえ方）", () => {
  it("前後の空白・全角と半角・大文字と小文字をそろえる", () => {
    expect(titleKey("  サークル飲み会　")).toBe("サークル飲み会");
    expect(titleKey("ｶﾗｵｹ")).toBe("カラオケ");
    expect(titleKey("ＢＢＱ")).toBe("bbq");
    expect(titleKey("BBQ")).toBe(titleKey("bbq"));
  });

  it("途中の空白や言葉の違いはそのまま（似ているだけのタイトルは別）", () => {
    expect(titleKey("カフェ 10-15")).not.toBe(titleKey("カフェ10-15"));
    expect(titleKey("ゼミの打ち上げ")).not.toBe(titleKey("ゼミ打ち上げ"));
  });

  it("空・空白だけ・長すぎるタイトルは null", () => {
    expect(titleKey("")).toBeNull();
    expect(titleKey("　 ")).toBeNull();
    expect(titleKey("あ".repeat(201))).toBeNull();
    expect(titleKey("あ".repeat(200))).toBe("あ".repeat(200));
  });
});

describe("usableMemory（使える記録）", () => {
  it("本人の記録は期限なしで使う（無料版でも）", () => {
    const map = usableMemory([row({ updated_at: daysAgo(1000) })], { includeAi: false, now, promptVersion: VERSION });
    expect(map.get("サークル飲み会")).toEqual({ kind: "drink", estimatedAmount: 3500, source: "memory" });
  });

  it("AI の記録は有料版だけ、90日以内だけ使う", () => {
    const ai = row({ source: "ai", updated_at: daysAgo(MEMORY_AI_MAX_AGE_DAYS - 1), prompt_version: VERSION });
    expect(usableMemory([ai], { includeAi: true, now, promptVersion: VERSION }).size).toBe(1);
    expect(usableMemory([ai], { includeAi: false, now, promptVersion: VERSION }).size).toBe(0); // 無料版
    const old = row({ source: "ai", updated_at: daysAgo(MEMORY_AI_MAX_AGE_DAYS + 1), prompt_version: VERSION });
    expect(usableMemory([old], { includeAi: true, now, promptVersion: VERSION }).size).toBe(0);
  });

  it("種類・金額・source・日時がおかしい行は使わない", () => {
    const rows = [
      row({ title_key: "a", kind: "party" }),
      row({ title_key: "b", amount: -1 }),
      row({ title_key: "c", amount: 1.5 }),
      row({ title_key: "d", source: "other" }),
      row({ title_key: "e", source: "ai", updated_at: "おかしい", prompt_version: VERSION }),
    ];
    expect(usableMemory(rows, { includeAi: true, now, promptVersion: VERSION }).size).toBe(0);
  });
});

describe("usableMemory と指示の版（prompt_version）", () => {
  it("AI の記録は今の版と同じものだけ使う。版が違う・null（版をつなぐ前の記録）は使わない", () => {
    const same = row({ source: "ai", prompt_version: VERSION });
    expect(usableMemory([same], { includeAi: true, now, promptVersion: VERSION }).size).toBe(1);
    const other = row({ source: "ai", prompt_version: "0" });
    expect(usableMemory([other], { includeAi: true, now, promptVersion: VERSION }).size).toBe(0);
    const legacy = row({ source: "ai", prompt_version: null });
    expect(usableMemory([legacy], { includeAi: true, now, promptVersion: VERSION }).size).toBe(0);
  });

  it("本人の記録は版を見ない（null でも違う版でも使う）", () => {
    for (const prompt_version of [null, "0", VERSION]) {
      const user = row({ source: "user", prompt_version });
      expect(usableMemory([user], { includeAi: false, now, promptVersion: VERSION }).size).toBe(1);
    }
  });
});

describe("applyMemory（覚えた記録を当てはめる）", () => {
  const memory = usableMemory([row({}), row({ title_key: "カラオケ", kind: "fun", amount: 2000 })], {
    includeAi: true,
    now,
    promptVersion: VERSION,
  });

  it("覚えたタイトルは記録、覚えていないタイトルは missing（順番・重なりはそのまま）", () => {
    const { estimates, missing } = applyMemory(
      ["サークル飲み会", "ゼミの打ち上げ", " ｶﾗｵｹ ", "ゼミの打ち上げ"],
      memory,
    );
    expect(estimates).toEqual([
      { kind: "drink", estimatedAmount: 3500, source: "memory" },
      null,
      { kind: "fun", estimatedAmount: 2000, source: "memory" },
      null,
    ]);
    expect(missing).toEqual(["ゼミの打ち上げ", "ゼミの打ち上げ"]);
  });

  it("似ているだけのタイトルには使わない", () => {
    expect(applyMemory(["サークルの飲み会"], memory).missing).toEqual(["サークルの飲み会"]);
  });
});

describe("aiMemoryWrites（AI の予想のうち覚えるもの）", () => {
  it("AI の答えを使えたものだけ、そろえたタイトルで1つずつ覚える", () => {
    const writes = aiMemoryWrites(
      ["ゼミの打ち上げ", "授業", "ＢＢＱ", "bbq"],
      [
        { kind: "drink", estimatedAmount: 4000, source: "ai" },
        { kind: "other", estimatedAmount: 0, source: "keyword" }, // キーワードに戻したものは覚えない
        { kind: "fun", estimatedAmount: 3000, source: "ai" },
        { kind: "fun", estimatedAmount: 3500, source: "ai" }, // 同じそろえたタイトルは最初の1つ
      ],
      VERSION,
    );
    expect(writes).toEqual([
      { title_key: "ゼミの打ち上げ", kind: "drink", amount: 4000, source: "ai", prompt_version: VERSION },
      { title_key: "bbq", kind: "fun", amount: 3000, source: "ai", prompt_version: VERSION },
    ]);
  });
});
