// Google から同期したバイト（work）の予定に、自動で付けるバイト先を決める（#58。DB に触らない。テストしやすいように分けてある）
// vitest から読めるように、"@/" を使わずに書く

export type JobCandidate = { id: number; name: string };

/**
 * 見比べるための形にする：全角・半角をそろえ（NFKC。"ｶﾌｪ" → "カフェ"、"ＡＢＣ" → "ABC"）、
 * 大文字・小文字を区別せず、前後の空白を取る
 */
function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase().trim();
}

/**
 * タイトルの中から、名前が入っているバイト先を探す（2つ以上なら名前の長いほう、同じ長さなら先に登録したほう）。
 * shortNameRule が true なら、1文字の名前は「タイトル全体がその名前」のときだけあてはまる
 * （「塾」で登録していても「塾長と面談」はあてはまらない）
 */
function matchJob(
  title: string,
  jobs: readonly JobCandidate[],
  shortNameRule: boolean,
): JobCandidate | null {
  const normalizedTitle = normalize(title);
  let best: { job: JobCandidate; length: number } | null = null;
  for (const job of jobs) {
    const name = normalize(job.name);
    if (name === "") continue;
    const hit =
      shortNameRule && [...name].length < MIN_PARTIAL_MATCH_LENGTH
        ? normalizedTitle === name
        : normalizedTitle.includes(name);
    if (hit && (!best || name.length > best.length)) best = { job, length: name.length };
  }
  return best?.job ?? null;
}

/** タイトルの一部として名前を探すのは、この文字数以上の名前だけ（それより短い名前は、タイトル全体と同じときだけ） */
export const MIN_PARTIAL_MATCH_LENGTH = 2;

/**
 * Google から新しく入る予定のタイトルに、登録したバイト先の名前が入っているか（入っていればそのバイト先の id）。
 * 予定をバイト（work）にするかを決めるのに使うので、まぎれないように、1文字の名前はタイトル全体がその名前のときだけあてはまる
 */
export function findJobInTitle(title: string, jobs: readonly JobCandidate[]): number | null {
  return matchJob(title, jobs, true)?.id ?? null;
}

/**
 * バイト（work）と決まった予定に付けるバイト先を、タイトルから決める。jobs は登録した順（id の小さい順）で渡す。
 * - タイトルにバイト先の名前が入っていれば、そのバイト先（2つ以上なら名前の長いほう、同じ長さなら先に登録したほう）。
 *   すでにバイトと決まっているので、1文字の名前でも部分一致で探す（「塾バイト」→ 塾）
 * - どれも入っていなければ、最初に登録したバイト先
 * - バイト先が1つも無ければ null（付けない）
 * 全角・半角、大文字・小文字、前後の空白は区別しない
 */
export function pickJobForTitle(title: string, jobs: readonly JobCandidate[]): number | null {
  if (jobs.length === 0) return null;
  return (matchJob(title, jobs, false) ?? jobs[0]).id;
}
