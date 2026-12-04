import { yen } from "./format";
import { CoinIcon } from "./BudgetIcons";
import { SettingsIcon } from "@/components/settings/SettingsIcons";

type Props = {
  incomeTotal: number;
  monthLeft: number;
  /** 収入の内訳を開いているか */
  breakdownOpen: boolean;
  /** 「今月の収入」を押したとき（内訳を開く・閉じる） */
  onToggleBreakdown: () => void;
};

// 今月の収入と、今月あと使えるお金の2つの数字。収入を押すと内訳を開く
export default function MonthStats({ incomeTotal, monthLeft, breakdownOpen, onToggleBreakdown }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        onClick={onToggleBreakdown}
        aria-expanded={breakdownOpen}
        aria-controls="income-breakdown"
        className={`rounded-3xl bg-white p-4 text-left shadow-sm hover:bg-zinc-50 ${
          breakdownOpen ? "ring-2 ring-teal-700" : ""
        }`}
      >
        <span className="flex items-center justify-between">
          {/* 財布（設定の「収入」と同じアイコン） */}
          <SettingsIcon name="income" />
          <span className="text-xs font-bold text-teal-700">{breakdownOpen ? "閉じる ▴" : "内訳 ▾"}</span>
        </span>
        <span className="mt-2 block text-xs text-zinc-500">今月の収入</span>
        <span className="mt-1 block text-xl font-bold">{yen(incomeTotal)}円</span>
      </button>
      <section className="rounded-3xl bg-white p-4 shadow-sm">
        <CoinIcon negative={monthLeft < 0} />
        <h2 className="mt-2 text-xs text-zinc-500">今月あと使える</h2>
        <p className={`mt-1 text-xl font-bold ${monthLeft < 0 ? "text-red-600" : "text-teal-700"}`}>
          {yen(monthLeft)}円
        </p>
      </section>
    </div>
  );
}
