import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { JST_OFFSET, monthDateRange, toJstDate } from "@/lib/supabase/month";
import type { DataClient } from "@/lib/supabase/helpers";
import {
  addDays,
  BIG_EXPENSE_EVENT_DAYS,
  findBigExpenses,
  type BigExpense,
} from "@/lib/ai/bigExpenses";
import { adviceKey } from "@/lib/ai/adviceKey";
import { getHomeSummary, type HomeSummary } from "@/lib/summary";
import { generateJson, GeminiError, hasGeminiKey } from "@/lib/ai/gemini";
import {
  ADVICE_MAX_LENGTH,
  ADVICE_SCHEMA,
  buildAdvicePrompt,
  PROMPT_VERSION,
  toAdviceInput,
  type AdviceInput,
  type AdviceResponse,
} from "@/lib/ai/prompts";
import { getCommitments } from "@/lib/supabase/commitments";
import { fallbackAdvice } from "@/lib/ai/fallback";
import { adviceMode, cheerMessage } from "@/lib/ai/cheer";
import type { AdviceFallbackReason, AdviceResult } from "@/lib/ai/advice";
import { getBigExpenseThreshold, getPlan, type Plan } from "@/lib/supabase/settings";

/** AI での作り直しは、1人1日この回数まで（失敗した回も数える） */
const DAILY_AI_LIMIT = 10;

/** お試し（匿名ログイン）の人は、1人1日この回数まで（何十人も触ったときに Gemini の上限に届かないように） */
const TRIAL_DAILY_AI_LIMIT = 3;

function errorResponse(status: number, message: string) {
  return NextResponse.json({ error: message, needsRelogin: status === 401 }, { status });
}

/**
 * こだわり（#55）を読み、AI に渡す形 { name, monthlyAmount }[] にする。読めなければ null（呼ぶ側で AI を呼ばない側に倒す）
 */
async function loadCommitments(
  supabase: DataClient,
): Promise<{ name: string; monthlyAmount: number }[] | null> {
  try {
    return (await getCommitments(supabase)).map((c) => ({ name: c.name, monthlyAmount: c.monthly_amount }));
  } catch (e) {
    console.error("[ai-advice] こだわりの読み込みに失敗:", (e as Error).message);
    return null;
  }
}

/**
 * 大きな出費の一覧（#56）を読む。しきい値は settings の big_expense_threshold（無ければ 10000）。
 * 予定は今日〜13日後（2週間）、支出は今月。読めなければ null（呼ぶ側で AI を呼ばない側に倒す）
 */
async function loadBigExpenses(supabase: DataClient, today: string): Promise<BigExpense[] | null> {
  try {
    const threshold = await getBigExpenseThreshold(supabase);
    const { from, to } = monthDateRange(today.slice(0, 7));
    const [events, expenses] = await Promise.all([
      supabase
        .from("events")
        .select("title, kind, starts_at, estimated_amount")
        .gte("starts_at", `${today}T00:00:00${JST_OFFSET}`)
        .lt("starts_at", `${addDays(today, BIG_EXPENSE_EVENT_DAYS)}T00:00:00${JST_OFFSET}`)
        .gte("estimated_amount", threshold)
        .neq("kind", "work"),
      supabase
        .from("expenses")
        .select("amount, spent_on, categories(name), events(title)")
        .gte("spent_on", from)
        .lt("spent_on", to)
        .gte("amount", threshold),
    ]);
    if (events.error) throw events.error;
    if (expenses.error) throw expenses.error;
    return findBigExpenses(
      events.data,
      expenses.data.map((x) => ({
        amount: x.amount,
        spent_on: x.spent_on,
        categoryName: x.categories?.name ?? null,
        eventTitle: x.events?.title ?? null,
      })),
      today,
      threshold,
    );
  } catch (e) {
    console.error("[ai-advice] 大きな出費の読み込みに失敗:", (e as Error).message);
    return null;
  }
}

/**
 * POST /api/ai/advice
 * その人のホームのまとめから、先読みアドバイス（1〜2文）を返す。
 * - 無料版（plan が free）は AI を呼ばず、決まった応援の言葉を返す（source: "cheer"、reason: "free-plan"）。
 *   プランを読めなかったときも AI を呼ばない（reason: "error"）
 * - 以下は有料版（paid）だけ
 * - 作り直すのは、その日のアドバイスがまだ無い（日付が変わった）ときと、前に作ったときから次のどれかが変わったときだけ
 *   - 大きな出費（#56。予定は今日〜2週間でしきい値以上、支出は今月でしきい値以上）が増えた・変わった・消えた
 *   - こだわり（#55）が増えた・変わった・消えた
 *   - AI への指示の版（prompts.ts の PROMPT_VERSION）が上がった
 *   小さな出費が変わっただけなら、その日のアドバイスを使い回す（AI を呼ばない）。
 *   比べるのは、この3つから作った指紋（adviceKey。ai_advice.data_hash に入れる）
 * - 作り直しは1人1日10回まで（失敗も数える）
 * - お試し（匿名ログイン）の人は1人1日3回まで。ほかのお試しの人が今日・同じ指紋（大きな出費・こだわり・指示の版）で作ったアドバイス（trial_advice）があれば、
 *   AI を呼ばずに使い回す（お試しの見本データは全員同じ形なので、何十人いても AI を呼ぶ回数が少なくて済む）
 * - AI には、toAdviceInput(ホームのまとめ, { bigExpenses, commitments }) を渡す（形は計算担当の prompts.ts）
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
  let summary: HomeSummary;
  try {
    summary = await getHomeSummary(now, supabase);
  } catch (e) {
    console.error("[ai-advice] ホームのまとめの読み込みに失敗:", (e as Error).message);
    return errorResponse(500, "アドバイスに使うデータの読み込みに失敗しました");
  }
  // 大きな出費（#56）とこだわり（#55）。読めなければ null
  const [bigExpenses, commitments] = await Promise.all([
    loadBigExpenses(supabase, today),
    loadCommitments(supabase),
  ]);
  // 作り直すかを決める指紋：大きな出費・こだわり・AI への指示の版。どれかを読めなければ null（AI を呼ばない側に倒す）
  const hash =
    bigExpenses && commitments
      ? adviceKey({ bigExpenses, commitments, promptVersion: PROMPT_VERSION })
      : null;
  // AI に渡すデータ：ホームのまとめ ＋ 大きな出費 ＋ こだわり（形は計算担当の toAdviceInput）
  const input: AdviceInput = toAdviceInput(summary, {
    bigExpenses: bigExpenses ?? [],
    commitments: commitments ?? [],
  });

  const fallback = (reason: AdviceFallbackReason, used: number): NextResponse => {
    const result: AdviceResult = {
      advice: fallbackAdvice(input),
      source: "fallback",
      plan,
      reason,
      cached: false,
      remainingToday: Math.max(0, limit - used),
      bigExpenses: bigExpenses ?? undefined,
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
  // その日のアドバイスがあり、指紋（大きな出費・こだわり・指示の版）が前と同じなら使い回す（小さな出費の変化では作り直さない）。
  // 大きな出費かこだわりを読めなかったときも、あれば使い回す（作り直すかを決められないので、AI を呼ばない側に倒す）
  if (saved?.advice && (hash === null || saved.data_hash === hash)) {
    const result: AdviceResult = {
      advice: saved.advice,
      source: "ai",
      plan,
      cached: true,
      remainingToday: Math.max(0, limit - used),
      bigExpenses: bigExpenses ?? undefined,
    };
    return NextResponse.json(result);
  }
  if (hash === null) return fallback("error", used);
  if (saved?.advice) console.log("[ai-advice] 大きな出費・こだわり・指示の版のどれかが変わったので作り直します");

  // お試しの人：ほかのお試しの人が、今日・同じ指紋で作ったアドバイスがあれば使い回す（AI を呼ばない・回数も数えない）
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
        bigExpenses: bigExpenses ?? undefined,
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
      feature: "advice",
      usageNote: {
        upcomingEvents: input.upcomingEvents.length,
        commitments: input.commitments.length,
        bigExpenses: input.bigExpenses.length,
      },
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
      // ほかのお試しの人も使い回せるように入れる（同じ日・同じ指紋がもうあれば、先に入れたほうを残す）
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
      bigExpenses: bigExpenses ?? undefined,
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
