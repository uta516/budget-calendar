"use client";

// スクショから予定を読み込む画面（#61）。
// データ担当が最小限で作った画面。画面担当があとで自由に作り直してよい

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { addEvent } from "@/lib/supabase";
import { getScreenshotStatus, readScheduleScreenshot, type ScreenshotStatus } from "@/lib/ai/screenshot";
import EventFormHeader from "@/components/event/EventFormHeader";
import { useJobs } from "@/components/event/useJobs";
import ImportRowCard from "@/components/import/ImportRowCard";
import { checkImportRow, isTimeless, toImportRows, toNewEvent, type ImportRow } from "@/components/import/importRows";

type Skipped = { invalid: number };

export default function ImportEventsPage() {
  const router = useRouter();
  const { jobs } = useJobs();

  const [status, setStatus] = useState<ScreenshotStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [skipped, setSkipped] = useState<Skipped | null>(null);
  const [addToGoogle, setAddToGoogle] = useState(true);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function loadStatus() {
    try {
      setStatus(await getScreenshotStatus());
      setStatusError(null);
    } catch (e) {
      setStatusError((e as Error).message);
    }
  }

  // この画面は、ほかの画面に移っても隠れて残る。見えるたびに使える回数を読み直す
  useEffect(() => {
    let ignore = false;
    getScreenshotStatus()
      .then((s) => !ignore && setStatus(s))
      .catch((e: Error) => !ignore && setStatusError(e.message));
    return () => {
      ignore = true;
    };
  }, []);

  /** 保存したあとに、最初の状態に戻す（次に開いたとき前の候補が残らないように） */
  function reset() {
    setFile(null);
    setRows(null);
    setSkipped(null);
    setReadError(null);
    setSaveError(null);
    setProgress(null);
    setSaving(false);
    setAddToGoogle(true);
  }

  async function read() {
    if (!file || reading) return;
    setReading(true);
    setReadError(null);
    setRows(null);
    setSkipped(null);
    try {
      const result = await readScheduleScreenshot(file);
      setRows(toImportRows(result.candidates));
      setSkipped(result.skipped);
    } catch (e) {
      setReadError((e as Error).message);
    } finally {
      setReading(false);
      await loadStatus();
    }
  }

  const selected = rows?.filter((r) => r.include) ?? [];
  const problems = selected.filter((r) => checkImportRow(r) !== null).length;
  const timelessCount = rows?.filter(isTimeless).length ?? 0;

  async function save() {
    if (saving || selected.length === 0) return;
    if (problems > 0) {
      setSaveError(`直すところが${problems}件あります（オレンジの文を見てください）`);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const failed: ImportRow[] = [];
    let googleMissed = 0;
    for (const [i, row] of selected.entries()) {
      setProgress(`保存中… ${i + 1}/${selected.length}`);
      try {
        const saved = await addEvent(toNewEvent(row, addToGoogle));
        if (addToGoogle && !saved.google.added && saved.google.reason !== "not-requested") googleMissed++;
      } catch {
        failed.push(row);
      }
    }
    setProgress(null);
    if (failed.length > 0) {
      // 保存できたものは外し、できなかったものだけ残す（もう一度押せば、残りだけ保存する）
      const failedKeys = new Set(failed.map((r) => r.key));
      setRows((current) => (current ?? []).filter((r) => !r.include || failedKeys.has(r.key)));
      setSaveError(`${failed.length}件は保存できませんでした。もう一度「保存」を押してください`);
      setSaving(false);
      return;
    }
    const firstDate = [...selected].sort((a, b) => a.date.localeCompare(b.date))[0].date;
    if (googleMissed > 0) {
      // 予定はアプリに保存できている。カレンダーへ移る前に知らせる
      window.alert(`${selected.length}件を保存しました。そのうち${googleMissed}件は Googleカレンダーに追加できませんでした`);
    }
    reset();
    router.push(`/calendar?date=${firstDate}`);
  }

  const allowed = status?.allowed === true;

  return (
    <div className="flex flex-1 flex-col bg-zinc-100">
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 pb-8 pt-5">
        <EventFormHeader title="スクショから読み込む" />

        <section className="space-y-3 rounded-3xl bg-white p-4 shadow-sm">
          <p className="text-sm text-zinc-600">
            シフト表や予定表のスクショから、予定を読み取ります。読み取った予定は、確かめて直してから保存します。
          </p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-zinc-500">
            <li>月の表示でも読めます。時刻も入れたいときは、予定の一覧（リスト）表示のスクショがおすすめです</li>
            <li>「+2」のように隠れている予定は読めません。日を開いた表示や一覧の表示で撮ってください</li>
          </ul>
          {statusError && (
            <p className="rounded-xl bg-red-50 p-2.5 text-sm text-red-700" role="alert">
              {statusError}
            </p>
          )}
          {status && !allowed && (
            <p className="rounded-xl bg-orange-50 p-2.5 text-sm font-bold text-orange-800">{status.message}</p>
          )}
          {status && allowed && (
            <p className="text-xs text-zinc-500">
              {status.period === "trial" ? "お試しでは" : "今月は"}あと{status.remaining}回使えます（読み取りに失敗したときは減りません）
            </p>
          )}
          <input
            type="file"
            accept="image/*"
            disabled={!allowed || reading || saving}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setReadError(null);
            }}
            className="block w-full text-sm"
          />
          <button
            type="button"
            onClick={read}
            disabled={!allowed || !file || reading || saving}
            className="h-12 w-full rounded-2xl bg-teal-700 font-bold text-white disabled:opacity-50"
          >
            {reading ? "読み取り中…（20秒ほどかかることがあります）" : "📷 読み取る"}
          </button>
          {readError && (
            <p className="rounded-xl bg-red-50 p-2.5 text-sm text-red-700" role="alert">
              {readError}
            </p>
          )}
        </section>

        {timelessCount > 0 && (
          <p className="rounded-2xl bg-zinc-50 p-3 text-sm text-zinc-700">
            {timelessCount}件は時刻が無いので、終日の予定として読み取りました。時刻を入れれば、時刻つきの予定になります
          </p>
        )}
        {skipped && skipped.invalid > 0 && (
          <p className="rounded-2xl bg-orange-50 p-3 text-sm text-orange-800">
            {skipped.invalid}件は日付などが読み取れなかったので外しました
          </p>
        )}

        {rows && rows.length === 0 && (
          <p className="rounded-2xl bg-white p-3 text-sm text-zinc-600">
            予定を読み取れませんでした。別のスクショで試すか、予定の追加画面から入れてください
          </p>
        )}

        {rows && rows.length > 0 && (
          <>
            <p className="text-sm font-bold">読み取った予定（{rows.length}件）。保存しないものはチェックを外してください</p>
            <ul className="space-y-2">
              {rows.map((row) => (
                <ImportRowCard
                  key={row.key}
                  row={row}
                  jobs={jobs}
                  disabled={saving}
                  onChange={(next) =>
                    setRows((current) => (current ?? []).map((r) => (r.key === next.key ? next : r)))
                  }
                />
              ))}
            </ul>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={addToGoogle}
                disabled={saving}
                onChange={(e) => setAddToGoogle(e.target.checked)}
                className="h-5 w-5 accent-teal-700"
              />
              Google カレンダーにも追加する
            </label>
            {saveError && (
              <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
                {saveError}
              </p>
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving || selected.length === 0}
              className="h-14 w-full rounded-2xl bg-teal-700 text-lg font-bold text-white shadow-sm disabled:opacity-50"
            >
              {progress ?? `選んだ予定を保存（${selected.length}件）`}
            </button>
          </>
        )}
      </main>
    </div>
  );
}
