/**
 * Tallymoji: Fathom's custom emoji set.
 * Design rules (see docs/tallymoji.md):
 *  - 32×32 grid, 2-unit safe margin, soft rounded geometry, no outlines
 *  - Each glyph = gradient body (light top-left → saturated bottom-right)
 *    + one white highlight at ~35% opacity in the top-left + one dark "ink" detail
 *  - Palette pulls from the app tokens: hydro cyan, good green, warn amber, bad red
 */
import { useId } from "react";
import { MONO } from "@/components/tallymoji-mono";

/** Which set the app draws: "mono" (black and white, Tallymoji Mono) or "color" (the original gradients). */
export const MOJI_STYLE: "mono" | "color" = "mono";

export type MojiName =
  | "drop" | "flame" | "trophy" | "star" | "tap" | "calendar" | "bolt" | "wave"
  | "check" | "up" | "down" | "lock" | "crew" | "crown" | "party" | "rocket"
  | "hourglass" | "sunrise" | "moon" | "shield" | "target" | "bottle" | "hundred" | "sparkle" | "scoop"
  | "bed" | "dumbbell" | "shoe" | "wine" | "sun" | "coffee" | "steam" | "heart"
  | "sparkling" | "salt" | "sports" | "tea" | "milk" | "juice" | "soda" | "energy" | "leaf";

type G = (id: (k: string) => string) => React.ReactNode;

const lg = (id: string, a: string, b: string, x2 = 1, y2 = 1) => (
  <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
    <stop offset="0" stopColor={a} />
    <stop offset="1" stopColor={b} />
  </linearGradient>
);

const HL = "rgba(255,255,255,0.38)";

const glyphs: Record<Exclude<MojiName, DrinkMoji>, G> = {
  drop: (id) => (<>
    <defs>{lg(id("a"), "#9AF0FF", "#14A9D6")}</defs>
    <path d="M16 3c4.6 5.8 9.5 11.3 9.5 17A9.5 9.5 0 0 1 6.5 20C6.5 14.3 11.4 8.8 16 3z" fill={`url(#${id("a")})`} />
    <path d="M11.2 17.5c.4-2.6 2-5 3.6-7" stroke={HL} strokeWidth="2.4" strokeLinecap="round" fill="none" />
    <circle cx="11.6" cy="21.5" r="1.4" fill={HL} />
  </>),
  flame: (id) => (<>
    <defs>{lg(id("a"), "#FFC46B", "#FF4E1F", 0.3, 1)}{lg(id("b"), "#FFF3B0", "#FFC23D", 0, 1)}</defs>
    <path d="M16 2.5c1.2 4.3 4.6 6.3 6.6 9.4 3.4 5.2 2.4 15.6-6.6 15.6S5.6 20.8 8 15.2c1-2.3 2.6-3.3 3.3-5.5.9 2 1.3 3.4 2.6 3.9C13 9.3 14 5.6 16 2.5z" fill={`url(#${id("a")})`} />
    <path d="M16 14.5c2.6 2.6 4.4 4.7 4.4 7.3a4.4 4.4 0 0 1-8.8 0c0-1.9 1.1-3.1 2.1-4 .4 1 .9 1.6 1.6 1.8-.2-1.9.1-3.6.7-5.1z" fill={`url(#${id("b")})`} />
    <path d="M10.4 16.6c.5-1.3 1.3-2.2 1.9-3" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  trophy: (id) => (<>
    <defs>{lg(id("a"), "#FFE9A3", "#F2A516")}</defs>
    <path d="M9 7h-3.5v2.2A5.3 5.3 0 0 0 10 14.5M23 7h3.5v2.2a5.3 5.3 0 0 1-4.5 5.3" stroke="#E5A021" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <path d="M8.5 4.5h15V11a7.5 7.5 0 0 1-15 0z" fill={`url(#${id("a")})`} />
    <rect x="14" y="18" width="4" height="4.5" fill="#D08A12" />
    <rect x="9.5" y="22.5" width="13" height="5" rx="1.6" fill="#B8720B" />
    <rect x="12.5" y="24.3" width="7" height="1.4" rx=".7" fill="#FFE3A0" opacity=".8" />
    <path d="M11.6 7.5v3.6" stroke={HL} strokeWidth="2.2" strokeLinecap="round" />
  </>),
  star: (id) => (<>
    <defs>{lg(id("a"), "#FFF0A0", "#FFAE1A")}</defs>
    <path d="m16 3.2 3.7 7.6 8.3 1.2-6 5.9 1.4 8.3L16 22.3l-7.4 3.9L10 17.9l-6-5.9 8.3-1.2z" fill={`url(#${id("a")})`} strokeLinejoin="round" />
    <path d="m11.5 12.8 2.6-.4 1.3-2.6" stroke={HL} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  tap: (id) => (<>
    <defs>{lg(id("a"), "#9AF0FF", "#14A9D6")}</defs>
    <rect x="9" y="9" width="11" height="20" rx="3.2" fill={`url(#${id("a")})`} />
    <rect x="11" y="5" width="7" height="4.5" rx="1.4" fill="#0E7FA3" />
    <rect x="11.5" y="16" width="6" height="6" rx="1.6" fill="#05313F" opacity=".85" />
    <path d="M22.5 9.5a6 6 0 0 1 0 8M25.5 6.5a10.5 10.5 0 0 1 0 14" stroke="#2FD3F0" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    <path d="M11.4 12v2" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  calendar: (id) => (<>
    <defs>{lg(id("a"), "#FFFFFF", "#D9E0E6")}{lg(id("b"), "#6CF5A6", "#17C266")}</defs>
    <rect x="4.5" y="6" width="23" height="22" rx="4" fill={`url(#${id("a")})`} />
    <path d="M4.5 10a4 4 0 0 1 4-4h15a4 4 0 0 1 4 4v2.5h-23z" fill={`url(#${id("b")})`} />
    <rect x="10" y="3.5" width="2.6" height="5.5" rx="1.3" fill="#2A3036" /><rect x="19.4" y="3.5" width="2.6" height="5.5" rx="1.3" fill="#2A3036" />
    <path d="m11.5 20 3 3 6-6.2" stroke="#16A85A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  bolt: (id) => (<>
    <defs>{lg(id("a"), "#FFF3A6", "#FFB800")}</defs>
    <path d="M18.5 2.5 6.5 18h8l-1.5 11.5L25.5 13h-8.2z" fill={`url(#${id("a")})`} strokeLinejoin="round" />
    <path d="m15.6 7.2-4.5 6.2" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  wave: (id) => (<>
    <defs>{lg(id("a"), "#8BEBFF", "#1197C9", 0, 1)}</defs>
    <path d="M3 17c3-4.2 6.4-6.8 10.4-6.8 4.8 0 6.1 4.6 10 4.6 2 0 3.6-.9 5.6-2.4V27a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill={`url(#${id("a")})`} />
    <path d="M13.4 10.2c2.6-.2 4.3 1.3 4.2 3.2-2.2.4-3.6-.5-4.2-3.2z" fill="#FFFFFF" opacity=".9" />
    <path d="M3 23.5c2.8-2 5.2-2 8 0s5.2 2 8 0 5.2-2 8 0" stroke="#E6FBFF" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".7" />
  </>),
  check: (id) => (<>
    <defs>{lg(id("a"), "#7BF7B0", "#12B85C")}</defs>
    <circle cx="16" cy="16" r="13" fill={`url(#${id("a")})`} />
    <path d="m10 16.5 4 4 8-8.5" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M8.4 11.2a9 9 0 0 1 3.4-3.6" stroke={HL} strokeWidth="2.2" strokeLinecap="round" />
  </>),
  up: (id) => (<>
    <defs>{lg(id("a"), "#7BF7B0", "#12B85C")}</defs>
    <circle cx="16" cy="16" r="13" fill={`url(#${id("a")})`} />
    <path d="M9.5 20 14 15.5l3 3 5.5-6M18 12.5h4.5V17" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  down: (id) => (<>
    <defs>{lg(id("a"), "#FF9A8F", "#E8384A")}</defs>
    <circle cx="16" cy="16" r="13" fill={`url(#${id("a")})`} />
    <path d="M9.5 12 14 16.5l3-3 5.5 6M18 19.5h4.5V15" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  lock: (id) => (<>
    <defs>{lg(id("a"), "#9AA3AC", "#4C545C")}</defs>
    <path d="M10.5 14V10a5.5 5.5 0 0 1 11 0v4" stroke="#7A838C" strokeWidth="3" fill="none" />
    <rect x="6.5" y="13.5" width="19" height="15" rx="4" fill={`url(#${id("a")})`} />
    <circle cx="16" cy="20" r="2.2" fill="#23282D" /><rect x="15" y="20.5" width="2" height="4" rx="1" fill="#23282D" />
    <path d="M9.6 17v2.4" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  crew: (id) => (<>
    <defs>{lg(id("a"), "#9AF0FF", "#14A9D6")}{lg(id("b"), "#B7C3FF", "#5B6CF0")}</defs>
    <circle cx="21.5" cy="10.5" r="4.5" fill={`url(#${id("b")})`} />
    <path d="M14 26.5c0-5 3.4-8 7.5-8s7.5 3 7.5 8z" fill={`url(#${id("b")})`} />
    <circle cx="12" cy="11" r="5" fill={`url(#${id("a")})`} />
    <path d="M3 28c0-5.6 4-9 9-9s9 3.4 9 9z" fill={`url(#${id("a")})`} />
    <circle cx="10.4" cy="9.4" r="1.4" fill={HL} />
  </>),
  crown: (id) => (<>
    <defs>{lg(id("a"), "#FFEBA0", "#F2A516")}</defs>
    <path d="M4 10.5 10 16l6-9 6 9 6-5.5-2.2 14.5H6.2z" fill={`url(#${id("a")})`} strokeLinejoin="round" />
    <rect x="6.2" y="23" width="19.6" height="3.5" rx="1.2" fill="#C98510" />
    <circle cx="16" cy="18.5" r="2" fill="#2FD3F0" /><circle cx="4" cy="10.5" r="1.8" fill="#FFE08A" /><circle cx="28" cy="10.5" r="1.8" fill="#FFE08A" /><circle cx="16" cy="6.5" r="1.8" fill="#FFE08A" />
    <path d="M9.4 18.4 8.8 21" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  party: (id) => (<>
    <defs>{lg(id("a"), "#FFD36B", "#FF7A2F")}</defs>
    <path d="M4 28.5 10 9l13 13z" fill={`url(#${id("a")})`} strokeLinejoin="round" />
    <path d="m7.2 18.3 6.2 6.2M8.8 13.4l9.6 9.6" stroke="#FFF3D0" strokeWidth="2" opacity=".8" />
    <circle cx="20" cy="6" r="1.8" fill="#2FD3F0" /><circle cx="27" cy="12" r="1.8" fill="#22E07A" /><circle cx="25.5" cy="4.5" r="1.3" fill="#FF5A9E" />
    <path d="M15 4.5c1 1.4 1 2.8 0 4.2M24 17.5c1.4-1 2.8-1 4.2 0" stroke="#FFC83D" strokeWidth="2" strokeLinecap="round" fill="none" />
    <path d="m19.5 11.5 2-2.5" stroke="#B48CFF" strokeWidth="2.2" strokeLinecap="round" />
  </>),
  rocket: (id) => (<>
    <defs>{lg(id("a"), "#FFFFFF", "#C9D3DC")}{lg(id("b"), "#FFE27A", "#FF6A1F", 0, 1)}</defs>
    <path d="M10.5 22.5c-1.6 1.6-2 4.4-2 6 1.6 0 4.4-.4 6-2z" fill={`url(#${id("b")})`} />
    <path d="M9 17.5 5 17l4.5-5.5H14zM14.5 23l.5 4 5.5-4.5V18z" fill="#FF5A5F" />
    <path d="M27.5 4.5c-7.5-.5-13 4-16.5 12l4 4c8-3.5 12.5-9 12.5-16z" fill={`url(#${id("a")})`} />
    <circle cx="20" cy="12" r="2.8" fill="#2FD3F0" stroke="#4A5560" strokeWidth="1.4" />
  </>),
  hourglass: (id) => (<>
    <defs>{lg(id("a"), "#FFE59A", "#FFB21A", 0, 1)}</defs>
    <rect x="7" y="3.5" width="18" height="3" rx="1.5" fill="#8A6A2E" /><rect x="7" y="25.5" width="18" height="3" rx="1.5" fill="#8A6A2E" />
    <path d="M9 6.5h14c0 5-4 7-5 9.5 1 2.5 5 4.5 5 9.5H9c0-5 4-7 5-9.5-1-2.5-5-4.5-5-9.5z" fill="rgba(255,255,255,0.16)" />
    <path d="M12 10h8c-1 2-3 3.2-4 4.6-1-1.4-3-2.6-4-4.6zM10.5 25.5c.5-3 3.5-4.6 5.5-5.2 2 .6 5 2.2 5.5 5.2z" fill={`url(#${id("a")})`} />
  </>),
  sunrise: (id) => (<>
    <defs>{lg(id("a"), "#FFE88A", "#FF8A2F", 0, 1)}</defs>
    <path d="M7 21a9 9 0 0 1 18 0z" fill={`url(#${id("a")})`} />
    <path d="M16 5.5v3.5M6.2 9.6l2.4 2.4M25.8 9.6l-2.4 2.4M2.5 17h3M26.5 17h3" stroke="#FFC23D" strokeWidth="2.2" strokeLinecap="round" />
    <rect x="3" y="22.5" width="26" height="2.6" rx="1.3" fill="#2FD3F0" /><rect x="8" y="26.5" width="16" height="2.4" rx="1.2" fill="#2FD3F0" opacity=".55" />
  </>),
  moon: (id) => (<>
    <defs>{lg(id("a"), "#E4E0FF", "#8F86F5")}</defs>
    <path d="M20.5 4.2A12 12 0 1 0 27.8 21 9.6 9.6 0 0 1 20.5 4.2z" fill={`url(#${id("a")})`} />
    <circle cx="12.5" cy="15" r="1.8" fill="#6F66D6" opacity=".55" /><circle cx="16.5" cy="22" r="1.2" fill="#6F66D6" opacity=".55" />
    <path d="M24 6.5h3M25.5 5v3" stroke="#FFE27A" strokeWidth="1.8" strokeLinecap="round" />
  </>),
  shield: (id) => (<>
    <defs>{lg(id("a"), "#7BF7B0", "#12A857")}</defs>
    <path d="M16 3 5.5 6.8v7.7c0 6.7 4.5 11.5 10.5 14 6-2.5 10.5-7.3 10.5-14V6.8z" fill={`url(#${id("a")})`} />
    <path d="m11 15.8 3.5 3.5 6.8-7" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M9 9.5v3.2" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  heart: (id) => (<>
    <defs>{lg(id("a"), "#FF9FB2", "#F0365A")}</defs>
    <path d="M16 27.5C9.5 23 4 18.2 4 12.2 4 8.3 7 5.5 10.6 5.5c2.3 0 4.2 1.2 5.4 3 1.2-1.8 3.1-3 5.4-3C25 5.5 28 8.3 28 12.2c0 6-5.5 10.8-12 15.3z" fill={`url(#${id("a")})`} />
    <path d="M9 11.2c.3-1.6 1.4-2.6 2.8-2.9" stroke={HL} strokeWidth="2.2" strokeLinecap="round" fill="none" />
    <path d="M9.5 16.5h3.2l1.6-3 2.6 6 1.6-3h4" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  target: () => (<>
    <circle cx="15" cy="17" r="12" fill="#FF5A5F" /><circle cx="15" cy="17" r="8.4" fill="#FFFFFF" /><circle cx="15" cy="17" r="4.8" fill="#FF5A5F" />
    <path d="m15 17 11-11" stroke="#2A3036" strokeWidth="2.2" strokeLinecap="round" />
    <path d="m23 4.5 3 1.5 1.5 3" stroke="#2FD3F0" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  bottle: (id) => (<>
    <defs>{lg(id("a"), "#9AF0FF", "#14A9D6")}</defs>
    <rect x="12" y="2.5" width="8" height="4" rx="1.4" fill="#2A3036" />
    <path d="M12 6.5h8l2.5 4v15.5a3.5 3.5 0 0 1-3.5 3.5h-6A3.5 3.5 0 0 1 9.5 26V10.5z" fill={`url(#${id("a")})`} />
    <rect x="9.5" y="13" width="13" height="6" fill="#05313F" opacity=".85" />
    <path d="M14.5 15.2h3" stroke="#2FD3F0" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M12.3 21.5v3.5" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  hundred: (id) => (<>
    <defs>{lg(id("a"), "#FF9A8F", "#E8384A")}</defs>
    <text x="16" y="21" textAnchor="middle" fontFamily="var(--font-barlow), sans-serif" fontWeight="700" fontSize="15" fill={`url(#${id("a")})`} letterSpacing="-0.5">100</text>
    <path d="M5.5 24.5h21M8.5 27.5h15" stroke={`url(#${id("a")})`} strokeWidth="2.2" strokeLinecap="round" />
  </>),
  scoop: (id) => (<>
    <defs>{lg(id("a"), "#F4F7FA", "#A9B7C6")}{lg(id("b"), "#FFE0A3", "#F5A524")}</defs>
    <path d="M4 13.5h15a7.5 7.5 0 0 1-15 0z" fill={`url(#${id("b")})`} />
    <path d="M19 15.5l8.5-6" stroke="#5B6774" strokeWidth="3" strokeLinecap="round" />
    <path d="M6 12.5c1.5-3 4-4.5 5.5-4.5s4 1.5 5.5 4.5z" fill={`url(#${id("a")})`} />
    <path d="M9.5 10.8c.7-.9 1.4-1.3 2-1.3" stroke={HL} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M8 24.5h7" stroke="#3B2A0A" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
  </>),
  sparkle: (id) => (<>
    <defs>{lg(id("a"), "#C9F6FF", "#2FD3F0")}</defs>
    <path d="M13 4c.9 5.6 2.9 7.6 8.5 8.5-5.6.9-7.6 2.9-8.5 8.5-.9-5.6-2.9-7.6-8.5-8.5C10.1 11.6 12.1 9.6 13 4z" fill={`url(#${id("a")})`} />
    <path d="M23.5 17.5c.5 3 1.5 4 4.5 4.5-3 .5-4 1.5-4.5 4.5-.5-3-1.5-4-4.5-4.5 3-.5 4-1.5 4.5-4.5z" fill="#FFE27A" />
  </>),
  bed: (id) => (<>
    <defs>{lg(id("a"), "#E4E0FF", "#8F86F5")}{lg(id("b"), "#FFFFFF", "#D9E2EC", 0, 1)}</defs>
    {/* frame + mattress */}
    <path d="M3.5 9.5v17M28.5 18v8.5" stroke="#6F66D6" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M3.5 17.5h25V22h-25z" fill={`url(#${id("a")})`} />
    {/* pillow */}
    <path d="M5.5 14.8c0-2 1.4-3.3 3.4-3.3h4.2c2 0 3.4 1.3 3.4 3.3v2.7h-11z" fill={`url(#${id("b")})`} />
    {/* blanket fold */}
    <path d="M16.5 17.5c0-2.4 1.9-4 4.3-4h3.9c2.1 0 3.8 1.7 3.8 3.8v.2z" fill="#B4ACFA" />
    <path d="M7.5 13.3h3.5" stroke={HL} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M22 6.5h3.5l-3.5 3.5h3.5" stroke="#FFE27A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  dumbbell: (id) => (<>
    <defs>{lg(id("a"), "#9AF0FF", "#14A9D6")}{lg(id("b"), "#E8EEF4", "#9AA9B8", 0, 1)}</defs>
    <rect x="9" y="14.2" width="14" height="3.6" rx="1.8" fill={`url(#${id("b")})`} />
    <rect x="4.5" y="9" width="5.5" height="14" rx="2.2" fill={`url(#${id("a")})`} />
    <rect x="22" y="9" width="5.5" height="14" rx="2.2" fill={`url(#${id("a")})`} />
    <rect x="1.8" y="12" width="3.2" height="8" rx="1.4" fill="#1197C9" />
    <rect x="27" y="12" width="3.2" height="8" rx="1.4" fill="#1197C9" />
    <path d="M6.6 11.5v3.5M24.1 11.5v3.5" stroke={HL} strokeWidth="1.6" strokeLinecap="round" />
  </>),
  shoe: (id) => (<>
    <defs>{lg(id("a"), "#7BF7B0", "#12A857")}</defs>
    {/* sole */}
    <path d="M3 22.5h24.5c1.4 0 2.5 1.1 2.5 2.5s-1.1 2.5-2.5 2.5H5.5A2.5 2.5 0 0 1 3 25z" fill="#2A3036" opacity=".85" />
    {/* upper */}
    <path d="M3 22.5V10.5c0-1 .8-1.8 1.8-1.8h3.4c.8 3 2.6 4.5 5 4.5l2.3-.6c3 3.6 7.6 5.6 11.4 6.4 1.9.4 3.1 1.8 3.1 3.5z" fill={`url(#${id("a")})`} />
    {/* laces */}
    <path d="M12.5 14.5l2-1.6M15.5 16.4l2-1.6M18.5 18l2-1.6" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M5.5 11.5v6" stroke={HL} strokeWidth="1.8" strokeLinecap="round" />
  </>),
  wine: (id) => (<>
    <defs>{lg(id("a"), "#FF9BB0", "#C2185B", 0, 1)}{lg(id("b"), "#F4F7FA", "#C5D0DB", 0, 1)}</defs>
    {/* bowl, wine, stem, foot */}
    <path d="M8.5 3.5h15c.6 4.3.4 8.6-1.6 11.6A7 7 0 0 1 16 18.5a7 7 0 0 1-5.9-3.4C8.1 12.1 7.9 7.8 8.5 3.5z" fill={`url(#${id("b")})`} />
    <path d="M8.9 9h14.2c-.2 2.3-.7 4.4-1.7 6A6.4 6.4 0 0 1 16 18a6.4 6.4 0 0 1-5.4-3c-1-1.6-1.5-3.7-1.7-6z" fill={`url(#${id("a")})`} />
    <path d="M16 18.5v7" stroke="#C5D0DB" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M10.5 28h11" stroke="#9AA9B8" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M11 5.5c-.2 1.6-.2 3.2.1 4.6" stroke={HL} strokeWidth="1.8" strokeLinecap="round" />
  </>),
  sun: (id) => (<>
    <defs>{lg(id("a"), "#FFE88A", "#FF8A2F")}</defs>
    <path d="M16 2.5v3.2M16 26.3v3.2M2.5 16h3.2M26.3 16h3.2M6.5 6.5l2.3 2.3M23.2 23.2l2.3 2.3M25.5 6.5l-2.3 2.3M8.8 23.2l-2.3 2.3" stroke="#FFC23D" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="16" cy="16" r="7.5" fill={`url(#${id("a")})`} />
    <path d="M12.2 13.2a4.8 4.8 0 0 1 2.6-2.4" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </>),
  coffee: (id) => (<>
    <defs>{lg(id("a"), "#F4F7FA", "#C5D0DB", 0, 1)}</defs>
    {/* steam */}
    <path d="M11.5 3.5c-1.2 1.3-1.2 2.7 0 4s1.2 2.7 0 4M16.5 3.5c-1.2 1.3-1.2 2.7 0 4s1.2 2.7 0 4" stroke="#B9C4CF" strokeWidth="1.8" strokeLinecap="round" />
    {/* handle + cup */}
    <path d="M22.5 16.5h1.8a3.2 3.2 0 0 1 0 6.4h-2.2" stroke="#9AA9B8" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M5.5 14h17v6.5a6.5 6.5 0 0 1-6.5 6.5h-4a6.5 6.5 0 0 1-6.5-6.5z" fill={`url(#${id("a")})`} />
    <rect x="5.5" y="14" width="17" height="3" rx="1.2" fill="#7A4A2A" />
    <path d="M8 19.5v2.5" stroke={HL} strokeWidth="1.8" strokeLinecap="round" />
    <path d="M4 29h20" stroke="#9AA9B8" strokeWidth="2" strokeLinecap="round" opacity=".6" />
  </>),
  steam: (id) => (<>
    <defs>{lg(id("a"), "#C9A27A", "#8A5A35", 0, 1)}{lg(id("b"), "#FFC46B", "#FF6A2F", 0, 1)}</defs>
    {/* rising steam */}
    <path d="M10 13c-1.6-1.7-1.6-3.3 0-5s1.6-3.3 0-5M16 13c-1.6-1.7-1.6-3.3 0-5s1.6-3.3 0-5M22 13c-1.6-1.7-1.6-3.3 0-5s1.6-3.3 0-5" stroke="#B9C4CF" strokeWidth="2" strokeLinecap="round" />
    {/* hot stones in a wooden bucket */}
    <circle cx="11.5" cy="17" r="2.8" fill={`url(#${id("b")})`} /><circle cx="17" cy="16.3" r="3.2" fill={`url(#${id("b")})`} /><circle cx="21.6" cy="17.4" r="2.4" fill={`url(#${id("b")})`} />
    <path d="M6 18.5h20l-2 9a1.8 1.8 0 0 1-1.8 1.5H9.8A1.8 1.8 0 0 1 8 27.5z" fill={`url(#${id("a")})`} />
    <path d="M7.6 23h16.8" stroke="#6B4226" strokeWidth="1.4" opacity=".55" />
    <path d="M9.6 20.5l.5 2" stroke={HL} strokeWidth="1.6" strokeLinecap="round" />
  </>),
};

/** Stay in color even in the mono set: the AI sparkle and the leader's gold crown. */
const ALWAYS_COLOR = new Set<MojiName>(["sparkle", "crown"]);

type DrinkMoji = "sparkling" | "salt" | "sports" | "tea" | "milk" | "juice" | "soda" | "energy" | "leaf";

/** `color` keeps this one in the original color set (achievements). */
export function Moji({ name, size = 24, className = "", title, gray, color }: { name: MojiName; size?: number; className?: string; title?: string; gray?: boolean; color?: boolean }) {
  const mono = MOJI_STYLE === "mono" && !color && !ALWAYS_COLOR.has(name);
  const uid = useId().replace(/:/g, "");
  const id = (k: string) => `m${uid}${k}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`}
      role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}
      style={gray ? (mono ? { opacity: 0.35 } : { filter: "grayscale(1) brightness(0.7)", opacity: 0.6 }) : undefined}>
      {mono || !(name in glyphs) ? MONO[name] : glyphs[name as Exclude<MojiName, DrinkMoji>](id)}
    </svg>
  );
}

export const MOJI_NAMES = Object.keys(MONO) as MojiName[];
