// Googleカレンダーから新しく入れる予定の行を作る（DB に触らない。テストしやすいように分けてある）
// vitest には "@/" の設定が無いので、相対パスで import する

import { estimateEvent } from "../../../../lib/budget";
import type { EventKind } from "../../../../lib/supabase/eventInput";
import type { EventTimes } from "./google";
import { findJobInTitle, pickJobForTitle, type JobCandidate } from "./jobAssign";

/**
 * タイトルに登録したバイト先の名前があり、バイト（work）にする予定なら、そのバイト先の id（#58）。
 * タイトルの言葉（estimateEvent）で種類が other か work のときだけ（「カフェでランチ」→ meal は変えない）。
 * 1文字の名前はタイトル全体がその名前のときだけ。
 * AI の予想（#57）より先に決める：あてはまる予定は AI に聞かない
 */
export function jobFromTitle(title: string, jobs: readonly JobCandidate[]): number | null {
  const { kind } = estimateEvent(title);
  return kind === "other" || kind === "work" ? findJobInTitle(title, jobs) : null;
}

/**
 * 新しく保存する Google の予定の行。種類・予想金額・バイト先を入れる。
 * 1. タイトルに登録したバイト先の名前があれば（jobFromTitle）、バイト（work・0円）にしてそのバイト先を付ける（#58）
 * 2. そうでなければ、estimate を渡したらそれ（有料版の AI の予想。#57）、渡さなければ estimateEvent（タイトルの言葉）で決める
 * 3. 種類が work なら、バイト先を付ける（タイトルに名前があればそれ、無ければ最初に登録したバイト先）。work 以外はバイト先なし
 * すでに保存されている予定には使わない（ユーザーが直した種類・金額を守るため）
 */
export function newGoogleEventRow(
  googleEventId: string,
  times: EventTimes,
  userId: string,
  jobs: readonly JobCandidate[] = [],
  estimate?: { kind: EventKind; estimatedAmount: number },
) {
  let kind: string;
  let estimatedAmount: number;
  let jobId: number | null = null;

  const namedJob = jobFromTitle(times.title, jobs);
  if (namedJob !== null) {
    kind = "work";
    estimatedAmount = 0;
    jobId = namedJob;
  } else {
    ({ kind, estimatedAmount } = estimate ?? estimateEvent(times.title));
    if (kind === "work") jobId = pickJobForTitle(times.title, jobs);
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
