type Props = {
  /** 考え中の顔（目を閉じて、頭の上に「…」） */
  thinking?: boolean;
  /** 大きさ（px） */
  size?: number;
};

// アドバイスを話すキャラクター（ブタの貯金箱）。外の画像は使わず SVG で描く
export default function CharacterIcon({ thinking = false, size = 64 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      {/* 足 */}
      <rect x="18" y="48" width="7" height="9" rx="3" fill="#f472b6" />
      <rect x="39" y="48" width="7" height="9" rx="3" fill="#f472b6" />
      {/* 耳 */}
      <path d="M17 19 L14 7 L27 14 Z" fill="#f472b6" />
      <path d="M47 19 L50 7 L37 14 Z" fill="#f472b6" />
      {/* 体 */}
      <ellipse cx="32" cy="34" rx="22" ry="19" fill="#f9a8d4" />
      {/* お金を入れる口 */}
      <rect x="26" y="16" width="12" height="3" rx="1.5" fill="#be185d" />
      {/* 目 */}
      {thinking ? (
        <>
          <path d="M20 29 q3 2 6 0" stroke="#831843" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M38 29 q3 2 6 0" stroke="#831843" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="23" cy="29" r="2.6" fill="#831843" />
          <circle cx="41" cy="29" r="2.6" fill="#831843" />
          <circle cx="24" cy="28" r="0.9" fill="#fff" />
          <circle cx="42" cy="28" r="0.9" fill="#fff" />
        </>
      )}
      {/* ほっぺ */}
      <circle cx="16" cy="37" r="3" fill="#f472b6" opacity="0.7" />
      <circle cx="48" cy="37" r="3" fill="#f472b6" opacity="0.7" />
      {/* 鼻 */}
      <ellipse cx="32" cy="38" rx="7" ry="5" fill="#f472b6" />
      <ellipse cx="29.5" cy="38" rx="1.4" ry="2" fill="#9d174d" />
      <ellipse cx="34.5" cy="38" rx="1.4" ry="2" fill="#9d174d" />
      {/* 口 */}
      {!thinking && (
        <path d="M28 45 q4 3 8 0" stroke="#831843" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      )}
      {/* 考え中の「…」 */}
      {thinking && (
        <g fill="#a1a1aa">
          <circle cx="50" cy="4" r="1.6" />
          <circle cx="55" cy="4" r="1.6" />
          <circle cx="60" cy="4" r="1.6" />
        </g>
      )}
    </svg>
  );
}
