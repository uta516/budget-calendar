// Google から同期したバイト（work）の予定に、自動で付けるバイト先を決める（#58。DB に触らない。テストしやすいように分けてある）
// vitest から読めるように、"@/" を使わずに書く

export type JobCandidate = { id: number; name: string };

/**
 * タイトルから、付けるバイト先を決める。jobs は登録した順（id の小さい順）で渡す。
 * - タイトルにバイト先の名前が入っていれば、そのバイト先（2つ以上なら名前の長いほう、同じ長さなら先に登録したほう）
 * - どれも入っていなければ、最初に登録したバイト先
 * - バイト先が1つも無ければ null（付けない）
 * 名前の大文字・小文字と、前後の空白は区別しない
 */
export function pickJobForTitle(title: string, jobs: readonly JobCandidate[]): number | null {
  if (jobs.length === 0) return null;
  const normalizedTitle = title.toLowerCase();
  let best: JobCandidate | null = null;
  for (const job of jobs) {
    const name = job.name.trim().toLowerCase();
    if (name === "" || !normalizedTitle.includes(name)) continue;
    if (!best || name.length > best.name.trim().length) best = job;
  }
  return (best ?? jobs[0]).id;
}
