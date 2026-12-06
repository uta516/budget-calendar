import { describe, expect, it } from "vitest";
import { jobFromTitle, newGoogleEventRow } from "./newEventRow";

const times = (title: string) => ({
  title,
  starts_at: "2026-11-27T10:00:00.000Z",
  ends_at: "2026-11-27T12:00:00.000Z",
});

const jobs = [
  { id: 1, name: "カフェ" },
  { id: 2, name: "塾" },
];

describe("newGoogleEventRow（Google から新しく入れる予定の行）", () => {
  it("タイトルから種類と予想金額を入れる", () => {
    expect(newGoogleEventRow("g1", times("サークル飲み会"), "u1")).toEqual({
      title: "サークル飲み会",
      starts_at: "2026-11-27T10:00:00.000Z",
      ends_at: "2026-11-27T12:00:00.000Z",
      google_event_id: "g1",
      user_id: "u1",
      kind: "drink",
      estimated_amount: 4000,
      job_id: null,
    });
  });

  it("バイトは work・0円", () => {
    expect(newGoogleEventRow("g2", times("バイト"), "u1")).toMatchObject({
      kind: "work",
      estimated_amount: 0,
      job_id: null, // バイト先が1つも無いので付けない
    });
  });

  it("当てはまらないタイトル（授業など）は other・0円", () => {
    expect(newGoogleEventRow("g3", times("統計学の授業"), "u1", jobs)).toMatchObject({
      kind: "other",
      estimated_amount: 0,
      job_id: null,
    });
  });
});

describe("newGoogleEventRow：タイトルに登録したバイト先の名前がある（#58）", () => {
  it("「カフェ」だけのタイトルでも、カフェを登録していればバイト・0円・カフェ", () => {
    expect(newGoogleEventRow("g", times("カフェ"), "u1", jobs)).toMatchObject({
      kind: "work",
      estimated_amount: 0,
      job_id: 1,
    });
  });

  it("名前が入っていればバイト（「カフェ 10-15」など）", () => {
    expect(newGoogleEventRow("g", times("カフェ 10-15"), "u1", jobs)).toMatchObject({ kind: "work", job_id: 1 });
  });

  it("もともとバイトの予定は、名前のバイト先を付ける（1文字の名前も部分一致で探す）", () => {
    expect(newGoogleEventRow("g", times("塾バイト"), "u1", jobs)).toMatchObject({ kind: "work", job_id: 2 });
    expect(newGoogleEventRow("g", times("カフェ シフト"), "u1", jobs)).toMatchObject({ kind: "work", job_id: 1 });
  });

  it("もともとバイトで名前が無ければ、最初に登録したバイト先", () => {
    expect(newGoogleEventRow("g", times("バイト"), "u1", jobs)).toMatchObject({ kind: "work", job_id: 1 });
  });

  it("言葉で種類が決まった予定は変えない（「カフェでランチ」は meal のまま）", () => {
    expect(newGoogleEventRow("g", times("カフェでランチ"), "u1", jobs)).toMatchObject({
      kind: "meal",
      estimated_amount: 1500,
      job_id: null,
    });
    expect(newGoogleEventRow("g", times("塾の友達と飲み会"), "u1", jobs)).toMatchObject({
      kind: "drink",
      job_id: null,
    });
  });

  it("1文字の名前は、タイトル全体がその名前のときだけバイトにする", () => {
    expect(newGoogleEventRow("g", times("塾"), "u1", jobs)).toMatchObject({ kind: "work", job_id: 2 });
    expect(newGoogleEventRow("g", times(" 塾 "), "u1", jobs)).toMatchObject({ kind: "work", job_id: 2 });
    expect(newGoogleEventRow("g", times("塾長と面談"), "u1", jobs)).toMatchObject({ kind: "other", job_id: null });
    expect(newGoogleEventRow("g", times("学習塾の説明会"), "u1", jobs)).toMatchObject({ kind: "other", job_id: null });
  });

  it("全角・半角と大文字・小文字は区別しない", () => {
    expect(newGoogleEventRow("g", times("ｶﾌｪ"), "u1", jobs)).toMatchObject({ kind: "work", job_id: 1 });
    expect(
      newGoogleEventRow("g", times("ＳＴＡＲＢＵＣＫＳ"), "u1", [{ id: 7, name: "Starbucks" }]),
    ).toMatchObject({ kind: "work", job_id: 7 });
  });

  it("バイト先が0件なら、今までどおり", () => {
    expect(newGoogleEventRow("g", times("カフェ"), "u1", [])).toMatchObject({ kind: "other", job_id: null });
  });
});

describe("newGoogleEventRow：AI の予想（#57）とバイト先（#58）の組み合わせ", () => {
  const ai = (kind: "meal" | "work" | "fun", estimatedAmount: number) => ({ kind, estimatedAmount });

  it("AI の予想を渡したら、それを使う", () => {
    expect(newGoogleEventRow("g", times("ゼミの打ち合わせ"), "u1", jobs, ai("meal", 1200))).toMatchObject({
      kind: "meal",
      estimated_amount: 1200,
      job_id: null,
    });
  });

  it("タイトルに登録したバイト先の名前があれば、AI の予想よりバイトを優先する", () => {
    expect(newGoogleEventRow("g", times("カフェ"), "u1", jobs, ai("meal", 800))).toMatchObject({
      kind: "work",
      estimated_amount: 0,
      job_id: 1,
    });
  });

  it("言葉で種類が決まる予定は、AI の予想を使う（バイトにしない）", () => {
    expect(newGoogleEventRow("g", times("カフェでランチ"), "u1", jobs, ai("meal", 1300))).toMatchObject({
      kind: "meal",
      estimated_amount: 1300,
      job_id: null,
    });
  });

  it("覚えた金額（estimate として渡す）よりも、タイトルのバイト先の名前を優先する", () => {
    expect(newGoogleEventRow("g", times("カフェ"), "u1", jobs, { kind: "meal", estimatedAmount: 900 })).toMatchObject({
      kind: "work",
      estimated_amount: 0,
      job_id: 1,
    });
  });

  it("AI がバイトと予想したら、バイト先を付ける（名前が無ければ最初のバイト先）", () => {
    expect(newGoogleEventRow("g", times("早番"), "u1", jobs, ai("work", 0))).toMatchObject({
      kind: "work",
      job_id: 1,
    });
  });
});

describe("jobFromTitle（AI に聞く前に、バイトに決まる予定か）", () => {
  it("名前があり、言葉の種類が other か work ならバイト先の id", () => {
    expect(jobFromTitle("カフェ", jobs)).toBe(1);
    expect(jobFromTitle("塾", jobs)).toBe(2);
  });

  it("言葉で種類が決まる・1文字の名前がまぎれる・名前が無いときは null", () => {
    expect(jobFromTitle("カフェでランチ", jobs)).toBeNull();
    expect(jobFromTitle("塾長と面談", jobs)).toBeNull();
    expect(jobFromTitle("授業", jobs)).toBeNull();
  });
});
