"use client";

import { useState } from "react";
import type { Category, Expense } from "@/lib/supabase";
import type { EstimatedEvent } from "@/lib/summary";
import { kindStyle } from "@/components/calendar/eventKinds";
import { shortDate, yen } from "@/components/record/format";
import LinkExpenseList from "./LinkExpenseList";

type Props = {
  event: EstimatedEvent;
  /** 予定の種類から自動で決めたカテゴリ（無ければ null＝カテゴリなし） */
  autoCategoryId: number | null;
  categories: Category[];
  /** 結びつけられる支出（まだどの予定にも結びついていないもの。予定の日に近い順） */
  expenses: Expense[];
  categoryName: (categoryId: number | null) => string;
  /** 記録した金額。まだ記録していなければ null */
  recordedAmount: number | null;
  busy: boolean;
  /** その場で記録する（失敗したら Error を投げる） */
  onRecord: (amount: number, categoryId: number | null) => Promise<void>;
  onLink: (expense: Expense) => void;
};

/** 金額の桁数の上限（999万9999円まで） */
const MAX_DIGITS = 7;

/** 予想との差を「予想より +500円」「予想どおり」の形にする */
function diffText(amount: number, estimated: number): string {
  const diff = amount - estimated;
  if (diff === 0) return "予想どおり";
  return `予想より ${diff > 0 ? "+" : "−"}${yen(Math.abs(diff))}円`;
}

// 記録し忘れた予定1つ分。カードの中で金額を入れて記録まで終わる（#95）。
// 「記録済みから選ぶ」で、もう記録した支出を結びつけることもできる
export default function MissedEventCard({
  event,
  autoCategoryId,
  categories,
  expenses,
  categoryName,
  recordedAmount,
  busy,
  onRecord,
  onLink,
}: Props) {
  const style = kindStyle(event.kind);
  const [digits, setDigits] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(autoCategoryId);
  const [changingCategory, setChangingCategory] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 記録したあと：カードを「記録しました」に変える
  if (recordedAmount !== null) {
    return (
      <li className="rounded-3xl bg-teal-50 p-4 text-teal-900 shadow-sm" role="status">
        <p className="text-xs text-teal-700">
          {shortDate(event.date)}・{event.title}
        </p>
        <p className="mt-1 font-bold">
          <span aria-hidden>✓ </span>記録しました {yen(recordedAmount)}円
          <span className="ml-1 text-sm font-normal">（{diffText(recordedAmount, event.amount)}）</span>
        </p>
      </li>
    );
  }

  async function record() {
    if (saving || busy) return;
    if (digits === "") {
      setError("金額を入れてください（使わなかったときは 0）");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onRecord(Number(digits), categoryId);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <li className="rounded-3xl bg-white p-4 text-zinc-800 shadow-sm">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${style.dotClass}`} aria-hidden />
        <span className="shrink-0 text-xs text-zinc-500">
          {shortDate(event.date)}・{style.label}
        </span>
        <span className="ml-auto shrink-0 text-xs text-zinc-500">予想 {yen(event.amount)}円</span>
      </div>
      <p className="mt-1 font-bold">{event.title}</p>

      {/* 金額を入れて、その場で記録する */}
      <div className="mt-3 flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-zinc-200 px-3 focus-within:border-teal-700">
          <input
            type="text"
            inputMode="numeric"
            value={digits}
            onChange={(e) => {
              setDigits(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, MAX_DIGITS));
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && record()}
            placeholder={String(event.amount)}
            aria-label={`${event.title}で使った金額（円）`}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-right text-lg font-bold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-300"
          />
          <span className="shrink-0 text-sm text-zinc-500">円</span>
        </label>
        <button
          type="button"
          onClick={record}
          disabled={saving || busy}
          className="shrink-0 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {saving ? "記録中…" : "記録"}
        </button>
      </div>

      {/* カテゴリは予定の種類から自動で決める。変えたい人だけ変える */}
      <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
        <span className="shrink-0">カテゴリ</span>
        {changingCategory ? (
          <select
            value={categoryId ?? ""}
            onChange={(e) => setCategoryId(e.target.value === "" ? null : Number(e.target.value))}
            aria-label={`${event.title}のカテゴリ`}
            className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-sm text-zinc-900"
          >
            {categoryId === null && <option value="">カテゴリなし</option>}
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <>
            <span className="font-bold text-zinc-800">{categoryName(categoryId)}</span>
            <button
              type="button"
              onClick={() => setChangingCategory(true)}
              className="font-bold text-teal-700"
            >
              変える
            </button>
          </>
        )}
      </div>

      {error && (
        <p className="mt-2 rounded-xl bg-orange-50 p-2 text-xs font-bold text-orange-700" role="alert">
          {error}
        </p>
      )}

      <div className="mt-3 border-t border-zinc-100 pt-2">
        <button
          type="button"
          onClick={() => setLinkOpen((v) => !v)}
          aria-expanded={linkOpen}
          className="text-xs font-bold text-zinc-500 hover:text-zinc-700"
        >
          記録済みの支出から選ぶ {linkOpen ? "▴" : "▾"}
        </button>
        {linkOpen && (
          <div className="mt-2">
            <LinkExpenseList expenses={expenses} categoryName={categoryName} busy={busy} onLink={onLink} />
          </div>
        )}
      </div>
    </li>
  );
}
