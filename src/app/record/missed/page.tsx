"use client";

import { useCallback, useEffect, useState } from "react";
import {
  addExpense,
  categoryIdForEvent,
  getCategories,
  getExpenses,
  linkExpenseToEvent,
  type Category,
  type Expense,
} from "@/lib/supabase";
import { getBudgetSummary, type EstimatedEvent } from "@/lib/summary";
import MissedHeader from "@/components/missed/MissedHeader";
import MissedEventCard from "@/components/missed/MissedEventCard";
import MissedSummary from "@/components/missed/MissedSummary";
import { linkCandidates } from "@/components/missed/linkCandidates";
import { prevMonth } from "@/components/record/pickableEvents";
import { todayInJapan, yen } from "@/components/record/format";

type Loaded = {
  /** 記録していない過ぎた予定（今月と先月。新しい順） */
  missed: EstimatedEvent[];
  expenses: Expense[];
  categories: Category[];
};

/** 結びつけたあとに出す知らせ（「元に戻す」用に、どの支出かを持っておく） */
type Linked = { expense: Expense; title: string };

/** この画面で記録した予定（カードを「記録しました」にして残しておく） */
type Recorded = { event: EstimatedEvent; amount: number };

/** 新しい日付を上にする（同じ日は id の大きい順） */
function newestFirst(a: EstimatedEvent, b: EstimatedEvent): number {
  return a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1;
}

export default function MissedEventsPage() {
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState<Linked | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<Recorded[]>([]);

  // 今月と先月の、記録していない過ぎた予定・支出・カテゴリを読む。
  // 予定は、まとめの estimatedSpent.events（ホーム・予算・タブの件数と同じ数え方。#95）
  const load = useCallback(async (): Promise<Loaded> => {
    const month = todayInJapan().slice(0, 7);
    const last = prevMonth(month);
    const [thisSummary, lastSummary, thisExpenses, lastExpenses, categories] = await Promise.all([
      getBudgetSummary(month),
      getBudgetSummary(last),
      getExpenses(month),
      getExpenses(last),
      getCategories(),
    ]);
    return {
      missed: [...thisSummary.estimatedSpent.events, ...lastSummary.estimatedSpent.events].sort(newestFirst),
      expenses: [...thisExpenses, ...lastExpenses],
      categories,
    };
  }, []);

  // この画面はほかの画面に移っても隠れて残るので、見えるたびに読み直す（「記録しました」のカードも片付ける）
  useEffect(() => {
    let ignore = false;
    load()
      .then((d) => {
        if (ignore) return;
        setData(d);
        setLoadError(null);
        setRecorded([]);
      })
      .catch((e: Error) => !ignore && setLoadError(e.message));
    return () => {
      ignore = true;
    };
  }, [load]);

  async function reload() {
    try {
      setData(await load());
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }

  function categoryName(id: number | null): string {
    return data?.categories.find((c) => c.id === id)?.name ?? "カテゴリなし";
  }

  /** カードの中で金額を入れて記録する。失敗したら Error をカードに返す */
  async function record(event: EstimatedEvent, amount: number, categoryId: number | null) {
    // 予定に結びつけるので、カテゴリが null のときは予定の種類から決まる（addExpense）
    await addExpense({ amount, categoryId, eventId: event.id, spentOn: event.date });
    setRecorded((list) => [...list, { event, amount }]);
    setLinked(null);
    // 「記録済みから選ぶ」の候補を新しくするため、裏で読み直す（記録した予定は一覧から外れるが、カードは残す）
    void reload();
  }

  async function link(event: EstimatedEvent, expense: Expense) {
    setBusy(true);
    setActionError(null);
    try {
      await linkExpenseToEvent(expense.id, event.id);
      setLinked({ expense, title: event.title });
      await reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** 結びつけたのを取り消す（eventId を null にする） */
  async function undo() {
    if (!linked) return;
    setBusy(true);
    setActionError(null);
    try {
      await linkExpenseToEvent(linked.expense.id, null);
      setLinked(null);
      await reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // 出すカード：まだ記録していない予定 ＋ この画面で記録した予定（「記録しました」で残す）
  const recordedIds = new Set(recorded.map((r) => r.event.id));
  const remaining = data ? data.missed.filter((e) => !recordedIds.has(e.id)) : [];
  const cards = [...remaining, ...recorded.map((r) => r.event)].sort(newestFirst);
  const remainingAmount = remaining.reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="flex flex-1 flex-col bg-zinc-100">
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 pb-8 pt-5">
        <MissedHeader />
        <p className="text-xs leading-relaxed text-zinc-500">
          終わった予定のうち、使ったお金がまだ記録されていないものです（今月と先月。バイトと予想0円の予定は出ません）。
          記録するまでは、予想金額を使った分として数えています。
        </p>

        {data && cards.length > 0 && <MissedSummary count={remaining.length} amount={remainingAmount} />}

        {linked && (
          <div
            className="flex items-center gap-2 rounded-2xl bg-teal-50 p-3 text-sm text-teal-800"
            role="status"
          >
            <span className="min-w-0 flex-1">
              「{linked.title}」に {yen(linked.expense.amount)}円の支出を結びつけました
            </span>
            <button
              type="button"
              onClick={undo}
              disabled={busy}
              className="shrink-0 text-xs font-bold underline disabled:opacity-50"
            >
              元に戻す
            </button>
          </div>
        )}
        {actionError && (
          <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
            {actionError}
          </p>
        )}

        {loadError ? (
          <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
            {loadError}
          </p>
        ) : !data ? (
          <p className="py-10 text-center text-sm text-zinc-500">読み込み中…</p>
        ) : cards.length === 0 ? (
          <p className="rounded-3xl bg-white p-6 text-center text-sm text-zinc-600 shadow-sm">
            記録し忘れた予定はありません 🎉
          </p>
        ) : (
          <ul className="space-y-3">
            {cards.map((event) => (
              <MissedEventCard
                key={event.id}
                event={event}
                autoCategoryId={categoryIdForEvent(event.kind, data.categories)}
                categories={data.categories}
                expenses={linkCandidates(data.expenses, event.date)}
                categoryName={categoryName}
                recordedAmount={recorded.find((r) => r.event.id === event.id)?.amount ?? null}
                busy={busy}
                onRecord={(amount, categoryId) => record(event, amount, categoryId)}
                onLink={(expense) => link(event, expense)}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
