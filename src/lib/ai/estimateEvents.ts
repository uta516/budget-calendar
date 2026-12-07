// 予定のタイトルから、種類と予想金額を AI で予想する（#57。サーバー専用。データ・連携の担当）
// 使うところ：Google 同期で新しく入る予定（src/app/api/calendar/_lib/sync.ts）、予定の追加画面の「AIで予想」（/api/ai/estimate）
// 先に覚えた記録（estimate_memory）を探し、あればそれを使う（AI は呼ばない）。覚えていないタイトルだけ AI に聞く
// AI を使うのは有料版（お試しの人も有料版）だけ。無料版・失敗・時間切れ・回数の上限のときは estimateEvent（キーワード）を使う
import "server-only";

import type { DataClient } from "@/lib/supabase/helpers";
import { toJstDate } from "@/lib/supabase/month";
import { getPlan } from "@/lib/supabase/settings";
import { loadMemoryRows, saveMemoryRows } from "@/lib/supabase/estimateMemory";
import { aiMemoryWrites, applyMemory, titleKey, usableMemory } from "./estimateMemory";
import { generateJson, GeminiError, hasGeminiKey } from "./gemini";
// AI への指示は計算担当の prompts.ts（#57）。版（ESTIMATE_PROMPT_VERSION）は覚えた金額にも入れる
import {
  buildEstimatePrompt,
  ESTIMATE_PROMPT_VERSION,
  ESTIMATE_SCHEMA,
  type EstimateResponse,
} from "./prompts";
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

/** 覚えた金額（estimate_memory.prompt_version）に入れる指示の版。版が変わったら、前の AI の記録は使わない */
const MEMORY_PROMPT_VERSION = String(ESTIMATE_PROMPT_VERSION);

export type EstimateOptions = {
  /** お試し（匿名ログイン）の人か（回数の上限を変える） */
  isTrial?: boolean;
  /** 外から打ち切るための signal（ログイン直後の同期の8秒など） */
  signal?: AbortSignal;
};

/**
 * タイトルの一覧（重なりあり）から、種類と予想金額を予想する（同じ順番・同じ数で返す）。
 * 1. 覚えた記録を探す（タイトルは titleKey でそろえて、完全に同じときだけ）。あれば source: "memory"。AI は呼ばず、回数も数えない
 *    - 本人が保存・変更した記録（期限なし）。有料版は、90日以内の AI の記録も使う（無料版は本人の記録だけ）
 *    - 記録を読めなかったときは、覚えていないものとして進める
 * 2. 覚えていないタイトルだけ、有料版は AI に聞く。同じタイトルは1回だけ聞き、最初の20件までを1回でまとめて聞く。超えた分はキーワードの予想
 *    - AI の答えを使えたものは覚える（source: "ai"）
 * 3. 8秒で打ち切る。失敗・時間切れ・鍵が無い・回数の上限・無料版のときは、キーワードの予想
 * - Error は投げない（同期や予定の追加を止めないため）
 */
export async function estimateEventsWithAi(
  supabase: DataClient,
  userId: string,
  titles: readonly string[],
  options: EstimateOptions = {},
): Promise<EventEstimate[]> {
  if (titles.length === 0) return [];

  let paid = false;
  try {
    paid = (await getPlan(supabase)) === "paid";
  } catch (e) {
    console.error("[ai-estimate] プランを読めませんでした。AI を使わずに予想します:", (e as Error).message);
  }

  // 1. 覚えた記録
  let memoryLoaded = false;
  let memory = usableMemory([], { includeAi: false, now: new Date(), promptVersion: MEMORY_PROMPT_VERSION });
  try {
    const keys = titles.map(titleKey).filter((k): k is string => k !== null);
    const rows = keys.length > 0 ? await loadMemoryRows(supabase, userId, keys) : [];
    memory = usableMemory(rows, { includeAi: paid, now: new Date(), promptVersion: MEMORY_PROMPT_VERSION });
    memoryLoaded = true;
  } catch (e) {
    console.error("[estimate-memory] 覚えた金額を読めませんでした。覚えていないものとして予想します:", (e as Error).message);
  }
  const { estimates, missing } = applyMemory(titles, memory);
  if (missing.length < titles.length) {
    console.log(
      `[ai-estimate] ${titles.length}件のうち、${titles.length - missing.length}件は覚えた金額を使います（AI は呼びません）`,
    );
  }

  // 2. 覚えていないタイトル
  let rest: EventEstimate[] = [];
  if (missing.length > 0) {
    rest = paid
      ? await askAi(supabase, userId, missing, options, memoryLoaded)
      : missing.map((t) => keywordEstimate(t));
  }
  let next = 0;
  return estimates.map((e) => e ?? rest[next++]);
}

/**
 * 有料版で、AI に聞く（titles は覚えていないタイトルだけ）。AI の答えを使えたものは覚える（remember が true のとき）。
 * remember が false（覚えた記録を読めなかった）ときは、本人の記録を AI の答えで上書きしないように覚えない
 */
async function askAi(
  supabase: DataClient,
  userId: string,
  titles: readonly string[],
  options: EstimateOptions,
  remember: boolean,
): Promise<EventEstimate[]> {
  const keywordAll = () => titles.map((t) => keywordEstimate(t));
  try {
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
    if (remember) {
      // 覚えていないタイトルだけを聞いているので、本人の記録（期限なし）を上書きすることはない
      await saveMemoryRows(supabase, userId, aiMemoryWrites(asked, estimates, MEMORY_PROMPT_VERSION)).catch((e: Error) =>
        console.error("[estimate-memory] AI の予想を覚えられませんでした:", e.message),
      );
    }
    return mapEstimates(titles, asked, estimates);
  } catch (e) {
    console.error("[ai-estimate] 予想に失敗。キーワードで予想します:", (e as Error).message);
    return keywordAll();
  }
}
