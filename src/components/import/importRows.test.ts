import { describe, expect, it } from "vitest";
import { checkImportRow, isTimeless, toImportRows, toNewEvent } from "./importRows";

const candidate = {
  title: "カフェ",
  startsAt: "2026-12-10T10:00:00+09:00",
  endsAt: "2026-12-10T15:00:00+09:00",
  allDay: false,
  kind: "work" as const,
  estimatedAmount: 0,
  jobId: 1,
  source: "job" as const,
};

describe("toImportRows・toNewEvent（候補 ⇔ 画面の行 ⇔ addEvent の形）", () => {
  it("候補を行にして、そのまま addEvent の形に戻せる", () => {
    const [row] = toImportRows([candidate]);
    expect(row).toEqual({
      key: 0,
      include: true,
      title: "カフェ",
      date: "2026-12-10",
      startTime: "10:00",
      endTime: "15:00",
      endDate: "2026-12-10",
      kind: "work",
      amountText: "0",
      jobId: 1,
    });
    expect(toNewEvent(row, true)).toEqual({
      title: "カフェ",
      kind: "work",
      startsAt: "2026-12-10T10:00:00+09:00",
      endsAt: "2026-12-10T15:00:00+09:00",
      estimatedAmount: 0,
      addToGoogle: true,
      jobId: 1,
    });
  });

  it("終了が開始と同じか前なら次の日に終わる。終了なしは null", () => {
    const [row] = toImportRows([{ ...candidate, startsAt: "2026-12-10T22:00:00+09:00", endsAt: "2026-12-11T05:00:00+09:00" }]);
    expect(row.endTime).toBe("05:00");
    expect(checkImportRow(row)).toBeNull();
    expect(toNewEvent(row, false).endsAt).toBe("2026-12-11T05:00:00+09:00");
    expect(toNewEvent({ ...row, endTime: "" }, false).endsAt).toBeNull();
  });

  it("バイト以外はバイト先を付けない", () => {
    const [row] = toImportRows([{ ...candidate, kind: "drink", estimatedAmount: 4000, jobId: null }]);
    expect(toNewEvent({ ...row, jobId: 1 }, true)).not.toHaveProperty("jobId");
  });

  it("タイトルが空・金額が数字でない行は保存できない", () => {
    const [row] = toImportRows([candidate]);
    expect(checkImportRow({ ...row, title: " " })).toBe("タイトルを入れてください");
    expect(checkImportRow({ ...row, amountText: "abc" })).toContain("数字だけ");
  });
});

describe("時刻なしの行（月の表示など）", () => {
  const allDay = {
    ...candidate,
    title: "ゼミ合宿",
    kind: "fun" as const,
    estimatedAmount: 5000,
    jobId: null,
    source: "keyword" as const,
    startsAt: "2026-12-20T00:00:00+09:00",
    endsAt: "2026-12-23T00:00:00+09:00",
    allDay: true,
  };

  it("時刻は空、最後の日は終了の前の日。保存は 0:00 〜 最後の日の次の日の 0:00（終日の予定）", () => {
    const [row] = toImportRows([allDay]);
    expect(row).toMatchObject({ date: "2026-12-20", startTime: "", endTime: "", endDate: "2026-12-22" });
    expect(isTimeless(row)).toBe(true);
    expect(checkImportRow(row)).toBeNull();
    expect(toNewEvent(row, true)).toMatchObject({
      startsAt: "2026-12-20T00:00:00+09:00",
      endsAt: "2026-12-23T00:00:00+09:00",
    });
  });

  it("1日だけの予定は、その日の 0:00 〜 次の日の 0:00", () => {
    const [row] = toImportRows([{ ...allDay, endsAt: "2026-12-21T00:00:00+09:00" }]);
    expect(row.endDate).toBe("2026-12-20");
    expect(toNewEvent(row, false).endsAt).toBe("2026-12-21T00:00:00+09:00");
  });

  it("時刻を入れたら、時刻つきの予定として保存する（最後の日は使わない）", () => {
    const [row] = toImportRows([allDay]);
    const timed = { ...row, startTime: "10:00", endTime: "12:00" };
    expect(isTimeless(timed)).toBe(false);
    expect(toNewEvent(timed, false)).toMatchObject({
      startsAt: "2026-12-20T10:00:00+09:00",
      endsAt: "2026-12-20T12:00:00+09:00",
    });
  });

  it("バイトで時刻が無ければ「時刻を入れてください」。時刻を入れれば保存できる", () => {
    const [row] = toImportRows([{ ...allDay, kind: "work", estimatedAmount: 0, jobId: 1 }]);
    expect(checkImportRow(row)).toContain("時刻を入れてください");
    expect(checkImportRow({ ...row, startTime: "10:00", endTime: "15:00" })).toBeNull();
  });

  it("終了だけ入れたら開始を求める。最後の日が始まりより前なら止める", () => {
    const [row] = toImportRows([allDay]);
    expect(checkImportRow({ ...row, endTime: "12:00" })).toBe("開始の時刻を入れてください");
    expect(checkImportRow({ ...row, endDate: "2026-12-19" })).toContain("最後の日");
    expect(checkImportRow({ ...row, title: " " })).toBe("タイトルを入れてください");
  });
});
