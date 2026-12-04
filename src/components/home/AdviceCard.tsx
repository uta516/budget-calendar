import Link from "next/link";
import type { AdviceResult } from "@/lib/ai/advice";
import CharacterIcon from "./CharacterIcon";

type Props = {
  /** まだ読み込み中なら null */
  result: AdviceResult | null;
};

/** 無料版か（応援の言葉を話す）。プランを読めなかったときも AI を呼んでいないので応援の言葉 */
function isFreeResult(result: AdviceResult): boolean {
  return result.plan === "free" || result.source === "cheer";
}

// AI キャラクター（ブタの貯金箱）が、アドバイスを話す形で出す（#59）。
// 有料版は AI のアドバイス、無料版は決まった応援の言葉（AI は呼んでいない）
export default function AdviceCard({ result }: Props) {
  const loading = result === null;
  const free = result !== null && isFreeResult(result);

  let label = "先読みアドバイス";
  if (loading) label = "考え中";
  else if (free) label = "応援メッセージ";

  return (
    <section className="rounded-3xl border border-amber-200 bg-amber-50 p-4 text-zinc-800 shadow-sm" aria-live="polite">
      <div className="flex items-end gap-3">
        <CharacterIcon thinking={loading} />

        {/* 吹き出し（左に、キャラクターに向かうしっぽ） */}
        <div className="relative min-w-0 flex-1 rounded-2xl bg-white p-3 shadow-sm">
          <span
            className="absolute -left-1.5 bottom-4 h-3 w-3 rotate-45 bg-white"
            aria-hidden
          />
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold text-amber-800">{label}</h2>
            {result?.source === "ai" && (
              <span className="ml-auto rounded-full bg-amber-200/70 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                AI
              </span>
            )}
          </div>

          {loading ? (
            <p className="mt-1 animate-pulse text-sm text-zinc-500">アドバイスを考えています…</p>
          ) : result.advice ? (
            <p className="mt-1 text-sm leading-relaxed">{result.advice}</p>
          ) : (
            <p className="mt-1 text-sm text-zinc-500">
              {result.needsRelogin
                ? "アドバイスを出せませんでした。ログインし直してください。"
                : "今はアドバイスを出せません。あとでもう一度開いてください。"}
            </p>
          )}
        </div>
      </div>

      {/* 無料版には、有料版との違いを一言で出す */}
      {free && (
        <Link href="/settings" className="mt-3 block text-xs font-bold text-amber-800">
          有料版にすると、予定をふまえた AI のアドバイスになります ›
        </Link>
      )}
    </section>
  );
}
