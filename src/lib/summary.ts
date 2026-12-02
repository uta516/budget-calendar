// 画面がそのまま表示できる数字をまとめる関数（データの読み込み ＋ budget.ts の計算）
// "use client" のコンポーネントから呼ぶこと（データの関数がブラウザ用クライアントを使うため）
//
// 計算は src/lib/budget.ts の関数を使う。
// budget.ts に無い小さな計算は、このファイルの「budget.ts に無い計算」にまとめてある
// （計算担当に budget.ts へ移してテストを付けてもらう予定）。

import {
  allocateDailyBudget,
  categoryLeft,
  freeMoney,
  monthLeft,
  weekBudget,
  weekLeft,
  type DailyBudgetPlan,
} from "./budget";
// vitest には "@/" の設定が無いので、テストから読めるよう相対パスで import する
import {
  getCategories,
  getEvents,
  getExpenses,
  getFixedCosts,
  getGoal,
  getIncomes,
  type Category,
  type Event,
  type EventKind,
  type Expense,
  type FixedCost,
  type Goal,
  type Income,
  type DataClient,
} from "./supabase";
import { getShiftIncome, type ShiftIncomeSummary } from "./supabase/shifts";
import { NON_SPENDING_KINDS } from "./supabase/eventActualsCore";
import { getExpensesForEvents } from "./supabase/linkedExpenses";
import { isMonth, nextMonth, toJstDate } from "./supabase/month";

// ───────── 戻り値の型 ─────────

export type DayGuide = {
  /** "2026-11-18" */
  date: string;
  /** "月"〜"日" */
  weekday: string;
  isToday: boolean;
  /** 今日より前の日 */
  isPast: boolean;
  /** 今日と同じ月の日か（月をまたぐ週で、前後の月の日は false） */
  inMonth: boolean;
  /**
   * その日の目安（円）＝ 普段分（normal）＋ 予定分（planned）。
   * 過ぎた日は null。翌月の日は 0（今日の月の数字だけで計算するため）
   */
  guide: number | null;
  /** その日の普段使いの目安（円）。過ぎた日と翌月の日は null */
  normal: number | null;
  /**
   * その日に予定分として取り分けた額（円）。過ぎた日と翌月の日は null。
   * work・予想0円・記録済み（支出が結びついている）の予定は入れない
   */
  planned: number | null;
  /** その日に使った額（円）。今日の月の日だけ数える */
  spent: number;
  /** その日の予定の予想金額の合計（円）。work や記録済みの予定も含む（目安の planned とは別） */
  plannedAmount: number;
  /** その日の予定の件数 */
  eventCount: number;
};

export type UpcomingEvent = {
  id: number;
  title: string;
  kind: string;
  /** ISO 形式（UTC 表記） */
  startsAt: string;
  /** 日本時間の日付 "2026-11-20" */
  date: string;
  estimatedAmount: number;
};

export type HomeSummary = {
  /** 今日（日本時間）"2026-11-18" */
  today: string;
  /** 今日の月 "2026-11" */
  month: string;
  /** 今月の収入（手入力の収入 ＋ 給料の見込み） */
  incomeTotal: number;
  /** 手入力の収入の合計 */
  manualIncomeTotal: number;
  /** 今月の給料の見込み（バイトの予定から。外れた予定・バイト先があるか・エラーの理由も入る） */
  shiftIncome: ShiftIncomeSummary;
  /** 今月自由に使えるお金（収入は手入力 ＋ 給料の見込み） */
  freeMoney: number;
  /** 今月あと使えるお金 */
  monthLeft: number;
  /** 今週の予算 */
  weekBudget: number;
  /** 今週使った額（今週のうち、今日の月の日の分だけ） */
  weekSpent: number;
  /** 今週あと使えるお金（予定で使う分も込み） */
  weekLeft: number;
  /** 今日の目安（日ごとの目安の今日の分。今日の予定分も込み） */
  todayGuide: number;
  /** 今日〜（日曜と月末の早いほう）の予定で取り分けた額の合計 */
  plannedTotal: number;
  /** 今週あと − plannedTotal（普段使いに回せる残り。マイナスなら0） */
  normalLeft: number;
  /** plannedTotal が今週あとを超えた額（足りない額。超えなければ0） */
  shortage: number;
  /** 月末までに予定で使う見込み（今日以降の予定） */
  plannedUntilMonthEnd: { amount: number; count: number };
  /** 普段使いに回せるお金（今月あと − 予定で使う見込み。マイナスもそのまま） */
  dailyMoney: number;
  /** 今週（月〜日）の日ごとの目安 */
  days: DayGuide[];
  /** これからの予定（今日以降、近い順に最大3件） */
  upcomingEvents: UpcomingEvent[];
};

export type CategorySummary = {
  id: number;
  name: string;
  /** 月の予算 */
  budget: number;
  /** 使った額 */
  spent: number;
  /** 予定で使う額（今日以降・その月の予定の予想金額。予定の種類からカテゴリを決める） */
  planned: number;
  /** そのカテゴリに入った予定（日付の早い順。予想金額が0円の予定は入れない） */
  plannedEvents: PlannedEvent[];
  /** 残り（予算 − 使った額 − 予定の額） */
  left: number;
};

export type PlannedEvent = {
  id: number;
  title: string;
  /** 日本時間の日付 "2026-11-20" */
  date: string;
  /** 予想金額 */
  amount: number;
};

export type GoalSummary = {
  name: string;
  targetAmount: number;
  savedAmount: number;
  /** あといくら（マイナスにはしない） */
  remaining: number;
  /** 月にいくら貯めるか（あといくら ÷ 月数、1円単位で切り上げ） */
  perMonth: number;
};

export type BudgetSummary = {
  /** "2026-11" */
  month: string;
  /** その月の収入合計（手入力の収入 ＋ 給料の見込み） */
  incomeTotal: number;
  /** 手入力の収入の合計 */
  manualIncomeTotal: number;
  /** その月の給料の見込み（バイトの予定から。外れた予定・バイト先があるか・エラーの理由も入る） */
  shiftIncome: ShiftIncomeSummary;
  /** 今月あと使えるお金 */
  monthLeft: number;
  categories: CategorySummary[];
  /** カテゴリなし（カテゴリを削除した）の支出の合計 */
  uncategorizedSpent: number;
  /** 入れるカテゴリが見つからなかった予定（「その他」も無いとき）の予想金額の合計 */
  uncategorizedPlanned: number;
  /** その予定の一覧（日付の早い順） */
  uncategorizedPlannedEvents: PlannedEvent[];
  /** 目標。まだ無ければ null */
  goal: GoalSummary | null;
};

// ───────── 日本時間の日付 ─────────

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

// toJstDate は month.ts にまとめた（これまでどおり summary からも import できる）
export { toJstDate };

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

/** "YYYY-MM-DD" に n 日足す */
function addDays(date: string, n: number): string {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0=日〜6=土 */
function dayOfWeek(date: string): number {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** その週の月曜 */
function mondayOf(date: string): string {
  return addDays(date, -((dayOfWeek(date) + 6) % 7));
}

/** その月の最後の日 */
function monthEndOf(date: string): string {
  const [y, m] = parts(date);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * 日ごとの目安を配る日：今日〜（その週の日曜と、今日の月の月末の早いほう）。
 * 翌月の日は入れない（今日の月の数字だけで計算するため）
 */
export function budgetDays(today: string): string[] {
  const sunday = addDays(mondayOf(today), 6);
  const monthEnd = monthEndOf(today);
  const last = sunday < monthEnd ? sunday : monthEnd;
  const days: string[] = [];
  for (let date = today; date <= last; date = addDays(date, 1)) days.push(date);
  return days;
}

/**
 * allocateDailyBudget に渡す予定（days の日に始まる予定）。次の予定は外す：
 * - 種類が work
 * - 予想金額が0円
 * - 記録済み（recordedEventIds に入っている。支出が1件でも結びついている）
 * 今日すでに終わった予定も、記録されていなければ入れる（時刻は見ない）。
 * 何日もまたぐ予定は、始まる日の分として数える
 */
export function selectBudgetPlans(
  events: readonly Pick<Event, "id" | "kind" | "starts_at" | "estimated_amount">[],
  recordedEventIds: ReadonlySet<number>,
  days: readonly string[],
): DailyBudgetPlan[] {
  const daySet = new Set(days);
  return events
    .filter(
      (e) =>
        !NON_SPENDING_KINDS.includes(e.kind) &&
        e.estimated_amount > 0 &&
        !recordedEventIds.has(e.id),
    )
    .map((e) => ({ date: toJstDate(e.starts_at), amount: e.estimated_amount }))
    .filter((plan) => daySet.has(plan.date));
}


/**
 * budget.ts の関数に渡す Date。日本時間の暦（年・月・日・曜日）を、
 * ブラウザのタイムゾーンに関係なく getFullYear() / getDay() などで読めるようにする
 */
function calendarDate(date: string): Date {
  const [y, m, d] = parts(date);
  return new Date(y, m - 1, d);
}

// ───────── 合計 ─────────

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const sumAmount = (rows: { amount: number }[]) => sum(rows.map((r) => r.amount));

/**
 * 収入 ＝ 手入力の収入 ＋ 給料の見込み（#58）。
 * 手入力の「バイト」などは名前で見分けず、そのまま足す（二重にならないよう、使う人に手入力から外してもらう）
 */
function incomeOf(
  incomes: Pick<Income, "amount">[],
  shiftIncome: Pick<ShiftIncomeSummary, "totalAmount">,
): { manual: number; total: number } {
  const manual = sumAmount(incomes);
  return { manual, total: manual + shiftIncome.totalAmount };
}

// ───────── budget.ts に無い計算（計算担当に移してもらう予定） ─────────

/** 目標の「あといくら」と「月にいくら」 */
export function goalProgress(goal: Pick<Goal, "target_amount" | "saved_amount" | "months">): {
  remaining: number;
  perMonth: number;
} {
  const remaining = Math.max(0, goal.target_amount - goal.saved_amount);
  if (remaining === 0) return { remaining, perMonth: 0 };
  const months = goal.months > 0 ? goal.months : 1;
  return { remaining, perMonth: Math.ceil(remaining / months) };
}

/**
 * 予定の種類 → 予算のカテゴリ名。null は予算に数えない（バイトは出費ではないため）。
 * カテゴリが見つからなければ「その他」、それも無ければカテゴリなし。
 * 計算担当へ：予想の精度を上げるときに見直してほしい対応表
 */
export const KIND_TO_CATEGORY: Record<EventKind, string | null> = {
  drink: "遊び・飲み会",
  fun: "遊び・飲み会",
  meal: "食費",
  trip: "旅行",
  shop: "その他",
  other: "その他",
  work: null,
};

/** 見つからないときに入れるカテゴリ名 */
export const FALLBACK_CATEGORY = "その他";

/** 普段使いに回せるお金（今月あと − 予定で使う見込み。マイナスもそのまま） */
export function dailyMoneyOf(monthLeftAmount: number, plannedAmount: number): number {
  return monthLeftAmount - plannedAmount;
}

// ───────── 組み立て（DB に触らない。テストしやすいように分けてある） ─────────

export type HomeSummaryInput = {
  incomes: Pick<Income, "amount">[];
  /** 今日の月の給料の見込み（getShiftIncome） */
  shiftIncome: ShiftIncomeSummary;
  fixedCosts: Pick<FixedCost, "amount">[];
  goal: Goal | null;
  /** 今日の月の支出 */
  monthExpenses: Pick<Expense, "amount" | "spent_on">[];
  /** 今週の月曜の月・今日の月・来月の予定（重なりは除いてある） */
  events: Event[];
  /** 記録済みの予定の id（支出が1件でも結びついている。支出の日付が別の月でも入る） */
  recordedEventIds: ReadonlySet<number>;
};

/** 読み込んだデータからホーム画面の数字を作る。today は日本時間の "YYYY-MM-DD" */
export function buildHomeSummary(input: HomeSummaryInput, today: string): HomeSummary {
  const month = today.slice(0, 7);
  const todayDate = calendarDate(today);

  const saving = input.goal ? goalProgress(input.goal).perMonth : 0;
  const income = incomeOf(input.incomes, input.shiftIncome);
  const free = freeMoney(income.total, sumAmount(input.fixedCosts), saving);
  const monthLeftAmount = monthLeft(free, sumAmount(input.monthExpenses));

  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const weekSpent = sumAmount(
    input.monthExpenses.filter((e) => e.spent_on >= monday && e.spent_on <= sunday),
  );
  const weekly = weekBudget(free, todayDate);
  const weekLeftAmount = weekLeft(weekly, weekSpent);

  // 今日〜（日曜と月末の早いほう）に、予定分を取り分けてから残りを配る
  const targetDays = budgetDays(today);
  const allocation = allocateDailyBudget(
    targetDays,
    weekLeftAmount,
    selectBudgetPlans(input.events, input.recordedEventIds, targetDays),
  );
  const dailyByDate = new Map(allocation.daily.map((d) => [d.date, d]));
  const guide = dailyByDate.get(today)?.guide ?? 0;

  // 予定は日本時間の日付で扱う
  const events = input.events
    .map((e) => ({ event: e, date: toJstDate(e.starts_at) }))
    .sort((a, b) => Date.parse(a.event.starts_at) - Date.parse(b.event.starts_at));
  const fromToday = events.filter((e) => e.date >= today);

  const plannedThisMonth = fromToday.filter((e) => e.date.startsWith(month));
  const plannedAmount = sum(plannedThisMonth.map((e) => e.event.estimated_amount));

  const days: DayGuide[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const inMonth = date.startsWith(month);
    const isPast = date < today;
    const dayEvents = events.filter((e) => e.date === date);
    // 今日以降の今日の月の日は allocation にある。過ぎた日は null、翌月の日は目安0
    const allocated = dailyByDate.get(date);
    return {
      date,
      weekday: WEEKDAYS[dayOfWeek(date)],
      isToday: date === today,
      isPast,
      inMonth,
      guide: isPast ? null : (allocated?.guide ?? 0),
      normal: allocated?.normal ?? null,
      planned: allocated?.planned ?? null,
      spent: inMonth
        ? sumAmount(input.monthExpenses.filter((e) => e.spent_on === date))
        : 0,
      plannedAmount: sum(dayEvents.map((e) => e.event.estimated_amount)),
      eventCount: dayEvents.length,
    };
  });

  return {
    today,
    month,
    incomeTotal: income.total,
    manualIncomeTotal: income.manual,
    shiftIncome: input.shiftIncome,
    freeMoney: free,
    monthLeft: monthLeftAmount,
    weekBudget: weekly,
    weekSpent,
    weekLeft: weekLeftAmount,
    todayGuide: guide,
    plannedTotal: allocation.plannedTotal,
    normalLeft: allocation.normalLeft,
    shortage: allocation.shortage,
    plannedUntilMonthEnd: { amount: plannedAmount, count: plannedThisMonth.length },
    dailyMoney: dailyMoneyOf(monthLeftAmount, plannedAmount),
    days,
    upcomingEvents: fromToday.slice(0, 3).map(({ event, date }) => ({
      id: event.id,
      title: event.title,
      kind: event.kind,
      startsAt: event.starts_at,
      date,
      estimatedAmount: event.estimated_amount,
    })),
  };
}

export type BudgetSummaryInput = {
  incomes: Pick<Income, "amount">[];
  /** その月の給料の見込み（getShiftIncome） */
  shiftIncome: ShiftIncomeSummary;
  fixedCosts: Pick<FixedCost, "amount">[];
  goal: Goal | null;
  categories: Pick<Category, "id" | "name" | "monthly_budget">[];
  /** その月の支出 */
  expenses: Pick<Expense, "amount" | "category_id">[];
  /** その月の予定 */
  events: Pick<Event, "id" | "title" | "kind" | "starts_at" | "estimated_amount">[];
};

/**
 * 読み込んだデータから予算画面の数字を作る。
 * today は日本時間の "YYYY-MM-DD"（予定は今日以降のものだけ数える）
 */
export function buildBudgetSummary(
  input: BudgetSummaryInput,
  month: string,
  today: string,
): BudgetSummary {
  const progress = input.goal ? goalProgress(input.goal) : null;
  const income = incomeOf(input.incomes, input.shiftIncome);
  const free = freeMoney(income.total, sumAmount(input.fixedCosts), progress?.perMonth ?? 0);

  // 予定 → カテゴリ（今日以降・その月・予想金額が1円以上・work 以外）
  const byName = new Map(input.categories.map((c) => [c.name, c.id]));
  const fallbackId = byName.get(FALLBACK_CATEGORY);
  const plannedByCategory = new Map<number, PlannedEvent[]>();
  const uncategorizedPlannedEvents: PlannedEvent[] = [];

  const targets = input.events
    .map((e) => ({ event: e, date: toJstDate(e.starts_at) }))
    .filter(({ event, date }) => date >= today && date.startsWith(month) && event.estimated_amount > 0)
    .sort((a, b) => Date.parse(a.event.starts_at) - Date.parse(b.event.starts_at));

  for (const { event, date } of targets) {
    const name =
      event.kind in KIND_TO_CATEGORY
        ? KIND_TO_CATEGORY[event.kind as EventKind]
        : FALLBACK_CATEGORY; // 決まっていない種類は「その他」と同じ扱い
    if (name === null) continue; // バイトなどは数えない
    const planned = { id: event.id, title: event.title, date, amount: event.estimated_amount };
    const categoryId = byName.get(name) ?? fallbackId;
    if (categoryId === undefined) {
      uncategorizedPlannedEvents.push(planned);
    } else {
      plannedByCategory.set(categoryId, [...(plannedByCategory.get(categoryId) ?? []), planned]);
    }
  }

  const categoryIds = new Set(input.categories.map((c) => c.id));
  const categories: CategorySummary[] = input.categories.map((c) => {
    const spent = sumAmount(input.expenses.filter((e) => e.category_id === c.id));
    const plannedEvents = plannedByCategory.get(c.id) ?? [];
    const planned = sumAmount(plannedEvents);
    return {
      id: c.id,
      name: c.name,
      budget: c.monthly_budget,
      spent,
      planned,
      plannedEvents,
      left: categoryLeft(c.monthly_budget, spent + planned),
    };
  });

  return {
    month,
    incomeTotal: income.total,
    manualIncomeTotal: income.manual,
    shiftIncome: input.shiftIncome,
    monthLeft: monthLeft(free, sumAmount(input.expenses)),
    categories,
    uncategorizedSpent: sumAmount(
      input.expenses.filter((e) => e.category_id === null || !categoryIds.has(e.category_id)),
    ),
    uncategorizedPlanned: sumAmount(uncategorizedPlannedEvents),
    uncategorizedPlannedEvents,
    goal:
      input.goal && progress
        ? {
            name: input.goal.name,
            targetAmount: input.goal.target_amount,
            savedAmount: input.goal.saved_amount,
            remaining: progress.remaining,
            perMonth: progress.perMonth,
          }
        : null,
  };
}

// ───────── 画面から呼ぶ関数 ─────────

/**
 * ホーム画面の数字。today を省略したら今（日本時間で日付を決める）。
 * client は、サーバー（API）から呼ぶときだけサーバー用の Supabase クライアントを渡す。画面からは省略する
 */
export async function getHomeSummary(
  today: Date = new Date(),
  client?: DataClient,
): Promise<HomeSummary> {
  const todayStr = toJstDate(today);
  const month = todayStr.slice(0, 7);
  // 今週の月曜が前の月なら、その月の予定も読む（日ごとの予定の件数のため）
  const months = [...new Set([mondayOf(todayStr).slice(0, 7), month, nextMonth(month)])];

  const [incomes, shiftIncome, fixedCosts, goal, monthExpenses, eventLists] = await Promise.all([
    getIncomes(client),
    getShiftIncome(month, client),
    getFixedCosts(client),
    getGoal(client),
    getExpenses(month, client),
    Promise.all(months.map((m) => getEvents(m, client))),
  ]);

  // 目安に取り分ける日の予定だけ、記録済みか（支出が結びついているか）を調べる
  const events = eventLists.flat();
  const targetDays = new Set(budgetDays(todayStr));
  const linked = await getExpensesForEvents(
    events.filter((e) => targetDays.has(toJstDate(e.starts_at))).map((e) => e.id),
    client,
  );
  const recordedEventIds = new Set(
    linked.map((e) => e.event_id).filter((id): id is number => id !== null),
  );

  return buildHomeSummary(
    { incomes, shiftIncome, fixedCosts, goal, monthExpenses, events, recordedEventIds },
    todayStr,
  );
}

/** 予算画面の数字。month（"2026-11"）を省略したら今月（日本時間） */
export async function getBudgetSummary(month?: string): Promise<BudgetSummary> {
  const today = toJstDate(new Date());
  const target = month ?? today.slice(0, 7);
  if (!isMonth(target)) {
    throw new Error("月は \"2026-11\" の形で指定してください");
  }

  const [incomes, shiftIncome, fixedCosts, goal, categories, expenses, events] = await Promise.all([
    getIncomes(),
    getShiftIncome(target),
    getFixedCosts(),
    getGoal(),
    getCategories(),
    getExpenses(target),
    getEvents(target),
  ]);

  return buildBudgetSummary(
    { incomes, shiftIncome, fixedCosts, goal, categories, expenses, events },
    target,
    today,
  );
}
