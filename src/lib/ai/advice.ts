// 画面から呼ぶ、先読みアドバイスの関数（データ・連携の担当）
// "use client" のコンポーネントから呼ぶ。AI の鍵はサーバー側だけで使う

import type { BigExpense } from "./bigExpenses";

export type { BigExpense } from "./bigExpenses";

/** 決まった文（または応援の言葉）になった理由 */
export type AdviceFallbackReason =
  | "free-plan" // 無料版なので AI を呼ばなかった（source は "cheer"）
  | "no-key" // サーバーに GEMINI_API_KEY が無い
  | "limit" // 今日の作り直しの回数（10回。お試しの人は3回）を使い切った
  | "timeout" // AI が10秒以内に答えなかった
  | "error"; // AI の失敗・答えの形がおかしい・保存の失敗・プランを読めなかったなど

export type AdviceResult = {
  /** アドバイスの文（1〜2文）。無料版は応援の言葉。取得そのものに失敗したときだけ null */
  advice: string | null;
  /**
   * "ai"＝AIで作った、"fallback"＝決まった文（有料版で AI が使えなかった）、
   * "cheer"＝応援の言葉（無料版。AI は呼んでいない）。取得に失敗したときは null
   */
  source: "ai" | "fallback" | "cheer" | null;
  /** プラン。"free"＝無料版、"paid"＝有料版。取得に失敗した・プランを読めなかったときは null */
  plan: "free" | "paid" | null;
  /** 決まった文・応援の言葉になった理由 */
  reason?: AdviceFallbackReason;
  /** 今日すでに作ったアドバイスを使い回したか（大きな出費が変わっていないとき） */
  cached: boolean;
  /**
   * 大きな出費の一覧（有料版だけ。予定は今日〜2週間、支出は今月で、しきい値以上）。
   * この一覧が変わったときだけ、その日のアドバイスを作り直す
   */
  bigExpenses?: BigExpense[];
  /** 今日あと何回 AI で作り直せるか */
  remainingToday: number | null;
  /** 取得そのものに失敗したときの日本語のメッセージ */
  error?: string;
  /** 再ログインが必要なとき true */
  needsRelogin?: boolean;
};

/**
 * 先読みアドバイスをもらう（ホーム画面を開いたときなど）。
 * 無料版は AI を呼ばず、決まった応援の言葉を返す（source が "cheer"、plan が "free"）。
 * 有料版は、同じ日・同じデータなら、サーバーに保存したものを使い回す（AI を呼ばない）。
 * Error は投げず、失敗も戻り値で返す。
 */
export async function getAdvice(): Promise<AdviceResult> {
  const failed = (error: string, needsRelogin = false): AdviceResult => ({
    advice: null,
    source: null,
    plan: null,
    cached: false,
    remainingToday: null,
    error,
    needsRelogin,
  });
  try {
    const res = await fetch("/api/ai/advice", { method: "POST" });
    const body = (await res.json().catch(() => null)) as
      | (Partial<AdviceResult> & { error?: string })
      | null;
    if (!res.ok || !body || typeof body.advice !== "string") {
      return failed(
        body?.error ?? "アドバイスの取得に失敗しました",
        body?.needsRelogin ?? res.status === 401,
      );
    }
    return {
      advice: body.advice,
      source: body.source ?? "fallback",
      plan: body.plan ?? null,
      reason: body.reason,
      cached: body.cached ?? false,
      remainingToday: body.remainingToday ?? null,
      bigExpenses: body.bigExpenses,
    };
  } catch {
    return failed("アドバイスの取得に失敗しました（通信エラー）");
  }
}
