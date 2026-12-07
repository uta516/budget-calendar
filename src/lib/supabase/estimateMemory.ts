// 予定のタイトルごとに覚えた「種類・金額」の読み書き（estimate_memory テーブル。サーバーから呼ぶ。データ・連携の担当）
// 使う決まり（そろえ方・期限など）は src/lib/ai/estimateMemory.ts
// 本人の行だけ（RLS）。ほかの人とは共有しない

import type { DataClient } from "./helpers";
import { titleKey, type MemoryRow, type MemoryWrite } from "../ai/estimateMemory";
import type { EventKind } from "./eventInput";

/** 一度に読むタイトルの数（URL が長くなりすぎないように分ける） */
const READ_CHUNK = 100;

/**
 * そろえたタイトルの一覧の記録を読む（期限などの絞り込みは usableMemory で行う）。
 * 読めなかったら Error を投げる（呼ぶ側で「覚えていない」として進める）
 */
export async function loadMemoryRows(
  supabase: DataClient,
  userId: string,
  keys: readonly string[],
): Promise<MemoryRow[]> {
  const unique = [...new Set(keys)];
  const rows: MemoryRow[] = [];
  for (let i = 0; i < unique.length; i += READ_CHUNK) {
    const { data, error } = await supabase
      .from("estimate_memory")
      .select("title_key, kind, amount, source, updated_at, prompt_version")
      .eq("user_id", userId)
      .in("title_key", unique.slice(i, i + READ_CHUNK));
    if (error) throw new Error(`覚えた金額を読めませんでした：${error.message}`);
    rows.push(...data);
  }
  return rows;
}

/** 記録を書く（同じタイトルは上書き）。書けなかったら Error を投げる */
export async function saveMemoryRows(
  supabase: DataClient,
  userId: string,
  writes: readonly MemoryWrite[],
): Promise<void> {
  if (writes.length === 0) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from("estimate_memory").upsert(
    // 指示の版は AI の記録だけに入れる（本人の記録は null）
    writes.map((w) => ({ ...w, user_id: userId, prompt_version: w.prompt_version ?? null, updated_at: now })),
    { onConflict: "user_id,title_key" },
  );
  if (error) throw new Error(`金額を覚えられませんでした：${error.message}`);
}

/**
 * 本人が予定を保存・変更したときの種類と金額を覚え直す（AI の記録より優先される）。
 * Error は投げない（覚えられなくても、予定の保存は失敗にしない）
 */
export async function rememberUserEstimate(
  supabase: DataClient,
  userId: string,
  event: { title: string; kind: EventKind; estimated_amount: number },
): Promise<void> {
  const key = titleKey(event.title);
  if (key === null) return;
  try {
    await saveMemoryRows(supabase, userId, [
      { title_key: key, kind: event.kind, amount: event.estimated_amount, source: "user" },
    ]);
  } catch (e) {
    console.error("[estimate-memory] 本人の金額を覚えられませんでした:", (e as Error).message);
  }
}
