"use client";

import { useState } from "react";
import type { Plan } from "@/lib/supabase";
import FormMessage, { type Message } from "./FormMessage";
import { cardClass } from "./styles";
import { CardTitle } from "./SettingsIcons";

type Props = {
  initial: Plan;
  onSave: (plan: Plan) => Promise<void>;
};

const OPTIONS: { plan: Plan; label: string }[] = [
  { plan: "free", label: "無料版" },
  { plan: "paid", label: "有料版" },
];

// プランの切りかえ（無料版・有料版）。押したらすぐ保存する
export default function PlanCard({ initial, onSave }: Props) {
  const [plan, setPlan] = useState<Plan>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  async function choose(next: Plan) {
    if (next === plan || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await onSave(next);
      setPlan(next);
      setMessage({
        type: "success",
        text: next === "paid" ? "有料版にしました" : "無料版にしました",
      });
    } catch (e) {
      setMessage({ type: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cardClass}>
      <CardTitle icon="plan">プラン</CardTitle>
      <div role="radiogroup" aria-label="プラン" className="grid grid-cols-2 gap-1 rounded-2xl bg-zinc-100 p-1">
        {OPTIONS.map((o) => {
          const active = o.plan === plan;
          return (
            <button
              key={o.plan}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => choose(o.plan)}
              disabled={busy}
              className={`rounded-xl py-2.5 text-sm font-bold transition-colors disabled:opacity-60 ${
                active ? "bg-teal-700 text-white shadow-sm" : "text-zinc-600 hover:bg-white"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-zinc-500">
        有料版は、ホームに AI のアドバイスが出ます（無料版は応援の言葉）。本当の支払いはありません。
      </p>
      <FormMessage message={message} />
    </section>
  );
}
