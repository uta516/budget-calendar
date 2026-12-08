import { yen } from "@/components/record/format";

type Props = {
  /** まだ記録していない予定の件数 */
  count: number;
  /** その予想金額の合計 */
  amount: number;
};

// 記録し忘れた予定の画面の上に出す、件数と予想の合計（記録するとその場で減る。0件なら「全部記録しました」）
export default function MissedSummary({ count, amount }: Props) {
  return (
    <div className="flex items-baseline justify-between rounded-2xl bg-amber-50 px-4 py-3 text-amber-900" aria-live="polite">
      {count > 0 ? (
        <>
          <span className="text-sm">
            記録していない予定 <span className="font-bold">{count}件</span>
          </span>
          <span className="text-xs">
            予想の合計 <span className="text-base font-bold">{yen(amount)}円</span>
          </span>
        </>
      ) : (
        <span className="text-sm font-bold">全部記録しました 🎉</span>
      )}
    </div>
  );
}
