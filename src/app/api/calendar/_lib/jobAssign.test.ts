import { describe, expect, it } from "vitest";
import { findJobInTitle, MIN_PARTIAL_MATCH_LENGTH, pickJobForTitle } from "./jobAssign";

const jobs = [
  { id: 1, name: "カフェ" },
  { id: 2, name: "塾" },
  { id: 3, name: "カフェ駅前店" },
];

describe("pickJobForTitle（Google のバイトの予定に付けるバイト先）", () => {
  it("タイトルにバイト先の名前があれば、そのバイト先", () => {
    expect(pickJobForTitle("塾バイト", jobs)).toBe(2);
    expect(pickJobForTitle("バイト（カフェ）", jobs)).toBe(1);
  });

  it("2つ以上あてはまるときは、名前の長いほう", () => {
    expect(pickJobForTitle("カフェ駅前店 シフト", jobs)).toBe(3);
  });

  it("同じ長さで2つあてはまるときは、先に登録したほう", () => {
    expect(pickJobForTitle("A店とB店", [
      { id: 5, name: "B店" },
      { id: 4, name: "A店" },
    ])).toBe(5);
  });

  it("どれも入っていなければ、最初に登録したバイト先", () => {
    expect(pickJobForTitle("バイト", jobs)).toBe(1);
  });

  it("大文字・小文字と前後の空白は区別しない", () => {
    expect(pickJobForTitle("STARBUCKS 10-15", [
      { id: 1, name: "カフェ" },
      { id: 2, name: " Starbucks " },
    ])).toBe(2);
  });

  it("バイト先が1つも無ければ付けない（null）", () => {
    expect(pickJobForTitle("カフェ", [])).toBeNull();
  });

  it("全角・半角は区別しない", () => {
    expect(pickJobForTitle("ｶﾌｪ駅前店", jobs)).toBe(3);
  });
});

describe("findJobInTitle（タイトルにバイト先の名前があるか。予定をバイトにするのに使う）", () => {
  it("2文字以上の名前は、タイトルのどこかに入っていればあてはまる", () => {
    expect(findJobInTitle("カフェ", jobs)).toBe(1);
    expect(findJobInTitle("明日 カフェ駅前店", jobs)).toBe(3);
  });

  it("1文字の名前は、タイトル全体がその名前のときだけ（前後の空白は無視）", () => {
    expect(findJobInTitle("塾", jobs)).toBe(2);
    expect(findJobInTitle("　塾　", jobs)).toBe(2);
    expect(findJobInTitle("塾長と面談", jobs)).toBeNull();
    expect(findJobInTitle("塾バイト", jobs)).toBeNull(); // 「バイト」の言葉でバイトになり、pickJobForTitle で塾が付く
  });

  it("名前が無ければ null（最初のバイト先にはしない）", () => {
    expect(findJobInTitle("授業", jobs)).toBeNull();
    expect(findJobInTitle("カフェ", [])).toBeNull();
  });

  it(`しきい値は ${MIN_PARTIAL_MATCH_LENGTH} 文字`, () => {
    expect(MIN_PARTIAL_MATCH_LENGTH).toBe(2);
  });
});
