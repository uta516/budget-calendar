// お試しモード（#60）：ログインせずに見本データで使ってみる（Supabase の匿名ログイン）
// "use client" のコンポーネントから呼ぶ

import { getSupabase } from "./helpers";

/**
 * お試しを始める：匿名ログインし、サーバー（/api/trial/start）で見本データを入れる（有料版にもする）。
 * 成功したらホームへ移動してよい。失敗したら日本語のメッセージの Error を投げる
 */
export async function startTrial(): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    // 回数の上限（429）など
    throw new Error(
      error.status === 429
        ? "お試しを始める人が多いため、少し待ってからもう一度お試しください"
        : "お試しを始められませんでした。もう一度お試しください",
      { cause: error },
    );
  }

  let res: Response;
  try {
    res = await fetch("/api/trial/start", { method: "POST" });
  } catch (e) {
    throw new Error("見本データを入れられませんでした（通信エラー）。もう一度お試しください", { cause: e });
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "見本データを入れられませんでした。もう一度お試しください");
  }
}

/** お試し中（匿名ログイン）か。ログインしていなければ false */
export async function getTrialStatus(): Promise<boolean> {
  const { data } = await getSupabase().auth.getUser();
  return data.user?.is_anonymous === true;
}

/**
 * お試しをやめる（ログアウトする）。このあと、呼んだ側でログイン画面へ移動する。
 * お試しのデータは残り、発表後にまとめて消す（docs/data-functions.md の「お試しモード」）
 */
export async function endTrial(): Promise<void> {
  const { error } = await getSupabase().auth.signOut();
  if (error) throw new Error("お試しをやめられませんでした。もう一度お試しください", { cause: error });
}
