import type { BudgetSummary, HomeSummary } from "@/lib/summary";

/** 記録すると、残りがどうなるか（1行分） */
export type LeftPreview = {
  label: string;
  /** 今の残り */
  before: number;
  /**
   * 記録すると外れる予定の予想金額（円）。
   * 選んだ予定の予想金額が、すでにこの残りから引かれているとき（記録していない過ぎた予定・今日の予定）、
   * 支出を結びつけると予想金額が外れて、実際の金額に置きかわる（#98）
   */
  released: number;
  /** 入れた額をこの残りから引くか（支出の日がこの残りの期間に入るとき） */
  subtract: boolean;
};

/** 入れた額を記録したあとの残り */
export function leftAfter(preview: LeftPreview, amount: number): number {
  return preview.before + preview.released - (preview.subtract ? amount : 0);
}

type Input = {
  budget: BudgetSummary | null;
  home: HomeSummary | null;
  /** 選んでいるカテゴリ */
  categoryId: number | null;
  /** 支出の日 "2026-12-04" */
  date: string;
  /** 選んでいる予定（選んでいなければ null） */
  eventId: number | null;
};

/**
 * 記録画面の「残りがどうなるか」の行を作る。
 * - カテゴリ：選んだカテゴリに、選んだ予定の予想金額が入っていれば（過ぎた予定は estimatedEvents、
 *   今日の予定は plannedEvents）、それが外れる。入れた額は、支出の日がその月のときだけ引く。
 *   予定が別のカテゴリに入っているときは、選んだカテゴリでは何も外れない（予定側のカテゴリの行は出さない）
 * - 今週あと：選んだ予定が「記録していない過ぎた予定」の今週の分に入っていれば、それが外れる。
 *   今日の予定は今日の目安で取り分けているだけで、今週あとからまだ差し引いていないので外れない。
 *   入れた額は、支出の日が今週（今日の月の日）のときだけ引く
 * - どちらも、外れる額も引く額も無いときは行を出さない
 */
export function buildLeftPreviews({ budget, home, categoryId, date, eventId }: Input): LeftPreview[] {
  const previews: LeftPreview[] = [];

  const category = budget?.categories.find((c) => c.id === categoryId);
  if (budget && category) {
    const counted = [...category.estimatedEvents, ...category.plannedEvents].find((e) => e.id === eventId);
    const released = counted?.amount ?? 0;
    const subtract = date.startsWith(budget.month);
    if (released > 0 || subtract) {
      previews.push({ label: `${category.name}の今月の残り`, before: category.left, released, subtract });
    }
  }

  if (home) {
    const weekDates = new Set(home.days.filter((d) => d.inMonth).map((d) => d.date));
    const counted = home.estimatedSpent.events.find((e) => e.id === eventId && weekDates.has(e.date));
    const released = counted?.amount ?? 0;
    const subtract = weekDates.has(date);
    if (released > 0 || subtract) {
      previews.push({ label: "今週あと使えるお金", before: home.weekLeft, released, subtract });
    }
  }

  return previews;
}
