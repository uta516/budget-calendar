import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { estimateEventsWithAi } from "@/lib/ai/estimateEvents";
import { GeminiError, hasGeminiKey } from "@/lib/ai/gemini";
import { loadScreenshotAccess, readScreenshot, recordScreenshotUse } from "@/lib/ai/screenshotImport";
import { checkScreenshotImage, SCREENSHOT_MAX_BYTES, screenshotDeniedMessage } from "@/lib/ai/screenshotRules";
import type { ScreenshotImportResponse } from "@/lib/ai/screenshotResult";
import type { EventEstimate } from "@/lib/ai/estimateResult";
import { titlesToEstimate, toCandidates } from "./_lib/candidates";

// AI の読み取り（20秒）＋ 種類と金額の予想（8秒）に、余裕をもたせる
export const maxDuration = 60;

function errorResponse(status: number, message: string) {
  return NextResponse.json({ error: message, needsRelogin: status === 401 }, { status });
}

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/**
 * GET /api/ai/screenshot  今使えるか（#61）
 * 戻り値：ScreenshotAccess（{ allowed, remaining, limit, period, reason }）＋ message（使えないときの文）
 */
export async function GET() {
  const { supabase, user } = await currentUser();
  if (!user) return errorResponse(401, "ログインしていません。もう一度ログインしてください");
  try {
    const access = await loadScreenshotAccess(supabase, user.id, user.is_anonymous === true);
    return NextResponse.json({ ...access, message: access.allowed ? null : screenshotDeniedMessage(access) });
  } catch (e) {
    console.error("[ai-screenshot]", (e as Error).message);
    return errorResponse(500, "使える回数を読めませんでした。もう一度お試しください");
  }
}

/**
 * POST /api/ai/screenshot  multipart/form-data の image（1枚）
 * スクショから予定を読み取って、保存の候補を返す（#61）。保存はしない（画面で確かめて直してから addEvent で保存する）
 * - 有料版は1か月1回、お試しの人は1回。無料版は 403、使い切っていれば 429
 * - 画像は PNG・JPEG、1枚、4MB まで。保存せず、ログにも中身を出さない
 * - AI は20秒で打ち切る。失敗・時間切れは回数を数えない。答えが出たら、予定が0件でも数える
 * - 種類と金額は、バイト先の名前 → 覚えた金額 → AI の予想 → キーワードの順で決める（Google 同期と同じ）
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await currentUser();
  if (!user) return errorResponse(401, "ログインしていません。もう一度ログインしてください");
  const isTrial = user.is_anonymous === true;

  // 1. 使えるか
  let access;
  try {
    access = await loadScreenshotAccess(supabase, user.id, isTrial);
  } catch (e) {
    console.error("[ai-screenshot]", (e as Error).message);
    return errorResponse(500, "使える回数を読めませんでした。もう一度お試しください");
  }
  if (!access.allowed) {
    return errorResponse(access.reason === "free" ? 403 : 429, screenshotDeniedMessage(access));
  }

  // 2. 画像（1枚だけ）
  const form = await request.formData().catch(() => null);
  const files = form?.getAll("image") ?? [];
  if (files.length !== 1 || !(files[0] instanceof File)) {
    return errorResponse(400, "画像を1枚選んでください");
  }
  if (files[0].size > SCREENSHOT_MAX_BYTES) {
    return errorResponse(413, `画像が大きすぎます（${SCREENSHOT_MAX_BYTES / 1024 / 1024}MB まで）`);
  }
  const bytes = new Uint8Array(await files[0].arrayBuffer());
  const checked = checkScreenshotImage(bytes);
  if ("error" in checked) return errorResponse(400, checked.error);

  if (!hasGeminiKey()) {
    return errorResponse(503, "今は AI が使えません（回数は減っていません）");
  }

  // 3. 読み取る（失敗・時間切れは数えない）
  let read;
  try {
    read = await readScreenshot({ type: checked.type, bytes });
  } catch (e) {
    if (e instanceof GeminiError) {
      console.error(`[ai-screenshot] 読み取りに失敗（${e.kind}）:`, e.message);
      return errorResponse(
        e.kind === "timeout" ? 504 : 502,
        e.kind === "timeout"
          ? "20秒以内に読み取れませんでした。もう一度お試しください（回数は減っていません）"
          : "画像を読み取れませんでした。もう一度お試しください（回数は減っていません）",
      );
    }
    console.error("[ai-screenshot] 読み取りに失敗:", (e as Error).message);
    return errorResponse(500, "画像を読み取れませんでした。もう一度お試しください（回数は減っていません）");
  }
  await recordScreenshotUse(supabase, user.id);

  // 4. 種類・金額・バイト先（バイト先を読めなくても、名前で決めないだけで続ける）
  const { data: jobs, error: jobsError } = await supabase.from("jobs").select("id, name").order("id");
  if (jobsError) console.error("[ai-screenshot] バイト先を読めませんでした:", jobsError.message);
  const jobList = jobs ?? [];
  const titles = [...new Set(titlesToEstimate(read.items, jobList))];
  const estimates = await estimateEventsWithAi(supabase, user.id, titles, { isTrial }); // Error は投げない
  const byTitle = new Map<string, EventEstimate>(titles.map((t, i) => [t, estimates[i]]));

  const response: ScreenshotImportResponse = {
    candidates: toCandidates(read.items, jobList, byTitle),
    skipped: read.skipped,
  };
  return NextResponse.json(response);
}
