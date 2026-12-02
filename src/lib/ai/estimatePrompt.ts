// AI に予定の種類と金額を予想してもらうときの指示（#57）
// ※ 仮の指示。データ・連携担当が「動くところまで」置いた。
//    計算担当が、このファイルの中身を src/lib/ai/prompts.ts に移して直す前提
//    （移したら、src/lib/ai/estimateEvents.ts の import を1行変えるだけで済む）。
//
// 流れ（呼ぶ側：src/lib/ai/estimateEvents.ts）
//   1. 予定のタイトルの一覧から buildEstimatePrompt() でプロンプトを作り、Gemini に渡す
//   2. Gemini は ESTIMATE_SCHEMA の形（{ "items": [{ "index", "kind", "amount" }] }）の JSON で答える
//   3. 呼ぶ側（src/lib/ai/estimateResult.ts）で、種類・金額が正しいかを確かめる。おかしい答えは estimateEvent（キーワード）に戻す
//
// vitest から読めるように、"@/" を使わずに書く

import { EVENT_KINDS } from "../supabase/eventInput";

/** Gemini に返してほしい JSON の形：{ "items": [{ "index": 0, "kind": "drink", "amount": 4000 }, ...] } */
export const ESTIMATE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          index: { type: "INTEGER", description: "予定の番号（質問の一覧の番号と同じ）" },
          kind: { type: "STRING", enum: [...EVENT_KINDS], description: "予定の種類" },
          amount: { type: "INTEGER", description: "その予定で使いそうな金額（円の整数）" },
        },
        required: ["index", "kind", "amount"],
      },
    },
  },
  required: ["items"],
};

/** Gemini の答えの形（中身はまだ確かめていない） */
export type EstimateResponse = {
  items?: { index?: unknown; kind?: unknown; amount?: unknown }[];
};

/** プロンプト（system＝AI の役割、prompt＝毎回の質問）。titles の順番が index になる */
export function buildEstimatePrompt(titles: readonly string[]): { system: string; prompt: string } {
  const system = [
    "あなたは大学生向け家計簿アプリのアシスタントです。",
    "カレンダーの予定のタイトルから、予定の種類と、その予定で使いそうな金額（1人分・円の整数）を予想してください。",
    "種類は次のどれかにしてください：",
    "drink（飲み会）、meal（食事・カフェ）、fun（遊び・映画・カラオケ・ライブなど）、trip（旅行・遠出）、shop（買い物）、work（アルバイト・シフト）、other（そのほか）。",
    "金額は、大学生の1回の出費の目安で考えてください。",
    "目安：飲み会 3,000〜5,000円、食事 800〜2,000円、遊び 1,000〜4,000円、旅行 5,000〜30,000円、買い物 2,000〜5,000円。",
    "アルバイト（work）と、お金がかからない予定（授業・ゼミ・会議・課題・通院など）は 0円にしてください。",
    "分からない予定は other・0円にしてください。",
    "すべての予定に、質問の番号（index）をそのまま付けて答えてください。",
  ].join("\n");

  const prompt = [
    "次の予定の種類と金額を予想してください。",
    "",
    ...titles.map((title, index) => `${index}: ${title}`),
  ].join("\n");

  return { system, prompt };
}
