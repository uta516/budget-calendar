// スクショから予定を読み取る（#61。サーバー専用。データ・連携の担当）
// 使うところ：/api/ai/screenshot（読み取るだけで保存はしない。保存は画面で確かめて直してから addEvent）
// 画像はこの中で Gemini に送るだけで、保存もログへの出力もしない（ログはトークン数の [gemini-usage] と件数だけ）
import "server-only";

import type { DataClient } from "@/lib/supabase/helpers";
import { currentMonth, monthDateRange, toJstDate } from "@/lib/supabase/month";
import { getPlan } from "@/lib/supabase/settings";
import { generateJson } from "./gemini";
// 仮の指示（計算担当が prompts.ts に移したら、ここの import を変える）
import {
  buildScreenshotPrompt,
  SCREENSHOT_SCHEMA,
  SCREENSHOT_SYSTEM,
  type ScreenshotResponse,
} from "./screenshotPrompt";
import { parseScreenshotAnswer, type ScreenshotParseResult } from "./screenshotResult";
import {
  screenshotAccess,
  SCREENSHOT_TIMEOUT_MS,
  SCREENSHOT_USAGE_KIND,
  type ScreenshotAccess,
  type ScreenshotImageType,
} from "./screenshotRules";

/**
 * 今使えるか（有料版は今月の回数、お試しの人は今までの回数で数える。無料版は使えない）。
 * プラン・回数を読めなかったときは Error（使えるかが分からないまま AI を呼ばないため）
 */
export async function loadScreenshotAccess(
  supabase: DataClient,
  userId: string,
  isTrial: boolean,
  now: Date = new Date(),
): Promise<ScreenshotAccess> {
  const plan = await getPlan(supabase);
  if (!isTrial && plan !== "paid") return screenshotAccess({ plan, isTrial, used: 0 });

  let query = supabase
    .from("ai_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("kind", SCREENSHOT_USAGE_KIND);
  if (!isTrial) {
    const { from, to } = monthDateRange(currentMonth(now));
    query = query.gte("usage_date", from).lt("usage_date", to);
  }
  const { data, error } = await query;
  if (error) throw new Error(`スクショの回数を読めませんでした：${error.message}`);
  const used = (data ?? []).reduce((sum, row) => sum + row.count, 0);
  return screenshotAccess({ plan, isTrial, used });
}

/**
 * 1回使ったと数える（AI が答えたあと。読み取れた予定が0件でも数える。失敗・時間切れでは呼ばない）。
 * 数えられなかったときは Error を投げず、ログに出すだけ（読み取った結果は返すため）
 */
export async function recordScreenshotUse(
  supabase: DataClient,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const today = toJstDate(now);
  const { data, error: readError } = await supabase
    .from("ai_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("usage_date", today)
    .eq("kind", SCREENSHOT_USAGE_KIND)
    .maybeSingle();
  if (readError) {
    console.error("[ai-screenshot] 回数を読めず、数えられませんでした:", readError.message);
    return;
  }
  const { error } = await supabase.from("ai_usage").upsert(
    {
      user_id: userId,
      usage_date: today,
      kind: SCREENSHOT_USAGE_KIND,
      count: (data?.count ?? 0) + 1,
      updated_at: now.toISOString(),
    },
    { onConflict: "user_id,usage_date,kind" },
  );
  if (error) console.error("[ai-screenshot] 回数を数えられませんでした:", error.message);
}

/**
 * 画像を Gemini に送って、予定を読み取る（20秒で打ち切る）。
 * 失敗・時間切れは GeminiError を投げる（呼ぶ側で回数を数えずに知らせる）
 */
export async function readScreenshot(
  image: { type: ScreenshotImageType; bytes: Uint8Array },
  now: Date = new Date(),
): Promise<ScreenshotParseResult> {
  const today = toJstDate(now);
  const answer = await generateJson<ScreenshotResponse>(buildScreenshotPrompt(today), SCREENSHOT_SCHEMA, {
    system: SCREENSHOT_SYSTEM,
    temperature: 0,
    timeoutMs: SCREENSHOT_TIMEOUT_MS,
    images: [{ mimeType: image.type, data: Buffer.from(image.bytes).toString("base64") }],
    feature: "screenshot",
    usageNote: { kb: Math.round(image.bytes.length / 1024) },
  });
  const result = parseScreenshotAnswer(answer, today);
  console.log(
    `[ai-screenshot] 読み取り：${result.items.length}件（時刻なし ${result.items.filter((i) => i.allDay).length}件・形がおかしく外した ${result.skipped.invalid}件）`,
  );
  return result;
}
