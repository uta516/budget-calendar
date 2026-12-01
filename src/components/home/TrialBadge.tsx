"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { endTrial, getTrialStatus } from "@/lib/supabase";

// お試し中（匿名ログイン）のときだけ出す「お試し中」の印と「やめる」ボタン（#60）
export default function TrialBadge() {
  const router = useRouter();
  const [trial, setTrial] = useState(false);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    let ignore = false;
    getTrialStatus()
      .then((t) => {
        if (!ignore) setTrial(t);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  if (!trial) return null;

  async function quit() {
    setEnding(true);
    try {
      await endTrial();
      router.replace("/login");
      router.refresh();
    } catch {
      setEnding(false);
    }
  }

  return (
    <div className="mt-1 flex items-center gap-2">
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">お試し中</span>
      <button
        type="button"
        onClick={quit}
        disabled={ending}
        className="text-xs font-bold text-teal-700 underline-offset-2 hover:underline disabled:opacity-50"
      >
        {ending ? "終了中…" : "やめる"}
      </button>
    </div>
  );
}
