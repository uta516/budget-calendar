// 予定のタイトルごとに覚えた「種類・金額」を使う決まり（#57 の続き。DB にも AI にも触らない。テストしやすいように分けてある。データ・連携の担当）
// DB の読み書きは src/lib/supabase/estimateMemory.ts
// vitest から読めるように、"@/" を使わずに書く

import { EVENT_KINDS, type EventKind } from "../supabase/eventInput";
import type { EventEstimate } from "./estimateResult";

/** AI の記録を使う期間（日）。これより古い AI の記録は使わず、もう一度 AI に聞く。本人の記録は期限なし */
export const MEMORY_AI_MAX_AGE_DAYS = 90;

/** そろえたタイトルの長さの上限（DB の check と同じ）。これより長いタイトルは覚えない・探さない */
export const TITLE_KEY_MAX_LENGTH = 200;

/** 覚えた記録（estimate_memory の1行） */
export type MemoryRow = {
  title_key: string;
  kind: string;
  amount: number;
  source: string;
  updated_at: string;
  /** AI の記録のときの、AI への指示の版（ESTIMATE_PROMPT_VERSION を文字にしたもの）。本人の記録と、版をつなぐ前の AI の記録は null */
  prompt_version: string | null;
};

/** 覚える記録（DB に書く形。user_id は書くときに足す） */
export type MemoryWrite = {
  title_key: string;
  kind: EventKind;
  amount: number;
  source: "user" | "ai";
  /** AI の記録のときの指示の版。本人の記録は省略（null で書く） */
  prompt_version?: string;
};

/**
 * 比べるためにタイトルをそろえる：全角・半角（NFKC）と大文字・小文字をそろえ、前後の空白を取る。
 * 途中の空白はそのまま。空か長すぎるときは null（覚えない・探さない）
 */
export function titleKey(title: string): string | null {
  const key = title.normalize("NFKC").toLowerCase().trim();
  if (key === "" || key.length > TITLE_KEY_MAX_LENGTH) return null;
  return key;
}

function isKind(value: unknown): value is EventKind {
  return typeof value === "string" && (EVENT_KINDS as readonly string[]).includes(value);
}

/**
 * 読んだ記録のうち、使えるものを「そろえたタイトル → 予想（source: "memory"）」にする。
 * - 本人の記録（user）は期限なし
 * - AI の記録（ai）は includeAi のときだけ、MEMORY_AI_MAX_AGE_DAYS 日以内で、
 *   指示の版が promptVersion と同じものだけ（無料版は includeAi: false）。
 *   版が違う・null（版をつなぐ前に覚えた）の AI の記録は使わず、もう一度 AI に聞く
 * - 本人の記録は版を見ない
 * - 種類・金額がおかしい行は使わない
 */
export function usableMemory(
  rows: readonly MemoryRow[],
  options: { includeAi: boolean; now: Date; promptVersion: string },
): Map<string, EventEstimate> {
  const oldest = options.now.getTime() - MEMORY_AI_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const map = new Map<string, EventEstimate>();
  for (const row of rows) {
    if (!isKind(row.kind) || !Number.isInteger(row.amount) || row.amount < 0) continue;
    if (row.source === "ai") {
      if (!options.includeAi || row.prompt_version !== options.promptVersion) continue;
      const time = Date.parse(row.updated_at);
      if (Number.isNaN(time) || time < oldest) continue;
    } else if (row.source !== "user") {
      continue;
    }
    map.set(row.title_key, { kind: row.kind, estimatedAmount: row.amount, source: "memory" });
  }
  return map;
}

/**
 * タイトルの一覧（重なりあり・順番どおり）に、覚えた記録を当てはめる。
 * estimates は同じ順番・同じ数で、覚えていないタイトルは null。missing は覚えていないタイトル（順番どおり・重なりあり）
 */
export function applyMemory(
  titles: readonly string[],
  memory: ReadonlyMap<string, EventEstimate>,
): { estimates: (EventEstimate | null)[]; missing: string[] } {
  const estimates = titles.map((title) => {
    const key = titleKey(title);
    return (key !== null && memory.get(key)) || null;
  });
  const missing = titles.filter((_, i) => estimates[i] === null);
  return { estimates, missing };
}

/**
 * AI の予想のうち、覚えるもの（AI の答えを使えたものだけ。キーワードに戻したものは覚えない）。
 * 同じそろえたタイトルは1つにする。promptVersion（今の指示の版）も一緒に覚える
 */
export function aiMemoryWrites(
  titles: readonly string[],
  estimates: readonly EventEstimate[],
  promptVersion: string,
): MemoryWrite[] {
  const writes = new Map<string, MemoryWrite>();
  titles.forEach((title, i) => {
    const estimate = estimates[i];
    const key = titleKey(title);
    if (!estimate || estimate.source !== "ai" || key === null || writes.has(key)) return;
    writes.set(key, {
      title_key: key,
      kind: estimate.kind,
      amount: estimate.estimatedAmount,
      source: "ai",
      prompt_version: promptVersion,
    });
  });
  return [...writes.values()];
}
