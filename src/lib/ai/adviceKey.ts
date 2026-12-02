// アドバイスを作り直すかを決める指紋（#56・#55。データ・連携の担当）
// この指紋が前と同じなら、その日のアドバイスを使い回す（小さな出費の変化では作り直さない）。
// ai_advice.data_hash と trial_advice.data_hash に入れる
// vitest から読めるように、"@/" を使わずに書く

import { createHash } from "node:crypto";
import type { BigExpense } from "./bigExpenses";

export type AdviceKeyInput = {
  /** 大きな出費の一覧（findBigExpenses の戻り値） */
  bigExpenses: readonly BigExpense[];
  /** こだわりの一覧（名前と月のだいたいの金額） */
  commitments: readonly { name: string; monthlyAmount: number }[];
  /** AI への指示の版（prompts.ts の PROMPT_VERSION）。上がったら作り直す */
  promptVersion: number;
};

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * 指紋を作る。次のどれかが変わると変わる：
 * - 大きな出費が増えた・変わった・消えた
 * - こだわりが増えた・変わった（名前・金額）・消えた
 * - AI への指示の版（PROMPT_VERSION）
 * 取り出す順番に左右されないよう、並べてから指紋にする
 */
export function adviceKey({ bigExpenses, commitments, promptVersion }: AdviceKeyInput): string {
  const big = bigExpenses
    .map((x) => [x.date, x.type, x.amount, x.name] as const)
    .sort(
      (a, b) => byText(a[0], b[0]) || byText(a[1], b[1]) || a[2] - b[2] || byText(a[3], b[3]),
    );
  const mine = commitments
    .map((c) => [c.name, c.monthlyAmount] as const)
    .sort((a, b) => byText(a[0], b[0]) || a[1] - b[1]);
  return createHash("sha256")
    .update(JSON.stringify({ v: promptVersion, big, commitments: mine }))
    .digest("hex");
}
