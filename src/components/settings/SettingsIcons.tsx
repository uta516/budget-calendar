import IconBadge from "@/components/IconBadge";
import KindIcon from "@/components/event/KindIcon";

export type SettingsIconName =
  | "plan"
  | "income"
  | "job"
  | "fixedCost"
  | "commitment"
  | "bigExpense"
  | "goal"
  | "account";

/** 設定のカードごとの色（予定の種類の色・アプリの緑にそろえる） */
const COLORS: Record<SettingsIconName, string> = {
  plan: "#f59e0b", // amber-500（食事と同じ）
  income: "#10b981", // emerald-500（バイト先の緑と区別する）
  job: "#0f766e", // teal-700（バイトと同じ）
  fixedCost: "#2563eb", // blue-600（旅行と同じ）
  commitment: "#db2777", // pink-600（買い物と同じ）
  bigExpense: "#ea580c", // orange-600（飲み会と同じ）
  goal: "#0f766e", // teal-700（アプリの緑）
  account: "#71717a", // zinc-500（その他と同じ）
};

const PATHS: Record<Exclude<SettingsIconName, "job">, React.ReactNode> = {
  // 星
  plan: <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9Z" />,
  // 財布
  income: (
    <>
      <rect x="3" y="6.5" width="18" height="13" rx="2.5" />
      <path d="M5.5 6.5 15 3.8a1.5 1.5 0 0 1 1.9 1.4v1.3" />
      <path d="M21 11h-4a2 2 0 0 0 0 4h4" />
      <circle cx="17" cy="13" r="0.6" fill="currentColor" />
    </>
  ),
  // 家
  fixedCost: (
    <>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6 9v10.5h12V9" />
      <path d="M10 19.5v-5h4v5" />
    </>
  ),
  // ハート
  commitment: (
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />
  ),
  // ビックリマーク
  bigExpense: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5" />
      <circle cx="12" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  // 旗
  goal: (
    <>
      <path d="M5.5 21V4" />
      <path d="M5.5 4.5h11l-2.5 4 2.5 4h-11" />
    </>
  ),
  // 人
  account: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
};

const SIZE = 18;

// 設定のカードの見出しに付ける、色つきの丸のアイコン
export function SettingsIcon({ name }: { name: SettingsIconName }) {
  return (
    <IconBadge color={COLORS[name]}>
      {name === "job" ? (
        // バイト先は、予定の種類のバイトと同じかばん
        <KindIcon kind="work" color="currentColor" size={SIZE} />
      ) : (
        <svg
          width={SIZE}
          height={SIZE}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {PATHS[name]}
        </svg>
      )}
    </IconBadge>
  );
}

// アイコン付きの見出し（設定のカードで共通）
export function CardTitle({ icon, children }: { icon: SettingsIconName; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 font-bold">
      <SettingsIcon name={icon} />
      {children}
    </h2>
  );
}
