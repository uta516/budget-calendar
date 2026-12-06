import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { createClient } from "./client";

/**
 * 読み込みの関数に渡せる Supabase クライアント。
 * 画面から呼ぶときは省略する（ブラウザ用を使う）。サーバー（API）から呼ぶときはサーバー用を渡す
 */
export type DataClient = SupabaseClient<Database>;

// データ関数の共通処理（画面からは直接使わない）

export function getSupabase(client?: DataClient): DataClient {
  return client ?? createClient();
}

/** ログイン中のユーザーの id を返す。ログインしていなければ Error を投げる */
export async function getUserId(): Promise<string> {
  const { data, error } = await getSupabase().auth.getUser();
  if (error || !data.user) {
    throw new Error("ログインしていません。もう一度ログインしてください", {
      cause: error ?? undefined,
    });
  }
  return data.user.id;
}

// 入力のチェックは validate.ts にまとめた（サーバーからも使うため）。これまでどおりここからも import できる
export { assertYen, assertNonNegativeInt, requireName } from "./validate";

/** Supabase のエラーを日本語のメッセージの Error に包む */
export function fail(message: string, cause?: unknown): never {
  throw new Error(message, { cause });
}

/**
 * 予定が自分のものかを確かめる（RLS で自分の予定しか見えないので、見つからなければ他人の予定か、存在しない）。
 * 支出に event_id を付ける前に使う（外部キーの確認は RLS を通らないので、他人の予定の id でも付けられてしまうため）
 */
export async function assertOwnEvent(eventId: number, client?: DataClient): Promise<void> {
  await getOwnEventKind(eventId, client);
}

/**
 * 自分の予定かを確かめて、その種類を返す（assertOwnEvent と同じ確かめ方）。
 * 予定に結びつける支出のカテゴリを、予定の種類から決めるときに使う
 */
export async function getOwnEventKind(eventId: number, client?: DataClient): Promise<string> {
  const { data, error } = await getSupabase(client)
    .from("events")
    .select("id, kind")
    .eq("id", eventId)
    .maybeSingle();
  if (error) fail("予定の読み込みに失敗しました", error);
  if (!data) throw new Error("結びつける予定が見つかりませんでした");
  return data.kind;
}

/**
 * バイト先が自分のものかを確かめる（assertOwnEvent と同じ考え方）。
 * 予定に job_id を付ける前に使う（外部キーの確認は RLS を通らないので、他人のバイト先の id でも付けられてしまうため）
 */
export async function assertOwnJob(jobId: number, client?: DataClient): Promise<void> {
  const { data, error } = await getSupabase(client)
    .from("jobs")
    .select("id")
    .eq("id", jobId)
    .maybeSingle();
  if (error) fail("バイト先の読み込みに失敗しました", error);
  if (!data) throw new Error("バイト先が見つかりませんでした");
}

/** update / delete の結果が0件なら Error を投げる */
export function assertFound<T>(rows: T[] | null): T {
  if (!rows || rows.length === 0) {
    throw new Error("対象のデータが見つかりませんでした");
  }
  return rows[0];
}

/** ブラウザのローカル日付で今日を "YYYY-MM-DD" にする（toISOString は UTC なので使わない） */
export function todayString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
