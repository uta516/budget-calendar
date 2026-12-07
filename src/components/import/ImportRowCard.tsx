import type { Job } from "@/lib/supabase";
import { EVENT_KINDS, type EventKind } from "@/lib/supabase/eventInput";
import { KIND_STYLES } from "@/components/calendar/eventKinds";
import { checkImportRow, isTimeless, type ImportRow } from "./importRows";

type Props = {
  row: ImportRow;
  jobs: Job[] | null;
  disabled: boolean;
  onChange: (row: ImportRow) => void;
};

const inputClass = "rounded-xl border border-zinc-200 px-2 py-1.5 text-sm disabled:bg-zinc-50";

// スクショから読み取った予定の1件（#61。データ担当が最小限で作った。画面担当があとで自由に作り直してよい）
export default function ImportRowCard({ row, jobs, disabled, onChange }: Props) {
  const problem = row.include ? checkImportRow(row) : null;
  const set = (patch: Partial<ImportRow>) => onChange({ ...row, ...patch });
  const timeless = isTimeless(row);

  return (
    <li className={`space-y-2 rounded-2xl bg-white p-3 shadow-sm ${row.include ? "" : "opacity-50"}`}>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={row.include}
          disabled={disabled}
          onChange={(e) => set({ include: e.target.checked })}
          className="h-5 w-5 accent-teal-700"
        />
        <input
          type="text"
          value={row.title}
          disabled={disabled}
          maxLength={100}
          onChange={(e) => set({ title: e.target.value })}
          aria-label="タイトル"
          className={`${inputClass} min-w-0 flex-1 font-bold`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="date"
          value={row.date}
          disabled={disabled}
          onChange={(e) => {
            const date = e.target.value;
            // 最後の日が始まりの日より前にならないように、いっしょに動かす
            set({ date, ...(row.endDate < date ? { endDate: date } : {}) });
          }}
          aria-label="日付"
          className={inputClass}
        />
        <input
          type="time"
          value={row.startTime}
          disabled={disabled}
          onChange={(e) => set({ startTime: e.target.value })}
          aria-label="開始の時刻"
          className={inputClass}
        />
        <span className="text-zinc-400">〜</span>
        <input
          type="time"
          value={row.endTime}
          disabled={disabled}
          onChange={(e) => set({ endTime: e.target.value })}
          aria-label="終了の時刻"
          className={inputClass}
        />
      </div>
      {timeless && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-600">
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-bold">時刻なし（終日の予定として保存）</span>
          <label className="flex items-center gap-1">
            最後の日
            <input
              type="date"
              value={row.endDate}
              min={row.date}
              disabled={disabled}
              onChange={(e) => set({ endDate: e.target.value })}
              aria-label="最後の日"
              className={inputClass}
            />
          </label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={row.kind}
          disabled={disabled}
          onChange={(e) => {
            const kind = e.target.value as EventKind;
            // バイトにしたら、金額は0円・バイト先が空なら最初に登録したバイト先（予定の追加画面と同じ）
            set({
              kind,
              ...(kind === "work" ? { amountText: "0", jobId: row.jobId ?? jobs?.[0]?.id ?? null } : {}),
            });
          }}
          aria-label="種類"
          className={inputClass}
        >
          {EVENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_STYLES[k].label}
            </option>
          ))}
        </select>
        {row.kind === "work" ? (
          <select
            value={row.jobId ?? ""}
            disabled={disabled}
            onChange={(e) => set({ jobId: e.target.value ? Number(e.target.value) : null })}
            aria-label="バイト先"
            className={inputClass}
          >
            <option value="">バイト先なし</option>
            {(jobs ?? []).map((job) => (
              <option key={job.id} value={job.id}>
                {job.name}
              </option>
            ))}
          </select>
        ) : (
          <label className="flex items-center gap-1 text-sm">
            <input
              type="text"
              inputMode="numeric"
              value={row.amountText}
              disabled={disabled}
              onChange={(e) => set({ amountText: e.target.value })}
              aria-label="予想金額"
              className={`${inputClass} w-24 text-right`}
            />
            円
          </label>
        )}
      </div>
      {problem && <p className="text-xs font-bold text-orange-700">{problem}</p>}
    </li>
  );
}
