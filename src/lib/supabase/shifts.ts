// 給料の見込み（#58）：バイトの予定とバイト先から、その月の給料の見込みを作る（データ・連携の担当）
// 計算そのものは budget.ts の estimateMonthlyShiftIncome（計算担当）。ここは読み込みと、渡す前後の整え
// vitest から読めるように、"@/" を使わずに書く（型だけの import は大丈夫）

import {
  estimateMonthlyShiftIncome,
  type JobIncome,
  type ShiftEvent,
  type ShiftExclusionReason,
  type ShiftIncome,
  type ShiftJob,
} from "../budget";
import { fail, getSupabase, type DataClient } from "./helpers";
import { getJobs } from "./jobs";
import { isMonth, monthTimeRange, toJstDate } from "./month";

export type { JobIncome, ShiftIncome, ShiftExclusionReason } from "../budget";

/** 計算から外れたバイトの予定（画面で「〇〇の予定は終了時刻がありません」などと案内するため） */
export type ExcludedShift = {
  eventId: number;
  title: string;
  /** 始まる日（日本時間 "YYYY-MM-DD"） */
  date: string;
  reason: ShiftExclusionReason;
};

/** その月の給料の見込み */
export type ShiftIncomeSummary = {
  /** "2026-12" */
  month: string;
  /** 給料の見込みの合計（円）。エラーのときは 0 */
  totalAmount: number;
  /** バイト先ごと（登録した順） */
  jobs: JobIncome[];
  /** 予定ごと（月をまたぐ勤務は、その月に入る分だけ） */
  shifts: ShiftIncome[];
  /** 計算から外れたバイトの予定 */
  excluded: ExcludedShift[];
  /** バイト先が1つ以上あるか（画面で「バイト代はシフトから自動で計算されます」を出すため） */
  hasJobs: boolean;
  /** 計算でエラーが出たときの理由。ふだんは null（そのとき totalAmount は 0） */
  error: string | null;
};

/** 深夜の倍率。settings の night_rate は使わず 1.25 で固定する（#58 で決めたこと） */
export const SHIFT_NIGHT_RATE = 1.25;

/**
 * 日時を、計算担当の関数が読める形（ミリ秒まで・UTC の "Z"）にそろえる。
 * DB から来る日時はマイクロ秒（小数6桁）が付くことがあり、そのままだと「不正な日時」になるため。
 * 読めない文字列は、そのまま返す（計算側で「不正な日時」として外れる）
 */
export function normalizeTimestamp(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : value;
}

/**
 * 読み込んだバイトの予定とバイト先から、給料の見込みを作る（DB に触らない）。
 * estimateMonthlyShiftIncome がエラーを出しても止めず、合計0円と理由を返す
 */
export function buildShiftIncome(
  month: string,
  events: readonly ShiftEvent[],
  jobs: readonly ShiftJob[],
): ShiftIncomeSummary {
  const hasJobs = jobs.length > 0;
  const normalized = events.map((e) => ({
    ...e,
    starts_at: normalizeTimestamp(e.starts_at),
    ends_at: e.ends_at === null ? null : normalizeTimestamp(e.ends_at),
  }));

  try {
    const result = estimateMonthlyShiftIncome(month, normalized, jobs, SHIFT_NIGHT_RATE);
    const byId = new Map(events.map((e) => [e.id, e]));
    return {
      month,
      totalAmount: result.totalAmount,
      jobs: result.jobs,
      shifts: result.shifts,
      excluded: result.excluded.map(({ eventId, reason }) => {
        const event = byId.get(eventId);
        return {
          eventId,
          title: event?.title ?? "",
          date: event ? safeJstDate(event.starts_at) : "",
          reason,
        };
      }),
      hasJobs,
      error: null,
    };
  } catch (e) {
    console.error("給料の見込みの計算に失敗:", e);
    return {
      month,
      totalAmount: 0,
      jobs: [],
      shifts: [],
      excluded: [],
      hasJobs,
      error: `給料の見込みを計算できませんでした（${e instanceof Error ? e.message : String(e)}）`,
    };
  }
}

function safeJstDate(value: string): string {
  return Number.isFinite(Date.parse(value)) ? toJstDate(value) : "";
}

/**
 * その月（日本時間）にかかるバイト（work）の予定。
 * - starts_at < 月の終わり かつ ends_at > 月のはじめ（月をまたぐ勤務も入る）
 * - 終了日時が無い予定は、その月に始まるものを入れる（「終了日時なし」として案内するため）
 */
export async function getShiftEvents(month: string, client?: DataClient): Promise<ShiftEvent[]> {
  if (!isMonth(month)) {
    throw new Error("月は \"2026-11\" の形で指定してください");
  }
  const { from, to } = monthTimeRange(month);
  const { data, error } = await getSupabase(client)
    .from("events")
    .select("id, title, kind, starts_at, ends_at, job_id")
    .eq("kind", "work")
    .lt("starts_at", to)
    .or(`ends_at.gt."${from}",and(ends_at.is.null,starts_at.gte."${from}")`)
    .order("starts_at")
    .order("id");
  if (error) fail("バイトの予定の読み込みに失敗しました", error);
  return data;
}

/**
 * その月の給料の見込み。計算でエラーが出ても止めず、合計0円と error（理由）を返す。
 * 読み込みに失敗したときは、日本語のメッセージで Error を投げる
 */
export async function getShiftIncome(month: string, client?: DataClient): Promise<ShiftIncomeSummary> {
  const [events, jobs] = await Promise.all([getShiftEvents(month, client), getJobs(client)]);
  return buildShiftIncome(month, events, jobs);
}
