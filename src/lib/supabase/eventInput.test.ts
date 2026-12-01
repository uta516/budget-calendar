import { describe, expect, it } from "vitest";
import { toEventRow, type EventInput } from "./eventInput";

const base = {
  title: "シフト",
  startsAt: "2026-12-05T10:00:00+09:00",
  endsAt: "2026-12-05T15:00:00+09:00",
  estimatedAmount: 0,
};
const input = (over: Partial<EventInput>): EventInput => ({ kind: "work", ...base, ...over });

describe("toEventRow のバイト先（jobId）", () => {
  it("バイトの予定にバイト先を付けられる", () => {
    expect(toEventRow(input({ jobId: 3 })).job_id).toBe(3);
  });

  it("バイトの予定で jobId を省略したら、job_id を入れない（追加なら空、変更なら今のまま）", () => {
    expect("job_id" in toEventRow(input({}))).toBe(false);
  });

  it("null を渡したらバイト先を外す", () => {
    expect(toEventRow(input({ jobId: null })).job_id).toBeNull();
  });

  it("バイト以外の予定にバイト先を付けると Error", () => {
    expect(() => toEventRow(input({ kind: "drink", jobId: 3 }))).toThrow(
      "バイト先はバイトの予定にだけ付けられます",
    );
  });

  it("バイト以外の予定は、バイト先を自動で外す（種類をバイト以外に変えたとき）", () => {
    expect(toEventRow(input({ kind: "meal" })).job_id).toBeNull();
    expect(toEventRow(input({ kind: "meal", jobId: null })).job_id).toBeNull();
  });

  it("正しくない id は Error", () => {
    expect(() => toEventRow(input({ jobId: 0 }))).toThrow("バイト先の id が正しくありません");
    expect(() => toEventRow(input({ jobId: 1.5 }))).toThrow("バイト先の id が正しくありません");
  });
});
