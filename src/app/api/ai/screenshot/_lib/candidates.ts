// スクショから読み取った予定に、種類・予想金額・バイト先を付ける（#61。DB にも AI にも触らない。テストしやすいように分けてある）
// 決め方は Google 同期の新しい予定と同じ順：バイト先の名前 → 覚えた金額 → AI の予想 → キーワード
// vitest には "@/" の設定が無いので、相対パスで import する

import { keywordEstimate, type EventEstimate } from "../../../../../lib/ai/estimateResult";
import type { ScreenshotCandidate, ScreenshotItem } from "../../../../../lib/ai/screenshotResult";
import { pickJobForTitle, type JobCandidate } from "../../../calendar/_lib/jobAssign";
import { jobFromTitle } from "../../../calendar/_lib/newEventRow";

/** 予想（estimateEventsWithAi）に回すタイトル：登録したバイト先の名前が入っていないものだけ */
export function titlesToEstimate(items: readonly ScreenshotItem[], jobs: readonly JobCandidate[]): string[] {
  return items.filter((item) => jobFromTitle(item.title, jobs) === null).map((item) => item.title);
}

/**
 * 候補にする。estimates は titlesToEstimate のタイトルごとの予想（同じタイトルは同じ予想）。
 * 1. タイトルにバイト先の名前があれば、バイト（work・0円）にしてそのバイト先を付ける（source: "job"）
 * 2. そうでなければ予想を使う。種類が work なら、バイト先を付ける（名前があればそれ、無ければ最初に登録したバイト先）
 */
export function toCandidates(
  items: readonly ScreenshotItem[],
  jobs: readonly JobCandidate[],
  estimates: ReadonlyMap<string, EventEstimate>,
): ScreenshotCandidate[] {
  return items.map((item) => {
    const namedJob = jobFromTitle(item.title, jobs);
    if (namedJob !== null) {
      return { ...item, kind: "work", estimatedAmount: 0, jobId: namedJob, source: "job" };
    }
    const estimate = estimates.get(item.title) ?? keywordEstimate(item.title);
    return {
      ...item,
      kind: estimate.kind,
      estimatedAmount: estimate.kind === "work" ? 0 : estimate.estimatedAmount,
      jobId: estimate.kind === "work" ? pickJobForTitle(item.title, jobs) : null,
      source: estimate.source,
    };
  });
}
