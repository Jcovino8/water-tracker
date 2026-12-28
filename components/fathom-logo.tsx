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
