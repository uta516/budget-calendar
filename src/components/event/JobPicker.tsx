import Link from "next/link";
import type { Job } from "@/lib/supabase";

type Props = {
  /** 読み込み中は null */
  jobs: Job[] | null;
  /** 読み込めなかったときのメッセージ */
  loadError: string | null;
  selected: number | null;
  onSelect: (jobId: number | null) => void;
};

// バイト先を選ぶ欄（種類がバイトのときだけ出す）
export default function JobPicker({ jobs, loadError, selected, onSelect }: Props) {
  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold">バイト先</h2>
      {loadError ? (
        <p className="mt-2 rounded-xl bg-red-50 p-2.5 text-sm text-red-700" role="alert">
          {loadError}
        </p>
      ) : jobs === null ? (
        <p className="mt-2 text-sm text-zinc-500">読み込み中…</p>
      ) : jobs.length === 0 ? (
        <div className="mt-2 rounded-xl bg-orange-50 p-3 text-sm text-orange-800">
          <p>
            バイト先がまだありません。設定でバイト先と時給を登録すると、このシフトのバイト代が計算されます。
          </p>
          <Link href="/settings" className="mt-1.5 inline-block font-bold text-teal-700">
            設定でバイト先を登録する ›
          </Link>
        </div>
      ) : (
        <>
          <select
            value={selected ?? ""}
            onChange={(e) => onSelect(e.target.value === "" ? null : Number(e.target.value))}
            aria-label="バイト先"
            className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base"
          >
            <option value="">選ばない</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}（時給 {j.hourly_wage.toLocaleString("ja-JP")}円）
              </option>
            ))}
          </select>
          {selected === null && (
            <p className="mt-1.5 text-xs text-orange-700">バイト先を選ばないと、このシフトはバイト代の計算に入りません</p>
          )}
        </>
      )}
    </section>
  );
}
