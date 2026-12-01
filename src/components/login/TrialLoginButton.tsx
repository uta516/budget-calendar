type Props = {
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
};

// 「お試しで使ってみる」ボタン（Googleでログインの下に出す、控えめなボタン。#60）
export default function TrialLoginButton({ loading, disabled, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-12 w-full items-center justify-center rounded-2xl border border-teal-200 bg-white/70 text-sm font-bold text-teal-700 shadow-sm transition hover:bg-white active:scale-[0.99] disabled:opacity-60"
    >
      {loading ? "準備中…" : "お試しで使ってみる（ログインなし）"}
    </button>
  );
}
