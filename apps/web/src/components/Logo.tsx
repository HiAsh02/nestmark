interface LogoProps {
  tone?: 'dark' | 'light';
  compact?: boolean;
}

export function Logo({ tone = 'dark', compact = false }: LogoProps) {
  return (
    <span className={`logo logo--${tone}${compact ? ' logo--compact' : ''}`}>
      <span className="logo__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z" />
        </svg>
      </span>
      {!compact && <span className="logo__text">Nestmark</span>}
    </span>
  );
}
