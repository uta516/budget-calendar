// スクショから読み取った予定（#61）の答えを確かめる（DB にも AI にも触らない。データ・連携の担当）
// AI に何を聞くか（screenshotPrompt.ts）とは分けて置く
// vitest から読めるように、"@/" を使わずに書く

import type { EventKind } from "../supabase/eventInput";
import type { ScreenshotResponse } from "./screenshotPrompt";

/** 1回で返す予定の数の上限 */
export const SCREENSHOT_MAX_ITEMS = 50;
/** タイトルの長さの上限（文字。予定の追加と同じ） */
export const SCREENSHOT_TITLE_MAX_LENGTH = 100;
/** 今日からこの日数より離れた日付は、読み間違いとして外す */
export const SCREENSHOT_MAX_DAYS_AWAY = 365;

/** 読み取った予定（日時は日本時間の ISO 形式） */
export type ScreenshotItem = {
  title: string;
  /** "2026-12-10T10:00:00+09:00" */
  startsAt: string;
  /** 終了。読めなければ null。開始より前の時刻なら次の日（22:00〜05:00 など） */
  endsAt: string | null;
};

export type ScreenshotParseResult = {
  items: ScreenshotItem[];
  skipped: {
    /** 開始の時刻が読めなかったので外した数 */
    noTime: number;
    /** タイトル・日付・時刻の形がおかしい、日付が離れすぎ、同じ予定が2回、件数の上限を超えた、で外した数 */
    invalid: number;
  };
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

/** "YYYY-MM-DD" が暦にある日なら、その日の UTC の0時（ミリ秒）。無ければ null */
function dayValue(date: string): number | null {
  const match = DATE_PATTERN.exec(date);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const value = Date.UTC(y, m - 1, d);
  const check = new Date(value);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return value;
}

/** "9:30" → "09:30"。allow24 なら "24:00" も（終了だけ）。形が違えば null */
function normalizeTime(value: string, allow24 = false): string | null {
  const match = TIME_PATTERN.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59) return null;
  if (hour > 23 && !(allow24 && hour === 24 && minute === 0)) return null;
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

function addDays(date: string, days: number): string {
  return new Date(dayValue(date)! + days * 86_400_000).toISOString().slice(0, 10);
}

const iso = (date: string, time: string) => `${date}T${time}:00+09:00`;

/** 空・null・"" を「読めなかった」として扱う */
function blank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

/**
 * AI の答えを確かめて、保存の候補にする（画面で確かめて直してから addEvent で保存する）。today は日本時間の "YYYY-MM-DD"。
 * - 開始の時刻が読めない行は外して skipped.noTime に数える
 * - タイトルが空・長すぎる、日付が暦に無い・今日から1年より離れている、時刻の形が違う行は外して skipped.invalid に数える
 * - 終了が読めなければ null。終了が開始と同じか前なら、次の日の終了とみなす（夜勤など）。"24:00" は次の日の 00:00
 * - 同じ予定（タイトル・開始）が2回あれば1つにする。最大 SCREENSHOT_MAX_ITEMS 件（超えた分は invalid）
 */
export function parseScreenshotAnswer(
  answer: ScreenshotResponse | null,
  today: string,
): ScreenshotParseResult {
  const items: ScreenshotItem[] = [];
  const skipped = { noTime: 0, invalid: 0 };
  const seen = new Set<string>();
  const todayValue = dayValue(today);
  const raw = Array.isArray(answer?.items) ? answer.items : [];

  for (const item of raw) {
    const title = typeof item?.title === "string" ? item.title.trim() : "";
    const date = typeof item?.date === "string" ? item.date.trim() : "";
    const day = dayValue(date);
    if (
      title === "" ||
      [...title].length > SCREENSHOT_TITLE_MAX_LENGTH ||
      day === null ||
      todayValue === null ||
      Math.abs(day - todayValue) > SCREENSHOT_MAX_DAYS_AWAY * 86_400_000
    ) {
      skipped.invalid++;
      continue;
    }
    if (blank(item.startTime)) {
      skipped.noTime++;
      continue;
    }
    const start = typeof item.startTime === "string" ? normalizeTime(item.startTime) : null;
    const endRaw = blank(item.endTime) ? null : item.endTime;
    const end = typeof endRaw === "string" ? normalizeTime(endRaw, true) : null;
    if (start === null || (endRaw !== null && end === null)) {
      skipped.invalid++;
      continue;
    }

    let endsAt: string | null = null;
    if (end !== null) {
      if (end === "24:00") endsAt = iso(addDays(date, 1), "00:00");
      else endsAt = end <= start ? iso(addDays(date, 1), end) : iso(date, end);
    }
    const startsAt = iso(date, start);
    const key = `${title}\u0000${startsAt}`;
    if (seen.has(key) || items.length >= SCREENSHOT_MAX_ITEMS) {
      skipped.invalid++;
      continue;
    }
    seen.add(key);
    items.push({ title, startsAt, endsAt });
  }

  items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { items, skipped };
}

/**
 * 画面に返す保存の候補（読み取った予定 ＋ 種類・予想金額・バイト先）。
 * source：job＝タイトルに登録したバイト先の名前があった、memory・ai・keyword は予想の決め方（estimateEventsWithAi）
 */
export type ScreenshotCandidate = ScreenshotItem & {
  kind: EventKind;
  estimatedAmount: number;
  /** バイト先（種類がバイトのときだけ） */
  jobId: number | null;
  source: "job" | "memory" | "ai" | "keyword";
};

/** /api/ai/screenshot（POST）の戻り値 */
export type ScreenshotImportResponse = {
  candidates: ScreenshotCandidate[];
  skipped: ScreenshotParseResult["skipped"];
};
