import { jstDate } from "@/components/calendar/dates";

const JST = "Asia/Tokyo";

/** ISO の日時 → 日本時間の時刻 "19:00"（入力欄の type="time" に入れる形。0時は "00:00"） */
function inputTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("sv-SE", {
    timeZone: JST,
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "2026-11-28" に n 日足した日付 */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 2つの日付 "2026-11-28" の差（日数） */
function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export type FormTimes = {
  /** 始まる日 "2026-11-28" */
  date: string;
  startTime: string;
  /** 終了なしなら "" */
  endTime: string;
  /** 終わる日が始まる日の何日後か（夜をまたぐシフト・終日の予定なら 1 以上） */
  endDayOffset: number;
};

/** 保存してある予定の日時 → 入力欄の値 */
export function toFormTimes(startsAt: string, endsAt: string | null): FormTimes {
  const date = jstDate(startsAt);
  const startTime = inputTime(startsAt);
  if (!endsAt) return { date, startTime, endTime: "", endDayOffset: 0 };
  return {
    date,
    startTime,
    endTime: inputTime(endsAt),
    endDayOffset: Math.max(0, daysBetween(date, jstDate(endsAt))),
  };
}
