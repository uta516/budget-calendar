// 画面から呼ぶ、スクショからの予定の読み取り（#61。データ・連携の担当）
// "use client" のコンポーネントから呼ぶ。AI の鍵はサーバー側だけで使う。
// 読み取るだけで保存はしない。候補を画面で確かめて直してから、addEvent で1件ずつ保存する

import type { ScreenshotImportResponse } from "./screenshotResult";
import {
  shrinkSize,
  SCREENSHOT_JPEG_QUALITY,
  SCREENSHOT_MAX_SIDE,
  type ScreenshotAccess,
} from "./screenshotRules";

export type { ScreenshotAccess } from "./screenshotRules";
export type { ScreenshotCandidate, ScreenshotImportResponse } from "./screenshotResult";

/** 使えるか ＋ 使えないときの文（message） */
export type ScreenshotStatus = ScreenshotAccess & { message: string | null };

async function errorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? fallback;
}

/** 今使えるか（有料版は今月の残り、お試しの人は残り、無料版は使えない）。読めなければ Error */
export async function getScreenshotStatus(): Promise<ScreenshotStatus> {
  const res = await fetch("/api/ai/screenshot", { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res, "使える回数を読めませんでした"));
  return (await res.json()) as ScreenshotStatus;
}

/** 画像を読み込む（iPhone の写真の HEIC なども、ブラウザが表示できれば読める） */
function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("この画像は読み込めませんでした。スクショ（PNG・JPEG）を選んでください"));
    };
    image.src = url;
  });
}

/**
 * 送る前に小さくする：長い辺を SCREENSHOT_MAX_SIDE（2000px）以下にして、JPEG（画質 0.85）に描き直す。
 * スマホの写真やスクショは数MBあり、そのままだと本番（Vercel）に送れる大きさを超えることがあるため
 */
export async function shrinkScreenshot(file: Blob): Promise<Blob> {
  const image = await loadImage(file);
  const { width, height } = shrinkSize(image.naturalWidth, image.naturalHeight, SCREENSHOT_MAX_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("この画像は読み込めませんでした");
  context.fillStyle = "#ffffff"; // 透明な部分は白にする（JPEG は透明にできないため）
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("この画像は読み込めませんでした"))),
      "image/jpeg",
      SCREENSHOT_JPEG_QUALITY,
    );
  });
}

/**
 * スクショから予定を読み取る。保存の候補（candidates）と、外した数（skipped）を返す。
 * shrink を false にすると小さくせずに送る（確認ページで大きさを比べる用。PNG・JPEG・4MB まで）。
 * 使えないとき（無料版・回数の上限）・失敗・時間切れは、日本語の Error を投げる
 */
export async function readScheduleScreenshot(
  file: Blob,
  { shrink = true }: { shrink?: boolean } = {},
): Promise<ScreenshotImportResponse> {
  const image = shrink ? await shrinkScreenshot(file) : file;
  const form = new FormData();
  form.append("image", image, shrink ? "screenshot.jpg" : "screenshot");
  const res = await fetch("/api/ai/screenshot", { method: "POST", body: form });
  if (!res.ok) throw new Error(await errorMessage(res, "画像を読み取れませんでした。もう一度お試しください"));
  return (await res.json()) as ScreenshotImportResponse;
}
