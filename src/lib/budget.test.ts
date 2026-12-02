import { describe, expect, it } from "vitest";
import {
  freeMoney,
  monthLeft,
  weekBudget,
  weekLeft,
  todayGuide,
  categoryLeft,
  allocateDailyBudget,
  estimateEventAmount,
  classifyEventTitle,
  estimateEvent,
  estimateShiftPay,
  estimateMonthlyShiftIncome,
  type ShiftEvent,
  type ShiftJob,
} from "./budget";

describe("freeMoney", () => {
  it.each([
    [82800, 10500, 10000, 62300],
    [50000, 60000, 0, 0],
    [50000, 40000, 20000, 0],
    [50000, 40000, 10000, 0],
    [50000, 0, 0, 50000],
    [0, 0, 0, 0],
  ])(
    "収入%d円・固定費%d円・貯金%d円なら自由予算は%d円",
    (income, fixedCosts, saving, expected) => {
      expect(freeMoney(income, fixedCosts, saving)).toBe(expected);
    },
  );
});

describe("monthLeft", () => {
  it.each([
    [62300, 19000, 43300],
    [10000, 12000, -2000],
    [10000, 10000, 0],
    [10000, 0, 10000],
    [0, 1000, -1000],
    [0, 0, 0],
  ])(
    "自由予算%d円・使用額%d円なら残額は%d円",
    (free, spentThisMonth, expected) => {
      expect(monthLeft(free, spentThisMonth)).toBe(expected);
    },
  );
});

describe("weekBudget", () => {
  it.each([
    ["28日の月", 2026, 1, 15, 62300, 15570],
    ["うるう年の29日の月の月末：2/26〜29の4日分", 2024, 1, 29, 62300, 8590],
    ["30日の月", 2026, 10, 15, 62300, 14530],
    ["31日の月", 2026, 0, 15, 62300, 14060],
    ["月をまたぐ週の8月31日：8月は1日分", 2026, 7, 31, 62300, 2000],
    ["同じ週の9月1日：9月は6日分", 2026, 8, 1, 62300, 12460],
    ["自由予算0円", 2026, 10, 15, 0, 0],
    ["10円未満を切り捨て", 2026, 1, 15, 39, 0],
    ["日割りを先に丸めず最後に切り捨て", 2026, 1, 15, 42, 10],
    ["月末が月曜：11月30日は1日分", 2026, 10, 30, 60000, 2000],
    ["月初が火曜：12月1日は6日分", 2026, 11, 1, 62000, 12000],
    ["通常の週の水曜も7日分", 2026, 10, 25, 60000, 14000],
    ["月初が月曜なら7日分", 2026, 5, 1, 60000, 14000],
    ["月初が日曜なら1日分", 2026, 10, 1, 60000, 2000],
    ["月末が日曜なら7日分", 2026, 4, 31, 62000, 14000],
    ["年をまたぐ週の1月1日：1月は3日分", 2027, 0, 1, 62000, 6000],
    ["平年2月末が土曜：2月は6日分", 2026, 1, 28, 28000, 6000],
    ["月をまたぐ週でも自由予算0円", 2026, 10, 30, 0, 0],
    ["月をまたぐ週の端数も最後に切り捨て", 2026, 10, 30, 62999, 2090],
  ])("%s", (_label, year, month, day, free, expected) => {
    expect(weekBudget(free, new Date(year, month, day))).toBe(expected);
  });

  it("引数の日付を変更しない", () => {
    const today = new Date(2026, 11, 31, 23, 59);
    const originalTime = today.getTime();
    expect(weekBudget(62300, today)).toBe(8030);
    expect(today.getTime()).toBe(originalTime);
  });

  it("同じ週・同じ月なら、今日より前の日も含めて同じ週予算になる", () => {
    // 11/30（月）〜12/6（日）のうち、12月は火曜〜日曜の6日間。
    for (const day of [1, 2, 3, 4, 5, 6]) {
      expect(weekBudget(62000, new Date(2026, 11, day))).toBe(12000);
    }
  });
});

describe("weekLeft", () => {
  it.each([
    [14500, 6100, 8400],
    [1000, 1000, 0],
    [1000, 1200, -200],
    [14500, 0, 14500],
    [0, 0, 0],
  ])("週予算%d円・使用額%d円なら残額は%d円", (weekly, spent, expected) => {
    expect(weekLeft(weekly, spent)).toBe(expected);
  });
});

describe("todayGuide", () => {
  it.each([
    ["月曜は今日を含め7日", 2026, 10, 9, 8400, 1200],
    ["火曜は6日", 2026, 10, 10, 8400, 1400],
    ["水曜は5日", 2026, 10, 11, 8400, 1680],
    ["木曜は4日", 2026, 10, 12, 8400, 2100],
    ["金曜は3日", 2026, 10, 13, 8400, 2800],
    ["土曜は2日", 2026, 10, 14, 8400, 4200],
    ["日曜は1日", 2026, 10, 15, 8400, 8400],
    ["残額0円", 2026, 10, 9, 0, 0],
    ["残額マイナスは0円", 2026, 10, 15, -100, 0],
    ["日割りで10円未満になる場合", 2026, 10, 9, 60, 0],
    ["日割り後の端数を切り捨て", 2026, 10, 9, 1000, 140],
    ["日曜でも10円単位に切り捨て", 2026, 10, 15, 8499, 8490],
    ["月末で区切らず日曜まで数える", 2026, 7, 31, 8400, 1200],
  ])("%s", (_label, year, month, day, remaining, expected) => {
    expect(todayGuide(remaining, new Date(year, month, day))).toBe(expected);
  });

  it("引数の日付を変更しない", () => {
    const today = new Date(2026, 10, 14, 23, 59);
    const originalTime = today.getTime();
    expect(todayGuide(8400, today)).toBe(4200);
    expect(today.getTime()).toBe(originalTime);
  });
});

describe("categoryLeft", () => {
  it.each([
    [25000, 11200, 13800],
    [10000, 10000, 0],
    [10000, 12000, -2000],
    [10000, 0, 10000],
    [0, 1000, -1000],
    [0, 0, 0],
    [1001, 2, 999],
  ])("カテゴリ予算%d円・使用額%d円なら残額は%d円", (budget, spent, expected) => {
    expect(categoryLeft(budget, spent)).toBe(expected);
  });
});

describe("allocateDailyBudget", () => {
  const days = ["2026-11-25", "2026-11-26", "2026-11-27"];

  it("予定分を先に取り分け、予定がある日の目安に加える", () => {
    expect(allocateDailyBudget(days, 9000, [{ date: days[2], amount: 3000 }])).toEqual({
      daily: [
        { date: days[0], normal: 2000, planned: 0, guide: 2000 },
        { date: days[1], normal: 2000, planned: 0, guide: 2000 },
        { date: days[2], normal: 2000, planned: 3000, guide: 5000 },
      ],
      plannedTotal: 3000,
      normalLeft: 6000,
      shortage: 0,
    });
  });

  it("予定がなければ全額を均等配分する", () => {
    expect(allocateDailyBudget(days, 9000, [])).toEqual({
      daily: days.map((date) => ({ date, normal: 3000, planned: 0, guide: 3000 })),
      plannedTotal: 0, normalLeft: 9000, shortage: 0,
    });
  });

  it("同じ日の複数予定を合算する", () => {
    const result = allocateDailyBudget(days, 9000, [
      { date: days[1], amount: 1000 }, { date: days[1], amount: 2000 },
    ]);
    expect(result.plannedTotal).toBe(3000);
    expect(result.daily[1]).toEqual({ date: days[1], normal: 2000, planned: 3000, guide: 5000 });
  });

  it("複数日の予定をそれぞれの日に加える", () => {
    expect(allocateDailyBudget(days, 9000, [
      { date: days[2], amount: 2000 }, { date: days[0], amount: 1000 },
    ])).toEqual({
      daily: [
        { date: days[0], normal: 2000, planned: 1000, guide: 3000 },
        { date: days[1], normal: 2000, planned: 0, guide: 2000 },
        { date: days[2], normal: 2000, planned: 2000, guide: 4000 },
      ],
      plannedTotal: 3000, normalLeft: 6000, shortage: 0,
    });
  });

  it("0円の予定でも普段使い分を減らさない", () => {
    expect(allocateDailyBudget([days[0]], 1000, [{ date: days[0], amount: 0 }])).toEqual({
      daily: [{ date: days[0], normal: 1000, planned: 0, guide: 1000 }],
      plannedTotal: 0, normalLeft: 1000, shortage: 0,
    });
  });

  it.each([
    ["予定合計と残額が等しい", 3000, 3000, 0],
    ["予定合計が残額を超える", 1000, 3000, 2000],
    ["残額0円で予定がある", 0, 3000, 3000],
    ["残額も予定も0円", 0, 0, 0],
    ["残額マイナスで予定がある", -1000, 3000, 4000],
    ["残額マイナスで予定がない", -1000, 0, 1000],
  ])("%s", (_label, remaining, amount, shortage) => {
    const plans = amount === 0 ? [] : [{ date: days[0], amount }];
    expect(allocateDailyBudget([days[0]], remaining, plans)).toEqual({
      daily: [{ date: days[0], normal: 0, planned: amount, guide: amount }],
      plannedTotal: amount, normalLeft: 0, shortage,
    });
  });

  it("月末の対象日1日へ全額を配分する", () => {
    expect(allocateDailyBudget(["2026-11-30"], 9000, [
      { date: "2026-11-30", amount: 3000 },
    ])).toEqual({
      daily: [{ date: "2026-11-30", normal: 6000, planned: 3000, guide: 9000 }],
      plannedTotal: 3000, normalLeft: 6000, shortage: 0,
    });
  });

  it("最後に10円単位で切り捨て、残額自体は丸めず余りも配らない", () => {
    const result = allocateDailyBudget(days, 1001, []);
    expect(result).toEqual({
      daily: days.map((date) => ({ date, normal: 330, planned: 0, guide: 330 })),
      plannedTotal: 0, normalLeft: 1001, shortage: 0,
    });
    expect(result.daily.reduce((total, day) => total + day.guide, 0)).toBe(990);
  });

  it("1日分が10円未満なら普段使い分は0円", () => {
    expect(allocateDailyBudget(days, 29, []).daily).toEqual(
      days.map((date) => ({ date, normal: 0, planned: 0, guide: 0 })),
    );
  });

  it("予定金額と合計の目安は丸めない", () => {
    expect(allocateDailyBudget([days[0]], 2006, [{ date: days[0], amount: 1001 }])).toEqual({
      daily: [{ date: days[0], normal: 1000, planned: 1001, guide: 2001 }],
      plannedTotal: 1001, normalLeft: 1005, shortage: 0,
    });
  });

  it("対象日が空でも残額を返し、日割りは行わない", () => {
    expect(allocateDailyBudget([], 1001, [])).toEqual({
      daily: [], plannedTotal: 0, normalLeft: 1001, shortage: 0,
    });
  });

  it("対象日が空でも渡された予定の合計と不足額を計算する", () => {
    expect(allocateDailyBudget([], -100, [{ date: days[0], amount: 1001 }])).toEqual({
      daily: [], plannedTotal: 1001, normalLeft: 0, shortage: 1101,
    });
  });

  it("入力の配列・予定オブジェクトを変更せず、日付順を維持する", () => {
    const frozenDays = Object.freeze([...days]);
    const plans = Object.freeze([
      Object.freeze({ date: days[2], amount: 2000 }),
      Object.freeze({ date: days[0], amount: 1000 }),
    ]);
    const result = allocateDailyBudget(frozenDays, 9000, plans);
    expect(frozenDays).toEqual(["2026-11-25", "2026-11-26", "2026-11-27"]);
    expect(plans).toEqual([
      { date: "2026-11-27", amount: 2000 }, { date: "2026-11-25", amount: 1000 },
    ]);
    expect(result.daily.map((day) => day.date)).toEqual([...frozenDays]);
  });
});

describe("estimateEventAmount", () => {
  it.each([
    ["drink", 4000],
    ["meal", 1500],
    ["fun", 3000],
    ["trip", 20000],
    ["shop", 3000],
    ["work", 0],
    ["other", 0],
  ] as const)("%sの仮の目安金額は%d円", (kind, expected) => {
    expect(estimateEventAmount(kind)).toBe(expected);
  });
});

describe("classifyEventTitle", () => {
  it.each([
    ["バイト", "work"],
    ["アルバイト", "work"],
    ["シフト", "work"],
    ["飲み会", "drink"],
    ["飲み", "drink"],
    ["打ち上げ", "drink"],
    ["旅行", "trip"],
    ["日帰り旅行", "trip"],
    ["ランチ", "meal"],
    ["ディナー", "meal"],
    ["外食", "meal"],
    ["映画", "fun"],
    ["カラオケ", "fun"],
    ["遊び", "fun"],
    ["デート", "fun"],
    ["買い物", "shop"],
    ["ショッピング", "shop"],
  ] as const)("キーワード「%s」を%sと判定する", (title, expected) => {
    expect(classifyEventTitle(title)).toBe(expected);
  });

  it.each([
    ["サークル飲み会", "drink"],
    ["ゼミの打ち上げ", "drink"],
    ["友達とランチ", "meal"],
    ["家族で日帰り旅行に行く", "trip"],
    ["今月のアルバイトのシフト", "work"],
    ["映画とカラオケ", "fun"],
    ["ランチのあとディナーも外食", "meal"],
    ["買い物とショッピング", "shop"],
    ["飲み会と打ち上げ", "drink"],
    ["  友達とランチ  ", "meal"],
    ["\t映画\n", "fun"],
    ["", "other"],
    ["  \t\n　", "other"],
    ["授業", "other"],
    ["ゼミの会議", "other"],
    ["バイト後に飲み会", "other"],
    ["旅行先で買い物", "other"],
    ["ランチと映画", "other"],
    ["飲み会のあとバイト", "other"],
    ["バイトと飲み会と映画", "other"],
  ] as const)("タイトル「%s」を%sと判定する", (title, expected) => {
    expect(classifyEventTitle(title)).toBe(expected);
  });
});

describe("estimateEvent", () => {
  it.each([
    ["サークル飲み会", "drink", 4000],
    ["友達とランチ", "meal", 1500],
    ["映画とカラオケ", "fun", 3000],
    ["日帰り旅行", "trip", 20000],
    ["買い物", "shop", 3000],
    ["アルバイト", "work", 0],
    ["授業", "other", 0],
    ["", "other", 0],
    [" 　\t", "other", 0],
    ["バイト後に飲み会", "other", 0],
    ["旅行先で買い物", "other", 0],
  ] as const)("「%s」から%s・%d円を返す", (title, kind, estimatedAmount) => {
    expect(estimateEvent(title)).toEqual({ kind, estimatedAmount });
  });
});

describe("estimateShiftPay", () => {
  it.each([
    ["通常だけ", "2026-12-02T18:00:00+09:00", "2026-12-02T21:00:00+09:00", 1100, 1.25, 180, 0, 3300],
    ["通常と深夜", "2026-12-02T21:00:00+09:00", "2026-12-02T23:00:00+09:00", 1100, 1.25, 60, 60, 2475],
    ["22時から翌5時", "2026-12-02T22:00:00+09:00", "2026-12-03T05:00:00+09:00", 1100, 1.25, 0, 420, 9625],
    ["5時をまたぐ", "2026-12-02T04:00:00+09:00", "2026-12-02T06:00:00+09:00", 1100, 1.25, 60, 60, 2475],
    ["深夜30分の円未満切り捨て", "2026-12-02T22:00:00+09:00", "2026-12-02T22:30:00+09:00", 1100, 1.25, 0, 30, 687],
    ["22時で終われば通常", "2026-12-02T21:00:00+09:00", "2026-12-02T22:00:00+09:00", 1100, 1.25, 60, 0, 1100],
    ["5時からは通常", "2026-12-02T05:00:00+09:00", "2026-12-02T06:00:00+09:00", 1100, 1.25, 60, 0, 1100],
    ["5時まで深夜", "2026-12-02T04:00:00+09:00", "2026-12-02T05:00:00+09:00", 1100, 1.25, 0, 60, 1375],
    ["22時から深夜", "2026-12-02T22:00:00+09:00", "2026-12-02T23:00:00+09:00", 1100, 1.25, 0, 60, 1375],
    ["22時前後の1分", "2026-12-02T21:59:00+09:00", "2026-12-02T22:01:00+09:00", 1100, 1.25, 1, 1, 41],
    ["5時前後の1分", "2026-12-02T04:59:00+09:00", "2026-12-02T05:01:00+09:00", 1100, 1.25, 1, 1, 41],
    ["倍率を1.5へ変更", "2026-12-02T21:00:00+09:00", "2026-12-02T23:00:00+09:00", 1100, 1.5, 60, 60, 2750],
    ["時給0円", "2026-12-02T21:00:00+09:00", "2026-12-02T23:00:00+09:00", 0, 1.25, 60, 60, 0],
    ["日付またぎ", "2026-12-02T23:00:00+09:00", "2026-12-03T01:00:00+09:00", 1100, 1.25, 0, 120, 2750],
    ["複数日の深夜を数える", "2026-12-02T21:00:00+09:00", "2026-12-04T06:00:00+09:00", 1100, 1.25, 1140, 840, 40150],
    ["通常と深夜を合わせて最後に切り捨てる", "2026-12-02T21:59:00+09:00", "2026-12-02T22:01:00+09:00", 30, 1.25, 1, 1, 1],
  ] as const)("%s", (_label, start, end, wage, rate, regular, night, amount) => {
    expect(estimateShiftPay(start, end, wage, rate)).toEqual({
      regularMinutes: regular, nightMinutes: night,
      totalMinutes: regular + night, amount,
    });
  });

  it("省略時の深夜倍率は1.25", () => {
    expect(estimateShiftPay("2026-12-02T21:00:00+09:00", "2026-12-02T23:00:00+09:00", 1100))
      .toEqual({ regularMinutes: 60, nightMinutes: 60, totalMinutes: 120, amount: 2475 });
  });

  it("UTC表記と日本時間表記が同じ時刻なら同じ金額", () => {
    const expected = { regularMinutes: 60, nightMinutes: 60, totalMinutes: 120, amount: 2475 };
    expect(estimateShiftPay("2026-12-02T12:00:00Z", "2026-12-02T14:00:00Z", 1100)).toEqual(expected);
    expect(estimateShiftPay("2026-12-02T21:00:00+09:00", "2026-12-02T23:00:00+09:00", 1100)).toEqual(expected);
  });

  it("秒付き入力を独自に丸めない", () => {
    expect(estimateShiftPay("2026-12-02T18:00:30+09:00", "2026-12-02T18:01:00+09:00", 1200))
      .toEqual({ regularMinutes: 0.5, nightMinutes: 0, totalMinutes: 0.5, amount: 10 });
  });

  it.each([
    ["不正な開始", "invalid", "2026-12-02T23:00:00+09:00"],
    ["不正な終了", "2026-12-02T21:00:00+09:00", "invalid"],
    ["同時刻", "2026-12-02T21:00:00+09:00", "2026-12-02T21:00:00+09:00"],
    ["逆転", "2026-12-02T23:00:00+09:00", "2026-12-02T21:00:00+09:00"],
    ["タイムゾーンなし", "2026-12-02T21:00:00", "2026-12-02T23:00:00"],
    ["存在しない日付", "2026-02-30T21:00:00+09:00", "2026-03-03T23:00:00+09:00"],
  ])("%sではRangeErrorを返す", (_label, start, end) => {
    expect(() => estimateShiftPay(start, end, 1100)).toThrow(RangeError);
  });

  it.each([[NaN, 1.25], [1100, Infinity]])("非有限の時給・倍率でNaNを返さない", (wage, rate) => {
    expect(() => estimateShiftPay("2026-12-02T21:00:00+09:00", "2026-12-02T23:00:00+09:00", wage, rate))
      .toThrow(RangeError);
  });
});

describe("estimateMonthlyShiftIncome", () => {
  const jobs: ShiftJob[] = [
    { id: 1, name: "カフェ", hourly_wage: 1100 },
    { id: 2, name: "塾", hourly_wage: 1500 },
  ];
  function shift(id: number, overrides: Partial<ShiftEvent> = {}): ShiftEvent {
    return { id, title: "カフェのバイト", kind: "work", job_id: 1,
      starts_at: "2026-12-02T21:00:00+09:00", ends_at: "2026-12-02T23:00:00+09:00", ...overrides };
  }

  it("予定別・バイト先別・月全体を集計し、バイト先は登録順に返す", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [
      shift(1, { job_id: 2, starts_at: "2026-12-03T18:00:00+09:00", ends_at: "2026-12-03T20:00:00+09:00" }),
      shift(2),
      shift(3, { starts_at: "2026-12-20T18:00:00+09:00", ends_at: "2026-12-20T21:00:00+09:00" }),
    ], jobs);
    expect(result.month).toBe("2026-12");
    expect(result.shifts.map((s) => [s.eventId, s.amount])).toEqual([[1, 3000], [2, 2475], [3, 3300]]);
    expect(result.shifts[1]).toEqual({
      eventId: 2, title: "カフェのバイト", jobId: 1, jobName: "カフェ", hourlyWage: 1100, nightRate: 1.25,
      startsAt: "2026-12-02T12:00:00.000Z", endsAt: "2026-12-02T14:00:00.000Z",
      regularMinutes: 60, nightMinutes: 60, totalMinutes: 120, amount: 2475,
    });
    expect(result.jobs).toEqual([
      { jobId: 1, jobName: "カフェ", hourlyWage: 1100, shiftCount: 2,
        regularMinutes: 240, nightMinutes: 60, totalMinutes: 300, amount: 5775 },
      { jobId: 2, jobName: "塾", hourlyWage: 1500, shiftCount: 1,
        regularMinutes: 120, nightMinutes: 0, totalMinutes: 120, amount: 3000 },
    ]);
    expect(result.totalAmount).toBe(8775);
    expect(result.excluded).toEqual([]);
  });

  it.each([
    ["2026-11", 60, 120, 3850],
    ["2026-12", 0, 120, 2750],
  ] as const)("月またぎ勤務の%s分だけを計上する", (month, regular, night, amount) => {
    const result = estimateMonthlyShiftIncome(month, [shift(1, {
      starts_at: "2026-11-30T21:00:00+09:00", ends_at: "2026-12-01T02:00:00+09:00",
    })], jobs);
    expect(result.shifts[0]).toMatchObject({ regularMinutes: regular, nightMinutes: night, amount });
    expect(result.totalAmount).toBe(amount);
  });

  it("年またぎの前月開始の勤務を今月分だけ計算する", () => {
    const result = estimateMonthlyShiftIncome("2027-01", [shift(1, {
      starts_at: "2026-12-31T21:00:00+09:00", ends_at: "2027-01-01T02:00:00+09:00",
    })], jobs);
    expect(result.shifts[0]).toMatchObject({ regularMinutes: 0, nightMinutes: 120, amount: 2750 });
  });

  it.each([
    ["2024-02", 120, 2750], ["2024-03", 60, 1375],
  ] as const)("うるう年の2/29からの勤務を%sへ分割する", (month, night, amount) => {
    const result = estimateMonthlyShiftIncome(month, [shift(1, {
      starts_at: "2024-02-29T22:00:00+09:00", ends_at: "2024-03-01T01:00:00+09:00",
    })], jobs);
    expect(result.shifts[0]).toMatchObject({ regularMinutes: 0, nightMinutes: night, amount });
  });

  it("月境界は開始を含み終了を含まない。月外の予定は不備一覧にも入れない", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [
      shift(1, { job_id: null, starts_at: "2026-11-30T22:00:00+09:00", ends_at: "2026-12-01T00:00:00+09:00" }),
      shift(2, { job_id: null, starts_at: "2027-01-01T00:00:00+09:00", ends_at: "2027-01-01T02:00:00+09:00" }),
      shift(3, { starts_at: "2026-12-01T00:00:00+09:00", ends_at: "2026-12-01T01:00:00+09:00" }),
    ], jobs);
    expect(result.shifts.map((s) => s.eventId)).toEqual([3]);
    expect(result.totalAmount).toBe(1375);
    expect(result.excluded).toEqual([]);
  });

  it("UTCで前月でも日本時間が今月なら計上する", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [shift(1, {
      starts_at: "2026-11-30T15:00:00Z", ends_at: "2026-11-30T16:00:00Z",
    })], jobs);
    expect(result.totalAmount).toBe(1375);
  });

  it("月集計にも指定した深夜倍率を使う", () => {
    expect(estimateMonthlyShiftIncome("2026-12", [shift(1)], jobs, 1.5).totalAmount).toBe(2750);
  });

  it("時給0円も有効な勤務として数える", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [shift(1)], [{ ...jobs[0], hourly_wage: 0 }]);
    expect(result.totalAmount).toBe(0);
    expect(result.jobs[0].shiftCount).toBe(1);
    expect(result.excluded).toEqual([]);
  });

  it("円未満は予定単位で切り捨てて合計する", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [
      shift(1, { starts_at: "2026-12-02T22:00:00+09:00", ends_at: "2026-12-02T22:30:00+09:00" }),
      shift(2, { starts_at: "2026-12-03T22:00:00+09:00", ends_at: "2026-12-03T22:30:00+09:00" }),
    ], jobs);
    expect(result.shifts.map((s) => s.amount)).toEqual([687, 687]);
    expect(result.jobs[0].amount).toBe(1374);
    expect(result.totalAmount).toBe(1374);
  });

  it.each([
    ["終了日時なし", { ends_at: null }],
    ["不正な日時", { starts_at: "invalid" }],
    ["不正な日時", { ends_at: "invalid" }],
    ["終了日時が開始日時以下", { ends_at: "2026-12-02T21:00:00+09:00" }],
    ["終了日時が開始日時以下", { ends_at: "2026-12-02T20:00:00+09:00" }],
    ["バイト先未設定", { job_id: null }],
    ["バイト先が存在しない", { job_id: 999 }],
    ["終日相当の予定", { starts_at: "2026-12-02T00:00:00+09:00", ends_at: "2026-12-03T00:00:00+09:00" }],
    ["終日相当の予定", { starts_at: "2026-12-02T00:00:00+09:00", ends_at: "2026-12-04T00:00:00+09:00" }],
  ] as const)("計算不能：%s", (reason, overrides) => {
    const result = estimateMonthlyShiftIncome("2026-12", [shift(1, overrides)], jobs);
    expect(result.shifts).toEqual([]);
    expect(result.jobs).toEqual([]);
    expect(result.totalAmount).toBe(0);
    expect(result.excluded).toEqual([{ eventId: 1, reason }]);
  });

  it("複数不備は終了なし、日時不正、期間、終日、未設定の順に判定する", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [
      shift(1, { starts_at: "invalid", ends_at: null, job_id: null }),
      shift(2, { starts_at: "invalid", job_id: null }),
      shift(3, { ends_at: "2026-12-02T20:00:00+09:00", job_id: null }),
      shift(4, { starts_at: "2026-12-02T00:00:00+09:00", ends_at: "2026-12-03T00:00:00+09:00", job_id: null }),
    ], jobs);
    expect(result.excluded).toEqual([
      { eventId: 1, reason: "終了日時なし" }, { eventId: 2, reason: "不正な日時" },
      { eventId: 3, reason: "終了日時が開始日時以下" }, { eventId: 4, reason: "終日相当の予定" },
    ]);
  });

  it("work以外はタイトルがバイトでも推測せず、不備があっても除外一覧へ入れない", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [shift(1, { kind: "other", title: "バイト", ends_at: null })], jobs);
    expect(result).toEqual({ month: "2026-12", shifts: [], jobs: [], totalAmount: 0, excluded: [] });
  });

  it("バイト先がなくてもタイトルから推測・フォールバックしない", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [shift(1, { job_id: null, title: "カフェ" })], jobs);
    expect(result.excluded).toEqual([{ eventId: 1, reason: "バイト先未設定" }]);
  });

  it("予定0件は合計0円", () => {
    expect(estimateMonthlyShiftIncome("2026-12", [], jobs)).toEqual({
      month: "2026-12", shifts: [], jobs: [], totalAmount: 0, excluded: [],
    });
  });

  it("バイト先0件は不明なバイト先として返す", () => {
    expect(estimateMonthlyShiftIncome("2026-12", [shift(1)], []).excluded)
      .toEqual([{ eventId: 1, reason: "バイト先が存在しない" }]);
  });

  it("有効な予定は、不備のある予定と混在していても計算する", () => {
    const result = estimateMonthlyShiftIncome("2026-12", [shift(1, { ends_at: null }), shift(2)], jobs);
    expect(result.totalAmount).toBe(2475);
    expect(result.shifts.map((s) => s.eventId)).toEqual([2]);
    expect(result.excluded).toEqual([{ eventId: 1, reason: "終了日時なし" }]);
  });

  it("凍結した入力配列・予定・バイト先を変更しない", () => {
    const events = Object.freeze([Object.freeze(shift(1))]);
    const frozenJobs = Object.freeze(jobs.map((job) => Object.freeze({ ...job })));
    const before = JSON.stringify({ events, jobs: frozenJobs });
    expect(estimateMonthlyShiftIncome("2026-12", events, frozenJobs).totalAmount).toBe(2475);
    expect(JSON.stringify({ events, jobs: frozenJobs })).toBe(before);
  });

  it.each(["2026-00", "2026-13", "2026-2", "invalid"])("不正な対象月%sでRangeErrorを返す", (month) => {
    expect(() => estimateMonthlyShiftIncome(month, [], jobs)).toThrow(RangeError);
  });

  it("非有限の倍率・時給ではNaNを返さない", () => {
    expect(() => estimateMonthlyShiftIncome("2026-12", [], jobs, NaN)).toThrow(RangeError);
    expect(() => estimateMonthlyShiftIncome("2026-12", [shift(1)], [{ ...jobs[0], hourly_wage: NaN }]))
      .toThrow(RangeError);
  });
});
