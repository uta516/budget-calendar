import Link from "next/link";
import type { GoalSummary } from "@/lib/summary";
import CharacterIcon from "@/components/home/CharacterIcon";
import { percent, yen } from "./format";

type Props = {
  goal: GoalSummary | null;
};

/** 数字のマス1つ（見出しと金額） */
function Stat({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className="rounded-2xl bg-zinc-50 p-3">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className={`mt-0.5 font-bold ${strong ? "text-lg text-teal-700" : "text-base"}`}>{yen(amount)}円</p>
    </div>
  );
}

// 貯金（目標・たまった額・あといくら・月にいくら）（#59）
export default function GoalCard({ goal }: Props) {
  if (!goal) {
    return (
      <section className="flex items-center gap-3 rounded-3xl bg-white p-5 shadow-sm">
        <CharacterIcon size={44} />
        <div>
          <h2 className="font-bold">貯金</h2>
          <p className="mt-1 text-sm text-zinc-600">まだ目標がありません。</p>
          <Link href="/settings" className="mt-1 inline-block text-sm font-bold text-teal-700">
            目標を決める ›
          </Link>
        </div>
      </section>
    );
  }

  const done = goal.remaining <= 0;
  const monthsLeft = goal.perMonth > 0 ? Math.ceil(goal.remaining / goal.perMonth) : 0;
  const rate = percent(goal.savedAmount, goal.targetAmount);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <CharacterIcon size={44} />
          <div className="min-w-0">
            <h2 className="font-bold">貯金</h2>
            <p className="mt-0.5 truncate text-xs text-zinc-500">目標：{goal.name}</p>
          </div>
        </div>
        <Link href="/settings" className="shrink-0 text-xs font-bold text-teal-700">
          変更
        </Link>
      </div>

      {done && <p className="mt-2 text-xl font-bold text-teal-700">目標を達成しました！</p>}

      <div className="mt-3 flex items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-200">
          <div className="h-full rounded-full bg-teal-700" style={{ width: `${rate}%` }} />
        </div>
        <span className="shrink-0 text-xs font-bold text-teal-700">{Math.floor(rate)}%</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="目標額" amount={goal.targetAmount} />
        <Stat label="たまった額" amount={goal.savedAmount} />
        <Stat label="あといくら" amount={goal.remaining} strong={!done} />
        <Stat label="月にいくら" amount={goal.perMonth} />
      </div>

      {!done && monthsLeft > 0 && (
        <p className="mt-2 text-xs text-zinc-500">
          毎月{yen(goal.perMonth)}円ずつで、あと{monthsLeft}か月で目標に届きます。
        </p>
      )}
    </section>
  );
}
