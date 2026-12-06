import type { Tables } from "@/types/database";
import {
  assertFound,
  assertYen,
  fail,
  getSupabase,
  getUserId,
  requireName,
} from "./helpers";

export type Category = Tables<"categories">;

/** カテゴリが0件のときに作る初期カテゴリ（月の予算・円） */
export const DEFAULT_CATEGORIES = [
  { name: "食費", monthlyBudget: 25000 },
  { name: "遊び・飲み会", monthlyBudget: 12000 },
  { name: "旅行", monthlyBudget: 12000 },
  { name: "交通費", monthlyBudget: 3000 },
  { name: "その他", monthlyBudget: 10300 },
] as const;

/** 同じ人に同じ名前のカテゴリは1つだけ（0014 の unique (user_id, name)。upsert の onConflict に使う） */
export const CATEGORY_UNIQUE_COLUMNS = "user_id,name";

/** 同じ名前のカテゴリを足そう・名前を変えようとしたときのメッセージ */
export const DUPLICATE_CATEGORY_MESSAGE = "同じ名前のカテゴリがすでにあります。別の名前にしてください";

/** 同じ人・同じ名前の決まりにぶつかったエラーか（Postgres の unique_violation） */
export function isDuplicateNameError(error: { code?: string } | null | undefined): boolean {
  return error?.code === "23505";
}

/** 初期カテゴリの行（DB に入れる形） */
export function defaultCategoryRows(userId: string) {
  return DEFAULT_CATEGORIES.map((c) => ({ user_id: userId, name: c.name, monthly_budget: c.monthlyBudget }));
}

/** カテゴリの一覧（古い順） */
export async function getCategories(): Promise<Category[]> {
  const { data, error } = await getSupabase()
    .from("categories")
    .select("*")
    .order("id");
  if (error) fail("カテゴリの読み込みに失敗しました", error);
  return data;
}

/** カテゴリを追加する */
export async function addCategory(
  name: string,
  monthlyBudget: number,
): Promise<Category> {
  const trimmed = requireName(name, "カテゴリ名");
  assertYen(monthlyBudget, "月の予算");
  const userId = await getUserId();
  const { data, error } = await getSupabase()
    .from("categories")
    .insert({ user_id: userId, name: trimmed, monthly_budget: monthlyBudget })
    .select()
    .single();
  if (error) fail(isDuplicateNameError(error) ? DUPLICATE_CATEGORY_MESSAGE : "カテゴリの追加に失敗しました", error);
  return data;
}

/** カテゴリを変更する */
export async function updateCategory(
  id: number,
  name: string,
  monthlyBudget: number,
): Promise<Category> {
  const trimmed = requireName(name, "カテゴリ名");
  assertYen(monthlyBudget, "月の予算");
  const { data, error } = await getSupabase()
    .from("categories")
    .update({ name: trimmed, monthly_budget: monthlyBudget })
    .eq("id", id)
    .select();
  if (error) fail(isDuplicateNameError(error) ? DUPLICATE_CATEGORY_MESSAGE : "カテゴリの変更に失敗しました", error);
  return assertFound(data);
}

/** カテゴリを削除する（そのカテゴリの支出は「カテゴリなし」になる） */
export async function deleteCategory(id: number): Promise<void> {
  const { data, error } = await getSupabase()
    .from("categories")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) fail("カテゴリの削除に失敗しました", error);
  assertFound(data);
}

/**
 * カテゴリが0件なら初期カテゴリを作る。最後にカテゴリの一覧を返す。
 * ほぼ同時に2回呼ばれても（予算画面と記録画面・画面の処理の2回目など）2つずつにならないように、
 * 同じ名前がすでにあれば入れない（upsert の ignoreDuplicates。unique (user_id, name) が前提）
 */
export async function ensureDefaultCategories(): Promise<Category[]> {
  const current = await getCategories();
  if (current.length > 0) return current;

  const userId = await getUserId();
  const { error } = await getSupabase()
    .from("categories")
    .upsert(defaultCategoryRows(userId), { onConflict: CATEGORY_UNIQUE_COLUMNS, ignoreDuplicates: true });
  if (error) fail("初期カテゴリの作成に失敗しました", error);
  // ignoreDuplicates では、入れなかった行は返ってこないので、読み直す
  return getCategories();
}
