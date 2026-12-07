"use client";

import { useState } from "react";
import {
  CATEGORY_REQUIRED_MESSAGE,
  DUPLICATE_CATEGORY_MESSAGE,
  addCategory,
  categoryIdForEvent,
  addEvent,
  addExpense,
  addFixedCost,
  addIncome,
  deleteCategory,
  deleteEvent,
  deleteExpense,
  deleteFixedCost,
  deleteIncome,
  ensureDefaultCategories,
  getCategories,
  getEvents,
  getExpenses,
  getFixedCosts,
  getGoal,
  getIncomes,
  getSettings,
  saveGoal,
  saveSettings,
  syncGoogleCalendar,
  autoSyncCalendar,
  type AutoSyncResult,
  updateCategory,
  updateEvent,
  updateFixedCost,
  updateIncome,
  type Event,
  type EventKind,
  type SyncResult,
} from "@/lib/supabase";
import {
  getBudgetSummary,
  getHomeSummary,
  type BudgetSummary,
  type EstimatedSpending,
  type HomeSummary,
} from "@/lib/summary";

import { clearDemoData, seedDemoData } from "./seed";
import { buildTrialSeed, type TrialSeed } from "@/lib/supabase/trialSeed";
import { getAdvice, type AdviceResult, type BigExpense } from "@/lib/ai/advice";
import {
  getEventActuals,
  getKindAverages,
  getMissedEvents,
  linkExpenseToEvent,
  type EventActualsResult,
  type KindAverage,
  type MissedEvent,
} from "@/lib/supabase";
import {
  addCommitment,
  addJob,
  deleteCommitment,
  deleteJob,
  getBigExpenseThreshold,
  getCommitments,
  getJobs,
  getPlan,
  saveBigExpenseThreshold,
  savePlan,
  setEventJob,
  updateCommitment,
  updateJob,
  type Job,
  type Plan,
} from "@/lib/supabase";
import { getShiftIncome, type ShiftIncomeSummary } from "@/lib/supabase";
import { createClient } from "@/lib/supabase/client";
import { toJstDate } from "@/lib/supabase/month";
import { estimateEventWithAi, type EventEstimateResult } from "@/lib/ai/estimate";
import {
  getScreenshotStatus,
  readScheduleScreenshot,
  shrinkScreenshot,
  type ScreenshotImportResponse,
  type ScreenshotStatus,
} from "@/lib/ai/screenshot";

const ADVICE_REASON: Record<string, string> = {
  "free-plan": "無料版なので AI を呼ばない",
  "no-key": "サーバーに GEMINI_API_KEY が無い",
  limit: "今日の作り直しの回数（10回。お試しの人は3回）を使い切った",
  timeout: "AI が10秒以内に答えなかった",
  error: "AI の失敗・答えの形がおかしい・プランを読めなかった など（ターミナルの [ai-advice] を見る）",
};

const yen = (n: number) => `${n.toLocaleString()}円`;

/** 比べる用：予定を考えずに、今週あとを目安を配る日で均等に割った額（表示だけに使う） */
function evenGuide(home: HomeSummary): number {
  const days = home.days.filter((d) => d.normal !== null).length;
  if (days === 0) return 0;
  return Math.max(0, Math.floor(home.weekLeft / days / 10) * 10);
}

const DEMO_WARNING =
  "自分のアカウントの収入・固定費・支出・手入力の予定・目標がすべて消えます（カテゴリ・設定・Googleから同期した予定は残ります）。";

type Result = { ok: boolean; label: string; detail: string };

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** 大きな出費の一覧を1行の文にする */
function bigExpenseText(list: BigExpense[]): string {
  if (list.length === 0) return "なし";
  return list.map((x) => `${x.date.slice(5)} ${x.name}（${x.type}・${x.amount.toLocaleString()}円）`).join("、");
}

/** 日本時間の今日 "2026-12-01" */
function thisDay(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}

/** "2026-12" → "2027-01" */
function monthAfter(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** 今日（日本時間）の AI の予想の回数（ai_usage の kind = "estimate"）。無ければ 0 */
async function readEstimateUsage(): Promise<number> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("ai_usage")
    .select("count")
    .eq("usage_date", toJstDate(new Date()))
    .eq("kind", "estimate")
    .maybeSingle();
  if (error) throw new Error(`AI の回数を読めませんでした：${error.message}`);
  return data?.count ?? 0;
}

type MemoryView = {
  title_key: string;
  kind: string;
  amount: number;
  source: string;
  updated_at: string;
  prompt_version: string | null;
};

/** 覚えた金額（estimate_memory）。新しい順に最大50件 */
async function readEstimateMemory(): Promise<MemoryView[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("estimate_memory")
    .select("title_key, kind, amount, source, updated_at, prompt_version")
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`覚えた金額を読めませんでした：${error.message}`);
  return data;
}

/**
 * スクショからの予定の読み取り（#61。readScheduleScreenshot ＝ /api/ai/screenshot）。
 * 予定は保存しない（読み取った候補をそのまま見るだけ）。読み取れたら回数が1つ減る（失敗・時間切れは減らない）。
 * 「小さくしないで送る」は、トークン数を比べる用（PNG・JPEG・4MB まで）
 */
function ScreenshotPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [shrink, setShrink] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ScreenshotStatus | null>(null);
  const [result, setResult] = useState<ScreenshotImportResponse | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run(read: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      if (read && file) {
        const started = Date.now();
        const image = shrink ? await shrinkScreenshot(file) : file;
        setSent(`送った画像：${Math.round(image.size / 1024)}KB（元 ${Math.round(file.size / 1024)}KB）`);
        setResult(await readScheduleScreenshot(image, { shrink: false }));
        setMessage(`✅ ${((Date.now() - started) / 1000).toFixed(1)}秒`);
      }
      setStatus(await getScreenshotStatus());
    } catch (e) {
      setMessage(`❌ ${e instanceof Error ? e.message : String(e)}`);
      setStatus(await getScreenshotStatus().catch(() => null));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="text-lg font-semibold">スクショからの予定の読み取り（#61）</h2>
      <p className="text-zinc-600 dark:text-zinc-400">
        予定は保存しません。読み取れたら回数が1つ減ります（有料版は1か月1回、お試しは1回。失敗・時間切れは減りません）。
        サーバーのログに [gemini-usage] feature=screenshot でトークン数が出ます。
      </p>
      <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={!shrink} onChange={(e) => setShrink(!e.target.checked)} />
        小さくしないで送る（トークン数を比べる用。PNG・JPEG・4MB まで）
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => run(true)}
          disabled={busy || !file}
          className="rounded bg-teal-700 px-3 py-1.5 font-bold text-white disabled:opacity-50"
        >
          {busy ? "読み取り中…" : "読み取る（保存しない）"}
        </button>
        <button type="button" onClick={() => run(false)} disabled={busy} className="rounded border px-3 py-1.5">
          使える回数を読む
        </button>
      </div>
      {message && <p>{message}</p>}
      {sent && <p className="text-zinc-500">{sent}</p>}
      {status && (
        <p>
          使えるか：{status.allowed ? "✅" : "❌"}・あと {status.remaining}/{status.limit}回（
          {status.period ?? "無料版"}）{status.message && `・${status.message}`}
        </p>
      )}
      {result && (
        <>
          <p>
            候補 {result.candidates.length}件・時刻なし {result.candidates.filter((c) => c.allDay).length}件・形がおかしく外した{" "}
            {result.skipped.invalid}件
          </p>
          <ul>
            {result.candidates.map((c, i) => (
              <li key={i}>
                {c.allDay
                  ? `${c.startsAt.slice(0, 10)} 時刻なし（終日〜${c.endsAt?.slice(0, 10)} 0:00）`
                  : `${c.startsAt.slice(0, 16).replace("T", " ")}〜${c.endsAt?.slice(11, 16) ?? "?"}`}
                　{c.title}（{c.kind}・
                {yen(c.estimatedAmount)}・{c.source}
                {c.jobId !== null && `・バイト先 ${c.jobId}`}）
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * AI の金額の予想（#57。estimateEventWithAi ＝ /api/ai/estimate）。
 * 予定は保存しない。覚えた金額があればそれを使う（回数は増えない）。
 * 覚えていなければ、有料版・お試しの人は AI に聞いて今日の回数が1つ増える（無料版は増えない）
 */
function AiEstimatePanel() {
  const [title, setTitle] = useState("ゼミの打ち上げ");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EventEstimateResult | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const [memory, setMemory] = useState<MemoryView[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run(estimate: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      if (estimate) setResult(await estimateEventWithAi(title.trim())); // Error は投げない
      setUsage(await readEstimateUsage());
      setMemory(await readEstimateMemory());
    } catch (e) {
      setMessage(`❌ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="text-lg font-semibold">AI の金額の予想（#57。estimateEventWithAi）</h2>
      <p className="text-zinc-600 dark:text-zinc-400">
        予定のタイトルから、種類と予想金額を出します（予定は保存しません）。AI を使うのは有料版とお試しの人だけで、1日に有料版20回・お試し5回までです。
        無料版・回数の上限・AI の失敗のときは、タイトルの言葉の予想（source: keyword）になります。下の「プラン（無料版・有料版）」で切りかえて試せます。
        先に覚えた金額（予定を保存・変更したときの金額と、有料版は90日以内で今の指示の版と同じ AI の予想）を探し、あれば AI を呼びません（source: memory）。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="予定のタイトル"
          className="rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700"
        />
        <button
          type="button"
          disabled={busy || title.trim() === ""}
          onClick={() => run(true)}
          className="rounded-full bg-foreground px-4 py-1 text-background disabled:opacity-50"
        >
          {busy ? "予想中…" : "AIで予想"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(false)}
          className="rounded-full border border-zinc-300 px-4 py-1 disabled:opacity-50 dark:border-zinc-700"
        >
          今日の回数と覚えた金額を読む
        </button>
      </div>
      {message && <p>{message}</p>}
      {result && (
        <p>
          {result.source === "memory" ? "📒 覚えた金額" : result.source === "ai" ? "✅ AI の予想" : "ℹ️ キーワードの予想"}：
          {result.kind}・{yen(result.estimatedAmount)}
          （source: {result.source}）
        </p>
      )}
      {usage !== null && <p>今日の AI の予想の回数（ai_usage）：{usage}回</p>}
      {memory && (
        <ul>
          <li className="font-medium">覚えた金額（estimate_memory。新しい順・最大50件）：{memory.length === 0 ? "なし" : ""}</li>
          {memory.map((m) => (
            <li key={m.title_key} className="break-all">
              「{m.title_key}」→ {m.kind}・{yen(m.amount)}（{m.source === "user" ? "本人" : `AI・版 ${m.prompt_version ?? "なし"}`}・{formatDateTime(m.updated_at)}）
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * バイト先の追加・一覧・削除（#58）。バイト先を登録する画面ができるまで、Google 同期でバイト先が付くかを試すのに使う。
 * ここで追加したバイト先は本物のデータとして残る（いらなければ「削除」で消す）
 */
function JobsPanel() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [name, setName] = useState("");
  const [wage, setWage] = useState("1100");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setMessage(null);
    try {
      const done = await fn();
      setJobs(await getJobs());
      if (done) setMessage(`✅ ${done}`);
    } catch (e) {
      setMessage(`❌ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="text-lg font-semibold">バイト先（#58。getJobs・addJob・deleteJob）</h2>
      <p className="text-zinc-600 dark:text-zinc-400">
        バイト先を登録する画面ができるまでの確認用です。ここで追加したバイト先は残ります（いらなければ削除してください）。
        いちばん上が「最初に登録したバイト先」です。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="名前（例：カフェ）"
          className="rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700"
        />
        <input
          value={wage}
          onChange={(e) => setWage(e.target.value)}
          inputMode="numeric"
          placeholder="時給"
          className="w-24 rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const job = await addJob(name, Number(wage));
              setName("");
              return `追加しました：${job.name}（id ${job.id}・時給 ${yen(job.hourly_wage)}）`;
            })
          }
          className="rounded-full bg-foreground px-4 py-1 text-background disabled:opacity-50"
        >
          追加
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(async () => undefined)}
          className="rounded-full border border-zinc-300 px-4 py-1 disabled:opacity-50 dark:border-zinc-700"
        >
          一覧を読む
        </button>
      </div>
      {message && <p>{message}</p>}
      {jobs && (
        <ul>
          {jobs.length === 0 && <li>バイト先：なし</li>}
          {jobs.map((j) => (
            <li key={j.id} className="flex items-center gap-2">
              <span>
                id {j.id}　{j.name}（時給 {yen(j.hourly_wage)}）
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(`バイト先「${j.name}」を削除します。付いていた予定は残り、バイト先だけ外れます。`)) return;
                  void run(async () => {
                    await deleteJob(j.id);
                    return `削除しました：${j.name}`;
                  });
                }}
                className="text-red-600 underline disabled:opacity-50"
              >
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 記録していない過ぎた予定を予想金額で数えた分（#94）の中身を見る */
function EstimatedSpentView({ spent, showWeek = false }: { spent: EstimatedSpending; showWeek?: boolean }) {
  return (
    <div className="flex flex-col gap-1 rounded border border-black/[.08] p-2 dark:border-white/[.145]">
      <p>
        📝 予想で数えている使った分（estimatedSpent）：{spent.count}件・{yen(spent.amount)}
        {showWeek && `（うち今週 ${spent.weekCount}件・${yen(spent.weekAmount)}）`}
      </p>
      <p className="text-xs text-zinc-500">
        昨日までに始まった予定で、work・予想0円でなく、支出が結びついていないもの。支出を記録して予定に結びつけると消えます
      </p>
      {spent.events.length > 0 && (
        <ul className="text-xs">
          {spent.events.map((e) => (
            <li key={e.id}>
              {e.date}　{e.title}（{e.kind}・{yen(e.amount)}）
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 給料の見込み（#58）の中身を見る */
function ShiftIncomeView({ income }: { income: ShiftIncomeSummary }) {
  return (
    <div className="rounded border border-zinc-300 p-2 dark:border-zinc-700">
      <p className="font-semibold">
        給料の見込み（{income.month}）：{yen(income.totalAmount)}・バイト先あり（hasJobs）：
        {income.hasJobs ? "はい" : "いいえ"}
      </p>
      {income.error && <p className="text-red-600">❌ {income.error}</p>}
      <ul>
        {income.jobs.length === 0 && <li>バイト先ごと：なし</li>}
        {income.jobs.map((j) => (
          <li key={j.jobId}>
            {j.jobName}：{j.shiftCount}回・{Math.round(j.totalMinutes / 6) / 10}時間（深夜{" "}
            {Math.round(j.nightMinutes / 6) / 10}時間）・時給 {yen(j.hourlyWage)} → {yen(j.amount)}
          </li>
        ))}
      </ul>
      <p>計算から外れたバイトの予定：{income.excluded.length === 0 ? "なし" : ""}</p>
      <ul>
        {income.excluded.map((x) => (
          <li key={x.eventId}>
            {x.date}　{x.title}（{x.reason}）
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function DataCheck() {
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);

  const [home, setHome] = useState<HomeSummary | null>(null);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  async function loadSummary(kind: "home" | "budget") {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      if (kind === "home") setHome(await getHomeSummary());
      else setBudget(await getBudgetSummary());
    } catch (e) {
      setSummaryError(e instanceof Error ? e.message : String(e));
    } finally {
      setSummaryLoading(false);
    }
  }

  const [demoBusy, setDemoBusy] = useState(false);
  const [demoMessage, setDemoMessage] = useState<string | null>(null);

  async function seedDemo() {
    if (!window.confirm(`見本データを入れます。\n${DEMO_WARNING}\nよろしいですか？`)) return;
    setDemoBusy(true);
    setDemoMessage(null);
    try {
      const r = await seedDemoData();
      setDemoMessage(
        `✅ 入れました：収入${r.incomes}件・固定費${r.fixedCosts}件・目標1件・支出${r.expenses}件（合計${yen(r.expenseTotal)}）・予定${r.events}件・過ぎた予定${r.pastEvents}件` +
          (r.eventsSkipped ? "（今日が月末なので、これからの予定は入れていません）" : "") +
          (r.pastEvents === 0 ? "（今月の過ぎた日が無いので、過ぎた予定は入れていません）" : "") +
          `・目安の確認用の予定「カフェ」（${r.cafeDate.slice(5)}・${yen(1500)}）`,
      );
      setBudget(null);
      await loadSummary("home");
    } catch (e) {
      setDemoMessage(`❌ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setDemoBusy(false);
    }
  }

  async function clearDemo() {
    if (!window.confirm(`見本データを消します。\n${DEMO_WARNING}\nよろしいですか？`)) return;
    setDemoBusy(true);
    setDemoMessage(null);
    try {
      await clearDemoData();
      setDemoMessage("✅ 消しました（カテゴリ・設定・Googleから同期した予定は残っています）");
      setHome(null);
      setBudget(null);
    } catch (e) {
      setDemoMessage(`❌ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setDemoBusy(false);
    }
  }

  const [autoSyncing, setAutoSyncing] = useState(false);
  const [autoResult, setAutoResult] = useState<AutoSyncResult | null>(null);

  const [adviceLoading, setAdviceLoading] = useState(false);
  const [advice, setAdvice] = useState<AdviceResult | null>(null);

  // ───────── お試しモード（#60） ─────────
  const [trialPreview, setTrialPreview] = useState<TrialSeed | null>(null);
  const [trialStartResult, setTrialStartResult] = useState<string | null>(null);

  /** ふつうのアカウントでは 403 で断られれば成功（本物のデータに見本を入れないため） */
  async function tryTrialStart() {
    setTrialStartResult("確かめ中…");
    try {
      const res = await fetch("/api/trial/start", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { error?: string; seeded?: boolean; reason?: string } | null;
      if (res.status === 403) {
        setTrialStartResult(`✅ 正しく断られました（403）：${body?.error}`);
      } else if (res.ok) {
        setTrialStartResult(
          `⚠ お試しの人として入れました：${body?.seeded ? "見本データを入れました" : "もう入っていました"}（お試し中のアカウントで開いています）`,
        );
      } else {
        setTrialStartResult(`❌ ${res.status}：${body?.error ?? "失敗しました"}`);
      }
    } catch {
      setTrialStartResult("❌ 通信エラー");
    }
  }

  async function tryAdvice() {
    setAdviceLoading(true);
    setAdvice(null);
    // getAdvice は Error を投げないので try/catch は不要
    setAdvice(await getAdvice());
    setAdviceLoading(false);
  }

  // ───────── プラン（#54）：今のプラン・切りかえ・無料版と有料版で試す ─────────
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null);
  const [planResults, setPlanResults] = useState<Result[]>([]);
  const [planRunning, setPlanRunning] = useState(false);

  async function loadPlan() {
    try {
      setCurrentPlan(await getPlan());
    } catch (e) {
      setPlanResults([{ ok: false, label: "getPlan", detail: (e as Error).message }]);
    }
  }

  async function switchPlan(plan: Plan) {
    setPlanRunning(true);
    try {
      setCurrentPlan(await savePlan(plan));
      setPlanResults([{ ok: true, label: `savePlan（${plan}）`, detail: plan === "paid" ? "有料版にしました（AI アドバイスが出ます）" : "無料版にしました（応援の言葉になります）" }]);
    } catch (e) {
      setPlanResults([{ ok: false, label: `savePlan（${plan}）`, detail: (e as Error).message }]);
    }
    setPlanRunning(false);
  }

  /** 無料版・有料版で getAdvice を試し、最後に元のプランに戻す */
  // ───────── 大きな出費で作り直すか（#56） ─────────
  const [bigResults, setBigResults] = useState<Result[]>([]);
  const [bigRunning, setBigRunning] = useState(false);

  async function tryBigExpense() {
    setBigRunning(true);
    const results: Result[] = [];
    const push = (r: Result) => {
      results.push(r);
      setBigResults([...results]);
    };
    const made = (r: AdviceResult) =>
      r.source !== "ai" ? `決まった文（${r.reason}）` : r.cached ? "使い回し" : "作り直し（AI を呼んだ）";
    const added: number[] = [];

    try {
      if ((await getPlan()) !== "paid") {
        push({ ok: false, label: "プラン", detail: "無料版です。下の「有料版にする」を押してから試してください" });
        return;
      }
      const threshold = await getBigExpenseThreshold();
      const categoryId = (await getCategories())[0]?.id;
      if (categoryId === undefined) {
        push({ ok: false, label: "カテゴリ", detail: "カテゴリが無いので試せません" });
        return;
      }

      const base = await getAdvice();
      push({ ok: base.source === "ai", label: "今のアドバイス", detail: `${made(base)}・大きな出費：${bigExpenseText(base.bigExpenses ?? [])}` });

      const small = await addExpense({ amount: 100, categoryId });
      added.push(small.id);
      const a1 = await getAdvice();
      push({
        ok: a1.source === "ai" && a1.cached,
        label: "小さな支出（100円）を足す",
        detail: `${made(a1)}（使い回しになれば成功）`,
      });

      const big = await addExpense({ amount: threshold, categoryId });
      added.push(big.id);
      const a2 = await getAdvice();
      const listed = (a2.bigExpenses ?? []).some((x) => x.type === "支出" && x.amount === threshold);
      push({
        ok: a2.source === "ai" && !a2.cached && listed,
        label: `大きな出費の金額ちょうど（${yen(threshold)}）の支出を足す`,
        detail: `${made(a2)}・一覧に入った：${listed ? "はい" : "いいえ"}（作り直しになれば成功）`,
      });

      for (const id of added.splice(0)) await deleteExpense(id);
      const a3 = await getAdvice();
      push({
        ok: a3.source === "ai" && !a3.cached,
        label: "足した2つを消す",
        detail: `${made(a3)}（大きな出費が消えたので、作り直しになれば成功）`,
      });
    } catch (e) {
      push({ ok: false, label: "途中で失敗", detail: (e as Error).message });
    } finally {
      // 足した支出が残っていれば消す
      for (const id of added) await deleteExpense(id).catch(() => {});
      setBigRunning(false);
    }
  }

  // ───────── こだわりで作り直すか（#55） ─────────
  const [commitmentResults, setCommitmentResults] = useState<Result[]>([]);
  const [commitmentRunning, setCommitmentRunning] = useState(false);

  async function tryCommitmentChange() {
    setCommitmentRunning(true);
    const results: Result[] = [];
    const push = (r: Result) => {
      results.push(r);
      setCommitmentResults([...results]);
    };
    const made = (r: AdviceResult) =>
      r.source !== "ai" ? `決まった文（${r.reason}）` : r.cached ? "使い回し" : "作り直し（AI を呼んだ）";
    let addedId: number | null = null;

    try {
      if ((await getPlan()) !== "paid") {
        push({ ok: false, label: "プラン", detail: "無料版です。下の「有料版にする」を押してから試してください" });
        return;
      }
      const base = await getAdvice();
      push({ ok: base.source === "ai", label: "今のアドバイス", detail: made(base) });

      const added = await addCommitment("テストのこだわり", 3000);
      addedId = added.id;
      const a1 = await getAdvice();
      push({
        ok: a1.source === "ai" && !a1.cached,
        label: "こだわり「テストのこだわり（月3,000円）」を足す",
        detail: `${made(a1)}（作り直しになれば成功）`,
      });

      await deleteCommitment(added.id);
      addedId = null;
      const a2 = await getAdvice();
      push({
        ok: a2.source === "ai" && !a2.cached,
        label: "足したこだわりを消す",
        detail: `${made(a2)}（こだわりが変わったので、作り直しになれば成功）`,
      });
    } catch (e) {
      push({ ok: false, label: "途中で失敗", detail: (e as Error).message });
    } finally {
      // 足したこだわりが残っていれば消す
      if (addedId !== null) await deleteCommitment(addedId).catch(() => {});
      setCommitmentRunning(false);
    }
  }

  async function tryPlans() {
    setPlanRunning(true);
    const results: Result[] = [];
    const push = (r: Result) => {
      results.push(r);
      setPlanResults([...results]);
    };
    const describe = (r: AdviceResult) =>
      `plan ${r.plan ?? "null"}・source ${r.source ?? "null"}・reason ${r.reason ?? "なし"}・「${r.advice ?? r.error}」`;

    let original: Plan;
    try {
      original = await getPlan();
      push({ ok: true, label: "getPlan（元のプラン）", detail: original });
    } catch (e) {
      push({ ok: false, label: "getPlan（元のプラン）", detail: (e as Error).message });
      setPlanRunning(false);
      return;
    }

    try {
      await savePlan("free");
      const free = await getAdvice();
      const ok = free.plan === "free" && free.source === "cheer" && free.reason === "free-plan" && !!free.advice;
      push({
        ok,
        label: "無料版（free）",
        detail: ok
          ? `AI を呼ばずに応援の言葉：${describe(free)}（ターミナルに [ai-advice] 無料版なので… が出ます）`
          : `想定と違います：${describe(free)}`,
      });

      await savePlan("paid");
      const paid = await getAdvice();
      const paidOk = paid.plan === "paid" && (paid.source === "ai" || paid.source === "fallback");
      push({
        ok: paidOk,
        label: "有料版（paid）",
        detail: paidOk
          ? `${paid.source === "ai" ? (paid.cached ? "AI（今日作ったものを使い回し）" : "AI（今作った）") : "決まった文（AI が使えなかった）"}：${describe(paid)}`
          : `想定と違います：${describe(paid)}`,
      });
    } catch (e) {
      push({ ok: false, label: "プランの切りかえ", detail: (e as Error).message });
    } finally {
      // 失敗しても、元のプランに戻す
      try {
        setCurrentPlan(await savePlan(original));
        push({ ok: true, label: "元に戻す", detail: `${original} に戻しました` });
      } catch (e) {
        push({ ok: false, label: "元に戻す", detail: `戻せませんでした：${(e as Error).message}` });
      }
    }
    setPlanRunning(false);
  }

  // 記録し忘れ・予想と実際・種類ごとの平均
  const [actualsLoading, setActualsLoading] = useState(false);
  const [actualsError, setActualsError] = useState<string | null>(null);
  const [missed, setMissed] = useState<MissedEvent[] | null>(null);
  const [actuals, setActuals] = useState<EventActualsResult | null>(null);
  const [averages, setAverages] = useState<KindAverage[] | null>(null);

  async function loadActuals(kind: "missed" | "actuals" | "averages") {
    setActualsLoading(true);
    setActualsError(null);
    try {
      if (kind === "missed") setMissed(await getMissedEvents());
      else if (kind === "actuals") setActuals(await getEventActuals());
      else setAverages(await getKindAverages());
    } catch (e) {
      setActualsError(e instanceof Error ? e.message : String(e));
    } finally {
      setActualsLoading(false);
    }
  }

  // Googleカレンダーへの書き込み（作る → 変更 → 削除）
  const [gwRunning, setGwRunning] = useState(false);
  const [gwResults, setGwResults] = useState<Result[]>([]);
  const [gwKeep, setGwKeep] = useState(false);
  const [gwKeptId, setGwKeptId] = useState<number | null>(null);

  async function gwStep<T>(label: string, fn: () => Promise<T>, show: (v: T) => string) {
    try {
      const value = await fn();
      setGwResults((prev) => [...prev, { ok: true, label, detail: show(value) }]);
      return value;
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      setGwResults((prev) => [...prev, { ok: false, label, detail }]);
      return undefined;
    }
  }

  async function tryGoogleWrite() {
    if (
      !window.confirm(
        "本物の Googleカレンダーに「アプリからのテスト予定」を作り、変更します。" +
          (gwKeep ? "（最後に削除しません）" : "最後に削除します。") +
          "\nよろしいですか？",
      )
    )
      return;
    setGwRunning(true);
    setGwResults([]);
    setGwKeptId(null);
    // 明日（日本時間）のお昼
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tokyo",
    });
    const linked = (e: { google_event_id: string | null }) =>
      e.google_event_id ? `google_event_id：${e.google_event_id}` : "google_event_id：なし（アプリだけ）";

    const created = await gwStep(
      "addEvent（Googleにも追加）",
      () =>
        addEvent({
          title: "アプリからのテスト予定",
          kind: "meal",
          startsAt: `${tomorrow}T12:00:00+09:00`, // 終了日時なし → 開始の1時間後になる
          estimatedAmount: 1500,
        }),
      (e) =>
        e.google.added
          ? `✅ Googleに追加できた（${linked(e)}、終了：${formatDateTime(e.ends_at ?? e.starts_at)}）`
          : `⚠ Googleには追加できず、アプリにだけ保存した：${e.google.message}（${linked(e)}）`,
    );
    if (created) {
      const updated = await gwStep(
        "updateEvent（Googleも変更）",
        () =>
          updateEvent(created.id, {
            title: "アプリからのテスト予定（変更）",
            kind: "meal",
            startsAt: `${tomorrow}T13:00:00+09:00`,
            endsAt: `${tomorrow}T14:30:00+09:00`,
            estimatedAmount: 2000,
          }),
        (e) => `タイトル「${e.title}」、${formatDateTime(e.starts_at)}〜（${linked(e)}）`,
      );
      if (updated && gwKeep) {
        setGwKeptId(created.id);
        setGwResults((prev) => [
          ...prev,
          { ok: true, label: "deleteEvent", detail: "削除せずに残しました。Googleカレンダーで確かめたあと、下のボタンで消してください" },
        ]);
      } else {
        await gwStep("deleteEvent（Googleからも削除）", () => deleteEvent(created.id), () => "削除しました");
      }
    }
    setGwRunning(false);
  }

  /** 残したテスト予定を変更する（CALENDAR_WRITE_TIMEOUT_MS を小さくして、変更の時間切れを試すため） */
  async function updateKeptGoogleEvent() {
    if (gwKeptId === null) return;
    setGwRunning(true);
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tokyo",
    });
    await gwStep(
      "updateEvent（残したテスト予定）",
      () =>
        updateEvent(gwKeptId, {
          title: "アプリからのテスト予定（もう一度変更）",
          kind: "meal",
          startsAt: `${tomorrow}T15:00:00+09:00`,
          endsAt: `${tomorrow}T16:00:00+09:00`,
          estimatedAmount: 2500,
        }),
      (e) => `タイトル「${e.title}」、${formatDateTime(e.starts_at)}〜`,
    );
    setGwRunning(false);
  }

  async function deleteKeptGoogleEvent() {
    if (gwKeptId === null) return;
    if (!window.confirm("残したテスト予定を削除します。Googleカレンダーからも消えます。よろしいですか？")) return;
    setGwRunning(true);
    const done = await gwStep("deleteEvent（残したテスト予定）", () => deleteEvent(gwKeptId), () => "削除しました");
    if (done !== undefined) setGwKeptId(null);
    setGwRunning(false);
  }

  async function tryAutoSync() {
    setAutoSyncing(true);
    setAutoResult(null);
    // autoSyncCalendar は Error を投げないので try/catch は不要
    setAutoResult(await autoSyncCalendar());
    setAutoSyncing(false);
  }

  async function syncNow() {
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const month = thisMonth();
      setSyncResult(await syncGoogleCalendar(month));
      setEvents(await getEvents(month));
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(false);
    }
  }

  async function runAll() {
    setRunning(true);
    setResults([]);
    const push = (r: Result) => setResults((prev) => [...prev, r]);

    async function step<T>(
      label: string,
      fn: () => Promise<T>,
      show: (v: T) => string = (v) => JSON.stringify(v),
    ): Promise<T | undefined> {
      try {
        const value = await fn();
        push({ ok: true, label, detail: show(value) });
        return value;
      } catch (e) {
        push({
          ok: false,
          label,
          detail: e instanceof Error ? e.message : String(e),
        });
        return undefined;
      }
    }
    const count = (rows: unknown[]) => `${rows.length}件`;

    // 収入（追加 → 変更 → 一覧 → 削除）
    const income = await step("addIncome", () => addIncome("テスト収入", 1000));
    if (income) {
      await step("updateIncome", () => updateIncome(income.id, "テスト収入（変更）", 1200));
    }
    await step("getIncomes", getIncomes, count);
    if (income) await step("deleteIncome", () => deleteIncome(income.id), () => "削除しました");

    // 固定費
    const cost = await step("addFixedCost", () => addFixedCost("テスト固定費", 500));
    if (cost) {
      await step("updateFixedCost", () => updateFixedCost(cost.id, "テスト固定費（変更）", 600));
    }
    await step("getFixedCosts", getFixedCosts, count);
    if (cost) await step("deleteFixedCost", () => deleteFixedCost(cost.id), () => "削除しました");

    // カテゴリ
    const categories = await step("ensureDefaultCategories", ensureDefaultCategories, count);
    // ほぼ同時に2回呼んでも、同じ名前のカテゴリが2つずつにならないこと（0014 の決まりと ignoreDuplicates）
    await step(
      "ensureDefaultCategories を同時に2回（2つずつにならない）",
      async () => {
        const [a, b] = await Promise.all([ensureDefaultCategories(), ensureDefaultCategories()]);
        const names = (await getCategories()).map((c) => c.name);
        const dups = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
        if (dups.length > 0) throw new Error(`同じ名前のカテゴリがあります：${dups.join("・")}`);
        return `${names.length}件・同じ名前なし（1回目 ${a.length}件・2回目 ${b.length}件）`;
      },
      (v) => v,
    );
    const category = await step("addCategory", () => addCategory("テストカテゴリ", 1000));
    if (category) {
      await step("updateCategory", () => updateCategory(category.id, "テストカテゴリ（変更）", 2000));
      await step(
        "addCategory（同じ名前はエラーになる）",
        async () => {
          const dup = await addCategory("テストカテゴリ（変更）", 1).catch((e: unknown) => {
            if (e instanceof Error && e.message === DUPLICATE_CATEGORY_MESSAGE) return null;
            throw e;
          });
          if (dup === null) return `期待どおりのエラー：${DUPLICATE_CATEGORY_MESSAGE}`;
          await deleteCategory(dup.id);
          throw new Error("同じ名前でも追加できてしまいました（追加したものは消しました）");
        },
        (v) => v,
      );
    }
    await step("getCategories", getCategories, count);

    // 支出（テストカテゴリに付けて追加 → 今月の一覧 → 削除）
    const categoryId = category?.id ?? categories?.[0]?.id;
    if (categoryId !== undefined) {
      const expense = await step("addExpense（日付省略＝今日）", () =>
        addExpense({ amount: 300, categoryId }),
      );
      await step(`getExpenses("${thisMonth()}")`, () => getExpenses(thisMonth()), count);
      if (expense) await step("deleteExpense", () => deleteExpense(expense.id), () => "削除しました");
    } else {
      push({ ok: false, label: "addExpense", detail: "カテゴリが無いためスキップしました" });
    }
    if (category) await step("deleteCategory", () => deleteCategory(category.id), () => "削除しました");

    // 予定（手入力の予定を追加 → 変更 → 今月の一覧 → 削除）
    const month = thisMonth();
    const startsAt = `${month}-15T19:00:00+09:00`;
    const event = await step("addEvent", () =>
      // 「すべて試す」では本物の Googleカレンダーに入れない（Google は下の専用ボタンで試す）
      addEvent({ title: "テスト予定", kind: "drink", startsAt, estimatedAmount: 3000, addToGoogle: false }),
    );
    if (event) {
      await step("updateEvent", () =>
        updateEvent(event.id, {
          title: "テスト予定（変更）",
          kind: "meal",
          startsAt,
          endsAt: `${month}-15T21:00:00+09:00`,
          estimatedAmount: 2500,
        }),
      );
    }
    await step(`getEvents("${month}")`, () => getEvents(month), count);
    if (event) await step("deleteEvent", () => deleteEvent(event.id), () => "削除しました");

    // 支出と予定の結びつけ（昨日の予定と支出を作って結びつけ、外して、最後に消す）
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tokyo",
    });
    const linkCategoryId = categories?.[0]?.id;
    const pastEvent = await step(
      "addEvent（過ぎた予定）",
      () =>
        addEvent({
          title: "テスト予定（過去）",
          kind: "meal",
          startsAt: `${yesterday}T12:00:00+09:00`,
          endsAt: `${yesterday}T13:00:00+09:00`,
          estimatedAmount: 1000,
          addToGoogle: false,
        }),
      (e) => `id ${e.id}`,
    );
    const linkExpense =
      pastEvent && linkCategoryId !== undefined
        ? await step(
            "addExpense（結びつけ用）",
            () => addExpense({ amount: 1200, categoryId: linkCategoryId, spentOn: yesterday }),
            (e) => `id ${e.id}`,
          )
        : undefined;
    if (pastEvent && linkExpense) {
      await step(
        "linkExpenseToEvent（結びつける）",
        () => linkExpenseToEvent(linkExpense.id, pastEvent.id),
        (e) => `event_id ${e.event_id}`,
      );
      await step(
        "getEventActuals（実際に入るか）",
        () => getEventActuals(yesterday.slice(0, 7)),
        (r) => {
          const a = r.events.find((x) => x.eventId === pastEvent.id);
          if (!a || a.actual !== 1200 || a.diff !== 200) {
            throw new Error(`実際・差が想定と違います：${JSON.stringify(a)}`);
          }
          return `予想 ${yen(a.estimated)}・実際 ${yen(a.actual)}・差 +${yen(a.diff)}`;
        },
      );
      await step(
        "linkExpenseToEvent（外す）",
        () => linkExpenseToEvent(linkExpense.id, null),
        (e) => `event_id ${e.event_id ?? "null"}`,
      );
      await step("deleteExpense（結びつけ用）", () => deleteExpense(linkExpense.id), () => "削除しました");
    }
    // 予定に結びつける支出のカテゴリ（#94）：選んでいなければ予定の種類（meal → 食費）から決める。選んでいればそちら
    if (pastEvent && categories) {
      const expected = categoryIdForEvent(pastEvent.kind, categories);
      const nameOf = (id: number | null) => categories.find((c) => c.id === id)?.name ?? "カテゴリなし";
      const auto = await step(
        "addExpense（予定あり・カテゴリなし → 予定の種類のカテゴリ）",
        async () => {
          const e = await addExpense({ amount: 500, eventId: pastEvent.id, spentOn: yesterday });
          if (e.category_id !== expected) {
            await deleteExpense(e.id);
            throw new Error(`カテゴリが ${nameOf(e.category_id)} でした（期待は ${nameOf(expected)}）`);
          }
          return e;
        },
        (e) => `${pastEvent.kind} → ${nameOf(e.category_id)}`,
      );
      if (auto) await deleteExpense(auto.id);

      const chosen = categories.find((c) => c.id !== expected);
      if (chosen) {
        const picked = await step(
          "addExpense（予定あり・カテゴリを選ぶ → 選んだほう）",
          async () => {
            const e = await addExpense({ amount: 500, categoryId: chosen.id, eventId: pastEvent.id, spentOn: yesterday });
            if (e.category_id !== chosen.id) {
              await deleteExpense(e.id);
              throw new Error(`カテゴリが ${nameOf(e.category_id)} でした（期待は ${chosen.name}）`);
            }
            return e;
          },
          (e) => `選んだ ${nameOf(e.category_id)} のまま`,
        );
        if (picked) await deleteExpense(picked.id);
      }

      // カテゴリが空の支出を結びつけると、予定の種類のカテゴリが入る（カテゴリが空の支出は画面から作れないので、直接入れる）
      const blank = await step(
        "linkExpenseToEvent（カテゴリが空の支出 → 予定の種類のカテゴリ）",
        async () => {
          const supabase = createClient();
          const { data: auth } = await supabase.auth.getUser();
          if (!auth.user) throw new Error("ログインしていません");
          const { data, error } = await supabase
            .from("expenses")
            .insert({ user_id: auth.user.id, amount: 700, category_id: null, spent_on: yesterday })
            .select()
            .single();
          if (error) throw new Error(`カテゴリが空の支出を入れられませんでした：${error.message}`);
          const e = await linkExpenseToEvent(data.id, pastEvent.id);
          if (e.category_id !== expected) {
            await deleteExpense(data.id);
            throw new Error(`カテゴリが ${nameOf(e.category_id)} でした（期待は ${nameOf(expected)}）`);
          }
          return e;
        },
        (e) => `カテゴリなし → ${nameOf(e.category_id)}`,
      );
      if (blank) await deleteExpense(blank.id);
    }
    // 予定もカテゴリも無い支出は、今までどおりエラー
    try {
      const none = await addExpense({ amount: 100 });
      await deleteExpense(none.id);
      push({ ok: false, label: "addExpense（予定もカテゴリも無い）", detail: "記録できてしまいました（消しました）" });
    } catch (e) {
      const message = (e as Error).message;
      push({
        ok: message === CATEGORY_REQUIRED_MESSAGE,
        label: "addExpense（予定もカテゴリも無い）",
        detail: `エラー：${message}`,
      });
    }
    if (pastEvent) {
      await step("deleteEvent（過ぎた予定）", () => deleteEvent(pastEvent.id), () => "削除しました");
    }
    // 自分の予定でない（存在しない）eventId では、支出を記録できない（エラーになれば成功）
    if (linkCategoryId !== undefined) {
      try {
        const wrong = await addExpense({ amount: 100, categoryId: linkCategoryId, eventId: 2147483647 });
        await deleteExpense(wrong.id);
        push({ ok: false, label: "addExpense の予定チェック", detail: "存在しない予定に結びつけて記録できてしまいました" });
      } catch (e) {
        push({ ok: true, label: "addExpense の予定チェック", detail: `正しくエラー：${(e as Error).message}` });
      }
    }

    try {
      await addEvent({
        title: "種類のテスト",
        kind: "party" as EventKind,
        startsAt,
        estimatedAmount: 0,
        addToGoogle: false,
      });
      push({ ok: false, label: "予定の種類チェック", detail: "決まっていない種類が保存できてしまいました" });
    } catch (e) {
      push({ ok: true, label: "予定の種類チェック", detail: `正しくエラー：${(e as Error).message}` });
    }

    // 入力チェック（エラーになれば成功）
    try {
      await addIncome("小数のテスト", 100.5);
      push({ ok: false, label: "入力チェック", detail: "小数の金額が保存できてしまいました" });
    } catch (e) {
      push({ ok: true, label: "入力チェック", detail: `正しくエラー：${(e as Error).message}` });
    }

    // 目標（読んだ値をそのまま保存し直すので、データは変わらない）
    const goal = await step("getGoal", getGoal, (g) => (g ? JSON.stringify(g) : "null（まだ無い）"));
    if (goal) {
      await step("saveGoal（同じ値で保存）", () =>
        saveGoal({
          name: goal.name,
          targetAmount: goal.target_amount,
          months: goal.months,
          savedAmount: goal.saved_amount,
        }),
      );
    } else if (goal === null) {
      push({ ok: true, label: "saveGoal", detail: "目標がまだ無いので、勝手に作らないようスキップしました" });
    }

    // 設定（同じく、読んだ値をそのまま保存し直す）
    const settings = await step("getSettings", getSettings);
    if (settings) await step("saveSettings（同じ値で保存）", () => saveSettings(settings));

    // エラーになれば成功、のチェック
    async function expectError(label: string, fn: () => Promise<unknown>, undo?: (v: unknown) => Promise<void>) {
      try {
        const value = await fn();
        await undo?.(value);
        push({ ok: false, label, detail: "エラーにならずに保存できてしまいました" });
      } catch (e) {
        push({ ok: true, label, detail: `正しくエラー：${(e as Error).message}` });
      }
    }

    // プランと大きな出費の金額（#54・#56）：変えて読み直し、最後に元に戻す
    const plan = await step("getPlan", () => getPlan());
    const threshold = await step("getBigExpenseThreshold", () => getBigExpenseThreshold());
    if (plan !== undefined && threshold !== undefined) {
      await step("savePlan（paid）", () => savePlan("paid"));
      await step("saveBigExpenseThreshold（20000）", () => saveBigExpenseThreshold(20000));
      if (settings) {
        // 時給などを保存しても、プランと大きな出費の金額は変わらない
        await step("saveSettings のあとも残るか", async () => {
          await saveSettings(settings);
          const [p, t] = await Promise.all([getPlan(), getBigExpenseThreshold()]);
          if (p !== "paid" || t !== 20000) throw new Error(`変わってしまいました：${p}・${t}`);
          return `${p}・${yen(t)}`;
        }, (v) => v);
      }
      await expectError("savePlan の入力チェック", () => savePlan("premium" as Plan));
      await expectError("saveBigExpenseThreshold の入力チェック", () => saveBigExpenseThreshold(0));
      await step(`元に戻す（${plan}・${yen(threshold)}）`, async () => {
        await savePlan(plan);
        await saveBigExpenseThreshold(threshold);
        return "戻しました";
      }, (v) => v);
    }

    // こだわり（#55）
    const commitment = await step("addCommitment", () => addCommitment("テストのこだわり", 5000));
    if (commitment) {
      await step("updateCommitment", () => updateCommitment(commitment.id, "テストのこだわり（変更）", 6000));
    }
    await step("getCommitments", () => getCommitments(), count);
    if (commitment) await step("deleteCommitment", () => deleteCommitment(commitment.id), () => "削除しました");

    // 保存された予定の job_id が、付けたバイト先の id と同じかを確かめる（違えば ✗。サーバーが古いコードのままのときも見逃さない）
    const expectJobId = (e: Event, jobId: number) => {
      if (e.job_id !== jobId) {
        throw new Error(`job_id が ${e.job_id ?? "null"} です（${jobId} のはず）。サーバーを起動し直したか確かめてください`);
      }
      return `job_id ${e.job_id}（作ったバイト先と同じ）`;
    };

    // バイト先（#58）と、予定のバイト先（アプリだけの予定で試す）
    const job = await step("addJob", () => addJob("テストのバイト先", 1100));
    if (job) {
      await step("updateJob", () => updateJob(job.id, "テストのバイト先", 1200));
      await expectError("addJob（同じ名前）", () => addJob("テストのバイト先", 1000), async (v) =>
        deleteJob((v as Job).id),
      );
      await step("getJobs", () => getJobs(), count);

      const shift = await step(
        "addEvent（バイトの予定にバイト先を付ける）",
        () =>
          addEvent({
            title: "テストのシフト",
            kind: "work",
            startsAt,
            endsAt: `${month}-15T23:00:00+09:00`,
            estimatedAmount: 0,
            addToGoogle: false,
            jobId: job.id,
          }),
        (e) => `id ${e.id}`,
      );
      // 作った予定は、確かめに失敗しても最後に消せるよう、別の行で確かめる
      if (shift) {
        await step("addEvent の job_id が作ったバイト先と同じか", async () => shift, (e) => expectJobId(e, job.id));
      }
      await expectError(
        "addEvent（バイト以外にバイト先）",
        () => addEvent({ title: "飲み会", kind: "drink", startsAt, estimatedAmount: 0, addToGoogle: false, jobId: job.id }),
        async (v) => deleteEvent((v as Event).id),
      );
      await expectError(
        "addEvent（存在しないバイト先）",
        () =>
          addEvent({ title: "シフト", kind: "work", startsAt, estimatedAmount: 0, addToGoogle: false, jobId: 2147483647 }),
        async (v) => deleteEvent((v as Event).id),
      );
      if (shift) {
        await step(
          "updateEvent（種類をバイト以外に → バイト先が外れる）",
          () => updateEvent(shift.id, { title: "テストのシフト", kind: "other", startsAt, estimatedAmount: 0 }),
          (e) => {
            if (e.job_id !== null) throw new Error(`外れていません：job_id ${e.job_id}`);
            return "job_id null";
          },
        );
        await expectError("setEventJob（バイト以外の予定）", () => setEventJob(shift.id, job.id));
        await step(
          "updateEvent（バイトに戻してバイト先を付ける）",
          () => updateEvent(shift.id, { title: "テストのシフト", kind: "work", startsAt, estimatedAmount: 0, jobId: job.id }),
          (e) => expectJobId(e, job.id),
        );
        await step("setEventJob（外す）", () => setEventJob(shift.id, null), (e) => `job_id ${e.job_id ?? "null"}`);
        await step("setEventJob（付ける）", () => setEventJob(shift.id, job.id), (e) => `job_id ${e.job_id}`);
      }
      await step("deleteJob", () => deleteJob(job.id), () => "削除しました");
      if (shift) {
        await step(
          "バイト先を消したあとの予定（予定は残り、バイト先だけ外れる）",
          async () => (await getEvents(month)).find((e) => e.id === shift.id),
          (e) => {
            if (!e) throw new Error("予定まで消えてしまいました");
            if (e.job_id !== null) throw new Error(`外れていません：job_id ${e.job_id}`);
            return "予定は残り、job_id null";
          },
        );
        await step("deleteEvent（テストのシフト）", () => deleteEvent(shift.id), () => "削除しました");
      }
    }

    // 給料の見込み（#58）：来月にシフトを作り、増えた額と外れた予定を確かめて、最後に消す。
    // もとからある予定に左右されないよう、作る前との差で比べる
    const payMonth = monthAfter(month);
    const payBefore = await step(`getShiftIncome("${payMonth}")（作る前）`, () => getShiftIncome(payMonth), (r) =>
      `${yen(r.totalAmount)}・外れた予定 ${r.excluded.length}件`,
    );
    const thisBefore = await step(`getShiftIncome("${month}")（作る前）`, () => getShiftIncome(month), (r) =>
      yen(r.totalAmount),
    );
    const payJob = await step("addJob（給料の確認用・時給1,000円）", () => addJob("テストの給料のバイト先", 1000), (j) => `id ${j.id}`);
    if (payJob && payBefore && thisBefore) {
      const work = (title: string, startsAt: string, endsAt: string | undefined, jobId?: number) =>
        addEvent({ title, kind: "work", startsAt, endsAt, estimatedAmount: 0, addToGoogle: false, jobId });
      const monthStart = `${payMonth}-01T00:00:00+09:00`;
      // 月をまたぐ勤務：前の月の最後の日 22:00 〜 1日 02:00（どちらの月も2時間ずつ・すべて深夜）
      const crossStart = new Date(Date.parse(monthStart) - 2 * 60 * 60 * 1000).toISOString();
      const created: Event[] = [];
      const make = async (label: string, fn: () => Promise<Event>) => {
        const e = await step(label, fn, (v) => `id ${v.id}`);
        if (e) created.push(e);
        return e;
      };
      const cross = await make("addEvent（月をまたぐシフト 22:00〜翌2:00）", () =>
        work("テストの給料（月またぎ）", crossStart, `${payMonth}-01T02:00:00+09:00`, payJob.id),
      );
      const day = await make("addEvent（10:00〜15:00 のシフト）", () =>
        work("テストの給料（昼）", `${payMonth}-10T10:00:00+09:00`, `${payMonth}-10T15:00:00+09:00`, payJob.id),
      );
      const noEnd = await make("addEvent（終了日時なしのシフト）", () =>
        work("テストの給料（終了なし）", `${payMonth}-11T10:00:00+09:00`, undefined, payJob.id),
      );
      const noJob = await make("addEvent（バイト先なしのシフト）", () =>
        work("テストの給料（バイト先なし）", `${payMonth}-12T10:00:00+09:00`, `${payMonth}-12T12:00:00+09:00`),
      );

      if (cross && day && noEnd && noJob) {
        // 2時間 × 1,000円 × 1.25 ＝ 2,500円（月またぎの来月の分）＋ 5時間 × 1,000円 ＝ 5,000円
        await step(`getShiftIncome("${payMonth}")（増えた額と外れた予定）`, () => getShiftIncome(payMonth), (r) => {
          const added = r.totalAmount - payBefore.totalAmount;
          if (added !== 7500) throw new Error(`増えた額が ${yen(added)} です（7,500円のはず）`);
          const crossShift = r.shifts.find((s) => s.eventId === cross.id);
          if (crossShift?.amount !== 2500) {
            throw new Error(`月またぎのシフトが ${crossShift ? yen(crossShift.amount) : "入っていません"}（2,500円のはず）`);
          }
          const reasonOf = (id: number) => r.excluded.find((x) => x.eventId === id)?.reason;
          if (reasonOf(noEnd.id) !== "終了日時なし" || reasonOf(noJob.id) !== "バイト先未設定") {
            throw new Error(`外れた理由が違います：${reasonOf(noEnd.id)}・${reasonOf(noJob.id)}`);
          }
          if (!r.hasJobs || r.error) throw new Error(`hasJobs ${r.hasJobs}・error ${r.error}`);
          return `+${yen(added)}（月またぎ 2,500円 ＋ 昼 5,000円）・外れた予定：終了日時なし・バイト先未設定`;
        });
        await step(`getShiftIncome("${month}")（月またぎの今月の分）`, () => getShiftIncome(month), (r) => {
          const added = r.totalAmount - thisBefore.totalAmount;
          if (added !== 2500) throw new Error(`増えた額が ${yen(added)} です（2,500円のはず）`);
          return `+${yen(added)}（22:00〜24:00 の2時間 × 1.25倍）`;
        });
      }
      for (const e of created) {
        await step(`deleteEvent（${e.title}）`, () => deleteEvent(e.id), () => "削除しました");
      }
    }
    if (payJob) await step("deleteJob（給料の確認用）", () => deleteJob(payJob.id), () => "削除しました");

    setRunning(false);
  }

  const failed = results.filter((r) => !r.ok).length;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">データ関数の動作確認</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        ボタンを押すと、各関数を順に試します。テスト用に追加した収入・固定費・カテゴリ・支出・予定・こだわり・バイト先は最後に削除します。
        目標と設定は、読んだ値をそのまま保存し直すだけです。プランと大きな出費の金額は、いったん変えてから元に戻します。
        カテゴリが0件のときは初期カテゴリが5件作られます。
      </p>
      <button
        type="button"
        onClick={runAll}
        disabled={running}
        className="self-start rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
      >
        {running ? "実行中…" : "すべて試す"}
      </button>
      {results.length > 0 && !running && (
        <p className="font-medium">
          {failed === 0 ? "すべて成功しました" : `${failed}件失敗しました`}
        </p>
      )}
      <ul className="flex flex-col gap-2 text-sm">
        {results.map((r, i) => (
          <li key={i} className="break-all">
            {r.ok ? "✅" : "❌"} <span className="font-mono font-semibold">{r.label}</span>：{r.detail}
          </li>
        ))}
      </ul>

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">見本データ（デモ用）</h2>
      <p className="text-sm text-red-600">⚠ {DEMO_WARNING}</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={seedDemo}
          disabled={demoBusy}
          className="rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
        >
          見本データを入れる
        </button>
        <button
          type="button"
          onClick={clearDemo}
          disabled={demoBusy}
          className="rounded-full border border-black/[.08] px-5 py-2 disabled:opacity-50 dark:border-white/[.145]"
        >
          見本データを消す
        </button>
      </div>
      {demoBusy && <p className="text-sm">処理中…</p>}
      {demoMessage && <p className="text-sm">{demoMessage}</p>}

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">まとめの関数（src/lib/summary.ts）</h2>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => loadSummary("home")}
          disabled={summaryLoading}
          className="rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
        >
          ホームのまとめ
        </button>
        <button
          type="button"
          onClick={() => loadSummary("budget")}
          disabled={summaryLoading}
          className="rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
        >
          予算のまとめ
        </button>
      </div>
      {summaryError && <p className="text-sm text-red-600">❌ {summaryError}</p>}

      {home && (
        <section className="flex flex-col gap-2 text-sm">
          <h3 className="font-semibold">getHomeSummary()（今日 {home.today}）</h3>
          <ul>
            <li>
              今月の収入：{yen(home.incomeTotal)}（手入力 {yen(home.manualIncomeTotal)} ＋ 給料の見込み{" "}
              {yen(home.shiftIncome.totalAmount)}）
            </li>
            <li>今月自由に使えるお金：{yen(home.freeMoney)}</li>
            <li>今月あと使えるお金：{yen(home.monthLeft)}</li>
            <li>今週の予算：{yen(home.weekBudget)}・今週使った額：{yen(home.weekSpent)}・今週あと：{yen(home.weekLeft)}</li>
            <li>今日の目安：{yen(home.todayGuide)}</li>
            <li>
              予定分として取り分けた額（plannedTotal）：{yen(home.plannedTotal)}・普段使いに回せる残り（normalLeft）：
              {yen(home.normalLeft)}・足りない額（shortage）：{yen(home.shortage)}
            </li>
            <li className="text-zinc-500">
              比べる用：予定を考えない場合の今日の目安 ＝ 今週あと {yen(home.weekLeft)} ÷{" "}
              {home.days.filter((d) => d.normal !== null).length}日 ＝{" "}
              {yen(evenGuide(home))}
            </li>
            <li>
              月末までに予定で使う見込み：{yen(home.plannedUntilMonthEnd.amount)}（{home.plannedUntilMonthEnd.count}件）
            </li>
            <li>普段使いに回せるお金：{yen(home.dailyMoney)}</li>
          </ul>
          <EstimatedSpentView spent={home.estimatedSpent} showWeek />
          <ShiftIncomeView income={home.shiftIncome} />
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>日付</th><th>目安</th><th>普段分</th><th>予定分</th><th>使った額</th><th>予定（すべて）</th>
              </tr>
            </thead>
            <tbody>
              {home.days.map((d) => (
                <tr key={d.date} className={d.isToday ? "font-semibold" : d.inMonth ? "" : "text-zinc-400"}>
                  <td>{d.date.slice(5)}({d.weekday}){d.isToday ? " 今日" : ""}</td>
                  <td>{d.guide === null ? "−" : yen(d.guide)}</td>
                  <td>{d.normal === null ? "−" : yen(d.normal)}</td>
                  <td>{d.planned === null ? "−" : yen(d.planned)}</td>
                  <td>{yen(d.spent)}</td>
                  <td>{d.eventCount}件・{yen(d.plannedAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>これからの予定：</p>
          <ul>
            {home.upcomingEvents.length === 0 && <li>なし</li>}
            {home.upcomingEvents.map((e) => (
              <li key={e.id}>
                {e.date}　{e.title}（{e.kind}・{yen(e.estimatedAmount)}）
              </li>
            ))}
          </ul>
          <details>
            <summary>戻り値（JSON）</summary>
            <pre className="overflow-x-auto text-xs">{JSON.stringify(home, null, 2)}</pre>
          </details>
        </section>
      )}

      {budget && (
        <section className="flex flex-col gap-2 text-sm">
          <h3 className="font-semibold">getBudgetSummary()（{budget.month}）</h3>
          <ul>
            <li>
              今月の収入合計：{yen(budget.incomeTotal)}（手入力 {yen(budget.manualIncomeTotal)} ＋ 給料の見込み{" "}
              {yen(budget.shiftIncome.totalAmount)}）
            </li>
            <li>今月あと使えるお金：{yen(budget.monthLeft)}</li>
            <li>
              カテゴリなしの使った額：{yen(budget.uncategorizedSpent)}（うち予想 {yen(budget.uncategorizedEstimated)}
              {budget.uncategorizedEstimatedEvents.length > 0 &&
                `：${budget.uncategorizedEstimatedEvents.map((e) => e.title).join("・")}`}
              ）
            </li>
            <li>
              カテゴリなしの予定：{yen(budget.uncategorizedPlanned)}
              {budget.uncategorizedPlannedEvents.length > 0 &&
                `（${budget.uncategorizedPlannedEvents.map((e) => e.title).join("・")}）`}
            </li>
          </ul>
          <EstimatedSpentView spent={budget.estimatedSpent} />
          <ShiftIncomeView income={budget.shiftIncome} />
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>カテゴリ</th><th>予算</th><th>使った額</th><th>うち予想</th><th>予定</th><th>残り</th>
              </tr>
            </thead>
            <tbody>
              {budget.categories.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{yen(c.budget)}</td>
                  <td>{yen(c.spent)}</td>
                  <td>
                    {yen(c.estimated)}
                    {c.estimatedEvents.length > 0 &&
                      `（${c.estimatedEvents.map((e) => e.title).join("・")}）`}
                  </td>
                  <td>
                    {yen(c.planned)}
                    {c.plannedEvents.length > 0 &&
                      `（${c.plannedEvents.map((e) => e.title).join("・")}）`}
                  </td>
                  <td className={c.left < 0 ? "text-red-600" : ""}>{yen(c.left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            目標：
            {budget.goal
              ? `${budget.goal.name}　目標 ${yen(budget.goal.targetAmount)}・たまった ${yen(budget.goal.savedAmount)}・あと ${yen(budget.goal.remaining)}・月に ${yen(budget.goal.perMonth)}`
              : "なし"}
          </p>
          <details>
            <summary>戻り値（JSON）</summary>
            <pre className="overflow-x-auto text-xs">{JSON.stringify(budget, null, 2)}</pre>
          </details>
        </section>
      )}

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <JobsPanel />

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <AiEstimatePanel />

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <ScreenshotPanel />

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">Googleカレンダーの同期（{thisMonth()}）</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Googleカレンダーの今月の予定を、アプリの予定に同期します。新しい予定は、タイトルから種類・予想金額を入れます（当てはまらなければ
        other・0円）。タイトルに登録したバイト先の名前があればバイト（work）になり、バイトの予定にはバイト先が付きます（#58）。
      </p>
      <button
        type="button"
        onClick={syncNow}
        disabled={syncing}
        className="self-start rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
      >
        {syncing ? "同期中…" : "Googleカレンダーを同期"}
      </button>
      {syncError && <p className="text-sm text-red-600">❌ {syncError}</p>}
      {syncResult && (
        <>
          <p className="font-medium">
            ✅ 追加 {syncResult.added}件・更新 {syncResult.updated}件・削除 {syncResult.deleted}件
          </p>
          <p className="text-sm">今月の予定：{events.length}件</p>
          <ul className="flex flex-col gap-1 text-sm">
            {events.map((e) => (
              <li key={e.id} className="break-all">
                <span className="font-mono">{formatDateTime(e.starts_at)}</span>　{e.title}
                <span className="text-zinc-500">
                  （{e.kind}・{e.estimated_amount.toLocaleString()}円
                  {e.google_event_id ? "・Google" : "・手入力"}
                  {e.kind === "work" ? `・job_id ${e.job_id ?? "なし"}` : ""}）
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">お試しモード（#60）</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        お試しの見本データの中身（今日に合わせて作ったもの）を、DB には入れずに見られます。
        本物のお試しは、ログアウトしてからログイン画面の「お試しで使ってみる」で試します。
        「お試しを始める API を試す」は、ふつうのアカウントでは断られれば成功です（本物のデータを消したり混ぜたりしないため）。
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTrialPreview(buildTrialSeed(thisDay()))}
          className="rounded-full border border-black/[.08] px-5 py-2 dark:border-white/[.145]"
        >
          お試しの見本データの中身を見る
        </button>
        <button
          type="button"
          onClick={tryTrialStart}
          className="rounded-full border border-black/[.08] px-5 py-2 dark:border-white/[.145]"
        >
          お試しを始める API を試す
        </button>
      </div>
      {trialStartResult && <p className="text-sm">{trialStartResult}</p>}
      {trialPreview && (
        <section className="flex flex-col gap-2 text-sm">
          <p>
            収入 {trialPreview.incomes.length}件・固定費 {trialPreview.fixedCosts.length}件・カテゴリ {trialPreview.categories.length}件・
            こだわり {trialPreview.commitments.map((c) => c.name).join("・")}・バイト先{" "}
            {trialPreview.jobs.map((j) => `${j.name}（時給${yen(j.hourlyWage)}）`).join("・")}・目標「{trialPreview.goal.name}」
          </p>
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>予定</th><th>日時</th><th>種類</th><th>予想</th><th>バイト先</th>
              </tr>
            </thead>
            <tbody>
              {trialPreview.events.map((e) => (
                <tr key={e.key}>
                  <td>{e.title}</td>
                  <td>{formatDateTime(e.startsAt)}</td>
                  <td>{e.kind}</td>
                  <td>{yen(e.estimatedAmount)}</td>
                  <td>{e.jobName ?? "−"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>支出の日付</th><th>カテゴリ</th><th>金額</th><th>結びつく予定</th>
              </tr>
            </thead>
            <tbody>
              {trialPreview.expenses.map((x, i) => (
                <tr key={i}>
                  <td>{x.spentOn}</td>
                  <td>{x.category}</td>
                  <td>{yen(x.amount)}</td>
                  <td>{x.eventKey ? trialPreview.events.find((e) => e.key === x.eventKey)?.title : "−"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">先読みアドバイス（getAdvice）</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        ホームのまとめをもとに、AI（Gemini）でアドバイスを作ります。同じ日・同じデータなら使い回し、
        支出や予定が変わったときだけ作り直します（1日10回まで。失敗も数える）。AI が使えないときは決まった文になります。
      </p>
      <button
        type="button"
        onClick={tryAdvice}
        disabled={adviceLoading}
        className="self-start rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
      >
        {adviceLoading ? "作成中…" : "先読みアドバイスを試す"}
      </button>
      {advice && (
        <div className="flex flex-col gap-1 text-sm">
          {advice.advice ? (
            <p className="rounded-lg border border-black/[.08] p-3 text-base dark:border-white/[.145]">
              💡 {advice.advice}
            </p>
          ) : (
            <p className="font-medium text-red-600">
              ❌ {advice.error}
              {advice.needsRelogin ? "（再ログインが必要）" : ""}
            </p>
          )}
          {advice.source && (
            <p>
              作り方：
              {advice.source === "ai"
                ? advice.cached
                  ? "🤖 AI（今日作ったものを使い回し）"
                  : "🤖 AI（今作った）"
                : advice.source === "cheer"
                  ? `📣 応援の言葉（AI は呼んでいない。理由：${ADVICE_REASON[advice.reason ?? "error"] ?? advice.reason}）`
                  : `📝 決まった文（理由：${ADVICE_REASON[advice.reason ?? "error"] ?? advice.reason}）`}
            </p>
          )}
          {advice.plan && <p>プラン：{advice.plan === "paid" ? "有料版（paid）" : "無料版（free）"}</p>}
          {advice.remainingToday !== null && <p>今日あと {advice.remainingToday} 回作り直せます</p>}
          {advice.bigExpenses && (
            <p>
              大きな出費（この一覧が変わったときだけ作り直す）：
              {advice.bigExpenses.length === 0 ? "なし" : bigExpenseText(advice.bigExpenses)}
            </p>
          )}
        </div>
      )}

      <h3 className="font-semibold">大きな出費で作り直すか（#56）</h3>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        有料版（またはお試し）で試します。今のアドバイスを読んでから、小さな支出（100円）を足して使い回しになること、
        大きな出費の金額ちょうどの支出を足して作り直しになること、2つを消して作り直しになることを順に確かめ、
        足した支出は最後に消します。<strong>本物の AI を2回使います</strong>（今日のアドバイスがまだ無いときは、最初にもう1回）。
        先にホームを開いておくと、最初の1回は使い回しになります。
      </p>
      <button
        type="button"
        onClick={tryBigExpense}
        disabled={bigRunning}
        className="self-start rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
      >
        {bigRunning ? "実行中…" : "大きな出費で作り直すか試す"}
      </button>
      <ul className="flex flex-col gap-2 text-sm">
        {bigResults.map((r, i) => (
          <li key={i} className="break-all">
            {r.ok ? "✅" : "❌"} <span className="font-mono font-semibold">{r.label}</span>：{r.detail}
          </li>
        ))}
      </ul>

      <h3 className="font-semibold">こだわりで作り直すか（#55）</h3>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        有料版（またはお試し）で試します。今のアドバイスを読んでから、こだわり「テストのこだわり（月3,000円）」を足して作り直しになること、
        消して作り直しになることを順に確かめ、足したこだわりは最後に消します。<strong>本物の AI を2回使います</strong>
        （今日のアドバイスがまだ無いときは、最初にもう1回）。先にホームを開いておくと、最初の1回は使い回しになります。
      </p>
      <button
        type="button"
        onClick={tryCommitmentChange}
        disabled={commitmentRunning}
        className="self-start rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
      >
        {commitmentRunning ? "実行中…" : "こだわりで作り直すか試す"}
      </button>
      <ul className="flex flex-col gap-2 text-sm">
        {commitmentResults.map((r, i) => (
          <li key={i} className="break-all">
            {r.ok ? "✅" : "❌"} <span className="font-mono font-semibold">{r.label}</span>：{r.detail}
          </li>
        ))}
      </ul>

      <h3 className="font-semibold">プラン（無料版・有料版）</h3>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        無料版（free）は AI を呼ばず、決まった応援の言葉になります。有料版（paid）だけ AI でアドバイスを作ります。
        「無料版・有料版で試す」は、free と paid で順に getAdvice を呼び、最後に元のプランに戻します
        （有料版は、同じ日・同じデータなら使い回すので、ふつうは AI を新しく呼びません）。
      </p>
      <p className="text-sm">
        今のプラン：{currentPlan === null ? "（まだ読んでいません）" : currentPlan === "paid" ? "有料版（paid）" : "無料版（free）"}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={loadPlan}
          disabled={planRunning}
          className="rounded-full border border-black/[.08] px-5 py-2 disabled:opacity-50 dark:border-white/[.145]"
        >
          今のプランを見る
        </button>
        <button
          type="button"
          onClick={() => switchPlan("paid")}
          disabled={planRunning}
          className="rounded-full border border-black/[.08] px-5 py-2 disabled:opacity-50 dark:border-white/[.145]"
        >
          有料版にする
        </button>
        <button
          type="button"
          onClick={() => switchPlan("free")}
          disabled={planRunning}
          className="rounded-full border border-black/[.08] px-5 py-2 disabled:opacity-50 dark:border-white/[.145]"
        >
          無料版にする
        </button>
        <button
          type="button"
          onClick={tryPlans}
          disabled={planRunning}
          className="rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
        >
          {planRunning ? "実行中…" : "無料版・有料版で試す"}
        </button>
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {planResults.map((r, i) => (
          <li key={i} className="break-all">
            {r.ok ? "✅" : "❌"} <span className="font-mono font-semibold">{r.label}</span>：{r.detail}
          </li>
        ))}
      </ul>

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">予想と実際（getMissedEvents・getEventActuals・getKindAverages）</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        「実際」は、予定に結びついた支出（expenses.event_id）の合計です。見本データには、今月の過ぎた予定
        「ランチ会」（予想 1,500円・食費 2,300円 と結びつけ済み）と「カラオケ」（予想 2,500円・支出なし）が入ります。
      </p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["missed", "記録し忘れた予定"],
            ["actuals", "今月の予想と実際"],
            ["averages", "種類ごとの実際の平均"],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            onClick={() => loadActuals(kind)}
            disabled={actualsLoading}
            className="rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
          >
            {label}
          </button>
        ))}
      </div>
      {actualsError && <p className="text-sm text-red-600">❌ {actualsError}</p>}

      {missed && (
        <section className="flex flex-col gap-1 text-sm">
          <h3 className="font-semibold">記録し忘れた予定（今月・{missed.length}件）</h3>
          {missed.length === 0 && <p>なし</p>}
          <ul>
            {missed.map((m) => (
              <li key={m.eventId}>
                {m.date}　{m.title}（{m.kind}・予想 {yen(m.estimated)}）
              </li>
            ))}
          </ul>
        </section>
      )}

      {actuals && (
        <section className="flex flex-col gap-1 text-sm">
          <h3 className="font-semibold">予想と実際（{actuals.month}）</h3>
          <p>
            記録あり {actuals.summary.recordedCount}件：予想 {yen(actuals.summary.estimated)}・実際{" "}
            {yen(actuals.summary.actual)}・差 {actuals.summary.diff >= 0 ? "+" : ""}
            {yen(actuals.summary.diff)}　／　記録し忘れ {actuals.summary.missedCount}件　／　これから{" "}
            {actuals.summary.upcomingCount}件
          </p>
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>日付</th><th>予定</th><th>予想</th><th>実際</th><th>差</th>
              </tr>
            </thead>
            <tbody>
              {actuals.events.map((a) => (
                <tr key={a.eventId} className={a.ended ? "" : "text-zinc-400"}>
                  <td>{a.date}</td>
                  <td>
                    {a.title}（{a.kind}）{a.ended ? "" : " まだ"}
                  </td>
                  <td>{yen(a.estimated)}</td>
                  <td>{a.recorded ? `${yen(a.actual)}（${a.expenseCount}件）` : "−"}</td>
                  <td className={a.diff !== null && a.diff > 0 ? "text-red-600" : ""}>
                    {a.diff === null ? "−" : `${a.diff >= 0 ? "+" : ""}${yen(a.diff)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {averages && (
        <section className="flex flex-col gap-1 text-sm">
          <h3 className="font-semibold">種類ごとの実際の平均（過去の予定すべて）</h3>
          {averages.length === 0 && <p>なし（支出が結びついた、過ぎた予定がまだありません）</p>}
          <ul>
            {averages.map((a) => (
              <li key={a.kind}>
                {a.kind}：1回あたり {yen(a.average)}（{a.count}件・合計 {yen(a.total)}）
              </li>
            ))}
          </ul>
        </section>
      )}

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">Googleカレンダーへの書き込み</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        明日のお昼に「アプリからのテスト予定」を Googleにも追加して作り、タイトルと時間を変更し、最後に削除します。
        Google に送るのはタイトルと日時だけです（金額と種類は送りません）。
      </p>
      <p className="text-sm text-red-600">⚠ 本物の Googleカレンダーに書き込みます。</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={gwKeep} onChange={(e) => setGwKeep(e.target.checked)} />
        最後に削除しない（途中の様子を Googleカレンダーで確かめるため）
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={tryGoogleWrite}
          disabled={gwRunning}
          className="rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
        >
          {gwRunning ? "実行中…" : "Googleにも追加して作る → 変更 → 削除"}
        </button>
        {gwKeptId !== null && (
          <button
            type="button"
            onClick={updateKeptGoogleEvent}
            disabled={gwRunning}
            className="rounded-full border border-black/[.08] px-5 py-2 disabled:opacity-50 dark:border-white/[.145]"
          >
            残したテスト予定を変更
          </button>
        )}
        {gwKeptId !== null && (
          <button
            type="button"
            onClick={deleteKeptGoogleEvent}
            disabled={gwRunning}
            className="rounded-full border border-black/[.08] px-5 py-2 disabled:opacity-50 dark:border-white/[.145]"
          >
            残したテスト予定を削除
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {gwResults.map((r, i) => (
          <li key={i} className="break-all">
            {r.ok ? "✅" : "❌"} <span className="font-mono font-semibold">{r.label}</span>：{r.detail}
          </li>
        ))}
      </ul>

      <hr className="my-4 border-black/[.08] dark:border-white/[.145]" />

      <h2 className="text-lg font-semibold">自動同期（autoSyncCalendar）</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        前の自動同期から30分以上たっていれば、今月と来月を同期します（30分の判定はサーバー側）。
        30分たっていなければ何もしません。手動の「Googleカレンダーを同期」では、最後に同期した時刻は変わりません。
      </p>
      <button
        type="button"
        onClick={tryAutoSync}
        disabled={autoSyncing}
        className="self-start rounded-full bg-foreground px-5 py-2 text-background disabled:opacity-50"
      >
        {autoSyncing ? "確認中…" : "自動同期を試す"}
      </button>
      {autoResult && (
        <div className="flex flex-col gap-1 text-sm">
          {autoResult.synced ? (
            <p className="font-medium">
              ✅ 同期しました：追加 {autoResult.added}件・更新 {autoResult.updated}件・削除 {autoResult.deleted}件
            </p>
          ) : autoResult.reason === "recent" ? (
            <p className="font-medium">⏸ 前の同期から30分たっていないので、同期しませんでした</p>
          ) : (
            <p className="font-medium text-red-600">
              ❌ {autoResult.error}
              {autoResult.needsRelogin ? "（再ログインが必要）" : ""}
            </p>
          )}
          <p>
            最後に同期した時刻（last_synced_at）：
            {autoResult.lastSyncedAt
              ? new Date(autoResult.lastSyncedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })
              : autoResult.reason === "error"
                ? "取得できませんでした"
                : "まだ同期していない"}
          </p>
        </div>
      )}
    </main>
  );
}
