import TrialBadge from "./TrialBadge";

type Props = {
  /** "2026-11-12" */
  today: string;
  /** "木" */
  weekday: string;
};

// ホームの上の部分（日付・タイトル）。設定へは下のタブから行く
export default function HomeHeader({ today, weekday }: Props) {
  const [, m, d] = today.split("-");

  return (
    <header>
      <p className="text-xs text-zinc-500">
        {Number(m)}月{Number(d)}日（{weekday}）
      </p>
      <h1 className="mt-1 text-2xl font-bold">今週のお金</h1>
      <TrialBadge />
    </header>
  );
}
