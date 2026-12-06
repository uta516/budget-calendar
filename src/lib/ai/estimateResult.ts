// AI の予想（#57）の答えを確かめる・まとめる（DB にも AI にも触らない。テストしやすいように分けてある。データ・連携の担当）
// AI に何を聞くか（estimatePrompt.ts）とは分けて置く。指示を変えても、ここでの確かめは外れない
// vitest から読めるように、"@/" を使わずに書く

import { estimateEvent } from "../budget";
import { EVENT_KINDS, type EventKind } from "../supabase/eventInput";
import type { EstimateResponse } from "./estimatePrompt";

/** AI の金額の上限（円）。これを超えた答えは使わず、キーワードの予想に戻す */
export const AI_ESTIMATE_MAX_AMOUNT = 100_000;

/** 1回の AI の呼び出しで聞くタイトルの数の上限。超えた分はキーワードの予想 */
export const AI_ESTIMATE_BATCH = 20;

/**
 * 予想の結果。source：memory＝覚えた記録（本人が前に保存した・前に AI が予想した。estimateMemory.ts）、
 * ai＝AI で予想、keyword＝タイトルの言葉で決めた（estimateEvent）
 */
export type EventEstimate = {
  kind: EventKind;
  estimatedAmount: number;
  source: "memory" | "ai" | "keyword";
};

/** キーワード（estimateEvent）での予想 */
export function keywordEstimate(title: string): EventEstimate {
  return { ...estimateEvent(title), source: "keyword" };
}

/** AI に聞くタイトル：同じタイトルは1回だけにして、最初の AI_ESTIMATE_BATCH 件まで */
export function titlesToAsk(titles: readonly string[], max = AI_ESTIMATE_BATCH): string[] {
  return [...new Set(titles)].slice(0, max);
}

function isKind(value: unknown): value is EventKind {
  return typeof value === "string" && (EVENT_KINDS as readonly string[]).includes(value);
}

/**
 * AI の答えを確かめて、聞いたタイトルごとの予想にする（asked と同じ順番・同じ数）。
 * - 種類が EVENT_KINDS に無い、金額が0以上の整数でない・上限を超える、番号が無い・重なる → その1件だけキーワードの予想
 * - バイト（work）の金額は 0 にそろえる
 * - 答えが無い（null）ときは、全部キーワードの予想
 */
export function applyAiAnswer(asked: readonly string[], answer: EstimateResponse | null): EventEstimate[] {
  const byIndex = new Map<number, EventEstimate>();
  const seen = new Set<number>();
  for (const item of answer?.items ?? []) {
    const index = item?.index;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= asked.length) continue;
    if (seen.has(index)) {
      byIndex.delete(index); // 同じ番号が2回来たら、どちらも使わない
      continue;
    }
    seen.add(index);
    const { kind, amount } = item;
    if (!isKind(kind)) continue;
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > AI_ESTIMATE_MAX_AMOUNT) continue;
    byIndex.set(index, { kind, estimatedAmount: kind === "work" ? 0 : amount, source: "ai" });
  }
  return asked.map((title, i) => byIndex.get(i) ?? keywordEstimate(title));
}

/**
 * もとのタイトルの一覧（重なりあり・順番どおり）に、予想を当てはめる。
 * AI に聞いたタイトルは AI の予想、聞いていないタイトル（21件目より後など）はキーワードの予想
 */
export function mapEstimates(
  titles: readonly string[],
  asked: readonly string[],
  estimates: readonly EventEstimate[],
): EventEstimate[] {
  const byTitle = new Map(asked.map((title, i) => [title, estimates[i]]));
  return titles.map((title) => byTitle.get(title) ?? keywordEstimate(title));
}
