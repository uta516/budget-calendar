// 予定の種類 → 予算のカテゴリ（DB に触らない純関数。テストは eventCategory.test.ts）
// まとめ（summary.ts）・支出の記録（addExpense・linkExpenseToEvent）・記録画面で同じ決まりを使う。
// vitest には "@/" の設定が無いので、import は相対パスにする

import type { EventKind } from "./eventInput";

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

/**
 * 予定の種類から入れるカテゴリを決める（名前 → id の Map から）。
 * 戻り値：カテゴリの id、undefined（「その他」も無くカテゴリなし）、null（work など、予算に数えない）
 */
export function categoryIdForKind(
  kind: string,
  byName: ReadonlyMap<string, number>,
): number | undefined | null {
  // 決まっていない種類は「その他」と同じ扱い
  const name = kind in KIND_TO_CATEGORY ? KIND_TO_CATEGORY[kind as EventKind] : FALLBACK_CATEGORY;
  if (name === null) return null;
  return byName.get(name) ?? byName.get(FALLBACK_CATEGORY);
}

/**
 * 予定に結びつける支出のカテゴリを、予定の種類から決める（カテゴリの一覧から）。
 * 見つからなければ「その他」、それも無いときと work の予定は null（カテゴリなし）
 */
export function categoryIdForEvent(
  kind: string,
  categories: readonly { id: number; name: string }[],
): number | null {
  const byName = new Map(categories.map((c) => [c.name, c.id]));
  return categoryIdForKind(kind, byName) ?? null;
}
