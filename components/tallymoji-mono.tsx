/**
 * Tallymoji Mono: a black-and-white version of Fathom's emoji set, drawn from scratch.
 * Rules: 32×32 grid, navy outlines at 2.2 with round caps, a translucent blue wash, one solid blue accent per glyph.
 */
import type { ReactNode } from "react";

// Duotone in Fathom's palette: slate-navy line work, Fathom blue accents, and a see-through blue wash
// instead of a white fill, so glyphs sit on any card or the lake photo without a sticker look.
const K = "#2b3a55";
const A = "#3a7fb3";
const T = "rgba(58, 127, 179, 0.14)";
const W = "#fff";
const S = { stroke: K, strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const line = (d: string, w = 2.2) => <path d={d} {...S} strokeWidth={w} fill="none" />;
const outline = (d: string) => <path d={d} {...S} fill={T} />;
const solid = (d: string) => <path d={d} fill={A} stroke={A} strokeWidth={1.2} strokeLinejoin="round" />;

export const MONO = {
  drop: <>{outline("M16 4c4.5 5.7 9 11 9 16.5a9 9 0 0 1-18 0C7 15 11.5 9.7 16 4z")}{solid("M9.6 20.5h12.8a6.4 6.4 0 0 1-12.8 0z")}</>,
  flame: <>{outline("M16 3.5c1 4 4.4 6 6.3 9 3.2 5 2.2 15-6.3 15S6 21 8.3 15.6c1-2.2 2.5-3.2 3.2-5.3.9 1.9 1.3 3.3 2.5 3.8C13.4 9.5 14.2 6.4 16 3.5z")}{solid("M16 15.5c2.3 2.3 3.9 4.2 3.9 6.5a3.9 3.9 0 0 1-7.8 0c0-1.7 1-2.8 1.9-3.6.4.9.8 1.4 1.4 1.6-.2-1.7.1-3.2.6-4.5z")}</>,
  trophy: <>{line("M9.5 7.5H6v1.5a4.5 4.5 0 0 0 4 4.4M22.5 7.5H26v1.5a4.5 4.5 0 0 1-4 4.4M16 18v4")}{outline("M9.5 5h13v6.5a6.5 6.5 0 0 1-13 0z")}<rect x="10.5" y="22.5" width="11" height="4.5" rx="1.5" fill={A} /></>,
  star: <>{solid("M16 4l3.6 7.4 8.1 1.2-5.9 5.7 1.4 8.1L16 22.6l-7.2 3.8 1.4-8.1-5.9-5.7 8.1-1.2z")}</>,
  tap: <><circle cx="11" cy="21" r="6" fill={A} />{line("M19 10.5a9 9 0 0 1 2.5 10.5M22.5 6a14 14 0 0 1 4 17")}</>,
  calendar: <>{outline("M8 7h16a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z")}{solid("M8 7h16a3 3 0 0 1 3 3v3H5v-3a3 3 0 0 1 3-3z")}{line("M11 4.5v4M21 4.5v4")}{[11, 16, 21].map((x) => <circle key={x} cx={x} cy="19.5" r="1.4" fill={A} />)}<circle cx="11" cy="24" r="1.4" fill={A} /></>,
  bolt: <>{solid("M18 3L7 18h7l-2 11 11-15h-7z")}</>,
  wave: <>{line("M3 14c3 0 3-3 6.5-3s3.5 3 6.5 3 3-3 6.5-3S26 14 29 14M3 21c3 0 3-3 6.5-3s3.5 3 6.5 3 3-3 6.5-3S26 21 29 21")}{line("M3 27.5h26", 1.6)}</>,
  check: <><circle cx="16" cy="16" r="12" fill={A} />{<path d="M10.5 16.5l3.8 3.8 7.4-8" stroke={W} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />}</>,
  up: <><circle cx="16" cy="16" r="12" {...S} fill={T} />{line("M16 22V10M10.5 15.5L16 10l5.5 5.5", 2.6)}</>,
  down: <><circle cx="16" cy="16" r="12" {...S} fill={T} />{line("M16 10v12M10.5 16.5L16 22l5.5-5.5", 2.6)}</>,
  lock: <>{line("M11 14v-3a5 5 0 0 1 10 0v3")}<rect x="7" y="14" width="18" height="14" rx="3.5" fill={A} /><circle cx="16" cy="20" r="2" fill={W} /><path d="M16 21.5v3" stroke={W} strokeWidth={2.2} strokeLinecap="round" /></>,
  crew: <><circle cx="11" cy="11" r="4" {...S} fill={T} />{outline("M4 27a7 7 0 0 1 14 0z")}<circle cx="21.5" cy="10.5" r="4.2" fill={A} />{solid("M14.5 27a7 7 0 0 1 14 0z")}</>,
  crown: <>{outline("M5 23l-1.2-12.5 7 5 5.2-9 5.2 9 7-5L27 23z")}<rect x="5" y="24" width="22" height="3.5" rx="1.2" fill={A} /><circle cx="16" cy="18.5" r="1.6" fill={A} /></>,
  party: <>{solid("M5 27.5l5.2-15.3 10.1 10.1z")}{line("M17 5.5c-.8 2 .8 3.4 0 5.4M25.5 8.5l-3 3M26.5 15c-2-.6-3.6.5-5 0")}<circle cx="22" cy="4.5" r="1.5" fill={A} /><circle cx="27.5" cy="20.5" r="1.5" fill={A} /><circle cx="13" cy="8" r="1.2" fill={A} /></>,
  rocket: <>{line("M10.5 17.5L6 23l4.5.8M21.5 17.5L26 23l-4.5.8")}{outline("M16 3c5 3 7 9 6 16H10c-1-7 1-13 6-16z")}<circle cx="16" cy="11.5" r="2.6" fill={A} />{solid("M13.2 21.5L16 29l2.8-7.5z")}</>,
  hourglass: <>{outline("M10 4.5c0 6 5 8 5 11.5s-5 5.5-5 11.5h12c0-6-5-8-5-11.5s5-5.5 5-11.5z")}{line("M8 4.5h16M8 27.5h16")}{solid("M12.3 26.5c.6-2.8 3.7-4.3 3.7-6.3 0 2 3.1 3.5 3.7 6.3z")}</>,
  sunrise: <>{solid("M8 21.5a8 8 0 0 1 16 0z")}{line("M3 21.5h26M8.5 26.5h15M16 5v3.5M6.5 9l2.4 2.4M25.5 9l-2.4 2.4M3.5 15.5h3M25.5 15.5h3")}</>,
  moon: <>{solid("M20.5 4.5a11.5 11.5 0 1 0 7 18.5A9.5 9.5 0 0 1 20.5 4.5z")}<circle cx="25" cy="8" r="1.3" fill={A} /><circle cx="27.5" cy="13.5" r="1" fill={A} /></>,
  shield: <>{outline("M16 3l10 4v8c0 7-4.5 11.5-10 14C10.5 26.5 6 22 6 15V7z")}{line("M11.5 15.5l3.2 3.2 6-6.4", 2.6)}</>,
  target: <><circle cx="16" cy="16" r="12" {...S} fill={T} /><circle cx="16" cy="16" r="7.5" {...S} fill="none" /><circle cx="16" cy="16" r="3.2" fill={A} /></>,
  heart: <>{solid("M16 27C8 21.5 4 17 4 12a6 6 0 0 1 12-1.5A6 6 0 0 1 28 12c0 5-4 9.5-12 15z")}</>,
  bottle: <><rect x="12" y="3" width="8" height="4" rx="1.2" fill={A} />{outline("M11.5 8h9l1.5 3.5V26a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3V11.5z")}{solid("M10 18.5h12V26a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3z")}</>,
  hundred: <>{line("M5 10.5L7.5 9v13M4.5 22h6", 2.4)}<ellipse cx="15.5" cy="15.5" rx="3.4" ry="6.5" {...S} fill="none" /><ellipse cx="24.5" cy="15.5" rx="3.4" ry="6.5" {...S} fill="none" /><rect x="4.5" y="25" width="24" height="2.6" rx="1.3" fill={A} /></>,
  scoop: <>{line("M20 15.5l8-5.5")}{outline("M4.5 14.5h16a8 8 0 0 1-16 0z")}{solid("M6.5 14.5c1.5-3.2 4.2-4.5 6-4.5s4.5 1.3 6 4.5z")}</>,
  sparkle: <>{solid("M14 3c1 6.5 3.5 9 10 10-6.5 1-9 3.5-10 10-1-6.5-3.5-9-10-10 6.5-1 9-3.5 10-10z")}{solid("M25 19.5c.4 2.4 1.3 3.3 3.5 3.6-2.2.4-3.1 1.3-3.5 3.6-.4-2.3-1.3-3.2-3.5-3.6 2.2-.3 3.1-1.2 3.5-3.6z")}</>,
  bed: <>{outline("M14 13h10a4 4 0 0 1 4 4v3H14z")}{line("M4 26V8M4 20h24v6")}<rect x="6.5" y="14" width="6" height="5" rx="2" fill={A} /></>,
  dumbbell: <>{line("M9 16h14M3 16h1.5M27.5 16H29", 2.6)}<rect x="4.5" y="9.5" width="5" height="13" rx="1.6" fill={A} /><rect x="22.5" y="9.5" width="5" height="13" rx="1.6" fill={A} /></>,
  shoe: <>{outline("M4 22.5c0-4 1-9 1-11.5 2 .6 4 2 6 2 1-1 2-3 2-3 3 2 6 7 13 8 2 .4 3 2 3 4.5z")}{solid("M4 23h25v2.4a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 25.4z")}{line("M14 13.5l2.5-1.5M16.5 16l2.5-1.5", 1.8)}</>,
  wine: <>{outline("M10 4h12c0 7.5-2 11.5-6 11.5S10 11.5 10 4z")}{solid("M10.5 8.5h11c-.4 4.4-2.2 6.6-5.5 6.6s-5.1-2.2-5.5-6.6z")}{line("M16 15.5v10M11 27.5h10")}</>,
  sun: <><circle cx="16" cy="16" r="6" fill={A} />{line("M16 3v3.5M16 25.5V29M3 16h3.5M25.5 16H29M6.8 6.8l2.5 2.5M22.7 22.7l2.5 2.5M6.8 25.2l2.5-2.5M22.7 9.3l2.5-2.5")}</>,
  coffee: <>{line("M22 14h2a3.2 3.2 0 0 1 0 6.4h-2M11 3.5c-1 2 1 3 0 5M16 3.5c-1 2 1 3 0 5")}{outline("M6 12h16v8a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z")}<rect x="6" y="12" width="16" height="3" fill={A} />{line("M4 28.5h20", 1.8)}</>,
  steam: <>{line("M9 27c-2.5-3 2.5-6 0-9s2.5-6 0-9M16 27c-2.5-3 2.5-6 0-9s2.5-6 0-9M23 27c-2.5-3 2.5-6 0-9s2.5-6 0-9")}</>,
  leaf: <>{outline("M6 26C6 14 13 6 27 5c0 13-7 21-19 21z")}{line("M9 23C12.5 17 17 12.5 23 9.5")}{solid("M14 18.5c2.5-.3 5 .4 6.5 1.8-2.3 1.4-5 1.6-7.6.6z")}{line("M5 27.5l4-4", 2.4)}</>,
  // Drinks
  sparkling: <>{outline("M8 5h16l-2.2 21a2.2 2.2 0 0 1-2.2 2H12.4a2.2 2.2 0 0 1-2.2-2z")}<circle cx="13.5" cy="21" r="2" fill={A} /><circle cx="18.5" cy="15.5" r="1.6" fill={A} /><circle cx="14.5" cy="11" r="1.2" fill={A} /><circle cx="19" cy="23" r="1" fill={A} /></>,
  salt: <>{outline("M10 11c0-4 2.5-7 6-7s6 3 6 7v14a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3z")}{solid("M10 11c0-4 2.5-7 6-7s6 3 6 7z")}<circle cx="13.5" cy="8.5" r="1" fill={W} /><circle cx="16" cy="6.8" r="1" fill={W} /><circle cx="18.5" cy="8.5" r="1" fill={W} /></>,
  sports: <><rect x="14.5" y="1.8" width="3" height="3.5" rx="1" fill={A} /><rect x="11.5" y="5" width="9" height="3.5" rx="1" fill={A} />{outline("M10 9.5h12v16.5a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3z")}{solid("M17.5 13l-4.5 6.5h3l-1 5 4.5-6.5h-3z")}</>,
  tea: <>{line("M23 14.5h1.5a3 3 0 0 1 0 6H22M14 13V6.5M4 28.5h22")}<rect x="12" y="2.5" width="4" height="4" rx="1" fill={A} />{outline("M5 13h18v5a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z")}{solid("M6 19h16a7.2 7.2 0 0 1-7 6.2h-2A7.2 7.2 0 0 1 6 19z")}</>,
  milk: <>{outline("M9 11l3-5h8l3 5v16a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1z")}{line("M12 6v-2h8v2M9 11h14")}<rect x="9" y="15" width="14" height="9" fill={A} /><path d="M16 16.8c1.6 2 2.6 3.2 2.6 4.4a2.6 2.6 0 0 1-5.2 0c0-1.2 1-2.4 2.6-4.4z" fill={W} /></>,
  juice: <>{line("M18.5 10l2-7h4")}{outline("M8 10h14v17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z")}<circle cx="15" cy="19.5" r="4.5" fill={A} />{line("M15 15c.5-1.5 1.8-2.3 3.3-2.3", 1.8)}</>,
  soda: <>{line("M17 7.5l3.5-6")}{outline("M8 10.5l2 17.5h12l2-17.5z")}{solid("M7 10.5a9 3.5 0 0 1 18 0z")}{line("M9.2 18h13.6", 2)}</>,
  energy: <>{outline("M10 6.5c0-1 .8-2 2-2h8c1.2 0 2 1 2 2V27a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2z")}{line("M10 9h12M10 25.5h12", 1.6)}{solid("M17.5 11.5l-5 7h3.5l-1 5 5-7h-3.5z")}</>,
} satisfies Record<string, ReactNode>;
