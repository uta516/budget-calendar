// Googleカレンダーから新しく入れる予定の行を作る（DB に触らない。テストしやすいように分けてある）
// vitest には "@/" の設定が無いので、相対パスで import する

import { estimateEvent } from "../../../../lib/budget";
import type { EventTimes } from "./google";
import { findJobInTitle, pickJobForTitle, type JobCandidate } from "./jobAssign";

/**
 * 新しく保存する Google の予定の行。タイトルから種類・予想金額・バイト先を入れる。
 * 1. まず estimateEvent（計算担当。タイトルの言葉で決める）で種類と予想金額を決める
 * 2. 種類が other か work で、タイトルに登録したバイト先の名前があれば、バイト（work・0円）にしてそのバイト先を付ける
 *    （「カフェ」だけのタイトルでも、カフェを登録していればバイト。1文字の名前はタイトル全体がその名前のときだけ）。
 *    言葉で種類が決まった予定（「カフェでランチ」→ meal など）は変えない
 * 3. 種類が work で名前が無ければ、最初に登録したバイト先を付ける。work 以外はバイト先なし
 * すでに保存されている予定には使わない（ユーザーが直した種類・金額を守るため）
 */
export function newGoogleEventRow(
  googleEventId: string,
  times: EventTimes,
  userId: string,
  jobs: readonly JobCandidate[] = [],
) {
  const estimated = estimateEvent(times.title);
  let kind: string = estimated.kind;
  let estimatedAmount = estimated.estimatedAmount;
  let jobId: number | null = null;

  const namedJob =
    kind === "other" || kind === "work" ? findJobInTitle(times.title, jobs) : null;
  if (namedJob !== null) {
    kind = "work";
    estimatedAmount = 0;
    jobId = namedJob;
  } else if (kind === "work") {
    jobId = pickJobForTitle(times.title, jobs);
  }

  return {
    ...times,
    google_event_id: googleEventId,
    user_id: userId,
    kind,
    estimated_amount: estimatedAmount,
    job_id: jobId,
  };
}
