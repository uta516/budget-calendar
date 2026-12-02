// お試しモード（#60）の見本データの中身（DB に触らない。テストしやすいように分けてある）
// 入れるのは /api/trial/start。日付は、お試しを始めた日（日本時間）に合わせる
// vitest から読めるように、"@/" を使わずに書く（型だけの import は大丈夫）

import { DEFAULT_CATEGORIES } from "./categories";
import type { EventKind } from "./eventInput";

export type TrialSeed = {
  incomes: { name: string; amount: number }[];
  fixedCosts: { name: string; amount: number }[];
  categories: { name: string; monthlyBudget: number }[];
  goal: { name: string; targetAmount: number; months: number; savedAmount: number };
  commitments: { name: string; monthlyAmount: number }[];
  jobs: { name: string; hourlyWage: number }[];
  /** key は、この中だけで使う見分けの名前（支出と結びつけるため） */
  events: {
    key: string;
    title: string;
    kind: EventKind;
    /** ISO 形式（日本時間 "+09:00"） */
    startsAt: string;
    endsAt: string | null;
    estimatedAmount: number;
    /** バイト先の名前（jobs の name）。バイトの予定だけ */
    jobName?: string;
  }[];
  expenses: {
    amount: number;
    /** カテゴリの名前（categories の name） */
    category: string;
    /** "YYYY-MM-DD" */
    spentOn: string;
    /** 結びつける予定の key */
    eventKey?: string;
  }[];
};

// ───────── 日付（日本時間の "YYYY-MM-DD"） ─────────

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

function addDays(date: string, n: number): string {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0=日〜6=土 */
function dayOfWeek(date: string): number {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function monthEndOf(date: string): string {
  const [y, m] = parts(date);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

const maxDate = (a: string, b: string) => (a > b ? a : b);
const minDate = (a: string, b: string) => (a < b ? a : b);
const at = (date: string, time: string) => `${date}T${time}:00+09:00`;

/**
 * お試しの見本データを作る。today は日本時間の "YYYY-MM-DD"。
 * - 予定・支出の日付は、どれも今月の中に入れる（ホームや予算の「今月」に出るように）
 * - 今日〜（日曜と月末の早いほう）に予定を入れ、ホームの日ごとの目安に予定分が乗るようにする
 * - 今日より前の日があれば、過ぎた予定を2つ入れる（支出と結びついた「予想と実際」用と、支出の無い「記録し忘れ」用）
 * - 支出は今日まで（未来の支出は入れない）
 */
export function buildTrialSeed(today: string): TrialSeed {
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = monthEndOf(today);
  const sunday = addDays(today, (7 - dayOfWeek(today)) % 7);
  const lastBudgetDay = minDate(sunday, monthEnd); // 目安を配る最後の日
  const later = (n: number) => minDate(addDays(today, n), monthEnd); // 今月の中で n 日後
  const earlier = (n: number) => maxDate(addDays(today, -n), monthStart); // 今月の中で n 日前

  const events: TrialSeed["events"] = [
    // 今日〜日曜（と月末）の中：日別グラフに予定分が乗る
    {
      key: "drink",
      title: "サークル飲み会",
      kind: "drink",
      startsAt: at(lastBudgetDay, "19:00"),
      endsAt: at(lastBudgetDay, "21:00"),
      estimatedAmount: 4000,
    },
    {
      key: "cafe-shift",
      title: "カフェ",
      kind: "work",
      startsAt: at(minDate(addDays(today, 1), lastBudgetDay), "10:00"),
      endsAt: at(minDate(addDays(today, 1), lastBudgetDay), "15:00"),
      estimatedAmount: 0,
      jobName: "カフェ",
    },
    // その先（今月の中）
    {
      key: "juku-shift",
      title: "塾",
      kind: "work",
      startsAt: at(later(3), "18:00"),
      endsAt: at(later(3), "21:00"),
      estimatedAmount: 0,
      jobName: "塾",
    },
    {
      key: "movie",
      title: "映画",
      kind: "fun",
      startsAt: at(later(5), "14:00"),
      endsAt: at(later(5), "16:30"),
      estimatedAmount: 1800,
    },
    {
      key: "trip",
      title: "日帰り旅行",
      kind: "trip",
      startsAt: at(later(9), "09:00"),
      endsAt: at(later(9), "20:00"),
      estimatedAmount: 11000,
    },
  ];

  // 給料の見込み（#58）用に、今月のほかの日にもシフトを入れる（過ぎた日も含む）。
  // 上の2回と合わせて、カフェ3回（5時間×1,100円）＋塾3回（3時間×1,500円）＝ 30,000円になる。
  // 同じバイト先のシフトと同じ日になるときは入れない（そのぶん少なくなる）
  const shiftDays = new Map<string, Set<string>>([
    ["カフェ", new Set([events.find((e) => e.key === "cafe-shift")!.startsAt.slice(0, 10)])],
    ["塾", new Set([events.find((e) => e.key === "juku-shift")!.startsAt.slice(0, 10)])],
  ]);
  const extraShifts: { day: number; job: "カフェ" | "塾" }[] = [
    { day: 2, job: "カフェ" },
    { day: 9, job: "塾" },
    { day: 16, job: "カフェ" },
    { day: 23, job: "塾" },
  ];
  for (const [i, { day, job }] of extraShifts.entries()) {
    const date = `${monthStart.slice(0, 8)}${String(day).padStart(2, "0")}`;
    if (shiftDays.get(job)!.has(date)) continue;
    shiftDays.get(job)!.add(date);
    const [start, end] = job === "カフェ" ? ["10:00", "15:00"] : ["18:00", "21:00"];
    events.push({
      key: `shift-${i + 1}`,
      title: job,
      kind: "work",
      startsAt: at(date, start),
      endsAt: at(date, end),
      estimatedAmount: 0,
      jobName: job,
    });
  }

  const expenses: TrialSeed["expenses"] = [
    { amount: 850, category: "食費", spentOn: today },
    { amount: 2500, category: "遊び・飲み会", spentOn: earlier(1) },
    { amount: 1200, category: "食費", spentOn: earlier(2) },
    { amount: 1500, category: "交通費", spentOn: earlier(6) },
    { amount: 2650, category: "その他", spentOn: earlier(9) },
  ];

  // 過ぎた予定：今月の中に今日より前の日があるときだけ
  const lunchDay = earlier(3);
  if (lunchDay < today) {
    events.push(
      {
        // 支出（2,300円）と結びつける → 予想 1,500円・実際 2,300円
        key: "lunch",
        title: "ランチ会",
        kind: "meal",
        startsAt: at(lunchDay, "12:00"),
        endsAt: at(lunchDay, "13:00"),
        estimatedAmount: 1500,
      },
      {
        // 支出なし → 記録し忘れた予定に出る
        key: "karaoke",
        title: "カラオケ",
        kind: "fun",
        startsAt: at(earlier(2), "19:00"),
        endsAt: at(earlier(2), "21:00"),
        estimatedAmount: 2500,
      },
    );
    expenses.push({ amount: 2300, category: "食費", spentOn: lunchDay, eventKey: "lunch" });
  } else {
    expenses.push({ amount: 2300, category: "食費", spentOn: today });
  }

  return {
    // バイト代は手入力にせず、シフトから自動で計算する（#58）
    incomes: [{ name: "仕送り", amount: 52000 }],
    fixedCosts: [
      { name: "スマホ代", amount: 3000 },
      { name: "サブスク", amount: 1500 },
      { name: "定期代", amount: 6000 },
    ],
    categories: DEFAULT_CATEGORIES.map((c) => ({ name: c.name, monthlyBudget: c.monthlyBudget })),
    goal: { name: "春休みの旅行資金", targetAmount: 30000, months: 3, savedAmount: 10000 },
    commitments: [
      { name: "推し活", monthlyAmount: 5000 },
      { name: "ジム", monthlyAmount: 3000 },
    ],
    jobs: [
      { name: "カフェ", hourlyWage: 1100 },
      { name: "塾", hourlyWage: 1500 },
    ],
    events,
    expenses,
  };
}
