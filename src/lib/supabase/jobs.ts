// バイト先（バイトの掛け持ち。#58）と、予定のバイト先
// 収入の見込みの計算や、Google の予定へ自動でバイト先を付ける処理は別の PR
import type { Tables } from "@/types/database";
import type { Event } from "./events";
import {
  assertFound,
  assertOwnJob,
  assertYen,
  fail,
  getSupabase,
  getUserId,
  requireName,
  type DataClient,
} from "./helpers";
import { assertId } from "./validate";

export type Job = Tables<"jobs">;

/** 同じ名前がもうあるとき（unique の違反）の Postgres のエラーコード */
const UNIQUE_VIOLATION = "23505";

function failJob(message: string, error: { code?: string }): never {
  if (error.code === UNIQUE_VIOLATION) {
    throw new Error("同じ名前のバイト先がもうあります", { cause: error });
  }
  fail(message, error);
}

/**
 * バイト先の一覧（登録した順。いちばん上が「最初に登録したバイト先」）。
 * サーバー（API）から呼ぶときは client を渡す
 */
export async function getJobs(client?: DataClient): Promise<Job[]> {
  const { data, error } = await getSupabase(client).from("jobs").select("*").order("id");
  if (error) fail("バイト先の読み込みに失敗しました", error);
  return data;
}

/** バイト先を追加する（hourlyWage は時給。0円以上の整数）。同じ名前がもうあれば Error */
export async function addJob(name: string, hourlyWage: number): Promise<Job> {
  const trimmed = requireName(name, "バイト先の名前");
  assertYen(hourlyWage, "時給");
  const userId = await getUserId();
  const { data, error } = await getSupabase()
    .from("jobs")
    .insert({ user_id: userId, name: trimmed, hourly_wage: hourlyWage })
    .select()
    .single();
  if (error) failJob("バイト先の追加に失敗しました", error);
  return data;
}

/** バイト先を変更する。ほかのバイト先と同じ名前にすると Error */
export async function updateJob(id: number, name: string, hourlyWage: number): Promise<Job> {
  const trimmed = requireName(name, "バイト先の名前");
  assertYen(hourlyWage, "時給");
  const { data, error } = await getSupabase()
    .from("jobs")
    .update({ name: trimmed, hourly_wage: hourlyWage })
    .eq("id", id)
    .select();
  if (error) failJob("バイト先の変更に失敗しました", error);
  return assertFound(data);
}

/** バイト先を削除する。そのバイト先が付いていた予定は残り、バイト先だけ外れる */
export async function deleteJob(id: number): Promise<void> {
  const { data, error } = await getSupabase().from("jobs").delete().eq("id", id).select("id");
  if (error) fail("バイト先の削除に失敗しました", error);
  assertFound(data);
}

/**
 * 保存してある予定に、バイト先を付ける・外す（jobId を null にすると外す）。
 * Google から同期したバイトの予定などに使う。Google カレンダーには何も送らない（アプリだけの情報のため）。
 * バイト（work）の予定にだけ付けられる。自分のバイト先でなければ Error
 */
export async function setEventJob(eventId: number, jobId: number | null): Promise<Event> {
  if (jobId !== null) {
    assertId(jobId, "バイト先");
    const { data: event, error } = await getSupabase()
      .from("events")
      .select("kind")
      .eq("id", eventId)
      .maybeSingle();
    if (error) fail("予定の読み込みに失敗しました", error);
    if (!event) throw new Error("対象のデータが見つかりませんでした");
    if (event.kind !== "work") throw new Error("バイト先はバイトの予定にだけ付けられます");
    await assertOwnJob(jobId);
  }
  const { data, error } = await getSupabase()
    .from("events")
    .update({ job_id: jobId })
    .eq("id", eventId)
    .select();
  if (error) fail("予定のバイト先の変更に失敗しました", error);
  return assertFound(data);
}
