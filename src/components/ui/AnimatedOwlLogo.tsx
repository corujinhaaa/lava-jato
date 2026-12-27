interface AnimatedOwlLogoProps {
  /** Size in pixels for width and height */
  size?: number;
  /** Color tone suited for dark surfaces (hero/sidebar) or light surfaces (header) */
  tone?: 'light' | 'dark';
  /** Show water-shine sparkle twinkle */
  showSparkles?: boolean;
  className?: string;
}

/**
 * Animated geometric owl logo for Coruja Lava Jato.
 * Gently breathes, tilts its head, blinks its eyes, and twinkles with clean-water sparkles.
 */
export function AnimatedOwlLogo({
  size = 40,
  tone = 'light',
  showSparkles = true,
  className = '',
}: AnimatedOwlLogoProps) {
  const isLightOnDark = tone === 'light';

  const bodyFill = isLightOnDark ? '#0f172a' : '#0f172a';
  const bodyStroke = isLightOnDark ? '#38bdf8' : '#0284c7';
  const wingFill = isLightOnDark ? '#1e293b' : '#1e293b';
  const bellyFill = isLightOnDark ? '#334155' : '#e2e8f0';
  const eyeRingFill = '#ffffff';
  const pupilFill = '#0f172a';
  const beakFill = '#f59e0b';
  const accentFill = '#38bdf8';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      className={`owl-logo shrink-0 select-none ${className}`}
      role="img"
      aria-label="Logo animada da coruja do Coruja Lava Jato"
    >
      {/* Subtle circular crest halo */}
      <circle
        cx="40"
        cy="42"
        r="32"
        fill={isLightOnDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.10)'}
        stroke={isLightOnDark ? 'rgba(125, 211, 252, 0.45)' : 'rgba(2, 132, 199, 0.35)'}
        strokeWidth="1.5"
      />

      {/* Animated Owl Figure */}
      <g className="owl-float">
        {/* Left & Right Wings */}
        <path
          className="owl-wing-left"
          d="M20 40C14 44 13 54 19 60C22 54 23 48 24 43L20 40Z"
          fill={wingFill}
          stroke={bodyStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          className="owl-wing-right"
          d="M60 40C66 44 67 54 61 60C58 54 57 48 56 43L60 40Z"
          fill={wingFill}
          stroke={bodyStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Owl Torso */}
        <path
          d="M22 36C22 25 29 19 40 19C51 19 58 25 58 36V48C58 59 50 66 40 66C30 66 22 59 22 48V36Z"
          fill={bodyFill}
          stroke={bodyStroke}
          strokeWidth="2"
        />

        {/* Chest / Belly Feathers */}
        <ellipse cx="40" cy="54" rx="11" ry="9" fill={bellyFill} opacity={isLightOnDark ? 0.55 : 0.95} />
        <path
          d="M35 51Q37.5 54 40 51Q42.5 54 45 51"
          stroke={isLightOnDark ? '#94a3b8' : '#64748b'}
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M36 56Q40 59 44 56"
          stroke={isLightOnDark ? '#94a3b8' : '#64748b'}
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />

        {/* Ear Tufts (Head group gently tilts) */}
        <g className="owl-head">
          <path
            d="M23 26L19 15L31 21Z"
            fill={bodyFill}
            stroke={bodyStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M57 26L61 15L49 21Z"
            fill={bodyFill}
            stroke={bodyStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          {/* Face Mask */}
          <path
            d="M25 32C25 27 32 25 40 28C48 25 55 27 55 32C55 39 49 43 40 42C31 43 25 39 25 32Z"
            fill="#1e293b"
          />

          {/* Left Eye */}
          <g className="owl-eye-left">
            <circle cx="32.5" cy="33" r="6.8" fill={eyeRingFill} stroke={accentFill} strokeWidth="1.2" />
            <circle cx="33" cy="33.2" r="3.4" fill={pupilFill} />
            <circle cx="34.2" cy="31.8" r="1.2" fill="#ffffff" />
          </g>

          {/* Right Eye */}
          <g className="owl-eye-right">
            <circle cx="47.5" cy="33" r="6.8" fill={eyeRingFill} stroke={accentFill} strokeWidth="1.2" />
            <circle cx="47" cy="33.2" r="3.4" fill={pupilFill} />
            <circle cx="48.2" cy="31.8" r="1.2" fill="#ffffff" />
          </g>

          {/* Beak */}
          <path
            d="M36.8 36.8L40 43.2L43.2 36.8Q40 35.2 36.8 36.8Z"
            fill={beakFill}
            stroke="#d97706"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
        </g>

        {/* Little Feet */}
        <path d="M33 65V68M35.5 65.5V68.5M44.5 65.5V68.5M47 65V68" stroke={beakFill} strokeWidth="2" strokeLinecap="round" />
      </g>

      {/* Clean Water Shine Sparkles */}
      {showSparkles && (
        <>
          <path
            className="owl-sparkle-1"
            d="M65 16L66.4 19.6L70 21L66.4 22.4L65 26L63.6 22.4L60 21L63.6 19.6L65 16Z"
            fill="#7dd3fc"
          />
          <path
            className="owl-sparkle-2"
            d="M15 24L16 26.5L18.5 27.5L16 28.5L15 31L14 28.5L11.5 27.5L14 26.5L15 24Z"
            fill="#fbbf24"
          />
        </>
      )}
    </svg>
  );
}
