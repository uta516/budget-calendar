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
  /** "10:00"。開始も終了も空なら時刻なし（終日の予定として保存） */
  startTime: string;
  /** "15:00"。空なら終了なし。開始と同じか前なら次の日の終了 */
  endTime: string;
  /** 時刻なしの予定の最後の日 "2026-12-22"（何日も続く予定）。1日だけなら date と同じ。時刻があるときは使わない */
  endDate: string;
  kind: EventKind;
  amountText: string;
  jobId: number | null;
};

/** "2026-12-10T10:00:00+09:00" → ["2026-12-10", "10:00"] */
function splitIso(value: string): [string, string] {
  return [value.slice(0, 10), value.slice(11, 16)];
}

/** "2026-12-10" に n 日足した日付 */
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 時刻なし（終日の予定として保存する）行か */
export function isTimeless(row: Pick<ImportRow, "startTime" | "endTime">): boolean {
  return row.startTime === "" && row.endTime === "";
}

/** 候補 → 画面の行（最初は全部「保存する」） */
export function toImportRows(candidates: readonly ScreenshotCandidate[]): ImportRow[] {
  return candidates.map((c, i) => {
    const [date, startTime] = splitIso(c.startsAt);
    // 時刻なしの終了は「最後の日の次の日の 00:00」なので、1日戻すと最後の日
    const endDate = c.allDay && c.endsAt ? addDays(c.endsAt.slice(0, 10), -1) : date;
    return {
      key: i,
      include: true,
      title: c.title,
      date,
      startTime: c.allDay ? "" : startTime,
      endTime: c.allDay || !c.endsAt ? "" : splitIso(c.endsAt)[1],
      endDate,
      kind: c.kind,
      amountText: String(c.estimatedAmount),
      jobId: c.jobId,
    };
  });
}

/** 終了が開始と同じか前なら、次の日に終わる（夜勤など） */
function endsNextDay(row: Pick<ImportRow, "startTime" | "endTime">): boolean {
  return row.endTime !== "" && row.endTime <= row.startTime;
}

/** 時刻なしの行の最後の日（空・開始より前なら開始の日） */
function lastDate(row: Pick<ImportRow, "date" | "endDate">): string {
  return row.endDate && row.endDate > row.date ? row.endDate : row.date;
}

/** 保存できないときの注意の文（予定の追加画面と同じ決まり ＋ 時刻なしの決まり）。保存できるなら null */
export function checkImportRow(row: ImportRow): string | null {
  if (isTimeless(row)) {
    // バイトは時刻が無いと給料の見込みを出せない（終日の予定は給料の計算から外れる）
    if (row.kind === "work" && row.title.trim() !== "") return "時刻を入れてください（バイトは時刻が無いと給料を計算できません）";
    if (row.endDate && row.date && row.endDate < row.date) return "最後の日は始まりの日と同じか後にしてください";
    // タイトル・日付・金額は予定の追加画面と同じ決まりで確かめる（時刻は終日なので 00:00 とみなす）
    return checkEventForm({ ...row, startTime: "00:00", endTime: "" });
  }
  return checkEventForm({ ...row, endDayOffset: endsNextDay(row) ? 1 : 0 });
}

/** 画面の行 → addEvent に渡す形。時刻なしは、その日の 00:00 〜 最後の日の次の日の 00:00（アプリの終日の予定の形） */
export function toNewEvent(row: ImportRow, addToGoogle: boolean): NewEventInput {
  const timeless = isTimeless(row);
  const endDate = endsNextDay(row) ? addDays(row.date, 1) : row.date;
  return {
    title: row.title.trim(),
    kind: row.kind,
    startsAt: `${row.date}T${timeless ? "00:00" : row.startTime}:00+09:00`,
    endsAt: timeless
      ? `${addDays(lastDate(row), 1)}T00:00:00+09:00`
      : row.endTime
        ? `${endDate}T${row.endTime}:00+09:00`
        : null,
    estimatedAmount: Number(row.amountText.trim()),
    addToGoogle,
    // バイト先はバイトの予定にだけ付けられる
    ...(row.kind === "work" && row.jobId !== null ? { jobId: row.jobId } : {}),
  };
}
