interface BrandLogoProps {
  showTagline?: boolean;
  size?: 'sm' | 'md';
}

export function BrandLogo({ showTagline = false, size = 'md' }: BrandLogoProps) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-lg' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="10" fill="#101B2D" />
        <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="9.25" stroke="#26354A" strokeWidth="1.5" />
        <path
          d="M10 14.5C10 13.1193 11.1193 12 12.5 12H27.5C28.8807 12 30 13.1193 30 14.5V17.5C28.6193 17.5 27.5 18.6193 27.5 20C27.5 21.3807 28.6193 22.5 30 22.5V25.5C30 26.8807 28.8807 28 27.5 28H12.5C11.1193 28 10 26.8807 10 25.5V22.5C11.3807 22.5 12.5 21.3807 12.5 20C12.5 18.6193 11.3807 17.5 10 17.5V14.5Z"
          stroke="#14B8A6"
          strokeWidth="2"
        />
        <path d="M16.5 17.5H23.5M16.5 22.5H21.5" stroke="#5EEAD4" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div className="flex flex-col leading-none">
        <span className={`font-display font-bold tracking-tight text-sf-text ${textSize}`}>
          Seat<span className="text-sf-accent">Flux</span>
        </span>
        {showTagline && (
          <span className="mt-0.5 text-[11px] font-medium tracking-wide text-sf-muted">
            Every Seat. Every Experience.
          </span>
        )}
      </div>
    </div>
  );
}
