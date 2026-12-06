// Googleカレンダー → events の同期処理（サーバー専用）
// /api/calendar/sync（月を指定）、/api/calendar/auto-sync、/auth/callback（ログイン直後）から使う

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { monthTimeRange } from "@/lib/supabase/month";
import {
  getEvent,
  GoogleApiError,
  GoogleReauthError,
  listEvents,
  refreshAccessToken,
  timesChanged,
  toEventTimes,
  type EventTimes,
} from "./google";
import { pickJobForTitle, type JobCandidate } from "./jobAssign";
import { jobFromTitle, newGoogleEventRow } from "./newEventRow";
import { estimateEventsWithAi } from "@/lib/ai/estimateEvents";
import type { EventEstimate } from "@/lib/ai/estimateResult";

type Supabase = SupabaseClient<Database>;

export type SyncCounts = { added: number; updated: number; deleted: number };

export const RELOGIN_MESSAGE = "もう一度ログインしてください";

/** 同期の失敗。status と message は、そのまま API のレスポンスに使える */
export class CalendarSyncError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
  /** 再ログインが必要か */
  get needsRelogin(): boolean {
    return this.status === 401;
  }
}

/** signal で打ち切られた */
export class CalendarSyncAbortedError extends Error {}

// 期限の5分前から、トークンを更新する
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
// .in() に一度に渡す id の数（URL が長くなりすぎないように）
const IN_CHUNK = 100;

type ExistingEvent = EventTimes & { id: number; google_event_id: string };

/**
 * 使える access_token を返す（期限が近ければ refresh_token で更新し、google_tokens に保存する）。
 * 同期と、Google への書き込み（/api/calendar/events）の両方で使う。
 * 失敗したら CalendarSyncError（再ログインが必要なら status 401）を投げる
 */
export async function getAccessToken(
  supabase: Supabase,
  userId: string,
  signal: AbortSignal = new AbortController().signal,
): Promise<string> {
  const { data: token, error: tokenError } = await supabase
    .from("google_tokens")
    .select("access_token, refresh_token, expires_at")
    .eq("user_id", userId)
    .abortSignal(signal)
    .maybeSingle();
  // 打ち切り（AbortError）は想定どおりなので、エラーのログは出さずに上へ伝える
  signal.throwIfAborted();
  if (tokenError) {
    console.error("google_tokens の読み込みに失敗:", tokenError.message);
    throw new CalendarSyncError(500, "Googleの認証情報の読み込みに失敗しました");
  }
  if (!token) {
    throw new CalendarSyncError(401, RELOGIN_MESSAGE);
  }

  if (Date.parse(token.expires_at) - REFRESH_MARGIN_MS > Date.now()) {
    return token.access_token;
  }
  if (!token.refresh_token) {
    throw new CalendarSyncError(401, RELOGIN_MESSAGE);
  }

  let refreshed: { accessToken: string; expiresAt: string };
  try {
    refreshed = await refreshAccessToken(token.refresh_token, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    console.error("Googleトークンの更新に失敗:", (e as Error).message);
    if (e instanceof GoogleReauthError) {
      throw new CalendarSyncError(401, RELOGIN_MESSAGE);
    }
    throw new CalendarSyncError(500, "Googleトークンの更新に失敗しました");
  }

  const { data: saved, error } = await supabase
    .from("google_tokens")
    .update({
      access_token: refreshed.accessToken,
      expires_at: refreshed.expiresAt,
    })
    .eq("user_id", userId)
    .select("user_id")
    .abortSignal(signal);
  signal.throwIfAborted();
  // RLS などで0件になっても error は null なので、件数も確かめる
  if (error || saved.length === 0) {
    console.error("google_tokens の更新に失敗:", error?.message ?? "更新件数が0件");
    throw new CalendarSyncError(401, RELOGIN_MESSAGE);
  }
  return refreshed.accessToken;
}

/** 1か月分の、追加・更新・削除の予定（Google への問い合わせは済ませてあり、DB はまだ書きかえていない） */
type MonthPlan = {
  /** "2026-12" */
  month: string;
  toInsert: (EventTimes & { google_event_id: string })[];
  toUpdate: { id: number; times: EventTimes }[];
  toDelete: number[];
};

/** 1か月分の、追加・更新・削除を決める（DB は書きかえない。中身はこれまでの /api/calendar/sync の前半と同じ） */
async function planMonth(
  supabase: Supabase,
  accessToken: string,
  month: string,
  signal: AbortSignal,
): Promise<MonthPlan> {
  const { from, to } = monthTimeRange(month);

  // 1. Google のその月の予定
  const googleEvents = await listEvents(accessToken, from, to, signal);
  const incoming = new Map<string, EventTimes>();
  for (const event of googleEvents) {
    const times = toEventTimes(event);
    if (times) incoming.set(event.id, times);
  }

  // 2. DB にある Google 由来の予定（その月に始まるもの ＋ 今回の Google の予定と同じ id のもの）
  const existing = new Map<string, ExistingEvent>();
  const columns = "id, google_event_id, title, starts_at, ends_at";

  const { data: inMonth, error: monthError } = await supabase
    .from("events")
    .select(columns)
    .not("google_event_id", "is", null)
    .gte("starts_at", from)
    .lt("starts_at", to)
    .abortSignal(signal);
  if (monthError) throw monthError;
  for (const row of inMonth) {
    if (row.google_event_id) existing.set(row.google_event_id, row as ExistingEvent);
  }

  // 別の月からこの月に移動してきた予定も見つけるため、id でも探す
  const ids = [...incoming.keys()].filter((id) => !existing.has(id));
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await supabase
      .from("events")
      .select(columns)
      .in("google_event_id", ids.slice(i, i + IN_CHUNK))
      .abortSignal(signal);
    if (error) throw error;
    for (const row of data) {
      if (row.google_event_id) existing.set(row.google_event_id, row as ExistingEvent);
    }
  }

  // 3. 追加・更新・削除に分ける（Google への問い合わせは、DB を書きかえる前にすべて済ませる）
  const toInsert: (EventTimes & { google_event_id: string })[] = [];
  const toUpdate: { id: number; times: EventTimes }[] = [];
  const toDelete: number[] = [];

  for (const [googleId, times] of incoming) {
    const current = existing.get(googleId);
    if (!current) {
      toInsert.push({ ...times, google_event_id: googleId });
    } else if (timesChanged(current, times)) {
      toUpdate.push({ id: current.id, times });
    }
  }

  // DB にはあるが、その月の Google の一覧に無い予定は、1件ずつ確かめる
  for (const [googleId, current] of existing) {
    if (incoming.has(googleId)) continue;
    const event = await getEvent(accessToken, googleId, signal);
    const times = event ? toEventTimes(event) : null;
    if (!event || !times) {
      toDelete.push(current.id); // Google で消された
    } else if (timesChanged(current, times)) {
      toUpdate.push({ id: current.id, times }); // 別の月に移動した
    }
  }

  return { month, toInsert, toUpdate, toDelete };
}

/**
 * 1か月分を DB に書く。新しく入れる予定の種類と予想金額は、newGoogleEventRow で決める
 * （タイトルにバイト先の名前があればバイト。そうでなければ estimates（google_event_id → AI の予想）、無ければ estimateEvent）
 */
async function writeMonth(
  supabase: Supabase,
  userId: string,
  { month, toInsert, toUpdate, toDelete }: MonthPlan,
  estimates: Map<string, EventEstimate>,
  jobs: readonly JobCandidate[],
  signal: AbortSignal,
): Promise<SyncCounts> {
  const { from, to } = monthTimeRange(month);
  let added = 0;
  if (toInsert.length > 0) {
    const { data, error } = await supabase
      .from("events")
      // 新しい予定だけ、種類と予想金額を入れる（有料版は AI、無料版はタイトルの言葉で）。
      // ignoreDuplicates（ぶつかったら何もしない）なので、すでにある予定の種類・金額は変わらない
      // タイトルに登録したバイト先の名前があればバイトにし、バイトの予定にはバイト先も自動で付ける（#58）
      .upsert(
        toInsert.map(({ google_event_id, ...times }) =>
          newGoogleEventRow(google_event_id, times, userId, jobs, estimates.get(google_event_id)),
        ),
        { onConflict: "user_id,google_event_id", ignoreDuplicates: true },
      )
      .select("id")
      .abortSignal(signal);
    if (error) throw error;
    added = data.length;
  }

  // kind と estimated_amount は変えない（ユーザーが直した値を消さないため）
  const updateResults = await Promise.all(
    toUpdate.map(({ id, times }) =>
      supabase.from("events").update(times).eq("id", id).select("id").abortSignal(signal),
    ),
  );
  let updated = 0;
  for (const { data, error } of updateResults) {
    if (error) throw error;
    updated += data.length;
  }

  let deleted = 0;
  if (toDelete.length > 0) {
    const { data, error } = await supabase
      .from("events")
      .delete()
      .in("id", toDelete)
      .select("id")
      .abortSignal(signal);
    if (error) throw error;
    deleted = data.length;
  }

  await assignJobsToGoogleShifts(supabase, from, to, jobs, signal);

  return { added, updated, deleted };
}

/**
 * その月に始まる、Google から来たバイト（work）の予定のうち、バイト先が空のものにバイト先を付ける（#58）。
 * すでに付いているものは変えない。アプリで手入力した予定（google_event_id が無い）は付けない。
 * 件数は同期の結果（added / updated / deleted）には入れない
 */
async function assignJobsToGoogleShifts(
  supabase: Supabase,
  from: string,
  to: string,
  jobs: readonly JobCandidate[],
  signal: AbortSignal,
): Promise<void> {
  if (jobs.length === 0) return;
  const { data, error } = await supabase
    .from("events")
    .select("id, title")
    .not("google_event_id", "is", null)
    .eq("kind", "work")
    .is("job_id", null)
    .gte("starts_at", from)
    .lt("starts_at", to)
    .abortSignal(signal);
  if (error) throw error;

  // 付けるバイト先ごとにまとめて書く
  const idsByJob = new Map<number, number[]>();
  for (const event of data) {
    const jobId = pickJobForTitle(event.title, jobs);
    if (jobId === null) continue;
    idsByJob.set(jobId, [...(idsByJob.get(jobId) ?? []), event.id]);
  }
  const results = await Promise.all(
    [...idsByJob].map(([jobId, ids]) =>
      supabase
        .from("events")
        .update({ job_id: jobId })
        .in("id", ids)
        // 読んだあとに画面でバイト先を選んでいたら、それを変えない
        .is("job_id", null)
        .abortSignal(signal),
    ),
  );
  for (const { error: updateError } of results) {
    if (updateError) throw updateError;
  }
}

/** 自動で付けるためのバイト先（登録した順） */
async function loadJobCandidates(supabase: Supabase, signal: AbortSignal): Promise<JobCandidate[]> {
  const { data, error } = await supabase
    .from("jobs")
    .select("id, name")
    .order("id")
    .abortSignal(signal);
  if (error) throw error;
  return data;
}

/**
 * Googleカレンダー（主カレンダー）の指定した月の予定を events に同期し、件数の合計を返す。
 * 失敗したら CalendarSyncError、signal で打ち切られたら CalendarSyncAbortedError を投げる。
 * last_synced_at は更新しない（自動同期のときだけ、呼ぶ側で markSynced を呼ぶ）。
 */
export async function syncCalendarMonths(
  supabase: Supabase,
  userId: string,
  months: string[],
  signal: AbortSignal = new AbortController().signal,
): Promise<SyncCounts> {
  const total: SyncCounts = { added: 0, updated: 0, deleted: 0 };
  try {
    const accessToken = await getAccessToken(supabase, userId, signal);
    const jobs = await loadJobCandidates(supabase, signal);

    // 1. すべての月の追加・更新・削除を先に決める
    const plans: MonthPlan[] = [];
    for (const month of months) {
      signal.throwIfAborted();
      plans.push(await planMonth(supabase, accessToken, month, signal));
    }

    // 月をまたぐ予定が2つの月の一覧に出ても、新しく入れるのは1回だけにする
    const seen = new Set<string>();
    for (const plan of plans) {
      plan.toInsert = plan.toInsert.filter((row) => {
        if (seen.has(row.google_event_id)) return false;
        seen.add(row.google_event_id);
        return true;
      });
    }

    // 2. 新しく入れる予定の種類と予想金額を、すべての月の分まとめて1回で予想する（#57。有料版だけ AI、ほかはキーワード）。
    //    先に覚えた金額（本人が前に保存した金額など）を探し、覚えていないタイトルだけを AI に聞く（estimateEventsWithAi の中）。
    //    タイトルに登録したバイト先の名前がある予定はバイトに決まるので（#58）、覚えた金額も AI も使わない
    const inserts = plans
      .flatMap((plan) => plan.toInsert)
      .filter((row) => jobFromTitle(row.title, jobs) === null);
    const estimated = await estimateEventsWithAi(
      supabase,
      userId,
      inserts.map((row) => row.title),
      { signal },
    );
    const estimates = new Map(inserts.map((row, i) => [row.google_event_id, estimated[i]]));

    // 3. DB に書く
    for (const plan of plans) {
      signal.throwIfAborted();
      const counts = await writeMonth(supabase, userId, plan, estimates, jobs, signal);
      total.added += counts.added;
      total.updated += counts.updated;
      total.deleted += counts.deleted;
    }
    return total;
  } catch (e) {
    if (signal.aborted) {
      throw new CalendarSyncAbortedError("同期を打ち切りました");
    }
    throw toCalendarSyncError(e, "Googleカレンダーの読み込みに失敗しました");
  }
}

/**
 * Google とのやりとりで起きたエラーを、API でそのまま返せる CalendarSyncError に直す。
 * googleMessage は Google 側の失敗（502）のときの日本語のメッセージ
 */
export function toCalendarSyncError(e: unknown, googleMessage: string): CalendarSyncError {
  if (e instanceof CalendarSyncError) return e;
  if (e instanceof GoogleReauthError) {
    console.error("Calendar API の認証エラー:", e.message);
    return new CalendarSyncError(401, RELOGIN_MESSAGE);
  }
  if (e instanceof GoogleApiError) {
    console.error("Calendar API のエラー:", e.message);
    return new CalendarSyncError(502, googleMessage);
  }
  console.error("予定の同期に失敗:", e);
  return new CalendarSyncError(500, "予定の保存に失敗しました");
}

/** 自動同期した時刻を保存し、その時刻を返す */
export async function markSynced(supabase: Supabase, userId: string): Promise<string> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("google_tokens")
    .update({ last_synced_at: now })
    .eq("user_id", userId)
    .select("user_id");
  if (error || data.length === 0) {
    console.error("last_synced_at の保存に失敗:", error?.message ?? "更新件数が0件");
    throw new CalendarSyncError(500, "同期した時刻の保存に失敗しました");
  }
  return now;
}
