// スクショから予定を読み取るときの AI への指示（#61）。
// 仮の置き場所（データ・連携担当が置いた）。計算担当が src/lib/ai/prompts.ts に移したら、import 先を変えてこのファイルを消す。
// 答えの確かめ（screenshotResult.ts）とは分けて置く。指示を変えても、確かめは外れない
// vitest から読めるように、"@/" を使わずに書く

/** 指示の版。指示を変えたら1つ上げる（2：カレンダーアプリの月の表示も読む・時刻なし・endDate） */
export const SCREENSHOT_PROMPT_VERSION = 2;

/** AI の役割（毎回同じ前置き） */
export const SCREENSHOT_SYSTEM =
  "あなたは、大学生のシフト表・予定表・カレンダーアプリのスクリーンショットから、予定を正確に書き写すアシスタントです。" +
  "画像に書かれていないことは足さず、読めないところは空にします。";

/** Gemini に返してほしい答えの形 */
export type ScreenshotResponse = {
  items?: {
    title?: unknown;
    date?: unknown;
    startTime?: unknown;
    endTime?: unknown;
    endDate?: unknown;
  }[];
};

/** Gemini の responseSchema（{ items: [{ title, date, startTime, endTime, endDate }] }） */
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
          date: { type: "STRING", description: "日付 YYYY-MM-DD（何日も続く予定は最初の日）" },
          startTime: { type: "STRING", nullable: true, description: "開始 HH:MM（24時間）。書かれていなければ null" },
          endTime: { type: "STRING", nullable: true, description: "終了 HH:MM（24時間）。書かれていなければ null" },
          endDate: {
            type: "STRING",
            nullable: true,
            description: "時刻の無い予定が何日も続くときの最後の日 YYYY-MM-DD。1日だけの予定・時刻のある予定は null",
          },
        },
        required: ["title", "date", "startTime", "endTime", "endDate"],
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
    "この画像は、アルバイトのシフト表・予定表、またはカレンダーアプリのスクリーンショットです。",
    "カレンダーアプリは、予定の一覧（リスト）の表示のことも、月の表示（日付のマスに予定の名前が並ぶ形）のこともあります。",
    "書かれている予定を1つずつ items に入れてください。",
    "",
    "決まり：",
    "- title：予定の名前。シフト表なら、お店やバイト先の名前を入れる（分からなければ「バイト」）。画像に人の名前が並んでいても、title に人の名前は入れない",
    "- title が途中で切れていたら（「…」「...」で終わる、マスの端で文字が切れている）、見えている文字までをそのまま入れる。「…」は入れない。続きを想像して足さない（例：「ゼミの打ち上」と見えたら、「げ」を足さない）",
    `- date：YYYY-MM-DD。年が書かれていなければ、今日（${today}）にいちばん近い日付になる年にする`,
    "- startTime・endTime：24時間の HH:MM（例：9時半 → 09:30、夜10時 → 22:00）。画像に時刻が書かれていなければ null（時刻を想像して入れない）",
    "- endDate：時刻の無い予定が何日も続くとき（横に長い帯など）だけ、最後の日を YYYY-MM-DD で入れる。そのときは1件だけ入れ、日ごとに分けない。それ以外は null",
    "- 「休み」「×」「-」など、予定が無い日は入れない",
    "- 画像に書かれていない予定は作らない。同じ予定を2回入れない",
    "- 最大50件まで",
    "",
    "月の表示のとき：",
    "- 見出しの年と月（例：「2026年12月」「December 2026」）と、マスの日にちから date を決める",
    "- 前の月・次の月の日（薄い色のマス）にある予定は、その月の日付にする（例：12月の表のいちばん前にある「30」は 11月30日）",
    "- 予定の日付は、その予定と同じ週の行で、同じ列のマスの上にある日にちで決める（下の週の日にちと取り違えない）。何日も続く帯は、帯の左はしの列が最初の日、右はしの列が最後の日",
    "- マスの中に時刻が書かれていれば startTime に入れる。名前だけなら startTime・endTime は null",
    "- 祝日・行事の名前（例：「元日」「成人の日」「クリスマス」「バレンタインデー」）は予定ではないので入れない。日付の数字の近くに、色の帯や枠が無く文字だけで書かれた名前は、たいてい祝日・行事",
    "- 六曜（大安など）、曜日、週の番号も入れない",
    "- 「+2」「他3件」のように隠れている予定は、名前が見えないので入れない",
    "- 色の点や印だけで名前が無いものは入れない",
  ].join("\n");
}
