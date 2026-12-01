import { assertYen, fail, getSupabase, getUserId, type DataClient } from "./helpers";
import { assertPlan, assertPositiveYen, type Plan } from "./validate";

export { PLANS, type Plan } from "./validate";

export type Settings = {
  /** 時給（円の整数） */
  hourlyWage: number;
  /** 深夜の倍率（1.25 など。金額ではないので小数あり） */
  nightRate: number;
  /** 休日手当（円の整数） */
  holidayBonus: number;
};

/** まだ保存していないときの初期値（DB の default と同じ） */
export const DEFAULT_SETTINGS: Settings = {
  hourlyWage: 1100,
  nightRate: 1.25,
  holidayBonus: 0,
};

/** 自分の設定。まだ保存していなければ初期値を返す */
export async function getSettings(): Promise<Settings> {
  const { data, error } = await getSupabase()
    .from("settings")
    .select("*")
    .maybeSingle();
  if (error) fail("設定の読み込みに失敗しました", error);
  if (!data) return { ...DEFAULT_SETTINGS };
  return {
    hourlyWage: data.hourly_wage,
    nightRate: data.night_rate,
    holidayBonus: data.holiday_bonus,
  };
}

/** 設定を保存する（無ければ作成、あれば更新） */
export async function saveSettings({
  hourlyWage,
  nightRate,
  holidayBonus,
}: Settings): Promise<Settings> {
  assertYen(hourlyWage, "時給");
  assertYen(holidayBonus, "休日手当");
  if (!Number.isFinite(nightRate) || nightRate < 1) {
    throw new Error("深夜の倍率は1以上の数で入力してください");
  }
  const userId = await getUserId();
  const { data, error } = await getSupabase()
    .from("settings")
    .upsert(
      {
        user_id: userId,
        hourly_wage: hourlyWage,
        night_rate: nightRate,
        holiday_bonus: holidayBonus,
      },
      { onConflict: "user_id" },
    )
    .select()
    .single();
  if (error) fail("設定の保存に失敗しました", error);
  return {
    hourlyWage: data.hourly_wage,
    nightRate: data.night_rate,
    holidayBonus: data.holiday_bonus,
  };
}

// ───────── プラン（#54）と大きな出費の金額（#56） ─────────
// 時給などの設定（getSettings / saveSettings）とは分けてある。保存するときは、その列だけを変える
// （saveSettings もプランや大きな出費の金額を変えない）

/** まだ保存していないときのプラン（DB の default と同じ） */
export const DEFAULT_PLAN: Plan = "free";

/** まだ保存していないときの大きな出費の金額（円。DB の default と同じ） */
export const DEFAULT_BIG_EXPENSE_THRESHOLD = 10000;

/**
 * 自分のプラン。"free"（無料版）か "paid"（有料版）。まだ設定が無ければ "free"。
 * サーバー（API）から呼ぶときは client を渡す
 */
export async function getPlan(client?: DataClient): Promise<Plan> {
  const { data, error } = await getSupabase(client)
    .from("settings")
    .select("plan")
    .maybeSingle();
  if (error) fail("プランの読み込みに失敗しました", error);
  if (!data) return DEFAULT_PLAN;
  assertPlan(data.plan); // DB の check で free / paid しか入らない
  return data.plan;
}

/** プランを切りかえる（本当の支払いは無い）。"free" と "paid" 以外は Error */
export async function savePlan(plan: Plan): Promise<Plan> {
  assertPlan(plan);
  const userId = await getUserId();
  const { data, error } = await getSupabase()
    .from("settings")
    .upsert({ user_id: userId, plan }, { onConflict: "user_id" })
    .select("plan")
    .single();
  if (error) fail("プランの保存に失敗しました", error);
  assertPlan(data.plan);
  return data.plan;
}

/**
 * 大きな出費の金額（円）。この金額以上の予定・支出が入ったら、アドバイスを作り直す（作り直す処理は #56 の別の PR）。
 * まだ設定が無ければ 10000。サーバー（API）から呼ぶときは client を渡す
 */
export async function getBigExpenseThreshold(client?: DataClient): Promise<number> {
  const { data, error } = await getSupabase(client)
    .from("settings")
    .select("big_expense_threshold")
    .maybeSingle();
  if (error) fail("大きな出費の金額の読み込みに失敗しました", error);
  return data?.big_expense_threshold ?? DEFAULT_BIG_EXPENSE_THRESHOLD;
}

/** 大きな出費の金額を保存する。1以上の整数（円）でなければ Error */
export async function saveBigExpenseThreshold(amount: number): Promise<number> {
  assertPositiveYen(amount, "大きな出費の金額");
  const userId = await getUserId();
  const { data, error } = await getSupabase()
    .from("settings")
    .upsert({ user_id: userId, big_expense_threshold: amount }, { onConflict: "user_id" })
    .select("big_expense_threshold")
    .single();
  if (error) fail("大きな出費の金額の保存に失敗しました", error);
  return data.big_expense_threshold;
}
