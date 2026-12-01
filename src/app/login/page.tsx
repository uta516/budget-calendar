"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { startTrial } from "@/lib/supabase";
import LoginHero from "@/components/login/LoginHero";
import GoogleLoginButton from "@/components/login/GoogleLoginButton";
import TrialLoginButton from "@/components/login/TrialLoginButton";
import LoginError from "@/components/login/LoginError";

export default function LoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [trialLoading, setTrialLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithGoogle() {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        scopes: "https://www.googleapis.com/auth/calendar.events",
        queryParams: { access_type: "offline", prompt: "consent" },
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    // 成功時は Google の画面へ移動するので、ここに来るのは失敗時だけ
    if (error) {
      setError("ログインを開始できませんでした。もう一度お試しください。");
      setLoading(false);
    }
  }

  // お試し（#60）：匿名ログインして見本データを入れ、ホームへ
  async function tryWithoutLogin() {
    setTrialLoading(true);
    setError(null);
    try {
      await startTrial();
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setTrialLoading(false);
    }
  }

  const busy = loading || trialLoading;

  return (
    <main className="flex flex-1 flex-col bg-gradient-to-b from-teal-50 to-zinc-100">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-between px-6 pb-10 pt-24">
        <LoginHero />
        <div className="mt-16 space-y-3">
          <GoogleLoginButton loading={loading} onClick={signInWithGoogle} />
          <TrialLoginButton loading={trialLoading} disabled={busy} onClick={tryWithoutLogin} />
          <LoginError message={error} />
          <p className="text-center text-xs leading-relaxed text-zinc-500">
            Googleカレンダーの予定を読み込むために、
            <br />
            カレンダーへのアクセスを許可してください
          </p>
          <p className="text-center text-xs leading-relaxed text-zinc-500">
            お試しは見本のデータで動きます（Googleカレンダーとはつながりません）
          </p>
        </div>
      </div>
    </main>
  );
}
