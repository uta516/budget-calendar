"use client";

import { useState } from "react";
import type { Expense } from "@/lib/supabase";
import { shortDate, yen } from "@/components/record/format";

type Props = {
  /** 結びつけられる支出（まだどの予定にも結びついていないもの。予定の日に近い順） */
  expenses: Expense[];
  categoryName: (categoryId: number | null) => string;
  busy: boolean;
  onLink: (expense: Expense) => void;
};

/** 結びつける候補として最初に見せる数 */
const FIRST_COUNT = 5;

// 「記録済みから選ぶ」を開いたときの、結びつけられる支出の一覧
export default function LinkExpenseList({ expenses, categoryName, busy, onLink }: Props) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? expenses : expenses.slice(0, FIRST_COUNT);

  if (expenses.length === 0) {
    return <p className="text-xs text-zinc-500">結びつけられる支出がありません（どの予定にも結びついていない支出だけ出ます）</p>;
  }
  return (
    <>
      <p className="text-xs text-zinc-500">この予定で使った支出を選んでください</p>
      <ul className="mt-2 space-y-1.5">
        {shown.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onLink(x)}
              className="flex w-full items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-left text-sm hover:bg-zinc-50 disabled:opacity-50"
            >
              <span className="w-10 shrink-0 text-xs text-zinc-500">{shortDate(x.spent_on)}</span>
              <span className="min-w-0 flex-1 truncate">{categoryName(x.category_id)}</span>
              <span className="shrink-0 font-bold">{yen(x.amount)}円</span>
            </button>
          </li>
        ))}
      </ul>
      {!showAll && expenses.length > FIRST_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-2 w-full text-center text-xs font-bold text-teal-700"
        >
          もっと見る（あと{expenses.length - FIRST_COUNT}件）
        </button>
      )}
    </>
  );
}
