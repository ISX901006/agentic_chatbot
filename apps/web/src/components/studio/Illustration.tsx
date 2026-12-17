/**
 * Abstract CSS/SVG illustration (no product photography, no brand assets).
 * Decorative only, so hidden from assistive tech; alt text lives with the copy.
 */
export function EarbudsIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eef2ff" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" fill="url(#bg)" />
      <circle cx="160" cy="40" r="18" fill="#dc2626" opacity="0.85" />
      <g fill="#ffffff" stroke="#c7d2fe" strokeWidth="2">
        <ellipse cx="78" cy="88" rx="22" ry="26" />
        <rect x="70" y="104" width="14" height="56" rx="7" />
        <ellipse cx="128" cy="96" rx="22" ry="26" />
        <rect x="120" y="112" width="14" height="56" rx="7" />
      </g>
      <path
        d="M30 176 q40 -24 80 0 t80 0"
        fill="none"
        stroke="#4338ca"
        strokeWidth="3"
        opacity="0.5"
      />
    </svg>
  );
}
