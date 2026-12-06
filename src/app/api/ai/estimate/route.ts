import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { estimateEventsWithAi } from "@/lib/ai/estimateEvents";
import type { EventEstimateResult } from "@/lib/ai/estimate";

/** タイトルの長さの上限（文字） */
const TITLE_MAX_LENGTH = 100;

function errorResponse(status: number, message: string) {
  return NextResponse.json({ error: message, needsRelogin: status === 401 }, { status });
}

/**
 * POST /api/ai/estimate  { title }
 * 予定のタイトルから、種類と予想金額を予想する（#57。予定の追加画面の「AIで予想」ボタンから）。
 * - 先に覚えた金額（estimate_memory）を探し、あればそれ（source: "memory"。AI は呼ばず、回数も数えない）。
 *   無料版は本人が保存・変更した記録だけ、有料版は90日以内の AI の記録も使う
 * - 有料版（お試しの人も）だけ AI を使う。無料版・失敗・時間切れ（8秒）・回数の上限のときは estimateEvent（キーワード）
 * - 回数は、有料版は1人1日20回、お試しの人は5回まで（アドバイスとは別に数える）
 * 戻り値：EventEstimateResult（src/lib/ai/estimate.ts）
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return errorResponse(401, "ログインしていません。もう一度ログインしてください");
  }

  const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return errorResponse(400, "予定のタイトルを入れてください");
  }
  if (title.length > TITLE_MAX_LENGTH) {
    return errorResponse(400, `予定のタイトルは${TITLE_MAX_LENGTH}文字までにしてください`);
  }

  const [estimate] = await estimateEventsWithAi(supabase, user.id, [title], {
    isTrial: user.is_anonymous === true,
  });
  const result: EventEstimateResult = estimate;
  return NextResponse.json(result);
}
