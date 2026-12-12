import { type SVGProps, useId } from "react";

export interface CaredLogoProps extends Omit<SVGProps<SVGSVGElement>, "children"> {
  /** Pixel width and height of the square mark (defaults to 24). */
  size?: number;
}

/**
 * Cared brand mark with true transparent cutouts via a unique SVG mask.
 * Inherits foreground color via `currentColor` so it adapts to any light or dark surface.
 */
export function CaredLogo({ size = 24, className, ...props }: CaredLogoProps) {
  const maskId = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden={props["aria-label"] ? undefined : true}
      className={className}
      {...props}
    >
      <title>Cared</title>
      <defs>
        <mask id={maskId}>
          <rect width="32" height="32" fill="#ffffff" />
          <path
            d="M16 6C11.306 6 7.5 9.806 7.5 14.5c0 2.38 1.05 4.56 2.86 6.15L16 24.75l5.64-4.1c1.81-1.59 2.86-3.77 2.86-6.15C24.5 9.806 20.694 6 16 6Z"
            stroke="#000000"
            strokeWidth="2.6"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d="M11.4 14.5A4.6 4.6 0 0 1 16 9.9"
            stroke="#000000"
            strokeWidth="2.6"
            strokeLinecap="round"
            fill="none"
          />
        </mask>
      </defs>
      <path
        fill="currentColor"
        mask={`url(#${maskId})`}
        d="M16 2.5C9.373 2.5 4 7.873 4 14.5c0 3.35 1.48 6.42 4.02 8.66L16 29.5l7.98-6.34C26.52 20.92 28 17.85 28 14.5 28 7.873 22.627 2.5 16 2.5Z"
      />
    </svg>
  );
}
