import type { ReactNode } from "react";

type Props = {
  /** アイコンの色（"#0f766e" の形）。丸の地は、この色を薄くして塗る */
  color: string;
  /** 中に入れるアイコン（線の SVG。色は currentColor で描く） */
  children: ReactNode;
};

// 見出しの頭に付ける、色つきの丸のアイコン
export default function IconBadge({ color, children }: Props) {
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
      style={{ color, backgroundColor: `${color}1f` }}
      aria-hidden
    >
      {children}
    </span>
  );
}
