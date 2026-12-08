import Link from "next/link";
import type { EstimatedSpending } from "@/lib/summary";
import { yen } from "@/components/budget/format";

type Props = {
  spent: EstimatedSpending;
  /** 今週の分（weekCount・weekAmount）も出すか。ホームだけ true */
  showWeek?: boolean;
};

// 「記録していない予定 ◯件・◯円を使った分として数えています ›」（#94）。0件なら出さない。
// 押すと、記録し忘れた予定の画面に移る
export default function EstimatedSpentNotice({ spent, showWeek = false }: Props) {
  if (spent.count === 0) return null;
  return (
    <Link
      href="/record/missed"
      className="flex items-center gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-xs text-amber-900 hover:bg-amber-100"
    >
      <span className="min-w-0 flex-1 leading-relaxed">
        記録していない予定 <span className="font-bold">{spent.count}件・{yen(spent.amount)}円</span>
        を{/* 折り返すときは「円を」のあとで切る */}
        <span className="inline-block">使った分として数えています</span>
        {showWeek && spent.weekCount > 0 && (
          <span className="block text-amber-700">
            うち今週 {spent.weekCount}件・{yen(spent.weekAmount)}円
          </span>
        )}
      </span>
      <span className="shrink-0 text-base font-bold" aria-hidden>
        ›
      </span>
    </Link>
  );
}
