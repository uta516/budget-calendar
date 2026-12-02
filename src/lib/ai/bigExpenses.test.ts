import { describe, expect, it } from "vitest";
import {
  findBigExpenses,
  type BigExpenseEventRow,
  type BigExpenseExpenseRow,
} from "./bigExpenses";
import { adviceKey } from "./adviceKey";

const TODAY = "2026-12-02";

const event = (date: string, amount: number, title = "旅行", kind = "trip"): BigExpenseEventRow => ({
  title,
  kind,
  starts_at: `${date}T10:00:00+09:00`,
  estimated_amount: amount,
});

const expense = (
  date: string,
  amount: number,
  categoryName: string | null = "その他",
  eventTitle: string | null = null,
): BigExpenseExpenseRow => ({ amount, spent_on: date, categoryName, eventTitle });

describe("findBigExpenses（大きな出費の一覧）", () => {
  it("しきい値ちょうどは入り、1円少ないと入らない", () => {
    const list = findBigExpenses(
      [event("2026-12-05", 10000, "旅行"), event("2026-12-06", 9999, "飲み会", "drink")],
      [expense("2026-12-01", 10000, "交通費"), expense("2026-12-01", 9999)],
      TODAY,
      10000,
    );
    expect(list).toEqual([
      { date: "2026-12-01", name: "交通費", amount: 10000, type: "支出" },
      { date: "2026-12-05", name: "旅行", amount: 10000, type: "予定" },
    ]);
  });

  it("予定は今日〜13日後（2週間）だけ。月をまたいでも入る", () => {
    const list = findBigExpenses(
      [
        event("2026-12-01", 20000, "きのうの予定"),
        event("2026-12-02", 20000, "今日の予定"),
        event("2026-12-15", 20000, "13日後"),
        event("2026-12-16", 20000, "14日後"),
      ],
      [],
      TODAY,
      10000,
    );
    expect(list.map((x) => x.name)).toEqual(["今日の予定", "13日後"]);

    const monthEnd = findBigExpenses([event("2027-01-05", 20000, "年明けの旅行")], [], "2026-12-28", 10000);
    expect(monthEnd.map((x) => x.name)).toEqual(["年明けの旅行"]);
  });

  it("予定は日本時間の日付で決める", () => {
    // UTC では 12/15 だが、日本時間では 12/16（14日後）なので入らない
    const list = findBigExpenses(
      [{ title: "夜行バス", kind: "trip", starts_at: "2026-12-15T16:00:00Z", estimated_amount: 20000 }],
      [],
      TODAY,
      10000,
    );
    expect(list).toEqual([]);
  });

  it("バイト（work）の予定は入らない", () => {
    expect(findBigExpenses([event("2026-12-03", 50000, "シフト", "work")], [], TODAY, 10000)).toEqual([]);
  });

  it("支出は今月だけ", () => {
    const list = findBigExpenses([], [expense("2026-11-30", 30000), expense("2026-12-01", 30000)], TODAY, 10000);
    expect(list.map((x) => x.date)).toEqual(["2026-12-01"]);
  });

  it("支出の名前は、結びついた予定のタイトル → カテゴリ名 → 「支出」", () => {
    const list = findBigExpenses(
      [],
      [
        expense("2026-12-01", 30000, "旅行", "日帰り旅行"),
        expense("2026-12-01", 20000, "家電"),
        expense("2026-12-01", 10000, null),
      ],
      TODAY,
      10000,
    );
    expect(list.map((x) => x.name)).toEqual(["支出", "家電", "日帰り旅行"]);
  });
});

describe("adviceKey と大きな出費（一覧の指紋）", () => {
  const key = (list: ReturnType<typeof findBigExpenses>) => adviceKey({ bigExpenses: list, commitments: [], promptVersion: 1 });
  const events = [event("2026-12-05", 15000, "旅行"), event("2026-12-10", 12000, "ライブ", "fun")];
  const expenses = [expense("2026-12-01", 20000, "家電")];
  const base = key(findBigExpenses(events, expenses, TODAY, 10000));

  it("取り出す順番が変わっても同じ", () => {
    expect(key(findBigExpenses([...events].reverse(), expenses, TODAY, 10000))).toBe(base);
  });

  it("小さな出費が増えても同じ（作り直さない）", () => {
    const more = findBigExpenses([...events, event("2026-12-04", 800, "カフェ", "meal")], [...expenses, expense("2026-12-02", 500)], TODAY, 10000);
    expect(key(more)).toBe(base);
  });

  it("大きな出費が増えた・金額が変わった・名前が変わった・消えたら変わる", () => {
    const added = findBigExpenses(events, [...expenses, expense("2026-12-02", 10000)], TODAY, 10000);
    const changed = findBigExpenses([event("2026-12-05", 16000, "旅行"), events[1]], expenses, TODAY, 10000);
    const renamed = findBigExpenses([event("2026-12-05", 15000, "温泉旅行"), events[1]], expenses, TODAY, 10000);
    const removed = findBigExpenses([events[0]], expenses, TODAY, 10000);
    for (const list of [added, changed, renamed, removed]) {
      expect(key(list)).not.toBe(base);
    }
  });

  it("しきい値を変えて一覧が変われば、指紋も変わる", () => {
    expect(key(findBigExpenses(events, expenses, TODAY, 13000))).not.toBe(base);
  });
});
