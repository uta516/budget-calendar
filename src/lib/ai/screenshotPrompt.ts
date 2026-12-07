// スクショから予定を読み取るときの AI への指示（#61）。
// 仮の置き場所（データ・連携担当が置いた）。計算担当が src/lib/ai/prompts.ts に移したら、import 先を変えてこのファイルを消す。
// 答えの確かめ（screenshotResult.ts）とは分けて置く。指示を変えても、確かめは外れない
// vitest から読めるように、"@/" を使わずに書く

/** 指示の版。指示を変えたら1つ上げる */
export const SCREENSHOT_PROMPT_VERSION = 1;

/** AI の役割（毎回同じ前置き） */
export const SCREENSHOT_SYSTEM =
  "あなたは、大学生のシフト表や予定表のスクリーンショットから、予定を正確に書き写すアシスタントです。" +
  "画像に書かれていないことは足さず、読めないところは空にします。";

/** Gemini に返してほしい答えの形 */
export type ScreenshotResponse = {
  items?: {
    title?: unknown;
    date?: unknown;
    startTime?: unknown;
    endTime?: unknown;
  }[];
};

/** Gemini の responseSchema（{ items: [{ title, date, startTime, endTime }] }） */
export const SCREENSHOT_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      description: "画像から読み取った予定。読み取れなければ空の配列",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING", description: "予定の名前（シフト表なら、お店やバイト先の名前）" },
          date: { type: "STRING", description: "日付 YYYY-MM-DD" },
          startTime: { type: "STRING", nullable: true, description: "開始 HH:MM（24時間）。読めなければ null" },
          endTime: { type: "STRING", nullable: true, description: "終了 HH:MM（24時間）。読めなければ null" },
        },
        required: ["title", "date", "startTime", "endTime"],
      },
    },
  },
  required: ["items"],
} as const;

/**
 * 指示の文を作る。today は日本時間の "YYYY-MM-DD"（年が書かれていない表の年を決めるため）
 */
export function buildScreenshotPrompt(today: string): string {
  return [
    "この画像は、アルバイトのシフト表や予定表のスクリーンショットです。",
    "書かれている予定を1つずつ items に入れてください。",
    "",
    "決まり：",
    "- title：予定の名前。シフト表なら、お店やバイト先の名前を入れる（分からなければ「バイト」）。画像に人の名前が並んでいても、title に人の名前は入れない",
    `- date：YYYY-MM-DD。年が書かれていなければ、今日（${today}）にいちばん近い日付になる年にする`,
    "- startTime・endTime：24時間の HH:MM（例：9時半 → 09:30、夜10時 → 22:00）。読めなければ null",
    "- 「休み」「×」「-」など、予定が無い日は入れない",
    "- 画像に書かれていない予定は作らない。同じ予定を2回入れない",
    "- 最大50件まで",
  ].join("\n");
}
