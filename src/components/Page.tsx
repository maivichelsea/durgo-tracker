import type { ReactNode } from 'react';
import { cop } from '../lib/money';

/** Título de cada sección, con acciones opcionales a la derecha. */
export function PageHead({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="page-head__text">
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-head__actions">{actions}</div>}
    </header>
  );
}

/** Bloque con título. Sin bordes ni sombras: separa por espacio y una línea. */
export function Section({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`section ${className}`}>
      <div className="section__head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Un valor en pesos. La clase `amt` permite ocultar las cifras con el modo privado
 * (para abrir la app frente a otras personas sin mostrar saldos).
 */
export function Amount({ value, sign, className = '' }: { value: number; sign?: '+' | '−'; className?: string }) {
  return (
    <span className={`amt tnum ${className}`}>
      {sign}
      {cop(value)}
    </span>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <p>
        <b>{title}</b>
      </p>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}
