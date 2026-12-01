// こだわり（外せない出費。#55）。予算からは引かず、AI に「削らない出費」として伝えるだけ（AI に渡す処理は別の PR）
import type { Tables } from "@/types/database";
import {
  assertFound,
  assertYen,
  fail,
  getSupabase,
  getUserId,
  requireName,
  type DataClient,
} from "./helpers";

export type Commitment = Tables<"commitments">;

/** こだわりの一覧（登録した順）。サーバー（API）から呼ぶときは client を渡す */
export async function getCommitments(client?: DataClient): Promise<Commitment[]> {
  const { data, error } = await getSupabase(client)
    .from("commitments")
    .select("*")
    .order("id");
  if (error) fail("こだわりの読み込みに失敗しました", error);
  return data;
}

/** こだわりを追加する（monthlyAmount は月にだいたいいくら。0円以上の整数） */
export async function addCommitment(name: string, monthlyAmount: number): Promise<Commitment> {
  const trimmed = requireName(name, "こだわりの名前");
  assertYen(monthlyAmount, "こだわりの金額");
  const userId = await getUserId();
  const { data, error } = await getSupabase()
    .from("commitments")
    .insert({ user_id: userId, name: trimmed, monthly_amount: monthlyAmount })
    .select()
    .single();
  if (error) fail("こだわりの追加に失敗しました", error);
  return data;
}

/** こだわりを変更する */
export async function updateCommitment(
  id: number,
  name: string,
  monthlyAmount: number,
): Promise<Commitment> {
  const trimmed = requireName(name, "こだわりの名前");
  assertYen(monthlyAmount, "こだわりの金額");
  const { data, error } = await getSupabase()
    .from("commitments")
    .update({ name: trimmed, monthly_amount: monthlyAmount })
    .eq("id", id)
    .select();
  if (error) fail("こだわりの変更に失敗しました", error);
  return assertFound(data);
}

/** こだわりを削除する */
export async function deleteCommitment(id: number): Promise<void> {
  const { data, error } = await getSupabase()
    .from("commitments")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) fail("こだわりの削除に失敗しました", error);
  assertFound(data);
}
