// スクショの取り込み（#61）の決まり：送れる画像と、使える回数（DB にも AI にも触らない。データ・連携の担当）
// 画面（送る前に小さくする）とサーバー（API）の両方から使う
// vitest から読めるように、"@/" を使わずに書く

/** サーバーが受け取る画像の大きさの上限（バイト）。画面は送る前に小さくするので、ふつうは 1MB より小さい */
export const SCREENSHOT_MAX_BYTES = 4 * 1024 * 1024;
/** 画面で送る前に小さくするときの、長い辺の上限（px） */
export const SCREENSHOT_MAX_SIDE = 2000;
/** 画面で送る前に JPEG にするときの画質 */
export const SCREENSHOT_JPEG_QUALITY = 0.85;
/** AI の読み取りの制限時間（ミリ秒） */
export const SCREENSHOT_TIMEOUT_MS = 20_000;

/** 有料版は1か月（日本時間）にこの回数まで */
export const SCREENSHOT_PAID_MONTHLY_LIMIT = 1;
/** お試しの人は、全部でこの回数まで */
export const SCREENSHOT_TRIAL_LIMIT = 1;
/** ai_usage の種類 */
export const SCREENSHOT_USAGE_KIND = "screenshot";

export type ScreenshotImageType = "image/png" | "image/jpeg";

/** 先頭のバイトから、PNG か JPEG かを見分ける（ファイル名や送られてきた種類は信じない）。どちらでもなければ null */
export function detectImageType(bytes: Uint8Array): ScreenshotImageType | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

/** 画像を確かめる。送れないときは理由の文、送れるときは null */
export function checkScreenshotImage(bytes: Uint8Array): { type: ScreenshotImageType } | { error: string } {
  if (bytes.length === 0) return { error: "画像が空です。別の画像を選んでください" };
  if (bytes.length > SCREENSHOT_MAX_BYTES) {
    return { error: `画像が大きすぎます（${SCREENSHOT_MAX_BYTES / 1024 / 1024}MB まで）` };
  }
  const type = detectImageType(bytes);
  if (!type) return { error: "PNG か JPEG の画像を選んでください" };
  return { type };
}

/** 長い辺を maxSide 以下にしたときの大きさ（小さい画像はそのまま） */
export function shrinkSize(
  width: number,
  height: number,
  maxSide = SCREENSHOT_MAX_SIDE,
): { width: number; height: number } {
  const longSide = Math.max(width, height);
  if (longSide <= maxSide) return { width, height };
  const scale = maxSide / longSide;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 今使えるか。reason：free＝無料版、used＝回数を使い切った */
export type ScreenshotAccess = {
  allowed: boolean;
  /** あと何回使えるか（無料版は0） */
  remaining: number;
  /** 上限（無料版は0） */
  limit: number;
  /** month＝有料版（1か月ごと）、trial＝お試し（全部で）、null＝無料版 */
  period: "month" | "trial" | null;
  reason: "free" | "used" | null;
};

/**
 * 使えるかを決める。used は、有料版なら今月（日本時間）、お試しの人なら今までに使った回数。
 * お試しの人（匿名ログイン）はプランに関係なくお試しの回数で数える
 */
export function screenshotAccess({
  plan,
  isTrial,
  used,
}: {
  plan: "free" | "paid";
  isTrial: boolean;
  used: number;
}): ScreenshotAccess {
  if (!isTrial && plan !== "paid") {
    return { allowed: false, remaining: 0, limit: 0, period: null, reason: "free" };
  }
  const limit = isTrial ? SCREENSHOT_TRIAL_LIMIT : SCREENSHOT_PAID_MONTHLY_LIMIT;
  const remaining = Math.max(0, limit - used);
  return {
    allowed: remaining > 0,
    remaining,
    limit,
    period: isTrial ? "trial" : "month",
    reason: remaining > 0 ? null : "used",
  };
}

/** 使えないときに画面に出す文 */
export function screenshotDeniedMessage(access: ScreenshotAccess): string {
  if (access.reason === "free") return "スクショからの読み込みは、有料版の機能です（設定でプランを切りかえられます）";
  if (access.period === "trial") return "お試しでは、スクショからの読み込みは1回までです";
  return "スクショからの読み込みは、1か月に1回までです。来月また使えます";
}
