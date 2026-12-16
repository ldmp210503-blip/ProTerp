interface BrandLogoProps {
  variant?: 'mark' | 'full';
  className?: string;
  alt?: string;
}

const LOGO_ASSETS = {
  mark: {
    light: '/assets/proterp-mark-light.png',
    dark: '/assets/proterp-mark-dark.png',
  },
  full: {
    light: '/assets/proterp-full-light.png',
    dark: '/assets/proterp-full-dark.png',
  },
} as const;

export function BrandLogo({
  variant = 'mark',
  className = 'h-8 w-8',
  alt = 'Pro Terp',
}: BrandLogoProps) {
  const assets = LOGO_ASSETS[variant];
  const decorative = alt === '';

  return (
    <>
      <img
        src={assets.light}
        alt={alt}
        aria-hidden={decorative || undefined}
        draggable={false}
        className={`block select-none object-contain dark:hidden ${className}`}
      />
      <img
        src={assets.dark}
        alt={alt}
        aria-hidden={decorative || undefined}
        draggable={false}
        className={`hidden select-none object-contain dark:block ${className}`}
      />
    </>
  );
}
