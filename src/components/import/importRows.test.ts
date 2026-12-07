import { describe, expect, it } from "vitest";
import { checkImportRow, toImportRows, toNewEvent } from "./importRows";

const candidate = {
  title: "カフェ",
  startsAt: "2026-12-10T10:00:00+09:00",
  endsAt: "2026-12-10T15:00:00+09:00",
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
