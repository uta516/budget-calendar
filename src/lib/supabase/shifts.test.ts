import { describe, expect, it } from "vitest";
import { buildShiftIncome, normalizeTimestamp } from "./shifts";

const jobs = [
  { id: 1, name: "カフェ", hourly_wage: 1100 },
  { id: 2, name: "塾", hourly_wage: 1500 },
];

let nextId = 1;
function shift(
  startsAt: string,
  endsAt: string | null,
  jobId: number | null = 1,
  over: { kind?: string; title?: string } = {},
) {
  const id = nextId++;
  return {
    id,
    title: over.title ?? `シフト${id}`,
    kind: over.kind ?? "work",
    starts_at: startsAt,
    ends_at: endsAt,
    job_id: jobId,
  };
}

describe("normalizeTimestamp（日時をミリ秒までにそろえる）", () => {
  it("マイクロ秒の付いた DB の日時を、ミリ秒までの UTC にする", () => {
    expect(normalizeTimestamp("2026-12-05T01:00:00.123456+00:00")).toBe("2026-12-05T01:00:00.123Z");
    expect(normalizeTimestamp("2026-12-05T10:00:00+09:00")).toBe("2026-12-05T01:00:00.000Z");
  });

  it("読めない文字列は、そのまま返す", () => {
    expect(normalizeTimestamp("abc")).toBe("abc");
  });
});

describe("buildShiftIncome（給料の見込み）", () => {
  it("DB の形の日時（マイクロ秒入り）でも計算できる", () => {
    // 日本時間 10:00〜15:00（5時間 × 1,100円）
    const income = buildShiftIncome(
      "2026-12",
      [shift("2026-12-05T01:00:00.000001+00:00", "2026-12-05T06:00:00.000001+00:00")],
      jobs,
    );
    expect(income.totalAmount).toBe(5500);
    expect(income.excluded).toEqual([]);
    expect(income.error).toBeNull();
  });

  it("DB の形の日時（+00:00、小数なし）でも計算できる", () => {
    const income = buildShiftIncome(
      "2026-12",
      [shift("2026-12-05T09:00:00+00:00", "2026-12-05T12:00:00+00:00", 2)],
      jobs,
    );
    // 日本時間 18:00〜21:00（3時間 × 1,500円）
    expect(income.totalAmount).toBe(4500);
    expect(income.jobs).toMatchObject([{ jobId: 2, jobName: "塾", shiftCount: 1, amount: 4500 }]);
  });

  it("月をまたぐ勤務は、その月に入る分だけ数える（深夜は 1.25 倍）", () => {
    // 日本時間 11/30 22:00 〜 12/1 02:00：12月の分は 0:00〜2:00 の2時間（すべて深夜）
    const income = buildShiftIncome(
      "2026-12",
      [shift("2026-11-30T13:00:00+00:00", "2026-11-30T17:00:00+00:00")],
      jobs,
    );
    expect(income.totalAmount).toBe(Math.floor(2 * 1100 * 1.25));
  });

  it("外れた予定は、タイトル・始まる日（日本時間）・理由を付けて返す", () => {
    const noEnd = shift("2026-12-10T00:30:00+00:00", null, 1, { title: "カフェ" });
    const noJob = shift("2026-12-11T09:00:00+00:00", "2026-12-11T12:00:00+00:00", null, { title: "単発" });
    const goneJob = shift("2026-12-12T09:00:00+00:00", "2026-12-12T12:00:00+00:00", 99, { title: "前のバイト" });
    const income = buildShiftIncome("2026-12", [noEnd, noJob, goneJob], jobs);
    expect(income.totalAmount).toBe(0);
    expect(income.excluded).toEqual([
      { eventId: noEnd.id, title: "カフェ", date: "2026-12-10", reason: "終了日時なし" },
      { eventId: noJob.id, title: "単発", date: "2026-12-11", reason: "バイト先未設定" },
      { eventId: goneJob.id, title: "前のバイト", date: "2026-12-12", reason: "バイト先が存在しない" },
    ]);
  });

  it("バイト以外の予定は数えない・外れた一覧にも出さない", () => {
    const income = buildShiftIncome(
      "2026-12",
      [shift("2026-12-05T01:00:00+00:00", null, null, { kind: "drink" })],
      jobs,
    );
    expect(income.totalAmount).toBe(0);
    expect(income.excluded).toEqual([]);
  });

  it("hasJobs：バイト先が1つ以上あるか", () => {
    expect(buildShiftIncome("2026-12", [], jobs).hasJobs).toBe(true);
    expect(buildShiftIncome("2026-12", [], []).hasJobs).toBe(false);
  });

  it("計算でエラーが出ても止めず、0円と理由を返す", () => {
    // 時給が数でない（ふつうは DB の制約で起きない）→ estimateMonthlyShiftIncome が RangeError を投げる
    const income = buildShiftIncome(
      "2026-12",
      [shift("2026-12-05T01:00:00+00:00", "2026-12-05T06:00:00+00:00")],
      [{ id: 1, name: "カフェ", hourly_wage: Number.NaN }],
    );
    expect(income.totalAmount).toBe(0);
    expect(income.shifts).toEqual([]);
    expect(income.hasJobs).toBe(true);
    expect(income.error).toMatch(/^給料の見込みを計算できませんでした/);
  });
});
