// Decorative night scene (moon, stars, fog, cobweb, a hanging ghost and bat). Purely visual:
// aria-hidden, no pointer events, and still under prefers-reduced-motion.

export function Scenery() {
  return (
    <div className="scenery" aria-hidden="true">
      <div className="moon" />
      <div className="stars" />
      <svg className="cobweb" viewBox="0 0 200 200" width="220" height="220">
        <g fill="none" stroke="#c9bfe6" strokeOpacity="0.55" strokeWidth="1.4">
          {[0, 18, 36, 54, 72, 90].map((a) => (
            <line key={a} x1="0" y1="0" x2={200 * Math.cos((a * Math.PI) / 180)} y2={200 * Math.sin((a * Math.PI) / 180)} />
          ))}
          {[40, 80, 120, 160].map((r) => (
            <polyline key={r} points={[0, 18, 36, 54, 72, 90].map((a) => `${r * Math.cos((a * Math.PI) / 180)},${r * Math.sin((a * Math.PI) / 180)}`).join(" ")} />
          ))}
        </g>
      </svg>
      <div className="dangle dangle-ghost"><span className="thread" /><CuteGhost size={46} /></div>
      <div className="dangle dangle-bat"><span className="thread" /><Bat /></div>
      <svg className="hill" viewBox="0 0 1440 220" preserveAspectRatio="none">
        <path d="M0 140 Q 240 80 480 130 T 960 120 T 1440 110 V220 H0Z" fill="#1d1538" />
        <path d="M0 175 Q 300 130 620 168 T 1440 160 V220 H0Z" fill="#160f2c" />
      </svg>
      <div className="fog" />
    </div>
  );
}

/** The mascot: a round white ghost with blush cheeks. */
export function CuteGhost({ size = 40, tint = "#fbf6ec", className = "" }: { size?: number; tint?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M32 5C18 5 10 15 10 29v26l6-4 5 5 5-5 6 5 6-5 5 5 5-5 6 4V29C54 15 46 5 32 5z" fill={tint} stroke="#2a1f45" strokeWidth="3" strokeLinejoin="round" />
      <ellipse cx="24" cy="29" rx="3.6" ry="4.6" fill="#2a1f45" />
      <ellipse cx="40" cy="29" rx="3.6" ry="4.6" fill="#2a1f45" />
      <circle cx="25.2" cy="27.4" r="1.2" fill="#fff" />
      <circle cx="41.2" cy="27.4" r="1.2" fill="#fff" />
      <ellipse cx="18" cy="36" rx="4" ry="2.4" fill="#ff9fb0" opacity="0.8" />
      <ellipse cx="46" cy="36" rx="4" ry="2.4" fill="#ff9fb0" opacity="0.8" />
      <path d="M29 37 q3 3 6 0" fill="none" stroke="#2a1f45" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function Bat() {
  return (
    <svg width="74" height="44" viewBox="0 0 74 44" aria-hidden="true">
      <path d="M37 12c-4 0-6 3-6 7-5-6-14-9-22-6 4 2 6 5 6 9-4-2-9-1-12 2 8 0 14 4 18 10 2-4 6-6 10-6h12c4 0 8 2 10 6 4-6 10-10 18-10-3-3-8-4-12-2 0-4 2-7 6-9-8-3-17 0-22 6 0-4-2-7-6-7z" fill="#5b3a9e" stroke="#1d1240" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M33 13l-2-6 4 3M41 13l2-6-4 3" fill="#5b3a9e" stroke="#1d1240" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="34" cy="20" r="2" fill="#ffd166" />
      <circle cx="40" cy="20" r="2" fill="#ffd166" />
    </svg>
  );
}

/** Small decorative pumpkin used on titles and empty states. */
export function Pumpkin({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 9c1-4 4-6 7-6" stroke="#3f7a2e" strokeWidth="3" fill="none" strokeLinecap="round" />
      <ellipse cx="13" cy="24" rx="9" ry="12" fill="#e8650c" stroke="#3a1a05" strokeWidth="2.5" />
      <ellipse cx="27" cy="24" rx="9" ry="12" fill="#e8650c" stroke="#3a1a05" strokeWidth="2.5" />
      <ellipse cx="20" cy="24" rx="8" ry="13" fill="#ff8a1f" stroke="#3a1a05" strokeWidth="2.5" />
      <path d="M14 22l3-3 3 3zM20 22l3-3 3 3zM14 28q6 5 12 0l-2 1-2-1-2 1-2-1-2 1z" fill="#ffd166" stroke="#3a1a05" strokeWidth="1.2" />
    </svg>
  );
}
