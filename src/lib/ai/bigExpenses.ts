// 大きな出費の一覧（#56）：アドバイスを作り直すかを決めるのと、AI に渡すのに使う（データ・連携の担当）
// サーバー（/api/ai/advice）から使う。画面からは型（BigExpense）だけを import する
// vitest から読めるように、"@/" を使わずに書く

import { createHash } from "node:crypto";

/** 大きな出費の予定を見る期間（今日を含めて何日分）。今日〜13日後の2週間 */
export const BIG_EXPENSE_EVENT_DAYS = 14;

/** 大きな出費1件（金額は円の整数、日付は日本時間の "YYYY-MM-DD"） */
export type BigExpense = {
  date: string;
  /** 予定のタイトル。支出は、結びついた予定のタイトル → カテゴリ名 → 「支出」 */
  name: string;
  amount: number;
  type: "予定" | "支出";
};

/** 大きな出費の候補の予定（DB の events の列） */
export type BigExpenseEventRow = {
  title: string;
  kind: string;
  starts_at: string;
  estimated_amount: number;
};

/** 大きな出費の候補の支出（カテゴリ名と、結びついた予定のタイトルを付けたもの） */
export type BigExpenseExpenseRow = {
  amount: number;
  spent_on: string;
  categoryName: string | null;
  eventTitle: string | null;
};

const JST = "Asia/Tokyo";

function jstDate(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: JST });
}

/** "YYYY-MM-DD" に n 日足す */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * 大きな出費の一覧を作る。today は日本時間の "YYYY-MM-DD"、threshold はしきい値（円）。
 * - 予定：予想金額がしきい値以上（バイト＝work は外す）で、今日〜13日後（2週間）に始まるもの
 * - 支出：金額がしきい値以上で、今日と同じ月のもの
 * 取り出す順番に左右されないよう、日付 → 種類 → 金額 → 名前の順に並べる
 */
export function findBigExpenses(
  events: readonly BigExpenseEventRow[],
  expenses: readonly BigExpenseExpenseRow[],
  today: string,
  threshold: number,
): BigExpense[] {
  const lastDay = addDays(today, BIG_EXPENSE_EVENT_DAYS - 1);
  const month = today.slice(0, 7);

  const fromEvents: BigExpense[] = events
    .filter((e) => e.kind !== "work" && e.estimated_amount >= threshold)
    .map((e) => ({ date: jstDate(e.starts_at), name: e.title, amount: e.estimated_amount, type: "予定" as const }))
    .filter((e) => e.date >= today && e.date <= lastDay);

  const fromExpenses: BigExpense[] = expenses
    .filter((x) => x.amount >= threshold && x.spent_on.slice(0, 7) === month)
    .map((x) => ({
      date: x.spent_on,
      name: x.eventTitle ?? x.categoryName ?? "支出",
      amount: x.amount,
      type: "支出" as const,
    }));

  return [...fromEvents, ...fromExpenses].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.type.localeCompare(b.type) ||
      a.amount - b.amount ||
      a.name.localeCompare(b.name),
  );
}

/**
 * 大きな出費の一覧の指紋。一覧が同じなら同じ、増えた・変わった・消えたら変わる。
 * この指紋が前と同じなら、その日のアドバイスを使い回す（小さな出費の変化では作り直さない）
 */
export function bigExpensesKey(list: readonly BigExpense[]): string {
  return createHash("sha256")
    .update(JSON.stringify(list.map((x) => [x.date, x.type, x.amount, x.name])))
    .digest("hex");
}
