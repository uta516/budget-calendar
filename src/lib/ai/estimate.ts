// 画面から呼ぶ、予定の種類と金額の AI の予想（#57。データ・連携の担当）
// "use client" のコンポーネントから呼ぶ。AI の鍵はサーバー側だけで使う

import { estimateEvent } from "../budget";
import type { EventKind } from "../supabase/eventInput";

/**
 * 予想の結果。source：memory＝覚えた記録（前に本人が保存した金額など。AI は呼んでいない）、ai＝AI で予想した、
 * keyword＝タイトルの言葉で決めた（無料版・AI が失敗・回数の上限など）
 */
export type EventEstimateResult = {
  kind: EventKind;
  estimatedAmount: number;
  source: "memory" | "ai" | "keyword";
};

/**
 * 予定のタイトルから、種類と予想金額を予想する（予定の追加画面の「AIで予想」ボタン）。
 * 先に覚えた記録を探し、あればそれ（source: "memory"。AI は呼ばず、回数も数えない）。
 * 無かったら、有料版（お試しの人も）だけ AI を使う。Error は投げず、失敗したらタイトルの言葉で決めた予想（source: "keyword"）を返す
 */
export async function estimateEventWithAi(title: string): Promise<EventEstimateResult> {
  const keyword = (): EventEstimateResult => ({ ...estimateEvent(title), source: "keyword" });
  try {
    const res = await fetch("/api/ai/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const body = (await res.json().catch(() => null)) as Partial<EventEstimateResult> | null;
    if (!res.ok || !body?.kind || typeof body.estimatedAmount !== "number") return keyword();
    const source = body.source === "ai" || body.source === "memory" ? body.source : "keyword";
    return { kind: body.kind, estimatedAmount: body.estimatedAmount, source };
  } catch {
    return keyword();
  }
}
