import Link from "next/link";

type Props = {
  /** 「予定を追加」「予定を変更」。省略したら「予定を追加」 */
  title?: string;
  /** 「カレンダー」に戻るときのリンク先。省略したら /calendar */
  backHref?: string;
};

// 上の部分（カレンダーに戻る・タイトル）
export default function EventFormHeader({ title = "予定を追加", backHref = "/calendar" }: Props) {
  return (
    <header className="grid grid-cols-3 items-center">
      <Link href={backHref} className="flex items-center gap-1 text-sm font-bold text-teal-700">
        <span aria-hidden>‹</span> カレンダー
      </Link>
      <h1 className="text-center font-bold">{title}</h1>
      <span />
    </header>
  );
}
