"use client";

import { useEffect, useState } from "react";
import { getPlan } from "@/lib/supabase";
import { estimateEventWithAi, type EventEstimateResult } from "@/lib/ai/estimate";
import { KIND_STYLES } from "@/components/calendar/eventKinds";

type Props = {
  /** 予定のタイトル（空なら押せない） */
  title: string;
  /** 予想が出たら呼ぶ（種類と金額を入れる） */
  onResult: (result: EventEstimateResult) => void;
};

// 「AIで予想」ボタン（#57）。有料版（お試しの人も）だけに出す。押したときだけ AI を呼ぶ（回数を守るため）
export default function AiEstimateButton({ title, onResult }: Props) {
  const [paid, setPaid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    getPlan()
      .then((plan) => {
        if (!ignore) setPaid(plan === "paid");
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  if (!paid) return null;

  async function estimate() {
    setLoading(true);
    setMessage(null);
    const result = await estimateEventWithAi(title.trim()); // Error は投げない
    onResult(result);
    const label = KIND_STYLES[result.kind].label;
    const yen = `${result.estimatedAmount.toLocaleString("ja-JP")}円`;
    setMessage(
      result.source === "memory"
        ? `前に使った金額です：「${label}」・${yen}。手で直せます`
        : result.source === "ai"
          ? `AI が「${label}」・${yen}と予想しました。手で直せます`
          : `AI で予想できなかったので、タイトルの言葉で「${label}」・${yen}を入れました`,
    );
    setLoading(false);
  }

  return (
    <div className="-mt-2 space-y-1.5">
      <button
        type="button"
        onClick={estimate}
        disabled={loading || title.trim() === ""}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-teal-200 bg-white text-sm font-bold text-teal-700 shadow-sm hover:bg-teal-50 disabled:opacity-50"
      >
        <span aria-hidden>✨</span>
        {loading ? "予想中…" : "AIで種類と金額を予想"}
      </button>
      {message && <p className="px-1 text-xs text-zinc-500">{message}</p>}
    </div>
  );
}
