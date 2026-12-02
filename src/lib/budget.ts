import type { EventKind } from "./supabase/eventInput";

// 中間発表向けの計算関数は実装済み。
// 決まりは AGENTS.md の「計算の関数」を見ること。

/** 今月自由に使えるお金 */
export function freeMoney(income: number, fixedCosts: number, saving: number): number {
  return Math.max(0, income - fixedCosts - saving);
}

/** 今月あと使えるお金 */
export function monthLeft(free: number, spentThisMonth: number): number {
  return free - spentThisMonth;
}

/** 月曜〜日曜のうち、今日の月に含まれる日数分の予算。最後に10円単位で切り捨てる。 */
export function weekBudget(free: number, today: Date): number {
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  // 月内の日番号で週の範囲を表す。前月なら0以下、翌月なら月の日数を超える。
  const monday = today.getDate() - ((today.getDay() + 6) % 7);
  const firstDay = Math.max(1, monday);
  const lastDay = Math.min(daysInMonth, monday + 6);
  // ミリ秒差を使わず、夏時間に影響されない暦の日数として数える。
  const daysInWeekAndMonth = lastDay - firstDay + 1;
  return Math.floor(((free / daysInMonth) * daysInWeekAndMonth) / 10) * 10;
}

/** 今週あと使えるお金 */
export function weekLeft(weekly: number, spentThisWeek: number): number {
  return weekly - spentThisWeek;
}

/** 今日の目安 */
export function todayGuide(weekLeftAmount: number, today: Date): number {
  const daysRemaining = today.getDay() === 0 ? 1 : 8 - today.getDay();
  return Math.max(0, Math.floor(weekLeftAmount / daysRemaining / 10) * 10);
}

/** カテゴリ別の残り */
export function categoryLeft(budget: number, spent: number): number {
  return budget - spent;
}
/** 取り分け対象の予定。対象日・種類・記録済みの判定は呼び出し側で行う。 */
export type DailyBudgetPlan = {
  date: string;
  amount: number;
};

export type DailyBudgetAllocation = {
  daily: {
    date: string;
    normal: number;
    planned: number;
    guide: number;
  }[];
  plannedTotal: number;
  normalLeft: number;
  shortage: number;
};

/** 予定分を取り分け、残りを対象日へ均等に配分する。 */
export function allocateDailyBudget(
  days: readonly string[],
  weekLeft: number,
  plans: readonly DailyBudgetPlan[],
): DailyBudgetAllocation {
  const plannedTotal = plans.reduce((total, plan) => total + plan.amount, 0);
  const normalLeft = Math.max(0, weekLeft - plannedTotal);
  const shortage = Math.max(0, plannedTotal - weekLeft);

  // 対象日が無ければ日割りしない。切り捨てるのは普段使いの1日分だけ。
  const normal = days.length === 0 ? 0 : Math.floor(normalLeft / days.length / 10) * 10;
  const daily = days.map((date) => {
    const planned = plans
      .filter((plan) => plan.date === date)
      .reduce((total, plan) => total + plan.amount, 0);
    return { date, normal, planned, guide: normal + planned };
  });

  return { daily, plannedTotal, normalLeft, shortage };
}

// 画面担当の仮設定を引き継いだ初期値。実際の相場や個人の支出を表すものではない。
const EVENT_ESTIMATE_AMOUNTS: Record<EventKind, number> = {
  drink: 4000,
  meal: 1500,
  fun: 3000,
  trip: 20000,
  shop: 3000,
  work: 0,
  other: 0,
};

const EVENT_TITLE_KEYWORDS: readonly {
  kind: EventKind;
  keywords: readonly string[];
}[] = [
  { kind: "work", keywords: ["バイト", "アルバイト", "シフト"] },
  { kind: "drink", keywords: ["飲み会", "飲み", "打ち上げ"] },
  { kind: "trip", keywords: ["旅行", "日帰り旅行"] },
  { kind: "meal", keywords: ["ランチ", "ディナー", "外食"] },
  { kind: "fun", keywords: ["映画", "カラオケ", "遊び", "デート"] },
  { kind: "shop", keywords: ["買い物", "ショッピング"] },
];

/** 種類に対応する仮の目安金額（円）を返す。 */
export function estimateEventAmount(kind: EventKind): number {
  return EVENT_ESTIMATE_AMOUNTS[kind];
}

/** タイトルを部分一致で分類する。複数種類に一致する場合は「その他」。 */
export function classifyEventTitle(title: string): EventKind {
  const trimmed = title.trim();
  const matches = EVENT_TITLE_KEYWORDS.filter(({ keywords }) =>
    keywords.some((keyword) => trimmed.includes(keyword)),
  );
  return matches.length === 1 ? matches[0].kind : "other";
}

/** タイトルから種類と仮の目安金額をまとめて返す。保存や外部API呼び出しは行わない。 */
export function estimateEvent(title: string): {
  kind: EventKind;
  estimatedAmount: number;
} {
  const kind = classifyEventTitle(title);
  return { kind, estimatedAmount: estimateEventAmount(kind) };
}
