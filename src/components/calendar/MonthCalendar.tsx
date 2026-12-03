"use client";

import { useEffect, useRef } from "react";
import FullCalendar, { type CalendarRef } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import jaLocale from "@fullcalendar/react/locales/ja";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import type { Event } from "@/lib/supabase";
import { kindStyle } from "./eventKinds";
import { jstDate } from "./dates";

type Props = {
  events: Event[];
  /** 選んでいる日 "2026-11-28" */
  selectedDate: string;
  /** 表示する月を合わせる日 "2026-12-05"（予定を追加して戻ったときなど）。null なら今までどおり */
  focusDate?: string | null;
  onDateClick: (date: string) => void;
  /** 表示している月が変わったとき "2026-11" */
  onMonthChange: (month: string) => void;
};

/** 選んでいる日のマスの色 */
const SELECTED_DAY_BACKGROUND = "#ccfbf1"; // teal-100
const SELECTED_DAY_BORDER = "#0f766e"; // teal-700

/**
 * 選んでいる日のマスに色を付ける CSS。
 * FullCalendar v7 の日付のマスは、渡すものが変わらないと描き直されないので、dayCellClass では色が移らない。
 * マスに付いている data-date（"2026-11-28"）を CSS で選べば、描き直しに関係なく、選んだ日が変わるとすぐ移る。
 * 色もここに書く（globals.css の変数にすると、CSS が読み直されていないときに色が空になって、何も付かなかったため）
 */
function selectedDayCss(date: string): string {
  // 日付の形のときだけ CSS に入れる（それ以外の文字を CSS に入れないため）
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  return `.budget-calendar [role="cell"][data-date="${date}"] {
  background-color: ${SELECTED_DAY_BACKGROUND};
  box-shadow: inset 0 0 0 2px ${SELECTED_DAY_BORDER};
}`;
}

// 月表示のカレンダー。予定は種類ごとの色の点で出す。選んでいる日のマスに色を付ける
export default function MonthCalendar({
  events,
  selectedDate,
  focusDate,
  onDateClick,
  onMonthChange,
}: Props) {
  const calendarRef = useRef<CalendarRef>(null);
  // 画面が見えるたびに、その日の月を表示する（月が変わると datesSet から onMonthChange が呼ばれる）
  useEffect(() => {
    if (focusDate) calendarRef.current?.getApi().gotoDate(focusDate);
  }, [focusDate]);

  const calendarEvents = [
    ...events.map((e) => ({
      id: String(e.id),
      title: e.title,
      start: jstDate(e.starts_at),
      allDay: true,
      color: kindStyle(e.kind).color,
    })),
  ];

  return (
    <div className="budget-calendar rounded-3xl bg-white p-3 text-sm shadow-sm">
      <style>{selectedDayCss(selectedDate)}</style>
      <FullCalendar
        plugins={[dayGridPlugin, interactionPlugin, classicThemePlugin]}
        locale={jaLocale}
        ref={calendarRef}
        initialView="dayGridMonth"
        initialDate={focusDate ?? undefined}
        headerToolbar={{ left: "prev", center: "title", right: "next" }}
        height="auto"
        fixedWeekCount={false}
        showNonCurrentDates={false}
        dayMaxEvents={3}
        events={calendarEvents}
        eventContent={(info) => (
          <span
            className="mx-auto block h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: info.color }}
            title={info.event.title}
          />
        )}
        dateClick={(info) => onDateClick(info.dateStr)}
        eventClick={(info) => {
          if (info.event.startStr) onDateClick(info.event.startStr.slice(0, 10));
        }}
        datesSet={(info) => {
          const start = info.view.currentStart;
          onMonthChange(`${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`);
        }}
      />
    </div>
  );
}
