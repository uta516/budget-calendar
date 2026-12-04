"use client";

import { useEffect, useState } from "react";
import {
  addCommitment,
  addFixedCost,
  addIncome,
  addJob,
  deleteCommitment,
  deleteFixedCost,
  deleteIncome,
  deleteJob,
  getCommitments,
  getBigExpenseThreshold,
  getFixedCosts,
  getGoal,
  getIncomes,
  getJobs,
  getPlan,
  saveBigExpenseThreshold,
  saveGoal,
  savePlan,
  updateCommitment,
  updateFixedCost,
  updateIncome,
  updateJob,
  type Commitment,
  type GoalInput,
  type Job,
  type Plan,
} from "@/lib/supabase";
import SettingsView from "@/components/settings/SettingsView";
import type { MoneyItem } from "@/components/settings/MoneyItemRow";

type Loaded = {
  plan: Plan;
  incomes: MoneyItem[];
  fixedCosts: MoneyItem[];
  jobs: MoneyItem[];
  commitments: MoneyItem[];
  bigExpenseThreshold: number;
  goal: GoalInput | null;
};

/** バイト先を一覧の形にする（金額は時給） */
function toJobItems(jobs: Job[]): MoneyItem[] {
  return jobs.map((j) => ({ id: j.id, name: j.name, amount: j.hourly_wage }));
}

/** こだわりを一覧の形にする（金額は月にだいたいいくら） */
function toCommitmentItems(commitments: Commitment[]): MoneyItem[] {
  return commitments.map((c) => ({ id: c.id, name: c.name, amount: c.monthly_amount }));
}

export default function SettingsPage() {
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getPlan(),
      getIncomes(),
      getFixedCosts(),
      getJobs(),
      getCommitments(),
      getBigExpenseThreshold(),
      getGoal(),
    ])
      .then(([plan, incomes, fixedCosts, jobs, commitments, bigExpenseThreshold, goal]) =>
        setData({
          plan,
          incomes,
          fixedCosts,
          jobs: toJobItems(jobs),
          commitments: toCommitmentItems(commitments),
          bigExpenseThreshold,
          goal: goal && {
            name: goal.name,
            targetAmount: goal.target_amount,
            months: goal.months,
            savedAmount: goal.saved_amount,
          },
        }),
      )
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  /** 一覧は、変えたあとに読み直す */
  async function reloadIncomes() {
    const incomes = await getIncomes();
    setData((d) => d && { ...d, incomes });
  }
  async function reloadFixedCosts() {
    const fixedCosts = await getFixedCosts();
    setData((d) => d && { ...d, fixedCosts });
  }
  async function reloadJobs() {
    const jobs = toJobItems(await getJobs());
    setData((d) => d && { ...d, jobs });
  }
  async function reloadCommitments() {
    const commitments = toCommitmentItems(await getCommitments());
    setData((d) => d && { ...d, commitments });
  }

  return (
    <div className="flex flex-1 flex-col bg-zinc-100">
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 pb-8 pt-5">
        <h1 className="text-center font-bold">設定</h1>

        {loadError ? (
          <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
            {loadError}
          </p>
        ) : !data ? (
          <p className="text-center text-sm text-zinc-500">読み込み中…</p>
        ) : (
          <SettingsView
            plan={data.plan}
            incomes={data.incomes}
            fixedCosts={data.fixedCosts}
            jobs={data.jobs}
            commitments={data.commitments}
            bigExpenseThreshold={data.bigExpenseThreshold}
            goal={data.goal}
            onSavePlan={async (plan) => {
              await savePlan(plan);
            }}
            incomeActions={{
              add: async (name, amount) => {
                await addIncome(name, amount);
                await reloadIncomes();
              },
              update: async (id, name, amount) => {
                await updateIncome(id, name, amount);
                await reloadIncomes();
              },
              remove: async (id) => {
                await deleteIncome(id);
                await reloadIncomes();
              },
            }}
            fixedCostActions={{
              add: async (name, amount) => {
                await addFixedCost(name, amount);
                await reloadFixedCosts();
              },
              update: async (id, name, amount) => {
                await updateFixedCost(id, name, amount);
                await reloadFixedCosts();
              },
              remove: async (id) => {
                await deleteFixedCost(id);
                await reloadFixedCosts();
              },
            }}
            jobActions={{
              add: async (name, hourlyWage) => {
                await addJob(name, hourlyWage);
                await reloadJobs();
              },
              update: async (id, name, hourlyWage) => {
                await updateJob(id, name, hourlyWage);
                await reloadJobs();
              },
              remove: async (id) => {
                await deleteJob(id);
                await reloadJobs();
              },
            }}
            commitmentActions={{
              add: async (name, monthlyAmount) => {
                await addCommitment(name, monthlyAmount);
                await reloadCommitments();
              },
              update: async (id, name, monthlyAmount) => {
                await updateCommitment(id, name, monthlyAmount);
                await reloadCommitments();
              },
              remove: async (id) => {
                await deleteCommitment(id);
                await reloadCommitments();
              },
            }}
            onSaveBigExpenseThreshold={async (amount) => {
              await saveBigExpenseThreshold(amount);
            }}
            onSaveGoal={async (goal) => {
              await saveGoal(goal);
            }}
          />
        )}
      </main>
    </div>
  );
}
