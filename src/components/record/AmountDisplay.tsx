import { yen } from "./format";
import { leftAfter, type LeftPreview } from "./leftPreview";

type Props = {
  amount: number;
  previews: LeftPreview[];
};

// 入力中の金額と、記録したあとの残り（画面の下のまとまりに入るので、高さを小さめにする。#109）
export default function AmountDisplay({ amount, previews }: Props) {
  return (
    <section className="rounded-2xl bg-white px-4 py-2.5 shadow-sm">
      <p className="text-right" aria-live="polite">
        <span className={`text-4xl font-bold tracking-tight ${amount === 0 ? "text-zinc-300" : ""}`}>
          {yen(amount)}
        </span>
        <span className="ml-1 text-sm">円</span>
      </p>

      {previews.length > 0 && (
        <dl className="mt-1.5 space-y-0.5 border-t border-zinc-100 pt-1.5 text-xs">
          {previews.map((p) => {
            const after = leftAfter(p, amount);
            return (
              <div key={p.label} className="flex justify-between gap-2">
                <dt className="text-zinc-500">{p.label}</dt>
                <dd className="text-zinc-500">
                  {yen(p.before)}円 →{" "}
                  <span className={`font-bold ${after < 0 ? "text-orange-600" : "text-zinc-900"}`}>
                    {yen(after)}円
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}
