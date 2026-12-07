import { describe, expect, it } from "vitest";
import { titlesToEstimate, toCandidates } from "./candidates";
import type { EventEstimate } from "../../../../../lib/ai/estimateResult";

const jobs = [
  { id: 1, name: "カフェ" },
  { id: 2, name: "塾" },
];
const item = (title: string) => ({
  title,
  startsAt: "2026-12-10T10:00:00+09:00",
  endsAt: "2026-12-10T15:00:00+09:00",
  allDay: false,
});

describe("titlesToEstimate・toCandidates（種類・金額・バイト先を付ける）", () => {
  it("バイト先の名前がある予定は予想に回さず、work・0円・そのバイト先", () => {
    const items = [item("カフェ"), item("サークル飲み会")];
    expect(titlesToEstimate(items, jobs)).toEqual(["サークル飲み会"]);
    const estimates = new Map<string, EventEstimate>([
      ["サークル飲み会", { kind: "drink", estimatedAmount: 4000, source: "memory" }],
    ]);
    expect(toCandidates(items, jobs, estimates)).toEqual([
      { ...item("カフェ"), kind: "work", estimatedAmount: 0, jobId: 1, source: "job" },
      { ...item("サークル飲み会"), kind: "drink", estimatedAmount: 4000, jobId: null, source: "memory" },
    ]);
  });

  it("予想が work なら、金額0円で最初に登録したバイト先を付ける", () => {
    const estimates = new Map<string, EventEstimate>([
      ["シフト", { kind: "work", estimatedAmount: 500, source: "ai" }],
    ]);
    expect(toCandidates([item("シフト")], jobs, estimates)[0]).toMatchObject({
      kind: "work",
      estimatedAmount: 0,
      jobId: 1,
      source: "ai",
    });
  });

  it("予想が無ければキーワードの予想", () => {
    expect(toCandidates([item("ランチ")], [], new Map())[0]).toMatchObject({ kind: "meal", source: "keyword" });
  });

  it("「カフェでランチ」のように言葉で種類が決まる予定は、バイト先の名前があってもバイトにしない", () => {
    expect(titlesToEstimate([item("カフェでランチ")], jobs)).toEqual(["カフェでランチ"]);
  });
});
