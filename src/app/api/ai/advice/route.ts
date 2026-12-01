import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toJstDate } from "@/lib/supabase/month";
import { getHomeSummary } from "@/lib/summary";
import { generateJson, GeminiError, hasGeminiKey } from "@/lib/ai/gemini";
import {
  ADVICE_MAX_LENGTH,
  ADVICE_SCHEMA,
  buildAdvicePrompt,
  toAdviceInput,
  type AdviceInput,
  type AdviceResponse,
} from "@/lib/ai/prompts";
import { fallbackAdvice } from "@/lib/ai/fallback";
import { adviceMode, cheerMessage } from "@/lib/ai/cheer";
import type { AdviceFallbackReason, AdviceResult } from "@/lib/ai/advice";
import { getPlan, type Plan } from "@/lib/supabase/settings";

/** AI での作り直しは、1人1日この回数まで（失敗した回も数える） */
const DAILY_AI_LIMIT = 10;

/** お試し（匿名ログイン）の人は、1人1日この回数まで（何十人も触ったときに Gemini の上限に届かないように） */
const TRIAL_DAILY_AI_LIMIT = 3;

function errorResponse(status: number, message: string) {
  return NextResponse.json({ error: message, needsRelogin: status === 401 }, { status });
}

/** AI に渡すデータの指紋。データが変わったら作り直すために使う */
function dataHash(input: AdviceInput): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

/**
 * POST /api/ai/advice
 * その人のホームのまとめから、先読みアドバイス（1〜2文）を返す。
 * - 無料版（plan が free）は AI を呼ばず、決まった応援の言葉を返す（source: "cheer"、reason: "free-plan"）。
 *   プランを読めなかったときも AI を呼ばない（reason: "error"）
 * - 以下は有料版（paid）だけ
 * - 今日（日本時間）・同じデータなら、保存したアドバイスを使い回す（AI を呼ばない）
 * - データが変わったら AI で作り直す（1人1日10回まで。失敗も数える）
 * - お試し（匿名ログイン）の人は1人1日3回まで。ほかのお試しの人が今日・同じデータで作ったアドバイス（trial_advice）があれば、
 *   AI を呼ばずに使い回す（お試しの見本データは全員同じ形なので、何十人いても AI を呼ぶ回数が少なくて済む）
 * - AI が使えないときは、決まった文を返す（source: "fallback"）
 * 戻り値：AdviceResult（src/lib/ai/advice.ts）
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return errorResponse(401, "ログインしていません。もう一度ログインしてください");
  }

  const now = new Date();
  const today = toJstDate(now);

  // 1. プラン（#54）。無料版と、プランを読めなかったときは AI を呼ばず、応援の言葉を返す
  //    （回数も数えず、ai_advice にも触れない。ホームのまとめも読まない）
  let plan: Plan | null;
  try {
    plan = await getPlan(supabase);
  } catch (e) {
    console.error("[ai-advice] プランの読み込みに失敗。AI を呼ばずに応援の言葉を返します:", (e as Error).message);
    plan = null;
  }
  if (adviceMode(plan) === "cheer") {
    if (plan === "free") console.log("[ai-advice] 無料版なので AI を呼ばずに応援の言葉を返します");
    const result: AdviceResult = {
      advice: cheerMessage(today),
      source: "cheer",
      plan,
      reason: plan === "free" ? "free-plan" : "error",
      cached: false,
      remainingToday: null,
    };
    return NextResponse.json(result);
  }

  // 2. 有料版：ここからは今までどおり（お試しの人は、回数を少なくし、お試しの人どうしで使い回す）
  const isTrial = user.is_anonymous === true;
  const limit = isTrial ? TRIAL_DAILY_AI_LIMIT : DAILY_AI_LIMIT;
  let input: AdviceInput;
  try {
    input = toAdviceInput(await getHomeSummary(now, supabase));
  } catch (e) {
    console.error("[ai-advice] ホームのまとめの読み込みに失敗:", (e as Error).message);
    return errorResponse(500, "アドバイスに使うデータの読み込みに失敗しました");
  }
  const hash = dataHash(input);

  const fallback = (reason: AdviceFallbackReason, used: number): NextResponse => {
    const result: AdviceResult = {
      advice: fallbackAdvice(input),
      source: "fallback",
      plan,
      reason,
      cached: false,
      remainingToday: Math.max(0, limit - used),
    };
    return NextResponse.json(result);
  };

  // 今日の保存済みのアドバイス
  const { data: saved, error: readError } = await supabase
    .from("ai_advice")
    .select("advice, data_hash, ai_count")
    .eq("user_id", user.id)
    .eq("advice_date", today)
    .maybeSingle();
  if (readError) {
    // 回数を確かめられないときは、AI を呼ばない（使いすぎ防止）
    console.error("[ai-advice] ai_advice の読み込みに失敗:", readError.message);
    return fallback("error", limit);
  }

  const used = saved?.ai_count ?? 0;
  if (saved?.advice && saved.data_hash === hash) {
    const result: AdviceResult = {
      advice: saved.advice,
      source: "ai",
      plan,
      cached: true,
      remainingToday: Math.max(0, limit - used),
    };
    return NextResponse.json(result);
  }

  // お試しの人：ほかのお試しの人が、今日・同じデータで作ったアドバイスがあれば使い回す（AI を呼ばない・回数も数えない）
  if (isTrial) {
    const { data: shared, error: sharedError } = await supabase
      .from("trial_advice")
      .select("advice")
      .eq("advice_date", today)
      .eq("data_hash", hash)
      .maybeSingle();
    if (sharedError) {
      // 読めなくても止めない（ふつうに AI で作る）
      console.error("[ai-advice] trial_advice の読み込みに失敗:", sharedError.message);
    } else if (shared) {
      console.log("[ai-advice] お試しの人どうしで使い回します（AI は呼びません）");
      const result: AdviceResult = {
        advice: shared.advice,
        source: "ai",
        plan,
        cached: true,
        remainingToday: Math.max(0, limit - used),
      };
      return NextResponse.json(result);
    }
  }

  if (!hasGeminiKey()) return fallback("no-key", used);
  if (used >= limit) return fallback("limit", used);

  // AI を呼ぶ前に回数を数える（失敗した回も数える）。advice と data_hash はそのまま残る
  const { error: countError } = await supabase
    .from("ai_advice")
    .upsert(
      { user_id: user.id, advice_date: today, ai_count: used + 1, updated_at: now.toISOString() },
      { onConflict: "user_id,advice_date" },
    );
  if (countError) {
    console.error("[ai-advice] 回数の保存に失敗:", countError.message);
    return fallback("error", used);
  }

  try {
    const { system, prompt } = buildAdvicePrompt(input);
    const answer = await generateJson<AdviceResponse>(prompt, ADVICE_SCHEMA, {
      system,
      temperature: 0.4,
    });
    const advice = typeof answer?.advice === "string" ? answer.advice.trim() : "";
    if (!advice || advice.length > ADVICE_MAX_LENGTH) {
      console.error(`[ai-advice] 答えが空か長すぎます（${advice.length}文字）`);
      return fallback("error", used + 1);
    }

    const { error: saveError } = await supabase
      .from("ai_advice")
      .update({ advice, data_hash: hash, updated_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("advice_date", today);
    if (saveError) {
      // 保存できなくても、今回のアドバイスは返す（次回また作り直しになる）
      console.error("[ai-advice] アドバイスの保存に失敗:", saveError.message);
    }
    if (isTrial) {
      // ほかのお試しの人も使い回せるように入れる（同じ日・同じデータがもうあれば、先に入れたほうを残す）
      const { error: shareError } = await supabase
        .from("trial_advice")
        .upsert({ advice_date: today, data_hash: hash, advice }, { onConflict: "advice_date,data_hash", ignoreDuplicates: true });
      if (shareError) console.error("[ai-advice] trial_advice の保存に失敗:", shareError.message);
    }

    const result: AdviceResult = {
      advice,
      source: "ai",
      plan,
      cached: false,
      remainingToday: Math.max(0, limit - (used + 1)),
    };
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof GeminiError) {
      console.error(`[ai-advice] Gemini の失敗（${e.kind}）:`, e.message);
      return fallback(e.kind === "timeout" ? "timeout" : "error", used + 1);
    }
    console.error("[ai-advice] アドバイスの作成に失敗:", e);
    return fallback("error", used + 1);
  }
}
