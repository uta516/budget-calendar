// 無料版のキャラクターが話す、決まった応援の言葉（#54・#59）。AI は使わない
// 言葉の中身は仮。画面担当（キャラクターの話し方）が自由に直してよい（数は5つでなくてもよい）
// vitest から読めるように、"@/" を使わずに書く

/** 応援の言葉（数字は入れない。アドバイスではなく応援） */
export const CHEER_MESSAGES: readonly string[] = [
  "今日もお疲れさま！予定をチェックしながら、いっしょにやりくりしていこう。",
  "使ったお金を記録できたら、それだけで花まる！今日もコツコツいこう。",
  "楽しい予定もちゃんと大事にしようね。そのための予算だよ。",
  "ちょっと使いすぎた日があっても大丈夫。明日から立て直せばOK！",
  "目標まで少しずつ近づいてるよ。この調子でいこう！",
];

/**
 * 日付（日本時間の "YYYY-MM-DD"）で応援の言葉を1つ選ぶ。同じ日は同じ言葉、日が変わると次の言葉になる
 */
export function cheerMessage(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / (24 * 60 * 60 * 1000));
  const index = ((dayNumber % CHEER_MESSAGES.length) + CHEER_MESSAGES.length) % CHEER_MESSAGES.length;
  return CHEER_MESSAGES[index];
}

/** アドバイスの作り方：cheer＝応援の言葉（AI を呼ばない）、ai＝AI で作る（今までどおり） */
export type AdviceMode = "cheer" | "ai";

/**
 * プランから、アドバイスの作り方を決める。
 * 有料版（paid）だけ AI を使う。無料版（free）と、プランを読めなかったとき（null）は AI を呼ばない（使いすぎを防ぐため）
 */
export function adviceMode(plan: "free" | "paid" | null): AdviceMode {
  return plan === "paid" ? "ai" : "cheer";
}
