// スクショから読み取った候補を、画面で直せる行にする・保存できる形に戻す（#61。DB に触らない。テストは importRows.test.ts）
// データ担当が最小限で作った画面の部品。画面担当があとで自由に作り直してよい
// vitest から読めるように、"@/" を使わずに書く

import type { ScreenshotCandidate } from "../../lib/ai/screenshotResult";
import type { EventKind, NewEventInput } from "../../lib/supabase/eventInput";
import { checkEventForm } from "../event/validateEvent";

/** 画面で直せる1行 */
export type ImportRow = {
  key: number;
  /** 保存するか */
  include: boolean;
  title: string;
  /** "2026-12-10" */
  date: string;
  /** "10:00" */
  startTime: string;
  /** "15:00"。空なら終了なし。開始と同じか前なら次の日の終了 */
  endTime: string;
  kind: EventKind;
  amountText: string;
  jobId: number | null;
};

/** "2026-12-10T10:00:00+09:00" → ["2026-12-10", "10:00"] */
function splitIso(value: string): [string, string] {
  return [value.slice(0, 10), value.slice(11, 16)];
}

/** 候補 → 画面の行（最初は全部「保存する」） */
export function toImportRows(candidates: readonly ScreenshotCandidate[]): ImportRow[] {
  return candidates.map((c, i) => {
    const [date, startTime] = splitIso(c.startsAt);
    return {
      key: i,
      include: true,
      title: c.title,
      date,
      startTime,
      endTime: c.endsAt ? splitIso(c.endsAt)[1] : "",
      kind: c.kind,
      amountText: String(c.estimatedAmount),
      jobId: c.jobId,
    };
  });
}

/** "2026-12-10" の次の日 */
function nextDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** 終了が開始と同じか前なら、次の日に終わる（夜勤など） */
function endsNextDay(row: Pick<ImportRow, "startTime" | "endTime">): boolean {
  return row.endTime !== "" && row.endTime <= row.startTime;
}

/** 保存できないときの注意の文（予定の追加画面と同じ決まり）。保存できるなら null */
export function checkImportRow(row: ImportRow): string | null {
  return checkEventForm({ ...row, endDayOffset: endsNextDay(row) ? 1 : 0 });
}

/** 画面の行 → addEvent に渡す形 */
export function toNewEvent(row: ImportRow, addToGoogle: boolean): NewEventInput {
  const endDate = endsNextDay(row) ? nextDay(row.date) : row.date;
  return {
    title: row.title.trim(),
    kind: row.kind,
    startsAt: `${row.date}T${row.startTime}:00+09:00`,
    endsAt: row.endTime ? `${endDate}T${row.endTime}:00+09:00` : null,
    estimatedAmount: Number(row.amountText.trim()),
    addToGoogle,
    // バイト先はバイトの予定にだけ付けられる
    ...(row.kind === "work" && row.jobId !== null ? { jobId: row.jobId } : {}),
  };
}
