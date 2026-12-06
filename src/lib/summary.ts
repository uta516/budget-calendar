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
  type Expense,
  type FixedCost,
  type Goal,
  type Income,
  type DataClient,
} from "./supabase";
import { getShiftIncome, type ShiftIncomeSummary } from "./supabase/shifts";
import { NON_SPENDING_KINDS } from "./supabase/eventActualsCore";
import {
  categoryIdForKind,
  FALLBACK_CATEGORY,
  KIND_TO_CATEGORY,
} from "./supabase/eventCategory";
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
  /**
   * その日に使った額（円）。今日の月の日だけ数える。
   * 記録していない過ぎた予定の予想金額（estimatedSpent）も入る（#94）
   */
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

/** 記録していない過ぎた予定（予想金額で「使った分」に数えている。#94） */
export type EstimatedEvent = {
  id: number;
  title: string;
  kind: string;
  /** 日本時間の日付 "2026-11-20" */
  date: string;
  /** 予想金額（使った分として数えている額） */
  amount: number;
};

/**
 * 予想金額で「使った分」に数えている予定のまとめ（#94）。
 * 対象：その月の1日〜昨日に始まった予定で、work でも予想0円でもなく、支出が1件も結びついていないもの。
 * 支出を記録して予定に結びつけると、ここから外れて実際の金額だけになる
 */
export type EstimatedSpending = {
  /** 予想で数えている金額の合計 */
  amount: number;
  /** 件数 */
  count: number;
  /** そのうち今週（月曜〜昨日のうち今日の月の日）の分の合計。予算画面では 0 */
  weekAmount: number;
  /** そのうち今週の分の件数。予算画面では 0 */
  weekCount: number;
  /** 予定の一覧（日付の早い順） */
  events: EstimatedEvent[];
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
  /** 今月あと使えるお金（記録していない過ぎた予定の予想金額も引いてある） */
  monthLeft: number;
  /** 今週の予算 */
  weekBudget: number;
  /** 今週使った額（今週のうち、今日の月の日の分だけ。記録していない過ぎた予定の予想金額も入る） */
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
  /** 月末までに予定で使う見込み（今日以降の予定。work・予想0円・記録済みは入れない） */
  plannedUntilMonthEnd: { amount: number; count: number };
  /** 普段使いに回せるお金（今月あと − 予定で使う見込み。マイナスもそのまま） */
  dailyMoney: number;
  /** 記録していない過ぎた予定を予想金額で数えている分（今月。今週の分も入る） */
  estimatedSpent: EstimatedSpending;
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
  /** 使った額（支出 ＋ 記録していない過ぎた予定の予想金額 estimated） */
  spent: number;
  /** spent のうち、記録していない過ぎた予定を予想金額で数えた分（#94） */
  estimated: number;
  /** その予定（日付の早い順） */
  estimatedEvents: PlannedEvent[];
  /**
   * 予定で使う額（今日以降・その月の予定の予想金額。予定の種類からカテゴリを決める。
   * 記録済み（支出が結びついている）の予定は入れない）
   */
  planned: number;
  /** そのカテゴリに入った予定（日付の早い順。予想金額が0円・記録済みの予定は入れない） */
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
  /** その月あと使えるお金（記録していない過ぎた予定の予想金額も引いてある） */
  monthLeft: number;
  categories: CategorySummary[];
  /**
   * カテゴリなし（カテゴリを削除した）の支出の合計 ＋
   * 入れるカテゴリが見つからなかった（「その他」も無い）記録していない過ぎた予定の予想金額
   */
  uncategorizedSpent: number;
  /** uncategorizedSpent のうち、予想金額で数えた分 */
  uncategorizedEstimated: number;
  /** その予定の一覧（日付の早い順） */
  uncategorizedEstimatedEvents: PlannedEvent[];
  /** 入れるカテゴリが見つからなかった予定（「その他」も無いとき）の予想金額の合計 */
  uncategorizedPlanned: number;
  /** その予定の一覧（日付の早い順） */
  uncategorizedPlannedEvents: PlannedEvent[];
  /** 目標。まだ無ければ null */
  goal: GoalSummary | null;
  /**
   * 記録していない過ぎた予定を予想金額で数えている分（その月。過ぎた月は月全体、来月以降は0件）。
   * weekAmount・weekCount は 0
   */
  estimatedSpent: EstimatedSpending;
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
    .filter((e) => isUnrecordedSpending(e, recordedEventIds))
    .map((e) => ({ date: toJstDate(e.starts_at), amount: e.estimated_amount }))
    .filter((plan) => daySet.has(plan.date));
}

/**
 * 予想金額で数える予定か：work でも予想0円でもなく、記録済み（支出が1件でも結びついている）でもない。
 * 予定分の取り分け・予定で使う見込み・予想で数える使った分（#94）で同じ決まりを使う
 */
export function isUnrecordedSpending(
  event: Pick<Event, "id" | "kind" | "estimated_amount">,
  recordedEventIds: ReadonlySet<number>,
): boolean {
  return (
    !NON_SPENDING_KINDS.includes(event.kind) &&
    event.estimated_amount > 0 &&
    !recordedEventIds.has(event.id)
  );
}

/**
 * 記録していない過ぎた予定（#94）：month の1日〜昨日（today より前）に始まった予定のうち、
 * isUnrecordedSpending に当てはまるもの。予想金額を「使った分」として数える。
 * 今日の予定は入れない（記録するまで今日の目安で取り分けているので、日付が変わってから数える）。
 * 何日もまたぐ予定は始まる日の分。同じ id が2回来ても1回だけ数える。日付の早い順
 */
export function selectEstimatedSpending(
  events: readonly Pick<Event, "id" | "title" | "kind" | "starts_at" | "estimated_amount">[],
  recordedEventIds: ReadonlySet<number>,
  month: string,
  today: string,
): EstimatedEvent[] {
  const seen = new Set<number>();
  return events
    .filter((e) => {
      if (seen.has(e.id)) return false;
      seen.add(e.id);
      const date = toJstDate(e.starts_at);
      return date.startsWith(month) && date < today && isUnrecordedSpending(e, recordedEventIds);
    })
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id - b.id)
    .map((e) => ({
      id: e.id,
      title: e.title,
      kind: e.kind,
      date: toJstDate(e.starts_at),
      amount: e.estimated_amount,
    }));
}

/** EstimatedSpending にまとめる。weekFrom を渡すと、その日以降の分を weekAmount・weekCount に入れる */
function estimatedSpendingOf(events: EstimatedEvent[], weekFrom?: string): EstimatedSpending {
  const week = weekFrom === undefined ? [] : events.filter((e) => e.date >= weekFrom);
  return {
    amount: sumAmount(events),
    count: events.length,
    weekAmount: sumAmount(week),
    weekCount: week.length,
    events,
  };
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

// 予定の種類 → カテゴリの対応表（KIND_TO_CATEGORY）と決め方は supabase/eventCategory.ts に移した
// （支出の記録でも同じ決まりを使うため）。これまでどおり summary からも import できる
export { KIND_TO_CATEGORY, FALLBACK_CATEGORY };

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
  /**
   * 記録済みの予定の id（支出が1件でも結びついている。支出の日付が別の月でも入る）。
   * 今日の月の予定はすべて調べてあること（過ぎた予定を予想で数えるか・予定で使う見込みに入れるかに使う）
   */
  recordedEventIds: ReadonlySet<number>;
};

/** 読み込んだデータからホーム画面の数字を作る。today は日本時間の "YYYY-MM-DD" */
export function buildHomeSummary(input: HomeSummaryInput, today: string): HomeSummary {
  const month = today.slice(0, 7);
  const todayDate = calendarDate(today);
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);

  // 記録していない過ぎた予定（今月1日〜昨日）は、予想金額を使った分として数える（#94）
  const estimated = estimatedSpendingOf(
    selectEstimatedSpending(input.events, input.recordedEventIds, month, today),
    monday,
  );
  const estimatedOn = (date: string) =>
    sumAmount(estimated.events.filter((e) => e.date === date));

  const saving = input.goal ? goalProgress(input.goal).perMonth : 0;
  const income = incomeOf(input.incomes, input.shiftIncome);
  const free = freeMoney(income.total, sumAmount(input.fixedCosts), saving);
  const monthLeftAmount = monthLeft(free, sumAmount(input.monthExpenses) + estimated.amount);

  const weekSpent =
    sumAmount(input.monthExpenses.filter((e) => e.spent_on >= monday && e.spent_on <= sunday)) +
    estimated.weekAmount;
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

  // 月末までに予定で使う見込み：work・予想0円・記録済み（支出はもう今月あとから引いてある）は入れない
  const plannedThisMonth = fromToday.filter(
    (e) => e.date.startsWith(month) && isUnrecordedSpending(e.event, input.recordedEventIds),
  );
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
        ? sumAmount(input.monthExpenses.filter((e) => e.spent_on === date)) + estimatedOn(date)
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
    estimatedSpent: estimated,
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
  /** その月の予定のうち、記録済みの id（支出が1件でも結びついている。支出の日付が別の月でも入る） */
  recordedEventIds: ReadonlySet<number>;
};

/** 予定をカテゴリごとに分ける（カテゴリが見つからない予定は uncategorized、work などは入れない） */
function groupByCategory(
  events: { event: Pick<Event, "id" | "title" | "kind">; date: string; amount: number }[],
  byName: ReadonlyMap<string, number>,
): { byCategory: Map<number, PlannedEvent[]>; uncategorized: PlannedEvent[] } {
  const byCategory = new Map<number, PlannedEvent[]>();
  const uncategorized: PlannedEvent[] = [];
  for (const { event, date, amount } of events) {
    const categoryId = categoryIdForKind(event.kind, byName);
    if (categoryId === null) continue; // バイトなどは数えない
    const item = { id: event.id, title: event.title, date, amount };
    if (categoryId === undefined) uncategorized.push(item);
    else byCategory.set(categoryId, [...(byCategory.get(categoryId) ?? []), item]);
  }
  return { byCategory, uncategorized };
}

/**
 * 読み込んだデータから予算画面の数字を作る。
 * today は日本時間の "YYYY-MM-DD"。
 * - 今日以降の予定は「予定で使う額」（planned）に入れる
 * - 昨日までの予定で記録していないものは、予想金額を「使った額」（spent）に入れる（#94）
 * どちらも work・予想0円・記録済みの予定は入れない（記録済みは実際の支出だけを数える）
 */
export function buildBudgetSummary(
  input: BudgetSummaryInput,
  month: string,
  today: string,
): BudgetSummary {
  const progress = input.goal ? goalProgress(input.goal) : null;
  const income = incomeOf(input.incomes, input.shiftIncome);
  const free = freeMoney(income.total, sumAmount(input.fixedCosts), progress?.perMonth ?? 0);
  const byName = new Map(input.categories.map((c) => [c.name, c.id]));

  // 予定 → カテゴリ（今日以降・その月・work でも予想0円でも記録済みでもない）
  const targets = input.events
    .map((e) => ({ event: e, date: toJstDate(e.starts_at), amount: e.estimated_amount }))
    .filter(
      ({ event, date }) =>
        date >= today &&
        date.startsWith(month) &&
        isUnrecordedSpending(event, input.recordedEventIds),
    )
    .sort((a, b) => Date.parse(a.event.starts_at) - Date.parse(b.event.starts_at));
  const planned = groupByCategory(targets, byName);

  // 記録していない過ぎた予定（その月の1日〜昨日）→ 使った額に入れる
  const estimatedEvents = selectEstimatedSpending(input.events, input.recordedEventIds, month, today);
  const estimated = groupByCategory(
    estimatedEvents.map((e) => ({ event: e, date: e.date, amount: e.amount })),
    byName,
  );

  const categoryIds = new Set(input.categories.map((c) => c.id));
  const categories: CategorySummary[] = input.categories.map((c) => {
    const categoryEstimatedEvents = estimated.byCategory.get(c.id) ?? [];
    const categoryEstimated = sumAmount(categoryEstimatedEvents);
    const spent =
      sumAmount(input.expenses.filter((e) => e.category_id === c.id)) + categoryEstimated;
    const plannedEvents = planned.byCategory.get(c.id) ?? [];
    const plannedAmount = sumAmount(plannedEvents);
    return {
      id: c.id,
      name: c.name,
      budget: c.monthly_budget,
      spent,
      estimated: categoryEstimated,
      estimatedEvents: categoryEstimatedEvents,
      planned: plannedAmount,
      plannedEvents,
      left: categoryLeft(c.monthly_budget, spent + plannedAmount),
    };
  });

  const uncategorizedEstimated = sumAmount(estimated.uncategorized);
  const estimatedSpent = estimatedSpendingOf(estimatedEvents);

  return {
    month,
    incomeTotal: income.total,
    manualIncomeTotal: income.manual,
    shiftIncome: input.shiftIncome,
    monthLeft: monthLeft(free, sumAmount(input.expenses) + estimatedSpent.amount),
    categories,
    uncategorizedSpent:
      sumAmount(
        input.expenses.filter((e) => e.category_id === null || !categoryIds.has(e.category_id)),
      ) + uncategorizedEstimated,
    uncategorizedEstimated,
    uncategorizedEstimatedEvents: estimated.uncategorized,
    uncategorizedPlanned: sumAmount(planned.uncategorized),
    uncategorizedPlannedEvents: planned.uncategorized,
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
    estimatedSpent,
  };
}

// ───────── 画面から呼ぶ関数 ─────────

/** 予定の id から、記録済み（支出が1件でも結びついている）の id を集める */
async function recordedIdsOf(eventIds: number[], client?: DataClient): Promise<Set<number>> {
  const linked = await getExpensesForEvents(eventIds, client);
  return new Set(linked.map((e) => e.event_id).filter((id): id is number => id !== null));
}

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

  // 今月の予定は、記録済みか（支出が結びついているか）を調べる。
  // 過ぎた予定を予想で数えるか（#94）・目安に取り分けるか・予定で使う見込みに入れるかに使う
  const events = eventLists.flat();
  const recordedEventIds = await recordedIdsOf(
    events.filter((e) => toJstDate(e.starts_at).startsWith(month)).map((e) => e.id),
    client,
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
  // 記録済みの予定は、予想ではなく実際の支出だけを数える
  const recordedEventIds = await recordedIdsOf(events.map((e) => e.id));

  return buildBudgetSummary(
    { incomes, shiftIncome, fixedCosts, goal, categories, expenses, events, recordedEventIds },
    target,
    today,
  );
}
