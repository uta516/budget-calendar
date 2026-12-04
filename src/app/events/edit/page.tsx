"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { deleteEvent, getEvents, updateEvent, type Event, type EventKind } from "@/lib/supabase";
import { KIND_STYLES } from "@/components/calendar/eventKinds";
import EventFormHeader from "@/components/event/EventFormHeader";
import TitleField from "@/components/event/TitleField";
import KindPicker from "@/components/event/KindPicker";
import DateTimeFields from "@/components/event/DateTimeFields";
import AmountField from "@/components/event/AmountField";
import JobPicker from "@/components/event/JobPicker";
import { useJobs } from "@/components/event/useJobs";
import { addDays, toFormTimes } from "@/components/event/eventTimes";
import { estimateEventAmount } from "@/lib/budget";
import { checkEventForm, toJstIso } from "@/components/event/validateEvent";
import { dateParam } from "@/components/calendar/dates";

/** URL の ?id の値が正の整数ならその数を、違えば null */
function idParam(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// 予定の変更・削除（カレンダーで予定を押すと /events/edit?id=12&date=2026-11-20 で開く）
export default function EditEventPage() {
  const router = useRouter();
  const params = useSearchParams();
  const id = idParam(params.get("id"));
  // 予定を探す月を決めるための日付（予定の始まる日）
  const dateFromUrl = dateParam(params.get("date"));

  /** 読み込んだ予定（違う予定を開いたときに、前の予定の中身を出さないため id も見る） */
  const [event, setEvent] = useState<Event | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<EventKind>("other");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  /** 終わる日が始まる日の何日後か（夜をまたぐシフト・終日の予定で 1 以上） */
  const [endDayOffset, setEndDayOffset] = useState(0);
  const [amountText, setAmountText] = useState("");
  const [autoKind, setAutoKind] = useState<EventKind | null>(null);
  const [jobId, setJobId] = useState<number | null>(null);

  const [warning, setWarning] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);

  const { jobs, error: jobsError } = useJobs();

  // 予定を読み込んで、入力欄に入れる。
  // この画面は隠れて残るので、画面が見えるたびに読み直す（前の入力や「保存中…」を残さない）
  useEffect(() => {
    if (id === null || dateFromUrl === null) return;
    let ignore = false;
    getEvents(dateFromUrl.slice(0, 7))
      .then((list) => {
        if (ignore) return;
        const found = list.find((e) => e.id === id);
        if (!found) {
          setEvent(null);
          setLoadError("予定が見つかりませんでした（もう削除されたかもしれません）");
          return;
        }
        const times = toFormTimes(found.starts_at, found.ends_at);
        setEvent(found);
        setLoadError(null);
        setTitle(found.title);
        setKind(found.kind as EventKind);
        setDate(times.date);
        setStartTime(times.startTime);
        setEndTime(times.endTime);
        setEndDayOffset(times.endDayOffset);
        setAmountText(String(found.estimated_amount));
        setAutoKind(null);
        setJobId(found.job_id);
        setWarning(null);
        setSaveError(null);
        setBusy(null);
      })
      .catch((e: Error) => {
        if (!ignore) setLoadError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [id, dateFromUrl]);

  const backHref = dateFromUrl ? `/calendar?date=${dateFromUrl}` : "/calendar";

  function selectKind(next: EventKind) {
    setKind(next);
    setAmountText(String(estimateEventAmount(next)));
    setAutoKind(next);
    setWarning(null);
    // バイトにしたときは、バイト先が空なら最初に登録したバイト先を入れておく
    if (next === "work" && jobId === null && jobs && jobs.length > 0) setJobId(jobs[0].id);
  }

  async function save() {
    if (busy || !event) return;
    const problem = checkEventForm({ title, date, startTime, endTime, amountText, endDayOffset });
    if (problem) {
      setWarning(problem);
      return;
    }
    setBusy("save");
    setSaveError(null);
    try {
      await updateEvent(event.id, {
        title: title.trim(),
        kind,
        startsAt: toJstIso(date, startTime),
        // 次の日以降に終わる予定は、日付を変えても同じ日数だけ後に終わる
        endsAt: endTime ? toJstIso(addDays(date, endDayOffset), endTime) : null,
        estimatedAmount: Number(amountText.trim()),
        // バイト以外にすると、バイト先はデータの関数が自動で外す
        ...(kind === "work" ? { jobId } : {}),
      });
      router.push(`/calendar?date=${date}`); // 戻ったときに、その日を選んだ状態にする
    } catch (e) {
      setSaveError((e as Error).message);
      setBusy(null);
    }
  }

  async function remove() {
    if (busy || !event) return;
    const question = event.google_event_id
      ? "Googleカレンダーからも消えます。削除しますか？"
      : `「${event.title}」を削除しますか？`;
    if (!window.confirm(question)) return;
    setBusy("delete");
    setSaveError(null);
    try {
      await deleteEvent(event.id);
      router.push(backHref);
    } catch (e) {
      setSaveError((e as Error).message);
      setBusy(null);
    }
  }

  const badUrl = id === null || dateFromUrl === null;
  const ready = !badUrl && !loadError && event?.id === id;

  return (
    <div className="flex flex-1 flex-col bg-zinc-100">
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 pb-8 pt-5">
        <EventFormHeader title="予定を変更" backHref={backHref} />

        {badUrl || loadError ? (
          <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
            {badUrl ? "予定が見つかりませんでした。カレンダーから開き直してください" : loadError}
          </p>
        ) : !ready || !event ? (
          <p className="text-center text-sm text-zinc-500">読み込み中…</p>
        ) : (
          <>
            {event.google_event_id && (
              <p className="rounded-2xl bg-white p-3 text-xs text-zinc-600 shadow-sm">
                Googleカレンダーの予定です。タイトルと日時を変えると、Googleカレンダーも同じように変わります
              </p>
            )}

            <TitleField
              value={title}
              onChange={(t) => {
                setTitle(t);
                setWarning(null);
              }}
            />

            <KindPicker selected={kind} onSelect={selectKind} />

            {kind === "work" && (
              <JobPicker jobs={jobs} loadError={jobsError} selected={jobId} onSelect={setJobId} />
            )}

            <DateTimeFields
              date={date}
              startTime={startTime}
              endTime={endTime}
              endNote={
                endDayOffset > 0 && endTime
                  ? `終わりは${endDayOffset}日後の${endTime}です（日付を変えると、終わりも同じだけずれます）`
                  : undefined
              }
              onDateChange={(d) => {
                setDate(d);
                setWarning(null);
              }}
              onStartChange={(t) => {
                setStartTime(t);
                setWarning(null);
              }}
              onEndChange={(t) => {
                setEndTime(t);
                setWarning(null);
              }}
            />

            <AmountField
              value={amountText}
              autoFrom={autoKind ? KIND_STYLES[autoKind].label : null}
              onChange={(text) => {
                setAmountText(text);
                setAutoKind(null);
                setWarning(null);
              }}
            />

            {warning && (
              <p className="rounded-2xl bg-orange-50 p-3 text-sm font-bold text-orange-700" role="alert">
                {warning}
              </p>
            )}
            {saveError && (
              <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
                {saveError}
              </p>
            )}

            <button
              type="button"
              onClick={save}
              disabled={busy !== null}
              className="h-14 w-full rounded-2xl bg-teal-700 text-lg font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
            >
              {busy === "save" ? "保存中…" : "変更を保存"}
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={busy !== null}
              className="h-12 w-full rounded-2xl border border-red-200 bg-white text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              {busy === "delete" ? "削除中…" : "この予定を削除"}
            </button>
          </>
        )}
      </main>
    </div>
  );
}
