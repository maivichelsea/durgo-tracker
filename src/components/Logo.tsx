/** Dos tarjetas superpuestas: la de atrás en gris, la del frente con banda y número. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
      <rect x="3" y="5" width="21" height="14" rx="3.2" stroke="var(--text-3)" strokeWidth="1.8" />
      <rect x="7.5" y="10.5" width="21.5" height="15" rx="3.4" fill="var(--bg, #fff)" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7.5 15h21.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="21" y="19.6" width="4.6" height="2.2" rx="1.1" fill="currentColor" />
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="logo__word">Durgo</span>
    </span>
  );
}
