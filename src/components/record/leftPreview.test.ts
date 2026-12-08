import { describe, expect, it } from "vitest";
// vitest では "@/" が使えないので相対パスで読む
import type { BudgetSummary, HomeSummary } from "../../lib/summary";
import { buildLeftPreviews, leftAfter } from "./leftPreview";

// ───────── 仮のまとめ ─────────
// PR #103 の表と同じ前提：今日は 12/6（日）、今週は 11/30（月）〜12/6（日）
// - カラオケ（id 1）：12/4・遊び・飲み会・予想 2,500円。記録していない過ぎた予定
// - ランチ（id 2）：12/6＝今日・食費・予想 1,500円。今日の予定
// - 前の残り：遊び・飲み会 1,200円、食費 10,000円、今週あと −1,830円

const PLAY = 10; // 遊び・飲み会
const FOOD = 20; // 食費
const KARAOKE = { id: 1, title: "カラオケ", date: "2026-12-04", amount: 2500 };
const LUNCH = { id: 2, title: "ランチ", date: "2026-12-06", amount: 1500 };
/** すでに支出が結びついている予定（まとめの一覧には入らない） */
const RECORDED_EVENT_ID = 3;

type Week = { date: string; inMonth: boolean }[];

function makeBudget(): BudgetSummary {
  return {
    month: "2026-12",
    categories: [
      { id: PLAY, name: "遊び・飲み会", left: 1200, estimatedEvents: [KARAOKE], plannedEvents: [] },
      { id: FOOD, name: "食費", left: 10000, estimatedEvents: [], plannedEvents: [LUNCH] },
    ],
  } as unknown as BudgetSummary;
}

function makeHome(days: Week, events = [{ ...KARAOKE, kind: "party" }], weekLeft = -1830): HomeSummary {
  return {
    weekLeft,
    days,
    estimatedSpent: { events },
  } as unknown as HomeSummary;
}

/** 11/30（月）〜12/6（日）。11/30 は先月の日 */
const WEEK_ACROSS_MONTHS: Week = [
  { date: "2026-11-30", inMonth: false },
  { date: "2026-12-01", inMonth: true },
  { date: "2026-12-02", inMonth: true },
  { date: "2026-12-03", inMonth: true },
  { date: "2026-12-04", inMonth: true },
  { date: "2026-12-05", inMonth: true },
  { date: "2026-12-06", inMonth: true },
];

/** 入れた額で記録したあとの残りを、行ごとに [ラベル, 記録後] で返す */
function after(input: Parameters<typeof buildLeftPreviews>[0], amount: number) {
  return buildLeftPreviews(input).map((p) => [p.label, leftAfter(p, amount)]);
}

describe("leftAfter", () => {
  it("今の残り ＋ 外れる予想金額 − 入れた額", () => {
    expect(leftAfter({ label: "", before: 1200, released: 2500, subtract: true }, 3000)).toBe(700);
  });

  it("支出の日が期間の外なら、入れた額は引かない", () => {
    expect(leftAfter({ label: "", before: 1200, released: 2500, subtract: false }, 3000)).toBe(3700);
  });
});

describe("buildLeftPreviews（PR #103 の表の6ケース）", () => {
  const budget = makeBudget();
  const home = makeHome(WEEK_ACROSS_MONTHS);

  it("過ぎた未記録の予定を初めて記録：予想金額が外れて、入れた額が引かれる", () => {
    expect(after({ budget, home, categoryId: PLAY, date: "2026-12-04", eventId: KARAOKE.id }, 3000)).toEqual([
      ["遊び・飲み会の今月の残り", 700],
      ["今週あと使えるお金", -2330],
    ]);
  });

  it("今日の予定を記録：カテゴリは予想金額が外れる。今週あとからはまだ差し引いていないので入れた額だけ減る", () => {
    expect(after({ budget, home, categoryId: FOOD, date: "2026-12-06", eventId: LUNCH.id }, 1800)).toEqual([
      ["食費の今月の残り", 9700],
      ["今週あと使えるお金", -3630],
    ]);
  });

  it("記録済みの予定へ追加で記録：外れる分は無く、入れた額だけ減る", () => {
    expect(
      after({ budget, home, categoryId: PLAY, date: "2026-12-05", eventId: RECORDED_EVENT_ID }, 2000),
    ).toEqual([
      ["遊び・飲み会の今月の残り", -800],
      ["今週あと使えるお金", -3830],
    ]);
  });

  it("予定と違うカテゴリで記録：選んだカテゴリでは何も外れない。今週あとは予想金額が外れる", () => {
    const previews = buildLeftPreviews({ budget, home, categoryId: FOOD, date: "2026-12-04", eventId: KARAOKE.id });
    expect(previews.map((p) => [p.label, leftAfter(p, 3000)])).toEqual([
      ["食費の今月の残り", 7000],
      ["今週あと使えるお金", -2330],
    ]);
    // 予定側のカテゴリ（遊び・飲み会）の行は出さない
    expect(previews.some((p) => p.label.startsWith("遊び・飲み会"))).toBe(false);
  });

  it("予定と違う日付（先月）で記録：入れた額は引かず、予想金額が外れる分だけ増える", () => {
    expect(after({ budget, home, categoryId: PLAY, date: "2026-11-28", eventId: KARAOKE.id }, 3000)).toEqual([
      ["遊び・飲み会の今月の残り", 3700],
      ["今週あと使えるお金", 670],
    ]);
  });

  it("予定を選ばずに記録：入れた額だけ減る", () => {
    expect(after({ budget, home, categoryId: PLAY, date: "2026-12-06", eventId: null }, 3000)).toEqual([
      ["遊び・飲み会の今月の残り", -1800],
      ["今週あと使えるお金", -4830],
    ]);
  });
});

describe("buildLeftPreviews（月の境目）", () => {
  const budget = makeBudget();
  const home = makeHome(WEEK_ACROSS_MONTHS);

  it("今週の中でも先月の日（11/30）で記録すると、今月にも今週あとにも入れた額は引かない", () => {
    const previews = buildLeftPreviews({ budget, home, categoryId: PLAY, date: "2026-11-30", eventId: KARAOKE.id });
    expect(previews.map((p) => [p.label, p.released, p.subtract, leftAfter(p, 3000)])).toEqual([
      ["遊び・飲み会の今月の残り", 2500, false, 3700],
      ["今週あと使えるお金", 2500, false, 670],
    ]);
  });

  it("予定を選ばずに先月の日で記録すると、変わる残りが無いので行を出さない", () => {
    expect(buildLeftPreviews({ budget, home, categoryId: PLAY, date: "2026-11-30", eventId: null })).toEqual([]);
  });
});

describe("buildLeftPreviews（週の境目）", () => {
  // 今日は 12/9（水）、今週は 12/7（月）〜12/13（日）。カラオケ（12/4）は先週の予定
  const WEEK_IN_MONTH: Week = [7, 8, 9, 10, 11, 12, 13].map((d) => ({
    date: `2026-12-${String(d).padStart(2, "0")}`,
    inMonth: true,
  }));
  /** 今週の月曜の、記録していない過ぎた予定（遊び・飲み会・予想 2,000円） */
  const MONDAY_EVENT = { id: 4, title: "飲み会", date: "2026-12-08", amount: 2000 };
  const budget = {
    month: "2026-12",
    categories: [
      {
        id: PLAY,
        name: "遊び・飲み会",
        left: 1200,
        estimatedEvents: [KARAOKE, MONDAY_EVENT],
        plannedEvents: [],
      },
    ],
  } as unknown as BudgetSummary;
  const home = makeHome(
    WEEK_IN_MONTH,
    [
      { ...KARAOKE, kind: "party" },
      { ...MONDAY_EVENT, kind: "party" },
    ],
    5000,
  );

  it("先週の予定を先週の日付で記録：今週あとは何も変わらないので、カテゴリの行だけ出す", () => {
    expect(after({ budget, home, categoryId: PLAY, date: "2026-12-04", eventId: KARAOKE.id }, 3000)).toEqual([
      ["遊び・飲み会の今月の残り", 700],
    ]);
  });

  it("今週の予定を今週の月曜より前の日付で記録：今週あとは予想金額が外れる分だけ増え、入れた額は引かない", () => {
    expect(
      after({ budget, home, categoryId: PLAY, date: "2026-12-05", eventId: MONDAY_EVENT.id }, 3000),
    ).toEqual([
      ["遊び・飲み会の今月の残り", 200],
      ["今週あと使えるお金", 7000],
    ]);
  });

  it("予定を選ばずに今週の月曜より前の日付で記録：カテゴリだけ減り、今週あとの行は出さない", () => {
    expect(after({ budget, home, categoryId: PLAY, date: "2026-12-05", eventId: null }, 3000)).toEqual([
      ["遊び・飲み会の今月の残り", -1800],
    ]);
  });
});
