"use client";

import type { GoalInput, Plan } from "@/lib/supabase";
import AccountCard from "./AccountCard";
import BigExpenseCard from "./BigExpenseCard";
import GoalForm from "./GoalForm";
import MoneyListCard from "./MoneyListCard";
import type { MoneyItem } from "./MoneyItemRow";
import PlanCard from "./PlanCard";

export type ListActions = {
  add: (name: string, amount: number) => Promise<void>;
  update: (id: number, name: string, amount: number) => Promise<void>;
  remove: (id: number) => Promise<void>;
};

type Props = {
  plan: Plan;
  incomes: MoneyItem[];
  fixedCosts: MoneyItem[];
  /** バイト先（amount は時給） */
  jobs: MoneyItem[];
  /** こだわり（amount は月にだいたいいくら） */
  commitments: MoneyItem[];
  /** 大きな出費の金額（円） */
  bigExpenseThreshold: number;
  goal: GoalInput | null;
  onSavePlan: (plan: Plan) => Promise<void>;
  incomeActions: ListActions;
  fixedCostActions: ListActions;
  jobActions: ListActions;
  commitmentActions: ListActions;
  onSaveBigExpenseThreshold: (amount: number) => Promise<void>;
  onSaveGoal: (goal: GoalInput) => Promise<void>;
};

const noteClass = "text-xs text-zinc-500";

// 設定画面の中身（データの読み書きはページ側で渡す）
export default function SettingsView({
  plan,
  incomes,
  fixedCosts,
  jobs,
  commitments,
  bigExpenseThreshold,
  goal,
  onSavePlan,
  incomeActions,
  fixedCostActions,
  jobActions,
  commitmentActions,
  onSaveBigExpenseThreshold,
  onSaveGoal,
}: Props) {
  return (
    <>
      <PlanCard initial={plan} onSave={onSavePlan} />
      <MoneyListCard
        label="収入"
        icon="income"
        totalLabel="毎月の合計"
        note={
          jobs.length > 0 && (
            <p className="rounded-xl bg-teal-50 p-2.5 text-xs font-bold text-teal-800">
              バイト代はシフトから自動で計算されます。手入力の収入には入れないでください
            </p>
          )
        }
        namePlaceholder="例：仕送り"
        items={incomes}
        onAdd={incomeActions.add}
        onUpdate={incomeActions.update}
        onDelete={incomeActions.remove}
      />
      <MoneyListCard
        label="バイト先"
        icon="job"
        note={<p className={noteClass}>バイトの予定（シフト）の時間 × 時給で、今月のバイト代を計算します（22時〜5時は1.25倍）</p>}
        namePlaceholder="例：カフェ"
        amountLabel="時給"
        amountPrefix="時給"
        amountMin={1}
        items={jobs}
        onAdd={jobActions.add}
        onUpdate={jobActions.update}
        onDelete={jobActions.remove}
      />
      <MoneyListCard
        label="固定費"
        icon="fixedCost"
        totalLabel="毎月の合計"
        namePlaceholder="例：スマホ代"
        items={fixedCosts}
        onAdd={fixedCostActions.add}
        onUpdate={fixedCostActions.update}
        onDelete={fixedCostActions.remove}
      />
      <MoneyListCard
        label="こだわり"
        icon="commitment"
        note={
          <p className={noteClass}>
            これだけは削りたくない出費です。予算からは引かず、AI のアドバイスで「減らしましょう」と言わないようにします
          </p>
        }
        namePlaceholder="例：推し活"
        amountLabel="月の金額"
        amountPrefix="月"
        items={commitments}
        onAdd={commitmentActions.add}
        onUpdate={commitmentActions.update}
        onDelete={commitmentActions.remove}
      />
      <BigExpenseCard initial={bigExpenseThreshold} onSave={onSaveBigExpenseThreshold} />
      <GoalForm initial={goal} onSave={onSaveGoal} />
      <AccountCard />
    </>
  );
}
