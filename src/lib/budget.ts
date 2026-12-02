import type { Tables } from "../types/database";
import type { EventKind } from "./supabase/eventInput";

// 中間発表向けの計算関数は実装済み。
// 決まりは AGENTS.md の「計算の関数」を見ること。

/** 今月自由に使えるお金 */
export function freeMoney(income: number, fixedCosts: number, saving: number): number {
  return Math.max(0, income - fixedCosts - saving);
}

/** 今月あと使えるお金 */
export function monthLeft(free: number, spentThisMonth: number): number {
  return free - spentThisMonth;
}

/** 月曜〜日曜のうち、今日の月に含まれる日数分の予算。最後に10円単位で切り捨てる。 */
export function weekBudget(free: number, today: Date): number {
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  // 月内の日番号で週の範囲を表す。前月なら0以下、翌月なら月の日数を超える。
  const monday = today.getDate() - ((today.getDay() + 6) % 7);
  const firstDay = Math.max(1, monday);
  const lastDay = Math.min(daysInMonth, monday + 6);
  // ミリ秒差を使わず、夏時間に影響されない暦の日数として数える。
  const daysInWeekAndMonth = lastDay - firstDay + 1;
  return Math.floor(((free / daysInMonth) * daysInWeekAndMonth) / 10) * 10;
}

/** 今週あと使えるお金 */
export function weekLeft(weekly: number, spentThisWeek: number): number {
  return weekly - spentThisWeek;
}

/** 今日の目安 */
export function todayGuide(weekLeftAmount: number, today: Date): number {
  const daysRemaining = today.getDay() === 0 ? 1 : 8 - today.getDay();
  return Math.max(0, Math.floor(weekLeftAmount / daysRemaining / 10) * 10);
}

/** カテゴリ別の残り */
export function categoryLeft(budget: number, spent: number): number {
  return budget - spent;
}
/** 取り分け対象の予定。対象日・種類・記録済みの判定は呼び出し側で行う。 */
export type DailyBudgetPlan = {
  date: string;
  amount: number;
};

export type DailyBudgetAllocation = {
  daily: {
    date: string;
    normal: number;
    planned: number;
    guide: number;
  }[];
  plannedTotal: number;
  normalLeft: number;
  shortage: number;
};

/** 予定分を取り分け、残りを対象日へ均等に配分する。 */
export function allocateDailyBudget(
  days: readonly string[],
  weekLeft: number,
  plans: readonly DailyBudgetPlan[],
): DailyBudgetAllocation {
  const plannedTotal = plans.reduce((total, plan) => total + plan.amount, 0);
  const normalLeft = Math.max(0, weekLeft - plannedTotal);
  const shortage = Math.max(0, plannedTotal - weekLeft);

  // 対象日が無ければ日割りしない。切り捨てるのは普段使いの1日分だけ。
  const normal = days.length === 0 ? 0 : Math.floor(normalLeft / days.length / 10) * 10;
  const daily = days.map((date) => {
    const planned = plans
      .filter((plan) => plan.date === date)
      .reduce((total, plan) => total + plan.amount, 0);
    return { date, normal, planned, guide: normal + planned };
  });

  return { daily, plannedTotal, normalLeft, shortage };
}

// 画面担当の仮設定を引き継いだ初期値。実際の相場や個人の支出を表すものではない。
const EVENT_ESTIMATE_AMOUNTS: Record<EventKind, number> = {
  drink: 4000,
  meal: 1500,
  fun: 3000,
  trip: 20000,
  shop: 3000,
  work: 0,
  other: 0,
};

const EVENT_TITLE_KEYWORDS: readonly {
  kind: EventKind;
  keywords: readonly string[];
}[] = [
  { kind: "work", keywords: ["バイト", "アルバイト", "シフト"] },
  { kind: "drink", keywords: ["飲み会", "飲み", "打ち上げ"] },
  { kind: "trip", keywords: ["旅行", "日帰り旅行"] },
  { kind: "meal", keywords: ["ランチ", "ディナー", "外食"] },
  { kind: "fun", keywords: ["映画", "カラオケ", "遊び", "デート"] },
  { kind: "shop", keywords: ["買い物", "ショッピング"] },
];

/** 種類に対応する仮の目安金額（円）を返す。 */
export function estimateEventAmount(kind: EventKind): number {
  return EVENT_ESTIMATE_AMOUNTS[kind];
}

/** タイトルを部分一致で分類する。複数種類に一致する場合は「その他」。 */
export function classifyEventTitle(title: string): EventKind {
  const trimmed = title.trim();
  const matches = EVENT_TITLE_KEYWORDS.filter(({ keywords }) =>
    keywords.some((keyword) => trimmed.includes(keyword)),
  );
  return matches.length === 1 ? matches[0].kind : "other";
}

/** タイトルから種類と仮の目安金額をまとめて返す。保存や外部API呼び出しは行わない。 */
export function estimateEvent(title: string): {
  kind: EventKind;
  estimatedAmount: number;
} {
  const kind = classifyEventTitle(title);
  return { kind, estimatedAmount: estimateEventAmount(kind) };
}

/** 給与計算に必要な予定・バイト先の列だけを使う。 */
export type ShiftEvent = Pick<Tables<"events">, "id" | "title" | "kind" | "starts_at" | "ends_at" | "job_id">;
export type ShiftJob = Pick<Tables<"jobs">, "id" | "name" | "hourly_wage">;

export type ShiftPay = {
  regularMinutes: number;
  nightMinutes: number;
  totalMinutes: number;
  amount: number;
};

export type ShiftIncome = ShiftPay & {
  eventId: number;
  title: string;
  jobId: number;
  jobName: string;
  hourlyWage: number;
  nightRate: number;
  /** 対象月と重なる区間の開始・終了。UTCのISO表記。 */
  startsAt: string;
  endsAt: string;
};

export type JobIncome = ShiftPay & {
  jobId: number;
  jobName: string;
  hourlyWage: number;
  shiftCount: number;
};

export type ShiftExclusionReason =
  | "終了日時なし"
  | "不正な日時"
  | "終了日時が開始日時以下"
  | "終日相当の予定"
  | "バイト先未設定"
  | "バイト先が存在しない";

export type MonthlyShiftIncome = {
  month: string;
  shifts: ShiftIncome[];
  jobs: JobIncome[];
  totalAmount: number;
  excluded: { eventId: number; reason: ShiftExclusionReason }[];
};

const SHIFT_MINUTE_MS = 60 * 1000;
const SHIFT_DAY_MS = 24 * 60 * SHIFT_MINUTE_MS;
const SHIFT_JST_OFFSET_MS = 9 * 60 * SHIFT_MINUTE_MS;

/** タイムゾーンなしの文字列は端末依存になるので、不正な日時として扱う。 */
function shiftTimestamp(iso: string): number {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/i.exec(iso);
  const time = Date.parse(iso);
  if (!parts || !Number.isFinite(time)) return NaN;
  const zone = parts[8];
  const offsetMinutes = zone.toUpperCase() === "Z" ? 0 :
    (zone[0] === "+" ? 1 : -1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6)));
  const calendar = new Date(time + offsetMinutes * SHIFT_MINUTE_MS);
  // Date.parse が2月30日などを翌月へ補正する場合も、不正な日時として検出する。
  const expected = [Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]),
    Number(parts[4]), Number(parts[5]), Number(parts[6] ?? 0), Number((parts[7] ?? "").padEnd(3, "0"))];
  const actual = [calendar.getUTCFullYear(), calendar.getUTCMonth(), calendar.getUTCDate(),
    calendar.getUTCHours(), calendar.getUTCMinutes(), calendar.getUTCSeconds(), calendar.getUTCMilliseconds()];
  return actual.every((value, index) => value === expected[index]) ? time : NaN;
}

/** 日本時間にずらした時刻までの深夜時間。各日00〜05時と22〜24時を数える。 */
function nightMillisecondsBefore(jstTime: number): number {
  const day = Math.floor(jstTime / SHIFT_DAY_MS);
  const withinDay = jstTime - day * SHIFT_DAY_MS;
  const hour = 60 * SHIFT_MINUTE_MS;
  return day * 7 * hour + Math.min(withinDay, 5 * hour) + Math.max(0, withinDay - 22 * hour);
}

/** 検証済みの区間を計算。休憩・税・休日や時間外の手当は扱わない。 */
function shiftPayBetween(start: number, end: number, hourlyWage: number, nightRate: number): ShiftPay {
  const totalMinutes = (end - start) / SHIFT_MINUTE_MS;
  const nightMinutes = (
    nightMillisecondsBefore(end + SHIFT_JST_OFFSET_MS) -
    nightMillisecondsBefore(start + SHIFT_JST_OFFSET_MS)
  ) / SHIFT_MINUTE_MS;
  const regularMinutes = totalMinutes - nightMinutes;
  // 月内の予定1件について、通常分と深夜分を合わせた最後に1円単位で切り捨てる。
  const amount = Math.floor((regularMinutes * hourlyWage + nightMinutes * hourlyWage * nightRate) / 60);
  return { regularMinutes, nightMinutes, totalMinutes, amount };
}

/**
 * 1勤務区間の給与見込み。日本時間22〜翌05時を深夜とする。
 * 入力はタイムゾーン付きISO日時、通常は秒・ミリ秒0の分単位。秒を独自に丸めない。
 * 不正な日時・逆転区間・非有限の時給や倍率ではRangeErrorを投げる。
 */
export function estimateShiftPay(
  startsAt: string,
  endsAt: string,
  hourlyWage: number,
  nightRate = 1.25,
): ShiftPay {
  const start = shiftTimestamp(startsAt);
  const end = shiftTimestamp(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw new RangeError("不正な日時です");
  if (end <= start) throw new RangeError("終了日時は開始日時より後にしてください");
  if (!Number.isFinite(hourlyWage) || !Number.isFinite(nightRate)) {
    throw new RangeError("時給と深夜倍率は有限の数値にしてください");
  }
  return shiftPayBetween(start, end, hourlyWage, nightRate);
}

/**
 * 勤務した月の給与見込み。対象月に重なる予定を呼び出し側で取得して渡す。
 * 予定・バイト先はそれぞれIDが重複しない一覧を想定する。予定は入力順、バイト先別は登録順。
 * 除外の優先順位：終了なし→日時不正→終了が開始以下→（月外なら無視）→終日相当→未設定→先なし。
 * 00:00〜別の日の00:00の24時間以上は終日相当とみなす簡易仕様で、勤務との完全な判別ではない。
 * 手入力収入への保存・加算は行わない。現在の時給を使い、休憩・税などは未考慮。
 */
export function estimateMonthlyShiftIncome(
  month: string,
  events: readonly ShiftEvent[],
  jobs: readonly ShiftJob[],
  nightRate = 1.25,
): MonthlyShiftIncome {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError("対象月はYYYY-MM形式にしてください");
  if (!Number.isFinite(nightRate)) throw new RangeError("深夜倍率は有限の数値にしてください");
  const monthStart = Date.parse(`${month}-01T00:00:00+09:00`);
  const nextMonth = new Date(monthStart + SHIFT_JST_OFFSET_MS);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const monthEnd = nextMonth.getTime() - SHIFT_JST_OFFSET_MS;
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  const shifts: ShiftIncome[] = [];
  const excluded: MonthlyShiftIncome["excluded"] = [];

  for (const event of events) {
    if (event.kind !== "work") continue;
    const reject = (reason: ShiftExclusionReason) => excluded.push({ eventId: event.id, reason });
    if (event.ends_at === null) { reject("終了日時なし"); continue; }
    const start = shiftTimestamp(event.starts_at);
    const end = shiftTimestamp(event.ends_at);
    if (!Number.isFinite(start) || !Number.isFinite(end)) { reject("不正な日時"); continue; }
    if (end <= start) { reject("終了日時が開始日時以下"); continue; }
    if (end <= monthStart || start >= monthEnd) continue;
    if (
      end - start >= SHIFT_DAY_MS &&
      (start + SHIFT_JST_OFFSET_MS) % SHIFT_DAY_MS === 0 &&
      (end + SHIFT_JST_OFFSET_MS) % SHIFT_DAY_MS === 0
    ) { reject("終日相当の予定"); continue; }
    if (event.job_id === null) { reject("バイト先未設定"); continue; }
    const job = jobsById.get(event.job_id);
    if (!job) { reject("バイト先が存在しない"); continue; }
    if (!Number.isFinite(job.hourly_wage)) throw new RangeError("時給は有限の数値にしてください");
    const clippedStart = Math.max(start, monthStart);
    const clippedEnd = Math.min(end, monthEnd);
    shifts.push({
      eventId: event.id, title: event.title, jobId: job.id, jobName: job.name,
      hourlyWage: job.hourly_wage, nightRate,
      startsAt: new Date(clippedStart).toISOString(), endsAt: new Date(clippedEnd).toISOString(),
      ...shiftPayBetween(clippedStart, clippedEnd, job.hourly_wage, nightRate),
    });
  }

  const byJob = new Map<number, JobIncome>();
  for (const shift of shifts) {
    const total = byJob.get(shift.jobId) ?? {
      jobId: shift.jobId, jobName: shift.jobName, hourlyWage: shift.hourlyWage,
      shiftCount: 0, regularMinutes: 0, nightMinutes: 0, totalMinutes: 0, amount: 0,
    };
    total.shiftCount += 1;
    total.regularMinutes += shift.regularMinutes;
    total.nightMinutes += shift.nightMinutes;
    total.totalMinutes += shift.totalMinutes;
    total.amount += shift.amount;
    byJob.set(shift.jobId, total);
  }
  return {
    month, shifts, jobs: jobs.flatMap((job) => byJob.has(job.id) ? [byJob.get(job.id)!] : []),
    totalAmount: shifts.reduce((total, shift) => total + shift.amount, 0), excluded,
  };
}
