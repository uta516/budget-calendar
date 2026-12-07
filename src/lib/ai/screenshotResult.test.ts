import { describe, expect, it } from "vitest";
import { parseScreenshotAnswer, SCREENSHOT_MAX_ITEMS } from "./screenshotResult";

const TODAY = "2026-12-06";

describe("parseScreenshotAnswer（スクショから読み取った予定の答えを確かめる）", () => {
  it("日本時間の開始・終了にする（日付の早い順）", () => {
    const result = parseScreenshotAnswer(
      {
        items: [
          { title: "塾", date: "2026-12-12", startTime: "18:00", endTime: "21:00" },
          { title: "カフェ", date: "2026-12-10", startTime: "9:30", endTime: "15:00" },
        ],
      },
      TODAY,
    );
    expect(result.items).toEqual([
      { title: "カフェ", startsAt: "2026-12-10T09:30:00+09:00", endsAt: "2026-12-10T15:00:00+09:00" },
      { title: "塾", startsAt: "2026-12-12T18:00:00+09:00", endsAt: "2026-12-12T21:00:00+09:00" },
    ]);
    expect(result.skipped).toEqual({ noTime: 0, invalid: 0 });
  });

  it("終了が読めなければ null", () => {
    const result = parseScreenshotAnswer(
      { items: [{ title: "カフェ", date: "2026-12-10", startTime: "10:00", endTime: null }] },
      TODAY,
    );
    expect(result.items[0].endsAt).toBeNull();
  });

  it("終了が開始と同じか前なら次の日。24:00 は次の日の 00:00", () => {
    const result = parseScreenshotAnswer(
      {
        items: [
          { title: "夜勤", date: "2026-12-10", startTime: "22:00", endTime: "05:00" },
          { title: "居酒屋", date: "2026-12-11", startTime: "18:00", endTime: "24:00" },
        ],
      },
      TODAY,
    );
    expect(result.items.map((i) => i.endsAt)).toEqual([
      "2026-12-11T05:00:00+09:00",
      "2026-12-12T00:00:00+09:00",
    ]);
  });

  it("開始の時刻が読めない行は外して noTime に数える", () => {
    const result = parseScreenshotAnswer(
      {
        items: [
          { title: "カフェ", date: "2026-12-10", startTime: null, endTime: null },
          { title: "塾", date: "2026-12-11", startTime: "", endTime: "21:00" },
          { title: "カフェ", date: "2026-12-12", startTime: "10:00", endTime: "15:00" },
        ],
      },
      TODAY,
    );
    expect(result.items).toHaveLength(1);
    expect(result.skipped).toEqual({ noTime: 2, invalid: 0 });
  });

  it("タイトル・日付・時刻がおかしい行は外して invalid に数える", () => {
    const result = parseScreenshotAnswer(
      {
        items: [
          { title: "", date: "2026-12-10", startTime: "10:00", endTime: null },
          { title: "あ".repeat(101), date: "2026-12-10", startTime: "10:00", endTime: null },
          { title: "カフェ", date: "2026-02-30", startTime: "10:00", endTime: null }, // 暦に無い
          { title: "カフェ", date: "12/10", startTime: "10:00", endTime: null },
          { title: "カフェ", date: "2028-12-10", startTime: "10:00", endTime: null }, // 1年より先
          { title: "カフェ", date: "2026-12-10", startTime: "25:00", endTime: null },
          { title: "カフェ", date: "2026-12-10", startTime: "10:00", endTime: "夕方" },
          { title: 123, date: "2026-12-10", startTime: "10:00", endTime: null },
        ],
      },
      TODAY,
    );
    expect(result.items).toEqual([]);
    expect(result.skipped).toEqual({ noTime: 0, invalid: 8 });
  });

  it("同じ予定（タイトル・開始）が2回あれば1つにする", () => {
    const item = { title: "カフェ", date: "2026-12-10", startTime: "10:00", endTime: "15:00" };
    const result = parseScreenshotAnswer({ items: [item, item] }, TODAY);
    expect(result.items).toHaveLength(1);
    expect(result.skipped.invalid).toBe(1);
  });

  it(`最大 ${SCREENSHOT_MAX_ITEMS} 件。超えた分は invalid`, () => {
    const items = Array.from({ length: SCREENSHOT_MAX_ITEMS + 3 }, (_, i) => ({
      title: `予定${i}`,
      date: "2026-12-10",
      startTime: "10:00",
      endTime: null,
    }));
    const result = parseScreenshotAnswer({ items }, TODAY);
    expect(result.items).toHaveLength(SCREENSHOT_MAX_ITEMS);
    expect(result.skipped.invalid).toBe(3);
  });

  it("答えが無い・形が違うときは0件", () => {
    expect(parseScreenshotAnswer(null, TODAY).items).toEqual([]);
    expect(parseScreenshotAnswer({}, TODAY).items).toEqual([]);
    expect(parseScreenshotAnswer({ items: "x" as never }, TODAY).items).toEqual([]);
  });
});
