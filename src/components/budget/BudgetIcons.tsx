import type { ReactNode } from "react";
import IconBadge from "@/components/IconBadge";
import KindIcon from "@/components/event/KindIcon";
import { KIND_STYLES } from "@/components/calendar/eventKinds";
import type { EventKind } from "@/lib/supabase";

const SIZE = 18;

/** 線の SVG（大きさ・線の太さはタブや設定のアイコンとそろえる） */
function LineIcon({ children }: { children: ReactNode }) {
  return (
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
      {children}
    </svg>
  );
}

/** 交通費の色（予定の種類には無いので、ほかと区別できる水色） */
const TRAIN_COLOR = "#0891b2"; // cyan-600

/** 初期のカテゴリ名 → 予定の種類のアイコン。名前が違うカテゴリは「その他」の点3つ */
const CATEGORY_KINDS: Record<string, EventKind> = {
  食費: "meal",
  "遊び・飲み会": "drink",
  旅行: "trip",
  その他: "other",
};

// カテゴリの行の頭に付ける、色つきの丸のアイコン（カテゴリの名前で決める）
export function CategoryIcon({ name }: { name: string }) {
  if (name === "交通費") {
    return (
      <IconBadge color={TRAIN_COLOR}>
        {/* 電車 */}
        <LineIcon>
          <rect x="5" y="3" width="14" height="14" rx="3" />
          <path d="M5 10h14" />
          <circle cx="9" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="15" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
          <path d="M8.5 17 6.5 21M15.5 17l2 4" />
        </LineIcon>
      </IconBadge>
    );
  }
  const kind = CATEGORY_KINDS[name] ?? "other";
  return (
    <IconBadge color={KIND_STYLES[kind].color}>
      <KindIcon kind={kind} color="currentColor" size={SIZE} />
    </IconBadge>
  );
}

// 「今月あと使える」のコイン（マイナスのときは赤）
export function CoinIcon({ negative = false }: { negative?: boolean }) {
  return (
    <IconBadge color={negative ? "#dc2626" : "#0f766e"}>
      <LineIcon>
        <circle cx="12" cy="12" r="9" />
        <path d="M9 7.5l3 4 3-4M12 11.5V17M9.5 12.5h5M9.5 15h5" />
      </LineIcon>
    </IconBadge>
  );
}
