import type { CSSProperties } from 'react';

/**
 * The Yap Mark: a circle whose wedge-shaped mouth is permanently mid-sentence.
 * Three sound ticks spill out of it. Used as logo, bullet, loader and poster motif.
 */
export function YapMark({
  size = 40,
  ticks = true,
  className,
  title,
  style,
}: {
  size?: number;
  ticks?: boolean;
  className?: string;
  title?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 64"
      fill="none"
      className={className}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path
        d="M27 32 L47.35 19.28 A24 24 0 1 0 47.35 44.72 Z"
        fill="currentColor"
        transform="translate(3 0)"
      />
      {ticks && (
        <g stroke="var(--mark-ticks, currentColor)" strokeWidth="4.5" strokeLinecap="square">
          <path d="M59 21h7" />
          <path d="M61 32h9" />
          <path d="M59 43h7" />
        </g>
      )}
    </svg>
  );
}

export function Wordmark({
  size = 26,
  className = '',
  showMark = true,
}: {
  size?: number;
  className?: string;
  showMark?: boolean;
}) {
  return (
    <span
      className={`wordmark ${className}`}
      style={{ fontSize: `${size}px` }}
      aria-label="Yap Wrapped"
      role="img"
    >
      {showMark && (
        <YapMark size={size * 1.18} className="wordmark__mark" />
      )}
      <span className="wordmark__text" aria-hidden="true">
        <span className="wordmark__yap">yap</span>
        <span className="wordmark__wrapped">wrapped</span>
      </span>
    </span>
  );
}
