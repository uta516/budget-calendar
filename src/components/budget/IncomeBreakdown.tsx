import Link from "next/link";
import type { Income, ShiftIncomeSummary } from "@/lib/supabase";
import { yen } from "./format";
import { excludedText, hoursText } from "./incomeFormat";

type Props = {
  /** 手入力の収入（読み込み中は null） */
  incomes: Income[] | null;
  /** 手入力の収入を読めなかったときのメッセージ */
  incomesError: string | null;
  manualIncomeTotal: number;
  shiftIncome: ShiftIncomeSummary;
  incomeTotal: number;
};

const linkClass = "text-xs font-bold text-teal-700";

// 「今月の収入」の内訳（手入力の収入と、シフトから計算したバイト代の見込み）
export default function IncomeBreakdown({
  incomes,
  incomesError,
  manualIncomeTotal,
  shiftIncome,
  incomeTotal,
}: Props) {
  return (
    <section id="income-breakdown" className="space-y-4 rounded-3xl bg-white p-4 text-sm shadow-sm">
      <h2 className="font-bold">今月の収入の内訳</h2>

      {/* 手入力の収入 */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-bold text-zinc-500">手入力の収入</h3>
          <p className="font-bold">{yen(manualIncomeTotal)}円</p>
        </div>
        {incomesError ? (
          <p className="rounded-xl bg-red-50 p-2.5 text-red-700" role="alert">
            {incomesError}
          </p>
        ) : incomes === null ? (
          <p className="text-zinc-500">読み込み中…</p>
        ) : incomes.length === 0 ? (
          <p className="text-zinc-400">ありません</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {incomes.map((i) => (
              <li key={i.id} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">{i.name}</span>
                <span className="shrink-0">{yen(i.amount)}円</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/settings" className={linkClass}>
          設定で変える ›
        </Link>
      </div>

      {/* バイト代の見込み */}
      <div className="space-y-1.5 border-t border-zinc-100 pt-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-bold text-zinc-500">バイト代の見込み（シフトから計算）</h3>
          <p className="font-bold">{yen(shiftIncome.totalAmount)}円</p>
        </div>

        {shiftIncome.error ? (
          <p className="rounded-xl bg-red-50 p-2.5 text-red-700" role="alert">
            給料の見込みを計算できませんでした
          </p>
        ) : !shiftIncome.hasJobs ? (
          <div className="rounded-xl bg-zinc-50 p-2.5 text-zinc-600">
            <p>バイト先を登録すると、バイトの予定（シフト）からバイト代を計算します。</p>
            <Link href="/settings" className={linkClass}>
              設定でバイト先を登録する ›
            </Link>
          </div>
        ) : shiftIncome.jobs.length === 0 ? (
          <p className="text-zinc-400">今月のシフトはまだありません</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {shiftIncome.jobs.map((j) => (
              <li key={j.jobId} className="py-1.5">
                <div className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">{j.jobName}</span>
                  <span className="shrink-0">{yen(j.amount)}円</span>
                </div>
                <p className="text-xs text-zinc-500">
                  時給{yen(j.hourlyWage)}円 × {hoursText(j.totalMinutes)}（{j.shiftCount}回）
                  {j.nightMinutes > 0 && `・うち深夜 ${hoursText(j.nightMinutes)}は1.25倍`}
                </p>
              </li>
            ))}
          </ul>
        )}

        {shiftIncome.excluded.length > 0 && (
          <div className="space-y-1.5 rounded-xl bg-orange-50 p-2.5 text-orange-800">
            <p className="text-xs font-bold">計算に入っていないバイトの予定</p>
            <ul className="space-y-1.5">
              {shiftIncome.excluded.map((s) => (
                <li key={s.eventId} className="text-xs">
                  {excludedText(s)}
                  <Link href={`/calendar?date=${s.date}`} className="ml-1 font-bold text-teal-700">
                    カレンダーで見る ›
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex items-baseline justify-between border-t border-zinc-200 pt-3">
        <p className="font-bold">合計</p>
        <p className="text-lg font-bold">{yen(incomeTotal)}円</p>
      </div>
    </section>
  );
}
