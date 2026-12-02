import { describe, expect, it } from "vitest";
import { buildShiftIncome } from "./shifts";
import { buildTrialSeed } from "./trialSeed";

const dateOf = (iso: string) => iso.slice(0, 10);

/** 今日〜（日曜と月末の早いほう）。summary.ts の budgetDays と同じ決まり */
function budgetDays(today: string): string[] {
  const [y, m, d] = today.split("-").map(Number);
  const base = Date.UTC(y, m - 1, d);
  const dow = new Date(base).getUTCDay();
  const days: string[] = [];
  for (let i = 0; i <= (7 - dow) % 7; i++) {
    const date = new Date(base + i * 86400000).toISOString().slice(0, 10);
    if (date.slice(0, 7) !== today.slice(0, 7)) break;
    days.push(date);
  }
  return days;
}

// 週の途中・月の1日・月末・日曜・2月の末（日曜）
const TODAYS = ["2026-12-02", "2026-12-01", "2026-12-31", "2026-12-06", "2027-02-28", "2026-11-30"];

describe("buildTrialSeed（お試しの見本データ）", () => {
  for (const today of TODAYS) {
    describe(`今日が ${today}`, () => {
      const seed = buildTrialSeed(today);
      const month = today.slice(0, 7);

      it("予定と支出の日付は、どれも今月の中", () => {
        for (const e of seed.events) {
          expect(dateOf(e.startsAt).slice(0, 7)).toBe(month);
          if (e.endsAt) expect(e.endsAt >= e.startsAt).toBe(true);
        }
        for (const x of seed.expenses) expect(x.spentOn.slice(0, 7)).toBe(month);
      });

      it("支出は今日まで（未来の支出は入れない）", () => {
        for (const x of seed.expenses) expect(x.spentOn <= today).toBe(true);
      });

      it("目安を配る日に、予想金額のある予定が1つ以上ある（日別グラフに予定分が乗る）", () => {
        const days = budgetDays(today);
        const inDays = seed.events.filter(
          (e) => days.includes(dateOf(e.startsAt)) && e.kind !== "work" && e.estimatedAmount > 0,
        );
        expect(inDays.length).toBeGreaterThan(0);
      });

      it("バイトの予定には、登録したバイト先が付いている", () => {
        const jobNames = seed.jobs.map((j) => j.name);
        for (const e of seed.events) {
          if (e.kind === "work") expect(jobNames).toContain(e.jobName);
          else expect(e.jobName).toBeUndefined();
        }
      });

      it("支出のカテゴリと、結びつける予定は、どれも見本データの中にある", () => {
        const categoryNames = seed.categories.map((c) => c.name);
        const keys = seed.events.map((e) => e.key);
        for (const x of seed.expenses) {
          expect(categoryNames).toContain(x.category);
          if (x.eventKey) expect(keys).toContain(x.eventKey);
        }
        expect(new Set(keys).size).toBe(keys.length);
        // /api/trial/start は予定のタイトルで id を結びつけるので、支出と結びつける予定のタイトルはほかと重ならない
        for (const x of seed.expenses) {
          if (!x.eventKey) continue;
          const title = seed.events.find((e) => e.key === x.eventKey)!.title;
          expect(seed.events.filter((e) => e.title === title)).toHaveLength(1);
        }
      });

      it("手入力の収入は仕送りだけ（バイト代はシフトから計算する）", () => {
        expect(seed.incomes).toEqual([{ name: "仕送り", amount: 52000 }]);
      });

      it("シフトから、給料の見込みが2万〜3万円くらいになる。同じバイト先のシフトは同じ日に重ならない", () => {
        const jobs = seed.jobs.map((j, i) => ({ id: i + 1, name: j.name, hourly_wage: j.hourlyWage }));
        const events = seed.events.map((e, i) => ({
          id: i + 1,
          title: e.title,
          kind: e.kind,
          starts_at: e.startsAt,
          ends_at: e.endsAt,
          job_id: e.jobName ? jobs.find((j) => j.name === e.jobName)!.id : null,
        }));
        const income = buildShiftIncome(month, events, jobs);
        expect(income.error).toBeNull();
        expect(income.excluded).toEqual([]);
        expect(income.totalAmount).toBeGreaterThanOrEqual(20000);
        expect(income.totalAmount).toBeLessThanOrEqual(30000);

        const shiftKeys = seed.events
          .filter((e) => e.kind === "work")
          .map((e) => `${e.jobName} ${dateOf(e.startsAt)}`);
        expect(new Set(shiftKeys).size).toBe(shiftKeys.length);
      });

      it("金額はどれも0以上の整数（円）", () => {
        const amounts = [
          ...seed.incomes.map((x) => x.amount),
          ...seed.fixedCosts.map((x) => x.amount),
          ...seed.categories.map((x) => x.monthlyBudget),
          ...seed.commitments.map((x) => x.monthlyAmount),
          ...seed.jobs.map((x) => x.hourlyWage),
          ...seed.events.map((x) => x.estimatedAmount),
          ...seed.expenses.map((x) => x.amount),
          seed.goal.targetAmount,
          seed.goal.savedAmount,
        ];
        for (const a of amounts) expect(Number.isInteger(a) && a >= 0).toBe(true);
      });

      it("過ぎた予定は今日より前だけ。今月の中に今日より前の日があれば、記録し忘れと予想と実際の予定が入る", () => {
        const past = seed.events.filter((e) => e.key === "lunch" || e.key === "karaoke");
        for (const e of past) expect(dateOf(e.startsAt) < today).toBe(true);
        if (today.endsWith("-01")) {
          expect(past).toHaveLength(0);
        } else {
          expect(past).toHaveLength(2);
          expect(seed.expenses.some((x) => x.eventKey === "lunch")).toBe(true);
          expect(seed.expenses.some((x) => x.eventKey === "karaoke")).toBe(false);
        }
      });
    });
  }
});
