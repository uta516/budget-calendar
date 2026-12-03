import type { ExcludedShift } from "@/lib/supabase";

/** 分 → 「12時間30分」「5時間」「45分」 */
export function hoursText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}分`;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

/** 計算から外れた理由 → 「〜ので」の形の文 */
const REASON_TEXT: Record<ExcludedShift["reason"], string> = {
  終了日時なし: "終了時刻が無いので",
  不正な日時: "日時が読み取れないので",
  終了日時が開始日時以下: "終了が開始より前になっているので",
  終日相当の予定: "終日の予定なので",
  バイト先未設定: "バイト先が選ばれていないので",
  バイト先が存在しない: "付いているバイト先が見つからないので",
};

/** 「12月5日の『カフェ』は終了時刻が無いので、給料の見込みに入っていません」 */
export function excludedText(shift: ExcludedShift): string {
  const [, m, d] = shift.date.split("-").map(Number);
  const reason = REASON_TEXT[shift.reason] ?? "計算できないので";
  return `${m}月${d}日の「${shift.title}」は${reason}、給料の見込みに入っていません`;
}
