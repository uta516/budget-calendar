// 予定のタイトルから、種類と予想金額を AI で予想する（#57。サーバー専用。データ・連携の担当）
// 使うところ：Google 同期で新しく入る予定（src/app/api/calendar/_lib/sync.ts）、予定の追加画面の「AIで予想」（/api/ai/estimate）
// AI を使うのは有料版（お試しの人も有料版）だけ。無料版・失敗・時間切れ・回数の上限のときは estimateEvent（キーワード）を使う
import "server-only";

import type { DataClient } from "@/lib/supabase/helpers";
import { toJstDate } from "@/lib/supabase/month";
import { getPlan } from "@/lib/supabase/settings";
import { generateJson, GeminiError, hasGeminiKey } from "./gemini";
// 仮の指示（計算担当が prompts.ts に移したら、ここの import を変える）
import { buildEstimatePrompt, ESTIMATE_SCHEMA, type EstimateResponse } from "./estimatePrompt";
import {
  applyAiAnswer,
  keywordEstimate,
  mapEstimates,
  titlesToAsk,
  type EventEstimate,
} from "./estimateResult";

/** AI の予想の制限時間（ミリ秒） */
export const AI_ESTIMATE_TIMEOUT_MS = 8000;

/** AI の予想は、1人1日この回数まで（1回＝1回の呼び出し。同期の20件まとめも1回）。アドバイスとは別に数える */
const DAILY_ESTIMATE_LIMIT = 20;
/** お試し（匿名ログイン）の人は1人1日この回数まで */
const TRIAL_DAILY_ESTIMATE_LIMIT = 5;

/** ai_usage の種類 */
const USAGE_KIND = "estimate";

export type EstimateOptions = {
  /** お試し（匿名ログイン）の人か（回数の上限を変える） */
  isTrial?: boolean;
  /** 外から打ち切るための signal（ログイン直後の同期の8秒など） */
  signal?: AbortSignal;
};

/**
 * タイトルの一覧（重なりあり）から、種類と予想金額を予想する（同じ順番・同じ数で返す）。
 * - 有料版だけ AI を使う。同じタイトルは1回だけ聞き、最初の20件までを1回でまとめて聞く。超えた分はキーワードの予想
 * - 8秒で打ち切る。失敗・時間切れ・鍵が無い・回数の上限・無料版のときは、全部キーワードの予想
 * - Error は投げない（同期や予定の追加を止めないため）
 */
export async function estimateEventsWithAi(
  supabase: DataClient,
  userId: string,
  titles: readonly string[],
  options: EstimateOptions = {},
): Promise<EventEstimate[]> {
  const keywordAll = () => titles.map((t) => keywordEstimate(t));
  if (titles.length === 0) return [];

  try {
    if ((await getPlan(supabase)) !== "paid") return keywordAll();
    if (!hasGeminiKey()) return keywordAll();

    const asked = titlesToAsk(titles);
    const today = toJstDate(new Date());
    const limit = options.isTrial ? TRIAL_DAILY_ESTIMATE_LIMIT : DAILY_ESTIMATE_LIMIT;

    // 回数を確かめて、AI を呼ぶ前に数える（失敗した回も数える）
    const { data: usage, error: readError } = await supabase
      .from("ai_usage")
      .select("count")
      .eq("user_id", userId)
      .eq("usage_date", today)
      .eq("kind", USAGE_KIND)
      .maybeSingle();
    if (readError) {
      console.error("[ai-estimate] ai_usage の読み込みに失敗。キーワードで予想します:", readError.message);
      return keywordAll();
    }
    const used = usage?.count ?? 0;
    if (used >= limit) {
      console.log(`[ai-estimate] 今日の回数（${limit}回）を使い切ったので、キーワードで予想します`);
      return keywordAll();
    }
    const { error: countError } = await supabase
      .from("ai_usage")
      .upsert(
        { user_id: userId, usage_date: today, kind: USAGE_KIND, count: used + 1, updated_at: new Date().toISOString() },
        { onConflict: "user_id,usage_date,kind" },
      );
    if (countError) {
      console.error("[ai-estimate] 回数の保存に失敗。キーワードで予想します:", countError.message);
      return keywordAll();
    }

    const { system, prompt } = buildEstimatePrompt(asked);
    let answer: EstimateResponse | null = null;
    try {
      answer = await generateJson<EstimateResponse>(prompt, ESTIMATE_SCHEMA, {
        system,
        temperature: 0.2,
        timeoutMs: AI_ESTIMATE_TIMEOUT_MS,
        signal: options.signal,
        feature: "estimate",
        usageNote: { titles: asked.length },
      });
    } catch (e) {
      const kind = e instanceof GeminiError ? e.kind : "error";
      console.error(`[ai-estimate] AI の予想に失敗（${kind}）。キーワードで予想します:`, (e as Error).message);
      return keywordAll();
    }

    const estimates = applyAiAnswer(asked, answer);
    const aiCount = estimates.filter((e) => e.source === "ai").length;
    console.log(
      `[ai-estimate] ${titles.length}件のうち、${asked.length}件（重なりを除く）を AI に聞きました（使えた答え ${aiCount}件。残りはキーワード）`,
    );
    return mapEstimates(titles, asked, estimates);
  } catch (e) {
    console.error("[ai-estimate] 予想に失敗。キーワードで予想します:", (e as Error).message);
    return keywordAll();
  }
}
