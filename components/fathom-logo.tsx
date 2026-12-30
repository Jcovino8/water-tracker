/** Fathom "sounding F": depth bars fading as they go down, with rising bubbles. */
export function FathomMark({ size = 32, color = "#2fd3f0", className = "" }: { size?: number; color?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      <rect x="22" y="22" width="76" height="12" rx="6" fill={color} />
      <rect x="22" y="48" width="56" height="12" rx="6" fill={color} opacity=".7" />
      <rect x="22" y="74" width="12" height="26" rx="6" fill={color} opacity=".45" />
      <circle cx="60" cy="88" r="5" fill={color} opacity=".35" />
      <circle cx="80" cy="96" r="3.5" fill={color} opacity=".25" />
    </svg>
  );
}

/** The mark as a loader: water runs out of each depth bar and back in, and the bubbles rise.
 *  CSS only (globals.css), so it moves before the app's code loads. It starts and rests as the plain
 *  logo, which keeps the handoff from the iOS splash seamless and is what Reduce Motion shows. */
export function FathomLoader({ size = 56, className = "" }: { size?: number; className?: string }) {
  const bars = [
    { x1: 28, y1: 28, x2: 92, y2: 28, opacity: 1 },
    { x1: 28, y1: 54, x2: 72, y2: 54, opacity: 0.7 },
    { x1: 28, y1: 80, x2: 28, y2: 94, opacity: 0.45 },
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={`fathom-loader ${className}`} fill="none" stroke="var(--hydro)" strokeWidth="12" strokeLinecap="round" aria-hidden>
      {bars.map(({ opacity, ...line }, i) => (
        <g key={i}>
          <line {...line} opacity={0.14} />
          <g opacity={opacity}><line {...line} pathLength={1} className="fathom-bar" style={{ animationDelay: `${i * 0.14}s` }} /></g>
        </g>
      ))}
      <g fill="var(--hydro)" stroke="none">
        <g opacity={0.35}><circle cx="60" cy="88" r="5" className="fathom-bubble" style={{ animationDelay: "0.3s" }} /></g>
        <g opacity={0.25}><circle cx="80" cy="96" r="3.5" className="fathom-bubble" style={{ animationDelay: "0.55s" }} /></g>
      </g>
    </svg>
  );
}

/** Loading state for a page or a tab's content. Fades in after a moment, so quick loads show nothing at all. */
export function PageLoader({ className = "min-h-[50dvh]" }: { className?: string }) {
  return (
    <div role="status" className={`fathom-late grid place-items-center ${className}`}>
      <FathomLoader />
      <span className="sr-only">Loading</span>
    </div>
  );
}
