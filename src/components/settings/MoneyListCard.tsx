"use client";

import { useState, type ReactNode } from "react";
import FormMessage, { type Message } from "./FormMessage";
import MoneyInputs from "./MoneyInputs";
import MoneyItemRow, { type MoneyItem } from "./MoneyItemRow";
import { parseName, parseYen, yen } from "./parse";
import { cardClass, primaryButtonClass, subButtonClass } from "./styles";
import { CardTitle, type SettingsIconName } from "./SettingsIcons";

type Props = {
  /** 「収入」「固定費」 */
  label: string;
  /** 見出しの左に出すアイコン */
  icon: SettingsIconName;
  /** 合計の説明（例：「毎月の合計」）。省略したら合計を出さない */
  totalLabel?: string;
  /** 見出しの下に出す説明 */
  note?: ReactNode;
  namePlaceholder: string;
  /** 金額の欄の名前（例：「時給」）。省略したら「金額」 */
  amountLabel?: string;
  /** 一覧で金額の前に付ける言葉（例：「時給」） */
  amountPrefix?: string;
  /** 金額の下限（円） */
  amountMin?: number;
  items: MoneyItem[];
  onAdd: (name: string, amount: number) => Promise<void>;
  onUpdate: (id: number, name: string, amount: number) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
};

// 収入・固定費・こだわり・バイト先の一覧と、追加・変更・削除
export default function MoneyListCard({
  label,
  icon,
  totalLabel,
  note,
  namePlaceholder,
  amountLabel = "金額",
  amountPrefix,
  amountMin = 0,
  items,
  onAdd,
  onUpdate,
  onDelete,
}: Props) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  /** 「＋追加」を押して入力欄を出しているか */
  const [adding, setAdding] = useState(false);

  /** 追加の入力欄を閉じて、中身を空にする */
  function closeAdd() {
    setAdding(false);
    setName("");
    setAmount("");
  }

  const total = items.reduce((sum, item) => sum + item.amount, 0);

  /** 保存の処理を行い、結果のメッセージを出す */
  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ type: "success", text: done });
    } catch (e) {
      setMessage({ type: "error", text: (e as Error).message });
      throw e;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const n = parseName(name, `${label}の名前`);
    if (!n.ok) return setMessage({ type: "warning", text: n.warning });
    const a = parseYen(amount, `${label}の${amountLabel}`, amountMin);
    if (!a.ok) return setMessage({ type: "warning", text: a.warning });
    try {
      await run(() => onAdd(n.value, a.value), "保存しました");
      closeAdd();
    } catch {
      // メッセージは run で出している
    }
  }

  return (
    <section className={cardClass}>
      <div className="flex items-center justify-between gap-2">
        <CardTitle icon={icon}>{label}</CardTitle>
        {totalLabel && (
          <p className="text-xs text-zinc-500">
            {totalLabel} <span className="text-base font-bold text-zinc-900">{yen(total)}円</span>
          </p>
        )}
      </div>
      {note}

      {items.length === 0 ? (
        <p className="text-sm text-zinc-400">まだありません</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {items.map((item) => (
            <MoneyItemRow
              key={item.id}
              item={item}
              label={label}
              namePlaceholder={namePlaceholder}
              amountLabel={amountLabel}
              amountPrefix={amountPrefix}
              amountMin={amountMin}
              busy={busy}
              onMessage={setMessage}
              onUpdate={(id, n, a) => run(() => onUpdate(id, n, a), "保存しました")}
              onDelete={(id) => run(() => onDelete(id), "削除しました").catch(() => {})}
            />
          ))}
        </ul>
      )}

      {adding ? (
        <div className="border-t border-zinc-100 pt-3">
          <MoneyInputs
            label={`追加する${label}`}
            amountLabel={amountLabel}
            name={name}
            amount={amount}
            namePlaceholder={namePlaceholder}
            onNameChange={setName}
            onAmountChange={setAmount}
          >
            <button type="button" onClick={closeAdd} disabled={busy} className={`${subButtonClass} shrink-0`}>
              やめる
            </button>
            <button type="button" onClick={add} disabled={busy} className={`${primaryButtonClass} shrink-0`}>
              追加
            </button>
          </MoneyInputs>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setMessage(null);
          }}
          className="w-full rounded-xl border border-dashed border-teal-700/40 py-2.5 text-sm font-bold text-teal-700 hover:bg-teal-50"
        >
          ＋ {label}を追加
        </button>
      )}

      <FormMessage message={message} />
    </section>
  );
}
