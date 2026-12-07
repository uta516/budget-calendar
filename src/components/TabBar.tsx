"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getHomeSummary } from "@/lib/summary";

type Tab = {
  href: "/" | "/calendar" | "/record" | "/budget" | "/settings";
  label: string;
  icon: React.ReactNode;
};

const iconProps = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const tabs: Tab[] = [
  {
    href: "/",
    label: "ホーム",
    icon: (
      <svg {...iconProps}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9v11h5v-6h4v6h5V9" />
      </svg>
    ),
  },
  {
    href: "/calendar",
    label: "カレンダー",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </svg>
    ),
  },
  {
    href: "/record",
    label: "記録",
    icon: (
      <svg {...iconProps}>
        {/* えんぴつ */}
        <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
        <path d="M13.5 8.5l3 3" />
      </svg>
    ),
  },
  {
    href: "/budget",
    label: "予算",
    icon: (
      <svg {...iconProps}>
        <path d="M6 4l6 8 6-8M12 12v8M7 13h10M7 17h10" />
      </svg>
    ),
  },
  {
    href: "/settings",
    label: "設定",
    icon: (
      <svg {...iconProps}>
        {/* 歯車：まわりに歯が8つ、真ん中に丸い穴 */}
        <path d="M10.14 5.05L10.5 2.52h3l.36 2.53A7.2 7.2 0 0 1 15.6 5.76l2.04-1.53 2.13 2.13-1.53 2.04A7.2 7.2 0 0 1 18.95 10.14l2.53.36v3l-2.53.36A7.2 7.2 0 0 1 18.24 15.6l1.53 2.04-2.13 2.13-2.04-1.53A7.2 7.2 0 0 1 13.86 18.95l-.36 2.53h-3l-.36-2.53A7.2 7.2 0 0 1 8.4 18.24l-2.04 1.53-2.13-2.13 1.53-2.04A7.2 7.2 0 0 1 5.05 13.86l-2.53-.36v-3l2.53-.36A7.2 7.2 0 0 1 5.76 8.4L4.23 6.36l2.13-2.13L8.4 5.76A7.2 7.2 0 0 1 10.14 5.05Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    ),
  },
];

// ログイン画面ではタブバーを出さない
const hiddenPaths = ["/login"];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * 記録し忘れた予定（記録していない過ぎた予定）の件数。読めなければ 0（印を出さないだけ）。
 * getHomeSummary は重いので、最初に1回と、記録の画面からほかの画面に移ったとき（記録して件数が変わるため）だけ読む
 */
function useMissedCount(pathname: string, hidden: boolean): number {
  const [count, setCount] = useState(0);
  const prevPath = useRef<string | null>(null);

  useEffect(() => {
    const prev = prevPath.current;
    prevPath.current = pathname;
    if (hidden) return;
    const leftRecord = prev !== null && prev.startsWith("/record") && !pathname.startsWith("/record");
    if (prev !== null && !leftRecord) return;
    let ignore = false;
    getHomeSummary()
      .then((home) => {
        if (!ignore) setCount(home.estimatedSpent.count);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [pathname, hidden]);

  return hidden ? 0 : count;
}

// 画面の下に固定するタブバー（ホーム・カレンダー・記録・予算・設定）
export default function TabBar() {
  const pathname = usePathname();
  const hidden = hiddenPaths.includes(pathname);
  const missedCount = useMissedCount(pathname, hidden);

  if (hidden) return null;

  return (
    <nav
      aria-label="メインメニュー"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex h-16 max-w-md">
        {tabs.map((tab) => {
          const active = isActive(pathname, tab.href);
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-1 text-xs transition-colors ${
                  active
                    ? "font-bold text-teal-700"
                    : "text-zinc-500 hover:text-zinc-700"
                }`}
              >
                <span className="relative">
                  {tab.icon}
                  {tab.href === "/record" && missedCount > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold leading-none text-white">
                      {missedCount > 99 ? "99+" : missedCount}
                    </span>
                  )}
                </span>
                <span>{tab.label}</span>
                {tab.href === "/record" && missedCount > 0 && (
                  <span className="sr-only">（記録し忘れた予定 {missedCount}件）</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
