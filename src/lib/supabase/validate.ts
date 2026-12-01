// 入力のチェック（ブラウザ・サーバーのどちらからも使う。Supabase には触らない）

/** 金額（円）が0以上の整数かを確かめる */
export function assertYen(value: number, label = "金額"): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label}は0以上の整数（円）で入力してください`);
  }
}

/** 0以上の整数かを確かめる（月数など） */
export function assertNonNegativeInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label}は0以上の整数で入力してください`);
  }
}

/** プラン：free＝無料版、paid＝有料版（本当の支払いは無い。切りかえだけ） */
export const PLANS = ["free", "paid"] as const;
export type Plan = (typeof PLANS)[number];

/** プランが "free" か "paid" かを確かめる */
export function assertPlan(value: unknown): asserts value is Plan {
  if (typeof value !== "string" || !(PLANS as readonly string[]).includes(value)) {
    throw new Error('プランは "free"（無料版）か "paid"（有料版）で指定してください');
  }
}

/** 1円以上の整数かを確かめる（大きな出費の金額など） */
export function assertPositiveYen(value: number, label = "金額"): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${label}は1以上の整数（円）で入力してください`);
  }
}

/** id（1以上の整数）かを確かめる */
export function assertId(value: unknown, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(`${label}の id が正しくありません`);
  }
}

/** 空でない文字列かを確かめ、前後の空白を取って返す */
export function requireName(value: string, label = "名前"): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) {
    throw new Error(`${label}を入力してください`);
  }
  return trimmed;
}
