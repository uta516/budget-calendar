"use client";

import { useEffect, useState } from "react";
import { ensureDefaultCategories, getIncomes, type Income } from "@/lib/supabase";
import { getBudgetSummary, type BudgetSummary } from "@/lib/summary";
import GoalCard from "@/components/budget/GoalCard";
import MonthStats from "@/components/budget/MonthStats";
import CategoryList from "@/components/budget/CategoryList";
import IncomeBreakdown from "@/components/budget/IncomeBreakdown";
import EstimatedSpentNotice from "@/components/EstimatedSpentNotice";

export default function BudgetPage() {
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 「今月の収入」の内訳を開いているか */
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  /** 内訳に出す手入力の収入の一覧（まとめには合計しか入っていないので、別に読む） */
  const [incomes, setIncomes] = useState<Income[] | null>(null);
  const [incomesError, setIncomesError] = useState<string | null>(null);

  useEffect(() => {
    // getBudgetSummary はカテゴリを作らないので、0件の人には先に初期のカテゴリを作る
    ensureDefaultCategories()
      .then(() => getBudgetSummary())
      .then(setSummary)
      .catch((e: Error) => setError(e.message));
    getIncomes()
      .then((list) => {
        setIncomes(list);
        setIncomesError(null);
      })
      .catch((e: Error) => setIncomesError(e.message));
  }, []);

  const monthNumber = summary ? Number(summary.month.slice(5)) : null;

  return (
    <div className="flex flex-1 flex-col bg-zinc-100">
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 pb-8 pt-6">
        <h1 className="text-2xl font-bold">予算{monthNumber !== null && `（${monthNumber}月）`}</h1>

        {error && (
          <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}

        {!summary && !error && (
          <p className="py-20 text-center text-sm text-zinc-500">読み込み中…</p>
        )}

        {summary && (
          <>
            <GoalCard goal={summary.goal} />
            <MonthStats
              incomeTotal={summary.incomeTotal}
              monthLeft={summary.monthLeft}
              breakdownOpen={breakdownOpen}
              onToggleBreakdown={() => setBreakdownOpen((open) => !open)}
            />
            {breakdownOpen && (
              <IncomeBreakdown
                incomes={incomes}
                incomesError={incomesError}
                manualIncomeTotal={summary.manualIncomeTotal}
                shiftIncome={summary.shiftIncome}
                incomeTotal={summary.incomeTotal}
              />
            )}
            {/* 記録していない過ぎた予定を、予想金額で使った分に数えていることを見せる（#94） */}
            <EstimatedSpentNotice spent={summary.estimatedSpent} />
            <CategoryList summary={summary} />
          </>
        )}
      </main>
    </div>
  );
}
