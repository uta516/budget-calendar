import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toJstDate } from "@/lib/supabase/month";
import { buildTrialSeed } from "@/lib/supabase/trialSeed";
import { CATEGORY_UNIQUE_COLUMNS } from "@/lib/supabase/categories";

function errorResponse(status: number, message: string) {
  return NextResponse.json({ error: message }, { status });
}

// 見本データを入れ直す前に片付けるテーブル（途中で失敗したときの残りを消すため）。
// expenses は events・categories を指すので先に消す
const CLEAR_ORDER = ["expenses", "events", "categories", "jobs", "commitments", "fixed_costs", "goals"] as const;

/**
 * POST /api/trial/start  お試しモード（#60）の見本データを入れる
 * - 匿名ログイン（お試し）の人だけ。ふつうのアカウントは 403（本物のデータを消したり混ぜたりしないため）
 * - もう入っていれば何もしない（収入が1件でもあれば入っている。収入はいちばん最後に入れる）
 * - 途中で失敗した残りがあれば、片付けてから入れ直す
 * - テーブルごとにまとめて insert する（会場の遅い Wi-Fi でも速いように）
 * - お試しの人は有料版（paid）にする（AI アドバイスも見られるように）
 * 戻り値：{ seeded: true } または { seeded: false, reason: "already" }
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return errorResponse(401, "ログインしていません。もう一度お試しください");
  }
  if (!user.is_anonymous) {
    return errorResponse(403, "お試しの見本データは、お試しで入った人だけが使えます");
  }
  const userId = user.id;
  const fail = (step: string, message: string) => {
    console.error(`[trial] ${step}に失敗:`, message);
    return errorResponse(500, "見本データを入れられませんでした。もう一度お試しください");
  };

  // もう入っているか
  const { count, error: countError } = await supabase
    .from("incomes")
    .select("id", { count: "exact", head: true });
  if (countError) return fail("見本データの確認", countError.message);
  if ((count ?? 0) > 0) {
    return NextResponse.json({ seeded: false, reason: "already" });
  }

  // 途中で失敗した残りを片付ける（RLS で自分の行だけ）
  for (const table of CLEAR_ORDER) {
    const { error } = await supabase.from(table).delete().eq("user_id", userId);
    if (error) return fail(`${table} の片付け`, error.message);
  }

  const seed = buildTrialSeed(toJstDate(new Date()));

  // カテゴリは ensureDefaultCategories と同じ決まり：同じ名前がすでにあれば入れない（unique (user_id, name)）。
  // お試しを同時に2回始めても、エラーにも2つずつにもならないように、入れたあと読み直して名前と id をそろえる
  const { error: categoryError } = await supabase
    .from("categories")
    .upsert(
      seed.categories.map((c) => ({ user_id: userId, name: c.name, monthly_budget: c.monthlyBudget })),
      { onConflict: CATEGORY_UNIQUE_COLUMNS, ignoreDuplicates: true },
    );
  if (categoryError) return fail("カテゴリの追加", categoryError.message);
  const { data: categories, error: categoryReadError } = await supabase
    .from("categories")
    .select("id, name")
    .eq("user_id", userId);
  if (categoryReadError) return fail("カテゴリの読み込み", categoryReadError.message);

  const { data: jobs, error: jobError } = await supabase
    .from("jobs")
    .insert(seed.jobs.map((j) => ({ user_id: userId, name: j.name, hourly_wage: j.hourlyWage })))
    .select("id, name");
  if (jobError) return fail("バイト先の追加", jobError.message);

  const simpleInserts = [
    {
      step: "固定費の追加",
      run: () =>
        supabase
          .from("fixed_costs")
          .insert(seed.fixedCosts.map((f) => ({ user_id: userId, name: f.name, amount: f.amount }))),
    },
    {
      step: "こだわりの追加",
      run: () =>
        supabase
          .from("commitments")
          .insert(seed.commitments.map((c) => ({ user_id: userId, name: c.name, monthly_amount: c.monthlyAmount }))),
    },
    {
      step: "目標の追加",
      run: () =>
        supabase.from("goals").insert({
          user_id: userId,
          name: seed.goal.name,
          target_amount: seed.goal.targetAmount,
          months: seed.goal.months,
          saved_amount: seed.goal.savedAmount,
        }),
    },
  ];
  for (const { step, run } of simpleInserts) {
    const { error } = await run();
    if (error) return fail(step, error.message);
  }

  const jobId = new Map(jobs.map((j) => [j.name, j.id]));
  const { data: events, error: eventError } = await supabase
    .from("events")
    .insert(
      seed.events.map((e) => ({
        user_id: userId,
        title: e.title,
        kind: e.kind,
        starts_at: e.startsAt,
        ends_at: e.endsAt,
        estimated_amount: e.estimatedAmount,
        google_event_id: null, // お試しは Google とつながない
        job_id: e.jobName ? (jobId.get(e.jobName) ?? null) : null,
      })),
    )
    .select("id, title");
  if (eventError) return fail("予定の追加", eventError.message);

  // 支出と結びつける予定のタイトルはほかと重ならない（trialSeed のテストで確かめている）ので、
  // タイトルで key と id を結びつける（戻りの順番には頼らない）。シフトはタイトルが重なるが、支出とは結びつけない
  const idByTitle = new Map(events.map((e) => [e.title, e.id]));
  const eventId = new Map(seed.events.map((e) => [e.key, idByTitle.get(e.title)]));
  const categoryId = new Map(categories.map((c) => [c.name, c.id]));
  const { error: expenseError } = await supabase.from("expenses").insert(
    seed.expenses.map((x) => ({
      user_id: userId,
      amount: x.amount,
      category_id: categoryId.get(x.category) ?? null,
      spent_on: x.spentOn,
      event_id: x.eventKey ? (eventId.get(x.eventKey) ?? null) : null,
    })),
  );
  if (expenseError) return fail("支出の追加", expenseError.message);

  const { error: planError } = await supabase
    .from("settings")
    .upsert({ user_id: userId, plan: "paid" }, { onConflict: "user_id" });
  if (planError) return fail("プランの保存", planError.message);

  // 収入はいちばん最後（これがあれば「入れ終わった」しるし）
  const { error: incomeError } = await supabase
    .from("incomes")
    .insert(seed.incomes.map((x) => ({ user_id: userId, name: x.name, amount: x.amount })));
  if (incomeError) return fail("収入の追加", incomeError.message);

  console.log(`[trial] お試しの見本データを入れました（予定 ${seed.events.length}件・支出 ${seed.expenses.length}件）`);
  return NextResponse.json({ seeded: true });
}
