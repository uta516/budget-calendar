import type { EventKind } from "@/lib/supabase";

type Props = {
  kind: EventKind;
  /** アイコンの色（CSS の色） */
  color: string;
  /** 幅と高さ（px） */
  size?: number;
};

// 予定の種類ごとのアイコン（線の SVG。色は種類ごとの色を使う）
export default function KindIcon({ kind, color, size = 24 }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      style={{ color }}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {ICONS[kind]}
    </svg>
  );
}

const ICONS: Record<EventKind, React.ReactNode> = {
  // 飲み会：ジョッキ（泡と取っ手）
  drink: (
    <>
      <path d="M5 8.5h10V19a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 5 19Z" />
      <path d="M15 10.5h2a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2h-2" />
      <path d="M4.5 8.5a2.3 2.3 0 0 1 2.2-3.2 3 3 0 0 1 5.3-.6 2.4 2.4 0 0 1 3.5 2.1v1.7" />
      <path d="M8.5 12v5M11.5 12v5" />
    </>
  ),
  // 食事：おわんとお箸
  meal: (
    <>
      <path d="M3.5 12.5h17a8.5 7 0 0 1-17 0Z" />
      <path d="M9 20.5h6" />
      <path d="M10.5 10 17 3.5M13.5 10 20 4.5" />
    </>
  ),
  // 遊び：ゲーム機（コントローラー）
  fun: (
    <>
      <path d="M7 7.5h10a4 4 0 0 1 4 4V14a3.5 3.5 0 0 1-6.3 2.1L13.8 15h-3.6l-.9 1.1A3.5 3.5 0 0 1 3 14v-2.5a4 4 0 0 1 4-4Z" />
      <path d="M7.5 10v3.5M5.75 11.75h3.5" />
      <circle cx="15.5" cy="11" r="0.6" fill="currentColor" />
      <circle cx="17.5" cy="13" r="0.6" fill="currentColor" />
    </>
  ),
  // 旅行：飛行機
  trip: (
    <path d="M20.6 3.4c-.8-.8-2.1-.7-2.9.1l-3.4 3.4-8.6-2.6-1.9 1.9 7 4.1-3.1 3.1-2.6-.4-1.5 1.5 3.4 1.6 1.6 3.4 1.5-1.5-.4-2.6 3.1-3.1 4.1 7 1.9-1.9-2.6-8.6 3.4-3.4c.8-.8.9-2.1.1-2.9Z" />
  ),
  // 買い物：買い物袋
  shop: (
    <>
      <path d="M5.5 8.5h13l-.8 11.1a1 1 0 0 1-1 .9H7.3a1 1 0 0 1-1-.9Z" />
      <path d="M9 11V7a3 3 0 0 1 6 0v4" />
    </>
  ),
  // バイト：かばん
  work: (
    <>
      <rect x="3" y="7.5" width="18" height="12.5" rx="2" />
      <path d="M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2" />
      <path d="M3 13h18M10.5 13v1.5h3V13" />
    </>
  ),
  // その他：点3つ
  other: (
    <>
      <circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
};
