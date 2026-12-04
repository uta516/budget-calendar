"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Tab = {
  href: "/" | "/calendar" | "/budget" | "/settings";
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

// 画面の下に固定するタブバー（ホーム・カレンダー・予算・設定）
export default function TabBar() {
  const pathname = usePathname();

  if (hiddenPaths.includes(pathname)) return null;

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
                {tab.icon}
                <span>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
