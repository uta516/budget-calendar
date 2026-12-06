import { describe, expect, it } from "vitest";
import {
  budgetDays,
  buildBudgetSummary,
  buildHomeSummary,
  selectBudgetPlans,
  selectEstimatedSpending,
  type BudgetSummaryInput,
  type HomeSummaryInput,
} from "./summary";
import type { Event } from "./supabase";
import { buildShiftIncome, type ShiftIncomeSummary } from "./supabase/shifts";

let nextId = 1;
/** テスト用の予定。startsAt は日本時間で書く */
function event(startsAt: string, kind: string, amount: number, id = nextId++): Event {
  return {
    id,
    title: `予定${id}`,
    kind,
    starts_at: new Date(startsAt).toISOString(),
    ends_at: null,
    estimated_amount: amount,
    google_event_id: null,
    job_id: null,
    user_id: "u",
  };
}

/** テスト用の給料の見込み（合計だけ。error を渡すとエラーのときの形） */
function shiftIncome(totalAmount: number, error: string | null = null): ShiftIncomeSummary {
  return { month: "2026-11", totalAmount, jobs: [], shifts: [], excluded: [], hasJobs: true, error };
}

describe("budgetDays（日ごとの目安を配る日）", () => {
  it("週の途中：今日〜日曜", () => {
    expect(budgetDays("2026-11-25")).toEqual([
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
  });

  it("日曜：今日だけ", () => {
    expect(budgetDays("2026-11-29")).toEqual(["2026-11-29"]);
  });

  it("月末の週：月末で止める（翌月の日は入れない）", () => {
    expect(budgetDays("2026-11-30")).toEqual(["2026-11-30"]);
    expect(budgetDays("2026-12-28")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
    ]);
  });

  it("月の初めの週（月曜が前の月）：今日〜日曜", () => {
    expect(budgetDays("2027-01-01")).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
  });
});

describe("selectBudgetPlans（予定分として取り分ける予定）", () => {
  const days = ["2026-11-25", "2026-11-26", "2026-11-27"];

  it("days の日に始まる予定を、日本時間の日付と予想金額にする", () => {
    const plans = selectBudgetPlans(
      [
        event("2026-11-26T19:00:00+09:00", "drink", 4000),
        // UTC では 11/26 だが、日本時間では 11/27
        event("2026-11-27T00:30:00+09:00", "meal", 1500),
      ],
      new Set(),
      days,
    );
    expect(plans).toEqual([
      { date: "2026-11-26", amount: 4000 },
      { date: "2026-11-27", amount: 1500 },
    ]);
  });

  it("work・予想0円・記録済みの予定は外す", () => {
    const recorded = event("2026-11-26T12:00:00+09:00", "meal", 1500);
    const plans = selectBudgetPlans(
      [
        event("2026-11-26T09:00:00+09:00", "work", 5000),
        event("2026-11-26T10:00:00+09:00", "other", 0),
        recorded,
        event("2026-11-26T19:00:00+09:00", "fun", 3000),
      ],
      new Set([recorded.id]),
      days,
    );
    expect(plans).toEqual([{ date: "2026-11-26", amount: 3000 }]);
  });

  it("今日すでに終わった予定も、記録されていなければ入れる（時刻は見ない）", () => {
    const plans = selectBudgetPlans(
      [event("2026-11-25T00:00:00+09:00", "meal", 800)],
      new Set(),
      days,
    );
    expect(plans).toEqual([{ date: "2026-11-25", amount: 800 }]);
  });

  it("days の外（過ぎた日・日曜より後・翌月）の予定は入れない", () => {
    const plans = selectBudgetPlans(
      [
        event("2026-11-24T19:00:00+09:00", "drink", 4000),
        event("2026-11-28T19:00:00+09:00", "drink", 4000),
        event("2026-12-01T19:00:00+09:00", "drink", 4000),
      ],
      new Set(),
      days,
    );
    expect(plans).toEqual([]);
  });

  it("記録済みかは id だけで決める（支出の日付が別の月でも外す）", () => {
    const e = event("2026-11-26T19:00:00+09:00", "drink", 4000);
    // 呼び出し側（getHomeSummary）は、支出の日付を見ずに event_id から recordedEventIds を作る
    expect(selectBudgetPlans([e], new Set([e.id]), days)).toEqual([]);
  });
});

describe("buildHomeSummary（予定分を取り分けた日ごとの目安）", () => {
  // 自由に使えるお金 30,000円 → 11月（30日）の今週の予算 7,000円
  function input(over: Partial<HomeSummaryInput> = {}): HomeSummaryInput {
    return {
      incomes: [{ amount: 30000 }],
      shiftIncome: shiftIncome(0),
      fixedCosts: [],
      goal: null,
      monthExpenses: [{ amount: 1000, spent_on: "2026-11-24" }],
      events: [],
      recordedEventIds: new Set(),
      ...over,
    };
  }

  it("予定が無ければ、今週あとを今日〜日曜で均等に配る", () => {
    const home = buildHomeSummary(input(), "2026-11-25");
    expect(home.weekBudget).toBe(7000);
    expect(home.weekLeft).toBe(6000);
    // 6,000 ÷ 5日 = 1,200
    expect(home.todayGuide).toBe(1200);
    expect(home.plannedTotal).toBe(0);
    expect(home.normalLeft).toBe(6000);
    expect(home.shortage).toBe(0);
  });

  it("収入は、手入力の収入 ＋ 給料の見込み", () => {
    // 手入力 15,000円 ＋ 給料の見込み 15,000円 ＝ 30,000円 → 予定が無いときと同じ数字
    const home = buildHomeSummary(
      input({ incomes: [{ amount: 15000 }], shiftIncome: shiftIncome(15000) }),
      "2026-11-25",
    );
    expect(home.manualIncomeTotal).toBe(15000);
    expect(home.incomeTotal).toBe(30000);
    expect(home.freeMoney).toBe(30000);
    expect(home.weekBudget).toBe(7000);
    expect(home.todayGuide).toBe(1200);
    expect(home.shiftIncome.totalAmount).toBe(15000);
  });

  it("給料の見込みがエラーでも止まらず、手入力の収入だけで計算し、理由を返す", () => {
    // 時給が数でない → buildShiftIncome がエラーを受け止めて、合計0円・error ありの形にする
    const failed = buildShiftIncome(
      "2026-11",
      [
        {
          id: 1,
          title: "カフェ",
          kind: "work",
          starts_at: "2026-11-26T01:00:00+00:00",
          ends_at: "2026-11-26T06:00:00+00:00",
          job_id: 1,
        },
      ],
      [{ id: 1, name: "カフェ", hourly_wage: Number.NaN }],
    );
    const home = buildHomeSummary(input({ shiftIncome: failed }), "2026-11-25");
    expect(home.incomeTotal).toBe(30000);
    expect(home.freeMoney).toBe(30000);
    expect(home.shiftIncome.totalAmount).toBe(0);
    expect(home.shiftIncome.error).toMatch(/^給料の見込みを計算できませんでした/);
  });

  it("予定分を取り分けて、その日の目安に乗せる。今日の目安も変わる", () => {
    const home = buildHomeSummary(
      input({ events: [event("2026-11-27T19:00:00+09:00", "drink", 2000)] }),
      "2026-11-25",
    );
    // 今週あとは予定分込みのまま
    expect(home.weekLeft).toBe(6000);
    expect(home.plannedTotal).toBe(2000);
    expect(home.normalLeft).toBe(4000);
    // (6,000 − 2,000) ÷ 5日 = 800
    expect(home.todayGuide).toBe(800);

    const byDate = Object.fromEntries(home.days.map((d) => [d.date, d]));
    expect(byDate["2026-11-27"]).toMatchObject({ normal: 800, planned: 2000, guide: 2800 });
    expect(byDate["2026-11-25"]).toMatchObject({ normal: 800, planned: 0, guide: 800 });
    // 過ぎた日は null
    expect(byDate["2026-11-23"]).toMatchObject({ guide: null, normal: null, planned: null });
  });

  it("記録済み・work・0円の予定は取り分けない（plannedAmount には入る）", () => {
    const recorded = event("2026-11-26T12:00:00+09:00", "meal", 1500);
    const home = buildHomeSummary(
      input({
        events: [
          recorded,
          event("2026-11-26T09:00:00+09:00", "work", 3000),
          event("2026-11-26T10:00:00+09:00", "other", 0),
        ],
        recordedEventIds: new Set([recorded.id]),
      }),
      "2026-11-25",
    );
    expect(home.plannedTotal).toBe(0);
    expect(home.todayGuide).toBe(1200);
    const day = home.days.find((d) => d.date === "2026-11-26")!;
    expect(day).toMatchObject({ planned: 0, guide: 1200, eventCount: 3, plannedAmount: 4500 });
  });

  it("予定分が今週あとを超えたら shortage に出す", () => {
    const home = buildHomeSummary(
      input({ events: [event("2026-11-26T19:00:00+09:00", "trip", 7000)] }),
      "2026-11-25",
    );
    expect(home.plannedTotal).toBe(7000);
    expect(home.normalLeft).toBe(0);
    expect(home.shortage).toBe(1000);
    expect(home.todayGuide).toBe(0);
    expect(home.days.find((d) => d.date === "2026-11-26")!.guide).toBe(7000);
  });

  it("月末の週：翌月の日は日付だけ出して目安0。翌月の予定は取り分けない", () => {
    const home = buildHomeSummary(
      input({
        monthExpenses: [],
        events: [event("2026-12-02T19:00:00+09:00", "drink", 4000)],
      }),
      "2026-11-30",
    );
    expect(home.days.map((d) => d.date)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(home.plannedTotal).toBe(0);
    // 今週の予算は、月曜〜日曜のうち今日の月（11月）に入る日数分だけ（#68・#53）。
    // 11/30（月）の週で11月の日は1日なので、30,000円 ÷ 30日 × 1日 ＝ 1,000円。それが月末の1日に入る
    expect(home.weekBudget).toBe(1000);
    expect(home.todayGuide).toBe(1000);
    const dec2 = home.days.find((d) => d.date === "2026-12-02")!;
    expect(dec2).toMatchObject({
      inMonth: false,
      guide: 0,
      normal: null,
      planned: null,
      plannedAmount: 4000,
    });
  });
});

describe("buildBudgetSummary（予算画面の収入）", () => {
  const base: BudgetSummaryInput = {
    incomes: [{ amount: 52000 }],
    shiftIncome: shiftIncome(30000),
    fixedCosts: [{ amount: 10000 }],
    goal: null,
    categories: [],
    expenses: [{ amount: 2000, category_id: null }],
    events: [],
    recordedEventIds: new Set(),
  };

  it("incomeTotal は手入力 ＋ 給料の見込み。内訳の手入力の分も返す", () => {
    const budget = buildBudgetSummary(base, "2026-11", "2026-11-25");
    expect(budget.manualIncomeTotal).toBe(52000);
    expect(budget.incomeTotal).toBe(82000);
    // 82,000 − 10,000 − 2,000
    expect(budget.monthLeft).toBe(70000);
    expect(budget.shiftIncome.totalAmount).toBe(30000);
  });

  it("給料の見込みがエラー（0円）なら、手入力の収入だけで計算する", () => {
    const budget = buildBudgetSummary(
      { ...base, shiftIncome: shiftIncome(0, "給料の見込みを計算できませんでした（テスト）") },
      "2026-11",
      "2026-11-25",
    );
    expect(budget.incomeTotal).toBe(52000);
    expect(budget.monthLeft).toBe(40000);
    expect(budget.shiftIncome.error).not.toBeNull();
  });
});

describe("selectEstimatedSpending（記録していない過ぎた予定を予想で数える。#94）", () => {
  it("今月1日〜昨日の予定だけ。今日・明日・先月・来月の予定は入れない", () => {
    const list = selectEstimatedSpending(
      [
        event("2026-11-24T19:00:00+09:00", "drink", 4000, 101),
        event("2026-11-01T12:00:00+09:00", "meal", 800, 102),
        event("2026-11-25T12:00:00+09:00", "meal", 1000, 103), // 今日
        event("2026-11-26T12:00:00+09:00", "meal", 1000, 104), // 明日
        event("2026-10-31T12:00:00+09:00", "meal", 1000, 105), // 先月
        event("2026-12-01T12:00:00+09:00", "meal", 1000, 106), // 来月
      ],
      new Set(),
      "2026-11",
      "2026-11-25",
    );
    expect(list).toEqual([
      { id: 102, title: "予定102", kind: "meal", date: "2026-11-01", amount: 800 },
      { id: 101, title: "予定101", kind: "drink", date: "2026-11-24", amount: 4000 },
    ]);
  });

  it("work・予想0円・記録済みの予定は入れない", () => {
    const list = selectEstimatedSpending(
      [
        event("2026-11-20T09:00:00+09:00", "work", 5000, 111),
        event("2026-11-20T10:00:00+09:00", "other", 0, 112),
        event("2026-11-20T12:00:00+09:00", "meal", 1500, 113),
        event("2026-11-20T19:00:00+09:00", "fun", 3000, 114),
      ],
      new Set([113]),
      "2026-11",
      "2026-11-25",
    );
    expect(list.map((e) => e.id)).toEqual([114]);
  });

  it("日付は日本時間で決める（今日の0:30は今日なので入れない。昨日の23:30は入れる）", () => {
    const list = selectEstimatedSpending(
      [
        event("2026-11-25T00:30:00+09:00", "meal", 1000, 121),
        event("2026-11-24T23:30:00+09:00", "meal", 700, 122),
      ],
      new Set(),
      "2026-11",
      "2026-11-25",
    );
    expect(list.map((e) => e.id)).toEqual([122]);
  });

  it("同じ予定が2回来ても1回だけ数える", () => {
    const e = event("2026-11-20T19:00:00+09:00", "drink", 4000, 131);
    expect(selectEstimatedSpending([e, e], new Set(), "2026-11", "2026-11-25")).toHaveLength(1);
  });

  it("過ぎた月はその月の予定すべて、来月以降は0件", () => {
    const events = [
      event("2026-10-31T19:00:00+09:00", "drink", 4000, 141),
      event("2026-12-01T19:00:00+09:00", "drink", 4000, 142),
    ];
    expect(selectEstimatedSpending(events, new Set(), "2026-10", "2026-11-25").map((e) => e.id)).toEqual([141]);
    expect(selectEstimatedSpending(events, new Set(), "2026-12", "2026-11-25")).toEqual([]);
  });
});

describe("buildHomeSummary（記録していない過ぎた予定を使った分に数える。#94）", () => {
  // 自由に使えるお金 30,000円 → 11月の今週の予算 7,000円。今日は 11/25（水）、今週の月曜は 11/23
  function input(over: Partial<HomeSummaryInput> = {}): HomeSummaryInput {
    return {
      incomes: [{ amount: 30000 }],
      shiftIncome: shiftIncome(0),
      fixedCosts: [],
      goal: null,
      monthExpenses: [{ amount: 1000, spent_on: "2026-11-24" }],
      events: [],
      recordedEventIds: new Set(),
      ...over,
    };
  }

  it("今月あと・今週使った・日ごとの使った額に予想金額が入り、今日の目安も減る", () => {
    const home = buildHomeSummary(
      input({
        events: [
          event("2026-11-24T19:00:00+09:00", "drink", 2000, 201), // 今週
          event("2026-11-10T12:00:00+09:00", "meal", 1000, 202), // 今週より前
        ],
      }),
      "2026-11-25",
    );
    // 30,000 − 支出 1,000 − 予想 3,000
    expect(home.monthLeft).toBe(26000);
    // 支出 1,000 ＋ 今週の予想 2,000
    expect(home.weekSpent).toBe(3000);
    expect(home.weekLeft).toBe(4000);
    // 4,000 ÷ 5日
    expect(home.todayGuide).toBe(800);
    expect(home.estimatedSpent).toEqual({
      amount: 3000,
      count: 2,
      weekAmount: 2000,
      weekCount: 1,
      events: [
        { id: 202, title: "予定202", kind: "meal", date: "2026-11-10", amount: 1000 },
        { id: 201, title: "予定201", kind: "drink", date: "2026-11-24", amount: 2000 },
      ],
    });
    expect(home.days.find((d) => d.date === "2026-11-24")!.spent).toBe(3000);
    // 今月あとが減るので、普段使いに回せるお金も減る
    expect(home.dailyMoney).toBe(26000);
  });

  it("支出を記録して予定に結びつけたら、予想ではなく実際の金額だけを数える（二重に数えない）", () => {
    const home = buildHomeSummary(
      input({
        monthExpenses: [
          { amount: 1000, spent_on: "2026-11-24" },
          { amount: 2500, spent_on: "2026-11-24" }, // 予定201 の実際
        ],
        events: [event("2026-11-24T19:00:00+09:00", "drink", 2000, 201)],
        recordedEventIds: new Set([201]),
      }),
      "2026-11-25",
    );
    expect(home.estimatedSpent.count).toBe(0);
    expect(home.weekSpent).toBe(3500);
    expect(home.monthLeft).toBe(26500);
  });

  it("今日の予定は使った分に入れず、今日の目安に取り分けるだけ", () => {
    const home = buildHomeSummary(
      input({ events: [event("2026-11-25T12:00:00+09:00", "meal", 1000, 211)] }),
      "2026-11-25",
    );
    expect(home.estimatedSpent.count).toBe(0);
    expect(home.weekSpent).toBe(1000);
    expect(home.plannedTotal).toBe(1000);
    // (6,000 − 1,000) ÷ 5日 ＋ 1,000
    expect(home.todayGuide).toBe(2000);

    // 日付が変わると、使った分として数える
    const tomorrow = buildHomeSummary(
      input({ events: [event("2026-11-25T12:00:00+09:00", "meal", 1000, 211)] }),
      "2026-11-26",
    );
    expect(tomorrow.estimatedSpent.amount).toBe(1000);
    expect(tomorrow.weekSpent).toBe(2000);
    expect(tomorrow.plannedTotal).toBe(0);
  });

  it("月末までの予定の見込みに、work・予想0円・記録済みの予定は入れない", () => {
    const home = buildHomeSummary(
      input({
        events: [
          event("2026-11-27T19:00:00+09:00", "drink", 3000, 221),
          event("2026-11-27T09:00:00+09:00", "work", 5000, 222),
          event("2026-11-28T10:00:00+09:00", "other", 0, 223),
          event("2026-11-28T12:00:00+09:00", "meal", 1500, 224), // 記録済み
        ],
        recordedEventIds: new Set([224]),
      }),
      "2026-11-25",
    );
    expect(home.plannedUntilMonthEnd).toEqual({ amount: 3000, count: 1 });
    // 29,000 − 3,000
    expect(home.dailyMoney).toBe(26000);
    // これからの予定の一覧（近い順に最大3件）は、今までどおり work・0円・記録済みも出す
    expect(home.upcomingEvents.map((e) => e.id)).toEqual([222, 221, 223]);
  });

  it("月をまたぐ週：前の月の日の予定は数えない（今日の月の数字だけで計算する）", () => {
    // 12/2（水）。今週の月曜は 11/30。12月の今週の予算は 30,000 ÷ 31 × 6日 → 5,800円
    const home = buildHomeSummary(
      input({
        monthExpenses: [],
        events: [
          event("2026-11-30T19:00:00+09:00", "drink", 4000, 231),
          event("2026-12-01T19:00:00+09:00", "meal", 1000, 232),
        ],
      }),
      "2026-12-02",
    );
    expect(home.estimatedSpent).toMatchObject({ amount: 1000, count: 1, weekAmount: 1000, weekCount: 1 });
    expect(home.weekSpent).toBe(1000);
    expect(home.days.find((d) => d.date === "2026-11-30")!.spent).toBe(0);
    expect(home.days.find((d) => d.date === "2026-12-01")!.spent).toBe(1000);
  });
});

describe("buildBudgetSummary（記録していない過ぎた予定をカテゴリの使った額に入れる。#94）", () => {
  const categories = [
    { id: 1, name: "食費", monthly_budget: 10000 },
    { id: 2, name: "遊び・飲み会", monthly_budget: 8000 },
    { id: 3, name: "その他", monthly_budget: 5000 },
  ];
  function input(over: Partial<BudgetSummaryInput> = {}): BudgetSummaryInput {
    return {
      incomes: [{ amount: 50000 }],
      shiftIncome: shiftIncome(0),
      fixedCosts: [],
      goal: null,
      categories,
      expenses: [{ amount: 500, category_id: 1 }],
      events: [],
      recordedEventIds: new Set(),
      ...over,
    };
  }

  it("予定の種類から KIND_TO_CATEGORY でカテゴリを決め、使った額（spent）と残りに入れる", () => {
    const budget = buildBudgetSummary(
      input({
        events: [
          event("2026-11-10T12:00:00+09:00", "meal", 1000, 301),
          event("2026-11-20T19:00:00+09:00", "drink", 3000, 302),
          event("2026-11-21T15:00:00+09:00", "shop", 700, 303),
          event("2026-11-22T09:00:00+09:00", "work", 5000, 304),
          event("2026-11-27T19:00:00+09:00", "fun", 2000, 305), // これから
        ],
      }),
      "2026-11",
      "2026-11-25",
    );
    const byName = Object.fromEntries(budget.categories.map((c) => [c.name, c]));
    expect(byName["食費"]).toMatchObject({ spent: 1500, estimated: 1000, planned: 0, left: 8500 });
    expect(byName["食費"].estimatedEvents).toEqual([
      { id: 301, title: "予定301", date: "2026-11-10", amount: 1000 },
    ]);
    expect(byName["遊び・飲み会"]).toMatchObject({ spent: 3000, estimated: 3000, planned: 2000, left: 3000 });
    expect(byName["その他"]).toMatchObject({ spent: 700, estimated: 700, left: 4300 });
    // 50,000 − 支出 500 − 予想 4,700（work は入れない）
    expect(budget.monthLeft).toBe(44800);
    expect(budget.estimatedSpent).toMatchObject({ amount: 4700, count: 3, weekAmount: 0, weekCount: 0 });
    expect(budget.estimatedSpent.events.map((e) => e.id)).toEqual([301, 302, 303]);
  });

  it("記録済みの予定は、過ぎた予定でもこれからの予定でも予想を数えない（実際の支出だけ）", () => {
    const budget = buildBudgetSummary(
      input({
        expenses: [
          { amount: 1200, category_id: 1 }, // 予定311 の実際
          { amount: 900, category_id: 1 }, // 予定312 の実際（今日以降の予定を先に記録）
        ],
        events: [
          event("2026-11-10T12:00:00+09:00", "meal", 1000, 311),
          event("2026-11-28T12:00:00+09:00", "meal", 1500, 312),
        ],
        recordedEventIds: new Set([311, 312]),
      }),
      "2026-11",
      "2026-11-25",
    );
    const food = budget.categories.find((c) => c.name === "食費")!;
    expect(food).toMatchObject({ spent: 2100, estimated: 0, planned: 0, left: 7900 });
    expect(budget.estimatedSpent.count).toBe(0);
    expect(budget.monthLeft).toBe(47900);
  });

  it("「その他」も無ければ、カテゴリなしの使った額に入れる", () => {
    const budget = buildBudgetSummary(
      input({
        categories: [{ id: 1, name: "食費", monthly_budget: 10000 }],
        expenses: [{ amount: 300, category_id: null }],
        events: [event("2026-11-20T19:00:00+09:00", "trip", 6000, 321)],
      }),
      "2026-11",
      "2026-11-25",
    );
    expect(budget.uncategorizedEstimated).toBe(6000);
    expect(budget.uncategorizedSpent).toBe(6300);
    expect(budget.uncategorizedEstimatedEvents.map((e) => e.id)).toEqual([321]);
  });

  it("過ぎた月は月全体、来月以降は数えない", () => {
    const events = [event("2026-10-30T19:00:00+09:00", "drink", 4000, 331)];
    const october = buildBudgetSummary(input({ expenses: [], events }), "2026-10", "2026-11-25");
    expect(october.estimatedSpent.amount).toBe(4000);
    expect(october.monthLeft).toBe(46000);

    const december = buildBudgetSummary(
      input({ expenses: [], events: [event("2026-12-03T19:00:00+09:00", "drink", 4000, 332)] }),
      "2026-12",
      "2026-11-25",
    );
    expect(december.estimatedSpent.count).toBe(0);
    expect(december.categories.find((c) => c.name === "遊び・飲み会")!.planned).toBe(4000);
  });
});
