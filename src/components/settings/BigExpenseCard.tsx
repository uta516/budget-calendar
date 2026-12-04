"use client";

import { useState } from "react";
import FormMessage, { type Message } from "./FormMessage";
import { Field } from "./GoalForm";
import { parseYen } from "./parse";
import { cardClass, inputClass, primaryButtonClass } from "./styles";
import { CardTitle } from "./SettingsIcons";

type Props = {
  /** 今の大きな出費の金額（円） */
  initial: number;
  onSave: (amount: number) => Promise<void>;
};

// 大きな出費の金額（この金額以上の予定・支出が入ると、AI のアドバイスを作り直す）（#56）
export default function BigExpenseCard({ initial, onSave }: Props) {
  const [amount, setAmount] = useState(String(initial));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  async function save() {
    const a = parseYen(amount, "大きな出費の金額", 1);
    if (!a.ok) return setMessage({ type: "warning", text: a.warning });
    setBusy(true);
    setMessage(null);
    try {
      await onSave(a.value);
      setAmount(String(a.value)); // 「15，000」などを「15000」にそろえる
      setMessage({ type: "success", text: "保存しました" });
    } catch (e) {
      setMessage({ type: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cardClass}>
      <CardTitle icon="bigExpense">大きな出費の金額</CardTitle>
      <p className="text-xs text-zinc-500">
        この金額以上の予定（今日から2週間）や支出（今月）が入ると、AI のアドバイスを作り直します（有料版）
      </p>
      <Field label="金額" unit="円">
        <input
          type="text"
          inputMode="numeric"
          value={amount}
          maxLength={9}
          onChange={(e) => {
            setAmount(e.target.value);
            setMessage(null);
          }}
          aria-label="大きな出費の金額（円）"
          className={`${inputClass} text-right`}
        />
      </Field>
      <FormMessage message={message} />
      <button type="button" onClick={save} disabled={busy} className={`${primaryButtonClass} w-full py-3`}>
        {busy ? "保存中…" : "大きな出費の金額を保存"}
      </button>
    </section>
  );
}
